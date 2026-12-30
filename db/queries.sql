-- ============================================================================
-- CampusEats — Analytics & DBMS Concept Queries
-- Each query is commented with its purpose and the DBMS concept it demonstrates.
-- ============================================================================

USE campuseats;

-- ----------------------------------------------------------------------------
-- 1. Peak Hours Analysis
-- Concept: Aggregation (COUNT, SUM, GROUP BY, ORDER BY) + Generated Column (order_hour)
-- Purpose: Identify busiest hours of the day by order count and revenue.
-- ----------------------------------------------------------------------------
SELECT
    order_hour AS hour_of_day,
    COUNT(*) AS total_orders,
    ROUND(SUM(total_amount), 2) AS total_revenue
FROM Orders
WHERE status <> 'cancelled'
GROUP BY order_hour
ORDER BY total_orders DESC;

-- ----------------------------------------------------------------------------
-- 2. Top-Selling Menu Items
-- Concept: Multi-table INNER JOIN + Aggregation + LIMIT
-- Purpose: Find the top 10 most-ordered items across all stalls.
-- ----------------------------------------------------------------------------
SELECT
    m.item_id,
    m.name AS item_name,
    s.name AS stall_name,
    c.name AS canteen_name,
    SUM(oi.quantity) AS total_qty_sold,
    ROUND(SUM(oi.quantity * oi.unit_price), 2) AS item_revenue
FROM OrderItem oi
JOIN Orders o    ON oi.order_id = o.order_id
JOIN MenuItem m  ON oi.item_id = m.item_id
JOIN Stall s     ON m.stall_id = s.stall_id
JOIN Canteen c   ON s.canteen_id = c.canteen_id
WHERE o.status <> 'cancelled'
GROUP BY m.item_id, m.name, s.name, c.name
ORDER BY total_qty_sold DESC
LIMIT 10;

-- ----------------------------------------------------------------------------
-- 3. Revenue per Stall per Canteen (with HAVING filter)
-- Concept: Multi-table JOIN + GROUP BY + HAVING
-- Purpose: List stalls generating above Rs. 5,000 in revenue.
-- ----------------------------------------------------------------------------
SELECT
    c.name AS canteen_name,
    s.name AS stall_name,
    s.cuisine,
    COUNT(o.order_id) AS completed_orders,
    ROUND(SUM(o.total_amount), 2) AS total_revenue
FROM Stall s
JOIN Canteen c ON s.canteen_id = c.canteen_id
JOIN Orders o  ON s.stall_id = o.stall_id
WHERE o.status <> 'cancelled'
GROUP BY c.name, s.stall_id, s.name, s.cuisine
HAVING SUM(o.total_amount) > 5000
ORDER BY total_revenue DESC;

-- ----------------------------------------------------------------------------
-- 4. High-Spending Customers
-- Concept: Non-correlated Subquery in HAVING
-- Purpose: Find customers whose total spend exceeds the average customer spend.
-- ----------------------------------------------------------------------------
SELECT
    cu.customer_id,
    cu.name,
    cu.role,
    cu.department,
    COUNT(o.order_id) AS order_count,
    ROUND(SUM(o.total_amount), 2) AS total_spend
FROM Customer cu
JOIN Orders o ON cu.customer_id = o.customer_id
WHERE o.status <> 'cancelled'
GROUP BY cu.customer_id, cu.name, cu.role, cu.department
HAVING SUM(o.total_amount) > (
    SELECT AVG(cust_total)
    FROM (
        SELECT SUM(total_amount) AS cust_total
        FROM Orders
        WHERE status <> 'cancelled'
        GROUP BY customer_id
    ) AS avg_sub
)
ORDER BY total_spend DESC;

-- ----------------------------------------------------------------------------
-- 5. Busiest Hour for Each Stall
-- Concept: Correlated Subquery
-- Purpose: For each stall, find the single hour with the highest order count.
-- ----------------------------------------------------------------------------
SELECT
    s.stall_id,
    s.name AS stall_name,
    o1.order_hour AS busiest_hour,
    COUNT(*) AS orders_in_hour
FROM Orders o1
JOIN Stall s ON o1.stall_id = s.stall_id
WHERE o1.status <> 'cancelled'
GROUP BY s.stall_id, s.name, o1.order_hour
HAVING COUNT(*) = (
    SELECT MAX(hourly_cnt)
    FROM (
        SELECT COUNT(*) AS hourly_cnt
        FROM Orders o2
        WHERE o2.stall_id = s.stall_id
          AND o2.status <> 'cancelled'
        GROUP BY o2.order_hour
    ) AS stall_hours
)
ORDER BY s.stall_id;

-- ----------------------------------------------------------------------------
-- 6a. Item Popularity Rank Within Each Stall
-- Concept: Window Function (DENSE_RANK() OVER (PARTITION BY ... ORDER BY ...))
-- Purpose: Rank menu items within each stall by total quantity sold.
-- ----------------------------------------------------------------------------
SELECT
    s.name AS stall_name,
    m.name AS item_name,
    SUM(oi.quantity) AS qty_sold,
    DENSE_RANK() OVER (
        PARTITION BY s.stall_id
        ORDER BY SUM(oi.quantity) DESC
    ) AS stall_rank
FROM OrderItem oi
JOIN Orders o   ON oi.order_id = o.order_id
JOIN MenuItem m ON oi.item_id = m.item_id
JOIN Stall s    ON m.stall_id = s.stall_id
WHERE o.status <> 'cancelled'
GROUP BY s.stall_id, s.name, m.item_id, m.name
ORDER BY s.name, stall_rank;

-- ----------------------------------------------------------------------------
-- 6b. Running Total of Daily Revenue
-- Concept: Window Function (SUM() OVER (ORDER BY ...))
-- Purpose: Track cumulative campus canteen revenue day by day.
-- ----------------------------------------------------------------------------
SELECT
    DATE(order_time) AS order_date,
    COUNT(*) AS daily_orders,
    ROUND(SUM(total_amount), 2) AS daily_revenue,
    ROUND(SUM(SUM(total_amount)) OVER (ORDER BY DATE(order_time)), 2) AS running_total_revenue
FROM Orders
WHERE status <> 'cancelled'
GROUP BY DATE(order_time)
ORDER BY order_date;

-- ----------------------------------------------------------------------------
-- 7. Day-of-Week x Hour Heatmap
-- Concept: Date/Time Functions (DAYOFWEEK, DAYNAME, HOUR) + 2D Grouping
-- Purpose: Power the dashboard heatmap showing rush hours across the week.
-- ----------------------------------------------------------------------------
SELECT
    DAYOFWEEK(order_time) AS day_num,
    DAYNAME(order_time) AS day_name,
    order_hour AS hour_of_day,
    COUNT(*) AS order_count
FROM Orders
WHERE status <> 'cancelled'
GROUP BY DAYOFWEEK(order_time), DAYNAME(order_time), order_hour
ORDER BY day_num, hour_of_day;

-- ----------------------------------------------------------------------------
-- 8. Average Wait Time per Stall and Hour
-- Concept: TIMESTAMPDIFF + Aggregation
-- Purpose: Measure queue/prep wait time (minutes) between order_time and pickup_time.
-- ----------------------------------------------------------------------------
SELECT
    s.stall_id,
    s.name AS stall_name,
    o.order_hour AS hour_of_day,
    COUNT(*) AS sample_orders,
    ROUND(AVG(TIMESTAMPDIFF(MINUTE, o.order_time, o.pickup_time)), 1) AS avg_wait_min
FROM Orders o
JOIN Stall s ON o.stall_id = s.stall_id
WHERE o.status = 'completed'
  AND o.pickup_time IS NOT NULL
GROUP BY s.stall_id, s.name, o.order_hour
ORDER BY s.stall_id, o.order_hour;

-- ----------------------------------------------------------------------------
-- 9. Least Crowded Hour per Stall ("Best Time to Order")
-- Concept: Window Function (ROW_NUMBER() OVER (PARTITION BY ...)) + CTE
-- Purpose: Recommend the quietest operating hour for any given stall.
-- ----------------------------------------------------------------------------
WITH StallHourly AS (
    SELECT
        s.stall_id,
        s.name AS stall_name,
        o.order_hour,
        COUNT(*) AS order_count,
        ROUND(AVG(TIMESTAMPDIFF(MINUTE, o.order_time, o.pickup_time)), 1) AS avg_wait_min,
        ROW_NUMBER() OVER (
            PARTITION BY s.stall_id
            ORDER BY COUNT(*) ASC, AVG(TIMESTAMPDIFF(MINUTE, o.order_time, o.pickup_time)) ASC
        ) AS rn
    FROM Orders o
    JOIN Stall s ON o.stall_id = s.stall_id
    WHERE o.status = 'completed'
      AND o.pickup_time IS NOT NULL
    GROUP BY s.stall_id, s.name, o.order_hour
)
SELECT stall_id, stall_name, order_hour AS best_hour, order_count, avg_wait_min
FROM StallHourly
WHERE rn = 1
ORDER BY stall_id;

-- ----------------------------------------------------------------------------
-- 10. Customer Loyalty Tier Classification
-- Concept: Conditional Logic (CASE WHEN) + LEFT JOIN
-- Purpose: Segment customers into Bronze / Silver / Gold tiers by total spend.
-- ----------------------------------------------------------------------------
SELECT
    cu.customer_id,
    cu.name,
    cu.role,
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
GROUP BY cu.customer_id, cu.name, cu.role
ORDER BY total_spend DESC;

-- ----------------------------------------------------------------------------
-- 11a. Customers Who Never Left a Review
-- Concept: NOT EXISTS (Anti-join)
-- Purpose: Identify customers who have placed orders but never submitted a review.
-- ----------------------------------------------------------------------------
SELECT
    cu.customer_id,
    cu.name,
    cu.email
FROM Customer cu
WHERE EXISTS (
    SELECT 1 FROM Orders o WHERE o.customer_id = cu.customer_id
)
AND NOT EXISTS (
    SELECT 1
    FROM Orders o
    JOIN Review r ON o.order_id = r.order_id
    WHERE o.customer_id = cu.customer_id
)
ORDER BY cu.name;

-- ----------------------------------------------------------------------------
-- 11b. Menu Items Never Ordered
-- Concept: LEFT JOIN ... IS NULL (Anti-join)
-- Purpose: Find dead-stock menu items with zero orders for menu optimization.
-- ----------------------------------------------------------------------------
SELECT
    m.item_id,
    m.name AS item_name,
    s.name AS stall_name,
    m.price,
    m.is_available
FROM MenuItem m
JOIN Stall s ON m.stall_id = s.stall_id
LEFT JOIN OrderItem oi ON m.item_id = oi.item_id
WHERE oi.item_id IS NULL
ORDER BY s.name, m.name;

-- ----------------------------------------------------------------------------
-- 12. Combined Activity Feed (Orders & Reviews)
-- Concept: CTE (WITH) + UNION ALL
-- Purpose: Produce a unified recent activity stream of orders and reviews.
-- ----------------------------------------------------------------------------
WITH RecentEvents AS (
    SELECT
        'ORDER' AS event_type,
        o.order_id AS ref_id,
        o.order_time AS event_time,
        CONCAT('Order #', o.order_id, ' (', o.status, ') - Rs. ', o.total_amount) AS summary
    FROM Orders o
    UNION ALL
    SELECT
        'REVIEW' AS event_type,
        r.review_id AS ref_id,
        r.created_at AS event_time,
        CONCAT('Review for Order #', r.order_id, ' - ', r.rating, '/5') AS summary
    FROM Review r
)
SELECT event_type, ref_id, event_time, summary
FROM RecentEvents
ORDER BY event_time DESC
LIMIT 20;
