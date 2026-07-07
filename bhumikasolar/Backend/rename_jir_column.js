import { getDb } from './db.js';

async function renameColumn() {
    const db = await getDb();
    try {
        console.log('Renaming inc_details_checked to jir_details_checked...');
        
        // Using CHANGE COLUMN to rename and set type at once
        await db.execute(`
            ALTER TABLE project_execution 
            CHANGE COLUMN inc_details_checked jir_details_checked VARCHAR(50) DEFAULT NULL
        `);
        
        console.log('✅ Successfully renamed column to jir_details_checked');
        process.exit(0);
    } catch (error) {
        console.error('❌ Error renaming column:', error);
        process.exit(1);
    }
}

renameColumn();
