"""
CampusEats — Menu Routes
"""

import math
from flask import Blueprint, jsonify, request
from db import query_all, query_one, execute_stmt

menu_bp = Blueprint("menu", __name__)


@menu_bp.route("/api/stalls/<int:stall_id>/menu", methods=["GET"])
def get_stall_menu(stall_id):
    rows = query_all(
        """
        SELECT m.item_id, m.stall_id, m.name, m.price, m.prep_time_min,
               m.is_available, cat.name AS category_name
        FROM MenuItem m
        JOIN Category cat ON m.category_id = cat.category_id
        WHERE m.stall_id = %s
        ORDER BY cat.name, m.name
        """,
        (stall_id,),
    )
    for r in rows:
        r["price"] = float(r["price"])
    return jsonify(rows)


@menu_bp.route("/api/menu/<int:item_id>/availability", methods=["PATCH"])
def update_availability(item_id):
    data = request.get_json(silent=True) or {}
    value = data.get("is_available")
    if value not in (0, 1):
        return jsonify({"error": "is_available (0 or 1) is required"}), 400
    stock = data.get("stock_qty")
    if stock is not None and (type(stock) is not int or not 0 <= stock <= 2147483647):
        return jsonify({"error": "Stock must be a non-negative integer"}), 400

    item = query_one("SELECT stock_qty FROM MenuItem WHERE item_id = %s", (item_id,))
    if item is None:
        return jsonify({"error": "Menu item not found"}), 404
    if value and (item["stock_qty"] if stock is None else stock) == 0:
        return jsonify({"error": "Restock this item before enabling it"}), 400
    execute_stmt(
        "UPDATE MenuItem SET stock_qty = COALESCE(%s, stock_qty), "
        "is_available = IF(stock_qty > 0, %s, 0) WHERE item_id = %s",
        (stock, int(value), item_id),
    )
    return jsonify({"item_id": item_id, "is_available": int(value)})


@menu_bp.route("/api/menu/<int:item_id>/price", methods=["PATCH"])
def update_price(item_id):
    """Updates item price; fires trg_menuitem_price_audit to log into price_history."""
    data = request.get_json(silent=True) or {}
    try:
        new_price = float(data.get("price", 0))
    except (TypeError, ValueError):
        return jsonify({"error": "Invalid price"}), 400

    if not math.isfinite(new_price) or not 0.01 <= new_price <= 999999.99:
        return jsonify({"error": "Price must be between 0.01 and 999999.99"}), 400
    new_price = round(new_price, 2)
    affected = execute_stmt(
        "UPDATE MenuItem SET price = %s WHERE item_id = %s",
        (new_price, item_id),
    )
    if not affected and not query_one("SELECT item_id FROM MenuItem WHERE item_id = %s", (item_id,)):
        return jsonify({"error": "Menu item not found"}), 404
    return jsonify({"item_id": item_id, "price": new_price})
