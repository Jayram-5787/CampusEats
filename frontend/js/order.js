import { api, $, $$, esc, inr, toast, openLayer, closeLayers, initReveals, gsap, reducedMotion, SNAPSHOT } from "./shell.js";

const state = { customer: null, canteen: null, stall: null, stalls: [], menu: [], cat: "All", cart: new Map(), pay: "upi", coupons: [], queue: {} };

const EMOJI = [
  [/coffee|chai|tea|brew|latte|cappuccino/i, "☕"], [/juice|shake|smoothie|lassi|soda|cooler|mojito/i, "🥤"],
  [/biryani|rice|pulao|keema/i, "🍛"], [/dosa|uttapam|pesarattu|idli|vada|upma/i, "🫓"],
  [/samosa|puff|pakora|bhaji|vada pav|kachori|momo/i, "🥟"], [/noodle|chowmein|hakka|manchurian|fried rice|wok/i, "🍜"],
  [/paneer|dal|curry|butter|chole|rajma|thali|roti|naan|paratha|kulcha/i, "🍲"], [/salad|bowl|sprout|chaat/i, "🥗"],
  [/sandwich|toast|burger|wrap|roll/i, "🥪"], [/pizza/i, "🍕"], [/ice cream|kulfi|sundae|scoop/i, "🍨"],
  [/cake|brownie|pastry|kesari|halwa|jamun|sweet|ladoo|rasgulla|cookie/i, "🍰"], [/chicken|kebab|tikka|tandoori|egg/i, "🍗"],
];
const HUES = { Beverages: 28, "South Indian": 42, "North Indian": 12, Biryani: 20, Snacks: 35, Chinese: 0, Desserts: 330, Healthy: 110 };
const emojiFor = (it) => (EMOJI.find(([re]) => re.test(it.name)) || EMOJI.find(([re]) => re.test(it.category_name || "")) || [0, "🍽️"])[1];
const hueFor = (cat) => HUES[cat] ?? ([...(cat || "x")].reduce((a, c) => a + c.charCodeAt(0), 0) * 37) % 360;

async function init() {
  const [customers, canteens, coupons, queue] = await Promise.all([api("/api/customers"), api("/api/canteens"), api("/api/coupons"), api("/api/queue")]);
  queue.forEach((q) => (state.queue[q.stall_id] = q));
  state.coupons = coupons;

  const sel = $("#customer");
  sel.innerHTML = customers.map((c) => `<option value="${c.customer_id}">${esc(c.name)} — ${esc(c.department || c.role)}</option>`).join("");
  sel.addEventListener("change", () => setCustomer(+sel.value));
  setCustomer(+sel.value);

  $("#coupon").innerHTML += coupons.map((c) => `<option value="${esc(c.coupon_code)}">${esc(c.coupon_code)} — ${c.discount_type === "percent" ? c.discount_value + "% off" : "₹" + c.discount_value + " off"} (min ₹${c.min_order})</option>`).join("");
  $("#coupon").addEventListener("change", renderCart);

  $("#canteens").innerHTML = canteens.map((c, i) => `<button role="tab" data-id="${c.canteen_id}" class="${i ? "" : "on"}">${esc(c.name)}</button>`).join("");
  $("#canteens").addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    $$("#canteens button").forEach((x) => x.classList.toggle("on", x === b));
    loadStalls(+b.dataset.id);
  });
  $("#pay").addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    $$("#pay button").forEach((x) => x.classList.toggle("on", x === b));
    state.pay = b.dataset.v;
  });
  loadStalls(canteens[0].canteen_id);
}

async function setCustomer(id) {
  state.customer = id;
  try {
    const w = await api(`/api/customers/${id}/wallet`);
    $("#wallet").innerHTML = `Wallet <b style="color:var(--ink)">${inr(w.profile.wallet_balance)}</b> · ${esc(w.profile.tier)} tier · ${w.profile.loyalty_points} pts`;
  } catch { $("#wallet").textContent = ""; }
}

async function loadStalls(canteenId) {
  state.canteen = canteenId;
  const stalls = await api(`/api/canteens/${canteenId}/stalls`);
  state.stalls = stalls;
  $("#stalls").innerHTML = stalls.map((s) => {
    const q = state.queue[s.stall_id] || {};
    const lvl = (q.rush_level || "Low").toLowerCase();
    return `<button class="stall-card" data-id="${s.stall_id}">
      <h4>${esc(s.name)}</h4><div class="c">${esc(s.cuisine)}</div>
      <div class="row"><span class="status s-${lvl}">${esc(q.rush_level || "Low")} rush</span><span class="muted" style="font-size:12px">~${q.estimated_wait_min ?? 5} min wait</span></div>
    </button>`;
  }).join("");
  if (!reducedMotion) gsap.from("#stalls .stall-card", { y: 20, opacity: 0, stagger: 0.05, duration: 0.7, ease: "expo.out" });
  $$("#stalls .stall-card").forEach((b) => b.addEventListener("click", () => loadMenu(+b.dataset.id)));
}

async function loadMenu(stallId) {
  if (state.stall !== stallId && state.cart.size) {
    state.cart.clear();
    toast("Tray cleared", "An order belongs to one stall (Orders.stall_id), so the tray was reset.");
  }
  state.stall = stallId;
  $$("#stalls .stall-card").forEach((b) => b.classList.toggle("on", +b.dataset.id === stallId));
  state.menu = await api(`/api/stalls/${stallId}/menu`);
  const cats = ["All", ...new Set(state.menu.map((m) => m.category_name))];
  state.cat = "All";
  $("#cats").innerHTML = cats.map((c, i) => `<button class="${i ? "" : "on"}" data-c="${esc(c)}">${esc(c)}</button>`).join("");
  $("#cats").onclick = (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    state.cat = b.dataset.c;
    $$("#cats button").forEach((x) => x.classList.toggle("on", x === b));
    renderMenu();
  };
  renderMenu();
  renderCart();
}

function renderMenu() {
  const items = state.menu.filter((m) => state.cat === "All" || m.category_name === state.cat);
  $("#menu").innerHTML = items.map((m) => {
    const h = hueFor(m.category_name);
    return `<article class="dish ${m.is_available ? "" : "off"}">
      ${m.is_available ? "" : `<span class="sold">Unavailable</span>`}
      <div class="dish-art" style="background:linear-gradient(140deg,hsl(${h} 70% 30%),hsl(${(h + 30) % 360} 60% 14%))">${emojiFor(m)}</div>
      <div><div class="dish-name">${esc(m.name)}</div><div class="dish-meta">${esc(m.category_name)} · ${m.prep_time_min} min prep</div></div>
      <div class="dish-foot"><span class="price">${inr(m.price)}</span><button class="add-btn" data-id="${m.item_id}" aria-label="Add ${esc(m.name)}">+</button></div>
    </article>`;
  }).join("") || `<div class="empty">Nothing in this category.</div>`;
  if (!reducedMotion) gsap.from("#menu .dish", { y: 30, opacity: 0, stagger: 0.04, duration: 0.8, ease: "expo.out" });
  $$("#menu .add-btn").forEach((b) => b.addEventListener("click", (e) => addItem(+b.dataset.id, e)));
}

function addItem(id, e) {
  const it = state.menu.find((m) => m.item_id === id);
  state.cart.set(id, (state.cart.get(id) || 0) + 1);
  renderCart();
  if (!it.is_available) toast("Heads up", `${it.name} is unavailable. Try placing the order to see the database reject it.`, "err");
  if (e && !reducedMotion) {
    const dot = document.createElement("div");
    dot.style.cssText = `position:fixed;z-index:99;left:${e.clientX}px;top:${e.clientY}px;width:14px;height:14px;border-radius:50%;background:var(--saffron);box-shadow:0 0 20px var(--saffron);pointer-events:none`;
    document.body.appendChild(dot);
    const r = $("#cartCount").getBoundingClientRect();
    gsap.to(dot, { left: r.left + r.width / 2, top: r.top + r.height / 2, scale: 0.4, duration: 0.7, ease: "power3.in", onComplete: () => dot.remove() });
    gsap.fromTo("#cartCount", { scale: 1 }, { scale: 1.25, duration: 0.2, yoyo: true, repeat: 1, delay: 0.6 });
  }
  loadAlso(id);
}

async function loadAlso(id) {
  try {
    const rows = (await api(`/api/items/${id}/also-bought`)).filter((r) => !state.cart.has(r.item_id)).slice(0, 3);
    const it = state.menu.find((m) => m.item_id === id);
    $("#also").innerHTML = rows.length ? `<div class="also"><b>Often ordered with ${esc(it.name)}</b>
      <div style="margin-top:8px" class="stack">${rows.map((r) => `<div class="row" style="justify-content:space-between"><span>${esc(r.name)} <span class="muted">· ${r.co_occurrences} orders</span></span><button class="btn btn-ghost btn-sm" data-add="${r.item_id}">+ ${inr(r.price)}</button></div>`).join("")}</div>
      <div class="muted" style="font-size:11px;margin-top:8px">Self-join on OrderItem: orders containing both items.</div></div>` : "";
    $$("#also [data-add]").forEach((b) => b.addEventListener("click", (e) => addItem(+b.dataset.add, e)));
  } catch { /* optional */ }
}

function totals() {
  let sub = 0;
  state.cart.forEach((q, id) => { const m = state.menu.find((x) => x.item_id === id); if (m) sub += m.price * q; });
  const c = state.coupons.find((x) => x.coupon_code === $("#coupon").value);
  let disc = 0;
  if (c && sub >= c.min_order) disc = c.discount_type === "percent" ? (sub * c.discount_value) / 100 : c.discount_value;
  return { sub, disc, c };
}

function renderCart() {
  const stall = state.stalls.find((s) => s.stall_id === state.stall);
  $("#cartStall").textContent = stall ? stall.name : "No stall selected";
  const n = [...state.cart.values()].reduce((a, b) => a + b, 0);
  $("#cartCount").textContent = `${n} item${n === 1 ? "" : "s"}`;
  if (!state.cart.size) {
    $("#cartLines").innerHTML = `<div class="empty">Tap + on a dish to add it.</div>`;
    $("#also").innerHTML = "";
  } else {
    $("#cartLines").innerHTML = [...state.cart].map(([id, q]) => {
      const m = state.menu.find((x) => x.item_id === id);
      return `<div class="cart-line"><span>${esc(m.name)}${m.is_available ? "" : ' <span class="status s-cancelled">unavailable</span>'}</span>
        <span class="qty"><button data-d="-1" data-id="${id}" aria-label="Less">−</button><span>${q}</span><button data-d="1" data-id="${id}" aria-label="More">+</button></span>
        <span style="min-width:56px;text-align:right">${inr(m.price * q)}</span></div>`;
    }).join("");
    $$("#cartLines .qty button").forEach((b) => b.addEventListener("click", () => {
      const id = +b.dataset.id, q = (state.cart.get(id) || 0) + +b.dataset.d;
      q > 0 ? state.cart.set(id, q) : state.cart.delete(id);
      renderCart();
    }));
  }
  const { sub, disc, c } = totals();
  $("#total").innerHTML = disc ? `<span class="muted" style="font-size:16px;text-decoration:line-through;margin-right:8px">${inr(sub)}</span>${inr(sub - disc)}` : inr(sub);
  if (c && sub < c.min_order && sub > 0) $("#total").insertAdjacentHTML("beforeend", `<div class="muted" style="font-size:12px;font-family:var(--f-body)">Add ${inr(c.min_order - sub)} more for ${esc(c.coupon_code)}</div>`);
  $("#placeBtn").disabled = !state.cart.size;
}

$("#placeBtn").addEventListener("click", async () => {
  const btn = $("#placeBtn");
  btn.disabled = true;
  btn.textContent = "Placing…";
  const items = [...state.cart].map(([item_id, quantity]) => ({ item_id, quantity }));
  const coupon = $("#coupon").value || null;
  try {
    const o = await api("/api/orders", { method: "POST", body: { customer_id: state.customer, stall_id: state.stall, items, payment_method: state.pay, coupon_code: coupon } });
    showReceipt(o, items.length, coupon);
    state.cart.clear();
    renderCart();
    setCustomer(state.customer);
  } catch (err) {
    toast(SNAPSHOT ? "Read-only demo" : "Order rejected — nothing was saved", err.message, "err");
  } finally {
    btn.innerHTML = `Place order <span class="arrow">→</span>`;
    btn.disabled = !state.cart.size;
  }
});

function showReceipt(o, nItems, coupon) {
  $("#rcId").textContent = o.order_id;
  $("#rcTrack").href = `kitchen.html?stall=${state.stall}&order=${o.order_id}#tickets`;
  $("#rcMeta").textContent = `${inr(o.net_amount ?? o.total_amount)} · pickup around ${(o.estimated_pickup_time || "").slice(11, 16)} · status: ${o.status}`;
  const proc = coupon || state.pay === "wallet" ? "place_order_v2" : "place_order";
  const steps = [
    [`CALL ${proc}(…)`, "Flask calls the stored procedure with the cart as JSON"],
    ["START TRANSACTION", "Everything below succeeds together or rolls back together"],
    ["INSERT INTO Orders", `1 row, with pickup time from the get_estimated_wait() function`],
    [`INSERT INTO OrderItem × ${nItems}`, "One row per dish, read from the JSON with JSON_TABLE"],
    ["trg_orderitem_before_insert", "Trigger checks availability and stock, then copies the price from MenuItem"],
    ["trg_orderitem_after_insert", "Trigger recalculates Orders.total_amount"],
    ["trg_orderitem_stock_decrement", "Trigger reduces MenuItem.stock_qty"],
    ...(coupon ? [["SELECT … FOR UPDATE on Coupon", "Row lock so two students can't overuse the same coupon"]] : []),
    [`INSERT INTO Payment (${state.pay})`, state.pay === "wallet" ? "Wallet debited in the same transaction" : "1:1 with the order (UNIQUE order_id)"],
    ["COMMIT", "Changes are now durable"],
  ];
  $("#dbSteps").innerHTML = steps.map(([a, b]) => `<li><code>${esc(a)}</code><small>${esc(b)}</small></li>`).join("");
  openLayer($("#receipt"));
  $$("#dbSteps li").forEach((li, i) => setTimeout(() => li.classList.add("on"), reducedMotion ? 0 : 250 + i * 260));
}
$$("[data-close]").forEach((b) => b.addEventListener("click", closeLayers));

init().then(() => initReveals()).catch((e) => toast("Couldn't load", e.message, "err"));
