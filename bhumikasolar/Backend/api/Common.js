import express from 'express';
import { getDb, ensureMaterialsSchema } from '../db.js';
import { authRequired, adminOnly } from './Auth.js';

const router = express.Router();

// --------------------------
// Plant Types Master (for app compatibility)
// --------------------------
router.get('/categories', authRequired, async (req, res) => {
    try {
        res.removeHeader('Last-Modified');
        res.setHeader('ETag', `noetag-${Date.now()}`);
        const db = await getDb();
        await ensureMaterialsSchema(db);

        // Only return main plant type categories
        const allowedCategories = [
            'On-Grid',
            'Off-Grid',
            'Hybrid',
            'Atta Chakki',
            'Aata Chakki',
            'AttaChakki',
            'Water Heater',
            'Street Light'
        ];

        // Get unique categories from materials table, filtered to allowed types
        const [rows] = await db.execute(`
            SELECT DISTINCT category 
            FROM materials 
            WHERE category IS NOT NULL 
            AND category != ''
            AND (
                category LIKE '%On-Grid%' OR
                category LIKE '%Off-Grid%' OR
                category LIKE '%Hybrid%' OR
                category LIKE '%Atta%' OR
                category LIKE '%Aata%' OR
                category LIKE '%Chakki%'
            )
            ORDER BY category ASC
        `);

        // Normalize and return clean category names
        const normalizedCategories = rows.map(row => {
            let cat = String(row.category);
            // Clean up prefixes
            cat = cat.replace(/^(Hybrid-|OffGrid-|AttaChakki-|AataChakki-|AtaChakki-|ATA CHAKKI-|ATTA CHAKKI-)/i, '');
            // Map variations to standard names
            if (
                cat.toLowerCase().includes('chakki') &&
                (cat.toLowerCase().includes('atta') || cat.toLowerCase().includes('aata') || cat.toLowerCase().includes('ata'))
            ) {
                return 'Atta Chakki';
            }
            if (cat.toLowerCase().includes('off')) {
                return 'Off-Grid';
            }
            if (cat.toLowerCase().includes('hybrid')) {
                return 'Hybrid';
            }
            if (cat.toLowerCase().includes('on')) {
                return 'On-Grid';
            }
            if (cat.toLowerCase().includes('water') || cat.toLowerCase().includes('heater')) {
                return 'Water Heater';
            }
            if (cat.toLowerCase().includes('street') || cat.toLowerCase().includes('light')) {
                return 'Street Light';
            }
            return cat;
        });

        // Current dynamic categories from materials table
        const dynamicCats = [...new Set(normalizedCategories)];

        // Final list: Ensure all 6 standard ones are present
        const categories = [...dynamicCats];

        const standardDynamic = ['On-Grid', 'Off-Grid', 'Hybrid', 'Atta Chakki'];
        standardDynamic.forEach(cat => {
            if (!categories.includes(cat)) categories.push(cat);
        });

        if (!categories.includes('Water Heater')) categories.push('Water Heater');
        if (!categories.includes('Street Light')) categories.push('Street Light');

        res.json({ categories });
    } catch (e) {
        res.status(500).json({ error: String(e?.message || e) });
    }
});

// --------------------------
// Plant Types Master (legacy)
// --------------------------
router.get('/plant-types', authRequired, async (req, res) => {
    try {
        res.removeHeader('Last-Modified');
        res.setHeader('ETag', `noetag-${Date.now()}`);
        const db = await getDb();
        await ensureMaterialsSchema(db);

        // Get unique categories from materials table
        const [rows] = await db.execute(`
            SELECT DISTINCT category 
            FROM materials 
            WHERE category IS NOT NULL AND category != ''
            ORDER BY category ASC
        `);

        // Normalization map to convert database categories to standard system types
        const normalize = (cat) => {
            const raw = String(cat || '').trim();
            const upper = raw.toUpperCase().replace(/[-\s]+/g, '_');

            // Map common names to standard codes
            if (upper === 'ON_GRID' || upper === 'ONGRID') return { code: 'ON_GRID', name: 'On-Grid' };
            if (upper === 'OFF_GRID' || upper === 'OFFGRID') return { code: 'OFF_GRID', name: 'Off-Grid' };
            if (upper.includes('HYBRID')) return { code: 'HYBRID', name: 'Hybrid' };
            if (upper.includes('ATTA') || upper.includes('CHAKKI')) return { code: 'ATTA_CHAKKI', name: 'Atta Chakki' };
            if (upper.includes('STREET') || upper.includes('LIGHT')) return { code: 'STREET_LIGHT', name: 'Street Light' };
            if (upper.includes('WATER') || upper.includes('HEATER')) return { code: 'WATER_HEATER', name: 'Water Heater' };

            return { code: upper, name: raw };
        };

        const standardCodes = ['ON_GRID', 'OFF_GRID', 'HYBRID', 'ATTA_CHAKKI', 'WATER_HEATER', 'STREET_LIGHT'];
        const seenCodes = new Set();
        const plantTypes = [];

        // Distill from materials
        rows.forEach(row => {
            const normalized = normalize(row.category);
            if (!seenCodes.has(normalized.code)) {
                seenCodes.add(normalized.code);
                plantTypes.push({
                    id: normalized.code,
                    code: normalized.code,
                    name: normalized.name,
                    isActive: true
                });
            }
        });

        // Ensure standard types exist
        const standardDefaults = [
            { code: 'ON_GRID', name: 'On-Grid' },
            { code: 'OFF_GRID', name: 'Off-Grid' },
            { code: 'HYBRID', name: 'Hybrid' },
            { code: 'ATTA_CHAKKI', name: 'Atta Chakki' },
            { code: 'WATER_HEATER', name: 'Water Heater' },
            { code: 'STREET_LIGHT', name: 'Street Light' }
        ];

        standardDefaults.forEach(def => {
            if (!seenCodes.has(def.code)) {
                seenCodes.add(def.code);
                plantTypes.push({
                    id: def.code,
                    code: def.code,
                    name: def.name,
                    isActive: true
                });
            }
        });

        res.json({ plantTypes });
    } catch (e) {
        res.status(500).json({ error: String(e?.message || e) });
    }
});

router.post('/admin/plant-types', authRequired, adminOnly, async (req, res) => {
    try {
        const { code, name } = req.body || {};
        if (!code || !name) {
            res.status(400).json({ error: 'code and name are required' });
            return;
        }
        // Plant types table is not in the new schema
        res.status(501).json({ error: 'Plant types management is not available in the current schema' });
    } catch (e) {
        res.status(500).json({ error: String(e?.message || e) });
    }
});

router.put('/admin/plant-types/:id', authRequired, adminOnly, async (req, res) => {
    try {
        const { id } = req.params;
        const { code, name, isActive } = req.body || {};
        // Plant types table is not in the new schema
        res.status(501).json({ error: 'Plant types management is not available in the current schema' });
    } catch (e) {
        res.status(500).json({ error: String(e?.message || e) });
    }
});

export default router;
