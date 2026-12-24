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

export function getGoogleClientId(): string {
  return (import.meta.env.VITE_GOOGLE_CLIENT_ID || '').trim();
}

export function isGoogleConfigured(): boolean {
  return getGoogleClientId().length > 0;
}

export function getOAuthRedirectUri(): string {
  // Always use the exact current origin + pathname without query/hash (works on GitHub Pages & localhost)
  const { origin, pathname } = window.location;
  return `${origin}${pathname}`;
}

let cachedToken: string | null = null;
let cachedExpiresAt = 0;

/**
 * Checks if Google just redirected back to our app with `#access_token=...` in the URL hash.
 * Works reliably on Android Chrome, iOS Safari, and installed PWAs (unlike GIS popup `/gsi/transform`).
 */
export async function consumeOAuthRedirectCallback(): Promise<{
  token: string;
  user: UserProfile;
} | null> {
  const rawHash = window.location.hash;
  if (!rawHash || rawHash.length < 2) return null;

  const params = new URLSearchParams(rawHash.slice(1));
  const accessToken = params.get('access_token');
  const error = params.get('error');

  if (!accessToken && !error) return null;

  // Clean URL bar immediately so refreshing doesn't re-process the hash
  window.history.replaceState(null, '', window.location.pathname + window.location.search);

  if (error) {
    const desc = params.get('error_description') || error;
    throw new Error(`Google rechazó el inicio de sesión: ${desc}`);
  }

  if (!accessToken) return null;

  const expiresIn = Number(params.get('expires_in') || '3600');
  const expiresAt = Date.now() + expiresIn * 1000;
  cachedToken = accessToken;
  cachedExpiresAt = expiresAt;

  const user = await fetchUserProfile(accessToken);
  await Promise.all([
    saveStorageItem(TOKEN_STORAGE_KEY, accessToken),
    saveStorageItem(EXPIRES_STORAGE_KEY, String(expiresAt)),
    saveStorageItem(USER_STORAGE_KEY, JSON.stringify(user)),
  ]);

  return { token: accessToken, user };
}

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

/**
 * Starts standard OAuth 2.0 full-page redirect flow (NO popup, NO `/gsi/transform` blank screen).
 */
export async function signInWithGoogle(silent = false): Promise<{
  token: string;
  user: UserProfile;
} | null> {
  const clientId = getGoogleClientId();
  if (!clientId) {
    throw new Error('VITE_GOOGLE_CLIENT_ID no está configurado.');
  }

  const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  authUrl.searchParams.set('client_id', clientId);
  authUrl.searchParams.set('redirect_uri', getOAuthRedirectUri());
  authUrl.searchParams.set('response_type', 'token');
  authUrl.searchParams.set('scope', GOOGLE_SCOPES);
  authUrl.searchParams.set('include_granted_scopes', 'true');
  authUrl.searchParams.set('prompt', silent ? 'none' : 'select_account');

  window.location.assign(authUrl.toString());
  return null;
}

export async function signOutGoogle(): Promise<void> {
  const token = cachedToken || (await loadStorageItem(TOKEN_STORAGE_KEY));
  cachedToken = null;
  cachedExpiresAt = 0;

  if (token) {
    try {
      void fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(token)}`, {
        method: 'POST',
      });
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
