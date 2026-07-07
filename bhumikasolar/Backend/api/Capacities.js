import express from 'express';
import { ensureCapacitiesSchema, getDb } from '../db.js';
import { adminOnly, authRequired } from './Auth.js';

const router = express.Router();

router.get('/capacities', authRequired, async (req, res) => {
    try {
        const db = await getDb();
        await ensureCapacitiesSchema(db);
        const [rows] = await db.execute('SELECT * FROM capacity ORDER BY capacity ASC');
        res.json({ capacities: rows });
    } catch (e) {
        res.status(500).json({ error: String(e?.message || e) });
    }
});

router.post('/admin/capacities', authRequired, adminOnly, async (req, res) => {
    try {
        const capacityRaw = req.body?.capacity;
        const capacity = Number(capacityRaw);
        if (!Number.isFinite(capacity) || capacity <= 0) {
            res.status(400).json({ error: 'Invalid capacity' });
            return;
        }

        const priceRaw = req.body?.price;
        const price = priceRaw === '' || priceRaw == null ? null : Number(priceRaw);
        if (price == null || Number.isNaN(price) || price < 0) {
            res.status(400).json({ error: 'Invalid price' });
            return;
        }

        const endCapacityRaw = req.body?.end_capacity ?? req.body?.endCapacity;
        const endCapacity = endCapacityRaw === '' || endCapacityRaw == null ? null : Number(endCapacityRaw);
        if (endCapacity != null && (Number.isNaN(endCapacity) || endCapacity < 0)) {
            res.status(400).json({ error: 'Invalid end_capacity' });
            return;
        }

        const perKwRaw = req.body?.per_kw_price ?? req.body?.perKwPrice;
        const perKwPrice = perKwRaw === '' || perKwRaw == null ? null : Number(perKwRaw);
        if (perKwPrice != null && (Number.isNaN(perKwPrice) || perKwPrice < 0)) {
            res.status(400).json({ error: 'Invalid per_kw_price' });
            return;
        }

        const lumpsumRaw = req.body?.lumpsum_discount ?? req.body?.lumpsumDiscount;
        const lumpsumDiscount = lumpsumRaw === '' || lumpsumRaw == null ? null : Number(lumpsumRaw);
        if (lumpsumDiscount != null && (Number.isNaN(lumpsumDiscount) || lumpsumDiscount < 0)) {
            res.status(400).json({ error: 'Invalid lumpsum_discount' });
            return;
        }

        const ruleType = String(req.body?.rule_type ?? req.body?.ruleType ?? 'additional_security').trim() || 'additional_security';
        const isActiveRaw = req.body?.is_active ?? req.body?.isActive;
        const isActive = isActiveRaw == null || isActiveRaw === '' ? 1 : (Number(isActiveRaw) ? 1 : 0);

        const db = await getDb();
        await ensureCapacitiesSchema(db);
        const [result] = await db.execute(
            'INSERT INTO capacity (capacity, end_capacity, price, per_kw_price, lumpsum_discount, rule_type, is_active) VALUES (?, ?, ?, ?, ?, ?, ?)',
            [capacity, endCapacity, price, perKwPrice, lumpsumDiscount, ruleType, isActive]
        );
        const insertedId = (result && typeof result.insertId !== 'undefined') ? result.insertId : null;
        const [rows] = insertedId
            ? await db.execute('SELECT * FROM capacity WHERE id = ? LIMIT 1', [insertedId])
            : await db.execute('SELECT * FROM capacity ORDER BY id DESC LIMIT 1');
        const created = Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
        res.json({ ok: true, created });
    } catch (e) {
        res.status(500).json({ error: String(e?.message || e) });
    }
});

router.get('/capacities/calculate', authRequired, async (req, res) => {
    try {
        const kwRaw = req.query?.kw;
        const kw = Number(kwRaw);
        if (!Number.isFinite(kw) || kw <= 0) {
            res.status(400).json({ error: 'Invalid kw' });
            return;
        }

        const ruleType = String(req.query?.ruleType || 'additional_security').trim() || 'additional_security';

        const db = await getDb();
        await ensureCapacitiesSchema(db);

        const [inRangeRows] = await db.execute(
            `SELECT *
             FROM capacity
             WHERE is_active = 1
               AND rule_type = ?
               AND capacity <= ?
               AND (end_capacity IS NULL OR end_capacity >= ?)
             ORDER BY capacity DESC
             LIMIT 1`,
            [ruleType, kw, kw]
        );

        let rule = Array.isArray(inRangeRows) && inRangeRows.length > 0 ? inRangeRows[0] : null;
        if (!rule) {
            const [fallbackRows] = await db.execute(
                `SELECT *
                 FROM capacity
                 WHERE is_active = 1
                   AND rule_type = ?
                   AND capacity <= ?
                 ORDER BY capacity DESC
                 LIMIT 1`,
                [ruleType, kw]
            );
            rule = Array.isArray(fallbackRows) && fallbackRows.length > 0 ? fallbackRows[0] : null;
        }
        if (!rule) {
            res.json({ ok: true, kw, ruleType, additionalSecurity: 0, lumpsumDiscount: 0, rule: null });
            return;
        }

        const baseKw = Number(rule.capacity);
        const basePrice = Number(rule.price) || 0;
        const perKw = rule.per_kw_price == null ? 0 : (Number(rule.per_kw_price) || 0);
        const endKw = rule.end_capacity == null ? null : Number(rule.end_capacity);

        const kwForCalc = endKw != null && Number.isFinite(endKw) ? Math.min(kw, endKw) : kw;
        const delta = Math.max(0, kwForCalc - baseKw);

        const additionalSecurity = basePrice + (delta * perKw);

        const lumpsumDiscountRaw = rule.lumpsum_discount == null ? 0 : (Number(rule.lumpsum_discount) || 0);
        const lumpsumDiscount = endKw != null && kw > endKw ? 0 : lumpsumDiscountRaw;

        res.json({
            ok: true,
            kw,
            ruleType,
            additionalSecurity,
            lumpsumDiscount,
            rule
        });
    } catch (e) {
        res.status(500).json({ error: String(e?.message || e) });
    }
});

router.put('/admin/capacities/:id', authRequired, adminOnly, async (req, res) => {
    try {
        const id = String(req.params.id || '').trim();
        if (!id) {
            res.status(400).json({ error: 'Missing id' });
            return;
        }

        const priceRaw = req.body?.price;
        const price = priceRaw === '' || priceRaw == null ? null : Number(priceRaw);
        if (price == null || Number.isNaN(price) || price < 0) {
            res.status(400).json({ error: 'Invalid price' });
            return;
        }

        const endCapacityRaw = req.body?.end_capacity ?? req.body?.endCapacity;
        const endCapacity = endCapacityRaw === '' || endCapacityRaw == null ? null : Number(endCapacityRaw);
        if (endCapacity != null && (Number.isNaN(endCapacity) || endCapacity < 0)) {
            res.status(400).json({ error: 'Invalid end_capacity' });
            return;
        }

        const perKwRaw = req.body?.per_kw_price ?? req.body?.perKwPrice;
        const perKwPrice = perKwRaw === '' || perKwRaw == null ? null : Number(perKwRaw);
        if (perKwPrice != null && (Number.isNaN(perKwPrice) || perKwPrice < 0)) {
            res.status(400).json({ error: 'Invalid per_kw_price' });
            return;
        }

        const lumpsumRaw = req.body?.lumpsum_discount ?? req.body?.lumpsumDiscount;
        const lumpsumDiscount = lumpsumRaw === '' || lumpsumRaw == null ? null : Number(lumpsumRaw);
        if (lumpsumDiscount != null && (Number.isNaN(lumpsumDiscount) || lumpsumDiscount < 0)) {
            res.status(400).json({ error: 'Invalid lumpsum_discount' });
            return;
        }

        const ruleType = String(req.body?.rule_type ?? req.body?.ruleType ?? 'additional_security').trim() || 'additional_security';
        const isActiveRaw = req.body?.is_active ?? req.body?.isActive;
        const isActive = isActiveRaw == null || isActiveRaw === '' ? 1 : (Number(isActiveRaw) ? 1 : 0);

        const db = await getDb();
        await ensureCapacitiesSchema(db);
        await db.execute(
            'UPDATE capacity SET price = ?, end_capacity = ?, per_kw_price = ?, lumpsum_discount = ?, rule_type = ?, is_active = ? WHERE id = ? LIMIT 1',
            [price, endCapacity, perKwPrice, lumpsumDiscount, ruleType, isActive, id]
        );
        const [rows] = await db.execute('SELECT * FROM capacity WHERE id = ? LIMIT 1', [id]);
        const updated = Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
        res.json({ ok: true, updated });
    } catch (e) {
        res.status(500).json({ error: String(e?.message || e) });
    }
});

router.delete('/admin/capacities/:id', authRequired, adminOnly, async (req, res) => {
    try {
        const id = String(req.params.id || '').trim();
        if (!id) {
            res.status(400).json({ error: 'Missing id' });
            return;
        }

        const db = await getDb();
        await ensureCapacitiesSchema(db);
        await db.execute('DELETE FROM capacity WHERE id = ? LIMIT 1', [id]);
        res.json({ ok: true });
    } catch (e) {
        res.status(500).json({ error: String(e?.message || e) });
    }
});

export default router;
