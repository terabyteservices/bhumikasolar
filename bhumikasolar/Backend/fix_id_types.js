
import { getDb } from './db.js';

async function run() {
    try {
        const db = await getDb();
        console.log('Fixing project_id column types...');

        // 1. project_execution
        console.log('Altering project_execution.project_id to INT(10) UNSIGNED...');
        // We might need to drop FK first if it exists and conflicts, but usually MODIFY works if data is compatible.
        // However, if strict mode is on, we might have issues. 
        // Let's try direct modify first.
        try {
            await db.execute("ALTER TABLE project_execution MODIFY COLUMN project_id INT(10) UNSIGNED NOT NULL");
            console.log('project_execution.project_id FIXED.');
        } catch (e) {
            console.log('Direct alter failed, trying to drop FK first...');
            // Try to find constraint name? Or just ignore error if it's about key.
            // If FK exists, we can't change type easily without dropping FK.
            // Constraint name is likely 'fk_exec_project'.
            try {
                await db.execute("ALTER TABLE project_execution DROP FOREIGN KEY fk_exec_project");
                console.log('Dropped FK fk_exec_project');
            } catch (err) {
                console.log('FK drop failed (maybe not exists):', err.message);
            }

            await db.execute("ALTER TABLE project_execution MODIFY COLUMN project_id INT(10) UNSIGNED NOT NULL");
            console.log('project_execution.project_id FIXED (after FK drop).');

            // Re-add FK
            await db.execute("ALTER TABLE project_execution ADD CONSTRAINT fk_exec_project FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE");
            console.log('Re-added FK fk_exec_project');
        }

        // 2. project_surveys (Just in case)
        console.log('Altering project_surveys.project_id to INT(10) UNSIGNED...');
        try {
            await db.execute("ALTER TABLE project_surveys MODIFY COLUMN project_id INT(10) UNSIGNED NOT NULL");
            console.log('project_surveys.project_id FIXED.');
        } catch (e) {
            console.log('project_surveys fail:', e.message);
            // attempt FK drop
            try {
                await db.execute("ALTER TABLE project_surveys DROP FOREIGN KEY fk_survey_project");
            } catch (err) { }
            await db.execute("ALTER TABLE project_surveys MODIFY COLUMN project_id INT(10) UNSIGNED NOT NULL");
            await db.execute("ALTER TABLE project_surveys ADD CONSTRAINT fk_survey_project FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE");
            console.log('project_surveys.project_id FIXED (after FK fix).');
        }

        process.exit(0);
    } catch (e) {
        console.error('FIX ERROR:', e);
        process.exit(1);
    }
}

run();
