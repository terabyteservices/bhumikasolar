import { getUnifiedDb } from '../unified-db.js';

// Simple authentication middleware (in production, use JWT)
export const authRequired = async (req, res, next) => {
    try {
        const authHeader = req.headers.authorization;
        
        if (!authHeader || !authHeader.startsWith('Bearer ')) {
            res.status(401).json({ error: 'Authorization token required' });
            return;
        }
        
        const token = authHeader.substring(7); // Remove 'Bearer ' prefix
        
        // Decode the simple token (in production, use JWT verification)
        try {
            const decoded = Buffer.from(token, 'base64').toString('utf-8');
            const [userId, mobile, timestamp] = decoded.split(':');
            
            if (!userId || !mobile || !timestamp) {
                res.status(401).json({ error: 'Invalid token format' });
                return;
            }
            
            // Check if token is not too old (24 hours)
            const tokenAge = Date.now() - parseInt(timestamp);
            if (tokenAge > 24 * 60 * 60 * 1000) {
                res.status(401).json({ error: 'Token expired' });
                return;
            }
            
            // Verify user exists and is active
            const db = await getUnifiedDb();
            const [users] = await db.execute(
                'SELECT id, name, mobile, role, status FROM users WHERE id = ? AND mobile = ? AND status = "ACTIVE"',
                [userId, mobile]
            );
            
            if (users.length === 0) {
                res.status(401).json({ error: 'User not found or inactive' });
                return;
            }
            
            // Attach user info to request
            req.user = users[0];
            next();
        } catch (decodeError) {
            res.status(401).json({ error: 'Invalid token' });
        }
    } catch (error) {
        console.error('Auth middleware error:', error);
        res.status(500).json({ error: 'Authentication error' });
    }
};

// Role-based access control middleware
export const requireRole = (allowedRoles) => {
    return (req, res, next) => {
        if (!req.user) {
            res.status(401).json({ error: 'Authentication required' });
            return;
        }
        
        if (!allowedRoles.includes(req.user.role)) {
            res.status(403).json({ error: 'Insufficient permissions' });
            return;
        }
        
        next();
    };
};

// Admin only middleware
export const adminOnly = requireRole(['ADMIN']);

// Manager or Admin middleware
export const managerOrAdmin = requireRole(['ADMIN', 'MANAGER']);

// Sales team middleware
export const salesTeam = requireRole(['ADMIN', 'MANAGER', 'SALES_PERSON', 'CALLING_TEAM']);

// Accounts team middleware
export const accountsTeam = requireRole(['ADMIN', 'MANAGER', 'ACCOUNTS']);

// All authenticated users middleware
export const allAuthenticated = requireRole([
    'ADMIN', 'MANAGER', 'CALLING_TEAM', 'SALES_PERSON', 'ACCOUNTS', 'AGENT', 'INSTALLER'
]);

export default {
    authRequired,
    requireRole,
    adminOnly,
    managerOrAdmin,
    salesTeam,
    accountsTeam,
    allAuthenticated
};
