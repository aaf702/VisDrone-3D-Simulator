# Phase 14 — Camera-first layout and clearer 3D models

## Interface
- Default viewport layout is now world-small and drone-camera-large.
- World and camera size selectors remain independent and can still be changed by the user.
- Camera remains the primary wide view; world remains a compact situational overview.
- Responsive rules preserve the same priority on narrower displays.

## 3D model refinements
- Road vehicles have more visible roof, hood, trunk, side-window, grille, bumper, light and wheel-rim details.
- Cars now include visual SUV and hatchback variants while retaining the same semantic vehicle class in the simulation.
- Trucks, vans and buses retain their separate body silhouettes.
- Motorcycles include a clearer tank, engine, fork, handlebar, lights and a helmeted rider.
- Bicycles include a recognizable frame triangle, fork, handlebars, saddle, crank and wheel spokes.
- Pedestrians have more varied clothing, backpacks, caps and proportions.
- Geometry uses low segment counts and simple materials to avoid unnecessarily high rendering cost.

## Compatibility
- No changes to YOLO weights, image preprocessing, WebSocket protocol, ByteTrack, IBVS, camera pose, world road layout or drone start altitude.
- The camera overlay and click-to-track behavior remain in the existing application code.

## Validation
- JavaScript syntax checked with Node.js `--check`.
- ZIP archives checked with `unzip -t`.
- Live browser rendering and YOLO quality were not executable in this build environment and still require testing on the user's Windows machine.
