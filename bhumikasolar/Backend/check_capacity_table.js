import 'dotenv/config';
import { getDb } from './db.js';

async function check() {
    try {
        console.log('ENV DB_HOST:', process.env.DB_HOST);
        console.log('ENV DB_PORT:', process.env.DB_PORT);
        console.log('ENV DB_USER:', process.env.DB_USER);
        console.log('ENV DB_NAME:', process.env.DB_NAME);

        const db = await getDb();
        const [rows] = await db.execute('DESC capacity');
        console.log('Schema:', JSON.stringify(rows, null, 2));
        const [data] = await db.execute('SELECT * FROM capacity');
        console.log('Data:', JSON.stringify(data, null, 2));
        process.exit(0);
    } catch (e) {
        console.error(e);
        process.exit(1);
    }
}
check();
