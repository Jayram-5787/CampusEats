-- ============================================================================
-- CampusEats: Canteen Orders & Peak-Hour Analytics
-- Database Schema (MySQL 8.x, InnoDB)
-- ============================================================================
-- Design notes:
--   * All tables use InnoDB for ACID transactions, row-level locking, and FK support.
--   * utf8mb4_unicode_ci supports full Unicode (names, comments, currency symbols).
--   * ON DELETE / ON UPDATE rules are chosen per relationship semantics:
--       - CASCADE where child rows have no meaning without the parent (OrderItem, Payment, Review).
--       - RESTRICT where deleting a parent with historical orders would corrupt analytics (Customer, Stall, MenuItem).
-- ============================================================================

-- Existing tables are never dropped by this file. Rebuild only via setup.py --reset.
CREATE DATABASE IF NOT EXISTS campuseats
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE campuseats;

-- 1. Customer: students and staff who place orders
CREATE TABLE Customer (
    customer_id INT AUTO_INCREMENT PRIMARY KEY,
    name        VARCHAR(100) NOT NULL,
    email       VARCHAR(150) NOT NULL UNIQUE,
    phone       VARCHAR(20)  NOT NULL,
    role        ENUM('student', 'staff') NOT NULL DEFAULT 'student',
    department  VARCHAR(100) NOT NULL,
    created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- 2. Canteen: physical dining locations on campus
CREATE TABLE Canteen (
    canteen_id INT AUTO_INCREMENT PRIMARY KEY,
    name       VARCHAR(100) NOT NULL UNIQUE,
    location   VARCHAR(150) NOT NULL,
    open_time  TIME NOT NULL,
    close_time TIME NOT NULL,
    CONSTRAINT chk_canteen_hours CHECK (close_time > open_time)
) ENGINE=InnoDB;

-- 3. Stall: individual food counters inside a canteen (Canteen 1:N Stall)
CREATE TABLE Stall (
    stall_id   INT AUTO_INCREMENT PRIMARY KEY,
    canteen_id INT NOT NULL,
    name       VARCHAR(100) NOT NULL,
    cuisine    VARCHAR(80)  NOT NULL,
    CONSTRAINT fk_stall_canteen
        FOREIGN KEY (canteen_id) REFERENCES Canteen(canteen_id)
        ON DELETE RESTRICT ON UPDATE CASCADE,
    UNIQUE KEY uq_stall_per_canteen (canteen_id, name)
) ENGINE=InnoDB;

-- 4. Category: food categories (Beverages, South Indian, Snacks, etc.)
CREATE TABLE Category (
    category_id INT AUTO_INCREMENT PRIMARY KEY,
    name        VARCHAR(80) NOT NULL UNIQUE
) ENGINE=InnoDB;

-- 5. MenuItem: dishes sold by a stall (Stall 1:N MenuItem, Category 1:N MenuItem)
CREATE TABLE MenuItem (
    item_id       INT AUTO_INCREMENT PRIMARY KEY,
    stall_id      INT NOT NULL,
    category_id   INT NOT NULL,
    name          VARCHAR(120) NOT NULL,
    price         DECIMAL(8,2) NOT NULL,
    prep_time_min INT NOT NULL DEFAULT 5,
    is_available  TINYINT(1) NOT NULL DEFAULT 1,
    CONSTRAINT chk_menuitem_price CHECK (price > 0),
    CONSTRAINT chk_menuitem_prep  CHECK (prep_time_min > 0),
    CONSTRAINT fk_menuitem_stall
        FOREIGN KEY (stall_id) REFERENCES Stall(stall_id)
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_menuitem_category
        FOREIGN KEY (category_id) REFERENCES Category(category_id)
        ON DELETE RESTRICT ON UPDATE CASCADE,
    INDEX idx_menuitem_stall_avail (stall_id, is_available)
) ENGINE=InnoDB;

-- 6. Orders: customer orders at a specific stall
--    Note: total_amount is a deliberate denormalization maintained by triggers on OrderItem.
--    Note: order_hour is a STORED generated column so peak-hour queries can use an index
--          (since HOUR(order_time) in a WHERE/GROUP BY cannot use a plain index on order_time).
CREATE TABLE Orders (
    order_id     INT AUTO_INCREMENT PRIMARY KEY,
    customer_id  INT NOT NULL,
    stall_id     INT NOT NULL,
    order_time   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    pickup_time  DATETIME NULL,
    status       ENUM('placed', 'preparing', 'ready', 'completed', 'cancelled') NOT NULL DEFAULT 'placed',
    total_amount DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    order_hour   TINYINT GENERATED ALWAYS AS (HOUR(order_time)) STORED,
    CONSTRAINT chk_orders_total CHECK (total_amount >= 0),
    CONSTRAINT fk_orders_customer
        FOREIGN KEY (customer_id) REFERENCES Customer(customer_id)
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_orders_stall
        FOREIGN KEY (stall_id) REFERENCES Stall(stall_id)
        ON DELETE RESTRICT ON UPDATE CASCADE,
    INDEX idx_orders_time (order_time),
    INDEX idx_orders_stall (stall_id),
    INDEX idx_orders_hour (order_hour),
    INDEX idx_orders_customer_time (customer_id, order_time),
    INDEX idx_orders_status (status)
) ENGINE=InnoDB;

-- 7. OrderItem: junction table resolving Orders M:N MenuItem
--    unit_price is stored here intentionally so historical orders keep the price at purchase time.
CREATE TABLE OrderItem (
    order_id   INT NOT NULL,
    item_id    INT NOT NULL,
    quantity   INT NOT NULL,
    unit_price DECIMAL(8,2) NOT NULL,
    PRIMARY KEY (order_id, item_id),
    CONSTRAINT chk_orderitem_qty   CHECK (quantity > 0),
    CONSTRAINT chk_orderitem_price CHECK (unit_price > 0),
    CONSTRAINT fk_orderitem_order
        FOREIGN KEY (order_id) REFERENCES Orders(order_id)
        ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT fk_orderitem_item
        FOREIGN KEY (item_id) REFERENCES MenuItem(item_id)
        ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB;

-- 8. Payment: at most one payment per order (UNIQUE on order_id)
CREATE TABLE Payment (
    payment_id INT AUTO_INCREMENT PRIMARY KEY,
    order_id   INT NOT NULL UNIQUE,
    method     ENUM('upi', 'card', 'cash', 'wallet') NOT NULL,
    amount     DECIMAL(10,2) NOT NULL,
    paid_at    DATETIME NULL,
    status     ENUM('pending', 'paid', 'failed', 'refunded') NOT NULL DEFAULT 'pending',
    CONSTRAINT chk_payment_amount CHECK (amount >= 0),
    CONSTRAINT fk_payment_order
        FOREIGN KEY (order_id) REFERENCES Orders(order_id)
        ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB;

-- 9. Review: 1:0..1 with Orders (UNIQUE on order_id enforces at most one review per order)
CREATE TABLE Review (
    review_id  INT AUTO_INCREMENT PRIMARY KEY,
    order_id   INT NOT NULL UNIQUE,
    rating     TINYINT NOT NULL,
    comment    VARCHAR(500) NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT chk_review_rating CHECK (rating BETWEEN 1 AND 5),
    CONSTRAINT fk_review_order
        FOREIGN KEY (order_id) REFERENCES Orders(order_id)
        ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB;

-- 10. Supporting table: price_history (populated by AFTER UPDATE trigger on MenuItem)
CREATE TABLE price_history (
    history_id INT AUTO_INCREMENT PRIMARY KEY,
    item_id    INT NOT NULL,
    old_price  DECIMAL(8,2) NOT NULL,
    new_price  DECIMAL(8,2) NOT NULL,
    changed_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_price_history_item
        FOREIGN KEY (item_id) REFERENCES MenuItem(item_id)
        ON DELETE CASCADE ON UPDATE CASCADE,
    INDEX idx_price_history_item (item_id, changed_at)
) ENGINE=InnoDB;

-- 11. Supporting table: audit_log (populated by AFTER UPDATE trigger on Orders)
CREATE TABLE audit_log (
    log_id     INT AUTO_INCREMENT PRIMARY KEY,
    order_id   INT NOT NULL,
    action     VARCHAR(50) NOT NULL,
    old_status VARCHAR(20) NULL,
    new_status VARCHAR(20) NOT NULL,
    logged_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_audit_order
        FOREIGN KEY (order_id) REFERENCES Orders(order_id)
        ON DELETE CASCADE ON UPDATE CASCADE,
    INDEX idx_audit_order (order_id, logged_at)
) ENGINE=InnoDB;

-- ============================================================================
-- EXTENSIONS: Wallet, Loyalty Points, Stock Tracking, Coupons & Favourites
-- ============================================================================

-- Add wallet_balance and loyalty_points to Customer
ALTER TABLE Customer
    ADD COLUMN wallet_balance DECIMAL(10,2) NOT NULL DEFAULT 500.00,
    ADD COLUMN loyalty_points INT NOT NULL DEFAULT 0;

-- Add stock_qty and low_stock_threshold to MenuItem
ALTER TABLE MenuItem
    ADD COLUMN stock_qty INT NOT NULL DEFAULT 50,
    ADD COLUMN low_stock_threshold INT NOT NULL DEFAULT 10;

-- Add coupon_code and discount_amount to Orders
ALTER TABLE Orders
    ADD COLUMN coupon_code VARCHAR(32) NULL,
    ADD COLUMN discount_amount DECIMAL(10,2) NOT NULL DEFAULT 0.00;

-- 12. Coupon table (for promotional discounts validated inside transactions)
CREATE TABLE Coupon (
    coupon_code    VARCHAR(32) PRIMARY KEY,
    discount_type  ENUM('percent', 'flat') NOT NULL,
    discount_value DECIMAL(10,2) NOT NULL CHECK (discount_value > 0),
    min_order      DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    max_uses       INT NOT NULL DEFAULT 100,
    used_count     INT NOT NULL DEFAULT 0,
    expires_at     DATETIME NOT NULL,
    is_active      TINYINT(1) NOT NULL DEFAULT 1
) ENGINE=InnoDB;

-- 13. CouponRedemption table (prevents duplicate redemptions per order)
CREATE TABLE CouponRedemption (
    redemption_id    INT AUTO_INCREMENT PRIMARY KEY,
    coupon_code      VARCHAR(32) NOT NULL,
    order_id         INT NOT NULL,
    customer_id      INT NOT NULL,
    discount_applied DECIMAL(10,2) NOT NULL,
    redeemed_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_coupon_order (coupon_code, order_id),
    CONSTRAINT fk_redemption_coupon   FOREIGN KEY (coupon_code) REFERENCES Coupon(coupon_code) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_redemption_order    FOREIGN KEY (order_id)    REFERENCES Orders(order_id)    ON DELETE CASCADE  ON UPDATE CASCADE,
    CONSTRAINT fk_redemption_customer FOREIGN KEY (customer_id) REFERENCES Customer(customer_id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB;

-- 14. Favourite table (many-to-many Customer <-> MenuItem)
CREATE TABLE Favourite (
    customer_id INT NOT NULL,
    item_id     INT NOT NULL,
    created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (customer_id, item_id),
    CONSTRAINT fk_fav_customer FOREIGN KEY (customer_id) REFERENCES Customer(customer_id) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT fk_fav_item     FOREIGN KEY (item_id)     REFERENCES MenuItem(item_id)     ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB;

-- 15. WalletTransaction table (atomic ledger for wallet debits/credits/refunds)
CREATE TABLE WalletTransaction (
    tx_id       INT AUTO_INCREMENT PRIMARY KEY,
    customer_id INT NOT NULL,
    order_id    INT NULL,
    amount      DECIMAL(10,2) NOT NULL,
    tx_type     ENUM('debit', 'credit', 'refund') NOT NULL,
    description VARCHAR(200) NOT NULL,
    created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_wtx_customer FOREIGN KEY (customer_id) REFERENCES Customer(customer_id) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT fk_wtx_order    FOREIGN KEY (order_id)    REFERENCES Orders(order_id)    ON DELETE SET NULL ON UPDATE CASCADE,
    INDEX idx_wtx_customer (customer_id, created_at)
) ENGINE=InnoDB;
