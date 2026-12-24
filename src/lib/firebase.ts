import { initializeApp, getApps } from 'firebase/app';
import {
  browserLocalPersistence,
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  onAuthStateChanged,
  setPersistence,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User,
} from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  getFirestore,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json' with { type: 'json' };

const app = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const googleAuthProvider = new GoogleAuthProvider();
googleAuthProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

if (typeof window !== 'undefined') {
  void testConnection();
}

const CINA_SESSION_TOKEN_KEY = 'cina:auth-token';

// Keep Firebase ID token strictly in memory; signed Cina session tokens (for OTP/Passkey/Wallet) persist cleanly across MPA HTML transitions
let inMemoryIdToken: string | null = null;
let currentAuthUser: User | null = null;

type AuthSubscriber = (user: User | null) => void;
const subscribers = new Set<AuthSubscriber>();

export function getCinaSessionToken(): string {
  if (typeof window === 'undefined') return '';
  const mem = (window as unknown as { __cinaAuthToken?: string }).__cinaAuthToken;
  if (mem && typeof mem === 'string') return mem;
  try {
    return localStorage.getItem(CINA_SESSION_TOKEN_KEY) || '';
  } catch {
    return '';
  }
}

export function setCinaSessionToken(token: string): void {
  if (typeof window === 'undefined') return;
  const clean = String(token || '').trim();
  (window as unknown as { __cinaAuthToken?: string }).__cinaAuthToken = clean;
  try {
    if (clean) localStorage.setItem(CINA_SESSION_TOKEN_KEY, clean);
    else localStorage.removeItem(CINA_SESSION_TOKEN_KEY);
  } catch {
    // ignore
  }
  window.dispatchEvent(new CustomEvent('cina:cloud-auth', { detail: currentAuthUser }));
}

export function hasAnyCloudSession(): boolean {
  return Boolean(auth.currentUser || currentAuthUser || getCinaSessionToken());
}

// Configure persistence and check redirect result cleanly on load
if (typeof window !== 'undefined') {
  setPersistence(auth, browserLocalPersistence).catch(() => {});
  getRedirectResult(auth)
    .then(async (cred) => {
      if (cred?.user) {
        inMemoryIdToken = await cred.user.getIdToken();
        const w = window as unknown as {
          cinaSync?: (patch: Record<string, unknown>) => void;
        };
        const handle = cred.user.displayName?.trim() || cred.user.email?.split('@')[0] || 'Director';
        w.cinaSync?.({ signedIn: true, handle, email: cred.user.email || '' });
      }
    })
    .catch(() => {});
}

onAuthStateChanged(auth, async (user: User | null) => {
  currentAuthUser = user;
  if (user) {
    try {
      inMemoryIdToken = await user.getIdToken();
    } catch {
      inMemoryIdToken = null;
    }
    const w = window as unknown as {
      cinaSync?: (patch: Record<string, unknown>) => void;
      CinaUser?: { get?: () => Record<string, unknown> };
    };
    const existing = w.CinaUser?.get?.() || {};
    if (w.cinaSync && !existing.signedIn) {
      const handle =
        user.displayName?.trim() ||
        user.email?.split('@')[0] ||
        'Director';
      w.cinaSync({
        signedIn: true,
        handle,
        email: user.email || '',
      });
    }
  } else {
    inMemoryIdToken = null;
  }
  for (const cb of subscribers) {
    cb(user);
  }
  window.dispatchEvent(new CustomEvent('cina:cloud-auth', { detail: user }));
});

export function subscribeAuthUser(cb: AuthSubscriber): () => void {
  subscribers.add(cb);
  cb(currentAuthUser);
  return () => {
    subscribers.delete(cb);
  };
}

export async function signInWithGooglePopup(): Promise<User> {
  try {
    await setPersistence(auth, browserLocalPersistence).catch(() => {});
    const credential = await signInWithPopup(auth, googleAuthProvider);
    inMemoryIdToken = await credential.user.getIdToken();
    const w = window as unknown as {
      cinaSync?: (patch: Record<string, unknown>) => void;
    };
    const handle = credential.user.displayName?.trim() || credential.user.email?.split('@')[0] || 'Director';
    w.cinaSync?.({ signedIn: true, handle, email: credential.user.email || '' });
    return credential.user;
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code || '';
    if (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment') {
      await signInWithRedirect(auth, googleAuthProvider);
      throw new Error('Opening Google sign-in redirect…');
    }
    throw err;
  }
}

export async function signOutFirebaseUser(): Promise<void> {
  inMemoryIdToken = null;
  setCinaSessionToken('');
  try {
    await signOut(auth);
  } catch {
    // ignore if user was signed in via OTP/Passkey/Wallet only
  }
}

export async function getFreshIdToken(): Promise<string | null> {
  const user = auth.currentUser;
  if (user) {
    try {
      inMemoryIdToken = await user.getIdToken();
      return inMemoryIdToken;
    } catch {
      if (inMemoryIdToken) return inMemoryIdToken;
    }
  }
  const cinaToken = getCinaSessionToken();
  return cinaToken || null;
}

export async function authFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers || {});
  const firebaseUser = auth.currentUser;
  let bearerToken: string | null = null;
  if (firebaseUser) {
    try {
      inMemoryIdToken = await firebaseUser.getIdToken();
      bearerToken = inMemoryIdToken;
    } catch {
      bearerToken = inMemoryIdToken;
    }
  }
  const cinaToken = getCinaSessionToken();
  if (!bearerToken && cinaToken) {
    bearerToken = cinaToken;
  }
  if (bearerToken) {
    headers.set('Authorization', `Bearer ${bearerToken}`);
  }
  if (cinaToken) {
    headers.set('x-cina-auth-token', cinaToken);
  }
  if (init.body && typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  return fetch(input, { ...init, headers });
}

declare global {
  interface Window {
    CinaCloudAuth?: {
      readonly currentUser: User | null;
      signInWithGoogle: () => Promise<User>;
      signOut: () => Promise<void>;
      authFetch: (input: string, init?: RequestInit) => Promise<Response>;
      subscribeAuthUser: (cb: AuthSubscriber) => () => void;
      onAuthStateChanged: (cb: AuthSubscriber) => () => void;
      getCurrentUser: () => User | null;
      getIdToken: () => Promise<string | null>;
      setSessionToken: (token: string) => void;
      getSessionToken: () => string;
      hasSession: () => boolean;
    };
  }
}

if (typeof window !== 'undefined') {
  window.CinaCloudAuth = {
    get currentUser() {
      return auth.currentUser || currentAuthUser;
    },
    signInWithGoogle: signInWithGooglePopup,
    signOut: signOutFirebaseUser,
    authFetch,
    subscribeAuthUser,
    onAuthStateChanged: subscribeAuthUser,
    getCurrentUser: () => auth.currentUser || currentAuthUser,
    getIdToken: getFreshIdToken,
    setSessionToken: setCinaSessionToken,
    getSessionToken: getCinaSessionToken,
    hasSession: hasAnyCloudSession,
  };
}

