import { initializeApp, getApps, getApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut } from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import type { LoginPortal } from '../types/app.ts';

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const googleAuthProvider = new GoogleAuthProvider();
googleAuthProvider.setCustomParameters({ prompt: 'select_account' });

const SESSION_STORAGE_KEY = 'thalicount_session_token';
const PORTAL_STORAGE_KEY = 'thalicount_login_portal';

export function getLocalSessionToken(): string | null {
  try {
    return window.localStorage.getItem(SESSION_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setLocalSessionToken(token: string | null) {
  try {
    if (token) {
      window.localStorage.setItem(SESSION_STORAGE_KEY, token);
    } else {
      window.localStorage.removeItem(SESSION_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors in restricted contexts
  }
}

export function getStoredLoginPortal(): LoginPortal {
  try {
    return window.localStorage.getItem(PORTAL_STORAGE_KEY) === 'admin' ? 'admin' : 'user';
  } catch {
    return 'user';
  }
}

export function setStoredLoginPortal(portal: LoginPortal) {
  try {
    window.localStorage.setItem(PORTAL_STORAGE_KEY, portal);
  } catch {
    // Ignore storage errors
  }
}

export const signInWithGoogle = () => signInWithPopup(auth, googleAuthProvider);

export const logOut = async () => {
  setLocalSessionToken(null);
  setStoredLoginPortal('user');
  setAdminPreviewContext(null, null, null);
  try {
    await signOut(auth);
  } catch {
    // Non-fatal if only local session was active
  }
};

let activePreviewRole: string | null = null;
let activePreviewPgId: number | null = null;
let activePreviewRenterId: number | null = null;

export function setAdminPreviewContext(
  role: string | null,
  pgId: number | null = null,
  renterId: number | null = null,
) {
  activePreviewRole = role;
  activePreviewPgId = pgId;
  activePreviewRenterId = renterId;
}

export async function authFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const localToken = getLocalSessionToken();
  let token = localToken;

  if (!token) {
    await auth.authStateReady();
    const user = auth.currentUser;
    if (!user) {
      throw new Error('Please sign in to continue.');
    }
    token = await user.getIdToken();
  }

  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  headers.set('X-Login-Portal', getStoredLoginPortal());
  if (activePreviewRole) {
    headers.set('X-Preview-Role', activePreviewRole);
  }
  if (activePreviewPgId !== null) {
    headers.set('X-Preview-Pg-Id', String(activePreviewPgId));
  }
  if (activePreviewRenterId !== null) {
    headers.set('X-Preview-Renter-Id', String(activePreviewRenterId));
  }
  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  return fetch(input, { ...init, headers });
}
