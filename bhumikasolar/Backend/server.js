import cors from 'cors';
import dotenv from 'dotenv';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
// API Modules
import authApi, { authRequired, adminOnly } from './api/Auth.js';
import projectsApi from './api/Projects.js';
import leadsApi from './api/Leads.js';
import teamsApi from './api/Teams.js';
import usersApi from './api/Users.js';
import materialsApi from './api/Materials.js';
import commonApi from './api/Common.js';
import streetLightsApi from './api/StreetLights.js';
import waterHeatersApi from './api/WaterHeaters.js';
import reviewsApi from './api/Reviews.js';
import structuresApi from './api/Structures.js';
import settingsApi from './api/Settings.js';
import miscChargesApi from './api/MiscCharges.js';
import documentsApi from './api/Documents.js';
import capacitiesApi from './api/Capacities.js';

import { getDb, ensureUsersSchema, ensureProjectsSchema, ensureTeamsSchema, ensureQuotationsSchema, ensureMaterialsSchema } from './db.js';

dotenv.config();
dotenv.config({ path: '.env.local' });

const app = express();

app.disable('etag');

const corsOriginsRaw = String(process.env.CORS_ORIGINS || '').trim();
const corsOrigins = corsOriginsRaw
    ? corsOriginsRaw.split(',').map(s => s.trim()).filter(Boolean)
    : [];

app.use(cors({
    origin: (origin, callback) => {
        if (!origin) return callback(null, true);
        const isDev = String(process.env.NODE_ENV || '').toLowerCase() !== 'production';
        const isLocalhost = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(String(origin));
        if (isDev && isLocalhost) return callback(null, true);
        if (corsOrigins.length === 0) return callback(null, true);
        if (corsOrigins.includes(origin)) return callback(null, true);
        return callback(null, false);
    }
}));
app.use(express.json({ limit: '500mb' }));
app.use(express.urlencoded({ limit: '500mb', extended: true }));

// Serve assets folder with CORS enabled for PDF images
// Pointing to App/assets which contains the background images
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const assetsPath = path.join(__dirname, '../App/assets');
const uploadsPath = path.join(__dirname, 'uploads');

app.use(['/assets', '/assests', '/Backend/assets', '/Backend/assests'], cors({ origin: '*' }));
app.use('/uploads', cors({ origin: '*' }));
app.use('/api/uploads', cors({ origin: '*' }));

app.use('/assets', express.static(assetsPath));
app.use('/assests', express.static(assetsPath));
app.use('/Backend/assets', express.static(assetsPath));
app.use('/Backend/assests', express.static(assetsPath));
app.use('/uploads', express.static(uploadsPath));
app.use('/api/uploads', express.static(uploadsPath));

// Cache control middleware
app.use((req, res, next) => {
    if (req.path.startsWith('/api/materials') || req.path.startsWith('/api/quotation-templates') || req.path.startsWith('/api/plant-types')) {
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
        res.setHeader('Pragma', 'no-cache');
        res.setHeader('Expires', '0');
        res.setHeader('Surrogate-Control', 'no-store');
        delete req.headers['if-none-match'];
        delete req.headers['if-modified-since'];
    }
    next();
});

// Logging middleware
app.use((req, res, next) => {
    const started = Date.now();
    res.on('finish', () => {
        console.log(`[${new Date().toISOString()}] ${req.method} ${req.url} -> ${res.statusCode} (${Date.now() - started}ms)`);
    });
    next();
});

// Health Check
app.get('/api/health', (req, res) => {
    res.json({ ok: true });
});

// Read-only: team members for authenticated users (used for role dropdowns)
app.get('/api/teams/:id/members', authRequired, async (req, res) => {
    try {
        const { id } = req.params;
        const db = await getDb();
        await ensureUsersSchema(db);
        await ensureTeamsSchema(db);
        // team_members is not required for this endpoint; assignments are authoritative.

        // Ensure assignments table exists (older DBs may create it lazily).
        try {
            await db.execute(`
                CREATE TABLE IF NOT EXISTS user_assignments (
                    id INT(10) UNSIGNED AUTO_INCREMENT PRIMARY KEY,
                    user_id INT(10) UNSIGNED NOT NULL,
                    role VARCHAR(50) NOT NULL,
                    state VARCHAR(100) DEFAULT NULL,
                    city VARCHAR(100) DEFAULT NULL,
                    agent_categories JSON DEFAULT NULL,
                    team_id INT(10) UNSIGNED DEFAULT NULL,
                    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                    KEY idx_assign_user (user_id),
                    KEY idx_assign_team (team_id)
                )
            `);
        } catch {
            // ignore
        }

        const [members] = await db.execute(
            `SELECT
                ua.team_id AS teamId,
                u.id AS userId,
                u.name,
                CASE
                    WHEN UPPER(TRIM(ua.role)) IN ('SALES_PERSON','SALESPERSON','SALESMAN','SALESMEN') THEN 'SALES_PERSON'
                    WHEN UPPER(TRIM(ua.role)) IN ('CALLING_TEAM','CALLING-TEAM','CALLING TEAM','CALLINGTEAM','CALLING_TEAM') THEN 'CALLING_TEAM'
                    WHEN UPPER(TRIM(ua.role)) IN ('ACCOUNTS') THEN 'ACCOUNTS'
                    WHEN UPPER(TRIM(ua.role)) IN ('INSTALLER') THEN 'INSTALLER'
                    WHEN UPPER(TRIM(ua.role)) IN ('MANAGER') THEN 'MANAGER'
                    WHEN UPPER(TRIM(ua.role)) IN ('ADMIN','OWNER') THEN 'ADMIN'
                    WHEN UPPER(TRIM(ua.role)) IN ('AGENT') THEN 'AGENT'
                    ELSE UPPER(TRIM(ua.role))
                END AS role,
                ua.agent_categories AS agentCategory,
                t.city AS city,
                CASE WHEN UPPER(TRIM(u.status)) = 'INACTIVE' THEN 'INACTIVE' ELSE 'ACTIVE' END AS status
            FROM user_assignments ua
            JOIN users u ON u.id = ua.user_id
            LEFT JOIN teams t ON t.id = ua.team_id
            WHERE ua.team_id = ?
            ORDER BY u.name ASC`,
            [String(id)]
        );
        res.json({ members });
    } catch (e) {
        console.error('GET /api/teams/:id/members failed', e);
        res.status(500).json({ error: String(e?.message || e) });
    }
});

// Mount API Modules
app.use('/api/auth', authApi);
app.use('/api/projects', projectsApi);
app.use('/api/leads', leadsApi);
app.use('/api', teamsApi); // Teams and Locations are mixed in api/Teams.js
app.use('/', teamsApi); // Legacy support: allow /admin/locations without /api prefix
app.use('/api', usersApi); // Users paths are like /api/admin/users
app.use('/api', materialsApi); // Materials paths are like /api/materials
app.use('/api', commonApi); // Plant Types
app.use('/api', capacitiesApi);
app.use('/api', streetLightsApi); // Street Light types
app.use('/api', waterHeatersApi); // Solar water heater table
app.use('/', waterHeatersApi); // Allow legacy /admin/water-heaters paths after /api mounts (fixes PUT/DELETE 404)
app.use('/api', reviewsApi); // Reviews
app.use('/api', structuresApi); // Structures
app.use('/api', settingsApi); // App settings
app.use('/api', miscChargesApi); // Miscellaneous charges
app.use('/api', documentsApi); // Documents paths are already prefixed with /admin inside the router
app.use('/api/admin/documents', documentsApi); // Also mount with explicit prefix to be sure


// Admin Bootstrap (Legacy support/Shared)
app.post('/api/admin/bootstrap', authRequired, adminOnly, async (req, res) => {
    try {
        const db = await getDb();
        await ensureUsersSchema(db);
        await ensureTeamsSchema(db);
        await ensureProjectsSchema(db);
        await ensureQuotationsSchema(db);
        await ensureMaterialsSchema(db);
        // ... other schemas are ensured in their respective modules or db.js
        res.json({ ok: true });
    } catch (e) {
        res.status(500).json({ error: String(e?.message || e) });
    }
});

const port = Number(process.env.PORT || 3002);
app.listen(port, () => {
    console.log(`Server listening on http://localhost:${port}`);
    // Run seeding on startup
    void (async () => {
        try {
            const seeds = await import('./seeds.js');
            if (typeof seeds.seedDefaultMaterialsAndTemplatesIfEmpty === 'function') {
                await seeds.seedDefaultMaterialsAndTemplatesIfEmpty();
            }
            if (typeof seeds.ensureOffGridDefaultsUpserted === 'function') {
                await seeds.ensureOffGridDefaultsUpserted();
            }
        } catch {
            // ignore
        }
    })();
});
