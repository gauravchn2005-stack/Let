import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  Bookmark,
  BookmarkCheck,
  Check,
  Copy,
  GraduationCap,
  Lightbulb,
  MessageSquare,
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  RefreshCw,
  Search,
  Send,
  Sparkles,
  Square,
  Trash2,
  Volume1,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { DownloadMenu } from './DownloadMenu';
import {
  downloadDocumentAsImage,
  downloadPdf,
  downloadTextFile,
  formatTutorTranscript,
} from '../utils/download';
import {
  GaplessPcmPlayer,
  computeRmsLevel,
  downsampleTo16k,
  float32ToPcm16Base64,
} from '../utils/liveAudio';
import type { AiQualityMode, TutorMessage } from '../types';

interface StudyTutorProps {
  quality: AiQualityMode;
  notesContext: string;
  language?: string;
}

type TutorVoice = 'Zephyr' | 'Kore' | 'Puck' | 'Charon';
type LiveState = 'idle' | 'connecting' | 'listening' | 'speaking';
type TutorMode = 'balanced' | 'simple' | 'exam' | 'socratic';

interface ChatMessage extends TutorMessage {
  createdAt?: number;
  pinned?: boolean;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<{
    isFinal: boolean;
    0: { transcript: string };
  }>;
}

const VOICE_OPTIONS: Array<{ id: TutorVoice; label: string }> = [
  { id: 'Zephyr', label: 'Zephyr (Warm)' },
  { id: 'Kore', label: 'Kore (Clear)' },
  { id: 'Puck', label: 'Puck (Lively)' },
  { id: 'Charon', label: 'Charon (Calm)' },
];

const MODE_OPTIONS: Array<{
  id: TutorMode;
  label: string;
  hint: string;
  prefix: string;
}> = [
  {
    id: 'balanced',
    label: 'Balanced',
    hint: 'Clear, structured answers',
    prefix: '',
  },
  {
    id: 'simple',
    label: 'Simple',
    hint: 'Easy everyday language',
    prefix: '[Explain very simply, like teaching a beginner using an easy analogy.] ',
  },
  {
    id: 'exam',
    label: 'Exam Coach',
    hint: 'Scoring points & traps',
    prefix: '[Answer as an exam coach: highlight key scoring points, likely MCQs, and common mistakes/traps.] ',
  },
  {
    id: 'socratic',
    label: 'Guide Me',
    hint: 'Interactive hints first',
    prefix: '[Use a Socratic style: give a short hint first and end with one guiding question so I think it through.] ',
  },
];

const QUICK_PROMPTS = [
  { label: 'Explain simply', text: 'Explain this topic in simple everyday language.' },
  { label: 'Real-life example', text: 'Give me a vivid real-life example to remember this.' },
  { label: 'Memory trick', text: 'Share a catchy mnemonic or memory trick for this.' },
  { label: 'Quiz me (3 Qs)', text: 'Quiz me on 3 quick multiple-choice questions and wait for my answers.' },
  { label: 'Common exam traps', text: 'What are the most common exam mistakes or traps in this topic?' },
  { label: 'Key formulas & terms', text: 'List the most important definitions, terms, or formulas to memorize.' },
];

const VOICE_STORAGE_KEY = 'notes-to-quiz-tutor-voice';
const HISTORY_STORAGE_KEY = 'notes-to-quiz-tutor-history';
const PINS_STORAGE_KEY = 'notes-to-quiz-tutor-pins';
const MODE_STORAGE_KEY = 'notes-to-quiz-tutor-mode';
const VOLUME_STORAGE_KEY = 'notes-to-quiz-tutor-volume';
const MAX_SAVED_MESSAGES = 80;

function loadSavedVolume(): number {
  try {
    const raw = localStorage.getItem(VOLUME_STORAGE_KEY);
    if (raw !== null) {
      const parsed = Number.parseFloat(raw);
      if (Number.isFinite(parsed) && parsed >= 0 && parsed <= 1.5) return parsed;
    }
  } catch {
    // Ignore storage errors
  }
  return 1;
}

function makeId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function loadSavedVoice(): TutorVoice {
  try {
    const saved = localStorage.getItem(VOICE_STORAGE_KEY);
    if (saved === 'Zephyr' || saved === 'Kore' || saved === 'Puck' || saved === 'Charon') {
      return saved;
    }
  } catch {
    // Ignore storage errors
  }
  return 'Zephyr';
}

function loadSavedMode(): TutorMode {
  try {
    const saved = localStorage.getItem(MODE_STORAGE_KEY);
    if (saved === 'balanced' || saved === 'simple' || saved === 'exam' || saved === 'socratic') {
      return saved;
    }
  } catch {
    // Ignore storage errors
  }
  return 'balanced';
}

function loadSavedMessages(): ChatMessage[] {
  try {
    const raw = localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is ChatMessage =>
          Boolean(item) &&
          typeof item === 'object' &&
          typeof (item as ChatMessage).id === 'string' &&
          ((item as ChatMessage).role === 'user' || (item as ChatMessage).role === 'assistant') &&
          typeof (item as ChatMessage).text === 'string',
      )
      .slice(-MAX_SAVED_MESSAGES);
  } catch {
    return [];
  }
}

function loadSavedPins(): ChatMessage[] {
  try {
    const raw = localStorage.getItem(PINS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as ChatMessage[]).slice(0, 40) : [];
  } catch {
    return [];
  }
}

function formatTime(ts?: number): string {
  if (!ts) return '';
  try {
    return new Intl.DateTimeFormat(undefined, {
      hour: 'numeric',
      minute: '2-digit',
    }).format(new Date(ts));
  } catch {
    return '';
  }
}

function formatCallDuration(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function getSpeechRecognitionCtor(): (new () => SpeechRecognitionLike) | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  };
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

function mapLanguageToSpeechTag(language?: string): string {
  const lower = (language || '').toLowerCase();
  if (lower.includes('hindi') || lower.includes('hinglish')) return 'hi-IN';
  if (lower.includes('tamil')) return 'ta-IN';
  if (lower.includes('telugu')) return 'te-IN';
  if (lower.includes('bengali')) return 'bn-IN';
  if (lower.includes('marathi')) return 'mr-IN';
  if (lower.includes('gujarati')) return 'gu-IN';
  if (lower.includes('kannada')) return 'kn-IN';
  if (lower.includes('malayalam')) return 'ml-IN';
  if (lower.includes('punjabi')) return 'pa-IN';
  if (lower.includes('spanish')) return 'es-ES';
  if (lower.includes('french')) return 'fr-FR';
  return 'en-IN';
}

export function StudyTutor({
  quality,
  notesContext,
  language = '',
}: StudyTutorProps) {
  const [messages, setMessages] = useState<ChatMessage[]>(loadSavedMessages);
  const [pinnedNotes, setPinnedNotes] = useState<ChatMessage[]>(loadSavedPins);
  const [tutorMode, setTutorMode] = useState<TutorMode>(loadSavedMode);
  const [input, setInput] = useState('');
  const [useNotes, setUseNotes] = useState(true);
  const [voice, setVoice] = useState<TutorVoice>(loadSavedVoice);
  const [autoSpeak, setAutoSpeak] = useState(false);
  const [volume, setVolume] = useState<number>(loadSavedVolume);
  const [streaming, setStreaming] = useState(false);
  const [error, setError] = useState('');

  // Interior UI drawers & controls
  const [showPinsDrawer, setShowPinsDrawer] = useState(false);
  const [showSearch, setShowSearch] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [showJumpToBottom, setShowJumpToBottom] = useState(false);

  // Live two-way voice state
  const [liveState, setLiveState] = useState<LiveState>('idle');
  const [callSeconds, setCallSeconds] = useState(0);
  const [micMuted, setMicMuted] = useState(false);
  const [liveUserCaption, setLiveUserCaption] = useState('');
  const [liveAiCaption, setLiveAiCaption] = useState('');
  const [audioLevel, setAudioLevel] = useState(0);

  // Quick dictation & message read-aloud state
  const [dictating, setDictating] = useState(false);
  const [speakingMsgId, setSpeakingMsgId] = useState<string | null>(null);
  const [loadingSpeechId, setLoadingSpeechId] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const isNearBottomRef = useRef(true);

  const wsRef = useRef<WebSocket | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const playerRef = useRef<GaplessPcmPlayer | null>(null);
  const rafRef = useRef<number | null>(null);
  const micLevelRef = useRef(0);
  const micMutedRef = useRef(false);
  const liveStateRef = useRef<LiveState>('idle');
  const liveUserBufRef = useRef('');
  const liveAiBufRef = useRef('');
  const liveUserMsgIdRef = useRef<string | null>(null);
  const liveAiMsgIdRef = useRef<string | null>(null);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);
  const speakAbortRef = useRef<AbortController | null>(null);
  const lastNonZeroVolumeRef = useRef<number>(volume > 0 ? volume : 1);

  // Sync volume immediately to live voice player, active TTS audio, and localStorage
  useEffect(() => {
    playerRef.current?.setVolume(volume);
    if (audioElRef.current) {
      audioElRef.current.volume = Math.max(0, Math.min(1, volume));
    }
    if (volume > 0) {
      lastNonZeroVolumeRef.current = volume;
    }
    try {
      localStorage.setItem(VOLUME_STORAGE_KEY, String(volume));
    } catch {
      // Ignore storage errors
    }
  }, [volume]);

  const handleToggleSpeakerMute = useCallback(() => {
    setVolume((prev) => (prev > 0 ? 0 : lastNonZeroVolumeRef.current || 1));
  }, []);

  const pinnedIdSet = useMemo(() => new Set(pinnedNotes.map((p) => p.id)), [pinnedNotes]);

  const filteredMessages = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return messages;
    return messages.filter((m) => m.text.toLowerCase().includes(q));
  }, [messages, searchQuery]);

  // Persist messages & pins safely
  useEffect(() => {
    try {
      const toSave = messages.filter((m) => m.text.trim().length > 0).slice(-MAX_SAVED_MESSAGES);
      localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(toSave));
    } catch {
      // Ignore quota errors
    }
  }, [messages]);

  useEffect(() => {
    try {
      localStorage.setItem(PINS_STORAGE_KEY, JSON.stringify(pinnedNotes));
    } catch {
      // Ignore quota errors
    }
  }, [pinnedNotes]);

  useEffect(() => {
    micMutedRef.current = micMuted;
  }, [micMuted]);

  useEffect(() => {
    liveStateRef.current = liveState;
  }, [liveState]);

  // Call duration timer during active live call
  useEffect(() => {
    if (liveState === 'idle') {
      setCallSeconds(0);
      return;
    }
    const timer = window.setInterval(() => {
      setCallSeconds((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [liveState]);

  // Scroll container helpers — NEVER hijacks outer window scroll
  const scrollToBottom = useCallback((behavior: ScrollBehavior = 'smooth') => {
    const el = scrollContainerRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior });
    isNearBottomRef.current = true;
    setShowJumpToBottom(false);
  }, []);

  const handleTranscriptScroll = useCallback(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const nearBottom = distanceFromBottom < 96;
    isNearBottomRef.current = nearBottom;
    setShowJumpToBottom((prev) => {
      const next = !nearBottom && el.scrollHeight > el.clientHeight + 60;
      return prev === next ? prev : next;
    });
  }, []);

  // Smart auto-follow: ONLY scrolls inside the chat container when user is already at the bottom
  useEffect(() => {
    if (searchQuery.trim()) return;
    if (!isNearBottomRef.current) return;
    const el = scrollContainerRef.current;
    if (!el) return;
    // Instant scroll avoids smooth-scroll animation fighting touch gestures during live voice
    el.scrollTop = el.scrollHeight;
  }, [messages, liveUserCaption, liveAiCaption, searchQuery]);

  function stopPlayback() {
    speakAbortRef.current?.abort();
    speakAbortRef.current = null;
    if (audioElRef.current) {
      audioElRef.current.pause();
      audioElRef.current.src = '';
      audioElRef.current = null;
    }
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setSpeakingMsgId(null);
    setLoadingSpeechId(null);
  }

  function stopDictation() {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore stop errors
      }
      recognitionRef.current = null;
    }
    setDictating(false);
  }

  function teardownLiveCall(sendCloseFrame = true) {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (wsRef.current) {
      const sock = wsRef.current;
      wsRef.current = null;
      if (sendCloseFrame && sock.readyState === WebSocket.OPEN) {
        try {
          sock.send(JSON.stringify({ type: 'close' }));
        } catch {
          // Ignore send failure
        }
      }
      try {
        sock.close();
      } catch {
        // Ignore close errors
      }
    }
    if (processorRef.current) {
      processorRef.current.onaudioprocess = null;
      try {
        processorRef.current.disconnect();
      } catch {
        // Ignore disconnect error
      }
      processorRef.current = null;
    }
    if (inputCtxRef.current && inputCtxRef.current.state !== 'closed') {
      void inputCtxRef.current.close();
    }
    inputCtxRef.current = null;
    if (micStreamRef.current) {
      for (const track of micStreamRef.current.getTracks()) {
        track.stop();
      }
      micStreamRef.current = null;
    }
    if (playerRef.current) {
      playerRef.current.dispose();
      playerRef.current = null;
    }
    micLevelRef.current = 0;
    liveUserBufRef.current = '';
    liveAiBufRef.current = '';
    liveUserMsgIdRef.current = null;
    liveAiMsgIdRef.current = null;
    setAudioLevel(0);
    setLiveUserCaption('');
    setLiveAiCaption('');
    setMicMuted(false);
    setLiveState('idle');
  }

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      stopPlayback();
      stopDictation();
      teardownLiveCall(true);
    };
  }, []);

  function handleVoiceChange(next: TutorVoice) {
    setVoice(next);
    try {
      localStorage.setItem(VOICE_STORAGE_KEY, next);
    } catch {
      // Ignore storage errors
    }
  }

  function handleModeChange(next: TutorMode) {
    setTutorMode(next);
    try {
      localStorage.setItem(MODE_STORAGE_KEY, next);
    } catch {
      // Ignore storage errors
    }
  }

  function togglePin(msg: ChatMessage) {
    setPinnedNotes((prev) => {
      const exists = prev.some((p) => p.id === msg.id);
      if (exists) return prev.filter((p) => p.id !== msg.id);
      return [{ ...msg, pinned: true }, ...prev].slice(0, 40);
    });
  }

  async function copyMessage(id: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
    } catch {
      // Clipboard blocked
    }
  }

  function speakWithBrowserFallback(text: string, msgId: string) {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      setSpeakingMsgId(null);
      return;
    }
    const clean = text.replace(/[*#_`~]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (!clean) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(clean);
    utter.lang = mapLanguageToSpeechTag(language);
    utter.rate = 1.04;
    utter.volume = Math.max(0, Math.min(1, volume));
    utter.onend = () => setSpeakingMsgId((prev) => (prev === msgId ? null : prev));
    utter.onerror = () => setSpeakingMsgId((prev) => (prev === msgId ? null : prev));
    setSpeakingMsgId(msgId);
    window.speechSynthesis.speak(utter);
  }

  async function speakMessage(msgId: string, text: string) {
    if (speakingMsgId === msgId || loadingSpeechId === msgId) {
      stopPlayback();
      return;
    }
    stopPlayback();

    const clean = text.replace(/[*#_`~]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 1200);
    if (!clean) return;

    setLoadingSpeechId(msgId);
    const controller = new AbortController();
    speakAbortRef.current = controller;

    try {
      const response = await fetch('/api/tutor/speak', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'fetch',
        },
        signal: controller.signal,
        body: JSON.stringify({ text: clean, voice }),
      });

      if (!response.ok) {
        setLoadingSpeechId(null);
        speakWithBrowserFallback(clean, msgId);
        return;
      }

      const data = (await response.json().catch(() => ({}))) as {
        audioBase64?: string;
        mimeType?: string;
      };
      if (!data.audioBase64) {
        setLoadingSpeechId(null);
        speakWithBrowserFallback(clean, msgId);
        return;
      }

      const binary = atob(data.audioBase64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
      const blob = new Blob([bytes], { type: data.mimeType || 'audio/wav' });
      const url = URL.createObjectURL(blob);
      audioUrlRef.current = url;

      const audio = new Audio(url);
      audio.volume = Math.max(0, Math.min(1, volume));
      audioElRef.current = audio;
      audio.onended = () => stopPlayback();
      audio.onerror = () => {
        stopPlayback();
        speakWithBrowserFallback(clean, msgId);
      };

      setLoadingSpeechId(null);
      setSpeakingMsgId(msgId);
      await audio.play();
    } catch {
      if (!controller.signal.aborted) {
        setLoadingSpeechId(null);
        speakWithBrowserFallback(clean, msgId);
      }
    }
  }

  function startLevelMeter() {
    const tick = () => {
      if (liveStateRef.current === 'idle') return;
      const aiLvl = playerRef.current?.getOutputLevel() ?? 0;
      const micLvl = micMutedRef.current ? 0 : micLevelRef.current;
      const isPlaying = playerRef.current?.isPlaying() ?? false;
      setAudioLevel(isPlaying ? aiLvl : micLvl);
      if (liveStateRef.current !== 'connecting') {
        setLiveState(isPlaying ? 'speaking' : 'listening');
      }
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  }

  function appendOrUpdateLiveMessage(
    role: 'user' | 'assistant',
    chunkText: string,
    idRef: { current: string | null },
    bufRef: { current: string },
    setCaption: (text: string) => void,
  ) {
    const nextText = (bufRef.current + chunkText).replace(/\s+/g, ' ').trimStart();
    bufRef.current = nextText;
    setCaption(nextText);

    if (!idRef.current) {
      const id = makeId();
      idRef.current = id;
      setMessages((prev) => [...prev, { id, role, text: nextText, createdAt: Date.now() }]);
    } else {
      const targetId = idRef.current;
      setMessages((prev) =>
        prev.map((m) => (m.id === targetId ? { ...m, text: nextText } : m)),
      );
    }
  }

  async function startLiveCall() {
    if (liveState !== 'idle') {
      teardownLiveCall(true);
      return;
    }

    stopPlayback();
    stopDictation();
    abortRef.current?.abort();
    setStreaming(false);
    setError('');
    setLiveState('connecting');
    setMicMuted(false);

    if (!navigator.mediaDevices?.getUserMedia) {
      setLiveState('idle');
      setError('Microphone access is not available in this browser. Try typing or using quick dictation.');
      return;
    }

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
    } catch {
      setLiveState('idle');
      setError('Please allow microphone permission so you can talk directly with the AI tutor.');
      return;
    }

    micStreamRef.current = stream;
    const player = new GaplessPcmPlayer();
    player.setVolume(volume);
    playerRef.current = player;

    const wsProto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${wsProto}//${window.location.host}/api/tutor/live`);
    wsRef.current = ws;

    ws.onopen = () => {
      ws.send(
        JSON.stringify({
          type: 'setup',
          voice,
          language,
          notes: useNotes && notesContext.trim() ? notesContext.trim() : '',
          history: messages.slice(-6).map((m) => ({ role: m.role, text: m.text })),
        }),
      );
    };

    ws.onmessage = (event) => {
      let msg: {
        type?: string;
        data?: string;
        text?: string;
        message?: string;
      };
      try {
        msg = JSON.parse(event.data as string);
      } catch {
        return;
      }

      if (msg.type === 'ready') {
        setLiveState('listening');
        try {
          const AudioCtx =
            window.AudioContext ||
            (window as unknown as { webkitAudioContext: typeof AudioContext })
              .webkitAudioContext;
          const inputCtx = new AudioCtx({ sampleRate: 16000 });
          inputCtxRef.current = inputCtx;
          if (inputCtx.state === 'suspended') {
            void inputCtx.resume();
          }

          const source = inputCtx.createMediaStreamSource(stream);
          const processor = inputCtx.createScriptProcessor(2048, 1, 1);
          processorRef.current = processor;

          processor.onaudioprocess = (e) => {
            if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
            if (micMutedRef.current) {
              micLevelRef.current = 0;
              return;
            }
            const raw = e.inputBuffer.getChannelData(0);
            const pcm16k = downsampleTo16k(raw, inputCtx.sampleRate);
            micLevelRef.current = computeRmsLevel(pcm16k);
            wsRef.current.send(
              JSON.stringify({
                type: 'audio',
                data: float32ToPcm16Base64(pcm16k),
              }),
            );
          };

          source.connect(processor);
          processor.connect(inputCtx.destination);
          startLevelMeter();
        } catch {
          setError('Could not start microphone streaming. Try refreshing the page.');
          teardownLiveCall(true);
        }
        return;
      }

      if (msg.type === 'audio' && msg.data) {
        playerRef.current?.enqueue(msg.data);
        setLiveState('speaking');
        return;
      }

      if (msg.type === 'inputTranscript' && msg.text) {
        if (liveAiMsgIdRef.current) {
          liveAiBufRef.current = '';
          liveAiMsgIdRef.current = null;
        }
        appendOrUpdateLiveMessage(
          'user',
          msg.text,
          liveUserMsgIdRef,
          liveUserBufRef,
          setLiveUserCaption,
        );
        return;
      }

      if (msg.type === 'outputTranscript' && msg.text) {
        if (liveUserMsgIdRef.current) {
          liveUserBufRef.current = '';
          liveUserMsgIdRef.current = null;
        }
        appendOrUpdateLiveMessage(
          'assistant',
          msg.text,
          liveAiMsgIdRef,
          liveAiBufRef,
          setLiveAiCaption,
        );
        return;
      }

      if (msg.type === 'interrupted') {
        playerRef.current?.stopAll();
        liveAiBufRef.current = '';
        liveAiMsgIdRef.current = null;
        setLiveAiCaption('');
        setLiveState('listening');
        return;
      }

      if (msg.type === 'turnComplete') {
        liveUserBufRef.current = '';
        liveUserMsgIdRef.current = null;
        liveAiBufRef.current = '';
        liveAiMsgIdRef.current = null;
        return;
      }

      if (msg.type === 'error') {
        setError(msg.message || 'Live voice session ended unexpectedly.');
        teardownLiveCall(false);
        return;
      }

      if (msg.type === 'closed') {
        teardownLiveCall(false);
      }
    };

    ws.onerror = () => {
      setError('Could not connect to live voice right now. You can still use voice dictation or fast chat.');
      teardownLiveCall(false);
    };

    ws.onclose = () => {
      if (wsRef.current === ws) {
        teardownLiveCall(false);
      }
    };
  }

  function handleInterruptLive() {
    playerRef.current?.stopAll();
    setLiveState('listening');
  }

  function toggleDictation() {
    if (dictating) {
      stopDictation();
      return;
    }

    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setError('Quick voice dictation is not supported in this browser. Try Talk Live instead.');
      return;
    }

    stopPlayback();
    setError('');
    const recognition = new Ctor();
    recognition.lang = mapLanguageToSpeechTag(language);
    recognition.interimResults = true;
    recognition.continuous = false;

    let finalText = '';
    recognition.onresult = (event) => {
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const res = event.results[i];
        const part = res[0]?.transcript || '';
        if (res.isFinal) {
          finalText += part + ' ';
        } else {
          interim += part;
        }
      }
      setInput((finalText + interim).trim());
    };

    recognition.onerror = () => {
      setDictating(false);
      recognitionRef.current = null;
    };

    recognition.onend = () => {
      setDictating(false);
      recognitionRef.current = null;
      const spoken = finalText.trim();
      if (spoken) {
        void sendMessage(spoken, true);
      }
    };

    recognitionRef.current = recognition;
    setDictating(true);
    try {
      recognition.start();
    } catch {
      setDictating(false);
      recognitionRef.current = null;
    }
  }

  async function sendMessage(rawText?: string, forceSpoken = false, replaceLastAssistant = false) {
    const text = (rawText ?? input).trim();
    if (!text) return;

    // Clear search when sending so user sees the conversation immediately
    if (searchQuery) setSearchQuery('');
    isNearBottomRef.current = true;

    const activeMode = MODE_OPTIONS.find((m) => m.id === tutorMode) ?? MODE_OPTIONS[0];
    const outgoingText = activeMode.prefix ? `${activeMode.prefix}${text}` : text;

    // If a live voice call is active, send typed text directly into the live conversation
    if (liveState !== 'idle' && wsRef.current?.readyState === WebSocket.OPEN) {
      const userMessage: ChatMessage = {
        id: makeId(),
        role: 'user',
        text,
        createdAt: Date.now(),
      };
      setMessages((prev) => [...prev, userMessage]);
      setLiveUserCaption(text);
      setInput('');
      wsRef.current.send(JSON.stringify({ type: 'text', text: outgoingText }));
      requestAnimationFrame(() => scrollToBottom('smooth'));
      return;
    }

    if (streaming) return;
    stopPlayback();

    const baseMessages = replaceLastAssistant
      ? messages.slice(0, messages.length - 1)
      : [...messages, { id: makeId(), role: 'user' as const, text, createdAt: Date.now() }];

    const assistantId = makeId();
    const historyForApi = baseMessages.map((m, idx) => ({
      role: m.role,
      text: idx === baseMessages.length - 1 && m.role === 'user' ? outgoingText : m.text,
    }));

    setInput('');
    setError('');
    setStreaming(true);
    setMessages([
      ...baseMessages,
      { id: assistantId, role: 'assistant', text: '', createdAt: Date.now() },
    ]);
    requestAnimationFrame(() => scrollToBottom('smooth'));

    const controller = new AbortController();
    abortRef.current = controller;
    const shouldSpeak = forceSpoken || autoSpeak;

    try {
      const response = await fetch('/api/tutor/chat', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'fetch',
        },
        signal: controller.signal,
        body: JSON.stringify({
          messages: historyForApi,
          notes: useNotes && notesContext.trim() ? notesContext.trim() : '',
          quality,
          language,
          spoken: shouldSpeak,
        }),
      });

      if (!response.ok || !response.body) {
        const data = (await response.json().catch(() => ({}))) as { error?: string };
        setMessages(baseMessages);
        setError(data.error || 'Could not reach the study tutor right now.');
        return;
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let reply = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed.startsWith('data:')) continue;
          const jsonStr = trimmed.slice(5).trim();
          if (!jsonStr) continue;
          try {
            const event = JSON.parse(jsonStr) as { text?: string; error?: string };
            if (event.error) {
              setError(event.error);
              break;
            }
            if (event.text) {
              reply += event.text;
              setMessages((prev) =>
                prev.map((m) => (m.id === assistantId ? { ...m, text: reply } : m)),
              );
            }
          } catch {
            // Skip malformed SSE chunk
          }
        }
      }

      if (shouldSpeak && reply.trim() && !controller.signal.aborted) {
        void speakMessage(assistantId, reply);
      }
    } catch (err) {
      if (!controller.signal.aborted) {
        setError(
          err instanceof Error && err.message
            ? err.message
            : 'Could not reach the study tutor right now.',
        );
      }
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
      setStreaming(false);
    }
  }

  function handleRegenerate() {
    if (streaming || messages.length < 2) return;
    const last = messages[messages.length - 1];
    const prevUser = [...messages].reverse().find((m) => m.role === 'user');
    if (last?.role !== 'assistant' || !prevUser) return;
    void sendMessage(prevUser.text, false, true);
  }

  function handleStop() {
    abortRef.current?.abort();
    setStreaming(false);
  }

  const hasNotes = notesContext.trim().length >= 20;
  const inLiveCall = liveState !== 'idle';
  const ringScale = 1 + audioLevel * 0.34;
  const lastMessage = messages[messages.length - 1];
  const waveBars = [0.45, 0.85, 1.0, 0.72, 0.95, 0.6, 0.4];

  return (
    <section
      aria-label="AI Study Tutor"
      className="premium-card mx-auto flex h-[calc(100dvh-10.75rem)] min-h-[30rem] max-h-[58rem] max-w-4xl flex-col overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--card)]"
    >
      {/* Top Studio Header */}
      <div className="shrink-0 border-b border-[var(--line)] bg-[var(--card)] px-4 py-3.5 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--acc)] text-[var(--on)] shadow-sm">
              <GraduationCap className="h-5 w-5" />
              <span
                className={`absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-[var(--card)] ${
                  inLiveCall
                    ? 'animate-pulse bg-[var(--good)]'
                    : streaming
                      ? 'animate-pulse bg-[var(--gold)]'
                      : 'bg-[var(--good)]'
                }`}
              />
            </div>
            <div>
              <h1 className="font-display text-xl font-bold leading-tight text-[var(--ink)] sm:text-2xl">
                AI Study Tutor
              </h1>
              <p className="text-[11px] font-medium text-[var(--ink-muted)] sm:text-xs">
                {inLiveCall
                  ? `${voice} live · ${formatCallDuration(callSeconds)}`
                  : `${voice} voice · ${MODE_OPTIONS.find((m) => m.id === tutorMode)?.hint}`}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={startLiveCall}
              className={`inline-flex h-9 items-center justify-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold transition sm:text-sm ${
                inLiveCall
                  ? 'border border-[var(--no-border)] bg-[var(--no)] text-[var(--no-ink)] hover:opacity-90'
                  : 'bg-[var(--acc)] text-[var(--on)] shadow-sm hover:bg-[var(--acc-hover)]'
              }`}
            >
              {inLiveCall ? (
                <>
                  <PhoneOff className="h-4 w-4" aria-hidden="true" />
                  End Call
                </>
              ) : (
                <>
                  <Phone className="h-4 w-4" aria-hidden="true" />
                  Talk Live
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => setShowPinsDrawer((prev) => !prev)}
              aria-pressed={showPinsDrawer}
              title="Saved pinned explanations"
              className={`inline-flex h-9 items-center gap-1.5 rounded-xl border px-2.5 text-xs font-semibold transition ${
                showPinsDrawer
                  ? 'border-[var(--gold)] bg-[var(--gold-soft)] text-[var(--gold)]'
                  : 'border-[var(--line)] bg-[var(--card-subtle)] text-[var(--ink)] hover:border-[var(--gold)]'
              }`}
            >
              <Bookmark className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Pinned</span>
              {pinnedNotes.length > 0 && (
                <span className="rounded-md bg-[var(--card)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--ink)]">
                  {pinnedNotes.length}
                </span>
              )}
            </button>

            {messages.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setShowSearch((prev) => !prev);
                  if (showSearch) setSearchQuery('');
                }}
                aria-label="Search chat"
                title="Search chat"
                className={`inline-flex h-9 w-9 items-center justify-center rounded-xl border transition ${
                  showSearch
                    ? 'border-[var(--acc)] bg-[var(--card-subtle)] text-[var(--acc)]'
                    : 'border-[var(--line)] bg-[var(--card-subtle)] text-[var(--ink)] hover:border-[var(--acc)]'
                }`}
              >
                <Search className="h-4 w-4" />
              </button>
            )}

            {messages.length > 0 && (
              <DownloadMenu
                label="Export"
                disabled={streaming}
                options={(() => {
                  const transcript = () => formatTutorTranscript(messages);
                  const subtitle = `${messages.length} messages · ${new Date().toLocaleDateString()}`;
                  return [
                    {
                      id: 'pdf',
                      label: 'Chat Notes (PDF)',
                      ext: '.pdf',
                      onSelect: () =>
                        downloadPdf('ai-tutor-notes.pdf', 'AI Study Tutor Notes', subtitle, transcript()),
                    },
                    {
                      id: 'png',
                      label: 'Photo (PNG)',
                      ext: '.png',
                      onSelect: () =>
                        downloadDocumentAsImage('ai-tutor-notes.png', 'AI Study Tutor Notes', subtitle, transcript(), 'png'),
                    },
                    {
                      id: 'jpg',
                      label: 'Photo (JPG)',
                      ext: '.jpg',
                      onSelect: () =>
                        downloadDocumentAsImage('ai-tutor-notes.jpg', 'AI Study Tutor Notes', subtitle, transcript(), 'jpg'),
                    },
                    {
                      id: 'webp',
                      label: 'Photo (WebP)',
                      ext: '.webp',
                      onSelect: () =>
                        downloadDocumentAsImage('ai-tutor-notes.webp', 'AI Study Tutor Notes', subtitle, transcript(), 'webp'),
                    },
                    {
                      id: 'txt',
                      label: 'Plain Text',
                      ext: '.txt',
                      onSelect: () => downloadTextFile('ai-tutor-notes.txt', transcript()),
                    },
                  ];
                })()}
              />
            )}

            {messages.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  abortRef.current?.abort();
                  stopPlayback();
                  setMessages([]);
                  setSearchQuery('');
                  setError('');
                  setStreaming(false);
                }}
                aria-label="Clear chat"
                title="Clear chat"
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--card-subtle)] text-[var(--ink-muted)] transition hover:border-[var(--no-border)] hover:text-[var(--no-ink)]"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>

        {/* Mode, Voice & Notes Strip (horizontally scrollable on small phones) */}
        <div className="no-scrollbar mt-3 flex items-center gap-2 overflow-x-auto pb-0.5">
          <div className="inline-flex shrink-0 rounded-xl border border-[var(--line)] bg-[var(--card-subtle)] p-0.5">
            {MODE_OPTIONS.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => handleModeChange(m.id)}
                title={m.hint}
                className={`whitespace-nowrap rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                  tutorMode === m.id
                    ? 'bg-[var(--card)] text-[var(--acc)] shadow-sm'
                    : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          <select
            aria-label="Tutor voice"
            value={voice}
            onChange={(e) => handleVoiceChange(e.target.value as TutorVoice)}
            className="h-8 shrink-0 rounded-lg border border-[var(--line)] bg-[var(--card-subtle)] px-2.5 text-[11px] font-semibold text-[var(--ink)] focus:border-[var(--acc)] focus:outline-none"
          >
            {VOICE_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => {
              const next = !autoSpeak;
              setAutoSpeak(next);
              if (!next) stopPlayback();
            }}
            aria-pressed={autoSpeak}
            className={`inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border px-2.5 text-[11px] font-semibold transition whitespace-nowrap ${
              autoSpeak
                ? 'border-[var(--gold)] bg-[var(--gold-soft)] text-[var(--gold)]'
                : 'border-[var(--line)] bg-[var(--card)] text-[var(--ink-muted)] hover:text-[var(--ink)]'
            }`}
          >
            {autoSpeak ? (
              <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            Auto-speak
          </button>

          {/* Persistent Tutor Volume Control (0% to 150% with live boost) */}
          <div className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-[var(--line)] bg-[var(--card-subtle)] px-2.5">
            <button
              type="button"
              onClick={handleToggleSpeakerMute}
              aria-label={volume === 0 ? 'Unmute tutor volume' : 'Mute tutor volume'}
              title={volume === 0 ? 'Unmute tutor' : 'Mute tutor'}
              className="flex items-center justify-center text-[var(--ink)] hover:text-[var(--acc)]"
            >
              {volume === 0 ? (
                <VolumeX className="h-3.5 w-3.5 text-[var(--no-ink)]" aria-hidden="true" />
              ) : volume < 0.5 ? (
                <Volume1 className="h-3.5 w-3.5 text-[var(--gold)]" aria-hidden="true" />
              ) : (
                <Volume2 className="h-3.5 w-3.5 text-[var(--acc)]" aria-hidden="true" />
              )}
            </button>
            <input
              type="range"
              min={0}
              max={1.5}
              step={0.05}
              value={volume}
              onChange={(e) => setVolume(Number.parseFloat(e.target.value))}
              aria-label="Tutor speaker volume"
              className="h-1.5 w-20 cursor-pointer accent-[var(--acc)]"
            />
            <span className="font-mono-num w-8 text-right text-[10px] font-bold text-[var(--ink-muted)]">
              {Math.round(volume * 100)}%
            </span>
          </div>

          {hasNotes && (
            <label className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--line)] bg-[var(--card)] px-2.5 text-[11px] font-semibold text-[var(--ink)] whitespace-nowrap">
              <input
                type="checkbox"
                checked={useNotes}
                onChange={(e) => setUseNotes(e.target.checked)}
                className="h-3.5 w-3.5 accent-[var(--acc)]"
              />
              Notes linked
            </label>
          )}
        </div>

        {/* Optional Search Bar */}
        {showSearch && (
          <div className="mt-2.5 flex items-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--card-subtle)] px-3 py-1.5">
            <Search className="h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter messages in this conversation..."
              autoFocus
              className="w-full bg-transparent text-xs text-[var(--ink)] placeholder:text-[var(--ink-muted)] focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="text-[var(--ink-muted)] hover:text-[var(--ink)]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        )}
      </div>

      {/* Live Two-Way Voice Call Bar (compact & pinned above scroll area) */}
      {inLiveCall && (
        <div
          role="region"
          aria-label="Live voice call"
          className="shrink-0 border-b border-[var(--gold)]/45 bg-[var(--gold-soft)] px-4 py-3 sm:px-6"
        >
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative flex h-11 w-11 shrink-0 items-center justify-center">
              <span
                className="absolute inset-0 rounded-full border-2 border-[var(--gold)]/45 transition-transform duration-75"
                style={{ transform: `scale(${ringScale})` }}
                aria-hidden="true"
              />
              <span className="relative flex h-9 w-9 items-center justify-center rounded-full bg-[var(--acc)] text-[var(--on)]">
                {micMuted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
              </span>
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-[var(--gold)]">
                  {liveState === 'connecting'
                    ? 'Connecting...'
                    : liveState === 'speaking'
                      ? `${voice} speaking`
                      : micMuted
                        ? 'Mic muted'
                        : 'Listening'}
                </span>
                <div className="flex h-3 items-center gap-0.5" aria-hidden="true">
                  {waveBars.map((factor, idx) => {
                    const heightPct =
                      liveState === 'connecting' || micMuted
                        ? 22
                        : Math.max(22, Math.min(100, Math.round(audioLevel * 130 * factor + 22)));
                    return (
                      <span
                        key={idx}
                        className="w-0.5 rounded-full bg-[var(--gold)] transition-all duration-75"
                        style={{ height: `${heightPct}%` }}
                      />
                    );
                  })}
                </div>
                <span className="font-mono-num text-[11px] font-semibold text-[var(--ink-muted)]">
                  {formatCallDuration(callSeconds)}
                </span>
              </div>
              <p className="mt-0.5 truncate text-xs text-[var(--ink)]">
                {liveState === 'speaking' && liveAiCaption
                  ? liveAiCaption
                  : liveUserCaption || 'Speak freely — scroll up anytime without losing your place.'}
              </p>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              {liveState === 'speaking' && (
                <button
                  type="button"
                  onClick={handleInterruptLive}
                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--line)] bg-[var(--card)] px-2.5 text-[11px] font-semibold text-[var(--ink)] hover:border-[var(--gold)]"
                >
                  <Square className="h-3 w-3 fill-current" />
                  Stop
                </button>
              )}
              <button
                type="button"
                onClick={() => setMicMuted((prev) => !prev)}
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--line)] bg-[var(--card)] px-2.5 text-[11px] font-semibold text-[var(--ink)] hover:border-[var(--gold)]"
              >
                {micMuted ? <Mic className="h-3 w-3" /> : <MicOff className="h-3 w-3" />}
                {micMuted ? 'Unmute' : 'Mute'}
              </button>
              <button
                type="button"
                onClick={() => teardownLiveCall(true)}
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--no-border)] bg-[var(--no)] px-2.5 text-[11px] font-semibold text-[var(--no-ink)]"
              >
                <PhoneOff className="h-3 w-3" />
                End
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Pinned Notes Drawer (toggleable) */}
      {showPinsDrawer && (
        <div className="shrink-0 border-b border-[var(--line)] bg-[var(--card-subtle)] px-4 py-3 sm:px-6">
          <div className="mb-2 flex items-center justify-between">
            <p className="flex items-center gap-1.5 text-xs font-bold text-[var(--ink)]">
              <BookmarkCheck className="h-4 w-4 text-[var(--gold)]" />
              Pinned Tutor Takeaways ({pinnedNotes.length})
            </p>
            <button
              type="button"
              onClick={() => setShowPinsDrawer(false)}
              className="text-[var(--ink-muted)] hover:text-[var(--ink)]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          {pinnedNotes.length === 0 ? (
            <p className="text-xs text-[var(--ink-muted)]">
              Tap the bookmark icon on any tutor answer to save key explanations here.
            </p>
          ) : (
            <div className="max-h-40 space-y-2 overflow-y-auto overscroll-contain pr-1">
              {pinnedNotes.map((pin) => (
                <div
                  key={pin.id}
                  className="flex items-start justify-between gap-2 rounded-xl border border-[var(--line)] bg-[var(--card)] p-2.5"
                >
                  <p className="line-clamp-3 text-xs leading-relaxed text-[var(--ink)]">
                    {pin.text}
                  </p>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => void copyMessage(`pin-${pin.id}`, pin.text)}
                      aria-label="Copy pinned note"
                      className="rounded-lg p-1 text-[var(--ink-muted)] hover:bg-[var(--card-subtle)] hover:text-[var(--ink)]"
                    >
                      {copiedId === `pin-${pin.id}` ? (
                        <Check className="h-3.5 w-3.5 text-[var(--good)]" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => togglePin(pin)}
                      aria-label="Remove pin"
                      className="rounded-lg p-1 text-[var(--ink-muted)] hover:bg-[var(--no)] hover:text-[var(--no-ink)]"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Independently Scrollable Transcript Area */}
      <div className="relative flex min-h-0 flex-1 flex-col">
        <div
          ref={scrollContainerRef}
          onScroll={handleTranscriptScroll}
          className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-4 py-5 sm:px-6"
          style={{ WebkitOverflowScrolling: 'touch' }}
        >
          {filteredMessages.length === 0 ? (
            searchQuery.trim() ? (
              <div className="py-12 text-center">
                <p className="text-sm font-medium text-[var(--ink-muted)]">
                  No messages match “{searchQuery.trim()}”.
                </p>
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="mt-2 text-xs font-semibold text-[var(--acc)] hover:underline"
                >
                  Clear filter
                </button>
              </div>
            ) : (
              <div className="mx-auto flex max-w-xl flex-col items-center py-6 text-center sm:py-10">
                <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--card-subtle)] text-[var(--acc)] shadow-sm">
                  <Sparkles className="h-7 w-7" />
                </span>
                <h2 className="mt-4 font-display text-2xl font-bold text-[var(--ink)]">
                  Ask anything, out loud or in text.
                </h2>
                <p className="mt-2 text-sm text-[var(--ink-muted)]">
                  {hasNotes
                    ? 'Your Workspace notes are connected. Tap Talk Live for a natural voice chat or pick a quick starter below.'
                    : 'Choose a study style above, ask about any concept or formula, or tap Talk Live for a real-time conversation.'}
                </p>

                <div className="mt-6 grid w-full grid-cols-1 gap-2 sm:grid-cols-2">
                  {QUICK_PROMPTS.map((item) => (
                    <button
                      key={item.label}
                      type="button"
                      onClick={() => void sendMessage(item.text)}
                      className="premium-card-hover flex items-center gap-2.5 rounded-xl border border-[var(--line)] bg-[var(--card-subtle)] px-3.5 py-2.5 text-left text-xs font-semibold text-[var(--ink)]"
                    >
                      <Lightbulb className="h-4 w-4 shrink-0 text-[var(--gold)]" />
                      <span>{item.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            )
          ) : (
            filteredMessages.map((msg, idx) => {
              const isSpeaking = speakingMsgId === msg.id;
              const isLoadingAudio = loadingSpeechId === msg.id;
              const isPinned = pinnedIdSet.has(msg.id);
              const isCopied = copiedId === msg.id;
              const isLatestAssistant =
                !searchQuery.trim() &&
                msg.role === 'assistant' &&
                idx === filteredMessages.length - 1 &&
                lastMessage?.id === msg.id;

              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
                >
                  <div className="mb-1 flex items-center gap-1.5 px-1 text-[10px] font-semibold uppercase tracking-wide text-[var(--ink-muted)]">
                    {msg.role === 'assistant' && (
                      <MessageSquare className="h-3 w-3 text-[var(--acc)]" />
                    )}
                    <span>{msg.role === 'user' ? 'You' : `${voice} · Tutor`}</span>
                    {msg.createdAt && (
                      <span className="font-normal normal-case opacity-75">
                        · {formatTime(msg.createdAt)}
                      </span>
                    )}
                  </div>

                  <div
                    className={`max-w-[88%] rounded-2xl px-4 py-3 text-sm leading-relaxed shadow-sm sm:max-w-[80%] sm:text-[15px] ${
                      msg.role === 'user'
                        ? 'rounded-tr-md bg-[var(--acc)] text-[var(--on)] whitespace-pre-wrap'
                        : 'rounded-tl-md border border-[var(--line)] bg-[var(--card-subtle)] text-[var(--ink)]'
                    }`}
                  >
                    <div className="whitespace-pre-wrap break-words">
                      {msg.text || (streaming && msg.role === 'assistant' ? 'Thinking…' : '')}
                    </div>

                    {msg.role === 'assistant' && msg.text.trim().length > 0 && (
                      <div className="mt-2.5 flex flex-wrap items-center gap-3 border-t border-[var(--line)]/60 pt-2">
                        <button
                          type="button"
                          onClick={() => void speakMessage(msg.id, msg.text)}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--ink-muted)] transition hover:text-[var(--ink)]"
                        >
                          {isSpeaking ? (
                            <>
                              <Square className="h-3 w-3 fill-current text-[var(--gold)]" />
                              Stop
                            </>
                          ) : (
                            <>
                              <Volume2 className="h-3.5 w-3.5 text-[var(--gold)]" />
                              {isLoadingAudio ? 'Loading…' : 'Listen'}
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => void copyMessage(msg.id, msg.text)}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--ink-muted)] transition hover:text-[var(--ink)]"
                        >
                          {isCopied ? (
                            <>
                              <Check className="h-3.5 w-3.5 text-[var(--good)]" />
                              Copied
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" />
                              Copy
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => togglePin(msg)}
                          className={`inline-flex items-center gap-1 text-[11px] font-semibold transition ${
                            isPinned
                              ? 'text-[var(--gold)]'
                              : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
                          }`}
                        >
                          {isPinned ? (
                            <>
                              <BookmarkCheck className="h-3.5 w-3.5" />
                              Pinned
                            </>
                          ) : (
                            <>
                              <Bookmark className="h-3.5 w-3.5" />
                              Pin
                            </>
                          )}
                        </button>

                        {isLatestAssistant && !streaming && (
                          <button
                            type="button"
                            onClick={handleRegenerate}
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--ink-muted)] transition hover:text-[var(--ink)]"
                          >
                            <RefreshCw className="h-3 w-3" />
                            Retry
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Contextual Quick Follow-Ups under latest reply */}
                  {isLatestAssistant && !streaming && msg.text.trim().length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {[
                        { label: 'Simpler please', prompt: 'Explain your last answer even more simply.' },
                        { label: 'Give example', prompt: 'Give me one clear real-life example of that.' },
                        { label: 'Quiz me on this', prompt: 'Ask me 2 quick practice questions on what you just explained.' },
                      ].map((chip) => (
                        <button
                          key={chip.label}
                          type="button"
                          onClick={() => void sendMessage(chip.prompt)}
                          className="rounded-lg border border-[var(--line)] bg-[var(--card)] px-2.5 py-1 text-[11px] font-semibold text-[var(--ink-muted)] transition hover:border-[var(--acc)] hover:text-[var(--ink)]"
                        >
                          {chip.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Floating Jump-to-Latest Pill (appears ONLY when scrolled up) */}
        {showJumpToBottom && (
          <button
            type="button"
            onClick={() => scrollToBottom('smooth')}
            className="absolute bottom-3 left-1/2 z-10 inline-flex -translate-x-1/2 items-center gap-1.5 rounded-full border border-[var(--line)] bg-[var(--card)] px-3.5 py-1.5 text-xs font-semibold text-[var(--ink)] shadow-lg transition hover:border-[var(--acc)]"
          >
            {(streaming || liveState === 'speaking') && (
              <span className="h-2 w-2 animate-pulse rounded-full bg-[var(--acc)]" />
            )}
            <ArrowDown className="h-3.5 w-3.5" />
            Jump to latest
          </button>
        )}
      </div>

      {/* Pinned Error Bar */}
      {error && (
        <div
          role="status"
          className="shrink-0 border-t border-[var(--no-border)] bg-[var(--no)] px-4 py-2 text-xs font-medium text-[var(--no-ink)] sm:px-6"
        >
          {error}
        </div>
      )}

      {/* Pinned Composer */}
      <form
        className="shrink-0 border-t border-[var(--line)] bg-[var(--card)] px-3 py-3 sm:px-5"
        onSubmit={(e) => {
          e.preventDefault();
          void sendMessage();
        }}
      >
        <div className="flex items-end gap-2">
          {!inLiveCall && (
            <button
              type="button"
              onClick={toggleDictation}
              aria-label={dictating ? 'Stop voice dictation' : 'Speak your question'}
              title={dictating ? 'Stop listening' : 'Speak your question'}
              className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border transition ${
                dictating
                  ? 'border-[var(--no-border)] bg-[var(--no)] text-[var(--no-ink)]'
                  : 'border-[var(--line)] bg-[var(--card-subtle)] text-[var(--ink)] hover:border-[var(--gold)]'
              }`}
            >
              {dictating ? (
                <MicOff className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Mic className="h-4 w-4 text-[var(--gold)]" aria-hidden="true" />
              )}
            </button>
          )}

          <textarea
            rows={1}
            value={input}
            disabled={streaming}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void sendMessage();
              }
            }}
            placeholder={
              inLiveCall
                ? 'Type a term, formula, or follow-up during the call…'
                : dictating
                  ? 'Listening… speak clearly'
                  : `Ask ${voice} anything…`
            }
            className="max-h-28 min-h-11 flex-1 resize-none rounded-xl border border-[var(--line)] bg-[var(--card-subtle)] px-3.5 py-2.5 text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)]/75 focus:border-[var(--acc)] focus:bg-[var(--card)] focus:outline-none disabled:opacity-70"
          />

          {streaming && !inLiveCall ? (
            <button
              type="button"
              onClick={handleStop}
              className="inline-flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--card)] px-4 text-xs font-semibold text-[var(--ink)] hover:border-[var(--gold)] sm:text-sm"
            >
              <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
              Stop
            </button>
          ) : (
            <button
              type="submit"
              disabled={!input.trim()}
              className="inline-flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[var(--acc)] px-4 text-xs font-semibold text-[var(--on)] transition hover:bg-[var(--acc-hover)] disabled:opacity-50 sm:text-sm"
            >
              <Send className="h-4 w-4" aria-hidden="true" />
              <span>{inLiveCall ? 'Send' : 'Ask'}</span>
            </button>
          )}
        </div>
      </form>
    </section>
  );
}
