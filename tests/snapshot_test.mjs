// Run with "node --test tests/snapshot_test.mjs". No MySQL or Python packages needed.
import test from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { createServer } from "node:http";
import { once } from "node:events";
import { mkdtemp, cp, readFile, rm, writeFile, readdir } from "node:fs/promises";
import { join, dirname } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { snapKey } from "../frontend/js/snapkey.js";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const run = promisify(execFile);

test("read-only export includes all scripted queries and protects the last successful build", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "campuseats-test-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  for (const folder of ["frontend", "scripts"]) {
    await cp(join(root, folder), join(dir, folder), { recursive: true });
  }
  const statements = new Set();
  let fail = false;
  const api = createServer(async (req, res) => {
    const path = new URL(req.url, "http://127.0.0.1").pathname;
    let body = "";
    for await (const chunk of req) body += chunk;
    const fakeContact = { email: "sample@example.invalid", phone: "test-phone" };
    const fixtures = {
      "/api/canteens": [{ canteen_id: 1 }],
      "/api/stalls": [{ stall_id: 2 }],
      "/api/stalls/2/menu": [{ item_id: 3 }],
      "/api/customers": [{ customer_id: 4, ...fakeContact }],
      "/api/orders": [{ order_id: 5 }],
      "/api/schema/overview": { tables: [{ table_name: "Customer" }] },
      "/api/schema/sample/Customer": [fakeContact],
    };
    if (path === "/api/lab/query") statements.add(JSON.parse(body).sql);
    if (fail && path === "/api/lab/explain-demo") res.statusCode = 503;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify(fixtures[path] ?? []));
  });
  api.listen(0, "127.0.0.1");
  await once(api, "listening");
  t.after(() => api.close());
  const build = () => run(process.execPath, ["scripts/build_snapshot.mjs"], {
    cwd: dir, env: { ...process.env, API: "http://127.0.0.1:" + api.address().port }, timeout: 30_000,
  });
  await writeFile(join(dir, "frontend", ".env"), "TEST_ONLY=not-for-the-browser");
  await build();
  const out = join(dir, "dist");
  const contents = (path) => readFile(join(out, path), "utf8");
  const snapshot = (path, body) => contents("snapshot/" + snapKey(path, body) + ".json");
  assert.match(await contents("js/mode.js"), /SNAPSHOT = true/);
  assert.ok(!(await readdir(out)).includes(".env"));
  assert.ok(statements.size >= 27, "expected built-in Viva, default and schema queries");
  for (const sql of statements) await snapshot("/api/lab/query", { sql });
  for (const path of ["/api/customers", "/api/schema/sample/Customer"]) {
    assert.doesNotMatch(await snapshot(path), /sample@example.invalid|test-phone/);
  }
  await snapshot("/api/orders/5/timeline");
  await snapshot("/api/analytics/summary?canteen_id=1&days=7");
  await snapshot("/api/lab/tx-demo", { mode: "rollback" });
  await snapshot("/api/lab/constraint-demo/unique_payment");
  await writeFile(join(out, "index.html"), "previous working site");
  fail = true;
  await assert.rejects(build(), /HTTP 503/);
  assert.equal(await contents("index.html"), "previous working site");
});
