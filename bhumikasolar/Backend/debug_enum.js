
import { getDb, ensureProjectsSchema, ensureProjectExecutionSchema } from './db.js';

async function run() {
    try {
        const db = await getDb();

        // 1. Describe table to check schema
        const [descRows] = await db.execute('DESCRIBE project_execution');
        console.log('project_execution SCHEMA:', descRows.map(r => `${r.Field} (${r.Type})`));

        // 2. Insert dummy project if none exist
        const [projRows] = await db.execute('SELECT id FROM projects LIMIT 1');
        let projectId;
        if (projRows.length === 0) {
            console.log('No projects found. Inserting dummy one...');
            const [res] = await db.execute("INSERT INTO projects (customer_name, city, mobile, source) VALUES ('Test User', 'Test City', '9999999999', 'website')");
            projectId = res.insertId;
        } else {
            projectId = projRows[0].id;
        }

        // 3. Insert or update execution record with ALL columns to test enums
        console.log(`Testing insertion into project_execution for project ${projectId}...`);

        // We will try to set "Redeemed" for subsidy_redeemed as per recent change
        const query = `
            INSERT INTO project_execution (project_id, site_survey_done, subsidy_redeemed)
            VALUES (?, 'Yes', 'Redeemed')
            ON DUPLICATE KEY UPDATE subsidy_redeemed = 'Redeemed'
        `;

        await db.execute(query, [projectId]);
        console.log('Successfully inserted/updated project_execution with new enum value.');

        // 4. Read it back
        const [rows] = await db.execute('SELECT * FROM project_execution WHERE project_id = ?', [projectId]);
        console.log('Read back:', rows[0]);

        process.exit(0);
    } catch (e) {
        console.error('DB ERROR:', e);
        process.exit(1);
    }
}

run();
