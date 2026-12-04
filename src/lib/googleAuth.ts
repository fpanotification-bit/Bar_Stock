import { initializeApp } from 'firebase/app';
import {
  browserLocalPersistence,
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  setPersistence,
  signInWithPopup,
  User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

export const SCOPES = ['https://www.googleapis.com/auth/spreadsheets'];

const STORAGE_TOKEN_KEY = 'sales_ledger_oauth_token_v1';
const STORAGE_TOKEN_EXP_KEY = 'sales_ledger_oauth_exp_v1';
const STORAGE_LAST_EMAIL_KEY = 'sales_ledger_oauth_email_v1';
const STORAGE_SCOPE_GRANTED_KEY = 'sales_ledger_oauth_scope_v1';

const DEFAULT_TOKEN_TTL_MS = 50 * 60 * 1000; // 50 minutes safe default
const PROACTIVE_REFRESH_BUFFER_MS = 8 * 60 * 1000; // Refresh silently when < 8 min left
const SILENT_GIS_TIMEOUT_MS = 5000;

interface GisTokenResponse {
  access_token?: string;
  expires_in?: number | string;
  scope?: string;
  error?: string;
  error_description?: string;
}

interface GisTokenClient {
  requestAccessToken: (overrideConfig?: {
    prompt?: string;
    hint?: string;
  }) => void;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        oauth2?: {
          initTokenClient: (config: {
            client_id: string;
            scope: string;
            hint?: string;
            prompt?: string;
            callback: (response: GisTokenResponse) => void;
            error_callback?: (error: { type?: string; message?: string }) => void;
          }) => GisTokenClient;
        };
      };
    };
  }
}

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);

// Keep Firebase auth session persisted locally until explicit sign-out
void setPersistence(auth, browserLocalPersistence).catch(() => {
  // Ignore persistence configuration errors in restricted environments
});

const OAUTH_CLIENT_ID =
  (firebaseConfig as { oAuthClientId?: string }).oAuthClientId || '';

let isSigningIn = false;
let cachedAccessToken: string | null = null;
let cachedTokenExpMs = 0;
let activeRefreshPromise: Promise<string | null> | null = null;
let proactiveRefreshTimer: number | null = null;
let visibilityListenersBound = false;

type TokenStatusListener = (hasValidToken: boolean) => void;
const tokenListeners = new Set<TokenStatusListener>();

function notifyTokenListeners(hasValid: boolean) {
  for (const listener of tokenListeners) {
    try {
      listener(hasValid);
    } catch {
      // ignore listener errors
    }
  }
}

export function subscribeTokenStatus(
  listener: TokenStatusListener
): () => void {
  tokenListeners.add(listener);
  return () => {
    tokenListeners.delete(listener);
  };
}

function readStorage(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // ignore storage errors
  }
}

function removeStorage(key: string) {
  try {
    localStorage.removeItem(key);
  } catch {
    // ignore storage errors
  }
}

function loadStoredToken(): { token: string; expMs: number } | null {
  const token = readStorage(STORAGE_TOKEN_KEY);
  if (!token) return null;
  const expRaw = readStorage(STORAGE_TOKEN_EXP_KEY);
  const expMs = expRaw ? Number(expRaw) : 0;
  if (!expMs || Date.now() >= expMs) {
    removeStorage(STORAGE_TOKEN_KEY);
    removeStorage(STORAGE_TOKEN_EXP_KEY);
    return null;
  }
  return { token, expMs };
}

function clearProactiveRefreshTimer() {
  if (proactiveRefreshTimer !== null && typeof window !== 'undefined') {
    window.clearTimeout(proactiveRefreshTimer);
    proactiveRefreshTimer = null;
  }
}

function scheduleProactiveRefresh(expMs: number) {
  clearProactiveRefreshTimer();
  if (typeof window === 'undefined') return;
  const delay = Math.max(
    60_000,
    expMs - Date.now() - PROACTIVE_REFRESH_BUFFER_MS
  );
  proactiveRefreshTimer = window.setTimeout(() => {
    if (auth.currentUser) {
      void refreshAccessToken({ interactive: false });
    }
  }, delay);
}

function saveTokenToStorage(token: string, expiresInSeconds?: number) {
  const ttlMs =
    expiresInSeconds && expiresInSeconds > 120
      ? (expiresInSeconds - 120) * 1000
      : DEFAULT_TOKEN_TTL_MS;
  const expMs = Date.now() + ttlMs;
  cachedAccessToken = token;
  cachedTokenExpMs = expMs;
  writeStorage(STORAGE_TOKEN_KEY, token);
  writeStorage(STORAGE_TOKEN_EXP_KEY, String(expMs));
  scheduleProactiveRefresh(expMs);
  notifyTokenListeners(true);
}

export function getLastSignedInEmail(): string | null {
  return readStorage(STORAGE_LAST_EMAIL_KEY) || auth.currentUser?.email || null;
}

function getHasGrantedScope(): boolean {
  return readStorage(STORAGE_SCOPE_GRANTED_KEY) === '1';
}

interface TokenInfoResult {
  valid: boolean;
  hasSheetsScope: boolean;
  expiresInSeconds?: number;
}

async function inspectTokenInfo(accessToken: string): Promise<TokenInfoResult> {
  try {
    const res = await fetch(
      `https://oauth2.googleapis.com/tokeninfo?access_token=${encodeURIComponent(
        accessToken
      )}`
    );
    if (res.status === 400 || res.status === 401) {
      return { valid: false, hasSheetsScope: false };
    }
    if (!res.ok) {
      return { valid: true, hasSheetsScope: true };
    }
    const data = await res.json();
    const grantedScopes: string = data?.scope || '';
    const expiresInSeconds = data?.expires_in ? Number(data.expires_in) : undefined;
    const hasSheetsScope = grantedScopes.includes(
      'https://www.googleapis.com/auth/spreadsheets'
    );
    return {
      valid: expiresInSeconds === undefined || expiresInSeconds > 30,
      hasSheetsScope,
      expiresInSeconds,
    };
  } catch {
    return { valid: true, hasSheetsScope: true };
  }
}

async function requestGisSilentToken(): Promise<string | null> {
  if (typeof window === 'undefined' || !OAUTH_CLIENT_ID) return null;

  // Wait briefly if GIS script is still loading
  if (!window.google?.accounts?.oauth2?.initTokenClient) {
    await new Promise<void>((resolve) => {
      let elapsed = 0;
      const timer = window.setInterval(() => {
        elapsed += 150;
        if (window.google?.accounts?.oauth2?.initTokenClient || elapsed >= 1500) {
          window.clearInterval(timer);
          resolve();
        }
      }, 150);
    });
  }

  const initTokenClient = window.google?.accounts?.oauth2?.initTokenClient;
  if (!initTokenClient) return null;

  const loginHint = getLastSignedInEmail();

  return await new Promise<string | null>((resolve) => {
    let settled = false;
    const finish = (token: string | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeoutId);
      resolve(token);
    };

    const timeoutId = window.setTimeout(() => {
      finish(null);
    }, SILENT_GIS_TIMEOUT_MS);

    try {
      const client = initTokenClient({
        client_id: OAUTH_CLIENT_ID,
        scope: SCOPES.join(' '),
        hint: loginHint || undefined,
        callback: (response) => {
          if (response?.error || !response?.access_token) {
            finish(null);
            return;
          }
          const expiresIn = response.expires_in
            ? Number(response.expires_in)
            : undefined;
          const grantedScope = response.scope || '';
          if (
            grantedScope &&
            !grantedScope.includes('https://www.googleapis.com/auth/spreadsheets')
          ) {
            finish(null);
            return;
          }
          writeStorage(STORAGE_SCOPE_GRANTED_KEY, '1');
          saveTokenToStorage(
            response.access_token,
            Number.isFinite(expiresIn) ? expiresIn : undefined
          );
          finish(response.access_token);
        },
        error_callback: () => {
          finish(null);
        },
      });

      client.requestAccessToken({
        prompt: '',
        hint: loginHint || undefined,
      });
    } catch {
      finish(null);
    }
  });
}

function bindVisibilityRefreshListeners() {
  if (visibilityListenersBound || typeof window === 'undefined') return;
  visibilityListenersBound = true;

  const maybeRefreshIfNearExpiry = () => {
    if (!auth.currentUser) return;
    if (document.visibilityState === 'hidden') return;
    const stored = loadStoredToken();
    const expMs = cachedTokenExpMs || stored?.expMs || 0;
    const hasValid = Boolean(cachedAccessToken || stored?.token);
    if (!hasValid || expMs - Date.now() < PROACTIVE_REFRESH_BUFFER_MS) {
      void refreshAccessToken({ interactive: false });
    }
  };

  document.addEventListener('visibilitychange', maybeRefreshIfNearExpiry);
  window.addEventListener('focus', maybeRefreshIfNearExpiry);
}

export const initAuth = (
  onAuthSuccess?: (user: User, token: string | null) => void,
  onAuthFailure?: () => void
) => {
  bindVisibilityRefreshListeners();

  return onAuthStateChanged(auth, async (user: User | null) => {
    if (user) {
      if (user.email) {
        writeStorage(STORAGE_LAST_EMAIL_KEY, user.email);
      }
      const stored = loadStoredToken();
      const candidateToken = cachedAccessToken || stored?.token || null;
      if (candidateToken) {
        const info = await inspectTokenInfo(candidateToken);
        if (info.valid && info.hasSheetsScope) {
          saveTokenToStorage(candidateToken, info.expiresInSeconds);
          writeStorage(STORAGE_SCOPE_GRANTED_KEY, '1');
          if (onAuthSuccess) onAuthSuccess(user, candidateToken);
          return;
        }
        clearAccessToken();
      }

      // Firebase session is still signed in: try silent GIS refresh before falling back
      if (!isSigningIn) {
        const silentToken = await refreshAccessToken({ interactive: false });
        if (onAuthSuccess) {
          onAuthSuccess(user, silentToken);
        }
      }
    } else {
      cachedAccessToken = null;
      cachedTokenExpMs = 0;
      clearProactiveRefreshTimer();
      removeStorage(STORAGE_TOKEN_KEY);
      removeStorage(STORAGE_TOKEN_EXP_KEY);
      notifyTokenListeners(false);
      if (onAuthFailure) onAuthFailure();
    }
  });
};

export interface GoogleSignInOptions {
  forceAccountChooser?: boolean;
}

export const googleSignIn = async (
  options?: GoogleSignInOptions
): Promise<{
  user: User;
  accessToken: string;
} | null> => {
  try {
    isSigningIn = true;

    const provider = new GoogleAuthProvider();
    for (const scope of SCOPES) {
      provider.addScope(scope);
    }

    const lastEmail = getLastSignedInEmail();
    const hasGrantedScope = getHasGrantedScope();

    if (options?.forceAccountChooser) {
      provider.setCustomParameters({
        prompt: 'select_account',
        include_granted_scopes: 'true',
      });
    } else if (lastEmail && hasGrantedScope) {
      provider.setCustomParameters({
        login_hint: lastEmail,
        include_granted_scopes: 'true',
      });
    } else if (lastEmail) {
      provider.setCustomParameters({
        login_hint: lastEmail,
        prompt: 'consent',
        include_granted_scopes: 'true',
      });
    } else {
      provider.setCustomParameters({
        prompt: 'consent',
        include_granted_scopes: 'true',
      });
    }

    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('ไม่สามารถรับสิทธิ์การเข้าถึง Google Sheets ได้ กรุณาลองใหม่อีกครั้ง');
    }

    const info = await inspectTokenInfo(credential.accessToken);
    if (!info.hasSheetsScope) {
      clearAccessToken();
      removeStorage(STORAGE_SCOPE_GRANTED_KEY);
      throw new Error(
        'ยังไม่ได้รับสิทธิ์เข้าถึง Google Sheets กรุณากดเข้าสู่ระบบอีกครั้งและติ๊กอนุญาตสิทธิ์ Google Sheets ในหน้าจอของ Google'
      );
    }

    if (result.user.email) {
      writeStorage(STORAGE_LAST_EMAIL_KEY, result.user.email);
    }
    writeStorage(STORAGE_SCOPE_GRANTED_KEY, '1');
    saveTokenToStorage(credential.accessToken, info.expiresInSeconds);

    return { user: result.user, accessToken: credential.accessToken };
  } catch (error) {
    console.error('Sign in error:', error);
    throw error;
  } finally {
    isSigningIn = false;
  }
};

export const refreshAccessToken = async ({
  interactive = false,
}: {
  interactive?: boolean;
} = {}): Promise<string | null> => {
  if (activeRefreshPromise) {
    return activeRefreshPromise;
  }

  activeRefreshPromise = (async () => {
    try {
      const silentToken = await requestGisSilentToken();
      if (silentToken) {
        return silentToken;
      }

      if (interactive) {
        const res = await googleSignIn({ forceAccountChooser: false });
        return res?.accessToken || null;
      }

      return null;
    } catch {
      return null;
    } finally {
      activeRefreshPromise = null;
    }
  })();

  return activeRefreshPromise;
};

export const getAccessToken = async (): Promise<string | null> => {
  if (cachedAccessToken && (!cachedTokenExpMs || Date.now() < cachedTokenExpMs)) {
    return cachedAccessToken;
  }
  const stored = loadStoredToken();
  if (stored) {
    cachedAccessToken = stored.token;
    cachedTokenExpMs = stored.expMs;
    scheduleProactiveRefresh(stored.expMs);
    return stored.token;
  }
  cachedAccessToken = null;
  cachedTokenExpMs = 0;
  return null;
};

export const ensureValidAccessToken = async (
  allowInteractive = true
): Promise<string | null> => {
  const existing = await getAccessToken();
  if (existing) return existing;
  return await refreshAccessToken({ interactive: allowInteractive });
};

export const clearAccessToken = () => {
  cachedAccessToken = null;
  cachedTokenExpMs = 0;
  clearProactiveRefreshTimer();
  removeStorage(STORAGE_TOKEN_KEY);
  removeStorage(STORAGE_TOKEN_EXP_KEY);
  notifyTokenListeners(false);
};

export const logout = async () => {
  await auth.signOut();
  clearAccessToken();
  removeStorage(STORAGE_LAST_EMAIL_KEY);
};
