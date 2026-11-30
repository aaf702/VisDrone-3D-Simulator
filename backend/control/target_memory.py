from __future__ import annotations

import math
import time
from typing import Any


class TargetMemory:
    """Keep a selected visual target stable across brief ByteTrack ID dropouts.

    Re-association is deliberately conservative: it is limited by time, class,
    predicted position, box scale, and ambiguity between competing candidates.
    Predicted boxes are display-only and must never be passed to IBVS.
    """

    VEHICLE_CLASSES = {"car", "van", "truck", "bus"}
    PERSON_CLASSES = {"pedestrian", "people", "person"}

    def __init__(self, grace_seconds: float = 3.5) -> None:
        self.grace_seconds = max(0.25, float(grace_seconds))
        self.reset()

    def reset(self) -> None:
        self.active_track_id: int | None = None
        self.original_track_id: int | None = None
        self.class_id: int | None = None
        self.class_name: str | None = None
        self.last_box: list[float] | None = None
        self.last_seen_at: float | None = None
        self.last_observed_at: float | None = None
        self.velocity_x = 0.0
        self.velocity_y = 0.0
        self.status = "unselected"

    @staticmethod
    def _valid_box(box: Any) -> list[float] | None:
        if not isinstance(box, (list, tuple)) or len(box) != 4:
            return None
        try:
            values = [float(value) for value in box]
        except (TypeError, ValueError):
            return None
        if not all(math.isfinite(value) for value in values):
            return None
        if values[2] <= values[0] or values[3] <= values[1]:
            return None
        return values

    @staticmethod
    def _center(box: list[float]) -> tuple[float, float]:
        return ((box[0] + box[2]) * 0.5, (box[1] + box[3]) * 0.5)

    @staticmethod
    def _area(box: list[float]) -> float:
        return max(1.0, (box[2] - box[0]) * (box[3] - box[1]))

    @staticmethod
    def _iou(a: list[float], b: list[float]) -> float:
        ix1, iy1 = max(a[0], b[0]), max(a[1], b[1])
        ix2, iy2 = min(a[2], b[2]), min(a[3], b[3])
        intersection = max(0.0, ix2 - ix1) * max(0.0, iy2 - iy1)
        union = TargetMemory._area(a) + TargetMemory._area(b) - intersection
        return intersection / max(1.0, union)

    @classmethod
    def _classes_compatible(cls, stored_id: int | None, stored_name: str | None, candidate: dict[str, Any]) -> bool:
        candidate_id = candidate.get("class_id")
        candidate_name = str(candidate.get("name") or "").strip().lower()
        source_name = str(stored_name or "").strip().lower()
        if stored_id is None:
            return True
        try:
            if candidate_id is not None and int(candidate_id) == int(stored_id):
                return True
        except (TypeError, ValueError):
            pass
        if source_name and candidate_name and source_name == candidate_name:
            return True
        if source_name in cls.VEHICLE_CLASSES and candidate_name in cls.VEHICLE_CLASSES:
            return True
        if source_name in cls.PERSON_CLASSES and candidate_name in cls.PERSON_CLASSES:
            return True
        return False

    def select(
        self,
        track_id: int | None,
        xyxy: Any = None,
        class_id: int | None = None,
        class_name: str | None = None,
        now: float | None = None,
    ) -> None:
        self.reset()
        if track_id is None:
            return
        self.active_track_id = int(track_id)
        self.original_track_id = int(track_id)
        self.class_id = int(class_id) if class_id is not None else None
        self.class_name = str(class_name) if class_name else None
        current = time.monotonic() if now is None else float(now)
        box = self._valid_box(xyxy)
        if box is not None:
            self.last_box = box
            self.last_seen_at = current
            self.last_observed_at = current
            self.status = "tracking"
        else:
            self.status = "waiting"

    def _predicted_box(self, age: float, frame_width: int, frame_height: int) -> list[float] | None:
        if self.last_box is None:
            return None
        x1, y1, x2, y2 = self.last_box
        shift_x = self.velocity_x * age
        shift_y = self.velocity_y * age
        predicted = [x1 + shift_x, y1 + shift_y, x2 + shift_x, y2 + shift_y]
        # Keep a partially visible ghost on screen, without changing the actual track geometry.
        predicted[0] = max(0.0, min(float(frame_width), predicted[0]))
        predicted[2] = max(0.0, min(float(frame_width), predicted[2]))
        predicted[1] = max(0.0, min(float(frame_height), predicted[1]))
        predicted[3] = max(0.0, min(float(frame_height), predicted[3]))
        return predicted if predicted[2] > predicted[0] and predicted[3] > predicted[1] else None

    def _observe(self, detection: dict[str, Any], now: float) -> None:
        box = self._valid_box(detection.get("xyxy"))
        if box is None:
            return
        if self.last_box is not None and self.last_seen_at is not None:
            dt = now - self.last_seen_at
            if 0.02 <= dt <= 2.5:
                old_x, old_y = self._center(self.last_box)
                new_x, new_y = self._center(box)
                raw_vx = (new_x - old_x) / dt
                raw_vy = (new_y - old_y) / dt
                # Bound noisy apparent motion; velocity is for association display only.
                raw_vx = max(-1800.0, min(1800.0, raw_vx))
                raw_vy = max(-1800.0, min(1800.0, raw_vy))
                self.velocity_x = 0.45 * raw_vx + 0.55 * self.velocity_x
                self.velocity_y = 0.45 * raw_vy + 0.55 * self.velocity_y
        self.last_box = box
        self.last_seen_at = now
        self.last_observed_at = now
        if detection.get("class_id") is not None and self.class_id is None:
            self.class_id = int(detection["class_id"])
        if detection.get("name") and not self.class_name:
            self.class_name = str(detection["name"])

    def _choose_reassociation(
        self,
        detections: list[dict[str, Any]],
        predicted: list[float],
        age: float,
        frame_width: int,
        frame_height: int,
    ) -> dict[str, Any] | None:
        target_width = max(1.0, predicted[2] - predicted[0])
        target_height = max(1.0, predicted[3] - predicted[1])
        target_diag = math.hypot(target_width, target_height)
        frame_diag = math.hypot(frame_width, frame_height)
        max_distance = max(20.0, target_diag * 0.90) + frame_diag * (0.012 + 0.018 * age / self.grace_seconds)
        predicted_x, predicted_y = self._center(predicted)
        ranked: list[tuple[float, dict[str, Any]]] = []

        for candidate in detections:
            candidate_id = candidate.get("track_id")
            if candidate_id is None:
                continue
            try:
                candidate_id = int(candidate_id)
            except (TypeError, ValueError):
                continue
            if candidate_id == self.active_track_id:
                continue
            if not self._classes_compatible(self.class_id, self.class_name, candidate):
                continue
            box = self._valid_box(candidate.get("xyxy"))
            if box is None:
                continue

            area_ratio = self._area(box) / self._area(predicted)
            if area_ratio < 0.40 or area_ratio > 2.50:
                continue
            candidate_x, candidate_y = self._center(box)
            distance = math.hypot(candidate_x - predicted_x, candidate_y - predicted_y)
            if distance > max_distance:
                continue

            iou_score = self._iou(predicted, box)
            center_score = max(0.0, 1.0 - distance / max_distance)
            scale_score = math.exp(-abs(math.log(max(1e-6, area_ratio))))
            score = 0.58 * iou_score + 0.27 * center_score + 0.15 * scale_score
            ranked.append((score, candidate))

        if not ranked:
            return None
        ranked.sort(key=lambda item: item[0], reverse=True)
        best_score, best_candidate = ranked[0]
        if best_score < 0.30:
            return None
        # If two plausible objects are close in score, prefer a safe pause over an ID switch.
        if len(ranked) > 1 and best_score - ranked[1][0] < 0.10:
            return None
        return best_candidate

    def update(
        self,
        detections: list[dict[str, Any]],
        frame_width: int,
        frame_height: int,
        now: float | None = None,
    ) -> dict[str, Any]:
        current = time.monotonic() if now is None else float(now)
        result: dict[str, Any] = {
            "status": self.status,
            "active_track_id": self.active_track_id,
            "predicted_xyxy": None,
            "last_known_xyxy": None,
            "age_ms": 0,
            "reassociated": False,
            "previous_track_id": None,
        }
        if self.active_track_id is None:
            result["status"] = "unselected"
            return result

        direct = next(
            (item for item in detections if item.get("track_id") is not None and int(item["track_id"]) == self.active_track_id),
            None,
        )
        if direct is not None:
            self._observe(direct, current)
            self.status = "tracking"
            result.update(status=self.status, active_track_id=self.active_track_id)
            return result

        if self.last_seen_at is None or self.last_box is None:
            self.status = "waiting"
            result.update(status=self.status, active_track_id=self.active_track_id)
            return result

        age = max(0.0, current - self.last_seen_at)
        result["age_ms"] = round(age * 1000.0)
        if age <= self.grace_seconds:
            # Keep the last observed rectangle available for a clearly labelled
            # stale/last-known overlay while searching. It is never a detection
            # and must never be sent to IBVS.
            result["last_known_xyxy"] = [round(value, 2) for value in self.last_box]
        if age > self.grace_seconds:
            self.status = "lost"
            result.update(status=self.status, active_track_id=self.active_track_id)
            return result

        predicted = self._predicted_box(age, frame_width, frame_height)
        if predicted is not None:
            candidate = self._choose_reassociation(detections, predicted, age, frame_width, frame_height)
            if candidate is not None:
                previous_id = self.active_track_id
                self.active_track_id = int(candidate["track_id"])
                self._observe(candidate, current)
                self.status = "tracking"
                result.update(
                    status=self.status,
                    active_track_id=self.active_track_id,
                    reassociated=True,
                    previous_track_id=previous_id,
                )
                return result

        # Show a ghost only while short-horizon motion prediction is still useful.
        # Keep searching for a longer interval, but do not imply that the stale
        # extrapolated location remains trustworthy.
        if age <= 0.35 and predicted is not None:
            self.status = "predicted"
            visible_prediction = self._predicted_box(age, frame_width, frame_height)
        else:
            self.status = "searching"
            visible_prediction = None
        result.update(
            status=self.status,
            active_track_id=self.active_track_id,
            predicted_xyxy=[round(value, 2) for value in visible_prediction] if visible_prediction is not None else None,
        )
        return result
