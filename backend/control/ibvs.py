from __future__ import annotations

from dataclasses import dataclass
import math
import time
from typing import Any


@dataclass
class PID:
    """Bounded PID with filtered derivative and conditional anti-windup."""
    kp: float
    ki: float
    kd: float
    output_limit: float
    integral_limit: float = 0.8
    derivative_alpha: float = 0.20

    def __post_init__(self) -> None:
        self.integral = 0.0
        self.previous_error: float | None = None
        self.filtered_derivative = 0.0

    def reset(self) -> None:
        self.integral = 0.0
        self.previous_error = None
        self.filtered_derivative = 0.0

    def update(self, error: float, dt: float) -> float:
        dt = max(0.015, min(float(dt), 0.25))
        derivative = 0.0 if self.previous_error is None else (error - self.previous_error) / dt
        self.filtered_derivative += self.derivative_alpha * (derivative - self.filtered_derivative)
        self.previous_error = error
        candidate_integral = max(
            -self.integral_limit,
            min(self.integral_limit, self.integral + error * dt),
        )
        base = self.kp * error + self.kd * self.filtered_derivative
        candidate = base + self.ki * candidate_integral
        if abs(candidate) <= self.output_limit or candidate * error < 0:
            self.integral = candidate_integral
        output = base + self.ki * self.integral
        return max(-self.output_limit, min(self.output_limit, output))


class IBVSController:
    """Predictive ground-target IBVS for a fixed-pitch oblique aerial camera.

    Image-space target motion is estimated from successive ByteTrack boxes.
    A short prediction horizon and image-motion feed-forward reduce chase lag.
    Horizontal speed and acceleration limits adapt to measured apparent target
    speed. The controller also raises its altitude setpoint smoothly as target
    speed increases, then returns toward the lock altitude when the target slows.

    The altitude response is intentionally bounded: this is a visual simulation
    controller, not a flight-certified guidance law.
    """

    def __init__(self, desired_area_ratio: float = 0.025, camera_vfov_deg: float = 48.0, camera_pitch_rad: float = 0.78) -> None:
        self.desired_scale = math.sqrt(desired_area_ratio)
        self.camera_vfov = math.radians(camera_vfov_deg)
        self.camera_pitch = camera_pitch_rad
        self.x_pid = PID(kp=3.35, ki=0.012, kd=0.045, output_limit=5.8, integral_limit=0.55)
        self.y_pid = PID(kp=3.45, ki=0.012, kd=0.050, output_limit=5.8, integral_limit=0.55)
        self._last_time = time.perf_counter()
        self._last_target_id: int | None = None
        self._filtered_features: dict[str, float] | None = None
        self._last_raw_features: dict[str, float] | None = None
        self._filtered_velocity = {"x": 0.0, "y": 0.0}
        self._filtered_target_speed = 0.0
        self._base_altitude_m: float | None = None
        self._command = {"forward_mps": 0.0, "right_mps": 0.0, "up_mps": 0.0}
        self.feature_alpha = 0.48
        self.velocity_alpha = 0.34
        self.max_accel = {"forward_mps": 8.8, "right_mps": 8.8, "up_mps": 2.8}
        self.edge_margin_ratio = 0.010
        self.edge_altitude_boost_m = 0.30
        self.speed_lift_gain = 0.10
        self.speed_lift_cap_m = 0.65

    def reset(self) -> None:
        self.x_pid.reset()
        self.y_pid.reset()
        self._last_time = time.perf_counter()
        self._last_target_id = None
        self._filtered_features = None
        self._last_raw_features = None
        self._filtered_velocity = {"x": 0.0, "y": 0.0}
        self._filtered_target_speed = 0.0
        self._base_altitude_m = None
        self._command = {"forward_mps": 0.0, "right_mps": 0.0, "up_mps": 0.0}

    def switch_target(self) -> None:
        """Reset target-specific filters while preserving the current velocity command.

        During a live handoff, keeping the previous command lets _slew transition
        smoothly toward the new target instead of braking to zero for one frame.
        """
        self.x_pid.reset()
        self.y_pid.reset()
        self._last_time = time.perf_counter()
        self._last_target_id = None
        self._filtered_features = None
        self._last_raw_features = None
        self._filtered_velocity = {"x": 0.0, "y": 0.0}
        self._filtered_target_speed = 0.0
        # Intentionally preserve _command; compute() will slew toward the new target.

    @staticmethod
    def _clamp(value: float, low: float, high: float) -> float:
        return max(low, min(high, value))

    @staticmethod
    def _deadband(value: float, threshold: float) -> float:
        return 0.0 if abs(value) < threshold else value

    def _slew(self, requested: dict[str, float], dt: float, target_speed_mps: float) -> dict[str, float]:
        result: dict[str, float] = {}
        planar_accel = 8.2 + min(4.2, target_speed_mps * 0.48)
        self.max_accel["forward_mps"] = planar_accel
        self.max_accel["right_mps"] = planar_accel
        for axis, target in requested.items():
            previous = self._command[axis]
            max_step = self.max_accel[axis] * dt
            delta = self._clamp(target - previous, -max_step, max_step)
            result[axis] = previous + delta
        self._command = result
        return result

    def pause_for_reacquisition(self) -> None:
        """Brake safely without discarding the selected target or altitude lock.

        PID derivative/integral and visual-velocity history are reset to avoid a
        spike when a real box returns. The target identity and base-altitude lock
        survive short detection gaps; movement output is always zero while lost.
        """
        self.x_pid.reset()
        self.y_pid.reset()
        self._last_time = time.perf_counter()
        self._filtered_features = None
        self._last_raw_features = None
        self._filtered_velocity = {"x": 0.0, "y": 0.0}
        self._filtered_target_speed = 0.0
        self._command = {"forward_mps": 0.0, "right_mps": 0.0, "up_mps": 0.0}

    def no_target(self, selected_target_id: int | None) -> dict[str, Any]:
        self.pause_for_reacquisition()
        return {
            "enabled": True,
            "target_found": False,
            "target_id": selected_target_id,
            "state": "target_lost",
            "errors": {"x": None, "y": None, "scale": None, "target_speed_mps": 0.0},
            "command": dict(self._command),
        }

    def compute(
        self,
        xyxy: list[float] | tuple[float, float, float, float],
        frame_width: int,
        frame_height: int,
        target_id: int,
        altitude_m: float = 12.0,
    ) -> dict[str, Any]:
        if frame_width <= 0 or frame_height <= 0 or len(xyxy) != 4:
            return self.no_target(target_id)

        x1, y1, x2, y2 = (float(v) for v in xyxy)
        if not all(math.isfinite(v) for v in (x1, y1, x2, y2)):
            return self.no_target(target_id)

        now = time.perf_counter()
        dt = max(0.015, min(now - self._last_time, 0.25))
        self._last_time = now
        altitude_m = self._clamp(float(altitude_m), 2.0, 42.0)

        # Coordinates returned by YOLO are clipped to the image boundary. Treat
        # boxes touching the outer margin as potentially clipped, not ordinary
        # center error; this is the only non-speed reason to request extra lift.
        edge_margin_x = max(3.0, frame_width * self.edge_margin_ratio)
        edge_margin_y = max(3.0, frame_height * self.edge_margin_ratio)
        edge_sides: list[str] = []
        if x1 <= edge_margin_x:
            edge_sides.append("left")
        if y1 <= edge_margin_y:
            edge_sides.append("top")
        if x2 >= frame_width - edge_margin_x:
            edge_sides.append("right")
        if y2 >= frame_height - edge_margin_y:
            edge_sides.append("bottom")
        edge_clipped = bool(edge_sides)

        x1 = self._clamp(x1, 0.0, float(frame_width))
        x2 = self._clamp(x2, 0.0, float(frame_width))
        y1 = self._clamp(y1, 0.0, float(frame_height))
        y2 = self._clamp(y2, 0.0, float(frame_height))
        box_width = x2 - x1
        box_height = y2 - y1
        area_ratio = (box_width * box_height) / float(frame_width * frame_height)
        if box_width < 2 or box_height < 2 or area_ratio < 0.00004 or area_ratio > 0.72:
            return self.no_target(target_id)

        center_x = (x1 + x2) * 0.5
        center_y = (y1 + y2) * 0.5
        raw = {
            "x": (center_x - frame_width * 0.5) / (frame_width * 0.5),
            "y": (center_y - frame_height * 0.5) / (frame_height * 0.5),
            "scale": math.sqrt(min(1.0, area_ratio)),
        }

        if self._last_target_id != target_id:
            self.x_pid.reset()
            self.y_pid.reset()
            self._filtered_features = dict(raw)
            self._last_raw_features = dict(raw)
            self._filtered_velocity = {"x": 0.0, "y": 0.0}
            self._filtered_target_speed = 0.0
            self._base_altitude_m = altitude_m
            # Keep the previous command and let _slew blend to the new target.
            self._last_target_id = target_id
        elif self._filtered_features is None or self._last_raw_features is None:
            self._filtered_features = dict(raw)
            self._last_raw_features = dict(raw)
            self._base_altitude_m = altitude_m if self._base_altitude_m is None else self._base_altitude_m
        else:
            for key, value in raw.items():
                previous = self._filtered_features[key]
                self._filtered_features[key] = previous + self.feature_alpha * (value - previous)
            for axis in ("x", "y"):
                velocity = (raw[axis] - self._last_raw_features[axis]) / dt
                velocity = self._clamp(velocity, -4.0, 4.0)
                previous_velocity = self._filtered_velocity[axis]
                self._filtered_velocity[axis] = previous_velocity + self.velocity_alpha * (velocity - previous_velocity)
            self._last_raw_features = dict(raw)

        features = self._filtered_features or raw
        velocity_x = self._filtered_velocity["x"]
        velocity_y = self._filtered_velocity["y"]

        # Approximate ground-plane metres represented by half the image at the
        # current altitude. The vertical span compensates for the oblique pitch.
        aspect = frame_width / max(1.0, float(frame_height))
        half_vfov = self.camera_vfov * 0.5
        half_hfov = math.atan(math.tan(half_vfov) * aspect)
        half_width_m = altitude_m * math.tan(half_hfov)
        half_height_m = altitude_m * math.tan(half_vfov) / max(0.55, math.cos(self.camera_pitch))
        velocity_right_mps = velocity_x * half_width_m
        velocity_depth_mps = velocity_y * half_height_m
        estimated_target_speed = min(14.0, math.hypot(velocity_right_mps, velocity_depth_mps))
        self._filtered_target_speed += 0.28 * (estimated_target_speed - self._filtered_target_speed)
        target_speed = self._filtered_target_speed

        # Predict the target's image location just ahead of the current frame.
        # This compensates for the one-frame-at-a-time inference pipeline.
        lead_seconds = self._clamp(0.12 + target_speed * 0.027, 0.12, 0.34)
        predicted_x = self._clamp(features["x"] + velocity_x * lead_seconds, -1.2, 1.2)
        predicted_y = self._clamp(features["y"] + velocity_y * lead_seconds, -1.2, 1.2)
        error_x = self._deadband(predicted_x, 0.016)
        error_y = self._deadband(predicted_y, 0.020)
        scale_error = self.desired_scale - features["scale"]

        # Adaptive pursuit envelope. Fast targets receive higher speed and
        # acceleration limits instead of saturating at the old 2.5 m/s ceiling.
        max_planar_speed = min(8.6, 3.45 + target_speed * 0.58)
        self.x_pid.output_limit = max_planar_speed
        self.y_pid.output_limit = max_planar_speed
        right_feedback = self.x_pid.update(error_x, dt)
        forward_feedback = -self.y_pid.update(error_y, dt)

        # Image-motion feed-forward: positive image X follows right; increasing
        # image Y means the target moves toward the lower part of the view.
        right_feedforward = self._clamp(velocity_right_mps * 0.42, -2.7, 2.7)
        forward_feedforward = self._clamp(-velocity_depth_mps * 0.34, -2.2, 2.2)
        # Weak scale regulation prevents a fast target from becoming a tiny dot
        # or filling the camera. It is deliberately subordinate to centering.
        scale_correction = 0.0 if abs(scale_error) < 0.010 else self._clamp(scale_error * 1.05, -0.8, 0.8)

        right_command = self._clamp(right_feedback + right_feedforward, -max_planar_speed, max_planar_speed)
        forward_command = self._clamp(forward_feedback + forward_feedforward + scale_correction, -max_planar_speed, max_planar_speed)

        if self._base_altitude_m is None:
            self._base_altitude_m = altitude_m
        speed_lift = self._clamp((target_speed - 1.35) * self.speed_lift_gain, 0.0, self.speed_lift_cap_m)
        edge_lift = self.edge_altitude_boost_m if edge_clipped else 0.0
        desired_altitude = min(self._base_altitude_m + 1.0, self._base_altitude_m + speed_lift + edge_lift)
        altitude_error = desired_altitude - altitude_m
        max_climb_rate = min(0.65, 0.24 + target_speed * 0.025)
        # Gentle recovery/descent prevents vertical oscillation as speed changes.
        up_command = self._clamp(1.0 * altitude_error, -0.20, max_climb_rate)

        requested = {
            "right_mps": right_command,
            "forward_mps": forward_command,
            "up_mps": up_command,
        }
        command = self._slew(requested, dt, target_speed)
        return {
            "enabled": True,
            "target_found": True,
            "target_id": int(target_id),
            "state": "tracking",
            "errors": {
                "x": round(error_x, 4),
                "y": round(error_y, 4),
                "scale": round(scale_error, 4),
                "observed_scale": round(features["scale"], 4),
                "edge_clipped": edge_clipped,
                "edge_sides": edge_sides,
                "target_speed_mps": round(target_speed, 2),
                "max_planar_speed_mps": round(max_planar_speed, 2),
                "speed_altitude_lift_m": round(speed_lift, 2),
                "desired_altitude_m": round(desired_altitude, 2),
                "altitude_error_m": round(altitude_error, 2),
                "lead_seconds": round(lead_seconds, 3),
            },
            "command": {axis: round(value, 3) for axis, value in command.items()},
        }
