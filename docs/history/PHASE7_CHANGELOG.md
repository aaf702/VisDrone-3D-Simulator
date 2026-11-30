# Phase 7 changelog

- Increased default traffic animation multiplier from 0.35x to 0.50x.
- Improved aerial visibility of road vehicles and pedestrians with roof/hood/backpack details.
- Added two pedestrian actors crossing the marked crosswalk.
- Increased and refined pedestrian gait animation.
- Tuned manual WASD movement and added smooth local-axis drone banking/pitch.
- Reworked IBVS PID control with visual-feature smoothing, deadbands and conditional anti-windup.
- Added output velocity and acceleration bounds to IBVS.
- Added stale-command timeout for inference/WebSocket stalls.
- Preserved Phase 6 camera fix, YOLO/ByteTrack/OpenVINO pipeline and WebSocket protocol.
