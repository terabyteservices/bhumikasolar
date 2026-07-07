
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

function getCategoryWhereForTemplateCode(code) {
    const c = String(code || '').toUpperCase();
    const normSql = "UPPER(REPLACE(REPLACE(REPLACE(category,' ',''),'-',''),'_',''))";

    if (c === 'OFF_GRID') {
        return {
            sql: `(category LIKE ? OR ${normSql} = ? OR ${normSql} LIKE ? )`,
            params: ['OffGrid-%', 'OFFGRID', 'OFFGRID%']
        };
    }
    // ... other cases omitted for brevity as we care about OFF_GRID
    return { sql: '1=1', params: [] };
}

async function simulateApi() {
    try {
        console.log('Simulating API Call for category=Off-Grid ...');
        const db = await getDb();

        const categoryRaw = 'Off-Grid';
        // Logic from Materials.js:
        const code = String(categoryRaw || '').toUpperCase().replace(/\s+/g, '_').replace(/-+/g, '_');
        console.log(`Normalized Code: ${code}`); // Validating step 3

        const where = getCategoryWhereForTemplateCode(code);
        console.log(`Where Clause: ${where.sql}`);
        console.log(`Params: ${where.params}`);

        const [materials] = await db.execute(
            `SELECT id, name, category, gst AS gstPercent, is_active AS isActive
             FROM materials
             WHERE is_active = 1 AND ${where.sql}
             ORDER BY category ASC, name ASC`,
            where.params
        );

        console.log(`Found ${materials.length} materials.`);

        // Find DC CABLE in results
        const dcCables = materials.filter(m => m.name.toUpperCase().includes('DC CABLE'));
        console.log(`Found ${dcCables.length} DC CABLE materials in result.`);
        dcCables.forEach(m => console.log(` - [${m.id}] ${m.name} (${m.category})`));

        const ids = materials.map((m) => m.id);

        if (!ids.length) {
            console.log('No materials found.');
            return;
        }

        const [options] = await db.execute(
            `SELECT id, material_id AS materialId, name, price, rate_per_watt AS ratePerWatt, is_active AS isActive
             FROM material_options
             WHERE is_active = 1 AND material_id IN (${ids.map(() => '?').join(',')})
             ORDER BY created_at DESC`,
            ids
        );

        console.log(`Found ${options.length} total options.`);

        // Check options for DC CABLE
        dcCables.forEach(m => {
            const mOptions = options.filter(o => o.materialId === m.id);
            console.log(`Options for Material [${m.id}]: ${mOptions.length}`);
            mOptions.forEach(o => console.log(`  - [${o.id}] ${o.name} (Active: ${o.isActive})`));
        });

    } catch (error) {
        console.error('Error simulating API:', error);
    } finally {
        process.exit(0);
    }
}

simulateApi();
