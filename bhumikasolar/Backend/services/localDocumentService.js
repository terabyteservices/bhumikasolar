import fs from 'fs/promises';
import path from 'path';

const UPLOADS_ROOT = path.resolve(process.cwd(), 'uploads');

function slugifySegment(input) {
  const s = String(input || '').trim();
  if (!s) return 'unknown';
  return s
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 80) || 'unknown';
}

export function getProjectFolderKey({ projectId, customerName }) {
  const id = String(projectId || '').trim();
  const name = slugifySegment(customerName);
  return `${id}_${name}`;
}

export function getProjectBaseDir({ projectId, customerName }) {
  const folderKey = getProjectFolderKey({ projectId, customerName });
  return path.join(UPLOADS_ROOT, 'projects', folderKey);
}

const TOTAL_STORAGE_LIMIT_BYTES = 3 * 1024 * 1024 * 1024; // 3GB

let cachedUploadsSize = null;
let lastSizeCheckTime = 0;
const CACHE_TTL_MS = 60 * 1000; // 1 minute

export async function getUploadsFolderSize() {
  const now = Date.now();
  if (cachedUploadsSize !== null && (now - lastSizeCheckTime) < CACHE_TTL_MS) {
    return cachedUploadsSize;
  }

  const files = await listFilesRecursive(UPLOADS_ROOT);
  const size = files.reduce((acc, f) => acc + (Number(f.size) || 0), 0);
  
  cachedUploadsSize = size;
  lastSizeCheckTime = now;
  return size;
}

export async function checkStorageLimit(incomingSizeBytes = 0) {
  try {
    const currentSize = await getUploadsFolderSize();
    if (currentSize + incomingSizeBytes > TOTAL_STORAGE_LIMIT_BYTES) {
      throw new Error(`Storage limit reached. Remaining space: ${Math.max(0, TOTAL_STORAGE_LIMIT_BYTES - currentSize)} bytes.`);
    }
    
    // Update cache incrementally if we have a valid cache
    if (cachedUploadsSize !== null && incomingSizeBytes > 0) {
      cachedUploadsSize += incomingSizeBytes;
    }
  } catch (e) {
    if (e.message.includes('Storage limit reached')) throw e;
    console.warn('[LocalStorage] Storage limit check failed (non-critical):', e.message);
  }
  return true;
}

export async function ensureProjectFolders({ projectId, customerName }) {
  // Check limit before ensuring folders (proactive check)
  await checkStorageLimit(0);
  
  const baseDir = getProjectBaseDir({ projectId, customerName });
  const surveyDir = path.join(baseDir, 'site_survey');
  const quotationDir = path.join(baseDir, 'quotation');
  await fs.mkdir(surveyDir, { recursive: true });
  await fs.mkdir(quotationDir, { recursive: true });
  return { baseDir, surveyDir, quotationDir };
}

function parseDataUri(dataUri) {
  const s = String(dataUri || '');
  const m = s.match(/^data:([^;]+);base64,(.*)$/i);
  if (m) {
    return { mimeType: m[1], base64: m[2] };
  }

  // Fallback for raw base64 or partially prefixed strings
  const parts = s.split(',');
  const base64 = parts.length > 1 ? parts[1] : parts[0];
  let mimeType = 'application/octet-stream';
  if (parts.length > 1) {
    mimeType = (parts[0].match(/:(.*?);/) || [])[1] || 'application/octet-stream';
  } else {
    mimeType = 'image/jpeg'; // Default assumption for raw strings in this app
  }

  if (base64 && base64.length > 10) {
    return { mimeType, base64 };
  }

  return null;
}

function extForMime(mimeType) {
  const m = String(mimeType || '').toLowerCase();
  if (m === 'image/jpeg' || m === 'image/jpg') return 'jpg';
  if (m === 'image/png') return 'png';
  if (m === 'application/pdf') return 'pdf';
  return 'bin';
}

export async function writeBase64DataUriToFile({ dir, fileNameBase, dataUri }) {
  const parsed = parseDataUri(dataUri);
  if (!parsed?.base64) return null;
  
  const buf = Buffer.from(parsed.base64, 'base64');
  // Check limit before writing
  await checkStorageLimit(buf.length);
  
  const ext = extForMime(parsed.mimeType);
  const safeBase = slugifySegment(fileNameBase);
  const fileName = `${safeBase}.${ext}`;
  const absPath = path.join(dir, fileName);
  await fs.writeFile(absPath, buf);
  return { absPath, fileName, mimeType: parsed.mimeType };
}

export function toRelativeUploadPath(absPath) {
  const rel = path.relative(UPLOADS_ROOT, absPath);
  return rel.split(path.sep).join('/');
}

export function resolveRelativeUploadPath(relPath) {
  const rel = String(relPath || '').replace(/\\/g, '/');
  const abs = path.resolve(UPLOADS_ROOT, rel);
  if (!abs.startsWith(UPLOADS_ROOT)) {
    throw new Error('Invalid path');
  }
  return abs;
}

export async function saveBufferToFile({ dir, fileNameBase, buffer, mimeType, ext }) {
  if (!buffer) return null;
  
  // Check limit before writing
  await checkStorageLimit(buffer.length);
  
  const safeBase = slugifySegment(fileNameBase);
  const fileExt = ext || extForMime(mimeType);
  const fileName = `${safeBase}.${fileExt}`;
  const absPath = path.join(dir, fileName);
  await fs.writeFile(absPath, buffer);
  return { absPath, fileName, mimeType };
}

export async function listFilesRecursive(dir) {
  const out = [];
  const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => []);
  for (const e of entries) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) {
      out.push(...(await listFilesRecursive(p)));
    } else {
      const stat = await fs.stat(p).catch(() => null);
      out.push({ absPath: p, name: e.name, size: stat?.size || 0, mtimeMs: stat?.mtimeMs || 0 });
    }
  }
  return out;
}
