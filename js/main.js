import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createWorld } from './world.js';
import { createVehicles } from './vehicles.js';
import { createDrone } from './drone.js';
import { createDroneCamera, createWorldCamera } from './camera.js';
import { setupControls } from './controls.js';
import { createInferenceClient } from './inference.js';
import { createModelAssetLibrary } from './modelAssets.js';

const worldContainer=document.getElementById('world-view');
const cameraContainer=document.getElementById('camera-view');
const appShell=document.querySelector('.app-shell');
const scene=new THREE.Scene();
createWorld(scene);
const worldCamera=createWorldCamera();

function makeRenderer(container, options={}){
  const renderer=new THREE.WebGLRenderer({
    antialias:options.antialias ?? true,
    alpha:false,
    preserveDrawingBuffer:Boolean(options.preserveDrawingBuffer),
    powerPreference:'high-performance'
  });
  renderer.setPixelRatio(options.pixelRatio ?? Math.min(window.devicePixelRatio,1.25));
  renderer.shadowMap.enabled=options.shadows ?? false;
  renderer.shadowMap.type=THREE.PCFSoftShadowMap;
  renderer.outputColorSpace=THREE.SRGBColorSpace;
  renderer.toneMapping=THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure=1.05;
  container.appendChild(renderer.domElement);
  return renderer;
}
const worldRenderer=makeRenderer(worldContainer,{pixelRatio:Math.min(window.devicePixelRatio,1.0),shadows:true});
// The city and its casters are static. Defer one shadow-map render until all
// moving GLB actors have replaced their procedural fallback meshes.
worldRenderer.shadowMap.autoUpdate=false;
// Lower FPV render cost; the camera image is still captured at the canvas resolution.
const cameraRenderer=makeRenderer(cameraContainer,{preserveDrawingBuffer:true,pixelRatio:1,antialias:false,shadows:false});
// Load the original CC0 GLB models; tracking, controls, camera and IBVS stay intact.
const modelAssetStatus=document.getElementById('model-assets-status');
const assetLabels={
  car:'سيدان',estateCar:'سيارة Estate',rallyCar:'رالي',van:'فان',bus:'حافلة',
  truck:'شاحنة',personA:'مشاة',personB:'مشاة إضافي',drone:'درون'
};
const modelAssets=createModelAssetLibrary(worldRenderer,(snapshot)=>{
  if(!modelAssetStatus)return;
  const failed=Object.entries(snapshot.assets).filter(([,item])=>item.state==='failed');
  modelAssetStatus.dataset.state=failed.length?'error':snapshot.pending?'loading':'ready';
  modelAssetStatus.textContent=failed.length
    ? `تعذر تحميل ${failed.map(([key])=>assetLabels[key]||key).join('، ')}`
    : snapshot.pending?`تحميل المجسمات ${snapshot.loaded}/${snapshot.total}`:`المجسمات جاهزة ${snapshot.loaded}/${snapshot.total}`;
  modelAssetStatus.title=failed.length
    ? failed.map(([key,item])=>`${assetLabels[key]||key}: ${MODEL_URLS_FOR_STATUS[key]||''} · ${item.error}`).join('\n')
    : 'نماذج Phase 19 الأصلية مع بديل إجرائي عند فشل التحميل.';
});
const MODEL_URLS_FOR_STATUS={
  car:'assets/models/family_sedan_lod2.glb',estateCar:'assets/models/family_estate_car_lod2.glb',
  rallyCar:'assets/models/rally_car_lod2.glb',van:'assets/models/delivery_van_lod2.glb',
  bus:'assets/models/city_bus_lod2.glb',truck:'assets/models/tow_truck_lod2.glb',
  personA:'assets/models/casual_walker_lod2.glb',personB:'assets/models/hiker_lod2.glb',drone:'assets/models/quadcopter.glb'
};
const actors=createVehicles(scene,modelAssets);
const drone=createDrone(scene,modelAssets);
const droneCamera=createDroneCamera(drone);
let disposed=false;
modelAssets.whenReady().then(()=>{
  if(!disposed) worldRenderer.shadowMap.needsUpdate=true;
});
let controlsApi=null;
let autoModeActive=false;
const inferenceClient=createInferenceClient({
  sourceCanvas:cameraRenderer.domElement,
  overlayCanvas:document.getElementById('detection-overlay'),
  onAutoModeChange:(active)=>{
    autoModeActive=Boolean(active);
    controlsApi?.setAutoMode(autoModeActive);
    const state=document.getElementById('flight-state');
    if(state)state.textContent=autoModeActive?'AUTO IBVS':'MANUAL FLIGHT';
  },
  onAutoCommand:(command)=>controlsApi?.setAutoCommand(command),
  getFlightTelemetry:()=>({ altitude_m: drone.position.y })
});
const orbit=new OrbitControls(worldCamera,worldRenderer.domElement);
orbit.target.set(0,0,0);orbit.enableDamping=true;orbit.dampingFactor=.06;
worldCamera.position.set(128,104,154);
worldCamera.lookAt(0,0,0);
orbit.maxPolarAngle=Math.PI*.48;orbit.minDistance=16;orbit.maxDistance=430;

function resize(){
  for(const [container,renderer,camera] of [[worldContainer,worldRenderer,worldCamera],[cameraContainer,cameraRenderer,droneCamera]]){
    // A collapsed panel has no layout box. Keep its previous canvas resolution
    // so the hidden camera can continue feeding YOLO at the last valid size.
    if(container.clientWidth<=0 || container.clientHeight<=0) continue;
    const w=Math.max(1,container.clientWidth),h=Math.max(1,container.clientHeight);
    renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();
  }
}
const observer=new ResizeObserver(()=>{resize();inferenceClient.resize();});
observer.observe(worldContainer);observer.observe(cameraContainer);resize();

// Each viewport can be resized independently or collapsed without destroying
// its renderer. ResizeObserver will update the WebGL projection after changes.
const viewWeights = { small: '0.72fr', medium: '1fr', large: '1.42fr' };
for (const kind of ['world', 'camera']) {
  const card = document.querySelector(`.${kind}-card`);
  const sizeSelect = document.querySelector(`[data-view-size="${kind}"]`);
  const toggleButton = document.querySelector(`[data-view-toggle="${kind}"]`);
  sizeSelect?.addEventListener('change', () => {
    const size = sizeSelect.value in viewWeights ? sizeSelect.value : 'medium';
    appShell?.style.setProperty(`--${kind}-track`, viewWeights[size]);
    card?.setAttribute('data-size', size);
    requestAnimationFrame(resize);
  });
  toggleButton?.addEventListener('click', () => {
    const minimized = card?.classList.toggle('is-minimized') ?? false;
    toggleButton.textContent = minimized ? 'استعادة' : 'تصغير';
    toggleButton.setAttribute('aria-expanded', String(!minimized));
    toggleButton.setAttribute('aria-label', minimized ? 'استعادة نافذة العرض' : 'تصغير نافذة العرض');
    requestAnimationFrame(resize);
  });
}


let speed=0;
function updateReadouts(currentSpeed=0){
  speed=currentSpeed;
  const alt=drone.position.y;
  const heading=(THREE.MathUtils.radToDeg(drone.rotation.y)%360+360)%360;
  const x=drone.position.x,z=drone.position.z;
  document.getElementById('altitude-value').innerHTML=alt.toFixed(1)+' <small>m</small>';
  document.getElementById('altitude-readout').textContent='ALT '+alt.toFixed(1)+' m';
  document.getElementById('speed-value').innerHTML=currentSpeed.toFixed(1)+' <small>m/s</small>';
  document.getElementById('speed-readout').textContent='SPD '+currentSpeed.toFixed(1)+' m/s';
  document.getElementById('heading-value').innerHTML=Math.round(heading)+'<small>°</small>';
  document.getElementById('heading-readout').textContent='HDG '+String(Math.round(heading)).padStart(3,'0')+'°';
  document.getElementById('world-x').textContent=x.toFixed(1);
  document.getElementById('world-z').textContent=z.toFixed(1);
  document.getElementById('flight-state').textContent=autoModeActive?'AUTO IBVS':(currentSpeed>.35?'IN FLIGHT':'STANDBY');
}

document.getElementById('objects-value').textContent='0';
document.getElementById('cars-count').textContent=actors.cars;
document.getElementById('people-count').textContent=actors.people;
const controls=setupControls(drone,worldCamera,orbit,updateReadouts,()=>inferenceClient.disableIBVS());
controlsApi=controls;

let trafficPaused=false;
const trafficButton=document.getElementById('traffic-toggle');
const trafficSpeed=document.getElementById('traffic-speed');
const trafficSpeedValue=document.getElementById('traffic-speed-value');

function applyTrafficSpeed(value){
  const scale=actors.setSpeedScale(value);
  if(trafficSpeed && Number(trafficSpeed.value)!==scale)trafficSpeed.value=String(scale);
  if(trafficSpeedValue)trafficSpeedValue.textContent=scale.toFixed(2)+'×';
}
applyTrafficSpeed(0.55);
trafficSpeed?.addEventListener('input',()=>applyTrafficSpeed(trafficSpeed.value));

trafficButton.addEventListener('click',()=>{
  trafficPaused=!trafficPaused;
  actors.setPaused(trafficPaused);
  trafficButton.textContent=trafficPaused?'استئناف حركة البيئة':'إيقاف حركة البيئة';
  document.getElementById('traffic-state').textContent=trafficPaused?'PAUSE':'ON';
});

let followDrone=false;
const followButton=document.getElementById('follow-button');
let followOffset=new THREE.Vector3().subVectors(worldCamera.position,drone.position);
followButton.addEventListener('click',()=>{
  followDrone=!followDrone;
  if(followDrone)followOffset.subVectors(worldCamera.position,drone.position);
  followButton.textContent=followDrone?'إيقاف تتبّع الدرون':'تتبّع الدرون في العالم';
  followButton.classList.toggle('primary-button',followDrone);
});

let previous=performance.now(),elapsed=0;
let actorAccumulator=0;
let lastWorldRender=0,lastCameraRender=0;
const ACTOR_UPDATE_STEP=1/30;
const WORLD_RENDER_INTERVAL=1000/24;
const WORLD_RENDER_INTERVAL_DURING_INFERENCE=1000/12;
// Keep the camera preview close to the inference capture rate while reserving
// GPU time for the external world view.
const CAMERA_RENDER_INTERVAL=1000/18;
let perfWindowStart=performance.now();
let perfLoopFrames=0,perfWorldRenders=0,perfCameraRenders=0;
function animate(now){
  requestAnimationFrame(animate);
  perfLoopFrames+=1;
  const dt=Math.min((now-previous)/1000,.04);previous=now;elapsed+=dt;
  controls.update(dt);
  actorAccumulator+=dt;
  while(actorAccumulator>=ACTOR_UPDATE_STEP){
    const actorElapsed=elapsed-actorAccumulator+ACTOR_UPDATE_STEP;
    actors.update(ACTOR_UPDATE_STEP,actorElapsed);
    drone.userData.update?.(ACTOR_UPDATE_STEP);
    actorAccumulator-=ACTOR_UPDATE_STEP;
  }
  if(followDrone){
    worldCamera.position.copy(drone.position).add(followOffset);
    orbit.target.copy(drone.position);
  }
  orbit.update();
  const worldRenderInterval=inferenceClient.isEnabled()?WORLD_RENDER_INTERVAL_DURING_INFERENCE:WORLD_RENDER_INTERVAL;
  // The world view is secondary while inference is active. Reduce its
  // draw rate under load and skip it entirely while its panel is collapsed.
  if(worldContainer.clientWidth>0 && worldContainer.clientHeight>0 && now-lastWorldRender>=worldRenderInterval){
    worldRenderer.render(scene,worldCamera);
    perfWorldRenders+=1;
    lastWorldRender=now;
  }
  if(now-lastCameraRender>=CAMERA_RENDER_INTERVAL){
    cameraRenderer.render(scene,droneCamera);
    perfCameraRenders+=1;
    lastCameraRender=now;
  }
  inferenceClient.update(now);
  const perfElapsed=now-perfWindowStart;
  if(perfElapsed>=1000){
    window.__visDronePerf={
      loopFPS:Number((perfLoopFrames*1000/perfElapsed).toFixed(1)),
      worldFPS:Number((perfWorldRenders*1000/perfElapsed).toFixed(1)),
      cameraFPS:Number((perfCameraRenders*1000/perfElapsed).toFixed(1))
    };
    const cameraFpsLabel=document.getElementById('sim-fps');
    if(cameraFpsLabel)cameraFpsLabel.textContent=window.__visDronePerf.cameraFPS.toFixed(1);
    perfWindowStart=now;
    perfLoopFrames=0;perfWorldRenders=0;perfCameraRenders=0;
  }
}
updateReadouts(0);
requestAnimationFrame(animate);
window.addEventListener('beforeunload',()=>{disposed=true;observer.disconnect();inferenceClient.destroy();modelAssets.dispose();});

