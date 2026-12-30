if ("scrollRestoration" in history) history.scrollRestoration = "manual";
scrollTo(0, 0);
import { api, $, $$, hourLabel, countUp, ScrollTrigger, reducedMotion } from "./shell.js";

const webgl = (() => { try { const c = document.createElement("canvas"); return !!(c.getContext("webgl2") || c.getContext("webgl")); } catch { return false; } })();

// ---- hero 3D ----
let hero = null;
const labelText = [
  "<b>Orders</b> · 1 row per plate",
  "<b>OrderItem</b> · 1 row per katori",
  "<b>MenuItem</b> · name + current price",
  "<b>Payment</b> · 1:1 with Orders",
  "<b>Review</b> · rating 1–5",
];
if (webgl && !reducedMotion) {
  const labels = labelText.map((t) => {
    const d = document.createElement("div");
    d.className = "label3d";
    d.innerHTML = t;
    document.body.appendChild(d);
    return d;
  });
  import("./three/hero.js").then(({ createHero }) => {
    hero = createHero($("#scene"), { labels });
  }).catch((e) => console.warn("3D hero unavailable", e));
} else {
  $("#scene").style.display = "none";
}

// ---- explode steps ----
const steps = $$(".explode-step"), rail = $$(".progress-rail i");
ScrollTrigger.create({
  trigger: "#explode", start: "top top", end: "bottom bottom",
  onUpdate: (st) => {
    const p = st.progress;
    hero && hero.setExplode(p);
    const idx = Math.min(3, Math.floor(p * 4));
    steps.forEach((s, i) => s.classList.toggle("on", i === idx));
    rail.forEach((r, i) => r.classList.toggle("on", i <= idx));
  },
  onLeaveBack: () => hero && hero.setExplode(0),
});
ScrollTrigger.create({
  trigger: "#explode", start: "top top", end: "bottom top",
  onLeave: () => hero && hero.setRunning(false),
  onEnterBack: () => hero && hero.setRunning(true),
});

// ---- data ----
async function load() {
  const [peaks, heat] = await Promise.all([api("/api/analytics/peak-hours"), api("/api/analytics/heatmap")]);
  const total = peaks.reduce((s, r) => s + r.total_orders, 0);
  const peak = peaks.reduce((a, b) => (b.total_orders > a.total_orders ? b : a), peaks[0]);
  const lunch = peaks.filter((r) => r.hour_of_day === 12 || r.hour_of_day === 13).reduce((s, r) => s + r.total_orders, 0);
  $("#peakName").textContent = hourLabel(peak.hour_of_day);
  const shareEl = $("#lunchShare");
  ScrollTrigger.create({ trigger: shareEl, start: "top 90%", once: true, onEnter: () => countUp(shareEl, Math.round((lunch / total) * 100), { suffix: "%" }) });

  if (webgl) {
    const { createBarCity } = await import("./three/barcity.js");
    createBarCity($("#rushCanvas"), $("#rushTip"), heat);
  } else {
    $("#rushCanvas").innerHTML = `<div class="empty" style="padding-top:40%">3D needs WebGL. The dashboard heatmap shows the same data.</div>`;
  }
  ScrollTrigger.refresh();
}
load().catch((e) => console.error(e));
