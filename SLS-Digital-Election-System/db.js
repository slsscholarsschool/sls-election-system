const { Pool } = require('pg');
const bcrypt = require('bcryptjs');
const path = require('path');
const fs = require('fs');

if (!process.env.DATABASE_URL) {
  console.error('DATABASE_URL is not set. Add it to your .env file (see .env.example) or your hosting provider\'s environment variables.');
  process.exit(1);
}

// Render (and most managed Postgres hosts) require SSL for external connections;
// a local Postgres on your own machine usually doesn't need it.
const useSSL = !/localhost|127\.0\.0\.1/.test(process.env.DATABASE_URL);
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: useSSL ? { rejectUnauthorized: false } : false,
  max: 20,                      // handle a burst of voters submitting at once
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 10000
});

async function init() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS positions (
      id SERIAL PRIMARY KEY,
      title TEXT NOT NULL,
      group_name TEXT DEFAULT NULL,
      is_contested BOOLEAN NOT NULL DEFAULT TRUE,
      sort_order INTEGER NOT NULL DEFAULT 0
    )
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS candidates (
      id SERIAL PRIMARY KEY,
      position_id INTEGER NOT NULL REFERENCES positions(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      class_name TEXT,
      photo TEXT DEFAULT ''
    )
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS votes (
      id SERIAL PRIMARY KEY,
      ballot_id TEXT NOT NULL,
      position_id INTEGER NOT NULL REFERENCES positions(id) ON DELETE CASCADE,
      candidate_id INTEGER NOT NULL REFERENCES candidates(id) ON DELETE CASCADE,
      voted_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS admins (
      username TEXT PRIMARY KEY,
      password_hash TEXT NOT NULL
    )
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT
    )
  `);

  const settingDefaults = {
    election_title: 'SLS Scholars School Elections',
    election_status: 'draft',       // draft | open | closed
    results_published: '0'          // '0' | '1'
  };
  for (const [k, v] of Object.entries(settingDefaults)) {
    await pool.query(
      'INSERT INTO settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO NOTHING',
      [k, v]
    );
  }

  // Seed positions/candidates from data/candidates.json only if positions table is empty
  const posCountResult = await pool.query('SELECT COUNT(*) AS c FROM positions');
  const posCount = Number(posCountResult.rows[0].c);
  if (posCount === 0) {
    const seedPath = path.join(__dirname, 'data', 'candidates.json');
    if (fs.existsSync(seedPath)) {
      const seed = JSON.parse(fs.readFileSync(seedPath, 'utf-8'));
      if (seed.electionTitle) {
        await pool.query('UPDATE settings SET value = $1 WHERE key = $2', [seed.electionTitle, 'election_title']);
      }
      let idx = 0;
      for (const pos of (seed.positions || [])) {
        const posResult = await pool.query(
          'INSERT INTO positions (title, group_name, is_contested, sort_order) VALUES ($1, $2, $3, $4) RETURNING id',
          [pos.title, pos.group || null, pos.contested !== false, idx]
        );
        const positionId = posResult.rows[0].id;
        for (const c of (pos.candidates || [])) {
          await pool.query(
            'INSERT INTO candidates (position_id, name, class_name, photo) VALUES ($1, $2, $3, $4)',
            [positionId, c.name, c.className || '', c.photo || '']
          );
        }
        idx++;
      }
    }
  }

  // Default admin account: username 'admin', password 'sls@election2026' (change after first login)
  const adminExists = await pool.query('SELECT 1 FROM admins WHERE username = $1', ['admin']);
  if (adminExists.rows.length === 0) {
    const hash = bcrypt.hashSync('sls@election2026', 10);
    await pool.query('INSERT INTO admins (username, password_hash) VALUES ($1, $2)', ['admin', hash]);
  }
}

const ready = init().catch(err => {
  console.error('Database initialization failed:', err.message);
  process.exit(1);
});

module.exports = { pool, ready };
