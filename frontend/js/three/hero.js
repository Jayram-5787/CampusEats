// Photoreal steel thali in a studio. Scroll "explodes" it into the tables an order is stored in.
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { RGBELoader } from "three/addons/loaders/RGBELoader.js";
import { dalTex, curryTex, raitaTex, chutneyTex, dosaTex, puriTex, ringRoughness, paperTex, fbm } from "./textures.js";

const clamp01 = (t) => (t < 0 ? 0 : t > 1 ? 1 : t);
const ease = (t) => 1 - Math.pow(1 - clamp01(t), 3);
const lathe = (pts, segs = 96) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), segs);

function softSprite() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d"), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, "rgba(255,255,255,1)");
  gr.addColorStop(0.4, "rgba(255,255,255,0.35)");
  gr.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = gr;
  g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

// liquid surface inside a katori: slightly domed, gently uneven
function foodSurface(radius, seed) {
  const g = new THREE.CircleGeometry(radius, 64);
  g.rotateX(-Math.PI / 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), r = Math.hypot(x, z) / radius;
    p.setY(i, 0.022 * (1 - r * r) + (fbm(x * 6 + 9, z * 6, 3, seed) - 0.5) * 0.012 * (1 - r));
  }
  g.computeVertexNormals();
  return g;
}

// dosa: a thin sheet rolled ~1.35 turns into a slightly tapered tube
function dosaGeometry(L = 2.1, R = 0.21, turns = 1.35) {
  const NX = 70, NT = 120, pos = [], uv = [], idx = [];
  const tMax = turns * Math.PI * 2;
  for (let i = 0; i <= NX; i++) {
    const u = i / NX, x = (u - 0.5) * L, taper = 1 - 0.12 * u;
    for (let j = 0; j <= NT; j++) {
      const v = j / NT, t = v * tMax;
      let r = R * taper * (1 - 0.32 * v);
      if (v > 0.9) r += (fbm(u * 9, 3, 2, 7) - 0.5) * 0.02;
      pos.push(x + (fbm(t, u * 4, 2, 3) - 0.5) * 0.01, Math.cos(t) * r, Math.sin(t) * r);
      uv.push(u, v);
    }
  }
  for (let i = 0; i < NX; i++) for (let j = 0; j < NT; j++) {
    const a = i * (NT + 1) + j, b = a + NT + 1;
    idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function puffed(r, seed) {
  const g = new THREE.SphereGeometry(r, 64, 32);
  const p = g.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const k = 1 + (fbm(v.x * 5 + seed, v.z * 5, 3, seed) - 0.5) * 0.14;
    p.setXYZ(i, v.x * k, v.y * 0.3 * (v.y > 0 ? 1 : 0.35), v.z * k);
  }
  g.computeVertexNormals();
  return g;
}

export function createHero(canvas, { labels = [] } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.95;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.6;
  new RGBELoader().load("assets/studio.hdr", (hdr) => {
    scene.environment = pmrem.fromEquirectangular(hdr).texture;
    scene.environmentIntensity = 0.85;
    scene.environmentRotation.y = 1.2;
    hdr.dispose();
  });

  const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 100);
  camera.position.set(0, 5.4, 9.4);
  camera.lookAt(0, 0.15, 0);

  const key = new THREE.DirectionalLight(0xffe2c4, 2.4);
  key.position.set(-3, 8, 4);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 1, far: 20 });
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.02;
  scene.add(key);
  const rim = new THREE.SpotLight(0xff9a3c, 70, 18, 0.6, 0.8, 2);
  rim.position.set(3.5, 3, -4.5);
  scene.add(rim);
  scene.add(new THREE.HemisphereLight(0xfff1e0, 0x1a120c, 0.25));

  const root = new THREE.Group(), thali = new THREE.Group();
  root.add(thali);
  scene.add(root);

  // studio floor: only the shadow and a faint warm pool show
  const floor = new THREE.Mesh(new THREE.CircleGeometry(7, 64), new THREE.ShadowMaterial({ opacity: 0.55, color: 0x050302 }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  root.add(floor);
  const pool = new THREE.Mesh(new THREE.CircleGeometry(4.2, 64), new THREE.MeshBasicMaterial({ map: softSprite(), color: 0xff8a2a, transparent: true, opacity: 0.16, depthWrite: false }));
  pool.rotation.x = -Math.PI / 2;
  pool.position.y = -0.005;
  root.add(pool);

  const steel = new THREE.MeshPhysicalMaterial({ color: 0xe4e1dc, metalness: 1, roughness: 0.2, roughnessMap: ringRoughness(), clearcoat: 0.3, clearcoatRoughness: 0.15, side: THREE.DoubleSide });
  const shadowy = (o) => { o.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } }); return o; };

  // plate -> Orders
  const plate = shadowy(new THREE.Mesh(lathe([[0, 0.035], [1.86, 0.035], [1.97, 0.055], [2.13, 0.18], [2.21, 0.245], [2.25, 0.25], [2.26, 0.24], [2.18, 0.17], [2.0, 0.04], [1.88, 0.0], [0, 0.0]], 128), steel));
  thali.add(plate);

  const parts = [];
  const add = (obj, rest, out, start, o = {}) => {
    obj.position.copy(rest);
    thali.add(obj);
    const p = { obj, rest: rest.clone(), out, start, baseRot: obj.rotation.clone(), drop: o.drop ?? 2, hide: !!o.hide, face: !!o.face, big: o.big || 1 };
    parts.push(p);
    return p;
  };

  // katoris with food -> OrderItem
  const bowlGeo = lathe([[0, 0.0], [0.2, 0.0], [0.3, 0.03], [0.42, 0.13], [0.49, 0.3], [0.515, 0.365], [0.505, 0.375], [0.48, 0.36], [0.41, 0.16], [0.3, 0.065], [0, 0.05]], 96);
  const foods = [
    () => new THREE.MeshPhysicalMaterial({ map: dalTex(), roughness: 0.32, clearcoat: 0.9, clearcoatRoughness: 0.2 }),
    () => new THREE.MeshPhysicalMaterial({ map: curryTex(), roughness: 0.35, clearcoat: 0.8, clearcoatRoughness: 0.25 }),
    () => new THREE.MeshPhysicalMaterial({ map: raitaTex(), roughness: 0.42, clearcoat: 0.4, clearcoatRoughness: 0.3 }),
    () => new THREE.MeshPhysicalMaterial({ map: chutneyTex(), roughness: 0.3, clearcoat: 0.9, clearcoatRoughness: 0.2 }),
  ];
  const paneerMat = new THREE.MeshPhysicalMaterial({ color: 0xf0d9b0, roughness: 0.55, sheen: 0.5, sheenColor: 0xd9662a });
  const bowls = [];
  [-2.4, -1.82, -1.24, -0.66].forEach((a, i) => {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(bowlGeo, steel));
    const surf = new THREE.Mesh(foodSurface(0.455, i * 7 + 1), foods[i]());
    surf.position.y = 0.27;
    g.add(surf);
    if (i === 1) for (let k = 0; k < 5; k++) {
      const cube = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.08, 0.1), paneerMat);
      const ang = k * 1.3, rr = 0.12 + (k % 2) * 0.14;
      cube.position.set(Math.cos(ang) * rr, 0.29, Math.sin(ang) * rr);
      cube.rotation.set(0.2 * k, ang, 0.15);
      g.add(cube);
    }
    shadowy(g);
    const r = 1.36;
    bowls.push(add(g, new THREE.Vector3(Math.cos(a) * r, 0.035, Math.sin(a) * r), new THREE.Vector3(Math.cos(a) * r * 1.45, 1.3 + i * 0.12, Math.sin(a) * r * 1.45), 0.25, { drop: 2.4 + i * 0.35 }));
  });

  // rice: individual grains -> MenuItem
  const rice = new THREE.Group();
  const GR = innerWidth < 760 ? 800 : 1500;
  const grains = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.012, 0.045, 2, 6), new THREE.MeshPhysicalMaterial({ color: 0xf7f3ea, roughness: 0.42, clearcoat: 0.25, sheen: 0.4, sheenColor: 0xffffff }), GR);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), sv = new THREE.Vector3(1, 1, 1), pv = new THREE.Vector3(), col = new THREE.Color();
  for (let i = 0; i < GR; i++) {
    const ang = Math.random() * Math.PI * 2, rr = Math.sqrt(Math.random()) * 0.56, k = rr / 0.56;
    const top = 0.34 * Math.pow(1 - k * k, 0.75);
    pv.set(Math.cos(ang) * rr * 1.1, top - Math.random() * Math.min(top, 0.05), Math.sin(ang) * rr * 0.92);
    e.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
    q.setFromEuler(e);
    m4.compose(pv, q, sv);
    grains.setMatrixAt(i, m4);
    grains.setColorAt(i, col.setHSL(0.11, 0.25, 0.9 + Math.random() * 0.08));
  }
  rice.add(grains);
  shadowy(rice);
  add(rice, new THREE.Vector3(-0.45, 0.035, 0.5), new THREE.Vector3(-2.3, 1.1, 1.6), 0.5, { drop: 2.2 });

  // dosa
  const dt = dosaTex();
  const dosa = shadowy(new THREE.Mesh(dosaGeometry(), new THREE.MeshPhysicalMaterial({ map: dt.col, bumpMap: dt.bump, bumpScale: 2.5, roughness: 0.5, clearcoat: 0.35, clearcoatRoughness: 0.4, side: THREE.DoubleSide })));
  const dosaHolder = new THREE.Group();
  dosaHolder.add(dosa);
  dosaHolder.rotation.y = 0.45;
  add(dosaHolder, new THREE.Vector3(0.6, 0.24, 0.72), new THREE.Vector3(0.5, 1.05, 2.6), 0.5, { drop: 3 });

  // puris
  const pt = puriTex();
  const puriMat = new THREE.MeshPhysicalMaterial({ map: pt.col, bumpMap: pt.bump, bumpScale: 1.5, roughness: 0.38, clearcoat: 0.6, clearcoatRoughness: 0.35 });
  const puris = new THREE.Group();
  [[0, 0, 0, 0], [0.32, 0.09, -0.12, 0.25]].forEach(([x, y, z, rz], i) => {
    const m = new THREE.Mesh(puffed(0.46, i * 5 + 2), puriMat);
    m.position.set(x, y + 0.05, z);
    m.rotation.z = rz;
    puris.add(m);
  });
  shadowy(puris);
  add(puris, new THREE.Vector3(1.15, 0.035, -0.1), new THREE.Vector3(2.7, 1.1, -0.2), 0.5, { drop: 2.6 });

  // garnish: onion rings + green chilli
  const onionMat = new THREE.MeshPhysicalMaterial({ color: 0xe8c8d4, roughness: 0.25, transmission: 0.25, thickness: 0.05, clearcoat: 1 });
  const garnish = new THREE.Group();
  [0.15, 0.11, 0.08].forEach((r, i) => {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.016, 12, 48), onionMat);
    ring.rotation.x = Math.PI / 2 + (i - 1) * 0.08;
    ring.position.set(i * 0.06, 0.02 + i * 0.012, i * 0.03);
    garnish.add(ring);
  });
  const chilliCurve = new THREE.CatmullRomCurve3([new THREE.Vector3(-0.3, 0, 0), new THREE.Vector3(-0.1, 0.02, 0.06), new THREE.Vector3(0.12, 0.02, 0.05), new THREE.Vector3(0.3, 0.04, -0.06)]);
  const chilli = new THREE.Mesh(new THREE.TubeGeometry(chilliCurve, 40, 0.028, 12), new THREE.MeshPhysicalMaterial({ color: 0x2f7a1e, roughness: 0.2, clearcoat: 1 }));
  chilli.position.set(0.1, 0.03, 0.32);
  garnish.add(chilli);
  shadowy(garnish);
  garnish.position.set(-1.4, 0.04, -0.05);
  thali.add(garnish);

  // Payment receipt + Review card appear when the plate explodes
  const receipt = shadowy(new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.87), new THREE.MeshPhysicalMaterial({ map: paperTex([["CampusEats", 22, "#2a2420", true], ["Order #1207", 16], ["---"], ["Masala Dosa   ₹55", 15], ["Filter Coffee ₹25", 15], ["---"], ["PAID ₹80", 26, "accent", true], ["UPI · 12:58", 14, "#7a6f62"]]), roughness: 0.75, side: THREE.DoubleSide })));
  const reviewCard = shadowy(new THREE.Mesh(new THREE.PlaneGeometry(0.66, 0.4), new THREE.MeshPhysicalMaterial({ map: paperTex([["★★★★☆", 46, "accent", true], ["\"Crispy dosa!\"", 20, "#2a2420"]], { w: 330, h: 200 }), roughness: 0.7, side: THREE.DoubleSide })));
  add(receipt, new THREE.Vector3(1.5, 0.05, 1.2), new THREE.Vector3(2.5, 2.3, 1.2), 0.75, { hide: true, face: true, drop: 0, big: 1.8 });
  add(reviewCard, new THREE.Vector3(-1.2, 0.05, 1.2), new THREE.Vector3(-2.2, 2.7, 1.0), 0.75, { hide: true, face: true, drop: 0, big: 1.8 });

  // steam
  const steamTex = softSprite(), steam = [];
  for (let i = 0; i < (innerWidth < 760 ? 16 : 30); i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: steamTex, color: 0xfff6ec, transparent: true, opacity: 0, depthWrite: false }));
    s.userData = { bowl: i % 4, life: Math.random(), speed: 0.12 + Math.random() * 0.1, dx: (Math.random() - 0.5) * 0.3, dz: (Math.random() - 0.5) * 0.3 };
    thali.add(s);
    steam.push(s);
  }

  const anchors = [
    [plate, new THREE.Vector3(2.25, 0.25, 0)],
    [bowls[2].obj, new THREE.Vector3(0, 0.45, 0)],
    [dosa, new THREE.Vector3(0.6, 0.15, 0)],
    [receipt, new THREE.Vector3(-0.31, -0.5, 0)],
    [reviewCard, new THREE.Vector3(-0.33, -0.26, 0)],
  ];
  const labelAt = [0, 0.25, 0.5, 0.75, 0.75];

  let explode = 0, explodeT = 0, intro = 0, running = true, w = 1, h = 1;
  const mouse = { x: 0, y: 0, tx: 0, ty: 0 };
  addEventListener("pointermove", (ev) => { mouse.tx = (ev.clientX / innerWidth) * 2 - 1; mouse.ty = (ev.clientY / innerHeight) * 2 - 1; });

  const layout = { x: 2.15, y: 0, s: 1 };
  function resize() {
    w = innerWidth; h = innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    if (w < 860) Object.assign(layout, { x: 0, y: 1.0, s: 0.4 });
    else Object.assign(layout, { x: 2.0, y: 0.2, s: w < 1200 ? 0.62 : 0.72 });
  }
  resize();
  addEventListener("resize", resize);

  const clock = new THREE.Clock(), v = new THREE.Vector3(), t0 = performance.now();
  const camQ = new THREE.Quaternion(), thQ = new THREE.Quaternion(), faceQ = new THREE.Quaternion(), flatQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0.3));
  function frame() {
    requestAnimationFrame(frame);
    if (!running) return;
    const dt = Math.min(clock.getDelta(), 0.05), t = clock.elapsedTime;
    intro = Math.min((performance.now() - t0) / 2600, 1);
    const ie = ease(intro);
    explode += (explodeT - explode) * 0.08;
    mouse.x += (mouse.tx - mouse.x) * 0.04;
    mouse.y += (mouse.ty - mouse.y) * 0.04;

    const ex = ease(explode * 1.3);
    root.position.set(layout.x * (1 - ex * 0.3), layout.y - ex * (w < 860 ? 0.2 : 0.8) - (1 - ie) * 0.6, 0);
    root.scale.setScalar(layout.s * (0.88 + 0.12 * ie) * (1 - ex * 0.3));
    thali.rotation.y = -0.9 * (1 - ie) + t * 0.05 * (1 - ex) + mouse.x * 0.18 + ex * 0.35;
    root.rotation.x = mouse.y * 0.04 + ex * 0.12;
    root.updateMatrixWorld();

    camera.getWorldQuaternion(camQ);
    thali.getWorldQuaternion(thQ);
    faceQ.copy(thQ).invert().multiply(camQ);
    for (const p of parts) {
      const pe = ease((explode - p.start + 0.05) / 0.18);
      const de = ease((intro * 2.6 - 0.5 - p.drop * 0.1) / 0.9);
      p.obj.position.lerpVectors(p.rest, p.out, pe);
      p.obj.position.y += (1 - de) * p.drop + Math.sin(t * 1.4 + p.start * 9) * 0.035 * pe;
      if (p.face) p.obj.quaternion.slerpQuaternions(flatQ, faceQ, pe);
      else p.obj.rotation.y = p.baseRot.y + pe * 0.5;
      if (p.hide) p.obj.scale.setScalar(Math.max(pe, 0.001) * p.big);
    }

    const steamOn = (1 - Math.min(explode * 3, 1)) * ie;
    for (const s of steam) {
      const u = s.userData, b = bowls[u.bowl].obj.position;
      u.life += dt * u.speed;
      if (u.life > 1) { u.life = 0; u.dx = (Math.random() - 0.5) * 0.3; u.dz = (Math.random() - 0.5) * 0.3; }
      const l = u.life;
      s.position.set(b.x + u.dx + Math.sin(t * 0.8 + u.bowl) * 0.15 * l, b.y + 0.4 + l * 1.6, b.z + u.dz);
      s.scale.setScalar(0.35 + l * 1.1);
      s.material.opacity = Math.sin(Math.PI * l) * 0.05 * steamOn;
    }

    renderer.render(scene, camera);

    labels.forEach((el, i) => {
      if (!el) return;
      const [obj, off] = anchors[i];
      v.copy(off);
      obj.localToWorld(v);
      v.project(camera);
      el.style.opacity = explode > labelAt[i] + 0.06 && labelAt[i] === Math.min(3, Math.floor(explode * 4)) / 4 && v.z < 1 ? 1 : 0;
      const sx = ((v.x + 1) / 2) * w, sy = ((1 - v.y) / 2) * h;
      el.style.transform = sx > w * 0.8 ? `translate(calc(${sx - 14}px - 100%), ${sy - 14}px)` : `translate(${sx + 14}px, ${sy - 14}px)`;
    });
  }
  frame();

  return {
    setExplode(p) { explodeT = p; },
    setRunning(r) { running = r; if (r) clock.getDelta(); else labels.forEach((el) => el && (el.style.opacity = 0)); },
  };
}
