# ICTMU Trip Expense Breakdown v3

## Default Login

| Username | Password |
|----------|----------|
| admin    | admin123 |

> Sessions expire at **7:00 PM** daily.

## Setup

```bash
npm install
npm start        # → http://localhost:3000
npm run dev      # with auto-reload
PORT=8080 npm start
```

## Database

`trip.db` is auto-created on first run (SQLite via sql.js).

```
trips     (id, title, date_from, date_to, created_at)
members   (id, trip_id, name, position)
expenses  (id, trip_id, type, desc, paid_by, to_member, created_at)
sub_items (id, expense_id, desc, amount, split_with, position)
```

## REST API

```
GET/POST/PUT/DELETE  /api/trips
GET/POST/PUT/DELETE  /api/trips/:id/expenses
GET/POST/PUT/DELETE  /api/trips/:id/expenses/:eid/subitems
```

## Excel Import Format

Matches the ICTMU spreadsheet format exactly:

| price | description | paid    | type   |   | breakdown | desc            | NAMES |
|-------|-------------|---------|--------|---|-----------|-----------------|-------|
| 1017  | MCDO        | MICHAEL | group  |   | 89        | café drinks     | M&K   |
|       |             |         |        |   | 99        | ice cream       | SAM   |
|       |             |         |        |   | 829       | full meal       | MKS   |
| 585   | KABINGAN    | KEANU   | group  |   | 140       | papaitan        | MKS   |

**NAMES values:**
- `MKS` or `ALL` → split equally among all members
- `M&K`, `K&S`, `M&S` → split between those two (by first initial)
- `SAM`, `KEANU`, `MICHAEL` → assigned to that person only

## Project Structure

```
ictmu-v3/
├── server.js
├── db.js
├── routes/
│   ├── trips.js
│   ├── expenses.js
│   └── subitems.js     ← new CRUD for sub-items
├── trip.db             ← auto-created
└── public/
    ├── index.html
    ├── style.css
    ├── app.js
    └── xlsx.min.js
```
