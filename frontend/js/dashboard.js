import { api, $, $$, esc, inr, num, hourLabel, countUp, renderTable, toast, initReveals, ScrollTrigger, SNAPSHOT } from "./shell.js";

const C = { ink: "#f4ede4", muted: "#8c8378", line: "rgba(244,237,228,0.08)", saffron: "#ff8a1f", chilli: "#ff4d2e", mint: "#7bd389", turmeric: "#ffc247" };
Chart.defaults.color = C.muted;
Chart.defaults.font.family = "Satoshi, system-ui, sans-serif";
Chart.defaults.borderColor = C.line;
Chart.defaults.plugins.legend.labels.boxWidth = 10;
Chart.defaults.plugins.tooltip.backgroundColor = "rgba(19,17,15,.95)";
Chart.defaults.plugins.tooltip.borderColor = "rgba(244,237,228,.16)";
Chart.defaults.plugins.tooltip.borderWidth = 1;
Chart.defaults.plugins.tooltip.padding = 12;
const charts = {};
const chart = (id, cfg) => { charts[id]?.destroy(); charts[id] = new Chart($(id), cfg); };

function qs() {
  const p = new URLSearchParams();
  if ($("#fCanteen").value) p.set("canteen_id", $("#fCanteen").value);
  const days = $("#fRange .on").dataset.d;
  if (days) {
    // The local MySQL session uses IST (UTC+05:30). Today is day one of the range.
    const firstDay = new Date(Date.now() + 330 * 60_000 - (Number(days) - 1) * 86_400_000);
    if (SNAPSHOT) p.set("days", days);
    else p.set("from", firstDay.toISOString().slice(0, 10));
  }
  const s = p.toString();
  return s ? "?" + s : "";
}

async function loadAll() {
  const q = qs(), cq = $("#fCanteen").value ? `?canteen_id=${$("#fCanteen").value}` : "";
  const [sum, peaks, heat, top, stalls] = await Promise.all([
    api("/api/analytics/summary" + q), api("/api/analytics/peak-hours" + q), api("/api/analytics/heatmap" + cq),
    api("/api/analytics/top-items" + (cq ? cq + "&" : "?") + "limit=8"), api("/api/analytics/stall-performance" + cq),
  ]);

  countUp($("#kTotal"), sum.total_orders);
  countUp($("#kRev"), sum.total_revenue, { prefix: "₹" });
  countUp($("#kRating"), sum.avg_rating || 0, { decimals: 2, suffix: "★" });
  countUp($("#kWait"), sum.avg_wait_min || 0, { decimals: 1, suffix: "m" });

  // peak chart
  const ctx = $("#peakChart").getContext("2d");
  const grad = ctx.createLinearGradient(0, 0, 0, 300);
  grad.addColorStop(0, C.saffron);
  grad.addColorStop(1, "rgba(255,138,31,0.15)");
  const peak = peaks.reduce((a, b) => (b.total_orders > a.total_orders ? b : a), peaks[0] || {});
  $("#peakSub").innerHTML = peak.hour_of_day !== undefined ? `Peak at <b style="color:var(--saffron)">${hourLabel(peak.hour_of_day)}</b> with ${peak.total_orders} orders` : "No data for this filter";
  chart("#peakChart", {
    data: {
      labels: peaks.map((r) => hourLabel(r.hour_of_day)),
      datasets: [
        { type: "bar", label: "Orders", data: peaks.map((r) => r.total_orders), backgroundColor: peaks.map((r) => (r === peak ? C.chilli : grad)), borderRadius: 8, yAxisID: "y" },
        { type: "line", label: "Revenue (₹)", data: peaks.map((r) => r.total_revenue), borderColor: C.ink, borderWidth: 2, pointRadius: 0, tension: 0.4, yAxisID: "y2" },
      ],
    },
    options: { maintainAspectRatio: false, interaction: { mode: "index", intersect: false }, scales: { x: { grid: { display: false } }, y: { beginAtZero: true }, y2: { position: "right", grid: { display: false }, ticks: { callback: (v) => "₹" + v / 1000 + "k" } } } },
  });

  // heatmap
  const hours = [...new Set(heat.map((r) => r.hour_of_day))].sort((a, b) => a - b);
  const max = Math.max(1, ...heat.map((r) => r.order_count));
  const map = {};
  heat.forEach((r) => (map[`${r.day_num}-${r.hour_of_day}`] = r.order_count));
  const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  let html = `<div class="heat" style="grid-template-columns:44px repeat(${hours.length},minmax(26px,1fr));min-width:${hours.length * 34 + 50}px"><span></span>${hours.map((h) => `<span style="text-align:center">${h % 12 || 12}${h >= 12 ? "p" : "a"}</span>`).join("")}`;
  days.forEach((d, di) => {
    html += `<span style="align-self:center">${d}</span>`;
    hours.forEach((h) => {
      const v = map[`${di + 1}-${h}`] || 0, k = v / max;
      const bg = k === 0 ? "rgba(244,237,228,.03)" : `rgba(${255},${Math.round(160 - k * 100)},${Math.round(60 - k * 30)},${0.12 + k * 0.88})`;
      html += `<div class="heat-cell" style="background:${bg}" title="${d} ${hourLabel(h)}: ${v} orders"></div>`;
    });
  });
  $("#heat").innerHTML = html + "</div>";

  // top items
  const tmax = Math.max(1, ...top.map((t) => t.total_qty_sold));
  $("#topItems").innerHTML = top.map((t, i) => `<div class="bar-row"><span class="rank">${String(i + 1).padStart(2, "0")}</span>
    <div><div class="row" style="justify-content:space-between"><span>${esc(t.item_name)} <span class="muted" style="font-size:12px">· ${esc(t.stall_name)}</span></span></div><div class="bar-track"><div class="bar-fill" data-w="${t.total_qty_sold / tmax}"></div></div></div>
    <span class="muted" style="font-size:13px">${t.total_qty_sold} sold</span></div>`).join("") || `<div class="empty">No data</div>`;
  requestAnimationFrame(() => document.querySelectorAll(".bar-fill").forEach((b) => (b.style.transform = `scaleX(${b.dataset.w})`)));

  // stalls
  $("#stallTable").innerHTML = renderTable(stalls.map((s) => ({ Stall: s.stall_name, Orders: s.total_orders, Revenue: inr(s.total_revenue), Rating: s.avg_rating ?? "–", "Wait (min)": s.avg_wait_min ?? "–" })), null, { maxH: 380 });
}

async function loadStatic() {
  const [ins, loyalty] = await Promise.all([api("/api/insights"), api("/api/analytics/loyalty")]);
  const order = { Gold: 0, Silver: 1, Bronze: 2 };
  loyalty.sort((a, b) => order[a.loyalty_tier] - order[b.loyalty_tier]);
  chart("#loyaltyChart", {
    type: "doughnut",
    data: { labels: loyalty.map((l) => l.loyalty_tier), datasets: [{ data: loyalty.map((l) => l.customer_count), backgroundColor: [C.turmeric, "#cfc6bb", "#b3672c"], borderWidth: 0, hoverOffset: 8 }] },
    options: { maintainAspectRatio: false, cutout: "68%", plugins: { legend: { position: "bottom" }, tooltip: { callbacks: { label: (c) => ` ${c.raw} customers · ${inr(loyalty[c.dataIndex].tier_revenue)}` } } } },
  });
  chart("#waitChart", {
    type: "bar",
    data: { labels: ins.wait_vs_rating.map((w) => w.wait_bucket), datasets: [{ label: "Avg rating", data: ins.wait_vs_rating.map((w) => w.avg_rating), backgroundColor: [C.mint, C.turmeric, C.chilli], borderRadius: 8 }] },
    options: { maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { y: { min: 0, max: 5 }, x: { grid: { display: false } } } },
  });
  const cr = ins.cancellation_rate;
  countUp($("#cancelPct"), cr.cancellation_pct, { decimals: 1, suffix: "%" });
  $("#cancelMeta").textContent = `${num(cr.cancelled_orders)} of ${num(cr.total_orders)} orders were cancelled`;
  const rtot = ins.repeat_vs_new.reduce((a, b) => a + b.customers, 0) || 1;
  $("#repeat").innerHTML = ins.repeat_vs_new.map((r) => `<div><div class="row" style="justify-content:space-between;font-size:14px"><span>${esc(r.segment)}</span><b>${r.customers}</b></div><div class="bar-track"><div class="bar-fill" style="transform:scaleX(${r.customers / rtot})"></div></div></div>`).join("");
  $("#wow").innerHTML = renderTable(ins.wow_growth.map((w) => ({ "Week of": w.week_start, Orders: w.orders, Revenue: inr(w.revenue), "Prev week": w.prev_revenue == null ? "–" : inr(w.prev_revenue), Growth: w.wow_growth_pct == null ? "–" : (w.wow_growth_pct > 0 ? "▲ " : "▼ ") + Math.abs(w.wow_growth_pct) + "%" })));
  $("#topCust").innerHTML = renderTable(ins.top_customers.map((c) => ({ "#": c.spend_rank, Name: c.name, Dept: c.department, Orders: c.total_orders, Spend: inr(c.total_spend) })));

}

async function loadBestTime() {
  const allStalls = await api("/api/stalls");
  $("#btStall").innerHTML = allStalls.map((s) => `<option value="${s.stall_id}">${esc(s.name)} · ${esc(s.canteen_name)}</option>`).join("");
  $("#btStall").addEventListener("change", bestTime);
  bestTime();
}

async function bestTime() {
  try {
    const r = await api(`/api/analytics/best-time?stall_id=${$("#btStall").value}`);
    $("#btHour").textContent = hourLabel(r.best_hour);
    $("#btMeta").innerHTML = `${r.order_count} order${r.order_count === 1 ? "" : "s"} in that hour<br>~${r.avg_wait_min} min wait`;
    $("#btNote").textContent = `Go to ${r.stall_name} around ${hourLabel(r.best_hour)} for the shortest queue.`;
  } catch (e) { $("#btHour").textContent = "–"; $("#btMeta").textContent = e.message; }
}

async function init() {
  initReveals();
  const canteens = await api("/api/canteens");
  $("#fCanteen").innerHTML += canteens.map((c) => `<option value="${c.canteen_id}">${esc(c.name)}</option>`).join("");
  const reload = () => loadAll().catch((e) => toast("Filter failed", e.message, "err"));
  $("#fCanteen").addEventListener("change", reload);
  $("#fRange").addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    $$("#fRange button").forEach((x) => x.classList.toggle("on", x === b));
    reload();
  });
  let staticLoaded = false;
  $("#moreBtn").addEventListener("click", async () => {
    const more = $("#more"), open = more.hidden;
    more.hidden = !open;
    $("#moreBtn").setAttribute("aria-expanded", open);
    $("#moreBtn").innerHTML = open ? `Fewer insights <span class="arrow">↑</span>` : `More insights <span class="arrow">↓</span>`;
    if (open && !staticLoaded) { staticLoaded = true; await loadStatic(); }
    if (open) initReveals(more);
    ScrollTrigger.refresh();
  });
  await Promise.all([loadAll(), loadBestTime()]);
}
init().catch((e) => toast("Couldn't load dashboard", e.message, "err"));
