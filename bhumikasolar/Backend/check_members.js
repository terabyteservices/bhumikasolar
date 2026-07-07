
import { getDb } from './db.js';

async function run() {
    try {
        const db = await getDb();
        console.log('Checking team_members table...');

        const [cnt] = await db.execute('SELECT COUNT(*) as c FROM team_members');
        console.log('Total team_members:', cnt[0].c);

        const [uaCnt] = await db.execute('SELECT COUNT(*) as c FROM user_assignments WHERE team_id IS NOT NULL');
        console.log('Total user_assignments with team_id:', uaCnt[0].c);

        // Simulate the query for team 4 (from user screenshot)
        const teamId = '4';
        console.log(`Simulating API query foom team ${teamId}...`);
        const [members] = await db.execute(
            `SELECT 
                tm.team_id AS teamId, 
                u.id AS userId, 
                u.name, 
                COALESCE(ua.role, u.role) AS role,
                u.role as user_role,
                ua.role as assignment_role
             FROM team_members tm 
             JOIN users u ON u.id = tm.user_id 
             LEFT JOIN user_assignments ua ON ua.user_id = u.id AND ua.team_id = tm.team_id
             WHERE tm.team_id = ?`,
            [teamId]
        );
        console.log('Query Results:', members);

        process.exit(0);
    } catch (e) {
        console.error(e);
        process.exit(1);
    }
}

run();
