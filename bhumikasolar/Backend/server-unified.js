import express from 'express';
import cors from 'cors';
import { getUnifiedDb, initializeUnifiedDatabase, seedDefaultData } from './unified-db.js';
import { authRequired } from './api-unified/Auth.js';

// Import unified API routes
import UsersRouter from './api-unified/Users.js';
import ProjectsRouter from './api-unified/Projects.js';
import MaterialsRouter from './api-unified/Materials.js';
import LeadsRouter from './api-unified/Leads.js';

const app = express();
const PORT = process.env.PORT || 3003;

// Middleware
app.use(cors({
    origin: ['http://localhost:3000', 'http://localhost:3001'],
    credentials: true
}));
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// Health check endpoint
app.get('/health', async (req, res) => {
    try {
        const db = await getUnifiedDb();
        await db.execute('SELECT 1');
        res.json({ status: 'OK', database: 'connected', timestamp: new Date().toISOString() });
    } catch (error) {
        res.status(500).json({ status: 'ERROR', database: 'disconnected', error: error.message });
    }
});

// API Routes
app.use('/api/users', UsersRouter);
app.use('/api/projects', ProjectsRouter);
app.use('/api/materials', MaterialsRouter);
app.use('/api/leads', LeadsRouter);

// Authentication routes (placeholder - implement based on your auth system)
app.post('/api/auth/login', async (req, res) => {
    try {
        const db = await getUnifiedDb();
        const { mobile, password } = req.body;
        
        if (!mobile || !password) {
            res.status(400).json({ error: 'Mobile and password are required' });
            return;
        }
        
        const [users] = await db.execute(
            'SELECT * FROM users WHERE mobile = ? AND status = "ACTIVE"',
            [mobile]
        );
        
        if (users.length === 0) {
            res.status(401).json({ error: 'Invalid credentials' });
            return;
        }
        
        const user = users[0];
        // In production, you should use bcrypt to compare passwords
        // For now, we'll just check if password_hash matches (this is NOT secure)
        if (user.password_hash !== password) {
            res.status(401).json({ error: 'Invalid credentials' });
            return;
        }
        
        // Generate a simple token (in production, use JWT)
        const token = Buffer.from(`${user.id}:${user.mobile}:${Date.now()}`).toString('base64');
        
        res.json({
            message: 'Login successful',
            token,
            user: {
                id: user.id,
                name: user.name,
                mobile: user.mobile,
                role: user.role,
                city: user.city,
                state: user.state
            }
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Get current user info
app.get('/api/auth/me', authRequired, async (req, res) => {
    try {
        const db = await getUnifiedDb();
        const userId = req.user.id; // This would come from your auth middleware
        
        const [users] = await db.execute(
            'SELECT id, name, mobile, email, role, city, state, status FROM users WHERE id = ?',
            [userId]
        );
        
        if (users.length === 0) {
            res.status(404).json({ error: 'User not found' });
            return;
        }
        
        res.json({ user: users[0] });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Teams API
app.get('/api/teams', authRequired, async (req, res) => {
    try {
        const db = await getUnifiedDb();
        const { is_active } = req.query;
        
        let query = `
            SELECT t.*, 
                   (SELECT COUNT(*) FROM team_members tm WHERE tm.team_id = t.id) as member_count
            FROM teams t
            WHERE 1=1
        `;
        const params = [];
        
        if (is_active !== undefined) {
            query += ' AND t.is_active = ?';
            params.push(is_active === 'true' ? 1 : 0);
        }
        
        query += ' ORDER BY t.name';
        
        const [teams] = await db.execute(query, params);
        res.json({ teams });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Team members API
app.get('/api/teams/:teamId/members', authRequired, async (req, res) => {
    try {
        const db = await getUnifiedDb();
        const { teamId } = req.params;
        
        const [members] = await db.execute(`
            SELECT u.*, tm.created_at as joined_at
            FROM users u
            JOIN team_members tm ON u.id = tm.user_id
            WHERE tm.team_id = ?
            ORDER BY u.name
        `, [teamId]);
        
        res.json({ members });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Plant types API
app.get('/api/plant-types', authRequired, async (req, res) => {
    try {
        const db = await getUnifiedDb();
        const { is_active } = req.query;
        
        let query = 'SELECT * FROM plant_types WHERE 1=1';
        const params = [];
        
        if (is_active !== undefined) {
            query += ' AND is_active = ?';
            params.push(is_active === 'true' ? 1 : 0);
        }
        
        query += ' ORDER BY name';
        
        const [plantTypes] = await db.execute(query, params);
        res.json({ plantTypes });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Locations API
app.get('/api/locations', authRequired, async (req, res) => {
    try {
        const db = await getUnifiedDb();
        const { state, city, is_active } = req.query;
        
        let query = `
            SELECT l.*, t.name as team_name
            FROM locations l
            LEFT JOIN teams t ON l.team_id = t.id
            WHERE 1=1
        `;
        const params = [];
        
        if (state) {
            query += ' AND l.state = ?';
            params.push(state);
        }
        if (city) {
            query += ' AND l.city = ?';
            params.push(city);
        }
        if (is_active !== undefined) {
            query += ' AND l.is_active = ?';
            params.push(is_active === 'true' ? 1 : 0);
        }
        
        query += ' ORDER BY l.state, l.city';
        
        const [locations] = await db.execute(query, params);
        res.json({ locations });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Quotations API
app.get('/api/quotations', authRequired, async (req, res) => {
    try {
        const db = await getUnifiedDb();
        const { project_id, status } = req.query;
        
        let query = `
            SELECT q.*, 
                   p.customer_name,
                   p.project_code
            FROM quotations q
            LEFT JOIN projects p ON q.project_id = p.id
            WHERE 1=1
        `;
        const params = [];
        
        if (project_id) {
            query += ' AND q.project_id = ?';
            params.push(project_id);
        }
        if (status) {
            query += ' AND q.status = ?';
            params.push(status);
        }
        
        query += ' ORDER BY q.created_at DESC';
        
        const [quotations] = await db.execute(query, params);
        res.json({ quotations });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Dashboard statistics
app.get('/api/dashboard/stats', authRequired, async (req, res) => {
    try {
        const db = await getUnifiedDb();
        
        // Get counts for all major entities
        const [usersCount] = await db.execute('SELECT COUNT(*) as count FROM users WHERE status = "ACTIVE"');
        const [projectsCount] = await db.execute('SELECT COUNT(*) as count FROM projects');
        const [leadsCount] = await db.execute('SELECT COUNT(*) as count FROM leads');
        const [materialsCount] = await db.execute('SELECT COUNT(*) as count FROM materials WHERE is_active = 1');
        const [teamsCount] = await db.execute('SELECT COUNT(*) as count FROM teams WHERE is_active = 1');
        
        // Get project status breakdown
        const [projectStatus] = await db.execute(`
            SELECT status, COUNT(*) as count 
            FROM projects 
            GROUP BY status
        `);
        
        // Get lead status breakdown
        const [leadStatus] = await db.execute(`
            SELECT status, COUNT(*) as count 
            FROM leads 
            GROUP BY status
        `);
        
        res.json({
            summary: {
                activeUsers: usersCount[0].count,
                totalProjects: projectsCount[0].count,
                totalLeads: leadsCount[0].count,
                activeMaterials: materialsCount[0].count,
                activeTeams: teamsCount[0].count
            },
            projectStatus,
            leadStatus
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Error handling middleware
app.use((err, req, res, next) => {
    console.error(err.stack);
    res.status(500).json({ error: 'Something went wrong!' });
});

// 404 handler
app.use((req, res) => {
    res.status(404).json({ error: 'Route not found' });
});

// Initialize database and start server
async function startServer() {
    try {
        console.log('🚀 Initializing unified database...');
        await initializeUnifiedDatabase();
        
        console.log('🌱 Seeding default data...');
        await seedDefaultData();
        
        app.listen(PORT, () => {
            console.log(`🎉 Unified Solar CRM Server running on port ${PORT}`);
            console.log(`📊 Health check: http://localhost:${PORT}/health`);
            console.log(`🔗 API Base URL: http://localhost:${PORT}/api`);
            console.log('');
            console.log('📋 Available API Endpoints:');
            console.log('  Authentication:');
            console.log('    POST /api/auth/login');
            console.log('    GET  /api/auth/me');
            console.log('  Users:');
            console.log('    GET    /api/users');
            console.log('    POST   /api/users');
            console.log('    GET    /api/users/:id');
            console.log('    PUT    /api/users/:id');
            console.log('    DELETE /api/users/:id');
            console.log('  Projects:');
            console.log('    GET    /api/projects');
            console.log('    POST   /api/projects');
            console.log('    GET    /api/projects/:id');
            console.log('    PUT    /api/projects/:id');
            console.log('    DELETE /api/projects/:id');
            console.log('  Materials:');
            console.log('    GET    /api/materials');
            console.log('    POST   /api/materials');
            console.log('    GET    /api/materials/:id');
            console.log('    PUT    /api/materials/:id');
            console.log('    DELETE /api/materials/:id');
            console.log('  Leads:');
            console.log('    GET    /api/leads');
            console.log('    POST   /api/leads');
            console.log('    GET    /api/leads/:id');
            console.log('    PUT    /api/leads/:id');
            console.log('    DELETE /api/leads/:id');
            console.log('    POST   /api/leads/:id/convert');
            console.log('  Teams:');
            console.log('    GET    /api/teams');
            console.log('    GET    /api/teams/:teamId/members');
            console.log('  Dashboard:');
            console.log('    GET    /api/dashboard/stats');
        });
    } catch (error) {
        console.error('❌ Failed to start server:', error);
        process.exit(1);
    }
}

startServer();
