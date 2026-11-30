from __future__ import annotations

import time

from backend.control.ibvs import IBVSController


def first_command(box: list[int]) -> dict[str, float]:
    controller = IBVSController()
    result = controller.compute(box, 640, 360, target_id=11, altitude_m=12.0)
    assert result["target_found"] is True
    return result["command"]


def main() -> None:
    right_below = first_command([390, 205, 455, 270])
    assert right_below["right_mps"] > 0, right_below
    assert right_below["forward_mps"] < 0, right_below
    assert right_below["up_mps"] == 0.0, right_below

    left_above = first_command([150, 70, 220, 130])
    assert left_above["right_mps"] < 0, left_above
    assert left_above["forward_mps"] > 0, left_above
    assert left_above["up_mps"] == 0.0, left_above

    centered = first_command([280, 145, 360, 215])
    assert centered["right_mps"] == 0.0, centered
    assert centered["forward_mps"] == 0.0, centered
    assert centered["up_mps"] == 0.0, centered

    edge_controller = IBVSController()
    edge_result = edge_controller.compute([0, 95, 92, 185], 640, 360, target_id=23, altitude_m=12)
    assert edge_result["errors"]["edge_clipped"] is True, edge_result
    assert "left" in edge_result["errors"]["edge_sides"], edge_result
    assert edge_result["command"]["up_mps"] > 0.0, edge_result
    for _ in range(8):
        time.sleep(0.025)
        edge_result = edge_controller.compute([0, 95, 92, 185], 640, 360, target_id=23, altitude_m=12)
    assert 0 < edge_result["errors"]["desired_altitude_m"] - 12 <= 0.31, edge_result
    assert edge_result["command"]["up_mps"] <= 0.65, edge_result

    speed_controller = IBVSController()
    speed_controller.compute([270, 145, 350, 215], 640, 360, target_id=31, altitude_m=12)
    time.sleep(0.05)
    slow_result = speed_controller.compute([272, 145, 352, 215], 640, 360, target_id=31, altitude_m=12)
    time.sleep(0.05)
    fast_result = speed_controller.compute([322, 145, 402, 215], 640, 360, target_id=31, altitude_m=12)
    assert fast_result["errors"]["target_speed_mps"] > slow_result["errors"]["target_speed_mps"], (slow_result, fast_result)
    assert fast_result["errors"]["max_planar_speed_mps"] > slow_result["errors"]["max_planar_speed_mps"], (slow_result, fast_result)
    assert fast_result["errors"]["speed_altitude_lift_m"] > slow_result["errors"]["speed_altitude_lift_m"], (slow_result, fast_result)
    assert fast_result["command"]["up_mps"] > 0, fast_result

    # Speed adaptation is bounded and the controller never emits non-finite values.
    for _ in range(12):
        time.sleep(0.025)
        fast_result = speed_controller.compute([380, 145, 460, 215], 640, 360, target_id=31, altitude_m=12.4)
        assert -8.6 <= fast_result["command"]["forward_mps"] <= 8.6, fast_result
        assert -8.6 <= fast_result["command"]["right_mps"] <= 8.6, fast_result
        assert -0.20 <= fast_result["command"]["up_mps"] <= 0.65, fast_result

    # A temporary dropout must brake to zero without forgetting the selected
    # target or altitude lock. Reacquisition starts with clean derivatives.
    locked_altitude = speed_controller._base_altitude_m
    selected_id = speed_controller._last_target_id
    lost = speed_controller.no_target(31)
    assert lost["target_found"] is False
    assert lost["command"] == {"forward_mps": 0.0, "right_mps": 0.0, "up_mps": 0.0}
    assert speed_controller._last_target_id == selected_id == 31
    assert speed_controller._base_altitude_m == locked_altitude
    assert speed_controller._filtered_features is None
    resumed = speed_controller.compute([280, 145, 360, 215], 640, 360, target_id=31, altitude_m=12.4)
    assert resumed["target_found"] is True
    assert all(abs(value) <= 8.6 for value in resumed["command"].values())
    print("IBVS direction, predictive lead, speed adaptation, adaptive altitude, edge recovery, bounded dropout pause and reacquisition passed")


if __name__ == "__main__":
    main()
