from __future__ import annotations

from collections import Counter, deque
import time


class TrackClassConsensus:
    """Stabilize per-track class labels without changing detection geometry.

    The current class is only replaced when another class wins by a clear
    multi-frame margin. This reduces car/truck label flicker from frame to frame;
    it cannot correct a detector that consistently predicts the wrong class.
    """

    def __init__(self, history_size: int = 9, switch_margin: int = 2, expiry_seconds: float = 4.0):
        self.history_size = max(3, int(history_size))
        self.switch_margin = max(1, int(switch_margin))
        self.expiry_seconds = max(1.0, float(expiry_seconds))
        self.states: dict[int, dict] = {}

    def reset(self) -> None:
        self.states.clear()

    def update(self, track_id: int | None, class_id: int) -> int:
        if track_id is None:
            return int(class_id)

        now = time.monotonic()
        expired = [key for key, value in self.states.items() if now - value["last_seen"] > self.expiry_seconds]
        for key in expired:
            self.states.pop(key, None)

        track_id = int(track_id)
        class_id = int(class_id)
        state = self.states.get(track_id)
        if state is None:
            state = {
                "history": deque(maxlen=self.history_size),
                "stable_class": class_id,
                "last_seen": now,
            }
            self.states[track_id] = state

        history: deque[int] = state["history"]
        history.append(class_id)
        state["last_seen"] = now
        counts = Counter(history)
        best_class = max(counts, key=counts.get)
        stable_class = int(state["stable_class"])

        if stable_class not in counts:
            stable_class = best_class
        elif best_class != stable_class and counts[best_class] >= counts[stable_class] + self.switch_margin:
            stable_class = best_class

        state["stable_class"] = stable_class
        return stable_class
