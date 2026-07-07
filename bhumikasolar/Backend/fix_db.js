
import { getDb } from './db.js';

async function run() {
    try {
        const db = await getDb();
        console.log('Fixing project_execution schema...');

        // 1. Update old enum values to NULL or a valid temporary value to avoid data loss/truncation issues
        // We will try to map 'Redeem ' to 'Redeemed' if possible, but we can't do it before changing schema if 'Redeemed' isn't valid yet.
        // Actually, we can Change column to VARCHAR first, update values, then Change to new ENUM.

        console.log('Step 1: Relaxing column to VARCHAR...');
        await db.execute("ALTER TABLE project_execution MODIFY COLUMN subsidy_redeemed VARCHAR(50) DEFAULT NULL");

        console.log('Step 2: Updating data...');
        await db.execute("UPDATE project_execution SET subsidy_redeemed = 'Redeemed' WHERE subsidy_redeemed = 'Redeem '");
        await db.execute("UPDATE project_execution SET subsidy_redeemed = 'Redeemed' WHERE subsidy_redeemed = ''");

        console.log('Step 3: Applying new ENUM schema...');
        await db.execute(`
            ALTER TABLE project_execution 
            MODIFY COLUMN subsidy_redeemed ENUM('Redeemed', 'Not Redeem', 'Later', 'Issue', 'Remarks') DEFAULT NULL
        `);

        console.log('subsidy_redeemed FIXED.');

        // Verify
        const [rows] = await db.execute("DESCRIBE project_execution subsidy_redeemed");
        console.log('New Schema:', rows);

        process.exit(0);
    } catch (e) {
        console.error('FIX ERROR:', e);
        process.exit(1);
    }
}

run();
