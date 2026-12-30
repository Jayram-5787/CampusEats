# CampusEats viva notes

## A short introduction

CampusEats follows a canteen order from checkout to pickup. MySQL records the dishes, stock changes, simulated payment and kitchen updates. The dashboard uses that order history to show where and when the lunch rush happens.

## Questions to practise

1. **What are the main relationships?** A canteen has stalls. Each stall offers dishes. A customer places orders at a stall. Follow the links in the [diagram](er_diagram.md).
2. **Why do we need OrderItem?** An order can contain several dishes, and a dish can appear in many orders. Each pair of order ID and item ID occurs once, with a quantity.
3. **Can an order have two payments?** The unique foreign key on `Payment.order_id` permits at most one. A review follows the same pattern.
4. **How did you normalize the data?** Split repeating dishes into rows, move dish details out of the order lines, and keep customer details in their own table. The [worked example](normalization.md) also covers derived values.
5. **Why store a price twice?** The menu has today's price. An order line preserves the price at checkout. The gross order total is a cached sum of its lines.
6. **How do WHERE and HAVING differ?** Use `WHERE` to filter rows before grouping, then `HAVING` to filter groups, for example stalls with more than 100 orders.
7. **What is a view?** A named query that can be read like a table. `v_stall_performance` brings several tables together for reporting.
8. **How is a trigger different from a procedure?** The app calls `place_order` explicitly. Updating a status automatically fires `trg_orders_status_audit`.
9. **What if a dish runs out at checkout?** The insert trigger rejects the line. The procedure rolls back the transaction, including any earlier lines and stock changes.
10. **Where does ACID apply?** A transaction keeps an order atomic. Constraints protect consistency. Row locks isolate competing changes to a coupon. InnoDB uses its log to recover committed changes after a crash.
11. **How do you check whether an index helps?** Compare the chosen key, access type and estimated rows in both [EXPLAIN plans](../db/explain_demo.sql). Actual execution time requires separate measurement.
12. **Why store the hour?** MySQL generates `order_hour` from the timestamp so a query for a specific hour can use `idx_orders_hour`.
13. **What makes a subquery correlated?** It references a row in the outer query, for example when finding a peak hour for the current stall. The optimizer decides how to execute it.
14. **What is a window function?** It computes across related rows while keeping each row visible. Try `RANK()` for a leaderboard or `LAG()` for a comparison with the previous period.
15. **How is the SQL lab limited?** Ordinary application queries bind input values to parameters. The lab intentionally accepts SQL beginning with `SELECT`, `WITH` or `EXPLAIN`. It uses a separate read-only account for tables, views and the wait function. It requests a three-second SELECT limit and returns up to 100 rows. Keep the app local and use fictional data.

## Three-minute demo

1. **Home** — Scroll through the 3D plate. Explain how one order can have several lines.
2. **Order** — Pick a stall, add two dishes, submit the order and note the order number.
3. **Kitchen** — Advance the new ticket, then find its status change in the audit log.
4. **Dashboard** — Pick a canteen, find the busiest hour and open the SQL behind a chart.
5. **Viva** — Compare the index plans. Run the rollback example and try the invalid rating check.
6. **Schema** — Select Orders and point out the links to Customer, OrderItem and Payment.

Use the [local Flask app](../README.md) for the full demo. The static export only replays saved examples.
