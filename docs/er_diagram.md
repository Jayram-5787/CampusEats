# CampusEats database diagram

The [MySQL schema](../db/schema.sql) defines 15 tables and 18 foreign keys. Start with Orders, then follow OrderItem to the dishes and Payment to the simulated charge. The Schema page in the app also lets you inspect individual rows.

## Entity relationships

```mermaid
erDiagram
    Customer {
        int customer_id PK
        varchar name
        varchar email UK
        varchar phone
        enum role
        varchar department
        datetime created_at
        decimal wallet_balance
        int loyalty_points
    }

    Canteen {
        int canteen_id PK
        varchar name UK
        varchar location
        time open_time
        time close_time
    }

    Stall {
        int stall_id PK
        int canteen_id FK
        varchar name
        varchar cuisine
    }

    Category {
        int category_id PK
        varchar name UK
    }

    MenuItem {
        int item_id PK
        int stall_id FK
        int category_id FK
        varchar name
        decimal price
        int prep_time_min
        tinyint is_available
        int stock_qty
        int low_stock_threshold
    }

    Orders {
        int order_id PK
        int customer_id FK
        int stall_id FK
        datetime order_time
        datetime pickup_time
        enum status
        decimal total_amount
        tinyint order_hour
        varchar coupon_code
        decimal discount_amount
    }

    OrderItem {
        int order_id PK, FK
        int item_id PK, FK
        int quantity
        decimal unit_price
    }

    Payment {
        int payment_id PK
        int order_id FK, UK
        enum method
        decimal amount
        datetime paid_at
        enum status
    }

    Review {
        int review_id PK
        int order_id FK, UK
        tinyint rating
        varchar comment
        datetime created_at
    }

    price_history {
        int history_id PK
        int item_id FK
        decimal old_price
        decimal new_price
        datetime changed_at
    }

    audit_log {
        int log_id PK
        int order_id FK
        varchar action
        varchar old_status
        varchar new_status
        datetime logged_at
    }

    Coupon {
        varchar coupon_code PK
        enum discount_type
        decimal discount_value
        decimal min_order
        int max_uses
        int used_count
        datetime expires_at
        tinyint is_active
    }

    CouponRedemption {
        int redemption_id PK
        varchar coupon_code FK
        int order_id FK
        int customer_id FK
        decimal discount_applied
        datetime redeemed_at
    }

    Favourite {
        int customer_id PK, FK
        int item_id PK, FK
        datetime created_at
    }

    WalletTransaction {
        int tx_id PK
        int customer_id FK
        int order_id FK
        decimal amount
        enum tx_type
        varchar description
        datetime created_at
    }

    Canteen ||..o{ Stall : houses
    Stall ||..o{ MenuItem : offers
    Category ||..o{ MenuItem : classifies
    Customer ||..o{ Orders : places
    Stall ||..o{ Orders : fulfills
    Orders ||--o{ OrderItem : includes
    MenuItem ||--o{ OrderItem : appears_in
    Orders ||..o| Payment : has
    Orders ||..o| Review : receives
    MenuItem ||..o{ price_history : tracks
    Orders ||..o{ audit_log : logs
    Coupon ||..o{ CouponRedemption : applies_to
    Orders ||..o{ CouponRedemption : uses
    Customer ||..o{ CouponRedemption : redeems
    Customer ||--o{ Favourite : saves
    MenuItem ||--o{ Favourite : appears_in
    Customer ||..o{ WalletTransaction : owns
    Orders |o..o{ WalletTransaction : has
```

## How to read the model

- PK marks a primary key, FK a foreign key and UK a unique column. Multiple PK columns in one table form a single composite key.
- OrderItem pairs an order with a dish. Favourite pairs a customer with a dish. Each pair can occur once.
- A stall name is unique within its canteen. CouponRedemption permits one use of a given coupon per order.
- Each order can have at most one payment and one review. The foreign keys alone do not require either record.
- A wallet credit can exist independently of an order. If the order is deleted, its wallet entry retains a null order ID.
- Orders stores the coupon code for the receipt. CouponRedemption holds the foreign keys to the coupon, order and customer.

## DBML for diagram tools

Copy the block below into a DBML editor to rearrange the diagram. The SQL file defines the defaults, checks, generated values, performance indexes and deletion rules.

```dbml
Enum Customer_role {
  student
  staff
}

Table Customer {
  customer_id int [pk, increment]
  name varchar(100) [not null]
  email varchar(150) [not null, unique]
  phone varchar(20) [not null]
  role Customer_role [not null]
  department varchar(100) [not null]
  created_at datetime [not null]
  wallet_balance decimal(10,2) [not null]
  loyalty_points int [not null]
}

Table Canteen {
  canteen_id int [pk, increment]
  name varchar(100) [not null, unique]
  location varchar(150) [not null]
  open_time time [not null]
  close_time time [not null]
}

Table Stall {
  stall_id int [pk, increment]
  canteen_id int [not null]
  name varchar(100) [not null]
  cuisine varchar(80) [not null]
  indexes {
    (canteen_id, name) [unique]
  }
}

Table Category {
  category_id int [pk, increment]
  name varchar(80) [not null, unique]
}

Table MenuItem {
  item_id int [pk, increment]
  stall_id int [not null]
  category_id int [not null]
  name varchar(120) [not null]
  price decimal(8,2) [not null]
  prep_time_min int [not null]
  is_available tinyint(1) [not null]
  stock_qty int [not null]
  low_stock_threshold int [not null]
}

Enum Orders_status {
  placed
  preparing
  ready
  completed
  cancelled
}

Table Orders {
  order_id int [pk, increment]
  customer_id int [not null]
  stall_id int [not null]
  order_time datetime [not null]
  pickup_time datetime
  status Orders_status [not null]
  total_amount decimal(10,2) [not null]
  order_hour tinyint [note: 'Generated from HOUR(order_time)']
  coupon_code varchar(32)
  discount_amount decimal(10,2) [not null]
}

Table OrderItem {
  order_id int [not null]
  item_id int [not null]
  quantity int [not null]
  unit_price decimal(8,2) [not null]
  indexes {
    (order_id, item_id) [pk]
  }
}

Enum Payment_method {
  upi
  card
  cash
  wallet
}

Enum Payment_status {
  pending
  paid
  failed
  refunded
}

Table Payment {
  payment_id int [pk, increment]
  order_id int [not null, unique]
  method Payment_method [not null]
  amount decimal(10,2) [not null]
  paid_at datetime
  status Payment_status [not null]
}

Table Review {
  review_id int [pk, increment]
  order_id int [not null, unique]
  rating tinyint [not null]
  comment varchar(500)
  created_at datetime [not null]
}

Table price_history {
  history_id int [pk, increment]
  item_id int [not null]
  old_price decimal(8,2) [not null]
  new_price decimal(8,2) [not null]
  changed_at datetime [not null]
}

Table audit_log {
  log_id int [pk, increment]
  order_id int [not null]
  action varchar(50) [not null]
  old_status varchar(20)
  new_status varchar(20) [not null]
  logged_at datetime [not null]
}

Enum Coupon_discount_type {
  percent
  flat
}

Table Coupon {
  coupon_code varchar(32) [pk]
  discount_type Coupon_discount_type [not null]
  discount_value decimal(10,2) [not null]
  min_order decimal(10,2) [not null]
  max_uses int [not null]
  used_count int [not null]
  expires_at datetime [not null]
  is_active tinyint(1) [not null]
}

Table CouponRedemption {
  redemption_id int [pk, increment]
  coupon_code varchar(32) [not null]
  order_id int [not null]
  customer_id int [not null]
  discount_applied decimal(10,2) [not null]
  redeemed_at datetime [not null]
  indexes {
    (coupon_code, order_id) [unique]
  }
}

Table Favourite {
  customer_id int [not null]
  item_id int [not null]
  created_at datetime [not null]
  indexes {
    (customer_id, item_id) [pk]
  }
}

Enum WalletTransaction_tx_type {
  debit
  credit
  refund
}

Table WalletTransaction {
  tx_id int [pk, increment]
  customer_id int [not null]
  order_id int
  amount decimal(10,2) [not null]
  tx_type WalletTransaction_tx_type [not null]
  description varchar(200) [not null]
  created_at datetime [not null]
}

Ref: Canteen.canteen_id < Stall.canteen_id
Ref: Stall.stall_id < MenuItem.stall_id
Ref: Category.category_id < MenuItem.category_id
Ref: Customer.customer_id < Orders.customer_id
Ref: Stall.stall_id < Orders.stall_id
Ref: Orders.order_id < OrderItem.order_id
Ref: MenuItem.item_id < OrderItem.item_id
Ref: Orders.order_id - Payment.order_id
Ref: Orders.order_id - Review.order_id
Ref: MenuItem.item_id < price_history.item_id
Ref: Orders.order_id < audit_log.order_id
Ref: Coupon.coupon_code < CouponRedemption.coupon_code
Ref: Orders.order_id < CouponRedemption.order_id
Ref: Customer.customer_id < CouponRedemption.customer_id
Ref: Customer.customer_id < Favourite.customer_id
Ref: MenuItem.item_id < Favourite.item_id
Ref: Customer.customer_id < WalletTransaction.customer_id
Ref: Orders.order_id < WalletTransaction.order_id
```
