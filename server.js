require('dotenv').config();
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const cfg = require('./lib/config');
const { evaluateWorkload } = require('./lib/calculator');
const { ensureTable } = require('./lib/db');

const app = express();
app.use(express.json());

// Static files (used locally & on Render; Vercel serves public/ via CDN automatically)
const publicDir = path.join(__dirname, 'public');
app.use(express.static(publicDir));

// Mandatory GET /health endpoint
app.get(['/health', '/api/health'], (req, res) => {
  const commit = (
    process.env.VERCEL_GIT_COMMIT_SHA ||
    process.env.RENDER_GIT_COMMIT ||
    process.env.GIT_COMMIT ||
    'dev-local'
  ).slice(0, 7);

  res.json({
    roll_no: process.env.ROLL_NO || '2300320100147',
    problem: 2,
    commit
  });
});

// Expose system parameters & preset templates
app.get('/api/config', (req, res) => {
  res.json(cfg);
});

// Requirement 7: REST API POST /api/estimate
app.post('/api/estimate', (req, res) => {
  try {
    const result = evaluateWorkload(req.body);
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Requirement 5: Save scenario to cloud database
app.post('/api/scenarios', async (req, res) => {
  try {
    const name = (req.body.name || 'Untitled Scenario').toString().trim().slice(0, 80);
    const result = evaluateWorkload(req.body);
    const id = crypto.randomBytes(4).toString('hex');
    const db = await ensureTable();
    await db.query(
      'INSERT INTO scenarios (id, name, input, result) VALUES ($1, $2, $3, $4)',
      [id, name, JSON.stringify(result.input), JSON.stringify(result)]
    );
    res.status(201).json({ id, name, shareUrl: `/scenario/${id}`, result });
  } catch (err) {
    const status = err.message.includes('DATABASE_URL') ? 500 : 400;
    res.status(status).json({ error: err.message });
  }
});

// List saved scenarios (for Compare & history)
app.get('/api/scenarios', async (req, res) => {
  try {
    const db = await ensureTable();
    const { rows } = await db.query(
      'SELECT id, name, input, result, created_at FROM scenarios ORDER BY created_at DESC LIMIT 50'
    );
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Fetch one saved scenario by ID
app.get('/api/scenarios/:id', async (req, res) => {
  try {
    const db = await ensureTable();
    const { rows } = await db.query(
      'SELECT id, name, input, result, created_at FROM scenarios WHERE id = $1',
      [req.params.id]
    );
    if (!rows.length) return res.status(404).json({ error: 'Scenario not found.' });
    res.json(rows[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Support shareable /scenario/:id URLs locally and on Render
app.get('/scenario/:id', (req, res) => {
  res.sendFile(path.join(publicDir, 'index.html'));
});

// Start HTTP listener when run directly (local or Render); export app for Vercel Serverless
if (require.main === module) {
  const PORT = process.env.PORT || 3000;
  app.listen(PORT, () => console.log(`CloudWise running at http://localhost:${PORT}`));
}

module.exports = app;
