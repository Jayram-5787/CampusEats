"""
CampusEats — Reproducible Realistic Seed Data Generator
Generates:
  - 3 Canteens
  - 11 Stalls (with distinct peak-hour personalities)
  - 8 Categories
  - 62 MenuItems (including 2 never-ordered items & 2 unavailable items)
  - 160 Customers (students & staff)
  - ~1,200 Orders over the last 30 days with OrderItems, Payments, and Reviews
"""

import random
from datetime import datetime, timedelta, time
from faker import Faker


SEED = 42
random.seed(SEED)
fake = Faker("en_IN")
Faker.seed(SEED)


CANTEENS = [
    ("Main Block Canteen", "Central Academic Quad", time(7, 30), time(20, 30)),
    ("Engineering Block Food Court", "Block C Ground Floor", time(8, 0), time(21, 0)),
    ("Hostel Night Canteen", "Hostel Complex Wing B", time(11, 0), time(23, 30)),
]

# (canteen_idx, name, cuisine, personality)
STALLS = [
    (0, "Dakshin Tiffins", "South Indian", "breakfast"),
    (0, "Chai & Samosa Point", "Snacks & Beverages", "snack"),
    (0, "Nizam Biryani House", "Hyderabadi", "lunch"),
    (0, "FreshPress Juicery", "Juices & Shakes", "afternoon"),
    (1, "Punjabi Tadka", "North Indian", "lunch"),
    (1, "Wok & Roll", "Indo-Chinese", "lunch"),
    (1, "Bean & Brew", "Cafe & Beverages", "snack"),
    (1, "Healthy Bowl Co.", "Salads & Bowls", "afternoon"),
    (2, "Midnight Dosa", "South Indian", "dinner"),
    (2, "Maggi & Grill", "Fast Food", "dinner"),
    (2, "Sweet Tooth Corner", "Desserts & Shakes", "afternoon"),
]

CATEGORIES = [
    "South Indian",
    "North Indian",
    "Snacks & Chaats",
    "Beverages",
    "Juices & Shakes",
    "Biryani & Rice",
    "Chinese",
    "Desserts",
]

# (stall_idx, category_idx, name, price, prep_time_min, is_available, weight, never_order)
MENU_ITEMS = [
    # 0: Dakshin Tiffins
    (0, 0, "Masala Dosa", 55.00, 6, 1, 10, False),
    (0, 0, "Idli Vada Combo", 45.00, 4, 1, 9, False),
    (0, 0, "Plain Dosa", 40.00, 5, 1, 5, False),
    (0, 0, "Pesarattu Upma", 60.00, 7, 1, 3, False),
    (0, 3, "Filter Coffee", 25.00, 3, 1, 8, False),
    (0, 0, "Rava Kesari", 35.00, 3, 1, 2, False),

    # 1: Chai & Samosa Point
    (1, 3, "Masala Chai", 15.00, 2, 1, 12, False),
    (1, 2, "Punjabi Samosa (2 pcs)", 30.00, 3, 1, 10, False),
    (1, 2, "Vada Pav", 25.00, 3, 1, 8, False),
    (1, 2, "Bread Pakora", 30.00, 4, 1, 4, False),
    (1, 2, "Aloo Tikki Chaat", 45.00, 5, 1, 5, False),
    (1, 3, "Bun Maska", 25.00, 2, 1, 3, False),

    # 2: Nizam Biryani House
    (2, 5, "Chicken Dum Biryani", 140.00, 10, 1, 12, False),
    (2, 5, "Veg Dum Biryani", 110.00, 9, 1, 7, False),
    (2, 5, "Paneer Biryani", 130.00, 10, 1, 5, False),
    (2, 5, "Egg Biryani", 120.00, 8, 1, 6, False),
    (2, 3, "Sweet Lassi", 40.00, 3, 1, 4, False),
    (2, 5, "Mutton Keema Rice", 180.00, 12, 0, 1, False),  # unavailable

    # 3: FreshPress Juicery
    (3, 4, "Watermelon Juice", 45.00, 4, 1, 8, False),
    (3, 4, "Mango Thick Shake", 65.00, 5, 1, 9, False),
    (3, 4, "Fresh Lime Soda", 35.00, 3, 1, 10, False),
    (3, 4, "Oreo Milkshake", 75.00, 5, 1, 6, False),
    (3, 4, "ABC Detox Juice", 70.00, 5, 1, 2, False),
    (3, 4, "Beetroot Carrot Shot", 50.00, 4, 1, 1, True),  # never ordered

    # 4: Punjabi Tadka
    (4, 1, "Chole Bhature", 80.00, 8, 1, 10, False),
    (4, 1, "Paneer Butter Masala + 2 Naan", 130.00, 12, 1, 8, False),
    (4, 1, "Rajma Chawal", 85.00, 7, 1, 9, False),
    (4, 1, "Dal Makhani Bowl", 95.00, 8, 1, 5, False),
    (4, 1, "Aloo Paratha + Curd", 65.00, 8, 1, 6, False),
    (4, 1, "Veg Thali", 120.00, 10, 1, 7, False),

    # 5: Wok & Roll
    (5, 6, "Veg Hakka Noodles", 90.00, 8, 1, 9, False),
    (5, 6, "Chicken Fried Rice", 115.00, 9, 1, 8, False),
    (5, 6, "Gobi Manchurian", 85.00, 8, 1, 7, False),
    (5, 6, "Paneer Chilli Dry", 110.00, 9, 1, 5, False),
    (5, 6, "Spring Rolls (4 pcs)", 70.00, 6, 1, 4, False),
    (5, 6, "Schezwan Momos", 80.00, 7, 1, 6, False),

    # 6: Bean & Brew
    (6, 3, "Cold Coffee", 60.00, 4, 1, 11, False),
    (6, 3, "Cappuccino", 55.00, 4, 1, 6, False),
    (6, 3, "Iced Lemon Tea", 45.00, 3, 1, 7, False),
    (6, 2, "Veg Grilled Sandwich", 65.00, 6, 1, 8, False),
    (6, 2, "Cheese Garlic Bread", 70.00, 6, 1, 5, False),
    (6, 7, "Chocolate Brownie", 65.00, 3, 1, 4, False),

    # 7: Healthy Bowl Co.
    (7, 1, "Paneer Tikka Protein Bowl", 140.00, 9, 1, 6, False),
    (7, 1, "Sprouts & Corn Chaat", 55.00, 4, 1, 5, False),
    (7, 4, "Banana Peanut Smoothie", 80.00, 5, 1, 4, False),
    (7, 1, "Quinoa Khichdi", 125.00, 10, 1, 1, True),  # never ordered
    (7, 1, "Grilled Chicken Salad", 150.00, 10, 0, 1, False),  # unavailable

    # 8: Midnight Dosa
    (8, 0, "Ghee Roast Dosa", 70.00, 7, 1, 9, False),
    (8, 0, "Mysore Masala Dosa", 75.00, 7, 1, 8, False),
    (8, 0, "Onion Uttapam", 65.00, 7, 1, 5, False),
    (8, 0, "Cheese Dosa", 85.00, 7, 1, 6, False),
    (8, 3, "Badam Milk", 40.00, 3, 1, 4, False),

    # 9: Maggi & Grill
    (9, 2, "Cheese Masala Maggi", 50.00, 5, 1, 11, False),
    (9, 2, "Egg Maggi", 55.00, 6, 1, 7, False),
    (9, 2, "Peri Peri Fries", 65.00, 6, 1, 8, False),
    (9, 2, "Paneer Tikka Roll", 90.00, 8, 1, 6, False),
    (9, 2, "Chicken Shawarma Roll", 110.00, 8, 1, 7, False),

    # 10: Sweet Tooth Corner
    (10, 7, "Gulab Jamun (2 pcs)", 40.00, 3, 1, 8, False),
    (10, 7, "Chocolate Truffle Pastry", 75.00, 3, 1, 7, False),
    (10, 7, "Belgian Waffle", 95.00, 6, 1, 6, False),
    (10, 7, "Vanilla Ice Cream Scoop", 45.00, 2, 1, 5, False),
    (10, 4, "KitKat Shake", 85.00, 5, 1, 6, False),
]

DEPARTMENTS = [
    "Computer Science", "Electronics & Comm", "Mechanical Engg",
    "Civil Engg", "Data Science", "Mathematics", "Physics", "Administration"
]


def pick_order_hour(canteen_open: time, canteen_close: time, personality: str) -> int:
    """Pick an order hour respecting canteen open/close hours and stall personality."""
    open_h = canteen_open.hour
    close_h = canteen_close.hour - 1

    # Base campus hour weights (lunch ~45%, snack ~20%, breakfast ~15%, rest ~20%)
    base_weights = {
        7: 2, 8: 8, 9: 9, 10: 4, 11: 6,
        12: 24, 13: 24, 14: 7, 15: 5,
        16: 12, 17: 10, 18: 5, 19: 5, 20: 4, 21: 4, 22: 3
    }

    # Apply stall personality multipliers
    personality_boost = {
        "breakfast": {8: 2.5, 9: 2.2, 10: 1.5},
        "lunch": {12: 2.0, 13: 2.0, 14: 1.3},
        "afternoon": {14: 1.8, 15: 2.2, 16: 2.0},
        "snack": {16: 2.2, 17: 2.2, 18: 1.5},
        "dinner": {19: 2.0, 20: 2.5, 21: 2.5, 22: 2.0},
    }

    valid_hours = [h for h in range(open_h, close_h + 1) if h in base_weights]
    weights = [
        base_weights[h] * personality_boost.get(personality, {}).get(h, 1.0)
        for h in valid_hours
    ]
    return random.choices(valid_hours, weights=weights, k=1)[0]


def seed_demo(conn):
    """Load synthetic records through the same local connection verified by setup.py."""
    cur = conn.cursor()

    print("Seeding CampusEats database...")

    # 1. Canteens
    cur.executemany(
        "INSERT INTO Canteen (name, location, open_time, close_time) VALUES (%s, %s, %s, %s)",
        CANTEENS,
    )
    cur.execute("SELECT canteen_id FROM Canteen ORDER BY canteen_id")
    canteen_ids = [r[0] for r in cur.fetchall()]

    # 2. Stalls
    stall_rows = [(canteen_ids[c_idx], name, cuisine) for c_idx, name, cuisine, _ in STALLS]
    cur.executemany(
        "INSERT INTO Stall (canteen_id, name, cuisine) VALUES (%s, %s, %s)",
        stall_rows,
    )
    cur.execute("SELECT stall_id FROM Stall ORDER BY stall_id")
    stall_ids = [r[0] for r in cur.fetchall()]

    # 3. Categories
    cur.executemany("INSERT INTO Category (name) VALUES (%s)", [(c,) for c in CATEGORIES])
    cur.execute("SELECT category_id FROM Category ORDER BY category_id")
    category_ids = [r[0] for r in cur.fetchall()]

    # 4. MenuItems
    menu_rows = [
        (stall_ids[s_idx], category_ids[cat_idx], name, price, prep, avail)
        for s_idx, cat_idx, name, price, prep, avail, _, _ in MENU_ITEMS
    ]
    cur.executemany(
        "INSERT INTO MenuItem (stall_id, category_id, name, price, prep_time_min, is_available) "
        "VALUES (%s, %s, %s, %s, %s, %s)",
        menu_rows,
    )
    cur.execute("SELECT item_id, stall_id, price, prep_time_min FROM MenuItem ORDER BY item_id")
    db_items = cur.fetchall()

    # Map stall_id -> list of (item_id, price, prep_time_min, weight) for orderable items
    stall_items = {sid: [] for sid in stall_ids}
    for idx, (item_id, sid, price, prep) in enumerate(db_items):
        _, _, _, _, _, avail, weight, never_order = MENU_ITEMS[idx]
        if avail == 1 and not never_order:
            stall_items[sid].append((item_id, float(price), prep, weight))

    # 5. Customers (160)
    customers = []
    for i in range(160):
        name = fake.name()
        email = f"customer-{i + 1:03d}@example.invalid"
        phone = f"DEMO-{i + 1:04d}"
        role = "staff" if random.random() < 0.15 else "student"
        dept = random.choice(DEPARTMENTS)
        customers.append((name, email, phone, role, dept))

    cur.executemany(
        "INSERT INTO Customer (name, email, phone, role, department) VALUES (%s, %s, %s, %s, %s)",
        customers,
    )
    cur.execute("SELECT customer_id FROM Customer ORDER BY customer_id")
    customer_ids = [r[0] for r in cur.fetchall()]

    # 6. Orders, OrderItems, Payments, Reviews over last 30 days
    # Lift stock so the stock-decrement trigger can't mark items unavailable mid-seed
    cur.execute("UPDATE MenuItem SET stock_qty = 1000000")
    cur.execute("SELECT NOW()")  # Use MySQL's demo time zone, even if Python runs elsewhere.
    now = cur.fetchone()[0].replace(second=0, microsecond=0)
    total_orders = 0

    for day_offset in range(29, -1, -1):
        day = (now - timedelta(days=day_offset)).date()
        is_weekend = day.weekday() >= 5
        is_exam_week = 8 <= day_offset <= 14

        daily_count = random.randint(40, 52)
        if is_weekend:
            daily_count = int(daily_count * 0.45)
        if is_exam_week:
            daily_count = int(daily_count * 1.35)

        for _ in range(daily_count):
            s_idx = random.randrange(len(STALLS))
            c_idx, _, _, personality = STALLS[s_idx]
            sid = stall_ids[s_idx]
            _, _, open_t, close_t = CANTEENS[c_idx]

            hour = pick_order_hour(open_t, close_t, personality)
            minute = random.randint(0, 59)
            order_dt = datetime.combine(day, time(hour, minute))
            if order_dt > now:
                order_dt -= timedelta(days=1)

            cid = random.choice(customer_ids)
            is_cancelled = random.random() < 0.05
            status = "cancelled" if is_cancelled else "completed"

            # Pick 1 to 4 distinct items from this stall
            available_list = stall_items[sid]
            num_items = random.choices([1, 2, 3, 4], weights=[45, 35, 15, 5], k=1)[0]
            num_items = min(num_items, len(available_list))
            weights = [x[3] for x in available_list]
            chosen = []
            chosen_ids = set()
            while len(chosen) < num_items:
                pick = random.choices(available_list, weights=weights, k=1)[0]
                if pick[0] not in chosen_ids:
                    chosen_ids.add(pick[0])
                    chosen.append(pick)

            # Prep + peak-hour queue wait time
            base_prep = sum(x[2] for x in chosen)
            is_peak = hour in (12, 13, 16, 17)
            queue_delay = random.randint(8, 22) if is_peak else random.randint(2, 9)
            wait_min = base_prep + queue_delay
            pickup_dt = None if is_cancelled else (order_dt + timedelta(minutes=wait_min))

            # Insert Order
            cur.execute(
                "INSERT INTO Orders (customer_id, stall_id, order_time, pickup_time, status, total_amount) "
                "VALUES (%s, %s, %s, %s, %s, 0.00)",
                (cid, sid, order_dt, pickup_dt, status),
            )
            order_id = cur.lastrowid

            # Insert OrderItems (triggers will also update total_amount)
            order_total = 0.0
            for item_id, price, _, _ in chosen:
                qty = random.choices([1, 2, 3], weights=[75, 20, 5], k=1)[0]
                order_total += price * qty
                cur.execute(
                    "INSERT INTO OrderItem (order_id, item_id, quantity, unit_price) VALUES (%s, %s, %s, %s)",
                    (order_id, item_id, qty, price),
                )

            # Ensure total_amount is exact even if triggers aren't installed yet
            cur.execute("UPDATE Orders SET total_amount = %s WHERE order_id = %s", (order_total, order_id))

            # Insert Payment
            method = random.choices(["upi", "card", "cash", "wallet"], weights=[60, 15, 15, 10], k=1)[0]
            pay_status = random.choice(["refunded", "failed"]) if is_cancelled else "paid"
            paid_at = order_dt + timedelta(seconds=random.randint(10, 90))
            cur.execute(
                "INSERT INTO Payment (order_id, method, amount, paid_at, status) VALUES (%s, %s, %s, %s, %s)",
                (order_id, method, order_total, paid_at, pay_status),
            )

            # Insert Review (~55% of completed orders)
            if not is_cancelled and random.random() < 0.55:
                if wait_min > 25:
                    rating = random.choices([1, 2, 3, 4], weights=[25, 35, 30, 10], k=1)[0]
                    comment = random.choice([
                        "Took too long during rush hour.",
                        "Food was good but wait time was high.",
                        "Long queue at the counter.",
                    ])
                else:
                    rating = random.choices([3, 4, 5], weights=[10, 40, 50], k=1)[0]
                    comment = random.choice([
                        "Quick service and tasty!",
                        "Great value for money.",
                        "Fresh and hot, loved it.",
                        None,
                    ])
                cur.execute(
                    "INSERT INTO Review (order_id, rating, comment, created_at) VALUES (%s, %s, %s, %s)",
                    (order_id, rating, comment, pickup_dt + timedelta(minutes=10)),
                )

            total_orders += 1

    # Live tickets for the kitchen demo: each stall's 3 latest orders are still in progress
    live = []
    for sid in stall_ids:
        cur.execute("SELECT order_id FROM Orders WHERE stall_id = %s AND status = 'completed' "
                    "ORDER BY order_time DESC LIMIT 3", (sid,))
        for oid, st in zip([r[0] for r in cur.fetchall()], ["placed", "preparing", "ready"]):
            cur.execute("UPDATE Orders SET status = %s WHERE order_id = %s", (st, oid))
            live.append(oid)
    if live:
        marks = ",".join(["%s"] * len(live))
        cur.execute(f"DELETE FROM Review WHERE order_id IN ({marks})", live)
        cur.execute(f"DELETE FROM audit_log WHERE order_id IN ({marks})", live)

    # Pre-completed seed orders bypass the AFTER UPDATE loyalty trigger.
    cur.execute(
        "UPDATE Customer c SET loyalty_points = ("
        "SELECT COALESCE(SUM(FLOOR(o.total_amount / 10)), 0) FROM Orders o "
        "WHERE o.customer_id = c.customer_id AND o.status = 'completed')"
    )
    cur.execute("UPDATE MenuItem SET stock_qty = 50")

    # 7. Seed Coupons
    coupons = [
        ("CAMPUS10", "percent", 10.00, 100.00, 500, 0, now + timedelta(days=90), 1),
        ("FRESH20", "flat", 20.00, 120.00, 200, 0, now + timedelta(days=60), 1),
        ("FEST50", "flat", 50.00, 250.00, 100, 0, now + timedelta(days=30), 1),
        ("EXPIRED5", "percent", 5.00, 50.00, 100, 0, now - timedelta(days=5), 1),
    ]
    cur.executemany(
        "INSERT IGNORE INTO Coupon (coupon_code, discount_type, discount_value, min_order, max_uses, used_count, expires_at, is_active) "
        "VALUES (%s, %s, %s, %s, %s, %s, %s, %s)",
        coupons,
    )

    # 8. Seed Favourites
    fav_pairs = set()
    for cid in customer_ids[:60]:
        for iid, _, _, _ in random.sample(db_items, min(3, len(db_items))):
            fav_pairs.add((cid, iid))
    cur.executemany(
        "INSERT IGNORE INTO Favourite (customer_id, item_id) VALUES (%s, %s)",
        list(fav_pairs),
    )

    # 9. Set a few items to low stock for demo visibility
    if len(db_items) >= 4:
        cur.execute("UPDATE MenuItem SET stock_qty = 4 WHERE item_id = %s", (db_items[0][0],))
        cur.execute("UPDATE MenuItem SET stock_qty = 7 WHERE item_id = %s", (db_items[1][0],))

    conn.commit()
    cur.close()
    print(f"Done! Seeded {len(CANTEENS)} canteens, {len(STALLS)} stalls, "
          f"{len(MENU_ITEMS)} menu items, {len(customers)} customers, {total_orders} orders, "
          f"{len(coupons)} coupons, and {len(fav_pairs)} favourites.")


if __name__ == "__main__":
    raise SystemExit("Run python setup.py from the repository root to initialize the demo.")
