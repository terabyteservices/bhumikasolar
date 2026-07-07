import { getDb } from './db.js';

async function fixColumns() {
    const db = await getDb();
    try {
        console.log('Updating Agent-6 columns to VARCHAR(50)...');
        
        await db.execute(`
            ALTER TABLE project_execution 
            MODIFY COLUMN jir_details_checked VARCHAR(50) DEFAULT NULL,
            MODIFY COLUMN jir_submitted VARCHAR(50) DEFAULT NULL,
            MODIFY COLUMN subsidy_redeemed VARCHAR(50) DEFAULT NULL
        `);
        
        console.log('✅ Successfully updated all Agent-6 columns.');
    } catch (error) {
        console.error('❌ Failed to update columns:', error.message);
    } finally {
        process.exit();
    }
}

fixAgent6Columns();
