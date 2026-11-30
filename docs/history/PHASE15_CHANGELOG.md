# Phase 15 — Brief target memory and cautious re-association

## Target continuity
- Added a target-memory layer independent of ByteTrack's transient track ID.
- Keeps the selected target for up to 1.5 seconds after its last real observation.
- Attempts re-association with class compatibility, predicted center, box overlap, scale similarity, and an ambiguity margin.
- Updates the selected ByteTrack ID only after a confident, unambiguous association.
- Does not re-associate after the grace period.

## IBVS safety
- IBVS receives only a current real detection.
- During a dropout or ambiguous association, IBVS output is zero and its controller state is reset.
- IBVS resumes only after a real detection is observed or re-associated.

## UI
- A dashed amber box is shown only during the first 0.35 seconds of short-horizon prediction. The system continues searching for up to 1.5 seconds without showing a stale estimated position.
- The label explicitly says that the position is predicted, not a real detection.
- The selected target label reports recovery/lost states.

## Diagnostics
- Each WebSocket session writes a CSV under `diagnostics/`.
- Logs frame dimensions, inference time, result detections, confidence, boxes, ByteTrack IDs, selected ID, target-memory status, re-association, and session events.
- The CSV records detections returned by Ultralytics `model.track`; it is not a complete pre-tracker raw YOLO dump.

## Validation limits
- Six target-memory unit tests passed; the existing IBVS and class-consensus test scripts passed; Python compilation and JavaScript syntax checks passed.
- The build container does not include Ultralytics, so importing/running the full inference server and live model tests were not possible here. Live camera behavior, YOLO quality, Intel OpenVINO performance, and the actual drone response still require validation on the user's Windows machine.
