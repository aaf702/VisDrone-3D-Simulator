# Website Project Structure

This repository contains the browser-based VisDrone 3D Simulator and the files required to publish it on GitHub Pages.

## Website files

| Path | Responsibility |
| --- | --- |
| `index.html` | Main page, interface, and module entry point |
| `css/style.css` | Website layout, visual styling, and responsive rules |
| `js/main.js` | Initializes Three.js and coordinates the render loop |
| `js/world.js` | Creates the city environment |
| `js/vehicles.js` | Creates and updates vehicles and pedestrians |
| `js/drone.js` | Drone model and flight behavior |
| `js/camera.js` | Simulated onboard camera |
| `js/controls.js` | Keyboard and on-screen controls |
| `js/browserYolo.js` | YOLO inference through ONNX Runtime Web |
| `js/inference.js` | Detection flow, tracking, target selection, and IBVS behavior |
| `js/modelAssets.js` | Loads the GLB models used by the scene |
| `assets/models/` | Asset manifest, source URLs, and license records |

## Browser execution

The published site runs the object-detection model on the visitor's device. WebGPU is preferred when available, with WASM as a fallback. Tracking and IBVS are part of the browser application.

The public website does not depend on a Python inference server, ByteTrack service, desktop controller, or Windows installer.

## Website build and publishing

| Path | Responsibility |
| --- | --- |
| `.github/workflows/deploy.yml` | Builds, validates, and deploys the GitHub Pages website |
| `scripts/prepare_pages_assets.mjs` | Prepares the pinned GLB assets for the Pages build |
| `scripts/verify_pages_assets.mjs` | Verifies website files, ONNX model, GLB files, and checksums |
| `assets/models/PHASE19_ASSET_MANIFEST.json` | Records the expected asset sources, sizes, and SHA-256 hashes |
| `assets/models/SOURCES.md` | Records source and license information |

The preparation and verification scripts are build tools used by GitHub Actions. They are not manual installation steps. The workflow creates a complete static-site artifact and deploys it to GitHub Pages after successful validation.

## Where to make website changes

- Interface text and page structure: `index.html`
- Appearance and responsive layout: `css/style.css`
- City, traffic, and pedestrians: `js/world.js`, `js/vehicles.js`
- Drone and camera: `js/drone.js`, `js/camera.js`
- Flight controls: `js/controls.js`
- Object detection and tracking: `js/browserYolo.js`, `js/inference.js`
- 3D models: `js/modelAssets.js`, `assets/models/`
- Publishing and validation: `.github/workflows/deploy.yml`, `scripts/`
