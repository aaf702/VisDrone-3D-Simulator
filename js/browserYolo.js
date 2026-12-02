const MODEL_URL = './models/best.onnx';
// Bump this suffix only when the exported ONNX weights change.
const MODEL_CACHE_NAME = 'visdrone-yolo-model-v1';
// best.onnx is exported with a fixed 512x512 input. Keep this exact shape;
// changing it would require re-exporting the model and can change accuracy.
const MODEL_SIZE = 512;
const CLASS_NAMES = [
  'Pedestrian', 'People', 'Bicycle', 'Car', 'Van', 'Truck',
  'Tricycle', 'Awning-tricycle', 'Bus', 'Motor', 'Others'
];

let runtimePromise;

function configureWasm(ort) {
  const base = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.23.2/dist/';
  ort.env.wasm.wasmPaths = base;
  // GitHub Pages does not provide cross-origin isolation headers, so most
  // visitors must use a single WASM thread. Avoid proxy workers here:
  // they can fail to initialize in some mobile browsers.
  ort.env.wasm.numThreads = globalThis.crossOriginIsolated && typeof SharedArrayBuffer !== 'undefined'
    ? Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1))
    : 1;
  ort.env.wasm.proxy = false;
}

async function loadModelBytes(onStatus) {
  const modelUrl = new URL(MODEL_URL, document.baseURI).href;
  const request = new Request(modelUrl);
  let cache = null;

  // CacheStorage avoids downloading the full model again on later visits.
  // It is optional: private modes or storage restrictions fall back to fetch.
  if (typeof caches !== 'undefined') {
    try {
      cache = await caches.open(MODEL_CACHE_NAME);
    } catch (error) {
      console.warn('[VisDrone YOLO] Model cache is unavailable; using network cache.', error);
    }
  }

  let response = null;
  if (cache) {
    try {
      response = await cache.match(request);
    } catch (error) {
      console.warn('[VisDrone YOLO] Could not read the model cache.', error);
    }
  }

  const fromCache = Boolean(response);
  if (response) {
    onStatus('تم العثور على نموذج YOLO محفوظ على الجهاز…');
  } else {
    onStatus('جارٍ تنزيل نموذج YOLO لأول مرة…');
    response = await fetch(request, { cache: 'force-cache' });
    if (!response.ok) throw new Error(`تعذر تنزيل نموذج YOLO (${response.status})`);

    if (cache) {
      try {
        await cache.put(request, response.clone());
      } catch (error) {
        // A full or restricted cache must never prevent inference from starting.
        console.warn('[VisDrone YOLO] Could not persist the model; continuing.', error);
      }
    }
  }

  if (!response.ok) throw new Error(`تعذر قراءة نموذج YOLO (${response.status})`);
  return { bytes: await response.arrayBuffer(), fromCache };
}

async function loadRuntime() {
  if (!runtimePromise) {
    runtimePromise = (async () => {
      const base = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.23.2/dist/';
      try {
        if (!navigator.gpu) throw new Error('WebGPU is unavailable');
        const ort = await import(`${base}ort.webgpu.min.mjs`);
        configureWasm(ort);
        return { ort, provider: 'webgpu' };
      } catch (webgpuError) {
        const ort = await import(`${base}ort.min.mjs`);
        configureWasm(ort);
        return { ort, provider: 'wasm', webgpuError };
      }
    })();
  }
  return runtimePromise;
}

export async function createBrowserYoloDetector(onStatus = () => {}) {
  const totalStartedAt = performance.now();
  onStatus('جارٍ تجهيز محرك ONNX Runtime…');
  const runtimeStartedAt = performance.now();
  const { ort, provider } = await loadRuntime();
  const runtimeMs = performance.now() - runtimeStartedAt;

  const modelStartedAt = performance.now();
  const { bytes: modelBytes, fromCache } = await loadModelBytes(onStatus);
  const modelMs = performance.now() - modelStartedAt;

  let session;
  let activeProvider = provider;
  onStatus(provider === 'webgpu'
    ? 'جارٍ تهيئة جلسة YOLO على WebGPU…'
    : 'جارٍ تهيئة جلسة YOLO على CPU / WASM…');
  const sessionStartedAt = performance.now();
  try {
    if (provider === 'wasm') configureWasm(ort);
    session = await ort.InferenceSession.create(modelBytes, {
      executionProviders: [provider],
      graphOptimizationLevel: 'all',
      enableCpuMemArena: true
    });
  } catch (error) {
    if (provider !== 'webgpu') throw error;
    onStatus('تعذر إنشاء جلسة WebGPU؛ جارٍ استخدام المعالج…');
    configureWasm(ort);
    session = await ort.InferenceSession.create(modelBytes, {
      executionProviders: ['wasm'],
      graphOptimizationLevel: 'all',
      enableCpuMemArena: true
    });
    activeProvider = 'wasm';
  }
  const sessionMs = performance.now() - sessionStartedAt;

  const inputCanvas = document.createElement('canvas');
  inputCanvas.width = MODEL_SIZE;
  inputCanvas.height = MODEL_SIZE;
  const context = inputCanvas.getContext('2d', { willReadFrequently: true });
  const labels = session.inputNames;
  const planeSize = MODEL_SIZE * MODEL_SIZE;
  const input = new Float32Array(planeSize * 3);
  input.fill(114 / 255);
  const tensor = new ort.Tensor('float32', input, [1, 3, MODEL_SIZE, MODEL_SIZE]);

  // Run one warm-up before enabling live detection to pay one-time GPU setup
  // during loading instead of charging it to the first displayed inference.
  onStatus('جارٍ إحماء نموذج YOLO قبل بدء الكشف…');
  const warmupStartedAt = performance.now();
  try {
    await session.run({ [labels[0]]: tensor });
  } catch (error) {
    if (activeProvider !== 'webgpu') throw error;
    try { await session.release(); } catch { /* Continue with the CPU fallback. */ }
    onStatus('تعذر تشغيل WebGPU؛ جارٍ إعادة التهيئة على CPU / WASM…');
    configureWasm(ort);
    session = await ort.InferenceSession.create(modelBytes, {
      executionProviders: ['wasm'],
      graphOptimizationLevel: 'all',
      enableCpuMemArena: true
    });
    activeProvider = 'wasm';
    await session.run({ [session.inputNames[0]]: tensor });
  }
  const warmupMs = performance.now() - warmupStartedAt;
  const totalLoadMs = performance.now() - totalStartedAt;
  console.info('[VisDrone YOLO] Ready', {
    provider: activeProvider,
    modelSource: fromCache ? 'CacheStorage' : 'network',
    runtimeMs: Math.round(runtimeMs),
    modelMs: Math.round(modelMs),
    sessionMs: Math.round(sessionMs),
    warmupMs: Math.round(warmupMs),
    totalMs: Math.round(totalLoadMs)
  });
  onStatus(`YOLO جاهز · ${activeProvider === 'webgpu' ? 'WebGPU' : 'CPU / WASM'} · ${fromCache ? 'من التخزين المحلي' : 'تم تنزيل النموذج'} · ${(totalLoadMs / 1000).toFixed(1)} ث`);

  return {
    provider: activeProvider === 'webgpu' ? 'WebGPU' : 'CPU / WASM',
    async infer(sourceCanvas) {
      const width = sourceCanvas.width || 1;
      const height = sourceCanvas.height || 1;
      const scale = Math.min(MODEL_SIZE / width, MODEL_SIZE / height);
      const drawWidth = Math.max(1, Math.round(width * scale));
      const drawHeight = Math.max(1, Math.round(height * scale));
      const padX = (MODEL_SIZE - drawWidth) / 2;
      const padY = (MODEL_SIZE - drawHeight) / 2;
      context.fillStyle = 'rgb(114,114,114)';
      context.fillRect(0, 0, MODEL_SIZE, MODEL_SIZE);
      context.imageSmoothingEnabled = true;
      context.drawImage(sourceCanvas, padX, padY, drawWidth, drawHeight);

      const pixels = context.getImageData(0, 0, MODEL_SIZE, MODEL_SIZE).data;
      for (let pixel = 0; pixel < planeSize; pixel += 1) {
        const offset = pixel * 4;
        input[pixel] = pixels[offset] / 255;
        input[planeSize + pixel] = pixels[offset + 1] / 255;
        input[planeSize * 2 + pixel] = pixels[offset + 2] / 255;
      }

      const inferenceStartedAt = performance.now();
      const output = await session.run({ [labels[0]]: tensor });
      const inferenceMs = performance.now() - inferenceStartedAt;
      const prediction = output[session.outputNames[0]];
      const detections = [];
      const rowSize = 6;
      for (let row = 0; row < prediction.dims[1]; row += 1) {
        const index = row * rowSize;
        const confidence = prediction.data[index + 4];
        if (confidence < 0.22) continue;
        const classId = Math.round(prediction.data[index + 5]);
        const x1 = Math.max(0, Math.min(width, (prediction.data[index] - padX) / scale));
        const y1 = Math.max(0, Math.min(height, (prediction.data[index + 1] - padY) / scale));
        const x2 = Math.max(0, Math.min(width, (prediction.data[index + 2] - padX) / scale));
        const y2 = Math.max(0, Math.min(height, (prediction.data[index + 3] - padY) / scale));
        if (x2 - x1 < 2 || y2 - y1 < 2) continue;
        detections.push({
          xyxy: [x1, y1, x2, y2],
          conf: confidence,
          class_id: classId,
          name: CLASS_NAMES[classId] || `Class ${classId}`,
          raw_name: CLASS_NAMES[classId] || `Class ${classId}`,
          track_id: null
        });
      }
      return { detections, inferenceMs };
    },
    dispose() {
      session.release();
    }
  };
}

