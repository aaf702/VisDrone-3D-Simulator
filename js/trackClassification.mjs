const CLASS_NAMES = [
  'Pedestrian', 'People', 'Bicycle', 'Car', 'Van', 'Truck',
  'Tricycle', 'Awning-tricycle', 'Bus', 'Motor', 'Others'
];

const VEHICLE_CLASS_IDS = new Set([3, 4, 5, 8]);
const MAX_HISTORY = 12;
const HISTORY_WINDOW_MS = 2200;
const DECAY_MS = 1100;
const MIN_SWITCH_OBSERVATIONS = 4;
const MIN_SWITCH_STREAK = 3;
const MIN_SWITCH_SHARE = 0.68;

function normalizeConfidence(value) {
  const confidence = Number(value);
  return Number.isFinite(confidence)
    ? Math.max(0.05, Math.min(1, confidence))
    : 0.25;
}

function classNameFor(classId, fallback = 'Object') {
  return CLASS_NAMES[classId] || fallback;
}

export function createTrackClassState(classId, className, confidence = 1, now = 0) {
  const normalizedId = Number(classId);
  const initialId = Number.isInteger(normalizedId) ? normalizedId : -1;
  const initialName = classNameFor(initialId, className || 'Object');
  return {
    classId: initialId,
    className: initialName,
    history: VEHICLE_CLASS_IDS.has(initialId)
      ? [{ classId: initialId, confidence: normalizeConfidence(confidence), at: now }]
      : [],
    candidateId: null,
    candidateStreak: 0
  };
}

/**
 * Smooths only visually similar road-vehicle classes. A track changes its
 * stable label only after repeated, confidence-weighted evidence supports the
 * same alternative class. Non-vehicle classes retain the detector's result.
 */
export function updateTrackClassState(state, detection, now) {
  const observedId = Number(detection.class_id);
  if (!Number.isInteger(observedId)) {
    return { classId: state.classId, className: state.className };
  }

  const observedName = detection.name || classNameFor(observedId);
  if (!VEHICLE_CLASS_IDS.has(state.classId) || !VEHICLE_CLASS_IDS.has(observedId)) {
    state.classId = observedId;
    state.className = observedName;
    state.history = [];
    state.candidateId = null;
    state.candidateStreak = 0;
    return { classId: state.classId, className: state.className };
  }

  state.history.push({
    classId: observedId,
    confidence: normalizeConfidence(detection.conf),
    at: now
  });
  state.history = state.history.filter(sample => now - sample.at <= HISTORY_WINDOW_MS);
  if (state.history.length > MAX_HISTORY) {
    state.history.splice(0, state.history.length - MAX_HISTORY);
  }

  const scores = new Map();
  const counts = new Map();
  let totalScore = 0;
  for (const sample of state.history) {
    const age = Math.max(0, now - sample.at);
    const score = sample.confidence * Math.exp(-age / DECAY_MS);
    scores.set(sample.classId, (scores.get(sample.classId) || 0) + score);
    counts.set(sample.classId, (counts.get(sample.classId) || 0) + 1);
    totalScore += score;
  }

  // Start with the current stable class so ties never cause label oscillation.
  let bestId = state.classId;
  let bestScore = scores.get(bestId) || 0;
  for (const [candidateId, score] of scores) {
    if (score > bestScore) {
      bestId = candidateId;
      bestScore = score;
    }
  }

  if (bestId === state.classId) {
    state.candidateId = null;
    state.candidateStreak = 0;
  } else if (state.candidateId === bestId) {
    state.candidateStreak += 1;
  } else {
    state.candidateId = bestId;
    state.candidateStreak = 1;
  }

  const share = totalScore > 0 ? bestScore / totalScore : 0;
  const observations = counts.get(bestId) || 0;
  if (
    bestId !== state.classId &&
    observations >= MIN_SWITCH_OBSERVATIONS &&
    state.candidateStreak >= MIN_SWITCH_STREAK &&
    share >= MIN_SWITCH_SHARE
  ) {
    state.classId = bestId;
    state.className = classNameFor(bestId, observedName);
    state.candidateId = null;
    state.candidateStreak = 0;
  }

  return { classId: state.classId, className: state.className };
}
