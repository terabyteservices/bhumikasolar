import { getDb } from './db.js';

async function checkProjects() {
  try {
    const db = await getDb();
    const [rows] = await db.execute('SELECT id, customer_name, created_by_user_id, sales_person FROM projects LIMIT 5');
    console.log('Projects in DB:');
    console.table(rows);
  } catch (e) {
    console.error('DB check failed:', e.message);
  }
  process.exit(0);
}

checkProjects();
