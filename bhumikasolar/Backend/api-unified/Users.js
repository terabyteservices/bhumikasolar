import express from 'express';
import { getUnifiedDb } from '../unified-db.js';
import { authRequired } from './Auth.js';

const router = express.Router();

// Get all users
router.get('/', authRequired, async (req, res) => {
    try {
        const db = await getUnifiedDb();
        const { role, status, team_id } = req.query;
        
        let query = `
            SELECT u.*, 
                   t.name as team_name, t.city as team_city, t.state as team_state
            FROM users u
            LEFT JOIN teams t ON u.team_id = t.id
            WHERE 1=1
        `;
        const params = [];
        
        if (role) {
            query += ' AND u.role = ?';
            params.push(role);
        }
        if (status) {
            query += ' AND u.status = ?';
            params.push(status);
        }
        if (team_id) {
            query += ' AND u.team_id = ?';
            params.push(team_id);
        }
        
        query += ' ORDER BY u.created_at DESC';
        
        const [users] = await db.execute(query, params);
        res.json({ users });
    } catch (e) {
        res.status(500).json({ error: String(e?.message || e) });
    }
});

// Get user by ID
router.get('/:id', authRequired, async (req, res) => {
    try {
        const db = await getUnifiedDb();
        const { id } = req.params;
        
        const [users] = await db.execute(`
            SELECT u.*, 
                   t.name as team_name, t.city as team_city, t.state as team_state
            FROM users u
            LEFT JOIN teams t ON u.team_id = t.id
            WHERE u.id = ?
        `, [id]);
        
        if (users.length === 0) {
            res.status(404).json({ error: 'User not found' });
            return;
        }
        
        res.json({ user: users[0] });
    } catch (e) {
        res.status(500).json({ error: String(e?.message || e) });
    }
});

// Create new user
router.post('/', authRequired, async (req, res) => {
    try {
        const db = await getUnifiedDb();
        const { name, email, password_hash, role, agent_category, mobile, team_id, status = 'ACTIVE' } = req.body;
        
        if (!name || !email || !password_hash || !role) {
            res.status(400).json({ error: 'Name, email, password_hash, and role are required' });
            return;
        }
        
        // Generate UUID
        const [idRows] = await db.query('SELECT UUID() as id');
        const id = idRows?.[0]?.[0]?.id;
        
        await db.execute(`
            INSERT INTO users (id, name, email, password_hash, role, agent_category, mobile, team_id, status)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        `, [id, name, email, password_hash, role, agent_category, mobile, team_id, status]);
        
        res.status(201).json({ message: 'User created successfully', userId: id });
    } catch (e) {
        if (e.code === 'ER_DUP_ENTRY') {
            res.status(400).json({ error: 'Email already exists' });
        } else {
            res.status(500).json({ error: String(e?.message || e) });
        }
    }
});

// Update user
router.put('/:id', authRequired, async (req, res) => {
    try {
        const db = await getUnifiedDb();
        const { id } = req.params;
        const { name, email, role, agent_category, mobile, team_id, status } = req.body;
        
        const [result] = await db.execute(`
            UPDATE users 
            SET name = ?, email = ?, role = ?, agent_category = ?, mobile = ?, team_id = ?, status = ?, updated_at = CURRENT_TIMESTAMP
            WHERE id = ?
        `, [name, email, role, agent_category, mobile, team_id, status, id]);
        
        if (result.affectedRows === 0) {
            res.status(404).json({ error: 'User not found' });
            return;
        }
        
        res.json({ message: 'User updated successfully' });
    } catch (e) {
        if (e.code === 'ER_DUP_ENTRY') {
            res.status(400).json({ error: 'Email already exists' });
        } else {
            res.status(500).json({ error: String(e?.message || e) });
        }
    }
});

// Delete user
router.delete('/:id', authRequired, async (req, res) => {
    try {
        const db = await getUnifiedDb();
        const { id } = req.params;
        
        const [result] = await db.execute('DELETE FROM users WHERE id = ?', [id]);
        
        if (result.affectedRows === 0) {
            res.status(404).json({ error: 'User not found' });
            return;
        }
        
        res.json({ message: 'User deleted successfully' });
    } catch (e) {
        res.status(500).json({ error: String(e?.message || e) });
    }
});

// Get user statistics
router.get('/stats/summary', authRequired, async (req, res) => {
    try {
        const db = await getUnifiedDb();
        
        const [totalUsers] = await db.execute('SELECT COUNT(*) as count FROM users');
        const [activeUsers] = await db.execute('SELECT COUNT(*) as count FROM users WHERE status = "ACTIVE"');
        const [roleStats] = await db.execute('SELECT role, COUNT(*) as count FROM users GROUP BY role');
        
        res.json({
            total: totalUsers[0].count,
            active: activeUsers[0].count,
            inactive: totalUsers[0].count - activeUsers[0].count,
            byRole: roleStats
        });
    } catch (e) {
        res.status(500).json({ error: String(e?.message || e) });
    }
});

export default router;
