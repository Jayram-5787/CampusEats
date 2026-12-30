-- ============================================================================
-- CampusEats — Views (db/views.sql)
-- Views encapsulate complex multi-table joins and aggregations so that:
--   1. The backend API and analysts query clean, reusable virtual tables.
--   2. Sensitive base tables can be restricted while exposing only safe summaries.
-- ============================================================================

USE campuseats;

-- 1. v_hourly_orders
-- Why: Powers the peak-hour dashboard chart without repeating GROUP BY logic.
CREATE OR REPLACE VIEW v_hourly_orders AS
SELECT
    o.order_hour AS hour_of_day,
    s.canteen_id,
    COUNT(*) AS total_orders,
    ROUND(SUM(o.total_amount), 2) AS total_revenue
FROM Orders o
JOIN Stall s ON o.stall_id = s.stall_id
WHERE o.status <> 'cancelled'
GROUP BY o.order_hour, s.canteen_id;

-- 2. v_stall_performance
-- Why: Combines revenue, order count, average rating, and average wait time per stall
--      for the stall leaderboard.
CREATE OR REPLACE VIEW v_stall_performance AS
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
GROUP BY s.stall_id, s.name, s.cuisine, c.canteen_id, c.name;

-- 3. v_order_details
-- Why: Flattened view of orders, customers, stalls, and payments for order history
--      and reporting without writing 4-table joins repeatedly.
CREATE OR REPLACE VIEW v_order_details AS
SELECT
    o.order_id,
    o.order_time,
    o.pickup_time,
    o.status AS order_status,
    o.total_amount,
    o.total_amount - o.discount_amount AS net_amount,
    cu.customer_id,
    cu.name AS customer_name,
    cu.role AS customer_role,
    s.stall_id,
    s.name AS stall_name,
    c.canteen_id,
    c.name AS canteen_name,
    p.method AS payment_method,
    p.status AS payment_status
FROM Orders o
JOIN Customer cu ON o.customer_id = cu.customer_id
JOIN Stall s     ON o.stall_id = s.stall_id
JOIN Canteen c   ON s.canteen_id = c.canteen_id
LEFT JOIN Payment p ON o.order_id = p.order_id;

-- 4. v_customer_loyalty
-- Why: Segments customers into Bronze/Silver/Gold tiers for marketing & analytics.
CREATE OR REPLACE VIEW v_customer_loyalty AS
SELECT
    cu.customer_id,
    cu.name,
    cu.email,
    cu.role,
    cu.department,
    COUNT(o.order_id) AS total_orders,
    ROUND(COALESCE(SUM(o.total_amount), 0), 2) AS total_spend,
    CASE
        WHEN COALESCE(SUM(o.total_amount), 0) >= 1500 THEN 'Gold'
        WHEN COALESCE(SUM(o.total_amount), 0) >= 600  THEN 'Silver'
        ELSE 'Bronze'
    END AS loyalty_tier
FROM Customer cu
LEFT JOIN Orders o
    ON cu.customer_id = o.customer_id AND o.status <> 'cancelled'
GROUP BY cu.customer_id, cu.name, cu.email, cu.role, cu.department;

-- Sample SELECTs from each view:
-- SELECT * FROM v_hourly_orders ORDER BY hour_of_day;
-- SELECT * FROM v_stall_performance ORDER BY total_revenue DESC;
-- SELECT * FROM v_order_details ORDER BY order_time DESC LIMIT 10;
-- SELECT loyalty_tier, COUNT(*) AS customers FROM v_customer_loyalty GROUP BY loyalty_tier;

-- 5. Live queue & rush meter per stall (polled every 10s on dashboard)
CREATE OR REPLACE VIEW v_current_queue AS
SELECT
    s.stall_id,
    s.name AS stall_name,
    c.canteen_id,
    c.name AS canteen_name,
    COUNT(o.order_id) AS active_orders,
    COALESCE(p.prep_time_min, 5) AS prep_time_min,
    (COALESCE(p.prep_time_min, 5) + COUNT(o.order_id) * 2) AS estimated_wait_min,
    CASE
        WHEN COUNT(o.order_id) >= 6 THEN 'High'
        WHEN COUNT(o.order_id) >= 3 THEN 'Medium'
        ELSE 'Low'
    END AS rush_level
FROM Stall s
JOIN Canteen c ON s.canteen_id = c.canteen_id
LEFT JOIN (
    SELECT stall_id, ROUND(AVG(prep_time_min)) AS prep_time_min
    FROM MenuItem GROUP BY stall_id
) p ON p.stall_id = s.stall_id
LEFT JOIN Orders o
    ON s.stall_id = o.stall_id
   AND o.status IN ('placed', 'preparing')
GROUP BY s.stall_id, s.name, c.canteen_id, c.name, p.prep_time_min;

-- 6. Low-stock alerts view
CREATE OR REPLACE VIEW v_low_stock_alerts AS
SELECT
    m.item_id,
    m.name AS item_name,
    s.stall_id,
    s.name AS stall_name,
    m.stock_qty,
    m.low_stock_threshold,
    m.is_available
FROM MenuItem m
JOIN Stall s ON m.stall_id = s.stall_id
WHERE m.stock_qty <= m.low_stock_threshold OR m.is_available = 0;

-- 7. Loyalty tier view fed by Customer.loyalty_points (awarded via trigger)
CREATE OR REPLACE VIEW v_loyalty_tiers AS
SELECT
    cu.customer_id,
    cu.name,
    cu.email,
    cu.wallet_balance,
    cu.loyalty_points,
    CASE
        WHEN cu.loyalty_points >= 500 THEN 'Platinum'
        WHEN cu.loyalty_points >= 200 THEN 'Gold'
        WHEN cu.loyalty_points >= 75  THEN 'Silver'
        ELSE 'Bronze'
    END AS tier
FROM Customer cu;

-- 8–9. Expose only names and timing for the lab. The definer can inspect
-- the catalog without giving the analyst TRIGGER or procedure execution rights.
CREATE OR REPLACE VIEW v_trigger_catalog AS
SELECT TRIGGER_NAME, ACTION_TIMING, EVENT_MANIPULATION, EVENT_OBJECT_TABLE
FROM information_schema.TRIGGERS
WHERE TRIGGER_SCHEMA = 'campuseats';

CREATE OR REPLACE VIEW v_routine_catalog AS
SELECT ROUTINE_NAME, ROUTINE_TYPE
FROM information_schema.ROUTINES
WHERE ROUTINE_SCHEMA = 'campuseats';
