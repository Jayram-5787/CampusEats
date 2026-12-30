"""
CampusEats — Canteens, Stalls & Customers Routes
"""

from flask import Blueprint, jsonify
from db import query_all

stalls_bp = Blueprint("stalls", __name__)


@stalls_bp.route("/api/canteens", methods=["GET"])
def list_canteens():
    rows = query_all(
        """
        SELECT canteen_id, name, location,
               TIME_FORMAT(open_time, '%H:%i') AS open_time,
               TIME_FORMAT(close_time, '%H:%i') AS close_time
        FROM Canteen
        ORDER BY canteen_id
        """
    )
    return jsonify(rows)


@stalls_bp.route("/api/canteens/<int:canteen_id>/stalls", methods=["GET"])
def list_canteen_stalls(canteen_id):
    rows = query_all(
        """
        SELECT stall_id, canteen_id, name, cuisine
        FROM Stall
        WHERE canteen_id = %s
        ORDER BY stall_id
        """,
        (canteen_id,),
    )
    return jsonify(rows)


@stalls_bp.route("/api/stalls", methods=["GET"])
def list_all_stalls():
    rows = query_all(
        """
        SELECT s.stall_id, s.canteen_id, s.name, s.cuisine, c.name AS canteen_name
        FROM Stall s
        JOIN Canteen c ON s.canteen_id = c.canteen_id
        ORDER BY s.stall_id
        """
    )
    return jsonify(rows)


@stalls_bp.route("/api/customers", methods=["GET"])
def list_customers():
    rows = query_all(
        """
        SELECT customer_id, name, email, role, department
        FROM Customer
        ORDER BY name
        LIMIT 50
        """
    )
    return jsonify(rows)
