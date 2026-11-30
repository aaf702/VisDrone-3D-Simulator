from __future__ import annotations

import unittest

from backend.control.target_memory import TargetMemory


class TargetMemoryTests(unittest.TestCase):
    def setUp(self) -> None:
        self.memory = TargetMemory(grace_seconds=3.5)

    @staticmethod
    def car(track_id: int, x1: float = 100, y1: float = 100, x2: float = 160, y2: float = 140) -> dict:
        return {
            "track_id": track_id,
            "xyxy": [x1, y1, x2, y2],
            "class_id": 3,
            "name": "car",
            "conf": 0.82,
        }

    def test_short_dropout_is_predicted_then_reassociated(self) -> None:
        self.memory.select(7, [100, 100, 160, 140], 3, "car", now=10.0)
        missing = self.memory.update([], 640, 360, now=10.12)
        self.assertEqual(missing["status"], "predicted")
        self.assertIsNotNone(missing["predicted_xyxy"])

        recovered = self.memory.update([self.car(21, 101, 100, 161, 140)], 640, 360, now=10.20)
        self.assertEqual(recovered["status"], "tracking")
        self.assertTrue(recovered["reassociated"])
        self.assertEqual(recovered["previous_track_id"], 7)
        self.assertEqual(recovered["active_track_id"], 21)

    def test_wrong_class_is_not_reassociated(self) -> None:
        self.memory.select(7, [100, 100, 160, 140], 3, "car", now=10.0)
        wrong = {
            "track_id": 21,
            "xyxy": [101, 100, 161, 140],
            "class_id": 0,
            "name": "pedestrian",
            "conf": 0.90,
        }
        result = self.memory.update([wrong], 640, 360, now=10.2)
        self.assertFalse(result["reassociated"])
        self.assertEqual(result["status"], "predicted")
        self.assertEqual(result["active_track_id"], 7)

    def test_ambiguous_candidates_are_not_reassociated(self) -> None:
        self.memory.select(7, [100, 100, 160, 140], 3, "car", now=10.0)
        candidates = [self.car(21, 101, 100, 161, 140), self.car(22, 100, 101, 160, 141)]
        result = self.memory.update(candidates, 640, 360, now=10.2)
        self.assertFalse(result["reassociated"])
        self.assertEqual(result["status"], "predicted")

    def test_longer_search_keeps_selection_but_hides_stale_prediction(self) -> None:
        self.memory.select(7, [100, 100, 160, 140], 3, "car", now=10.0)
        result = self.memory.update([], 640, 360, now=10.55)
        self.assertEqual(result["status"], "searching")
        self.assertIsNone(result["predicted_xyxy"])
        self.assertEqual(result["active_track_id"], 7)

    def test_expired_memory_does_not_reassociate(self) -> None:
        self.memory.select(7, [100, 100, 160, 140], 3, "car", now=10.0)
        result = self.memory.update([self.car(21, 100, 100, 160, 140)], 640, 360, now=13.6)
        self.assertFalse(result["reassociated"])
        self.assertEqual(result["status"], "lost")
        self.assertEqual(result["active_track_id"], 7)
        self.assertIsNone(result["predicted_xyxy"])


    def test_reassociates_after_realistic_slow_frame_gap(self) -> None:
        self.memory.select(93, [365.92, 41.76, 396.47, 73.48], 3, "car", now=10.0)
        # The next processed image may arrive more than two seconds later on
        # the current laptop/browser capture path. A nearby same-class new ID
        # should still be considered inside the bounded recovery window.
        result = self.memory.update(
            [self.car(117, 358.48, 43.98, 389.65, 77.02)],
            640,
            461,
            now=12.413,
        )
        self.assertEqual(result["status"], "tracking")
        self.assertTrue(result["reassociated"])
        self.assertEqual(result["active_track_id"], 117)
        self.assertEqual(result["previous_track_id"], 93)

    def test_searching_keeps_explicit_last_known_box(self) -> None:
        original = [100, 100, 160, 140]
        self.memory.select(7, original, 3, "car", now=10.0)
        result = self.memory.update([], 640, 360, now=11.0)
        self.assertEqual(result["status"], "searching")
        self.assertIsNone(result["predicted_xyxy"])
        self.assertEqual(result["last_known_xyxy"], [100.0, 100.0, 160.0, 140.0])

    def test_motion_estimate_accepts_slow_capture_intervals(self) -> None:
        self.memory.select(7, [100, 100, 160, 140], 3, "car", now=10.0)
        self.memory.update([self.car(7, 120, 100, 180, 140)], 640, 360, now=11.4)
        self.assertGreater(self.memory.velocity_x, 0.0)

    def test_same_track_id_is_a_direct_continuation(self) -> None:
        self.memory.select(7, [100, 100, 160, 140], 3, "car", now=10.0)
        result = self.memory.update([self.car(7, 105, 100, 165, 140)], 640, 360, now=10.1)
        self.assertEqual(result["status"], "tracking")
        self.assertFalse(result["reassociated"])
        self.assertEqual(result["active_track_id"], 7)


if __name__ == "__main__":
    unittest.main()
