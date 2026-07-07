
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

async function touchMaterial() {
    try {
        console.log('Touching Material ID 37 to force update...');
        const db = await getDb();

        // Just update is_active to 1 (it's already 1) but this bumps update timestamp if any
        await db.execute('UPDATE materials SET is_active = 1 WHERE id = 37');
        await db.execute('UPDATE material_options SET is_active = 1 WHERE id = 465');

        console.log('Touched Material 37 and Option 465.');
    } catch (error) {
        console.error('Error touching material:', error);
    } finally {
        process.exit(0);
    }
}

touchMaterial();
