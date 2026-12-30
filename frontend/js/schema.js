import { api, $, $$, esc, renderTable, toast, initReveals } from "./shell.js";

const POS = {
  Canteen: [30, 40], Stall: [290, 40], Category: [290, 300], MenuItem: [550, 40], price_history: [550, 380],
  OrderItem: [810, 60], Favourite: [550, 620], Orders: [1070, 40], Customer: [810, 400], Payment: [1330, 40],
  Review: [1330, 270], audit_log: [1330, 470], WalletTransaction: [1330, 700], CouponRedemption: [1070, 700], Coupon: [810, 760],
};
const AUDIT = new Set(["audit_log", "price_history"]);
const W = 210;
let scale = 1, tx = 0, ty = 0, fks = [], cards = {};

function applyT() { $("#stage").style.transform = `translate(${tx}px,${ty}px) scale(${scale})`; }
function fit() {
  const er = $("#er"), w = er.clientWidth, h = er.clientHeight;
  const maxX = Math.max(...Object.values(cards).map((c) => c.x + W)) + 30;
  const maxY = Math.max(...Object.values(cards).map((c) => c.y + c.el.offsetHeight)) + 30;
  scale = Math.min(w / maxX, h / maxY, 1);
  tx = (w - maxX * scale) / 2; ty = (h - maxY * scale) / 2 + 10;
  applyT();
}

function anchor(c, other) {
  const h = c.el.offsetHeight, cy = c.y + Math.min(h / 2, 60);
  const right = other.x > c.x;
  return { x: right ? c.x + W : c.x, y: cy, dir: right ? 1 : -1 };
}

function drawEdges() {
  const svg = $("#edges");
  svg.innerHTML = fks.map((f, i) => {
    const a = cards[f.child], b = cards[f.parent];
    if (!a || !b) return "";
    const p1 = anchor(a, b), p2 = anchor(b, a);
    const dx = Math.max(60, Math.abs(p2.x - p1.x) / 2);
    const d = `M${p1.x},${p1.y} C${p1.x + dx * p1.dir},${p1.y} ${p2.x + dx * p2.dir},${p2.y} ${p2.x},${p2.y}`;
    return `<path class="er-edge" data-i="${i}" data-a="${f.child}" data-b="${f.parent}" d="${d}"/>
      <text class="er-card-label" data-i="${i}" x="${p1.x + 8 * p1.dir - (p1.dir < 0 ? 10 : 0)}" y="${p1.y - 6}">${f.one ? "1" : "N"}</text>
      <text class="er-card-label" data-i="${i}" x="${p2.x + 8 * p2.dir - (p2.dir < 0 ? 8 : 0)}" y="${p2.y - 6}">1</text>`;
  }).join("");
}

function highlight(name) {
  const linked = new Set([name]);
  fks.forEach((f) => { if (f.child === name || f.parent === name) { linked.add(f.child); linked.add(f.parent); } });
  $$(".er-card").forEach((c) => { c.classList.toggle("hl", c.dataset.t === name); c.classList.toggle("dim", !!name && !linked.has(c.dataset.t)); });
  $$(".er-edge").forEach((p) => { const on = name && (p.dataset.a === name || p.dataset.b === name); p.classList.toggle("hl", !!on); p.classList.toggle("dim", !!name && !on); });
  $$("#edges text").forEach((t) => { const p = $(`.er-edge[data-i="${t.dataset.i}"]`); t.classList.toggle("hl", p.classList.contains("hl")); });
}

async function sample(t) {
  $("#sampleTitle").textContent = t;
  $("#sampleSub").innerHTML = `<code>SELECT * FROM ${esc(t)} LIMIT 10</code>`;
  try { $("#sample").innerHTML = renderTable(await api(`/api/schema/sample/${encodeURIComponent(t)}`), null, { maxH: 360 }); }
  catch (e) { $("#sample").innerHTML = `<div class="empty">${esc(e.message)}</div>`; }
  window.__lenis ? window.__lenis.scrollTo("#sampleCard", { offset: -100 }) : $("#sampleCard").scrollIntoView({ behavior: "smooth" });
}

function build(ov) {
  const byT = {};
  ov.columns.forEach((c) => (byT[c.table_name] ||= []).push(c));
  const fkCols = new Set(fks.map((f) => `${f.child}.${f.col}`));
  const stage = $("#stage");
  let extra = 0;
  ov.tables.forEach((t) => {
    const name = t.table_name, cols = byT[name] || [];
    const [x, y] = POS[name] || [30 + (extra % 6) * 260, 1000 + Math.floor(extra++ / 6) * 300];
    const el = document.createElement("div");
    el.className = "er-card" + (AUDIT.has(name) ? " audit" : "");
    el.dataset.t = name;
    el.tabIndex = 0;
    el.innerHTML = `<header>${esc(name)}<small>${t.approx_rows ?? 0} rows</small></header><ul>${cols.map((c) => {
      const keys = [];
      if (c.column_key === "PRI") keys.push('<span class="k pk">PK</span>');
      if (fkCols.has(`${name}.${c.column_name}`)) keys.push('<span class="k fk">FK</span>');
      if (c.column_key === "UNI") keys.push('<span class="k uq">UQ</span>');
      return `<li><span>${keys.join("")}${esc(c.column_name)}</span><em>${esc(c.column_type.replace(/\(.*\)/, ""))}</em></li>`;
    }).join("")}</ul>`;
    el.style.left = x + "px";
    el.style.top = y + "px";
    stage.appendChild(el);
    cards[name] = { el, x, y };

    el.addEventListener("pointerenter", () => highlight(name));
    el.addEventListener("pointerleave", () => highlight(null));
    el.addEventListener("focus", () => highlight(name));
    el.addEventListener("keydown", (e) => e.key === "Enter" && sample(name));
    let start = null, moved = false;
    el.addEventListener("pointerdown", (e) => { e.stopPropagation(); start = { px: e.clientX, py: e.clientY, x: cards[name].x, y: cards[name].y }; moved = false; el.setPointerCapture(e.pointerId); });
    el.addEventListener("pointermove", (e) => {
      if (!start) return;
      const dx = (e.clientX - start.px) / scale, dy = (e.clientY - start.py) / scale;
      if (Math.abs(dx) + Math.abs(dy) > 4) moved = true;
      cards[name].x = start.x + dx; cards[name].y = start.y + dy;
      el.style.left = cards[name].x + "px"; el.style.top = cards[name].y + "px";
      drawEdges(); highlight(name);
    });
    el.addEventListener("pointerup", () => { if (start && !moved) sample(name); start = null; });
  });
  // one-to-one: FK column is also UNIQUE (Payment, Review)
  fks.forEach((f) => { const c = (byT[f.child] || []).find((x) => x.column_name === f.col); f.one = c && c.column_key === "UNI"; });
  drawEdges();
  fit();
  document.fonts.ready.then(() => { drawEdges(); fit(); });
}

function panZoom() {
  const er = $("#er");
  let p = null;
  er.addEventListener("pointerdown", (e) => { p = { x: e.clientX - tx, y: e.clientY - ty }; er.classList.add("drag"); });
  addEventListener("pointermove", (e) => { if (!p) return; tx = e.clientX - p.x; ty = e.clientY - p.y; applyT(); });
  addEventListener("pointerup", () => { p = null; er.classList.remove("drag"); });
  const zoom = (k) => { const w = er.clientWidth / 2, h = er.clientHeight / 2; tx = w - (w - tx) * k; ty = h - (h - ty) * k; scale *= k; applyT(); };
  $("#zIn").addEventListener("click", (e) => { e.stopPropagation(); zoom(1.2); });
  $("#zOut").addEventListener("click", (e) => { e.stopPropagation(); zoom(1 / 1.2); });
  $("#zFit").addEventListener("click", (e) => { e.stopPropagation(); fit(); });
  $$(".er-tools button").forEach((b) => b.addEventListener("pointerdown", (e) => e.stopPropagation()));
  er.addEventListener("wheel", (e) => { if (!e.ctrlKey) return; e.preventDefault(); zoom(e.deltaY < 0 ? 1.1 : 1 / 1.1); }, { passive: false });
  addEventListener("resize", fit);
}

async function init() {
  initReveals();
  const [ov, fk] = await Promise.all([
    api("/api/schema/overview"),
    api("/api/lab/query", { method: "POST", body: { sql: "SELECT TABLE_NAME AS child, COLUMN_NAME AS col, REFERENCED_TABLE_NAME AS parent FROM information_schema.KEY_COLUMN_USAGE WHERE TABLE_SCHEMA = DATABASE() AND REFERENCED_TABLE_NAME IS NOT NULL" } }),
  ]);
  fks = fk.rows;
  $("#statLine").innerHTML = [[ov.tables.length, "tables"], [fks.length, "foreign keys"], [ov.views.length, "views"], [ov.triggers.length, "triggers"], [ov.procedures.length, "procedures & functions"]]
    .map(([n, l]) => `<b>${n}</b> ${l}`).join(" · ");
  build(ov);
  panZoom();
}
init().catch((e) => toast("Couldn't load schema", e.message, "err"));
