import { getDb } from './db.js';

async function checkUsers() {
  try {
    const db = await getDb();
    const [rows] = await db.execute('SELECT id, name, role FROM users WHERE id IN (26) OR role = "CALLING_TEAM"');
    console.log('Users in DB:');
    console.table(rows);
  } catch (e) {
    console.error('DB check failed:', e.message);
  }
  process.exit(0);
}

checkUsers();
