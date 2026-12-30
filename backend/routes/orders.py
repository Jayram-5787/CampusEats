"""
CampusEats — Orders & Reviews Routes
"""

import json
from flask import Blueprint, jsonify, request
from mysql.connector import Error
from db import get_connection, query_all, query_one, execute_stmt

orders_bp = Blueprint("orders", __name__)

PREVIOUS_STATUS = {"preparing": "placed", "ready": "preparing", "completed": "ready"}
VALID_METHODS = {"upi", "card", "cash", "wallet"}


def order_error(exc):
    # Only hand-authored SIGNAL messages are intended for the demo UI.
    if exc.sqlstate == "45000":
        return jsonify({"error": exc.msg}), 400
    if exc.errno in (1062, 1452, 3819):
        return jsonify({"error": "Check for duplicate or invalid order details."}), 400
    raise exc


@orders_bp.route("/api/orders", methods=["POST"])
def create_order():
    """Calls stored procedure place_order() inside a transaction."""
    data = request.get_json(silent=True) or {}
    customer_id = data.get("customer_id")
    stall_id = data.get("stall_id")
    items = data.get("items")
    payment_method = data.get("payment_method", "upi")
    coupon_code = data.get("coupon_code") or None

    if any(type(key) is not int or key < 1 for key in (customer_id, stall_id)):
        return jsonify({"error": "customer_id and stall_id must be integers"}), 400
    if not isinstance(items, list) or len(items) == 0:
        return jsonify({"error": "customer_id, stall_id, and non-empty items list are required"}), 400
    if not isinstance(payment_method, str) or payment_method not in VALID_METHODS:
        return jsonify({"error": f"Invalid payment_method. Must be one of {sorted(VALID_METHODS)}"}), 400

    if coupon_code is not None and (not isinstance(coupon_code, str) or len(coupon_code) > 32):
        return jsonify({"error": "Invalid coupon code"}), 400

    normalized_items = []
    seen_item_ids = set()
    for item in items:
        if not isinstance(item, dict):
            return jsonify({"error": "Each item must contain item_id and quantity"}), 400
        item_id = item.get("item_id")
        quantity = item.get("quantity")
        if any(type(key) is not int or not 1 <= key <= 2147483647 for key in (item_id, quantity)):
            return jsonify({"error": "item_id and quantity must be integers; quantity must be at least 1"}), 400
        if item_id in seen_item_ids:
            return jsonify({"error": "Duplicate items are not allowed; combine their quantities"}), 400
        seen_item_ids.add(item_id)
        normalized_items.append({"item_id": item_id, "quantity": quantity})

    for item in normalized_items:
        menu_item = query_one(
            "SELECT item_id, is_available FROM MenuItem WHERE item_id = %s AND stall_id = %s",
            (item["item_id"], stall_id),
        )
        if menu_item is None:
            return jsonify({"error": "One or more items do not belong to the selected stall"}), 400
        # Availability is enforced by trg_orderitem_before_insert; place_order rolls back on error.

    conn = get_connection()
    cur = None
    try:
        cur = conn.cursor()
        items_json = json.dumps(normalized_items)
        if coupon_code or payment_method == "wallet":
            # Use place_order_v2 for coupon locking (SELECT ... FOR UPDATE) & atomic wallet debit
            args = cur.callproc("place_order_v2", [int(customer_id), int(stall_id), items_json, payment_method, coupon_code, 0])
            new_order_id = args[5]
        else:
            # Call place_order(customer_id, stall_id, items_json, payment_method, OUT new_order_id)
            args = cur.callproc("place_order", [int(customer_id), int(stall_id), items_json, payment_method, 0])
            new_order_id = args[4]
        conn.commit()

        order = query_one(
            """
            SELECT order_id, total_amount, total_amount - discount_amount AS net_amount, status,
                   DATE_FORMAT(order_time, '%Y-%m-%d %H:%i:%s') AS order_time,
                   DATE_FORMAT(pickup_time, '%Y-%m-%d %H:%i:%s') AS estimated_pickup_time
            FROM Orders
            WHERE order_id = %s
            """,
            (new_order_id,),
        )
        if order:
            order["total_amount"] = float(order["total_amount"])
            order["net_amount"] = float(order["net_amount"])
        return jsonify(order), 201
    except Error as exc:
        conn.rollback()
        return order_error(exc)
    finally:
        if cur is not None:
            cur.close()
        conn.close()


@orders_bp.route("/api/orders", methods=["GET"])
def list_orders():
    """Queries v_order_details with optional customer_id, status, and date filters."""
    customer_id = request.args.get("customer_id")
    status = request.args.get("status")
    date_str = request.args.get("date")

    clauses = ["1=1"]
    params = []

    if customer_id:
        clauses.append("customer_id = %s")
        params.append(int(customer_id))
    if status:
        clauses.append("order_status = %s")
        params.append(status)
    if date_str:
        clauses.append("DATE(order_time) = %s")
        params.append(date_str)

    sql = f"""
        SELECT order_id,
               DATE_FORMAT(order_time, '%Y-%m-%d %H:%i') AS order_time,
               DATE_FORMAT(pickup_time, '%Y-%m-%d %H:%i') AS pickup_time,
               order_status, total_amount, net_amount, customer_id, customer_name,
               stall_id, stall_name, canteen_name, payment_method, payment_status
        FROM v_order_details
        WHERE {' AND '.join(clauses)}
        ORDER BY order_id DESC
        LIMIT 100
    """
    rows = query_all(sql, params)
    for r in rows:
        r["total_amount"] = float(r["total_amount"])
        r["net_amount"] = float(r["net_amount"])
    return jsonify(rows)


@orders_bp.route("/api/orders/<int:order_id>/status", methods=["PATCH"])
def update_order_status(order_id):
    """Updates order status; fires trg_orders_status_audit to log into audit_log."""
    data = request.get_json(silent=True) or {}
    new_status = data.get("status")
    if new_status == "cancelled":
        return cancel_order(order_id)
    if not isinstance(new_status, str) or new_status not in PREVIOUS_STATUS:
        return jsonify({"error": "Choose preparing, ready, completed or cancelled"}), 400

    # Guard transitions in the write itself so stale tickets cannot reopen a
    # cancelled order or award completion points a second time.
    affected = execute_stmt(
        "UPDATE Orders SET status = %s, pickup_time = IF(%s = 'completed', NOW(), pickup_time) "
        "WHERE order_id = %s AND status = %s",
        (new_status, new_status, order_id, PREVIOUS_STATUS[new_status]),
    )
    if not affected:
        if not query_one("SELECT order_id FROM Orders WHERE order_id = %s", (order_id,)):
            return jsonify({"error": "Order not found"}), 404
        return jsonify({"error": "This order cannot make that transition. Refresh the ticket."}), 409
    return jsonify({"order_id": order_id, "status": new_status})


@orders_bp.route("/api/orders/<int:order_id>/cancel", methods=["POST"])
def cancel_order(order_id):
    """Calls stored procedure cancel_order()."""
    conn = get_connection()
    cur = None
    try:
        cur = conn.cursor()
        cur.callproc("cancel_order", [order_id])
        conn.commit()
        return jsonify({"order_id": order_id, "status": "cancelled"})
    except Error as exc:
        conn.rollback()
        return order_error(exc)
    finally:
        if cur is not None:
            cur.close()
        conn.close()


@orders_bp.route("/api/reviews", methods=["POST"])
def create_review():
    data = request.get_json(silent=True) or {}
    order_id = data.get("order_id")
    rating = data.get("rating")
    comment = data.get("comment")

    if type(order_id) is not int or order_id < 1 or type(rating) is not int or not 1 <= rating <= 5:
        return jsonify({"error": "order_id and rating (1-5) are required"}), 400

    if comment is not None and (not isinstance(comment, str) or len(comment) > 500):
        return jsonify({"error": "Comments may contain up to 500 characters"}), 400

    try:
        execute_stmt(
            "INSERT INTO Review (order_id, rating, comment) VALUES (%s, %s, %s)",
            (int(order_id), int(rating), comment),
        )
        return jsonify({"order_id": int(order_id), "rating": int(rating)}), 201
    except Error as exc:
        return order_error(exc)
