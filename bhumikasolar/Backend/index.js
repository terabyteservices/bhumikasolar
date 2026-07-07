import cors from 'cors';
import dotenv from 'dotenv';
import express from 'express';
import jwt from 'jsonwebtoken';
import mysql from 'mysql2/promise';
import { google } from 'googleapis';
import bcrypt from 'bcryptjs';
import MiscChargesRouter from './api/MiscCharges.js';
import CapacitiesRouter from './api/Capacities.js';
import multer from 'multer';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config();
dotenv.config({ path: '.env.local' });

const app = express();

app.disable('etag');

app.use(cors());
app.use(express.json({ limit: '500mb' }));
app.use(express.urlencoded({ limit: '500mb', extended: true }));
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// Robust CORS for assets used in PDF generation
const assetsDir = path.join(__dirname, '../App/assets');
app.use(['/Backend/assets', '/Backend/assests'], cors({ origin: '*' }));
app.use('/Backend/assets', express.static(assetsDir));
app.use('/Backend/assests', express.static(assetsDir));

const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    const uploadDir = path.join(__dirname, 'uploads');
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }
    cb(null, uploadDir);
  },
  filename: function (req, file, cb) {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    const ext = path.extname(file.originalname);
    cb(null, uniqueSuffix + ext);
  }
});

const upload = multer({ storage: storage });

app.post('/api/upload', upload.single('file'), (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'No file uploaded' });
  }
  const fileUrl = `${req.protocol}://${req.get('host')}/uploads/${req.file.filename}`;
  res.json({ url: fileUrl });
});

app.use((req, res, next) => {
  if (req.path.startsWith('/api/materials') || req.path.startsWith('/api/quotation-templates') || req.path.startsWith('/api/plant-types')) {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    res.setHeader('Surrogate-Control', 'no-store');

    // Force JSON payload responses to never be treated as fresh/conditionally cacheable.
    // Some clients still send If-None-Match/If-Modified-Since and Express may answer 304.
    delete req.headers['if-none-match'];
    delete req.headers['if-modified-since'];
  }
  next();
});

app.use((req, res, next) => {
  const started = Date.now();
  res.on('finish', () => {
    console.log(`[${new Date().toISOString()}] ${req.method} ${req.url} -> ${res.statusCode} (${Date.now() - started}ms)`);
  });
  next();
});

function requireEnvOptional(name, fallback = '') {
  const v = process.env[name];
  return v ?? fallback;
}

function requireEnv(name) {
  const v = process.env[name];
  if (!v) {
    throw new Error(`Missing environment variable: ${name}`);
  }
  return v;
}

let pool;
async function getDb() {
  if (pool) return pool;
  pool = mysql.createPool({
    host: requireEnvOptional('DB_HOST', 'localhost'),
    port: Number(requireEnvOptional('DB_PORT', '3306')),
    user: requireEnvOptional('DB_USER', 'root'),
    password: requireEnvOptional('DB_PASSWORD', ''),
    database: requireEnvOptional('DB_NAME', 'solar'),
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0
  });
  return pool;
}

async function seedDefaultMaterialsAndTemplatesIfEmpty() {
  try {
    const db = await getDb();
    await ensurePlantTypesSchema(db);
    await ensureMaterialsSchema(db);
    await ensureQuotationTemplatesSchema(db);

    await seedDefaultPlantTypesIfEmpty(db);

    const [matCntRows] = await db.execute('SELECT COUNT(*) AS cnt FROM materials');
    const matCnt = Number(Array.isArray(matCntRows) ? matCntRows?.[0]?.cnt : 0);
    if (matCnt > 0) return;

    const defaults = getExactDefaultBom();

    const materialIdByKey = new Map();
    const optionIdByMaterialKey = new Map();

    for (const d of defaults) {
      const idRows = await db.query('SELECT UUID() as id');
      const materialId = idRows?.[0]?.[0]?.id;
      await db.execute(
        'INSERT INTO materials (id, name, category, price, gst_percent, is_active) VALUES (?, ?, ?, ?, ?, 1)',
        [materialId, d.name, d.category, Number(d.price || 0), Number(d.gstPercent || 0)]
      );
      materialIdByKey.set(d.key, materialId);

      const opt = Array.isArray(d.options) && d.options.length > 0 ? d.options[0] : null;
      if (opt) {
        const optIdRows = await db.query('SELECT UUID() as id');
        const optionId = optIdRows?.[0]?.[0]?.id;
        await db.execute(
          'INSERT INTO material_options (id, material_id, name, price, rate_per_watt, is_active) VALUES (?, ?, ?, ?, ?, 1)',
          [optionId, materialId, opt.name, opt.price == null ? null : Number(opt.price), null]
        );
        optionIdByMaterialKey.set(d.key, optionId);
      }
    }

    const tplCodes = [
      { code: 'ON_GRID', name: 'On-Grid Default' },
      { code: 'OFF_GRID', name: 'Off-Grid Default' },
      { code: 'COMMERCIAL', name: 'Commercial Default' },
      { code: 'HYBRID', name: 'Hybrid Default' },
      { code: 'ATTA_CHAKKI', name: 'Atta Chakki Default' }
    ];

    for (const tpl of tplCodes) {
      const tplIdRows = await db.query('SELECT UUID() as id');
      const tplId = tplIdRows?.[0]?.[0]?.id;
      await db.execute(
        'INSERT INTO quotation_templates (id, code, name, is_active) VALUES (?, ?, ?, 1)',
        [tplId, tpl.code, tpl.name]
      );

      let sortOrder = 0;
      for (const d of defaults) {
        const qtiIdRows = await db.query('SELECT UUID() as id');
        const qtiId = qtiIdRows?.[0]?.[0]?.id;
        await db.execute(
          'INSERT INTO quotation_template_items (id, template_id, material_id, option_id, quantity, sort_order, is_active) VALUES (?, ?, ?, ?, ?, ?, 1)',
          [
            qtiId,
            tplId,
            materialIdByKey.get(d.key),
            optionIdByMaterialKey.get(d.key) || null,
            Number(d.qty || 1),
            sortOrder
          ]
        );
        sortOrder += 10;
      }
    }
  } catch (e) {
    console.warn('seedDefaultMaterialsAndTemplatesIfEmpty failed', e);
  }
}

async function ensureAttaChakkiDefaultsUpserted() {
  try {
    const db = await getDb();
    await ensurePlantTypesSchema(db);
    await ensureMaterialsSchema(db);
    await ensureQuotationTemplatesSchema(db);

    const [tplRows] = await db.execute('SELECT id FROM quotation_templates WHERE code = ? AND is_active = 1 LIMIT 1', ['ATTA_CHAKKI']);
    let tplId = Array.isArray(tplRows) ? tplRows?.[0]?.id : null;
    if (!tplId) {
      const idRows = await db.query('SELECT UUID() as id');
      tplId = idRows?.[0]?.[0]?.id;
      await db.execute(
        'INSERT INTO quotation_templates (id, code, name, is_active) VALUES (?, ?, ?, 1)',
        [tplId, 'ATTA_CHAKKI', 'Atta Chakki Default']
      );
    }

    const normSql = "UPPER(REPLACE(REPLACE(REPLACE(category,' ',''),'-',''),'_',''))";
    const [materials] = await db.execute(
      `SELECT id
       FROM materials
       WHERE is_active = 1 AND (
         category LIKE 'Atta%'
         OR category LIKE 'Aata%'
         OR category LIKE 'Ata%'
         OR ${normSql} LIKE 'ATTACHAKKI%'
         OR ${normSql} LIKE 'ATACHAKKI%'
         OR ${normSql} LIKE 'AATACHAKKI%'
       )
       ORDER BY category ASC, name ASC`
    );

    const ids = (Array.isArray(materials) ? materials : []).map((m) => m.id).filter(Boolean);
    if (!ids.length) return;

    const [options] = await db.execute(
      `SELECT id, material_id AS materialId
       FROM material_options
       WHERE is_active = 1 AND material_id IN (${ids.map(() => '?').join(',')})
       ORDER BY created_at ASC`,
      ids
    );

    const firstOptIdByMatId = new Map();
    for (const o of (Array.isArray(options) ? options : [])) {
      const mid = String(o?.materialId || '');
      if (!mid) continue;
      if (!firstOptIdByMatId.has(mid)) firstOptIdByMatId.set(mid, String(o?.id || ''));
    }

    for (let i = 0; i < ids.length; i++) {
      const materialId = ids[i];
      const defaultOptionId = firstOptIdByMatId.get(String(materialId)) || null;
      const sortOrder = i * 10;

      const [qtiRows] = await db.execute(
        'SELECT id FROM quotation_template_items WHERE template_id = ? AND material_id = ? LIMIT 1',
        [tplId, materialId]
      );
      const qtiId = Array.isArray(qtiRows) ? qtiRows?.[0]?.id : null;

      if (!qtiId) {
        const qtiIdRows = await db.query('SELECT UUID() as id');
        const newQtiId = qtiIdRows?.[0]?.[0]?.id;
        await db.execute(
          'INSERT INTO quotation_template_items (id, template_id, material_id, option_id, quantity, sort_order, is_active) VALUES (?, ?, ?, ?, ?, ?, 1)',
          [newQtiId, tplId, materialId, defaultOptionId, 1, sortOrder]
        );
      } else {
        await db.execute(
          'UPDATE quotation_template_items SET option_id = ?, quantity = 1, sort_order = ?, is_active = 1 WHERE id = ?',
          [defaultOptionId, sortOrder, qtiId]
        );
      }
    }
  } catch (e) {
    console.warn('ensureAttaChakkiDefaultsUpserted failed', e);
  }
}

async function ensurePlantTypesSchema(db) {
  await db.execute(`
    CREATE TABLE IF NOT EXISTS plant_types (
      id CHAR(36) PRIMARY KEY,
      code VARCHAR(64) NOT NULL UNIQUE,
      name VARCHAR(120) NOT NULL,
      is_active TINYINT(1) NOT NULL DEFAULT 1,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    )
  `);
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

async function seedDefaultPlantTypesIfEmpty(db) {
  const [rows] = await db.execute('SELECT COUNT(*) AS cnt FROM plant_types');
  const cnt = Number(Array.isArray(rows) ? rows?.[0]?.cnt : 0);
  if (cnt > 0) return;

  const defaults = [
    { code: 'ON_GRID', name: 'On-Grid' },
    { code: 'OFF_GRID', name: 'Off-Grid' },
    { code: 'COMMERCIAL', name: 'Commercial' },
    { code: 'ATTA_CHAKKI', name: 'Aata Chakki' },
    { code: 'HYBRID', name: 'Hybrid' }
  ];

  for (const t of defaults) {
    const idRows = await db.query('SELECT UUID() as id');
    const id = idRows?.[0]?.[0]?.id;
    await db.execute(
      'INSERT INTO plant_types (id, code, name, is_active) VALUES (?, ?, ?, 1)',
      [id, t.code, t.name]
    );
  }
}

function getExactDefaultBom() {
  return [
    {
      key: 'MODULES',
      name: 'MODULES',
      category: 'Panel',
      price: 13920,
      gstPercent: 5,
      options: [{ name: 'WAAREE TOPCON (DCR) 580W', price: 13920 }],
      qty: 6
    },
    {
      key: 'INVERTERS',
      name: 'INVERTERS',
      category: 'Inverter',
      price: 28781,
      gstPercent: 5,
      options: [{ name: 'LUMINOUS TIE INVERTER 5KW', price: 28781 }],
      qty: 1
    },
    {
      key: 'SOLAR_STRUCTURE_IN_KW',
      name: 'SOLAR STRUCTURE IN (KW)',
      category: 'Structure',
      price: 3000,
      gstPercent: 18,
      options: [{ name: '3', price: 3000 }],
      qty: 3
    },
    {
      key: 'AC_CABLE',
      name: 'AC CABLE',
      category: 'BOS',
      price: 94.27,
      gstPercent: 18,
      options: [{ name: 'HAVELLS 4SQMM', price: 94.27 }],
      qty: 25
    },
    {
      key: 'DC_CABLE',
      name: 'DC CABLE',
      category: 'BOS',
      price: 41,
      gstPercent: 18,
      options: [{ name: 'HAVELLS 4SQMM', price: 41 }],
      qty: 50
    },
    {
      key: 'EARTHING_CABLE',
      name: 'EARTHING CABLE',
      category: 'BOS',
      price: 139,
      gstPercent: 18,
      options: [{ name: 'HAVELLS 10MM SINGLE CORE (COPPER)', price: 139 }],
      qty: 100
    },
    {
      key: 'ACDB_DCDB',
      name: 'ACDB BOX + DCDB BOX',
      category: 'Protection',
      price: 2200,
      gstPercent: 18,
      options: [{ name: 'SINGLE PHASE', price: 2200 }],
      qty: 1
    },
    {
      key: 'CONDUTE',
      name: 'CONDUTE',
      category: 'BOS',
      price: 152.5,
      gstPercent: 18,
      options: [{ name: '25MM 10FT', price: 152.5 }],
      qty: 20
    },
    {
      key: 'EARTHING_ROD_CHEMICAL',
      name: 'EARTHING ROD + CHEMICAL',
      category: 'BOS',
      price: 950,
      gstPercent: 18,
      options: [{ name: '2 MTR ROD + 25KG BAG', price: 950 }],
      qty: 3
    },
    {
      key: 'LA',
      name: 'LA',
      category: 'Protection',
      price: 1100,
      gstPercent: 18,
      options: [{ name: '1 SET', price: 1100 }],
      qty: 1
    },
    {
      key: 'MISCELLINIOUS_ITEMS',
      name: 'MISCELLINIOUS ITEMS (CABLE TIE,GLAND,CABLE,TAG,LUGS)',
      category: 'BOS',
      price: 2000,
      gstPercent: 18,
      options: [{ name: '1 SET', price: 2000 }],
      qty: 1
    },
    {
      key: 'NET_METER',
      name: 'NET METER',
      category: 'Metering',
      price: 2500,
      gstPercent: 18,
      options: [{ name: 'SINGLE PHASE', price: 2500 }],
      qty: 1
    },
    {
      key: 'PIT_COVER',
      name: 'PIT COVER',
      category: 'Civil',
      price: 115,
      gstPercent: 18,
      options: [{ name: '1 SET', price: 115 }],
      qty: 3
    },
    {
      key: 'INC',
      name: 'INC',
      category: 'Documentation',
      price: 2500,
      gstPercent: 18,
      options: [{ name: '3', price: 2500 }],
      qty: 3
    },
    {
      key: 'UPCL',
      name: 'UPCL',
      category: 'Documentation',
      price: 3000,
      gstPercent: 0,
      options: [{ name: 'PAPER WORK CHARGES', price: 3000 }],
      qty: 1
    },
    {
      key: 'CIVIL_MATERIAL',
      name: 'CIVIL MATERIAL',
      category: 'Civil',
      price: 500,
      gstPercent: 0,
      options: [{ name: '3', price: 500 }],
      qty: 3
    },
    {
      key: 'TRANSPORT',
      name: 'TRANSPORT',
      category: 'Logistics',
      price: 1000,
      gstPercent: 0,
      options: [{ name: '3', price: 1000 }],
      qty: 3
    }
  ];
}

function getOffGridDefaultBom() {
  return [
    {
      key: 'OFF_GRID_MODULES',
      name: 'MODULES',
      category: 'OffGrid-Panel',
      price: 0,
      gstPercent: 5,
      options: [
        { name: 'JAKSON BIFACIAL (NDCR) 550W', price: 8415, ratePerWatt: 15.3 },
        { name: 'INA BIFACIAL (NDCR) 550W', price: 7150, ratePerWatt: 13 },
        { name: 'JAKSON TOPCON (NDCR) 585W', price: 9470, ratePerWatt: 16.2 },
        { name: 'UTL TOPCon Bi-Facial (NDCR) 550W', price: 8415, ratePerWatt: 15.3 },
        { name: 'UTL TOPCon Bi-Facial Dual Glass  (NDCR) 590W', price: 9198.1, ratePerWatt: 15.59 }
      ],
      qty: 6
    },
    {
      key: 'OFF_GRID_INVERTERS',
      name: 'INVERTERS',
      category: 'OffGrid-Inverter',
      price: 0,
      gstPercent: 5,
      options: [
        { name: 'Luminious 2Kva/24v Eco', price: 16159 },
        { name: 'Luminious 3Kva/36v Eco', price: 23778 },
        { name: 'Luminious 3.5Kva/48v', price: 30701 },
        { name: 'Luminious 5Kva/48v', price: 40666 },
        { name: 'Luminious 6Kva/96v', price: 47247 },
        { name: 'Luminious 7.5Kva/96v Eco', price: 64266 },
        { name: 'Luminious 10.1Kva/120v Eco', price: 82817 }
      ],
      qty: 1
    },
    {
      key: 'OFF_GRID_SOLAR_STRUCTURE_IN_KW',
      name: 'SOLAR STRUCTURE IN (KW)',
      category: 'OffGrid-Structure',
      price: 0,
      gstPercent: 18,
      options: [
        { name: '2', price: 8000 },
        { name: '3', price: 10000 },
        { name: '4', price: 15000 },
        { name: '5', price: 15000 },
        { name: '6', price: 20000 },
        { name: '7', price: 20000 },
        { name: '8', price: 20000 },
        { name: '9', price: 20000 },
        { name: '10', price: 20000 }
      ],
      qty: 5
    },
    {
      key: 'OFF_GRID_DC_CABLE',
      name: 'DC CABLE',
      category: 'OffGrid-BOS',
      price: 0,
      gstPercent: 18,
      options: [{ name: 'HAVELLS 4SQMM', price: 41 }],
      qty: 50
    },
    {
      key: 'OFF_GRID_EARTHING_CABLE',
      name: 'EARTHING CABLE',
      category: 'OffGrid-BOS',
      price: 0,
      gstPercent: 18,
      options: [{ name: 'PLAZA 16SQMM', price: 18.8 }],
      qty: 50
    },
    {
      key: 'OFF_GRID_DCDB_BOX',
      name: 'DCDB BOX',
      category: 'OffGrid-Protection',
      price: 0,
      gstPercent: 18,
      options: [
        { name: 'SINGLE PHASE', price: 1100 },
        { name: 'THREE PHASE', price: 2500 }
      ],
      qty: 1
    },
    {
      key: 'OFF_GRID_BATTERY',
      name: 'BATTERY',
      category: 'OffGrid-Battery',
      price: 0,
      gstPercent: 5,
      options: [
        { name: 'Luminious 150Ah/ 3Years', price: 11526 },
        { name: 'Luminious 150Ah/ 5Years', price: 12554 },
        { name: 'Luminious 200Ah/ 5Years', price: 16311 }
      ],
      qty: 4
    },
    {
      key: 'OFF_GRID_CONDUTE',
      name: 'CONDUTE',
      category: 'OffGrid-BOS',
      price: 0,
      gstPercent: 18,
      options: [{ name: '25MM 10FT', price: 152.5 }],
      qty: 20
    },
    {
      key: 'OFF_GRID_EARTHING_ROD_CHEMICAL',
      name: 'EARTHING ROD + CHEMICAL',
      category: 'OffGrid-BOS',
      price: 0,
      gstPercent: 18,
      options: [{ name: '2 MTR ROD + 25KG BAG', price: 525 }],
      qty: 2
    },
    {
      key: 'OFF_GRID_LA',
      name: 'LA',
      category: 'OffGrid-Protection',
      price: 0,
      gstPercent: 18,
      options: [{ name: '1 SET', price: 1100 }],
      qty: 1
    },
    {
      key: 'OFF_GRID_MISC',
      name: 'MISCELLINIOUS ITEMS (CABLE TIE,GLAND,CABLE,TAG,LUGS)',
      category: 'OffGrid-BOS',
      price: 0,
      gstPercent: 18,
      options: [{ name: '1 SET', price: 1000 }],
      qty: 1
    },
    {
      key: 'OFF_GRID_PIT_COVER',
      name: 'PIT COVER',
      category: 'OffGrid-Civil',
      price: 0,
      gstPercent: 18,
      options: [{ name: '1 SET', price: 115 }],
      qty: 2
    },
    {
      key: 'OFF_GRID_INC',
      name: 'INC',
      category: 'OffGrid-Documentation',
      price: 0,
      gstPercent: 18,
      options: [
        { name: '3', price: 2500 },
        { name: '4', price: 2500 },
        { name: '5', price: 2500 },
        { name: '6', price: 2500 },
        { name: '7', price: 2500 },
        { name: '8', price: 2500 },
        { name: '9', price: 2500 },
        { name: '10', price: 2500 }
      ],
      qty: 5
    },
    {
      key: 'OFF_GRID_CIVIL_MATERIAL',
      name: 'CIVIL MATERIAL',
      category: 'OffGrid-Civil',
      price: 0,
      gstPercent: 0,
      options: [
        { name: '3', price: 500 },
        { name: '4', price: 500 },
        { name: '5', price: 500 },
        { name: '6', price: 500 },
        { name: '7', price: 500 },
        { name: '8', price: 500 },
        { name: '9', price: 500 },
        { name: '10', price: 500 }
      ],
      qty: 5
    },
    {
      key: 'OFF_GRID_TRANSPORT',
      name: 'TRANSPORT',
      category: 'OffGrid-Logistics',
      price: 0,
      gstPercent: 0,
      options: [
        { name: '3', price: 1000 },
        { name: '4', price: 1000 },
        { name: '5', price: 1000 },
        { name: '6', price: 1000 },
        { name: '7', price: 1000 },
        { name: '8', price: 1000 },
        { name: '9', price: 1000 },
        { name: '10', price: 1000 }
      ],
      qty: 5
    }
  ];
}

function getHybridDefaultBom() {
  return [
    {
      key: 'HYBRID_MODULES',
      name: 'MODULES',
      category: 'Hybrid-Panel',
      price: 13920,
      gstPercent: 5,
      options: [{ name: 'WAAREE TOPCON (DCR) 580W', price: 13920 }],
      qty: 6
    },
    {
      key: 'HYBRID_INVERTERS',
      name: 'INVERTERS',
      category: 'Hybrid-Inverter',
      price: 66500,
      gstPercent: 5,
      options: [
        { name: 'Deye 3kw 1phase hybrid', price: 66500 },
        { name: 'Deye 3.6kw 1phase hybrid', price: 73500 },
        { name: 'Deye 5kw 1p hybrid', price: 79000 },
        { name: 'Deye 6kw single phase', price: 85000 },
        { name: 'Deye 8kw single phase', price: 122000 },
        { name: 'Deye 10kw 3p hybrid', price: 167000 },
        { name: 'Deye 12kw 3p hybrid', price: 177500 },
        { name: 'Deya 5kw 3p hybrid', price: 147400 },
        { name: 'Deye 6kw 3p hybrid', price: 152600 },
        { name: 'Deye 8kw 3p hybrid', price: 156400 },
        { name: 'Deye 15kw 3p hybrid', price: 217100 },
        { name: 'Deye 20kw 3p hybrid', price: 288000 },
        { name: 'UTL 3KVA 24v 1PH HYBRID (5YEARS WTY)', price: 33690 },
        { name: 'UTL 3KVA 48v 1PH HYBRID (5YEARS WTY)', price: 33690 },
        { name: 'UTL 5KVA 48v 1PH HYBRID (5YEARS WTY)', price: 46990 },
        { name: 'UTL 5KVA 96v 1PH HYBRID (5YEARS WTY)', price: 50380 },
        { name: 'UTL 7.5KVA 96v 3PH HYBRID (5YEARS WTY)', price: 111100 },
        { name: 'UTL 10KVA 120v 3PH HYBRID (5YEARS WTY)', price: 145040 }
      ],
      qty: 1
    },
    {
      key: 'HYBRID_SOLAR_STRUCTURE',
      name: 'SOLAR STRUCTURE IN (KW)',
      category: 'Hybrid-Structure',
      price: 3000,
      gstPercent: 18,
      options: [{ name: '3', price: 3000 }],
      qty: 3
    },
    {
      key: 'HYBRID_AC_CABLE',
      name: 'AC CABLE',
      category: 'Hybrid-BOS',
      price: 94.27,
      gstPercent: 18,
      options: [{ name: 'HAVELLS 4SQMM', price: 94.27 }],
      qty: 25
    },
    {
      key: 'HYBRID_DC_CABLE',
      name: 'DC CABLE',
      category: 'Hybrid-BOS',
      price: 41,
      gstPercent: 18,
      options: [{ name: 'HAVELLS 4SQMM', price: 41 }],
      qty: 50
    },
    {
      key: 'HYBRID_EARTHING_CABLE',
      name: 'EARTHING CABLE',
      category: 'Hybrid-BOS',
      price: 18.8,
      gstPercent: 18,
      options: [{ name: 'PLAZA 16SQMM', price: 18.8 }],
      qty: 100
    },
    {
      key: 'HYBRID_BATTERY',
      name: 'BATTERY',
      category: 'Hybrid-Battery',
      price: 76000,
      gstPercent: 5,
      options: [
        { name: 'Deye 51.2V 10Years (LITHIUM)', price: 76000 },
        { name: 'Luminious 150Ah/ 3Years (Lead Acid)', price: 11526 },
        { name: 'Luminious 150Ah/ 5Years (Lead Acid)', price: 12554 },
        { name: 'Luminious 200Ah/ 5Years (Lead Acid)', price: 16311 },
        { name: 'UTL 150Ah/5Years (Lead Acid)', price: 9597 },
        { name: 'UTL 200Ah/5Years (Lead Acid)', price: 12096 },
        { name: 'UTL 250Ah/5Years (Lead Acid)', price: 14878.5 },
        { name: 'UTL 300Ah/5Years (Lead Acid)', price: 18711 },
        { name: 'UTL 48V 100Ah/5Years (LITHIUM)', price: 45000 },
        { name: 'UTL 96V 100Ah/5Years (LITHIUM)', price: 93000 },
        { name: 'UTL 120V 100Ah/5Years (LITHIUM)', price: 116000 }
      ],
      qty: 1
    },
    {
      key: 'HYBRID_ACDB_DCDB',
      name: 'ACDB BOX + DCDB BOX',
      category: 'Hybrid-Protection',
      price: 2200,
      gstPercent: 18,
      options: [{ name: 'SINGLE PHASE', price: 2200 }],
      qty: 1
    },
    {
      key: 'HYBRID_CONDUTE',
      name: 'CONDUTE',
      category: 'Hybrid-BOS',
      price: 152.5,
      gstPercent: 18,
      options: [{ name: '25MM 10FT', price: 152.5 }],
      qty: 20
    },
    {
      key: 'HYBRID_EARTHING_ROD',
      name: 'EARTHING ROD + CHEMICAL',
      category: 'Hybrid-BOS',
      price: 525,
      gstPercent: 18,
      options: [{ name: '2 MTR ROD + 25KG BAG', price: 525 }],
      qty: 3
    },
    {
      key: 'HYBRID_LA',
      name: 'LA',
      category: 'Hybrid-Protection',
      price: 1100,
      gstPercent: 18,
      options: [{ name: '1 SET', price: 1100 }],
      qty: 1
    },
    {
      key: 'HYBRID_MISC',
      name: 'MISCELLINIOUS ITEMS (CABLE TIE,GLAND,CABLE,TAG,LUGS)',
      category: 'Hybrid-BOS',
      price: 1000,
      gstPercent: 18,
      options: [{ name: '1 SET', price: 1000 }],
      qty: 1
    },
    {
      key: 'HYBRID_NET_METER',
      name: 'NET METER',
      category: 'Hybrid-Metering',
      price: 2500,
      gstPercent: 18,
      options: [{ name: 'SINGLE PHASE', price: 2500 }],
      qty: 1
    },
    {
      key: 'HYBRID_PIT_COVER',
      name: 'PIT COVER',
      category: 'Hybrid-Civil',
      price: 115,
      gstPercent: 18,
      options: [{ name: '1 SET', price: 115 }],
      qty: 3
    },
    {
      key: 'HYBRID_INC',
      name: 'INC',
      category: 'Hybrid-Documentation',
      price: 2500,
      gstPercent: 18,
      options: [{ name: '3', price: 2500 }],
      qty: 3
    },
    {
      key: 'HYBRID_UPCL',
      name: 'UPCL',
      category: 'Hybrid-Documentation',
      price: 3000,
      gstPercent: 0,
      options: [{ name: 'PAPER WORK CHARGES', price: 3000 }],
      qty: 1
    },
    {
      key: 'HYBRID_CIVIL_MATERIAL',
      name: 'CIVIL MATERIAL',
      category: 'Hybrid-Civil',
      price: 500,
      gstPercent: 0,
      options: [{ name: '3', price: 500 }],
      qty: 3
    },
    {
      key: 'HYBRID_TRANSPORT',
      name: 'TRANSPORT',
      category: 'Logistics',
      price: 1000,
      gstPercent: 0,
      options: [{ name: '3', price: 1000 }],
      qty: 3
    }
  ];
}

async function ensureOffGridDefaultsUpserted() {
  try {
    const db = await getDb();
    await ensurePlantTypesSchema(db);
    await ensureMaterialsSchema(db);
    await ensureQuotationTemplatesSchema(db);

    const [tplRows] = await db.execute('SELECT id FROM quotation_templates WHERE code = ? AND is_active = 1 LIMIT 1', ['OFF_GRID']);
    let tplId = Array.isArray(tplRows) ? tplRows?.[0]?.id : null;
    if (!tplId) {
      const idRows = await db.query('SELECT UUID() as id');
      tplId = idRows?.[0]?.[0]?.id;
      await db.execute(
        'INSERT INTO quotation_templates (id, code, name, is_active) VALUES (?, ?, ?, 1)',
        [tplId, 'OFF_GRID', 'Off-Grid Default']
      );
    }

    const defaults = getOffGridDefaultBom();

    for (let i = 0; i < defaults.length; i++) {
      const d = defaults[i];
      const [matRows] = await db.execute(
        'SELECT id FROM materials WHERE name = ? AND category = ? LIMIT 1',
        [d.name, d.category]
      );
      let materialId = Array.isArray(matRows) ? matRows?.[0]?.id : null;
      if (!materialId) {
        const idRows = await db.query('SELECT UUID() as id');
        materialId = idRows?.[0]?.[0]?.id;
        await db.execute(
          'INSERT INTO materials (id, name, category, price, gst_percent, is_active) VALUES (?, ?, ?, ?, ?, 1)',
          [materialId, d.name, d.category, Number(d.price || 0), Number(d.gstPercent || 0)]
        );
      } else {
        await db.execute(
          'UPDATE materials SET price = ?, gst_percent = ?, is_active = 1 WHERE id = ?',
          [Number(d.price || 0), Number(d.gstPercent || 0), materialId]
        );
      }

      let defaultOptionId = null;
      const options = Array.isArray(d.options) ? d.options : [];
      for (let j = 0; j < options.length; j++) {
        const opt = options[j];
        const [optRows] = await db.execute(
          'SELECT id FROM material_options WHERE material_id = ? AND name = ? LIMIT 1',
          [materialId, opt.name]
        );
        let optId = Array.isArray(optRows) ? optRows?.[0]?.id : null;
        if (!optId) {
          const oidRows = await db.query('SELECT UUID() as id');
          optId = oidRows?.[0]?.[0]?.id;
          await db.execute(
            'INSERT INTO material_options (id, material_id, name, price, rate_per_watt, is_active) VALUES (?, ?, ?, ?, ?, 1)',
            [
              optId,
              materialId,
              String(opt.name),
              opt.price == null ? null : Number(opt.price),
              opt.ratePerWatt == null ? null : Number(opt.ratePerWatt)
            ]
          );
        } else {
          await db.execute(
            'UPDATE material_options SET price = ?, rate_per_watt = ?, is_active = 1 WHERE id = ?',
            [opt.price == null ? null : Number(opt.price), opt.ratePerWatt == null ? null : Number(opt.ratePerWatt), optId]
          );
        }
        if (j === 0) defaultOptionId = optId;
      }

      const sortOrder = i * 10;
      const [qtiRows] = await db.execute(
        'SELECT id FROM quotation_template_items WHERE template_id = ? AND material_id = ? LIMIT 1',
        [tplId, materialId]
      );
      const qtiId = Array.isArray(qtiRows) ? qtiRows?.[0]?.id : null;
      if (!qtiId) {
        const qtiIdRows = await db.query('SELECT UUID() as id');
        const newQtiId = qtiIdRows?.[0]?.[0]?.id;
        await db.execute(
          'INSERT INTO quotation_template_items (id, template_id, material_id, option_id, quantity, sort_order, is_active) VALUES (?, ?, ?, ?, ?, ?, 1)',
          [newQtiId, tplId, materialId, defaultOptionId, Number(d.qty || 1), sortOrder]
        );
      } else {
        await db.execute(
          'UPDATE quotation_template_items SET option_id = ?, quantity = ?, sort_order = ?, is_active = 1 WHERE id = ?',
          [defaultOptionId, Number(d.qty || 1), sortOrder, qtiId]
        );
      }
    }
  } catch (e) {
    console.warn('ensureOffGridDefaultsUpserted failed', e);
  }
}

async function ensureHybridDefaultsUpserted() {
  try {
    const db = await getDb();
    await ensurePlantTypesSchema(db);
    await ensureMaterialsSchema(db);
    await ensureQuotationTemplatesSchema(db);

    const [tplRows] = await db.execute('SELECT id FROM quotation_templates WHERE code = ? AND is_active = 1 LIMIT 1', ['HYBRID']);
    let tplId = Array.isArray(tplRows) ? tplRows?.[0]?.id : null;
    if (!tplId) {
      const idRows = await db.query('SELECT UUID() as id');
      tplId = idRows?.[0]?.[0]?.id;
      await db.execute(
        'INSERT INTO quotation_templates (id, code, name, is_active) VALUES (?, ?, ?, 1)',
        [tplId, 'HYBRID', 'Hybrid Default']
      );
    }

    const defaults = getHybridDefaultBom();

    for (let i = 0; i < defaults.length; i++) {
      const d = defaults[i];
      const [matRows] = await db.execute(
        'SELECT id FROM materials WHERE name = ? AND category = ? LIMIT 1',
        [d.name, d.category]
      );
      let materialId = Array.isArray(matRows) ? matRows?.[0]?.id : null;
      if (!materialId) {
        const idRows = await db.query('SELECT UUID() as id');
        materialId = idRows?.[0]?.[0]?.id;
        await db.execute(
          'INSERT INTO materials (id, name, category, price, gst_percent, is_active) VALUES (?, ?, ?, ?, ?, 1)',
          [materialId, d.name, d.category, Number(d.price || 0), Number(d.gstPercent || 0)]
        );
      } else {
        await db.execute(
          'UPDATE materials SET price = ?, gst_percent = ?, is_active = 1 WHERE id = ?',
          [Number(d.price || 0), Number(d.gstPercent || 0), materialId]
        );
      }

      let defaultOptionId = null;
      const options = Array.isArray(d.options) ? d.options : [];
      for (let j = 0; j < options.length; j++) {
        const opt = options[j];
        const [optRows] = await db.execute(
          'SELECT id FROM material_options WHERE material_id = ? AND name = ? LIMIT 1',
          [materialId, opt.name]
        );
        let optId = Array.isArray(optRows) ? optRows?.[0]?.id : null;
        if (!optId) {
          const oidRows = await db.query('SELECT UUID() as id');
          optId = oidRows?.[0]?.[0]?.id;
          await db.execute(
            'INSERT INTO material_options (id, material_id, name, price, rate_per_watt, is_active) VALUES (?, ?, ?, ?, ?, 1)',
            [
              optId,
              materialId,
              String(opt.name),
              opt.price == null ? null : Number(opt.price),
              opt.ratePerWatt == null ? null : Number(opt.ratePerWatt)
            ]
          );
        } else {
          await db.execute(
            'UPDATE material_options SET price = ?, rate_per_watt = ?, is_active = 1 WHERE id = ?',
            [opt.price == null ? null : Number(opt.price), opt.ratePerWatt == null ? null : Number(opt.ratePerWatt), optId]
          );
        }
        if (j === 0) defaultOptionId = optId;
      }

      const sortOrder = i * 10;
      const [qtiRows] = await db.execute(
        'SELECT id FROM quotation_template_items WHERE template_id = ? AND material_id = ? LIMIT 1',
        [tplId, materialId]
      );
      const qtiId = Array.isArray(qtiRows) ? qtiRows?.[0]?.id : null;
      if (!qtiId) {
        const qtiIdRows = await db.query('SELECT UUID() as id');
        const newQtiId = qtiIdRows?.[0]?.[0]?.id;
        await db.execute(
          'INSERT INTO quotation_template_items (id, template_id, material_id, option_id, quantity, sort_order, is_active) VALUES (?, ?, ?, ?, ?, ?, 1)',
          [newQtiId, tplId, materialId, defaultOptionId, Number(d.qty || 1), sortOrder]
        );
      } else {
        await db.execute(
          'UPDATE quotation_template_items SET option_id = ?, quantity = ?, sort_order = ?, is_active = 1 WHERE id = ?',
          [defaultOptionId, Number(d.qty || 1), sortOrder, qtiId]
        );
      }
    }
  } catch (e) {
    console.warn('ensureHybridDefaultsUpserted failed', e);
  }
}

async function resetToExactDefaultBom({ actorUserId }) {
  const pool = await getDb();
  const conn = await pool.getConnection();
  try {
    await ensureMaterialsSchema(conn);
    await ensureQuotationTemplatesSchema(conn);

    await conn.beginTransaction();

    await conn.execute('DELETE FROM quotation_template_items');
    await conn.execute('DELETE FROM quotation_templates');

    await conn.execute('UPDATE material_options SET is_active = 0');
    await conn.execute('UPDATE materials SET is_active = 0');

    const defaults = getExactDefaultBom();
    const materialIdByKey = new Map();
    const optionIdByMaterialKey = new Map();

    for (const d of defaults) {
      const idRows = await conn.query('SELECT UUID() as id');
      const materialId = idRows?.[0]?.[0]?.id;
      await conn.execute(
        'INSERT INTO materials (id, name, category, price, gst_percent, is_active) VALUES (?, ?, ?, ?, ?, 1)',
        [materialId, d.name, d.category, Number(d.price || 0), Number(d.gstPercent || 0)]
      );
      materialIdByKey.set(d.key, materialId);

      const opt = Array.isArray(d.options) && d.options.length > 0 ? d.options[0] : null;
      if (opt) {
        const optIdRows = await conn.query('SELECT UUID() as id');
        const optionId = optIdRows?.[0]?.[0]?.id;
        await conn.execute(
          'INSERT INTO material_options (id, material_id, name, price, rate_per_watt, is_active) VALUES (?, ?, ?, ?, ?, 1)',
          [optionId, materialId, opt.name, opt.price == null ? null : Number(opt.price), null]
        );
        optionIdByMaterialKey.set(d.key, optionId);
      }
    }

    const tplCodes = [
      { code: 'ON_GRID', name: 'On-Grid Default' },
      { code: 'OFF_GRID', name: 'Off-Grid Default' },
      { code: 'COMMERCIAL', name: 'Commercial Default' },
      { code: 'HYBRID', name: 'Hybrid Default' },
      { code: 'ATTA_CHAKKI', name: 'Atta Chakki Default' }
    ];

    for (const tpl of tplCodes) {
      const tplIdRows = await conn.query('SELECT UUID() as id');
      const tplId = tplIdRows?.[0]?.[0]?.id;
      await conn.execute(
        'INSERT INTO quotation_templates (id, code, name, is_active) VALUES (?, ?, ?, 1)',
        [tplId, tpl.code, tpl.name]
      );

      let sortOrder = 0;
      for (const d of defaults) {
        const qtiIdRows = await conn.query('SELECT UUID() as id');
        const qtiId = qtiIdRows?.[0]?.[0]?.id;
        await conn.execute(
          'INSERT INTO quotation_template_items (id, template_id, material_id, option_id, quantity, sort_order, is_active) VALUES (?, ?, ?, ?, ?, ?, 1)',
          [
            qtiId,
            tplId,
            materialIdByKey.get(d.key),
            optionIdByMaterialKey.get(d.key) || null,
            Number(d.qty || 1),
            sortOrder
          ]
        );
        sortOrder += 10;
      }
    }

    await conn.commit();
  } catch (e) {
    try { await conn.rollback(); } catch { }
    throw e;
  } finally {
    conn.release();
  }
}

async function ensureUsersSchema(db) {
  await db.execute(`
    CREATE TABLE IF NOT EXISTS users (
      id CHAR(36) PRIMARY KEY,
      name VARCHAR(120) NOT NULL,
      email VARCHAR(190) NOT NULL UNIQUE,
      password VARCHAR(255) NOT NULL,
      role ENUM('ADMIN','MANAGER','CALLING_TEAM','SALES_PERSON','ACCOUNTS','AGENT','INSTALLER') NOT NULL,
      agent_category VARCHAR(40) NULL,
      agent_categories_json TEXT NULL,
      city VARCHAR(80) NULL,
      state VARCHAR(80) NULL,
      states_json TEXT NULL,
      cities_json TEXT NULL,
      mobile VARCHAR(20) NULL,
      status ENUM('ACTIVE','INACTIVE') NOT NULL DEFAULT 'ACTIVE',
      created_by_user_id CHAR(36) NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    )
  `);

  // Migrations for existing databases (CREATE TABLE does not add new columns)
  await ensureColumnExists(db, {
    tableName: 'users',
    columnName: 'state',
    columnTypeSql: 'VARCHAR(80) NULL'
  });
  await ensureColumnExists(db, {
    tableName: 'users',
    columnName: 'agent_categories_json',
    columnTypeSql: 'TEXT NULL'
  });
  await ensureColumnExists(db, {
    tableName: 'users',
    columnName: 'states_json',
    columnTypeSql: 'TEXT NULL'
  });
  await ensureColumnExists(db, {
    tableName: 'users',
    columnName: 'cities_json',
    columnTypeSql: 'TEXT NULL'
  });
  await ensureColumnExists(db, {
    tableName: 'users',
    columnName: 'mobile',
    columnTypeSql: 'VARCHAR(20) NULL'
  });
}

async function ensureColumnExists(db, { tableName, columnName, columnTypeSql }) {
  const [rows] = await db.execute(
    `SELECT COUNT(*) AS cnt
     FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME = ?
       AND COLUMN_NAME = ?`,
    [tableName, columnName]
  );
  const cnt = Number(Array.isArray(rows) ? rows?.[0]?.cnt : 0);
  if (cnt > 0) return;
  await db.execute(`ALTER TABLE ${tableName} ADD COLUMN ${columnName} ${columnTypeSql}`);
}

async function ensureLocationsSchema(db) {
  await db.execute(`
    CREATE TABLE IF NOT EXISTS locations (
      id CHAR(36) PRIMARY KEY,
      state VARCHAR(80) NOT NULL,
      city VARCHAR(80) NOT NULL,
      team_id CHAR(36) NULL,
      team_name VARCHAR(140) NULL,
      is_active TINYINT(1) NOT NULL DEFAULT 1,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE KEY uniq_state_city (state, city)
    )
  `);

  await ensureColumnExists(db, {
    tableName: 'locations',
    columnName: 'team_id',
    columnTypeSql: 'CHAR(36) NULL'
  });
  await ensureColumnExists(db, {
    tableName: 'locations',
    columnName: 'team_name',
    columnTypeSql: 'VARCHAR(140) NULL'
  });
}

async function ensureTeamsSchema(db) {
  await db.execute(`
    CREATE TABLE IF NOT EXISTS teams (
      id CHAR(36) PRIMARY KEY,
      name VARCHAR(140) NOT NULL,
      state VARCHAR(80) NULL,
      city VARCHAR(80) NOT NULL,
      is_active TINYINT(1) NOT NULL DEFAULT 1,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await ensureColumnExists(db, {
    tableName: 'teams',
    columnName: 'state',
    columnTypeSql: 'VARCHAR(80) NULL'
  });

  await db.execute(`
    CREATE TABLE IF NOT EXISTS team_members (
      team_id CHAR(36) NOT NULL,
      user_id CHAR(36) NOT NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (team_id, user_id),
      CONSTRAINT fk_team_members_team FOREIGN KEY (team_id) REFERENCES teams(id) ON DELETE CASCADE,
      CONSTRAINT fk_team_members_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `);
}

async function ensureProjectsStoreSchema(db) {
  await db.execute(`
    CREATE TABLE IF NOT EXISTS projects_store (
      id CHAR(36) PRIMARY KEY,
      project_code VARCHAR(40) NOT NULL UNIQUE,
      workflow_type ENUM('NON_LOAN','LOAN','CASH') NOT NULL,
      state ENUM('Uttarakhand','Uttar Pradesh') NOT NULL,
      customer_name VARCHAR(160) NOT NULL,
      payload JSON NOT NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    )
  `);
}

async function ensureLeadsSchema(db) {
  await db.execute(`
    CREATE TABLE IF NOT EXISTS leads (
      id CHAR(36) PRIMARY KEY,
      lead_code VARCHAR(40) NOT NULL UNIQUE,
      name VARCHAR(160) NOT NULL,
      phone VARCHAR(30) NOT NULL,
      city VARCHAR(80) NULL,
      team_id CHAR(36) NULL,
      source VARCHAR(80) NULL,
      status ENUM('NEW','CONTACTED','QUALIFIED','LOST') NOT NULL DEFAULT 'NEW',
      notes TEXT NULL,
      next_follow_up_at DATETIME NULL,
      created_by_user_id CHAR(36) NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    )
  `);

  await ensureColumnExists(db, {
    tableName: 'leads',
    columnName: 'team_id',
    columnTypeSql: 'CHAR(36) NULL'
  });
}

async function ensureMaterialsSchema(db) {
  await db.execute(`
    CREATE TABLE IF NOT EXISTS materials (
      id CHAR(36) PRIMARY KEY,
      name VARCHAR(200) NOT NULL,
      category VARCHAR(80) NOT NULL,
      price DECIMAL(12,2) NOT NULL,
      gst_percent DECIMAL(5,2) NOT NULL,
      is_active TINYINT(1) NOT NULL DEFAULT 1,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await db.execute(`
    CREATE TABLE IF NOT EXISTS material_options (
      id CHAR(36) PRIMARY KEY,
      material_id CHAR(36) NOT NULL,
      name VARCHAR(120) NOT NULL,
      is_active TINYINT(1) NOT NULL DEFAULT 1,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT fk_material_options_material
        FOREIGN KEY (material_id) REFERENCES materials(id)
        ON DELETE CASCADE
    )
  `);

  // Backward-compatible schema upgrades (ignore errors if columns already exist)
  try { await db.execute('ALTER TABLE material_options ADD COLUMN price DECIMAL(12,2) NULL'); } catch { }
  try { await db.execute('ALTER TABLE material_options ADD COLUMN rate_per_watt DECIMAL(10,2) NULL'); } catch { }
}

async function ensureQuotationTemplatesSchema(db) {
  await db.execute(`
    CREATE TABLE IF NOT EXISTS quotation_templates (
      id CHAR(36) PRIMARY KEY,
      code ENUM('ON_GRID','OFF_GRID','HYBRID','ATTA_CHAKKI') NOT NULL UNIQUE,
      name VARCHAR(120) NOT NULL,
      is_active TINYINT(1) NOT NULL DEFAULT 1,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await db.execute(`
    CREATE TABLE IF NOT EXISTS quotation_template_items (
      id CHAR(36) PRIMARY KEY,
      template_id CHAR(36) NOT NULL,
      material_id CHAR(36) NOT NULL,
      option_id CHAR(36) NULL,
      quantity DECIMAL(12,3) NOT NULL DEFAULT 1,
      sort_order INT NOT NULL DEFAULT 0,
      is_active TINYINT(1) NOT NULL DEFAULT 1,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT fk_qti_template FOREIGN KEY (template_id) REFERENCES quotation_templates(id) ON DELETE CASCADE,
      CONSTRAINT fk_qti_material FOREIGN KEY (material_id) REFERENCES materials(id) ON DELETE RESTRICT,
      CONSTRAINT fk_qti_option FOREIGN KEY (option_id) REFERENCES material_options(id) ON DELETE SET NULL
    )
  `);
}

function getJwtSecret() {
  return requireEnvOptional('JWT_SECRET', 'dev_secret_change_me');
}

function signToken(user) {
  return jwt.sign(
    {
      sub: user.id,
      role: user.role,
      name: user.name,
      agentCategory: user.agent_category || null,
      agentCategories: (() => {
        try {
          const arr = user.agent_categories_json ? JSON.parse(String(user.agent_categories_json)) : [];
          return Array.isArray(arr) ? arr : [];
        } catch {
          return [];
        }
      })()
    },
    getJwtSecret(),
    { expiresIn: '7d' }
  );
}

function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase();
}

function authRequired(req, res, next) {
  const header = String(req.headers.authorization || '');
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (!token) {
    res.status(401).json({ error: 'Missing Authorization Bearer token' });
    return;
  }
  try {
    req.user = jwt.verify(token, getJwtSecret());
    next();
  } catch (e) {
    res.status(401).json({ error: 'Invalid token' });
  }
}

function adminOnly(req, res, next) {
  if (req.user?.role !== 'ADMIN') {
    res.status(403).json({ error: 'Admin only' });
    return;
  }
  next();
}

function adminOrManager(req, res, next) {
  if (req.user?.role !== 'ADMIN' && req.user?.role !== 'MANAGER') {
    res.status(403).json({ error: 'Admin or Manager only' });
    return;
  }
  next();
}

function callingOrAdminOrManager(req, res, next) {
  if (req.user?.role !== 'CALLING_TEAM' && req.user?.role !== 'ADMIN' && req.user?.role !== 'MANAGER') {
    res.status(403).json({ error: 'Calling Team, Admin or Manager only' });
    return;
  }
  next();
}

function isAllowedLeadSource(source) {
  const allowed = [
    'Ads (AICC / Agency)',
    'Reference',
    'Organic',
    'Newspaper',
    'Indiamart',
    'Justdial',
    'Other'
  ];
  if (!source) return true;
  return allowed.includes(String(source));
}

function getDriveClient() {
  const raw = requireEnv('GOOGLE_SERVICE_ACCOUNT_JSON');
  const credentials = JSON.parse(raw);

  const auth = new google.auth.JWT({
    email: credentials.client_email,
    key: credentials.private_key,
    scopes: ['https://www.googleapis.com/auth/drive']
  });

  return google.drive({ version: 'v3', auth });
}

async function findFolderByName({ drive, parentId, name }) {
  const q = [
    "mimeType = 'application/vnd.google-apps.folder'",
    `name = '${name.replaceAll("'", "\\'")}'`,
    'trashed = false'
  ];
  if (parentId) q.push(`'${parentId}' in parents`);

  const res = await drive.files.list({
    q: q.join(' and '),
    fields: 'files(id, name)'
  });

  return res.data.files?.[0] || null;
}

async function createFolder({ drive, parentId, name }) {
  const res = await drive.files.create({
    requestBody: {
      name,
      mimeType: 'application/vnd.google-apps.folder',
      parents: parentId ? [parentId] : undefined
    },
    fields: 'id, name'
  });

  return res.data;
}

async function ensureFolder({ drive, parentId, name }) {
  const existing = await findFolderByName({ drive, parentId, name });
  if (existing?.id) return { folderId: existing.id };
  const created = await createFolder({ drive, parentId, name });
  return { folderId: created.id };
}

app.use('/api/team-members', teamMembersRouter);
app.use('/api', MiscChargesRouter);
app.use('/api', CapacitiesRouter);

app.get('/api/health', (req, res) => {
  res.json({ ok: true });
});

// --------------------------
// MySQL bootstrap (creates minimal tables if missing)
// --------------------------
app.post('/api/admin/bootstrap', authRequired, adminOnly, async (req, res) => {
  try {
    const db = await getDb();

    await ensureUsersSchema(db);
    await ensureProjectsStoreSchema(db);
    await ensureTeamsSchema(db);

    await db.execute(`
      CREATE TABLE IF NOT EXISTS materials (
        id CHAR(36) PRIMARY KEY,
        name VARCHAR(200) NOT NULL,
        category VARCHAR(80) NOT NULL,
        price DECIMAL(12,2) NOT NULL,
        gst_percent DECIMAL(5,2) NOT NULL,
        is_active TINYINT(1) NOT NULL DEFAULT 1,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `);

    await db.execute(`
      CREATE TABLE IF NOT EXISTS material_options (
        id CHAR(36) PRIMARY KEY,
        material_id CHAR(36) NOT NULL,
        name VARCHAR(120) NOT NULL,
        is_active TINYINT(1) NOT NULL DEFAULT 1,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT fk_material_options_material
          FOREIGN KEY (material_id) REFERENCES materials(id)
          ON DELETE CASCADE
      )
    `);

    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: String(e?.message || e) });
  }
});

// --------------------------
// Street Light Types Master
// --------------------------
app.get('/api/street-light-types', authRequired, async (req, res) => {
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

app.post('/api/admin/street-light-types', authRequired, adminOnly, async (req, res) => {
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

app.put('/api/admin/street-light-types/:id', authRequired, adminOnly, async (req, res) => {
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

app.post('/api/admin/material-defaults/reset', authRequired, adminOnly, async (req, res) => {
  try {
    await resetToExactDefaultBom({ actorUserId: req.user?.sub });
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: String(e?.message || e) });
  }
});

app.post('/api/admin/material-defaults/off-grid/upsert', authRequired, adminOnly, async (req, res) => {
  try {
    await ensureOffGridDefaultsUpserted();

    const db = await getDb();
    await ensureMaterialsSchema(db);
    await ensureQuotationTemplatesSchema(db);

    const [matCntRows] = await db.execute('SELECT COUNT(*) AS cnt FROM materials WHERE category LIKE "OffGrid-%"');
    const [optCntRows] = await db.execute(
      'SELECT COUNT(*) AS cnt FROM material_options mo JOIN materials m ON m.id = mo.material_id WHERE m.category LIKE "OffGrid-%"'
    );
    const [tplRows] = await db.execute('SELECT id FROM quotation_templates WHERE code = ? LIMIT 1', ['OFF_GRID']);
    const tplId = Array.isArray(tplRows) ? tplRows?.[0]?.id : null;
    let tplItemCount = 0;
    if (tplId) {
      const [itemCntRows] = await db.execute(
        'SELECT COUNT(*) AS cnt FROM quotation_template_items WHERE template_id = ? AND is_active = 1',
        [tplId]
      );
      tplItemCount = Number(Array.isArray(itemCntRows) ? itemCntRows?.[0]?.cnt : 0);
    }

    res.json({
      ok: true, counts: {
        offGridMaterials: Number(Array.isArray(matCntRows) ? matCntRows?.[0]?.cnt : 0),
        offGridOptions: Number(Array.isArray(optCntRows) ? optCntRows?.[0]?.cnt : 0),
        offGridTemplateItems: tplItemCount
      }
    });
  } catch (e) {
    res.status(500).json({ error: String(e?.message || e) });
  }
});

app.post('/api/quotation-templates/:code/set-default-options', authRequired, adminOrManager, async (req, res) => {
  try {
    const code = String(req.params.code || '').toUpperCase();
    const db = await getDb();
    await ensurePlantTypesSchema(db);
    const [ptRows] = await db.execute('SELECT 1 AS ok FROM plant_types WHERE code = ? AND is_active = 1 LIMIT 1', [code]);
    const isAllowed = Array.isArray(ptRows) && Boolean(ptRows[0]?.ok);
    if (!isAllowed) {
      res.status(400).json({ error: 'Invalid template code' });
      return;
    }

    const items = Array.isArray(req.body?.items) ? req.body.items : [];
    const normalized = items
      .map((x) => ({ materialId: String(x?.materialId || ''), optionId: x?.optionId ? String(x.optionId) : null }))
      .filter((x) => Boolean(x.materialId));

    await ensureMaterialsSchema(db);
    await ensureQuotationTemplatesSchema(db);

    const [tplRows] = await db.execute(
      'SELECT id FROM quotation_templates WHERE code = ? AND is_active = 1 LIMIT 1',
      [code]
    );
    const tpl = Array.isArray(tplRows) ? tplRows[0] : null;
    if (!tpl?.id) {
      res.status(404).json({ error: 'Template not found' });
      return;
    }

    for (const row of normalized) {
      await db.execute(
        'UPDATE quotation_template_items SET option_id = ? WHERE template_id = ? AND material_id = ?',
        [row.optionId, tpl.id, row.materialId]
      );
    }

    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: String(e?.message || e) });
  }
});

// --------------------------
// Auth
// --------------------------
app.post('/api/auth/login', async (req, res) => {
  try {
    const { email, password } = req.body || {};
    if (!email || !password) {
      res.status(400).json({ error: 'email and password are required' });
      return;
    }
    const normalizedEmail = normalizeEmail(email);
    const db = await getDb();
    await ensureUsersSchema(db);
    const [rows] = await db.execute(
      'SELECT id, name, email, password, role, agent_category, status FROM users WHERE email = ? LIMIT 1',
      [normalizedEmail]
    );
    const user = Array.isArray(rows) ? rows[0] : null;
    if (!user) {
      res.status(401).json({ error: 'User not found' });
      return;
    }
    if (user.status !== 'ACTIVE') {
      res.status(401).json({ error: 'User is inactive' });
      return;
    }
    const ok = await bcrypt.compare(String(password), String(user.password || ''));
    if (!ok) {
      res.status(401).json({ error: 'Incorrect password' });
      return;
    }
    const token = signToken(user);
    res.json({
      token,
      user: {
        id: user.id,
        name: user.name,
        role: user.role,
        agentCategory: user.agent_category || undefined
      }
    });
  } catch (e) {
    res.status(500).json({ error: String(e?.message || e) });
  }
});

// --------------------------
// Admin: create users
// --------------------------
app.post('/api/admin/users', authRequired, adminOnly, async (req, res) => {
  try {
    const { name, email, password, role, agentCategory, agentCategories, city, state, mobile, teamId, teamIds, states, cities } = req.body || {};
    if (!name || !email || !password || !role) {
      res.status(400).json({ error: 'name, email, password, role are required' });
      return;
    }
    const normalizedEmail = normalizeEmail(email);
    const db = await getDb();
    await ensureUsersSchema(db);
    await ensureTeamsSchema(db);
    const passwordHash = await bcrypt.hash(String(password), 10);

    const agentCategoriesArr = Array.isArray(agentCategories)
      ? agentCategories.map(x => String(x || '').trim()).filter(Boolean)
      : (agentCategory ? [String(agentCategory).trim()].filter(Boolean) : []);
    const legacyAgentCategory = agentCategoriesArr[0] || (agentCategory ? String(agentCategory).trim() : '') || null;

    const statesArr = Array.isArray(states)
      ? states.map(x => String(x || '').trim()).filter(Boolean)
      : (state ? [String(state).trim()].filter(Boolean) : []);
    const citiesArr = Array.isArray(cities)
      ? cities.map(x => String(x || '').trim()).filter(Boolean)
      : (city ? [String(city).trim()].filter(Boolean) : []);

    const legacyState = statesArr[0] || (state ? String(state).trim() : '') || null;
    const legacyCity = citiesArr[0] || (city ? String(city).trim() : '') || null;

    const teamIdsArr = Array.isArray(teamIds)
      ? teamIds.map(x => String(x || '').trim()).filter(Boolean)
      : (teamId ? [String(teamId).trim()].filter(Boolean) : []);

    const idRows = await db.query('SELECT UUID() as id');
    const id = idRows?.[0]?.[0]?.id;

    await db.execute(
      'INSERT INTO users (id, name, email, password, role, agent_category, agent_categories_json, city, state, states_json, cities_json, mobile, status, created_by_user_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, \'ACTIVE\', ?)',
      [
        id,
        name,
        normalizedEmail,
        passwordHash,
        role,
        legacyAgentCategory,
        agentCategoriesArr.length ? JSON.stringify(agentCategoriesArr) : null,
        legacyCity || null,
        legacyState || null,
        statesArr.length ? JSON.stringify(statesArr) : null,
        citiesArr.length ? JSON.stringify(citiesArr) : null,
        mobile || null,
        req.user.sub
      ]
    );

    if (teamIdsArr.length) {
      for (const tid of teamIdsArr) {
        const [teamRows] = await db.execute('SELECT 1 AS ok FROM teams WHERE id = ? AND is_active = 1 LIMIT 1', [tid]);
        const exists = Array.isArray(teamRows) && Boolean(teamRows[0]?.ok);
        if (exists) {
          await db.execute('INSERT IGNORE INTO team_members (team_id, user_id) VALUES (?, ?)', [tid, id]);
        }
      }
    }

    res.json({ ok: true, id });
  } catch (e) {
    res.status(500).json({ error: String(e?.message || e) });
  }
});

app.put('/api/admin/users/:id', authRequired, adminOnly, async (req, res) => {
  try {
    const { id } = req.params;
    const { name, email, role, agentCategory, agentCategories, city, state, mobile, status, password, teamIds, states, cities } = req.body || {};
    const db = await getDb();
    await ensureUsersSchema(db);

    // teamIds: if provided, we will sync team_members rows to exactly match it
    const teamIdsArr = Array.isArray(teamIds)
      ? teamIds.map(x => String(x || '').trim()).filter(Boolean)
      : null;

    const statesArr = Array.isArray(states)
      ? states.map(x => String(x || '').trim()).filter(Boolean)
      : null;
    const citiesArr = Array.isArray(cities)
      ? cities.map(x => String(x || '').trim()).filter(Boolean)
      : null;

    const agentCategoriesArr = Array.isArray(agentCategories)
      ? agentCategories.map(x => String(x || '').trim()).filter(Boolean)
      : null;

    const updates = [];
    const params = [];

    if (name !== undefined) {
      updates.push('name = ?');
      params.push(String(name));
    }
    if (email !== undefined) {
      updates.push('email = ?');
      params.push(email ? normalizeEmail(email) : null);
    }
    if (role !== undefined) {
      updates.push('role = ?');
      params.push(String(role));
    }
    if (agentCategory !== undefined) {
      updates.push('agent_category = ?');
      params.push(agentCategory ? String(agentCategory) : null);
    }
    if (agentCategoriesArr !== null) {
      updates.push('agent_categories_json = ?');
      params.push(agentCategoriesArr.length ? JSON.stringify(agentCategoriesArr) : null);
      updates.push('agent_category = ?');
      params.push(agentCategoriesArr[0] ? String(agentCategoriesArr[0]) : null);
    }
    if (city !== undefined) {
      updates.push('city = ?');
      params.push(city ? String(city) : null);
    }
    if (state !== undefined) {
      updates.push('state = ?');
      params.push(state ? String(state) : null);
    }
    if (statesArr !== null) {
      updates.push('states_json = ?');
      params.push(statesArr.length ? JSON.stringify(statesArr) : null);
      // keep legacy state in sync for existing UI/exports
      updates.push('state = ?');
      params.push(statesArr[0] ? String(statesArr[0]) : null);
    }
    if (citiesArr !== null) {
      updates.push('cities_json = ?');
      params.push(citiesArr.length ? JSON.stringify(citiesArr) : null);
      updates.push('city = ?');
      params.push(citiesArr[0] ? String(citiesArr[0]) : null);
    }
    if (mobile !== undefined) {
      updates.push('mobile = ?');
      params.push(mobile ? String(mobile) : null);
    }
    if (status !== undefined) {
      updates.push('status = ?');
      params.push(status === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE');
    }
    if (password) {
      const passwordHash = await bcrypt.hash(String(password), 10);
      updates.push('password = ?');
      params.push(passwordHash);
    }

    if (updates.length === 0) {
      res.status(400).json({ error: 'No fields to update' });
      return;
    }

    params.push(id);
    await db.execute(`UPDATE users SET ${updates.join(', ')} WHERE id = ?`, params);

    if (teamIdsArr !== null) {
      await ensureTeamsSchema(db);
      await db.execute('DELETE FROM team_members WHERE user_id = ?', [id]);
      for (const tid of teamIdsArr) {
        const [teamRows] = await db.execute('SELECT 1 AS ok FROM teams WHERE id = ? AND is_active = 1 LIMIT 1', [tid]);
        const exists = Array.isArray(teamRows) && Boolean(teamRows[0]?.ok);
        if (exists) {
          await db.execute('INSERT IGNORE INTO team_members (team_id, user_id) VALUES (?, ?)', [tid, id]);
        }
      }
    }
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: String(e?.message || e) });
  }
});

app.get('/api/admin/users', authRequired, adminOnly, async (req, res) => {
  try {
    const db = await getDb();
    await ensureUsersSchema(db);
    await ensureTeamsSchema(db);
    const [rows] = await db.execute(
      'SELECT id, name, email, role, agent_category AS agentCategory, agent_categories_json AS agentCategoriesJson, city, state, states_json AS statesJson, cities_json AS citiesJson, mobile, status, created_at AS createdAt FROM users ORDER BY created_at DESC'
    );
    const users = Array.isArray(rows) ? rows : [];
    const userIds = users.map(u => String(u.id)).filter(Boolean);
    let teamRows = [];
    if (userIds.length) {
      const placeholders = userIds.map(() => '?').join(',');
      const [tr] = await db.execute(
        `SELECT user_id AS userId, team_id AS teamId FROM team_members WHERE user_id IN (${placeholders})`,
        userIds
      );
      teamRows = Array.isArray(tr) ? tr : [];
    }
    const teamIdsByUser = new Map();
    for (const r of teamRows) {
      const uid = String(r.userId || '');
      const tid = String(r.teamId || '');
      if (!uid || !tid) continue;
      if (!teamIdsByUser.has(uid)) teamIdsByUser.set(uid, []);
      teamIdsByUser.get(uid).push(tid);
    }

    const normalized = users.map(u => {
      let states = [];
      let cities = [];
      let agentCategories = [];
      try {
        states = u.statesJson ? JSON.parse(String(u.statesJson)) : [];
      } catch { states = []; }
      try {
        cities = u.citiesJson ? JSON.parse(String(u.citiesJson)) : [];
      } catch { cities = []; }
      try {
        agentCategories = u.agentCategoriesJson ? JSON.parse(String(u.agentCategoriesJson)) : [];
      } catch { agentCategories = []; }
      return {
        ...u,
        states: Array.isArray(states) ? states : [],
        cities: Array.isArray(cities) ? cities : [],
        agentCategories: Array.isArray(agentCategories) ? agentCategories : [],
        teamIds: teamIdsByUser.get(String(u.id)) || []
      };
    });
    res.json({ users: normalized });
  } catch (e) {
    res.status(500).json({ error: String(e?.message || e) });
  }
});

// --------------------------
// Admin: Locations (State + City master)
// --------------------------
app.get('/api/admin/locations', authRequired, adminOnly, async (req, res) => {
  try {
    const db = await getDb();
    await ensureLocationsSchema(db);
    const [rows] = await db.execute(
      'SELECT id, state, city, team_id AS teamId, team_name AS teamName, is_active AS isActive FROM locations ORDER BY state ASC, city ASC'
    );
    res.json({ locations: rows });
  } catch (e) {
    res.status(500).json({ error: 'Failed to load locations.' });
  }
});

// Read-only: Locations master for all authenticated users
app.get('/api/locations', authRequired, async (req, res) => {
  try {
    const db = await getDb();
    await ensureLocationsSchema(db);
    const [rows] = await db.execute(
      'SELECT id, state, city, team_id AS teamId, team_name AS teamName FROM locations WHERE is_active = 1 ORDER BY state ASC, city ASC'
    );
    res.json({ locations: rows });
  } catch (e) {
    res.status(500).json({ error: 'Failed to load locations.' });
  }
});

app.post('/api/admin/locations', authRequired, adminOnly, async (req, res) => {
  try {
    const { state, city, teamName } = req.body || {};
    if (!state || !city) {
      res.status(400).json({ error: 'State and City are required.' });
      return;
    }

    const db = await getDb();
    await ensureLocationsSchema(db);

    let teamId = null;
    const safeTeamName = String(teamName || '').trim();
    if (safeTeamName) {
      await ensureTeamsSchema(db);
      const existing = await db.execute('SELECT id FROM teams WHERE name = ? AND city = ? LIMIT 1', [safeTeamName, city]);
      const existingId = existing?.[0]?.[0]?.id;
      if (existingId) {
        teamId = existingId;
      } else {
        const idRows = await db.query('SELECT UUID() as id');
        teamId = idRows?.[0]?.[0]?.id;
        await db.execute(
          'INSERT INTO teams (id, name, state, city, is_active) VALUES (?, ?, ?, ?, 1)',
          [teamId, safeTeamName, state ? String(state) : null, city]
        );
      }
    }

    const idRows = await db.query('SELECT UUID() as id');
    const id = idRows?.[0]?.[0]?.id;
    await db.execute(
      'INSERT INTO locations (id, state, city, team_id, team_name, is_active) VALUES (?, ?, ?, ?, ?, 1)',
      [id, state, city, teamId, safeTeamName || null]
    );

    res.json({ ok: true });
  } catch (e) {
    if (String(e?.message || '').includes('Duplicate')) {
      res.status(400).json({ error: 'This city already exists under the selected state.' });
      return;
    }
    res.status(500).json({ error: 'Failed to create location.' });
  }
});

app.put('/api/admin/locations/:id', authRequired, adminOnly, async (req, res) => {
  try {
    const { id } = req.params;
    const { state, city, isActive, teamName } = req.body || {};
    if (!id) return res.status(400).json({ error: 'Missing location id' });
    if (!state || !city) {
      return res.status(400).json({ error: 'State and City are required.' });
    }

    const db = await getDb();
    await ensureLocationsSchema(db);

    let teamId = null;
    const safeTeamName = String(teamName || '').trim();
    if (safeTeamName) {
      await ensureTeamsSchema(db);
      const existing = await db.execute('SELECT id FROM teams WHERE name = ? AND city = ? LIMIT 1', [safeTeamName, String(city)]);
      const existingId = existing?.[0]?.[0]?.id;
      if (existingId) {
        teamId = existingId;
      } else {
        const idRows = await db.query('SELECT UUID() as id');
        teamId = idRows?.[0]?.[0]?.id;
        await db.execute(
          'INSERT INTO teams (id, name, state, city, is_active) VALUES (?, ?, ?, ?, 1)',
          [teamId, safeTeamName, state ? String(state) : null, String(city)]
        );
      }
    }

    await db.execute(
      'UPDATE locations SET state = ?, city = ?, team_id = ?, team_name = ?, is_active = ? WHERE id = ?',
      [String(state), String(city), teamId, safeTeamName || null, isActive ? 1 : 0, String(id)]
    );

    res.json({ ok: true });
  } catch (e) {
    if (String(e?.message || '').includes('Duplicate')) {
      res.status(400).json({ error: 'This city already exists under the selected state.' });
      return;
    }
    res.status(500).json({ error: String(e?.message || e) });
  }
});

app.patch('/api/admin/locations/:id/disable', authRequired, adminOnly, async (req, res) => {
  try {
    const { id } = req.params;
    const db = await getDb();
    await ensureLocationsSchema(db);
    await db.execute('UPDATE locations SET is_active = 0 WHERE id = ?', [id]);
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: String(e?.message || e) });
  }
});

app.delete('/api/admin/locations/:id', authRequired, adminOnly, async (req, res) => {
  try {
    const { id } = req.params;
    const db = await getDb();
    await ensureLocationsSchema(db);
    await db.execute('DELETE FROM locations WHERE id = ?', [String(id)]);
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: String(e?.message || e) });
  }
});

app.patch('/api/admin/users/:id/disable', authRequired, adminOnly, async (req, res) => {
  try {
    const { id } = req.params;
    const db = await getDb();
    await ensureUsersSchema(db);
    await db.execute('UPDATE users SET status = \'INACTIVE\' WHERE id = ?', [id]);
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: String(e?.message || e) });
  }
});

app.delete('/api/admin/users/:id', authRequired, adminOnly, async (req, res) => {
  try {
    const { id } = req.params;
    const db = await getDb();
    await ensureUsersSchema(db);
    await ensureTeamsSchema(db);

    // Remove from teams first to satisfy FK constraints.
    await db.execute('DELETE FROM team_members WHERE user_id = ?', [String(id)]);
    await db.execute('DELETE FROM users WHERE id = ?', [String(id)]);

    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: String(e?.message || e) });
  }
});

// --------------------------
// Admin: Teams (city-wise)
// --------------------------
app.get('/api/admin/teams', authRequired, adminOnly, async (req, res) => {
  try {
    const db = await getDb();
    await ensureUsersSchema(db);
    await ensureTeamsSchema(db);
    const [teams] = await db.execute(
      'SELECT id, name, state, city, is_active AS isActive, created_at AS createdAt FROM teams ORDER BY created_at DESC'
    );
    const [members] = await db.execute(
      'SELECT tm.team_id AS teamId, u.id AS userId, u.name, u.role, u.agent_category AS agentCategory, t.city, u.status FROM team_members tm JOIN users u ON u.id = tm.user_id LEFT JOIN teams t ON t.id = tm.team_id ORDER BY u.name ASC'
    );
    res.json({ teams, members });
  } catch (e) {
    res.status(500).json({ error: String(e?.message || e) });
  }
});

// Read-only: teams list for all authenticated users (no members)
app.get('/api/teams', authRequired, async (req, res) => {
  try {
    const db = await getDb();
    await ensureTeamsSchema(db);
    const [teams] = await db.execute(
      'SELECT id, name, state, city, is_active AS isActive, created_at AS createdAt FROM teams WHERE is_active = 1 ORDER BY created_at DESC'
    );
    res.json({ teams });
  } catch (e) {
    res.status(500).json({ error: String(e?.message || e) });
  }
});

// Read-only: team members for authenticated users (used for role dropdowns)
app.get('/api/teams/:id/members', authRequired, async (req, res) => {
  try {
    const { id } = req.params;
    const db = await getDb();
    await ensureUsersSchema(db);
    await ensureTeamsSchema(db);
    const [members] = await db.execute(
      'SELECT tm.team_id AS teamId, u.id AS userId, u.name, u.role, u.agent_category AS agentCategory, t.city, u.status FROM team_members tm JOIN users u ON u.id = tm.user_id LEFT JOIN teams t ON t.id = tm.team_id WHERE tm.team_id = ? ORDER BY u.name ASC',
      [id]
    );
    res.json({ members });
  } catch (e) {
    res.status(500).json({ error: String(e?.message || e) });
  }
});

app.post('/api/admin/teams', authRequired, adminOnly, async (req, res) => {
  try {
    const { name, city, state } = req.body || {};
    if (!name || !city || !state) {
      return res.status(400).json({ error: 'name, city, and state are required' });
    }
    const db = await getDb();
    await ensureUsersSchema(db);
    await ensureTeamsSchema(db);
    const idRows = await db.query('SELECT UUID() as id');
    const id = idRows?.[0]?.[0]?.id;
    await db.execute(
      'INSERT INTO teams (id, name, state, city, is_active) VALUES (?, ?, ?, ?, 1)',
      [id, String(name), String(state), String(city)]
    );
    res.json({ ok: true, id });
  } catch (e) {
    res.status(500).json({ error: String(e?.message || e) });
  }
});

app.put('/api/admin/teams/:id', authRequired, adminOnly, async (req, res) => {
  try {
    const { id } = req.params;
    const { name, city, state, isActive } = req.body || {};
    const db = await getDb();
    await ensureUsersSchema(db);
    await ensureTeamsSchema(db);
    await db.execute(
      'UPDATE teams SET name = ?, state = ?, city = ?, is_active = ? WHERE id = ?',
      [String(name), state ? String(state) : null, String(city), isActive ? 1 : 0, id]
    );
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: String(e?.message || e) });
  }
});

app.put('/api/admin/teams/:id/members', authRequired, adminOnly, async (req, res) => {
  try {
    const { id } = req.params;
    const { userIds } = req.body || {};
    const list = Array.isArray(userIds) ? userIds.map(String) : [];
    const db = await getDb();
    await ensureUsersSchema(db);
    await ensureTeamsSchema(db);

    await db.execute('DELETE FROM team_members WHERE team_id = ?', [id]);
    for (const uid of list) {
      await db.execute('INSERT INTO team_members (team_id, user_id) VALUES (?, ?)', [id, uid]);
    }
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: String(e?.message || e) });
  }
});

// --------------------------
// Materials Master
// --------------------------
app.get('/api/materials', authRequired, async (req, res) => {
  try {
    res.removeHeader('Last-Modified');
    res.setHeader('ETag', `noetag-${Date.now()}`);
    const db = await getDb();
    await ensureMaterialsSchema(db);
    const [rows] = await db.execute(
      'SELECT id, name, category, price, gst_percent AS gstPercent, is_active AS isActive FROM materials ORDER BY created_at DESC'
    );
    const [optRows] = await db.execute(
      'SELECT id, material_id AS materialId, name, price, rate_per_watt AS ratePerWatt, is_active AS isActive FROM material_options ORDER BY created_at DESC'
    );
    res.status(200).json({ materials: rows, options: optRows });
  } catch (e) {
    res.status(500).json({ error: String(e?.message || e) });
  }
});

app.post('/api/materials', authRequired, adminOnly, async (req, res) => {
  try {
    const { name, category, price, gstPercent } = req.body || {};
    if (!name || !category) {
      res.status(400).json({ error: 'name and category are required' });
      return;
    }
    const db = await getDb();
    await ensureMaterialsSchema(db);
    const idRows = await db.query('SELECT UUID() as id');
    const id = idRows?.[0]?.[0]?.id;
    await db.execute(
      'INSERT INTO materials (id, name, category, price, gst_percent, is_active) VALUES (?, ?, ?, ?, ?, 1)',
      [id, String(name), String(category), Number(price || 0), Number(gstPercent || 0)]
    );
    res.json({ ok: true, id });
  } catch (e) {
    res.status(500).json({ error: String(e?.message || e) });
  }
});

app.put('/api/materials/:id', authRequired, adminOnly, async (req, res) => {
  try {
    const { id } = req.params;
    const { name, category, price, gstPercent, isActive } = req.body || {};
    const db = await getDb();
    await ensureMaterialsSchema(db);
    await db.execute(
      'UPDATE materials SET name = ?, category = ?, price = ?, gst_percent = ?, is_active = ? WHERE id = ?',
      [String(name), String(category), Number(price || 0), Number(gstPercent || 0), isActive ? 1 : 0, id]
    );
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: String(e?.message || e) });
  }
});

app.post('/api/materials/:id/options', authRequired, adminOnly, async (req, res) => {
  try {
    const { id } = req.params;
    const { name, price, ratePerWatt } = req.body || {};
    if (!name) {
      res.status(400).json({ error: 'name is required' });
      return;
    }
    const db = await getDb();
    await ensureMaterialsSchema(db);
    const idRows = await db.query('SELECT UUID() as id');
    const optId = idRows?.[0]?.[0]?.id;
    await db.execute(
      'INSERT INTO material_options (id, material_id, name, price, rate_per_watt, is_active) VALUES (?, ?, ?, ?, ?, 1)',
      [optId, id, String(name), price == null ? null : Number(price), ratePerWatt == null ? null : Number(ratePerWatt)]
    );
    res.json({ ok: true, id: optId });
  } catch (e) {
    res.status(500).json({ error: String(e?.message || e) });
  }
});

// --------------------------
// Plant Types Master
// --------------------------
app.get('/api/plant-types', authRequired, async (req, res) => {
  try {
    res.removeHeader('Last-Modified');
    res.setHeader('ETag', `noetag-${Date.now()}`);
    const db = await getDb();
    await ensurePlantTypesSchema(db);
    const [rows] = await db.execute('SELECT id, code, name, is_active AS isActive FROM plant_types ORDER BY created_at ASC');
    res.status(200).json({ plantTypes: rows });
  } catch (e) {
    res.status(500).json({ error: String(e?.message || e) });
  }
});

app.post('/api/admin/plant-types', authRequired, adminOnly, async (req, res) => {
  try {
    const { code, name } = req.body || {};
    if (!code || !name) {
      res.status(400).json({ error: 'code and name are required' });
      return;
    }
    const db = await getDb();
    await ensurePlantTypesSchema(db);
    const idRows = await db.query('SELECT UUID() as id');
    const id = idRows?.[0]?.[0]?.id;
    await db.execute('INSERT INTO plant_types (id, code, name, is_active) VALUES (?, ?, ?, 1)', [id, String(code).toUpperCase(), String(name)]);
    res.json({ ok: true, id });
  } catch (e) {
    res.status(500).json({ error: String(e?.message || e) });
  }
});

app.put('/api/admin/plant-types/:id', authRequired, adminOnly, async (req, res) => {
  try {
    const { id } = req.params;
    const { code, name, isActive } = req.body || {};
    const db = await getDb();
    await ensurePlantTypesSchema(db);
    await db.execute(
      'UPDATE plant_types SET code = ?, name = ?, is_active = ? WHERE id = ?',
      [String(code).toUpperCase(), String(name), isActive ? 1 : 0, id]
    );
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: String(e?.message || e) });
  }
});

// --------------------------
// Quotation Templates
// --------------------------
app.get('/api/quotation-templates/:code', authRequired, async (req, res) => {
  try {
    res.removeHeader('Last-Modified');
    res.setHeader('ETag', `noetag-${Date.now()}`);
    const code = String(req.params.code || '').toUpperCase();
    const db = await getDb();
    await ensurePlantTypesSchema(db);
    const [ptRows] = await db.execute('SELECT 1 AS ok FROM plant_types WHERE code = ? AND is_active = 1 LIMIT 1', [code]);
    const isAllowed = Array.isArray(ptRows) && Boolean(ptRows[0]?.ok);
    if (!isAllowed) {
      res.status(400).json({ error: 'Invalid template code' });
      return;
    }

    await ensureMaterialsSchema(db);
    await ensureQuotationTemplatesSchema(db);

    const [tplRows] = await db.execute(
      'SELECT id, code, name FROM quotation_templates WHERE code = ? AND is_active = 1 LIMIT 1',
      [code]
    );
    const tpl = Array.isArray(tplRows) ? tplRows[0] : null;
    if (!tpl?.id) {
      res.status(404).json({ error: 'Template not found' });
      return;
    }

    const [items] = await db.execute(
      `SELECT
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
       ORDER BY qti.sort_order ASC, qti.created_at ASC`,
      [tpl.id]
    );

    res.status(200).json({
      template: tpl,
      items: (items || []).map((r) => ({
        id: r.id,
        materialId: r.materialId,
        optionId: r.optionId,
        quantity: Number(r.quantity || 0),
        sortOrder: Number(r.sortOrder || 0),
        materialName: r.materialName,
        materialCategory: r.materialCategory,
        gstPercent: Number(r.gstPercent || 0),
        rate: Number((r.optionPrice ?? r.materialPrice) || 0),
        optionName: r.optionName || null,
        ratePerWatt: r.ratePerWatt == null ? null : Number(r.ratePerWatt)
      }))
    });
  } catch (e) {
    res.status(500).json({ error: String(e?.message || e) });
  }
});

app.patch('/api/material-options/:id/disable', authRequired, adminOnly, async (req, res) => {
  try {
    const { id } = req.params;
    const db = await getDb();
    await ensureMaterialsSchema(db);
    await db.execute('UPDATE material_options SET is_active = 0 WHERE id = ?', [id]);
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: String(e?.message || e) });
  }
});

// --------------------------
// Leads (Calling Team)
// --------------------------
app.get('/api/leads', authRequired, callingOrAdminOrManager, async (req, res) => {
  try {
    const db = await getDb();
    await ensureLeadsSchema(db);
    const [rows] = await db.execute(
      'SELECT lead_code AS id, name, phone, city, team_id AS teamId, source, status, DATE_FORMAT(created_at, "%Y-%m-%d") AS createdAt, notes, next_follow_up_at AS nextFollowUpAt FROM leads ORDER BY updated_at DESC'
    );
    res.json({ leads: rows });
  } catch (e) {
    res.status(500).json({ error: String(e?.message || e) });
  }
});

app.post('/api/leads', authRequired, callingOrAdminOrManager, async (req, res) => {
  try {
    const { name, phone, city, teamId, source, notes, nextFollowUpAt } = req.body || {};
    if (!name || !phone) {
      res.status(400).json({ error: 'name and phone are required' });
      return;
    }

    if (!isAllowedLeadSource(source)) {
      res.status(400).json({ error: 'Invalid lead source' });
      return;
    }

    const db = await getDb();
    await ensureLeadsSchema(db);

    const idRows = await db.query('SELECT UUID() as id');
    const id = idRows?.[0]?.[0]?.id;
    const code = `L-${String(Date.now())}`;

    await db.execute(
      'INSERT INTO leads (id, lead_code, name, phone, city, team_id, source, status, notes, next_follow_up_at, created_by_user_id) VALUES (?, ?, ?, ?, ?, ?, ?, "NEW", ?, ?, ?)',
      [
        id,
        code,
        String(name),
        String(phone),
        city ? String(city) : null,
        teamId ? String(teamId) : null,
        source ? String(source) : null,
        notes ? String(notes) : null,
        nextFollowUpAt ? new Date(String(nextFollowUpAt)) : null,
        req.user?.sub || null
      ]
    );

    res.json({ ok: true, id: code });
  } catch (e) {
    res.status(500).json({ error: String(e?.message || e) });
  }
});

app.put('/api/leads/:code', authRequired, callingOrAdminOrManager, async (req, res) => {
  try {
    const code = String(req.params.code || '').trim();
    if (!code) {
      res.status(400).json({ error: 'Invalid lead code' });
      return;
    }

    const { name, phone, city, teamId, status, notes, nextFollowUpAt, source } = req.body || {};
    const db = await getDb();
    await ensureLeadsSchema(db);
    await ensureTeamsSchema(db);

    const updates = [];
    const params = [];

    if (name !== undefined) {
      updates.push('name = ?');
      params.push(name ? String(name) : null);
    }
    if (phone !== undefined) {
      updates.push('phone = ?');
      params.push(phone ? String(phone) : null);
    }
    if (city !== undefined) {
      updates.push('city = ?');
      params.push(city ? String(city) : null);
    }
    if (teamId !== undefined) {
      updates.push('team_id = ?');
      params.push(teamId ? String(teamId) : null);
    }
    if (status !== undefined) {
      const allowed = ['NEW', 'CONTACTED', 'QUALIFIED', 'LOST'];
      if (!allowed.includes(String(status))) {
        res.status(400).json({ error: 'Invalid status' });
        return;
      }
      updates.push('status = ?');
      params.push(String(status));
    }
    if (notes !== undefined) {
      updates.push('notes = ?');
      params.push(notes ? String(notes) : null);
    }
    if (source !== undefined) {
      if (!isAllowedLeadSource(source)) {
        res.status(400).json({ error: 'Invalid lead source' });
        return;
      }
      updates.push('source = ?');
      params.push(source ? String(source) : null);
    }
    if (nextFollowUpAt !== undefined) {
      updates.push('next_follow_up_at = ?');
      params.push(nextFollowUpAt ? new Date(String(nextFollowUpAt)) : null);
    }

    if (updates.length === 0) {
      res.status(400).json({ error: 'No fields to update' });
      return;
    }

    params.push(code);
    const [result] = await db.execute(`UPDATE leads SET ${updates.join(', ')} WHERE lead_code = ?`, params);
    if (result?.affectedRows === 0) {
      res.status(404).json({ error: 'Lead not found' });
      return;
    }
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: String(e?.message || e) });
  }
});

app.delete('/api/leads/:code', authRequired, callingOrAdminOrManager, async (req, res) => {
  try {
    const code = String(req.params.code || '').trim();
    if (!code) {
      res.status(400).json({ error: 'Invalid lead code' });
      return;
    }
    const db = await getDb();
    await ensureLeadsSchema(db);
    const [result] = await db.execute('DELETE FROM leads WHERE lead_code = ?', [code]);
    if (result?.affectedRows === 0) {
      res.status(404).json({ error: 'Lead not found' });
      return;
    }
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: String(e?.message || e) });
  }
});

// --------------------------
// Projects (stored as JSON payload for fast integration)
// --------------------------
app.get('/api/projects', authRequired, async (req, res) => {
  try {
    const db = await getDb();
    await ensureProjectsStoreSchema(db);
    const [rows] = await db.execute('SELECT payload FROM projects_store ORDER BY updated_at DESC');
    const projects = (rows || []).map(r => (typeof r.payload === 'string' ? JSON.parse(r.payload) : r.payload));
    res.json({ projects });
  } catch (e) {
    res.status(500).json({ error: String(e?.message || e) });
  }
});

app.put('/api/projects/:id', authRequired, async (req, res) => {
  try {
    const { id } = req.params;
    const project = req.body;
    if (!project || String(project.id) !== String(id)) {
      res.status(400).json({ error: 'Invalid project payload' });
      return;
    }
    const db = await getDb();
    await ensureProjectsStoreSchema(db);

    await db.execute(
      `INSERT INTO projects_store (id, project_code, workflow_type, state, customer_name, payload)
       VALUES (?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         project_code = VALUES(project_code),
         workflow_type = VALUES(workflow_type),
         state = VALUES(state),
         customer_name = VALUES(customer_name),
         payload = VALUES(payload)`,
      [
        project.id,
        project.id,
        project.workflowType,
        project.state,
        project.customerName,
        JSON.stringify(project)
      ]
    );

    // No Drive folder creation - using local uploads only

    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: String(e?.message || e) });
  }
});


const port = Number(process.env.PORT || 3002);
app.listen(port, () => {
  console.log(`Drive backend listening on http://localhost:${port}`);
  seedDefaultMaterialsAndTemplatesIfEmpty();
  ensureOffGridDefaultsUpserted();
  ensureHybridDefaultsUpserted();
  ensureAttaChakkiDefaultsUpserted();
});
