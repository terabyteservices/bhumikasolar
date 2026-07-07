import { getDb } from './db.js';

async function checkReviews() {
    try {
        const db = await getDb();
        const [rows] = await db.execute('SELECT * FROM reviews');
        console.log('Total Reviews:', rows.length);
        console.log('Reviews Data:', JSON.stringify(rows, null, 2));
        process.exit(0);
    } catch (error) {
        console.error('Error:', error);
        process.exit(1);
    }
}

checkReviews();
