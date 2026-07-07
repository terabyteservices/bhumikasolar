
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
        waitForConnections: false
    });
}

async function checkHybrid() {
    try {
        const db = await getDb();
        console.log('--- HYBRID MODULES ---');
        const [hybrid] = await db.execute("SELECT id, name, category FROM materials WHERE category LIKE 'Hybrid%' AND name LIKE '%MODULE%'");
        if (hybrid.length === 0) {
            console.log("No Hybrid Modules found via strict check. Trying broader search:");
            const [all] = await db.execute("SELECT id, name, category FROM materials WHERE category LIKE 'Hybrid%'");
            all.forEach(m => console.log(`[${m.id}] ${m.name} (${m.category})`));
        } else {
            console.log(`Found ${hybrid.length} Hybrid Modules.`);
            for (const m of hybrid) {
                console.log(`[${m.id}] ${m.name} (${m.category})`);
                const [opts] = await db.execute("SELECT id, name, price FROM material_options WHERE material_id = ?", [m.id]);
                console.log(`  Options: ${opts.length}`);
                opts.forEach(o => console.log(`   - ${o.name}`));
            }
        }
    } catch (error) {
        console.error(error);
    } finally {
        process.exit(0);
    }
}

checkHybrid();
