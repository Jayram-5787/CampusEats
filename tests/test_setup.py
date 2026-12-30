"""Offline setup checks. Run from the repository root using python -m unittest discover -s tests."""
from contextlib import redirect_stdout
from io import StringIO
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase
from unittest.mock import Mock

import setup


class SetupTests(TestCase):
    def test_local_passwords_are_distinct_and_never_replaced(self):
        with TemporaryDirectory() as temp, redirect_stdout(StringIO()):
            path = Path(temp)
            example = (setup.ROOT / ".env.example").read_text(encoding="utf-8")
            (path / ".env.example").write_text(example, encoding="utf-8")
            setup.init_env(path)
            env = (path / ".env").read_text(encoding="utf-8")
            values = dict(line.split("=", 1) for line in env.splitlines() if "=" in line and not line.startswith("#"))
            setup.validate(values)
            with self.assertRaises(SystemExit):
                setup.init_env(path)
            self.assertEqual(env, (path / ".env").read_text(encoding="utf-8"))
            for invalid in ({"DB_HOST": "remote.invalid"}, {"DB_NAME": "other"},
                            {"DB_PASSWORD": ""}, {"DB_ANALYST_PASSWORD": values["DB_PASSWORD"]}):
                with self.assertRaises(SystemExit):
                    setup.validate(values | invalid)

    def test_existing_tables_require_explicit_reset_and_expected_names(self):
        schema = (setup.ROOT / "db/schema.sql").read_text(encoding="utf-8")
        core = [("Customer",), ("Canteen",), ("MenuItem",), ("Orders",)]
        for rows, reset in ((core, False), (core + [("Unrelated",)], True), ([("Orders",)], True)):
            cur = Mock()
            cur.fetchall.return_value = rows
            with self.assertRaises(SystemExit):
                setup.prepare_tables(cur, schema, reset)
            self.assertEqual(cur.execute.call_count, 1)
            self.assertTrue(cur.execute.call_args.args[0].startswith("SELECT"))

    def test_incompatible_accounts_stop_before_ddl(self):
        cur = Mock()
        cur.fetchall.return_value = [("campuseats_stall_owner", "%", "N")]
        with self.assertRaises(SystemExit):
            setup.check_accounts(cur, Mock())
        self.assertEqual(cur.execute.call_count, 1)
