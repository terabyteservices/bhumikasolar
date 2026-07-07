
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

async function checkData() {
    try {
        const db = await getDb();

        console.log('--- HYBRID MODULES ---');
        const [hybrid] = await db.execute("SELECT id, name, category, is_active FROM materials WHERE category LIKE 'Hybrid%' AND name LIKE '%MODULE%'");
        if (hybrid.length === 0) console.log("No Hybrid Modules found.");
        for (const m of hybrid) {
            console.log(`[${m.id}] ${m.name}`);
            const [opts] = await db.execute("SELECT id, name FROM material_options WHERE material_id = ?", [m.id]);
            console.log(`  Options: ${opts.length}`);
            opts.forEach(o => console.log(`   - ${o.name}`));
        }

        console.log('\n--- AATA CHAKKI MATERIALS ---');
        // Find materials that might be duplicates
        const [aata] = await db.execute("SELECT id, name, category, is_active, created_at FROM materials WHERE category LIKE '%Atta%' OR category LIKE '%Chakki%' ORDER BY created_at");
        for (const m of aata) {
            console.log(`[${m.id}] ${m.name} (${m.category}) - ${m.created_at}`);
            const [opts] = await db.execute("SELECT count(*) as cnt FROM material_options WHERE material_id = ?", [m.id]);
            console.log(`  Option Count: ${opts[0].cnt}`);
        }

        console.log('\n--- MISCELLANEOUS (Off-Grid) ---');
        const [misc] = await db.execute("SELECT id, name, category FROM materials WHERE category LIKE '%Off%Grid%' AND name LIKE '%MISC%'");
        for (const m of misc) {
            console.log(`[${m.id}] ${m.name}`);
            const [opts] = await db.execute("SELECT id, name FROM material_options WHERE material_id = ?", [m.id]);
            opts.forEach(o => console.log(`   - ${o.name}`));
        }

    } catch (error) {
        console.error(error);
    } finally {
        process.exit(0);
    }
}

checkData();
