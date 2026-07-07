import express from 'express';
import { getDb, ensureUsersSchema, ensureTeamsSchema, ensureUserAssignmentsSchema } from '../db.js';
import { authRequired, adminOnly, adminOrManager } from './Auth.js';

const router = express.Router();

// --------------------------
// Admin: Locations (State + City master)
// --------------------------
router.get('/admin/locations', authRequired, adminOrManager, async (req, res) => {
    try {
        const db = await getDb();
        await ensureTeamsSchema(db);
        const [rows] = await db.execute(
            'SELECT id, state, city, name AS teamName, is_active AS isActive, created_at AS createdAt, updated_at AS updatedAt FROM teams ORDER BY created_at DESC'
        );
        res.json({ locations: rows });
    } catch (e) {
        res.status(500).json({ error: 'Failed to load locations.' });
    }
});

// Read-only: Locations master for all authenticated users
router.get('/locations', authRequired, async (req, res) => {
    try {
        const db = await getDb();
        await ensureTeamsSchema(db);
        const [rows] = await db.execute(
            'SELECT id, state, city, name AS teamName FROM teams WHERE is_active = 1 ORDER BY name ASC'
        );
        res.json({ locations: rows });
    } catch (e) {
        res.status(500).json({ error: 'Failed to load locations.' });
    }
});

router.post('/admin/locations', authRequired, adminOnly, async (req, res) => {
    try {
        const { state, city, teamName } = req.body || {};
        if (!state || !city) {
            res.status(400).json({ error: 'state and city are required' });
            return;
        }

        const db = await getDb();
        await ensureTeamsSchema(db);

        const name = String(teamName || `${String(city)} Team`).trim();
        const [result] = await db.execute(
            'INSERT INTO teams (name, state, city, is_active) VALUES (?, ?, ?, 1)',
            [name, String(state), String(city)]
        );
        res.json({ ok: true, id: result?.insertId });
    } catch (e) {
        res.status(500).json({ error: String(e?.message || e) });
    }
});

router.put('/admin/locations/:id', authRequired, adminOnly, async (req, res) => {
    try {
        const { id } = req.params;
        const { state, city, teamName, isActive } = req.body || {};
        if (!state || !city) {
            res.status(400).json({ error: 'state and city are required' });
            return;
        }

        const db = await getDb();
        await ensureTeamsSchema(db);

        const [existingRows] = await db.execute(
            'SELECT name, is_active AS isActive FROM teams WHERE id = ? LIMIT 1',
            [String(id)]
        );
        const existing = Array.isArray(existingRows) ? existingRows?.[0] : null;
        if (!existing) {
            res.status(404).json({ error: 'Location not found' });
            return;
        }

        const trimmed = String(teamName || '').trim();
        const name = trimmed ? trimmed : String(existing?.name || '').trim();
        const activeFlag = typeof isActive === 'boolean' ? (isActive ? 1 : 0) : (existing?.isActive ? 1 : 0);

        await db.execute(
            'UPDATE teams SET name = ?, state = ?, city = ?, is_active = ? WHERE id = ?',
            [name, String(state), String(city), activeFlag, String(id)]
        );
        res.json({ ok: true });
    } catch (e) {
        if (String(e?.message || '').includes('Duplicate') || String(e?.code || '').includes('ER_DUP_ENTRY')) {
            res.status(400).json({ error: 'Team name already exists. Please use a different Team Name.' });
            return;
        }
        res.status(500).json({ error: String(e?.message || e) });
    }
});

router.patch('/admin/locations/:id/disable', authRequired, adminOnly, async (req, res) => {
    try {
        const { id } = req.params;
        const db = await getDb();
        await ensureTeamsSchema(db);
        await db.execute('UPDATE teams SET is_active = 0 WHERE id = ?', [String(id)]);
        res.json({ ok: true });
    } catch (e) {
        res.status(500).json({ error: String(e?.message || e) });
    }
});

router.delete('/admin/locations/:id', authRequired, adminOnly, async (req, res) => {
    try {
        const { id } = req.params;
        const db = await getDb();
        await ensureTeamsSchema(db);
        await ensureUsersSchema(db);

        // Remove members first to satisfy FK constraints (if present)
        await db.execute('DELETE FROM team_members WHERE team_id = ?', [String(id)]);
        await db.execute('DELETE FROM teams WHERE id = ?', [String(id)]);
        res.json({ ok: true });
    } catch (e) {
        res.status(500).json({ error: String(e?.message || e) });
    }
});

// --------------------------
// Admin: Teams (city-wise)
// --------------------------
router.get('/admin/teams', authRequired, adminOrManager, async (req, res) => {
    try {
        const db = await getDb();
        await ensureUsersSchema(db);
        await ensureTeamsSchema(db);
        await ensureUserAssignmentsSchema(db);
        const [teams] = await db.execute(
            'SELECT id, name, state, city, is_active AS isActive, created_at AS createdAt FROM teams ORDER BY created_at DESC'
        );
        const [members] = await db.execute(
            `SELECT 
                ua.team_id AS teamId, 
                u.id AS userId, 
                u.name, 
                ua.role AS role, 
                ua.agent_categories AS agentCategory, 
                u.status 
             FROM user_assignments ua 
             JOIN users u ON u.id = ua.user_id 
             WHERE ua.team_id IS NOT NULL
             ORDER BY u.name ASC`
        );
        res.json({ teams, members });
    } catch (e) {
        res.status(500).json({ error: String(e?.message || e) });
    }
});

// Read-only: teams list for all authenticated users (no members)
router.get('/teams', authRequired, async (req, res) => {
    try {
        const db = await getDb();
        await ensureTeamsSchema(db);
        const [teams] = await db.execute(
            'SELECT id, name, state, city, is_active AS isActive, created_at AS createdAt FROM teams WHERE is_active = 1 ORDER BY created_at DESC'
        );
        res.json({ teams });
    } catch (e) {
        res.status(500).json({ error: String(e?.message || e) });
    }
});

// Get members of a specific team
router.get('/teams/:id/members', authRequired, async (req, res) => {
    try {
        const { id } = req.params;
        const db = await getDb();
        await ensureUsersSchema(db);
        await ensureTeamsSchema(db);
        await ensureUserAssignmentsSchema(db);

        const [members] = await db.execute(
            `SELECT 
                ua.team_id AS teamId,
                u.id AS userId,
                u.name,
                CASE
                    WHEN UPPER(TRIM(ua.role)) IN ('SALES_PERSON','SALESPERSON','SALESMAN','SALESMEN') THEN 'SALES_PERSON'
                    WHEN UPPER(TRIM(ua.role)) IN ('CALLING_TEAM','CALLING-TEAM','CALLING TEAM','CALLINGTEAM','CALLING_TEAM') THEN 'CALLING_TEAM'
                    WHEN UPPER(TRIM(ua.role)) IN ('ACCOUNTS') THEN 'ACCOUNTS'
                    WHEN UPPER(TRIM(ua.role)) IN ('INSTALLER') THEN 'INSTALLER'
                    WHEN UPPER(TRIM(ua.role)) IN ('MANAGER') THEN 'MANAGER'
                    WHEN UPPER(TRIM(ua.role)) IN ('ADMIN','OWNER') THEN 'ADMIN'
                    WHEN UPPER(TRIM(ua.role)) IN ('AGENT') THEN 'AGENT'
                    ELSE UPPER(TRIM(ua.role))
                END AS role,
                ua.agent_categories AS agentCategory,
                t.city AS city,
                CASE WHEN UPPER(TRIM(u.status)) = 'INACTIVE' THEN 'INACTIVE' ELSE 'ACTIVE' END AS status
            FROM user_assignments ua
            JOIN users u ON u.id = ua.user_id
            LEFT JOIN teams t ON t.id = ua.team_id
            WHERE ua.team_id = ?
            ORDER BY u.name ASC`,
            [String(id)]
        );
        res.json({ members });
    } catch (e) {
        res.status(500).json({ error: String(e?.message || e) });
    }
});

router.post('/admin/teams', authRequired, adminOnly, async (req, res) => {
    try {
        const { name, city, state } = req.body || {};
        if (!name || !city || !state) {
            return res.status(400).json({ error: 'name, city, and state are required' });
        }
        const db = await getDb();
        await ensureUsersSchema(db);
        await ensureTeamsSchema(db);
        const [result] = await db.execute(
            'INSERT INTO teams (name, state, city, is_active) VALUES (?, ?, ?, 1)',
            [String(name), String(state), String(city)]
        );
        res.json({ ok: true, id: result?.insertId });
    } catch (e) {
        res.status(500).json({ error: String(e?.message || e) });
    }
});

router.put('/admin/teams/:id', authRequired, adminOnly, async (req, res) => {
    try {
        const { id } = req.params;
        const { name, city, state, isActive } = req.body || {};
        const db = await getDb();
        await ensureUsersSchema(db);
        await ensureTeamsSchema(db);
        await db.execute(
            'UPDATE teams SET name = ?, state = ?, city = ?, is_active = ? WHERE id = ?',
            [String(name), state ? String(state) : null, String(city), isActive ? 1 : 0, id]
        );
        res.json({ ok: true });
    } catch (e) {
        res.status(500).json({ error: String(e?.message || e) });
    }
});

router.put('/admin/teams/:id/members', authRequired, adminOnly, async (req, res) => {
    res.status(410).json({
        error: 'This endpoint is deprecated. Team membership and roles are managed via user_assignments (use /api/admin/assignments).'
    });
});

router.delete('/admin/teams/:id', authRequired, adminOnly, async (req, res) => {
    try {
        const { id } = req.params;
        const db = await getDb();
        await ensureTeamsSchema(db);
        await ensureUsersSchema(db);
        await ensureUserAssignmentsSchema(db);

        // Check if any users are assigned to this team
        const [assignedUsers] = await db.execute(
            'SELECT COUNT(*) AS count FROM user_assignments WHERE team_id = ?',
            [String(id)]
        );
        if (assignedUsers[0]?.count > 0) {
            return res.status(400).json({ error: 'Cannot delete team: users are assigned to this team. Please reassign or remove users first.' });
        }

        // Check if any projects are assigned to this team
        const [assignedProjects] = await db.execute(
            'SELECT COUNT(*) AS count FROM projects WHERE assigned_team_id = ?',
            [String(id)]
        );
        if (assignedProjects[0]?.count > 0) {
            return res.status(400).json({ error: 'Cannot delete team: projects are assigned to this team. Please reassign or remove projects first.' });
        }

        // Remove user assignments first to satisfy FK constraints
        await db.execute('DELETE FROM user_assignments WHERE team_id = ?', [String(id)]);
        // Remove team members if that table still exists
        await db.execute('DELETE FROM team_members WHERE team_id = ?', [String(id)]);
        // Delete the team
        await db.execute('DELETE FROM teams WHERE id = ?', [String(id)]);
        res.json({ ok: true });
    } catch (e) {
        res.status(500).json({ error: String(e?.message || e) });
    }
});

export default router;
