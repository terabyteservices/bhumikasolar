import express from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { getDb, ensureUserAssignmentsSchema, ensureUsersSchema, requireEnvOptional } from '../db.js';

const router = express.Router();

function getJwtSecret() {
    return requireEnvOptional('JWT_SECRET', 'dev_secret_change_me');
}

function normalizeEmail(email) {
    return String(email || '').trim().toLowerCase();
}

function normalizeMobile(mobile) {
    return String(mobile || '').trim();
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

function normalizeAgentStation(value) {
    const raw = String(value || '').trim();
    if (!raw) return '';
    const m = raw.match(/agent\s*[-_ ]\s*(\d)\s*$/i);
    if (!m) return '';
    return `Agent-${m[1]}`;
}

// Middleware
export function authRequired(req, res, next) {
    const header = String(req.headers.authorization || '');
    const token = header.startsWith('Bearer ') ? header.slice(7) : '';
    if (!token) {
        res.status(401).json({ error: 'Missing Authorization Bearer token' });
        return;
    }
    try {
        req.user = jwt.verify(token, getJwtSecret());
        next();
    } catch (e) {
        res.status(401).json({ error: 'Invalid token' });
    }
}

export function adminOnly(req, res, next) {
    const role = String(req.user?.role || '').toUpperCase();
    if (role !== 'ADMIN' && role !== 'OWNER') {
        res.status(403).json({ error: 'Admin only' });
        return;
    }
    next();
}

export function adminOrManager(req, res, next) {
    const role = String(req.user?.role || '').toUpperCase();
    if (role !== 'ADMIN' && role !== 'OWNER' && role !== 'MANAGER') {
        res.status(403).json({ error: 'Admin or Manager only' });
        return;
    }
    next();
}

export function callingOrAdminOrManager(req, res, next) {
    const role = String(req.user?.role || '').toUpperCase();
    if (role !== 'CALLING_TEAM' && role !== 'ADMIN' && role !== 'OWNER' && role !== 'MANAGER') {
        res.status(403).json({ error: 'Calling Team, Admin or Manager only' });
        return;
    }
    next();
}

// Routes
router.post('/login', async (req, res) => {
    try {
        console.log('[LOGIN DEBUG] Request body:', req.body);
        console.log('[LOGIN DEBUG] Content-Type:', req.headers['content-type']);

        const { mobile, password } = req.body || {};
        if (!mobile || !password) {
            console.log('[LOGIN DEBUG] Missing credentials - mobile:', mobile, 'password:', password ? 'provided' : 'missing');
            res.status(400).json({ error: 'mobile and password are required' });
            return;
        }
        const normalizedMobile = normalizeMobile(mobile);
        console.log('[LOGIN DEBUG] Normalized mobile:', normalizedMobile);

        const db = await getDb();
        console.log('[LOGIN DEBUG] Database connection established');

        await ensureUsersSchema(db);
        await ensureUserAssignmentsSchema(db);
        console.log('[LOGIN DEBUG] Users schema ensured');

        const [rows] = await db.execute(
            'SELECT id, name, email, mobile, password, role, agent_category, status FROM users WHERE mobile = ?',
            [normalizedMobile]
        );
        console.log('[LOGIN DEBUG] User query result:', rows.length, 'rows found');

        const requestedRoleRaw = req.body?.role || null;
        const requestedAgentStation = normalizeAgentStation(requestedRoleRaw);
        const requestedRole = requestedAgentStation ? null : (requestedRoleRaw ? normalizeAppRole(requestedRoleRaw) : null);
        const platform = req.body?.platform || req.headers['x-platform'];

        console.log('[LOGIN DEBUG] Requested role:', requestedRole);
        console.log('[LOGIN DEBUG] Requested agent station:', requestedAgentStation);
        console.log('[LOGIN DEBUG] Platform:', platform);

        const candidates = Array.isArray(rows) ? rows : [];
        if (candidates.length === 0) {
            console.log('[LOGIN DEBUG] User not found');
            res.status(401).json({ error: 'User not found' });
            return;
        }

        // 1) Filter ACTIVE and password-matching users.
        const passwordOkUsers = [];
        for (const u of candidates) {
            if (String(u?.status || '').toUpperCase() !== 'ACTIVE') continue;
            const ok = await bcrypt.compare(String(password), String(u.password || ''));
            if (ok) passwordOkUsers.push(u);
        }

        if (passwordOkUsers.length === 0) {
            // Distinguish inactive vs bad password isn't worth leaking extra info.
            console.log('[LOGIN DEBUG] No active user matched password');
            res.status(401).json({ error: 'Incorrect mobile or password' });
            return;
        }

        // 2) If an Agent station was selected (Agent-1..Agent-6), require an assignment containing that station.
        let selectedUser = null;
        let selectedUserAssignments = [];
        if (requestedAgentStation) {
            for (const u of passwordOkUsers) {
                const [assignmentRows] = await db.execute(
                    `SELECT a.role, a.state, a.city, a.agent_categories, a.team_id, t.name AS teamName 
                     FROM user_assignments a 
                     LEFT JOIN teams t ON a.team_id = t.id 
                     WHERE a.user_id = ? AND a.team_id IS NOT NULL`,
                    [u.id]
                );

                const assignments = Array.isArray(assignmentRows) ? assignmentRows.map(a => ({
                    role: normalizeAppRole(a.role),
                    state: a.state,
                    city: a.city,
                    teamId: a.team_id,
                    teamName: a.teamName,
                    agentCategories: (() => {
                        try {
                            return a.agent_categories ? JSON.parse(a.agent_categories) : [];
                        } catch { return []; }
                    })()
                })) : [];

                const hasStation = assignments.some(a => (a.agentCategories || []).some(cat => normalizeAgentStation(cat) === requestedAgentStation));
                if (hasStation) {
                    selectedUser = u;
                    selectedUserAssignments = assignments;
                    break;
                }
            }

            if (!selectedUser) {
                res.status(403).json({ error: `Access denied: You are not assigned to ${requestedAgentStation}.` });
                return;
            }
        } else {
            // No station selected: preserve old behavior, but avoid ambiguous mobile.
            if (passwordOkUsers.length > 1) {
                res.status(409).json({
                    error: 'Multiple active users found for this mobile number. Please select a role/station and login again.'
                });
                return;
            }
            selectedUser = passwordOkUsers[0];

            const [assignmentRows] = await db.execute(
                `SELECT a.role, a.state, a.city, a.agent_categories, a.team_id, t.name AS teamName 
                 FROM user_assignments a 
                 LEFT JOIN teams t ON a.team_id = t.id 
                 WHERE a.user_id = ?`,
                [selectedUser.id]
            );
            selectedUserAssignments = Array.isArray(assignmentRows) ? assignmentRows.map(a => ({
                role: normalizeAppRole(a.role),
                state: a.state,
                city: a.city,
                teamId: a.team_id,
                teamName: a.teamName,
                agentCategories: (() => {
                    try {
                        return a.agent_categories ? JSON.parse(a.agent_categories) : [];
                    } catch { return []; }
                })()
            })) : [];
        }

        const user = selectedUser;
        const assignments = selectedUserAssignments;

        // Get user's main role from users table
        const userMainRole = normalizeAppRole(user.role);
        console.log('[LOGIN DEBUG] User main role:', userMainRole);

        // For admin/manager roles, always use the main role from users table
        // For other roles, use assignment role if available
        let effectiveRole = userMainRole;
        let effectiveAgentCategory = requestedAgentStation || user.agent_category || null;

        if (assignments.length > 0 && !['ADMIN', 'MANAGER', 'OWNER'].includes(userMainRole)) {
            // Use first assignment role for non-admin users
            effectiveRole = assignments[0].role;
            if (assignments[0].agentCategories && assignments[0].agentCategories.length > 0) {
                effectiveAgentCategory = assignments[0].agentCategories[0];
            }
        }

        if (requestedRole) {
            // Restriction: Some roles are App-only
            if (platform === 'web' && ['AGENT', 'SALES_PERSON', 'INSTALLER'].includes(requestedRole)) {
                return res.status(403).json({ error: `${requestedRole.replace('_', ' ')} role is only accessible via the mobile app.` });
            }

            console.log('[LOGIN DEBUG] Requested role:', requestedRole);
            console.log('[LOGIN DEBUG] User main role:', userMainRole);
            console.log('[LOGIN DEBUG] Assignments:', assignments.map(a => ({ role: a.role, normalized: normalizeAppRole(a.role) })));

            // NEW: Admin and Manager roles from users table bypass specific assignment checks
            if (userMainRole === 'ADMIN' || userMainRole === 'MANAGER') {
                console.log('[LOGIN DEBUG] Admin/Manager bypass - allowing acting as:', requestedRole);
                effectiveRole = requestedRole;
            } else if (['ADMIN', 'MANAGER', 'OWNER'].includes(requestedRole)) {
                const hasAssignment = assignments.some(a => normalizeAppRole(a.role) === requestedRole);
                if (userMainRole === requestedRole || hasAssignment) {
                    effectiveRole = requestedRole;
                    console.log('[LOGIN DEBUG] Admin/Manager role matched from main role or assignment');
                } else {
                    console.log('[LOGIN DEBUG] Admin/Manager role mismatch - userMainRole:', userMainRole, 'requestedRole:', requestedRole, 'assignments:', assignments.length);
                    return res.status(403).json({ error: `User does not have the '${requestedRole}' role assigned.` });
                }
            } else {
                // For other roles, check assignments
                const match = assignments.find(a => normalizeAppRole(a.role) === requestedRole);
                console.log('[LOGIN DEBUG] Match found in assignments:', match ? 'YES' : 'NO');

                if (match) {
                    effectiveRole = requestedRole;
                    // If it's an agent, we might want to use the categories from the assignment
                    if (match.agentCategories?.length) {
                        effectiveAgentCategory = match.agentCategories[0]; // Simplified
                    }
                } else if (normalizeAppRole(user.role) !== requestedRole) {
                    console.log('[LOGIN DEBUG] Access Denied. user.role:', user.role, 'requested:', requestedRole, 'assignments:', assignments.map(a => a.role));
                    return res.status(403).json({ error: `User does not have the '${requestedRole}' role assigned.` });
                }
            }
        }

        const token = jwt.sign(
            {
                sub: user.id,
                role: effectiveRole,
                name: user.name,
                agentCategory: effectiveAgentCategory
            },
            getJwtSecret(),
            { expiresIn: '7d' }
        );

        console.log('[LOGIN DEBUG] Login successful, returning token');
        console.log('[LOGIN DEBUG] Effective role:', effectiveRole);
        console.log('[LOGIN DEBUG] Effective agent category:', effectiveAgentCategory);

        res.json({
            token,
            user: {
                id: user.id,
                name: user.name,
                email: user.email,
                mobile: user.mobile,
                role: effectiveRole,
                agentCategory: effectiveAgentCategory,
                assignments
            }
        });
    } catch (e) {
        res.status(500).json({ error: String(e?.message || e) });
    }
});

export default router;