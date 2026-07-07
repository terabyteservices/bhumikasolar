
import { getDb } from './db.js';

async function run() {
    try {
        const db = await getDb();
        const [rows] = await db.execute('SELECT id, name, city, is_active FROM teams WHERE is_active = 1');
        console.log(rows);
        process.exit(0);
    } catch (e) {
        console.error(e);
        process.exit(1);
    }
}

run();
