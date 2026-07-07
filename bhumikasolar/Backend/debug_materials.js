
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

async function debugData() {
    try {
        const db = await getDb();

        console.log('\n--- 1. Listing ALL Categories ---');
        const [cats] = await db.execute("SELECT DISTINCT category FROM materials");
        cats.forEach(c => console.log(`Category: ${c.category}`));

        console.log('\n--- 2. Searching for "nvetr" in MATERIAL_OPTIONS ---');
        const [nvetrOpt] = await db.execute("SELECT * FROM material_options WHERE name LIKE '%nvetr%' OR name LIKE '%Inver%'");
        nvetrOpt.forEach(o => console.log(`[Option] ID: ${o.id}, Name: ${o.name}, MaterialID: ${o.material_id}`));

        console.log('\n--- 2b. Searching for "Atta" or "Chakki" GLOBALLY (Materials & Options) ---');
        const [attaMat] = await db.execute("SELECT * FROM materials WHERE name LIKE '%Atta%' OR name LIKE '%Chakki%'");
        attaMat.forEach(m => console.log(`[Material] ID: ${m.id}, Name: ${m.name}, Category: ${m.category}`));

        const [attaOpt] = await db.execute("SELECT * FROM material_options WHERE name LIKE '%Atta%' OR name LIKE '%Chakki%'");
        attaOpt.forEach(o => console.log(`[Option] ID: ${o.id}, Name: ${o.name}, MaterialID: ${o.material_id}`));


        console.log('\n--- 3. Checking Off-Grid Miscellaneous Typo ---');
        // Check for 'Off-Grid' category and 'Miscellaneous' material
        const [offGridMisc] = await db.execute("SELECT * FROM materials WHERE category LIKE '%Off%Grid%'");
        console.log(`Found ${offGridMisc.length} Off-Grid materials`);

        for (const m of offGridMisc) {
            console.log(`[Material] ID: ${m.id}, Name: ${m.name}, Category: ${m.category}`);
            if (m.name.toLowerCase().includes('misc') || m.name.toLowerCase().includes('miss')) {
                const [opts] = await db.execute("SELECT * FROM material_options WHERE material_id = ?", [m.id]);
                console.log(`   -> Options for ${m.name}:`);
                opts.forEach(o => console.log(`      - [Option] ID: ${o.id}, Name: ${o.name}`));
            }
        }

    } catch (error) {
        console.error(error);
    } finally {
        process.exit(0);
    }
}

debugData();
