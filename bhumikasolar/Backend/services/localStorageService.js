import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Root uploads directory: Backend/uploads/projects/<projectId>/
const UPLOADS_ROOT = path.join(__dirname, '..', 'uploads', 'projects');

/**
 * Save a file from a base64 string to the local uploads folder.
 *
 * @param {string|number} projectId - The project ID (used as folder name).
 * @param {string} fileName - Desired file name (e.g., 'Aadhaar_Card.jpg').
 * @param {string} base64String - The base64 content (with or without data URI prefix).
 * @param {string} [mimeType] - Optional mime type hint (used for logging only).
 * @returns {{ localPath: string, absolutePath: string } | null}
 *   localPath  – URL-friendly relative path, e.g. /uploads/projects/42/Aadhaar_Card.jpg
 *   absolutePath – Full filesystem path for reference
 *   Returns null on failure.
 */
export function saveFileFromBase64(projectId, fileName, base64String, mimeType = '') {
    try {
        if (!projectId || !fileName || !base64String) {
            console.error('[LocalStorage] Missing required parameters for saveFileFromBase64');
            return null;
        }

        // Strip data URI prefix if present
        const raw = String(base64String);
        const base64Data = raw.replace(/^data:.*;base64,/, '');

        if (!base64Data || base64Data.length < 10) {
            console.error('[LocalStorage] base64 data is too short or empty');
            return null;
        }

        const buffer = Buffer.from(base64Data, 'base64');
        if (!buffer || buffer.length === 0) {
            console.error('[LocalStorage] Failed to decode base64 to buffer');
            return null;
        }

        // Sanitize project ID and filename for filesystem safety
        const safeProjectId = String(projectId).replace(/[^a-zA-Z0-9_-]/g, '_');
        const safeFileName = String(fileName).replace(/[^a-zA-Z0-9._-]/g, '_');

        const projectDir = path.join(UPLOADS_ROOT, safeProjectId);

        // Create project directory if it doesn't exist
        if (!fs.existsSync(projectDir)) {
            fs.mkdirSync(projectDir, { recursive: true });
        }

        const filePath = path.join(projectDir, safeFileName);
        fs.writeFileSync(filePath, buffer);

        // Relative URL path (served by express.static)
        const localPath = `/uploads/projects/${safeProjectId}/${safeFileName}`;

        console.log(`[LocalStorage] Saved ${safeFileName} (${buffer.length} bytes) -> ${localPath}`);

        return { localPath, absolutePath: filePath };
    } catch (e) {
        console.error('[LocalStorage] Error saving file:', e);
        return null;
    }
}

/**
 * Save a file from a Buffer to the local uploads folder.
 *
 * @param {string|number} projectId
 * @param {string} fileName
 * @param {Buffer} buffer
 * @returns {{ localPath: string, absolutePath: string } | null}
 */
export function saveFileFromBuffer(projectId, fileName, buffer) {
    try {
        if (!projectId || !fileName || !buffer || buffer.length === 0) {
            console.error('[LocalStorage] Missing required parameters for saveFileFromBuffer');
            return null;
        }

        const safeProjectId = String(projectId).replace(/[^a-zA-Z0-9_-]/g, '_');
        const safeFileName = String(fileName).replace(/[^a-zA-Z0-9._-]/g, '_');

        const projectDir = path.join(UPLOADS_ROOT, safeProjectId);

        if (!fs.existsSync(projectDir)) {
            fs.mkdirSync(projectDir, { recursive: true });
        }

        const filePath = path.join(projectDir, safeFileName);
        fs.writeFileSync(filePath, buffer);

        const localPath = `/uploads/projects/${safeProjectId}/${safeFileName}`;
        console.log(`[LocalStorage] Saved ${safeFileName} (${buffer.length} bytes) -> ${localPath}`);

        return { localPath, absolutePath: filePath };
    } catch (e) {
        console.error('[LocalStorage] Error saving file from buffer:', e);
        return null;
    }
}

/**
 * Delete a local file by its relative URL path.
 *
 * @param {string} localPath - e.g. /uploads/projects/42/Aadhaar_Card.jpg
 * @returns {boolean}
 */
export function deleteLocalFile(localPath) {
    try {
        if (!localPath || typeof localPath !== 'string') return false;

        // Convert URL path to filesystem path
        const relative = localPath.replace(/^\/uploads\//, '');
        const absolutePath = path.join(__dirname, '..', 'uploads', relative);

        if (fs.existsSync(absolutePath)) {
            fs.unlinkSync(absolutePath);
            console.log(`[LocalStorage] Deleted: ${absolutePath}`);
            return true;
        }
        return false;
    } catch (e) {
        console.error('[LocalStorage] Error deleting file:', e);
        return false;
    }
}
