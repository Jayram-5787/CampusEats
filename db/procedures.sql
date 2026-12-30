-- ============================================================================
-- CampusEats — Stored Procedures & Functions (db/procedures.sql)
-- ============================================================================

USE campuseats;

DELIMITER $$

-- ----------------------------------------------------------------------------
-- Function: get_estimated_wait(stall_id)
-- Why: Estimates wait time (minutes) from active queue depth at the stall.
-- ----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS get_estimated_wait$$
CREATE FUNCTION get_estimated_wait(p_stall_id INT)
RETURNS INT
READS SQL DATA
BEGIN
    DECLARE v_active_orders INT DEFAULT 0;

    SELECT COUNT(*)
      INTO v_active_orders
      FROM Orders
     WHERE stall_id = p_stall_id
       AND status IN ('placed', 'preparing');

    -- Base 5 min prep + 3 min per active order in queue
    RETURN 5 + (v_active_orders * 3);
END$$

-- ----------------------------------------------------------------------------
-- Procedure: place_order
-- Why: Wraps order creation, OrderItem insertion (via JSON_TABLE), and Payment
--      recording in a single ACID transaction. If any step fails (e.g., an
--      unavailable item triggers SIGNAL 45000), the entire transaction rolls back
--      cleanly so no partial Orders row is left behind.
--
-- p_items JSON format: '[{"item_id": 1, "quantity": 2}, {"item_id": 5, "quantity": 1}]'
-- ----------------------------------------------------------------------------
DROP PROCEDURE IF EXISTS place_order$$
CREATE PROCEDURE place_order(
    IN  p_customer_id    INT,
    IN  p_stall_id       INT,
    IN  p_items          JSON,
    IN  p_payment_method VARCHAR(20),
    OUT p_new_order_id   INT
)
BEGIN
    DECLARE v_total DECIMAL(10,2) DEFAULT 0.00;
    DECLARE v_wait_min INT DEFAULT 5;

    DECLARE EXIT HANDLER FOR SQLEXCEPTION
    BEGIN
        ROLLBACK;
        RESIGNAL;
    END;

    START TRANSACTION;

    SET v_wait_min = get_estimated_wait(p_stall_id);

    -- 1. Create the order header
    INSERT INTO Orders (customer_id, stall_id, order_time, pickup_time, status, total_amount)
    VALUES (
        p_customer_id,
        p_stall_id,
        NOW(),
        DATE_ADD(NOW(), INTERVAL v_wait_min MINUTE),
        'placed',
        0.00
    );

    SET p_new_order_id = LAST_INSERT_ID();

    -- 2. Parse JSON array and insert OrderItem rows.
    --    trg_orderitem_before_insert validates is_available=1 and sets unit_price.
    --    trg_orderitem_after_insert updates Orders.total_amount.
    INSERT INTO OrderItem (order_id, item_id, quantity, unit_price)
    SELECT
        p_new_order_id,
        jt.item_id,
        jt.quantity,
        1.00  -- overwritten by trg_orderitem_before_insert
    FROM JSON_TABLE(
        p_items,
        '$[*]' COLUMNS (
            item_id  INT PATH '$.item_id',
            quantity INT PATH '$.quantity'
        )
    ) AS jt;

    -- 3. Read computed total_amount and create Payment
    SELECT total_amount INTO v_total
      FROM Orders
     WHERE order_id = p_new_order_id;

    INSERT INTO Payment (order_id, method, amount, paid_at, status)
    VALUES (p_new_order_id, p_payment_method, v_total, NOW(), 'paid');

    COMMIT;
END$$

-- ----------------------------------------------------------------------------
-- Procedure: cancel_order
-- Why: Atomically cancels an order (if not already completed/cancelled) and
--      marks its payment as refunded.
-- ----------------------------------------------------------------------------
DROP PROCEDURE IF EXISTS cancel_order$$
CREATE PROCEDURE cancel_order(IN p_order_id INT)
BEGIN
    DECLARE v_status VARCHAR(20);
    DECLARE v_customer_id INT;
    DECLARE v_coupon_code VARCHAR(32);
    DECLARE v_refund DECIMAL(10,2);

    DECLARE EXIT HANDLER FOR SQLEXCEPTION
    BEGIN
        ROLLBACK;
        RESIGNAL;
    END;

    START TRANSACTION;

    SELECT status, customer_id, coupon_code
      INTO v_status, v_customer_id, v_coupon_code
      FROM Orders
     WHERE order_id = p_order_id
     FOR UPDATE;

    IF v_status IS NULL THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Order not found.';
    END IF;

    IF v_status IN ('completed', 'cancelled') THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'Cannot cancel an order that is already completed or cancelled.';
    END IF;

    UPDATE Orders
       SET status = 'cancelled',
           pickup_time = NULL
     WHERE order_id = p_order_id;

    -- The order lock ensures a repeat cancellation cannot restore these twice.
    UPDATE MenuItem AS m JOIN OrderItem AS oi ON m.item_id = oi.item_id
       SET m.is_available = IF(m.stock_qty = 0, 1, m.is_available),
           m.stock_qty = m.stock_qty + oi.quantity
     WHERE oi.order_id = p_order_id;

    IF v_coupon_code IS NOT NULL THEN
        UPDATE Coupon SET used_count = GREATEST(used_count - 1, 0)
         WHERE coupon_code = v_coupon_code;
    END IF;

    -- Only credit money that was actually debited. Seeded historical tickets
    -- may have wallet as the payment label but no corresponding ledger entry.
    SELECT COALESCE(SUM(amount), 0) INTO v_refund
      FROM WalletTransaction
     WHERE order_id = p_order_id AND customer_id = v_customer_id AND tx_type = 'debit';
    IF v_refund > 0 THEN
        UPDATE Customer SET wallet_balance = wallet_balance + v_refund
         WHERE customer_id = v_customer_id;
        INSERT INTO WalletTransaction (customer_id, order_id, amount, tx_type, description)
        VALUES (v_customer_id, p_order_id, v_refund, 'refund', CONCAT('Refund for Order #', p_order_id));
    END IF;

    UPDATE Payment
       SET status = 'refunded'
     WHERE order_id = p_order_id
       AND status = 'paid';

    COMMIT;
END$$

-- ----------------------------------------------------------------------------
-- Procedure: place_order_v2
-- Why: Extends place_order with (1) pessimistic locking (SELECT ... FOR UPDATE)
--      on Coupon to prevent race-condition over-redemption, and (2) atomic
--      wallet debit that rolls back the entire order on insufficient balance.
-- ----------------------------------------------------------------------------
DROP PROCEDURE IF EXISTS place_order_v2$$
CREATE PROCEDURE place_order_v2(
    IN  p_customer_id    INT,
    IN  p_stall_id       INT,
    IN  p_items          JSON,
    IN  p_payment_method VARCHAR(20),
    IN  p_coupon_code    VARCHAR(32),
    OUT p_new_order_id   INT
)
BEGIN
    DECLARE v_total        DECIMAL(10,2) DEFAULT 0.00;
    DECLARE v_discount     DECIMAL(10,2) DEFAULT 0.00;
    DECLARE v_final_total  DECIMAL(10,2) DEFAULT 0.00;
    DECLARE v_wait_min     INT DEFAULT 5;
    DECLARE v_wallet       DECIMAL(10,2) DEFAULT 0.00;

    DECLARE v_c_type       VARCHAR(10);
    DECLARE v_c_val        DECIMAL(10,2);
    DECLARE v_c_min        DECIMAL(10,2);
    DECLARE v_c_max        INT;
    DECLARE v_c_used       INT;
    DECLARE v_c_exp        DATETIME;
    DECLARE v_c_active     TINYINT(1);

    DECLARE EXIT HANDLER FOR SQLEXCEPTION
    BEGIN
        ROLLBACK;
        RESIGNAL;
    END;

    START TRANSACTION;

    SET v_wait_min = get_estimated_wait(p_stall_id);

    INSERT INTO Orders (customer_id, stall_id, order_time, pickup_time, status, total_amount)
    VALUES (p_customer_id, p_stall_id, NOW(), DATE_ADD(NOW(), INTERVAL v_wait_min MINUTE), 'placed', 0.00);

    SET p_new_order_id = LAST_INSERT_ID();

    INSERT INTO OrderItem (order_id, item_id, quantity, unit_price)
    SELECT p_new_order_id, jt.item_id, jt.quantity, 1.00
    FROM JSON_TABLE(
        p_items,
        '$[*]' COLUMNS (
            item_id  INT PATH '$.item_id',
            quantity INT PATH '$.quantity'
        )
    ) AS jt;

    SELECT total_amount INTO v_total FROM Orders WHERE order_id = p_new_order_id;

    -- Coupon validation & application with row-level lock (SELECT ... FOR UPDATE)
    IF p_coupon_code IS NOT NULL AND TRIM(p_coupon_code) <> '' THEN
        SELECT discount_type, discount_value, min_order, max_uses, used_count, expires_at, is_active
          INTO v_c_type, v_c_val, v_c_min, v_c_max, v_c_used, v_c_exp, v_c_active
          FROM Coupon
         WHERE coupon_code = TRIM(p_coupon_code)
           FOR UPDATE;

        IF v_c_active IS NULL OR v_c_active = 0 THEN
            SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Invalid or inactive coupon code.';
        END IF;
        IF v_c_exp <= NOW() THEN
            SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Coupon has expired.';
        END IF;
        IF v_c_used >= v_c_max THEN
            SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Coupon usage limit reached.';
        END IF;
        IF v_total < v_c_min THEN
            SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Order total does not meet coupon minimum.';
        END IF;

        IF v_c_type = 'percent' THEN
            SET v_discount = ROUND(v_total * (v_c_val / 100.0), 2);
        ELSE
            SET v_discount = LEAST(v_c_val, v_total);
        END IF;

        UPDATE Coupon SET used_count = used_count + 1 WHERE coupon_code = TRIM(p_coupon_code);

        INSERT INTO CouponRedemption (coupon_code, order_id, customer_id, discount_applied)
        VALUES (TRIM(p_coupon_code), p_new_order_id, p_customer_id, v_discount);

        UPDATE Orders
           SET coupon_code = TRIM(p_coupon_code),
               discount_amount = v_discount
         WHERE order_id = p_new_order_id;
    END IF;

    SET v_final_total = GREATEST(v_total - v_discount, 0.00);

    -- Atomic wallet debit with row-level lock
    IF p_payment_method = 'wallet' THEN
        SELECT wallet_balance INTO v_wallet
          FROM Customer
         WHERE customer_id = p_customer_id
           FOR UPDATE;

        IF v_wallet < v_final_total THEN
            SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Insufficient wallet balance. Order rolled back.';
        END IF;

        UPDATE Customer
           SET wallet_balance = wallet_balance - v_final_total
         WHERE customer_id = p_customer_id;

        INSERT INTO WalletTransaction (customer_id, order_id, amount, tx_type, description)
        VALUES (p_customer_id, p_new_order_id, v_final_total, 'debit', CONCAT('Payment for Order #', p_new_order_id));
    END IF;

    INSERT INTO Payment (order_id, method, amount, paid_at, status)
    VALUES (p_new_order_id, p_payment_method, v_final_total, NOW(), 'paid');

    COMMIT;
END$$

DELIMITER ;
