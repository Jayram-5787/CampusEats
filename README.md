# CampusEats

**Published by [Jayram Mule](https://github.com/Jayram-5787)** · [Jayram-5787/CampusEats](https://github.com/Jayram-5787/CampusEats)

When is the best time to grab lunch on campus? CampusEats follows a canteen order from the student’s tray to the kitchen, then uses the order history to show which stalls are busiest and when the queues tend to ease.

[Project report](docs/report.md) · [Database diagram](docs/er_diagram.md) · [SQL examples](db/queries.sql) · [Demo walkthrough](docs/viva_notes.md)

![CampusEats home page with a 3D thali and the Lunch rush, decoded headline](docs/screenshots/01-home.png)

## What you can try

| Page | Try it | What happens behind the scenes |
| --- | --- | --- |
| Home | Scroll to separate the dishes in the thali. | The 3D scene connects each part of an order to a table. A second scene shows sales by day and hour. |
| Order | Pick a stall, add dishes and submit a demo order. | A stored procedure saves the order, items and simulated payment in a transaction. A trigger checks stock. |
| Kitchen | Move a ticket to the next status. | The status change appears in the audit log. Menu price changes have their own history. |
| Dashboard | Filter by canteen and date range. Open a card’s SQL. | Aggregations and window functions surface busy hours, popular dishes and quieter times. |
| Viva | Run a query or compare a commit with a rollback. | Thirteen lessons cover joins, constraints, transactions, indexes and other DBMS topics. |
| Schema | Select a table to see sample rows. | The explorer reads MySQL metadata for 15 tables and 18 foreign keys. |

| Peak-hour analytics | Student ordering |
| --- | --- |
| ![Dashboard showing orders by hour and the quietest time to visit](docs/screenshots/04-dashboard.png) | ![Student ordering screen with a stall selector and a tray](docs/screenshots/09-order.png) |

**This is a classroom simulation.** The seed generator creates fictional customers and orders. Payments and wallet balances are simulated. Keep the Flask app and its SQL playground on your own computer.

## Run on Windows with VS Code

Install Python 3.10 or newer with the Windows Python launcher and Docker Desktop with Docker Compose v2. Start Docker Desktop. The browser loads fonts, Three.js, GSAP, Lenis and Chart.js from external services, so the full interface needs internet access.

### 1. Open the project

If you have the ZIP, extract it and open the folder containing `setup.py` in VS Code. To clone from GitHub, use the following commands in PowerShell.

```powershell
git clone https://github.com/Jayram-5787/CampusEats.git
cd CampusEats
```

### 2. Prepare a local environment

Run these commands once from the project root. Using the virtual environment’s Python directly also works when PowerShell blocks activation scripts.

```powershell
py -3 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe setup.py --init-env
```

The last command generates a private `.env` with separate database passwords. It preserves an existing file. Keep this file local and retain it for future runs. Only [.env.example](.env.example) belongs in Git.

### 3. Start MySQL and load demo data

Use a fresh, dedicated local MySQL instance. Docker publishes its port only on the loopback interface. If port 3306 is already occupied, set `DB_PORT=3307` in `.env` before starting Docker.

```powershell
docker compose up -d --wait
.\.venv\Scripts\python.exe setup.py
```

Setup creates the tables, views, triggers, stored routines and database accounts. It then loads 3 canteens, 11 stalls, 62 menu items and 160 fictional customers, along with a month of orders. The number of orders depends on the dates in the sample.

### 4. Launch the app

```powershell
.\.venv\Scripts\python.exe backend/app.py
```

Open [CampusEats on your computer](http://127.0.0.1:5000/). Try [Order](http://127.0.0.1:5000/order.html), [Kitchen](http://127.0.0.1:5000/kitchen.html) and [Dashboard](http://127.0.0.1:5000/dashboard.html).

For later sessions, start Docker Desktop, run `docker compose up -d --wait` and launch the app. Stop Flask with **Ctrl+C**. Run `docker compose stop` to stop MySQL while keeping its data.

On macOS or Linux, create the environment with `python3 -m venv .venv` and use `.venv/bin/python` in place of `.\.venv\Scripts\python.exe`.

### Refresh the demo only when needed

Normal setup stops if the database already contains tables. **The following command deletes and rebuilds the CampusEats demo tables, including any orders you entered.** Use it only when you intend to replace the data. Stop Flask first.

```powershell
.\.venv\Scripts\python.exe setup.py --reset
```

## Verify the project

You can run the [setup tests](tests/test_setup.py) without starting MySQL. They check password generation and the safeguards against overwriting existing data.

```powershell
.\.venv\Scripts\python.exe -m unittest discover -s tests
```

With the local app running, open a second terminal at the project root. The [API smoke test](tests/smoke_test.py) creates and cancels a demo order, checks the audit log and tests how the app handles an unavailable item. It changes the local demo data.

```powershell
.\.venv\Scripts\python.exe tests/smoke_test.py
```

The optional web export uses Node.js 22.18 or newer. Its offline test starts a temporary mock API and leaves your database untouched.

```powershell
node --test tests/snapshot_test.mjs
```

## Optional read-only website

With the Flask app running against **fictional data only**, run `node scripts/build_snapshot.mjs`. The exporter collects demo responses and copies the frontend to `dist/`. It also exercises the transaction and constraint examples. Review the generated data before sharing it. Any files in a public static site are accessible to visitors.

Preview the export with `.\.venv\Scripts\python.exe -m http.server 8000 --bind 127.0.0.1 --directory dist` and open [the preview](http://127.0.0.1:8000/). If you choose to host the demo, publish only the contents of `dist/`. The hosted snapshot supports browsing, charts and saved examples. Placing orders, updating the kitchen and running new SQL require the local app.

## Source guide

| Area | Files |
| --- | --- |
| Database | [Schema](db/schema.sql), [views](db/views.sql), [triggers](db/triggers.sql), [procedures](db/procedures.sql), [permissions](db/roles.sql) |
| Backend | [Flask application](backend/app.py), [routes](backend/routes/), [connection pool](backend/db.py) |
| Frontend | [HTML pages](frontend/), [JavaScript](frontend/js/), [3D scenes](frontend/js/three/), [styles](frontend/css/style.css) |
| Data and analysis | [Seed generator](seed/generate_seed.py), [normalization](docs/normalization.md), [index comparison](db/explain_demo.sql) |
| Walkthrough | [Screenshots](docs/screenshots/), [project report](docs/report.md), [viva notes](docs/viva_notes.md) |
