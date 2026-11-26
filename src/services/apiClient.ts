import {
  AuthSession,
  ClientTenant,
  ReferencesPayload,
  TenantDataPayload,
} from '../types/schema';

const SESSION_KEY = 'soloecia_auth_session_v2';

export function getStoredSession(): AuthSession | null {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AuthSession;
    if (!parsed?.token || !parsed?.user?.id) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveSession(session: AuthSession): void {
  sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
}

/**
 * Phase 0 strict cache wipe on logout or tenant switch:
 * Clears 100% of sessionStorage, localStorage (except theme preference), and returns cleanly.
 */
export function clearAllClientCaches(preserveSession = false): void {
  const theme = localStorage.getItem('soloecia_theme');
  localStorage.clear();
  if (theme) localStorage.setItem('soloecia_theme', theme);

  if (!preserveSession) {
    sessionStorage.clear();
  } else {
    const sess = sessionStorage.getItem(SESSION_KEY);
    sessionStorage.clear();
    if (sess) sessionStorage.setItem(SESSION_KEY, sess);
  }
}

export async function apiLogin(identifier: string, password: string): Promise<AuthSession> {
  const res = await fetch('/api/auth-login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier, password }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Falha na autenticação (${res.status})`);
  }

  const session: AuthSession = { token: data.token, user: data.user };
  clearAllClientCaches(false);
  saveSession(session);
  return session;
}

export async function apiFetchClientData(
  token: string,
  clientId: string
): Promise<{
  tenantData: TenantDataPayload;
  references: ReferencesPayload;
  permittedTenants: ClientTenant[];
}> {
  const url = `/api/client-data?client_id=${encodeURIComponent(clientId)}`;
  const res = await fetch(url, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
      'Cache-Control': 'no-store',
    },
  });

  const data = await res.json().catch(() => ({}));
  if (res.status === 401) {
    clearAllClientCaches(false);
    throw new Error('Sessão expirada. Faça login novamente.');
  }
  if (res.status === 403) {
    throw new Error(data.error || 'Acesso negado (403 Forbidden) para este cliente.');
  }
  if (!res.ok) {
    throw new Error(data.error || `Erro ao carregar dados do cliente (${res.status})`);
  }

  return data;
}
