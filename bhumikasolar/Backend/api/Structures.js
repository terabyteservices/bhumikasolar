import express from 'express';
import { getDb } from '../db.js';
import { authRequired, adminOnly } from './Auth.js';

const router = express.Router();

async function findFirstExistingTable(db, tableNames) {
  for (const t of tableNames) {
    try {
      const [rows] = await db.execute(
        `SELECT TABLE_NAME as tableName FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? LIMIT 1`,
        [t]
      );
      if (Array.isArray(rows) && rows.length > 0) return t;
    } catch {
      // ignore
    }
  }
  return null;
}

async function getTableColumns(db, tableName) {
  const [rows] = await db.execute(
    `SELECT COLUMN_NAME as col FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? ORDER BY ORDINAL_POSITION`,
    [tableName]
  );
  return (Array.isArray(rows) ? rows : []).map(r => String(r.col));
}

async function ensureSystemTypeColumn(db, tableName) {
  if (!tableName) return;
  const [rows] = await db.execute(
    `SELECT COLUMN_NAME AS name, COLUMN_TYPE AS columnType
     FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME = ?
       AND LOWER(COLUMN_NAME) = 'system_type'
     LIMIT 1`,
    [tableName]
  );

  const exists = Array.isArray(rows) && rows.length > 0;
  const defaultValue = "ON_GRID,OFF_GRID,HYBRID,ATTA_CHAKKI";
  if (exists) {
    // Ensure the column is wide enough and has a sane default
    await db.execute(
      `ALTER TABLE \`${String(tableName).replaceAll('`', '')}\`
       MODIFY COLUMN system_type VARCHAR(120) NOT NULL DEFAULT '${defaultValue}'
      `
    );

    // Backfill legacy values
    await db.execute(
      `UPDATE \`${String(tableName).replaceAll('`', '')}\`
       SET system_type = '${defaultValue}'
       WHERE system_type IS NULL OR TRIM(system_type) = '' OR UPPER(TRIM(system_type)) = 'ON_GRID'`
    ).catch(() => {});
    return;
  }

  await db.execute(
    `ALTER TABLE \`${String(tableName).replaceAll('`', '')}\`
     ADD COLUMN system_type VARCHAR(120) NOT NULL DEFAULT 'ON_GRID,OFF_GRID,HYBRID,ATTA_CHAKKI'
    `
  );
}

function normalizeSystemTypeList(input) {
  const raw = String(input == null ? '' : input).trim();
  if (!raw) return null;
  const allowed = new Set(['ON_GRID', 'OFF_GRID', 'HYBRID', 'ATTA_CHAKKI']);
  const parts = raw
    .split(',')
    .map(s => String(s || '').trim())
    .filter(Boolean)
    .map(s => s.toUpperCase());
  if (parts.length === 0) return null;
  for (const p of parts) {
    if (!allowed.has(p)) return null;
  }
  // Deduplicate while keeping order
  const seen = new Set();
  const uniq = [];
  for (const p of parts) {
    if (seen.has(p)) continue;
    seen.add(p);
    uniq.push(p);
  }
  return uniq.join(',');
}

function pickDisplayColumn(columns) {
  const cols = columns.map(c => String(c));
  const preferred = ['type', 'name', 'title', 'structure_type', 'structure_name'];
  for (const p of preferred) {
    const found = cols.find(c => c.toLowerCase() === p);
    if (found) return found;
  }
  const foundPartial = cols.find(c => ['type', 'name', 'title'].some(k => c.toLowerCase().includes(k)));
  if (foundPartial) return foundPartial;
  const nonMeta = cols.find(c => !['id', 'created_at', 'updated_at', 'createdat', 'updatedat'].includes(c.toLowerCase()));
  return nonMeta || (cols[0] || '');
}

function pickPriceColumn(columns) {
  const cols = columns.map(c => String(c));
  const preferred = ['price', 'amount', 'rate', 'cost'];
  for (const p of preferred) {
    const found = cols.find(c => c.toLowerCase() === p);
    if (found) return found;
  }
  const foundPartial = cols.find(c => ['price', 'amount', 'rate', 'cost'].some(k => c.toLowerCase().includes(k)));
  return foundPartial || null;
}

// Mobile app endpoint - returns structures data
router.get('/structures', authRequired, async (req, res) => {
  try {
    const db = await getDb();
    const tableName = await findFirstExistingTable(db, ['structures', 'structure']);
    if (!tableName) {
      res.json([]); // Return empty array if no structures table
      return;
    }

    await ensureSystemTypeColumn(db, tableName);

    const columns = await getTableColumns(db, tableName);
    const safeCols = columns.map(c => `\`${c.replaceAll('`', '')}\``).join(', ');
    const [rows] = await db.execute(`SELECT ${safeCols} FROM \`${tableName}\` ORDER BY 1 ASC`);

    res.json(Array.isArray(rows) ? rows : []);
  } catch (e) {
    res.status(500).json({ error: String(e?.message || e) });
  }
});

router.get('/admin/structures', authRequired, adminOnly, async (req, res) => {
  try {
    const db = await getDb();
    const tableName = await findFirstExistingTable(db, ['structures', 'structure']);
    if (!tableName) {
      res.status(404).json({ error: 'No structures table found (expected structures or structure).' });
      return;
    }

    await ensureSystemTypeColumn(db, tableName);

    const columns = await getTableColumns(db, tableName);
    const safeCols = columns.map(c => `\`${c.replaceAll('`', '')}\``).join(', ');
    const [rows] = await db.execute(`SELECT ${safeCols} FROM \`${tableName}\` ORDER BY 1 ASC`);

    res.json({ tableName, columns, rows: Array.isArray(rows) ? rows : [] });
  } catch (e) {
    res.status(500).json({ error: String(e?.message || e) });
  }
});

router.put('/admin/structures/:id', authRequired, adminOnly, async (req, res) => {
  try {
    const id = String(req.params.id || '').trim();
    if (!id) {
      res.status(400).json({ error: 'Missing id' });
      return;
    }

    const db = await getDb();
    const tableName = await findFirstExistingTable(db, ['structures', 'structure']);
    if (!tableName) {
      res.status(404).json({ error: 'No structures table found (expected structures or structure).' });
      return;
    }

    await ensureSystemTypeColumn(db, tableName);

    const columns = await getTableColumns(db, tableName);
    const priceCol = pickPriceColumn(columns);
    if (!priceCol) {
      res.status(400).json({ error: 'No price column found (expected a column containing price/amount/rate/cost).' });
      return;
    }

    const systemTypeCol = columns.find(c => String(c).toLowerCase() === 'system_type') || null;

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

    if (systemTypeCol && nextSystemType) {
      await db.execute(
        `UPDATE \`${tableName}\` SET \`${priceCol}\` = ?, \`${systemTypeCol}\` = ? WHERE \`id\` = ? LIMIT 1`,
        [price, nextSystemType, id]
      );
    } else {
      await db.execute(
        `UPDATE \`${tableName}\` SET \`${priceCol}\` = ? WHERE \`id\` = ? LIMIT 1`,
        [price, id]
      );
    }

    const [rows] = await db.execute(`SELECT * FROM \`${tableName}\` WHERE \`id\` = ? LIMIT 1`, [id]);
    const row = Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
    res.json({ ok: true, tableName, updated: row, priceColumn: priceCol, displayColumn: pickDisplayColumn(columns) });
  } catch (e) {
    res.status(500).json({ error: String(e?.message || e) });
  }
});

router.delete('/admin/structures/:id', authRequired, adminOnly, async (req, res) => {
  try {
    const id = String(req.params.id || '').trim();
    if (!id) {
      res.status(400).json({ error: 'Missing id' });
      return;
    }

    const db = await getDb();
    const tableName = await findFirstExistingTable(db, ['structures', 'structure']);
    if (!tableName) {
      res.status(404).json({ error: 'No structures table found (expected structures or structure).' });
      return;
    }

    await db.execute(`DELETE FROM \`${tableName}\` WHERE \`id\` = ? LIMIT 1`, [id]);
    res.json({ ok: true, tableName, id });
  } catch (e) {
    res.status(500).json({ error: String(e?.message || e) });
  }
});

export default router;
