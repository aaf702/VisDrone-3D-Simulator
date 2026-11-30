# Phase 9 — Ground-plane IBVS + Vehicle Class Clarity

## IBVS control correction
- Replaced the vertical-image-error-to-altitude mapping with a ground-plane mapping for the oblique downward-facing camera.
- Horizontal image error commands lateral motion; vertical image error commands forward/backward motion.
- Altitude command is held at zero during follow mode, preventing unwanted climb/descent while tracking ground vehicles or pedestrians.
- Increased bounded horizontal/longitudinal response and retained derivative filtering, feature smoothing, deadbands, acceleration limits, and safe stop on target loss.
- Added direction tests for target-right/left and target-above/below plus altitude-hold and slew checks.

## Car/truck visual distinction
- Made sedan proportions more compact and refined the roof, hood and trunk panels.
- Increased truck length/width and made its cab visibly separate from the tall cargo box.
- Added a contrasting ribbed cargo roof, side rails, rear marking and an extra rear axle pair to form a clearer aerial truck silhouette.

## Class stability
- Added per-ByteTrack-ID class consensus over a short rolling history.
- The displayed class no longer flips on a single inconsistent car/truck prediction; a sustained class change is still accepted.
- Raw model class/name are retained in each detection for debugging (`raw_class_id`, `raw_name`) and exposed in the camera overlay/list when different from the stabilized label.
- This stabilizes intermittent label flicker but does not replace model retraining if the model consistently misclassifies one class.

## Preserved
- Phase 8 click-to-track interaction and frontend flow.
- Camera fix, OpenVINO device selection, YOLO model loading, ByteTrack IDs and existing WebSocket message shapes.
- Existing model files and `.venv` remain external; do not delete them.
