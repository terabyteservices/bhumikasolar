
import {
    getDb,
    ensureUsersSchema,
    ensureTeamsSchema,
    ensureTeamMembersSchema,
    ensureProjectsSchema,
    ensureProjectExecutionSchema,
    ensureProjectSurveysSchema,
    ensureUserAssignmentsSchema
} from './db.js';

async function run() {
    try {
        console.log('Connecting to DB...');
        const db = await getDb();
        console.log('DB Connected.');

        console.log('Running ensureUsersSchema...');
        await ensureUsersSchema(db);
        console.log('ensureUsersSchema OK');

        console.log('Running ensureTeamsSchema...');
        await ensureTeamsSchema(db);
        console.log('ensureTeamsSchema OK');

        console.log('Running ensureTeamMembersSchema...');
        await ensureTeamMembersSchema(db);
        console.log('ensureTeamMembersSchema OK');

        console.log('Running ensureUserAssignmentsSchema...');
        await ensureUserAssignmentsSchema(db);
        console.log('ensureUserAssignmentsSchema OK');

        console.log('Running ensureProjectsSchema...');
        await ensureProjectsSchema(db);
        console.log('ensureProjectsSchema OK');

        console.log('Running ensureProjectExecutionSchema...');
        await ensureProjectExecutionSchema(db);
        console.log('ensureProjectExecutionSchema OK');

        console.log('Running ensureProjectSurveysSchema...');
        await ensureProjectSurveysSchema(db);
        console.log('ensureProjectSurveysSchema OK');

        console.log('ALL SCHEMAS OK');
        process.exit(0);
    } catch (error) {
        console.error('SCHEMA ERROR:', error);
        process.exit(1);
    }
}

run();
