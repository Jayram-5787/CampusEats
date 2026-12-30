-- ============================================================================
-- CampusEats — EXPLAIN Index Demonstration (db/explain_demo.sql)
-- order_hour is a STORED generated column (HOUR(order_time)) with index idx_orders_hour.
-- The same query is run with the index switched off, then on.
-- ============================================================================

USE campuseats;

-- 1. WITHOUT index (full table scan)
--    Expected: type = ALL | key = NULL | rows ≈ every order
EXPLAIN
SELECT COUNT(*), SUM(total_amount)
FROM Orders IGNORE INDEX (idx_orders_hour)
WHERE order_hour = 13;

-- 2. WITH index (index lookup)
--    Expected: type = ref | key = idx_orders_hour | rows ≈ only the 1 PM orders
EXPLAIN
SELECT COUNT(*), SUM(total_amount)
FROM Orders
WHERE order_hour = 13;

-- Note: MySQL 8 can also match HOUR(order_time) to the generated column's index
-- automatically, so the generated column + index speeds up both forms of the query.
