"""
CampusEats — DBMS Lab, Schema Explorer & Data Integrity Routes
"""

from contextlib import closing
from uuid import uuid4
import os
import re
import mysql.connector
from flask import Blueprint, jsonify, request
from db import get_connection, query_all

lab_bp = Blueprint("lab", __name__)

FORBIDDEN_SQL = re.compile(
    r"\b(INSERT|UPDATE|DELETE|DROP|ALTER|CREATE|TRUNCATE|REPLACE|GRANT|REVOKE|CALL|SET|LOCK|UNLOCK|INTO|SLEEP|BENCHMARK|GET_LOCK|LOAD_FILE)\b",
    re.IGNORECASE,
)


def _get_analyst_connection():
    """Never use the read-write app connection for user-supplied SQL."""
    password = os.getenv("DB_ANALYST_PASSWORD")
    analyst = os.getenv("DB_ANALYST_USER", "campuseats_analyst")
    if not password or analyst in {os.getenv("DB_USER", "campuseats_app"), os.getenv("DB_ADMIN_USER", "root")}:
        raise ConnectionError("Configure a separate analyst account.")
    return mysql.connector.connect(
        host=os.getenv("DB_HOST", "127.0.0.1"),
        port=int(os.getenv("DB_PORT", "3306")),
        user=analyst,
        password=password,
        database=os.getenv("DB_NAME", "campuseats"),
        connection_timeout=5,
        allow_local_infile=False,
    )


@lab_bp.route("/api/lab/query", methods=["POST"])
def run_readonly_query():
    """Executes a read-only SELECT / WITH / EXPLAIN query as the analyst user with row limit & timeout."""
    data = request.get_json(silent=True) or {}
    if not isinstance(data.get("sql"), str):
        return jsonify({"error": "A SQL query is required"}), 400
    sql = data["sql"].strip().removesuffix(";").strip()

    if not sql:
        return jsonify({"error": "SQL query cannot be empty"}), 400
    if ";" in sql:
        return jsonify({"error": "Multiple statements are not allowed"}), 400
    if not re.match(r"^(SELECT|WITH|EXPLAIN)\b", sql, re.IGNORECASE):
        return jsonify({"error": "Only SELECT, WITH, or EXPLAIN queries are permitted"}), 400
    if FORBIDDEN_SQL.search(sql) or "/*" in sql:
        return jsonify({"error": "Write or DDL keywords are blocked in the read-only playground"}), 400

    try:
        connection = _get_analyst_connection()
    except (mysql.connector.Error, ConnectionError):
        return jsonify({"error": "Read-only SQL unavailable. Check the demo analyst credentials."}), 503

    try:
        with closing(connection):
            cur = connection.cursor(dictionary=True)
            cur.execute("SET SESSION max_execution_time = 3000")
            cur.execute("SET SESSION sql_select_limit = 100")
            connection.start_transaction(readonly=True)
            cur.execute(sql)
            rows = cur.fetchmany(100)
            columns = list(rows[0]) if rows else [d[0] for d in (cur.description or [])]
            # Explicit LIMIT can override sql_select_limit. Close the dedicated
            # connection without loading a potentially large unread result.
            if not connection.unread_result:
                cur.close()
        clean_rows = [
            {k: str(v) if v is not None and not isinstance(v, (int, float, str, bool)) else v
             for k, v in row.items()}
            for row in rows
        ]
        return jsonify({"columns": columns, "rows": clean_rows, "row_count": len(clean_rows)})
    except mysql.connector.Error as exc:
        return jsonify({"error": f"Query rejected (MySQL {exc.errno}). Check the syntax, permissions or time limit."}), 400


@lab_bp.route("/api/lab/explain-demo", methods=["GET"])
def explain_demo():
    """Same query without the index (IGNORE INDEX) vs with idx_orders_hour."""
    before_sql = "SELECT COUNT(*), SUM(total_amount) FROM Orders IGNORE INDEX (idx_orders_hour) WHERE order_hour = 13"
    after_sql = "SELECT COUNT(*), SUM(total_amount) FROM Orders WHERE order_hour = 13"
    return jsonify({
        "before_sql": before_sql,
        "after_sql": after_sql,
        "without_index": query_all("EXPLAIN " + before_sql),
        "with_index": query_all("EXPLAIN " + after_sql),
    })


@lab_bp.route("/api/lab/tx-demo", methods=["POST"])
def tx_demo():
    """Demonstrates COMMIT vs ROLLBACK atomicity on a temporary savepoint/transaction."""
    data = request.get_json(silent=True) or {}
    mode = data.get("mode", "rollback")
    if mode not in ("commit", "rollback"):
        return jsonify({"error": "Choose commit or rollback"}), 400
    demo_name = f"__tx_demo_{uuid4().hex}"
    conn = get_connection()
    cur = None
    try:
        cur = conn.cursor(dictionary=True)
        cur.execute("SELECT COUNT(*) AS cnt FROM Category")
        before = cur.fetchone()["cnt"]
        conn.commit()  # end the implicit read transaction before starting ours

        conn.start_transaction()
        cur.execute("INSERT INTO Category (name) VALUES (%s)", (demo_name,))
        cur.execute("SELECT COUNT(*) AS cnt FROM Category")
        inside = cur.fetchone()["cnt"]

        if mode == "commit":
            conn.commit()
            cur.execute("SELECT COUNT(*) AS cnt FROM Category")
            after = cur.fetchone()["cnt"]
            # Clean up so the demo is repeatable
            cur.execute("DELETE FROM Category WHERE name = %s", (demo_name,))
            conn.commit()
            action = "COMMITTED (temp row cleaned up afterwards)"
        else:
            conn.rollback()
            action = "ROLLED BACK"
            cur.execute("SELECT COUNT(*) AS cnt FROM Category")
            after = cur.fetchone()["cnt"]
        return jsonify({"mode": mode, "action": action, "before": before, "inside_tx": inside, "after": after})
    finally:
        if cur is not None:
            cur.close()
        conn.close()


@lab_bp.route("/api/schema/overview", methods=["GET"])
def schema_overview():
    """Returns tables, columns, keys, indexes, views, triggers, and procedures from INFORMATION_SCHEMA."""
    db_name = os.getenv("DB_NAME", "campuseats")
    tables = query_all(
        """
        SELECT TABLE_NAME AS table_name, TABLE_ROWS AS approx_rows, ENGINE AS engine
        FROM INFORMATION_SCHEMA.TABLES
        WHERE TABLE_SCHEMA = %s AND TABLE_TYPE = 'BASE TABLE'
        ORDER BY TABLE_NAME
        """,
        (db_name,),
    )
    columns = query_all(
        """
        SELECT TABLE_NAME AS table_name, COLUMN_NAME AS column_name, COLUMN_TYPE AS column_type,
               IS_NULLABLE AS is_nullable, COLUMN_KEY AS column_key
        FROM INFORMATION_SCHEMA.COLUMNS
        WHERE TABLE_SCHEMA = %s
        ORDER BY TABLE_NAME, ORDINAL_POSITION
        """,
        (db_name,),
    )
    views = query_all(
        "SELECT TABLE_NAME AS view_name FROM INFORMATION_SCHEMA.VIEWS WHERE TABLE_SCHEMA = %s ORDER BY TABLE_NAME",
        (db_name,),
    )
    triggers = query_all(
        """
        SELECT TRIGGER_NAME AS trigger_name, EVENT_MANIPULATION AS event,
               EVENT_OBJECT_TABLE AS table_name, ACTION_TIMING AS timing
        FROM v_trigger_catalog
        ORDER BY TRIGGER_NAME
        """
    )
    procedures = query_all(
        """
        SELECT ROUTINE_NAME AS routine_name, ROUTINE_TYPE AS routine_type
        FROM v_routine_catalog
        ORDER BY ROUTINE_TYPE, ROUTINE_NAME
        """
    )
    return jsonify({
        "tables": tables,
        "columns": columns,
        "views": views,
        "triggers": triggers,
        "procedures": procedures,
    })


@lab_bp.route("/api/schema/sample/<table_name>", methods=["GET"])
def schema_sample(table_name: str):
    """Returns up to 10 sample rows for a whitelisted table in INFORMATION_SCHEMA."""
    db_name = os.getenv("DB_NAME", "campuseats")
    valid = query_all(
        "SELECT TABLE_NAME FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_SCHEMA = %s AND TABLE_NAME = %s AND TABLE_TYPE = 'BASE TABLE'",
        (db_name, table_name),
    )
    if not valid:
        return jsonify({"error": "Invalid table name"}), 404
    rows = query_all(f"SELECT * FROM `{valid[0]['TABLE_NAME']}` LIMIT 10")
    clean = [{k: (str(v) if v is not None and not isinstance(v, (int, float, str, bool)) else v) for k, v in r.items()} for r in rows]
    return jsonify(clean)


@lab_bp.route("/api/integrity/checks", methods=["GET"])
def integrity_checks():
    """Runs data-integrity queries to verify triggers, constraints, and transactions."""
    checks = [
        {
            "name": "Order Total vs OrderItem Sum Mismatch",
            "sql": """
                SELECT o.order_id, o.total_amount, COALESCE(SUM(oi.quantity * oi.unit_price), 0) AS calc_total
                FROM Orders o
                LEFT JOIN OrderItem oi ON o.order_id = oi.order_id
                GROUP BY o.order_id, o.total_amount
                HAVING ABS(o.total_amount - calc_total) > 0.01
                LIMIT 20
            """,
        },
        {
            "name": "Payment Amount vs Net Order Total Mismatch",
            "sql": """
                SELECT o.order_id, (o.total_amount - o.discount_amount) AS expected_paid, p.amount AS actual_paid
                FROM Orders o
                JOIN Payment p ON o.order_id = p.order_id
                WHERE o.status <> 'cancelled'
                  AND ABS((o.total_amount - o.discount_amount) - p.amount) > 0.01
                LIMIT 20
            """,
        },
        {
            "name": "Negative Stock or Wallet Balance",
            "sql": """
                SELECT 'MenuItem' AS entity, item_id AS id, stock_qty AS val FROM MenuItem WHERE stock_qty < 0
                UNION ALL
                SELECT 'Customer' AS entity, customer_id AS id, wallet_balance AS val FROM Customer WHERE wallet_balance < 0
                LIMIT 20
            """,
        },
    ]

    results = []
    total_issues = 0
    for c in checks:
        rows = query_all(c["sql"])
        total_issues += len(rows)
        results.append({
            "name": c["name"],
            "issue_count": len(rows),
            "status": "PASS" if len(rows) == 0 else "FAIL",
            "sample_rows": rows,
        })

    return jsonify({"total_issues": total_issues, "checks": results})


CONSTRAINT_CASES = {
    "check_rating": ("CHECK: rating must be 1-5",
                     "INSERT INTO Review (order_id, rating, comment) VALUES ((SELECT MAX(order_id) FROM Orders), 7, 'too good')"),
    "check_price": ("CHECK: price must be > 0",
                    "UPDATE MenuItem SET price = -5 WHERE item_id = 1"),
    "fk_order": ("FOREIGN KEY: order must exist",
                 "INSERT INTO OrderItem (order_id, item_id, quantity, unit_price) VALUES (999999, 1, 1, 10)"),
    "unique_email": ("UNIQUE: one account per email",
                     "INSERT INTO Customer (name, email, phone, role, department) SELECT 'Copy Cat', email, '9999999999', 'student', department FROM Customer WHERE customer_id = 1"),
    "unique_payment": ("UNIQUE: one payment per order (1:1)",
                       "INSERT INTO Payment (order_id, method, amount, status) SELECT order_id, 'cash', 10, 'paid' FROM Payment LIMIT 1"),
}


@lab_bp.route("/api/lab/constraint-demo/<case>", methods=["POST"])
def constraint_demo(case: str):
    """Tries a statement that violates a constraint inside a transaction, then always rolls back."""
    if case not in CONSTRAINT_CASES:
        return jsonify({"error": "Unknown case"}), 404
    label, sql = CONSTRAINT_CASES[case]
    conn = get_connection()
    cur = conn.cursor()
    try:
        if conn.in_transaction:
            conn.rollback()
        conn.start_transaction()
        cur.execute(sql)
        return jsonify({"label": label, "sql": sql, "blocked": False, "message": "Statement was accepted (rolled back anyway)."})
    except mysql.connector.Error as exc:
        return jsonify({"label": label, "sql": sql, "blocked": True, "errno": exc.errno, "message": exc.msg})
    finally:
        conn.rollback()
        cur.close()
        conn.close()
