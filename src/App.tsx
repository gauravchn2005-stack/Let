import React, { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signOut, type User as FirebaseUser } from 'firebase/auth';
import {
  AlertCircle,
  BookOpen,
  Bookmark,
  Brain,
  Crown,
  FileText,
  GraduationCap,
  History,
  Loader2,
  LogIn,
  MessageSquare,
  Palette,
  ScrollText,
  Settings,
  ShieldCheck,
  Sparkles,
  User,
  Wand2,
  WifiOff,
  X,
} from 'lucide-react';
import { auth } from './firebase';
import type {
  AiQualityMode,
  AppSettings,
  BillingStatus,
  ExplainerVideoDoc,
  NotePhoto,
  PyqPaperDoc,
  QuizQuestion,
  SavedMockAttempt,
  SavedNoteDoc,
  SavedQuizSet,
  StudyClassDoc,
  StudyMode,
  VisualDiagramDoc,
  WorkspaceTab,
} from './types';
import { applyThemeToDocument, type ThemeId } from './data/themes';
import { processImageBlob } from './utils/image';
import { resilientFetch, safeJson } from './utils/apiClient';
import {
  deleteCloudStudyItem,
  ensureUserAccountDocs,
  fetchCloudUserSnapshot,
  logCloudAuthEvent,
  saveCloudPreferences,
  upsertCloudStudyItem,
  type CloudLoginEventRecord,
} from './utils/cloudSync';
import { ErrorBoundary } from './components/ErrorBoundary';
import { PhotoControls } from './components/PhotoControls';
import { CameraCapture } from './components/CameraCapture';
import { SubscriptionModal } from './components/SubscriptionModal';
import { AuthModal } from './components/AuthModal';
import { AccountHistoryModal } from './components/AccountHistoryModal';
import { SettingsModal } from './components/SettingsModal';
import { ThemePickerModal } from './components/ThemePickerModal';

// Lazy-load heavier tabs so first load is fast and smooth
const loadStudyStage = () =>
  import('./components/StudyStage').then((m) => ({ default: m.StudyStage }));
const loadMockTests = () =>
  import('./components/MockTests').then((m) => ({ default: m.MockTests }));
const loadClassesHub = () =>
  import('./components/ClassesHub').then((m) => ({ default: m.ClassesHub }));
const loadIqPuzzlesLab = () =>
  import('./components/IqPuzzlesLab').then((m) => ({ default: m.IqPuzzlesLab }));
const loadNotesGenerator = () =>
  import('./components/NotesGenerator').then((m) => ({ default: m.NotesGenerator }));
const loadPyqPapers = () =>
  import('./components/PyqPapers').then((m) => ({ default: m.PyqPapers }));
const loadVisualStudio = () =>
  import('./components/VisualStudio').then((m) => ({ default: m.VisualStudio }));
const loadStudyTutor = () =>
  import('./components/StudyTutor').then((m) => ({ default: m.StudyTutor }));
const loadSavedSetsView = () =>
  import('./components/SavedSetsView').then((m) => ({ default: m.SavedSetsView }));

const StudyStage = lazy(loadStudyStage);
const MockTests = lazy(loadMockTests);
const ClassesHub = lazy(loadClassesHub);
const IqPuzzlesLab = lazy(loadIqPuzzlesLab);
const NotesGenerator = lazy(loadNotesGenerator);
const PyqPapers = lazy(loadPyqPapers);
const VisualStudio = lazy(loadVisualStudio);
const StudyTutor = lazy(loadStudyTutor);
const SavedSetsView = lazy(loadSavedSetsView);

const TAB_PREFETCHERS: Partial<Record<WorkspaceTab, () => Promise<unknown>>> = {
  mock: loadMockTests,
  classes: loadClassesHub,
  puzzles: loadIqPuzzlesLab,
  notes: loadNotesGenerator,
  pyq: loadPyqPapers,
  studio: loadVisualStudio,
  tutor: loadStudyTutor,
  saved: loadSavedSetsView,
};

const MAX_PHOTOS = 6;
const QUIZ_COUNTS = [5, 10, 15, 20, 25];

const STORAGE_KEYS = {
  theme: 'notes-to-quiz-theme',
  settings: 'notes-to-quiz-settings',
  aiQuality: 'notes-to-quiz-ai-quality',
  savedSets: 'notes-to-quiz-saved-sets',
  savedNotes: 'notes-to-quiz-saved-notes',
  savedAttempts: 'notes-to-quiz-mock-attempts',
  savedPapers: 'notes-to-quiz-pyq-papers',
  savedDiagrams: 'notes-to-quiz-diagrams',
  savedVideos: 'notes-to-quiz-videos',
  savedClasses: 'notes-to-quiz-classes',
} as const;

const DEFAULT_SETTINGS: AppSettings = {
  language: 'English',
  textSize: 'standard',
  defaultExamMode: 'exam',
  autoSubmitOnTimeout: true,
  soundAlerts: true,
};

const DEFAULT_BILLING: BillingStatus = {
  trialDays: 30,
  trialActive: false,
  trialEndsAt: null,
  trialDaysLeft: 30,
  hasAccess: true,
  subscribed: false,
  isLifetime: false,
  adFree: false,
  plan: null,
  activeUntil: null,
  emailRegistered: false,
  loggedIn: false,
  registeredEmail: null,
  registeredName: null,
  stripeConfigured: false,
  razorpayConfigured: false,
};

const NAV_ITEMS: Array<{
  id: WorkspaceTab;
  label: string;
  Icon: React.FC<{ className?: string }>;
}> = [
  { id: 'workspace', label: 'Quiz', Icon: Sparkles },
  { id: 'mock', label: 'Mock', Icon: GraduationCap },
  { id: 'classes', label: 'Class', Icon: BookOpen },
  { id: 'puzzles', label: 'IQ', Icon: Brain },
  { id: 'notes', label: 'Notes', Icon: FileText },
  { id: 'pyq', label: 'PYQ', Icon: ScrollText },
  { id: 'studio', label: 'Studio', Icon: Wand2 },
  { id: 'tutor', label: 'Tutor', Icon: MessageSquare },
  { id: 'saved', label: 'Saved', Icon: Bookmark },
];

function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function saveJson<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

function deriveTitle(notes: string, photoCount: number): string {
  const firstLine = notes
    .split('\n')
    .map((l) => l.trim())
    .find((l) => l.length > 0);
  if (firstLine) {
    const clean = firstLine.replace(/^[#*\-\d.\s]+/, '').trim();
    if (clean.length > 0) {
      return clean.length > 52 ? `${clean.slice(0, 52).trim()}…` : clean;
    }
  }
  if (photoCount > 0) {
    return `Photo Notes Quiz (${photoCount} page${photoCount === 1 ? '' : 's'})`;
  }
  return 'Study Quiz Set';
}

function shuffleArray<T>(items: T[]): T[] {
  const copy = items.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function TabLoadingFallback() {
  return (
    <div className="mx-auto flex min-h-[260px] max-w-3xl flex-col items-center justify-center rounded-2xl border border-[var(--line)] bg-[var(--card)] p-8 text-center">
      <Loader2 className="h-6 w-6 animate-spin text-[var(--acc)]" />
      <p className="mt-3 text-sm font-medium text-[var(--ink-muted)]">Loading workspace...</p>
    </div>
  );
}

export default function App() {
  const [tab, setTab] = useState<WorkspaceTab>('workspace');
  const [isOffline, setIsOffline] = useState<boolean>(
    typeof navigator !== 'undefined' ? !navigator.onLine : false,
  );
  const [activeTheme, setActiveTheme] = useState<ThemeId>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.theme) as ThemeId | null;
      return saved || 'midnight-scholar';
    } catch {
      return 'midnight-scholar';
    }
  });
  const [settings, setSettings] = useState<AppSettings>(() => ({
    ...DEFAULT_SETTINGS,
    ...loadJson<Partial<AppSettings>>(STORAGE_KEYS.settings, {}),
  }));
  const [aiQuality, setAiQuality] = useState<AiQualityMode>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.aiQuality);
      return saved === 'best' ? 'best' : 'fast';
    } catch {
      return 'fast';
    }
  });

  // Billing, Auth & History Modals
  const [billing, setBilling] = useState<BillingStatus>(DEFAULT_BILLING);
  const [subModalOpen, setSubModalOpen] = useState(false);
  const [subLimitTriggered, setSubLimitTriggered] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authInitialMode, setAuthInitialMode] = useState<'login' | 'signup'>('login');
  const [historyOpen, setHistoryOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [themePickerOpen, setThemePickerOpen] = useState(false);

  // Firebase Auth & Firestore Cloud Sync state
  const [cloudUser, setCloudUser] = useState<FirebaseUser | null>(null);
  const [cloudAuthReady, setCloudAuthReady] = useState(false);
  const [cloudLoginEvents, setCloudLoginEvents] = useState<CloudLoginEventRecord[]>([]);
  const cloudHydratedUidRef = useRef<string | null>(null);

  // Saved data
  const [savedSets, setSavedSets] = useState<SavedQuizSet[]>(() =>
    loadJson<SavedQuizSet[]>(STORAGE_KEYS.savedSets, []),
  );
  const [savedNotes, setSavedNotes] = useState<SavedNoteDoc[]>(() =>
    loadJson<SavedNoteDoc[]>(STORAGE_KEYS.savedNotes, []),
  );
  const [savedAttempts, setSavedAttempts] = useState<SavedMockAttempt[]>(() =>
    loadJson<SavedMockAttempt[]>(STORAGE_KEYS.savedAttempts, []),
  );
  const [savedPapers, setSavedPapers] = useState<PyqPaperDoc[]>(() =>
    loadJson<PyqPaperDoc[]>(STORAGE_KEYS.savedPapers, []),
  );
  const [savedDiagrams, setSavedDiagrams] = useState<VisualDiagramDoc[]>(() =>
    loadJson<VisualDiagramDoc[]>(STORAGE_KEYS.savedDiagrams, []),
  );
  const [savedVideos, setSavedVideos] = useState<ExplainerVideoDoc[]>(() =>
    loadJson<ExplainerVideoDoc[]>(STORAGE_KEYS.savedVideos, []),
  );
  const [savedClasses, setSavedClasses] = useState<StudyClassDoc[]>(() =>
    loadJson<StudyClassDoc[]>(STORAGE_KEYS.savedClasses, []),
  );

  // Quiz workspace state
  const [notes, setNotes] = useState('');
  const [photos, setPhotos] = useState<NotePhoto[]>([]);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [questionCount, setQuestionCount] = useState<number>(10);
  const [generating, setGenerating] = useState(false);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);
  const [activeQuestions, setActiveQuestions] = useState<QuizQuestion[]>([]);
  const [activeTitle, setActiveTitle] = useState<string>('Study Quiz');
  const [activeSetId, setActiveSetId] = useState<string | null>(null);
  const [studyMode, setStudyMode] = useState<StudyMode>('quiz');
  const stageRef = useRef<HTMLDivElement | null>(null);

  const [billingLoaded, setBillingLoaded] = useState(false);
  const isAdFree = Boolean(billing.adFree || billing.subscribed || billing.isLifetime);

  // Load Google AdSense only for free users (paid & lifetime plans stay 100% ad-free)
  useEffect(() => {
    const scriptId = 'google-adsense-script';
    const existing = document.getElementById(scriptId);
    if (!billingLoaded) return;
    if (isAdFree) {
      if (existing) existing.remove();
      return;
    }
    if (!existing) {
      const script = document.createElement('script');
      script.id = scriptId;
      script.async = true;
      script.crossOrigin = 'anonymous';
      script.src =
        'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-4080835291037953';
      document.head.appendChild(script);
    }
  }, [billingLoaded, isAdFree]);

  // Track online/offline connectivity smoothly
  useEffect(() => {
    const handleOnline = () => setIsOffline(false);
    const handleOffline = () => setIsOffline(true);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Sync theme
  useEffect(() => {
    applyThemeToDocument(activeTheme);
    try {
      localStorage.setItem(STORAGE_KEYS.theme, activeTheme);
    } catch {
      // ignore
    }
  }, [activeTheme]);

  // Sync settings
  useEffect(() => {
    document.documentElement.dataset.textSize = settings.textSize;
    saveJson(STORAGE_KEYS.settings, settings);
  }, [settings]);

  // Sync AI quality
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.aiQuality, aiQuality);
    } catch {
      // ignore
    }
  }, [aiQuality]);

  // Sync saved stores
  useEffect(() => saveJson(STORAGE_KEYS.savedSets, savedSets), [savedSets]);
  useEffect(() => saveJson(STORAGE_KEYS.savedNotes, savedNotes), [savedNotes]);
  useEffect(() => saveJson(STORAGE_KEYS.savedAttempts, savedAttempts), [savedAttempts]);
  useEffect(() => saveJson(STORAGE_KEYS.savedPapers, savedPapers), [savedPapers]);
  useEffect(() => saveJson(STORAGE_KEYS.savedDiagrams, savedDiagrams), [savedDiagrams]);
  useEffect(() => saveJson(STORAGE_KEYS.savedVideos, savedVideos), [savedVideos]);
  useEffect(() => saveJson(STORAGE_KEYS.savedClasses, savedClasses), [savedClasses]);

  // Load billing status on mount with retry protection
  const refreshBilling = useCallback(async () => {
    try {
      const res = await resilientFetch('/api/billing/status', {
        timeoutMs: 12000,
        retries: 2,
      });
      if (!res.ok) return;
      const data = await safeJson<BillingStatus>(res);
      if (data && typeof data === 'object' && 'trialDays' in data) {
        setBilling((prev) => ({ ...prev, ...data }));
      }
    } catch {
      // Offline / network issue: keep fallback billing state
    } finally {
      setBillingLoaded(true);
    }
  }, []);

  useEffect(() => {
    void refreshBilling();
  }, [refreshBilling]);

  // Subscribe to Firebase Auth state & hydrate Firestore snapshot cleanly once per sign-in
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setCloudUser(user);
      setCloudAuthReady(true);
      if (!user) {
        cloudHydratedUidRef.current = null;
        setCloudLoginEvents([]);
        return;
      }
      if (!user.emailVerified || cloudHydratedUidRef.current === user.uid) return;
      cloudHydratedUidRef.current = user.uid;
      try {
        await ensureUserAccountDocs(user, {
          theme: activeTheme,
          language: settings.language,
          textSize: settings.textSize,
          aiQuality,
          defaultExamMode: settings.defaultExamMode,
          autoSubmitOnTimeout: settings.autoSubmitOnTimeout,
          soundAlerts: settings.soundAlerts,
          displayName: user.displayName || undefined,
        });
        await logCloudAuthEvent(user, 'google_login');
        const snap = await fetchCloudUserSnapshot(user);
        setCloudLoginEvents(snap.loginEvents);
        if (snap.preferences) {
          const p = snap.preferences;
          if (p.theme) setActiveTheme(p.theme);
          if (p.aiQuality === 'fast' || p.aiQuality === 'best') setAiQuality(p.aiQuality);
          setSettings((prev) => ({
            ...prev,
            language: typeof p.language === 'string' && p.language ? p.language : prev.language,
            textSize:
              p.textSize === 'standard' || p.textSize === 'comfortable' || p.textSize === 'large'
                ? p.textSize
                : prev.textSize,
            defaultExamMode:
              p.defaultExamMode === 'exam' || p.defaultExamMode === 'practice'
                ? p.defaultExamMode
                : prev.defaultExamMode,
            autoSubmitOnTimeout:
              typeof p.autoSubmitOnTimeout === 'boolean'
                ? p.autoSubmitOnTimeout
                : prev.autoSubmitOnTimeout,
            soundAlerts:
              typeof p.soundAlerts === 'boolean' ? p.soundAlerts : prev.soundAlerts,
          }));
        }
        const mergeById = <T extends { id: string }>(local: T[], remote: T[], max: number) => {
          const map = new Map<string, T>();
          for (const item of remote) map.set(item.id, item);
          for (const item of local) {
            if (!map.has(item.id)) map.set(item.id, item);
          }
          return Array.from(map.values()).slice(0, max);
        };
        const rQuizzes: SavedQuizSet[] = [];
        const rNotes: SavedNoteDoc[] = [];
        const rMocks: SavedMockAttempt[] = [];
        const rPapers: PyqPaperDoc[] = [];
        const rDiagrams: VisualDiagramDoc[] = [];
        const rVideos: ExplainerVideoDoc[] = [];
        const rClasses: StudyClassDoc[] = [];
        for (const item of snap.items) {
          const p = item.payload;
          if (item.kind === 'quiz' && typeof p.id === 'string') rQuizzes.push(p as unknown as SavedQuizSet);
          else if (item.kind === 'note' && typeof p.id === 'string') rNotes.push(p as unknown as SavedNoteDoc);
          else if (item.kind === 'mock' && typeof p.id === 'string') rMocks.push(p as unknown as SavedMockAttempt);
          else if (item.kind === 'pyq' && typeof p.id === 'string') rPapers.push(p as unknown as PyqPaperDoc);
          else if (item.kind === 'diagram' && typeof p.id === 'string') rDiagrams.push(p as unknown as VisualDiagramDoc);
          else if (item.kind === 'video' && typeof p.id === 'string') rVideos.push(p as unknown as ExplainerVideoDoc);
          else if (item.kind === 'class' && typeof p.id === 'string') rClasses.push(p as unknown as StudyClassDoc);
        }
        if (rQuizzes.length) setSavedSets((prev) => mergeById(prev, rQuizzes, 80));
        if (rNotes.length) setSavedNotes((prev) => mergeById(prev, rNotes, 80));
        if (rMocks.length) setSavedAttempts((prev) => mergeById(prev, rMocks, 60));
        if (rPapers.length) setSavedPapers((prev) => mergeById(prev, rPapers, 120));
        if (rDiagrams.length) setSavedDiagrams((prev) => mergeById(prev, rDiagrams, 50));
        if (rVideos.length) setSavedVideos((prev) => mergeById(prev, rVideos, 30));
        if (rClasses.length) setSavedClasses((prev) => mergeById(prev, rClasses, 60));
      } catch (err) {
        console.error('Cloud hydration skipped:', err instanceof Error ? err.message : err);
      }
    });
    return unsubscribe;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Debounced preference sync to Firestore when signed in (never writes on keystrokes)
  useEffect(() => {
    if (!cloudAuthReady || !cloudUser || !cloudUser.emailVerified) return;
    if (cloudHydratedUidRef.current !== cloudUser.uid) return;
    const timer = window.setTimeout(() => {
      void saveCloudPreferences(cloudUser, { theme: activeTheme, settings, aiQuality }).catch(
        (err) => console.error('Cloud preference sync error:', err),
      );
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [cloudAuthReady, cloudUser, activeTheme, settings, aiQuality]);

  // Warm up commonly used study tabs during idle time for instant navigation
  useEffect(() => {
    const win = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    const prefetchCore = () => {
      void loadStudyStage();
      void loadSavedSetsView();
    };
    if (typeof win.requestIdleCallback === 'function') {
      const id = win.requestIdleCallback(prefetchCore, { timeout: 2500 });
      return () => win.cancelIdleCallback?.(id);
    }
    const timer = window.setTimeout(prefetchCore, 1500);
    return () => window.clearTimeout(timer);
  }, []);

  const handleLogout = useCallback(async () => {
    if (cloudUser) {
      try {
        await logCloudAuthEvent(cloudUser, 'google_logout');
      } catch {
        // Non-fatal audit event error during sign-out
      }
      try {
        await signOut(auth);
      } catch {
        // Non-fatal sign-out error
      }
    }
    try {
      const res = await resilientFetch('/api/auth/logout', {
        method: 'POST',
        timeoutMs: 12000,
        retries: 1,
      });
      if (res.ok) {
        const data = await safeJson<{ billing?: BillingStatus }>(res);
        if (data.billing) {
          setBilling((prev) => ({ ...prev, ...data.billing }));
          return;
        }
      }
    } catch {
      // ignore
    }
    await refreshBilling();
  }, [cloudUser, refreshBilling]);

  const handleOpenAuth = useCallback((mode: 'login' | 'signup') => {
    setSubModalOpen(false);
    setHistoryOpen(false);
    setAuthInitialMode(mode);
    setAuthModalOpen(true);
  }, []);

  const handleUpgradeRequired = useCallback((nextBilling?: BillingStatus) => {
    if (nextBilling) {
      setBilling((prev) => ({ ...prev, ...nextBilling }));
    }
    setSubLimitTriggered(true);
    setSubModalOpen(true);
  }, []);

  // Photo handlers
  const handleSelectFiles = useCallback(
    async (files: FileList | null) => {
      if (!files || files.length === 0) return;
      setWorkspaceError(null);
      const remaining = MAX_PHOTOS - photos.length;
      if (remaining <= 0) {
        setWorkspaceError(`You can attach up to ${MAX_PHOTOS} photos at a time.`);
        return;
      }
      const list = Array.from(files).slice(0, remaining);
      const processed: NotePhoto[] = [];
      for (const file of list) {
        try {
          const item = await processImageBlob(file, file.name || 'Note photo');
          processed.push(item);
        } catch (err) {
          setWorkspaceError(
            err instanceof Error ? err.message : 'Could not read one of the selected photos.',
          );
        }
      }
      if (processed.length > 0) {
        setPhotos((prev) => [...prev, ...processed].slice(0, MAX_PHOTOS));
      }
    },
    [photos.length],
  );

  const handleCameraCapture = useCallback(
    async (blob: Blob) => {
      setCameraOpen(false);
      setWorkspaceError(null);
      if (photos.length >= MAX_PHOTOS) {
        setWorkspaceError(`You can attach up to ${MAX_PHOTOS} photos at a time.`);
        return;
      }
      try {
        const item = await processImageBlob(blob, `Captured page ${photos.length + 1}`);
        setPhotos((prev) => [...prev, item].slice(0, MAX_PHOTOS));
      } catch (err) {
        setWorkspaceError(
          err instanceof Error ? err.message : 'Could not process the captured photo.',
        );
      }
    },
    [photos.length],
  );

  // Quiz generator with automatic retry & timeout protection
  const handleGenerateQuiz = async () => {
    setWorkspaceError(null);
    const trimmedNotes = notes.trim();
    if (trimmedNotes.length < 20 && photos.length === 0) {
      setWorkspaceError('Paste at least a few lines of notes or add a photo first.');
      return;
    }
    if (isOffline) {
      setWorkspaceError('You appear to be offline. Reconnect to generate a new quiz — your saved sets still work offline.');
      return;
    }

    setGenerating(true);
    try {
      const res = await resilientFetch('/api/quiz/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        timeoutMs: 45000,
        retries: 1,
        body: JSON.stringify({
          notes: trimmedNotes,
          images: photos.map((p) => ({ mimeType: p.mimeType, data: p.base64 })),
          count: questionCount,
          quality: aiQuality,
        }),
      });
      const data = await safeJson<{
        questions?: QuizQuestion[];
        error?: string;
        billing?: BillingStatus;
      }>(res);
      if (data.billing) {
        setBilling((prev) => ({ ...prev, ...data.billing }));
      }
      if (!res.ok) {
        setWorkspaceError(data.error || 'Could not generate quiz right now. Please try again.');
        return;
      }
      if (!Array.isArray(data.questions) || data.questions.length === 0) {
        setWorkspaceError('No questions were returned. Try adding a little more detail to your notes.');
        return;
      }

      const title = deriveTitle(trimmedNotes, photos.length);
      const newSet: SavedQuizSet = {
        id: `quiz-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        title,
        createdAt: Date.now(),
        questions: data.questions,
        photoCount: photos.length,
      };
      setActiveQuestions(data.questions);
      setActiveTitle(title);
      setActiveSetId(newSet.id);
      setStudyMode('quiz');
      setSavedSets((prev) => [newSet, ...prev].slice(0, 80));
      if (cloudUser) {
        void upsertCloudStudyItem(
          cloudUser,
          'quiz',
          newSet.id,
          newSet.title,
          newSet as unknown as Record<string, unknown>,
        ).catch(() => undefined);
      }

      requestAnimationFrame(() => {
        stageRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    } catch {
      setWorkspaceError('Connection interrupted while generating quiz. Please try again in a moment.');
    } finally {
      setGenerating(false);
    }
  };

  const handleShuffle = useCallback(() => {
    setActiveQuestions((prev) => shuffleArray(prev));
  }, []);

  const handleScoreComplete = useCallback(
    (score: number) => {
      if (!activeSetId) return;
      setSavedSets((prev) =>
        prev.map((item) =>
          item.id === activeSetId
            ? { ...item, bestScore: Math.max(item.bestScore ?? 0, score) }
            : item,
        ),
      );
    },
    [activeSetId],
  );

  const handleResetLocalData = useCallback(() => {
    setSavedSets([]);
    setSavedNotes([]);
    setSavedAttempts([]);
    setSavedPapers([]);
    setSavedDiagrams([]);
    setSavedVideos([]);
    setSavedClasses([]);
    setActiveQuestions([]);
    setActiveSetId(null);
    Object.values(STORAGE_KEYS).forEach((k) => {
      if (k !== STORAGE_KEYS.theme) {
        try {
          localStorage.removeItem(k);
        } catch {
          // ignore
        }
      }
    });
  }, []);

  const accountLabel =
    cloudUser?.displayName?.trim().split(' ')[0] ||
    cloudUser?.email?.split('@')[0] ||
    (billing.loggedIn
      ? billing.registeredName?.trim() || billing.registeredEmail?.split('@')[0] || 'Account'
      : null);

  return (
    <ErrorBoundary fallbackTitle="Notes to Quiz encountered an unexpected issue">
      <div className="min-h-dvh bg-[var(--bg)] text-[var(--ink)] transition-colors duration-200">
        {/* Offline Recovery Banner */}
        {isOffline && (
          <div
            role="status"
            className="flex items-center justify-center gap-2 border-b border-[var(--gold)]/40 bg-[var(--gold-soft)] px-4 py-2 text-xs font-semibold text-[var(--gold)]"
          >
            <WifiOff className="h-3.5 w-3.5 shrink-0" />
            <span>
              You are offline. Saved quizzes, built-in PYQ sets, and themes remain available until you reconnect.
            </span>
          </div>
        )}

        {/* Top Header */}
        <header className="sticky top-0 z-30 border-b border-[var(--line)] bg-[var(--bg)]/90 backdrop-blur-md">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
            <button
              type="button"
              onClick={() => setTab('workspace')}
              className="flex items-center gap-2.5 text-left"
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--acc)] text-[var(--on)] shadow-sm">
                <BookOpen className="h-5 w-5" />
              </span>
              <span className="flex flex-col leading-tight">
                <span className="font-display text-lg font-bold tracking-tight text-[var(--ink)]">
                  Notes to Quiz
                </span>
                <span className="hidden text-[11px] font-medium text-[var(--ink-muted)] sm:block">
                  {isAdFree ? 'Ad-free study workspace' : 'Smart notes, mocks & PYQs'}
                </span>
              </span>
            </button>

            <div className="flex items-center gap-1.5 sm:gap-2">
              <button
                type="button"
                onClick={() => setThemePickerOpen(true)}
                aria-label="Choose theme"
                title="Choose theme"
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--card)] text-[var(--ink)] transition hover:border-[var(--acc)]"
              >
                <Palette className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                aria-label="Settings"
                title="Settings"
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--card)] text-[var(--ink)] transition hover:border-[var(--acc)]"
              >
                <Settings className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={() => {
                  setSubLimitTriggered(false);
                  setSubModalOpen(true);
                }}
                className={`flex h-9 items-center gap-1.5 rounded-xl border px-2.5 text-xs font-semibold transition sm:px-3 ${
                  isAdFree
                    ? 'border-[var(--ok-border)] bg-[var(--ok)] text-[var(--ok-ink)]'
                    : 'border-[var(--line)] bg-[var(--gold-soft)] text-[var(--gold)] hover:border-[var(--gold)]'
                }`}
              >
                {isAdFree ? (
                  <>
                    <ShieldCheck className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">
                      {billing.isLifetime ? 'Lifetime · No Ads' : 'Pro · No Ads'}
                    </span>
                    <span className="sm:hidden">No Ads</span>
                  </>
                ) : (
                  <>
                    <Crown className="h-3.5 w-3.5" />
                    <span>Plans</span>
                  </>
                )}
              </button>

              {(billing.loggedIn || cloudUser) && accountLabel ? (
                <button
                  type="button"
                  onClick={() => setHistoryOpen(true)}
                  className="flex h-9 items-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--card)] px-2.5 text-xs font-semibold text-[var(--ink)] transition hover:border-[var(--acc)] sm:px-3"
                  title="Account, saved plans & login history"
                >
                  <User className="h-3.5 w-3.5 text-[var(--acc)]" />
                  <span className="max-w-[76px] truncate">{accountLabel}</span>
                  <History className="hidden h-3.5 w-3.5 text-[var(--ink-muted)] sm:inline" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => handleOpenAuth('login')}
                  className="flex h-9 items-center gap-1.5 rounded-xl bg-[var(--acc)] px-3 text-xs font-semibold text-[var(--on)] transition hover:bg-[var(--acc-hover)]"
                >
                  <LogIn className="h-3.5 w-3.5" />
                  <span>Log in</span>
                </button>
              )}
            </div>
          </div>
        </header>

        {/* Main Content */}
        <main className="mx-auto max-w-6xl px-4 pb-28 pt-6 sm:px-6 sm:pt-8">
          {tab === 'workspace' && (
            <div className="space-y-8">
              <section className="mx-auto max-w-3xl text-center">
                <h1 className="font-display text-3xl font-bold tracking-tight text-[var(--ink)] sm:text-4xl">
                  Turn your notes into practice.
                </h1>
                <p className="mt-2.5 text-sm text-[var(--ink-muted)] sm:text-base">
                  Paste study notes or snap a photo of your textbook to create interactive quizzes and flashcards in seconds.
                </p>
              </section>

              {/* Note Input Card */}
              <section className="premium-card mx-auto max-w-3xl rounded-2xl border border-[var(--line)] bg-[var(--card)] p-4 sm:p-6">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <label
                    htmlFor="notes-input"
                    className="text-xs font-semibold uppercase tracking-wide text-[var(--ink-muted)]"
                  >
                    Your notes
                  </label>
                  <div className="flex items-center gap-3">
                    {notes.length > 0 && (
                      <span className="text-[11px] font-medium text-[var(--ink-muted)] tabular-nums">
                        {notes.length.toLocaleString()} chars
                      </span>
                    )}
                    {notes.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setNotes('')}
                        className="inline-flex items-center gap-1 text-xs font-medium text-[var(--ink-muted)] transition hover:text-[var(--ink)]"
                      >
                        <X className="h-3.5 w-3.5" />
                        Clear
                      </button>
                    )}
                  </div>
                </div>

                <textarea
                  id="notes-input"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  rows={7}
                  placeholder="Paste a chapter summary, lecture outline, formulas, or key definitions here..."
                  className="w-full resize-y rounded-xl border border-[var(--line)] bg-[var(--card-subtle)] px-3.5 py-3 text-sm leading-relaxed text-[var(--ink)] placeholder:text-[var(--ink-muted)]/75 focus:border-[var(--acc)] focus:outline-none"
                />

                <div className="mt-4">
                  <PhotoControls
                    photos={photos}
                    maxPhotos={MAX_PHOTOS}
                    disabled={generating}
                    cameraOpen={cameraOpen}
                    onOpenCamera={() => setCameraOpen(true)}
                    onSelectFiles={handleSelectFiles}
                    onRemovePhoto={(id) => setPhotos((prev) => prev.filter((p) => p.id !== id))}
                    onClearPhotos={() => setPhotos([])}
                  />
                </div>

                <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--line)] pt-4">
                  <div className="flex flex-wrap items-center gap-3">
                    <div className="flex items-center gap-2">
                      <label
                        htmlFor="quiz-count"
                        className="text-xs font-semibold text-[var(--ink-muted)]"
                      >
                        Questions
                      </label>
                      <select
                        id="quiz-count"
                        value={questionCount}
                        onChange={(e) => setQuestionCount(Number(e.target.value))}
                        className="rounded-lg border border-[var(--line)] bg-[var(--card-subtle)] px-2.5 py-1.5 text-xs font-semibold text-[var(--ink)]"
                      >
                        {QUIZ_COUNTS.map((n) => (
                          <option key={n} value={n}>
                            {n}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="inline-flex rounded-lg border border-[var(--line)] bg-[var(--card-subtle)] p-0.5 text-xs font-semibold">
                      {(['fast', 'best'] as AiQualityMode[]).map((q) => (
                        <button
                          key={q}
                          type="button"
                          onClick={() => setAiQuality(q)}
                          className={`rounded-md px-2.5 py-1 transition ${
                            aiQuality === q
                              ? 'bg-[var(--card)] text-[var(--ink)] shadow-sm'
                              : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
                          }`}
                        >
                          {q === 'fast' ? 'Fast' : 'Best'}
                        </button>
                      ))}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleGenerateQuiz}
                    disabled={generating}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--acc)] px-5 py-2.5 text-sm font-semibold text-[var(--on)] shadow-sm transition hover:bg-[var(--acc-hover)] disabled:opacity-60 sm:w-auto"
                  >
                    {generating ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Building quiz...
                      </>
                    ) : (
                      <>
                        <Sparkles className="h-4 w-4" />
                        Generate Quiz
                      </>
                    )}
                  </button>
                </div>

                {workspaceError && (
                  <div className="mt-4 flex items-start gap-2 rounded-xl border border-[var(--no-border)] bg-[var(--no)] px-3.5 py-2.5 text-xs font-medium text-[var(--no-ink)]">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>{workspaceError}</span>
                  </div>
                )}
              </section>

              {/* Active Study Stage */}
              {activeQuestions.length > 0 && (
                <div ref={stageRef} className="mx-auto max-w-3xl scroll-mt-20">
                  <ErrorBoundary fallbackTitle="Quiz view paused">
                    <Suspense fallback={<TabLoadingFallback />}>
                      <StudyStage
                        questions={activeQuestions}
                        title={activeTitle}
                        mode={studyMode}
                        generatingMore={generating}
                        onModeChange={setStudyMode}
                        onShuffle={handleShuffle}
                        onScoreComplete={handleScoreComplete}
                      />
                    </Suspense>
                  </ErrorBoundary>
                </div>
              )}

              {/* Quick Feature Links */}
              {activeQuestions.length === 0 && (
                <section className="mx-auto grid max-w-3xl grid-cols-2 gap-3 sm:grid-cols-3">
                  {[
                    { id: 'classes' as WorkspaceTab, title: 'Classes', desc: 'All exams, subjects & languages', Icon: BookOpen },
                    { id: 'puzzles' as WorkspaceTab, title: 'IQ Puzzles', desc: 'Brain teasers, theory & exam traps', Icon: Brain },
                    { id: 'mock' as WorkspaceTab, title: 'Mock Tests', desc: 'Timed exam papers & analysis', Icon: GraduationCap },
                    { id: 'notes' as WorkspaceTab, title: 'Smart Notes', desc: 'Structured summaries from topics', Icon: FileText },
                    { id: 'pyq' as WorkspaceTab, title: 'PYQ Papers', desc: 'Solved past exam papers', Icon: ScrollText },
                    { id: 'studio' as WorkspaceTab, title: 'Visual Studio', desc: 'Diagrams & explainer reels', Icon: Wand2 },
                    { id: 'tutor' as WorkspaceTab, title: 'Study Tutor', desc: 'Ask questions by voice or text', Icon: MessageSquare },
                  ].map(({ id, title, desc, Icon }) => (
                    <button
                      key={id}
                      type="button"
                      onMouseEnter={() => void TAB_PREFETCHERS[id]?.()}
                      onFocus={() => void TAB_PREFETCHERS[id]?.()}
                      onClick={() => setTab(id)}
                      className="premium-card premium-card-hover flex flex-col items-start rounded-2xl border border-[var(--line)] bg-[var(--card)] p-4 text-left"
                    >
                      <span className="mb-2.5 flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--card-subtle)] text-[var(--acc)]">
                        <Icon className="h-4 w-4" />
                      </span>
                      <span className="text-sm font-bold text-[var(--ink)]">{title}</span>
                      <span className="mt-0.5 text-xs text-[var(--ink-muted)]">{desc}</span>
                    </button>
                  ))}
                </section>
              )}
            </div>
          )}

          {tab === 'mock' && (
            <ErrorBoundary fallbackTitle="Mock Tests paused">
              <Suspense fallback={<TabLoadingFallback />}>
                <MockTests
                  quality={aiQuality}
                  settings={settings}
                  savedAttempts={savedAttempts}
                  onSaveAttempt={(attempt) => {
                    setSavedAttempts((prev) => [attempt, ...prev].slice(0, 60));
                    if (cloudUser) {
                      void upsertCloudStudyItem(
                        cloudUser,
                        'mock',
                        attempt.id,
                        attempt.title,
                        attempt as unknown as Record<string, unknown>,
                      ).catch(() => undefined);
                    }
                  }}
                  onDeleteAttempt={(id) => {
                    setSavedAttempts((prev) => prev.filter((a) => a.id !== id));
                    if (cloudUser) void deleteCloudStudyItem(cloudUser, id).catch(() => undefined);
                  }}
                />
              </Suspense>
            </ErrorBoundary>
          )}

          {tab === 'classes' && (
            <ErrorBoundary fallbackTitle="Classes paused">
              <Suspense fallback={<TabLoadingFallback />}>
                <ClassesHub
                  quality={aiQuality}
                  defaultLanguage={settings.language}
                  savedClasses={savedClasses}
                  onSaveClass={(doc) => {
                    setSavedClasses((prev) =>
                      [doc, ...prev.filter((c) => c.id !== doc.id)].slice(0, 60),
                    );
                    if (cloudUser) {
                      void upsertCloudStudyItem(
                        cloudUser,
                        'class',
                        doc.id,
                        doc.title,
                        doc as unknown as Record<string, unknown>,
                      ).catch(() => undefined);
                    }
                  }}
                  onUpdateClass={(doc) => {
                    setSavedClasses((prev) =>
                      prev.map((c) => (c.id === doc.id ? doc : c)),
                    );
                    if (cloudUser) {
                      void upsertCloudStudyItem(
                        cloudUser,
                        'class',
                        doc.id,
                        doc.title,
                        doc as unknown as Record<string, unknown>,
                      ).catch(() => undefined);
                    }
                  }}
                  onDeleteClass={(id) => {
                    setSavedClasses((prev) => prev.filter((c) => c.id !== id));
                    if (cloudUser) void deleteCloudStudyItem(cloudUser, id).catch(() => undefined);
                  }}
                  onUseForQuiz={(content) => {
                    setNotes(content);
                    setTab('workspace');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  onAskTutor={(content) => {
                    setNotes(content);
                    setTab('tutor');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                />
              </Suspense>
            </ErrorBoundary>
          )}

          {tab === 'puzzles' && (
            <ErrorBoundary fallbackTitle="IQ Puzzles paused">
              <Suspense fallback={<TabLoadingFallback />}>
                <IqPuzzlesLab
                  quality={aiQuality}
                  defaultLanguage={settings.language}
                  onUseForQuiz={(content) => {
                    setNotes(content);
                    setTab('workspace');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  onAskTutor={(content) => {
                    setNotes(content);
                    setTab('tutor');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                />
              </Suspense>
            </ErrorBoundary>
          )}

          {tab === 'notes' && (
            <ErrorBoundary fallbackTitle="Smart Notes paused">
              <Suspense fallback={<TabLoadingFallback />}>
                <NotesGenerator
                  quality={aiQuality}
                  savedNotes={savedNotes}
                  onSaveNote={(doc) => {
                    setSavedNotes((prev) => [doc, ...prev].slice(0, 80));
                    if (cloudUser) {
                      void upsertCloudStudyItem(
                        cloudUser,
                        'note',
                        doc.id,
                        doc.title,
                        doc as unknown as Record<string, unknown>,
                      ).catch(() => undefined);
                    }
                  }}
                  onDeleteNote={(id) => {
                    setSavedNotes((prev) => prev.filter((n) => n.id !== id));
                    if (cloudUser) void deleteCloudStudyItem(cloudUser, id).catch(() => undefined);
                  }}
                  onUseForQuiz={(content) => {
                    setNotes(content);
                    setTab('workspace');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  onUpgradeRequired={handleUpgradeRequired}
                />
              </Suspense>
            </ErrorBoundary>
          )}

          {tab === 'pyq' && (
            <ErrorBoundary fallbackTitle="PYQ Papers paused">
              <Suspense fallback={<TabLoadingFallback />}>
                <PyqPapers
                  quality={aiQuality}
                  settings={settings}
                  savedPapers={savedPapers}
                  onSavePaper={(paper) => {
                    setSavedPapers((prev) =>
                      [paper, ...prev.filter((p) => p.id !== paper.id)].slice(0, 80),
                    );
                    if (cloudUser) {
                      void upsertCloudStudyItem(
                        cloudUser,
                        'pyq',
                        paper.id,
                        paper.title,
                        paper as unknown as Record<string, unknown>,
                      ).catch(() => undefined);
                    }
                  }}
                  onSavePapersBulk={(papers) => {
                    setSavedPapers((prev) => {
                      const incomingIds = new Set(papers.map((p) => p.id));
                      return [...papers, ...prev.filter((p) => !incomingIds.has(p.id))].slice(0, 120);
                    });
                    if (cloudUser) {
                      papers.slice(0, 15).forEach((paper) => {
                        void upsertCloudStudyItem(
                          cloudUser,
                          'pyq',
                          paper.id,
                          paper.title,
                          paper as unknown as Record<string, unknown>,
                        ).catch(() => undefined);
                      });
                    }
                  }}
                  onDeletePaper={(id) => {
                    setSavedPapers((prev) => prev.filter((p) => p.id !== id));
                    if (cloudUser) void deleteCloudStudyItem(cloudUser, id).catch(() => undefined);
                  }}
                  onPracticeQuestions={(questions, title) => {
                    setActiveQuestions(questions);
                    setActiveTitle(title);
                    setActiveSetId(null);
                    setStudyMode('quiz');
                    setTab('workspace');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                />
              </Suspense>
            </ErrorBoundary>
          )}

          {tab === 'studio' && (
            <ErrorBoundary fallbackTitle="Visual Studio paused">
              <Suspense fallback={<TabLoadingFallback />}>
                <VisualStudio
                  quality={aiQuality}
                  savedDiagrams={savedDiagrams}
                  savedVideos={savedVideos}
                  onSaveDiagram={(doc) => {
                    setSavedDiagrams((prev) => [doc, ...prev].slice(0, 50));
                    if (cloudUser) {
                      void upsertCloudStudyItem(
                        cloudUser,
                        'diagram',
                        doc.id,
                        doc.title,
                        doc as unknown as Record<string, unknown>,
                      ).catch(() => undefined);
                    }
                  }}
                  onDeleteDiagram={(id) => {
                    setSavedDiagrams((prev) => prev.filter((d) => d.id !== id));
                    if (cloudUser) void deleteCloudStudyItem(cloudUser, id).catch(() => undefined);
                  }}
                  onSaveVideo={(doc) => {
                    setSavedVideos((prev) => [doc, ...prev].slice(0, 30));
                    if (cloudUser) {
                      void upsertCloudStudyItem(
                        cloudUser,
                        'video',
                        doc.id,
                        doc.title,
                        doc as unknown as Record<string, unknown>,
                      ).catch(() => undefined);
                    }
                  }}
                  onDeleteVideo={(id) => {
                    setSavedVideos((prev) => prev.filter((v) => v.id !== id));
                    if (cloudUser) void deleteCloudStudyItem(cloudUser, id).catch(() => undefined);
                  }}
                  onUpgradeRequired={handleUpgradeRequired}
                />
              </Suspense>
            </ErrorBoundary>
          )}

          {tab === 'tutor' && (
            <ErrorBoundary fallbackTitle="Study Tutor paused">
              <Suspense fallback={<TabLoadingFallback />}>
                <StudyTutor
                  quality={aiQuality}
                  notesContext={notes}
                  language={settings.language}
                />
              </Suspense>
            </ErrorBoundary>
          )}

          {tab === 'saved' && (
            <ErrorBoundary fallbackTitle="Saved Sets paused">
              <Suspense fallback={<TabLoadingFallback />}>
                <SavedSetsView
                  sets={savedSets}
                  onOpen={(set, mode) => {
                    setActiveQuestions(set.questions);
                    setActiveTitle(set.title);
                    setActiveSetId(set.id);
                    setStudyMode(mode);
                    setTab('workspace');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  onDelete={(id) => {
                    setSavedSets((prev) => prev.filter((s) => s.id !== id));
                    if (cloudUser) void deleteCloudStudyItem(cloudUser, id).catch(() => undefined);
                  }}
                  onGoToWorkspace={() => setTab('workspace')}
                />
              </Suspense>
            </ErrorBoundary>
          )}
        </main>

        {/* Persistent Bottom Navigation Bar — All 7 Features */}
        <nav
          aria-label="Primary navigation"
          className="fixed inset-x-0 bottom-0 z-30 border-t border-[var(--line)] bg-[var(--card)]/95 backdrop-blur-md"
          style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
        >
          <div className="mx-auto grid max-w-5xl grid-cols-9 px-0.5 py-1.5 sm:px-3">
            {NAV_ITEMS.map(({ id, label, Icon }) => {
              const active = tab === id;
              const showCount = id === 'saved' && savedSets.length > 0;
              return (
                <button
                  key={id}
                  type="button"
                  onMouseEnter={() => void TAB_PREFETCHERS[id]?.()}
                  onFocus={() => void TAB_PREFETCHERS[id]?.()}
                  onClick={() => setTab(id)}
                  aria-current={active ? 'page' : undefined}
                  className={`relative flex flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1.5 text-[10px] font-semibold transition sm:text-xs ${
                    active
                      ? 'bg-[var(--card-subtle)] text-[var(--acc)]'
                      : 'text-[var(--ink-muted)] hover:bg-[var(--card-subtle)]/60 hover:text-[var(--ink)]'
                  }`}
                >
                  <span className="relative">
                    <Icon className="h-[18px] w-[18px] sm:h-5 sm:w-5" />
                    {showCount && (
                      <span className="absolute -right-2 -top-1.5 flex h-3.5 min-w-[14px] items-center justify-center rounded-full bg-[var(--acc)] px-0.5 text-[9px] font-bold text-[var(--on)]">
                        {savedSets.length > 99 ? '99+' : savedSets.length}
                      </span>
                    )}
                  </span>
                  <span className="truncate leading-tight">{label}</span>
                </button>
              );
            })}
          </div>
        </nav>

        {/* Camera Modal */}
        {cameraOpen && (
          <CameraCapture
            onCapture={handleCameraCapture}
            onClose={() => setCameraOpen(false)}
            onError={(msg) => {
              setCameraOpen(false);
              setWorkspaceError(msg);
            }}
          />
        )}

        {/* Subscription / Plans Modal */}
        <SubscriptionModal
          open={subModalOpen}
          billing={billing}
          limitTriggered={subLimitTriggered}
          onClose={() => setSubModalOpen(false)}
          onOpenSaved={() => {
            setSubModalOpen(false);
            setTab('saved');
          }}
          onOpenAuth={handleOpenAuth}
          onLogout={handleLogout}
          onBillingUpdate={(next) => setBilling((prev) => ({ ...prev, ...next }))}
        />

        {/* Saved Account, Plan & Login History Modal */}
        <AccountHistoryModal
          open={historyOpen}
          billing={billing}
          cloudUser={cloudUser}
          cloudLoginEvents={cloudLoginEvents}
          onClose={() => setHistoryOpen(false)}
          onOpenPlans={() => {
            setSubLimitTriggered(false);
            setSubModalOpen(true);
          }}
          onLogout={handleLogout}
          onBillingUpdate={(next) => setBilling((prev) => ({ ...prev, ...next }))}
        />

        {/* Account Auth Modal */}
        <AuthModal
          open={authModalOpen}
          initialMode={authInitialMode}
          onClose={() => setAuthModalOpen(false)}
          onAuthenticated={(next) => {
            setBilling((prev) => ({ ...prev, ...next }));
            setAuthModalOpen(false);
          }}
        />

        {/* Settings Modal */}
        <SettingsModal
          open={settingsOpen}
          settings={settings}
          aiQuality={aiQuality}
          activeTheme={activeTheme}
          onClose={() => setSettingsOpen(false)}
          onUpdateSettings={(patch) => setSettings((prev) => ({ ...prev, ...patch }))}
          onChangeAiQuality={setAiQuality}
          onChangeTheme={setActiveTheme}
          onResetLocalData={handleResetLocalData}
        />

        {/* Theme Picker Modal */}
        <ThemePickerModal
          open={themePickerOpen}
          activeTheme={activeTheme}
          onSelectTheme={setActiveTheme}
          onClose={() => setThemePickerOpen(false)}
        />
      </div>
    </ErrorBoundary>
  );
}
