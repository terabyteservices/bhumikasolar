import express from 'express';
import { getUnifiedDb } from '../unified-db.js';
import { authRequired } from './Auth.js';

const router = express.Router();

// Get all leads
router.get('/', authRequired, async (req, res) => {
    try {
        const db = await getUnifiedDb();
        const { status, city, state, team_id, source } = req.query;
        
        let query = `
            SELECT l.*, 
                   t.name as team_name
            FROM leads l
            LEFT JOIN teams t ON l.team_id = t.id
            WHERE 1=1
        `;
        const params = [];
        
        if (status) {
            query += ' AND l.status = ?';
            params.push(status);
        }
        if (city) {
            query += ' AND l.city = ?';
            params.push(city);
        }
        if (state) {
            query += ' AND l.state = ?';
            params.push(state);
        }
        if (team_id) {
            query += ' AND l.team_id = ?';
            params.push(team_id);
        }
        if (source) {
            query += ' AND l.source = ?';
            params.push(source);
        }
        
        query += ' ORDER BY l.created_at DESC';
        
        const [leads] = await db.execute(query, params);
        res.json({ leads });
    } catch (e) {
        res.status(500).json({ error: String(e?.message || e) });
    }
});

// Get lead by ID
router.get('/:id', authRequired, async (req, res) => {
    try {
        const db = await getUnifiedDb();
        const { id } = req.params;
        
        const [leads] = await db.execute(`
            SELECT l.*, 
                   t.name as team_name
            FROM leads l
            LEFT JOIN teams t ON l.team_id = t.id
            WHERE l.id = ?
        `, [id]);
        
        if (leads.length === 0) {
            res.status(404).json({ error: 'Lead not found' });
            return;
        }
        
        res.json({ lead: leads[0] });
    } catch (e) {
        res.status(500).json({ error: String(e?.message || e) });
    }
});

// Create new lead
router.post('/', authRequired, async (req, res) => {
    try {
        const db = await getUnifiedDb();
        const {
            name, phone, city, state, team_id, source, notes,
            next_follow_up_at
        } = req.body;
        
        if (!name || !phone) {
            res.status(400).json({ error: 'Name and phone are required' });
            return;
        }
        
        // Generate UUID and lead code
        const [idRows] = await db.query('SELECT UUID() as id');
        const id = idRows?.[0]?.[0]?.id;
        const lead_code = `L-${Date.now()}`;
        
        await db.execute(`
            INSERT INTO leads (
                id, lead_code, name, phone, city, state, team_id, source, 
                notes, next_follow_up_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `, [
            id, lead_code, name, phone, city, state, team_id, source,
            notes, next_follow_up_at
        ]);
        
        res.status(201).json({ message: 'Lead created successfully', leadId: id, leadCode: lead_code });
    } catch (e) {
        if (e.code === 'ER_DUP_ENTRY') {
            res.status(400).json({ error: 'Lead code already exists' });
        } else {
            res.status(500).json({ error: String(e?.message || e) });
        }
    }
});

// Update lead
router.put('/:id', authRequired, async (req, res) => {
    try {
        const db = await getUnifiedDb();
        const { id } = req.params;
        const {
            name, phone, city, state, team_id, source, status, notes,
            next_follow_up_at
        } = req.body;
        
        const [result] = await db.execute(`
            UPDATE leads 
            SET name = ?, phone = ?, city = ?, state = ?, team_id = ?, 
                source = ?, status = ?, notes = ?, next_follow_up_at = ?,
                updated_at = CURRENT_TIMESTAMP
            WHERE id = ?
        `, [
            name, phone, city, state, team_id, source, status, notes,
            next_follow_up_at, id
        ]);
        
        if (result.affectedRows === 0) {
            res.status(404).json({ error: 'Lead not found' });
            return;
        }
        
        res.json({ message: 'Lead updated successfully' });
    } catch (e) {
        res.status(500).json({ error: String(e?.message || e) });
    }
});

// Delete lead
router.delete('/:id', authRequired, async (req, res) => {
    try {
        const db = await getUnifiedDb();
        const { id } = req.params;
        
        const [result] = await db.execute('DELETE FROM leads WHERE id = ?', [id]);
        
        if (result.affectedRows === 0) {
            res.status(404).json({ error: 'Lead not found' });
            return;
        }
        
        res.json({ message: 'Lead deleted successfully' });
    } catch (e) {
        res.status(500).json({ error: String(e?.message || e) });
    }
});

// Convert lead to project
router.post('/:id/convert', authRequired, async (req, res) => {
    try {
        const db = await getUnifiedDb();
        const { id } = req.params;
        const { workflow_type, system_type, assigned_team_id } = req.body;
        
        if (!workflow_type) {
            res.status(400).json({ error: 'Workflow type is required' });
            return;
        }
        
        // Get lead details
        const [leads] = await db.execute('SELECT * FROM leads WHERE id = ?', [id]);
        
        if (leads.length === 0) {
            res.status(404).json({ error: 'Lead not found' });
            return;
        }
        
        const lead = leads[0];
        
        // Generate project ID and code
        const [projectIdRows] = await db.query('SELECT UUID() as id');
        const projectId = projectIdRows?.[0]?.[0]?.id;
        const project_code = `PRJ-${Date.now()}`;
        
        // Create project from lead
        await db.execute(`
            INSERT INTO projects (
                id, project_code, customer_name, phone, city, state, 
                workflow_type, system_type, assigned_team_id, status
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `, [
            projectId, project_code, lead.name, lead.phone, lead.city, lead.state,
            workflow_type, system_type, assigned_team_id, 'PENDING'
        ]);
        
        // Update lead status to QUALIFIED
        await db.execute(
            'UPDATE leads SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
            ['QUALIFIED', id]
        );
        
        res.status(201).json({
            message: 'Lead converted to project successfully',
            projectId: projectId,
            projectCode: project_code
        });
    } catch (e) {
        res.status(500).json({ error: String(e?.message || e) });
    }
});

// Get lead statistics
router.get('/stats/summary', authRequired, async (req, res) => {
    try {
        const db = await getUnifiedDb();
        
        const [totalLeads] = await db.execute('SELECT COUNT(*) as count FROM leads');
        const [statusStats] = await db.execute('SELECT status, COUNT(*) as count FROM leads GROUP BY status');
        const [sourceStats] = await db.execute('SELECT source, COUNT(*) as count FROM leads WHERE source IS NOT NULL GROUP BY source');
        
        res.json({
            total: totalLeads[0].count,
            byStatus: statusStats,
            bySource: sourceStats
        });
    } catch (e) {
        res.status(500).json({ error: String(e?.message || e) });
    }
});

export default router;
