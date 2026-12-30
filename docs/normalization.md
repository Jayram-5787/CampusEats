# Normalization in CampusEats

## A sample order

Aarav orders two masala dosas at ₹55 each and one filter coffee at ₹25. The total is ₹135 before any discount. A single spreadsheet cell containing both dishes and their quantities makes it hard to count how many dosas sold across all orders.

## First normal form

Give each dish its own row. Each value now describes a single property. The pair `(order_id, item_id)` identifies the line.

| order_id | item_id | customer_id | customer_email | stall_id | dish | unit_price | quantity |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 101 | 1 | 12 | aarav@example.invalid | 1 | Masala Dosa | 55.00 | 2 |
| 101 | 5 | 12 | aarav@example.invalid | 1 | Filter Coffee | 25.00 | 1 |

## Second normal form

In the table above, the customer depends on the order ID alone. The dish name depends on the item ID alone. Splitting out these partial dependencies leaves a line with facts that depend on the pair.

| Table | What its key identifies |
| --- | --- |
| `Orders` | `order_id` identifies the customer, stall, time and status of a purchase. |
| `MenuItem` | `item_id` identifies a dish and its current menu price. |
| `OrderItem` | `(order_id, item_id)` identifies the quantity and price at purchase. |

## Third normal form

An order identifies a customer, and that customer determines the email address. Storing the email on every order would require updating many rows when it changes. Instead, `Orders.customer_id` points to `Customer`. Likewise, the stall points to its canteen, and a menu item points to its category. Each name or contact detail can be updated in one place.

## Boyce–Codd normal form and practical choices

In BCNF, every determinant of a nontrivial functional dependency must be a superkey. In `Category`, both the ID and the unique, required name identify a row. The physical schema also includes derived values, so this example does not establish BCNF for every table.

- MySQL derives `Orders.order_hour` from `order_time`. Many orders can share a timestamp. Storing and indexing this value helps the peak-hour demonstration.
- Triggers maintain `Orders.total_amount` as a cached sum of line totals. The separate `discount_amount` lets the receipt show the gross amount and the discount.
- `OrderItem.unit_price` is a historical fact. A new price in `MenuItem` leaves old receipts unchanged.

See the [full diagram](er_diagram.md), [table definitions](../db/schema.sql) and [triggers](../db/triggers.sql).
