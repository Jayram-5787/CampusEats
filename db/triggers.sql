-- ============================================================================
-- CampusEats — Triggers (db/triggers.sql)
-- Triggers enforce business rules and maintain derived/audit data at the DB layer,
-- regardless of which application or SQL client modifies the tables.
-- ============================================================================

USE campuseats;

DELIMITER $$

-- ----------------------------------------------------------------------------
-- 1. BEFORE INSERT on OrderItem
-- Why:
--   (a) Prevent ordering unavailable items (is_available = 0) at the DB level.
--   (b) Auto-fill unit_price from MenuItem.price so historical orders preserve
--       the exact price at purchase time and cannot be tampered with by clients.
-- ----------------------------------------------------------------------------
DROP TRIGGER IF EXISTS trg_orderitem_before_insert$$
CREATE TRIGGER trg_orderitem_before_insert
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
END$$

-- ----------------------------------------------------------------------------
-- 2a. AFTER INSERT on OrderItem
-- Why: Keep denormalized Orders.total_amount synchronized with OrderItem rows.
-- ----------------------------------------------------------------------------
DROP TRIGGER IF EXISTS trg_orderitem_after_insert$$
CREATE TRIGGER trg_orderitem_after_insert
AFTER INSERT ON OrderItem
FOR EACH ROW
BEGIN
    UPDATE Orders
       SET total_amount = (
           SELECT COALESCE(SUM(quantity * unit_price), 0.00)
             FROM OrderItem
            WHERE order_id = NEW.order_id
       )
     WHERE order_id = NEW.order_id;
END$$

-- ----------------------------------------------------------------------------
-- 2b. AFTER UPDATE on OrderItem
-- ----------------------------------------------------------------------------
DROP TRIGGER IF EXISTS trg_orderitem_after_update$$
CREATE TRIGGER trg_orderitem_after_update
AFTER UPDATE ON OrderItem
FOR EACH ROW
BEGIN
    UPDATE Orders
       SET total_amount = (
           SELECT COALESCE(SUM(quantity * unit_price), 0.00)
             FROM OrderItem
            WHERE order_id = NEW.order_id
       )
     WHERE order_id = NEW.order_id;
END$$

-- ----------------------------------------------------------------------------
-- 2c. AFTER DELETE on OrderItem
-- ----------------------------------------------------------------------------
DROP TRIGGER IF EXISTS trg_orderitem_after_delete$$
CREATE TRIGGER trg_orderitem_after_delete
AFTER DELETE ON OrderItem
FOR EACH ROW
BEGIN
    UPDATE Orders
       SET total_amount = (
           SELECT COALESCE(SUM(quantity * unit_price), 0.00)
             FROM OrderItem
            WHERE order_id = OLD.order_id
       )
     WHERE order_id = OLD.order_id;
END$$

-- ----------------------------------------------------------------------------
-- 3. AFTER UPDATE on MenuItem
-- Why: Maintain an immutable audit trail of menu price changes in price_history.
-- ----------------------------------------------------------------------------
DROP TRIGGER IF EXISTS trg_menuitem_price_audit$$
CREATE TRIGGER trg_menuitem_price_audit
AFTER UPDATE ON MenuItem
FOR EACH ROW
BEGIN
    IF OLD.price <> NEW.price THEN
        INSERT INTO price_history (item_id, old_price, new_price, changed_at)
        VALUES (NEW.item_id, OLD.price, NEW.price, NOW());
    END IF;
END$$

-- ----------------------------------------------------------------------------
-- 4. AFTER UPDATE on Orders
-- Why: Log every order status transition into audit_log for accountability.
-- ----------------------------------------------------------------------------
DROP TRIGGER IF EXISTS trg_orders_status_audit$$
CREATE TRIGGER trg_orders_status_audit
AFTER UPDATE ON Orders
FOR EACH ROW
BEGIN
    IF OLD.status <> NEW.status THEN
        INSERT INTO audit_log (order_id, action, old_status, new_status, logged_at)
        VALUES (NEW.order_id, 'STATUS_CHANGE', OLD.status, NEW.status, NOW());
    END IF;
END$$

-- 7. AFTER INSERT on OrderItem: decrement stock_qty & mark unavailable at 0
--    Why: Keeps inventory accurate in real time without relying on app code.
DROP TRIGGER IF EXISTS trg_orderitem_stock_decrement$$
CREATE TRIGGER trg_orderitem_stock_decrement
AFTER INSERT ON OrderItem
FOR EACH ROW
BEGIN
    UPDATE MenuItem
       SET is_available = IF(stock_qty = NEW.quantity, 0, is_available),
           stock_qty = stock_qty - NEW.quantity
     WHERE item_id = NEW.item_id;
END$$

-- 8. AFTER UPDATE on Orders: award loyalty points when order is completed
--    Why: Feeds v_loyalty_tiers automatically whenever an order finishes.
DROP TRIGGER IF EXISTS trg_orders_loyalty_award$$
CREATE TRIGGER trg_orders_loyalty_award
AFTER UPDATE ON Orders
FOR EACH ROW
BEGIN
    IF OLD.status <> 'completed' AND NEW.status = 'completed' THEN
        UPDATE Customer
           SET loyalty_points = loyalty_points + FLOOR(NEW.total_amount / 10)
         WHERE customer_id = NEW.customer_id;
    END IF;
END$$

DELIMITER ;
