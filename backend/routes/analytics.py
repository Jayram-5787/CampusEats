"""
CampusEats — Analytics & Audit Routes
Each endpoint maps directly to a query in db/queries.sql or a view in db/views.sql.
"""

from flask import Blueprint, jsonify, request
from db import query_all, query_one

analytics_bp = Blueprint("analytics", __name__)


@analytics_bp.route("/api/analytics/summary", methods=["GET"])
def get_summary():
    """Summary KPIs (today's orders, total orders, revenue, avg rating, avg wait)."""
    canteen_id = request.args.get("canteen_id")
    from_date = request.args.get("from")
    to_date = request.args.get("to")

    clauses = ["o.status <> 'cancelled'"]
    params = []
    if canteen_id:
        clauses.append("s.canteen_id = %s")
        params.append(int(canteen_id))
    if from_date:
        clauses.append("DATE(o.order_time) >= %s")
        params.append(from_date)
    if to_date:
        clauses.append("DATE(o.order_time) <= %s")
        params.append(to_date)

    where_sql = " AND ".join(clauses)
    row = query_one(
        f"""
        SELECT
            COUNT(CASE WHEN DATE(o.order_time) = CURDATE() THEN 1 END) AS orders_today,
            COUNT(*) AS total_orders,
            ROUND(COALESCE(SUM(o.total_amount), 0), 2) AS total_revenue,
            ROUND(AVG(r.rating), 2) AS avg_rating,
            ROUND(AVG(
                CASE WHEN o.status = 'completed' AND o.pickup_time IS NOT NULL
                     THEN TIMESTAMPDIFF(MINUTE, o.order_time, o.pickup_time)
                END
            ), 1) AS avg_wait_min
        FROM Orders o
        JOIN Stall s ON o.stall_id = s.stall_id
        LEFT JOIN Review r ON o.order_id = r.order_id
        WHERE {where_sql}
        """,
        params,
    )
    if row:
        row["total_revenue"] = float(row["total_revenue"] or 0)
        row["avg_rating"] = float(row["avg_rating"] or 0)
        row["avg_wait_min"] = float(row["avg_wait_min"] or 0)
    return jsonify(row or {})


@analytics_bp.route("/api/analytics/peak-hours", methods=["GET"])
def get_peak_hours():
    """Maps to queries.sql #1 (Peak Hours) & views.sql (v_hourly_orders)."""
    canteen_id = request.args.get("canteen_id")
    from_date = request.args.get("from")
    to_date = request.args.get("to")

    clauses = ["o.status <> 'cancelled'"]
    params = []
    if canteen_id:
        clauses.append("s.canteen_id = %s")
        params.append(int(canteen_id))
    if from_date:
        clauses.append("DATE(o.order_time) >= %s")
        params.append(from_date)
    if to_date:
        clauses.append("DATE(o.order_time) <= %s")
        params.append(to_date)

    rows = query_all(
        f"""
        SELECT o.order_hour AS hour_of_day,
               COUNT(*) AS total_orders,
               ROUND(SUM(o.total_amount), 2) AS total_revenue
        FROM Orders o
        JOIN Stall s ON o.stall_id = s.stall_id
        WHERE {' AND '.join(clauses)}
        GROUP BY o.order_hour
        ORDER BY o.order_hour ASC
        """,
        params,
    )
    for r in rows:
        r["total_revenue"] = float(r["total_revenue"] or 0)
    return jsonify(rows)


@analytics_bp.route("/api/analytics/top-items", methods=["GET"])
def get_top_items():
    """Maps to queries.sql #2 (Top-Selling Menu Items)."""
    canteen_id = request.args.get("canteen_id")
    limit = int(request.args.get("limit", 10))

    clauses = ["o.status <> 'cancelled'"]
    params = []
    if canteen_id:
        clauses.append("s.canteen_id = %s")
        params.append(int(canteen_id))
    params.append(limit)

    rows = query_all(
        f"""
        SELECT m.item_id, m.name AS item_name, s.name AS stall_name,
               SUM(oi.quantity) AS total_qty_sold,
               ROUND(SUM(oi.quantity * oi.unit_price), 2) AS item_revenue
        FROM OrderItem oi
        JOIN Orders o   ON oi.order_id = o.order_id
        JOIN MenuItem m ON oi.item_id = m.item_id
        JOIN Stall s    ON m.stall_id = s.stall_id
        WHERE {' AND '.join(clauses)}
        GROUP BY m.item_id, m.name, s.name
        ORDER BY total_qty_sold DESC
        LIMIT %s
        """,
        params,
    )
    for r in rows:
        r["total_qty_sold"] = int(r["total_qty_sold"])
        r["item_revenue"] = float(r["item_revenue"])
    return jsonify(rows)


@analytics_bp.route("/api/analytics/heatmap", methods=["GET"])
def get_heatmap():
    """Maps to queries.sql #7 (Day-of-Week x Hour Heatmap)."""
    canteen_id = request.args.get("canteen_id")
    clauses = ["o.status <> 'cancelled'"]
    params = []
    if canteen_id:
        clauses.append("s.canteen_id = %s")
        params.append(int(canteen_id))

    rows = query_all(
        f"""
        SELECT DAYOFWEEK(o.order_time) AS day_num,
               DAYNAME(o.order_time) AS day_name,
               o.order_hour AS hour_of_day,
               COUNT(*) AS order_count
        FROM Orders o
        JOIN Stall s ON o.stall_id = s.stall_id
        WHERE {' AND '.join(clauses)}
        GROUP BY DAYOFWEEK(o.order_time), DAYNAME(o.order_time), o.order_hour
        ORDER BY day_num, hour_of_day
        """,
        params,
    )
    return jsonify(rows)


@analytics_bp.route("/api/analytics/stall-performance", methods=["GET"])
def get_stall_performance():
    """Maps to views.sql (v_stall_performance)."""
    canteen_id = request.args.get("canteen_id")
    if canteen_id:
        rows = query_all(
            "SELECT * FROM v_stall_performance WHERE canteen_id = %s ORDER BY total_revenue DESC",
            (int(canteen_id),),
        )
    else:
        rows = query_all("SELECT * FROM v_stall_performance ORDER BY total_revenue DESC")

    for r in rows:
        r["total_revenue"] = float(r["total_revenue"] or 0)
        r["avg_rating"] = float(r["avg_rating"]) if r["avg_rating"] is not None else None
        r["avg_wait_min"] = float(r["avg_wait_min"]) if r["avg_wait_min"] is not None else None
    return jsonify(rows)


@analytics_bp.route("/api/analytics/wait-times", methods=["GET"])
def get_wait_times():
    """Maps to queries.sql #8 (Average Wait Time per Stall and Hour)."""
    rows = query_all(
        """
        SELECT s.stall_id, s.name AS stall_name, o.order_hour AS hour_of_day,
               COUNT(*) AS sample_orders,
               ROUND(AVG(TIMESTAMPDIFF(MINUTE, o.order_time, o.pickup_time)), 1) AS avg_wait_min
        FROM Orders o
        JOIN Stall s ON o.stall_id = s.stall_id
        WHERE o.status = 'completed' AND o.pickup_time IS NOT NULL
        GROUP BY s.stall_id, s.name, o.order_hour
        ORDER BY s.stall_id, o.order_hour
        """
    )
    for r in rows:
        r["avg_wait_min"] = float(r["avg_wait_min"] or 0)
    return jsonify(rows)


@analytics_bp.route("/api/analytics/best-time", methods=["GET"])
def get_best_time():
    """Maps to queries.sql #9 (Least Crowded Hour per Stall)."""
    stall_id = request.args.get("stall_id")
    if not stall_id:
        return jsonify({"error": "stall_id query parameter is required"}), 400

    row = query_one(
        """
        WITH StallHourly AS (
            SELECT s.stall_id, s.name AS stall_name, o.order_hour,
                   COUNT(*) AS order_count,
                   ROUND(AVG(TIMESTAMPDIFF(MINUTE, o.order_time, o.pickup_time)), 1) AS avg_wait_min,
                   ROW_NUMBER() OVER (
                       ORDER BY COUNT(*) ASC,
                                AVG(TIMESTAMPDIFF(MINUTE, o.order_time, o.pickup_time)) ASC
                   ) AS rn
            FROM Orders o
            JOIN Stall s ON o.stall_id = s.stall_id
            WHERE o.stall_id = %s
              AND o.status = 'completed'
              AND o.pickup_time IS NOT NULL
            GROUP BY s.stall_id, s.name, o.order_hour
        )
        SELECT stall_id, stall_name, order_hour AS best_hour, order_count, avg_wait_min
        FROM StallHourly
        WHERE rn = 1
        """,
        (int(stall_id),),
    )
    if row and row["avg_wait_min"] is not None:
        row["avg_wait_min"] = float(row["avg_wait_min"])
    return jsonify(row or {})


@analytics_bp.route("/api/analytics/loyalty", methods=["GET"])
def get_loyalty():
    """Maps to views.sql (v_customer_loyalty) & queries.sql #10."""
    rows = query_all(
        """
        SELECT loyalty_tier, COUNT(*) AS customer_count,
               ROUND(SUM(total_spend), 2) AS tier_revenue
        FROM v_customer_loyalty
        GROUP BY loyalty_tier
        ORDER BY tier_revenue DESC
        """
    )
    for r in rows:
        r["tier_revenue"] = float(r["tier_revenue"] or 0)
    return jsonify(rows)


@analytics_bp.route("/api/audit-log", methods=["GET"])
def get_audit_log():
    rows = query_all(
        """
        SELECT log_id, order_id, action, old_status, new_status,
               DATE_FORMAT(logged_at, '%Y-%m-%d %H:%i:%s') AS logged_at
        FROM audit_log
        ORDER BY log_id DESC
        LIMIT 50
        """
    )
    return jsonify(rows)


@analytics_bp.route("/api/price-history", methods=["GET"])
def get_price_history():
    rows = query_all(
        """
        SELECT ph.history_id, ph.item_id, m.name AS item_name,
               ph.old_price, ph.new_price,
               DATE_FORMAT(ph.changed_at, '%Y-%m-%d %H:%i:%s') AS changed_at
        FROM price_history ph
        JOIN MenuItem m ON ph.item_id = m.item_id
        ORDER BY ph.history_id DESC
        LIMIT 50
        """
    )
    for r in rows:
        r["old_price"] = float(r["old_price"])
        r["new_price"] = float(r["new_price"])
    return jsonify(rows)
