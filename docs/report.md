# CampusEats project report

**Published by [Jayram Mule](https://github.com/Jayram-5787)** · [Jayram-5787/CampusEats](https://github.com/Jayram-5787/CampusEats)

## The problem

A student with a short lunch break wants to know which stall has a manageable queue. A canteen operator needs to see which dishes sell, which counters get busy and when to prepare extra stock. CampusEats uses the same order records to answer both questions.

This DBMS project runs locally with a Flask API and a MySQL 8 database. The browser uses HTML, CSS and JavaScript, including Three.js for the interactive plate, GSAP for animations and Chart.js for analytics. The [setup guide](../README.md) explains how to run it.

## Follow an order

1. **Choose a stall.** The Order page displays dishes, prices and availability. The estimated wait starts at five minutes and adds three minutes for each placed or preparing order at that stall. This is a simple queue estimate.
2. **Check out.** Flask calls `place_order` or, for a coupon or wallet payment, `place_order_v2`. The procedure starts a transaction. A trigger checks availability and stock and copies the current menu price to each line.
3. **Calculate the bill.** Two ₹55 dosas and one ₹25 coffee give a gross total of ₹135. A valid 10% discount brings the simulated payment to ₹121.50. A failed stock check or insufficient wallet balance rolls the transaction back.
4. **Prepare the order.** Kitchen staff advance the ticket. A trigger logs status changes, and completion awards loyalty points. Cancelling an eligible ticket restores stock, releases any coupon use and refunds any recorded wallet debit.
5. **Analyse the queue.** The Dashboard groups orders by hour and weekday. Filters let the viewer compare canteens and time periods. The SQL behind each chart helps explain how the result was calculated.

## Database design

The [diagram](er_diagram.md) shows 15 tables and 18 foreign keys. The [normalization walkthrough](normalization.md) explains why the order header, line items and current menu prices are separate. A stored hour and cached order total support reporting.

| Feature | Example | Implementation |
| --- | --- | --- |
| Keys and constraints | One review per order and a rating from 1 to 5 | [Schema](../db/schema.sql) |
| Joins and subqueries | Find dishes without matching order lines | [Queries](../db/queries.sql) |
| Window functions | Rank rows within groups and compare consecutive periods | [Queries](../db/queries.sql) |
| Nine views | Seven business views and two metadata views for the SQL lab | [Views](../db/views.sql) |
| Eight triggers | Stock checks, totals, price changes, status history and loyalty | [Triggers](../db/triggers.sql) |
| Three procedures and one function | Order placement, cancellation, coupon locking and wait estimates | [Stored routines](../db/procedures.sql) |
| Access control | Separate application and read-only analyst logins, plus a stall-owner role | [Grants](../db/roles.sql) |

## What the sample data can show

The [seed generator](../seed/generate_seed.py) creates 3 canteens, 11 stalls, 62 menu items and 160 fictional customers. Its order distribution models a lunch rush. An earlier demo run put about 37% of orders between noon and 2 PM, with the busiest hour starting at 1 PM. Run the dashboard against your own sample to check the pattern. These figures describe simulated orders.

For the [index demonstration](../db/explain_demo.sql), compare the two query plans for `order_hour = 13`. An earlier sample showed estimates of about 1,170 rows with the index ignored and 250 with an index lookup. The `rows` column in `EXPLAIN` is an estimate. The optimizer can choose a different plan as the data changes.

## Reproducing the demonstration

Use the [walkthrough](viva_notes.md) to place a test order, inspect the audit log and run an index comparison. The [screenshots](screenshots/) show an earlier demo with seven business views. The current version adds two metadata views and publisher links. Totals and dates depend on the sample data.

Keep this classroom app on a local machine with fictional data. It has no user authentication or live payment processing. The optional static export described in the [README](../README.md) supports a read-only presentation.
