"""
CampusEats — End-to-End Smoke Test
Verifies:
  1. Key GET endpoints return 200 and non-empty data
  2. Placing a valid order succeeds (201) and updates Orders.total_amount
  3. Placing an order with an unavailable item is blocked by trg_orderitem_before_insert (400)
     and rolls back cleanly with no partial Orders row
  4. Updating order status fires trg_orders_status_audit (audit_log)
"""

import os
import sys
from pathlib import Path

import requests
from dotenv import load_dotenv

load_dotenv(Path(__file__).resolve().parents[1] / ".env")
BASE = f"http://127.0.0.1:{int(os.getenv('FLASK_PORT', '5000'))}"


def assert_ok(resp, expected_status=200):
    if resp.status_code != expected_status:
        raise AssertionError(f"Expected {expected_status}, got {resp.status_code}: {resp.text}")
    return resp.json()


def main():
    print("1. Testing GET analytics & catalog endpoints...")
    canteens = assert_ok(requests.get(f"{BASE}/api/canteens"))
    assert len(canteens) == 3, f"Expected 3 canteens, got {len(canteens)}"

    summary = assert_ok(requests.get(f"{BASE}/api/analytics/summary"))
    assert summary["total_orders"] > 500, "Expected seeded orders > 500"

    peak = assert_ok(requests.get(f"{BASE}/api/analytics/peak-hours"))
    assert len(peak) > 0

    top_items = assert_ok(requests.get(f"{BASE}/api/analytics/top-items"))
    assert len(top_items) == 10

    stalls = assert_ok(requests.get(f"{BASE}/api/analytics/stall-performance"))
    assert len(stalls) >= 10

    best = assert_ok(requests.get(f"{BASE}/api/analytics/best-time?stall_id=1"))
    assert "best_hour" in best

    print("2. Testing valid order placement (place_order procedure)...")
    menu = assert_ok(requests.get(f"{BASE}/api/stalls/1/menu"))
    avail_item = next(m for m in menu if m["is_available"] == 1)
    order_res = assert_ok(
        requests.post(
            f"{BASE}/api/orders",
            json={
                "customer_id": 1,
                "stall_id": 1,
                "payment_method": "upi",
                "items": [{"item_id": avail_item["item_id"], "quantity": 2}],
            },
        ),
        expected_status=201,
    )
    new_oid = order_res["order_id"]
    print(f"   Created order #{new_oid}, total = {order_res['total_amount']}")

    print("3. Testing status update (audit_log trigger)...")
    assert_ok(requests.patch(f"{BASE}/api/orders/{new_oid}/status", json={"status": "preparing"}))
    audits = assert_ok(requests.get(f"{BASE}/api/audit-log"))
    assert any(a["order_id"] == new_oid and a["new_status"] == "preparing" for a in audits)

    print("4. Testing unavailable item block + transaction rollback...")
    # Stall 3 (Nizam Biryani House) has an unavailable item (is_available = 0)
    stall3_menu = assert_ok(requests.get(f"{BASE}/api/stalls/3/menu"))
    unavail = next(m for m in stall3_menu if m["is_available"] == 0)
    before_count = assert_ok(requests.get(f"{BASE}/api/analytics/summary"))["total_orders"]

    fail_resp = requests.post(
        f"{BASE}/api/orders",
        json={
            "customer_id": 1,
            "stall_id": 3,
            "payment_method": "upi",
            "items": [{"item_id": unavail["item_id"], "quantity": 1}],
        },
    )
    assert fail_resp.status_code == 400, f"Expected 400 for unavailable item, got {fail_resp.status_code}"
    after_count = assert_ok(requests.get(f"{BASE}/api/analytics/summary"))["total_orders"]
    assert before_count == after_count, "Rollback failed: order count changed!"

    print("5. Testing extended DBMS endpoints (queue, coupons, insights, schema, integrity)...")
    assert_ok(requests.get(f"{BASE}/api/queue"))
    assert_ok(requests.get(f"{BASE}/api/coupons"))
    assert_ok(requests.get(f"{BASE}/api/insights"))
    schema = assert_ok(requests.get(f"{BASE}/api/schema/overview"))
    assert len(schema["tables"]) == 15
    assert len(schema["views"]) == 9
    assert len(schema["triggers"]) == 8
    assert len(schema["procedures"]) == 4
    integrity = assert_ok(requests.get(f"{BASE}/api/integrity/checks"))
    assert integrity["total_issues"] == 0, integrity

    print("6. Testing the read-only SQL lab and order cancellation...")
    lab = assert_ok(requests.post(f"{BASE}/api/lab/query", json={
        "sql": "SELECT get_estimated_wait(1) AS minutes FROM v_trigger_catalog LIMIT 1"
    }))
    assert lab["row_count"] == 1 and int(lab["rows"][0]["minutes"]) >= 5
    assert requests.post(f"{BASE}/api/lab/query", json={"sql": "SELECT 1; SELECT 2"}).status_code == 400
    cancelled = assert_ok(requests.post(f"{BASE}/api/orders/{new_oid}/cancel"))
    assert cancelled["status"] == "cancelled"
    repeat = requests.post(f"{BASE}/api/orders/{new_oid}/cancel")
    assert repeat.status_code == 400, "A cancelled order must not be refunded twice"

    print("\nALL SMOKE TESTS PASSED!")


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(f"SMOKE TEST FAILED: {exc}")
        sys.exit(1)
