@echo off
cd /d "%~dp0"
set YOLO_MODEL_PATH=models\best_openvino_model
set YOLO_DEVICE=xpu
set YOLO_IMGSZ=512
set YOLO_CONF=0.25
set YOLO_TRACK_CONF=0.05
set YOLO_MAX_DET=40
set YOLO_TRACKER_CONFIG=configs\bytetrack_custom.yaml
set YOLO_WARMUP=1
.venv\Scripts\python.exe -m uvicorn backend.server:app --host 127.0.0.1 --port 8000
pause
