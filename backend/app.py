"""
CampusEats — Flask Application Entry Point
Serves both the REST API (/api/*) and the static frontend (frontend/).
"""

import os
from pathlib import Path
from flask import Flask, jsonify, request, send_from_directory
from mysql.connector import Error as DatabaseError
from dotenv import load_dotenv

from routes.stalls import stalls_bp
from routes.menu import menu_bp
from routes.orders import orders_bp
from routes.analytics import analytics_bp
from routes.features import features_bp
from routes.lab import lab_bp

BASE_DIR = Path(__file__).resolve().parent.parent
FRONTEND_DIR = BASE_DIR / "frontend"
load_dotenv(BASE_DIR / ".env")

app = Flask(__name__, static_folder=str(FRONTEND_DIR), static_url_path="")

app.config["MAX_CONTENT_LENGTH"] = 128 * 1024

app.register_blueprint(stalls_bp)
app.register_blueprint(menu_bp)
app.register_blueprint(orders_bp)
app.register_blueprint(analytics_bp)
app.register_blueprint(features_bp)
app.register_blueprint(lab_bp)


@app.route("/")
def serve_index():
    return send_from_directory(FRONTEND_DIR, "index.html")


@app.route("/favicon.ico")
def serve_favicon():
    return send_from_directory(FRONTEND_DIR, "favicon.svg", mimetype="image/svg+xml")


# Flask serves frontend/ through its built-in static route.
@app.before_request
def validate_api_input():
    if not request.path.startswith("/api/"):
        return
    if request.method in ("PATCH", "POST") and request.get_data():
        if not isinstance(request.get_json(silent=True), dict):
            return jsonify({"error": "Expected a JSON object"}), 400
    for field in ("canteen_id", "stall_id", "customer_id", "limit"):
        if field in request.args:
            value = request.args.get(field, type=int)
            maximum = 100 if field == "limit" else 2147483647
            if value is None or not 1 <= value <= maximum:
                return jsonify({"error": f"{field} must be an integer from 1 to {maximum}"}), 400


@app.errorhandler(ConnectionError)
def handle_db_unreachable(err):
    return jsonify({"error": "Cannot reach the local demo database. Check MySQL and your .env settings."}), 503


@app.errorhandler(DatabaseError)
def handle_database_error(err):
    app.logger.warning("Database operation failed (MySQL error %s)", err.errno)
    return jsonify({"error": "Database operation failed. Check that the demo is set up."}), 500


if __name__ == "__main__":
    host = os.getenv("FLASK_HOST", "127.0.0.1")
    port = int(os.getenv("FLASK_PORT", "5000"))
    debug = os.getenv("FLASK_DEBUG", "false").lower() == "true"
    app.run(host=host, port=port, debug=debug)
