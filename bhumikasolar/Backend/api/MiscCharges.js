import express from 'express';
import { getDb } from '../db.js';
import { authRequired, adminOnly } from './Auth.js';

const router = express.Router();

async function hasSystemTypeColumn(db, tableName) {
  const [rows] = await db.execute(
    `SELECT 1 AS ok
     FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME = ?
       AND LOWER(COLUMN_NAME) = 'system_type'
     LIMIT 1`,
    [tableName]
  );
  return Array.isArray(rows) && rows.length > 0;
}

async function ensureSystemTypeColumn(db, tableName) {
  if (!tableName) return;
  const [rows] = await db.execute(
    `SELECT COLUMN_NAME AS name
     FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME = ?
       AND LOWER(COLUMN_NAME) = 'system_type'
     LIMIT 1`,
    [tableName]
  );

  const exists = Array.isArray(rows) && rows.length > 0;
  const defaultValue = 'ON_GRID,OFF_GRID,HYBRID,ATTA_CHAKKI';

  if (exists) {
    try {
      await db.execute(
        `ALTER TABLE \`${String(tableName).replaceAll('`', '')}\`
         MODIFY COLUMN system_type VARCHAR(120) NOT NULL DEFAULT '${defaultValue}'
        `
      );

      await db.execute(
        `UPDATE \`${String(tableName).replaceAll('`', '')}\`
         SET system_type = '${defaultValue}'
         WHERE system_type IS NULL OR TRIM(system_type) = '' OR UPPER(TRIM(system_type)) = 'ON_GRID'`
      ).catch(() => {});
    } catch {
      // If the DB user cannot ALTER, keep API functional without system_type.
    }

    return;
  }

  try {
    await db.execute(
      `ALTER TABLE \`${String(tableName).replaceAll('`', '')}\`
       ADD COLUMN system_type VARCHAR(120) NOT NULL DEFAULT '${defaultValue}'
      `
    );
  } catch {
    // If the DB user cannot ALTER, keep API functional without system_type.
  }
}

function normalizeSystemTypeList(input) {
  const raw = String(input == null ? '' : input).trim();
  if (!raw) return null;
  const allowed = new Set(['ON_GRID', 'OFF_GRID', 'HYBRID', 'ATTA_CHAKKI']);
  const parts = raw
    .split(',')
    .map((s) => String(s || '').trim())
    .filter(Boolean)
    .map((s) => s.toUpperCase());
  if (parts.length === 0) return null;
  for (const p of parts) {
    if (!allowed.has(p)) return null;
  }
  const seen = new Set();
  const uniq = [];
  for (const p of parts) {
    if (seen.has(p)) continue;
    seen.add(p);
    uniq.push(p);
  }
  return uniq.join(',');
}

router.get('/admin/misc-charges', authRequired, async (req, res) => {
  try {
    const db = await getDb();
    const tableName = 'misc_chargers';

    await ensureSystemTypeColumn(db, tableName);

    const includeSystemType = await hasSystemTypeColumn(db, tableName);
    const cols = [
      'id',
      'min_kw',
      'max_kw',
      'price',
      'applies_to_all',
      ...(includeSystemType ? ['system_type'] : []),
      'created_at'
    ];

    const safeCols = cols.map((c) => `\`${String(c).replaceAll('`', '')}\``).join(', ');

    const [rows] = await db.execute(
      `SELECT ${safeCols}
       FROM \`${tableName}\`
       ORDER BY min_kw ASC, max_kw ASC, id ASC`
    );

    res.json({ tableName, rows: Array.isArray(rows) ? rows : [] });
  } catch (e) {
    res.status(500).json({ error: String(e?.message || e) });
  }
});

router.post('/admin/misc-charges', authRequired, adminOnly, async (req, res) => {
  try {
    const db = await getDb();
    const tableName = 'misc_chargers';

    await ensureSystemTypeColumn(db, tableName);
    const includeSystemType = await hasSystemTypeColumn(db, tableName);

    const minKwRaw = req.body?.min_kw ?? req.body?.minKw;
    const maxKwRaw = req.body?.max_kw ?? req.body?.maxKw;
    const minKw = minKwRaw === '' || minKwRaw == null ? null : Number(minKwRaw);
    const maxKw = maxKwRaw === '' || maxKwRaw == null ? null : Number(maxKwRaw);
    if (minKw == null || Number.isNaN(minKw) || minKw < 0) {
      res.status(400).json({ error: 'Invalid min_kw' });
      return;
    }
    if (maxKw == null || Number.isNaN(maxKw) || maxKw < minKw) {
      res.status(400).json({ error: 'Invalid max_kw' });
      return;
    }

    const priceRaw = req.body?.price;
    const price = priceRaw === '' || priceRaw == null ? null : Number(priceRaw);
    if (price == null || Number.isNaN(price)) {
      res.status(400).json({ error: 'Invalid price' });
      return;
    }

    const rawSystemType = req.body?.system_type ?? req.body?.systemType;
    const nextSystemType = rawSystemType == null ? null : normalizeSystemTypeList(rawSystemType);

    if (rawSystemType != null && !nextSystemType) {
      res.status(400).json({ error: 'Invalid system_type (expected comma-separated list of ON_GRID, OFF_GRID, HYBRID, ATTA_CHAKKI).' });
      return;
    }

    const cols = ['min_kw', 'max_kw', 'price', 'applies_to_all'];
    const placeholders = ['?', '?', '?', '?'];
    const params = [minKw, maxKw, price, 0];

    if (includeSystemType) {
      cols.push('system_type');
      placeholders.push('?');
      params.push(nextSystemType || 'ON_GRID,OFF_GRID,HYBRID,ATTA_CHAKKI');
    }

    const [result] = await db.execute(
      `INSERT INTO \`${tableName}\` (${cols.map(c => `\`${String(c).replaceAll('`', '')}\``).join(', ')}) VALUES (${placeholders.join(', ')})`,
      params
    );

    const insertedId = (result && typeof result.insertId !== 'undefined') ? result.insertId : null;
    const selectCols = [
      'id',
      'min_kw',
      'max_kw',
      'price',
      'applies_to_all',
      ...(includeSystemType ? ['system_type'] : []),
      'created_at'
    ];
    const safeCols = selectCols.map((c) => `\`${String(c).replaceAll('`', '')}\``).join(', ');
    const [rows] = insertedId
      ? await db.execute(`SELECT ${safeCols} FROM \`${tableName}\` WHERE id = ? LIMIT 1`, [insertedId])
      : await db.execute(`SELECT ${safeCols} FROM \`${tableName}\` ORDER BY id DESC LIMIT 1`);
    const created = Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
    res.json({ ok: true, tableName, created });
  } catch (e) {
    res.status(500).json({ error: String(e?.message || e) });
  }
});

router.put('/admin/misc-charges/:id', authRequired, adminOnly, async (req, res) => {
  try {
    const id = String(req.params.id || '').trim();
    if (!id) {
      res.status(400).json({ error: 'Missing id' });
      return;
    }

    const db = await getDb();
    const tableName = 'misc_chargers';

    await ensureSystemTypeColumn(db, tableName);

    const includeSystemType = await hasSystemTypeColumn(db, tableName);

    const priceRaw = req.body?.price;
    const price = priceRaw === '' || priceRaw == null ? null : Number(priceRaw);
    if (price == null || Number.isNaN(price)) {
      res.status(400).json({ error: 'Invalid price' });
      return;
    }

    const minKwRaw = req.body?.min_kw ?? req.body?.minKw;
    const maxKwRaw = req.body?.max_kw ?? req.body?.maxKw;
    const minKw = minKwRaw === '' || minKwRaw == null ? null : Number(minKwRaw);
    const maxKw = maxKwRaw === '' || maxKwRaw == null ? null : Number(maxKwRaw);
    if (minKw != null && (Number.isNaN(minKw) || minKw < 0)) {
      res.status(400).json({ error: 'Invalid min_kw' });
      return;
    }
    if (maxKw != null && (Number.isNaN(maxKw) || maxKw < 0 || (minKw != null && maxKw < minKw))) {
      res.status(400).json({ error: 'Invalid max_kw' });
      return;
    }

    const rawSystemType = req.body?.system_type ?? req.body?.systemType;
    const nextSystemType = rawSystemType == null ? null : normalizeSystemTypeList(rawSystemType);

    if (rawSystemType != null && !nextSystemType) {
      res.status(400).json({ error: 'Invalid system_type (expected comma-separated list of ON_GRID, OFF_GRID, HYBRID, ATTA_CHAKKI).' });
      return;
    }

    const updates = ['price = ?'];
    const params = [price];

    if (minKw != null) {
      updates.push('min_kw = ?');
      params.push(minKw);
    }
    if (maxKw != null) {
      updates.push('max_kw = ?');
      params.push(maxKw);
    }

    if (includeSystemType && nextSystemType) {
      updates.push('system_type = ?');
      params.push(nextSystemType);
    }

    params.push(id);

    await db.execute(
      `UPDATE \`${tableName}\` SET ${updates.join(', ')} WHERE id = ? LIMIT 1`,
      params
    );

    const cols = [
      'id',
      'min_kw',
      'max_kw',
      'price',
      'applies_to_all',
      ...(includeSystemType ? ['system_type'] : []),
      'created_at'
    ];

    const safeCols = cols.map((c) => `\`${String(c).replaceAll('`', '')}\``).join(', ');

    const [rows] = await db.execute(
      `SELECT ${safeCols}
       FROM \`${tableName}\`
       WHERE id = ?
       LIMIT 1`,
      [id]
    );

    const updated = Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
    res.json({ ok: true, tableName, updated });
  } catch (e) {
    res.status(500).json({ error: String(e?.message || e) });
  }
});

export default router;
