const express = require('express');
const path    = require('path');
const { initDb } = require('./db');

const app  = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

initDb().then(() => {
  app.use('/api/trips',                             require('./routes/trips'));
  app.use('/api/trips/:id/expenses',                require('./routes/expenses'));
  app.use('/api/trips/:id/expenses/:eid/subitems',  require('./routes/subitems'));

  app.get('*', (req, res) =>
    res.sendFile(path.join(__dirname, 'public', 'index.html'))
  );
  app.use((err, req, res, next) => {
    console.error(err.stack);
    res.status(500).json({ ok: false, error: 'Internal server error' });
  });

  app.listen(PORT, () => {
    console.log(`ICTMU Trip Expense Breakdown → http://localhost:${PORT}`);
    console.log(`Database → ${path.join(__dirname, 'trip.db')}`);
  });
}).catch(err => { console.error('DB init failed:', err); process.exit(1); });
