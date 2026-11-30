# Phase 12 — Slow Traffic & High Initial View

## Changes
- Reduced the default traffic-motion multiplier from 1.00× to 0.55×. The speed slider remains adjustable (0.25×–2.0×), so traffic can still be sped up when needed.
- Set the initial drone altitude to 20 m for a broader aerial view at startup.
- Synchronized the frontend telemetry fallback, Python backend initial altitude, and IBVS default altitude with the 20 m spawn height.
- Kept Phase 11 predictive IBVS, target-click selection, vehicle classes, view controls, and model/OpenVINO pipeline unchanged.

## Note
20 m is a compromise: higher than the previous 12 m start while limiting the reduction in target pixel size. Actual detector visibility still depends on camera pitch, field of view, and target scale.
