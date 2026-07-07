
import { getDb } from './db.js';

async function fixProjectSurveys() {
    try {
        const db = await getDb();
        console.log('Fixing project_surveys table to prevent duplicate rows...');

        // Step 1: Clean up duplicate rows - keep the latest one for each project
        console.log('Step 1: Cleaning up duplicate rows...');
        await db.execute(`
            DELETE s1 FROM project_surveys s1
            INNER JOIN project_surveys s2 
            WHERE s1.project_id = s2.project_id 
            AND s1.id < s2.id
        `);
        console.log('Duplicate rows in project_surveys cleaned up.');

        // Step 2: Add UNIQUE constraint to project_id
        console.log('Step 2: Adding UNIQUE constraint to project_id...');
        try {
            await db.execute('ALTER TABLE project_surveys ADD UNIQUE KEY uq_project_surveys_project_id (project_id)');
            console.log('UNIQUE constraint added successfully to project_surveys.');
        } catch (error) {
            if (error.code === 'ER_DUP_KEYNAME') {
                console.log('UNIQUE constraint already exists in project_surveys.');
            } else {
                throw error;
            }
        }

        // Step 3: Verify the fix
        console.log('Step 3: Verifying the fix...');
        const [duplicates] = await db.execute(`
            SELECT project_id, COUNT(*) as count 
            FROM project_surveys 
            GROUP BY project_id 
            HAVING count > 1
        `);

        if (duplicates.length === 0) {
            console.log('✅ SUCCESS: No duplicate project_id found in project_surveys table.');
        } else {
            console.log('❌ ISSUE: Still found duplicates:', duplicates);
        }

        // Step 4: Show current state
        const [rows] = await db.execute('SELECT COUNT(*) as total FROM project_surveys');
        const [projectRows] = await db.execute('SELECT COUNT(*) as total FROM projects WHERE status = "PROJECT"');

        console.log(`Current state:`);
        console.log(`- Total projects: ${projectRows[0].total}`);
        console.log(`- Total survey rows: ${rows[0].total}`);
        console.log(`- Should be equal: ${projectRows[0].total === rows[0].total ? '✅' : '❌'}`);

        process.exit(0);
    } catch (e) {
        console.error('FIX ERROR:', e);
        process.exit(1);
    }
}

fixProjectSurveys();
