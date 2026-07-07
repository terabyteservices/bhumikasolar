import express from 'express';
import { getUnifiedDb } from '../unified-db.js';
import { authRequired } from './Auth.js';

const router = express.Router();

// Get all projects
router.get('/', authRequired, async (req, res) => {
    try {
        const db = await getUnifiedDb();
        const { status, workflow_type, system_type, city, state, assigned_team_id } = req.query;

        let query = `
            SELECT p.*, 
                   t.name as team_name
            FROM projects p
            LEFT JOIN teams t ON p.assigned_team_id = t.id
            WHERE 1=1
        `;
        const params = [];

        if (status) {
            query += ' AND p.status = ?';
            params.push(status);
        }
        if (workflow_type) {
            query += ' AND p.workflow_type = ?';
            params.push(workflow_type);
        }
        if (system_type) {
            query += ' AND p.system_type = ?';
            params.push(system_type);
        }
        if (city) {
            query += ' AND p.city = ?';
            params.push(city);
        }
        if (state) {
            query += ' AND p.state = ?';
            params.push(state);
        }
        if (assigned_team_id) {
            query += ' AND p.assigned_team_id = ?';
            params.push(assigned_team_id);
        }

        query += ' ORDER BY p.updated_at DESC';

        const [projects] = await db.execute(query, params);
        res.json({ projects });
    } catch (e) {
        res.status(500).json({ error: String(e?.message || e) });
    }
});

// Get project by ID
router.get('/:id', authRequired, async (req, res) => {
    try {
        const db = await getUnifiedDb();
        const { id } = req.params;

        const [projects] = await db.execute(`
            SELECT p.*, 
                   t.name as team_name
            FROM projects p
            LEFT JOIN teams t ON p.assigned_team_id = t.id
            WHERE p.id = ?
        `, [id]);

        if (projects.length === 0) {
            res.status(404).json({ error: 'Project not found' });
            return;
        }

        // Get workflow steps for this project
        const [steps] = await db.execute(`
            SELECT ws.*, u.name as assigned_to_name
            FROM workflow_steps ws
            LEFT JOIN users u ON ws.assigned_to_user_id = u.id
            WHERE ws.project_id = ?
            ORDER BY ws.created_at ASC
        `, [id]);

        const project = projects[0];
        project.workflow_steps = steps;

        res.json({ project });
    } catch (e) {
        res.status(500).json({ error: String(e?.message || e) });
    }
});

// Create new project
router.post('/', authRequired, async (req, res) => {
    try {
        const db = await getUnifiedDb();
        const {
            customer_name, phone, email, city, state, workflow_type,
            system_type, assigned_team_id, quotation
        } = req.body;

        if (!customer_name || !city || !state || !workflow_type) {
            res.status(400).json({ error: 'Customer name, city, state, and workflow_type are required' });
            return;
        }

        // Generate UUID
        const [idRows] = await db.query('SELECT UUID() as id');
        const id = idRows?.[0]?.[0]?.id;
        const project_code = `PRJ-${Date.now()}`;

        await db.execute(`
            INSERT INTO projects (
                id, project_code, customer_name, phone, email, city, state, 
                workflow_type, system_type, assigned_team_id, 
                quotation, status
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `, [
            id, project_code, customer_name, phone, email, city, state,
            workflow_type, system_type, assigned_team_id,
            JSON.stringify(quotation || {}), 'PENDING'
        ]);

        // No Drive folder creation - using local uploads only

        res.status(201).json({ message: 'Project created successfully', projectId: id, projectCode: project_code });
    } catch (e) {
        res.status(500).json({ error: String(e?.message || e) });
    }
});

// Update project
router.put('/:id', authRequired, async (req, res) => {
    try {
        const db = await getUnifiedDb();
        const { id } = req.params;

        const body = req.body || {};
        const pick = (...keys) => {
            for (const k of keys) {
                if (body[k] !== undefined) return body[k];
            }
            return undefined;
        };

        // Load existing row so partial updates don't wipe required columns,
        // and so we never pass undefined bind params to mysql2.
        const [rows] = await db.execute('SELECT * FROM projects WHERE id = ? LIMIT 1', [id]);
        if (!rows || rows.length === 0) {
            res.status(404).json({ error: 'Project not found' });
            return;
        }
        const existing = rows[0];

        const customer_name = pick('customer_name', 'customerName') ?? existing.customer_name;
        const phone = pick('phone', 'mobile', 'mobileNo') ?? existing.phone;
        const email = pick('email') ?? existing.email;
        const city = pick('city') ?? existing.city;
        const state = pick('state') ?? existing.state;
        const workflow_type = pick('workflow_type', 'workflowType') ?? existing.workflow_type;
        const system_type = pick('system_type', 'systemType') ?? existing.system_type;
        const current_step_code = pick('current_step_code', 'currentStepCode') ?? existing.current_step_code;
        const status = pick('status') ?? existing.status;
        const assigned_team_id = pick('assigned_team_id', 'assignedTeamId', 'teamId') ?? existing.assigned_team_id;

        const normalizeJsonField = (value, fallbackRaw) => {
            if (value === undefined) {
                // keep existing
                if (fallbackRaw === undefined || fallbackRaw === null) return JSON.stringify({});
                if (typeof fallbackRaw === 'string') return fallbackRaw;
                try {
                    return JSON.stringify(fallbackRaw);
                } catch {
                    return JSON.stringify({});
                }
            }
            try {
                return JSON.stringify(value || {});
            } catch {
                return JSON.stringify({});
            }
        };

        const quotation = normalizeJsonField(pick('quotation'), existing.quotation);
        const payments = normalizeJsonField(pick('payments'), existing.payments);
        const pending_requests = normalizeJsonField(pick('pending_requests', 'pendingRequests'), existing.pending_requests);

        const [result] = await db.execute(`
            UPDATE projects 
            SET customer_name = ?, phone = ?, email = ?, city = ?, state = ?, 
                workflow_type = ?, system_type = ?, current_step_code = ?, 
                status = ?, quotation = ?, payments = ?, pending_requests = ?,
                assigned_team_id = ?, updated_at = CURRENT_TIMESTAMP
            WHERE id = ?
        `, [
            customer_name, phone, email, city, state, workflow_type,
            system_type, current_step_code, status,
            quotation,
            payments,
            pending_requests,
            assigned_team_id ?? null,
            id
        ]);

        if (result.affectedRows === 0) {
            res.status(404).json({ error: 'Project not found' });
            return;
        }

        // No Drive folder creation - using local uploads only

        res.json({ message: 'Project updated successfully' });
    } catch (e) {
        res.status(500).json({ error: String(e?.message || e) });
    }
});

// Delete project
router.delete('/:id', authRequired, async (req, res) => {
    try {
        const db = await getUnifiedDb();
        const { id } = req.params;

        const [result] = await db.execute('DELETE FROM projects WHERE id = ?', [id]);

        if (result.affectedRows === 0) {
            res.status(404).json({ error: 'Project not found' });
            return;
        }

        res.json({ message: 'Project deleted successfully' });
    } catch (e) {
        res.status(500).json({ error: String(e?.message || e) });
    }
});

// Update workflow step
router.put('/:projectId/steps/:stepCode', authRequired, async (req, res) => {
    try {
        const db = await getUnifiedDb();
        const { projectId, stepCode } = req.params;
        const { status, notes, assigned_to_user_id } = req.body;

        // Check if step exists
        const [existingSteps] = await db.execute(
            'SELECT id FROM workflow_steps WHERE project_id = ? AND step_code = ?',
            [projectId, stepCode]
        );

        if (existingSteps.length > 0) {
            // Update existing step
            await db.execute(`
                UPDATE workflow_steps 
                SET status = ?, notes = ?, assigned_to_user_id = ?, 
                    completed_at = ?, updated_at = CURRENT_TIMESTAMP
                WHERE project_id = ? AND step_code = ?
            `, [
                status, notes, assigned_to_user_id,
                status === 'YES' ? new Date() : null,
                projectId, stepCode
            ]);
        } else {
            // Create new step
            const [stepIdRows] = await db.query('SELECT UUID() as id');
            const stepId = stepIdRows?.[0]?.[0]?.id;

            await db.execute(`
                INSERT INTO workflow_steps 
                (id, project_id, step_code, step_name, status, notes, assigned_to_user_id, completed_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            `, [
                stepId, projectId, stepCode, stepCode.replace(/_/g, ' '),
                status, notes, assigned_to_user_id,
                status === 'YES' ? new Date() : null
            ]);
        }

        // Update project current step if needed
        if (status === 'YES') {
            // This would typically update to the next step, but for now we'll just update the current step
            await db.execute(
                'UPDATE projects SET current_step_code = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
                [stepCode, projectId]
            );
        }

        res.json({ message: 'Workflow step updated successfully' });
    } catch (e) {
        res.status(500).json({ error: String(e?.message || e) });
    }
});

// Get project statistics
router.get('/stats/summary', authRequired, async (req, res) => {
    try {
        const db = await getUnifiedDb();

        const [totalProjects] = await db.execute('SELECT COUNT(*) as count FROM projects');
        const [statusStats] = await db.execute('SELECT status, COUNT(*) as count FROM projects GROUP BY status');
        const [workflowTypeStats] = await db.execute('SELECT workflow_type, COUNT(*) as count FROM projects GROUP BY workflow_type');

        res.json({
            total: totalProjects[0].count,
            byStatus: statusStats,
            byWorkflowType: workflowTypeStats
        });
    } catch (e) {
        res.status(500).json({ error: String(e?.message || e) });
    }
});

export default router;
