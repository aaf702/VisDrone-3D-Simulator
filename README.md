# VisDrone 3D Simulator

A browser-based 3D drone simulator with an interactive city, simulated flight controls, and real-time computer vision.

**Live website:** https://aaf702.github.io/VisDrone-3D-Simulator/

The published website runs in the browser. Visitors do not need to install a desktop application, start a Python backend, or configure an AI environment.

## Explore the simulator

- **3D environment:** A city scene with moving vehicles and pedestrians.
- **Drone flight:** Manual movement, altitude and rotation controls, plus an onboard simulated camera.
- **Object detection:** YOLO11s runs in the browser through ONNX Runtime Web.
- **Tracking:** Select detected objects and follow their movement.
- **Visual servoing:** IBVS adjusts the simulated drone to follow the selected target.
- **Browser acceleration:** WebGPU is used when supported; WebAssembly (WASM) is the fallback.

## Getting started

1. Open the [live website](https://aaf702.github.io/VisDrone-3D-Simulator/).
2. Allow the 3D scene and computer-vision model to initialize.
3. Select **تشغيل YOLO + التتبع** to start detection.
4. Select a detection in the camera view to track it. Use the IBVS control to enable automatic simulated following.

No manual model or 3D asset installation is required. The website retrieves the files it needs from the published site.

## Flight controls

| Key | Action |
| --- | --- |
| `W` / `↑` | Move forward |
| `S` / `↓` | Move backward |
| `A` / `←` | Move left |
| `D` / `→` | Move right |
| `R` | Increase altitude |
| `F` | Decrease altitude |
| `J` | Rotate left |
| `L` | Rotate right |

On-screen controls are also available. Drag inside the 3D view to rotate the camera and use the mouse wheel to zoom.

## How it works

- **Three.js** renders the city, vehicles, pedestrians, drone, and simulated camera.
- **YOLO11s + ONNX Runtime Web** perform object detection on the visitor's device.
- **Browser-side tracking** maintains object tracks and supports target selection.
- **IBVS** uses image-space target error to guide the simulated drone.
- **WebGPU / WASM** provide browser inference execution, depending on device support.

The website does not require the optional Python/ByteTrack execution path. This repository is intentionally focused on the browser application.

## Repository structure

| Path | Purpose |
| --- | --- |
| `index.html` | Website entry point and simulator interface |
| `css/style.css` | Layout, styling, and responsive behavior |
| `js/main.js` | Initializes the scene and coordinates the application |
| `js/world.js` | Builds the 3D city environment |
| `js/vehicles.js` | Vehicle and pedestrian behavior |
| `js/drone.js`, `js/camera.js` | Drone and simulated camera |
| `js/controls.js` | Keyboard and on-screen flight controls |
| `js/browserYolo.js` | Browser-based YOLO and ONNX Runtime Web |
| `js/inference.js` | Detection, tracking, target selection, and IBVS integration |
| `js/modelAssets.js` | 3D model loading |
| `assets/models/` | 3D asset manifest, source records, and license information |
| `scripts/` | Website build-asset preparation and validation |
| `.github/workflows/deploy.yml` | GitHub Pages build and deployment |

See [docs/PROJECT_STRUCTURE.md](docs/PROJECT_STRUCTURE.md) for a focused map of the website code.

## Build and deployment

GitHub Actions builds and validates the static website. The workflow prepares the browser ONNX model and the required GLB assets, verifies their expected files and checksums, then publishes the verified site to GitHub Pages when changes are pushed to `main`.

The scripts in `scripts/` are used by this website workflow; they are not user-facing installers or local setup tools. Pull requests run the build and validation steps without publishing the live website.

To preview the site locally, serve the repository root with any static HTTP server. For example:

```bash
python -m http.server 8080
```

Then open http://localhost:8080/. Do not open `index.html` directly from the file system because the site uses JavaScript modules and fetch requests. This is only a static web server; no Python AI backend is involved.

## Scope and limitations

- This is a simulation. IBVS does not control a physical drone.
- The detector is trained for VisDrone object categories and is not a general-purpose detector.
- Inference speed depends on the visitor's browser and hardware. WASM fallback may be slower than WebGPU.
- An internet connection is needed for the website to retrieve its model and scene assets.
