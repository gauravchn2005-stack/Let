import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { OperationType, db, handleFirestoreError } from '../firebase';
import type { AiQualityMode, AppSettings, TextSizeScale } from '../types';
import type { ThemeId } from '../data/themes';

export type StudyItemKind =
  | 'quiz'
  | 'note'
  | 'mock'
  | 'pyq'
  | 'class'
  | 'diagram'
  | 'video'
  | 'iq_puzzle';

export interface CloudUserPreferences {
  theme: ThemeId;
  language: string;
  textSize: TextSizeScale;
  aiQuality: AiQualityMode;
  defaultExamMode: 'exam' | 'practice';
  autoSubmitOnTimeout: boolean;
  soundAlerts: boolean;
  displayName?: string;
}

export interface CloudStudyItemRecord {
  itemId: string;
  kind: StudyItemKind;
  title: string;
  payload: Record<string, unknown>;
}

export interface CloudLoginEventRecord {
  id: string;
  event: 'google_login' | 'google_logout';
  device: string;
  timestamp: number;
}

export interface CloudIqProgressRecord {
  streak: number;
  bestStreak: number;
  totalPoints: number;
  bestSprintPct: number;
  solvedIds: string[];
  correctIds: string[];
}

export interface CloudSnapshot {
  preferences: Partial<CloudUserPreferences> | null;
  items: CloudStudyItemRecord[];
  loginEvents: CloudLoginEventRecord[];
  iqProgress: CloudIqProgressRecord | null;
}

const VALID_TEXT_SIZES = new Set<TextSizeScale>(['standard', 'comfortable', 'large']);

export function sanitizeFirestoreId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').replace(/_+/g, '_').slice(0, 120);
  return cleaned.length > 0 ? cleaned : `item_${Date.now()}`;
}

function summarizeDevice(): string {
  if (typeof navigator === 'undefined') return 'Web Browser';
  const ua = navigator.userAgent.toLowerCase();
  let browser = 'Browser';
  if (ua.includes('edg/')) browser = 'Edge';
  else if (ua.includes('chrome/')) browser = 'Chrome';
  else if (ua.includes('firefox/')) browser = 'Firefox';
  else if (ua.includes('safari/') && !ua.includes('chrome/')) browser = 'Safari';

  let os = 'Device';
  if (ua.includes('android')) os = 'Android';
  else if (ua.includes('iphone') || ua.includes('ipad')) os = 'iOS';
  else if (ua.includes('windows')) os = 'Windows';
  else if (ua.includes('mac os') || ua.includes('macintosh')) os = 'macOS';
  else if (ua.includes('linux')) os = 'Linux';
  return `${browser} on ${os}`.slice(0, 80);
}

function stripUndefined(obj: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined) continue;
    if (Array.isArray(v)) {
      out[k] = v.filter((item) => item !== undefined);
    } else if (v !== null && typeof v === 'object' && !(v instanceof Date)) {
      out[k] = stripUndefined(v as Record<string, unknown>);
    } else {
      out[k] = v;
    }
  }
  return out;
}

function clampPrefs(prefs: CloudUserPreferences) {
  const safeDisplayName = prefs.displayName?.trim().slice(0, 80);
  return {
    ...(safeDisplayName ? { displayName: safeDisplayName } : {}),
    theme: String(prefs.theme || 'midnight-scholar').slice(0, 40),
    language: String(prefs.language || 'English').slice(0, 40),
    textSize: VALID_TEXT_SIZES.has(prefs.textSize) ? prefs.textSize : 'standard',
    aiQuality: prefs.aiQuality === 'best' ? 'best' : 'fast',
    defaultExamMode: prefs.defaultExamMode === 'practice' ? 'practice' : 'exam',
    autoSubmitOnTimeout: Boolean(prefs.autoSubmitOnTimeout),
    soundAlerts: Boolean(prefs.soundAlerts),
  };
}

export async function ensureUserAccountDocs(
  user: User,
  prefs: CloudUserPreferences,
): Promise<void> {
  if (!user.emailVerified) return;
  const uid = sanitizeFirestoreId(user.uid);
  const profilePath = `users/${uid}`;
  const privatePath = `users/${uid}/private/info`;
  const profileRef = doc(db, 'users', uid);
  const privateRef = doc(db, 'users', uid, 'private', 'info');

  try {
    const existingSnap = await getDoc(profileRef);
    const safePrefs = clampPrefs({
      ...prefs,
      displayName: prefs.displayName || user.displayName || undefined,
    });

    if (!existingSnap.exists()) {
      const batch = writeBatch(db);
      batch.set(profileRef, {
        ownerId: uid,
        ...safePrefs,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      if (user.email) {
        const cleanEmail = user.email.trim().toLowerCase().slice(0, 254);
        const safeName = (user.displayName || prefs.displayName || '').trim().slice(0, 80);
        batch.set(privateRef, {
          ownerId: uid,
          email: cleanEmail,
          ...(safeName ? { displayName: safeName } : {}),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    } else if (user.email) {
      const privSnap = await getDoc(privateRef);
      if (!privSnap.exists()) {
        const cleanEmail = user.email.trim().toLowerCase().slice(0, 254);
        const safeName = (user.displayName || prefs.displayName || '').trim().slice(0, 80);
        await setDoc(privateRef, {
          ownerId: uid,
          email: cleanEmail,
          ...(safeName ? { displayName: safeName } : {}),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${profilePath} | ${privatePath}`);
  }
}

export async function logCloudAuthEvent(
  user: User,
  event: 'google_login' | 'google_logout',
): Promise<void> {
  if (!user.emailVerified) return;
  const uid = sanitizeFirestoreId(user.uid);
  const eventId = sanitizeFirestoreId(`ev_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);
  const path = `users/${uid}/loginEvents/${eventId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'loginEvents', eventId), {
      ownerId: uid,
      event,
      device: summarizeDevice(),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function saveCloudPreferences(
  user: User,
  prefs: {
    theme: ThemeId;
    settings: AppSettings;
    aiQuality: AiQualityMode;
  },
): Promise<void> {
  if (!user.emailVerified) return;
  const uid = sanitizeFirestoreId(user.uid);
  const path = `users/${uid}`;
  try {
    const safe = clampPrefs({
      theme: prefs.theme,
      language: prefs.settings.language,
      textSize: prefs.settings.textSize,
      aiQuality: prefs.aiQuality,
      defaultExamMode: prefs.settings.defaultExamMode,
      autoSubmitOnTimeout: prefs.settings.autoSubmitOnTimeout,
      soundAlerts: prefs.settings.soundAlerts,
      displayName: user.displayName || undefined,
    });
    await updateDoc(doc(db, 'users', uid), {
      ...safe,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function upsertCloudStudyItem(
  user: User,
  kind: StudyItemKind,
  rawId: string,
  title: string,
  rawPayload: Record<string, unknown>,
): Promise<void> {
  if (!user.emailVerified) return;
  const uid = sanitizeFirestoreId(user.uid);
  const itemId = sanitizeFirestoreId(rawId);
  const path = `users/${uid}/studyItems/${itemId}`;
  const cleanTitle = (title || 'Untitled item').trim().slice(0, 160) || 'Untitled item';
  const cleanedEntries = Object.entries(stripUndefined(rawPayload)).slice(0, 30);
  const boundedPayload = Object.fromEntries(cleanedEntries);

  try {
    // Reject overly large payloads (> 750KB approx serialized check) to stay safely under 1MB limit
    if (JSON.stringify(boundedPayload).length > 750_000) {
      console.warn('Skipping cloud sync for oversized item:', itemId);
      return;
    }
    const ref = doc(db, 'users', uid, 'studyItems', itemId);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        ownerId: uid,
        itemId,
        kind,
        title: cleanTitle,
        payload: boundedPayload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        title: cleanTitle,
        payload: boundedPayload,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteCloudStudyItem(user: User, rawId: string): Promise<void> {
  if (!user.emailVerified) return;
  const uid = sanitizeFirestoreId(user.uid);
  const itemId = sanitizeFirestoreId(rawId);
  const path = `users/${uid}/studyItems/${itemId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'studyItems', itemId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function syncCloudIqProgress(
  user: User,
  progress: CloudIqProgressRecord,
): Promise<void> {
  if (!user.emailVerified) return;
  const uid = sanitizeFirestoreId(user.uid);
  const path = `users/${uid}/iqProgress/summary`;
  const bounded = {
    ownerId: uid,
    streak: Math.max(0, Math.min(10000, Math.round(progress.streak || 0))),
    bestStreak: Math.max(0, Math.min(10000, Math.round(progress.bestStreak || 0))),
    totalPoints: Math.max(0, Math.min(1000000, Math.round(progress.totalPoints || 0))),
    bestSprintPct: Math.max(0, Math.min(100, Math.round(progress.bestSprintPct || 0))),
    solvedIds: progress.solvedIds.filter((s) => typeof s === 'string').slice(0, 200),
    correctIds: progress.correctIds.filter((s) => typeof s === 'string').slice(0, 200),
    updatedAt: serverTimestamp(),
  };

  try {
    const ref = doc(db, 'users', uid, 'iqProgress', 'summary');
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, bounded);
    } else {
      await updateDoc(ref, {
        streak: bounded.streak,
        bestStreak: bounded.bestStreak,
        totalPoints: bounded.totalPoints,
        bestSprintPct: bounded.bestSprintPct,
        solvedIds: bounded.solvedIds,
        correctIds: bounded.correctIds,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchCloudUserSnapshot(user: User): Promise<CloudSnapshot> {
  const uid = sanitizeFirestoreId(user.uid);
  let preferences: Partial<CloudUserPreferences> | null = null;
  const items: CloudStudyItemRecord[] = [];
  const loginEvents: CloudLoginEventRecord[] = [];
  let iqProgress: CloudIqProgressRecord | null = null;

  try {
    const profileSnap = await getDoc(doc(db, 'users', uid));
    if (profileSnap.exists()) {
      preferences = profileSnap.data() as Partial<CloudUserPreferences>;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `users/${uid}`);
  }

  try {
    const itemsQuery = query(
      collection(db, 'users', uid, 'studyItems'),
      where('ownerId', '==', uid),
      limit(120),
    );
    const itemsSnap = await getDocs(itemsQuery);
    itemsSnap.forEach((d) => {
      const data = d.data() as Partial<CloudStudyItemRecord>;
      if (data.itemId && data.kind && data.title && data.payload && typeof data.payload === 'object') {
        items.push({
          itemId: data.itemId,
          kind: data.kind,
          title: data.title,
          payload: data.payload,
        });
      }
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `users/${uid}/studyItems`);
  }

  try {
    const eventsQuery = query(
      collection(db, 'users', uid, 'loginEvents'),
      where('ownerId', '==', uid),
      limit(25),
    );
    const eventsSnap = await getDocs(eventsQuery);
    eventsSnap.forEach((d) => {
      const data = d.data() as {
        event?: 'google_login' | 'google_logout';
        device?: string;
        createdAt?: { toMillis?: () => number };
      };
      if (data.event && data.device) {
        loginEvents.push({
          id: d.id,
          event: data.event,
          device: data.device,
          timestamp: typeof data.createdAt?.toMillis === 'function' ? data.createdAt.toMillis() : Date.now(),
        });
      }
    });
    loginEvents.sort((a, b) => b.timestamp - a.timestamp);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `users/${uid}/loginEvents`);
  }

  try {
    const iqSnap = await getDoc(doc(db, 'users', uid, 'iqProgress', 'summary'));
    if (iqSnap.exists()) {
      const data = iqSnap.data() as Partial<CloudIqProgressRecord>;
      iqProgress = {
        streak: typeof data.streak === 'number' ? data.streak : 0,
        bestStreak: typeof data.bestStreak === 'number' ? data.bestStreak : 0,
        totalPoints: typeof data.totalPoints === 'number' ? data.totalPoints : 0,
        bestSprintPct: typeof data.bestSprintPct === 'number' ? data.bestSprintPct : 0,
        solvedIds: Array.isArray(data.solvedIds) ? data.solvedIds : [],
        correctIds: Array.isArray(data.correctIds) ? data.correctIds : [],
      };
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `users/${uid}/iqProgress/summary`);
  }

  return { preferences, items, loginEvents, iqProgress };
}
