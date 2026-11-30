# Phase 10 Changelog

## Adaptive edge recovery
- Added edge detection for tracked bounding boxes touching the image boundary.
- Added a slow, bounded altitude rise (0.26 m/s, up to 0.82 m per event).
- Re-arming requires the target to be fully inside the frame for at least 0.75 seconds.
- Kept altitude fixed during ordinary tracking; vertical image error remains a forward/backward cue.
- Added edge-side and remaining-recovery telemetry to IBVS diagnostics.

## View layout controls
- Added independent Small / Medium / Large sizing selectors for World and Camera panels.
- Added Minimize / Restore controls for both panels.
- Preserved the last camera canvas resolution when the camera panel is collapsed, so the inference stream is not reduced to 1x1.

## World appearance
- Added planted median islands with gaps at cross streets.
- Added rooftop parapets, small solar arrays and water tanks.
- Added intersection traffic lights, pedestrian plazas and park pockets.
- Refined scene lighting, fog and building palette.

## Preserved
- Phase 9 IBVS lateral/forward control mapping.
- Phase 8 click-to-track and ByteTrack ID selection.
- Per-track car/truck class consensus.
- OpenVINO configuration, backend endpoints, and model files.
