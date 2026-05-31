const initSqlJs = require('sql.js');
const path      = require('path');
const fs        = require('fs');

const DB_PATH = path.join(__dirname, 'trip.db');
let db;

async function initDb() {
  const SQL = await initSqlJs();
  if (fs.existsSync(DB_PATH)) {
    db = new SQL.Database(fs.readFileSync(DB_PATH));
  } else {
    db = new SQL.Database();
  }

  db.run(`PRAGMA foreign_keys = ON`);
  db.run(`
    CREATE TABLE IF NOT EXISTS trips (
      id TEXT PRIMARY KEY, title TEXT NOT NULL,
      date_from TEXT DEFAULT '', date_to TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
    );
    CREATE TABLE IF NOT EXISTS members (
      id TEXT PRIMARY KEY, trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
      name TEXT NOT NULL, position INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS expenses (
      id TEXT PRIMARY KEY, trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
      type TEXT NOT NULL DEFAULT 'group', desc TEXT NOT NULL,
      amount REAL NOT NULL DEFAULT 0,
      paid_by TEXT NOT NULL, to_member TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
    );
    CREATE TABLE IF NOT EXISTS sub_items (
      id TEXT PRIMARY KEY, expense_id TEXT NOT NULL REFERENCES expenses(id) ON DELETE CASCADE,
      desc TEXT NOT NULL, amount REAL NOT NULL,
      split_with TEXT NOT NULL DEFAULT 'ALL',
      position INTEGER NOT NULL DEFAULT 0
    );
  `);
  persist();
  return db;
}

function persist() {
  fs.writeFileSync(DB_PATH, Buffer.from(db.export()));
}

function all(sql, params = []) {
  const stmt = db.prepare(sql);
  stmt.bind(params);
  const rows = [];
  while (stmt.step()) rows.push(stmt.getAsObject());
  stmt.free();
  return rows;
}
function get(sql, params = []) { return all(sql, params)[0] || null; }
function run(sql, params = []) { db.run(sql, params); persist(); }

// ─── TRIP QUERIES ─────────────────────────────────────────────────────────────
const tripQueries = {
  list: () => all(`
    SELECT t.id, t.title, t.date_from, t.date_to, t.created_at,
      COUNT(DISTINCT m.id) AS member_count,
      COUNT(DISTINCT e.id) AS expense_count,
      COALESCE(SUM(si.amount), 0) AS total,
      GROUP_CONCAT(DISTINCT m.name) AS member_names
    FROM trips t
    LEFT JOIN members m ON m.trip_id = t.id
    LEFT JOIN expenses e ON e.trip_id = t.id
    LEFT JOIN sub_items si ON si.expense_id = e.id
    GROUP BY t.id ORDER BY t.created_at DESC
  `),
  findById: id => get(`SELECT * FROM trips WHERE id = ?`, [id]),
  create: ({ id, title, dateFrom, dateTo }) =>
    run(`INSERT INTO trips (id,title,date_from,date_to) VALUES (?,?,?,?)`, [id, title, dateFrom||'', dateTo||'']),
  update: ({ id, title, dateFrom, dateTo }) =>
    run(`UPDATE trips SET title=?,date_from=?,date_to=? WHERE id=?`, [title, dateFrom||'', dateTo||'', id]),
  delete: id => run(`DELETE FROM trips WHERE id=?`, [id])
};

// ─── MEMBER QUERIES ───────────────────────────────────────────────────────────
const memberQueries = {
  forTrip: tripId => all(`SELECT * FROM members WHERE trip_id=? ORDER BY position`, [tripId]),
  deleteForTrip: tripId => run(`DELETE FROM members WHERE trip_id=?`, [tripId]),
  create: ({ id, tripId, name, position }) =>
    run(`INSERT INTO members (id,trip_id,name,position) VALUES (?,?,?,?)`, [id, tripId, name, position]),
  replaceAll(tripId, names) {
    memberQueries.deleteForTrip(tripId);
    names.forEach((name, i) =>
      memberQueries.create({ id:`${tripId}_m${i}_${Date.now()}`, tripId, name, position: i })
    );
  }
};

// ─── EXPENSE QUERIES ──────────────────────────────────────────────────────────
const expenseQueries = {
  forTrip: tripId => all(`SELECT * FROM expenses WHERE trip_id=? ORDER BY created_at, id`, [tripId]),
  findById: (id, tripId) => get(`SELECT * FROM expenses WHERE id=? AND trip_id=?`, [id, tripId]),
  create: ({ id, tripId, type, desc, amount=0, paidBy, toMember }) =>
    run(`INSERT INTO expenses (id,trip_id,type,desc,amount,paid_by,to_member) VALUES (?,?,?,?,?,?,?)`,
        [id, tripId, type, desc, Number(amount)||0, paidBy, toMember||null]),
  update: ({ id, tripId, type, desc, amount=0, paidBy, toMember }) =>
    run(`UPDATE expenses SET type=?,desc=?,amount=?,paid_by=?,to_member=? WHERE id=? AND trip_id=?`,
        [type, desc, Number(amount)||0, paidBy, toMember||null, id, tripId]),
  delete: (id, tripId) => run(`DELETE FROM expenses WHERE id=? AND trip_id=?`, [id, tripId])
};

// ─── SUB-ITEM QUERIES ─────────────────────────────────────────────────────────
const subItemQueries = {
  forExpense: expenseId => all(`SELECT * FROM sub_items WHERE expense_id=? ORDER BY position, id`, [expenseId]),
  findById: (id, expenseId) => get(`SELECT * FROM sub_items WHERE id=? AND expense_id=?`, [id, expenseId]),
  create: ({ id, expenseId, desc, amount, splitWith, position }) =>
    run(`INSERT INTO sub_items (id,expense_id,desc,amount,split_with,position) VALUES (?,?,?,?,?,?)`,
        [id, expenseId, desc, amount, splitWith||'ALL', position||0]),
  update: ({ id, expenseId, desc, amount, splitWith }) =>
    run(`UPDATE sub_items SET desc=?,amount=?,split_with=? WHERE id=? AND expense_id=?`,
        [desc, amount, splitWith||'ALL', id, expenseId]),
  delete: (id, expenseId) => run(`DELETE FROM sub_items WHERE id=? AND expense_id=?`, [id, expenseId]),
  deleteForExpense: expenseId => run(`DELETE FROM sub_items WHERE expense_id=?`, [expenseId])
};

// ─── BUILD FULL TRIP PAYLOAD ──────────────────────────────────────────────────
function buildTripPayload(tripId) {
  const trip = tripQueries.findById(tripId);
  if (!trip) return null;

  const members = memberQueries.forTrip(tripId).map(m => m.name);
  const expenses = expenseQueries.forTrip(tripId).map(e => {
    const subItems = subItemQueries.forExpense(e.id).map(s => ({
      id: s.id, desc: s.desc, amount: s.amount, splitWith: s.split_with
    }));
    // Amount: sum of sub-items for group/advance, direct amount for transfers
    const amount = subItems.length
      ? subItems.reduce((sum, s) => sum + s.amount, 0)
      : Number(e.amount) || 0;
    return {
      id: e.id, type: e.type, desc: e.desc,
      amount, paidBy: e.paid_by, to: e.to_member || '',
      subItems
    };
  });

  return {
    id: trip.id, title: trip.title,
    dateFrom: trip.date_from || '', dateTo: trip.date_to || '',
    members, expenses, createdAt: trip.created_at
  };
}

module.exports = { initDb, tripQueries, memberQueries, expenseQueries, subItemQueries, buildTripPayload };
