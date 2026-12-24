// firestore-sync.ts — Auth-gated, bounded, debounced Firestore persistence across Watch, Studio, and Producers.
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  setDoc,
  where,
} from 'firebase/firestore';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
  subscribeAuthUser,
} from './firebase';

export interface StudioLayoutSync {
  dockWidth?: number;
  inspectorWidth?: number;
  timelineHeight?: number;
  inspectorCollapsed?: boolean;
  timelineCollapsed?: boolean;
  gradePreset?: string;
}

export interface StudioProjectSync {
  projectId: string;
  title: string;
  logline?: string;
  genre?: string;
  aspectRatio?: string;
  gradePreset?: string;
}

export interface ProducerStakeSync {
  poolId: string;
  tier: string;
  amountUsd: number;
}

const ALLOWED_MOODS = new Set(['premiere', 'programmer', 'darkroom', 'midnight', 'daylight']);
const ALLOWED_GRADES = new Set(['clean', 'kodak5219', 'noir', 'bleach', 'amber']);

function safeDocId(raw: string): string {
  return String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 120);
}

function nowIso(): string {
  return new Date().toISOString();
}

function clampNum(val: unknown, min: number, max: number, fallback: number): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

let layoutWriteTimer: ReturnType<typeof setTimeout> | null = null;
let watchlistWriteTimer: ReturnType<typeof setTimeout> | null = null;
let hydratedUid: string | null = null;
let lastKnownWatchlist = new Set<string>();

function readLocalWatchlist(): string[] {
  try {
    const raw = localStorage.getItem('cina:watchlist');
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((x) => String(x || '').trim())
      .filter((x) => x.length > 0 && x.length <= 128)
      .slice(0, 100);
  } catch {
    return [];
  }
}

async function saveUserProfilePatch(patch: Record<string, unknown>): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  const uid = user.uid;
  const path = `users/${uid}`;
  const clean: Record<string, unknown> = {
    uid,
    updatedAt: nowIso(),
  };
  if (typeof patch.handle === 'string') clean.handle = patch.handle.slice(0, 80);
  if (typeof patch.email === 'string') clean.email = patch.email.slice(0, 200);
  if (typeof patch.mood === 'string' && ALLOWED_MOODS.has(patch.mood)) clean.mood = patch.mood;
  if (patch.dockWidth !== undefined) clean.dockWidth = clampNum(patch.dockWidth, 220, 480, 300);
  if (patch.inspectorWidth !== undefined) clean.inspectorWidth = clampNum(patch.inspectorWidth, 240, 480, 310);
  if (patch.timelineHeight !== undefined) clean.timelineHeight = clampNum(patch.timelineHeight, 140, 440, 262);
  if (typeof patch.inspectorCollapsed === 'boolean') clean.inspectorCollapsed = patch.inspectorCollapsed;
  if (typeof patch.timelineCollapsed === 'boolean') clean.timelineCollapsed = patch.timelineCollapsed;
  if (typeof patch.gradePreset === 'string' && ALLOWED_GRADES.has(patch.gradePreset)) {
    clean.gradePreset = patch.gradePreset;
  }

  try {
    await setDoc(doc(db, 'users', uid), clean, { merge: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function saveStudioLayout(layout: StudioLayoutSync): void {
  if (!auth.currentUser) return;
  if (layoutWriteTimer) clearTimeout(layoutWriteTimer);
  layoutWriteTimer = setTimeout(() => {
    void saveUserProfilePatch({
      dockWidth: layout.dockWidth,
      inspectorWidth: layout.inspectorWidth,
      timelineHeight: layout.timelineHeight,
      inspectorCollapsed: layout.inspectorCollapsed,
      timelineCollapsed: layout.timelineCollapsed,
      gradePreset: layout.gradePreset,
    }).catch(() => {});
  }, 1400);
}

export async function syncWatchlistDelta(): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  const uid = user.uid;
  const nextIds = new Set(readLocalWatchlist().map(safeDocId).filter(Boolean));
  const added = [...nextIds].filter((id) => !lastKnownWatchlist.has(id));
  const removed = [...lastKnownWatchlist].filter((id) => !nextIds.has(id));
  lastKnownWatchlist = nextIds;

  const ts = nowIso();
  for (const filmId of added) {
    const path = `users/${uid}/watchlist/${filmId}`;
    try {
      await setDoc(doc(db, 'users', uid, 'watchlist', filmId), { uid, filmId, addedAt: ts }, { merge: true });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  }
  for (const filmId of removed) {
    const path = `users/${uid}/watchlist/${filmId}`;
    try {
      await deleteDoc(doc(db, 'users', uid, 'watchlist', filmId));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  }
}

export async function saveProject(project: StudioProjectSync): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  const uid = user.uid;
  const projectId = safeDocId(project.projectId);
  if (!projectId) return;
  const path = `users/${uid}/projects/${projectId}`;
  const payload: Record<string, unknown> = {
    uid,
    projectId,
    title: String(project.title || 'Untitled').slice(0, 160),
    updatedAt: nowIso(),
  };
  if (typeof project.logline === 'string') payload.logline = project.logline.slice(0, 600);
  if (typeof project.genre === 'string') payload.genre = project.genre.slice(0, 64);
  if (typeof project.aspectRatio === 'string') payload.aspectRatio = project.aspectRatio.slice(0, 16);
  if (typeof project.gradePreset === 'string' && ALLOWED_GRADES.has(project.gradePreset)) {
    payload.gradePreset = project.gradePreset;
  }
  try {
    await setDoc(doc(db, 'users', uid, 'projects', projectId), payload, { merge: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function loadProjects(): Promise<StudioProjectSync[]> {
  const user = auth.currentUser;
  if (!user) return [];
  const uid = user.uid;
  const path = `users/${uid}/projects`;
  try {
    const q = query(collection(db, 'users', uid, 'projects'), where('uid', '==', uid), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as StudioProjectSync);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveStake(stake: ProducerStakeSync): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  const uid = user.uid;
  const poolId = safeDocId(stake.poolId);
  if (!poolId) return;
  const path = `users/${uid}/stakes/${poolId}`;
  const payload = {
    uid,
    poolId,
    tier: String(stake.tier || 'Backer').slice(0, 64),
    amountUsd: Math.max(0, Math.min(10000000, Number(stake.amountUsd) || 0)),
    updatedAt: nowIso(),
  };
  try {
    await setDoc(doc(db, 'users', uid, 'stakes', poolId), payload, { merge: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function loadStakes(): Promise<ProducerStakeSync[]> {
  const user = auth.currentUser;
  if (!user) return [];
  const uid = user.uid;
  const path = `users/${uid}/stakes`;
  try {
    const q = query(collection(db, 'users', uid, 'stakes'), where('uid', '==', uid), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as ProducerStakeSync);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

async function hydrateFromCloud(uid: string): Promise<void> {
  if (hydratedUid === uid) return;
  hydratedUid = uid;
  const user = auth.currentUser;
  if (!user || user.uid !== uid) return;

  // 1. Ensure & hydrate user profile + mood + Studio layout
  const profilePath = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (snap.exists()) {
      const data = snap.data() as Record<string, unknown>;
      if (typeof data.mood === 'string' && ALLOWED_MOODS.has(data.mood)) {
        document.body.dataset.cinaMood = data.mood;
        try {
          localStorage.setItem('cina:mood', data.mood);
        } catch {
          // ignore
        }
      }
      window.dispatchEvent(new CustomEvent('cina:studio-layout-synced', { detail: data }));
    } else {
      const localMood = (() => {
        try {
          return localStorage.getItem('cina:mood') || 'premiere';
        } catch {
          return 'premiere';
        }
      })();
      await saveUserProfilePatch({
        handle: user.displayName?.trim() || user.email?.split('@')[0] || 'Director',
        email: user.email || '',
        mood: ALLOWED_MOODS.has(localMood) ? localMood : 'premiere',
      });
    }
  } catch (error) {
    console.warn('Profile hydration skipped:', error instanceof Error ? error.message : String(error));
  }

  // 2. Hydrate watchlist and merge with any locally saved items
  try {
    const wlQuery = query(collection(db, 'users', uid, 'watchlist'), where('uid', '==', uid), limit(100));
    const wlSnap = await getDocs(wlQuery);
    const remoteIds = wlSnap.docs.map((d) => String((d.data() as { filmId?: string }).filmId || d.id));
    const merged = Array.from(new Set([...remoteIds, ...readLocalWatchlist()])).slice(0, 100);
    lastKnownWatchlist = new Set(remoteIds.map(safeDocId));
    try {
      localStorage.setItem('cina:watchlist', JSON.stringify(merged));
    } catch {
      // ignore
    }
    window.dispatchEvent(new Event('cina:watchlist-changed'));
    // Push any local-only items up to Firestore
    if (merged.length > remoteIds.length) {
      await syncWatchlistDelta().catch(() => {});
    }
  } catch (error) {
    console.warn('Watchlist hydration skipped:', error instanceof Error ? error.message : String(error));
  }
}

if (typeof window !== 'undefined') {
  subscribeAuthUser((user) => {
    if (user?.uid) {
      void hydrateFromCloud(user.uid);
    } else {
      hydratedUid = null;
      lastKnownWatchlist.clear();
    }
  });

  window.addEventListener('cina:watchlist-changed', () => {
    if (!auth.currentUser) return;
    if (watchlistWriteTimer) clearTimeout(watchlistWriteTimer);
    watchlistWriteTimer = setTimeout(() => {
      void syncWatchlistDelta().catch(() => {});
    }, 1200);
  });

  const CinaCloudDB = {
    saveStudioLayout,
    saveUserProfilePatch,
    syncWatchlistDelta,
    saveProject,
    loadProjects,
    saveStake,
    loadStakes,
  };

  (window as unknown as { CinaCloudDB?: typeof CinaCloudDB }).CinaCloudDB = CinaCloudDB;
}
