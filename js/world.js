import * as THREE from 'three';

const TAU = Math.PI * 2;

function addRing(scene, innerRadius, outerRadius, material, y = 0, segments = 192, receiveShadow = false) {
  const mesh = new THREE.Mesh(new THREE.RingGeometry(innerRadius, outerRadius, segments), material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = y;
  mesh.receiveShadow = receiveShadow;
  scene.add(mesh);
  return mesh;
}

function addDisc(scene, radius, material, y = 0, segments = 128, receiveShadow = false) {
  const mesh = new THREE.Mesh(new THREE.CircleGeometry(radius, segments), material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = y;
  mesh.receiveShadow = receiveShadow;
  scene.add(mesh);
  return mesh;
}

function addBox(scene, geometry, material, position, rotationY = 0, castShadow = false, receiveShadow = true) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.copy(position);
  mesh.rotation.y = rotationY;
  mesh.castShadow = castShadow;
  mesh.receiveShadow = receiveShadow;
  scene.add(mesh);
  return mesh;
}

function addInstanced(scene, geometry, material, items, configure) {
  const mesh = new THREE.InstancedMesh(geometry, material, items.length);
  mesh.instanceMatrix.setUsage(THREE.StaticDrawUsage);
  const dummy = new THREE.Object3D();
  items.forEach((item, index) => {
    configure(dummy, item, index);
    dummy.updateMatrix();
    mesh.setMatrixAt(index, dummy.matrix);
  });
  mesh.count = items.length;
  mesh.computeBoundingSphere();
  // Repeated static details do not need to sample the shadow map.
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  scene.add(mesh);
  return mesh;
}

function createBuildings(scene) {
  const palette = [0x9cabb5, 0xc4ad92, 0x879ba7, 0xb8bbb4, 0x8e9e91, 0xc1a2a0, 0x899ab1, 0xb7a48d];
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x66737b, roughness: .9 });
  const windowMat = new THREE.MeshStandardMaterial({
    color: 0x456174, metalness: .08, roughness: .34,
    emissive: 0x142632, side: THREE.DoubleSide
  });
  const buildingGeo = new THREE.BoxGeometry(1, 1, 1);
  const roofGeo = new THREE.BoxGeometry(1, 1, 1);
  const utilityGeo = new THREE.BoxGeometry(1, 1, 1);
  const buildings = [];
  const count = 20;
  for (let i = 0; i < count; i += 1) {
    const angle = (i / count) * TAU + Math.PI / 20;
    const radius = 128 + (i % 2) * 5;
    const height = 18 + ((i * 7) % 5) * 4.2;
    const width = 13 + (i % 3) * 1.4;
    const depth = 17 + (i % 2) * 2.5;
    buildings.push({ angle, radius, height, width, depth, color: palette[i % palette.length] });
  }

  const bodies = new THREE.InstancedMesh(buildingGeo, new THREE.MeshStandardMaterial({ roughness: .88 }), count);
  const roofs = new THREE.InstancedMesh(roofGeo, roofMat, count);
  const units = new THREE.InstancedMesh(utilityGeo, new THREE.MeshStandardMaterial({ color: 0x87969d, roughness: .82 }), count);
  const dummy = new THREE.Object3D();
  buildings.forEach((b, index) => {
    const x = Math.cos(b.angle) * b.radius;
    const z = Math.sin(b.angle) * b.radius;
    const yaw = -b.angle;
    dummy.position.set(x, b.height / 2, z);
    dummy.rotation.set(0, yaw, 0);
    dummy.scale.set(b.width, b.height, b.depth);
    dummy.updateMatrix();
    bodies.setMatrixAt(index, dummy.matrix);
    bodies.setColorAt(index, new THREE.Color(b.color));

    dummy.position.set(x, b.height + .13, z);
    dummy.scale.set(b.width + .5, .26, b.depth + .5);
    dummy.updateMatrix();
    roofs.setMatrixAt(index, dummy.matrix);

    dummy.position.set(x - Math.cos(b.angle) * b.width * .18, b.height + .62, z - Math.sin(b.angle) * b.width * .18);
    dummy.scale.set(2.2, .9, 1.9);
    dummy.updateMatrix();
    units.setMatrixAt(index, dummy.matrix);
  });
  bodies.instanceMatrix.needsUpdate = true;
  bodies.instanceColor.needsUpdate = true;
  roofs.instanceMatrix.needsUpdate = true;
  units.instanceMatrix.needsUpdate = true;
  // Buildings are the principal static shadow casters. Roof trim and rooftop
  // utilities stay out of the shadow pass to keep the city lightweight.
  bodies.castShadow = true;
  bodies.receiveShadow = false;
  roofs.castShadow = false;
  roofs.receiveShadow = false;
  units.castShadow = false;
  units.receiveShadow = false;
  scene.add(bodies, roofs, units);

  // All facade windows share one draw call rather than creating hundreds of meshes.
  const windowGeo = new THREE.PlaneGeometry(1.25, 1.45);
  const windowMatrices = [];
  const parent = new THREE.Object3D();
  const local = new THREE.Object3D();
  const worldMatrix = new THREE.Matrix4();
  const localMatrix = new THREE.Matrix4();
  buildings.forEach((b) => {
    parent.position.set(Math.cos(b.angle) * b.radius, 0, Math.sin(b.angle) * b.radius);
    parent.rotation.y = -b.angle;
    parent.updateMatrixWorld(true);
    const floors = Math.max(2, Math.floor((b.height - 3) / 4.2));
    const columns = 4;
    for (const side of [-1, 1]) {
      for (let floor = 0; floor < floors; floor += 1) {
        for (let col = 0; col < columns; col += 1) {
          local.position.set(
            col * (b.width - 3) / (columns - 1) - (b.width - 3) / 2,
            2.6 + floor * ((b.height - 4) / Math.max(1, floors - 1)),
            side * (b.depth / 2 + .025)
          );
          local.rotation.set(0, side < 0 ? Math.PI : 0, 0);
          local.scale.set(1, 1, 1);
          local.updateMatrix();
          worldMatrix.multiplyMatrices(parent.matrixWorld, local.matrix);
          windowMatrices.push(worldMatrix.clone());
        }
      }
    }
  });
  const windows = new THREE.InstancedMesh(windowGeo, windowMat, windowMatrices.length);
  windowMatrices.forEach((matrix, index) => windows.setMatrixAt(index, matrix));
  windows.instanceMatrix.needsUpdate = true;
  windows.receiveShadow = false;
  scene.add(windows);
}

function createTrees(scene, radius, count, phase = 0, scale = 1) {
  const trunkGeo = new THREE.CylinderGeometry(.13 * scale, .18 * scale, 1.6 * scale, 7);
  const crownGeo = new THREE.IcosahedronGeometry(.82 * scale, 1);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x72543b, roughness: 1 });
  const crownMat = new THREE.MeshStandardMaterial({ color: 0x3c754b, roughness: 1 });
  const trunks = [];
  const crowns = [];
  for (let i = 0; i < count; i += 1) {
    const angle = phase + (i / count) * TAU;
    const r = radius + ((i % 3) - 1) * 1.2;
    const x = Math.cos(angle) * r;
    const z = Math.sin(angle) * r;
    trunks.push({ x, z, scale });
    crowns.push({ x, z, scale });
  }
  addInstanced(scene, trunkGeo, trunkMat, trunks, (dummy, item) => {
    dummy.position.set(item.x, .8 * item.scale, item.z);
    dummy.scale.setScalar(1);
  });
  addInstanced(scene, crownGeo, crownMat, crowns, (dummy, item) => {
    dummy.position.set(item.x, 1.85 * item.scale, item.z);
    dummy.scale.setScalar(1);
  });
}

function createStreetLights(scene) {
  const poleGeo = new THREE.CylinderGeometry(.07, .11, 5.4, 8);
  const armGeo = new THREE.BoxGeometry(.95, .08, .10);
  const lampGeo = new THREE.SphereGeometry(.14, 8, 7);
  const metal = new THREE.MeshStandardMaterial({ color: 0x39434a, metalness: .35, roughness: .58 });
  const bulb = new THREE.MeshStandardMaterial({ color: 0xffe9b8, emissive: 0xffc96b, emissiveIntensity: .42 });
  const poles = [], arms = [], bulbs = [];
  for (let i = 0; i < 24; i += 1) {
    // Keep the four radial access-road corridors clear.
    if (i % 6 === 0) continue;
    const a = i * TAU / 24;
    const x = Math.cos(a) * 109;
    const z = Math.sin(a) * 109;
    poles.push({ x, z, a });
    arms.push({ x: x - Math.cos(a) * .42, z: z - Math.sin(a) * .42, a });
    bulbs.push({ x: x - Math.cos(a) * .82, z: z - Math.sin(a) * .82 });
  }
  addInstanced(scene, poleGeo, metal, poles, (d, p) => { d.position.set(p.x, 2.7, p.z); });
  addInstanced(scene, armGeo, metal, arms, (d, p) => { d.position.set(p.x, 5.15, p.z); d.rotation.y = -p.a; });
  addInstanced(scene, lampGeo, bulb, bulbs, (d, p) => { d.position.set(p.x, 5.0, p.z); });
}

function createCrosswalks(scene) {
  const white = new THREE.MeshStandardMaterial({ color: 0xe9ece8, roughness: .86 });
  const geo = new THREE.BoxGeometry(.86, .035, 4.4);
  const bars = [];
  for (let q = 0; q < 4; q += 1) {
    const angle = q * Math.PI / 2;
    for (let i = 0; i < 12; i += 1) {
      const radius = 67.5 + i * 1.55;
      bars.push({ x: Math.cos(angle) * radius, z: Math.sin(angle) * radius, angle });
    }
  }
  addInstanced(scene, geo, white, bars, (dummy, item) => {
    dummy.position.set(item.x, .015, item.z);
    dummy.rotation.y = -item.angle;
  });
}

function createAccessRoads(scene, roadMaterial, pathMaterial, whiteMaterial, yellowMaterial, curbMaterial) {
  const spokes = [0, Math.PI / 2, Math.PI, Math.PI * 1.5];
  const startRadius = 87.5;
  const endRadius = 178;
  const length = endRadius - startRadius;
  const centerRadius = (startRadius + endRadius) * 0.5;

  const roadGeo = new THREE.BoxGeometry(1, 1, 1);
  const roadItems = spokes.map((angle) => ({ angle }));
  addInstanced(scene, roadGeo, roadMaterial, roadItems, (dummy, item) => {
    dummy.position.set(Math.cos(item.angle) * centerRadius, -.018, Math.sin(item.angle) * centerRadius);
    dummy.rotation.y = -item.angle;
    dummy.scale.set(length, .075, 9.2);
  });

  // Raised sidewalks and curb strips are batched per material, not individual meshes.
  const sidewalkGeo = new THREE.BoxGeometry(1, 1, 1);
  const sidewalkItems = spokes.flatMap((angle) => [-1, 1].map((side) => ({ angle, side })));
  addInstanced(scene, sidewalkGeo, pathMaterial, sidewalkItems, (dummy, item) => {
    const sideOffset = item.side * 5.65;
    const x = Math.cos(item.angle) * centerRadius - Math.sin(item.angle) * sideOffset;
    const z = Math.sin(item.angle) * centerRadius + Math.cos(item.angle) * sideOffset;
    dummy.position.set(x, .012, z);
    dummy.rotation.y = -item.angle;
    dummy.scale.set(length, .075, 1.8);
  });

  const curbGeo = new THREE.BoxGeometry(1, 1, 1);
  addInstanced(scene, curbGeo, curbMaterial, sidewalkItems, (dummy, item) => {
    const sideOffset = item.side * 4.72;
    const x = Math.cos(item.angle) * centerRadius - Math.sin(item.angle) * sideOffset;
    const z = Math.sin(item.angle) * centerRadius + Math.cos(item.angle) * sideOffset;
    dummy.position.set(x, .045, z);
    dummy.rotation.y = -item.angle;
    dummy.scale.set(length, .16, .20);
  });

  // Double-yellow center lines continue from the ring road onto each spoke.
  const centerLineGeo = new THREE.BoxGeometry(1, 1, 1);
  const centerLineItems = spokes.flatMap((angle) => [-1, 1].map((side) => ({ angle, side })));
  addInstanced(scene, centerLineGeo, yellowMaterial, centerLineItems, (dummy, item) => {
    const offset = item.side * .16;
    const x = Math.cos(item.angle) * centerRadius - Math.sin(item.angle) * offset;
    const z = Math.sin(item.angle) * centerRadius + Math.cos(item.angle) * offset;
    dummy.position.set(x, .026, z);
    dummy.rotation.y = -item.angle;
    dummy.scale.set(length, .025, .12);
  });

  // Zebra crossings where the radial roads cross the two pedestrian promenades.
  const zebraGeo = new THREE.BoxGeometry(.56, .028, 8.45);
  const zebraItems = [];
  for (const angle of spokes) {
    for (const radius of [92.7, 102.2]) {
      for (let stripe = 0; stripe < 9; stripe += 1) {
        const r = radius + (stripe - 4) * .82;
        zebraItems.push({ x: Math.cos(angle) * r, z: Math.sin(angle) * r, angle });
      }
    }
  }
  addInstanced(scene, zebraGeo, whiteMaterial, zebraItems, (dummy, item) => {
    dummy.position.set(item.x, .067, item.z);
    dummy.rotation.y = -item.angle;
  });

  // Short transverse stop/yield bars at the outer edge of the circular carriageway.
  const stopGeo = new THREE.BoxGeometry(.42, .028, 8.6);
  const stopItems = spokes.map((angle) => ({
    x: Math.cos(angle) * 88.25,
    z: Math.sin(angle) * 88.25,
    angle
  }));
  addInstanced(scene, stopGeo, whiteMaterial, stopItems, (dummy, item) => {
    dummy.position.set(item.x, .045, item.z);
    dummy.rotation.y = -item.angle;
  });
}

// PHASE23_ROAD_DETAIL: higher-fidelity ring markings and batched radial access roads.
export function createWorld(scene) {
  scene.background = new THREE.Color(0x9eb8c8);
  scene.fog = new THREE.Fog(0x9eb8c8, 230, 410);
  scene.add(new THREE.HemisphereLight(0xe8f5ff, 0x62705e, 2.05));

  const sun = new THREE.DirectionalLight(0xfff2dc, 2.25);
  sun.position.set(-48, 86, 42);
  sun.castShadow = true;
  // Phase 22 performance budget: keep the 1024² static shadow map.
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.left = -190;
  sun.shadow.camera.right = 190;
  sun.shadow.camera.top = 190;
  sun.shadow.camera.bottom = -190;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 420;
  sun.shadow.bias = -0.00018;
  sun.shadow.normalBias = .025;
  scene.add(sun);

  const grass = new THREE.MeshStandardMaterial({ color: 0x788b72, roughness: 1 });
  const plaza = new THREE.MeshStandardMaterial({ color: 0xb9bdb2, roughness: .96 });
  const path = new THREE.MeshStandardMaterial({ color: 0xc6c8bf, roughness: .96 });
  const road = new THREE.MeshStandardMaterial({ color: 0x30373d, roughness: .97, metalness: 0 });
  const white = new THREE.MeshStandardMaterial({ color: 0xe9ece8, roughness: .86 });
  const yellow = new THREE.MeshStandardMaterial({ color: 0xe7c75c, roughness: .82 });
  const curb = new THREE.MeshStandardMaterial({ color: 0xdddcd1, roughness: 1 });

  // Circular district footprint and the green central park.
  addDisc(scene, 180, grass, -.26, 384);
  addDisc(scene, 55, grass, -.055, 160);
  addRing(scene, 49, 56, plaza, -.025, 160);

  // A broad two-way ring road. Inner and outer lanes flow in opposite directions.
  addRing(scene, 65, 88, road, -.045, 384, true);
  addRing(scene, 64.4, 65.0, curb, -.015, 384);
  addRing(scene, 87.5, 88.1, curb, -.015, 384);
  addRing(scene, 75.45, 75.62, yellow, .004, 384);
  addRing(scene, 76.18, 76.35, yellow, .004, 384);
  addRing(scene, 68.0, 68.12, white, .006, 384);
  addRing(scene, 84.9, 85.02, white, .006, 384);

  // Pedestrian promenades occupy their own wide, raised ring outside traffic.
  addRing(scene, 88.5, 106, path, -.005, 384, true);
  addRing(scene, 91.8, 92.0, white, .008, 384);
  addRing(scene, 101.5, 101.7, white, .008, 384);
  addRing(scene, 106, 111, grass, -.018, 384);

  // Subtle concentric paving in the central public plaza.
  addRing(scene, 34, 34.25, white, .004, 128);
  addRing(scene, 47, 47.25, white, .004, 128);
  const fountainBase = new THREE.Mesh(new THREE.CylinderGeometry(7.2, 7.8, .65, 48), curb);
  fountainBase.position.y = .28;
  fountainBase.castShadow = true;
  scene.add(fountainBase);
  const water = new THREE.Mesh(new THREE.CylinderGeometry(6.55, 6.55, .08, 48), new THREE.MeshStandardMaterial({ color: 0x4c9cab, roughness: .22, metalness: .24 }));
  water.position.y = .66;
  scene.add(water);
  const monument = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.55, 5.3, 10), new THREE.MeshStandardMaterial({ color: 0x9da9a5, roughness: .72 }));
  monument.position.y = 3.25;
  monument.castShadow = true;
  scene.add(monument);

  // Broken white lane separators now sit inside each carriageway, not on top
  // of the double-yellow center divider.
  const dashGeo = new THREE.BoxGeometry(.14, .025, 2.65);
  const dashItems = [];
  for (const radius of [70.5, 81.5]) {
    for (let i = 0; i < 96; i += 1) {
      const a = (i / 96) * TAU;
      dashItems.push({ x: Math.cos(a) * radius, z: Math.sin(a) * radius, a });
    }
  }
  addInstanced(scene, dashGeo, white, dashItems, (dummy, item) => {
    dummy.position.set(item.x, .025, item.z);
    dummy.rotation.y = -item.a;
  });

  createCrosswalks(scene);
  createAccessRoads(scene, road, path, white, yellow, curb);

  // Radial district blocks keep the circular street readable from above.
  createBuildings(scene);
  createTrees(scene, 151, 36, Math.PI / 36, 1.05);
  createTrees(scene, 42, 14, 0, .72);
  createStreetLights(scene);
}
