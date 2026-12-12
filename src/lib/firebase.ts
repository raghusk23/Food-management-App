import { initializeApp, getApps, getApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut } from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const googleAuthProvider = new GoogleAuthProvider();

export const signInWithGoogle = () => signInWithPopup(auth, googleAuthProvider);
export const logOut = () => signOut(auth);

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
  await auth.authStateReady();
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Please sign in to continue.');
  }
  const token = await user.getIdToken();
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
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
