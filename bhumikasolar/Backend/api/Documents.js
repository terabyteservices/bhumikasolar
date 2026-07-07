import express from 'express';
import fs from 'fs/promises';
import path from 'path';
import archiver from 'archiver';
import { authRequired, adminOnly } from './Auth.js';
import { getDb, ensureProjectsSchema, ensureProjectSurveysSchema, ensureUserAssignmentsSchema } from '../db.js';

const router = express.Router();

async function resolveUserTeamId(db, userId) {
  await ensureUserAssignmentsSchema(db);
  const [uaRows] = await db.execute('SELECT team_id FROM user_assignments WHERE user_id = ? LIMIT 1', [String(userId || '')]);
  const teamId = Array.isArray(uaRows) ? uaRows?.[0]?.team_id : null;
  return teamId == null ? null : String(teamId);
}

function isPrivilegedRole(role) {
  const r = String(role || '').toUpperCase();
  return r === 'ADMIN' || r === 'OWNER' || r === 'MANAGER' || r === 'SALES_PERSON';
}

async function canUserAccessProject(db, { user, projectId }) {
  const role = String(user?.role || '').toUpperCase();
  if (isPrivilegedRole(role)) return true;

  const teamId = await resolveUserTeamId(db, user?.sub);
  const [rows] = await db.execute('SELECT assigned_team_id FROM projects WHERE id = ? LIMIT 1', [String(projectId)]);
  if (!Array.isArray(rows) || rows.length === 0) return false;
  const assignedTeamId = rows?.[0]?.assigned_team_id;

  if (!teamId) {
    return assignedTeamId == null;
  }
  return assignedTeamId == null || String(assignedTeamId) === String(teamId);
}

// Helper to guess mime type for proxied Drive files if needed
function guessMimeFromFileName(name) {
  const ext = String(name || '').toLowerCase().split('.').pop();
  if (ext === 'png') return 'image/png';
  if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg';
  if (ext === 'pdf') return 'application/pdf';
  return 'application/octet-stream';
}

async function getFolderSize(dirPath) {
  let size = 0;
  try {
    const entries = await fs.readdir(dirPath, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(dirPath, entry.name);
      if (entry.isDirectory()) {
        size += await getFolderSize(fullPath);
      } else {
        const stats = await fs.stat(fullPath);
        size += stats.size;
      }
    }
  } catch (e) {
    console.warn(`[Documents API] Error getting size for ${dirPath}:`, e);
  }
  return size;
}

// Get storage stats for admin dashboard
router.get('/admin/documents/storage-stats', authRequired, adminOnly, async (req, res) => {
  try {
    const uploadsRoot = path.resolve(process.cwd(), 'uploads');
    const totalLimitBytes = 3 * 1024 * 1024 * 1024; // 3GB limit
    
    // Check if uploads folder exists
    try {
      await fs.access(uploadsRoot);
    } catch {
      return res.json({
        usedBytes: 0,
        totalLimitBytes,
        usedFormatted: '0 B',
        limitFormatted: '3 GB',
        percentage: 0
      });
    }

    const usedBytes = await getFolderSize(uploadsRoot);
    
    // Formatting helper
    const formatBytes = (bytes) => {
      if (bytes === 0) return '0 B';
      const k = 1024;
      const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
      const i = Math.floor(Math.log(bytes) / Math.log(k));
      return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
    };

    res.json({
      usedBytes,
      totalLimitBytes,
      usedFormatted: formatBytes(usedBytes),
      limitFormatted: '3 GB',
      percentage: Math.min(100, parseFloat(((usedBytes / totalLimitBytes) * 100).toFixed(2)))
    });
  } catch (e) {
    console.error('[Documents API] Error calculating storage stats:', e);
    res.status(500).json({ error: String(e?.message || e) });
  }
});

// NOTE: /api/documents/file is deprecated for local files but kept as stub to avoid router errors if called.
router.get('/documents/file', async (req, res) => {
  res.status(410).json({ error: 'Local file access is deprecated. Use Drive proxy instead.' });
});

// List projects for current user (mobile docs index)
router.get('/documents/index', authRequired, async (req, res) => {
  try {
    const db = await getDb();
    await ensureProjectsSchema(db);
    await ensureProjectSurveysSchema(db);

    const role = String(req.user?.role || '').toUpperCase();

    const baseQuery = `
      SELECT p.id AS projectId, p.customer_name AS customerName, p.mobile AS mobile, p.city AS city, ps.updated_at AS surveyUpdatedAt
      FROM projects p
      LEFT JOIN project_surveys ps ON ps.project_id = p.id
      WHERE (p.status = 'PROJECT' OR p.status IS NULL)
    `;

    let projects = [];
    if (isPrivilegedRole(role)) {
      const [rows] = await db.execute(`${baseQuery} ORDER BY COALESCE(ps.updated_at, p.updated_at) DESC LIMIT 500`);
      projects = rows;
    } else {
      const teamId = await resolveUserTeamId(db, req.user?.sub);
      if (!teamId) {
        const [rows] = await db.execute(`${baseQuery} AND p.assigned_team_id IS NULL ORDER BY COALESCE(ps.updated_at, p.updated_at) DESC LIMIT 500`);
        projects = rows;
      } else {
        const [rows] = await db.execute(`${baseQuery} AND (p.assigned_team_id IS NULL OR p.assigned_team_id = ?) ORDER BY COALESCE(ps.updated_at, p.updated_at) DESC LIMIT 500`, [String(teamId)]);
        projects = rows;
      }
    }

    res.json({ ok: true, projects: Array.isArray(projects) ? projects : [] });
  } catch (e) {
    res.status(500).json({ error: String(e?.message || e) });
  }
});

async function getProjectDocumentsFromDb(db, projectId) {
  const [rows] = await db.execute(
    'SELECT customer_name FROM projects WHERE id = ? LIMIT 1',
    [projectId]
  );
  const customerName = String(rows?.[0]?.customer_name || '').trim();
  if (!customerName) return null;

  const [surveys] = await db.execute(
    'SELECT local_file_paths FROM project_surveys WHERE project_id = ?',
    [projectId]
  );

  const survey = surveys?.[0] || {};
  const docs = [];

  let localPaths = {};
  if (survey.local_file_paths) {
    try {
      localPaths = typeof survey.local_file_paths === 'string' ? JSON.parse(survey.local_file_paths) : survey.local_file_paths;
    } catch (e) { }
  }

  const addDoc = (val, name) => {
    if (val && typeof val === 'string' && val.includes('/uploads/')) {
      docs.push({
        name: name,
        size: 0,
        mtimeMs: Date.now(), // approximation
        relPath: val,
        url: val
      });
    }
  };

  // Scan quotation folder for PDF files that might not be in DB
  try {
    const uploadsRoot = path.resolve(process.cwd(), 'uploads');
    const projectFolder = path.join(uploadsRoot, 'projects', `${projectId}_${customerName.replace(/[^a-zA-Z0-9]+/g, '-')}`);
    const quotationDir = path.join(projectFolder, 'quotation');
    
    try {
      const files = await fs.readdir(quotationDir);
      for (const file of files) {
        if (file.toLowerCase().endsWith('.pdf')) {
          const filePath = `/uploads/projects/${projectId}_${customerName.replace(/[^a-zA-Z0-9]+/g, '-')}/quotation/${file}`;
          const absPath = path.join(quotationDir, file);
          
          // Check if this PDF is already in the docs list
          const alreadyExists = docs.some(doc => doc.relPath === filePath);
          
          if (!alreadyExists) {
            try {
              const stat = await fs.stat(absPath);
              docs.push({
                name: `Quotation PDF - ${file}`,
                size: stat.size,
                mtimeMs: stat.mtimeMs,
                relPath: filePath,
                url: filePath
              });
              console.log(`[Documents API] Found quotation PDF on disk: ${filePath}`);
            } catch (statErr) {
              // If we can't stat the file, still add it with default values
              docs.push({
                name: `Quotation PDF - ${file}`,
                size: 0,
                mtimeMs: Date.now(),
                relPath: filePath,
                url: filePath
              });
            }
          }
        }
      }
    } catch (dirErr) {
      // Quotation folder doesn't exist, that's okay
      console.log(`[Documents API] Quotation folder not found for project ${projectId}`);
    }
  } catch (scanErr) {
    console.warn(`[Documents API] Error scanning quotation folder for project ${projectId}:`, scanErr);
  }

  const nameMapping = {
    'aadhaar_card': 'Aadhaar Card (Full)',
    'aadhaar_card_front': 'Aadhaar Card Front',
    'aadhaar_card_back': 'Aadhaar Card Back',
    'witness_aadhaar_card_front': 'Witness Aadhaar Front',
    'witness_aadhaar_card_back': 'Witness Aadhaar Back',
    'pan_card': 'PAN Card',
    'electricity_bill': 'Electricity Bill',
    'bank_passbook': 'Bank Passbook',
    'final_quotation_pdf': 'Quotation PDF'
  };

  if (localPaths) {
    Object.keys(localPaths).forEach(key => {
      let name = nameMapping[key] || key;
      if (Array.isArray(localPaths[key])) {
        localPaths[key].forEach((val, i) => addDoc(val, `${name} ${i + 1}`));
      } else {
        addDoc(localPaths[key], name);
      }
    });
  }

  return { customerName, docs };
}

// List all documents for a project for current user (mobile docs)
router.get('/documents/projects/:projectId', authRequired, async (req, res) => {
  try {
    const projectId = String(req.params.projectId || '').trim();
    if (!projectId) {
      res.status(400).json({ error: 'projectId is required' });
      return;
    }

    const db = await getDb();
    const accessOk = await canUserAccessProject(db, { user: req.user, projectId });
    if (!accessOk) {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }

    const result = await getProjectDocumentsFromDb(db, projectId);
    if (!result) {
      res.status(404).json({ error: 'Project not found' });
      return;
    }

    res.json({ ok: true, projectId, customerName: result.customerName, docs: result.docs });
  } catch (e) {
    console.error(`[Documents API] Error listing project ${req.params.projectId}:`, e);
    res.status(500).json({ error: String(e?.message || e) });
  }
});

// List all documents for a project (admin/manager view)
router.get('/admin/documents/projects/:projectId', authRequired, adminOnly, async (req, res) => {
  try {
    const projectId = String(req.params.projectId || '').trim();
    if (!projectId) {
      res.status(400).json({ error: 'projectId is required' });
      return;
    }

    const db = await getDb();
    const result = await getProjectDocumentsFromDb(db, projectId);
    if (!result) {
      res.status(404).json({ error: 'Project not found' });
      return;
    }

    res.json({ ok: true, projectId, customerName: result.customerName, docs: result.docs });
  } catch (e) {
    res.status(500).json({ error: String(e?.message || e) });
  }
});

// List projects with their survey doc URLs (quick index for admin UI)
router.get('/admin/documents/index', authRequired, adminOnly, async (req, res) => {
  try {
    const db = await getDb();
    await ensureProjectsSchema(db);
    await ensureProjectSurveysSchema(db);

    const [projects] = await db.execute(
      `SELECT p.id AS projectId, p.customer_name AS customerName, p.mobile AS mobile, p.city AS city, ps.updated_at AS surveyUpdatedAt
       FROM projects p
       LEFT JOIN project_surveys ps ON ps.project_id = p.id
       WHERE p.status = 'PROJECT' OR p.status IS NULL
       ORDER BY COALESCE(ps.updated_at, p.updated_at) DESC
       LIMIT 500`
    );

    res.json({ ok: true, projects: Array.isArray(projects) ? projects : [] });
  } catch (e) {
    res.status(500).json({ error: String(e?.message || e) });
  }
});

// Download all project documents as a zip file
router.get('/admin/documents/projects/:projectId/download-zip', authRequired, adminOnly, async (req, res) => {
  try {
    const projectId = String(req.params.projectId || '').trim();
    if (!projectId) {
      res.status(400).json({ error: 'projectId is required' });
      return;
    }

    const db = await getDb();
    const result = await getProjectDocumentsFromDb(db, projectId);
    if (!result) {
      res.status(404).json({ error: 'Project not found' });
      return;
    }

    const { customerName } = result;

    // Set headers for zip download
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${projectId}_${customerName.replace(/[^a-zA-Z0-9]+/g, '-')}_documents.zip"`);

    // Create zip archive
    const archive = archiver('zip', {
      zlib: { level: 9 }
    });

    archive.pipe(res);

    const uploadsRoot = path.resolve(process.cwd(), 'uploads');
    const projectFolder = path.join(uploadsRoot, 'projects', `${projectId}_${customerName.replace(/[^a-zA-Z0-9]+/g, '-')}`);
    let filesAdded = 0;

    // Recursively scan the project folder and add all files
    async function scanDirectory(dir, relativePath = '') {
      try {
        const entries = await fs.readdir(dir, { withFileTypes: true });
        
        for (const entry of entries) {
          const fullPath = path.join(dir, entry.name);
          const entryRelativePath = path.join(relativePath, entry.name);

          if (entry.isDirectory()) {
            // Recursively scan subdirectories
            await scanDirectory(fullPath, entryRelativePath);
          } else if (entry.isFile()) {
            // Add file to archive
            const zipPath = `${customerName.replace(/[^a-zA-Z0-9]+/g, '-')}/${entryRelativePath}`;
            archive.file(fullPath, { name: zipPath });
            filesAdded++;
          }
        }
      } catch (e) {
        console.warn(`[Documents API] Error scanning directory ${dir}:`, e);
      }
    }

    // Start scanning from the project folder
    try {
      await fs.access(projectFolder);
      await scanDirectory(projectFolder);
    } catch (e) {
      console.warn(`[Documents API] Project folder not found: ${projectFolder}`);
    }

    if (filesAdded === 0) {
      res.status(404).json({ error: 'No accessible files found for this project' });
      return;
    }

    archive.finalize();
  } catch (e) {
    console.error('[Documents API] Error downloading zip:', e);
    if (!res.headersSent) {
      res.status(500).json({ error: String(e?.message || e) });
    }
  }
});

// Delete entire project folder
router.delete('/admin/documents/projects/:projectId/delete-folder', authRequired, adminOnly, async (req, res) => {
  try {
    const projectId = String(req.params.projectId || '').trim();
    if (!projectId) {
      res.status(400).json({ error: 'projectId is required' });
      return;
    }

    const db = await getDb();
    const result = await getProjectDocumentsFromDb(db, projectId);
    if (!result) {
      res.status(404).json({ error: 'Project not found' });
      return;
    }

    const { customerName } = result;

    const uploadsRoot = path.resolve(process.cwd(), 'uploads');
    const projectFolder = path.join(uploadsRoot, 'projects', `${projectId}_${customerName.replace(/[^a-zA-Z0-9]+/g, '-')}`);

    // Security: ensure the resolved path is within uploads folder
    if (!projectFolder.startsWith(uploadsRoot)) {
      res.status(400).json({ error: 'Invalid project folder path' });
      return;
    }

    // Recursively delete the project folder
    async function deleteDirectory(dir) {
      try {
        const entries = await fs.readdir(dir, { withFileTypes: true });
        
        for (const entry of entries) {
          const fullPath = path.join(dir, entry.name);
          
          if (entry.isDirectory()) {
            await deleteDirectory(fullPath);
          } else {
            await fs.unlink(fullPath);
          }
        }
        
        await fs.rmdir(dir);
      } catch (e) {
        console.warn(`[Documents API] Error deleting directory ${dir}:`, e);
        throw e;
      }
    }

    try {
      await fs.access(projectFolder);
      await deleteDirectory(projectFolder);
      console.log(`[Documents API] Deleted project folder: ${projectFolder}`);
    } catch (e) {
      console.warn(`[Documents API] Project folder not found or already deleted: ${projectFolder}`);
    }

    // Clear the project_surveys.local_file_paths in the database
    await ensureProjectSurveysSchema(db);
    await db.execute(
      'UPDATE project_surveys SET local_file_paths = NULL WHERE project_id = ?',
      [String(projectId)]
    );

    res.json({ ok: true, message: 'Project folder deleted successfully' });
  } catch (e) {
    console.error('[Documents API] Error deleting project folder:', e);
    res.status(500).json({ error: String(e?.message || e) });
  }
});

// Delete a document file from the uploads folder and update DB
router.delete('/documents/delete-file', authRequired, async (req, res) => {
  try {
    const { url, projectId } = req.body || {};
    if (!url || !projectId) {
      res.status(400).json({ error: 'url and projectId are required' });
      return;
    }

    const role = String(req.user?.role || '').toUpperCase();
    if (role !== 'ADMIN' && role !== 'OWNER' && role !== 'MANAGER') {
      res.status(403).json({ error: 'Only admin or manager can delete documents' });
      return;
    }

    // Resolve the absolute file path from the relative URL
    let relPath = String(url).replace(/^\/+/, '');
    // Remove /uploads/ prefix if present to avoid double path
    if (relPath.startsWith('uploads/')) {
      relPath = relPath.substring('uploads/'.length);
    }
    const uploadsRoot = path.resolve(process.cwd(), 'uploads');
    const absPath = path.resolve(uploadsRoot, relPath);

    // Security: ensure the resolved path is within uploads folder
    if (!absPath.startsWith(uploadsRoot)) {
      res.status(400).json({ error: 'Invalid file path' });
      return;
    }

    // Delete the physical file
    try {
      await fs.access(absPath);
      await fs.unlink(absPath);
      console.log(`[Documents API] Deleted file: ${absPath}`);
    } catch (e) {
      console.warn(`[Documents API] File not found or already deleted: ${absPath}`);
    }

    // Remove the file reference from project_surveys.local_file_paths
    const db = await getDb();
    await ensureProjectSurveysSchema(db);

    const [surveys] = await db.execute(
      'SELECT id, local_file_paths FROM project_surveys WHERE project_id = ?',
      [String(projectId)]
    );

    if (Array.isArray(surveys) && surveys.length > 0) {
      const survey = surveys[0];
      let localPaths = {};
      if (survey.local_file_paths) {
        try {
          localPaths = typeof survey.local_file_paths === 'string'
            ? JSON.parse(survey.local_file_paths)
            : survey.local_file_paths;
        } catch (e) { }
      }

      // Remove the matching URL from any key in local_file_paths
      let changed = false;
      for (const key of Object.keys(localPaths)) {
        const val = localPaths[key];
        if (Array.isArray(val)) {
          const filtered = val.filter(v => v !== url);
          if (filtered.length !== val.length) {
            localPaths[key] = filtered.length > 0 ? filtered : undefined;
            changed = true;
          }
        } else if (val === url) {
          localPaths[key] = undefined;
          changed = true;
        }
      }

      if (changed) {
        // Clean up undefined keys
        const cleaned = {};
        for (const [k, v] of Object.entries(localPaths)) {
          if (v !== undefined) cleaned[k] = v;
        }
        await db.execute(
          'UPDATE project_surveys SET local_file_paths = ? WHERE id = ?',
          [JSON.stringify(cleaned), survey.id]
        );
      }
    }

    res.json({ ok: true, message: 'File deleted successfully' });
  } catch (e) {
    console.error('[Documents API] Error deleting file:', e);
    res.status(500).json({ error: String(e?.message || e) });
  }
});

export default router;
