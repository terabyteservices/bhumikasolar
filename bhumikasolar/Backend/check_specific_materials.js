
import mysql from 'mysql2/promise';
import dotenv from 'dotenv';
dotenv.config();

async function getDb() {
    return mysql.createPool({
        host: process.env.DB_HOST || 'localhost',
        port: Number(process.env.DB_PORT || '3306'),
        user: process.env.DB_USER || 'root',
        password: process.env.DB_PASSWORD || '',
        database: process.env.DB_NAME || 'solar',
        waitForConnections: true,
        connectionLimit: 10,
        queueLimit: 0
    });
}

async function checkDCCable() {
    try {
        console.log('Checking DC CABLE materials...');
        const db = await getDb();

        // 1. Check specifically for ID 37
        const [mat37] = await db.execute('SELECT * FROM materials WHERE id = ?', ['37']);
        if (mat37.length > 0) {
            console.log('\n--- Material ID 37 ---');
            console.log(mat37[0]);

            // Check options for 37
            const [opts37] = await db.execute('SELECT * FROM material_options WHERE material_id = ?', ['37']);
            console.log(`Options for ID 37: ${opts37.length}`);
            opts37.forEach(o => console.log(` - [${o.id}] ${o.name} (Active: ${o.is_active})`));
        } else {
            console.log('\n--- Material ID 37 NOT FOUND ---');
        }

        // 2. Check all materials with name like "DC CABLE"
        console.log('\n--- All Materials LIKE "DC CABLE" ---');
        const [allDC] = await db.execute('SELECT * FROM materials WHERE name LIKE ? ORDER BY created_at DESC', ['%DC CABLE%']);

        for (const m of allDC) {
            console.log(`\nMaterial: [${m.id}] ${m.name}`);
            console.log(` Category: ${m.category}`);
            console.log(` Active: ${m.is_active}`);
            console.log(` Created: ${m.created_at}`);

            const [opts] = await db.execute('SELECT * FROM material_options WHERE material_id = ?', [m.id]);
            console.log(` Options: ${opts.length}`);
            opts.forEach(o => console.log(`  - [${o.id}] ${o.name} (Active: ${o.is_active})`));
        }

    } catch (error) {
        console.error('Error checking materials:', error);
    } finally {
        process.exit(0);
    }
}

checkDCCable();
