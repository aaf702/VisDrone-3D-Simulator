# Phase 8 — Expanded City + Click-to-Track

## World and motion
- Expanded the ground, main avenue, sidewalks, and vehicle/pedestrian operating bounds.
- Added five cross streets, two collector roads, pedestrian crossings, and a second row of city blocks.
- Added 21 moving vehicles (including traffic on cross streets) and 18 pedestrians.
- Added rooftop HVAC/service details, clearer roof panels, higher-contrast pedestrian packs, and more readable aerial silhouettes.
- Increased the default traffic speed to 0.85x and expanded the speed slider to 0.25x–1.50x.

## Click-to-track
- Clicking inside a tracked YOLO/ByteTrack bounding box in the onboard camera selects that track and enables IBVS automatically.
- When boxes overlap, the smallest tracked box under the click is selected.
- Clicking a detection without a ByteTrack ID shows a message to wait for the track ID.
- Selecting a row in the ByteTrack list still selects only; the user can activate IBVS manually from its control card.

## Responsiveness
- Increased the image update request cadence while retaining one in-flight frame to avoid queue buildup.
- Increased IBVS proportional response, feature update rate, bounded output speeds, and acceleration limits.
- Increased the auto-flight command slew rate and retained the stale-command watchdog.
- Retained the corrected onboard camera pitch from the Phase 6 camera fix.

## Preserved
- Existing FastAPI/WebSocket protocol, YOLO model loading, OpenVINO device selection, ByteTrack configuration, and model files are not replaced.
- Models and `.venv` are intentionally not included in the ZIP. Keep the copies already present in your project.
