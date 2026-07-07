import { getDb } from './db.js';

async function run() {
    try {
        const db = await getDb();

        console.log('--- ALL USERS ---');
        const [users] = await db.execute('SELECT id, name, mobile, role, status FROM users ORDER BY id');
        console.table(users);

        console.log('\n--- ALL TEAMS ---');
        const [teams] = await db.execute('SELECT id, name, is_active FROM teams ORDER BY id');
        console.table(teams);

        console.log('\n--- TEAM MEMBERS (joined) ---');
        const [members] = await db.execute(`
            SELECT 
                t.name as Team, 
                u.name as User, 
                u.role as BaseRole, 
                ua.role as AssignedRole,
                u.status as Status
            FROM team_members tm
            JOIN teams t ON t.id = tm.team_id
            JOIN users u ON u.id = tm.user_id
            LEFT JOIN user_assignments ua ON ua.user_id = u.id AND ua.team_id = tm.team_id
            ORDER BY t.name, u.name
        `);
        console.table(members);

        process.exit(0);
    } catch (e) {
        console.error(e);
        process.exit(1);
    }
}

run();
