import type { UserProfile } from '../types/shopping';
import { loadStorageItem, removeStorageItem, saveStorageItem } from '../utils/storage';

const TOKEN_STORAGE_KEY = 'shopping_app_oauth_token';
const USER_STORAGE_KEY = 'shopping_app_user_profile';
const EXPIRES_STORAGE_KEY = 'shopping_app_token_expires';

export const GOOGLE_SCOPES = [
  'openid',
  'email',
  'profile',
  'https://www.googleapis.com/auth/spreadsheets',
  'https://www.googleapis.com/auth/drive',
].join(' ');

interface TokenClient {
  requestAccessToken: (overrideConfig?: { prompt?: string }) => void;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        oauth2?: {
          initTokenClient: (config: {
            client_id: string;
            scope: string;
            callback: (resp: {
              access_token?: string;
              expires_in?: number;
              error?: string;
              error_description?: string;
            }) => void;
          }) => TokenClient;
          revoke: (token: string, done?: () => void) => void;
        };
      };
    };
  }
}

export function getGoogleClientId(): string {
  return (import.meta.env.VITE_GOOGLE_CLIENT_ID || '').trim();
}

export function isGoogleConfigured(): boolean {
  return getGoogleClientId().length > 0;
}

let cachedToken: string | null = null;
let cachedExpiresAt = 0;

export async function getStoredSession(): Promise<{
  token: string | null;
  user: UserProfile | null;
  isExpired: boolean;
}> {
  const [token, userJson, expiresStr] = await Promise.all([
    loadStorageItem(TOKEN_STORAGE_KEY),
    loadStorageItem(USER_STORAGE_KEY),
    loadStorageItem(EXPIRES_STORAGE_KEY),
  ]);

  let user: UserProfile | null = null;
  if (userJson) {
    try {
      user = JSON.parse(userJson) as UserProfile;
    } catch {
      user = null;
    }
  }

  const expiresAt = expiresStr ? Number(expiresStr) : 0;
  const isExpired = !token || !expiresAt || Date.now() > expiresAt - 60_000;

  if (token && !isExpired) {
    cachedToken = token;
    cachedExpiresAt = expiresAt;
  }

  return { token, user, isExpired };
}

export async function getAccessToken(): Promise<string | null> {
  if (cachedToken && Date.now() < cachedExpiresAt - 60_000) {
    return cachedToken;
  }
  const session = await getStoredSession();
  if (!session.isExpired && session.token) {
    return session.token;
  }
  return null;
}

async function waitForGisLoaded(timeoutMs = 6000): Promise<void> {
  const start = Date.now();
  while (!window.google?.accounts?.oauth2) {
    if (Date.now() - start > timeoutMs) {
      throw new Error(
        'No se pudo cargar Google Identity Services. Verifica tu conexión a internet.'
      );
    }
    await new Promise((r) => setTimeout(r, 120));
  }
}

export async function fetchUserProfile(accessToken: string): Promise<UserProfile> {
  const res = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    throw new Error('No se pudo obtener el perfil de Google.');
  }
  const data = (await res.json()) as { email: string; name?: string; picture?: string };
  return {
    email: data.email.toLowerCase(),
    name: data.name || data.email.split('@')[0],
    picture: data.picture,
  };
}

export async function signInWithGoogle(silent = false): Promise<{
  token: string;
  user: UserProfile;
}> {
  const clientId = getGoogleClientId();
  if (!clientId) {
    throw new Error('VITE_GOOGLE_CLIENT_ID no está configurado.');
  }

  await waitForGisLoaded();

  const token = await new Promise<string>((resolve, reject) => {
    const client = window.google!.accounts!.oauth2!.initTokenClient({
      client_id: clientId,
      scope: GOOGLE_SCOPES,
      callback: (resp) => {
        if (resp.error || !resp.access_token) {
          reject(new Error(resp.error_description || resp.error || 'Inicio de sesión cancelado.'));
          return;
        }
        const expiresAt = Date.now() + (resp.expires_in ?? 3600) * 1000;
        cachedToken = resp.access_token;
        cachedExpiresAt = expiresAt;
        void Promise.all([
          saveStorageItem(TOKEN_STORAGE_KEY, resp.access_token),
          saveStorageItem(EXPIRES_STORAGE_KEY, String(expiresAt)),
        ]);
        resolve(resp.access_token);
      },
    });
    client.requestAccessToken({ prompt: silent ? '' : 'select_account' });
  });

  const user = await fetchUserProfile(token);
  await saveStorageItem(USER_STORAGE_KEY, JSON.stringify(user));
  return { token, user };
}

export async function signOutGoogle(): Promise<void> {
  const token = cachedToken || (await loadStorageItem(TOKEN_STORAGE_KEY));
  cachedToken = null;
  cachedExpiresAt = 0;

  if (token && window.google?.accounts?.oauth2) {
    try {
      window.google.accounts.oauth2.revoke(token);
    } catch {
      // Ignore revoke failures
    }
  }

  await Promise.all([
    removeStorageItem(TOKEN_STORAGE_KEY),
    removeStorageItem(USER_STORAGE_KEY),
    removeStorageItem(EXPIRES_STORAGE_KEY),
  ]);
}
