// CampusEats shared shell: nav, smooth scroll, reveals, cursor, transitions, API + SQL helpers.
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import Lenis from "lenis";
import { SNAPSHOT } from "./mode.js";
import { snapKey } from "./snapkey.js";
export { SNAPSHOT };

gsap.registerPlugin(ScrollTrigger);
export { gsap, ScrollTrigger };

export const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
export const finePointer = matchMedia("(pointer: fine)").matches;
if (reducedMotion) document.documentElement.classList.add("no-motion");

const NAV = [
  ["index.html", "Home"],
  ["order.html", "Order"],
  ["dashboard.html", "Dashboard"],
  ["lab.html", "Viva"],
  ["schema.html", "Schema"],
];

/* ---------- helpers ---------- */
const READ_ONLY = "This is the read-only online demo. Run CampusEats locally to change data.";
const SNAP_POST = ["/api/lab/query", "/api/lab/tx-demo", "/api/lab/constraint-demo/"];
async function snapApi(path, opts) {
  const method = (opts.method || "GET").toUpperCase();
  if (method !== "GET" && !SNAP_POST.some((p) => path.startsWith(p))) throw new Error(READ_ONLY);
  const res = await fetch(`snapshot/${snapKey(path, opts.body)}.json`);
  if (res.ok) return res.json();
  if (/\/timeline$/.test(path)) return [];
  if (path === "/api/lab/query") throw new Error("The online demo only has the built-in queries saved. Run CampusEats locally to try your own SQL.");
  throw new Error("Not in the online snapshot.");
}

export async function api(path, opts = {}) {
  if (SNAPSHOT) return snapApi(path, opts);
  const init = { ...opts, headers: { "Content-Type": "application/json", ...(opts.headers || {}) } };
  if (init.body && typeof init.body !== "string") init.body = JSON.stringify(init.body);
  const res = await fetch(path, init);
  let data = null;
  try { data = await res.json(); } catch { /* non-json */ }
  if (!res.ok) throw new Error((data && data.error) || `Request failed (${res.status})`);
  return data;
}

export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const inr = (n, d = 0) => "₹" + Number(n || 0).toLocaleString("en-IN", { maximumFractionDigits: d, minimumFractionDigits: d });
export const num = (n, d = 0) => Number(n || 0).toLocaleString("en-IN", { maximumFractionDigits: d, minimumFractionDigits: d });
export const hourLabel = (h) => { h = Number(h); const s = h >= 12 ? "PM" : "AM"; const x = h % 12 || 12; return `${x} ${s}`; };
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];

export function toast(title, msg = "", kind = "") {
  const box = $(".toasts");
  const el = document.createElement("div");
  el.className = `toast ${kind}`;
  el.innerHTML = `<b>${esc(title)}</b>${esc(msg)}`;
  box.appendChild(el);
  setTimeout(() => { el.style.transition = "opacity .4s, transform .4s"; el.style.opacity = "0"; el.style.transform = "translateY(10px)"; }, 4200);
  setTimeout(() => el.remove(), 4700);
}

const KW = "SELECT|FROM|WHERE|AND|OR|NOT|IN|IS|NULL|AS|ON|JOIN|INNER|LEFT|RIGHT|OUTER|GROUP|BY|ORDER|HAVING|LIMIT|DESC|ASC|WITH|UNION|ALL|DISTINCT|CASE|WHEN|THEN|ELSE|END|EXISTS|OVER|PARTITION|INSERT|INTO|VALUES|UPDATE|SET|DELETE|CREATE|OR REPLACE|VIEW|TRIGGER|PROCEDURE|FUNCTION|BEFORE|AFTER|FOR|EACH|ROW|BEGIN|DECLARE|IF|ELSEIF|START|TRANSACTION|COMMIT|ROLLBACK|SIGNAL|SQLSTATE|CALL|EXPLAIN|INDEX|GRANT|REVOKE|TO|PRIMARY|KEY|FOREIGN|REFERENCES|TABLE|CHECK|UNIQUE|DEFAULT|GENERATED|ALWAYS|STORED|RETURN|RETURNS|EXIT|HANDLER|SQLEXCEPTION|RESIGNAL|INTERVAL|USE|IGNORE|INT|DECIMAL|VARCHAR|ENUM|TINYINT|JSON|IN|OUT|NEW|OLD|FOR UPDATE";
const SQL_RE = new RegExp(`(--[^\\n]*)|('(?:[^'\\\\]|\\\\.)*')|\\b(${KW})\\b|\\b([A-Z_]+)(?=\\()|\\b(\\d+(?:\\.\\d+)?)\\b`, "gi");
export function highlightSQL(sql) {
  const src = String(sql).replace(/^\n+|\s+$/g, "");
  let out = "", last = 0, m;
  SQL_RE.lastIndex = 0;
  while ((m = SQL_RE.exec(src))) {
    out += esc(src.slice(last, m.index));
    const t = esc(m[0]);
    out += m[1] ? `<span class="cm">${t}</span>` : m[2] ? `<span class="str">${t}</span>` : m[3] ? `<span class="kw">${t}</span>` : m[4] ? `<span class="fn">${t}</span>` : `<span class="nm">${t}</span>`;
    last = m.index + m[0].length;
  }
  return out + esc(src.slice(last));
}
export function sqlBlock(sql) { return `<pre class="sql">${highlightSQL(sql)}</pre>`; }
export function sqlPanel(sql) { return `<div class="sql-panel"><div>${sqlBlock(sql)}</div></div>`; }
export const sqlBtn = `<button class="sql-toggle" type="button" aria-expanded="false">&lt;/&gt; SQL</button>`;

export function renderTable(rows, cols, opts = {}) {
  if (!rows || !rows.length) return `<div class="empty">${esc(opts.empty || "No rows returned.")}</div>`;
  cols = cols || Object.keys(rows[0]);
  const isNum = (v) => typeof v === "number";
  const head = cols.map((c) => `<th>${esc(c)}</th>`).join("");
  const body = rows.map((r) => `<tr>${cols.map((c) => `<td class="${isNum(r[c]) ? "num" : ""}">${r[c] === null ? '<span class="muted">NULL</span>' : esc(r[c])}</td>`).join("")}</tr>`).join("");
  return `<div class="table-wrap" style="${opts.maxH ? `max-height:${opts.maxH}px` : ""}"><table class="t"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
}

export function countUp(el, to, { decimals = 0, prefix = "", suffix = "", duration = 1.6 } = {}) {
  if (!el) return;
  const fmt = (v) => prefix + Number(v).toLocaleString("en-IN", { maximumFractionDigits: decimals, minimumFractionDigits: decimals }) + suffix;
  if (reducedMotion) { el.textContent = fmt(to); return; }
  const o = { v: 0 };
  gsap.to(o, { v: to, duration, ease: "power3.out", onUpdate: () => (el.textContent = fmt(o.v)) });
}

export function openLayer(el) { $(".overlay").classList.add("open"); el.classList.add("open"); }
export function closeLayers() { $$(".overlay, .modal, .drawer").forEach((e) => e.classList.remove("open")); }

/* ---------- reveal / split ---------- */
function splitWords(el) {
  const walk = (node) => {
    [...node.childNodes].forEach((n) => {
      if (n.nodeType === 3) {
        const frag = document.createDocumentFragment();
        n.textContent.split(/(\s+)/).forEach((w) => {
          if (!w) return;
          if (/^\s+$/.test(w)) { frag.appendChild(document.createTextNode(" ")); return; }
          const outer = document.createElement("span");
          outer.style.cssText = "display:inline-block;overflow:hidden;vertical-align:top;padding-bottom:.1em;margin-bottom:-.1em";
          const inner = document.createElement("span");
          inner.className = "w";
          inner.style.display = "inline-block";
          inner.textContent = w;
          outer.appendChild(inner);
          frag.appendChild(outer);
        });
        n.replaceWith(frag);
      } else if (n.nodeType === 1 && n.tagName !== "BR") walk(n);
    });
  };
  walk(el);
  return $$(".w", el);
}

export function initReveals(root = document) {
  if (reducedMotion) return;
  $$("[data-split]", root).forEach((el) => {
    if (el.dataset.splitDone) return;
    el.dataset.splitDone = 1;
    const words = splitWords(el);
    gsap.set(words, { yPercent: 110 });
    const delay = Number(el.dataset.delay || 0);
    ScrollTrigger.create({
      trigger: el, start: "top 88%", once: true,
      onEnter: () => gsap.to(words, { yPercent: 0, duration: 1.1, ease: "expo.out", stagger: 0.045, delay }),
    });
  });
  const items = $$("[data-reveal]", root).filter((e) => !e.dataset.revealDone);
  items.forEach((e) => (e.dataset.revealDone = 1));
  ScrollTrigger.batch(items, {
    start: "top 92%", once: true,
    onEnter: (b) => gsap.to(b, { opacity: 1, y: 0, duration: 1, ease: "expo.out", stagger: 0.07 }),
  });
}

/* ---------- shell ---------- */
function buildShell() {
  const page = location.pathname.split("/").pop() || "index.html";
  const links = NAV.map(([h, l]) => `<a href="${h}" class="${h === page ? "active" : ""}">${l}</a>`).join("");
  const nav = document.createElement("header");
  nav.className = "nav";
  nav.innerHTML = `
    <a href="index.html" class="brand" aria-label="CampusEats home"><span class="brand-dot"></span>CampusEats</a>
    <nav class="nav-links" aria-label="Main">${links}</nav>
    <div class="db-chip" title="Live connection to MySQL"><i></i><span>Connecting</span></div>
    <button class="menu-btn" aria-expanded="false" aria-controls="mobile-menu">Menu</button>`;
  const mm = document.createElement("div");
  mm.className = "mobile-menu";
  mm.id = "mobile-menu";
  mm.innerHTML = links;
  document.body.prepend(nav, mm);
  document.body.insertAdjacentHTML("beforeend", `<div class="grain" aria-hidden="true"></div><div class="toasts" role="status" aria-live="polite"></div><div class="overlay"></div><div class="curtain"></div>`);

  const btn = $(".menu-btn");
  btn.addEventListener("click", () => {
    const open = mm.classList.toggle("open");
    btn.textContent = open ? "Close" : "Menu";
    btn.setAttribute("aria-expanded", open);
  });
  $(".overlay").addEventListener("click", closeLayers);
  addEventListener("keydown", (e) => e.key === "Escape" && closeLayers());

  // DB status
  const t0 = performance.now();
  if (SNAPSHOT) {
    $(".db-chip").classList.add("ok");
    $(".db-chip span").textContent = "Snapshot";
    $(".db-chip").title = "Read-only online demo: data saved from MySQL. Run locally for the live database.";
  } else fetch("/api/canteens").then((r) => {
    if (!r.ok) throw 0;
    $(".db-chip").classList.add("ok");
    $(".db-chip span").textContent = "MySQL live";
    $(".db-chip").title = `Connected to MySQL · ${Math.round(performance.now() - t0)} ms`;
  }).catch(() => { $(".db-chip").classList.add("bad"); $(".db-chip span").textContent = "MySQL offline"; });

  // SQL toggles (delegated)
  document.addEventListener("click", (e) => {
    const b = e.target.closest(".sql-toggle");
    if (!b) return;
    const scope = b.closest(".card, [data-sql-scope]") || document;
    const p = scope.querySelector(".sql-panel");
    if (!p) return;
    const open = p.classList.toggle("open");
    b.classList.toggle("on", open);
    b.setAttribute("aria-expanded", open);
    setTimeout(() => ScrollTrigger.refresh(), 500);
  });
  $$("pre.sql[data-raw]").forEach((p) => (p.innerHTML = highlightSQL(p.textContent)));
}

function initMotion() {
  if (reducedMotion) return;
  const lenis = new Lenis({ lerp: 0.1, smoothWheel: true, prevent: (n) => !!n.closest?.(".drawer, .modal, .table-wrap, pre.sql, .mobile-menu, textarea") });
  window.__lenis = lenis;
  lenis.on("scroll", ScrollTrigger.update);
  gsap.ticker.add((t) => lenis.raf(t * 1000));
  gsap.ticker.lagSmoothing(0);

  // curtain out on arrival
  const c = $(".curtain");
  if (sessionStorage.getItem("ce_curtain")) {
    sessionStorage.removeItem("ce_curtain");
    c.classList.add("out");
  }
  document.addEventListener("click", (e) => {
    const a = e.target.closest("a[href]");
    if (!a || a.target || e.metaKey || e.ctrlKey || e.shiftKey) return;
    const href = a.getAttribute("href");
    if (!href || href.startsWith("#") || href.startsWith("http") || href.startsWith("/api") || a.hasAttribute("download")) return;
    e.preventDefault();
    c.classList.remove("out");
    c.classList.add("in");
    sessionStorage.setItem("ce_curtain", "1");
    setTimeout(() => (location.href = href), 480);
  });
  addEventListener("pageshow", (e) => { if (e.persisted) c.classList.remove("in", "out"); });

  if (finePointer) {
    const dot = document.createElement("div"), ring = document.createElement("div");
    dot.className = "cursor"; ring.className = "cursor-ring";
    document.body.append(dot, ring);
    const xd = gsap.quickTo(dot, "x", { duration: 0.1 }), yd = gsap.quickTo(dot, "y", { duration: 0.1 });
    const xr = gsap.quickTo(ring, "x", { duration: 0.45, ease: "power3" }), yr = gsap.quickTo(ring, "y", { duration: 0.45, ease: "power3" });
    addEventListener("pointermove", (e) => { xd(e.clientX); yd(e.clientY); xr(e.clientX); yr(e.clientY); });
    document.addEventListener("pointerover", (e) => ring.classList.toggle("hover", !!e.target.closest("a, button, .stall-card, .dish, tr.click, .concept, .er-card, select, input")));

    document.addEventListener("pointermove", (e) => {
      const card = e.target.closest(".card");
      if (card) { const r = card.getBoundingClientRect(); card.style.setProperty("--mx", `${e.clientX - r.left}px`); card.style.setProperty("--my", `${e.clientY - r.top}px`); }
      const m = e.target.closest(".btn-primary, [data-magnetic]");
      if (m) { const r = m.getBoundingClientRect(); gsap.to(m, { x: (e.clientX - r.left - r.width / 2) * 0.25, y: (e.clientY - r.top - r.height / 2) * 0.35, duration: 0.4, ease: "power3.out" }); }
    });
    document.addEventListener("pointerout", (e) => {
      const m = e.target.closest(".btn-primary, [data-magnetic]");
      if (m && !m.contains(e.relatedTarget)) gsap.to(m, { x: 0, y: 0, duration: 0.7, ease: "elastic.out(1, .4)" });
    });
  }
}

buildShell();
initMotion();
requestAnimationFrame(() => initReveals());
