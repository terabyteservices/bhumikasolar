
import { getDb } from './db.js';

async function run() {
    try {
        const db = await getDb();

        console.log('Checking ID column types...');

        const [users] = await db.execute("DESCRIBE users id");
        console.log('users.id:', users[0].Type);

        const [projects] = await db.execute("DESCRIBE projects id");
        console.log('projects.id:', projects[0].Type);

        const [exec] = await db.execute("DESCRIBE project_execution project_id");
        console.log('project_execution.project_id:', exec[0].Type);

        process.exit(0);
    } catch (e) {
        console.error(e);
        process.exit(1);
    }
}

run();
