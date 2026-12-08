import { createTrackClassState, updateTrackClassState } from './trackClassification.mjs?v=van-class-lock-20261208';

function setStatus(text, state = 'idle') {
  const label = document.getElementById('ai-status-text');
  const lamp = document.getElementById('ai-status-lamp');
  if (label) label.textContent = text;
  if (lamp) lamp.dataset.state = state;
}

function clearOverlay(canvas) {
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
}

export function createInferenceClient({ sourceCanvas, overlayCanvas, onAutoModeChange = () => {}, onAutoCommand = () => {}, getFlightTelemetry = () => ({ altitude_m: 12 }) }) {
  let socket = null;
  let enabled = false;
  let connecting = false;
  let framePending = false;
  let lastSentAt = 0;
  let lastTelemetryAt = 0;
  let lastCaptureAt = 0;
  let clientFrameSequence = 0;
  let reconnectTimer = null;
  let modelReady = false;
  let lastDetections = [];
  let selectedTrackId = null;
  let ibvsEnabled = false;
  let latestIBVS = null;
  let latestTargetMemory = { status: 'unselected', predicted_xyxy: null };
  let pendingWatchdog = null;
  let browserDetector = null;
  let browserTracks = [];
  let nextBrowserTrackId = 1;
  let browserRunToken = 0;
  let lastBrowserFrameAt = 0;
  let browserFps = 0;
  let browserIBVS = false;
  let browserAltitude = 14;
  const captureCanvas = document.createElement('canvas');
  const captureContext = captureCanvas.getContext('2d', { alpha: false });
  const MAX_FRAME_EDGE = 640;

  const startButton = document.getElementById('ai-toggle');
  const countValue = document.getElementById('ai-count');
  const trackedValue = document.getElementById('tracked-count');
  const latencyValue = document.getElementById('ai-latency');
  const fpsValue = document.getElementById('ai-fps');
  const providerValue = document.getElementById('ai-provider');
  const list = document.getElementById('detections-list');
  const selectedTargetLabel = document.getElementById('selected-target');
  const ibvsButton = document.getElementById('ibvs-toggle');
  const ibvsStatus = document.getElementById('ibvs-status');
  const ibvsTarget = document.getElementById('ibvs-target');
  const ibvsErrorX = document.getElementById('ibvs-error-x');
  const ibvsErrorY = document.getElementById('ibvs-error-y');
  const ibvsErrorScale = document.getElementById('ibvs-error-scale');
  const ibvsCommandLabel = document.getElementById('ibvs-command');
  const ibvsSpeedLabel = document.getElementById('ibvs-target-speed');

  function setButton() {
    if (!startButton) return;
    startButton.textContent = enabled ? 'إيقاف الكشف والتتبع' : (isStaticHostedDemo ? 'تشغيل YOLO + التتبع' : 'تشغيل YOLO + ByteTrack');
    startButton.classList.toggle('active-ai', enabled);
  }

  function sendControl(payload) {
    if (socket && socket.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify(payload));
    }
  }

  function setIBVSButton() {
    if (!ibvsButton) return;
    ibvsButton.disabled = !enabled || !modelReady || selectedTrackId === null;
    ibvsButton.textContent = ibvsEnabled ? 'إيقاف التحكم الآلي IBVS' : 'تفعيل المتابعة الذاتية IBVS';
    ibvsButton.classList.toggle('ibvs-active', ibvsEnabled);
  }

  function setAutoMode(active) {
    ibvsEnabled = Boolean(active);
    onAutoModeChange(ibvsEnabled);
    if (!ibvsEnabled) onAutoCommand({ forward_mps: 0, right_mps: 0, up_mps: 0 });
    setIBVSButton();
  }

  function showIBVS(data) {
    latestIBVS = data || null;
    if (!data) return;
    if (ibvsStatus) {
      const speed = Number(data.errors?.target_speed_mps || 0);
      const stateText = data.state === 'tracking' && data.errors?.edge_clipped
        ? `استعادة الحافة (${(data.errors.edge_sides || []).join('، ')}) · ارتفاع تصحيحي محدود`
        : data.state === 'tracking' && speed > 1.5
          ? `ملاحقة تكيفية · سرعة الهدف التقديرية ${speed.toFixed(1)} م/ث · ارتفاع وسرعة متكيفان`
          : data.state === 'tracking' ? 'يتتبع الهدف بصريًا · تثبيت مع تعويض الحركة' :
        data.state === 'target_reacquiring' ? 'اختفى الهدف مؤقتًا · الحركة متوقفة ومحاولة الاستعادة جارية' :
        data.state === 'target_lost' ? 'فُقد الهدف · الحركة متوقفة' :
        data.enabled ? 'بانتظار ظهور الهدف' : 'التحكم البصري متوقف';
      ibvsStatus.textContent = stateText;
      ibvsStatus.dataset.state = data.state || 'idle';
    }
    if (ibvsTarget) ibvsTarget.textContent = data.target_id == null ? 'الهدف: —' : `الهدف: ID ${data.target_id}`;
    const errors = data.errors || {};
    if (ibvsErrorX) ibvsErrorX.textContent = errors.x == null ? '—' : Number(errors.x).toFixed(2);
    if (ibvsErrorY) ibvsErrorY.textContent = errors.y == null ? '—' : Number(errors.y).toFixed(2);
    if (ibvsErrorScale) ibvsErrorScale.textContent = errors.scale == null ? '—' : Number(errors.scale).toFixed(2);
    const command = data.command || {};
    if (ibvsCommandLabel) {
      const targetSpeed = Number(errors.target_speed_mps || 0);
      const desiredAltitude = Number(errors.desired_altitude_m || 0);
      ibvsCommandLabel.textContent = `F ${Number(command.forward_mps || 0).toFixed(2)} · R ${Number(command.right_mps || 0).toFixed(2)} · UP ${Number(command.up_mps || 0).toFixed(2)} m/s | Target ${targetSpeed.toFixed(1)} m/s · ALT* ${desiredAltitude.toFixed(1)} m`;
    }
    if (ibvsSpeedLabel) ibvsSpeedLabel.textContent = errors.target_speed_mps == null ? '—' : Number(errors.target_speed_mps).toFixed(1);
    if (ibvsEnabled) {
      onAutoCommand(data.target_found ? command : { forward_mps: 0, right_mps: 0, up_mps: 0 });
    }
  }

  function disableIBVS() {
    if (ibvsEnabled) sendControl({ type: 'disable_ibvs' });
    setAutoMode(false);
    showIBVS({ enabled: false, state: 'disabled', target_id: selectedTrackId, errors: {}, command: {} });
  }

  function toggleIBVS() {
    if (ibvsEnabled) {
      sendControl({ type: 'disable_ibvs' });
      return;
    }
    if (selectedTrackId === null) {
      if (ibvsStatus) ibvsStatus.textContent = 'اختر هدفًا من قائمة الأهداف أولًا.';
      return;
    }
    if (!enabled || !modelReady) {
      if (ibvsStatus) ibvsStatus.textContent = 'شغّل الكشف والتتبع أولًا.';
      return;
    }
    sendControl({ type: 'enable_ibvs' });
  }

  function updateSelectedTargetLabel() {
    if (!selectedTargetLabel) return;
    if (selectedTrackId === null) {
      selectedTargetLabel.textContent = 'لم يتم اختيار هدف بعد';
      selectedTargetLabel.classList.remove('has-selection');
      return;
    }
    const slot = trackSlots.find(item => item.trackId === selectedTrackId);
    const visible = slot && performance.now() - slot.lastSeenAt <= TRACK_STALE_MS;
    if (latestTargetMemory.status === 'predicted') {
      selectedTargetLabel.textContent = `الهدف المختار: ID ${selectedTrackId} · اختفى مؤقتًا، جارٍ استعادته`;
    } else if (latestTargetMemory.status === 'searching') {
      selectedTargetLabel.textContent = `الهدف المختار: ID ${selectedTrackId} · البحث عن الهدف مستمر`;
    } else if (latestTargetMemory.status === 'lost') {
      selectedTargetLabel.textContent = `الهدف المختار: ID ${selectedTrackId} · فُقد، الحركة متوقفة`;
    } else {
      selectedTargetLabel.textContent = visible
        ? `الهدف المختار: ID ${selectedTrackId} · ${slot.name}`
        : `الهدف المختار: ID ${selectedTrackId} · خارج مجال الكاميرا مؤقتًا`;
    }
    selectedTargetLabel.classList.add('has-selection');
  }

  function paintDetections(detections, frameWidth, frameHeight, targetMemory = latestTargetMemory) {
    const ctx = overlayCanvas.getContext('2d');
    const width = overlayCanvas.width;
    const height = overlayCanvas.height;
    ctx.clearRect(0, 0, width, height);
    if (!frameWidth || !frameHeight) return;

    const sx = width / frameWidth;
    const sy = height / frameHeight;
    const fontSize = Math.max(12, Math.round(width / 70));
    ctx.lineWidth = Math.max(2, width / 520);
    ctx.font = `600 ${fontSize}px Arial, sans-serif`;
    ctx.textBaseline = 'top';

    for (const detection of detections) {
      const [x1, y1, x2, y2] = detection.xyxy;
      const x = x1 * sx;
      const y = y1 * sy;
      const boxWidth = Math.max(0, (x2 - x1) * sx);
      const boxHeight = Math.max(0, (y2 - y1) * sy);
      const isSelected = detection.track_id !== null && detection.track_id === selectedTrackId;
      const idLabel = detection.track_id === null ? 'ID —' : `ID ${detection.track_id}`;
      const rawNote = detection.raw_name && detection.raw_name !== detection.name ? ` · raw: ${detection.raw_name}` : '';
      const label = `${idLabel} · ${detection.name}${rawNote} · ${(detection.conf * 100).toFixed(0)}%`;
      const textWidth = ctx.measureText(label).width;
      const labelHeight = fontSize + 8;
      const labelY = Math.max(0, y - labelHeight);

      ctx.strokeStyle = isSelected ? '#ffd166' : (detection.track_id === null ? '#73a8c7' : '#35f0ad');
      ctx.lineWidth = isSelected ? Math.max(3, width / 360) : Math.max(2, width / 520);
      ctx.fillStyle = isSelected ? 'rgba(55, 40, 8, 0.92)' : 'rgba(5, 22, 28, 0.86)';
      ctx.strokeRect(x, y, boxWidth, boxHeight);
      ctx.fillRect(x, labelY, textWidth + 12, labelHeight);
      ctx.fillStyle = isSelected ? '#fff0bf' : '#d9fff1';
      ctx.fillText(label, x + 6, labelY + 4);
    }

    // Recovery overlays are always explicitly marked as non-detections.
    // The moving prediction is brief; after that, show the last observed box
    // as a fading "last known" marker until the bounded recovery window ends.
    const isPredicted = targetMemory?.status === 'predicted';
    const isSearching = targetMemory?.status === 'searching';
    const ghostBox = isPredicted
      ? targetMemory.predicted_xyxy
      : (isSearching ? targetMemory.last_known_xyxy : null);
    if (Array.isArray(ghostBox) && ghostBox.length === 4) {
      const [x1, y1, x2, y2] = ghostBox;
      const x = x1 * sx;
      const y = y1 * sy;
      const boxWidth = Math.max(0, (x2 - x1) * sx);
      const boxHeight = Math.max(0, (y2 - y1) * sy);
      const label = isPredicted ? 'موقع متوقع · جارٍ الاستعادة' : 'آخر موقع معروف · جارٍ البحث';
      const textWidth = ctx.measureText(label).width;
      const labelHeight = fontSize + 8;
      const labelY = Math.max(0, y - labelHeight);
      const ageRatio = Math.max(0, Math.min(1, Number(targetMemory.age_ms || 0) / 3500));
      ctx.save();
      ctx.globalAlpha = isPredicted ? 0.95 : (0.72 - ageRatio * 0.32);
      ctx.setLineDash(isPredicted ? [8, 6] : [3, 7]);
      ctx.strokeStyle = '#ffbd59';
      ctx.lineWidth = Math.max(2, width / 420);
      ctx.strokeRect(x, y, boxWidth, boxHeight);
      ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(58, 38, 10, 0.92)';
      ctx.fillRect(x, labelY, textWidth + 12, labelHeight);
      ctx.fillStyle = '#ffe2ad';
      ctx.fillText(label, x + 6, labelY + 4);
      ctx.restore();
    }
  }

  function chooseTarget(trackId, autoFollow = false, detection = null) {
    selectedTrackId = Number(trackId);
    const selection = { type: 'select_target', track_id: selectedTrackId };
    if (detection && Array.isArray(detection.xyxy)) {
      selection.xyxy = detection.xyxy;
      selection.class_id = detection.class_id;
      selection.name = detection.name;
    }
    latestTargetMemory = { status: 'tracking', predicted_xyxy: null };
    sendControl(selection);
    if (autoFollow) {
      if (ibvsStatus) ibvsStatus.textContent = `تم اختيار ID ${selectedTrackId} · جارٍ بدء التتبع الآلي…`;
      sendControl({ type: 'enable_ibvs' });
    }
    for (const slot of trackSlots) {
      const selected = slot.trackId === selectedTrackId;
      slot.row.classList.toggle('selected-target-row', selected);
      slot.row.setAttribute('aria-pressed', String(selected));
    }
    paintDetections(lastDetections, lastFrameWidth, lastFrameHeight, latestTargetMemory);
    updateSelectedTargetLabel();
    setIBVSButton();
  }

  // PHASE23_TARGET_HANDOFF: pointer-centered hit testing for overlapping boxes.
function handleCameraSelection(event) {
    event.preventDefault();
    if (!enabled || !modelReady || !socket || socket.readyState !== WebSocket.OPEN) {
      setStatus(isStaticHostedDemo ? 'شغّل الكشف والتتبع أولًا، ثم انقر على الهدف.' : 'شغّل YOLO + ByteTrack أولًا، ثم انقر على الهدف.', 'connecting');
      return;
    }
    if (!lastFrameWidth || !lastFrameHeight || !lastDetections.length) {
      setStatus('بانتظار أول نتائج الكشف…', 'connecting');
      return;
    }

    const rect = overlayCanvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const canvasX = (event.clientX - rect.left) * overlayCanvas.width / rect.width;
    const canvasY = (event.clientY - rect.top) * overlayCanvas.height / rect.height;
    const frameX = canvasX * lastFrameWidth / overlayCanvas.width;
    const frameY = canvasY * lastFrameHeight / overlayCanvas.height;

    const hits = lastDetections.filter(item => {
      const box = item.xyxy;
      if (!Array.isArray(box) || box.length !== 4) return false;
      const boxWidth = Math.max(1, box[2] - box[0]);
      const boxHeight = Math.max(1, box[3] - box[1]);
      // A small hit-slop makes small/distant targets easier to select without
      // changing their actual detection boxes or any inference thresholds.
      const padX = Math.max(2, boxWidth * 0.06);
      const padY = Math.max(2, boxHeight * 0.06);
      return frameX >= box[0] - padX && frameX <= box[2] + padX &&
        frameY >= box[1] - padY && frameY <= box[3] + padY;
    });
    if (!hits.length) {
      setStatus('انقر داخل إطار أحد الأهداف المكتشفة.', 'ready');
      return;
    }

    const trackedHits = hits.filter(item =>
      item.track_id !== null && item.track_id !== undefined && Number.isInteger(Number(item.track_id))
    );
    if (!trackedHits.length) {
      setStatus(isStaticHostedDemo ? 'جارٍ تثبيت معرّف الهدف، جرّب النقر مجددًا.' : 'تم كشف الجسم، لكن ByteTrack لم يمنحه ID بعد. جرّب النقر مجددًا بعد لحظة.', 'connecting');
      return;
    }

    // Resolve overlapping detections by pointer-to-box-center proximity.
    // This avoids choosing an unrelated tiny box merely because it has less area.
    const selectionMetric = (item) => {
      const [x1, y1, x2, y2] = item.xyxy;
      const boxWidth = Math.max(1, x2 - x1);
      const boxHeight = Math.max(1, y2 - y1);
      const centerX = (x1 + x2) * 0.5;
      const centerY = (y1 + y2) * 0.5;
      const normalizedCenterDistance = Math.hypot(
        (frameX - centerX) / boxWidth,
        (frameY - centerY) / boxHeight
      );
      const pixelDistance = Math.hypot(frameX - centerX, frameY - centerY);
      const confidence = Number(item.conf) || 0;
      const area = boxWidth * boxHeight;
      return { normalizedCenterDistance, pixelDistance, confidence, area };
    };
    trackedHits.sort((a, b) => {
      const ma = selectionMetric(a);
      const mb = selectionMetric(b);
      const normalizedDelta = ma.normalizedCenterDistance - mb.normalizedCenterDistance;
      if (Math.abs(normalizedDelta) > 0.025) return normalizedDelta;
      if (Math.abs(ma.pixelDistance - mb.pixelDistance) > 2) return ma.pixelDistance - mb.pixelDistance;
      if (Math.abs(ma.confidence - mb.confidence) > 0.015) return mb.confidence - ma.confidence;
      return ma.area - mb.area;
    });
    const target = trackedHits[0];
    chooseTarget(Number(target.track_id), true, target);
    setStatus(`تم اختيار ${target.name} · ID ${target.track_id} · التتبع الآلي يعمل`, 'ready');
  }

  let lastFrameWidth = 0;
  let lastFrameHeight = 0;
  const MAX_TRACK_SLOTS = 7;
  const TRACK_STALE_MS = 1800;
  const TRACK_RECYCLE_MS = 3000;
  const trackSlots = [];

  function setSlotEmpty(slot) {
    slot.trackId = null;
    slot.name = '';
    slot.lastSeenAt = 0;
    slot.lastDetection = null;
    slot.row.disabled = true;
    slot.row.classList.remove('selected-target-row', 'is-stale');
    slot.row.classList.add('target-slot-empty');
    slot.row.setAttribute('aria-pressed', 'false');
    slot.nameNode.textContent = 'بانتظار ظهور هدف...';
    slot.confidenceNode.textContent = '—';
  }

  function initializeTrackSlots() {
    if (!list || trackSlots.length) return;
    list.replaceChildren();
    for (let index = 0; index < MAX_TRACK_SLOTS; index += 1) {
      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'detection-row target-row target-slot target-slot-empty';
      row.disabled = true;
      row.setAttribute('aria-pressed', 'false');
      const nameNode = document.createElement('span');
      const confidenceNode = document.createElement('b');
      row.append(nameNode, confidenceNode);
      const slot = { row, nameNode, confidenceNode, trackId: null, name: '', lastSeenAt: 0, lastDetection: null };
      row.addEventListener('click', () => {
        if (slot.trackId !== null) chooseTarget(slot.trackId, false, slot.lastDetection);
      });
      trackSlots.push(slot);
      list.appendChild(row);
      setSlotEmpty(slot);
    }
  }

  function resetTrackSlots() {
    for (const slot of trackSlots) setSlotEmpty(slot);
  }

  function findSlotForTrack(trackId, now) {
    const existing = trackSlots.find(slot => slot.trackId === trackId);
    if (existing) return existing;
    const empty = trackSlots.find(slot => slot.trackId === null);
    if (empty) return empty;
    return trackSlots.find(slot =>
      slot.trackId !== selectedTrackId &&
      slot.lastSeenAt > 0 &&
      now - slot.lastSeenAt > TRACK_RECYCLE_MS
    ) || null;
  }

  function renderList(detections) {
    if (!list) return;
    initializeTrackSlots();
    const now = performance.now();
    const tracked = detections.filter(item =>
      item.track_id !== null &&
      item.track_id !== undefined &&
      Number.isInteger(Number(item.track_id))
    );

    // Update fixed rows in place. A track never jumps to a different row each frame.
    for (const item of tracked) {
      const trackId = Number(item.track_id);
      const slot = findSlotForTrack(trackId, now);
      if (!slot) continue;

      if (slot.trackId !== trackId) {
        setSlotEmpty(slot);
        slot.trackId = trackId;
      }
      slot.name = item.name || 'Object';
      slot.lastDetection = item;
      slot.lastSeenAt = now;
      slot.row.disabled = false;
      slot.row.classList.remove('target-slot-empty', 'is-stale');
      const rawNote = item.raw_name && item.raw_name !== item.name ? ` · raw: ${item.raw_name}` : '';
      slot.nameNode.textContent = `${slot.name} · ID ${trackId}${rawNote}`;
      slot.confidenceNode.textContent = `${(Number(item.conf) * 100).toFixed(0)}%`;
    }

    // Keep momentarily missing tracks visible; keep the chosen target reserved.
    for (const slot of trackSlots) {
      if (slot.trackId === null) continue;
      const age = now - slot.lastSeenAt;
      if (age > TRACK_STALE_MS) {
        slot.row.classList.add('is-stale');
        slot.nameNode.textContent = `${slot.name} · ID ${slot.trackId} · غير ظاهر`;
        slot.confidenceNode.textContent = '—';
        if (age > TRACK_RECYCLE_MS && slot.trackId !== selectedTrackId) {
          setSlotEmpty(slot);
          continue;
        }
      }
      const selected = slot.trackId === selectedTrackId;
      slot.row.classList.toggle('selected-target-row', selected);
      slot.row.setAttribute('aria-pressed', String(selected));
    }

    updateSelectedTargetLabel();
    setIBVSButton();
  }

  const isStaticHostedDemo = window.location.hostname.endsWith('.github.io') ||
    window.location.hostname === 'rawcdn.githack.com' ||
    window.location.hostname === 'raw.githack.com';

  function emitBrowserMessage(message) {
    if (socket?.onmessage) socket.onmessage({ data: JSON.stringify(message) });
  }

  function browserControl(raw) {
    let message;
    try { message = JSON.parse(raw); } catch { return; }
    if (message.type === 'reset_tracker') {
      browserTracks = [];
      nextBrowserTrackId = 1;
      selectedTrackId = null;
      browserIBVS = false;
      emitBrowserMessage({ type: 'tracker_reset' });
    } else if (message.type === 'flight_telemetry') {
      browserAltitude = Number(message.altitude_m) || browserAltitude;
    } else if (message.type === 'select_target') {
      selectedTrackId = Number(message.track_id);
      emitBrowserMessage({ type: 'target_selected', track_id: selectedTrackId });
    } else if (message.type === 'enable_ibvs') {
      browserIBVS = selectedTrackId !== null;
      emitBrowserMessage({ type: 'ibvs_status', enabled: browserIBVS, message: browserIBVS ? 'التحكم البصري يعمل داخل المتصفح.' : 'اختر هدفًا أولًا.' });
    } else if (message.type === 'disable_ibvs') {
      browserIBVS = false;
      emitBrowserMessage({ type: 'ibvs_status', enabled: false, message: 'التحكم البصري متوقف.' });
    }
  }

  function boxIoU(a, b) {
    const x1 = Math.max(a[0], b[0]);
    const y1 = Math.max(a[1], b[1]);
    const x2 = Math.min(a[2], b[2]);
    const y2 = Math.min(a[3], b[3]);
    const intersection = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
    const areaA = Math.max(0, a[2] - a[0]) * Math.max(0, a[3] - a[1]);
    const areaB = Math.max(0, b[2] - b[0]) * Math.max(0, b[3] - b[1]);
    return intersection / Math.max(1, areaA + areaB - intersection);
  }

  function browserTrackRetentionMs() {
    const measuredFps = Math.max(0.5, browserFps || 1);
    return Math.min(5000, Math.max(3000, (1000 / measuredFps) * 4));
  }

  function browserClassesCompatible(first, second) {
    if (first === second) return true;
    const pedestrian = new Set([0, 1]);
    const roadUsers = new Set([2, 3, 4, 5, 6, 7, 8, 9]);
    return (pedestrian.has(first) && pedestrian.has(second)) ||
      (roadUsers.has(first) && roadUsers.has(second));
  }

  function predictBrowserTrack(track, now) {
    const dt = Math.max(0, Math.min(2.5, (now - track.lastSeen) / 1000));
    // Let motion prediction fade during longer occlusions so a stale velocity
    // does not drag the box across the scene and steal a nearby object's ID.
    const motionTime = 1.25 * (1 - Math.exp(-dt / 1.25));
    const [x1, y1, x2, y2] = track.box;
    const cx = (x1 + x2) * 0.5 + track.velocity.x * motionTime;
    const cy = (y1 + y2) * 0.5 + track.velocity.y * motionTime;
    const width = Math.max(2, x2 - x1 + track.velocity.width * motionTime);
    const height = Math.max(2, y2 - y1 + track.velocity.height * motionTime);
    return [cx - width * 0.5, cy - height * 0.5, cx + width * 0.5, cy + height * 0.5];
  }

  function browserAssociationCost(detection, track, now) {
    if (!browserClassesCompatible(detection.class_id, track.classId)) return Infinity;
    const predicted = predictBrowserTrack(track, now);
    const overlap = boxIoU(detection.xyxy, predicted);
    const d = detection.xyxy;
    const dx = ((d[0] + d[2]) - (predicted[0] + predicted[2])) * 0.5;
    const dy = ((d[1] + d[3]) - (predicted[1] + predicted[3])) * 0.5;
    const scale = Math.max(8, Math.hypot(predicted[2] - predicted[0], predicted[3] - predicted[1]) * 0.5);
    const centerDistance = Math.hypot(dx, dy) / scale;
    if (overlap < 0.02 && centerDistance > 1.5) return Infinity;
    const oldArea = Math.max(1, (predicted[2] - predicted[0]) * (predicted[3] - predicted[1]));
    const newArea = Math.max(1, (d[2] - d[0]) * (d[3] - d[1]));
    const sizePenalty = Math.min(1, Math.abs(Math.log(newArea / oldArea)) / Math.log(4));
    const agePenalty = Math.min(0.22, Math.max(0, now - track.lastSeen) / browserTrackRetentionMs() * 0.22);
    const classPenalty = detection.class_id === track.classId ? 0 : 0.12;
    return 0.50 * (1 - overlap) + 0.35 * Math.min(1, centerDistance / 1.5) + 0.08 * sizePenalty + agePenalty + classPenalty;
  }

  function updateBrowserTrack(track, item, now) {
    const dt = Math.max(0.04, Math.min(2.5, (now - track.lastSeen) / 1000));
    const old = track.box;
    const next = item.xyxy;
    const oldCenter = { x: (old[0] + old[2]) * 0.5, y: (old[1] + old[3]) * 0.5 };
    const nextCenter = { x: (next[0] + next[2]) * 0.5, y: (next[1] + next[3]) * 0.5 };
    const smooth = (prior, measured) => prior * 0.55 + measured * 0.45;
    track.velocity.x = smooth(track.velocity.x, (nextCenter.x - oldCenter.x) / dt);
    track.velocity.y = smooth(track.velocity.y, (nextCenter.y - oldCenter.y) / dt);
    track.velocity.width = smooth(track.velocity.width, ((next[2] - next[0]) - (old[2] - old[0])) / dt);
    track.velocity.height = smooth(track.velocity.height, ((next[3] - next[1]) - (old[3] - old[1])) / dt);
    track.box = next.slice();

    // Keep the public track label stable across occasional car/van/truck
    // classification flips, while retaining the raw model result for voting.
    const rawClassId = item.class_id;
    const rawClassName = item.name || 'Object';
    const stableClass = updateTrackClassState(track.classState, item, now);
    track.classId = stableClass.classId;
    track.className = stableClass.className;
    item.model_class_id = rawClassId;
    item.model_class_name = rawClassName;
    item.class_id = stableClass.classId;
    item.name = stableClass.className;
    item.raw_name = rawClassName;
    track.lastSeen = now;
  }

  function assignBrowserTracks(detections, now) {
    const retentionMs = browserTrackRetentionMs();
    browserTracks = browserTracks.filter(track => now - track.lastSeen < retentionMs);
    const pairs = [];
    detections.forEach((item, detectionIndex) => browserTracks.forEach((track, trackIndex) => {
      const cost = browserAssociationCost(item, track, now);
      if (cost < 0.94) pairs.push({ detectionIndex, trackIndex, cost });
    }));
    pairs.sort((a, b) => a.cost - b.cost);
    const usedDetections = new Set();
    const usedTracks = new Set();
    for (const pair of pairs) {
      if (usedDetections.has(pair.detectionIndex) || usedTracks.has(pair.trackIndex)) continue;
      const item = detections[pair.detectionIndex];
      const track = browserTracks[pair.trackIndex];
      item.track_id = track.id;
      updateBrowserTrack(track, item, now);
      usedDetections.add(pair.detectionIndex);
      usedTracks.add(pair.trackIndex);
    }
    detections.forEach((item, index) => {
      if (usedDetections.has(index)) return;
      const rawClassId = item.class_id;
      const rawClassName = item.name || 'Object';
      const classState = createTrackClassState(rawClassId, rawClassName, item.conf, now);
      const track = {
        id: nextBrowserTrackId++,
        box: item.xyxy.slice(),
        classId: classState.classId,
        className: classState.className,
        classState,
        lastSeen: now,
        velocity: { x: 0, y: 0, width: 0, height: 0 }
      };
      item.model_class_id = rawClassId;
      item.model_class_name = rawClassName;
      item.class_id = classState.classId;
      item.name = classState.className;
      item.raw_name = rawClassName;
      browserTracks.push(track);
      item.track_id = track.id;
    });
    return detections;
  }

  function browserIBVSResult(detections, width, height) {
    const target = detections.find(item => Number(item.track_id) === selectedTrackId);
    if (!browserIBVS || !target) {
      return { enabled: browserIBVS, target_found: false, target_id: selectedTrackId, state: browserIBVS ? 'target_lost' : 'disabled', errors: {}, command: { forward_mps: 0, right_mps: 0, up_mps: 0 } };
    }
    const [x1, y1, x2, y2] = target.xyxy;
    const x = ((x1 + x2) / 2 - width / 2) / (width / 2);
    const y = ((y1 + y2) / 2 - height / 2) / (height / 2);
    const scale = Math.sqrt(((x2 - x1) * (y2 - y1)) / (width * height));
    return {
      enabled: true, target_found: true, target_id: selectedTrackId, state: 'tracking',
      errors: { x, y, scale, target_speed_mps: 0, desired_altitude_m: browserAltitude },
      command: {
        forward_mps: Math.max(-5.8, Math.min(5.8, -y * 3.45 + (0.158 - scale) * 1.05)),
        right_mps: Math.max(-5.8, Math.min(5.8, x * 3.35)),
        up_mps: 0
      }
    };
  }

  function connect() {
    if (isStaticHostedDemo) {
      if (connecting || browserDetector || (socket && socket.readyState === WebSocket.OPEN)) return;
      connecting = true;
      setStatus('جارٍ تجهيز نموذج YOLO في المتصفح…', 'connecting');
    } else {
      if (connecting || (socket && (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING))) return;
      connecting = true;
      setStatus('جارٍ الاتصال بخادم Python…', 'connecting');
    }
    if (isStaticHostedDemo) {
      socket = { readyState: WebSocket.CONNECTING, bufferedAmount: 0, send: browserControl, close() { this.readyState = WebSocket.CLOSED; } };
    } else {
      const host = window.location.hostname || '127.0.0.1';
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      socket = new WebSocket(`${protocol}//${host}:8000/ws/inference`);
    }
    socket.binaryType = 'arraybuffer';

    socket.onopen = () => {
      connecting = false;
      setStatus('اتصل بالخادم · بانتظار النموذج', 'connecting');
    };

    socket.onmessage = event => {
      let message;
      try { message = JSON.parse(event.data); } catch { return; }
      if (message.type === 'ready') {
        modelReady = Boolean(message.model_ready);
        if (providerValue) providerValue.textContent = message.device || (isStaticHostedDemo ? 'WebGPU' : 'الخادم');
        if (modelReady) {
          setStatus(isStaticHostedDemo ? `نموذج YOLO جاهز في المتصفح · ${message.device || 'WebGPU'}` : `YOLO + ByteTrack جاهزان · ${message.device || 'CPU'}`, 'ready');
          if (enabled) sendControl({ type: 'reset_tracker' });
        } else {
          setStatus(message.message || 'تعذر تحميل نموذج YOLO', 'error');
        }
        return;
      }
      if (message.type === 'target_selected') {
        selectedTrackId = message.track_id;
        renderList(lastDetections);
        updateSelectedTargetLabel();
        setIBVSButton();
        return;
      }
      if (message.type === 'tracker_reset') {
        selectedTrackId = null;
        latestTargetMemory = { status: 'unselected', predicted_xyxy: null };
        resetTrackSlots();
        setAutoMode(false);
        updateSelectedTargetLabel();
        showIBVS({ enabled: false, state: 'disabled', errors: {}, command: {} });
        setIBVSButton();
        return;
      }
      if (message.type === 'ibvs_status') {
        setAutoMode(Boolean(message.enabled));
        if (ibvsStatus && message.message) ibvsStatus.textContent = message.message;
        if (!message.enabled) onAutoCommand({ forward_mps: 0, right_mps: 0, up_mps: 0 });
        return;
      }
      if (message.type === 'error') {
        framePending = false;
        clearTimeout(pendingWatchdog);
        setStatus(message.message || 'خطأ في الكشف والتتبع', 'error');
        return;
      }
      if (message.type === 'result') {
        framePending = false;
        clearTimeout(pendingWatchdog);
        modelReady = true;
        lastDetections = message.detections || [];
        lastFrameWidth = message.frame_width || 0;
        lastFrameHeight = message.frame_height || 0;
        latestTargetMemory = message.target_memory || { status: 'unselected', predicted_xyxy: null };
        if (message.selected_target_id !== null && message.selected_target_id !== undefined) {
          const nextSelectedId = Number(message.selected_target_id);
          if (latestTargetMemory.reassociated && latestTargetMemory.previous_track_id !== null && latestTargetMemory.previous_track_id !== undefined) {
            const reservedSlot = trackSlots.find(slot => slot.trackId === Number(latestTargetMemory.previous_track_id));
            if (reservedSlot) reservedSlot.trackId = nextSelectedId;
          }
          selectedTrackId = nextSelectedId;
        }
        paintDetections(lastDetections, lastFrameWidth, lastFrameHeight, latestTargetMemory);
        const trackedCount = Number(message.tracked_count || 0);
        if (countValue) countValue.textContent = String(message.detection_count ?? lastDetections.length);
        if (trackedValue) trackedValue.textContent = String(trackedCount);
        if (latencyValue) latencyValue.textContent = `${Number(message.inference_ms || 0).toFixed(0)} ms`;
        if (fpsValue && isStaticHostedDemo) fpsValue.textContent = Number(message.inference_fps || 0).toFixed(1);
        renderList(lastDetections);
        if (message.ibvs) showIBVS(message.ibvs);
        setStatus(isStaticHostedDemo ? `YOLO يعمل · متعقب المتصفح · ${message.device || 'WebGPU'}` : `YOLO + ByteTrack يعملان · ${message.device || 'CPU'}`, 'ready');
      }
    };

    socket.onerror = () => {
      connecting = false;
      framePending = false;
      clearTimeout(pendingWatchdog);
      modelReady = false;
      setStatus('تعذر الاتصال · تأكد من تشغيل backend', 'error');
    };

    socket.onclose = () => {
      lastCaptureAt = 0;
      connecting = false;
      framePending = false;
      clearTimeout(pendingWatchdog);
      modelReady = false;
      setAutoMode(false);
      if (enabled) {
        setStatus('انقطع الاتصال · إعادة المحاولة…', 'error');
        clearTimeout(reconnectTimer);
        reconnectTimer = setTimeout(connect, 2000);
      } else {
        setStatus('الخادم غير متصل', 'offline');
      }
    };

    if (isStaticHostedDemo) {
      import('./browserYolo.js').then(({ createBrowserYoloDetector }) =>
        createBrowserYoloDetector(text => setStatus(text, 'connecting'))
      ).then(detector => {
        browserDetector = detector;
        connecting = false;
        socket.readyState = WebSocket.OPEN;
        socket.onopen();
        socket.onmessage({ data: JSON.stringify({ type: 'ready', model_ready: true, device: detector.provider }) });
        setStatus(`نموذج YOLO جاهز في المتصفح · ${detector.provider}`, 'ready');
        if (providerValue) providerValue.textContent = detector.provider;
        setButton();
        const trackerLabel = document.querySelector('.ai-card .tiny-label');
        if (trackerLabel) trackerLabel.textContent = 'MOTION + CLASS / BROWSER';
      }).catch(error => {
        connecting = false;
        socket.readyState = WebSocket.CLOSED;
        setStatus(error.message || 'تعذر تحميل نموذج YOLO للمتصفح.', 'error');
      });
    }
  }

  function start() {
    browserRunToken += 1;
    lastBrowserFrameAt = 0;
    browserFps = 0;
    if (fpsValue) fpsValue.textContent = '0';
    lastCaptureAt = 0;
    enabled = true;
    setButton();
    selectedTrackId = null;
    latestTargetMemory = { status: 'unselected', predicted_xyxy: null };
    lastDetections = [];
    resetTrackSlots();
    setAutoMode(false);
    showIBVS({ enabled: false, state: 'disabled', errors: {}, command: {} });
    renderList(lastDetections);
    updateSelectedTargetLabel();
    setIBVSButton();
    connect();
    sendControl({ type: 'reset_tracker' });
  }

  function stop() {
    browserRunToken += 1;
    lastCaptureAt = 0;
    enabled = false;
    if (!isStaticHostedDemo) framePending = false;
    clearTimeout(pendingWatchdog);
    setButton();
    sendControl({ type: 'disable_ibvs' });
    setAutoMode(false);
    sendControl({ type: 'reset_tracker' });
    showIBVS({ enabled: false, state: 'disabled', errors: {}, command: {} });
    lastDetections = [];
    resetTrackSlots();
    lastFrameWidth = 0;
    lastFrameHeight = 0;
    selectedTrackId = null;
    latestTargetMemory = { status: 'unselected', predicted_xyxy: null };
    if (countValue) countValue.textContent = '0';
    if (trackedValue) trackedValue.textContent = '0';
    if (latencyValue) latencyValue.textContent = '—';
    if (fpsValue) fpsValue.textContent = '0';
    renderList([]);
    clearOverlay(overlayCanvas);
    updateSelectedTargetLabel();
    setIBVSButton();
    setStatus(isStaticHostedDemo
      ? 'نموذج YOLO جاهز في المتصفح · الكشف متوقف'
      : (socket && socket.readyState === WebSocket.OPEN ? 'الخادم متصل · الكشف والتتبع متوقفان' : 'الخادم غير متصل'), 'offline');
  }

  function resizeOverlay() {
    const width = sourceCanvas.width || 1;
    const height = sourceCanvas.height || 1;
    if (overlayCanvas.width !== width || overlayCanvas.height !== height) {
      overlayCanvas.width = width;
      overlayCanvas.height = height;
      paintDetections(lastDetections, lastFrameWidth, lastFrameHeight);
    }
  }

  function update(now) {
    if (!enabled || !socket || socket.readyState !== WebSocket.OPEN || !modelReady) return;
    if (isStaticHostedDemo) {
      if (!browserDetector || framePending) return;
      const minimumInterval = browserDetector.provider === 'WebGPU' ? 50 : 80;
      // framePending already prevents overlap. Do not add the previous
      // inference duration to this interval; slow runs naturally set their
      // own cadence, while fast devices can use the newer camera frame sooner.
      if (now - lastSentAt < minimumInterval) return;
      framePending = true;
      lastSentAt = now;
      const runToken = browserRunToken;
      const detector = browserDetector;
      detector.infer(sourceCanvas).then(result => {
        if (!enabled || runToken !== browserRunToken || detector !== browserDetector) return;
        const width = sourceCanvas.width || 1;
        const height = sourceCanvas.height || 1;
        const trackedDetections = assignBrowserTracks(result.detections, performance.now());
        const completedAt = performance.now();
        if (lastBrowserFrameAt > 0) {
          const instantFps = 1000 / Math.max(1, completedAt - lastBrowserFrameAt);
          browserFps = browserFps ? browserFps * 0.7 + instantFps * 0.3 : instantFps;
        }
        lastBrowserFrameAt = completedAt;
        emitBrowserMessage({
          type: 'result', detections: trackedDetections, frame_width: width, frame_height: height,
          detection_count: trackedDetections.length,
          tracked_count: trackedDetections.filter(item => item.track_id !== null).length,
          inference_ms: result.inferenceMs, inference_fps: browserFps, device: detector.provider,
          selected_target_id: selectedTrackId,
          target_memory: { status: selectedTrackId === null ? 'unselected' : 'tracking', predicted_xyxy: null },
          ibvs: browserIBVSResult(trackedDetections, width, height)
        });
      }).catch(error => {
        if (runToken === browserRunToken) setStatus(`تعذر تشغيل نموذج YOLO: ${error.message}`, 'error');
      })
        .finally(() => { framePending = false; });
      return;
    }
    // Send measured altitude independently of the image stream so Python can
    // convert apparent image motion into a rough ground-speed estimate.
    if (now - lastTelemetryAt >= 180 && socket.bufferedAmount < 500_000) {
      let telemetry = {};
      try { telemetry = getFlightTelemetry() || {}; } catch { telemetry = {}; }
      const altitude = Number(telemetry.altitude_m);
      if (Number.isFinite(altitude)) sendControl({ type: 'flight_telemetry', altitude_m: altitude });
      lastTelemetryAt = now;
    }
    // Only one image is in flight, preventing stale-frame buildup on the laptop.
    if (framePending || now - lastSentAt < 65 || socket.bufferedAmount > 500_000) return;

    const sourceWidth = sourceCanvas.width || 1;
    const sourceHeight = sourceCanvas.height || 1;
    const scale = Math.min(1, MAX_FRAME_EDGE / Math.max(sourceWidth, sourceHeight));
    const width = Math.max(1, Math.round(sourceWidth * scale));
    const height = Math.max(1, Math.round(sourceHeight * scale));
    if (captureCanvas.width !== width || captureCanvas.height !== height) {
      captureCanvas.width = width;
      captureCanvas.height = height;
    }

    framePending = true;
    lastSentAt = now;
    const captureStartedAt = performance.now();
    const captureIntervalMs = lastCaptureAt > 0 ? captureStartedAt - lastCaptureAt : 0;
    lastCaptureAt = captureStartedAt;
    captureContext.drawImage(sourceCanvas, 0, 0, width, height);
    const drawMs = performance.now() - captureStartedAt;
    captureCanvas.toBlob(blob => {
      if (!blob || !enabled || !socket || socket.readyState !== WebSocket.OPEN) {
        framePending = false;
        return;
      }
      try {
        sendControl({
          type: 'frame_meta',
          seq: ++clientFrameSequence,
          capture_interval_ms: Number(captureIntervalMs.toFixed(1)),
          draw_ms: Number(drawMs.toFixed(2)),
          blob_bytes: blob.size,
          source_width: sourceWidth,
          source_height: sourceHeight
        });
        socket.send(blob);
        clearTimeout(pendingWatchdog);
        pendingWatchdog = setTimeout(() => { framePending = false; }, 10000);
      } catch (error) {
        framePending = false;
        setStatus(`تعذر إرسال الإطار: ${error.message}`, 'error');
      }
    }, 'image/jpeg', 0.66);
  }

  startButton?.addEventListener('click', () => enabled ? stop() : start());
  ibvsButton?.addEventListener('click', toggleIBVS);
  overlayCanvas.addEventListener('pointerdown', handleCameraSelection);
  resizeOverlay();
  initializeTrackSlots();
  updateSelectedTargetLabel();
  connect();

  return {
    update,
    resize: resizeOverlay,
    isEnabled: () => enabled,
    isIBVSEnabled: () => ibvsEnabled,
    getSelectedTrackId: () => selectedTrackId,
    disableIBVS,
    destroy: () => {
      browserRunToken += 1;
      enabled = false;
      disableIBVS();
      overlayCanvas.removeEventListener('pointerdown', handleCameraSelection);
      clearTimeout(reconnectTimer);
      clearTimeout(pendingWatchdog);
      if (socket && socket.readyState <= WebSocket.OPEN) socket.close();
      browserDetector?.dispose();
    }
  };
}

