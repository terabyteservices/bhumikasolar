
import { getDb, ensureProjectsSchema, ensureUsersSchema, ensureProjectExecutionSchema, ensureProjectSurveysSchema } from './db.js';

const STEP_MAPPING = {
    'site_survey': 'site_survey_done',
    'quotation': 'quotation_generated',
    'registration': 'registration_done',
    'ppa_prepare': 'ppa_va_prepared',
    'ppa_notary': 'ppa_va_notary_done',
    'va_portal_upload': 'va_portal_uploaded',
    'ppa_signed_upcl': 'ppa_signed_received',
    'ppa_saved_drive': 'ppa_saved_client_folder',
    'advance_10': 'advance_payment_verified',
    'meter_paper_ready': 'meter_paper_ready',
    'material_dispatch': 'material_dispatch',
    'accounts_material': 'accounts_approval',
    'plant_install': 'plant_installation_date',
    'plant_inspection': 'plant_inspection_done',
    'meter_receipt': 'meter_receipt_generated',
    'meter_install': 'meter_installed',
    'final_payment': 'final_payment_received',
    'inc_check': 'inc_details_checked',
    'jir_submit': 'jir_submitted',
    'subsidy_redeem': 'subsidy_redeemed'
};

async function run() {
    try {
        const db = await getDb();
        console.log('Querying projects...');
        const [rows] = await db.execute('SELECT * FROM projects ORDER BY updated_at DESC LIMIT 5');
        console.log(`Found ${rows.length} projects.`);

        for (const project of rows) {
            console.log(`Processing project ${project.id}...`);
            const [execRows] = await db.execute(
                'SELECT * FROM project_execution WHERE project_id = ?',
                [project.id]
            );
            const executionData = execRows[0] || null;
            console.log(`Execution data for ${project.id}:`, executionData);

            if (executionData) {
                Object.entries(STEP_MAPPING).forEach(([stepId, colName]) => {
                    if (executionData[colName]) {
                        // specific check for subsidy_redeemed
                        if (colName === 'subsidy_redeemed') {
                            console.log(`Subsidy redeemed value: '${executionData[colName]}'`);
                        }
                    }
                });
            }
        }
        console.log('API Logic simulation finished without error.');
        process.exit(0);

    } catch (e) {
        console.error('API SIMULATION ERROR:', e);
        process.exit(1);
    }
}

run();
