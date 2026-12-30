// Procedural food textures drawn on canvas (no image downloads).
import * as THREE from "three";

const fract = (x) => x - Math.floor(x);
const hash = (x, y, s) => fract(Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453);
const smooth = (t) => t * t * (3 - 2 * t);
function vnoise(x, y, s) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = smooth(x - xi), yf = smooth(y - yi);
  const a = hash(xi, yi, s), b = hash(xi + 1, yi, s), c = hash(xi, yi + 1, s), d = hash(xi + 1, yi + 1, s);
  return a + (b - a) * xf + (c - a) * yf + (a - b - c + d) * xf * yf;
}
export function fbm(x, y, oct = 5, s = 1) {
  let v = 0, a = 0.5, f = 1;
  for (let i = 0; i < oct; i++) { v += a * vnoise(x * f, y * f, s + i * 13); f *= 2.03; a *= 0.5; }
  return v / (1 - Math.pow(0.5, oct));
}
// small round specks on a jittered grid
function speck(u, v, grid, rad, prob, s) {
  const gx = u * grid, gy = v * grid, cx = Math.floor(gx), cy = Math.floor(gy);
  if (hash(cx, cy, s) > prob) return 0;
  const px = cx + 0.2 + 0.6 * hash(cx, cy, s + 1), py = cy + 0.2 + 0.6 * hash(cx, cy, s + 2);
  const d = Math.hypot(gx - px, gy - py);
  return d < rad ? 1 - d / rad : 0;
}
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const hex = (h) => [(h >> 16) & 255, (h >> 8) & 255, h & 255];

function paint(size, fn, srgb = true) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d"), img = g.createImageData(size, size), d = img.data;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const [r, gg, b] = fn(x / size, y / size), i = (y * size + x) * 4;
    d[i] = r; d[i + 1] = gg; d[i + 2] = b; d[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

export function dalTex() {
  const A = hex(0xc98a22), B = hex(0xecb446), seed = hex(0x2a1a0e), cumin = hex(0x8a6a3a), leaf = hex(0x3f7a2a);
  return paint(256, (u, v) => {
    let c = mix(A, B, fbm(u * 5, v * 5, 5, 3));
    c = mix(c, hex(0xf6d27a), Math.max(0, fbm(u * 14, v * 14, 3, 9) - 0.62) * 2.2); // ghee sheen
    if (speck(u, v, 46, 0.32, 0.35, 5)) c = seed;
    else if (speck(u, v, 30, 0.28, 0.25, 8)) c = cumin;
    if (fbm(u * 9, v * 9, 3, 21) > 0.72 && fbm(u * 2, v * 2, 2, 4) > 0.55) c = leaf;
    return c;
  });
}
export function curryTex() {
  const A = hex(0x9c2a12), B = hex(0xd45a26), cream = hex(0xf2dcb4);
  return paint(256, (u, v) => {
    const n = fbm(u * 5, v * 5, 5, 11);
    let c = mix(A, B, n);
    const sw = Math.sin((u * 0.8 + v) * 16 + fbm(u * 3, v * 3, 3, 2) * 9);
    if (sw > 0.9) c = mix(c, cream, (sw - 0.9) * 7);
    if (speck(u, v, 40, 0.3, 0.2, 14)) c = hex(0x5a2a10);
    return c;
  });
}
export function raitaTex() {
  const A = hex(0xe9e2d2), B = hex(0xf7f3ea);
  return paint(256, (u, v) => {
    let c = mix(A, B, fbm(u * 6, v * 6, 4, 31));
    if (speck(u, v, 34, 0.35, 0.3, 33)) c = hex(0x5f8f3a);
    const d = Math.hypot(u - 0.5, v - 0.5);
    if (d < 0.18 && fbm(u * 40, v * 40, 2, 7) > 0.55) c = mix(c, hex(0xb4381c), 0.85);
    return c;
  });
}
export function chutneyTex() {
  const A = hex(0x2f5a16), B = hex(0x5d8f2c);
  return paint(256, (u, v) => {
    let c = mix(A, B, fbm(u * 7, v * 7, 5, 41));
    if (speck(u, v, 60, 0.3, 0.4, 43)) c = hex(0xa7c46a);
    return c;
  });
}
export function dosaTex() {
  const A = hex(0xe6ad58), B = hex(0xb06420), crisp = hex(0x7a3a10), pale = hex(0xf2cd84);
  const col = paint(512, (u, v) => {
    const n = fbm(u * 6, v * 3, 5, 51), lace = fbm(u * 40, v * 22, 4, 53);
    let c = mix(A, B, Math.min(1, n * 1.1));
    if (lace > 0.6) c = mix(c, crisp, Math.min(1, (lace - 0.6) * 4));
    if (lace < 0.32) c = mix(c, pale, (0.32 - lace) * 3);
    return c;
  });
  const bump = paint(256, (u, v) => { const l = fbm(u * 40, v * 22, 4, 53) * 255; return [l, l, l]; }, false);
  return { col, bump };
}
export function puriTex() {
  const A = hex(0xd99a40), B = hex(0xedc27a), dark = hex(0x9a5a1e);
  const col = paint(256, (u, v) => {
    let c = mix(A, B, fbm(u * 5, v * 5, 5, 61));
    const s = speck(u, v, 14, 0.45, 0.6, 63);
    if (s) c = mix(c, s > 0.75 ? B : dark, 0.55);
    return c;
  });
  const bump = paint(128, (u, v) => { const s = speck(u, v, 14, 0.45, 0.6, 63) * 255; return [s, s, s]; }, false);
  return { col, bump };
}
export function ringRoughness() {
  const c = document.createElement("canvas");
  c.width = 4; c.height = 512;
  const g = c.getContext("2d");
  for (let y = 0; y < 512; y++) {
    const r = 40 + Math.round(hash(0, y, 5) * 55);
    g.fillStyle = `rgb(${r},${r},${r})`;
    g.fillRect(0, y, 4, 1);
  }
  return new THREE.CanvasTexture(c);
}
export function paperTex(lines, { w = 256, h = 360, accent = "#ff8a1f" } = {}) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const g = c.getContext("2d");
  g.fillStyle = "#f3efe6";
  g.fillRect(0, 0, w, h);
  for (let i = 0; i < 1800; i++) { g.fillStyle = `rgba(120,100,80,${Math.random() * 0.05})`; g.fillRect(Math.random() * w, Math.random() * h, 1, 1); }
  let y = 46;
  lines.forEach(([txt, size, color, bold]) => {
    g.font = `${bold ? 700 : 500} ${size}px "JetBrains Mono", monospace`;
    g.fillStyle = color === "accent" ? accent : color || "#2a2420";
    g.textAlign = "center";
    if (txt === "---") { g.strokeStyle = "#b9b0a2"; g.setLineDash([5, 5]); g.beginPath(); g.moveTo(24, y - 8); g.lineTo(w - 24, y - 8); g.stroke(); y += 18; return; }
    g.fillText(txt, w / 2, y);
    y += size + 14;
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
