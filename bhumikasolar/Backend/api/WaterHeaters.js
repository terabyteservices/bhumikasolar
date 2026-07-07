import express from 'express';
import { getDb } from '../db.js';
import { authRequired, adminOnly } from './Auth.js';

const router = express.Router();

async function getTableColumns(db, tableName) {
  const [rows] = await db.execute(
    `SELECT COLUMN_NAME AS name
     FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME = ?
     ORDER BY ORDINAL_POSITION ASC`,
    [tableName]
  );
  return (Array.isArray(rows) ? rows : []).map(r => String(r?.name || '')).filter(Boolean);
}

async function findFirstExistingTable(db, tableNames) {
  const names = (Array.isArray(tableNames) ? tableNames : []).map(n => String(n || '')).filter(Boolean);
  if (names.length === 0) return null;

  const placeholders = names.map(() => '?').join(',');
  const [rows] = await db.execute(
    `SELECT TABLE_NAME AS name
     FROM INFORMATION_SCHEMA.TABLES
     WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME IN (${placeholders})
     LIMIT 1`,
    names
  );

  const found = Array.isArray(rows) ? rows?.[0]?.name : null;
  return found ? String(found) : null;
}

router.get('/admin/water-heaters', authRequired, async (req, res) => {
  try {
    const db = await getDb();
    const tableName = await findFirstExistingTable(db, ['solar_water_heater', 'solor_water_heater']);
    if (!tableName) {
      res.status(200).json({ tableName: null, columns: [], rows: [] });
      return;
    }

    const columns = await getTableColumns(db, tableName);
    if (columns.length === 0) {
      res.status(200).json({ tableName, columns: [], rows: [] });
      return;
    }

    const safeCols = columns.map(c => `\`${c.replaceAll('`', '')}\``).join(', ');
    const hasId = columns.some(c => c.toLowerCase() === 'id');
    const [rows] = await db.execute(
      `SELECT ${safeCols} FROM ${tableName}${hasId ? ' ORDER BY id DESC' : ''}`
    );

    res.status(200).json({ tableName, columns, rows: Array.isArray(rows) ? rows : [] });
  } catch (e) {
    res.status(500).json({ error: String(e?.message || e) });
  }
});

router.get('/admin/water-heaters/:id', authRequired, adminOnly, async (req, res) => {
  try {
    const id = String(req.params.id || '').trim();
    if (!id) {
      res.status(400).json({ error: 'Missing id' });
      return;
    }

    const db = await getDb();
    const tableName = await findFirstExistingTable(db, ['solar_water_heater', 'solor_water_heater']);
    if (!tableName) {
      res.status(404).json({ error: 'No water heater table found (expected solar_water_heater or solor_water_heater).' });
      return;
    }

    const [rows] = await db.execute(`SELECT * FROM \`${tableName}\` WHERE \`id\` = ? LIMIT 1`, [id]);
    const row = Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
    if (!row) {
      res.status(404).json({ error: 'Not found' });
      return;
    }
    res.json({ ok: true, tableName, row });
  } catch (e) {
    res.status(500).json({ error: String(e?.message || e) });
  }
});

router.put('/admin/water-heaters/:id', authRequired, adminOnly, async (req, res) => {
  try {
    const id = String(req.params.id || '').trim();
    if (!id) {
      res.status(400).json({ error: 'Missing id' });
      return;
    }

    const db = await getDb();
    const tableName = await findFirstExistingTable(db, ['solar_water_heater', 'solor_water_heater']);
    if (!tableName) {
      res.status(404).json({ error: 'No water heater table found (expected solar_water_heater or solor_water_heater).' });
      return;
    }

    const columns = await getTableColumns(db, tableName);
    const protectedCols = new Set([
      'id',
      'created_at',
      'createdat',
      'createdAt',
      'updated_at',
      'updatedat',
      'updatedAt'
    ].map(c => String(c).toLowerCase()));

    const allowed = columns.filter(c => !protectedCols.has(String(c).toLowerCase()));
    const body = req.body || {};
    const updates = [];
    const values = [];

    for (const col of allowed) {
      if (!(col in body)) continue;
      updates.push(`\`${String(col).replaceAll('`', '')}\` = ?`);
      values.push(body[col]);
    }

    if (updates.length === 0) {
      res.status(400).json({ error: 'No valid fields to update' });
      return;
    }

    values.push(id);
    await db.execute(
      `UPDATE \`${tableName}\` SET ${updates.join(', ')} WHERE \`id\` = ? LIMIT 1`,
      values
    );

    const [rows] = await db.execute(`SELECT * FROM \`${tableName}\` WHERE \`id\` = ? LIMIT 1`, [id]);
    const row = Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
    res.json({ ok: true, tableName, updated: row });
  } catch (e) {
    res.status(500).json({ error: String(e?.message || e) });
  }
});

router.delete('/admin/water-heaters/:id', authRequired, adminOnly, async (req, res) => {
  try {
    const id = String(req.params.id || '').trim();
    if (!id) {
      res.status(400).json({ error: 'Missing id' });
      return;
    }

    const db = await getDb();
    const tableName = await findFirstExistingTable(db, ['solar_water_heater', 'solor_water_heater']);
    if (!tableName) {
      res.status(404).json({ error: 'No water heater table found (expected solar_water_heater or solor_water_heater).' });
      return;
    }

    await db.execute(`DELETE FROM \`${tableName}\` WHERE \`id\` = ? LIMIT 1`, [id]);
    res.json({ ok: true, tableName, id });
  } catch (e) {
    res.status(500).json({ error: String(e?.message || e) });
  }
});

export default router;
