import express from 'express';
import { getDb } from '../db.js';
import { authRequired, adminOnly } from './Auth.js';

const router = express.Router();

async function ensureReviewsSchema(db) {
  await db.execute(`
    CREATE TABLE IF NOT EXISTS reviews (
      id INT(10) UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      customer_name VARCHAR(150) NOT NULL,
      rating INT(11) NOT NULL DEFAULT 5,
      review_text TEXT NOT NULL,
      image_data LONGTEXT DEFAULT NULL,
      is_active TINYINT(1) NOT NULL DEFAULT 1,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    )
  `);
}

router.get('/reviews', authRequired, async (req, res) => {
  try {
    const limitRaw = req.query?.limit;
    const limit = Math.min(20, Math.max(1, Number(limitRaw || 3) || 3));

    const db = await getDb();
    await ensureReviewsSchema(db);

    const [rows] = await db.query(
      'SELECT id, customer_name AS customerName, rating, review_text AS reviewText, image_data AS imageData, is_active AS isActive, created_at AS createdAt FROM reviews WHERE is_active = 1 ORDER BY created_at DESC LIMIT ?',
      [limit]
    );

    res.status(200).json({ reviews: Array.isArray(rows) ? rows : [] });
  } catch (e) {
    res.status(500).json({ error: String(e?.message || e) });
  }
});

router.get('/admin/reviews', authRequired, adminOnly, async (req, res) => {
  try {
    const db = await getDb();
    await ensureReviewsSchema(db);

    const [rows] = await db.execute(
      'SELECT id, customer_name AS customerName, rating, review_text AS reviewText, image_data AS imageData, is_active AS isActive, created_at AS createdAt FROM reviews ORDER BY created_at DESC'
    );

    res.status(200).json({ reviews: Array.isArray(rows) ? rows : [] });
  } catch (e) {
    res.status(500).json({ error: String(e?.message || e) });
  }
});

router.post('/admin/reviews', authRequired, adminOnly, async (req, res) => {
  try {
    const { customerName, rating, reviewText, imageData, isActive } = req.body || {};

    const name = String(customerName || '').trim();
    const text = String(reviewText || '').trim();
    const ratingNum = Math.max(1, Math.min(5, Number(rating || 5) || 5));

    if (!name || !text) {
      res.status(400).json({ error: 'customerName and reviewText are required' });
      return;
    }

    const db = await getDb();
    await ensureReviewsSchema(db);

    const [result] = await db.execute(
      'INSERT INTO reviews (customer_name, rating, review_text, image_data, is_active) VALUES (?, ?, ?, ?, ?)',
      [name, ratingNum, text, imageData == null ? null : String(imageData), isActive === false ? 0 : 1]
    );

    res.status(200).json({ ok: true, id: result?.insertId });
  } catch (e) {
    res.status(500).json({ error: String(e?.message || e) });
  }
});

router.put('/admin/reviews/:id', authRequired, adminOnly, async (req, res) => {
  try {
    const { id } = req.params;
    const { customerName, rating, reviewText, imageData, isActive } = req.body || {};

    const name = String(customerName || '').trim();
    const text = String(reviewText || '').trim();
    const ratingNum = Math.max(1, Math.min(5, Number(rating || 5) || 5));

    if (!name || !text) {
      res.status(400).json({ error: 'customerName and reviewText are required' });
      return;
    }

    const db = await getDb();
    await ensureReviewsSchema(db);

    await db.execute(
      'UPDATE reviews SET customer_name = ?, rating = ?, review_text = ?, image_data = ?, is_active = ? WHERE id = ?',
      [name, ratingNum, text, imageData == null ? null : String(imageData), isActive ? 1 : 0, Number(id)]
    );

    res.status(200).json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: String(e?.message || e) });
  }
});

router.delete('/admin/reviews/:id', authRequired, adminOnly, async (req, res) => {
  try {
    const { id } = req.params;
    const db = await getDb();
    await ensureReviewsSchema(db);
    await db.execute('DELETE FROM reviews WHERE id = ?', [Number(id)]);
    res.status(200).json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: String(e?.message || e) });
  }
});

export default router;
