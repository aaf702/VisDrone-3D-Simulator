# VisDrone 3D Simulator

A browser based urban drone simulation with a Python vision backend. It combines a Three.js city scene, YOLO object detection, ByteTrack tracking, and an image based visual servoing (IBVS) controller for simulated target following.

## Features

- 3D city scene with moving traffic, pedestrians, and a controllable drone camera.
- Camera frames sent to a FastAPI backend for YOLO inference and ByteTrack.
- Selectable tracked targets with IDs and live tracking telemetry.
- IBVS calculates virtual corrections to keep a selected target near the camera center.
- Optional OpenVINO model support for compatible Intel hardware.
- Optional local GLB models for vehicles, pedestrians, and the quadcopter, with procedural fallbacks.

> This is a simulation and visualization project. IBVS outputs are virtual commands; the project does not control a physical drone or connect to a flight controller.

## Repository layout

- `backend/` — FastAPI inference service, tracking, target memory, and IBVS controller.
- `js/`, `css/`, `index.html` — browser simulation and interface.
- `configs/` — custom ByteTrack settings.
- `assets/` — optional 3D models and Basis transcoder installed by the asset script.
- `models/` — local model weights; intentionally excluded from Git.
- `docs/history/` — change logs and notes from earlier project phases.
- Windows launch and optional asset install/restore scripts are in the repository root.

## Requirements

- Windows 10 or later.
- Python supported by the packages in `requirements.txt`.
- A browser with WebGL2 support.
- A trained YOLO model for detection and tracking.
- Internet access only when installing the optional 3D assets.

## Setup

Clone the repository, then open PowerShell in the project folder:

```powershell
py -m venv .venv
.\.venv\Scripts\python.exe -m pip install --upgrade pip
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
```

Place your model in one of these locations:

- `models/best_openvino_model/` with its OpenVINO model files, or
- `models/best.pt`.

The model weights are not included. The backend uses the OpenVINO directory when present; otherwise it looks for `models/best.pt`. Override the location with `YOLO_MODEL_PATH` if needed. See [models/README.txt](models/README.txt).

### Optional 3D models

The app has procedural fallbacks, so it can run without the imported GLB assets. To install the Phase 19 models and local Basis transcoder, run:

```powershell
powershell -ExecutionPolicy Bypass -File .\Install_Phase19_3D_Models.ps1
```

The installer downloads the listed assets, checks their file signatures, records source and SHA-256 information, and creates a local backup before applying them. See [asset sources and licenses](docs/ASSET_SOURCES.md).

## Online demo

The GitHub Actions workflow in `.github/workflows/deploy.yml` publishes the static simulator to GitHub Pages. After setting the repository's Pages source to **GitHub Actions**, the demo is available at `https://aaf702.github.io/VisDrone-3D-Simulator/` after the first deployment completes.

The hosted demo includes the moving city scene and manual drone controls. YOLO, ByteTrack, and IBVS need the Python backend, so they are disabled in the static hosted preview. Run the backend locally to use those features.
## Run

Start the backend in one PowerShell window:

```powershell
.\.venv\Scripts\python.exe -m uvicorn backend.server:app --host 127.0.0.1 --port 8000
```

Start the frontend from the repository root in a second window:

```powershell
python -m http.server 8080 --bind 127.0.0.1
```

Open [http://127.0.0.1:8080](http://127.0.0.1:8080). Start detection and tracking, select a tracked target, then enable IBVS to view simulated correction output.

You can also use `START_BACKEND_WINDOWS.bat`, `START_BACKEND_OPENVINO_WINDOWS.bat`, and `START_FRONTEND_WINDOWS.bat`. Set `YOLO_MODEL_PATH` and `YOLO_DEVICE` before starting the backend when your model or device differs from the defaults.

## Tests

Run the controller tests from the repository root:

```powershell
.\.venv\Scripts\python.exe -m backend.control.test_ibvs
.\.venv\Scripts\python.exe -m backend.control.test_class_consensus
.\.venv\Scripts\python.exe -m unittest backend.control.test_target_memory -v
```

These tests cover controller and tracking helper behavior. They do not validate a live camera session or the user's model.

## Configuration

The backend reads these environment variables (defaults are in `backend/config.py`):

- `YOLO_MODEL_PATH` — model file or OpenVINO model directory.
- `YOLO_DEVICE` — inference device selected by Ultralytics.
- `YOLO_IMGSZ`, `YOLO_CONF`, `YOLO_TRACK_CONF`, and `YOLO_MAX_DET` — inference settings.
- `YOLO_TRACKER_CONFIG` — ByteTrack YAML path.
- `YOLO_CPU_THREADS` and `YOLO_WARMUP` — CPU and startup settings.

## Project status

YOLO, ByteTrack, and simulated IBVS are included. The controller produces bounded virtual corrections from image-space target error and tracking history. MAVLink, ROS 2, ArduPilot SITL, and physical flight control are outside the current implementation.