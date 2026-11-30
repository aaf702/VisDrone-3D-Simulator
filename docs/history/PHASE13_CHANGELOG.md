# Phase 13 — Visual Rollback & Detection-Friendly Height

This update restores the Phase 9 environment and vehicle/person model silhouettes while preserving Phase 12's camera fix, click-to-track UI, resizable views, predictive IBVS, ByteTrack class consensus, and existing server integration.

## Changes
- Restored `js/world.js` from Phase 9 to remove the later planted median, extra crosswalk furniture, signal clutter, and expanded rooftop decoration.
- Restored `js/vehicles.js` model silhouettes from Phase 9 for simpler, cleaner aerial shapes closer to the earlier appearance.
- Kept traffic at a default of `0.55x`; the slider still supports up to `2.0x`.
- Set initial drone altitude to 12 m consistently in the drone, server and UI telemetry fallback.
- Reduced speed-based altitude increase to at most 0.65 m and edge recovery to 0.30 m; total additional target altitude is capped at 1.0 m over the lock altitude.
- Reduced maximum climb rate to 0.65 m/s to avoid runaway altitude increases.

## Preserved
- Fixed onboard camera orientation.
- YOLO + ByteTrack + OpenVINO backend integration.
- Click detection box to select a track and start IBVS.
- Resizable/collapsible world and camera views.
- Predictive planar IBVS, class consensus and target-loss handling.

## Validation
- Python syntax compilation.
- IBVS regression test, including direction, speed response, bounded lift and target loss.
- Class-consensus regression test.
- JavaScript syntax checks.
- ZIP integrity checks.

Live inference quality still needs validation on the target Windows/Intel OpenVINO machine.
