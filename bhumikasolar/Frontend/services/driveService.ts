export interface DriveConfig {
  enabled: boolean;
}

export interface DriveFolderResult {
  folderId: string;
}

export interface DriveUploadResult {
  fileId: string;
}

export interface DriveService {
  ensureClientFolder: (clientKey: string) => Promise<DriveFolderResult>;
  ensureStageFolder: (clientFolderId: string, stage: string) => Promise<DriveFolderResult>;
  uploadFile: (args: { folderId: string; fileName: string; bytesBase64: string; mimeType: string }) => Promise<DriveUploadResult>;
  deleteFile: (fileId: string) => Promise<{ ok: boolean }>;
  makePublic: (fileId: string) => Promise<{ ok: boolean }>;
}

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const token = (typeof window !== 'undefined') ? (localStorage.getItem('auth_token') || '') : '';
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    },
    body: JSON.stringify(body)
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data && data.error) ? String(data.error) : `Request failed: ${res.status}`);
  }
  return data as T;
}

export function getDriveService(config: DriveConfig): DriveService {
  if (!config.enabled) {
    return {
      ensureClientFolder: async () => ({ folderId: '' }),
      ensureStageFolder: async () => ({ folderId: '' }),
      uploadFile: async () => ({ fileId: '' }),
      deleteFile: async () => ({ ok: true }),
      makePublic: async () => ({ ok: true })
    };
  }

  return {
    ensureClientFolder: async (clientKey: string) => {
      return postJson<DriveFolderResult>('/api/drive/ensure-client-folder', { clientKey });
    },
    ensureStageFolder: async (clientFolderId: string, stage: string) => {
      return postJson<DriveFolderResult>('/api/drive/ensure-stage-folder', { clientFolderId, stage });
    },
    uploadFile: async (args) => {
      return postJson<DriveUploadResult>('/api/drive/upload', args);
    },
    deleteFile: async (fileId: string) => {
      return postJson<{ ok: boolean }>('/api/drive/delete', { fileId });
    },
    makePublic: async (fileId: string) => {
      return postJson<{ ok: boolean }>('/api/drive/make-public', { fileId });
    }
  };
}
