const CLASS_NAMES = [
  'Pedestrian', 'People', 'Bicycle', 'Car', 'Van', 'Truck',
  'Tricycle', 'Awning-tricycle', 'Bus', 'Motor', 'Others'
];

const VEHICLE_CLASS_IDS = new Set([3, 4, 5, 8]);
const MAX_HISTORY = 24;
const HISTORY_WINDOW_MS = 2800;
const DECAY_MS = 2400;
const MIN_LOCK_OBSERVATIONS = 6;
const MIN_LOCK_AGE_MS = 900;
const MIN_LOCK_SHARE = 0.58;
const LOCK_TIMEOUT_MS = 2800;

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
  const isVehicle = VEHICLE_CLASS_IDS.has(initialId);
  const initialName = classNameFor(initialId, className || 'Object');
  return {
    classId: initialId,
    className: initialName,
    history: isVehicle
      ? [{ classId: initialId, confidence: normalizeConfidence(confidence), at: now }]
      : [],
    firstSeen: now,
    locked: !isVehicle,
    lockedAt: null
  };
}

/**
 * A vehicle track collects several YOLO observations, chooses one consensus
 * label, and then locks that label for the remainder of the track's lifetime.
 * This prevents a long-lived track from oscillating between Car, Van and Truck.
 * It does not correct a model that consistently predicts the wrong class.
 */
export function updateTrackClassState(state, detection, now) {
  const observedId = Number(detection.class_id);
  if (!Number.isInteger(observedId)) {
    return { classId: state.classId, className: state.className, locked: state.locked };
  }

  const observedName = detection.name || classNameFor(observedId);
  const observedIsVehicle = VEHICLE_CLASS_IDS.has(observedId);
  const currentIsVehicle = VEHICLE_CLASS_IDS.has(state.classId);

  // Keep the original behavior for non-vehicle categories. If association
  // moves between a vehicle and a non-vehicle category, start a fresh state.
  if (!currentIsVehicle || !observedIsVehicle) {
    state.classId = observedId;
    state.className = classNameFor(observedId, observedName);
    state.history = observedIsVehicle
      ? [{ classId: observedId, confidence: normalizeConfidence(detection.conf), at: now }]
      : [];
    state.firstSeen = now;
    state.locked = !observedIsVehicle;
    state.lockedAt = null;
    return { classId: state.classId, className: state.className, locked: state.locked };
  }

  // Once the vehicle consensus is locked, later frame-level YOLO flips are
  // diagnostic only and cannot change the public class assigned to this track.
  if (state.locked) {
    return { classId: state.classId, className: state.className, locked: true };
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

  // Preserve the initial class on ties. A new class is selected only when the
  // rolling evidence has a clear winner, or the bounded collection period ends.
  let bestId = state.classId;
  let bestScore = scores.get(bestId) || 0;
  for (const [candidateId, score] of scores) {
    if (score > bestScore) {
      bestId = candidateId;
      bestScore = score;
    }
  }

  const share = totalScore > 0 ? bestScore / totalScore : 0;
  const observations = counts.get(bestId) || 0;
  const ageMs = Math.max(0, now - state.firstSeen);
  const consensusReached = observations >= MIN_LOCK_OBSERVATIONS
    && ageMs >= MIN_LOCK_AGE_MS
    && share >= MIN_LOCK_SHARE;
  const collectionTimedOut = ageMs >= LOCK_TIMEOUT_MS
    && state.history.length >= MIN_LOCK_OBSERVATIONS;

  if (consensusReached || collectionTimedOut) {
    state.classId = bestId;
    state.className = classNameFor(bestId, observedName);
    state.locked = true;
    state.lockedAt = now;
  }

  return { classId: state.classId, className: state.className, locked: state.locked };
}
