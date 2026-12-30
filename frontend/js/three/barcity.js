// 3D "bar city": one tower per (weekday, hour); height = orders. Data comes from /api/analytics/heatmap.
import * as THREE from "three";

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const hourLabel = (h) => `${h % 12 || 12} ${h >= 12 ? "PM" : "AM"}`;

function textSprite(text, color = "#8c8378") {
  const c = document.createElement("canvas");
  c.width = 128; c.height = 48;
  const g = c.getContext("2d");
  g.font = "500 26px JetBrains Mono, monospace";
  g.fillStyle = color;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(text, 64, 24);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }));
  s.scale.set(1.3, 0.49, 1);
  return s;
}

export function createBarCity(container, tip, allRows) {
  const rows = allRows.filter((r) => r.hour_of_day >= 7 && r.hour_of_day <= 23);
  const hours = [...new Set(rows.map((r) => r.hour_of_day))].sort((a, b) => a - b);
  const hMin = Math.min(...hours), hMax = Math.max(...hours);
  const nH = hMax - hMin + 1;
  const grid = {};
  rows.forEach((r) => (grid[`${r.day_num}-${r.hour_of_day}`] = r.order_count));
  const max = Math.max(...rows.map((r) => r.order_count), 1);

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  container.prepend(renderer.domElement);

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x0d0b0a, 24, 44);
  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 100);

  scene.add(new THREE.AmbientLight(0xffffff, 0.35));
  const d = new THREE.DirectionalLight(0xffe0c0, 2.2);
  d.position.set(-4, 10, 6);
  scene.add(d);
  const p = new THREE.PointLight(0xff6a1a, 80, 30, 2);
  p.position.set(0, 6, -4);
  scene.add(p);

  const S = 0.62, GAP = 0.82;
  const ox = ((nH - 1) * GAP) / 2, oz = (6 * GAP) / 2;
  const count = 7 * nH;
  const geo = new THREE.BoxGeometry(S, 1, S);
  geo.translate(0, 0.5, 0);
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.35, metalness: 0.15 });
  const mesh = new THREE.InstancedMesh(geo, mat, count);
  scene.add(mesh);

  const cold = new THREE.Color(0x2b1d14), mid = new THREE.Color(0xff8a1f), hot = new THREE.Color(0xff3b24);
  const cells = [];
  let peakIdx = 0;
  for (let dIdx = 0; dIdx < 7; dIdx++) {
    for (let hi = 0; hi < nH; hi++) {
      const hour = hMin + hi, val = grid[`${dIdx + 1}-${hour}`] || 0;
      const k = val / max;
      const c = k < 0.5 ? cold.clone().lerp(mid, k * 2) : mid.clone().lerp(hot, (k - 0.5) * 2);
      const i = cells.length;
      cells.push({ x: hi * GAP - ox, z: dIdx * GAP - oz, h: 0.06 + k * 4.2, val, day: DAYS[dIdx], hour, color: c, delay: hi * 0.05 + dIdx * 0.03 });
      mesh.setColorAt(i, c);
      if (val > cells[peakIdx].val) peakIdx = i;
    }
  }

  // floor
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(nH * GAP + 2, 7 * GAP + 2), new THREE.MeshStandardMaterial({ color: 0x14110f, roughness: 0.9 }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.01;
  scene.add(floor);
  for (let hi = 0; hi < nH; hi += 2) {
    const s = textSprite(hourLabel(hMin + hi));
    s.position.set(hi * GAP - ox, 0.05, oz + 1.0);
    scene.add(s);
  }
  DAYS.forEach((dn, i) => {
    const s = textSprite(dn);
    s.position.set(-ox - 1.1, 0.05, i * GAP - oz);
    scene.add(s);
  });

  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), pos = new THREE.Vector3();
  let grow = 0, growing = false, visible = false, w = 1, h = 1;
  function setMatrices(t) {
    cells.forEach((c, i) => {
      const g = Math.max(0, Math.min(1, (grow * 2.2 - c.delay) / 1));
      const e = 1 - Math.pow(1 - g, 4);
      let hh = c.h * e;
      if (i === peakIdx) hh *= 1 + Math.sin(t * 3) * 0.03 * e;
      sc.set(1, Math.max(hh, 0.001), 1);
      pos.set(c.x, 0, c.z);
      m4.compose(pos, q, sc);
      mesh.setMatrixAt(i, m4);
    });
    mesh.instanceMatrix.needsUpdate = true;
  }

  function resize() {
    w = container.clientWidth; h = container.clientHeight;
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  resize();
  addEventListener("resize", resize);

  // hover
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  let hover = -1, drag = 0;
  container.addEventListener("pointermove", (e) => {
    const r = container.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    drag = ndc.x;
    ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObject(mesh)[0];
    const idx = hit ? hit.instanceId : -1;
    if (idx !== hover) {
      if (hover >= 0) mesh.setColorAt(hover, cells[hover].color);
      if (idx >= 0) mesh.setColorAt(idx, new THREE.Color(0xfff1e0));
      mesh.instanceColor.needsUpdate = true;
      hover = idx;
    }
    if (idx >= 0) {
      const c = cells[idx];
      tip.innerHTML = `<b>${c.day} · ${hourLabel(c.hour)}</b> — ${c.val} orders`;
      tip.style.opacity = 1;
      tip.style.left = `${e.clientX - r.left + 14}px`;
      tip.style.top = `${e.clientY - r.top + 14}px`;
    } else tip.style.opacity = 0;
  });
  container.addEventListener("pointerleave", () => { tip.style.opacity = 0; drag = 0; });

  new IntersectionObserver(([en]) => {
    visible = en.isIntersecting;
    if (visible && !growing) growing = true;
  }, { threshold: 0.25 }).observe(container);

  const clock = new THREE.Clock();
  let az = 0;
  function frame() {
    requestAnimationFrame(frame);
    const dt = Math.min(clock.getDelta(), 0.05);
    if (!visible) return;
    const t = clock.elapsedTime;
    if (growing && grow < 1.6) grow += dt * 0.7;
    az += ((Math.sin(t * 0.15) * 0.35 + drag * 0.5) - az) * 0.04;
    const R = w < 600 ? 24 : 19;
    camera.position.set(Math.sin(az) * R, w < 600 ? 16 : 13, Math.cos(az) * R);
    camera.lookAt(0, 0.4, 0.6);
    setMatrices(t);
    renderer.render(scene, camera);
  }
  setMatrices(0);
  frame();

  const peak = cells[peakIdx];
  return { peak: { day: peak.day, hour: peak.hour, val: peak.val } };
}
