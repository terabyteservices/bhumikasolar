
import { getDb } from './db.js';

async function run() {
    try {
        const db = await getDb();
        console.log('Populating team_members from user_assignments...');

        // Insert missing team members
        // We use INSERT IGNORE to avoid duplicates if any exists (though count was 0)
        const [res] = await db.execute(`
            INSERT IGNORE INTO team_members (team_id, user_id)
            SELECT team_id, user_id
            FROM user_assignments
            WHERE team_id IS NOT NULL
        `);

        console.log(`Inserted ${res.affectedRows} rows into team_members.`);

        // Verify
        const [cnt] = await db.execute('SELECT COUNT(*) as c FROM team_members');
        console.log('New team_members count:', cnt[0].c);

        process.exit(0);
    } catch (e) {
        console.error('POPULATE ERROR:', e);
        process.exit(1);
    }
}

run();
