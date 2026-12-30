import { api, $, $$, esc, inr, toast, openLayer, closeLayers, renderTable, initReveals, SNAPSHOT } from "./shell.js";
const FAIL = SNAPSHOT ? "Read-only demo" : "Failed";

const LANES = [["placed", "New", "preparing", "Start cooking"], ["preparing", "Cooking", "ready", "Mark ready"], ["ready", "Ready", "completed", "Handed over"]];
const NEXT = { placed: "preparing", preparing: "ready", ready: "completed" };
let orders = [];

/* ---------- tabs ---------- */
function showTab(name) {
  if (!$(`[data-pane="${name}"]`)) name = "tickets";
  $$("#tabs button").forEach((b) => b.classList.toggle("on", b.dataset.tab === name));
  $$("[data-pane]").forEach((p) => (p.hidden = p.dataset.pane !== name));
  history.replaceState(null, "", "#" + name);
  if (name === "history") loadHistory();
}
$("#tabs").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) showTab(b.dataset.tab); });

/* ---------- tickets + menu (one stall) ---------- */
async function loadStall() {
  const id = +$("#stallSel").value;
  const [con, queue] = await Promise.all([api(`/api/stall-console/${id}`), api("/api/queue")]);
  const q = queue.find((x) => x.stall_id === id) || {};
  $("#queueLine").innerHTML = `<span class="status s-${(q.rush_level || "Low").toLowerCase()}">${esc(q.rush_level || "Low")} rush</span> &nbsp;~${q.estimated_wait_min ?? 5} min wait · from <code>v_current_queue</code> + <code>get_estimated_wait()</code>`;

  $("#kanban").innerHTML = LANES.map(([st, label, next, action]) => {
    const t = con.orders.filter((o) => o.status === st);
    return `<div class="lane"><div class="lane-head"><span class="status s-${st}">${label}</span><span class="muted">${t.length}</span></div>
      ${t.map((o) => `<div class="ticket"><div class="ticket-top"><b>#${o.order_id}</b><span>${inr(o.net_amount ?? o.total_amount)}</span></div>
        <div class="muted" style="font-size:13px">${esc(o.customer_name)} · ${esc(o.order_time.slice(11))}</div>
        <button class="btn btn-ghost btn-sm" style="margin-top:10px;width:100%" data-id="${o.order_id}" data-to="${next}">${action} →</button></div>`).join("") || `<div class="empty">Empty</div>`}</div>`;
  }).join("");
  $$("#kanban [data-to]").forEach((b) => b.addEventListener("click", () => move(+b.dataset.id, b.dataset.to, b)));

  $("#menuTable").innerHTML = `<div class="table-wrap"><table class="t"><thead><tr><th>Item</th><th>On menu</th><th class="num">Stock</th><th>Price (₹)</th></tr></thead><tbody>
    ${con.menu.map((m) => `<tr><td>${esc(m.name)}</td>
      <td><label class="switch"><input type="checkbox" data-av="${m.item_id}" ${m.is_available ? "checked" : ""} aria-label="Available: ${esc(m.name)}"><span></span></label></td>
      <td class="num">${m.stock_qty <= m.low_stock_threshold ? `<span class="status s-high">${m.stock_qty} low</span>` : m.stock_qty}</td>
      <td><div class="row"><input class="input" type="number" min="1" value="${m.price}" data-price="${m.item_id}" style="width:90px" aria-label="Price: ${esc(m.name)}"><button class="btn btn-ghost btn-sm" data-save="${m.item_id}">Save</button></div></td></tr>`).join("")}
  </tbody></table></div>`;
  $$("[data-av]").forEach((c) => c.addEventListener("change", async () => {
    try {
      await api(`/api/menu/${c.dataset.av}/availability`, { method: "PATCH", body: { is_available: c.checked } });
      toast(c.checked ? "Back on the menu" : "Switched off", c.checked ? "" : "Now try ordering it: the database will reject it.", "ok");
    } catch (e) { toast(FAIL, e.message, "err"); c.checked = !c.checked; }
  }));
  $$("[data-save]").forEach((b) => b.addEventListener("click", async () => {
    const id = b.dataset.save, price = Number($(`[data-price="${id}"]`).value);
    try {
      await api(`/api/menu/${id}/price`, { method: "PATCH", body: { price } });
      toast(`Price → ${inr(price)}`, "trg_menuitem_price_audit wrote a row to price_history.", "ok");
    } catch (e) { toast(FAIL, e.message, "err"); }
  }));
}

async function move(id, to, btn) {
  if (btn) btn.disabled = true;
  try {
    await api(`/api/orders/${id}/status`, { method: "PATCH", body: { status: to } });
    toast(`#${id} → ${to}`, "The audit trigger logged this change.", "ok");
    await loadStall();
    if (!$('[data-pane="history"]').hidden) await loadHistory();
    if ($("#drawer").classList.contains("open")) openOrder(id);
  } catch (e) { toast(FAIL, e.message, "err"); if (btn) btn.disabled = false; }
}

/* ---------- history ---------- */
async function loadHistory() {
  const s = $("#statusSeg .on").dataset.s;
  const [o, audit] = await Promise.all([api("/api/orders" + (s ? `?status=${s}` : "")), api("/api/audit-log")]);
  orders = o;
  $("#ordersTable").innerHTML = o.length ? `<div class="table-wrap"><table class="t"><thead><tr><th>#</th><th>Time</th><th>Customer</th><th>Stall</th><th>Status</th><th class="num">Total</th></tr></thead><tbody>
    ${o.map((r) => `<tr class="click" data-id="${r.order_id}" tabindex="0"><td><b>${r.order_id}</b></td><td>${esc(r.order_time)}</td><td>${esc(r.customer_name)}</td><td>${esc(r.stall_name)}</td><td><span class="status s-${r.order_status}">${r.order_status}</span></td><td class="num">${inr(r.net_amount ?? r.total_amount)}</td></tr>`).join("")}
  </tbody></table></div>` : `<div class="empty">No orders.</div>`;
  $$("#ordersTable tr.click").forEach((tr) => {
    tr.addEventListener("click", () => openOrder(+tr.dataset.id));
    tr.addEventListener("keydown", (e) => e.key === "Enter" && openOrder(+tr.dataset.id));
  });
  $("#audit").innerHTML = renderTable(audit.map((a) => ({ order: a.order_id, from: a.old_status, to: a.new_status, at: a.logged_at })), null, { maxH: 300, empty: "No status changes yet. Move a ticket to create one." });
}
$("#statusSeg").addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  $$("#statusSeg button").forEach((x) => x.classList.toggle("on", x === b));
  loadHistory();
});

async function openOrder(id) {
  let r = orders.find((x) => x.order_id === id);
  if (!r) { const all = await api("/api/orders"); r = all.find((x) => x.order_id === id); if (!r) return; }
  $("#dId").textContent = id;
  $("#dInfo").innerHTML = [["Status", `<span class="status s-${r.order_status}">${r.order_status}</span>`], ["Customer", esc(r.customer_name)], ["Stall", esc(r.stall_name)], ["Placed", esc(r.order_time)], ["Payment", esc(r.payment_method || "–")], ["Total", `<b>${inr(r.net_amount ?? r.total_amount)}</b>`]]
    .map(([k, v]) => `<div class="row" style="justify-content:space-between;border-bottom:1px solid var(--line);padding-bottom:10px"><span class="muted">${k}</span><span>${v}</span></div>`).join("");
  const nx = NEXT[r.order_status];
  $("#dActions").innerHTML = (nx ? `<button class="btn btn-primary btn-sm" data-to="${nx}">Mark ${nx} →</button>` : "") + (["placed", "preparing"].includes(r.order_status) ? `<button class="btn btn-danger btn-sm" data-cancel>Cancel</button>` : "");
  $$("#dActions [data-to]").forEach((b) => b.addEventListener("click", () => move(id, b.dataset.to, b)));
  $$("#dActions [data-cancel]").forEach((b) => b.addEventListener("click", async () => {
    try { await api(`/api/orders/${id}/cancel`, { method: "POST" }); toast(`#${id} cancelled`, "cancel_order() locked the row (FOR UPDATE), then refunded.", "ok"); await Promise.all([loadStall(), loadHistory()]); openOrder(id); }
    catch (e) { toast(FAIL, e.message, "err"); }
  }));
  const t = await api(`/api/orders/${id}/timeline`);
  $("#dTimeline").innerHTML = t.length ? t.map((e) => `<li class="on"><code>${esc(e.old_status)} → ${esc(e.new_status)}</code><small>${esc(e.logged_at)}${e.seconds_since_prev != null ? ` · ${e.seconds_since_prev}s later` : ""}</small></li>`).join("") : `<li class="on"><code>No audit rows yet</code><small>Move the status to create one</small></li>`;
  openLayer($("#drawer"));
}
$$("[data-close]").forEach((b) => b.addEventListener("click", closeLayers));

/* ---------- init ---------- */
async function init() {
  initReveals();
  const stalls = await api("/api/stalls");
  $("#stallSel").innerHTML = stalls.map((s) => `<option value="${s.stall_id}">${esc(s.name)}</option>`).join("");
  const want = new URLSearchParams(location.search).get("stall");
  if (want) $("#stallSel").value = want;
  $("#stallSel").addEventListener("change", loadStall);
  $("#refresh").addEventListener("click", loadStall);
  await loadStall();
  showTab(location.hash.slice(1) || "tickets");
  const oid = +new URLSearchParams(location.search).get("order");
  if (oid) openOrder(oid);
}
init().catch((e) => toast("Couldn't load kitchen", e.message, "err"));
