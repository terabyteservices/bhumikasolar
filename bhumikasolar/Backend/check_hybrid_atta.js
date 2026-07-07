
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

        console.log('--- 1. Checking MISCELLANEOUS (Off-Grid) ---');
        const [misc] = await db.execute("SELECT * FROM materials WHERE category LIKE '%Off%Grid%' AND name LIKE '%MISC%'");
        misc.forEach(m => console.log(`[${m.id}] ${m.name} (${m.category})`));
        if (misc.length) {
            const [opts] = await db.execute("SELECT * FROM material_options WHERE material_id IN (?)", [misc.map(m => m.id).join(',')]);
            opts.forEach(o => console.log(`  - Opt: [${o.id}] ${o.name} (Mat: ${o.material_id})`));
        }

        console.log('\n--- 2. Checking HYBRID MODULES ---');
        // Check for 'MODULES' in Hybrid category
        const [hybrid] = await db.execute("SELECT * FROM materials WHERE category LIKE '%Hybrid%' AND name LIKE '%MODULE%'");
        if (hybrid.length === 0) {
            console.log("No Hybrid Modules found directly. Checking all Hybrid materials:");
            const [allHybrid] = await db.execute("SELECT * FROM materials WHERE category LIKE '%Hybrid%'");
            allHybrid.forEach(m => console.log(`[${m.id}] ${m.name} (${m.category})`));
        } else {
            hybrid.forEach(m => console.log(`[${m.id}] ${m.name} (${m.category})`));
            const [opts] = await db.execute(`SELECT * FROM material_options WHERE material_id IN (${hybrid.map(m => m.id).join(',')})`);
            opts.forEach(o => console.log(`  - Opt: [${o.id}] ${o.name} (Mat: ${o.material_id})`));
        }

        console.log('\n--- 3. Checking AATA CHAKKI Duplicates ---');
        // Check all Aata Chakki materials
        const [aata] = await db.execute("SELECT * FROM materials WHERE category LIKE '%Atta%' OR category LIKE '%Aata%' OR category LIKE '%Chakki%'");
        aata.forEach(m => console.log(`[${m.id}] ${m.name} (${m.category})`));

        if (aata.length > 0) {
            const [opts] = await db.execute(`SELECT * FROM material_options WHERE material_id IN (${aata.map(m => m.id).join(',')})`);
            opts.forEach(o => console.log(`  - Opt: [${o.id}] ${o.name} (Mat: ${o.material_id})`));
        }

    } catch (error) {
        console.error(error);
    } finally {
        process.exit(0);
    }
}

checkData();
