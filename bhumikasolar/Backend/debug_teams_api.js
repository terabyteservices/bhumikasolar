
import { getDb } from './db.js';

async function run() {
    try {
        const db = await getDb();
        const teamId = '4'; // Hardcoded based on user logs

        console.log(`Simulating GET /api/teams/${teamId}/members ...`);

        const [members] = await db.execute(
            `SELECT 
                tm.team_id AS teamId, 
                u.id AS userId, 
                u.name, 
                COALESCE(ua.role, u.role) AS role, 
                COALESCE(ua.agent_categories, u.agent_category) AS agentCategory,
                t.city,
                u.status
             FROM team_members tm 
             JOIN users u ON u.id = tm.user_id 
             LEFT JOIN teams t ON t.id = tm.team_id
             LEFT JOIN user_assignments ua ON ua.user_id = u.id AND ua.team_id = tm.team_id
             WHERE tm.team_id = ?
             ORDER BY u.name ASC`,
            [teamId]
        );

        console.log('SQL Result:', JSON.stringify(members, null, 2));

        // Check specifics for 'imran' (likely sales person)
        const imran = members.find(m => m.name.toLowerCase() === 'imran');
        if (imran) {
            console.log('Imran Data:', imran);
            console.log('Role matches SALES_PERSON?', imran.role === 'SALES_PERSON');
        } else {
            console.log('Imran not found in result!');
        }

        process.exit(0);
    } catch (e) {
        console.error(e);
        process.exit(1);
    }
}

run();
