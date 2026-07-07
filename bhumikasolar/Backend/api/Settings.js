import express from 'express';
import { getDb, requireEnvOptional } from '../db.js';
import { authRequired, adminOnly } from './Auth.js';

const router = express.Router();

async function ensureAppSettingsSchema(db) {
  await db.execute(`
    CREATE TABLE IF NOT EXISTS app_settings (
      setting_key VARCHAR(120) PRIMARY KEY,
      setting_value VARCHAR(255) NOT NULL,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    )
  `);
}

async function getSetting(db, key) {
  const [rows] = await db.execute(
    'SELECT setting_value AS value FROM app_settings WHERE setting_key = ? LIMIT 1',
    [String(key)]
  );
  const v = Array.isArray(rows) ? rows?.[0]?.value : null;
  return v == null ? null : String(v);
}

async function upsertSetting(db, key, value) {
  await db.execute(
    'INSERT INTO app_settings (setting_key, setting_value) VALUES (?, ?) ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value)',
    [String(key), String(value)]
  );
}

router.get('/settings/quotation-validity', authRequired, async (req, res) => {
  try {
    const db = await getDb();
    await ensureAppSettingsSchema(db);

    const key = 'quotation_valid_days';
    const fromEnv = Number(requireEnvOptional('QUOTATION_VALID_DAYS', ''));
    const envDefault = Number.isFinite(fromEnv) && fromEnv > 0 ? fromEnv : 15;

    const currentRaw = await getSetting(db, key);
    if (!currentRaw) {
      await upsertSetting(db, key, String(envDefault));
      res.status(200).json({ validDays: envDefault });
      return;
    }

    const n = Number(currentRaw);
    res.status(200).json({ validDays: Number.isFinite(n) && n > 0 ? n : envDefault });
  } catch (e) {
    res.status(500).json({ error: String(e?.message || e) });
  }
});

router.put('/admin/settings/quotation-validity', authRequired, adminOnly, async (req, res) => {
  try {
    const n = Number(req.body?.validDays);
    const validDays = Math.max(1, Math.min(365, Number.isFinite(n) ? n : 15));

    const db = await getDb();
    await ensureAppSettingsSchema(db);
    await upsertSetting(db, 'quotation_valid_days', String(validDays));

    res.status(200).json({ ok: true, validDays });
  } catch (e) {
    res.status(500).json({ error: String(e?.message || e) });
  }
});

export default router;
