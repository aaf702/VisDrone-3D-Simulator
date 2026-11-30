const MODEL_URL = './models/best.onnx';
// best.onnx is exported with a fixed 512x512 input. Keep this exact shape;
// changing it would require re-exporting the model and can change accuracy.
const MODEL_SIZE = 512;
const CLASS_NAMES = [
  'Pedestrian', 'People', 'Bicycle', 'Car', 'Van', 'Truck',
  'Tricycle', 'Awning-tricycle', 'Bus', 'Motor', 'Others'
];

let runtimePromise;

async function loadRuntime() {
  if (!runtimePromise) {
    runtimePromise = (async () => {
      const base = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.23.2/dist/';
      try {
        if (!navigator.gpu) throw new Error('WebGPU is unavailable');
        const ort = await import(`${base}ort.webgpu.min.mjs`);
        ort.env.wasm.wasmPaths = base;
        return { ort, provider: 'webgpu' };
      } catch {
        const ort = await import(`${base}ort.min.mjs`);
        ort.env.wasm.wasmPaths = base;
        ort.env.wasm.numThreads = globalThis.crossOriginIsolated && typeof SharedArrayBuffer !== 'undefined'
          ? Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1))
          : 1;
        // Keep CPU/WASM work off the rendering thread where ORT supports it.
        ort.env.wasm.proxy = true;
        return { ort, provider: 'wasm' };
      }
    })();
  }
  return runtimePromise;
}

export async function createBrowserYoloDetector(onStatus = () => {}) {
  const { ort, provider } = await loadRuntime();
  onStatus('جارٍ تحميل نموذج YOLO إلى المتصفح…');
  const model = await fetch(MODEL_URL, { cache: 'force-cache' });
  if (!model.ok) throw new Error(`تعذر تنزيل نموذج YOLO (${model.status})`);
  const modelBytes = await model.arrayBuffer();
  let session;
  let activeProvider = provider;
  try {
    if (provider === 'wasm') {
      ort.env.wasm.wasmPaths = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.23.2/dist/';
      ort.env.wasm.numThreads = globalThis.crossOriginIsolated && typeof SharedArrayBuffer !== 'undefined'
        ? Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1))
        : 1;
      ort.env.wasm.proxy = true;
    }
    session = await ort.InferenceSession.create(modelBytes, {
      executionProviders: [provider],
      graphOptimizationLevel: 'all',
      enableCpuMemArena: true
    });
  } catch (error) {
    if (provider !== 'webgpu') throw error;
    onStatus('هذا المتصفح لا يدعم WebGPU؛ جارٍ استخدام المعالج…');
    ort.env.wasm.wasmPaths = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.23.2/dist/';
    ort.env.wasm.numThreads = globalThis.crossOriginIsolated && typeof SharedArrayBuffer !== 'undefined'
      ? Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1))
      : 1;
    ort.env.wasm.proxy = true;
    session = await ort.InferenceSession.create(modelBytes, {
      executionProviders: ['wasm'],
      graphOptimizationLevel: 'all'
    });
    activeProvider = 'wasm';
  }

  const inputCanvas = document.createElement('canvas');
  inputCanvas.width = MODEL_SIZE;
  inputCanvas.height = MODEL_SIZE;
  const context = inputCanvas.getContext('2d', { willReadFrequently: true });
  const labels = session.inputNames;
  const planeSize = MODEL_SIZE * MODEL_SIZE;
  const input = new Float32Array(planeSize * 3);
  input.fill(114 / 255);
  const tensor = new ort.Tensor('float32', input, [1, 3, MODEL_SIZE, MODEL_SIZE]);

  // Pay one-time kernel/allocator setup during model loading, not on the first
  // live frame. If WebGPU fails at first execution, retry on WASM.
  try {
    await session.run({ [labels[0]]: tensor });
  } catch (error) {
    if (activeProvider !== 'webgpu') throw error;
    await session.release();
    onStatus('تعذر تهيئة WebGPU؛ جارٍ استخدام WASM…');
    ort.env.wasm.wasmPaths = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.23.2/dist/';
    ort.env.wasm.numThreads = globalThis.crossOriginIsolated && typeof SharedArrayBuffer !== 'undefined'
      ? Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1))
      : 1;
    ort.env.wasm.proxy = true;
    session = await ort.InferenceSession.create(modelBytes, {
      executionProviders: ['wasm'],
      graphOptimizationLevel: 'all',
      enableCpuMemArena: true
    });
    activeProvider = 'wasm';
    await session.run({ [labels[0]]: tensor });
  }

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

