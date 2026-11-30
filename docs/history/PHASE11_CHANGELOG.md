# Phase 11 — Predictive Pursuit and Environment Polish

## IBVS / pursuit
- Added smoothed image-space target velocity estimation from successive ByteTrack bounding boxes.
- Added short-horizon image position prediction and velocity feed-forward to reduce visual chase lag.
- Increased adaptive horizontal command envelope up to 8.6 m/s per axis; the frontend clamps the combined planar setpoint to 9.0 m/s.
- Increased acceleration adaptively with estimated target speed.
- Added a speed-dependent altitude setpoint that rises smoothly with estimated target speed (up to +2.8 m over the altitude recorded at target lock).
- Kept additional edge recovery bounded to +0.76 m and kept descent gentle when speed falls.
- Added flight-altitude telemetry from the Three.js simulation to the Python WebSocket backend.
- Exposed estimated target speed and desired altitude in the IBVS panel.

## 3D environment and actors
- Added SUV and hatchback body silhouettes alongside sedan, van, truck and bus forms.
- Increased truck cargo length and added roof ribs, separated cab geometry and triple-axle cues.
- Reworked motorcycle and bicycle frames, tires, controls and riders.
- Added pedestrian outfit, trouser, headwear and bag variation.
- Increased population and raised the environment speed-slider ceiling to 2.0×.
- Added rooftop ventilation grilles, facade accents, balconies, cross-street sidewalks, bike-lane dashes, refuge islands and pocket plazas.

## UI
- Updated the application stage to Phase 11.
- Added live target-speed telemetry to the IBVS panel.
- Refined the dashboard surfaces, panel hierarchy, control states, and responsive styling.

## Verification
- `python -m backend.control.test_ibvs` — passed.
- `python -m backend.control.test_class_consensus` — passed.
- `python -m py_compile backend/server.py backend/control/ibvs.py backend/control/class_consensus.py` — passed.
- `node --check` for all `js/*.js` files — passed.
- ZIP archive integrity — to be verified after packaging.

The browser simulation and Intel OpenVINO inference were not run in this build environment. Target speed is an approximate image-motion estimate, not ground-truth telemetry.
