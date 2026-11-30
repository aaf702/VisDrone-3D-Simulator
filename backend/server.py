from __future__ import annotations

import asyncio
import csv
import json
import threading
import time
from datetime import datetime
from contextlib import asynccontextmanager
from typing import Any

import cv2
import numpy as np
import torch
from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.responses import JSONResponse
from ultralytics import YOLO

from backend.control.ibvs import IBVSController
from backend.control.class_consensus import TrackClassConsensus
from backend.control.target_memory import TargetMemory
from backend.config import (
    CONFIDENCE,
    CPU_THREADS,
    DEVICE as REQUESTED_DEVICE,
    IMAGE_SIZE,
    IS_OPENVINO_MODEL,
    MAX_DETECTIONS,
    MODEL_PATH,
    PROJECT_ROOT,
    TRACKER_CONFIG,
    TRACK_CONFIDENCE,
    WARMUP,
)

if CPU_THREADS > 0:
    torch.set_num_threads(CPU_THREADS)

model: YOLO | None = None
model_error: str | None = None
active_device: str | None = REQUESTED_DEVICE
selected_track_id: int | None = None
ibvs_enabled = False
ibvs_controller = IBVSController()
flight_altitude_m = 12.0
class_consensus = TrackClassConsensus(history_size=9, switch_margin=2, expiry_seconds=4.0)
target_memory = TargetMemory(grace_seconds=3.5)
inference_lock = threading.Lock()
websocket_session_lock = asyncio.Lock()



class TrackingDiagnosticLogger:
    """Write a compact per-frame record of the boxes returned by model.track."""

    FIELDS = [
        "timestamp", "frame_index", "row_type", "event", "event_detail",
        "frame_width", "frame_height", "inference_ms", "detection_count",
        "tracked_count", "untracked_output_count", "detection_index",
        "track_id", "confidence", "class_id", "raw_class_id",
        "x1", "y1", "x2", "y2", "selected_track_id",
        "target_status", "target_age_ms", "reassociated",
        "client_frame_seq", "client_capture_interval_ms", "client_draw_ms",
        "client_blob_bytes", "client_source_width", "client_source_height",
        "server_receive_interval_ms",
    ]

    def __init__(self) -> None:
        self._last_receive_monotonic: float | None = None
        self.directory = PROJECT_ROOT / "diagnostics"
        self.directory.mkdir(parents=True, exist_ok=True)
        stamp = datetime.now().astimezone().strftime("%Y%m%d_%H%M%S_%f")
        self.path = self.directory / f"tracking_{stamp}.csv"
        self._file = self.path.open("w", encoding="utf-8-sig", newline="")
        self._writer = csv.DictWriter(self._file, fieldnames=self.FIELDS)
        self._writer.writeheader()
        self._file.flush()

    @staticmethod
    def _timestamp() -> str:
        return datetime.now().astimezone().isoformat(timespec="milliseconds")

    def write_event(self, event: str, detail: str = "", frame_index: int = 0) -> None:
        self._writer.writerow({
            "timestamp": self._timestamp(),
            "frame_index": frame_index,
            "row_type": "event",
            "event": event,
            "event_detail": detail,
        })
        self._file.flush()

    def write_frame(
        self,
        frame_index: int,
        result: dict[str, Any],
        client_meta: dict[str, Any] | None = None,
        received_monotonic: float | None = None,
    ) -> None:
        memory = result.get("target_memory") or {}
        detections = result.get("detections") or []
        received = time.monotonic() if received_monotonic is None else received_monotonic
        receive_interval_ms = None
        if self._last_receive_monotonic is not None:
            receive_interval_ms = round((received - self._last_receive_monotonic) * 1000.0, 1)
        self._last_receive_monotonic = received
        meta = client_meta or {}
        common = {
            "timestamp": self._timestamp(),
            "frame_index": frame_index,
            "row_type": "frame",
            "frame_width": result.get("frame_width"),
            "frame_height": result.get("frame_height"),
            "inference_ms": result.get("inference_ms"),
            "detection_count": result.get("detection_count"),
            "tracked_count": result.get("tracked_count"),
            "untracked_output_count": sum(item.get("track_id") is None for item in detections),
            "selected_track_id": result.get("selected_target_id"),
            "target_status": memory.get("status"),
            "target_age_ms": memory.get("age_ms"),
            "reassociated": memory.get("reassociated"),
            "client_frame_seq": meta.get("seq"),
            "client_capture_interval_ms": meta.get("capture_interval_ms"),
            "client_draw_ms": meta.get("draw_ms"),
            "client_blob_bytes": meta.get("blob_bytes"),
            "client_source_width": meta.get("source_width"),
            "client_source_height": meta.get("source_height"),
            "server_receive_interval_ms": receive_interval_ms,
        }
        if not detections:
            self._writer.writerow(common)
        else:
            for index, item in enumerate(detections):
                row = dict(common)
                row.update({
                    "detection_index": index,
                    "track_id": item.get("track_id"),
                    "confidence": item.get("conf"),
                    "class_id": item.get("class_id"),
                    "raw_class_id": item.get("raw_class_id"),
                })
                box = item.get("xyxy") or []
                for key, value in zip(("x1", "y1", "x2", "y2"), box):
                    row[key] = value
                self._writer.writerow(row)
        self._file.flush()

    def close(self) -> None:
        try:
            self._file.flush()
            self._file.close()
        except Exception:
            pass


def device_label() -> str:
    if IS_OPENVINO_MODEL and active_device == "xpu":
        return "Intel GPU (OpenVINO)"
    if IS_OPENVINO_MODEL and active_device == "cpu":
        return "CPU (OpenVINO fallback)"
    if active_device in (None, ""):
        if torch.cuda.is_available():
            return f"NVIDIA GPU ({torch.cuda.get_device_name(0)})"
        return "CPU"
    if active_device == "cpu":
        return "CPU"
    if str(active_device) == "0" and torch.cuda.is_available():
        return f"NVIDIA GPU ({torch.cuda.get_device_name(0)})"
    return str(active_device)


def reset_tracker_state() -> None:
    """Reset persistent ByteTrack, class consensus, and selected-target memory."""
    class_consensus.reset()
    target_memory.reset()
    if model is None:
        return
    with inference_lock:
        predictor = getattr(model, "predictor", None)
        trackers = getattr(predictor, "trackers", None) if predictor is not None else None
        if trackers:
            for tracker in trackers:
                try:
                    tracker.reset()
                except Exception as exc:  # keep the inference service available
                    print(f"[ByteTrack] Tracker reset warning: {exc}")


def run_warmup(detector: YOLO, device: str | None) -> None:
    """Compile the OpenVINO graph before the first user frame arrives."""
    if not WARMUP:
        return
    sample = np.zeros((IMAGE_SIZE, IMAGE_SIZE, 3), dtype=np.uint8)
    detector.predict(
        source=sample,
        imgsz=IMAGE_SIZE,
        conf=CONFIDENCE,
        max_det=MAX_DETECTIONS,
        device=device,
        verbose=False,
    )


def load_detector() -> None:
    global model, model_error, active_device

    if not MODEL_PATH.exists():
        model = None
        model_error = (
            f"ظ„ظ… ظٹطھظ… ط§ظ„ط¹ط«ظˆط± ط¹ظ„ظ‰ ط§ظ„ظ†ظ…ظˆط°ط¬: {MODEL_PATH}. "
            "طھط£ظƒط¯ ظ…ظ† ظˆط¬ظˆط¯ models/best_openvino_model ط¨ط¹ط¯ ط§ظ„طھط­ظˆظٹظ„."
        )
        print(f"[YOLO] {model_error}")
        return

    if IS_OPENVINO_MODEL and not (MODEL_PATH / "metadata.yaml").is_file():
        model = None
        model_error = f"ظ…ط¬ظ„ط¯ OpenVINO ط؛ظٹط± ظ…ظƒطھظ…ظ„ ط£ظˆ metadata.yaml ظ…ظپظ‚ظˆط¯: {MODEL_PATH}"
        print(f"[YOLO] {model_error}")
        return

    if not TRACKER_CONFIG.is_file():
        model = None
        model_error = f"ظ…ظ„ظپ ط¥ط¹ط¯ط§ط¯ ByteTrack ط؛ظٹط± ظ…ظˆط¬ظˆط¯: {TRACKER_CONFIG}"
        print(f"[ByteTrack] {model_error}")
        return

    try:
        detector = YOLO(str(MODEL_PATH))
        selected_device = active_device

        if IS_OPENVINO_MODEL and selected_device == "xpu":
            from openvino import Core

            available = Core().available_devices
            if not any(str(device).startswith("GPU") for device in available):
                raise RuntimeError(f"OpenVINO ظ„ظ… ظٹط¬ط¯ Intel GPU. ط§ظ„ط£ط¬ظ‡ط²ط© ط§ظ„ظ…طھط§ط­ط©: {available}")
            print(f"[OpenVINO] Available devices: {available}")

        if WARMUP:
            print(f"[YOLO] Warming up {MODEL_PATH.name} on {device_label()}...")
            try:
                run_warmup(detector, selected_device)
            except Exception as gpu_exc:
                if IS_OPENVINO_MODEL and selected_device == "xpu":
                    print(f"[OpenVINO] Intel GPU warmup failed; trying CPU. Reason: {gpu_exc}")
                    selected_device = "cpu"
                    active_device = "cpu"
                    run_warmup(detector, selected_device)
                else:
                    raise

        model = detector
        active_device = selected_device
        model_error = None
        print(f"[YOLO] Model loaded: {MODEL_PATH}")
        print(f"[YOLO] Backend: {'OpenVINO' if IS_OPENVINO_MODEL else 'Ultralytics/PyTorch'}")
        print(f"[YOLO] Device: {device_label()} | imgsz={IMAGE_SIZE} | track_conf={TRACK_CONFIDENCE} | max_det={MAX_DETECTIONS}")
        print(f"[ByteTrack] Enabled: {TRACKER_CONFIG.name}")
    except Exception as exc:
        model = None
        model_error = f"طھط¹ط°ط± طھط­ظ…ظٹظ„ ط§ظ„ظ†ظ…ظˆط°ط¬ ط£ظˆ طھظ‡ظٹط¦طھظ‡: {exc}"
        print(f"[YOLO] {model_error}")


@asynccontextmanager
async def lifespan(_: FastAPI):
    load_detector()
    yield
    reset_tracker_state()


app = FastAPI(title="VisDrone 3D YOLO + ByteTrack + Predictive IBVS", version="0.7.0", lifespan=lifespan)


@app.get("/health")
async def health() -> JSONResponse:
    return JSONResponse({
        "status": "ok",
        "model_ready": model is not None,
        "model_path": str(MODEL_PATH),
        "backend": "OpenVINO" if IS_OPENVINO_MODEL else "Ultralytics/PyTorch",
        "device": device_label(),
        "tracker": "ByteTrack",
        "tracker_ready": TRACKER_CONFIG.is_file(),
        "selected_track_id": selected_track_id,
        "target_memory_grace_seconds": target_memory.grace_seconds,
        "ibvs_enabled": ibvs_enabled,
        "flight_altitude_m": round(flight_altitude_m, 2),
        "ibvs_controller": "predictive speed-adaptive image IBVS with bounded dynamic altitude",
        "message": model_error,
    })


def infer_frame(frame: np.ndarray) -> dict[str, Any]:
    global selected_track_id
    if model is None:
        raise RuntimeError(model_error or "YOLO model is not loaded")

    started = time.perf_counter()
    track_args: dict[str, Any] = {
        "source": frame,
        "imgsz": IMAGE_SIZE,
        # Keep low-confidence candidates available for ByteTrack's second association stage.
        "conf": TRACK_CONFIDENCE,
        "max_det": MAX_DETECTIONS,
        "verbose": False,
        "rect": True,
        "persist": True,
        "tracker": str(TRACKER_CONFIG),
    }
    if active_device:
        track_args["device"] = active_device

    # Keep a single ordered tracker stream and serialize access to the Intel GPU.
    with inference_lock:
        result = model.track(**track_args)[0]
    inference_ms = (time.perf_counter() - started) * 1000

    detections: list[dict[str, Any]] = []
    names = result.names or {}
    boxes_obj = result.boxes
    if boxes_obj is not None and len(boxes_obj) > 0:
        xyxy_values = boxes_obj.xyxy.detach().cpu().tolist()
        confidence_values = boxes_obj.conf.detach().cpu().tolist()
        class_values = boxes_obj.cls.detach().cpu().tolist()
        raw_ids = boxes_obj.id
        track_values = raw_ids.int().detach().cpu().tolist() if raw_ids is not None else [None] * len(xyxy_values)

        for box, confidence, class_value, raw_track_id in zip(
            xyxy_values, confidence_values, class_values, track_values
        ):
            raw_class_id = int(class_value)
            track_id = int(raw_track_id) if raw_track_id is not None else None
            # ByteTrack IDs provide temporal context. Keep class labels stable
            # across brief car/truck prediction flicker for the same object.
            class_id = class_consensus.update(track_id, raw_class_id)
            if isinstance(names, dict):
                class_name = str(names.get(class_id, class_id))
                raw_class_name = str(names.get(raw_class_id, raw_class_id))
            elif isinstance(names, (list, tuple)) and 0 <= class_id < len(names):
                class_name = str(names[class_id])
                raw_class_name = str(names[raw_class_id]) if 0 <= raw_class_id < len(names) else str(raw_class_id)
            else:
                class_name = str(class_id)
                raw_class_name = str(raw_class_id)
            detections.append({
                "xyxy": [round(float(value), 2) for value in box],
                "conf": round(float(confidence), 4),
                "class_id": class_id,
                "raw_class_id": raw_class_id,
                "raw_name": raw_class_name,
                "name": class_name,
                "track_id": track_id,
            })

    height, width = frame.shape[:2]
    tracked_count = sum(item["track_id"] is not None for item in detections)

    # Maintain a target identity independently of ByteTrack's transient ID.
    memory_state = target_memory.update(detections, width, height)
    remembered_id = memory_state.get("active_track_id")
    if remembered_id is not None:
        selected_track_id = int(remembered_id)

    ibvs_result: dict[str, Any] = {
        "enabled": bool(ibvs_enabled),
        "target_found": False,
        "target_id": selected_track_id,
        "state": "disabled" if not ibvs_enabled else "waiting_for_target",
        "errors": {"x": None, "y": None, "scale": None},
        "command": {"forward_mps": 0.0, "right_mps": 0.0, "up_mps": 0.0},
    }
    if ibvs_enabled:
        selected_detection = next(
            (item for item in detections if item["track_id"] == selected_track_id),
            None,
        )
        if selected_detection is not None and selected_track_id is not None and memory_state.get("status") == "tracking":
            ibvs_result = ibvs_controller.compute(
                selected_detection["xyxy"], width, height, selected_track_id, altitude_m=flight_altitude_m
            )
        else:
            # Safety: predicted boxes are visualization-only. Never steer from them.
            ibvs_result = ibvs_controller.no_target(selected_track_id)
            if memory_state.get("status") in {"predicted", "searching"}:
                ibvs_result["state"] = "target_reacquiring"
            elif memory_state.get("status") == "lost":
                ibvs_result["state"] = "target_lost"

    return {
        "type": "result",
        "frame_width": width,
        "frame_height": height,
        "inference_ms": round(inference_ms, 1),
        "device": device_label(),
        "backend": "OpenVINO" if IS_OPENVINO_MODEL else "Ultralytics/PyTorch",
        "tracker": "ByteTrack",
        "detection_count": len(detections),
        "tracked_count": tracked_count,
        "selected_target_id": selected_track_id,
        "target_memory": memory_state,
        "ibvs": ibvs_result,
        "detections": detections,
    }


@app.websocket("/ws/inference")
async def inference_socket(websocket: WebSocket) -> None:
    global selected_track_id, ibvs_enabled, flight_altitude_m
    diagnostics: TrackingDiagnosticLogger | None = None
    frame_index = 0
    pending_client_frame_meta: dict[str, Any] | None = None

    if websocket_session_lock.locked():
        await websocket.accept()
        await websocket.send_json({
            "type": "error",
            "message": "ظ‡ظ†ط§ظƒ ط¬ظ„ط³ط© ظ…ط­ط§ظƒط§ط© ط£ط®ط±ظ‰ طھط³طھط®ط¯ظ… ByteTrack ط­ط§ظ„ظٹظ‹ط§. ط£ط؛ظ„ظ‚ ط§ظ„طµظپط­ط© ط§ظ„ط£ط®ط±ظ‰ ط«ظ… ط£ط¹ط¯ ط§ظ„ظ…ط­ط§ظˆظ„ط©.",
        })
        await websocket.close(code=1013)
        return

    await websocket_session_lock.acquire()
    try:
        await websocket.accept()
        diagnostics = TrackingDiagnosticLogger()
        selected_track_id = None
        ibvs_enabled = False
        ibvs_controller.reset()
        reset_tracker_state()
        await websocket.send_json({
            "type": "ready",
            "model_ready": model is not None,
            "model_name": MODEL_PATH.name,
            "device": device_label(),
            "backend": "OpenVINO" if IS_OPENVINO_MODEL else "Ultralytics/PyTorch",
            "tracker": "ByteTrack",
            "ibvs": "predictive speed-adaptive image IBVS with bounded dynamic altitude",
            "ibvs_enabled": ibvs_enabled,
            "message": model_error,
            "diagnostics_file": diagnostics.path.name,
            "target_memory_grace_seconds": target_memory.grace_seconds,
        })
        diagnostics.write_event("session_started", "WebSocket inference session opened")

        while True:
            incoming = await websocket.receive()
            if incoming.get("type") == "websocket.disconnect":
                break

            text_message = incoming.get("text")
            if text_message:
                try:
                    command = json.loads(text_message)
                except json.JSONDecodeError:
                    await websocket.send_json({"type": "error", "message": "ط±ط³ط§ظ„ط© طھط­ظƒظ… ط؛ظٹط± طµط§ظ„ط­ط©"})
                    continue

                command_type = command.get("type")
                if command_type == "frame_meta":
                    # Metadata is sent immediately before its matching binary JPEG.
                    # It lets the diagnostics distinguish browser/render delays from inference delays.
                    try:
                        pending_client_frame_meta = {
                            "seq": int(command.get("seq", 0)),
                            "capture_interval_ms": max(0.0, min(60000.0, float(command.get("capture_interval_ms", 0.0)))),
                            "draw_ms": max(0.0, min(60000.0, float(command.get("draw_ms", 0.0)))),
                            "blob_bytes": max(0, int(command.get("blob_bytes", 0))),
                            "source_width": max(0, int(command.get("source_width", 0))),
                            "source_height": max(0, int(command.get("source_height", 0))),
                        }
                    except (TypeError, ValueError):
                        pending_client_frame_meta = None
                elif command_type == "flight_telemetry":
                    try:
                        altitude = float(command.get("altitude_m", flight_altitude_m))
                        if np.isfinite(altitude):
                            flight_altitude_m = max(2.0, min(42.0, altitude))
                    except (TypeError, ValueError):
                        pass
                elif command_type == "reset_tracker":
                    reset_tracker_state()
                    if diagnostics:
                        diagnostics.write_event("tracker_reset", "ByteTrack and target memory reset")
                    selected_track_id = None
                    ibvs_enabled = False
                    ibvs_controller.reset()
                    await websocket.send_json({"type": "tracker_reset"})
                elif command_type == "select_target":
                    raw_id = command.get("track_id")
                    selected_track_id = int(raw_id) if raw_id is not None else None
                    target_memory.select(
                        selected_track_id,
                        xyxy=command.get("xyxy"),
                        class_id=command.get("class_id"),
                        class_name=command.get("name"),
                    )
                    if ibvs_enabled:
                        ibvs_controller.switch_target()
                    else:
                        ibvs_controller.reset()
                    if diagnostics:
                        diagnostics.write_event("target_selected", f"track_id={selected_track_id}")
                    await websocket.send_json({
                        "type": "target_selected",
                        "track_id": selected_track_id,
                        "ibvs_enabled": ibvs_enabled,
                    })
                elif command_type == "enable_ibvs":
                    if selected_track_id is None:
                        await websocket.send_json({
                            "type": "ibvs_status", "enabled": False,
                            "message": "ط§ط®طھط± ظ‡ط¯ظپظ‹ط§ ظ…ظ† ظ‚ط§ط¦ظ…ط© ByteTrack ط£ظˆظ„ظ‹ط§.",
                        })
                    elif model is None:
                        await websocket.send_json({
                            "type": "ibvs_status", "enabled": False,
                            "message": model_error or "ظ†ظ…ظˆط°ط¬ YOLO ط؛ظٹط± ط¬ط§ظ‡ط².",
                        })
                    else:
                        ibvs_enabled = True
                        ibvs_controller.reset()
                        await websocket.send_json({
                            "type": "ibvs_status", "enabled": True,
                            "target_id": selected_track_id,
                            "message": "طھظ… طھظپط¹ظٹظ„ ط§ظ„طھط­ظƒظ… ط§ظ„ط¨طµط±ظٹ ظ„ظ„ظ‡ط¯ظپ ط§ظ„ظ…ط®طھط§ط±.",
                        })
                elif command_type == "disable_ibvs":
                    ibvs_enabled = False
                    ibvs_controller.reset()
                    await websocket.send_json({
                        "type": "ibvs_status", "enabled": False,
                        "message": "طھظ… ط¥ظٹظ‚ط§ظپ ط§ظ„طھط­ظƒظ… ط§ظ„ط¢ظ„ظٹ. ط§ظ„طھط­ظƒظ… ط§ظ„ظٹط¯ظˆظٹ ظ…طھط§ط­.",
                    })
                continue

            image_bytes = incoming.get("bytes")
            if not image_bytes:
                continue
            if model is None:
                await websocket.send_json({"type": "error", "message": model_error or "YOLO model is not loaded"})
                continue

            frame_index += 1
            client_frame_meta = pending_client_frame_meta
            pending_client_frame_meta = None
            frame_received_monotonic = time.monotonic()
            encoded = np.frombuffer(image_bytes, dtype=np.uint8)
            frame = cv2.imdecode(encoded, cv2.IMREAD_COLOR)
            if frame is None:
                if diagnostics:
                    diagnostics.write_event("decode_error", "cv2.imdecode returned None", frame_index)
                await websocket.send_json({"type": "error", "message": "طھط¹ط°ط± ظپظƒ طھط±ظ…ظٹط² طµظˆط±ط© ط§ظ„ظƒط§ظ…ظٹط±ط§"})
                continue
            try:
                result = await asyncio.to_thread(infer_frame, frame)
                if diagnostics:
                    diagnostics.write_frame(
                        frame_index,
                        result,
                        client_meta=client_frame_meta,
                        received_monotonic=frame_received_monotonic,
                    )
                    if (result.get("target_memory") or {}).get("reassociated"):
                        memory = result["target_memory"]
                        diagnostics.write_event(
                            "target_reassociated",
                            f"{memory.get('previous_track_id')} -> {memory.get('active_track_id')}",
                            frame_index,
                        )
                await websocket.send_json(result)
            except Exception as exc:
                if diagnostics:
                    diagnostics.write_event("inference_error", str(exc), frame_index)
                await websocket.send_json({"type": "error", "message": f"ظپط´ظ„ ط§ظ„ظƒط´ظپ ظˆط§ظ„طھطھط¨ط¹: {exc}"})
    except WebSocketDisconnect:
        print("[WS] Frontend disconnected")
        if diagnostics:
            diagnostics.write_event("session_disconnected", "Frontend WebSocket disconnected", frame_index)
    except Exception as exc:
        print(f"[WS] Connection error: {exc}")
        try:
            await websocket.close(code=1011)
        except Exception:
            pass
    finally:
        ibvs_enabled = False
        ibvs_controller.reset()
        reset_tracker_state()
        selected_track_id = None
        target_memory.reset()
        if diagnostics:
            diagnostics.write_event("session_ended", "Inference session closed", frame_index)
            diagnostics.close()
        websocket_session_lock.release()

