import express from 'express';
import { getDb, ensureProjectsSchema, ensureUsersSchema, ensureProjectExecutionSchema, ensureProjectSurveysSchema, ensureUserAssignmentsSchema, ensureProjectStepDatesSchema } from '../db.js';
import { authRequired } from './Auth.js';
import multer from 'multer';
import { ensureProjectFolders, writeBase64DataUriToFile, toRelativeUploadPath, saveBufferToFile } from '../services/localDocumentService.js';

const router = express.Router();
const upload = multer({ storage: multer.memoryStorage() });

// Projects (stored as JSON payload for fast integration)
// Map frontend step IDs to backend columns
const STEP_MAPPING = {
    'lead_gen': 'site_survey_done',
    'site_survey': 'site_survey_done',
    'registration': 'registration_done',
    'loan_disbursement_60': 'loan_disbursement_60_verified',
    'ppa_prepare': 'ppa_va_prepared',
    'ppa_notary': 'ppa_va_notary_done',
    'va_portal_upload': 'va_portal_uploaded',
    'ppa_signed_upcl': 'ppa_signed_received',
    'ppa_saved_drive': 'ppa_saved_client_folder',
    'advance_10': 'advance_payment_verified',
    'cash_verify_10': 'cash_10_verified',
    'meter_paper_ready': 'meter_paper_ready',
    'material_dispatch': 'material_dispatch',
    'accounts_material': 'accounts_approval',
    'loan_second_installment': 'loan_second_installment_verified',
    'payment_80': 'payment_80_status',
    'special_approval': 'special_approval_granted',
    'plant_install': 'plant_installation_date',
    'plant_inspection': 'plant_inspection_done',
    'meter_receipt': 'meter_receipt_generated',
    'meter_install': 'meter_installed',
    'loan_payment_30': 'loan_payment_30_verified',
    'final_payment': 'final_payment_received',
    'jir_details': 'inc_details_checked',
    'jir_submit': 'jir_submitted',
    'subsidy_redeem': 'subsidy_redeemed'
};

const STEP_LABELS = {
    UNIFIED: {
        'lead_gen': { label: 'Lead Generated & Qualified', role: 'Agent-1' },
        'site_survey': { label: 'Site Survey & Form filling', role: 'Sales-Person' },
        'registration': { label: 'Registration Done', role: 'Agent-1' },
        'ppa_prepare': { label: 'PPA / VA Document Prepared', role: 'Agent-2' },
        'ppa_notary': { label: 'PPA / VA Notary + Sign Done', role: 'Agent-3' },
        'va_portal_upload': { label: 'VA Portal Uploaded', role: 'Agent-1' },
        'ppa_signed_upcl': { label: 'PPA/VA Signed Document Received (UPCL)', role: 'Agent-3' },
        'ppa_saved_drive': { label: 'PPA/VA Saved in Client Folder', role: 'Agent-2' },
        'advance_10': { label: 'Advance Payment Verified (10%)', role: 'Agent-4' },
        'meter_paper_ready': { label: 'Meter Paper Ready', role: 'Agent-2' },
        'material_dispatch': { label: 'Material Dispatch', role: 'Agent-5' },
        'accounts_material': { label: 'Accounts (Material)', role: 'Agent-4' },
        'plant_install': { label: 'Plant Installation Date', role: 'Agent-5' },
        'plant_inspection': { label: 'Plant Inspection Done', role: 'Agent-5' },
        'meter_receipt': { label: 'Meter Receipt Generated', role: 'Agent-3' },
        'meter_install': { label: 'Meter Installed', role: 'Agent-3' },
        'final_payment': { label: 'Final Payment Received', role: 'Agent-4' },
        'jir_details': { label: 'JIR Details Checked', role: 'Agent-6' },
        'jir_submit': { label: 'JIR Submitted', role: 'Agent-6' },
        'subsidy_redeem': { label: 'Subsidy Redeemed', role: 'Agent-6' }
    },
    CASH: {
        'lead_gen': { label: 'Lead validated & customer details captured', role: 'Calling-Team' },
        'site_survey': { label: 'Documents collected & token discussed', role: 'Sales-Person' },
        'advance_10': { label: '10% payment status updated', role: 'Accounts' },
        'registration': { label: 'Project registration created', role: 'Agent-1' },
        'ppa_prepare': { label: 'PPA / VA Document Prepared', role: 'Agent-2' },
        'ppa_notary': { label: 'PPA / VA Notary + Sign Done', role: 'Agent-3' },
        'va_portal_upload': { label: 'VA Portal Uploaded', role: 'Agent-1' },
        'ppa_signed_upcl': { label: 'Signed PPA/VA received from UPCL', role: 'Agent-3' },
        'ppa_saved_drive': { label: 'Final PPA/VA saved in client folder', role: 'Agent-2' },
        'cash_verify_10': { label: '10% payment verified', role: 'Accounts' },
        'meter_paper_ready': { label: 'Meter paperwork prepared', role: 'Agent-2' },
        'material_dispatch': { label: 'Material dispatch updated', role: 'Agent-5' },
        'payment_80': { label: 'Second installment (80%) updated', role: 'Accounts' },
        'special_approval': { label: 'Approval granted if 80% pending', role: 'Manager' },
        'plant_install': { label: 'Plant installation completed', role: 'Agent-5' },
        'plant_inspection': { label: 'Plant inspection updated', role: 'Agent-5' },
        'meter_receipt': { label: 'Meter receipt status updated', role: 'Agent-3' },
        'meter_install': { label: 'Meter installed & status updated', role: 'Agent-3' },
        'final_payment': { label: 'Final payment status updated', role: 'Accounts' },
        'jir_details': { label: 'JIR Details Status Updated', role: 'Agent-6' },
        'jir_submit': { label: 'JIR Submission Updated', role: 'Agent-6' },
        'subsidy_redeem': { label: 'Subsidy redeemed — project closed', role: 'Agent-6' }
    },
    LOAN: {
        'lead_gen': { label: 'Lead validated & customer details captured', role: 'Calling-Team' },
        'site_survey': { label: 'KYC + bill collected & saved in client folder', role: 'Sales-Person' },
        'advance_10': { label: '10% token payment status updated', role: 'Accounts' },
        'registration': { label: 'Customer & project registration updated', role: 'Agent-1' },
        'loan_disbursement_60': { label: '60% loan disbursement verified', role: 'Agent-1' },
        'ppa_prepare': { label: 'PPA / VA Document Prepared', role: 'Agent-2' },
        'ppa_notary': { label: 'PPA / VA Notary + Sign Done', role: 'Agent-3' },
        'va_portal_upload': { label: 'VA Portal Uploaded', role: 'Agent-1' },
        'ppa_signed_upcl': { label: 'Signed PPA/VA received from UPCL', role: 'Agent-3' },
        'ppa_saved_drive': { label: 'Final PPA/VA saved in client folder', role: 'Agent-2' },
        'meter_paper_ready': { label: 'Meter paperwork prepared', role: 'Agent-2' },
        'material_dispatch': { label: 'Material dispatch status updated', role: 'Agent-5' },
        'loan_second_installment': { label: 'LOAN SECOND INSTALLMENT', role: 'Accounts' },
        'plant_install': { label: 'Plant installation completed (tech name saved)', role: 'Agent-5' },
        'plant_inspection': { label: 'Plant inspection status updated', role: 'Agent-5' },
        'meter_receipt': { label: 'Meter receipt status updated', role: 'Agent-3' },
        'meter_install': { label: 'Meter installation status updated', role: 'Agent-3' },
        'jir_details': { label: 'INC Checked', role: 'Agent-6' },
        'loan_payment_30': { label: '30% final loan payment verified', role: 'Accounts' },
        'jir_submit': { label: 'JIR submitted & status updated', role: 'Agent-6' },
        'final_payment': { label: 'Final loan payment status updated', role: 'Accounts' },
        'subsidy_redeem': { label: 'Subsidy redeemed — project closed', role: 'Agent-6' }
    }
};

function getDynamicStepInfo(stepId, workflowType) {
    const type = String(workflowType || 'UNIFIED').toUpperCase();
    const map = STEP_LABELS[type] || STEP_LABELS.UNIFIED;
    return map[stepId] || STEP_LABELS.UNIFIED[stepId] || { label: stepId, role: 'Unknown' };
}

// IMPORTANT: Do not rely on STEP_MAPPING key order.
// Use explicit workflow ordering so currentStepCode and step date auto-advance match the real process.
const CASH_STEP_ORDER = [
    'lead_gen',
    'site_survey',
    'advance_10',
    'registration',
    'ppa_prepare',
    'ppa_notary',
    'va_portal_upload',
    'ppa_signed_upcl',
    'ppa_saved_drive',
    'cash_verify_10',
    'meter_paper_ready',
    'material_dispatch',
    'payment_80',
    'special_approval',
    'plant_install',
    'plant_inspection',
    'meter_receipt',
    'meter_install',
    'final_payment',
    'jir_details',
    'jir_submit',
    'subsidy_redeem'
];

const LOAN_STEP_ORDER = [
    'lead_gen',
    'site_survey',
    'advance_10',
    'registration',
    'loan_disbursement_60',
    'ppa_prepare',
    'ppa_notary',
    'va_portal_upload',
    'ppa_signed_upcl',
    'ppa_saved_drive',
    'meter_paper_ready',
    'material_dispatch',
    'loan_second_installment',
    'plant_install',
    'plant_inspection',
    'meter_receipt',
    'meter_install',
    'jir_details',
    'loan_payment_30',
    'jir_submit',
    'final_payment',
    'subsidy_redeem'
];

const getStepOrderForType = (paymentType, plantType) => {
    const pt = String(plantType || '').trim().toLowerCase();
    if (['street light', 'water heater'].includes(pt)) {
        return ['lead_gen', 'site_survey'];
    }
    const t = String(paymentType || '').trim().toUpperCase();
    if (t === 'LOAN') return LOAN_STEP_ORDER;
    if (t === 'CASH') return CASH_STEP_ORDER;
    return ['lead_gen', ...Object.keys(STEP_MAPPING)];
};

const WORKFLOW_STEP_MAPPING = {
    CASH: {
        payment_80: 'payment_80_status',
        special_approval: 'special_approval_granted'
    },
    LOAN: {
        loan_disbursement_60: 'loan_disbursement_60_verified',
        loan_second_installment: 'loan_second_installment_verified',
        loan_payment_30: 'loan_payment_30_verified'
    }
};

router.get('/', authRequired, async (req, res) => {
    try {
        const db = await getDb();
        await ensureProjectsSchema(db);
        await ensureProjectExecutionSchema(db);
        await ensureProjectSurveysSchema(db);
        await ensureProjectStepDatesSchema(db);

        // Only backfill missing execution records (no more duplicates due to UNIQUE constraint)
        await db.execute(`
            INSERT IGNORE INTO project_execution (project_id)
            SELECT id FROM projects 
            WHERE id NOT IN (SELECT DISTINCT project_id FROM project_execution)
        `);

        const role = String(req.user?.role || '').toUpperCase();
        let projects = [];

        if (role === 'ADMIN' || role === 'OWNER' || role === 'MANAGER' || role === 'ACCOUNTS') {
            const [rows] = await db.execute("SELECT * FROM projects WHERE status = 'PROJECT' ORDER BY updated_at DESC");
            projects = rows;
        } else if (role === 'CALLING_TEAM') {
            const userId = String(req.user?.sub || '').trim();
            // For Calling Team: only show projects created by themselves
            const [rows] = await db.execute(
                "SELECT * FROM projects WHERE status = 'PROJECT' AND created_by_user_id = ? ORDER BY updated_at DESC",
                [userId]
            );
            projects = rows;
        } else {
            await ensureUserAssignmentsSchema(db);
            const userId = String(req.user?.sub || '').trim();
            const [uaRows] = await db.execute('SELECT team_id FROM user_assignments WHERE user_id = ? AND team_id IS NOT NULL', [userId]);
            const teamIds = (Array.isArray(uaRows) ? uaRows : [])
                .map(r => r?.team_id)
                .filter(v => v !== null && v !== undefined)
                .map(v => String(v));

            console.log(`[Projects API] User ${userId} (Role: ${role}) Team IDs: ${teamIds.join(', ') || 'NONE'}`);

            // Always show projects explicitly assigned to the user as sales person,
            // even if the team assignment doesn't match (multi-team/multi-role support).
            if (teamIds.length === 0) {
                const [rows] = await db.execute(
                    "SELECT * FROM projects WHERE status = 'PROJECT' AND (assigned_team_id IS NULL OR sales_person = ?) ORDER BY updated_at DESC",
                    [userId]
                );
                projects = rows;
            } else {
                const placeholders = teamIds.map(() => '?').join(',');
                const sql = `SELECT * FROM projects WHERE status = 'PROJECT' AND (assigned_team_id IS NULL OR assigned_team_id IN (${placeholders}) OR sales_person = ?) ORDER BY updated_at DESC`;
                const [rows] = await db.execute(sql, [...teamIds, userId]);
                projects = rows;
            }
        }

        // Fetch project execution data and map to steps
        const projectsWithExecution = await Promise.all(
            projects.map(async (project) => {
                const [execRows] = await db.execute(
                    'SELECT * FROM project_execution WHERE project_id = ?',
                    [project.id]
                );
                const executionData = execRows[0] || null;

                const [surveyRows] = await db.execute(
                    'SELECT * FROM project_surveys WHERE project_id = ? ORDER BY updated_at DESC LIMIT 1',
                    [project.id]
                );
                const surveyDataDb = (Array.isArray(surveyRows) ? surveyRows?.[0] : null) || null;

                const surveyPaymentType = String(surveyDataDb?.payment_type || '').trim().toUpperCase();
                if ((!project.workflow_type || String(project.workflow_type).trim() === '') && (surveyPaymentType === 'LOAN' || surveyPaymentType === 'CASH')) {
                    try {
                        await db.execute(
                            `UPDATE projects SET workflow_type = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
                            [surveyPaymentType, project.id]
                        );
                    } catch {
                        // ignore backfill errors
                    }
                }

                const [dateRows] = await db.execute(
                    'SELECT step_code AS stepCode, start_date AS startDate, end_date AS endDate, remarks, updated_by AS updatedBy FROM project_step_dates WHERE project_id = ?',
                    [project.id]
                );
                const stepDatesByCode = new Map(
                    (Array.isArray(dateRows) ? dateRows : []).map(r => [String(r.stepCode), {
                        startDate: r.startDate,
                        endDate: r.endDate,
                        remarks: r.remarks,
                        updatedBy: r.updatedBy
                    }])
                );

                // Fetch calling team member name (creator of the lead/project)
                let callingTeamMemberName = null;
                const createdByUserIdRaw = project.created_by_user_id ?? project.createdByUserId ?? null;
                const createdByUserId = createdByUserIdRaw !== null && createdByUserIdRaw !== undefined
                    ? String(createdByUserIdRaw).trim()
                    : '';
                if (createdByUserId) {
                    try {
                        const [creatorRows] = await db.execute(
                            'SELECT name FROM users WHERE id = ? LIMIT 1',
                            [createdByUserId]
                        );
                        if (creatorRows.length > 0) {
                            callingTeamMemberName = creatorRows[0].name;
                        }
                    } catch (error) {
                        console.warn('Error fetching calling team member name:', error.message);
                    }
                }

                // Fetch salesman name
                // Note: sales_person is VARCHAR in DB and may contain either a numeric user id OR the name itself.
                let salesmanName = null;
                if (project.sales_person !== null && project.sales_person !== undefined && String(project.sales_person).trim() !== '') {
                    const salesPersonRaw = String(project.sales_person).trim();
                    const isLikelyId = /^\d+$/.test(salesPersonRaw);
                    if (isLikelyId) {
                        try {
                            const [salesmanRows] = await db.execute(
                                'SELECT name FROM users WHERE id = ? LIMIT 1',
                                [salesPersonRaw]
                            );
                            if (salesmanRows.length > 0) {
                                salesmanName = salesmanRows[0].name;
                            } else {
                                // Fallback to raw in case DB stored something else
                                salesmanName = salesPersonRaw;
                            }
                        } catch (error) {
                            console.warn('Error fetching salesman name:', error.message);
                            salesmanName = salesPersonRaw;
                        }
                    } else {
                        // Already stored as a name
                        salesmanName = salesPersonRaw;
                    }
                }

                const completedSteps = [];

                // 1. Lead Gen is always YES for projects
                const leadGenInfo = getDynamicStepInfo('lead_gen', surveyPaymentType);
                completedSteps.push({
                    stepCode: 'lead_gen',
                    label: leadGenInfo.label,
                    role: leadGenInfo.role,
                    status: 'YES',
                    notes: 'Auto-generated',
                    documents: [],
                    updatedBy: stepDatesByCode.get('lead_gen')?.updatedBy || 'System',
                    updatedAt: new Date().toISOString(),
                    startDate: stepDatesByCode.get('lead_gen')?.startDate || project.created_at || null,
                    endDate: stepDatesByCode.get('lead_gen')?.endDate || null,
                    remarks: stepDatesByCode.get('lead_gen')?.remarks || null
                });

                if (executionData) {
                    const foundCodes = new Set();
                    const surveyPlantType = String(surveyDataDb?.plant_type || '').trim();
                    const ordered = getStepOrderForType(surveyPaymentType, surveyPlantType).filter(s => s !== 'lead_gen');
                    ordered.forEach((stepId) => {
                        const colName = STEP_MAPPING[stepId];
                        if (!colName) return;
                        let status = 'PENDING';
                        if (executionData[colName]) {
                            const raw = String(executionData[colName]).trim();
                            if (raw) {
                                const r = String(raw).trim();
                                if (r === 'Yes' || r === 'YES') status = 'YES';
                                else if (r === 'No' || r === 'NO') status = 'NO';
                                else if (r === 'Later') status = 'LATER';
                                else if (r === 'Issue') status = 'ISSUE';
                                else if (r === 'Remarks') status = 'REMARKS';
                                else if (r === 'Filled') status = 'FILLED';
                                else if (r === 'Submitted') status = 'SUBMITTED';
                                else if (r === 'Redeemed') status = 'REDEEM';
                                else if (r === 'Redeem') status = 'REDEEM';
                                else if (r === 'Not Submitted') status = 'NOT_SUBMITTED';
                                else if (r === 'Not Redeem') status = 'NOT_REDEEM';
                                else if (r.length > 0) status = 'YES'; // Treat date strings/others as completion
                            }
                        }

                        // CASH workflow rule: if 80% payment is received (YES), Manager/Special Approval is effectively satisfied.
                        // Without this, the UI can keep showing "SPECIAL APPROVAL" as PENDING even though 80% is YES.
                        const effectivePaymentType = String((surveyPaymentType || project.workflow_type || '')).toUpperCase();
                        if (stepId === 'special_approval' && effectivePaymentType === 'CASH') {
                            const p80 = String(executionData?.[STEP_MAPPING['payment_80']] || '').trim();
                            if (p80 === 'Yes' || p80 === 'YES') {
                                status = 'YES';
                            }
                        }

                        const stepInfo = getDynamicStepInfo(stepId, surveyPaymentType);
                        const technicianName = stepId === 'plant_install'
                            ? (executionData?.plant_installation_technician_name || null)
                            : null;

                        const advanceFields = (() => {
                            if (stepId !== 'advance_10' && stepId !== 'cash_verify_10') return null;
                            return {
                                advanceAmountReceived: executionData?.advance_amount_received ?? null,
                                advancePaymentMode: executionData?.advance_payment_mode ?? null,
                            };
                        })();
                        completedSteps.push({
                            stepCode: stepId,
                            label: stepInfo.label,
                            role: stepInfo.role,
                            status: status,
                            updatedBy: stepDatesByCode.get(stepId)?.updatedBy || 'System',
                            updatedAt: executionData.updated_at || new Date().toISOString(),
                            startDate: stepDatesByCode.get(stepId)?.startDate || stepDatesByCode.get(stepId)?.endDate || null,
                            endDate: stepDatesByCode.get(stepId)?.endDate || null,
                            remarks: stepDatesByCode.get(stepId)?.remarks || null,
                            technicianName: technicianName,
                            ...(advanceFields || null)
                        });
                        foundCodes.add(stepId);
                    });
                }
                else {
                    // Fallback: Add all mapping steps as PENDING if no execution record exists
                    const surveyPlantType = String(surveyDataDb?.plant_type || '').trim();
                    const ordered = getStepOrderForType(surveyPaymentType, surveyPlantType).filter(s => s !== 'lead_gen');
                    ordered.forEach(stepId => {
                        const colName = STEP_MAPPING[stepId];
                        if (!colName) return;
                        completedSteps.push({
                            stepCode: stepId,
                            status: 'PENDING',
                            updatedBy: stepDatesByCode.get(stepId)?.updatedBy || 'System',
                            updatedAt: new Date().toISOString(),
                            startDate: stepDatesByCode.get(stepId)?.startDate || null,
                            endDate: stepDatesByCode.get(stepId)?.endDate || null,
                            remarks: stepDatesByCode.get(stepId)?.remarks || null
                        });
                    });
                }

                // Determine currentStepCode based on first PENDING step
                const surveyPlantType = String(surveyDataDb?.plant_type || '').trim();
                const stepOrderForCurrent = getStepOrderForType(surveyPaymentType, surveyPlantType);
                const stepsByCode = new Map(completedSteps.map(s => [String(s.stepCode), s]));
                const firstPending = stepOrderForCurrent
                    .map(code => stepsByCode.get(String(code)))
                    .find(s => s && s.status === 'PENDING');
                const currentStepCode = firstPending ? firstPending.stepCode : (completedSteps.length > 0 ? completedSteps[0].stepCode : 'lead_gen');

                return {
                    id: project.id,
                    customerName: project.customer_name,
                    city: project.city,
                    state: project.state,
                    mobile: project.mobile,
                    email: project.email,
                    address: project.address,
                    sales_person: project.sales_person,
                    salesPerson: project.sales_person,
                    createdByUserId: project.created_by_user_id ?? null,
                    callingTeamMemberName: callingTeamMemberName,
                    salesmanName: salesmanName,
                    source: project.source,
                    status: project.status,
                    executionStatus: project.execution_status || 'PENDING',
                    pendingRequests: (() => {
                        const raw = project.pending_requests;
                        if (!raw) return [];
                        if (Array.isArray(raw)) return raw;
                        if (typeof raw === 'string') {
                            try {
                                const parsed = JSON.parse(raw);
                                return Array.isArray(parsed) ? parsed : [];
                            } catch {
                                return [];
                            }
                        }
                        return [];
                    })(),
                    teamId: project.assigned_team_id ? String(project.assigned_team_id) : undefined,
                    workflowType: (() => {
                        const t = String(surveyDataDb?.payment_type || project.workflow_type || '').trim().toUpperCase();
                        if (t === 'LOAN') return 'LOAN';
                        if (t === 'CASH') return 'CASH';
                        return 'CASH';
                    })(),
                    surveyPaymentType: surveyDataDb?.payment_type ? String(surveyDataDb.payment_type).trim().toUpperCase() : null,
                    updatedAt: project.updated_at,
                    execution: executionData,
                    surveyData: surveyDataDb ? {
                        payment_type: surveyDataDb.payment_type ?? null,
                        advance_amount_received: surveyDataDb.advance_amount_received ?? null,
                        advance_payment_mode: surveyDataDb.advance_payment_mode ?? null,
                        aadhaar_no: surveyDataDb.aadhaar_number ?? null,
                        pan_no: surveyDataDb.pan_number ?? null,
                        google_location: surveyDataDb.google_location ?? null,
                        latitude: surveyDataDb.latitude ?? null,
                        longitude: surveyDataDb.longitude ?? null,
                        draft_remarks: surveyDataDb.draft_remarks ?? null,
                        plant_type: surveyDataDb.plant_type ?? null,
                        roof_type: surveyDataDb.roof_type ?? null,
                        roof_area: surveyDataDb.roof_area ?? null,
                        roof_direction: surveyDataDb.roof_direction ?? null,
                        avg_bill: surveyDataDb.monthly_units ?? null,
                        system_capacity: surveyDataDb.system_capacity ?? null,
                        building_floors: surveyDataDb.building_floors ?? null,
                        site_dimension_length: surveyDataDb.site_dimension_length ?? null,
                        site_dimension_width: surveyDataDb.site_dimension_width ?? null,
                        site_dimension_unit: surveyDataDb.site_dimension_unit ?? null,
                        custom_structure_remarks: surveyDataDb.custom_structure_remarks ?? null,
                        aadhaar_img: surveyDataDb.aadhaar_card ?? null,
                        aadhaar_card_front: surveyDataDb.aadhaar_card_front ?? null,
                        aadhaar_card_back: surveyDataDb.aadhaar_card_back ?? null,
                        witness_aadhaar_card_front: surveyDataDb.witness_aadhaar_card_front ?? null,
                        witness_aadhaar_card_back: surveyDataDb.witness_aadhaar_card_back ?? null,
                        pan_img: surveyDataDb.pan_card ?? null,
                        ebill_img: surveyDataDb.electricity_bill ?? null,
                        passbook_img: surveyDataDb.bank_passbook ?? null,
                        customer_sign: surveyDataDb.customer_sign ?? null,
                        final_quotation_pdf: surveyDataDb.final_quotation_pdf ?? null,
                        other_documents: surveyDataDb.other_documents ? (() => {
                            try {
                                return JSON.parse(surveyDataDb.other_documents);
                            } catch {
                                return null;
                            }
                        })() : null,
                        site_pictures: surveyDataDb.customer_site_pictures ? (() => {
                            try {
                                return JSON.parse(surveyDataDb.customer_site_pictures);
                            } catch {
                                return null;
                            }
                        })() : null
                    } : null,
                    steps: completedSteps,
                    currentStepCode: currentStepCode
                };
            })
        );

        res.json({ projects: projectsWithExecution });
        return;
    } catch (e) {
        console.error('[GET /api/projects] Error:', e);
        res.status(500).json({ error: String(e?.message || e) });
    }
});

router.put('/:id', authRequired, async (req, res) => {
    try {
        const { id } = req.params;
        const project = req.body;
        if (!project || String(project.id) !== String(id)) {
            res.status(400).json({ error: 'Invalid project payload' });
            return;
        }
        const db = await getDb();
        await ensureProjectsSchema(db);

        const toDbNullable = (v) => (v === undefined ? null : v);
        const pick = (...keys) => {
            for (const k of keys) {
                if (project?.[k] !== undefined) return project[k];
            }
            return undefined;
        };

        const customerName = String(pick('customerName', 'customer_name') || '').trim();
        const city = String(pick('city') || '').trim();
        const mobile = pick('mobile', 'phone') ?? null;
        const assignedTeamId = pick('assignedTeamId', 'assigned_team_id', 'teamId') ?? null;
        const salesPerson = pick('salesPerson', 'sales_person') ?? null;
        const source = pick('source') ?? null;

        // Mobile number validation - only check for duplicates if mobile is actually being changed
        const normalizedMobile = (() => {
            if (mobile == null) return null;
            const raw = String(mobile).trim();
            if (!raw) return null;
            const digits = raw.replace(/\D/g, '');
            return digits || raw;
        })();

        if (normalizedMobile) {
            // Get current project data to check if mobile is being changed
            const [currentProject] = await db.execute(
                'SELECT mobile FROM projects WHERE id = ? LIMIT 1',
                [String(id)]
            );

            const currentMobile = Array.isArray(currentProject) && currentProject.length > 0
                ? String(currentProject[0].mobile || '').trim().replace(/\D/g, '')
                : null;

            // Only check for duplicates if mobile is actually being changed
            if (currentMobile !== normalizedMobile) {
                const [dupRows] = await db.execute(
                    `SELECT id
                     FROM projects
                     WHERE mobile = ?
                       AND id <> ?
                       AND status = 'PROJECT'
                     LIMIT 1`,
                    [normalizedMobile, String(id)]
                );

                if (Array.isArray(dupRows) && dupRows.length > 0) {
                    res.status(409).json({ error: 'Mobile already exists' });
                    return;
                }
            }
        }
        const pendingRequests = pick('pendingRequests', 'pending_requests');
        const pendingRequestsJson = (() => {
            if (pendingRequests === undefined) return null;
            try {
                return JSON.stringify(Array.isArray(pendingRequests) ? pendingRequests : []);
            } catch {
                return JSON.stringify([]);
            }
        })();

        await db.execute(
            `INSERT INTO projects (id, customer_name, city, mobile, assigned_team_id, sales_person, source, status, pending_requests)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'PROJECT', ?)
       ON DUPLICATE KEY UPDATE
         customer_name = VALUES(customer_name),
         city = VALUES(city),
         mobile = VALUES(mobile),
         assigned_team_id = VALUES(assigned_team_id),
         sales_person = VALUES(sales_person),
         source = VALUES(source),
         status = VALUES(status),
         pending_requests = VALUES(pending_requests),
         updated_at = CURRENT_TIMESTAMP`,
            [
                project.id,
                toDbNullable(customerName || null),
                toDbNullable(city || null),
                toDbNullable(normalizedMobile),
                toDbNullable(assignedTeamId),
                toDbNullable(salesPerson),
                toDbNullable(source),
                toDbNullable(pendingRequestsJson)
            ]
        );

        // Ensure local folder structure exists (non-blocking).
        if (customerName) {
            ensureProjectFolders({ projectId: String(project.id), customerName })
                .then(() => {
                    console.log(`[Local Storage] Folders ensured for ${project.id}`);
                })
                .catch(err => {
                    console.error('[Local Storage] ensureProjectFolders failed silently:', String(err?.message || err));
                });

            // No Drive folder creation - using local uploads only
        }

        res.json({ ok: true });
    } catch (e) {
        res.status(500).json({ error: String(e?.message || e) });
    }
});

// POST /api/projects/:id/execution/:step - Update step status
router.post('/:id/execution/:step', authRequired, async (req, res) => {
    try {
        const { id, step } = req.params;
        const { status, remarks, endDate, technicianName, advanceAmountReceived, advancePaymentMode } = req.body || {};
        const db = await getDb();
        await ensureProjectExecutionSchema(db);
        await ensureProjectStepDatesSchema(db);
        await ensureProjectsSchema(db);

        const normalizeExecutionStatus = (value) => {
            if (value === undefined || value === null) return null;
            const raw = String(value).trim();
            if (!raw) return null;
            const norm = raw.toUpperCase();
            if (norm === 'YES') return 'Yes';
            if (norm === 'NO') return 'No';
            if (norm === 'LATER') return 'Later';
            if (norm === 'ISSUE') return 'Issue';
            if (norm === 'REMARKS') return 'Remarks';

            if (norm === 'FILLED') return 'Filled';
            if (norm === 'SUBMITTED') return 'Submitted';
            if (norm === 'NOT_SUBMITTED') return 'Not Submitted';
            if (norm === 'REDEEM') return 'Redeem';
            if (norm === 'NOT_REDEEM') return 'Not Redeem';
            if (norm === 'REDEEMED') return 'Redeemed';

            // Support already-normalized values
            if (raw === 'Yes' || raw === 'No' || raw === 'Later' || raw === 'Issue' || raw === 'Remarks') return raw;
            if (raw === 'Filled' || raw === 'Submitted' || raw === 'Not Submitted' || raw === 'Redeem' || raw === 'Not Redeem' || raw === 'Redeemed') return raw;
            return raw;
        };

        const dbStatusPre = normalizeExecutionStatus(status);
        if (dbStatusPre === 'No' || dbStatusPre === 'Later' || dbStatusPre === 'Issue' || dbStatusPre === 'Not Submitted' || dbStatusPre === 'Not Redeem' || dbStatusPre === 'Remarks') {
            if (!String(remarks || '').trim()) {
                res.status(400).json({ error: 'Remarks are mandatory for NO, LATER, ISSUE, or REMARKS.' });
                return;
            }
        }

        const combinedRemarks = await (async () => {
            const incoming = String(remarks || '').trim();
            if (!incoming) return '';

            // Read existing remarks for this (project_id, step_code) so we can append instead of overwrite.
            let existing = '';
            try {
                const [rows] = await db.execute(
                    'SELECT remarks FROM project_step_dates WHERE project_id = ? AND step_code = ? LIMIT 1',
                    [id, step]
                );
                existing = String((Array.isArray(rows) ? rows?.[0]?.remarks : '') || '').trim();
            } catch {
                existing = '';
            }

            if (!existing) return incoming;

            // If client already sent history (contains '|'), prefer it if it already includes existing.
            if (incoming.includes('|')) {
                if (incoming.startsWith(existing)) return incoming;
                if (existing.startsWith(incoming)) return existing;
                return `${existing} | ${incoming}`;
            }

            // Client sent only the new remark; append unless it's a duplicate of the last remark.
            const parts = existing.split('|').map(x => String(x || '').trim()).filter(Boolean);
            const last = parts.length > 0 ? parts[parts.length - 1] : '';
            if (last && last.toLowerCase() === incoming.toLowerCase()) return existing;
            return `${existing} | ${incoming}`;
        })();

        const getPaymentTypeForProject = async () => {
            try {
                await ensureProjectSurveysSchema(db);
                await ensureProjectsSchema(db);
                const [surveyRows] = await db.execute(
                    'SELECT payment_type FROM project_surveys WHERE project_id = ? LIMIT 1',
                    [id]
                );
                const surveyPaymentType = String((Array.isArray(surveyRows) ? surveyRows?.[0]?.payment_type : '') || '').trim().toUpperCase();
                if (surveyPaymentType === 'LOAN' || surveyPaymentType === 'CASH') return surveyPaymentType;
            } catch {
                // ignore
            }

            try {
                const [pRows] = await db.execute('SELECT workflow_type FROM projects WHERE id = ? LIMIT 1', [id]);
                const wf = String((Array.isArray(pRows) ? pRows?.[0]?.workflow_type : '') || '').trim().toUpperCase();
                if (wf === 'LOAN' || wf === 'CASH') return wf;
            } catch {
                // ignore
            }
            return '';
        };

        const normalizeYmdToSafeDateTime = (value) => {
            if (!value) return null;
            const raw = String(value).trim();
            const m = raw.match(/^(\d{4}-\d{2}-\d{2})/);
            const ymd = m ? m[1] : null;
            if (!ymd) {
                const d = new Date(raw);
                if (Number.isNaN(d.getTime())) return null;
                const y = d.getFullYear();
                const mo = String(d.getMonth() + 1).padStart(2, '0');
                const da = String(d.getDate()).padStart(2, '0');
                return `${y}-${mo}-${da} 12:00:00`;
            }
            return `${ymd} 12:00:00`;
        };

        const columnName = STEP_MAPPING[step];
        if (!columnName) {
            // Defensive fallback in case older step maps are used somewhere.
            if (String(step) === 'cash_verify_10') {
                // no-op: handled below
            } else {
                res.status(400).json({
                    error: `Unknown step: ${step}`,
                    knownSteps: Object.keys(STEP_MAPPING)
                });
                return;
            }
        }

        const effectiveColumnName = columnName || 'cash_10_verified';

        if (!effectiveColumnName) {
            res.status(400).json({ error: `Unknown step: ${step}` });
            return;
        }

        // Update the execution record
        const dbStatus = dbStatusPre;
        await db.execute(
            `INSERT INTO project_execution (project_id, ${effectiveColumnName}, updated_at)
             VALUES (?, ?, CURRENT_TIMESTAMP)
             ON DUPLICATE KEY UPDATE
             ${effectiveColumnName} = VALUES(${effectiveColumnName}),
             updated_at = CURRENT_TIMESTAMP`,
            [id, dbStatus]
        );

        const isAdvanceStep = String(step) === 'advance_10' || String(step) === 'cash_verify_10';
        if (isAdvanceStep) {
            const amt = (() => {
                if (advanceAmountReceived === undefined || advanceAmountReceived === null) return null;
                const raw = String(advanceAmountReceived).trim();
                if (!raw) return null;
                const n = Number(raw);
                if (!Number.isFinite(n) || n < 0) return null;
                return n;
            })();

            const mode = (() => {
                const raw = String(advancePaymentMode || '').trim();
                if (!raw) return null;
                const upper = raw.toUpperCase();
                if (upper === 'UPI') return 'UPI';
                if (upper === 'CASH') return 'CASH';
                if (upper === 'CHEQUE' || upper === 'CHECK') return 'CHEQUE';
                if (upper === 'NET BANKING' || upper === 'NET_BANKING' || upper === 'NETBANKING') return 'NET BANKING';
                return raw;
            })();

            await db.execute(
                `INSERT INTO project_execution (project_id, advance_amount_received, advance_payment_mode, updated_at)
                 VALUES (?, ?, ?, CURRENT_TIMESTAMP)
                 ON DUPLICATE KEY UPDATE
                   advance_amount_received = VALUES(advance_amount_received),
                   advance_payment_mode = VALUES(advance_payment_mode),
                   updated_at = CURRENT_TIMESTAMP`,
                [id, amt, mode]
            );
        }

        if (String(step) === 'plant_install') {
            const tech = String(technicianName || '').trim();
            await db.execute(
                `INSERT INTO project_execution (project_id, plant_installation_technician_name, updated_at)
                 VALUES (?, ?, CURRENT_TIMESTAMP)
                 ON DUPLICATE KEY UPDATE
                   plant_installation_technician_name = VALUES(plant_installation_technician_name),
                   updated_at = CURRENT_TIMESTAMP`,
                [id, tech || null]
            );
        }

        // Special Approval request creation for CASH 80% when not YES
        if (String(step) === 'payment_80') {
            // payment_80 is a CASH-only step; do not depend on survey/workflow_type being present.
            const st = String(dbStatus || '').trim();
            if (st && st !== 'Yes') {
                const [projRows] = await db.execute('SELECT pending_requests FROM projects WHERE id = ? LIMIT 1', [id]);
                const existingRaw = (Array.isArray(projRows) ? projRows?.[0]?.pending_requests : null) || null;
                let reqs = [];
                try {
                    if (existingRaw) {
                        const parsed = typeof existingRaw === 'string' ? JSON.parse(existingRaw) : existingRaw;
                        reqs = Array.isArray(parsed) ? parsed : [];
                    }
                } catch {
                    reqs = [];
                }

                const alreadyOpen = reqs.some(r => r && r.type === 'PAYMENT_BYPASS' && r.status === 'PENDING');
                if (!alreadyOpen) {
                    const reqId = `req_${Date.now()}`;
                    const requestedBy = String(req.user?.name || req.user?.email || req.user?.sub || 'Accounts');
                    reqs.unshift({
                        id: reqId,
                        type: 'PAYMENT_BYPASS',
                        requestedBy,
                        requestedAt: new Date().toISOString(),
                        details: `Cash 80% set to ${st}. Manager approval required.`,
                        status: 'PENDING'
                    });
                    await db.execute('UPDATE projects SET pending_requests = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [JSON.stringify(reqs), id]);
                }
            }
        }

        // Save end date (optional). If end_date is set, auto-fill next step start_date.
        const endDateDb = normalizeYmdToSafeDateTime(endDate);
        if (endDateDb) {
            const nowUser = String(req.user?.name || req.user?.email || req.user?.sub || 'User');
            await db.execute(
                `INSERT INTO project_step_dates (project_id, step_code, end_date, remarks, updated_by)
                     VALUES (?, ?, ?, ?, ?)
                     ON DUPLICATE KEY UPDATE end_date = VALUES(end_date), remarks = VALUES(remarks), updated_by = VALUES(updated_by), updated_at = CURRENT_TIMESTAMP`,
                [id, step, endDateDb, combinedRemarks || null, nowUser]
            );

            // Backfill this step's start_date if it was never set.
            // This is important for steps like jir_submit/subsidy_redeem where the UI expects startDate to show.
            await db.execute(
                `INSERT INTO project_step_dates (project_id, step_code, start_date, updated_by)
                 VALUES (?, ?, ?, ?)
                 ON DUPLICATE KEY UPDATE
                   start_date = COALESCE(project_step_dates.start_date, VALUES(start_date)),
                   updated_by = VALUES(updated_by),
                   updated_at = CURRENT_TIMESTAMP`,
                [id, step, endDateDb, nowUser]
            );

            const isProgressingStatus = dbStatus === 'Yes' || dbStatus === 'Filled' || dbStatus === 'Submitted' || dbStatus === 'Redeemed' || dbStatus === 'Redeem';
            if (!isProgressingStatus) {
                res.json({ ok: true, projectId: id, step, status, executionStatus: null, blocked: true });
                return;
            }

            const paymentType = await getPaymentTypeForProject();
            let plantType = '';
            try {
                const [sRows] = await db.execute('SELECT plant_type FROM project_surveys WHERE project_id = ? LIMIT 1', [id]);
                plantType = String((Array.isArray(sRows) ? sRows?.[0]?.plant_type : '') || '').trim();
            } catch { }

            const stepOrder = getStepOrderForType(paymentType, plantType);
            const idx = stepOrder.indexOf(step);
            const nextStep = idx >= 0 && idx < stepOrder.length - 1 ? stepOrder[idx + 1] : null;
            if (nextStep) {
                await db.execute(
                    `INSERT INTO project_step_dates (project_id, step_code, start_date, updated_by)
                     VALUES (?, ?, ?, ?)
                     ON DUPLICATE KEY UPDATE
                       start_date = VALUES(start_date),
                       updated_by = VALUES(updated_by),
                       updated_at = CURRENT_TIMESTAMP`,
                    [id, nextStep, endDateDb, nowUser]
                );
            }

            if (String(step) === 'jir_submit') {
                await db.execute(
                    `INSERT INTO project_step_dates (project_id, step_code, start_date, updated_by)
                     VALUES (?, ?, ?, ?)
                     ON DUPLICATE KEY UPDATE
                       start_date = COALESCE(project_step_dates.start_date, VALUES(start_date)),
                       updated_by = VALUES(updated_by),
                       updated_at = CURRENT_TIMESTAMP`,
                    [id, 'subsidy_redeem', endDateDb, nowUser]
                );
            }
        } else if (remarks) {
            // If only remarks are provided without end date
            const nowUser = String(req.user?.name || req.user?.email || req.user?.sub || 'User');
            await db.execute(
                `INSERT INTO project_step_dates (project_id, step_code, remarks, updated_by)
                 VALUES (?, ?, ?, ?)
                 ON DUPLICATE KEY UPDATE remarks = VALUES(remarks), updated_by = VALUES(updated_by), updated_at = CURRENT_TIMESTAMP`,
                [id, step, combinedRemarks || null, nowUser]
            );
        }

        // Check for Advance Payment (10%) status
        let isAdvancePaid = false;

        // Fetch the updated execution data (including the change we just made)
        const [execRows] = await db.execute('SELECT * FROM project_execution WHERE project_id = ?', [id]);
        const executionData = execRows[0] || {};

        // Determine advance payment status
        // advance_10 is the key step for moving to ONGOING
        if (executionData.advance_payment_verified === 'Yes') {
            isAdvancePaid = true;
        }

        // Determine if ALL steps are completed
        const paymentType = await getPaymentTypeForProject();
        let plantType = '';
        try {
            const [sRows] = await db.execute('SELECT plant_type FROM project_surveys WHERE project_id = ? LIMIT 1', [id]);
            plantType = String((Array.isArray(sRows) ? sRows?.[0]?.plant_type : '') || '').trim();
        } catch { }

        if (String(paymentType || '').toUpperCase() === 'CASH') {
            const ppaSavedYes = String(executionData?.ppa_saved_client_folder || '').trim() === 'Yes';
            const verify10Yes = String(executionData?.cash_10_verified || '').trim() === 'Yes';

            if (ppaSavedYes && verify10Yes) {
                const nowUser = String(req.user?.name || req.user?.email || req.user?.sub || 'User');
                const [dateRows] = await db.execute(
                    'SELECT step_code, start_date, end_date FROM project_step_dates WHERE project_id = ? AND step_code IN (?, ?, ?)',
                    [id, 'ppa_saved_drive', 'meter_paper_ready', 'material_dispatch']
                );
                const dates = Array.isArray(dateRows) ? dateRows : [];
                const findRow = (code) => dates.find(r => String(r?.step_code) === String(code));

                const ppaEndExisting = findRow('ppa_saved_drive')?.end_date || null;
                const anchor = ppaEndExisting || (() => {
                    const d = new Date();
                    const y = d.getFullYear();
                    const mo = String(d.getMonth() + 1).padStart(2, '0');
                    const da = String(d.getDate()).padStart(2, '0');
                    return `${y}-${mo}-${da} 12:00:00`;
                })();

                if (!ppaEndExisting) {
                    await db.execute(
                        `INSERT INTO project_step_dates (project_id, step_code, end_date, updated_by)
                         VALUES (?, ?, ?, ?)
                         ON DUPLICATE KEY UPDATE end_date = VALUES(end_date), updated_by = VALUES(updated_by), updated_at = CURRENT_TIMESTAMP`,
                        [id, 'ppa_saved_drive', anchor, nowUser]
                    );
                }

                await db.execute(
                    `INSERT INTO project_step_dates (project_id, step_code, start_date, updated_by)
                     VALUES (?, ?, ?, ?)
                     ON DUPLICATE KEY UPDATE start_date = VALUES(start_date), updated_by = VALUES(updated_by), updated_at = CURRENT_TIMESTAMP`,
                    [id, 'meter_paper_ready', anchor, nowUser]
                );
                await db.execute(
                    `INSERT INTO project_step_dates (project_id, step_code, start_date, updated_by)
                     VALUES (?, ?, ?, ?)
                     ON DUPLICATE KEY UPDATE start_date = VALUES(start_date), updated_by = VALUES(updated_by), updated_at = CURRENT_TIMESTAMP`,
                    [id, 'material_dispatch', anchor, nowUser]
                );
            }
        }

        const stepOrder = getStepOrderForType(paymentType, plantType).filter(s => s !== 'lead_gen'); // Exclude lead_gen as it's always done

        // For CASH workflow, Accounts can request a PAYMENT_BYPASS when 80% is not paid.
        // If Manager approves it, we should allow the project to complete even if payment_80_status remains PENDING.
        let hasApprovedPaymentBypass = false;
        try {
            const [projRows] = await db.execute('SELECT pending_requests FROM projects WHERE id = ? LIMIT 1', [id]);
            const raw = (Array.isArray(projRows) ? projRows?.[0]?.pending_requests : null) || null;
            const parsed = raw
                ? (typeof raw === 'string' ? JSON.parse(raw) : raw)
                : [];
            const reqs = Array.isArray(parsed) ? parsed : [];
            hasApprovedPaymentBypass = reqs.some(r => r && r.type === 'PAYMENT_BYPASS' && String(r.status || '').trim().toUpperCase() === 'APPROVED');
        } catch {
            hasApprovedPaymentBypass = false;
        }

        const isExecutionValueDone = (value) => {
            const v = String(value || '').trim();
            if (!v) return false;
            const u = v.toUpperCase();
            return u === 'YES' || u === 'FILLED' || u === 'SUBMITTED' || u === 'REDEEM' || u === 'REDEEMED';
        };

        // Final Step Short-circuit: If subsidy_redeem is done, the project is completed.
        const subsidyStatus = executionData[STEP_MAPPING['subsidy_redeem']];
        const isFinalStepDone = isExecutionValueDone(subsidyStatus);

        let allStepsCompleted = false;
        if (isFinalStepDone) {
            allStepsCompleted = true;
        } else {
            allStepsCompleted = true;
            for (const stepCode of stepOrder) {
                const col = STEP_MAPPING[stepCode];
                if (!col) continue;

                const stepStatus = executionData[col];
                // Check if step is completed
                let isStepDone = isExecutionValueDone(stepStatus);

                // If 80% payment is bypass-approved, treat payment_80 (and its dependent approval step) as satisfied.
                if (!isStepDone && String(paymentType || '').toUpperCase() === 'CASH' && hasApprovedPaymentBypass) {
                    if (stepCode === 'payment_80' || stepCode === 'special_approval') {
                        isStepDone = true;
                    }
                }

                // Conditional Logic: In CASH workflow, special_approval is skipped if payment_80 is Yes
                if (!isStepDone && stepCode === 'special_approval' && paymentType === 'CASH') {
                    const p80Status = executionData[STEP_MAPPING['payment_80']];
                    if (String(p80Status || '').trim().toUpperCase() === 'YES') {
                        isStepDone = true;
                    }
                }

                if (!isStepDone) {
                    allStepsCompleted = false;
                    break;
                }
            }
        }

        // Calculate Execution Status
        let newExecutionStatus = 'PENDING';
        if (allStepsCompleted) {
            newExecutionStatus = 'COMPLETED';
        } else if (isAdvancePaid) {
            newExecutionStatus = 'ONGOING';
        } else {
            newExecutionStatus = 'PENDING';
        }

        // Update Project Execution Status
        await db.execute(
            'UPDATE projects SET execution_status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
            [newExecutionStatus, id]
        );

        res.json({ ok: true, projectId: id, step, status, executionStatus: newExecutionStatus });
    } catch (e) {
        console.error('[POST /api/projects/:id/execution/:step] Error:', e);
        res.status(500).json({ error: String(e?.message || e) });
    }
});

// POST /api/projects/:id/survey - Save survey data
router.post('/:id/survey', authRequired, async (req, res) => {
    try {
        const { id } = req.params;
        const surveyData = req.body || {};
        console.log('[POST /api/projects/:id/survey] Starting for project:', id);
        console.log('[POST /api/projects/:id/survey] Received keys:', Object.keys(surveyData));

        // Log image field status
        const imgFields = [
            'aadhaar_img',
            'aadhaar_front_img',
            'aadhaar_back_img',
            'witness_aadhaar_front_img',
            'witness_aadhaar_back_img',
            'pan_img',
            'ebill_img',
            'passbook_img',
            'customer_sign',
            'aadhaar_card',
            'aadhaar_card_front',
            'aadhaar_card_back',
            'witness_aadhaar_card_front',
            'witness_aadhaar_card_back',
            'pan_card',
            'electricity_bill',
            'bank_passbook',
            'customer_sign'
        ];
        imgFields.forEach(f => {
            const v = surveyData[f];
            if (v) {
                const isBase64 = typeof v === 'string' && v.startsWith('data:');
                const preview = String(v).substring(0, 50);
                console.log(`[POST /api/projects/:id/survey] ${f}: type=${typeof v}, isBase64=${isBase64}, preview=${preview}...`);
            } else {
                console.log(`[POST /api/projects/:id/survey] ${f}: empty/undefined`);
            }
        });

        const sitePics = surveyData.site_pictures || surveyData.sitePictures || surveyData.customer_site_pictures;
        if (sitePics) {
            const picsArray = Array.isArray(sitePics) ? sitePics : (typeof sitePics === 'string' ? JSON.parse(sitePics) : []);
            console.log(`[POST /api/projects/:id/survey] site_pictures count:`, picsArray.length);
            picsArray.forEach((p, i) => {
                const isBase64 = typeof p === 'string' && p.startsWith('data:');
                console.log(`[POST /api/projects/:id/survey] site_pictures[${i}]: isBase64=${isBase64}`);
            });
        }
        const db = await getDb();
        await ensureProjectSurveysSchema(db);
        await ensureProjectsSchema(db);

        const pick = (...keys) => {
            for (const k of keys) {
                if (surveyData[k] !== undefined && surveyData[k] !== null && String(surveyData[k]).trim() !== '') {
                    return surveyData[k];
                }
            }
            return undefined;
        };

        // Like pick(), but if the key exists in the request we accept empty string too.
        // Needed for draft saves where user edits/clears draft remarks.
        const pickAllowEmpty = (...keys) => {
            for (const k of keys) {
                if (Object.prototype.hasOwnProperty.call(surveyData, k)) {
                    const v = surveyData[k];
                    if (v === undefined || v === null) return null;
                    return String(v);
                }
            }
            return undefined;
        };

        const hasKey = (k) => Object.prototype.hasOwnProperty.call(surveyData, k);

        const customerEmailKeyCandidates = ['email_id', 'emailId', 'email', 'email_id'];
        const customerEmailProvided = customerEmailKeyCandidates.some(k => hasKey(k));
        const customerEmailRaw = customerEmailProvided ? (surveyData.email_id ?? surveyData.emailId ?? surveyData.email ?? surveyData.email_id) : undefined;
        const customerEmailNormalized = customerEmailProvided
            ? (String(customerEmailRaw || '').trim() ? String(customerEmailRaw || '').trim() : null)
            : undefined;

        if (customerEmailProvided && customerEmailNormalized !== null) {
            const isValidEmail = (value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || '').trim());
            if (!isValidEmail(customerEmailNormalized)) {
                res.status(400).json({ error: 'Invalid email address' });
                return;
            }
        }

        // Map survey fields to database columns (matching schema in db.js)
        const fields = {
            payment_type: pick('payment_type', 'paymentType'),
            advance_amount_received: pick('advance_amount_received', 'advanceAmountReceived', 'advance_amount', 'advanceAmount'),
            advance_payment_mode: pick('advance_payment_mode', 'advancePaymentMode', 'payment_mode', 'paymentMode'),
            aadhaar_number: pick('aadhaar_no', 'aadhaarNo', 'aadhaar_number'),
            pan_number: pick('pan_no', 'panNo', 'pan_number'),
            aadhaar_card: pick('aadhaar_img', 'aadhaarImg', 'aadhaar_card'),
            aadhaar_card_front: pick('aadhaar_front_img', 'aadhaarImgFront', 'aadhaar_card_front'),
            aadhaar_card_back: pick('aadhaar_back_img', 'aadhaarImgBack', 'aadhaar_card_back'),
            witness_aadhaar_card_front: pick('witness_aadhaar_front_img', 'witnessAadhaarImgFront', 'witness_aadhaar_card_front'),
            witness_aadhaar_card_back: pick('witness_aadhaar_back_img', 'witnessAadhaarImgBack', 'witness_aadhaar_card_back'),
            pan_card: pick('pan_img', 'panImg', 'pan_card'),
            electricity_bill: pick('ebill_img', 'ebillImg', 'electricity_bill'),
            bank_passbook: pick('passbook_img', 'passbookImg', 'bank_passbook'),
            customer_sign: pick('customer_sign', 'customerSignImg', 'customer_sign_img', 'customerSign'),
            google_location: pick('google_location', 'googleLocation'),
            latitude: pick('latitude', 'lat'),
            longitude: pick('longitude', 'lng'),
            draft_remarks: pickAllowEmpty('draft_remarks', 'draftRemarks'),
            plant_type: pick('plant_type', 'plantType'),
            roof_type: pick('roof_type', 'roofType'),
            roof_area: pick('roof_area', 'roofArea'),
            roof_direction: pick('roof_direction', 'roofDirection'),
            monthly_units: pick('avg_bill', 'avgBill', 'monthly_units'),
            system_capacity: pick('system_capacity', 'systemCapacity'),
            building_floors: pick('building_floors', 'buildingFloors', 'floors', 'building_floors_count'),
            site_dimension_length: pick('site_dimension_length', 'siteDimensionLength', 'site_length', 'siteLength', 'length'),
            site_dimension_width: pick('site_dimension_width', 'siteDimensionWidth', 'site_width', 'siteWidth', 'width'),
            site_dimension_unit: pick('site_dimension_unit', 'siteDimensionUnit', 'dimension_unit', 'unit'),
            other_documents: (() => {
                const docs = pick('other_documents', 'otherDocuments', 'additional_documents', 'additionalDocuments');
                if (docs === undefined || docs === null) return null;
                if (typeof docs === 'string') {
                    const s = String(docs).trim();
                    if (!s) return null;
                    return s;
                }
                try {
                    return JSON.stringify(docs);
                } catch {
                    return null;
                }
            })(),
            final_quotation_pdf: pick('final_quotation_pdf', 'finalQuotationPdf'),
            custom_structure_remarks: pick('custom_structure_remarks', 'customStructureRemarks', 'structureRemarks', 'customisedStructureRemarks'),
            customer_site_pictures: (() => {
                const pics = pick('site_pictures', 'sitePictures', 'customer_site_pictures');
                if (pics === undefined || pics === null) return null;
                if (typeof pics === 'string') {
                    const s = String(pics).trim();
                    if (!s) return null;
                    return s;
                }
                try {
                    return JSON.stringify(pics);
                } catch {
                    return null;
                }
            })()
        };



        const columns = Object.keys(fields).filter(k => fields[k] !== undefined && fields[k] !== null);
        const values = columns.map(k => fields[k]);

        if (Object.prototype.hasOwnProperty.call(fields, 'draft_remarks') && fields.draft_remarks !== undefined) {
            console.log('[POST /api/projects/:id/survey] draft_remarks provided:', fields.draft_remarks !== null, 'len=', (fields.draft_remarks == null ? 0 : String(fields.draft_remarks).length));
        }

        if (columns.length === 0) {
            res.json({ ok: true, message: 'No survey data to save' });
            return;
        }

        const colList = columns.join(', ');
        const valPlaceholders = columns.map(() => '?').join(', ');
        const updates = columns.map(c => `${c} = VALUES(${c})`).join(', ');

        await db.execute(
            `INSERT INTO project_surveys (project_id, ${colList})
             VALUES (?, ${valPlaceholders})
             ON DUPLICATE KEY UPDATE ${updates}`,
            [id, ...values]
        );

        const customerName = pick('name', 'customerName', 'customer_name');
        const customerMobile = pick('contact_no', 'contactNo', 'mobile', 'phone');
        const customerAddress = pick('address');

        if (customerName || customerMobile || customerAddress || customerEmailProvided) {
            await db.execute(
                `UPDATE projects
                 SET
                   customer_name = COALESCE(?, customer_name),
                   mobile = COALESCE(?, mobile),
                   email = COALESCE(?, email),
                   address = COALESCE(?, address),
                   updated_at = CURRENT_TIMESTAMP
                 WHERE id = ?`,
                [
                    customerName == null ? null : String(customerName).trim(),
                    customerMobile == null ? null : String(customerMobile).trim(),
                    customerEmailProvided ? customerEmailNormalized : null,
                    customerAddress == null ? null : String(customerAddress).trim(),
                    id
                ]
            );
        }

        const paymentType = fields.payment_type;

        if (paymentType) {
            const wf = String(paymentType).trim().toUpperCase() === 'LOAN' ? 'LOAN' : (String(paymentType).trim().toUpperCase() === 'CASH' ? 'CASH' : null);
            if (wf) {
                await db.execute(
                    `UPDATE projects SET workflow_type = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
                    [wf, id]
                );
            }
        }

        // --- Google Drive Document Storage ---
        try {
            const [projRows] = await db.execute('SELECT customer_name FROM projects WHERE id = ?', [id]);
            const projectRow = projRows?.[0] || {};
            let customerNameResolved = String(projectRow.customer_name || '').trim();

            // No Drive folder creation - using local uploads only

            // --- Local File Storage (parallel with Drive) ---
            let localFilePaths = {};
            let localSurveyDir = null;
            try {
                const customerNameForFolder = customerNameResolved || String(pick('name', 'customerName', 'customer_name') || 'Unknown').trim();
                const folders = await ensureProjectFolders({ projectId: id, customerName: customerNameForFolder });
                localSurveyDir = folders.surveyDir;
            } catch (localErr) {
                console.error('[LocalStorage] Failed to create project folders:', localErr);
            }

            // --- Local File Storage Only ---
            const saveToLocal = async (key, baseName) => {
                const filePath = fields[key];
                if (!filePath || typeof filePath !== 'string') return null;

                // Only handle file paths (no base64 processing)
                if (filePath.startsWith('/uploads/')) {
                    localFilePaths[key] = filePath;
                    console.log(`[LocalStorage] Using existing path for ${key} -> ${filePath}`);
                    return filePath;
                }
                
                console.warn(`[LocalStorage] Invalid path for ${key}: ${filePath}`);
                return null;
            };

            // Process standard documents locally
            const docUploads = [
                { key: 'aadhaar_card', name: 'Aadhaar_Card' },
                { key: 'aadhaar_card_front', name: 'Aadhaar_Card_Front' },
                { key: 'aadhaar_card_back', name: 'Aadhaar_Card_Back' },
                { key: 'witness_aadhaar_card_front', name: 'Witness_Aadhaar_Front' },
                { key: 'witness_aadhaar_card_back', name: 'Witness_Aadhaar_Back' },
                { key: 'pan_card', name: 'PAN_Card' },
                { key: 'electricity_bill', name: 'Electricity_Bill' },
                { key: 'bank_passbook', name: 'Bank_Passbook' },
                { key: 'customer_sign', name: 'Customer_Sign' }
            ];

            const docUploadResults = await Promise.all(
                docUploads.map(d => saveToLocal(d.key, d.name))
            );

            const [
                savedAadhaar,
                savedAadhaarFront,
                savedAadhaarBack,
                savedWitnessAadhaarFront,
                savedWitnessAadhaarBack,
                savedPan,
                savedEbill,
                savedPassbook,
                savedCustomerSign
            ] = docUploadResults;

                // Process site pictures locally
            let savedSitePics = null;
            if (fields.customer_site_pictures) {
                try {
                    const pics = typeof fields.customer_site_pictures === 'string'
                        ? JSON.parse(fields.customer_site_pictures)
                        : fields.customer_site_pictures;
                    if (Array.isArray(pics)) {
                        const sitePicPromises = pics.map(async (pData, i) => {
                            if (!pData || typeof pData !== 'string') return null;
                            
                            // Only handle file paths (no base64 processing)
                            if (pData.startsWith('/uploads/')) {
                                return pData;
                            }
                            
                            console.warn(`[LocalStorage] Invalid site picture path: ${pData}`);
                            return null;
                        });

                        const results = await Promise.all(sitePicPromises);
                        savedSitePics = results.filter(Boolean);
                    }
                } catch (e) {
                    console.warn('[LocalStorage] Parsing/uploading site pictures failed:', e);
                }
            }

            // Process other documents locally
            let savedOtherDocs = null;
            if (fields.other_documents) {
                try {
                    const docs = typeof fields.other_documents === 'string'
                        ? JSON.parse(fields.other_documents)
                        : fields.other_documents;
                    if (Array.isArray(docs)) {
                        const otherDocPromises = docs.slice(0, 5).map(async (d, i) => {
                            if (!d || typeof d !== 'string') return null;
                            
                            // Only handle file paths (no base64 processing)
                            if (d.startsWith('/uploads/')) {
                                return d;
                            }
                            
                            console.warn(`[LocalStorage] Invalid other document path: ${d}`);
                            return null;
                        });

                        const results = await Promise.all(otherDocPromises);
                        savedOtherDocs = results.filter(Boolean);
                    }
                } catch (e) {
                    console.warn('[LocalStorage] Parsing/uploading other documents failed:', e);
                }
            }

            // Update DB columns to store local paths instead of base64
            const dbUpdates = [];
            const dbParams = [];

            if (savedAadhaar) { dbUpdates.push('aadhaar_card = ?'); dbParams.push(savedAadhaar); }
            if (savedAadhaarFront) { dbUpdates.push('aadhaar_card_front = ?'); dbParams.push(savedAadhaarFront); }
            if (savedAadhaarBack) { dbUpdates.push('aadhaar_card_back = ?'); dbParams.push(savedAadhaarBack); }
            if (savedWitnessAadhaarFront) { dbUpdates.push('witness_aadhaar_card_front = ?'); dbParams.push(savedWitnessAadhaarFront); }
            if (savedWitnessAadhaarBack) { dbUpdates.push('witness_aadhaar_card_back = ?'); dbParams.push(savedWitnessAadhaarBack); }
            if (savedPan) { dbUpdates.push('pan_card = ?'); dbParams.push(savedPan); }
            if (savedEbill) { dbUpdates.push('electricity_bill = ?'); dbParams.push(savedEbill); }
            if (savedPassbook) { dbUpdates.push('bank_passbook = ?'); dbParams.push(savedPassbook); }
            if (savedCustomerSign) { dbUpdates.push('customer_sign = ?'); dbParams.push(savedCustomerSign); }
            if (savedSitePics && savedSitePics.length > 0) { dbUpdates.push('customer_site_pictures = ?'); dbParams.push(JSON.stringify(savedSitePics)); }
            if (savedOtherDocs && savedOtherDocs.length > 0) { dbUpdates.push('other_documents = ?'); dbParams.push(JSON.stringify(savedOtherDocs)); }

            // Save local file paths JSON to DB
            if (Object.keys(localFilePaths).length > 0) {
                dbUpdates.push('local_file_paths = ?');
                dbParams.push(JSON.stringify(localFilePaths));
            }

            if (dbUpdates.length > 0) {
                await db.execute(
                    `UPDATE project_surveys SET ${dbUpdates.join(', ')}, updated_at = CURRENT_TIMESTAMP WHERE project_id = ?`,
                    [...dbParams, id]
                );
            }
        } catch (e) {
            console.error('[LocalStorage] Error during upload process:', e);
        }
        // ----------------------------
        // ----------------------------

        res.json({ ok: true, projectId: id });
    } catch (e) {
        console.error('[POST /api/projects/:id/survey] Error:', e);
        res.status(500).json({ error: String(e?.message || e) });
    }
});

/**
 * POST /api/projects/:id/survey-file
 * Uploads an individual survey file/image to local storage.
 * This is used for high-quality images to avoid massive survey payloads.
 */
router.post('/:id/survey-file', authRequired, upload.single('file'), async (req, res) => {
    try {
        const { id } = req.params;
        const { fileName, mimeType, fieldName } = req.body || {};
        const file = req.file;

        if (!file) {
            return res.status(400).json({ error: 'Valid file is required' });
        }

        const db = await getDb();
        const [projRows] = await db.execute('SELECT customer_name FROM projects WHERE id = ?', [id]);
        const projectRow = projRows?.[0] || {};
        const customerName = String(projectRow.customer_name || 'Unknown Customer').trim();

        // --- Save to local storage first ---
        let localPath = null;
        try {
            const folders = await ensureProjectFolders({ projectId: id, customerName });
            const localResult = await saveBufferToFile({
                dir: folders.surveyDir,
                fileNameBase: fieldName || fileName || file.originalname || `site_file_${Date.now()}`,
                buffer: file.buffer,
                mimeType: mimeType || file.mimetype
            });
            if (localResult) {
                localPath = `/uploads/${toRelativeUploadPath(localResult.absPath)}`;
                console.log(`[LocalStorage] Individual buffer upload saved: ${localPath}`);

                // Update local_file_paths in DB
                const [surveyRows] = await db.execute('SELECT local_file_paths FROM project_surveys WHERE project_id = ?', [id]);
                let existingPaths = {};
                try {
                    const raw = surveyRows?.[0]?.local_file_paths;
                    if (raw) existingPaths = typeof raw === 'string' ? JSON.parse(raw) : raw;
                } catch { /* ignore */ }
                existingPaths[fieldName || fileName || file.originalname || 'file'] = localPath;
                await db.execute(
                    `UPDATE project_surveys SET local_file_paths = ?, updated_at = CURRENT_TIMESTAMP WHERE project_id = ?`,
                    [JSON.stringify(existingPaths), id]
                );
            }
        } catch (localErr) {
            console.error('[LocalStorage] Individual buffer upload failed (continuing with Drive):', localErr);
        }

        // Return local path only (no Drive upload)
        if (!localPath) {
            return res.status(500).json({ error: 'Local storage failed' });
        }

        const url = localPath;
        res.json({ ok: true, url, localPath });
    } catch (e) {
        console.error('[POST /api/projects/:id/survey-file] Error:', e);
        res.status(500).json({ error: String(e?.message || e) });
    }
});

// POST /api/projects/:id/quotation-pdf - Save generated quotation PDF to local storage
router.post('/:id/quotation-pdf', authRequired, upload.single('file'), async (req, res) => {
    try {
        const { id } = req.params;
        const { plantType, fileName } = req.body || {};
        const file = req.file;

        if (!file) {
            res.status(400).json({ error: 'Valid file is required' });
            return;
        }

        const db = await getDb();
        await ensureProjectsSchema(db);

        const [projRows] = await db.execute('SELECT customer_name FROM projects WHERE id = ? LIMIT 1', [id]);
        const projectRow = projRows?.[0] || {};
        const customerName = String(projectRow.customer_name || 'Unknown Customer').trim();

        const safeType = String(plantType || 'Quotation').replace(/[^a-zA-Z0-9]+/g, '_').slice(0, 40) || 'Quotation';
        const base = String(fileName || file.originalname || `Quotation_${safeType}_${Date.now()}`).replace(/\.pdf$/i, '');

        let localPath = null;
        try {
            const folders = await ensureProjectFolders({ projectId: id, customerName });
            const localResult = await saveBufferToFile({
                dir: folders.quotationDir,
                fileNameBase: base,
                buffer: file.buffer,
                mimeType: 'application/pdf',
                ext: 'pdf'
            });
            if (localResult) {
                localPath = `/uploads/${toRelativeUploadPath(localResult.absPath)}`;
            }
        } catch (err) {
            console.error('[POST /api/projects/:id/quotation-pdf] Local save error:', err);
        }

        // No Drive upload - local storage only

        if (localPath) {
            // Update local_file_paths in DB
            const [surveyRows] = await db.execute('SELECT local_file_paths FROM project_surveys WHERE project_id = ?', [id]);
            let pathsObj = {};
            if (surveyRows.length > 0) {
                const raw = surveyRows?.[0]?.local_file_paths;
                try { pathsObj = typeof raw === 'string' ? JSON.parse(raw) : raw || {}; } catch (e) { }
            }
            pathsObj['final_quotation_pdf'] = localPath;
            await db.execute(
                `UPDATE project_surveys SET local_file_paths = ?, updated_at = CURRENT_TIMESTAMP WHERE project_id = ?`,
                [JSON.stringify(pathsObj), id]
            );
        }

        // Return local path only
        const url = localPath;
        res.json({ ok: true, url, localPath, fileName: `${base}.pdf` });
    } catch (e) {
        console.error('[POST /api/projects/:id/quotation-pdf] Error:', e);
        res.status(500).json({ error: String(e?.message || e) });
    }
});

export default router;
