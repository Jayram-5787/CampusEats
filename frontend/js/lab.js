import { api, $, $$, esc, sqlBlock, renderTable, toast, gsap, reducedMotion, initReveals, SNAPSHOT } from "./shell.js";

const CONCEPTS = [
  {
    id: "er", title: "ER model",
    one: "Entities become tables, attributes become columns, and relationships become foreign keys.",
    where: "15 tables. Canteen 1:N Stall, Stall 1:N MenuItem, Customer 1:N Orders, Orders M:N MenuItem (through OrderItem), Orders 1:1 Payment, Orders 1:0..1 Review.",
    link: ["schema.html", "Open the interactive ER diagram →"],
    q: [
      { label: "All tables", note: "MySQL's own catalog (information_schema) lists every table we created.", sql: `SELECT TABLE_NAME, TABLE_ROWS, ENGINE
FROM information_schema.TABLES
WHERE TABLE_SCHEMA = DATABASE() AND TABLE_TYPE = 'BASE TABLE'
ORDER BY TABLE_NAME` },
      { label: "All relationships", note: "Every foreign key: the child table's column points to the parent table.", sql: `SELECT TABLE_NAME AS child_table, COLUMN_NAME AS fk_column,
       REFERENCED_TABLE_NAME AS parent_table
FROM information_schema.KEY_COLUMN_USAGE
WHERE TABLE_SCHEMA = DATABASE() AND REFERENCED_TABLE_NAME IS NOT NULL
ORDER BY parent_table` },
    ],
  },
  {
    id: "normalization", title: "Normalization",
    one: "Split one messy table into smaller ones so each fact is stored exactly once. That removes insert, update and delete anomalies.",
    where: "We split a single order sheet into related tables. The implementation also keeps some derived values for faster queries.",
    custom: () => `<div class="nf-steps">
      <div class="nf"><h4><span>UNF</span>The messy sheet</h4><p>One row per order with lists inside cells. You can't query "how many dosas were sold".</p>
        <div class="rel">Order(order_id, student_name, email, stall_name, canteen_name, <u>items_list</u>, <u>prices_list</u>, total)</div></div>
      <div class="nf"><h4><span>1NF</span>Atomic values</h4><p>One row per item per order. Primary key becomes (order_id, item_id).</p>
        <div class="rel">Order(<u>order_id, item_id</u>, student_name, email, stall_name, canteen_name, item_name, price, qty)</div></div>
      <div class="nf"><h4><span>2NF</span>No partial dependency</h4><p>item_name depends only on item_id, and student_name only on order_id, not on the whole key. Split them out.</p>
        <div class="rel">Orders(<u>order_id</u>, customer_id, student_name, stall_id, stall_name…)<br>MenuItem(<u>item_id</u>, name, price)<br>OrderItem(<u>order_id, item_id</u>, quantity, unit_price)</div></div>
      <div class="nf"><h4><span>3NF</span>No transitive dependency</h4><p>order_id → customer_id → student_name is a chain through a non-key column. Move customers, stalls and canteens to their own tables.</p>
        <div class="rel">Customer(<u>customer_id</u>, name, email…) · Stall(<u>stall_id</u>, canteen_id, name) · Canteen(<u>canteen_id</u>, name)<br>Orders(<u>order_id</u>, customer_id, stall_id, order_time, status)</div></div>
      <div class="nf"><h4><span>BCNF</span>Every determinant is a superkey</h4><p>In <code>Category</code>, both the ID and the unique name identify a row. In <code>Orders</code>, the timestamp determines the generated <code>order_hour</code> without identifying a unique order. That table has a deliberate exception to BCNF.</p></div>
      <div class="nf"><h4><span>Note</span>Deliberate redundancy</h4><p><code>OrderItem.unit_price</code> keeps the price at the time of purchase (history must not change). <code>Orders.total_amount</code> is cached for fast dashboards and kept correct by triggers.</p></div>
    </div>`,
    q: [{ label: "Lossless join", note: "This query joins six tables to reconstruct each order line with its customer, stall and canteen.", sql: `SELECT o.order_id, cu.name AS student, s.name AS stall, c.name AS canteen,
       m.name AS item, oi.quantity, oi.unit_price
FROM Orders o
JOIN Customer cu  ON o.customer_id = cu.customer_id
JOIN Stall s      ON o.stall_id = s.stall_id
JOIN Canteen c    ON s.canteen_id = c.canteen_id
JOIN OrderItem oi ON oi.order_id = o.order_id
JOIN MenuItem m   ON oi.item_id = m.item_id
ORDER BY o.order_id DESC
LIMIT 15` }],
  },
  {
    id: "joins", title: "Joins",
    one: "A join combines rows from two tables where a column matches, usually a foreign key with its primary key.",
    where: "Top-selling items, order history and 'often ordered with' recommendations all use joins.",
    q: [
      { label: "INNER JOIN", note: "Top 10 items: joins OrderItem → Orders → MenuItem → Stall and adds up quantities.", sql: `SELECT m.name AS item, s.name AS stall,
       SUM(oi.quantity) AS qty_sold,
       SUM(oi.quantity * oi.unit_price) AS revenue
FROM OrderItem oi
JOIN Orders o   ON oi.order_id = o.order_id
JOIN MenuItem m ON oi.item_id = m.item_id
JOIN Stall s    ON m.stall_id = s.stall_id
WHERE o.status <> 'cancelled'
GROUP BY m.item_id, m.name, s.name
ORDER BY qty_sold DESC
LIMIT 10` },
      { label: "LEFT JOIN (anti-join)", note: "Menu items that were never ordered: LEFT JOIN keeps all items, and IS NULL picks the ones with no match.", sql: `SELECT m.item_id, m.name AS item, s.name AS stall, m.price
FROM MenuItem m
JOIN Stall s ON m.stall_id = s.stall_id
LEFT JOIN OrderItem oi ON m.item_id = oi.item_id
WHERE oi.item_id IS NULL` },
      { label: "Self join", note: "Items often bought together: OrderItem joined with itself on the same order_id.", sql: `SELECT a.item_id, ma.name AS item, mb.name AS bought_with,
       COUNT(*) AS times_together
FROM OrderItem a
JOIN OrderItem b ON a.order_id = b.order_id AND a.item_id < b.item_id
JOIN MenuItem ma ON a.item_id = ma.item_id
JOIN MenuItem mb ON b.item_id = mb.item_id
GROUP BY a.item_id, ma.name, mb.name
ORDER BY times_together DESC
LIMIT 10` },
    ],
  },
  {
    id: "subqueries", title: "Subqueries",
    one: "A query inside another query. A correlated subquery re-runs for each row of the outer query.",
    where: "Finding high spenders, each stall's busiest hour, and customers who never reviewed.",
    q: [
      { label: "Nested (non-correlated)", note: "Customers who spend more than the average customer. The inner query runs once.", sql: `SELECT cu.name, cu.department, SUM(o.total_amount) AS total_spend
FROM Customer cu
JOIN Orders o ON cu.customer_id = o.customer_id
WHERE o.status <> 'cancelled'
GROUP BY cu.customer_id, cu.name, cu.department
HAVING SUM(o.total_amount) > (
    SELECT AVG(cust_total) FROM (
        SELECT SUM(total_amount) AS cust_total
        FROM Orders WHERE status <> 'cancelled'
        GROUP BY customer_id
    ) AS t
)
ORDER BY total_spend DESC` },
      { label: "Correlated", note: "Busiest hour for each stall. The inner query uses s.stall_id from the outer row.", sql: `SELECT s.name AS stall, o1.order_hour AS busiest_hour, COUNT(*) AS orders
FROM Orders o1
JOIN Stall s ON o1.stall_id = s.stall_id
WHERE o1.status <> 'cancelled'
GROUP BY s.stall_id, s.name, o1.order_hour
HAVING COUNT(*) = (
    SELECT MAX(cnt) FROM (
        SELECT COUNT(*) AS cnt FROM Orders o2
        WHERE o2.stall_id = s.stall_id AND o2.status <> 'cancelled'
        GROUP BY o2.order_hour
    ) AS h
)
ORDER BY s.stall_id` },
      { label: "EXISTS / NOT EXISTS", note: "Customers who ordered but never left a review.", sql: `SELECT cu.customer_id, cu.name
FROM Customer cu
WHERE EXISTS (SELECT 1 FROM Orders o WHERE o.customer_id = cu.customer_id)
  AND NOT EXISTS (
      SELECT 1 FROM Orders o
      JOIN Review r ON o.order_id = r.order_id
      WHERE o.customer_id = cu.customer_id
  )
ORDER BY cu.name` },
    ],
  },
  {
    id: "aggregation", title: "Aggregation",
    one: "GROUP BY collapses rows into groups. COUNT, SUM and AVG summarise each group, and HAVING filters the groups.",
    where: "The whole peak-hour analysis is aggregation over the Orders table.",
    q: [
      { label: "Peak hours", note: "Orders and revenue for every hour of the day. This is the core insight of the project.", sql: `SELECT order_hour, COUNT(*) AS total_orders,
       ROUND(SUM(total_amount), 2) AS revenue
FROM Orders
WHERE status <> 'cancelled'
GROUP BY order_hour
ORDER BY total_orders DESC` },
      { label: "HAVING", note: "Stalls with more than ₹15,000 revenue. WHERE filters rows before grouping; HAVING filters groups after.", sql: `SELECT s.name AS stall, COUNT(o.order_id) AS orders,
       SUM(o.total_amount) AS revenue
FROM Stall s
JOIN Orders o ON s.stall_id = o.stall_id
WHERE o.status <> 'cancelled'
GROUP BY s.stall_id, s.name
HAVING SUM(o.total_amount) > 15000
ORDER BY revenue DESC` },
      { label: "CASE tiers", note: "Bronze / Silver / Gold loyalty tier from total spend.", sql: `SELECT cu.name, COALESCE(SUM(o.total_amount), 0) AS spend,
       CASE WHEN COALESCE(SUM(o.total_amount), 0) >= 1500 THEN 'Gold'
            WHEN COALESCE(SUM(o.total_amount), 0) >= 600  THEN 'Silver'
            ELSE 'Bronze' END AS tier
FROM Customer cu
LEFT JOIN Orders o ON cu.customer_id = o.customer_id AND o.status <> 'cancelled'
GROUP BY cu.customer_id, cu.name
ORDER BY spend DESC` },
    ],
  },
  {
    id: "views", title: "Views",
    one: "A view is a saved SELECT that acts like a virtual table. It stores no data of its own; it runs the query when you read it.",
    where: "The dashboard, order history and kitchen use v_stall_performance, v_order_details and v_current_queue. Two of the nine views list triggers and routines for the lab.",
    code: `CREATE OR REPLACE VIEW v_stall_performance AS
SELECT
    s.stall_id,
    s.name AS stall_name,
    s.cuisine,
    c.canteen_id,
    c.name AS canteen_name,
    COUNT(DISTINCT CASE WHEN o.status <> 'cancelled' THEN o.order_id END) AS total_orders,
    ROUND(COALESCE(SUM(CASE WHEN o.status <> 'cancelled' THEN o.total_amount ELSE 0 END), 0), 2) AS total_revenue,
    ROUND(AVG(r.rating), 2) AS avg_rating,
    ROUND(AVG(
        CASE WHEN o.status = 'completed' AND o.pickup_time IS NOT NULL
             THEN TIMESTAMPDIFF(MINUTE, o.order_time, o.pickup_time)
        END
    ), 1) AS avg_wait_min
FROM Stall s
JOIN Canteen c ON s.canteen_id = c.canteen_id
LEFT JOIN Orders o ON s.stall_id = o.stall_id
LEFT JOIN Review r ON o.order_id = r.order_id
GROUP BY s.stall_id, s.name, s.cuisine, c.canteen_id, c.name;`,
    q: [
      { label: "Query the view", note: "Reads like a normal table, but the 4-table join runs underneath.", sql: `SELECT stall_name, canteen_name, total_orders, total_revenue, avg_rating, avg_wait_min
FROM v_stall_performance
ORDER BY total_revenue DESC` },
      { label: "Live queue view", note: "v_current_queue counts active orders per stall and labels the rush level.", sql: `SELECT stall_name, active_orders, estimated_wait_min, rush_level
FROM v_current_queue
ORDER BY active_orders DESC` },
      { label: "All views", note: "Listed from the catalog.", sql: `SELECT TABLE_NAME AS view_name
FROM information_schema.VIEWS
WHERE TABLE_SCHEMA = DATABASE()` },
    ],
  },
  {
    id: "window", title: "Window functions & CTEs",
    one: "A window function computes over related rows without collapsing them. A CTE (WITH) names a temporary result to make a query readable.",
    where: "Item ranking per stall, running revenue totals, week-over-week growth and best time to visit.",
    q: [
      { label: "DENSE_RANK", note: "Rank items within each stall by quantity sold.", sql: `SELECT s.name AS stall, m.name AS item, SUM(oi.quantity) AS qty,
       DENSE_RANK() OVER (PARTITION BY s.stall_id ORDER BY SUM(oi.quantity) DESC) AS rank_in_stall
FROM OrderItem oi
JOIN MenuItem m ON oi.item_id = m.item_id
JOIN Stall s    ON m.stall_id = s.stall_id
GROUP BY s.stall_id, s.name, m.item_id, m.name
ORDER BY s.name, rank_in_stall` },
      { label: "Running total", note: "Cumulative revenue day by day using SUM() OVER (ORDER BY …).", sql: `SELECT DATE(order_time) AS day, COUNT(*) AS orders,
       SUM(total_amount) AS revenue,
       SUM(SUM(total_amount)) OVER (ORDER BY DATE(order_time)) AS running_total
FROM Orders
WHERE status <> 'cancelled'
GROUP BY DATE(order_time)
ORDER BY day` },
      { label: "CTE + ROW_NUMBER", note: "Quietest hour per stall: rank hours inside a CTE, then keep rank 1.", sql: `WITH StallHourly AS (
    SELECT s.name AS stall, o.order_hour, COUNT(*) AS orders,
           ROW_NUMBER() OVER (PARTITION BY s.stall_id ORDER BY COUNT(*)) AS rn
    FROM Orders o JOIN Stall s ON o.stall_id = s.stall_id
    WHERE o.status = 'completed'
    GROUP BY s.stall_id, s.name, o.order_hour
)
SELECT stall, order_hour AS best_hour, orders
FROM StallHourly WHERE rn = 1` },
    ],
  },
  {
    id: "triggers", title: "Triggers",
    one: "A trigger is code the database runs automatically before or after an INSERT, UPDATE or DELETE. The app can't skip it.",
    where: "Eight triggers check availability and stock, copy current prices, update order totals and stock, log changes and award loyalty points.",
    code: `CREATE TRIGGER trg_orderitem_before_insert
BEFORE INSERT ON OrderItem
FOR EACH ROW
BEGIN
    DECLARE v_price DECIMAL(8,2);
    DECLARE v_avail TINYINT(1);
    DECLARE v_stock INT;

    SELECT price, is_available, stock_qty
      INTO v_price, v_avail, v_stock
      FROM MenuItem
     WHERE item_id = NEW.item_id
       FOR UPDATE;

    IF v_avail IS NULL THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'Menu item does not exist.';
    END IF;

    IF v_avail = 0 THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'Cannot order item: this menu item is currently unavailable.';
    END IF;

    IF NEW.quantity > v_stock THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'Not enough stock for this quantity.';
    END IF;

    SET NEW.unit_price = v_price;
END`,
    link: ["kitchen.html#menu", "Fire one yourself in the Kitchen →"],
    q: [
      { label: "All triggers", note: "Every trigger, its table, timing and event.", sql: `SELECT TRIGGER_NAME, ACTION_TIMING, EVENT_MANIPULATION, EVENT_OBJECT_TABLE
FROM v_trigger_catalog
ORDER BY EVENT_OBJECT_TABLE` },
      { label: "Audit log", note: "Rows written only by trg_orders_status_audit.", sql: `SELECT log_id, order_id, old_status, new_status, logged_at
FROM audit_log
ORDER BY log_id DESC
LIMIT 15` },
      { label: "Totals stay correct", note: "Orders.total_amount should always equal the sum of its items. 0 rows means the triggers did their job.", sql: `SELECT o.order_id, o.total_amount, SUM(oi.quantity * oi.unit_price) AS calc
FROM Orders o JOIN OrderItem oi ON o.order_id = oi.order_id
GROUP BY o.order_id, o.total_amount
HAVING ABS(o.total_amount - calc) > 0.01` },
    ],
  },
  {
    id: "procedures", title: "Stored procedures",
    one: "A stored procedure is a named program saved inside the database. The app calls it with CALL, and the logic runs next to the data.",
    where: "place_order, place_order_v2 (coupons + wallet) and cancel_order, plus the function get_estimated_wait(stall_id).",
    code: `CREATE PROCEDURE place_order(IN p_customer_id INT, IN p_stall_id INT,
                             IN p_items JSON, IN p_payment_method VARCHAR(20),
                             OUT p_new_order_id INT)
BEGIN
    DECLARE v_total DECIMAL(10,2) DEFAULT 0.00;
    DECLARE EXIT HANDLER FOR SQLEXCEPTION
    BEGIN ROLLBACK; RESIGNAL; END;        -- any error → undo everything

    START TRANSACTION;
    INSERT INTO Orders (customer_id, stall_id, order_time, pickup_time, status, total_amount)
    VALUES (p_customer_id, p_stall_id, NOW(),
            DATE_ADD(NOW(), INTERVAL get_estimated_wait(p_stall_id) MINUTE), 'placed', 0);
    SET p_new_order_id = LAST_INSERT_ID();

    INSERT INTO OrderItem (order_id, item_id, quantity, unit_price)
    SELECT p_new_order_id, jt.item_id, jt.quantity, 1.00
    FROM JSON_TABLE(p_items, '$[*]' COLUMNS (item_id INT PATH '$.item_id',
                                             quantity INT PATH '$.quantity')) AS jt;

    SELECT total_amount INTO v_total            -- set by the OrderItem trigger
    FROM Orders WHERE order_id = p_new_order_id;

    INSERT INTO Payment (order_id, method, amount, paid_at, status)
    VALUES (p_new_order_id, p_payment_method, v_total, NOW(), 'paid');
    COMMIT;
END`,
    link: ["order.html", "Call it by placing an order →"],
    q: [
      { label: "Call a function", note: "get_estimated_wait() = 5 min + 3 min per active order at the stall.", sql: `SELECT stall_id, name, get_estimated_wait(stall_id) AS est_wait_min
FROM Stall
ORDER BY est_wait_min DESC` },
      { label: "All routines", note: "Procedures and functions stored in the database.", sql: `SELECT ROUTINE_NAME, ROUTINE_TYPE
FROM v_routine_catalog` },
    ],
  },
  {
    id: "transactions", title: "Transactions & ACID",
    one: "A transaction is a group of statements that succeed together or fail together. ACID means Atomic, Consistent, Isolated and Durable.",
    where: "place_order wraps Orders + OrderItem + Payment in one transaction. cancel_order and coupons use SELECT … FOR UPDATE row locks.",
    custom: () => `<div class="grid g-2" style="margin-bottom:6px">
      <div class="nf"><h4><span>A</span>Atomicity</h4><p>If item #2 is unavailable, the order header is rolled back too. No half orders.</p></div>
      <div class="nf"><h4><span>C</span>Consistency</h4><p>CHECK, FOREIGN KEY and UNIQUE constraints plus triggers keep data valid.</p></div>
      <div class="nf"><h4><span>I</span>Isolation</h4><p><code>SELECT … FOR UPDATE</code> locks a coupon so two students can't use the last one at once.</p></div>
      <div class="nf"><h4><span>D</span>Durability</h4><p>After COMMIT, InnoDB's redo log keeps the order even if the server crashes.</p></div>
    </div>
    <h3 style="font-size:20px;margin:26px 0 6px">Try it: COMMIT vs ROLLBACK</h3>
    <p class="q-note">Inserts a temporary Category row inside a transaction, then commits or rolls back.</p>
    <div class="row"><button class="btn btn-ghost btn-sm" data-tx="rollback">Run with ROLLBACK</button><button class="btn btn-primary btn-sm" data-tx="commit">Run with COMMIT</button></div>
    <div id="txOut"></div>
    <h3 style="font-size:20px;margin:30px 0 6px">Try it: constraints refuse bad data</h3>
    <p class="q-note">Each button tries an invalid statement inside a transaction. MySQL blocks it, and we roll back anyway.</p>
    <div class="row">${[["check_rating", "Rating = 7"], ["check_price", "Price = −5"], ["fk_order", "Item for a missing order"], ["unique_email", "Duplicate email"], ["unique_payment", "Second payment"]].map(([k, l]) => `<button class="btn btn-ghost btn-sm" data-cons="${k}">${l}</button>`).join("")}</div>
    <div id="consOut" style="margin-top:14px"></div>`,
  },
  {
    id: "indexes", title: "Indexes",
    one: "An index is like the index at the back of a book. MySQL jumps straight to matching rows instead of scanning the whole table.",
    where: "Indexes on order_time, stall_id, status and the generated column order_hour make the peak-hour queries fast.",
    custom: () => `<p class="q-note">Peak-hour queries filter on the hour. We store it in a generated column <code>order_hour</code> (computed from <code>order_time</code>) and index it. Below is the same query with the index switched off, then on.</p>
      <button class="btn btn-primary btn-sm" id="exRun">Run EXPLAIN on both <span class="arrow">→</span></button>
      <div id="exOut" style="margin-top:16px"></div>`,
    q: [{ label: "Indexes on Orders", note: "From information_schema.STATISTICS.", sql: `SELECT INDEX_NAME, COLUMN_NAME, SEQ_IN_INDEX, NON_UNIQUE
FROM information_schema.STATISTICS
WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'Orders'
ORDER BY INDEX_NAME, SEQ_IN_INDEX` }],
  },
  {
    id: "security", title: "Users & security",
    one: "Grant each account only the permissions its tasks require. Bind input values to parameters in Flask queries.",
    where: "The app account can delete rows only in Category and Favourite. The lab uses the read-only campuseats_analyst account. The separate campuseats_stall_owner role can update order status and menu availability.",
    code: `-- Selected grants from the local demo
GRANT SELECT, SHOW VIEW ON campuseats.* TO 'campuseats_analyst'@'%';
GRANT EXECUTE ON FUNCTION campuseats.get_estimated_wait TO 'campuseats_analyst'@'%';

CREATE ROLE IF NOT EXISTS 'campuseats_stall_owner';
GRANT UPDATE (status) ON campuseats.Orders TO 'campuseats_stall_owner';
GRANT UPDATE (is_available) ON campuseats.MenuItem TO 'campuseats_stall_owner';

-- Flask example with a bound value
-- cursor.execute("SELECT * FROM Orders WHERE order_id = %s", (order_id,))`,
    q: [{ label: "My privileges", note: "Schema-level grants visible to the read-only lab account.", sql: `SELECT GRANTEE, PRIVILEGE_TYPE
FROM information_schema.SCHEMA_PRIVILEGES
WHERE TABLE_SCHEMA = DATABASE()` }],
  },
  {
    id: "sql", title: "Your own SQL",
    one: "Try a read-only SQL query against the local demo database.",
    where: "Use SELECT, WITH or EXPLAIN locally. The online snapshot can play back only saved examples.",
    custom: () => `<textarea id="pg" class="input" spellcheck="false" aria-label="SQL query">SELECT stall_name, total_orders, total_revenue, avg_rating
FROM v_stall_performance
ORDER BY total_revenue DESC</textarea>
      <div class="row" style="margin:12px 0 16px">
        <button class="btn btn-primary btn-sm" id="pgRun">Run query <span class="arrow">→</span></button>
        <span class="muted" style="font-size:13px" id="pgMeta">Ctrl + Enter to run</span>
      </div>
      <div id="pgOut"></div>`,
  },
];

function go(id) {
  history.replaceState(null, "", "#" + id);
  show(id);
  const top = $("#panel").getBoundingClientRect().top;
  if (top < 0) scrollTo({ top: scrollY + top - 100, behavior: reducedMotion ? "auto" : "smooth" });
}

let active = null, qi = 0;

function nav() {
  $("#labNav").innerHTML = CONCEPTS.map((c, i) => `<button data-id="${c.id}"><span>${String(i + 1).padStart(2, "0")}</span>${esc(c.title)}</button>`).join("");
  $("#labNav").addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (b) go(b.dataset.id);
  });
}

function show(id) {
  const c = CONCEPTS.find((x) => x.id === id) || CONCEPTS[0];
  active = c; qi = 0;
  $$("#labNav button").forEach((b) => b.classList.toggle("on", b.dataset.id === c.id));
  const idx = CONCEPTS.indexOf(c) + 1;
  $("#panel").innerHTML = `
    <div class="eyebrow">${String(idx).padStart(2, "0")} / ${CONCEPTS.length}</div>
    <h2>${esc(c.title)}</h2>
    <p class="oneliner">${esc(c.one)}</p>
    <p class="where"><b style="color:var(--ink)">In CampusEats:</b> ${esc(c.where)}</p>
    ${c.link ? `<a class="btn btn-ghost btn-sm" style="margin-top:16px" href="${c.link[0]}">${esc(c.link[1])}</a>` : ""}
    ${c.custom ? `<div style="margin-top:24px">${c.custom()}</div>` : ""}
    ${c.code ? `<div style="margin-top:24px">${sqlBlock(c.code)}</div>` : ""}
    ${c.q ? `<div class="q-tabs">${c.q.map((q, i) => `<button data-q="${i}" class="${i ? "" : "on"}">${esc(q.label)}</button>`).join("")}</div><div id="qBody"></div>` : ""}
    <div class="lab-pager">
      ${idx > 1 ? `<button class="btn btn-ghost btn-sm" data-go="${CONCEPTS[idx - 2].id}">← ${esc(CONCEPTS[idx - 2].title)}</button>` : "<span></span>"}
      ${idx < CONCEPTS.length ? `<button class="btn btn-primary btn-sm" data-go="${CONCEPTS[idx].id}">Next: ${esc(CONCEPTS[idx].title)} <span class="arrow">→</span></button>` : ""}
    </div>`;
  $$("#panel [data-go]").forEach((b) => b.addEventListener("click", () => go(b.dataset.go)));
  if (c.q) {
    $$(".q-tabs button").forEach((b) => b.addEventListener("click", () => { qi = +b.dataset.q; $$(".q-tabs button").forEach((x) => x.classList.toggle("on", x === b)); renderQ(); }));
    renderQ();
  }
  bindCustom();
  if (!reducedMotion) gsap.from("#panel > *", { y: 16, opacity: 0, stagger: 0.04, duration: 0.6, ease: "expo.out" });
}

function renderQ() {
  const q = active.q[qi];
  $("#qBody").innerHTML = `<p class="q-note">${esc(q.note)}</p>${sqlBlock(q.sql)}
    <div class="row" style="margin:14px 0"><button class="btn btn-primary btn-sm" id="qRun">Run it <span class="arrow">→</span></button><span class="muted" id="qMeta" style="font-size:13px"></span></div>
    <div id="qOut"></div>`;
  $("#qRun").addEventListener("click", () => runSQL(q.sql, $("#qOut"), $("#qMeta")));
}

async function runSQL(sql, out, meta) {
  out.innerHTML = `<div class="skel" style="height:120px"></div>`;
  const t0 = performance.now();
  try {
    const r = await api("/api/lab/query", { method: "POST", body: { sql } });
    meta.textContent = `${r.row_count} row${r.row_count === 1 ? "" : "s"} · ${Math.round(performance.now() - t0)} ms`;
    out.innerHTML = renderTable(r.rows, r.columns, { maxH: 420, empty: "0 rows returned." });
  } catch (e) {
    meta.textContent = "";
    out.innerHTML = `<div class="ex-box bad">${SNAPSHOT ? "" : "<b>MySQL said:</b> "}${esc(e.message)}</div>`;
  }
}

function bindCustom() {
  $$("[data-tx]").forEach((b) => b.addEventListener("click", async () => {
    try {
      const r = await api("/api/lab/tx-demo", { method: "POST", body: { mode: b.dataset.tx } });
      $("#txOut").innerHTML = `<div class="tx-viz">
        <div><small>Rows before</small><b>${r.before}</b></div>
        <div><small>Inside transaction</small><b style="color:var(--saffron)">${r.inside_tx}</b></div>
        <div><small>After ${r.mode.toUpperCase()}</small><b style="color:${r.mode === "rollback" ? "var(--mint)" : "var(--ink)"}">${r.after}</b></div>
      </div><p class="muted" style="font-size:13px;margin-top:10px">${r.mode === "rollback" ? "ROLLBACK undid the insert: the count went back to where it started." : "COMMIT made the insert permanent (the demo then deletes the temp row so it can be repeated)."}</p>`;
    } catch (e) { toast("Demo failed", e.message, "err"); }
  }));
  $$("[data-cons]").forEach((b) => b.addEventListener("click", async () => {
    try {
      const r = await api(`/api/lab/constraint-demo/${b.dataset.cons}`, { method: "POST" });
      $("#consOut").innerHTML = `<div class="ex-box ${r.blocked ? "good" : "bad"}"><b>${esc(r.label)}</b>${sqlBlock(r.sql).replace('class="sql"', 'class="sql" style="margin:10px 0"')}<div>${r.blocked ? "🛡️ Blocked by MySQL" : "Accepted"} ${r.errno ? `(error ${r.errno})` : ""}: <span class="muted">${esc(r.message)}</span></div></div>`;
    } catch (e) { toast("Demo failed", e.message, "err"); }
  }));
  const pg = $("#pg");
  if (pg) {
    const runPg = () => runSQL(pg.value, $("#pgOut"), $("#pgMeta"));
    $("#pgRun").addEventListener("click", runPg);
    pg.addEventListener("keydown", (e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) runPg(); });
  }
  const ex = $("#exRun");
  if (ex) ex.addEventListener("click", async () => {
    const r = await api("/api/lab/explain-demo");
    const a = r.without_index[0], b = r.with_index[0];
    $("#exOut").innerHTML = `<div class="explain-vs">
      <div class="ex-box bad"><small class="muted">Before</small>${sqlBlock(r.before_sql)}<div class="big" style="margin-top:12px">type: ${esc(a.type)}</div><p>key: ${esc(a.key || "NULL")} · rows examined ≈ <b>${a.rows}</b></p><p class="muted" style="font-size:13px;margin-top:6px">No index: a full table scan checks every order.</p></div>
      <div class="ex-box good"><small class="muted">After</small>${sqlBlock(r.after_sql)}<div class="big" style="margin-top:12px">type: ${esc(b.type)}</div><p>key: ${esc(b.key || "NULL")} · rows examined ≈ <b>${b.rows}</b></p><p class="muted" style="font-size:13px;margin-top:6px">Index lookup: only that hour's rows are read.</p></div>
    </div><p style="margin-top:14px">That's <b style="color:var(--mint)">${(a.rows / Math.max(b.rows, 1)).toFixed(1)}× fewer rows</b> to read.</p>`;
  });
}


nav();
show(location.hash.slice(1) || "er");
addEventListener("hashchange", () => show(location.hash.slice(1)));
initReveals();
