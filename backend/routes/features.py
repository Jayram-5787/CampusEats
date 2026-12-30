"""
CampusEats — Extended Feature Routes (Queue, Timeline, Coupons, Wallet, Favourites, Stall Console, Insights, CSV)
All queries are parameterized to prevent SQL injection.
"""

import csv
import io
from flask import Blueprint, jsonify, request, Response
from db import query_all, query_one, execute_stmt

features_bp = Blueprint("features", __name__)


@features_bp.route("/api/queue", methods=["GET"])
def get_live_queue():
    """Live queue & rush meter from v_current_queue (polled every 10s)."""
    canteen_id = request.args.get("canteen_id")
    if canteen_id:
        rows = query_all(
            "SELECT * FROM v_current_queue WHERE canteen_id = %s ORDER BY active_orders DESC, stall_name",
            (int(canteen_id),),
        )
    else:
        rows = query_all("SELECT * FROM v_current_queue ORDER BY active_orders DESC, stall_name")
    return jsonify(rows)


@features_bp.route("/api/orders/<int:order_id>/timeline", methods=["GET"])
def get_order_timeline(order_id: int):
    """Order tracking timeline built from audit_log using LAG() window function."""
    sql = """
        SELECT
            log_id,
            order_id,
            action,
            old_status,
            new_status,
            DATE_FORMAT(logged_at, '%Y-%m-%d %H:%i:%s') AS logged_at,
            TIMESTAMPDIFF(
                SECOND,
                LAG(logged_at) OVER (ORDER BY logged_at, log_id),
                logged_at
            ) AS seconds_since_prev
        FROM audit_log
        WHERE order_id = %s
        ORDER BY logged_at ASC, log_id ASC
    """
    rows = query_all(sql, (order_id,))
    return jsonify(rows)


@features_bp.route("/api/coupons", methods=["GET"])
def list_coupons():
    """Lists active, non-expired coupons."""
    sql = """
        SELECT coupon_code, discount_type, discount_value, min_order, max_uses, used_count,
               DATE_FORMAT(expires_at, '%Y-%m-%d %H:%i') AS expires_at
        FROM Coupon
        WHERE is_active = 1 AND expires_at > NOW() AND used_count < max_uses
        ORDER BY min_order ASC
    """
    rows = query_all(sql)
    for r in rows:
        r["discount_value"] = float(r["discount_value"])
        r["min_order"] = float(r["min_order"])
    return jsonify(rows)


@features_bp.route("/api/customers/<int:customer_id>/wallet", methods=["GET"])
def get_customer_wallet(customer_id: int):
    """Returns wallet balance, loyalty points, tier (from v_loyalty_tiers), and recent transactions."""
    profile = query_one("SELECT * FROM v_loyalty_tiers WHERE customer_id = %s", (customer_id,))
    if not profile:
        return jsonify({"error": "Customer not found"}), 404
    profile["wallet_balance"] = float(profile["wallet_balance"])
    txs = query_all(
        """
        SELECT tx_id, order_id, amount, tx_type, description,
               DATE_FORMAT(created_at, '%Y-%m-%d %H:%i') AS created_at
        FROM WalletTransaction
        WHERE customer_id = %s
        ORDER BY tx_id DESC
        LIMIT 15
        """,
        (customer_id,),
    )
    for t in txs:
        t["amount"] = float(t["amount"])
    return jsonify({"profile": profile, "transactions": txs})


@features_bp.route("/api/favourites", methods=["GET"])
def get_favourites():
    customer_id = request.args.get("customer_id", 1, type=int)
    sql = """
        SELECT f.item_id, m.name, m.price, m.stall_id, s.name AS stall_name, m.is_available
        FROM Favourite f
        JOIN MenuItem m ON f.item_id = m.item_id
        JOIN Stall s ON m.stall_id = s.stall_id
        WHERE f.customer_id = %s
        ORDER BY f.created_at DESC
    """
    rows = query_all(sql, (customer_id,))
    for r in rows:
        r["price"] = float(r["price"])
    return jsonify(rows)


@features_bp.route("/api/favourites/toggle", methods=["POST"])
def toggle_favourite():
    data = request.get_json(silent=True) or {}
    customer_id = data.get("customer_id", 1)
    item_id = data.get("item_id")
    if any(type(key) is not int or key < 1 for key in (customer_id, item_id)):
        return jsonify({"error": "Expected a customer ID and menu item ID"}), 400
    existing = query_one(
        "SELECT 1 AS ok FROM Favourite WHERE customer_id = %s AND item_id = %s",
        (customer_id, item_id),
    )
    if existing:
        execute_stmt("DELETE FROM Favourite WHERE customer_id = %s AND item_id = %s", (customer_id, item_id))
        return jsonify({"favourited": False})
    execute_stmt("INSERT INTO Favourite (customer_id, item_id) VALUES (%s, %s)", (customer_id, item_id))
    return jsonify({"favourited": True})


@features_bp.route("/api/items/<int:item_id>/also-bought", methods=["GET"])
def customers_also_bought(item_id: int):
    """Self-join on OrderItem to find items frequently bought together."""
    sql = """
        SELECT
            b.item_id,
            m.name,
            m.price,
            COUNT(*) AS co_occurrences
        FROM OrderItem a
        JOIN OrderItem b ON a.order_id = b.order_id AND a.item_id <> b.item_id
        JOIN MenuItem m ON b.item_id = m.item_id
        WHERE a.item_id = %s AND m.is_available = 1
        GROUP BY b.item_id, m.name, m.price
        ORDER BY co_occurrences DESC
        LIMIT 5
    """
    rows = query_all(sql, (item_id,))
    for r in rows:
        r["price"] = float(r["price"])
    return jsonify(rows)


@features_bp.route("/api/stock/alerts", methods=["GET"])
def stock_alerts():
    return jsonify(query_all("SELECT * FROM v_low_stock_alerts ORDER BY stock_qty ASC"))


@features_bp.route("/api/stall-console/<int:stall_id>", methods=["GET"])
def stall_console(stall_id: int):
    """Scoped live orders + menu items for a specific stall."""
    orders = query_all(
        """
        SELECT o.order_id, o.status, o.total_amount, o.total_amount - o.discount_amount AS net_amount,
               DATE_FORMAT(o.order_time, '%Y-%m-%d %H:%i') AS order_time,
               c.name AS customer_name
        FROM Orders o
        JOIN Customer c ON o.customer_id = c.customer_id
        WHERE o.stall_id = %s AND o.status IN ('placed', 'preparing', 'ready')
        ORDER BY o.order_id DESC
        LIMIT 40
        """,
        (stall_id,),
    )
    for o in orders:
        o["total_amount"] = float(o["total_amount"])
        o["net_amount"] = float(o["net_amount"])

    menu = query_all(
        """
        SELECT item_id, name, price, stock_qty, low_stock_threshold, is_available
        FROM MenuItem
        WHERE stall_id = %s
        ORDER BY name
        """,
        (stall_id,),
    )
    for m in menu:
        m["price"] = float(m["price"])
    return jsonify({"orders": orders, "menu": menu})


@features_bp.route("/api/insights", methods=["GET"])
def get_insights():
    """Advanced SQL insights: WoW growth (LAG), top customers (RANK), repeat vs new (CTE), cancellation rate, wait vs rating."""
    wow = query_all(
        """
        WITH weekly AS (
            SELECT YEARWEEK(order_time, 1) AS yw,
                   MIN(DATE(order_time)) AS week_start,
                   COUNT(*) AS orders,
                   ROUND(SUM(total_amount), 2) AS revenue
            FROM Orders
            WHERE status <> 'cancelled'
            GROUP BY YEARWEEK(order_time, 1)
        )
        SELECT yw, DATE_FORMAT(week_start, '%Y-%m-%d') AS week_start, orders, revenue,
               LAG(revenue) OVER (ORDER BY yw) AS prev_revenue,
               ROUND(100 * (revenue - LAG(revenue) OVER (ORDER BY yw)) / NULLIF(LAG(revenue) OVER (ORDER BY yw), 0), 1) AS wow_growth_pct
        FROM weekly
        ORDER BY yw DESC
        LIMIT 8
        """
    )
    for w in wow:
        w["revenue"] = float(w["revenue"] or 0)
        w["prev_revenue"] = float(w["prev_revenue"]) if w["prev_revenue"] is not None else None
        w["wow_growth_pct"] = float(w["wow_growth_pct"]) if w["wow_growth_pct"] is not None else None

    top_customers = query_all(
        """
        SELECT customer_id, name, department, total_orders, total_spend,
               RANK() OVER (ORDER BY total_spend DESC) AS spend_rank
        FROM v_customer_loyalty
        ORDER BY spend_rank
        LIMIT 10
        """
    )
    for c in top_customers:
        c["total_spend"] = float(c["total_spend"])

    repeat_vs_new = query_all(
        """
        WITH cust_counts AS (
            SELECT customer_id, COUNT(*) AS cnt
            FROM Orders
            WHERE status <> 'cancelled'
            GROUP BY customer_id
        )
        SELECT
            CASE WHEN cnt = 1 THEN 'New (1 order)' ELSE 'Repeat (2+ orders)' END AS segment,
            COUNT(*) AS customers
        FROM cust_counts
        GROUP BY segment
        """
    )

    cancel_rate = query_one(
        """
        SELECT
            COUNT(*) AS total_orders,
            SUM(CASE WHEN status = 'cancelled' THEN 1 ELSE 0 END) AS cancelled_orders,
            ROUND(100.0 * SUM(CASE WHEN status = 'cancelled' THEN 1 ELSE 0 END) / NULLIF(COUNT(*), 0), 2) AS cancellation_pct
        FROM Orders
        """
    )
    if cancel_rate:
        cancel_rate["cancellation_pct"] = float(cancel_rate["cancellation_pct"] or 0)

    wait_vs_rating = query_all(
        """
        SELECT
            CASE
                WHEN TIMESTAMPDIFF(MINUTE, o.order_time, o.pickup_time) <= 10 THEN '0-10 min'
                WHEN TIMESTAMPDIFF(MINUTE, o.order_time, o.pickup_time) <= 20 THEN '11-20 min'
                ELSE '21+ min'
            END AS wait_bucket,
            COUNT(*) AS reviews,
            ROUND(AVG(r.rating), 2) AS avg_rating
        FROM Review r
        JOIN Orders o ON r.order_id = o.order_id
        WHERE o.pickup_time IS NOT NULL
        GROUP BY wait_bucket
        ORDER BY wait_bucket
        """
    )
    for wr in wait_vs_rating:
        wr["avg_rating"] = float(wr["avg_rating"] or 0)

    return jsonify({
        "wow_growth": wow,
        "top_customers": top_customers,
        "repeat_vs_new": repeat_vs_new,
        "cancellation_rate": cancel_rate,
        "wait_vs_rating": wait_vs_rating,
    })


@features_bp.route("/api/export/orders.csv", methods=["GET"])
def export_orders_csv():
    """Exports recent orders as downloadable CSV."""
    rows = query_all(
        """
        SELECT order_id, DATE_FORMAT(order_time, '%Y-%m-%d %H:%i') AS order_time,
               order_status, total_amount, customer_name, stall_name, canteen_name, payment_method
        FROM v_order_details
        ORDER BY order_id DESC
        LIMIT 500
        """
    )
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["order_id", "order_time", "status", "total_amount", "customer", "stall", "canteen", "payment_method"])
    for r in rows:
        writer.writerow([
            r["order_id"], r["order_time"], r["order_status"], r["total_amount"],
            r["customer_name"], r["stall_name"], r["canteen_name"], r["payment_method"],
        ])
    return Response(
        buf.getvalue(),
        mimetype="text/csv",
        headers={"Content-Disposition": "attachment; filename=campuseats_orders.csv"},
    )
