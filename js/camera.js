import * as THREE from 'three';

export function createDroneCamera(drone) {
  // A 48-degree vertical FOV and a downward pitch create an oblique aerial view.
  // With the default XYZ Euler order and a 180-degree Y rotation, positive X
  // is required to point the camera down toward the road (not up at the sky).
  const camera = new THREE.PerspectiveCamera(48, 16 / 9, 0.1, 240);
  camera.position.set(0, -0.04, 0.92);
  camera.rotation.set(0.78, Math.PI, 0);
  camera.layers.set(0);
  drone.add(camera);
  return camera;
}

export function createWorldCamera() {
  const camera = new THREE.PerspectiveCamera(52, 1, 0.1, 700);
  camera.position.set(54, 46, 58);
  camera.lookAt(0, 0, 0);
  camera.layers.enable(1);
  return camera;
}
