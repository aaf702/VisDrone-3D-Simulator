import os
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[1]
MODELS_DIR = PROJECT_ROOT / "models"
CONFIG_DIR = PROJECT_ROOT / "configs"

# Prefer the exported OpenVINO IR when it exists; otherwise retain the original .pt path.
DEFAULT_OPENVINO_PATH = MODELS_DIR / "best_openvino_model"
DEFAULT_PT_PATH = MODELS_DIR / "best.pt"
_raw_model_path = os.getenv("YOLO_MODEL_PATH", "").strip()
if _raw_model_path:
    _candidate = Path(_raw_model_path).expanduser()
    MODEL_PATH = (_candidate if _candidate.is_absolute() else PROJECT_ROOT / _candidate).resolve()
elif DEFAULT_OPENVINO_PATH.is_dir():
    MODEL_PATH = DEFAULT_OPENVINO_PATH.resolve()
else:
    MODEL_PATH = DEFAULT_PT_PATH.resolve()

IS_OPENVINO_MODEL = MODEL_PATH.is_dir()
IMAGE_SIZE = int(os.getenv("YOLO_IMGSZ", "512"))
CONFIDENCE = float(os.getenv("YOLO_CONF", "0.25"))
# Lower threshold preserves ByteTrack's low-score association stage.
TRACK_CONFIDENCE = float(os.getenv("YOLO_TRACK_CONF", "0.05"))
MAX_DETECTIONS = int(os.getenv("YOLO_MAX_DET", "40"))
TRACKER_CONFIG = Path(os.getenv("YOLO_TRACKER_CONFIG", str(CONFIG_DIR / "bytetrack_custom.yaml")))
if not TRACKER_CONFIG.is_absolute():
    TRACKER_CONFIG = PROJECT_ROOT / TRACKER_CONFIG
TRACKER_CONFIG = TRACKER_CONFIG.resolve()

# Ultralytics uses "xpu" for OpenVINO models on Intel GPU.
_default_device = "xpu" if IS_OPENVINO_MODEL else ""
DEVICE = os.getenv("YOLO_DEVICE", _default_device).strip() or None
CPU_THREADS = int(os.getenv("YOLO_CPU_THREADS", "4"))
WARMUP = os.getenv("YOLO_WARMUP", "1").strip().lower() not in {"0", "false", "no"}
