import express from 'express';
import bcrypt from 'bcryptjs';
import { getDb, ensureUsersSchema, ensureTeamsSchema, ensureUserAssignmentsSchema } from '../db.js';
import { authRequired, adminOnly, adminOrManager } from './Auth.js';

const router = express.Router();

function normalizeEmail(email) {
    return String(email || '').trim().toLowerCase();
}

function normalizeDbRole(appRole) {
    const role = String(appRole || '').trim().toUpperCase();
    if (!role) return '';
    if (role === 'ADMIN') return 'Admin';
    if (role === 'OWNER') return 'Owner';
    if (role === 'MANAGER' || role === 'MANGER' || role === 'MANGANER') return 'Manager';
    if (role === 'SALESPERSON' || role === 'SALES_PERSON' || role === 'SALESMAN') return 'Salesman';
    if (role === 'CALLING_TEAM' || role === 'CALLING_TREAM' || role === 'CALLING_TRAM') return 'Calling_Team';
    if (role === 'ACCOUNTS' || role === 'ACCOUNT' || role === 'ACCOUNTANT') return 'Accounts';
    if (role === 'INSTALLER') return 'Installer';
    if (role === 'AGENT') return 'Agent';
    return String(appRole);
}

function normalizeAppRole(dbRole) {
    const role = String(dbRole || '').trim().toUpperCase();
    if (!role) return 'AGENT';

    // Uniformly handle separators (spaces, dashes, multiple underscores) by converting them to single underscore
    const normalized = role.replace(/[- ]+/g, '_').replace(/_+/g, '_');

    if (normalized === 'ADMIN' || normalized === 'OWNER') return 'ADMIN';
    if (normalized === 'MANAGER' || normalized === 'MANGER' || normalized === 'MANGANER') return 'MANAGER';
    if (normalized === 'CALLING_TEAM' || normalized === 'CALLINGTEAM' || normalized === 'CALLING_TREAM' || normalized === 'CALLINGTREAM' || normalized === 'CALLING_TRAM') return 'CALLING_TEAM';
    if (normalized === 'ACCOUNTS' || normalized === 'ACCOUNT' || normalized === 'ACCOUNTANT') return 'ACCOUNTS';

    if (['SALES_PERSON', 'SALES_PERSONNEL', 'SALESPERSON', 'SALESMAN', 'SALESMEN'].includes(normalized)) return 'SALES_PERSON';
    if (normalized === 'INSTALLER') return 'INSTALLER';
    if (normalized.startsWith('AGENT')) return 'AGENT';

    // Default legacy roles fall back to AGENT so the UI still works.
    return 'AGENT';
}

// Admin: create users
router.post('/admin/users', authRequired, adminOnly, async (req, res) => {
    try {
        const { name, email, password, role, agentCategory, mobile, team_id, teamId } = req.body || {};
        if (!name || !password) {
            res.status(400).json({ error: 'name and password are required' });
            return;
        }
        const normalizedEmail = email ? normalizeEmail(email) : null;
        const db = await getDb();
        await ensureUsersSchema(db);
        await ensureTeamsSchema(db);
        const passwordHash = await bcrypt.hash(String(password), 10);

        // Don't set default role - let admin assign from team management
        const normalizedRole = role ? normalizeDbRole(role) : null;
        const normalizedStatus = 'Active';

        const normalizedTeamId = team_id ?? teamId;

        const [result] = await db.execute(
            'INSERT INTO users (name, email, password, role, agent_category, mobile, status) VALUES (?, ?, ?, ?, ?, ?, ?)',
            [name, normalizedEmail, passwordHash, normalizedRole, agentCategory || null, mobile || null, normalizedStatus]
        );

        const id = result?.insertId;

        res.json({ ok: true, id });
    } catch (e) {
        res.status(500).json({ error: String(e?.message || e) });
    }
});

router.put('/admin/users/:id', authRequired, adminOnly, async (req, res) => {
    try {
        const { id } = req.params;
        const { name, email, role, agentCategory, mobile, team_id, teamId, teamIds, status, password, state, city, states, cities } = req.body || {};
        const db = await getDb();
        await ensureUsersSchema(db);
        await ensureTeamsSchema(db);

        const updates = [];
        const params = [];

        if (name !== undefined) {
            updates.push('name = ?');
            params.push(String(name));
        }
        if (email !== undefined) {
            updates.push('email = ?');
            params.push(email ? normalizeEmail(email) : null);
        }
        if (role !== undefined) {
            updates.push('role = ?');
            params.push(String(role));
        }
        if (agentCategory !== undefined) {
            updates.push('agent_category = ?');
            params.push(agentCategory ? String(agentCategory) : null);
        }
        if (mobile !== undefined) {
            updates.push('mobile = ?');
            params.push(mobile ? String(mobile) : null);
        }

        if (mobile !== undefined) {
            updates.push('mobile = ?');
            params.push(mobile ? String(mobile) : null);
        }

        if (status !== undefined) {
            updates.push('status = ?');
            params.push(String(status).toUpperCase() === 'INACTIVE' ? 'Inactive' : 'Active');
        }
        if (password) {
            const passwordHash = await bcrypt.hash(String(password), 10);
            updates.push('password = ?');
            params.push(passwordHash);
        }

        if (updates.length === 0) {
            res.status(400).json({ error: 'No fields to update' });
            return;
        }

        params.push(id);
        await db.execute(`UPDATE users SET ${updates.join(', ')} WHERE id = ?`, params);

        res.json({ ok: true });
    } catch (e) {
        res.status(500).json({ error: String(e?.message || e) });
    }
});

router.get('/admin/users', authRequired, adminOrManager, async (req, res) => {
    try {
        const db = await getDb();
        await ensureUsersSchema(db);
        await ensureTeamsSchema(db);
        await ensureUserAssignmentsSchema(db);
        const [rows] = await db.execute(
            `SELECT 
                u.id, u.name, u.email, u.role, u.agent_category AS agentCategory, u.mobile, u.status, u.created_at AS createdAt,
                GROUP_CONCAT(DISTINCT t.name SEPARATOR ', ') as teamName,
                GROUP_CONCAT(DISTINCT t.city SEPARATOR ', ') as city,
                GROUP_CONCAT(DISTINCT t.state SEPARATOR ', ') as state,
                GROUP_CONCAT(DISTINCT ua.team_id) AS teamIds
             FROM users u 
             LEFT JOIN user_assignments ua ON ua.user_id = u.id
             LEFT JOIN teams t ON ua.team_id = t.id
             GROUP BY u.id
             ORDER BY u.created_at DESC`
        );
        const users = (Array.isArray(rows) ? rows : []).map((u) => ({
            ...u,
            role: normalizeAppRole(u?.role),
            teamIds: String(u?.teamIds || '')
                .split(',')
                .map(s => String(s || '').trim())
                .filter(Boolean)
        }));
        res.json({ users });
    } catch (e) {
        res.status(500).json({ error: String(e?.message || e) });
    }
});

// All roles: lightweight user list for dropdowns (e.g. "Referred By")
router.get('/users/referrers', authRequired, async (req, res) => {
    try {
        const db = await getDb();
        await ensureUsersSchema(db);
        const [rows] = await db.execute(
            `SELECT id, name, role, status
             FROM users
             WHERE COALESCE(status, 'Active') <> 'Inactive'
             ORDER BY name ASC`
        );
        const users = (Array.isArray(rows) ? rows : [])
            .map((u) => ({
                id: String(u?.id || ''),
                name: String(u?.name || '').trim(),
                role: normalizeAppRole(u?.role),
                status: String(u?.status || 'Active').toUpperCase() === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE'
            }))
            .filter((u) => u.id && u.name);
        res.json({ users });
    } catch (e) {
        res.status(500).json({ error: String(e?.message || e) });
    }
});

router.patch('/admin/users/:id/disable', authRequired, adminOnly, async (req, res) => {
    try {
        const { id } = req.params;
        const db = await getDb();
        await ensureUsersSchema(db);
        await db.execute('UPDATE users SET status = \'INACTIVE\' WHERE id = ?', [id]);
        res.json({ ok: true });
    } catch (e) {
        res.status(500).json({ error: String(e?.message || e) });
    }
});

router.delete('/admin/users/:id', authRequired, adminOnly, async (req, res) => {
    try {
        const { id } = req.params;
        const db = await getDb();
        await ensureUsersSchema(db);
        await ensureTeamsSchema(db);

        await ensureUserAssignmentsSchema(db);
        await db.execute('DELETE FROM user_assignments WHERE user_id = ?', [String(id)]);
        await db.execute('DELETE FROM users WHERE id = ?', [String(id)]);

        res.json({ ok: true });
    } catch (e) {
        res.status(500).json({ error: String(e?.message || e) });
    }
});

// User Assignments
router.get('/admin/assignments', authRequired, adminOnly, async (req, res) => {
    try {
        const db = await getDb();
        await ensureUsersSchema(db);
        await ensureTeamsSchema(db);
        await ensureUserAssignmentsSchema(db);

        // Fallback: Create table directly if ensure function fails
        try {
            await db.execute(`
                CREATE TABLE IF NOT EXISTS user_assignments (
                    id INT(10) UNSIGNED AUTO_INCREMENT PRIMARY KEY,
                    user_id INT(10) UNSIGNED NOT NULL,
                    role VARCHAR(50) NOT NULL,
                    state VARCHAR(100) DEFAULT NULL,
                    city VARCHAR(100) DEFAULT NULL,
                    agent_categories JSON DEFAULT NULL,
                    team_id INT(10) UNSIGNED DEFAULT NULL,
                    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                    KEY idx_assign_user (user_id),
                    KEY idx_assign_team (team_id),
                    CONSTRAINT fk_assign_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
                    CONSTRAINT fk_assign_team FOREIGN KEY (team_id) REFERENCES teams(id) ON DELETE SET NULL
                )
            `);
        } catch (tableError) {
            console.log('Table creation error:', tableError);
        }

        const [rows] = await db.execute(`
            SELECT 
                a.id, a.user_id AS userId, a.role, a.state, a.city, a.agent_categories AS agentCategories, a.team_id AS teamId,
                u.name AS userName, u.email AS userEmail,
                t.name AS teamName
            FROM user_assignments a
            JOIN users u ON a.user_id = u.id
            LEFT JOIN teams t ON a.team_id = t.id
            ORDER BY a.created_at DESC
        `);

        const assignments = (Array.isArray(rows) ? rows : []).map(a => ({
            ...a,
            agentCategories: (() => {
                try {
                    const raw = a?.agentCategories;
                    if (!raw) return [];
                    if (Array.isArray(raw)) return raw;
                    return JSON.parse(String(raw));
                } catch {
                    return [];
                }
            })()
        }));

        res.json({ assignments });
    } catch (e) {
        res.status(500).json({ error: String(e?.message || e) });
    }
});

router.post('/admin/assignments', authRequired, adminOnly, async (req, res) => {
    try {
        const { userId, role, state, city, agentCategories, teamId } = req.body || {};
        if (!userId || !role) {
            return res.status(400).json({ error: 'userId and role are required' });
        }
        const db = await getDb();
        await ensureUsersSchema(db);
        await ensureTeamsSchema(db);
        await ensureUserAssignmentsSchema(db);

        const [result] = await db.execute(
            'INSERT INTO user_assignments (user_id, role, state, city, agent_categories, team_id) VALUES (?, ?, ?, ?, ?, ?)',
            [
                userId || null,
                role || null,
                state || null,
                city || null,
                agentCategories ? (typeof agentCategories === 'string' ? agentCategories : JSON.stringify(agentCategories)) : null,
                teamId || null
            ]
        );

        res.json({ ok: true, id: result.insertId });
    } catch (e) {
        console.error('POST /api/admin/assignments error:', e);
        res.status(500).json({ error: String(e?.message || e) });
    }
});

router.delete('/admin/assignments/:id', authRequired, adminOnly, async (req, res) => {
    try {
        const { id } = req.params;
        const db = await getDb();
        await ensureUserAssignmentsSchema(db);
        await db.execute('DELETE FROM user_assignments WHERE id = ?', [id]);
        res.json({ ok: true });
    } catch (e) {
        res.status(500).json({ error: String(e?.message || e) });
    }
});

export default router;
