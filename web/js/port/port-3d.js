import * as THREE from "../../vendor/three.module.js";
import { CLS, CSS_COLOR, LANES } from "../layout.js";

const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const TAXI_COLORS = [0xd94b3d, 0x16866b, 0x3277b9, 0xd94b3d];
const dynamic = {};

function material(color, options = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.72, metalness: 0.04, ...options });
}

function sharedMaterial(key, color, options = {}) {
  const cacheKey = `${key}-${color}-${JSON.stringify(options)}`;
  if (!dynamic[cacheKey]) dynamic[cacheKey] = material(color, options);
  return dynamic[cacheKey];
}

function sharedGeometry(key, make) {
  if (!dynamic[key]) dynamic[key] = make();
  return dynamic[key];
}

function roundedVehicleGeometry(key, width, height, depth, radius) {
  return sharedGeometry(key, () => {
    const x = -width / 2;
    const y = -height / 2;
    const shape = new THREE.Shape();
    shape.moveTo(x + radius, y);
    shape.lineTo(x + width - radius, y);
    shape.quadraticCurveTo(x + width, y, x + width, y + radius);
    shape.lineTo(x + width, y + height - radius);
    shape.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
    shape.lineTo(x + radius, y + height);
    shape.quadraticCurveTo(x, y + height, x, y + height - radius);
    shape.lineTo(x, y + radius);
    shape.quadraticCurveTo(x, y, x + radius, y);
    const geometry = new THREE.ExtrudeGeometry(shape, {
      depth: Math.max(0.01, depth - radius * 2),
      bevelEnabled: true,
      bevelThickness: radius,
      bevelSize: radius,
      bevelSegments: 3,
      steps: 1,
    });
    geometry.center();
    return geometry;
  });
}

function box(parent, size, position, mat, shadow = true) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), mat);
  mesh.position.set(...position);
  mesh.castShadow = shadow;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function cylinder(parent, radiusTop, radiusBottom, height, position, mat, segments = 12) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radiusTop, radiusBottom, height, segments), mat);
  mesh.position.set(...position);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function textTexture(text, { width = 512, height = 128, color = "#f8f6ef", background = "rgba(25,38,42,0.92)", size = 54 } = {}) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, width, height);
  if (background) {
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, width, height);
  }
  ctx.fillStyle = color;
  ctx.font = `700 ${size}px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, width / 2, height / 2);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  return texture;
}

function textPlane(text, width, height, options = {}) {
  const texture = textTexture(text, options);
  const mat = new THREE.MeshBasicMaterial({ map: texture, transparent: true, side: THREE.DoubleSide, depthWrite: false });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), mat);
  mesh.userData.disposableTexture = texture;
  return mesh;
}

function disposeTree(root) {
  for (const child of [...root.children]) {
    root.remove(child);
    child.traverse((object) => {
      object.geometry?.dispose();
      if (object.userData.disposableTexture) object.userData.disposableTexture.dispose();
      if (object.material) {
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        for (const mat of materials) mat.dispose();
      }
    });
  }
}

function addLighting(scene) {
  const hemi = new THREE.HemisphereLight(0xf3f7ff, 0x756a58, 1.35);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff1dc, 2.35);
  sun.position.set(18, 58, 38);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -58;
  sun.shadow.camera.right = 58;
  sun.shadow.camera.top = 58;
  sun.shadow.camera.bottom = -58;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 160;
  sun.shadow.bias = -0.00035;
  sun.shadow.normalBias = 0.025;
  scene.add(sun);
  const fill = new THREE.DirectionalLight(0xc7dbed, 0.75);
  fill.position.set(-40, 24, -28);
  scene.add(fill);
  return { hemi, sun, fill };
}

function addGround(root) {
  box(root, [86, 0.18, 62], [24, -0.15, 10], material(0xcfc6b6), false);
  box(root, [66, 0.12, 3], [24, 0.01, 27.8], material(0x7c8c72), false);
  box(root, [66, 0.14, 4.2], [24, 0.02, 30.2], material(0x4a5356), false);
  for (let x = -5; x < 55; x += 6) {
    box(root, [2.8, 0.025, 0.09], [x, 0.105, 30.2], material(0xd9d7c8), false);
  }
  for (let x = -4; x <= 52; x += 4) {
    box(root, [0.025, 0.012, 31], [x, 0.005, 10.5], material(0xc8c1b4), false);
  }
  for (let z = -2; z <= 26; z += 4) {
    box(root, [60, 0.012, 0.025], [24, 0.006, z], material(0xc8c1b4), false);
  }
}

function addTerminal(root) {
  const stone = material(0xcdbb9e);
  const roof = material(0xdfd3bd);
  const metal = material(0x40565d, { metalness: 0.32, roughness: 0.42 });
  const glass = material(0x6e9dac, { metalness: 0.25, roughness: 0.18 });
  box(root, [58, 4.8, 5.2], [24, 2.4, -6], stone);
  box(root, [59, 0.28, 5.8], [24, 4.92, -6], roof);
  for (let x = -3; x < 52; x += 4.1) {
    box(root, [3.45, 3.25, 0.13], [x + 1.7, 2.25, -3.34], glass, false);
    box(root, [0.11, 3.65, 0.22], [x, 2.25, -3.24], metal);
  }
  for (const x of [14, 17.5, 21]) {
    box(root, [2.15, 2.65, 0.24], [x, 1.33, -3.16], metal);
    box(root, [1.72, 2.35, 0.12], [x, 1.22, -3.01], material(0x213e49, { roughness: 0.24 }), false);
    box(root, [2.5, 0.12, 0.7], [x, 0.08, -2.8], material(0xbab2a5), false);
  }
  const canopy = box(root, [56, 0.18, 3.3], [24, 3.25, -1.95],
    material(0xa9c7c9, { transparent: true, opacity: 0.66, roughness: 0.2, metalness: 0.15 }));
  canopy.castShadow = true;
  for (let x = -1; x <= 49; x += 8) {
    cylinder(root, 0.055, 0.07, 3.2, [x, 1.6, -0.72], metal, 10);
  }
  const sign = textPlane("HUANGGANG PORT", 13, 2.2, { background: "#e9e2d5", color: "#243a41", size: 48 });
  sign.position.set(7, 4.25, -3.30);
  root.add(sign);
  const sub = textPlane("TAXI HALL", 5.5, 0.85, { background: "#e9e2d5", color: "#53676c", size: 45 });
  sub.position.set(7, 3.48, -3.28);
  root.add(sub);
}

function addLane(root, classId) {
  const z = LANES[CLS[classId]];
  box(root, [62, 0.11, 3.35], [24, 0.035, z], material(0x2d383e), false);
  box(root, [62, 0.08, 0.11], [24, 0.105, z - 1.62], material(Number.parseInt(CSS_COLOR[classId].slice(1), 16)), false);
  for (let x = -4; x < 53; x += 4.8) {
    box(root, [2.2, 0.025, 0.07], [x, 0.105, z], material(0xbec3ba), false);
  }
}

function addQueue(root, classId) {
  const z = LANES[CLS[classId]];
  const tint = [0xd9c4b8, 0xc3d1c4, 0xbecbd6][classId];
  box(root, [12.2, 0.12, 3.1], [18.5, 0.11, z], material(tint), false);
  const rail = material(0xa5aaa2, { metalness: 0.38, roughness: 0.42 });
  for (const side of [-1.52, 1.52]) {
    for (let x = 12.7; x <= 24.4; x += 1.45) {
      cylinder(root, 0.035, 0.045, 0.58, [x, 0.41, z + side], rail, 8);
    }
    box(root, [11.8, 0.045, 0.045], [18.55, 0.61, z + side], rail);
  }
  box(root, [1.1, 0.04, 3.15], [18.5, 0.19, z], material(0xe8e3d7), false);
}

function addBays(root, bays) {
  for (const bay of bays) {
    const selected = bay.group === 3;
    const outline = material(selected ? 0xd9a63e : 0xd5d6ca, { metalness: 0.1 });
    box(root, [1.68, 0.035, 1.76], [bay.x, 0.13, bay.z], outline, false);
    box(root, [1.50, 0.04, 1.56], [bay.x, 0.155, bay.z], material(0x4a5355), false);
    const number = textPlane(String(bay.laneIndex + 1).padStart(2, "0"), 0.72, 0.42,
      { width: 128, height: 80, background: null, color: "#f6f2e5", size: 45 });
    number.rotation.x = -Math.PI / 2;
    number.position.set(bay.x, 0.19, bay.z + 1.16);
    root.add(number);
  }
}

function addBufferAndPolicies(root, presentation) {
  const paint = material(0xd8d6c9);
  for (const classId of [0, 1]) {
    const z = LANES[CLS[classId]];
    for (let x = 2.5; x < 14; x += 1.65) {
      box(root, [0.055, 0.025, 3.8], [x, 0.12, z], paint, false);
    }
  }
  const boothColor = presentation.digitalTicket ? 0x377f73 : 0x9a6a4b;
  box(root, [2.6, 1.9, 1.8], [-0.4, 0.95, -1.8], material(boothColor));
  box(root, [2.9, 0.16, 2.1], [-0.4, 1.98, -1.8], material(0xe8dfcf));
  box(root, [1.4, 0.85, 0.08], [-0.4, 1.05, -0.86], material(0x25434c, { roughness: 0.2 }), false);
  const ticket = textPlane(presentation.digitalTicket ? "DIGITAL" : "TICKETS", 2.4, 0.56,
    { background: null, color: "#fff8e9", size: 44 });
  ticket.position.set(-0.4, 1.55, -0.85);
  root.add(ticket);
  const barrier = box(root, [2.4, 0.09, 0.09], [2.0, 0.68, -0.2], material(presentation.digitalTicket ? 0x73c49e : 0xefb65a));
  if (presentation.digitalTicket) barrier.rotation.z = -0.65;
  const routeColor = presentation.returnPriority ? 0x54b68f : 0x9da49d;
  for (let x = 4; x < 13; x += 2.1) {
    box(root, [1.2, 0.03, 0.13], [x, 0.16, 27], material(routeColor), false);
  }
  const route = textPlane(presentation.returnPriority ? "RETURN PRIORITY" : "RETURN VIA TICKET", 6.8, 0.72,
    { background: "rgba(241,238,226,0.92)", color: presentation.returnPriority ? "#24765c" : "#64706e", size: 39 });
  route.position.set(8.5, 0.75, 26.85);
  root.add(route);
}

function addPlanting(root) {
  for (const x of [-2, 8, 18, 30, 42, 51]) {
    box(root, [2.1, 0.45, 1.1], [x, 0.23, 25.8], material(0xb6b0a0));
    cylinder(root, 0.10, 0.13, 1.0, [x, 0.95, 25.8], material(0x75634e), 8);
    const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(0.72, 1), material(0x66836a));
    crown.position.set(x, 1.72, 25.8);
    crown.scale.set(1, 1.2, 1);
    crown.castShadow = true;
    root.add(crown);
  }
}

function addZone(root, selection, size, position, zones) {
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(...size),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
  );
  mesh.position.set(...position);
  mesh.userData.selection = selection;
  root.add(mesh);
  zones.push(mesh);
}

export class PortWorld {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, preserveDrawingBuffer: true, powerPreference: "high-performance" });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.94;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xdde7e5);
    this.scene.fog = new THREE.Fog(0xdde7e5, 115, 230);
    this.camera = new THREE.PerspectiveCamera(38, 1, 0.1, 400);
    this.staticRoot = new THREE.Group();
    this.dynamicRoot = new THREE.Group();
    this.zoneRoot = new THREE.Group();
    this.scene.add(this.staticRoot, this.dynamicRoot, this.zoneRoot);
    this.lights = addLighting(this.scene);
    this.zones = [];
    this.raycaster = new THREE.Raycaster();
    this.groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    this.portrait = false;
  }

  setQuality(quality) {
    this.renderer.shadowMap.enabled = quality === "high";
  }

  setHour(hour = 12) {
    const evening = Math.max(0, Math.min(1, (hour - 16.5) / 3));
    this.lights.sun.intensity = 2.35 - evening * 0.85;
    this.lights.hemi.intensity = 1.35 - evening * 0.25;
    this.scene.background.set(evening > 0.45 ? 0xd4dfe3 : 0xdde7e5);
  }

  setModel(meta, presentation, bays) {
    disposeTree(this.staticRoot);
    disposeTree(this.zoneRoot);
    this.zones = [];
    addGround(this.staticRoot);
    addTerminal(this.staticRoot);
    for (let classId = 0; classId < 3; classId++) {
      addLane(this.staticRoot, classId);
      addQueue(this.staticRoot, classId);
      const z = LANES[CLS[classId]];
      addZone(this.zoneRoot, { type: "queue", classId }, [12.4, 0.3, 3.5], [18.5, 0.4, z], this.zones);
    }
    addBays(this.staticRoot, bays);
    addBufferAndPolicies(this.staticRoot, presentation);
    addPlanting(this.staticRoot);
    addZone(this.zoneRoot, { type: "buffer" }, [11, 0.3, 23], [6.5, 0.4, 12], this.zones);
    for (const group of new Set(bays.map((bay) => bay.group))) {
      const groupBays = bays.filter((bay) => bay.group === group);
      const minX = Math.min(...groupBays.map((bay) => bay.x));
      const maxX = Math.max(...groupBays.map((bay) => bay.x));
      const minZ = Math.min(...groupBays.map((bay) => bay.z));
      const maxZ = Math.max(...groupBays.map((bay) => bay.z));
      addZone(this.zoneRoot, { type: "stand", group }, [maxX - minX + 1.5, 0.3, maxZ - minZ + 2.2],
        [(minX + maxX) / 2, 0.4, (minZ + maxZ) / 2], this.zones);
    }
  }

  resize(width, height, dpr, portrait, pose) {
    this.portrait = portrait;
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(width, height, false);
    this.updateCamera(width, height, portrait, pose);
  }

  updateCamera(width, height, portrait, pose) {
    const target = new THREE.Vector3(pose.cx, 0, pose.cz);
    const direction = (portrait ? new THREE.Vector3(62, 55, 12) : new THREE.Vector3(12, 42, 62)).normalize();
    const points = [];
    for (const x of [-6, 54]) {
      for (const z of [-9, 32]) {
        for (const y of [0, 5.5]) points.push(new THREE.Vector3(x, y, z));
      }
    }
    this.camera.aspect = width / Math.max(1, height);
    this.camera.fov = portrait ? 42 : 36;
    let distance = 96;
    for (let i = 0; i < 7; i++) {
      this.camera.position.copy(target).addScaledVector(direction, distance);
      this.camera.lookAt(target);
      this.camera.updateProjectionMatrix();
      this.camera.updateMatrixWorld();
      let maxX = 0;
      let maxY = 0;
      for (const point of points) {
        const projected = point.clone().project(this.camera);
        maxX = Math.max(maxX, Math.abs(projected.x));
        maxY = Math.max(maxY, Math.abs(projected.y));
      }
      const factor = Math.max(maxX / 0.88, maxY / 0.82);
      distance = clamp(distance * factor, 28, 240);
    }
    this.camera.position.copy(target).addScaledVector(direction, distance / pose.zoom);
    this.camera.lookAt(target);
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
  }

  project(x, y, z) {
    const point = new THREE.Vector3(x, y, z).project(this.camera);
    return { x: (point.x + 1) / 2, y: (1 - point.y) / 2, z: point.z };
  }

  screenToGround(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );
    this.raycaster.setFromCamera(ndc, this.camera);
    const point = new THREE.Vector3();
    return this.raycaster.ray.intersectPlane(this.groundPlane, point) ? point : null;
  }

  pick(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );
    this.raycaster.setFromCamera(ndc, this.camera);
    const hits = this.raycaster.intersectObjects(this.zones, false);
    return hits.length ? hits[0].object.userData.selection : null;
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }

  makeTaxi(classId) {
    const group = new THREE.Group();
    const bodyMat = sharedMaterial("taxi", TAXI_COLORS[classId] || TAXI_COLORS[0], { roughness: 0.38, metalness: 0.18 });
    const glass = sharedMaterial("glass", 0x173641, { roughness: 0.16, metalness: 0.38 });
    const dark = sharedMaterial("dark", 0x20282b, { roughness: 0.8 });
    const white = sharedMaterial("white", 0xf4f0df, { roughness: 0.45 });
    const unitBox = sharedGeometry("unit-box", () => new THREE.BoxGeometry(1, 1, 1));
    const add = (size, pos, mat) => {
      const mesh = new THREE.Mesh(unitBox, mat);
      mesh.scale.set(...size);
      mesh.position.set(...pos);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      group.add(mesh);
      return mesh;
    };
    const roundedPart = (key, size, radius, pos, mat) => {
      const mesh = new THREE.Mesh(roundedVehicleGeometry(key, ...size, radius), mat);
      mesh.position.set(...pos);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      group.add(mesh);
    };
    roundedPart(`taxi-body-${classId}`, [1.52, 0.34, 0.72], 0.11, [0, 0.39, 0], bodyMat);
    roundedPart(`taxi-cabin-${classId}`, [0.82, 0.34, 0.62], 0.09, [-0.10, 0.69, 0], bodyMat);
    add([0.58, 0.24, 0.635], [-0.10, 0.70, 0], glass);
    add([0.08, 0.27, 0.66], [0.23, 0.69, 0], bodyMat);
    add([0.36, 0.12, 0.26], [-0.1, 0.94, 0], white);
    add([0.12, 0.10, 0.50], [0.77, 0.41, 0], sharedMaterial("lights", 0xffeab0, { emissive: 0x554411 }));
    if (classId === 3) add([0.82, 0.055, 0.64], [-0.1, 0.88, 0], sharedMaterial("flex", 0xefb24f));
    const wheelGeometry = sharedGeometry("wheel", () => new THREE.CylinderGeometry(0.16, 0.16, 0.12, 14));
    for (const x of [-0.47, 0.47]) {
      for (const z of [-0.37, 0.37]) {
        const wheel = new THREE.Mesh(wheelGeometry, dark);
        wheel.rotation.x = Math.PI / 2;
        wheel.position.set(x, 0.23, z);
        wheel.castShadow = true;
        group.add(wheel);
      }
    }
    group.scale.setScalar(1.25);
    this.dynamicRoot.add(group);
    return group;
  }

  makePerson(classId, seed) {
    const group = new THREE.Group();
    const coats = [0x4a6470, 0x7b5c50, 0x506b58, 0x82735a, 0x5f586f, CSS_COLOR[classId]];
    const coat = sharedMaterial("coat", Number.parseInt(String(coats[seed % coats.length]).replace("#", "0x"), 16) || 0x4a6470);
    const skin = sharedMaterial("skin", [0xb98261, 0xd5a37e, 0xedc39f][seed % 3]);
    const dark = sharedMaterial("person-dark", 0x354147);
    const body = new THREE.Mesh(sharedGeometry("person-body", () => new THREE.CapsuleGeometry(0.105, 0.30, 3, 7)), coat);
    body.position.y = 0.52;
    body.castShadow = true;
    group.add(body);
    const head = new THREE.Mesh(sharedGeometry("person-head", () => new THREE.SphereGeometry(0.115, 10, 8)), skin);
    head.position.y = 0.88;
    head.castShadow = true;
    group.add(head);
    const legs = new THREE.Mesh(sharedGeometry("unit-box", () => new THREE.BoxGeometry(1, 1, 1)), dark);
    legs.scale.set(0.13, 0.28, 0.09);
    legs.position.y = 0.19;
    legs.castShadow = true;
    group.add(legs);
    const scale = 0.9 + (seed % 5) * 0.035;
    group.scale.setScalar(scale);
    this.dynamicRoot.add(group);
    return group;
  }

  removeMesh(mesh) {
    if (mesh) this.dynamicRoot.remove(mesh);
  }

  clearDynamic() {
    for (const child of [...this.dynamicRoot.children]) this.dynamicRoot.remove(child);
  }
}
