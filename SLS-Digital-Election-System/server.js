require('dotenv').config();
const crypto = require('crypto');
const express = require('express');
const session = require('express-session');
const bcrypt = require('bcryptjs');
const { pool, ready } = require('./db');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(session({
  secret: process.env.SESSION_SECRET || 'sls-election-change-this-secret',
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, maxAge: 1000 * 60 * 60 * 4 } // 4 hour admin session
}));

// ---------- helpers ----------
async function getSetting(key) {
  const r = await pool.query('SELECT value FROM settings WHERE key = $1', [key]);
  return r.rows[0] ? r.rows[0].value : null;
}
async function setSetting(key, value) {
  await pool.query(
    'INSERT INTO settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value',
    [key, String(value)]
  );
}
function requireAdmin(req, res, next) {
  if (req.session && req.session.isAdmin) return next();
  return res.status(401).json({ error: 'Admin login required' });
}
async function positionsWithCandidates() {
  const posResult = await pool.query('SELECT * FROM positions ORDER BY sort_order, id');
  const out = [];
  for (const p of posResult.rows) {
    const candResult = await pool.query('SELECT * FROM candidates WHERE position_id = $1 ORDER BY id', [p.id]);
    out.push({ ...p, candidates: candResult.rows });
  }
  return out;
}
// Wraps an async route handler so thrown errors become a clean 500 instead of crashing the process.
function h(fn) {
  return (req, res) => fn(req, res).catch(err => {
    console.error(err);
    if (!res.headersSent) res.status(500).json({ error: 'Something went wrong. Please try again.' });
  });
}

// ============ PUBLIC API ============

app.get('/api/election', h(async (req, res) => {
  res.json({
    title: await getSetting('election_title'),
    status: await getSetting('election_status'),
    resultsPublished: (await getSetting('results_published')) === '1'
  });
}));

app.get('/api/candidates', h(async (req, res) => {
  const positions = await positionsWithCandidates();
  res.json({
    contested: positions.filter(p => p.is_contested),
    unopposed: positions.filter(p => !p.is_contested)
  });
}));

// Cast one complete ballot anonymously: { votes: [{ positionId, candidateId }, ...] }
app.post('/api/vote', h(async (req, res) => {
  const { votes } = req.body;
  if (!Array.isArray(votes) || votes.length === 0) {
    return res.status(400).json({ error: 'votes[] is required' });
  }
  if ((await getSetting('election_status')) !== 'open') {
    return res.status(403).json({ error: 'Voting is not currently open.' });
  }

  const ballotId = crypto.randomUUID();
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    for (const v of votes) {
      const cand = await client.query(
        'SELECT * FROM candidates WHERE id = $1 AND position_id = $2 AND position_id IN (SELECT id FROM positions WHERE is_contested = true)',
        [v.candidateId, v.positionId]
      );
      if (cand.rows.length === 0) throw new Error('Invalid candidate/position selection');
      await client.query(
        'INSERT INTO votes (ballot_id, position_id, candidate_id, voted_at) VALUES ($1, $2, $3, now())',
        [ballotId, v.positionId, v.candidateId]
      );
    }
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    return res.status(400).json({ error: err.message });
  } finally {
    client.release();
  }

  res.json({ success: true, message: 'Your vote has been recorded. Thank you for participating!' });
}));

// Public results — only served once admin publishes them
app.get('/api/results', h(async (req, res) => {
  if ((await getSetting('results_published')) !== '1') {
    return res.status(403).json({ error: 'Results have not been published yet.' });
  }
  const positions = await positionsWithCandidates();

  async function buildResult(p) {
    const tally = await pool.query('SELECT candidate_id, COUNT(*) as votes FROM votes WHERE position_id = $1 GROUP BY candidate_id', [p.id]);
    const tallyMap = Object.fromEntries(tally.rows.map(t => [t.candidate_id, Number(t.votes)]));
    const candidates = p.candidates.map(c => ({ ...c, votes: tallyMap[c.id] || 0 }));
    const totalVotes = candidates.reduce((s, c) => s + c.votes, 0);
    return { id: p.id, title: p.title, group: p.group_name, totalVotes, candidates };
  }

  const contested = [];
  for (const p of positions.filter(p => p.is_contested)) contested.push(await buildResult(p));

  res.json({
    title: await getSetting('election_title'),
    contested,
    unopposed: positions.filter(p => !p.is_contested).map(p => ({
      id: p.id, title: p.title, group: p.group_name, candidates: p.candidates
    }))
  });
}));

// ============ ADMIN API ============

app.post('/api/admin/login', h(async (req, res) => {
  const { username, password } = req.body;
  const r = await pool.query('SELECT * FROM admins WHERE username = $1', [username]);
  const admin = r.rows[0];
  if (!admin || !bcrypt.compareSync(password || '', admin.password_hash)) {
    return res.status(401).json({ error: 'Invalid username or password' });
  }
  req.session.isAdmin = true;
  req.session.username = username;
  res.json({ success: true });
}));

app.post('/api/admin/logout', requireAdmin, (req, res) => {
  req.session.destroy(() => res.json({ success: true }));
});

app.get('/api/admin/me', (req, res) => {
  res.json({ loggedIn: !!(req.session && req.session.isAdmin) });
});

app.post('/api/admin/change-password', requireAdmin, h(async (req, res) => {
  const { currentPassword, newPassword } = req.body;
  const r = await pool.query('SELECT * FROM admins WHERE username = $1', [req.session.username]);
  const admin = r.rows[0];
  if (!bcrypt.compareSync(currentPassword || '', admin.password_hash)) {
    return res.status(401).json({ error: 'Current password is incorrect' });
  }
  if (!newPassword || newPassword.length < 6) {
    return res.status(400).json({ error: 'New password must be at least 6 characters' });
  }
  const hash = bcrypt.hashSync(newPassword, 10);
  await pool.query('UPDATE admins SET password_hash = $1 WHERE username = $2', [hash, req.session.username]);
  res.json({ success: true });
}));

// Election controls
app.get('/api/admin/election', requireAdmin, h(async (req, res) => {
  res.json({
    title: await getSetting('election_title'),
    status: await getSetting('election_status'),
    resultsPublished: (await getSetting('results_published')) === '1'
  });
}));
app.put('/api/admin/election', requireAdmin, h(async (req, res) => {
  const { title, status, resultsPublished } = req.body;
  if (title !== undefined) await setSetting('election_title', title);
  if (status !== undefined) {
    if (!['draft', 'open', 'closed'].includes(status)) return res.status(400).json({ error: 'Invalid status' });
    await setSetting('election_status', status);
  }
  if (resultsPublished !== undefined) await setSetting('results_published', resultsPublished ? '1' : '0');
  res.json({ success: true });
}));
app.post('/api/admin/reset-votes', requireAdmin, h(async (req, res) => {
  await pool.query('DELETE FROM votes');
  await setSetting('results_published', '0');
  res.json({ success: true, message: 'All votes have been cleared.' });
}));

// Positions & candidates management
app.post('/api/admin/positions', requireAdmin, h(async (req, res) => {
  const { title, group, contested } = req.body;
  if (!title) return res.status(400).json({ error: 'title is required' });
  const maxOrderResult = await pool.query('SELECT COALESCE(MAX(sort_order), -1) as m FROM positions');
  const maxOrder = Number(maxOrderResult.rows[0].m);
  const info = await pool.query(
    'INSERT INTO positions (title, group_name, is_contested, sort_order) VALUES ($1, $2, $3, $4) RETURNING id',
    [title, group || null, contested !== false, maxOrder + 1]
  );
  res.json({ id: info.rows[0].id });
}));
app.put('/api/admin/positions/:id', requireAdmin, h(async (req, res) => {
  const { title, group, contested } = req.body;
  await pool.query(
    'UPDATE positions SET title = COALESCE($1, title), group_name = $2, is_contested = $3 WHERE id = $4',
    [title, group === undefined ? null : group, contested !== false, req.params.id]
  );
  res.json({ success: true });
}));
app.delete('/api/admin/positions/:id', requireAdmin, h(async (req, res) => {
  await pool.query('DELETE FROM positions WHERE id = $1', [req.params.id]);
  res.json({ success: true });
}));

app.post('/api/admin/candidates', requireAdmin, h(async (req, res) => {
  const { positionId, name, className, photo } = req.body;
  if (!positionId || !name) return res.status(400).json({ error: 'positionId and name are required' });
  const info = await pool.query(
    'INSERT INTO candidates (position_id, name, class_name, photo) VALUES ($1, $2, $3, $4) RETURNING id',
    [positionId, name, className || '', photo || '']
  );
  res.json({ id: info.rows[0].id });
}));
app.put('/api/admin/candidates/:id', requireAdmin, h(async (req, res) => {
  const { name, className, photo } = req.body;
  await pool.query(
    'UPDATE candidates SET name = COALESCE($1, name), class_name = COALESCE($2, class_name), photo = COALESCE($3, photo) WHERE id = $4',
    [name, className, photo, req.params.id]
  );
  res.json({ success: true });
}));
app.delete('/api/admin/candidates/:id', requireAdmin, h(async (req, res) => {
  await pool.query('DELETE FROM candidates WHERE id = $1', [req.params.id]);
  res.json({ success: true });
}));

// Live turnout (ballots cast — anonymous, so no per-voter identity is tracked)
app.get('/api/admin/turnout', requireAdmin, h(async (req, res) => {
  const totalResult = await pool.query('SELECT COUNT(DISTINCT ballot_id) as n FROM votes');
  const perPositionResult = await pool.query(`
    SELECT p.id, p.title, p.group_name, COUNT(v.id) as votes
    FROM positions p LEFT JOIN votes v ON v.position_id = p.id
    WHERE p.is_contested = true
    GROUP BY p.id ORDER BY p.sort_order, p.id
  `);
  res.json({
    totalBallots: Number(totalResult.rows[0].n),
    perPosition: perPositionResult.rows.map(r => ({ ...r, votes: Number(r.votes) }))
  });
}));

// Live results for admin (visible regardless of publish state)
app.get('/api/admin/results', requireAdmin, h(async (req, res) => {
  const positions = await positionsWithCandidates();
  const results = [];
  for (const p of positions.filter(p => p.is_contested)) {
    const tally = await pool.query('SELECT candidate_id, COUNT(*) as votes FROM votes WHERE position_id = $1 GROUP BY candidate_id', [p.id]);
    const tallyMap = Object.fromEntries(tally.rows.map(t => [t.candidate_id, Number(t.votes)]));
    const candidates = p.candidates.map(c => ({ ...c, votes: tallyMap[c.id] || 0 }));
    const totalVotes = candidates.reduce((s, c) => s + c.votes, 0);
    results.push({ id: p.id, title: p.title, group: p.group_name, totalVotes, candidates });
  }
  res.json({ results });
}));

// ============ static frontend ============
app.use(express.static(__dirname, { extensions: ['html'] }));

ready.then(() => {
  app.listen(PORT, () => {
    console.log(`SLS Digital Election System running at http://localhost:${PORT}`);
  });
}).catch(err => {
  console.error('Failed to start:', err.message);
  process.exit(1);
});
