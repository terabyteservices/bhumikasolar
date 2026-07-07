import express from 'express';
import { getDb, ensureProjectsSchema, ensureProjectExecutionSchema, ensureProjectSurveysSchema, ensureProjectStepDatesSchema, ensureUserAssignmentsSchema, ensureTeamsSchema } from '../db.js';
import { authRequired, callingOrAdminOrManager } from './Auth.js';
import { ensureProjectFolders } from '../services/localDocumentService.js';

const router = express.Router();

function isValidEmail(value) {
    const v = String(value || '').trim();
    if (!v) return false;
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
}

// Helper function to create execution and survey entries for projects
async function createProjectTrackingEntries(db, projectId) {
    try {
        console.log(`[Tracking Entries] Creating entries for project ${projectId}`);
        await db.execute('INSERT IGNORE INTO project_execution (project_id) VALUES (?)', [projectId]);
        console.log(`[Tracking Entries] Created project_execution entry for ${projectId}`);
        await db.execute('INSERT IGNORE INTO project_surveys (project_id) VALUES (?)', [projectId]);
        console.log(`[Tracking Entries] Created project_surveys entry for ${projectId}`);
        await ensureProjectStepDatesSchema(db);
        // Assignment day becomes Sales person's start date for site survey
        const actor = 'System';
        await db.execute(
            `INSERT INTO project_step_dates (project_id, step_code, start_date, updated_by)
             VALUES (?, 'site_survey', CURRENT_TIMESTAMP, ?)
             ON DUPLICATE KEY UPDATE
               start_date = IF(start_date IS NULL, VALUES(start_date), start_date),
               updated_by = VALUES(updated_by),
               updated_at = CURRENT_TIMESTAMP`,
            [projectId, actor]
        );
        console.log(`[Tracking Entries] Successfully created all tracking entries for project ${projectId}`);
    } catch (error) {
        console.warn(`[Tracking Entries] Failed to create tracking entries for project ${projectId}:`, error.message);
    }
}

function isAllowedLeadSource(source) {
    const allowed = [
        'Ads (AICC / Agency)',
        'Reference',
        'Referred By',
        'Organic',
        'Newspaper',
        'Indiamart',
        'Justdial',
        'Other'
    ];
    if (!source) return true;
    return allowed.includes(String(source));
}

function normalizeReferredBy({ referredBy }) {
    const rb = referredBy === undefined ? undefined : String(referredBy || '').trim();
    return rb ? rb : null;
}

router.get('/', authRequired, callingOrAdminOrManager, async (req, res) => {
    try {
        const db = await getDb();
        await ensureProjectsSchema(db);

        const role = String(req.user?.role || '').toUpperCase();
        const isCentral = role === 'ADMIN' || role === 'OWNER' || role === 'MANAGER';

        let whereSql = `WHERE (status IN ('LEAD', 'PROJECT') OR status IS NULL)`;
        let params = [];

        if (!isCentral && role === 'CALLING_TEAM') {
            const userId = String(req.user?.sub || '').trim();
            // For Calling Team: only show leads created by themselves
            whereSql += ' AND created_by_user_id = ?';
            params.push(userId);
        }

        const [rows] = await db.execute(
            `SELECT 
        id,
        customer_name AS name,
        email,
        address,
        mobile AS phone,
        city,
        state,
        assigned_team_id AS teamId,
        sales_person AS salesPerson,
        source,
        referred_by AS referredBy,
        status,
        DATE_FORMAT(created_at, "%Y-%m-%d") AS createdAt
      FROM projects
      ${whereSql}
      ORDER BY updated_at DESC`,
            params
        );
        const leads = (Array.isArray(rows) ? rows : []).map((r) => ({
            ...r,
            status: r.status || 'NEW'  // Use actual status from database, fallback to 'NEW'
        }));
        res.json({ leads });
    } catch (e) {
        res.status(500).json({ error: String(e?.message || e) });
    }
});

router.post('/', authRequired, callingOrAdminOrManager, async (req, res) => {
    try {
        const { name, phone, city, state, teamId, salesPerson, source, email, address, referredBy } = req.body || {};
        if (!name || !phone) {
            res.status(400).json({ error: 'name and phone are required' });
            return;
        }

        if (email !== undefined && email !== null && String(email).trim() !== '' && !isValidEmail(email)) {
            res.status(400).json({ error: 'Invalid email address' });
            return;
        }

        if (!isAllowedLeadSource(source)) {
            res.status(400).json({ error: 'Invalid lead source' });
            return;
        }

        const normalizedSource = String(source || '').trim() === 'Referred By' ? 'Reference' : String(source || '').trim();
        const normalizedReferredBy = normalizeReferredBy({ referredBy });

        const db = await getDb();
        await ensureProjectsSchema(db);
        await ensureProjectExecutionSchema(db);
        await ensureProjectSurveysSchema(db);

        const actorRole = String(req.user?.role || '').trim().toUpperCase();
        const createdByUserId = actorRole === 'CALLING_TEAM'
            ? String(req.user?.sub || '').trim() || null
            : null;

        // Check for duplicate mobile number
        const normalizedPhone = String(phone).trim().replace(/\D/g, '');
        const [duplicateRows] = await db.execute(
            `SELECT id, customer_name, status 
             FROM projects 
             WHERE mobile = ? 
             LIMIT 1`,
            [normalizedPhone]
        );

        if (Array.isArray(duplicateRows) && duplicateRows.length > 0) {
            const duplicate = duplicateRows[0];
            res.status(409).json({
                error: 'Mobile already exists',
                existingLead: {
                    id: duplicate.id,
                    name: duplicate.customer_name,
                    status: duplicate.status || 'LEAD'
                }
            });
            return;
        }

        const [result] = await db.execute(
            `INSERT INTO projects (customer_name, email, address, city, state, mobile, assigned_team_id, sales_person, source, referred_by, status, created_by_user_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
                String(name),
                email ? String(email) : null,
                address ? String(address) : null,
                city ? String(city) : null,
                state ? String(state) : null,
                normalizedPhone || String(phone),
                (teamId && String(teamId).trim()) ? String(teamId) : null,
                salesPerson ? String(salesPerson) : null,
                normalizedSource ? String(normalizedSource) : null,
                normalizedReferredBy,
                (teamId && String(teamId).trim()) ? 'PROJECT' : 'LEAD',  // Dynamic status
                createdByUserId
            ]
        );

        // If status was set to PROJECT, create tracking entries and local folders
        if (teamId && String(teamId).trim()) {
            console.log(`[Leads API] Creating lead ${result.insertId} as project, creating tracking entries...`);
            await createProjectTrackingEntries(db, String(result.insertId));
            console.log(`[Leads API] Tracking entries created for project ${result.insertId}`);

            // Create local folders for document storage
            try {
                await ensureProjectFolders({ 
                    projectId: String(result.insertId), 
                    customerName: String(name || 'Unknown Customer') 
                });
                console.log(`[Local Storage] Folders created for project ${result.insertId}`);
            } catch (folderErr) {
                console.error(`[Local Storage] Failed to create folders for project ${result.insertId}:`, folderErr);
            }
        }

        res.json({ ok: true, id: String(result?.insertId) });
    } catch (e) {
        res.status(500).json({ error: String(e?.message || e) });
    }
});

router.put('/:code', authRequired, callingOrAdminOrManager, async (req, res) => {
    try {
        const id = String(req.params.code || '').trim();
        console.log(`[Leads API] PUT request received for lead ID: ${id}`);
        console.log(`[Leads API] Request body:`, req.body);

        if (!id) {
            res.status(400).json({ error: 'Invalid lead id' });
            return;
        }

        const { name, phone, city, state, teamId, salesPerson, source, email, address, referredBy } = req.body || {};
        console.log(`[Leads API] Extracted teamId: ${teamId}, salesPerson: ${salesPerson}`);

        if (email !== undefined && email !== null && String(email).trim() !== '' && !isValidEmail(email)) {
            res.status(400).json({ error: 'Invalid email address' });
            return;
        }

        const db = await getDb();
        await ensureProjectsSchema(db);

        // Check for duplicate mobile number if phone is being updated
        if (phone !== undefined) {
            const normalizedPhone = String(phone).trim().replace(/\D/g, '');
            const [duplicateRows] = await db.execute(
                `SELECT id, customer_name, status 
                 FROM projects 
                 WHERE mobile = ? AND id <> ?
                 LIMIT 1`,
                [normalizedPhone, id]
            );

            if (Array.isArray(duplicateRows) && duplicateRows.length > 0) {
                const duplicate = duplicateRows[0];
                res.status(409).json({
                    error: 'Mobile already exists',
                    existingLead: {
                        id: duplicate.id,
                        name: duplicate.customer_name,
                        status: duplicate.status || 'LEAD'
                    }
                });
                return;
            }
        }

        const updates = [];
        const params = [];

        // Track current/new source for referredBy logic
        let effectiveSource = source;
        if (String(effectiveSource || '').trim() === 'Referred By') effectiveSource = 'Reference';
        if (effectiveSource === undefined) {
            const [curr] = await db.execute('SELECT source FROM projects WHERE id = ?', [id]);
            effectiveSource = curr?.[0]?.source;
        }
        if (String(effectiveSource || '').trim() === 'Referred By') effectiveSource = 'Reference';

        if (referredBy !== undefined) {
            const normalizedReferredBy = normalizeReferredBy({ referredBy });
            updates.push('referred_by = ?');
            params.push(normalizedReferredBy);
        }

        if (name !== undefined) {
            updates.push('customer_name = ?');
            params.push(name ? String(name) : null);
        }
        if (email !== undefined) {
            updates.push('email = ?');
            params.push(email ? String(email) : null);
        }
        if (address !== undefined) {
            updates.push('address = ?');
            params.push(address ? String(address) : null);
        }
        if (phone !== undefined) {
            updates.push('mobile = ?');
            const normalizedPhone = phone ? String(phone).trim().replace(/\D/g, '') : '';
            params.push(normalizedPhone || (phone ? String(phone) : null));
        }
        if (city !== undefined) {
            updates.push('city = ?');
            params.push(city ? String(city) : null);
        }
        if (state !== undefined) {
            updates.push('state = ?');
            params.push(state ? String(state) : null);
        }
        if (salesPerson !== undefined) {
            updates.push('sales_person = ?');
            params.push(salesPerson ? String(salesPerson) : null);
        }
        if (source !== undefined) {
            if (!isAllowedLeadSource(source)) {
                res.status(400).json({ error: 'Invalid lead source' });
                return;
            }
            const normalizedSource = String(source || '').trim() === 'Referred By' ? 'Reference' : String(source || '').trim();
            updates.push('source = ?');
            params.push(normalizedSource ? String(normalizedSource) : null);

            // If source changes away from Reference, clear referred_by
            if (String(normalizedSource || '').trim() !== 'Reference') {
                updates.push('referred_by = NULL');
            }
        }

        // Dynamic status management based on team assignment
        if (teamId && String(teamId).trim()) {
            updates.push("assigned_team_id = ?");
            params.push(String(teamId));
            updates.push("status = 'PROJECT'");
            // After update, we will insert the initial lead_gen step and tracking entries
        } else if (teamId !== undefined) {
            updates.push("assigned_team_id = NULL");
            updates.push("status = 'LEAD'");
        }

        if (updates.length === 0) {
            res.status(400).json({ error: 'No fields to update' });
            return;
        }

        params.push(id);
        const [result] = await db.execute(`UPDATE projects SET ${updates.join(', ')} WHERE id = ?`, params);

        if (result?.affectedRows === 0) {
            res.status(404).json({ error: 'Lead not found' });
            return;
        }

        // If status was changed to PROJECT, create tracking entries and local folders
        if (teamId && String(teamId).trim()) {
            console.log(`[Leads API] Converting lead ${id} to project, creating tracking entries...`);
            await createProjectTrackingEntries(db, id);
            console.log(`[Leads API] Tracking entries created for project ${id}`);

            // Create local folders for document storage
            try {
                // Get customer name from database
                const [projRows] = await db.execute('SELECT customer_name FROM projects WHERE id = ? LIMIT 1', [id]);
                const customerName = projRows?.[0]?.customer_name || 'Unknown Customer';
                
                await ensureProjectFolders({ 
                    projectId: id, 
                    customerName: String(customerName) 
                });
                console.log(`[Local Storage] Folders created for project ${id}`);
            } catch (folderErr) {
                console.error(`[Local Storage] Failed to create folders for project ${id}:`, folderErr);
            }
        } else {
            console.log(`[Leads API] Lead ${id} not converted to project (teamId: ${teamId})`);
        }

        res.json({ ok: true });
    } catch (e) {
        res.status(500).json({ error: String(e?.message || e) });
    }
});

router.delete('/:code', authRequired, callingOrAdminOrManager, async (req, res) => {
    try {
        const id = String(req.params.code || '').trim();
        if (!id) {
            res.status(400).json({ error: 'Invalid lead id' });
            return;
        }
        const db = await getDb();
        await ensureProjectsSchema(db);
        const [result] = await db.execute('DELETE FROM projects WHERE id = ?', [id]);
        if (result?.affectedRows === 0) {
            res.status(404).json({ error: 'Lead not found' });
            return;
        }
        res.json({ ok: true });
    } catch (e) {
        res.status(500).json({ error: String(e?.message || e) });
    }
});

export default router;
