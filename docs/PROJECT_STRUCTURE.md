# Project Structure

This document describes the main components of the repository and where to make changes.

## Top-level layout

| Path | Responsibility |
| --- | --- |
| \`index.html\` | Browser entry point and simulator interface |
| \`css/style.css\` | Interface layout, styling, and responsive rules |
| \`js/\` | 3D scene, drone behavior, controls, browser inference, and model loading |
| \`assets/models/\` | 3D model manifest, source records, and license information |
| \`backend/\` | Optional Python inference server and control components |
| \`configs/\` | ByteTrack configuration |
| \`models/\` | Local model weights; large binaries are intentionally ignored by Git |
| \`scripts/\` | Windows launch/stop scripts and website asset preparation/verification |
| \`desktop/\` | Windows desktop controller and PyInstaller build script |
| \`installer/\` | Inno Setup definition for the Windows installer |
| \`docs/\` | Project documentation |
| \`.github/workflows/deploy.yml\` | Browser website build and GitHub Pages deployment |

## Browser application

| File | Responsibility |
| --- | --- |
| \`js/main.js\` | Initializes the Three.js scene and coordinates the render loop |
| \`js/world.js\` | Builds the city environment |
| \`js/vehicles.js\` | Creates and updates vehicles and pedestrians |
| \`js/drone.js\` | Drone model and movement behavior |
| \`js/camera.js\` | Simulated camera setup |
| \`js/controls.js\` | Keyboard and on-screen controls |
| \`js/inference.js\` | Browser detection workflow, tracking, target selection, and visual-servoing interface |
| \`js/browserYolo.js\` | ONNX Runtime Web setup and YOLO inference |
| \`js/modelAssets.js\` | Loads the 3D models used by the scene |

The published website runs the ONNX model on the visitor's device. It prefers WebGPU when available and falls back to WASM. Its tracker is implemented in the browser and is separate from ByteTrack.

## Optional Python backend

- \`backend/server.py\` exposes the local FastAPI and WebSocket services.
- \`backend/config.py\` reads model, inference, device, and tracker settings from environment variables.
- \`backend/control/ibvs.py\` contains the IBVS controller.
- \`backend/control/target_memory.py\` manages target continuity.
- \`backend/control/class_consensus.py\` stabilizes target class labels.
- \`configs/bytetrack_custom.yaml\` contains the ByteTrack settings.
- \`requirements-local.txt\` lists the standard local backend dependencies.
- \`requirements.txt\` also includes OpenVINO for setups that use the Intel inference path.

The local backend is not required by GitHub Pages. The Windows launcher starts the backend and the local static web server together.

## Windows desktop application

- \`desktop/visdrone_app.py\` provides the desktop control panel.
- \`desktop/build_windows.ps1\` builds the desktop executable with PyInstaller.
- \`desktop/requirements-build.txt\` contains the build dependency.
- \`installer/VisDrone3D.iss\` defines the Inno Setup installer.
- \`scripts/run_visdrone.ps1\` starts the local backend and frontend.
- \`scripts/stop_visdrone.ps1\` stops only the processes started by the project.

The desktop executable is a controller, not a self-contained copy of the AI runtime. The installer places the application and project files together. The first run downloads model weights and missing 3D assets.

## Asset and deployment workflow

1. \`assets/models/PHASE19_ASSET_MANIFEST.json\` records the expected 3D model sources, sizes, and SHA-256 hashes.
2. \`scripts/prepare_pages_assets.mjs\` downloads and verifies the GLB files for the website build.
3. \`scripts/verify_pages_assets.mjs\` checks the built website, ONNX model, GLB files, and checksums.
4. \`.github/workflows/deploy.yml\` uploads the verified website artifact and deploys it to GitHub Pages when a change is pushed to \`main\`.

The website workflow does not build or publish the Windows installer.

## Where to make changes

- Interface and styling: \`index.html\`, \`css/style.css\`
- City and vehicles: \`js/world.js\`, \`js/vehicles.js\`
- Drone, camera, and controls: \`js/drone.js\`, \`js/camera.js\`, \`js/controls.js\`
- Browser inference and tracking: \`js/inference.js\`, \`js/browserYolo.js\`
- 3D model loading: \`js/modelAssets.js\`, \`assets/models/\`
- Python inference and ByteTrack: \`backend/\`, \`configs/\`
- Windows startup and shutdown: \`scripts/\`, \`desktop/\`, \`installer/\`
- Website validation and deployment: \`scripts/prepare_pages_assets.mjs\`, \`scripts/verify_pages_assets.mjs\`, \`.github/workflows/deploy.yml\`
