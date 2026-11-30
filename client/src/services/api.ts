import axios, { AxiosError, InternalAxiosRequestConfig } from 'axios';

// En production (interface servie par le serveur Node), l'API est sur la même origine : /api
export const API_URL = import.meta.env.VITE_API_URL || (import.meta.env.PROD ? '/api' : 'http://localhost:5000/api');

// Seuls les jetons de session sont conservés côté navigateur (jamais de données métier).
const ACCESS = 'sm_access_token';
const REFRESH = 'sm_refresh_token';
export const tokenStore = {
  get access() { return localStorage.getItem(ACCESS); },
  get refresh() { return localStorage.getItem(REFRESH); },
  set(access: string, refresh: string) { localStorage.setItem(ACCESS, access); localStorage.setItem(REFRESH, refresh); },
  clear() { localStorage.removeItem(ACCESS); localStorage.removeItem(REFRESH); }
};

export const api = axios.create({ baseURL: API_URL, timeout: 20000 });

api.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  const t = tokenStore.access;
  if (t) config.headers.Authorization = `Bearer ${t}`;
  return config;
});

let refreshing: Promise<boolean> | null = null;
async function refreshSession(): Promise<boolean> {
  const refreshToken = tokenStore.refresh;
  if (!refreshToken) return false;
  try {
    const { data } = await axios.post(`${API_URL}/auth/refresh`, { refreshToken });
    tokenStore.set(data.accessToken, data.refreshToken);
    return true;
  } catch {
    return false;
  }
}

api.interceptors.response.use(
  (r) => r,
  async (error: AxiosError) => {
    const original = error.config as (InternalAxiosRequestConfig & { _retried?: boolean }) | undefined;
    const isAuthCall = original?.url?.startsWith('/auth/login') || original?.url?.startsWith('/auth/refresh');
    if (error.response?.status === 401 && original && !original._retried && !isAuthCall && tokenStore.refresh) {
      original._retried = true;
      refreshing = refreshing ?? refreshSession().finally(() => { refreshing = null; });
      if (await refreshing) return api(original);
      tokenStore.clear();
      window.dispatchEvent(new Event('auth:logout'));
    }
    return Promise.reject(error);
  }
);

/** Message d'erreur lisible (message du serveur, champs invalides, ou erreur réseau). */
export function errorMessage(err: unknown): string {
  const e = err as AxiosError<{ message?: string; details?: { fields?: Record<string, string> } }>;
  if (e?.response) {
    const fields = e.response.data?.details?.fields;
    const first = fields ? Object.entries(fields)[0] : null;
    return first ? `${e.response.data?.message} ${first[1]}` : e.response.data?.message || `Erreur ${e.response.status}`;
  }
  if (e?.code === 'ERR_NETWORK' || e?.code === 'ECONNABORTED') return "Impossible de joindre le serveur. Vérifiez que le backend est démarré (http://localhost:5000).";
  return (err as Error)?.message || 'Erreur inconnue';
}

export const fieldErrors = (err: unknown): Record<string, string> =>
  ((err as AxiosError<{ details?: { fields?: Record<string, string> } }>)?.response?.data?.details?.fields) || {};

export const errorCode = (err: unknown): string | undefined =>
  (err as AxiosError<{ details?: { code?: string } }>)?.response?.data?.details?.code;

/** PostgreSQL renvoie null pour les champs vides ; l'UI existante attend undefined (ou '' pour les champs texte d'élève). */
export function nullToUndef<T>(value: T): T {
  if (Array.isArray(value)) return value.map(nullToUndef) as unknown as T;
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) out[k] = v === null ? undefined : nullToUndef(v);
    return out as T;
  }
  return value;
}
