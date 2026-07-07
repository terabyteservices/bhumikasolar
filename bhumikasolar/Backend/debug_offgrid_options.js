
import mysql from 'mysql2/promise';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

dotenv.config();
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.join(__dirname, '.env') });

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

async function debugOffGrid() {
    try {
        const db = await getDb();
        console.log('--- Checking Off-Grid Materials ---');

        const [materials] = await db.execute(
            "SELECT id, name, category, is_active FROM materials WHERE category LIKE 'OffGrid-%' OR category = 'OFF_GRID'"
        );

        console.log(`Found ${materials.length} Off-Grid materials.\n`);

        for (const m of materials) {
            console.log(`[Material] ID: ${m.id}, Name: ${m.name}, Category: ${m.category}, Active: ${m.is_active}`);
            const [options] = await db.execute(
                "SELECT id, name, price, is_active FROM material_options WHERE material_id = ?",
                [m.id]
            );
            console.log(`   Options (${options.length}):`);
            options.forEach(o => {
                console.log(`      - [Option] ID: ${o.id}, Name: ${o.name}, Price: ${o.price}, Active: ${o.is_active}`);
            });
            console.log('');
        }

    } catch (error) {
        console.error('Error:', error);
    } finally {
        process.exit(0);
    }
}

debugOffGrid();
