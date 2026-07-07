import { getDb } from './db.js';

async function fixProjectExecutionUnique() {
    try {
        const db = await getDb();
        console.log('Fixing project_execution table to prevent duplicate rows...');

        // Step 1: Clean up duplicate rows - keep the latest one for each project
        console.log('Step 1: Cleaning up duplicate rows...');
        await db.execute(`
            DELETE e1 FROM project_execution e1
            INNER JOIN project_execution e2 
            WHERE e1.project_id = e2.project_id 
            AND e1.id < e2.id
        `);
        console.log('Duplicate rows cleaned up.');

        // Step 2: Add UNIQUE constraint to project_id
        console.log('Step 2: Adding UNIQUE constraint to project_id...');
        try {
            await db.execute('ALTER TABLE project_execution ADD UNIQUE KEY uq_project_execution_project_id (project_id)');
            console.log('UNIQUE constraint added successfully.');
        } catch (error) {
            if (error.code === 'ER_DUP_KEYNAME' || error.code === 'ER_KEY_COLUMN_DOES_NOT_EXIST') {
                console.log('UNIQUE constraint already exists or error occurred:', error.message);
            } else {
                throw error;
            }
        }

        // Step 3: Verify the fix
        console.log('Step 3: Verifying the fix...');
        const [duplicates] = await db.execute(`
            SELECT project_id, COUNT(*) as count 
            FROM project_execution 
            GROUP BY project_id 
            HAVING count > 1
        `);
        
        if (duplicates.length === 0) {
            console.log('✅ SUCCESS: No duplicate project_id found in project_execution table.');
        } else {
            console.log('❌ ISSUE: Still found duplicates:', duplicates);
        }

        // Step 4: Show current state
        const [totalRows] = await db.execute('SELECT COUNT(*) as total FROM project_execution');
        const [projectRows] = await db.execute('SELECT COUNT(*) as total FROM projects WHERE status = "PROJECT"');
        
        console.log(`Current state:`);
        console.log(`- Total projects: ${projectRows[0].total}`);
        console.log(`- Total execution rows: ${totalRows[0].total}`);
        console.log(`- Should be equal: ${projectRows[0].total === totalRows[0].total ? '✅' : '❌'}`);

        process.exit(0);
    } catch (e) {
        console.error('FIX ERROR:', e);
        process.exit(1);
    }
}

fixProjectExecutionUnique();
