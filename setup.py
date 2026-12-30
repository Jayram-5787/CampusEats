"""Create CampusEats on a dedicated local MySQL 8 instance."""

import argparse
import os
import re
import secrets
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
PASSWORD_KEYS = ("DB_ADMIN_PASSWORD", "DB_PASSWORD", "DB_ANALYST_PASSWORD")
FIXED = {
    "DB_NAME": "campuseats",
    "DB_USER": "campuseats_app",
    "DB_ANALYST_USER": "campuseats_analyst",
}
SQL_FILES = ("schema", "views", "triggers", "procedures")


def init_env(root=ROOT):
    """Write fresh local secrets exactly once. Never display them or replace an existing file."""
    text = (root / ".env.example").read_text(encoding="utf-8")
    for key in PASSWORD_KEYS:
        text = text.replace(f"{key}=\n", f"{key}={secrets.token_hex(24)}\n")
    try:
        fd = os.open(root / ".env", os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    except FileExistsError:
        raise SystemExit(".env already exists. Existing settings were left untouched.") from None
    with os.fdopen(fd, "w", encoding="utf-8") as handle:
        handle.write(text)
    print("Created a private .env file. Next, run docker compose up -d --wait")


def validate(env):
    if env.get("DB_HOST", "127.0.0.1") not in {"localhost", "127.0.0.1"}:
        raise SystemExit("Setup only targets a local CampusEats database.")
    for key, expected in FIXED.items():
        if env.get(key, expected) != expected:
            raise SystemExit(f"{key} must be {expected} to match the SQL scripts.")
    passwords = [env.get(k, "").strip() for k in PASSWORD_KEYS]
    if not all(passwords) or len(set(passwords)) != len(passwords):
        raise SystemExit("Set three distinct passwords. For a new checkout, run python setup.py --init-env.")
    if env.get("DB_ADMIN_USER", "root") in {FIXED["DB_USER"], FIXED["DB_ANALYST_USER"]}:
        raise SystemExit("Setup needs a separate MySQL administrator account.")


def check_accounts(cur, connect):
    """Avoid reusing unrelated users or resetting data with stale local credentials."""
    cur.execute("SELECT User, Host, account_locked FROM mysql.user WHERE User IN "
                "('campuseats_app', 'campuseats_analyst', 'campuseats_stall_owner')")
    for user, host, locked in cur.fetchall():
        if host != "%" or (user == "campuseats_stall_owner" and locked != "Y"):
            raise SystemExit("An incompatible MySQL account exists. Use a dedicated demo server.")
        if user != "campuseats_stall_owner":
            key = "DB_ANALYST_PASSWORD" if user == "campuseats_analyst" else "DB_PASSWORD"
            # The server already knows this login. Check it before any DDL.
            with connect(user=user, password=os.environ[key]):
                pass


def prepare_tables(cur, schema, reset):
    # The schema declares parent tables first. Reverse that order for FK-safe cleanup.
    tables = re.findall(r"^CREATE TABLE (\w+)\s*\(", schema, flags=re.MULTILINE)
    cur.execute("SELECT TABLE_NAME FROM information_schema.TABLES "
                "WHERE TABLE_SCHEMA = 'campuseats' AND TABLE_TYPE = 'BASE TABLE'")
    existing = {row[0].lower() for row in cur.fetchall()}
    if not existing:
        return
    if not reset:
        raise SystemExit("Existing tables found. No changes made. Only use --reset to discard all demo data.")
    if not {"customer", "canteen", "menuitem", "orders"} <= existing or existing - {t.lower() for t in tables}:
        raise SystemExit("This does not look like the dedicated CampusEats schema. Reset cancelled.")
    print("Resetting CampusEats demo tables on the local database...")
    for table in reversed(tables):
        if table.lower() in existing:
            cur.execute(f"DROP TABLE `campuseats`.`{table}`")


def run_script(cur, name, sql):
    print(f"Running db/{name}.sql ...")
    # Connector/Python 9.2+ supports DELIMITER sections and multi-statement scripts.
    cur.execute(sql)
    while cur.nextset():
        pass


def install(conn, connect, reset, seed):
    scripts = {name: (ROOT / "db" / f"{name}.sql").read_text(encoding="utf-8")
               for name in (*SQL_FILES, "roles")}
    with conn.cursor() as cur:
        check_accounts(cur, connect)
        prepare_tables(cur, scripts["schema"], reset)
        for name in SQL_FILES:
            run_script(cur, name, scripts[name])
        cur.execute("CREATE USER IF NOT EXISTS 'campuseats_app'@'%' IDENTIFIED BY %s",
                    (os.environ["DB_PASSWORD"],))
        cur.execute("CREATE USER IF NOT EXISTS 'campuseats_analyst'@'%' IDENTIFIED BY %s",
                    (os.environ["DB_ANALYST_PASSWORD"],))
        run_script(cur, "roles", scripts["roles"])
    seed(conn)


def main():
    parser = argparse.ArgumentParser(description=__doc__, allow_abbrev=False)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--init-env", action="store_true", help="Create a private .env without connecting to MySQL")
    mode.add_argument("--reset", action="store_true", help="Delete and rebuild the local CampusEats demo tables")
    args = parser.parse_args()
    if args.init_env:
        init_env()
        return

    from dotenv import load_dotenv
    load_dotenv(ROOT / ".env")
    validate(os.environ)
    import mysql.connector
    from seed.generate_seed import seed_demo

    def connect(user, password):
        return mysql.connector.connect(
            host=os.getenv("DB_HOST", "127.0.0.1"),
            port=int(os.getenv("DB_PORT", "3306")),
            user=user,
            password=password,
            connection_timeout=8,
            allow_local_infile=False,
            charset="utf8mb4",
        )

    try:
        with connect(os.getenv("DB_ADMIN_USER", "root"), os.environ["DB_ADMIN_PASSWORD"]) as conn:
            install(conn, connect, args.reset, seed_demo)
    except mysql.connector.Error as exc:
        if exc.errno in (1045, 2002, 2003):
            sys.exit(f"MySQL connection failed ({exc.errno}). Check Docker, the local port and the original .env.")
        sys.exit(f"MySQL setup failed ({exc.errno}). Check the last SQL file and MySQL 8 configuration.")
    print("Setup complete! Start the app with python backend/app.py")


if __name__ == "__main__":
    main()
