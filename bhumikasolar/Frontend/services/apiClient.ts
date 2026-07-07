export function apiBaseUrl(): string {
  const raw = (import.meta as any).env?.VITE_API_BASE_URL;
  const base = typeof raw === 'string' ? raw.trim() : '';
  return base.replace(/\/+$/, '');
}

export function apiUrl(path: string): string {
  const p = String(path || '');
  if (!p) return apiBaseUrl();
  if (/^https?:\/\//i.test(p)) return p;

  const base = apiBaseUrl();
  // If no base URL is configured, rely on a relative path so Vite dev proxy can handle /api
  // and production can serve the frontend + backend behind the same origin.
  if (!base) return p;

  // Prevent double '/api' when base already includes it.
  // Example: base='https://domain.com/api' and path='/api/auth/login'
  const baseEndsWithApi = /\/api$/i.test(base);
  const pathStartsWithApi = /^\/api(\/|$)/i.test(p);
  if (baseEndsWithApi && pathStartsWithApi) {
    const trimmed = p.replace(/^\/api/i, '');
    const rest = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
    return `${base}${rest}`;
  }

  if (p.startsWith('/')) return `${base}${p}`;
  return `${base}/${p}`;
}

export function dispatchToast(message: string, type: 'success' | 'error' | 'info' = 'info') {
  if (typeof window === 'undefined') return;
  const msg = String(message || '').trim();
  if (!msg) return;
  window.dispatchEvent(new CustomEvent('app-toast', { detail: { message: msg, type } }));
}

function defaultSuccessMessage(method: string, input: string) {
  const m = String(method || '').toUpperCase();
  const p = String(input || '');
  if (m === 'POST') return 'Created successfully.';
  if (m === 'PUT' || m === 'PATCH') return 'Saved successfully.';
  if (m === 'DELETE') return 'Deleted successfully.';
  if (p.includes('/disable')) return 'Disabled successfully.';
  return 'Success.';
}

export async function apiFetch(input: string, init?: RequestInit): Promise<Response> {
  const method = String(init?.method || 'GET').toUpperCase();
  try {
    const res = await fetch(apiUrl(input), init);

    if (!res.ok) {
      let msg = '';
      try {
        const data = await res.clone().json();
        msg = String((data as any)?.error || (data as any)?.message || '').trim();
      } catch {
        msg = '';
      }
      const fallback = `Request failed (${res.status})`;
      dispatchToast(msg || fallback, 'error');
      return res;
    }

    if (method !== 'GET') {
      dispatchToast(defaultSuccessMessage(method, input), 'success');
    }
    return res;
  } catch (e: any) {
    dispatchToast(String(e?.message || 'Network error'), 'error');
    throw e;
  }
}
