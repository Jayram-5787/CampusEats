// Export the local, seeded classroom demo only. Generated JSON is public.
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { snapKey } from "../frontend/js/snapkey.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const DIST = join(ROOT, "dist"), SNAP = join(DIST, "snapshot");
const BASE = new URL(process.env.API || "http://127.0.0.1:5000");
if (BASE.protocol !== "http:" || !["localhost", "127.0.0.1", "[::1]"].includes(BASE.hostname) || BASE.username || BASE.password) {
  throw new Error("Use the local CampusEats demo API on this computer.");
}

// Collect all responses before writing. A failed query leaves the last working export intact.
const captured = new Map();
async function grab(path, { body, method = body ? "POST" : "GET", fetchPath = path } = {}) {
  const key = snapKey(path, body);
  const request = JSON.stringify([path, body]);
  if (captured.has(key)) {
    if (captured.get(key).request !== request) throw new Error("Conflicting snapshot keys for " + path);
    return captured.get(key).data;
  }
  const res = await fetch(new URL(fetchPath, BASE), {
    method, headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined, redirect: "error", signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`Snapshot stopped at ${path} (HTTP ${res.status}). Check your local demo and rerun.`);
  const data = await res.json();
  if (data === null) throw new Error("Missing response from " + path);
  captured.set(key, { request, data });
  return data;
}

// shared + landing + order + kitchen
const [canteens, customers, , , stalls, overview] = await Promise.all(
  ["/api/canteens", "/api/customers", "/api/coupons", "/api/queue", "/api/stalls", "/api/schema/overview"].map((p) => grab(p)));
await Promise.all(["/api/analytics/peak-hours", "/api/analytics/heatmap", "/api/insights", "/api/analytics/loyalty",
  "/api/audit-log", "/api/lab/explain-demo"].map((p) => grab(p)));
const orderIds = new Set();
for (const status of ["", "placed", "preparing", "ready", "completed", "cancelled"]) {
  const rows = await grab("/api/orders" + (status ? "?status=" + status : ""));
  for (const row of rows) orderIds.add(row.order_id);
}
for (const id of orderIds) await grab(`/api/orders/${id}/timeline`);
for (const c of customers) await grab(`/api/customers/${c.customer_id}/wallet`);
for (const c of canteens) await grab(`/api/canteens/${c.canteen_id}/stalls`);
for (const s of stalls) {
  const menu = await grab(`/api/stalls/${s.stall_id}/menu`) || [];
  await grab(`/api/stall-console/${s.stall_id}`);
  await grab(`/api/analytics/best-time?stall_id=${s.stall_id}`);
  for (const m of menu) await grab(`/api/items/${m.item_id}/also-bought`);
}
for (const t of overview.tables) await grab(`/api/schema/sample/${encodeURIComponent(t.table_name)}`);

// dashboard: every canteen x range combination (the snapshot build asks with days=N)
// Inclusive calendar dates in India, matching the dashboard and the Docker database.
const nowIST = Date.now() + 330 * 60_000;
const day = (n) => new Date(nowIST - (n - 1) * 86_400_000).toISOString().slice(0, 10);
for (const cid of ["", ...canteens.map((c) => String(c.canteen_id))]) {
  const cq = cid ? `?canteen_id=${cid}` : "";
  for (const d of ["", "30", "7"]) {
    const key = new URLSearchParams(), real = new URLSearchParams();
    if (cid) { key.set("canteen_id", cid); real.set("canteen_id", cid); }
    if (d) { key.set("days", d); real.set("from", day(+d)); }
    const k = key.toString() ? "?" + key : "", r = real.toString() ? "?" + real : "";
    for (const ep of ["summary", "peak-hours"]) await grab(`/api/analytics/${ep}${k}`, { fetchPath: `/api/analytics/${ep}${r}` });
  }
  await grab("/api/analytics/heatmap" + cq);
  await grab("/api/analytics/top-items" + (cq ? cq + "&" : "?") + "limit=8");
  await grab("/api/analytics/stall-performance" + cq);
}

// Read the literal SQL examples without evaluating any JavaScript source.
const source = (name) => readFileSync(join(ROOT, "frontend", "js", name), "utf8").replace(/\r\n/g, "\n");
const lab = source("lab.js");
const sqls = Array.from(lab.matchAll(/\bsql:\s*`([^`]+)`/g), (m) => m[1]);
const defaultSQL = lab.match(/aria-label="SQL query">([\s\S]*?)<\/textarea>/)?.[1];
const schemaSQL = source("schema.js").match(/body:\s*\{\s*sql:\s*"([^"]+)"/)?.[1];
if (!defaultSQL || !schemaSQL || !sqls.length || sqls.length !== (lab.match(/\bsql:\s*/g) || []).length) {
  throw new Error("Cannot locate all Viva and Schema queries. Check the frontend SQL examples.");
}
for (const sql of [...sqls, defaultSQL, schemaSQL]) await grab("/api/lab/query", { body: { sql } });
for (const mode of ["commit", "rollback"]) await grab("/api/lab/tx-demo", { body: { mode } });
for (const c of ["check_rating", "check_price", "fk_order", "unique_email", "unique_payment"]) {
  await grab(`/api/lab/constraint-demo/${c}`, { method: "POST" });
}

const frontend = join(ROOT, "frontend");
const mode = join(DIST, "js", "mode.js");
if (existsSync(DIST) && readdirSync(DIST).length && (!existsSync(mode) || !readFileSync(mode, "utf8").includes("SNAPSHOT = true"))) {
  throw new Error("dist is not a previous CampusEats export. Move it before building.");
}
cpSync(frontend, DIST, {
  recursive: true,
  filter: (file) => !file.slice(frontend.length).split(/[\\/]/).some(part => part.startsWith(".")),
});
mkdirSync(SNAP, { recursive: true });
// Only replace generated response files. Local deployment metadata stays untouched.
for (const file of readdirSync(SNAP)) {
  if (/^[0-9a-f]{8}\.json$/.test(file) && !captured.has(file.slice(0, 8))) rmSync(join(SNAP, file));
}
function publicFields(key, value) {
  return /^(?:email|phone|password|customer_email|customer_phone)$/i.test(key) ? "[hidden]" : value;
}
for (const [key, { data }] of captured) writeFileSync(join(SNAP, key + ".json"), JSON.stringify(data, publicFields));
writeFileSync(mode, "export const SNAPSHOT = true;\n");
writeFileSync(join(DIST, ".vercelignore"), ".env*\n.git*\n.vercel\n*.key\n*.pem\n");
console.log(`dist/ ready: ${captured.size} responses saved. Review the demo data before publishing.`);
