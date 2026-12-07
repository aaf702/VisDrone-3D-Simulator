import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { clone as cloneSkeleton } from 'three/addons/utils/SkeletonUtils.js';

const MODEL_URLS = {
  car: './assets/models/family_sedan_lod2.glb',
  estateCar: './assets/models/family_estate_car_lod2.glb',
  rallyCar: './assets/models/rally_car_lod2.glb',
  van: './assets/models/delivery_van_lod2.glb',
  // Retained for manifest verification only; these are not loaded by the active scene.
  bus: './assets/models/city_bus_lod2.glb',
  truck: './assets/models/tow_truck_lod2.glb',
  personA: './assets/models/casual_walker_lod2.glb',
  personB: './assets/models/hiker_lod2.glb',
  drone: './assets/models/quadcopter.glb'
};

/**
 * Local GLB loader for the simulation. Models are downloaded once by the
 * Phase 19 installer, cached here, and cloned for each moving actor.
 * Existing procedural meshes remain visible until a GLB has loaded.
 */
const ASSET_NAMES = Object.keys(MODEL_URLS).filter((key) => key !== 'bus' && key !== 'truck');

export function createModelAssetLibrary(renderer, onStatus = () => {}) {
  const ktx2 = new KTX2Loader()
    .setTranscoderPath('https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/libs/basis/')
    .detectSupport(renderer);
  const loader = new GLTFLoader()
    .setKTX2Loader(ktx2)
    .setMeshoptDecoder(MeshoptDecoder);
  const cache = new Map();
  const pendingAttachments = [];
  const statuses = new Map(ASSET_NAMES.map((key) => [key, { state: 'waiting', progress: 0, error: '' }]));

  function publishStatus(key, state, progress = 0, error = '') {
    statuses.set(key, { state, progress, error });
    const values = [...statuses.values()];
    onStatus({
      total: values.length,
      loaded: values.filter((item) => item.state === 'loaded').length,
      failed: values.filter((item) => item.state === 'failed').length,
      pending: values.filter((item) => item.state === 'loading' || item.state === 'waiting').length,
      assets: Object.fromEntries([...statuses.entries()])
    });
  }

  function load(key) {
    if (!MODEL_URLS[key]) return Promise.reject(new Error(`Unknown 3D asset: ${key}`));
    if (!cache.has(key)) {
      publishStatus(key, 'loading');
      const request = new Promise((resolve, reject) => {
        loader.load(MODEL_URLS[key], resolve, (event) => {
          const progress = event.total ? Math.round((event.loaded / event.total) * 100) : 0;
          publishStatus(key, 'loading', progress);
        }, reject);
      }).then((gltf) => {
        publishStatus(key, 'loaded', 100);
        return gltf;
      }).catch((error) => {
        cache.delete(key);
        publishStatus(key, 'failed', 0, error?.message || String(error));
        throw error;
      });
      cache.set(key, request);
    }
    return cache.get(key);
  }

  function fitModel(root, fit = {}) {
    root.updateMatrixWorld(true);
    let box = new THREE.Box3().setFromObject(root);
    const size = box.getSize(new THREE.Vector3());
    if (![size.x, size.y, size.z].every((value) => Number.isFinite(value) && value > 1e-5)) {
      throw new Error('Loaded GLB has empty or invalid bounds');
    }

    let scale;
    if (fit.heightOnly) {
      // Pedestrians and the drone keep their authored proportions.
      scale = (fit.height || size.y) / size.y;
    } else {
      // Fit vehicles into the existing simulation footprint without stretching.
      const limits = [];
      if (fit.width) limits.push(fit.width / size.x);
      if (fit.height) limits.push(fit.height / size.y);
      if (fit.depth) limits.push(fit.depth / size.z);
      scale = limits.length ? Math.min(...limits) : 1;
    }
    root.scale.setScalar(scale);
    root.updateMatrixWorld(true);
    box = new THREE.Box3().setFromObject(root);
    const center = box.getCenter(new THREE.Vector3());
    root.position.x -= center.x;
    root.position.y -= fit.originCenter ? center.y : box.min.y;
    root.position.z -= center.z;
    root.updateMatrixWorld(true);
    return root;
  }

  function applyPaintColor(root, colorHex) {
    const paintParts = /paint|body|exterior|shell|bonnet|hood|boot|trunk|door|fender|bumper|quarter/i;
    const protectedParts = /glass|window|windshield|windscreen|wheel|tire|tyre|rim|chrome|grille|seat|interior|steering|brake|exhaust|lamp|light|lens|indicator|mirror|rubber|plastic|trim|badge|plate|number/i;
    const clonedMaterials = new Map();
    let recolored = 0;

    function nodePathName(object) {
      const names = [];
      for (let current = object; current; current = current.parent) {
        if (current.name) names.push(current.name);
      }
      return names.join(' ').toLowerCase();
    }

    function recolorMaterial(material, partName) {
      if (!material) return material;
      const materialName = (material.name || '').toLowerCase();
      if (protectedParts.test(materialName) || protectedParts.test(partName)) return material;
      if (!paintParts.test(materialName) && !paintParts.test(partName)) return material;

      if (!clonedMaterials.has(material)) {
        const clone = material.clone();
        if (clone.color) clone.color.setHex(colorHex);
        clone.needsUpdate = true;
        clonedMaterials.set(material, clone);
      }
      recolored += 1;
      return clonedMaterials.get(material);
    }

    root.traverse((object) => {
      if (!object.isMesh || !object.material) return;
      const partName = nodePathName(object);
      object.material = Array.isArray(object.material)
        ? object.material.map((material) => recolorMaterial(material, partName))
        : recolorMaterial(object.material, partName);
    });

    if (!recolored) {
      console.warn('[VisDrone 3D] No named paint material found for vehicle color override:', colorHex.toString(16));
    }
  }

  function attachModel(group, key, fit = {}, options = {}) {
    const attachment = load(key).then((gltf) => {
      // SkeletonUtils is required for independent animated pedestrian rigs.
      const modelRoot = cloneSkeleton(gltf.scene);
      fitModel(modelRoot, fit);
      if (Number.isInteger(options.paintColor)) applyPaintColor(modelRoot, options.paintColor);
      modelRoot.traverse((object) => {
        if (object.isMesh) {
          // Moving actors do not cast dynamic shadows. The city shadow map is
          // rendered once after all assets settle, avoiding per-frame shadow work.
          object.castShadow = false;
          object.receiveShadow = false;
          if (Number.isInteger(options.layer)) object.layers.set(options.layer);
        }
      });

      // Hide, but do not delete, the procedural fallback.
      for (const child of [...group.children]) child.visible = false;
      group.add(modelRoot);
      group.userData.importedModel = modelRoot;
      options.onReady?.(modelRoot, gltf);
      return modelRoot;
    }).catch((error) => {
      // Keep the fallback visible, but do not let moving fallback meshes
      // invalidate the static city shadow map.
      group.traverse((object) => {
        if (object.isMesh) object.castShadow = false;
      });
      console.warn(`[VisDrone 3D] Could not load ${key}; keeping procedural fallback.`, error);
      return null;
    });
    pendingAttachments.push(attachment);
    return attachment;
  }

  function whenReady() {
    return Promise.all(pendingAttachments);
  }

  return {
    attachModel,
    load,
    whenReady,
    getStatus: () => Object.fromEntries([...statuses.entries()]),
    dispose() {
      ktx2.dispose();
      cache.clear();
    }
  };
}

