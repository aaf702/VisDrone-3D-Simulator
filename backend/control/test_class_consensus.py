from backend.control.class_consensus import TrackClassConsensus


def main() -> None:
    smoother = TrackClassConsensus(history_size=7, switch_margin=2)
    assert smoother.update(10, 3) == 3
    # A single truck-like prediction should not flip a mostly-car track.
    assert smoother.update(10, 5) == 3
    assert smoother.update(10, 3) == 3
    # A sustained change is accepted once it wins by the configured margin.
    assert smoother.update(10, 5) == 3
    assert smoother.update(10, 5) == 3
    assert smoother.update(10, 5) == 5
    # Untracked boxes retain the raw class and do not create long-lived state.
    assert smoother.update(None, 5) == 5
    smoother.reset()
    assert not smoother.states
    print("Per-track class consensus checks passed")


if __name__ == "__main__":
    main()
