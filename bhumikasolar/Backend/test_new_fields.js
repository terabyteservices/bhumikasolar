import { getDb, ensureProjectsSchema, ensureUsersSchema, ensureProjectExecutionSchema, ensureProjectSurveysSchema, ensureUserAssignmentsSchema } from './db.js';

async function testNewFields() {
    try {
        const db = await getDb();
        console.log('Testing new fields for callingTeamMemberName and salesmanName...');
        
        // Get a sample project
        const [projectRows] = await db.execute('SELECT * FROM projects ORDER BY updated_at DESC LIMIT 3');
        
        for (const project of projectRows) {
            console.log(`\n=== Project ID: ${project.id} ===`);
            console.log(`Customer: ${project.customer_name}`);
            console.log(`Assigned Team ID: ${project.assigned_team_id}`);
            console.log(`Sales Person ID: ${project.sales_person}`);
            
            // Test calling team member query
            if (project.assigned_team_id) {
                const [callingTeamRows] = await db.execute(
                    `SELECT u.name 
                     FROM user_assignments ua 
                     JOIN users u ON ua.user_id = u.id 
                     WHERE ua.team_id = ? AND ua.role = 'CALLING_TEAM' 
                     LIMIT 1`,
                    [project.assigned_team_id]
                );
                console.log(`Calling Team Member Name: ${callingTeamRows.length > 0 ? callingTeamRows[0].name : 'NULL'}`);
            } else {
                console.log('Calling Team Member Name: NULL (no assigned_team_id)');
            }
            
            // Test salesman name query
            if (project.sales_person) {
                const [salesmanRows] = await db.execute(
                    'SELECT name FROM users WHERE id = ? LIMIT 1',
                    [project.sales_person]
                );
                console.log(`Salesman Name: ${salesmanRows.length > 0 ? salesmanRows[0].name : 'NULL'}`);
            } else {
                console.log('Salesman Name: NULL (no sales_person)');
            }
        }
        
        console.log('\n=== Test completed successfully ===');
        process.exit(0);
        
    } catch (error) {
        console.error('Test failed:', error);
        process.exit(1);
    }
}

testNewFields();
