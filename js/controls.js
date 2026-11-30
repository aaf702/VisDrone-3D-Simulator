import * as THREE from 'three';

// PHASE24_CAMERA_RELATIVE_STRAFE: manual D/A and arrow keys follow camera-right.

export function setupControls(drone, worldCamera, orbitControls, onUpdate, onReset = () => {}) {
  const pressed = new Set();
  const keyMap = {KeyW:'w',KeyA:'a',KeyS:'s',KeyD:'d',KeyR:'r',KeyF:'f',KeyJ:'j',KeyL:'l',ArrowLeft:'a',ArrowRight:'d'};
  window.addEventListener('keydown',event=>{
    const key=keyMap[event.code];
    if(key && !event.repeat){pressed.add(key);event.preventDefault();}
  });
  window.addEventListener('keyup',event=>{const key=keyMap[event.code];if(key)pressed.delete(key);});
  window.addEventListener('blur',()=>pressed.clear());
  document.querySelectorAll('[data-key]').forEach(button=>{
    const key=button.dataset.key;
    const down=event=>{event.preventDefault();pressed.add(key);button.classList.add('active');};
    const up=()=>{pressed.delete(key);button.classList.remove('active');};
    button.addEventListener('pointerdown',down);button.addEventListener('pointerup',up);
    button.addEventListener('pointerleave',up);button.addEventListener('pointercancel',up);
  });

  const startPosition=drone.position.clone();
  const startYaw=drone.rotation.y;
  const velocity=new THREE.Vector3();
  const autoVelocity=new THREE.Vector3();
  let autoMode=false;
  let autoCommand={forward_mps:0,right_mps:0,up_mps:0};
  let autoCommandAt=0;
  let bank=0, pitch=0;
  // Inference replies are not guaranteed at display-frame rate. Hold a fresh
  // command briefly, then fade it to zero before a hard safety timeout.
  const AUTO_COMMAND_FADE_START_MS=1800;
  const AUTO_COMMAND_TIMEOUT_MS=3000;
  const acceleration=12, drag=2.8, maxSpeed=9, turnSpeed=1.15;
  document.getElementById('reset-button').addEventListener('click',()=>{
    drone.position.copy(startPosition);drone.rotation.set(0,startYaw,0);velocity.set(0,0,0);autoVelocity.set(0,0,0);onReset();onUpdate(0);
  });
  document.getElementById('home-button').addEventListener('click',()=>{
    worldCamera.position.set(128,104,154);worldCamera.lookAt(0,0,0);
    orbitControls.target.set(0,0,0);orbitControls.update();
  });

  return {
    update(dt){
      const yaw=drone.rotation.y;
      const forward=new THREE.Vector3(Math.sin(yaw),0,Math.cos(yaw));
      const right=new THREE.Vector3(Math.cos(yaw),0,-Math.sin(yaw));
      if(autoMode){
        // Stop following stale commands if inference pauses or the WebSocket stalls.
        const commandAge = performance.now() - autoCommandAt;
        const commandScale = commandAge <= AUTO_COMMAND_FADE_START_MS
          ? 1
          : Math.max(0, Math.min(1, 1 - (commandAge - AUTO_COMMAND_FADE_START_MS) / (AUTO_COMMAND_TIMEOUT_MS - AUTO_COMMAND_FADE_START_MS)));
        const command = commandScale > 0
          ? {
              forward_mps: autoCommand.forward_mps * commandScale,
              right_mps: autoCommand.right_mps * commandScale,
              up_mps: autoCommand.up_mps * commandScale
            }
          : {forward_mps:0,right_mps:0,up_mps:0};
        // The onboard camera's 180-degree Y rotation reverses image-right vs body +X.
        const desired=forward.clone().multiplyScalar(command.forward_mps)
          .addScaledVector(right,-command.right_mps);
        const planarDesired = Math.hypot(desired.x, desired.z);
        if(planarDesired>9.0){desired.x*=9.0/planarDesired;desired.z*=9.0/planarDesired;}
        desired.y=command.up_mps;
        const delta=desired.sub(autoVelocity);
        const requestedPlanarSpeed=Math.hypot(command.forward_mps,command.right_mps);
        const autoAcceleration=8.2+Math.min(4.0,requestedPlanarSpeed*.48);
        const maxDelta=autoAcceleration*dt;
        if(delta.length()>maxDelta)delta.setLength(maxDelta);
        autoVelocity.add(delta);
        drone.position.addScaledVector(autoVelocity,dt);
        drone.position.x=THREE.MathUtils.clamp(drone.position.x,-122,122);
        drone.position.z=THREE.MathUtils.clamp(drone.position.z,-170,170);
        drone.position.y=THREE.MathUtils.clamp(drone.position.y,2,42);
        const lateral=autoVelocity.dot(right);
        const forwardSpeed=autoVelocity.dot(forward);
        bank=THREE.MathUtils.damp(bank,THREE.MathUtils.clamp(-lateral*.022,-.16,.16),5,dt);
        pitch=THREE.MathUtils.damp(pitch,THREE.MathUtils.clamp(forwardSpeed*.012,-.10,.10),5,dt);
        drone.rotation.z=bank;drone.rotation.x=pitch;
        onUpdate(autoVelocity.length());
        return;
      }
      const input=new THREE.Vector3();
      if(pressed.has('w'))input.add(forward);
      if(pressed.has('s'))input.sub(forward);
      // Match the manual strafe direction to the mirrored onboard camera basis.
      if(pressed.has('d'))input.addScaledVector(right,-1);
      if(pressed.has('a'))input.addScaledVector(right,1);
      if(input.lengthSq()>0)input.normalize().multiplyScalar(acceleration);
      velocity.addScaledVector(input,dt);
      velocity.multiplyScalar(Math.exp(-drag*dt));
      if(velocity.length()>maxSpeed)velocity.setLength(maxSpeed);
      drone.position.addScaledVector(velocity,dt);
      if(pressed.has('r'))drone.position.y+=7*dt;
      if(pressed.has('f'))drone.position.y-=7*dt;
      if(pressed.has('j'))drone.rotation.y+=turnSpeed*dt;
      if(pressed.has('l'))drone.rotation.y-=turnSpeed*dt;
      drone.position.x=THREE.MathUtils.clamp(drone.position.x,-122,122);
      drone.position.z=THREE.MathUtils.clamp(drone.position.z,-170,170);
      drone.position.y=THREE.MathUtils.clamp(drone.position.y,2,42);
      // Smooth body banking follows velocity in the drone's local frame.
      const lateral=velocity.dot(right);
      const forwardSpeed=velocity.dot(forward);
      bank=THREE.MathUtils.damp(bank,THREE.MathUtils.clamp(-lateral*.020,-.16,.16),5,dt);
      pitch=THREE.MathUtils.damp(pitch,THREE.MathUtils.clamp(forwardSpeed*.010,-.10,.10),5,dt);
      drone.rotation.z=bank;drone.rotation.x=pitch;
      onUpdate(velocity.length());
    },
    setAutoMode(active){
      const next=Boolean(active);
      if(next && !autoMode){
        velocity.set(0,0,0);
        autoVelocity.set(0,0,0);
      } else if(!next && autoMode){
        // Carry the current world velocity into manual flight so disabling IBVS
        // does not snap the drone to an instant stop.
        velocity.copy(autoVelocity);
        autoVelocity.set(0,0,0);
      }
      autoMode=next;
      if(!autoMode){autoCommand={forward_mps:0,right_mps:0,up_mps:0};autoCommandAt=0;}
    },
    setAutoCommand(command={}){
      autoCommandAt=performance.now();
      autoCommand={
        forward_mps:THREE.MathUtils.clamp(Number(command.forward_mps)||0,-8.6,8.6),
        right_mps:THREE.MathUtils.clamp(Number(command.right_mps)||0,-8.6,8.6),
        up_mps:THREE.MathUtils.clamp(Number(command.up_mps)||0,-0.32,1.45)
      };
    },
    isAutoMode(){return autoMode;},
    getSpeed(){return autoMode?autoVelocity.length():velocity.length();}
  };
}
