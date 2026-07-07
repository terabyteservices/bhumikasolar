
import mysql from 'mysql2/promise';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.join(__dirname, '.env') });
dotenv.config({ path: path.join(__dirname, '.env.local') });

async function debug() {
    try {
        const db = await mysql.createPool({
            host: process.env.DB_HOST || 'localhost',
            user: process.env.DB_USER || 'root',
            password: process.env.DB_PASSWORD || '',
            database: process.env.DB_NAME || 'solar_fl',
            waitForConnections: true,
            connectionLimit: 10,
            queueLimit: 0
        });

        console.log('--- USERS ---');
        const [users] = await db.execute('SELECT id, name, role, team_id FROM users');
        console.table(users);

        console.log('\n--- TEAMS ---');
        const [teams] = await db.execute('SELECT id, name FROM teams');
        console.table(teams);

        console.log('\n--- PROJECTS ---');
        const [projects] = await db.execute('SELECT id, customer_name, assigned_team_id, status FROM projects');
        console.table(projects);

        console.log('\n--- PROJECT EXECUTION ---');
        const [exec] = await db.execute('SELECT * FROM project_execution');
        console.table(exec);

        await db.end();
    } catch (e) {
        console.error(e);
    }
}

debug();
