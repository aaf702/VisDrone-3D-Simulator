# VisDrone 3D Simulator

An interactive 3D drone simulation that combines a Three.js city environment with computer-vision-based object detection, tracking, and visual-servoing experiments.

**Live demo:** https://aaf702.github.io/VisDrone-3D-Simulator/

## Overview

- **3D simulation:** A browser-based city environment with a controllable drone, vehicles, pedestrians, and a simulated camera.
- **Object detection:** YOLO11s exported to ONNX and executed in the browser with ONNX Runtime Web.
- **Browser acceleration:** WebGPU is used when supported; WebAssembly (WASM) is the fallback.
- **Browser tracking:** The published website uses the tracker implemented in \`js/inference.js\`.
- **Visual servoing:** IBVS logic is integrated into the simulation to demonstrate target-following behavior.
- **Optional local backend:** FastAPI, YOLO, ByteTrack, and IBVS are available for local Windows development and experiments.
- **Optional Windows desktop controller:** A small desktop application can start, stop, and monitor the local services.

> **Important:** The published GitHub Pages website runs inference in the browser and does not use the Python backend or ByteTrack. The local Python application uses the backend implementation, including ByteTrack. These are two separate execution paths.

## Choose how to run the project

### 1. Open the published website

Visit the [live demo](https://aaf702.github.io/VisDrone-3D-Simulator/). Wait for the scene to load, then start detection from the computer-vision panel.

The browser downloads the ONNX model and runtime dependencies. Inference runs on the visitor's device; no Python backend is required for this mode.

### 2. Run the local Windows simulator with ByteTrack

From the repository root, double-click:

\`\`\`bat
START_LOCAL_APP.bat
\`\`\`

The launcher:

1. Prepares a Python 3.11 virtual environment.
2. Downloads the required YOLO weights if they are not already present and verifies the downloaded file.
3. Downloads any missing 3D models and verifies their sizes and SHA-256 hashes against the asset manifest.
4. Installs the packages listed in \`requirements-local.txt\`.
5. Starts the FastAPI backend and local web server.
6. Opens the simulator at http://127.0.0.1:8080/.

To stop the services started by the launcher, run:

\`\`\`bat
STOP_LOCAL_APP.bat
\`\`\`

The launcher is intended for Windows. The downloaded model weights and GLB assets are stored locally and are intentionally excluded from Git.

### 3. Build the Windows desktop controller

The desktop controller is an optional GUI for managing the local backend and web server. It does not replace the simulator or AI components.

See [desktop/README.md](desktop/README.md) for the build and installer instructions. The installer is built locally with Inno Setup; the current GitHub Actions workflow builds and deploys the website only.

### 4. Serve the browser-only version locally

To test the static website without the Python AI backend, run a local HTTP server from the repository root:

\`\`\`bash
python -m http.server 8080
\`\`\`

Open http://localhost:8080/ in a browser. Do not open \`index.html\` directly from the file system because the application uses JavaScript modules and fetch requests.

## Controls

| Key | Action |
| --- | --- |
| \`W\` / \`↑\` | Move forward |
| \`S\` / \`↓\` | Move backward |
| \`A\` / \`←\` | Move left |
| \`D\` / \`→\` | Move right |
| \`R\` | Increase altitude |
| \`F\` | Decrease altitude |
| \`J\` | Rotate left |
| \`L\` | Rotate right |

The on-screen controls are also available. Drag inside the 3D view to adjust the camera and use the mouse wheel to zoom.

## Repository layout

| Path | Purpose |
| --- | --- |
| \`index.html\` | Main simulator page |
| \`css/\` | Interface styling |
| \`js/\` | Three.js scene, drone controls, browser inference, and model loading |
| \`assets/models/\` | 3D asset manifest, source information, and license notes |
| \`backend/\` | Optional FastAPI inference and WebSocket backend |
| \`backend/control/\` | IBVS, target memory, class consensus, and related tests |
| \`configs/\` | ByteTrack configuration |
| \`models/\` | Local model weights; model binaries are not committed |
| \`scripts/\` | Windows launch/stop scripts and website asset preparation/verification |
| \`desktop/\` | Windows desktop controller and build instructions |
| \`installer/\` | Inno Setup installer definition |
| \`docs/\` | Project structure and technical documentation |
| \`.github/workflows/\` | GitHub Actions website build and deployment |

For a more detailed map, see [docs/PROJECT_STRUCTURE.md](docs/PROJECT_STRUCTURE.md).

## Models and assets

- The website workflow downloads \`best.pt\` from the linked [VisDrone Object Detection and Tracking repository](https://github.com/aaf702/VisDrone-Object-Detection-Tracking), exports it to ONNX, and places the result in the Pages build artifact.
- The local Windows launcher downloads the Python model weights separately and verifies the expected file.
- The nine GLB assets are downloaded from their recorded sources. Their licenses, expected sizes, and SHA-256 hashes are documented in [assets/models/SOURCES.md](assets/models/SOURCES.md) and [assets/models/PHASE19_ASSET_MANIFEST.json](assets/models/PHASE19_ASSET_MANIFEST.json).
- Model binaries and downloaded GLB files are excluded from Git to keep the repository small.

The browser model uses a fixed input size of \`512×512\`. Changing the input dimensions requires exporting and validating a compatible ONNX model.

## Development and tests

Install the local backend dependencies with:

\`\`\`bash
python -m pip install -r requirements-local.txt
\`\`\`

Run the backend tests with:

\`\`\`bash
python -m unittest discover -s backend/control -p "test_*.py"
\`\`\`

For Windows startup troubleshooting, inspect the logs under \`.visdrone-runtime/\`. The desktop controller also displays the service status and recent logs.

## GitHub Pages deployment

The workflow in \`.github/workflows/deploy.yml\` builds and validates the browser website. Pull requests run the build job; pushes to \`main\` build and deploy the site.

In the repository settings, set **Settings → Pages → Build and deployment → Source** to **GitHub Actions**.

Live site: https://aaf702.github.io/VisDrone-3D-Simulator/

## Scope and limitations

- This is a simulation. IBVS does not control a physical drone.
- The model is trained for the VisDrone object categories; it is not a general-purpose detector.
- Browser inference performance depends on the visitor's device and browser. WASM fallback may be slower than WebGPU.
- The first run requires an internet connection to retrieve the model, runtime dependencies, and missing 3D assets.
