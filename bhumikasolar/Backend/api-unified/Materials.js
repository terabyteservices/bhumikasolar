import express from 'express';
import { getUnifiedDb } from '../unified-db.js';
import { authRequired } from './Auth.js';

const router = express.Router();

// Get all materials with options
router.get('/', authRequired, async (req, res) => {
    try {
        const db = await getUnifiedDb();
        const { category, is_active } = req.query;
        
        let materialQuery = 'SELECT * FROM materials WHERE 1=1';
        const materialParams = [];
        
        if (category) {
            materialQuery += ' AND category = ?';
            materialParams.push(category);
        }
        if (is_active !== undefined) {
            materialQuery += ' AND is_active = ?';
            materialParams.push(is_active === 'true' ? 1 : 0);
        }
        
        materialQuery += ' ORDER BY category, name';
        
        const [materials] = await db.execute(materialQuery, materialParams);
        
        // Get options for each material
        for (const material of materials) {
            const [options] = await db.execute(
                'SELECT * FROM material_options WHERE material_id = ? AND is_active = 1 ORDER BY name',
                [material.id]
            );
            material.options = options;
        }
        
        res.json({ materials });
    } catch (e) {
        res.status(500).json({ error: String(e?.message || e) });
    }
});

// Get material by ID
router.get('/:id', authRequired, async (req, res) => {
    try {
        const db = await getUnifiedDb();
        const { id } = req.params;
        
        const [materials] = await db.execute('SELECT * FROM materials WHERE id = ?', [id]);
        
        if (materials.length === 0) {
            res.status(404).json({ error: 'Material not found' });
            return;
        }
        
        // Get options for this material
        const [options] = await db.execute(
            'SELECT * FROM material_options WHERE material_id = ? ORDER BY name',
            [id]
        );
        
        const material = materials[0];
        material.options = options;
        
        res.json({ material });
    } catch (e) {
        res.status(500).json({ error: String(e?.message || e) });
    }
});

// Create new material
router.post('/', authRequired, async (req, res) => {
    try {
        const db = await getUnifiedDb();
        const { name, category, price, gst_percent, is_active = true } = req.body;
        
        if (!name || !category) {
            res.status(400).json({ error: 'Name and category are required' });
            return;
        }
        
        // Generate UUID
        const [idRows] = await db.query('SELECT UUID() as id');
        const id = idRows?.[0]?.[0]?.id;
        
        await db.execute(`
            INSERT INTO materials (id, name, category, price, gst_percent, is_active)
            VALUES (?, ?, ?, ?, ?, ?)
        `, [id, name, category, price || 0, gst_percent || 0, is_active ? 1 : 0]);
        
        res.status(201).json({ message: 'Material created successfully', materialId: id });
    } catch (e) {
        res.status(500).json({ error: String(e?.message || e) });
    }
});

// Update material
router.put('/:id', authRequired, async (req, res) => {
    try {
        const db = await getUnifiedDb();
        const { id } = req.params;
        const { name, category, price, gst_percent, is_active } = req.body;
        
        const [result] = await db.execute(`
            UPDATE materials 
            SET name = ?, category = ?, price = ?, gst_percent = ?, is_active = ?, updated_at = CURRENT_TIMESTAMP
            WHERE id = ?
        `, [name, category, price || 0, gst_percent || 0, is_active ? 1 : 0, id]);
        
        if (result.affectedRows === 0) {
            res.status(404).json({ error: 'Material not found' });
            return;
        }
        
        res.json({ message: 'Material updated successfully' });
    } catch (e) {
        res.status(500).json({ error: String(e?.message || e) });
    }
});

// Delete material
router.delete('/:id', authRequired, async (req, res) => {
    try {
        const db = await getUnifiedDb();
        const { id } = req.params;
        
        const [result] = await db.execute('DELETE FROM materials WHERE id = ?', [id]);
        
        if (result.affectedRows === 0) {
            res.status(404).json({ error: 'Material not found' });
            return;
        }
        
        res.json({ message: 'Material deleted successfully' });
    } catch (e) {
        res.status(500).json({ error: String(e?.message || e) });
    }
});

// Create material option
router.post('/:materialId/options', authRequired, async (req, res) => {
    try {
        const db = await getUnifiedDb();
        const { materialId } = req.params;
        const { name, price, rate_per_watt, is_active = true } = req.body;
        
        if (!name) {
            res.status(400).json({ error: 'Option name is required' });
            return;
        }
        
        // Check if material exists
        const [materials] = await db.execute('SELECT id FROM materials WHERE id = ?', [materialId]);
        if (materials.length === 0) {
            res.status(404).json({ error: 'Material not found' });
            return;
        }
        
        // Generate UUID
        const [idRows] = await db.query('SELECT UUID() as id');
        const id = idRows?.[0]?.[0]?.id;
        
        await db.execute(`
            INSERT INTO material_options (id, material_id, name, price, rate_per_watt, is_active)
            VALUES (?, ?, ?, ?, ?, ?)
        `, [id, materialId, name, price || 0, rate_per_watt, is_active ? 1 : 0]);
        
        res.status(201).json({ message: 'Material option created successfully', optionId: id });
    } catch (e) {
        res.status(500).json({ error: String(e?.message || e) });
    }
});

// Update material option
router.put('/:materialId/options/:optionId', authRequired, async (req, res) => {
    try {
        const db = await getUnifiedDb();
        const { materialId, optionId } = req.params;
        const { name, price, rate_per_watt, is_active } = req.body;
        
        const [result] = await db.execute(`
            UPDATE material_options 
            SET name = ?, price = ?, rate_per_watt = ?, is_active = ?, updated_at = CURRENT_TIMESTAMP
            WHERE id = ? AND material_id = ?
        `, [name, price || 0, rate_per_watt, is_active ? 1 : 0, optionId, materialId]);
        
        if (result.affectedRows === 0) {
            res.status(404).json({ error: 'Material option not found' });
            return;
        }
        
        res.json({ message: 'Material option updated successfully' });
    } catch (e) {
        res.status(500).json({ error: String(e?.message || e) });
    }
});

// Delete material option
router.delete('/:materialId/options/:optionId', authRequired, async (req, res) => {
    try {
        const db = await getUnifiedDb();
        const { materialId, optionId } = req.params;
        
        const [result] = await db.execute(
            'DELETE FROM material_options WHERE id = ? AND material_id = ?',
            [optionId, materialId]
        );
        
        if (result.affectedRows === 0) {
            res.status(404).json({ error: 'Material option not found' });
            return;
        }
        
        res.json({ message: 'Material option deleted successfully' });
    } catch (e) {
        res.status(500).json({ error: String(e?.message || e) });
    }
});

// Get material categories
router.get('/categories/list', authRequired, async (req, res) => {
    try {
        const db = await getUnifiedDb();
        
        const [categories] = await db.execute(
            'SELECT DISTINCT category FROM materials WHERE is_active = 1 ORDER BY category'
        );
        
        res.json({ categories: categories.map(c => c.category) });
    } catch (e) {
        res.status(500).json({ error: String(e?.message || e) });
    }
});

// Get quotation template materials
router.get('/templates/:code', authRequired, async (req, res) => {
    try {
        const db = await getUnifiedDb();
        const { code } = req.params;
        
        // Get template
        const [templates] = await db.execute(
            'SELECT * FROM quotation_templates WHERE code = ? AND is_active = 1',
            [code]
        );
        
        if (templates.length === 0) {
            res.status(404).json({ error: 'Template not found' });
            return;
        }
        
        // Get template items with material and option details
        const [items] = await db.execute(`
            SELECT 
                qti.id,
                qti.material_id AS materialId,
                qti.option_id AS optionId,
                qti.quantity,
                qti.sort_order AS sortOrder,
                m.name AS materialName,
                m.category AS materialCategory,
                m.gst_percent AS gstPercent,
                m.price AS materialPrice,
                mo.name AS optionName,
                mo.price AS optionPrice,
                mo.rate_per_watt AS ratePerWatt
            FROM quotation_template_items qti
            JOIN materials m ON m.id = qti.material_id
            LEFT JOIN material_options mo ON mo.id = qti.option_id
            WHERE qti.template_id = ? AND qti.is_active = 1
            ORDER BY qti.sort_order ASC, qti.created_at ASC
        `, [templates[0].id]);
        
        const processedItems = items.map(item => ({
            id: item.id,
            materialId: item.materialId,
            optionId: item.optionId,
            quantity: Number(item.quantity || 0),
            sortOrder: Number(item.sortOrder || 0),
            materialName: item.materialName,
            materialCategory: item.materialCategory,
            gstPercent: Number(item.gstPercent || 0),
            rate: Number((item.optionPrice ?? item.materialPrice) || 0),
            optionName: item.optionName || null,
            ratePerWatt: item.ratePerWatt == null ? null : Number(item.ratePerWatt)
        }));
        
        res.json({
            template: templates[0],
            items: processedItems
        });
    } catch (e) {
        res.status(500).json({ error: String(e?.message || e) });
    }
});

export default router;
