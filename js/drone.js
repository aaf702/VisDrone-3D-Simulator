import * as THREE from 'three';

export function createDrone(scene, modelAssets = null) {
  const drone = new THREE.Group();
  const frameMat = new THREE.MeshStandardMaterial({color:0x202e3e,metalness:.6,roughness:.3});
  const accentMat = new THREE.MeshStandardMaterial({color:0x40b9e9,metalness:.35,roughness:.28,emissive:0x07354b});
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.0,.25,.82),frameMat);
  body.castShadow=true; drone.add(body);
  const top = new THREE.Mesh(new THREE.BoxGeometry(.55,.1,.46),accentMat); top.position.y=.17; drone.add(top);
  const nose = new THREE.Mesh(new THREE.BoxGeometry(.28,.14,.2),accentMat); nose.position.set(0,.02,.49); drone.add(nose);
  const rotors=[];
  for (const [x,z] of [[-.88,-.72],[.88,-.72],[-.88,.72],[.88,.72]]) {
    const arm=new THREE.Mesh(new THREE.BoxGeometry(1.02,.075,.11),frameMat);
    arm.position.set(x*.48,.02,z*.48); arm.rotation.y=Math.atan2(z,x); drone.add(arm);
    const motor=new THREE.Mesh(new THREE.CylinderGeometry(.15,.17,.17,12),accentMat);
    motor.position.set(x,.12,z); motor.castShadow=true; drone.add(motor);
    const rotor=new THREE.Group(); rotor.position.set(x,.22,z); drone.add(rotor);
    const bladeMat=new THREE.MeshStandardMaterial({color:0x9ac6d9,metalness:.45,roughness:.3,transparent:true,opacity:.82});
    const blade1=new THREE.Mesh(new THREE.BoxGeometry(.88,.025,.09),bladeMat);
    const blade2=new THREE.Mesh(new THREE.BoxGeometry(.09,.025,.88),bladeMat);
    rotor.add(blade1,blade2); rotors.push(rotor);
  }
  const cameraHousing=new THREE.Mesh(new THREE.SphereGeometry(.17,14,12),frameMat);
  cameraHousing.position.set(0,-.13,.48); drone.add(cameraHousing);
  const lens=new THREE.Mesh(new THREE.SphereGeometry(.085,14,12),new THREE.MeshStandardMaterial({color:0x07131e,metalness:.8,roughness:.12,emissive:0x123d57}));
  lens.position.set(0,-.13,.61); drone.add(lens);
  const redLight=new THREE.Mesh(new THREE.SphereGeometry(.07,8,8),new THREE.MeshBasicMaterial({color:0xff4141}));
  redLight.position.set(-.92,.18,-.72); drone.add(redLight);
  const greenLight=new THREE.Mesh(new THREE.SphereGeometry(.07,8,8),new THREE.MeshBasicMaterial({color:0x31ff9a}));
  greenLight.position.set(.92,.18,-.72); drone.add(greenLight);
  drone.position.set(0,14,42);
  drone.userData.update=(dt)=>{
    rotors.forEach((rotor,i)=>{rotor.rotation.y += dt*(i%2===0?38:-38);});
    if (drone.userData.importedRotors) {
      drone.userData.importedRotors.forEach((rotor,i)=>{
        rotor.rotation.y += dt*(i%2===0?42:-42);
      });
    }
  };

  // Keep the drone visible in the external world view (layer 1), but not
  // in its own onboard camera (which renders layer 0 only).
  drone.traverse((object)=>{
    if(object.isMesh) object.layers.set(1);
  });
  drone.layers.set(1);
  scene.add(drone);

  if (modelAssets) {
    modelAssets.attachModel(drone,'drone',{height:.78,heightOnly:true,originCenter:true},{
      layer:1,
      onReady:(modelRoot)=>{
        const rotorsFound=[];
        modelRoot.traverse((object)=>{
          if(object!==modelRoot && /(rotor|propeller|prop_)/i.test(object.name)) rotorsFound.push(object);
        });
        drone.userData.importedRotors=rotorsFound;
      }
    });
  }
  return drone;
}
