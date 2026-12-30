"""
CampusEats — Database Connection Pool & Parameterized Query Helpers
"""

import os
import re
from contextlib import closing
from pathlib import Path
from threading import Lock
from dotenv import load_dotenv
from mysql.connector import pooling, Error

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env")

_pool = None
_pool_lock = Lock()


def init_pool():
    global _pool
    with _pool_lock:
        if _pool is not None:
            return _pool
        password = os.getenv("DB_PASSWORD")
        user = os.getenv("DB_USER", "campuseats_app")
        if not password or user in {"root", os.getenv("DB_ADMIN_USER", "root")}:
            raise ConnectionError("Configure a separate CampusEats application user and password in .env.")
        _pool = pooling.MySQLConnectionPool(
            pool_name="campuseats_pool",
            pool_size=10,
            pool_reset_session=True,
            host=os.getenv("DB_HOST", "127.0.0.1"),
            port=int(os.getenv("DB_PORT", "3306")),
            user=user,
            password=password,
            connection_timeout=5,
            allow_local_infile=False,
            database=os.getenv("DB_NAME", "campuseats"),
        )
        return _pool


def get_connection():
    try:
        return init_pool().get_connection()
    except Error as exc:
        raise ConnectionError(
            "Could not connect to MySQL. Check the local database and .env settings."
        ) from exc


def _prep(sql, params):
    if not params:
        return sql, None
    params, out = list(params), []
    it = iter(params)

    def swap(m):
        tok = m.group(0)
        if tok == "%s":
            out.append(next(it))
            return tok
        if "%" in tok:
            out.append(tok[1:-1])
            return "%s"
        return tok

    return re.sub(r"'[^']*'|%s", swap, sql), out


def query_all(sql: str, params: tuple | list | None = None) -> list[dict]:
    with closing(get_connection()) as conn, conn.cursor(dictionary=True) as cur:
        cur.execute(*_prep(sql, params))
        return cur.fetchall()


def query_one(sql: str, params: tuple | list | None = None) -> dict | None:
    with closing(get_connection()) as conn, conn.cursor(dictionary=True) as cur:
        cur.execute(*_prep(sql, params))
        return cur.fetchone()


def execute_stmt(sql: str, params: tuple | list | None = None) -> int:
    with closing(get_connection()) as conn, conn.cursor() as cur:
        try:
            cur.execute(*_prep(sql, params))
            conn.commit()
            return cur.rowcount
        except Error:
            conn.rollback()
            raise
