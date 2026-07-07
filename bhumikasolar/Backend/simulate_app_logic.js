
import mysql from 'mysql2/promise';
import dotenv from 'dotenv';
dotenv.config();

async function getDb() {
    return mysql.createPool({
        host: process.env.DB_HOST || 'localhost',
        port: Number(process.env.DB_PORT || '3306'),
        user: process.env.DB_USER || 'root',
        password: process.env.DB_PASSWORD || '',
        database: process.env.DB_NAME || 'solar',
        waitForConnections: true,
        connectionLimit: 10,
        queueLimit: 0
    });
}

function normalizeOrderKey(label) {
    const l = String(label || '').trim().toUpperCase();
    return l.replace(/\s+/g, ' ');
}

const canonicalizeMaterialLabel = (label) => {
    const n = normalizeOrderKey(label);
    if (!n) return '';
    if (n.includes('SOLAR') && n.includes('STRUCTURE')) return 'SOLAR STRUCTURE IN (KW)';
    if (n === 'DCDB BOX' || n === 'ACDB BOX' || (n.includes('ACDB') && !n.includes('DCDB')) || (n.includes('DCDB') && !n.includes('ACDB'))) {
        return 'ACDB BOX + DCDB BOX';
    }
    if (n.includes('MISCELLINIOUS') && n.includes('ITEM')) {
        return 'MISCELLINIOUS ITEMS (CABLE TIE,GLAND,CABLE,TAG,LUGS)';
    }
    if (n.includes('BATTERY')) return 'BATTERY';
    // if (n.includes('CONVERTER')) return 'CONVERTER'; // Commented out in original but lets follow what I see
    if (n.includes('CONVERTER')) return 'CONVERTER';
    if (n.includes('AATA') || n.includes('CHAKKI')) return 'AATA CHAKKI';
    return n;
};

// Mock the API response part
async function getApiResponse() {
    // Reusing logic from simulate_api.js
    const c = 'OFF_GRID';
    const normSql = "UPPER(REPLACE(REPLACE(REPLACE(category,' ',''),'-',''),'_',''))";
    const whereSql = `(category LIKE ? OR ${normSql} = ? OR ${normSql} LIKE ? )`;
    const params = ['OffGrid-%', 'OFFGRID', 'OFFGRID%'];

    const db = await getDb();
    const [materials] = await db.execute(
        `SELECT id, name, category, gst AS gstPercent, is_active AS isActive
         FROM materials
         WHERE is_active = 1 AND ${whereSql}
         ORDER BY category ASC, name ASC`,
        params
    );
    const ids = materials.map((m) => m.id);

    if (!ids.length) return { materials: [], options: [] };

    const [options] = await db.execute(
        `SELECT id, material_id AS materialId, name, price, rate_per_watt AS ratePerWatt, is_active AS isActive
         FROM material_options
         WHERE is_active = 1 AND material_id IN (${ids.map(() => '?').join(',')})
         ORDER BY created_at DESC`,
        ids
    );
    return { materials, options };
}

async function runRawLogic() {
    try {
        console.log("Fetching Data from DB (Simulating API)...");
        const res = await getApiResponse();
        console.log(`API returned: ${res.materials.length} mats, ${res.options.length} opts`);

        const rawMaterials = res.materials || [];

        // UNIQUE MATERIALS LOGIC
        const { uniqueMaterials, canonicalMaterialIdByOriginalId } = (() => {
            const byKey = new Map();
            const idMap = new Map();

            for (const m of rawMaterials) {
                const key = canonicalizeMaterialLabel(m?.name);
                if (!key) continue;

                if (!byKey.has(key)) {
                    byKey.set(key, m);
                }

                const kept = byKey.get(key);
                if (kept) {
                    idMap.set(String(m.id), String(kept.id));
                }
            }
            return {
                uniqueMaterials: Array.from(byKey.values()),
                canonicalMaterialIdByOriginalId: idMap
            };
        })();

        console.log(`Unique Materials: ${uniqueMaterials.length}`);
        uniqueMaterials.forEach(m => console.log(` - ${m.name} (${m.id})`));

        const filteredMaterialIds = new Set(uniqueMaterials.map(m => String(m.id)));

        // UNIQUE OPTIONS LOGIC
        const uniqueOptions = (() => {
            const seen = new Set();
            const list = [];
            for (const o of (Array.isArray(res.options) ? res.options : [])) {
                const originalMaterialId = String(o?.materialId ?? '');
                const canonicalMaterialId = canonicalMaterialIdByOriginalId.get(originalMaterialId) || originalMaterialId;

                if (!filteredMaterialIds.has(canonicalMaterialId)) continue;

                const name = String(o?.name ?? '').trim();
                const key = `${canonicalMaterialId}__${name.toUpperCase()}`;

                if (seen.has(key)) continue;
                seen.add(key);

                list.push({
                    ...o,
                    materialId: canonicalMaterialId
                });
            }
            return list;
        })();

        console.log(`Unique Options: ${uniqueOptions.length}`);

        // Check finding options for DC CABLE (37)
        const rowMatId = '37';
        console.log(`\nChecking options for Material ID ${rowMatId}...`);

        const validOptions = uniqueOptions.filter(o => String(o.materialId) === String(rowMatId));
        console.log(`Valid Options found: ${validOptions.length}`);
        validOptions.forEach(o => console.log(` - ${o.name} (${o.id})`));

    } catch (e) {
        console.error(e);
    } finally {
        process.exit(0);
    }
}

runRawLogic();
