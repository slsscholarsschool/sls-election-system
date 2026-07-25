// Switches voting to OPEN so you can try the polling-station pages immediately.
// Run with: npm run demo

require('dotenv').config();
const { pool, ready } = require('../db');

async function main() {
  await ready;
  await pool.query(
    "INSERT INTO settings (key, value) VALUES ('election_status', 'open') ON CONFLICT (key) DO UPDATE SET value = 'open'"
  );
  console.log('Demo mode ready:');
  console.log('  Voting status set to OPEN');
  console.log('  Open any polling-station page directly, e.g. http://localhost:3000/vote-aspl.html');
  console.log('  Admin login: admin / sls@election2026 (or whatever you changed it to)');
  await pool.end();
}

main().catch(err => {
  console.error('Demo setup failed:', err.message);
  process.exit(1);
});
