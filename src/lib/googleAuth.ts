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

const STORAGE_LAST_EMAIL_KEY = 'sales_ledger_oauth_email_v1';
const STORAGE_SCOPE_GRANTED_KEY = 'sales_ledger_oauth_scope_v1';

// Clean up any legacy token entries from localStorage (tokens stay in-memory only)
const LEGACY_STORAGE_TOKEN_KEY = 'sales_ledger_oauth_token_v1';
const LEGACY_STORAGE_TOKEN_EXP_KEY = 'sales_ledger_oauth_exp_v1';

const DEFAULT_TOKEN_TTL_MS = 50 * 60 * 1000; // 50 minutes safe default

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);

// Keep Firebase auth session persisted locally until explicit sign-out
void setPersistence(auth, browserLocalPersistence).catch(() => {
  // Ignore persistence configuration errors in restricted environments
});

let isSigningIn = false;
// In-memory access token cache (never stored in localStorage/sessionStorage)
let cachedAccessToken: string | null = null;
let cachedTokenExpMs = 0;
let activeRefreshPromise: Promise<string | null> | null = null;
let expiryNotificationTimer: number | null = null;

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

function purgeLegacyStoredTokens() {
  removeStorage(LEGACY_STORAGE_TOKEN_KEY);
  removeStorage(LEGACY_STORAGE_TOKEN_EXP_KEY);
}

purgeLegacyStoredTokens();

function clearExpiryTimer() {
  if (expiryNotificationTimer !== null && typeof window !== 'undefined') {
    window.clearTimeout(expiryNotificationTimer);
    expiryNotificationTimer = null;
  }
}

function scheduleExpiryNotification(expMs: number) {
  clearExpiryTimer();
  if (typeof window === 'undefined') return;
  const delay = Math.max(30_000, expMs - Date.now());
  expiryNotificationTimer = window.setTimeout(() => {
    cachedAccessToken = null;
    cachedTokenExpMs = 0;
    notifyTokenListeners(false);
  }, delay);
}

function setInMemoryToken(token: string, expiresInSeconds?: number) {
  const ttlMs =
    expiresInSeconds && expiresInSeconds > 120
      ? (expiresInSeconds - 120) * 1000
      : DEFAULT_TOKEN_TTL_MS;
  const expMs = Date.now() + ttlMs;
  cachedAccessToken = token;
  cachedTokenExpMs = expMs;
  scheduleExpiryNotification(expMs);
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
    const expiresInSeconds = data?.expires_in
      ? Number(data.expires_in)
      : undefined;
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

function formatSignInError(error: unknown): Error {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code || '')
      : '';

  if (code === 'auth/popup-blocked') {
    return new Error(
      'เบราว์เซอร์บล็อกหน้าต่างป๊อปอัป กรุณาอนุญาต Pop-up สำหรับเว็บไซต์นี้แล้วกดเข้าสู่ระบบอีกครั้ง'
    );
  }
  if (
    code === 'auth/popup-closed-by-user' ||
    code === 'auth/cancelled-popup-request'
  ) {
    return new Error(
      'ปิดหน้าต่างเข้าสู่ระบบก่อนเสร็จสิ้น กรุณากดปุ่มเข้าสู่ระบบอีกครั้ง'
    );
  }
  if (code === 'auth/unauthorized-domain') {
    return new Error(
      'โดเมนนี้ยังไม่ได้รับอนุญาตใน Firebase Auth กรุณาเพิ่มโดเมนใน Firebase Console → Authorized domains'
    );
  }
  if (error instanceof Error) {
    return error;
  }
  return new Error('เข้าสู่ระบบด้วย Google ไม่สำเร็จ กรุณาลองใหม่อีกครั้ง');
}

export const initAuth = (
  onAuthSuccess?: (user: User, token: string | null) => void,
  onAuthFailure?: () => void
) => {
  return onAuthStateChanged(auth, (user: User | null) => {
    if (user) {
      if (user.email) {
        writeStorage(STORAGE_LAST_EMAIL_KEY, user.email);
      }
      if (
        cachedAccessToken &&
        (!cachedTokenExpMs || Date.now() < cachedTokenExpMs)
      ) {
        if (onAuthSuccess) onAuthSuccess(user, cachedAccessToken);
      } else if (!isSigningIn) {
        cachedAccessToken = null;
        cachedTokenExpMs = 0;
        clearExpiryTimer();
        notifyTokenListeners(false);
        if (onAuthFailure) onAuthFailure();
      }
    } else {
      cachedAccessToken = null;
      cachedTokenExpMs = 0;
      clearExpiryTimer();
      notifyTokenListeners(false);
      if (onAuthFailure) onAuthFailure();
    }
  });
};

export interface GoogleSignInOptions {
  forceAccountChooser?: boolean;
}

// Must be called directly from a button click or user interaction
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
      throw new Error(
        'ไม่สามารถรับสิทธิ์การเข้าถึง Google Sheets ได้ กรุณาลองใหม่อีกครั้ง'
      );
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
    setInMemoryToken(credential.accessToken, info.expiresInSeconds);

    return { user: result.user, accessToken: credential.accessToken };
  } catch (error) {
    console.error('Sign in error:', error);
    throw formatSignInError(error);
  } finally {
    isSigningIn = false;
  }
};

export const refreshAccessToken = async ({
  interactive = false,
}: {
  interactive?: boolean;
} = {}): Promise<string | null> => {
  const existing = await getAccessToken();
  if (existing) return existing;

  // Never trigger popups in background/non-interactive contexts
  if (!interactive) {
    return null;
  }

  if (activeRefreshPromise) {
    return activeRefreshPromise;
  }

  activeRefreshPromise = (async () => {
    try {
      const res = await googleSignIn({ forceAccountChooser: false });
      return res?.accessToken || null;
    } finally {
      activeRefreshPromise = null;
    }
  })();

  return activeRefreshPromise;
};

export const getAccessToken = async (): Promise<string | null> => {
  if (
    cachedAccessToken &&
    (!cachedTokenExpMs || Date.now() < cachedTokenExpMs)
  ) {
    return cachedAccessToken;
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
  clearExpiryTimer();
  purgeLegacyStoredTokens();
  notifyTokenListeners(false);
};

export const logout = async () => {
  await auth.signOut();
  clearAccessToken();
  removeStorage(STORAGE_LAST_EMAIL_KEY);
};
