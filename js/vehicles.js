import * as THREE from 'three';

const mat = (color, roughness = .72, metalness = .04) => new THREE.MeshStandardMaterial({ color, roughness, metalness });

function addMesh(group, geometry, material, x, y, z, castShadow = true) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  // Moving actors do not cast or receive shadows; the static city shadow map
  // is rendered once and must not contain stale moving-object silhouettes.
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  group.add(mesh);
  return mesh;
}

function addWheel(group, x, y, z, radius = .34) {
  const rubber = mat(0x11171c, .96, .02);
  const rim = mat(0xb2bdc3, .30, .72);
  const wheel = addMesh(group, new THREE.CylinderGeometry(radius, radius, .22, 18), rubber, x, y, z);
  wheel.rotation.z = Math.PI / 2;
  const hub = addMesh(group, new THREE.CylinderGeometry(radius * .34, radius * .34, .238, 14), rim, x * 1.01, y, z, false);
  hub.rotation.z = Math.PI / 2;
  const outerRim = addMesh(group, new THREE.TorusGeometry(radius * .66, Math.max(.025, radius * .075), 6, 18), rim, x * 1.015, y, z, false);
  outerRim.rotation.y = Math.PI / 2;
  return wheel;
}

function addRod(group, a, b, radius, material, segments = 8) {
  const start = new THREE.Vector3(...a);
  const end = new THREE.Vector3(...b);
  const direction = new THREE.Vector3().subVectors(end, start);
  const length = direction.length();
  const rod = addMesh(group, new THREE.CylinderGeometry(radius, radius, length, segments), material,
    (start.x + end.x) / 2, (start.y + end.y) / 2, (start.z + end.z) / 2, false);
  rod.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
  return rod;
}

function makeRoadVehicle(type, color, variant = 'sedan') {
  const group = new THREE.Group();
  const paint = mat(color, .36, .20);
  const trim = mat(0x202a31, .72, .08);
  const glass = mat(0x233f50, .22, .18);
  const roof = mat(0xe0e5e2, .48, .08);
  const lightFront = new THREE.MeshStandardMaterial({ color: 0xfff1c7, emissive: 0xffd27a, emissiveIntensity: .42, roughness: .3 });
  const lightRear = new THREE.MeshStandardMaterial({ color: 0xd83c3c, emissive: 0x6b1010, emissiveIntensity: .3, roughness: .4 });
  let width, length, wheelRadius, wheels = [];

  if (type === 'bus') { width = 2.55; length = 8.2; wheelRadius = .43; }
  else if (type === 'truck') { width = 2.62; length = 8.4; wheelRadius = .46; }
  else if (type === 'van') { width = 2.15; length = 5.25; wheelRadius = .38; }
  else if (variant === 'suv') { width = 2.12; length = 4.72; wheelRadius = .37; }
  else if (variant === 'hatchback') { width = 1.88; length = 3.92; wheelRadius = .32; }
  else { width = 1.92; length = 4.30; wheelRadius = .33; }

  addMesh(group, new THREE.BoxGeometry(width, .54, length), paint, 0, .57, 0);
  addMesh(group, new THREE.BoxGeometry(width * .94, .17, .16), trim, 0, .58, length / 2 + .035);
  addMesh(group, new THREE.BoxGeometry(width * .94, .17, .16), trim, 0, .58, -length / 2 - .035);

  if (type === 'truck') {
    // A visibly separate tractor cab and long cargo body create a truck silhouette
    // that remains distinct from the compact, low-roof sedan in aerial crops.
    const cargo = mat(0xb8c4c9, .78, .03);
    const cargoTop = mat(0xd0d8da, .70, .02);
    const cargoRib = mat(0x778890, .76, .05);
    const cabZ = length * .335;
    const cargoZ = -1.25;
    addMesh(group, new THREE.BoxGeometry(width * .88, .94, 2.12), paint, 0, 1.16, cabZ);
    addMesh(group, new THREE.BoxGeometry(width * .70, .07, .66), glass, 0, 1.66, cabZ + .52, false);
    addMesh(group, new THREE.BoxGeometry(width * .76, .055, .70), glass, 0, 1.63, cabZ - .54, false);
    for (const side of [-1, 1]) {
      addMesh(group, new THREE.BoxGeometry(.045, .34, .78), glass, side * width * .445, 1.32, cabZ - .02, false);
    }
    // Tall rectangular cargo box with a light ribbed roof and darker side rails.
    addMesh(group, new THREE.BoxGeometry(width * .94, 1.02, 5.42), cargo, 0, 1.12, cargoZ);
    addMesh(group, new THREE.BoxGeometry(width * .88, .055, 5.22), cargoTop, 0, 1.66, cargoZ, false);
    for (let z = -3.62; z <= 1.08; z += .78) {
      addMesh(group, new THREE.BoxGeometry(width * .86, .035, .075), cargoRib, 0, 1.705, z, false);
    }
    for (const side of [-1, 1]) {
      addMesh(group, new THREE.BoxGeometry(.055, .22, 5.25), cargoRib, side * width * .478, 1.27, cargoZ, false);
    }
    addMesh(group, new THREE.BoxGeometry(width * .90, .16, .12), mat(0x39474d, .8), 0, 1.34, -3.98, false);
    addMesh(group, new THREE.BoxGeometry(width * .36, .035, .18), mat(0xf0d06a, .6), 0, 1.74, -3.95, false);
  } else if (type === 'bus') {
    addMesh(group, new THREE.BoxGeometry(width * .88, .9, length * .82), mat(0xd9e0df, .48), 0, 1.12, -.08);
    addMesh(group, new THREE.BoxGeometry(width * .74, .05, length * .68), mat(0x87969d, .8), 0, 1.60, -.10, false);
    // Long side glazing is visible from oblique aerial angles.
    for (const side of [-1, 1]) {
      for (let z = -2.75; z <= 2.5; z += 1.05) {
        const pane = addMesh(group, new THREE.BoxGeometry(.035, .42, .78), glass, side * (width * .445), 1.18, z, false);
      }
    }
    addMesh(group, new THREE.BoxGeometry(width * .68, .32, .55), glass, 0, 1.28, length * .40, false);
  } else {
    const cabinLength = type === 'van' ? 2.75 : (variant === 'suv' ? 2.62 : variant === 'hatchback' ? 2.34 : 2.20);
    const cabinWidth = width * (variant === 'suv' ? .86 : .82);
    addMesh(group, new THREE.BoxGeometry(cabinWidth, .66, cabinLength), glass, 0, 1.11, -.05);
    addMesh(group, new THREE.BoxGeometry(width * (variant === 'suv' ? .79 : .72), .14, cabinLength * .78), type === 'van' ? paint : roof, 0, 1.48, -.08, false);
    // A dark panoramic roof patch and separate hood/trunk planes give a clear
    // top-down car silhouette without relying on tiny ground-level details.
    if (type === 'car') {
      // Hood, trunk and roof glazing are deliberately separated to form a clear aerial car silhouette.
      addMesh(group, new THREE.BoxGeometry(width * .78, .075, variant === 'hatchback' ? .64 : .82), paint, 0, .91, length * .365, false);
      addMesh(group, new THREE.BoxGeometry(width * .78, .07, variant === 'hatchback' ? .52 : .62), paint, 0, .91, -length * .375, false);
      addMesh(group, new THREE.BoxGeometry(width * .56, .028, cabinLength * .42), glass, 0, 1.558, -.08, false);
      addMesh(group, new THREE.BoxGeometry(width * .64, .018, .10), mat(0x303c42, .7), 0, .96, length * .13, false);
      // Side window strips and door seams remain legible from oblique aerial views.
      for (const side of [-1, 1]) {
        addMesh(group, new THREE.BoxGeometry(.035, .24, cabinLength * .62), glass, side * (width * .418), 1.20, -.04, false);
        addMesh(group, new THREE.BoxGeometry(.028, .30, .035), trim, side * (width * .415), 1.12, .15, false);
      }
      if (variant === 'suv') {
        for (const side of [-1, 1]) addMesh(group, new THREE.BoxGeometry(.075, .07, cabinLength * .72), trim, side * width * .27, 1.64, -.05, false);
        addMesh(group, new THREE.BoxGeometry(width * .48, .055, .14), roof, 0, 1.65, -.08, false);
      }
      if (variant === 'hatchback') addMesh(group, new THREE.BoxGeometry(width * .62, .045, .12), trim, 0, 1.48, -cabinLength * .47, false);
    }
    // Distinct front and rear glass panels remain visible from above.
    addMesh(group, new THREE.BoxGeometry(width * .67, .035, .62), glass, 0, 1.42, cabinLength * .42, false).rotation.x = .18;
    addMesh(group, new THREE.BoxGeometry(width * .65, .035, .48), glass, 0, 1.42, -cabinLength * .44, false).rotation.x = -.16;
    if (type === 'van') {
      addMesh(group, new THREE.BoxGeometry(width * .78, .06, .72), paint, 0, 1.48, -1.45, false);
    }
  }

  // Contrasting roof panel and small service marks are intentionally visible
  // from the drone camera, helping distinguish vehicle silhouettes.
  const roofAccent = mat(type === 'bus' ? 0xd6e0df : 0xe4e8e5, .58, .06);
  addMesh(group, new THREE.BoxGeometry(width * .44, .035, Math.min(1.15, length * .22)), roofAccent, 0, 1.635, -.08, false);
  const roofMark = mat(0x334955, .55, .16);
  addMesh(group, new THREE.BoxGeometry(width * .24, .025, .20), roofMark, 0, 1.66, -length * .31, false);

  const axleFront = length * .31;
  const axleRear = -length * .31;
  for (const x of [-width * .50, width * .50]) {
    wheels.push(addWheel(group, x, wheelRadius + .08, axleFront, wheelRadius));
    wheels.push(addWheel(group, x, wheelRadius + .08, axleRear, wheelRadius));
    if (type === 'truck') {
      wheels.push(addWheel(group, x, wheelRadius + .08, -length * .405, wheelRadius));
    }
  }

  for (const x of [-width * .31, width * .31]) {
    addMesh(group, new THREE.BoxGeometry(width * .18, .13, .045), lightFront, x, .72, length / 2 + .025, false);
    addMesh(group, new THREE.BoxGeometry(width * .18, .13, .045), lightRear, x, .72, -length / 2 - .025, false);
  }
  // Front grille, bumpers and contrasting mirrors improve vehicle orientation at small scale.
  addMesh(group, new THREE.BoxGeometry(width * .38, .10, .055), trim, 0, .73, length / 2 + .07, false);
  addMesh(group, new THREE.BoxGeometry(width * .38, .10, .055), trim, 0, .73, -length / 2 - .07, false);
  if (type !== 'truck' && type !== 'bus') {
    addMesh(group, new THREE.BoxGeometry(width * .20, .07, .035), mat(0x6f8791, .38, .38), 0, .78, length / 2 + .102, false);
  }
  // Mirrors and small roof marker add a stable, recognizable vehicle silhouette.
  for (const side of [-1, 1]) {
    addMesh(group, new THREE.BoxGeometry(.12, .12, .22), trim, side * (width / 2 + .04), 1.12, length * .22, false);
  }
  return { group, wheels, width, length };
}

function makeTwoWheeler(type, color) {
  const group = new THREE.Group();
  const frame = mat(color, .42, .28);
  const rubber = mat(0x10171c, .96, .02);
  const metal = mat(0x9aa8ae, .30, .68);
  const dark = mat(0x202b32, .72, .12);
  const seatMat = mat(0x171d22, .88, .04);
  const wheels = [];
  const radius = type === 'bicycle' ? .40 : .36;
  const axleY = radius + .08;
  const rear = [0, axleY, -.76];
  const front = [0, axleY, .76];

  for (const point of [rear, front]) {
    const tire = addMesh(group, new THREE.CylinderGeometry(radius, radius, .11, 18), rubber, ...point);
    tire.rotation.z = Math.PI / 2;
    wheels.push(tire);
    const rim = addMesh(group, new THREE.TorusGeometry(radius * .73, .035, 6, 18), metal, ...point, false);
    rim.rotation.y = Math.PI / 2;
    const hub = addMesh(group, new THREE.CylinderGeometry(.075, .075, .14, 10), dark, ...point, false);
    hub.rotation.z = Math.PI / 2;
    // A few thin spokes give the wheel a bicycle/motorcycle signature without heavy geometry.
    for (let i = 0; i < 8; i++) {
      const angle = i * Math.PI / 4;
      const end = [0, axleY + Math.cos(angle) * radius * .68, point[2] + Math.sin(angle) * radius * .68];
      addRod(group, [0, axleY, point[2]], end, .012, metal, 5);
    }
  }

  if (type === 'bicycle') {
    const crank = [0, .72, -.10];
    const seatNode = [0, 1.12, -.36];
    const headNode = [0, 1.06, .38];
    addRod(group, rear, crank, .045, frame);
    addRod(group, crank, seatNode, .05, frame);
    addRod(group, seatNode, headNode, .05, frame);
    addRod(group, headNode, crank, .05, frame);
    addRod(group, seatNode, rear, .035, metal);
    addRod(group, headNode, front, .04, frame);
    addRod(group, [0, 1.18, -.42], [0, 1.22, -.12], .055, dark);
    addMesh(group, new THREE.BoxGeometry(.42, .07, .12), seatMat, 0, 1.20, -.40, false);
    addRod(group, [0, 1.08, .36], [0, 1.30, .57], .045, metal);
    addRod(group, [-.28, 1.30, .57], [.28, 1.30, .57], .035, dark);
    addMesh(group, new THREE.SphereGeometry(.12, 10, 8), mat(0xf0d18a, .48), 0, .83, -.10, false);
    addRod(group, [-.17, .67, -.10], [.17, .67, -.10], .025, metal);
    // A compact helmeted cyclist makes the bicycle class visually complete.
    addMesh(group, new THREE.CapsuleGeometry(.15, .30, 3, 7), mat(0x416c8a, .84), 0, 1.28, -.02, false).rotation.x = -.28;
    addMesh(group, new THREE.SphereGeometry(.16, 10, 8), mat(0xe2b58e, .86), 0, 1.52, .20, false);
    addMesh(group, new THREE.SphereGeometry(.19, 12, 9), mat(0xe2bf47, .46), 0, 1.64, .19, false);
    addRod(group, [-.14, 1.34, .06], [-.24, 1.27, .54], .035, mat(0x416c8a, .84));
    addRod(group, [.14, 1.34, .06], [.24, 1.27, .54], .035, mat(0x416c8a, .84));
  } else {
    // Motorcycle: fork, tank, engine block, seat, rear fender and visible handlebar.
    addRod(group, rear, [0, .93, -.28], .075, frame);
    addRod(group, [0, .93, -.28], [0, 1.08, .28], .085, frame);
    addRod(group, [0, 1.08, .28], front, .055, metal);
    addMesh(group, new THREE.BoxGeometry(.44, .38, .48), dark, 0, .67, -.05);
    addMesh(group, new THREE.SphereGeometry(.29, 12, 10), frame, 0, .99, .18, false).scale.set(1.0, .72, 1.30);
    addMesh(group, new THREE.BoxGeometry(.42, .13, .48), seatMat, 0, 1.08, -.34, false);
    addMesh(group, new THREE.BoxGeometry(.38, .07, .20), frame, 0, .89, -.65, false);
    addRod(group, [0, 1.08, .34], [0, 1.29, .57], .045, metal);
    addRod(group, [-.31, 1.29, .57], [.31, 1.29, .57], .045, dark);
    addMesh(group, new THREE.SphereGeometry(.15, 12, 10), mat(0xffe5a1, .28, .1), 0, 1.14, .65, false);
    addMesh(group, new THREE.BoxGeometry(.25, .10, .10), mat(0xc83437, .35), 0, .94, -.72, false);
    // Compact seated rider with a contrasting helmet, readable from above.
    addMesh(group, new THREE.CapsuleGeometry(.17, .34, 3, 7), mat(0x344e68, .84), 0, 1.35, -.02, false).rotation.x = -.30;
    addMesh(group, new THREE.SphereGeometry(.17, 12, 10), mat(0xe0b58d, .8), 0, 1.55, .24, false);
    addMesh(group, new THREE.SphereGeometry(.19, 12, 10), mat(0xe7bd45, .42), 0, 1.68, .22, false);
  }
  return { group, wheels, width: type === 'bicycle' ? .78 : 1.02, length: 1.95 };
}

function makePerson(color = 0x356f9f, variant = 0) {
  const group = new THREE.Group();
  const shirt = mat(color, .86);
  const trousers = mat(variant % 3 === 0 ? 0x263442 : variant % 3 === 1 ? 0x3b4148 : 0x292d36, .92);
  const skin = mat(variant % 4 === 0 ? 0xd8ad87 : variant % 4 === 1 ? 0xc99470 : 0xe0b995, .9);
  const shoes = mat(0x1b2025, .95);
  const packColors = [0xe8c94c, 0x3b8f92, 0xc85b4e, 0x526bba];
  const pack = mat(packColors[variant % packColors.length], .82);
  addMesh(group, new THREE.CapsuleGeometry(.25, .43, 4, 8), shirt, 0, 1.08, 0);
  addMesh(group, new THREE.SphereGeometry(.20, 12, 10), skin, 0, 1.62, .02);
  // Backpacks, caps and high-contrast upper clothing form varied aerial silhouettes.
  addMesh(group, new THREE.BoxGeometry(.34, .40, .18), pack, 0, 1.10, -.25, false);
  addMesh(group, new THREE.BoxGeometry(.36, .06, .19), mat(0xe9e2c9, .72), 0, 1.18, -.27, false);
  if (variant % 3 === 0) addMesh(group, new THREE.SphereGeometry(.22, 10, 7, 0, Math.PI * 2, 0, Math.PI * .48), mat(0x263745, .88), 0, 1.73, .02, false);
  if (variant % 3 === 1) addMesh(group, new THREE.CylinderGeometry(.22, .22, .12, 10), mat(0x394c62, .8), 0, 1.78, .02, false);
  const legs = [], arms = [];
  for (const x of [-.13, .13]) {
    const pivot = new THREE.Group();
    pivot.position.set(x, .72, 0);
    addMesh(pivot, new THREE.CapsuleGeometry(.075, .34, 3, 6), trousers, 0, -.28, 0);
    addMesh(pivot, new THREE.BoxGeometry(.13, .09, .22), shoes, 0, -.55, .08, false);
    group.add(pivot);
    legs.push(pivot);
  }
  for (const x of [-.28, .28]) {
    const pivot = new THREE.Group();
    pivot.position.set(x, 1.30, 0);
    addMesh(pivot, new THREE.CapsuleGeometry(.055, .25, 3, 6), shirt, 0, -.20, 0);
    addMesh(pivot, new THREE.SphereGeometry(.065, 8, 7), skin, 0, -.36, .01, false);
    group.add(pivot);
    arms.push(pivot);
  }
  return { group, legs, arms };
}

export function createVehicles(scene, modelAssets = null) {
  // All traffic follows two concentric lanes around the city. The lanes travel
  // in opposite directions to preserve separation and simplify detection views.
  const vehicleDeck = [
    ['car', 'sedan', 0xc94a42], ['car', 'suv', 0x4b83b8],
    ['van', null, 0xd2a64b], ['car', 'hatchback', 0x8b9b56],
    ['car', 'sedan', 0x171a1e, true], ['car', 'sedan', 0x4f9874],
    ['car', 'suv', 0xb9c2c8, true], ['van', null, 0xb9c0c3]
  ];
  const vehicleSpecs = [];
  for (let lane = 0; lane < 2; lane += 1) {
    for (let index = 0; index < vehicleDeck.length; index += 1) {
      const [type, variant, color, customPaint] = vehicleDeck[index];
      const radius = lane === 0 ? 80 : 72;
      const direction = lane === 0 ? 1 : -1;
      const angle = (index / vehicleDeck.length) * Math.PI * 2 + (lane ? Math.PI / vehicleDeck.length : 0);
      const baseSpeed = type === 'bus' || type === 'truck' ? 2.45 : type === 'motor' ? 3.35 : type === 'bicycle' ? 1.65 : 2.9;
      vehicleSpecs.push({ type, variant, color, paintColor: customPaint ? color : null, radius, angle, startAngle: angle, speed: baseSpeed + (index % 3) * .12, direction, lane });
    }
  }

  function setOnRing(actor, baseY = 0) {
    const x = Math.cos(actor.angle) * actor.radius;
    const z = Math.sin(actor.angle) * actor.radius;
    actor.group.position.set(x, baseY, z);
    // Local +Z is the authored forward direction for the vehicle and walker assets.
    actor.group.rotation.y = -actor.angle + (actor.direction < 0 ? Math.PI : 0);
  }

  const vehicles = vehicleSpecs.map((spec, index) => {
    const model = spec.type === 'motor' || spec.type === 'bicycle'
      ? makeTwoWheeler(spec.type, spec.color)
      : makeRoadVehicle(spec.type, spec.color, spec.variant);
    const actor = { ...spec, ...model, index, modelWheelSpin: 0, importedWheels: [] };
    setOnRing(actor);
    scene.add(model.group);

    const modelKey = spec.type === 'car'
      ? (spec.variant === 'suv' ? 'estateCar' : (spec.variant === 'hatchback' ? 'rallyCar' : 'car'))
      : (spec.type === 'van' ? 'van' : (spec.type === 'bus' ? 'bus' : (spec.type === 'truck' ? 'truck' : null)));
    if (modelAssets && modelKey) {
      const targetFit = ['car', 'estateCar', 'rallyCar'].includes(modelKey)
        ? { width: 2.02, height: 1.8, depth: 4.65 }
        : modelKey === 'van'
          ? { width: 2.30, height: 2.85, depth: 5.65 }
          : modelKey === 'bus'
            ? { width: 2.75, height: 3.20, depth: 10.5 }
            : { width: 2.62, height: 2.85, depth: 8.40 };
      modelAssets.attachModel(model.group, modelKey, targetFit, {
        paintColor: spec.paintColor,
        onReady: (modelRoot) => {
          const wheelNames = new Set(['wheel_FL', 'wheel_FR', 'wheel_RL', 'wheel_RR']);
          const found = [];
          modelRoot.traverse((object) => {
            if (wheelNames.has(object.name)) found.push({ node: object, rest: object.quaternion.clone() });
          });
          actor.importedWheels = found;
        }
      });
    }
    return actor;
  });

  const personColors = [
    0x3578ad, 0xb45d4e, 0x4a8b67, 0x9b6c9d, 0x448e9a, 0x8c63a8,
    0xc08a3c, 0x638b4d, 0x4776aa, 0x9d554a, 0x526bba, 0x3b8f92
  ];
  const personSpecs = [];
  for (let lane = 0; lane < 2; lane += 1) {
    for (let index = 0; index < 11; index += 1) {
      const radius = lane === 0 ? 93 : 101.5;
      const direction = lane === 0 ? 1 : -1;
      const angle = (index / 11) * Math.PI * 2 + (lane ? Math.PI / 11 : 0);
      personSpecs.push({
        radius, angle, startAngle: angle, direction,
        color: personColors[(index + lane * 5) % personColors.length],
        speed: .76 + ((index * 7 + lane * 3) % 5) * .045,
        lane
      });
    }
  }

  const people = personSpecs.map((spec, index) => {
    const model = makePerson(spec.color, index);
    model.group.scale.setScalar(1.12);
    const actor = { ...spec, ...model, index, phase: index * .8, mixer: null };
    setOnRing(actor);
    scene.add(model.group);

    if (modelAssets) {
      const personKey = index % 2 === 0 ? 'personA' : 'personB';
      modelAssets.attachModel(model.group, personKey, { height: 1.56, heightOnly: true }, {
        onReady: (modelRoot, gltf) => {
          const walkClip = gltf.animations.find((clip) => /walk/i.test(clip.name));
          if (walkClip) {
            actor.mixer = new THREE.AnimationMixer(modelRoot);
            actor.mixer.clipAction(walkClip).play();
          }
        }
      });
    }
    return actor;
  });

  let paused = false;
  let speedScale = 0.55;
  // Reuse wheel-spin math objects instead of allocating per vehicle per tick.
  const wheelSpinAxis = new THREE.Vector3(1, 0, 0);
  const wheelSpinQuaternion = new THREE.Quaternion();

  function setSpeedScale(value) {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) speedScale = Math.max(0.25, Math.min(2.0, parsed));
    return speedScale;
  }

  function advanceOnRing(actor, dt) {
    actor.angle += actor.direction * actor.speed * dt / actor.radius;
    actor.angle = ((actor.angle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    setOnRing(actor, actor.group.position.y);
  }

  function update(dt, elapsed) {
    if (paused) return;
    const simDt = dt * speedScale;
    for (const vehicle of vehicles) {
      advanceOnRing(vehicle, simDt);
      for (const wheel of vehicle.wheels) wheel.rotation.x -= vehicle.speed * simDt / .34;
      if (vehicle.importedWheels?.length) {
        vehicle.modelWheelSpin += vehicle.speed * simDt / .34;
        wheelSpinQuaternion.setFromAxisAngle(wheelSpinAxis, vehicle.modelWheelSpin);
        for (const entry of vehicle.importedWheels) entry.node.quaternion.copy(wheelSpinQuaternion).multiply(entry.rest);
      }
    }

    for (const person of people) {
      advanceOnRing(person, simDt);
      const gait = elapsed * 7.6 * person.speed * speedScale + person.phase;
      person.group.position.y = Math.max(0, Math.sin(gait * 2)) * .035;
      if (person.mixer) {
        person.mixer.update(simDt);
      } else {
        person.legs[0].rotation.x = Math.sin(gait) * .55;
        person.legs[1].rotation.x = Math.sin(gait + Math.PI) * .55;
        person.arms[0].rotation.x = Math.sin(gait + Math.PI) * .36;
        person.arms[1].rotation.x = Math.sin(gait) * .36;
      }
    }
  }

  function setPaused(value) { paused = Boolean(value); }

  function reset() {
    vehicles.forEach((vehicle) => {
      vehicle.angle = vehicle.startAngle;
      vehicle.modelWheelSpin = 0;
      vehicle.wheels.forEach((wheel) => { wheel.rotation.x = 0; });
      vehicle.importedWheels?.forEach((entry) => entry.node.quaternion.copy(entry.rest));
      setOnRing(vehicle, 0);
    });
    people.forEach((person) => {
      person.angle = person.startAngle;
      setOnRing(person, 0);
    });
    paused = false;
  }

  return {
    cars: vehicles.length,
    people: people.length,
    total: vehicles.length + people.length,
    update,
    setPaused,
    setSpeedScale,
    getSpeedScale: () => speedScale,
    reset
  };
}
