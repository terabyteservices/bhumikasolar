import { getDb } from './db.js';
import bcrypt from 'bcryptjs';

async function run() {
    try {
        const db = await getDb();
        const mobile = process.argv[2];
        const newPassword = 'password123';
        const hashedPassword = await bcrypt.hash(newPassword, 10);

        if (!mobile) {
            console.error('Please provide mobile number');
            process.exit(1);
        }

        const [res] = await db.execute('UPDATE users SET password = ? WHERE mobile = ?', [hashedPassword, mobile]);
        console.log(`Updated password for ${mobile}. Changed rows: ${res.changedRows}`);
        process.exit(0);
    } catch (e) {
        console.error(e);
        process.exit(1);
    }
}

run();
