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

async function ensureSmallQtyExtraChargeColumn(db, tableName) {
  if (!tableName) return;
  const [rows] = await db.execute(
    `SELECT COLUMN_NAME AS name
     FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME = ?
       AND LOWER(COLUMN_NAME) = 'small_qty_extra_charge'
     LIMIT 1`,
    [tableName]
  );

  const exists = Array.isArray(rows) && rows.length > 0;
  if (exists) return;

  await db.execute(
    `ALTER TABLE \`${String(tableName).replaceAll('`', '')}\`
     ADD COLUMN small_qty_extra_charge INT(11) NOT NULL DEFAULT 1200
    `
  );
}

async function ensureStreetLightTypesSchema(db) {
  await db.execute(`
    CREATE TABLE IF NOT EXISTS street_light_types (
      id INT(10) UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      name VARCHAR(150) NOT NULL,
      wattage VARCHAR(50) DEFAULT NULL,
      is_active TINYINT(1) NOT NULL DEFAULT 1,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    )
  `);
}

router.get('/street-light-types', authRequired, async (req, res) => {
  try {
    const db = await getDb();
    await ensureStreetLightTypesSchema(db);
    const [rows] = await db.execute(
      'SELECT id, name, wattage, is_active AS isActive, created_at AS createdAt FROM street_light_types ORDER BY created_at DESC'
    );
    res.status(200).json({ types: rows || [] });
  } catch (e) {
    res.status(500).json({ error: String(e?.message || e) });
  }
});

router.post('/admin/street-light-types', authRequired, adminOnly, async (req, res) => {
  try {
    const { name, wattage, isActive } = req.body || {};
    if (!name) {
      res.status(400).json({ error: 'name is required' });
      return;
    }

    const db = await getDb();
    await ensureStreetLightTypesSchema(db);
    const [result] = await db.execute(
      'INSERT INTO street_light_types (name, wattage, is_active) VALUES (?, ?, ?)',
      [String(name), wattage == null ? null : String(wattage), isActive === false ? 0 : 1]
    );

    res.json({ ok: true, id: result?.insertId });
  } catch (e) {
    res.status(500).json({ error: String(e?.message || e) });
  }
});

router.put('/admin/street-light-types/:id', authRequired, adminOnly, async (req, res) => {
  try {
    const { id } = req.params;
    const { name, wattage, isActive } = req.body || {};
    if (!name) {
      res.status(400).json({ error: 'name is required' });
      return;
    }

    const db = await getDb();
    await ensureStreetLightTypesSchema(db);
    await db.execute(
      'UPDATE street_light_types SET name = ?, wattage = ?, is_active = ? WHERE id = ?',
      [String(name), wattage == null ? null : String(wattage), isActive ? 1 : 0, Number(id)]
    );

    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: String(e?.message || e) });
  }
});

router.get('/admin/street-lights', authRequired, async (req, res) => {
  try {
    const db = await getDb();
    const tableName = await findFirstExistingTable(db, ['street_light', 'street_lights', 'street_light_types']);
    if (!tableName) {
      res.status(200).json({ tableName: null, columns: [], rows: [] });
      return;
    }

    await ensureSmallQtyExtraChargeColumn(db, tableName);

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

router.put('/admin/street-lights/:id', authRequired, adminOnly, async (req, res) => {
  try {
    const id = String(req.params.id || '').trim();
    if (!id) {
      res.status(400).json({ error: 'Missing id' });
      return;
    }

    const db = await getDb();
    const tableName = await findFirstExistingTable(db, ['street_light', 'street_lights', 'street_light_types']);
    if (!tableName) {
      res.status(404).json({ error: 'No street lights table found (expected street_light, street_lights, or street_light_types).' });
      return;
    }

    await ensureSmallQtyExtraChargeColumn(db, tableName);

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

router.delete('/admin/street-lights/:id', authRequired, adminOnly, async (req, res) => {
  try {
    const id = String(req.params.id || '').trim();
    if (!id) {
      res.status(400).json({ error: 'Missing id' });
      return;
    }

    const db = await getDb();
    const tableName = await findFirstExistingTable(db, ['street_light', 'street_lights', 'street_light_types']);
    if (!tableName) {
      res.status(404).json({ error: 'No street lights table found (expected street_light, street_lights, or street_light_types).' });
      return;
    }

    await db.execute(`DELETE FROM \`${tableName}\` WHERE \`id\` = ? LIMIT 1`, [id]);
    res.json({ ok: true, tableName, id });
  } catch (e) {
    res.status(500).json({ error: String(e?.message || e) });
  }
});

export default router;
