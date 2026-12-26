import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Lightbulb,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Subtitles,
  Target,
  Volume1,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { StudyClassDoc } from '../types';

interface ClassVideoPlayerProps {
  classDoc: StudyClassDoc;
  volume: number;
  onVolumeChange: (next: number) => void;
  onModuleViewed?: (moduleId: string) => void;
}

interface VideoSlide {
  id: string;
  kind: 'intro' | 'module' | 'tips' | 'outro';
  badge: string;
  heading: string;
  narration: string;
  mainText: string;
  bullets: string[];
  calloutLabel?: string;
  calloutText?: string;
  moduleId?: string;
  estimatedSec: number;
}

const SPEED_OPTIONS = [0.75, 1, 1.25, 1.5];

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
  if (lower.includes('odia')) return 'or-IN';
  if (lower.includes('urdu')) return 'ur-IN';
  if (lower.includes('assamese')) return 'as-IN';
  if (lower.includes('nepali')) return 'ne-NP';
  if (lower.includes('sanskrit')) return 'sa-IN';
  if (lower.includes('spanish')) return 'es-ES';
  if (lower.includes('french')) return 'fr-FR';
  if (lower.includes('german')) return 'de-DE';
  if (lower.includes('arabic')) return 'ar-SA';
  if (lower.includes('portuguese')) return 'pt-BR';
  if (lower.includes('japanese')) return 'ja-JP';
  if (lower.includes('korean')) return 'ko-KR';
  if (lower.includes('chinese') || lower.includes('mandarin')) return 'zh-CN';
  if (lower.includes('russian')) return 'ru-RU';
  if (lower.includes('italian')) return 'it-IT';
  return 'en-IN';
}

function buildSlides(doc: StudyClassDoc): VideoSlide[] {
  const slides: VideoSlide[] = [
    {
      id: 'intro',
      kind: 'intro',
      badge: `${doc.exam} · ${doc.language}`,
      heading: doc.title,
      narration: `Welcome to this class on ${doc.title}. ${doc.summary}`,
      mainText: doc.summary,
      bullets: doc.learningGoals.slice(0, 4),
      calloutLabel: 'Level & Format',
      calloutText: `${doc.level} · About ${doc.estimatedMinutes} minutes · Narrated Visual Class`,
      estimatedSec: 12,
    },
  ];

  doc.modules.forEach((mod, idx) => {
    const narrationParts = [
      mod.heading,
      mod.explanation,
      mod.keyPoints.slice(0, 3).join('. '),
      mod.analogy ? `For example: ${mod.analogy}` : '',
      mod.formulaOrTrick ? `Remember this tip: ${mod.formulaOrTrick}` : '',
    ].filter(Boolean);

    slides.push({
      id: `mod-${mod.id}`,
      kind: 'module',
      badge: `Chapter ${idx + 1} of ${doc.modules.length}`,
      heading: mod.heading,
      narration: narrationParts.join('. '),
      mainText: mod.explanation,
      bullets: mod.keyPoints.slice(0, 4),
      calloutLabel: mod.formulaOrTrick ? 'Memory Trick / Rule' : mod.analogy ? 'Real-Life Example' : undefined,
      calloutText: mod.formulaOrTrick || mod.analogy,
      moduleId: mod.id,
      estimatedSec: 18,
    });
  });

  if (doc.examTips.length > 0) {
    slides.push({
      id: 'tips',
      kind: 'tips',
      badge: 'Exam Tips & Traps',
      heading: 'Key Scoring Points to Remember',
      narration: `Here are the top exam tips to remember. ${doc.examTips.join('. ')}`,
      mainText: 'Avoid these common exam mistakes and focus on high-yield scoring points.',
      bullets: doc.examTips.slice(0, 4),
      estimatedSec: 14,
    });
  }

  slides.push({
    id: 'outro',
    kind: 'outro',
    badge: 'Class Complete',
    heading: 'Great Job! Ready to Test Yourself?',
    narration: `Awesome work completing ${doc.title}. Scroll down to answer the quick check questions or turn this lesson into a full quiz.`,
    mainText: 'You just finished every visual slide in this class. Reinforce your memory with the quick check quiz right below!',
    bullets: [
      'Answer the Quick Understanding Check below',
      'Switch to Reading Notes to review line by line',
      'Tap Turn into Quiz or Ask Tutor anytime',
    ],
    estimatedSec: 8,
  });

  return slides;
}

function formatSec(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export function ClassVideoPlayer({
  classDoc,
  volume,
  onVolumeChange,
  onModuleViewed,
}: ClassVideoPlayerProps) {
  const slides = useMemo(() => buildSlides(classDoc), [classDoc]);
  const totalDuration = useMemo(
    () => slides.reduce((sum, s) => sum + s.estimatedSec, 0),
    [slides],
  );

  const [slideIdx, setSlideIdx] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [slideProgress, setSlideProgress] = useState(0); // 0 to 1
  const [speed, setSpeed] = useState(1);
  const [captionsOn, setCaptionsOn] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [audioLoading, setAudioLoading] = useState(false);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);
  const speakAbortRef = useRef<AbortController | null>(null);
  const lastNonZeroVolRef = useRef(volume > 0 ? volume : 1);
  const timerRef = useRef<number | null>(null);
  const isPlayingRef = useRef(false);
  const isPausedRef = useRef(false);
  const usingBrowserSpeechRef = useRef(false);
  const slideElapsedMsRef = useRef(0);
  const lastTickAtRef = useRef(0);
  const activeSlideIdRef = useRef<string | null>(null);
  const speedRef = useRef(speed);
  const volumeRef = useRef(volume);
  const slideDoneRef = useRef(false);

  const currentSlide = slides[slideIdx] ?? slides[0];

  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);

  useEffect(() => {
    isPausedRef.current = isPaused;
  }, [isPaused]);

  useEffect(() => {
    speedRef.current = speed;
    if (audioElRef.current) {
      audioElRef.current.playbackRate = speed;
    }
  }, [speed]);

  useEffect(() => {
    volumeRef.current = volume;
    if (volume > 0) lastNonZeroVolRef.current = volume;
    if (audioElRef.current) {
      audioElRef.current.volume = Math.max(0, Math.min(1, volume));
    }
  }, [volume]);

  const stopNarration = useCallback(() => {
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
    usingBrowserSpeechRef.current = false;
    activeSlideIdRef.current = null;
    slideElapsedMsRef.current = 0;
    setAudioLoading(false);
  }, []);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  // Reset when switching classes
  useEffect(() => {
    stopNarration();
    clearTimer();
    setSlideIdx(0);
    setSlideProgress(0);
    setIsPlaying(false);
    setIsPaused(false);
    return () => {
      stopNarration();
      clearTimer();
    };
  }, [classDoc.id, stopNarration, clearTimer]);

  // Listen to fullscreen changes
  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(document.fullscreenElement === stageRef.current);
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const advanceSlide = useCallback(() => {
    setSlideIdx((prev) => {
      if (prev < slides.length - 1) {
        return prev + 1;
      }
      setIsPlaying(false);
      setIsPaused(false);
      setSlideProgress(1);
      return prev;
    });
  }, [slides.length]);

  const startProgressTimer = useCallback(
    (slide: VideoSlide) => {
      clearTimer();
      lastTickAtRef.current = Date.now();
      timerRef.current = window.setInterval(() => {
        if (!isPlayingRef.current || isPausedRef.current) return;
        const audio = audioElRef.current;
        if (audio && Number.isFinite(audio.duration) && audio.duration > 0) {
          setSlideProgress(Math.min(1, audio.currentTime / audio.duration));
          return;
        }
        const now = Date.now();
        const delta = now - lastTickAtRef.current;
        lastTickAtRef.current = now;
        const targetMs = (slide.estimatedSec * 1000) / speedRef.current;
        slideElapsedMsRef.current += delta;
        const ratio = Math.min(1, slideElapsedMsRef.current / targetMs);
        setSlideProgress(ratio);
        if (ratio >= 1 && !slideDoneRef.current) {
          slideDoneRef.current = true;
          clearTimer();
          advanceSlide();
        }
      }, 120);
    },
    [advanceSlide, clearTimer],
  );

  // Start or resume current slide when playing
  useEffect(() => {
    if (!isPlaying) {
      return;
    }

    const slide = slides[slideIdx];
    if (!slide) return;
    if (slide.moduleId) {
      onModuleViewed?.(slide.moduleId);
    }

    // If resuming the exact same slide that was paused, keep audio & progress!
    if (activeSlideIdRef.current === slide.id && isPausedRef.current) {
      return;
    }

    slideDoneRef.current = false;
    slideElapsedMsRef.current = 0;
    setSlideProgress(0);
    stopNarration();
    clearTimer();
    activeSlideIdRef.current = slide.id;

    startProgressTimer(slide);

    const speakWithBrowser = () => {
      if (!isPlayingRef.current || isPausedRef.current) return;
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
        return;
      }
      const clean = slide.narration.replace(/[*#_`~]+/g, ' ').replace(/\s+/g, ' ').trim();
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(clean);
      utter.lang = mapLanguageToSpeechTag(classDoc.language);
      utter.rate = Math.max(0.7, Math.min(1.5, speedRef.current));
      utter.volume = Math.max(0, Math.min(1, volumeRef.current));
      utter.onend = () => {
        if (isPlayingRef.current && !isPausedRef.current && !slideDoneRef.current) {
          slideDoneRef.current = true;
          setSlideProgress(1);
          clearTimer();
          window.setTimeout(() => {
            if (isPlayingRef.current && !isPausedRef.current) advanceSlide();
          }, 350);
        }
      };
      utter.onerror = () => {
        // Keep progress timer driving slide transition smoothly
      };
      usingBrowserSpeechRef.current = true;
      window.speechSynthesis.speak(utter);
    };

    // Try high-quality AI narration first; seamlessly fall back to browser speech
    const controller = new AbortController();
    speakAbortRef.current = controller;
    const cleanText = slide.narration
      .replace(/[*#_`~]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 950);

    setAudioLoading(true);
    void (async () => {
      try {
        const res = await fetch('/api/tutor/speak', {
          method: 'POST',
          credentials: 'same-origin',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'fetch',
          },
          signal: controller.signal,
          body: JSON.stringify({ text: cleanText, voice: 'Zephyr' }),
        });

        if (controller.signal.aborted || !isPlayingRef.current) return;
        if (!res.ok) {
          setAudioLoading(false);
          speakWithBrowser();
          return;
        }

        const data = (await res.json().catch(() => ({}))) as {
          audioBase64?: string;
          mimeType?: string;
        };
        if (controller.signal.aborted || !isPlayingRef.current) return;
        if (!data.audioBase64) {
          setAudioLoading(false);
          speakWithBrowser();
          return;
        }

        const bin = atob(data.audioBase64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        const url = URL.createObjectURL(new Blob([bytes], { type: data.mimeType || 'audio/wav' }));
        audioUrlRef.current = url;

        const audio = new Audio(url);
        audio.volume = Math.max(0, Math.min(1, volumeRef.current));
        audio.playbackRate = speedRef.current;
        audioElRef.current = audio;

        audio.onended = () => {
          if (isPlayingRef.current && !isPausedRef.current && !slideDoneRef.current) {
            slideDoneRef.current = true;
            setSlideProgress(1);
            clearTimer();
            window.setTimeout(() => {
              if (isPlayingRef.current && !isPausedRef.current) advanceSlide();
            }, 300);
          }
        };
        audio.onerror = () => {
          setAudioLoading(false);
          speakWithBrowser();
        };

        setAudioLoading(false);
        if (!isPausedRef.current) {
          await audio.play();
        }
      } catch {
        if (!controller.signal.aborted && isPlayingRef.current && !isPausedRef.current) {
          setAudioLoading(false);
          speakWithBrowser();
        }
      }
    })();

    return () => {
      // Only tear down narration when switching slide or unmounting (not when simply pausing)
    };
  }, [isPlaying, slideIdx, slides, classDoc.language, advanceSlide, clearTimer, startProgressTimer, stopNarration, onModuleViewed]);

  const pauseClass = useCallback(() => {
    if (!isPlayingRef.current) return;
    setIsPlaying(false);
    setIsPaused(true);
    isPlayingRef.current = false;
    isPausedRef.current = true;
    clearTimer();
    if (audioElRef.current && !audioElRef.current.paused) {
      audioElRef.current.pause();
    }
    if (usingBrowserSpeechRef.current && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.pause();
      } catch {
        // ignore if unsupported
      }
    }
  }, [clearTimer]);

  const resumeOrPlay = useCallback(() => {
    const slide = slides[slideIdx];
    if (!slide) return;

    // Replay from start if at the end of the final slide
    if (!isPlayingRef.current && !isPausedRef.current && slideIdx === slides.length - 1 && slideProgress >= 0.99) {
      stopNarration();
      clearTimer();
      setSlideIdx(0);
      setSlideProgress(0);
      setIsPaused(false);
      isPausedRef.current = false;
      setIsPlaying(true);
      isPlayingRef.current = true;
      return;
    }

    // Resume seamlessly if paused on the current slide
    if (isPausedRef.current && activeSlideIdRef.current === slide.id) {
      setIsPaused(false);
      isPausedRef.current = false;
      setIsPlaying(true);
      isPlayingRef.current = true;
      startProgressTimer(slide);

      if (audioElRef.current) {
        audioElRef.current.playbackRate = speedRef.current;
        audioElRef.current.volume = Math.max(0, Math.min(1, volumeRef.current));
        void audioElRef.current.play().catch(() => {
          // progress timer keeps class advancing smoothly
        });
      } else if (usingBrowserSpeechRef.current && typeof window !== 'undefined' && 'speechSynthesis' in window) {
        try {
          window.speechSynthesis.resume();
        } catch {
          // ignore
        }
      }
      return;
    }

    setIsPaused(false);
    isPausedRef.current = false;
    setIsPlaying(true);
    isPlayingRef.current = true;
  }, [slideIdx, slideProgress, slides, clearTimer, startProgressTimer, stopNarration]);

  const togglePlay = useCallback(() => {
    if (isPlayingRef.current) {
      pauseClass();
    } else {
      resumeOrPlay();
    }
  }, [pauseClass, resumeOrPlay]);

  // Allow pressing Space to pause / resume while focused outside text inputs
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== 'Space') return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (document.activeElement?.tagName === 'BUTTON') return;
      e.preventDefault();
      togglePlay();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [togglePlay]);

  const handleSelectSlide = (idx: number) => {
    const safe = Math.max(0, Math.min(slides.length - 1, idx));
    stopNarration();
    clearTimer();
    setIsPaused(false);
    isPausedRef.current = false;
    setSlideIdx(safe);
    setSlideProgress(0);
  };

  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement === stageRef.current) {
        await document.exitFullscreen();
      } else if (stageRef.current?.requestFullscreen) {
        await stageRef.current.requestFullscreen();
      }
    } catch {
      // Fullscreen may be blocked inside embedded frames
    }
  };

  const elapsedBeforeCurrent = slides
    .slice(0, slideIdx)
    .reduce((sum, s) => sum + s.estimatedSec, 0);
  const currentElapsed = elapsedBeforeCurrent + currentSlide.estimatedSec * slideProgress;
  const overallPct = totalDuration > 0 ? Math.min(100, (currentElapsed / totalDuration) * 100) : 0;

  // Reveal bullets gradually as the slide plays (stay frozen when paused, show all when idle)
  const visibleBulletCount =
    !isPlaying && !isPaused
      ? currentSlide.bullets.length
      : Math.max(1, Math.ceil(slideProgress * (currentSlide.bullets.length + 0.35)));

  return (
    <div
      ref={stageRef}
      className="premium-card overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--card)]"
    >
      {/* 16:9 Animated Visual Lecture Stage — tap/click anywhere to pause or resume */}
      <div
        onClick={(e) => {
          if ((e.target as HTMLElement).closest('button, select, input, a')) return;
          togglePlay();
        }}
        title={isPlaying ? 'Click or press Space to pause class' : 'Click or press Space to play or resume'}
        className="relative flex min-h-[22rem] cursor-pointer flex-col justify-between bg-[var(--bg)] p-5 sm:aspect-[16/9] sm:min-h-[24rem] sm:p-8"
      >
        {/* Subtle decorative blackboard glow */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-20 -top-20 h-64 w-64 rounded-full bg-[var(--acc)]/12 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 -left-16 h-64 w-64 rounded-full bg-[var(--gold)]/12 blur-3xl"
        />

        {/* Top Slide Bar */}
        <div className="relative z-10 flex items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-lg bg-[var(--acc)] px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide text-[var(--on)]">
              {currentSlide.badge}
            </span>
            <span className="text-xs font-semibold text-[var(--ink-muted)]">
              Slide {slideIdx + 1} / {slides.length}
            </span>
          </div>

          <div className="flex items-center gap-2">
            {isPlaying && (
              <div className="flex items-center gap-1 rounded-lg border border-[var(--line)] bg-[var(--card)]/90 px-2.5 py-1">
                <div className="flex h-3 items-end gap-0.5" aria-hidden="true">
                  {[0.5, 1, 0.7, 0.9].map((h, i) => (
                    <span
                      key={i}
                      className="w-0.5 animate-pulse rounded-full bg-[var(--acc)]"
                      style={{
                        height: `${Math.round(h * 100)}%`,
                        animationDelay: `${i * 120}ms`,
                      }}
                    />
                  ))}
                </div>
                <span className="text-[10px] font-bold text-[var(--ink)]">
                  {audioLoading ? 'Loading voice' : 'Teaching live'}
                </span>
              </div>
            )}
            {isPaused && (
              <div className="flex items-center gap-1.5 rounded-lg border border-[var(--gold)]/50 bg-[var(--gold-soft)] px-2.5 py-1 text-[10px] font-bold text-[var(--gold)]">
                <Pause className="h-3 w-3 fill-current" />
                Paused
              </div>
            )}
          </div>
        </div>

        {/* Center Slide Content */}
        <div className="relative z-10 my-auto py-5">
          <div className="max-w-3xl">
            <h2 className="font-display text-2xl font-bold leading-tight text-[var(--ink)] sm:text-4xl">
              {currentSlide.heading}
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-[var(--ink-muted)] sm:text-base">
              {currentSlide.mainText}
            </p>

            {currentSlide.bullets.length > 0 && (
              <div className="mt-5 grid gap-2 sm:grid-cols-2">
                {currentSlide.bullets.map((b, i) => {
                  const shown = i < visibleBulletCount;
                  return (
                    <div
                      key={i}
                      className={`flex items-start gap-2 rounded-xl border border-[var(--line)] bg-[var(--card)]/90 px-3.5 py-2.5 text-xs font-medium text-[var(--ink)] transition-all duration-300 sm:text-sm ${
                        shown ? 'translate-y-0 opacity-100' : 'translate-y-1 opacity-30'
                      }`}
                    >
                      {currentSlide.kind === 'intro' ? (
                        <Target className="mt-0.5 h-4 w-4 shrink-0 text-[var(--acc)]" />
                      ) : currentSlide.kind === 'tips' ? (
                        <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-[var(--gold)]" />
                      ) : (
                        <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-[var(--acc)]" />
                      )}
                      <span>{b}</span>
                    </div>
                  );
                })}
              </div>
            )}

            {currentSlide.calloutText && (
              <div className="mt-4 inline-flex max-w-2xl items-start gap-2 rounded-xl border border-[var(--gold)]/40 bg-[var(--gold-soft)] px-3.5 py-2.5 text-xs leading-relaxed text-[var(--ink)] sm:text-sm">
                <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-[var(--gold)]" />
                <span>
                  <strong className="font-bold text-[var(--gold)]">
                    {currentSlide.calloutLabel}:{' '}
                  </strong>
                  {currentSlide.calloutText}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Live Subtitle / Closed Caption Overlay */}
        <div className="relative z-10 min-h-[2.5rem]">
          {captionsOn && (
            <div className="mx-auto max-w-3xl rounded-xl border border-[var(--line)] bg-[var(--card)]/92 px-3.5 py-2 text-center text-xs font-medium leading-snug text-[var(--ink)] shadow-sm backdrop-blur-sm sm:text-sm">
              {currentSlide.narration}
            </div>
          )}
          {isPaused && (
            <div className="mt-2.5 flex justify-center">
              <button
                type="button"
                onClick={resumeOrPlay}
                className="inline-flex items-center gap-2 rounded-full bg-[var(--acc)] px-5 py-2 text-xs font-bold text-[var(--on)] shadow-lg transition hover:bg-[var(--acc-hover)]"
              >
                <Play className="h-3.5 w-3.5 fill-current" />
                Class Paused — Resume
              </button>
            </div>
          )}
          {!isPlaying && !isPaused && slideIdx === 0 && (
            <button
              type="button"
              onClick={togglePlay}
              aria-label="Play video class"
              className="mx-auto mt-3 flex items-center gap-2 rounded-full bg-[var(--acc)] px-5 py-2 text-xs font-bold text-[var(--on)] shadow-lg transition hover:bg-[var(--acc-hover)] sm:hidden"
            >
              <Play className="h-4 w-4 fill-current" />
              Watch Class
            </button>
          )}
        </div>
      </div>

      {/* Bottom Video Timeline & Controls */}
      <div className="border-t border-[var(--line)] bg-[var(--card)] px-4 py-3 sm:px-5">
        {/* Progress Scrubber */}
        <div className="mb-3 flex items-center gap-2">
          <div className="relative h-2 flex-1 overflow-hidden rounded-full bg-[var(--card-subtle)]">
            <div
              className={`h-full rounded-full transition-all duration-150 ${
                isPaused ? 'bg-[var(--gold)]' : 'bg-[var(--acc)]'
              }`}
              style={{ width: `${overallPct}%` }}
            />
          </div>
          <span className="font-mono-num shrink-0 text-[11px] font-semibold text-[var(--ink-muted)]">
            {isPaused ? 'PAUSED · ' : ''}
            {formatSec(currentElapsed)} / {formatSec(totalDuration)}
          </span>
        </div>

        {/* Transport & Options */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => handleSelectSlide(slideIdx - 1)}
              disabled={slideIdx === 0}
              aria-label="Previous slide"
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--card-subtle)] text-[var(--ink)] transition hover:border-[var(--acc)] disabled:opacity-40"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={togglePlay}
              className={`inline-flex h-9 items-center gap-1.5 rounded-xl px-4 text-xs font-bold transition ${
                isPlaying
                  ? 'border border-[var(--gold)] bg-[var(--gold-soft)] text-[var(--gold)] hover:opacity-90'
                  : 'bg-[var(--acc)] text-[var(--on)] hover:bg-[var(--acc-hover)]'
              }`}
            >
              {isPlaying ? (
                <>
                  <Pause className="h-3.5 w-3.5 fill-current" />
                  Pause Class
                </>
              ) : isPaused ? (
                <>
                  <Play className="h-3.5 w-3.5 fill-current" />
                  Resume Class
                </>
              ) : slideIdx === slides.length - 1 && slideProgress >= 0.99 ? (
                <>
                  <RotateCcw className="h-3.5 w-3.5" />
                  Replay
                </>
              ) : (
                <>
                  <Play className="h-3.5 w-3.5 fill-current" />
                  Play Video
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => handleSelectSlide(slideIdx + 1)}
              disabled={slideIdx === slides.length - 1}
              aria-label="Next slide"
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--card-subtle)] text-[var(--ink)] transition hover:border-[var(--acc)] disabled:opacity-40"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Volume Control */}
            <div className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--card-subtle)] px-2.5">
              <button
                type="button"
                onClick={() =>
                  onVolumeChange(volume > 0 ? 0 : lastNonZeroVolRef.current || 1)
                }
                aria-label="Mute or unmute video class"
                className="text-[var(--ink)] hover:text-[var(--acc)]"
              >
                {volume === 0 ? (
                  <VolumeX className="h-3.5 w-3.5 text-[var(--no-ink)]" />
                ) : volume < 0.5 ? (
                  <Volume1 className="h-3.5 w-3.5 text-[var(--gold)]" />
                ) : (
                  <Volume2 className="h-3.5 w-3.5 text-[var(--acc)]" />
                )}
              </button>
              <input
                type="range"
                min={0}
                max={1.5}
                step={0.05}
                value={volume}
                onChange={(e) => onVolumeChange(Number.parseFloat(e.target.value))}
                aria-label="Video class volume"
                className="h-1.5 w-16 cursor-pointer accent-[var(--acc)]"
              />
              <span className="font-mono-num w-8 text-right text-[10px] font-bold text-[var(--ink-muted)]">
                {Math.round(volume * 100)}%
              </span>
            </div>

            {/* Playback Speed */}
            <select
              aria-label="Playback speed"
              value={speed}
              onChange={(e) => setSpeed(Number.parseFloat(e.target.value))}
              className="h-9 rounded-xl border border-[var(--line)] bg-[var(--card-subtle)] px-2.5 text-xs font-bold text-[var(--ink)] focus:border-[var(--acc)] focus:outline-none"
            >
              {SPEED_OPTIONS.map((sp) => (
                <option key={sp} value={sp}>
                  {sp}x
                </option>
              ))}
            </select>

            {/* Closed Captions Toggle */}
            <button
              type="button"
              onClick={() => setCaptionsOn((prev) => !prev)}
              aria-pressed={captionsOn}
              title="Toggle subtitles"
              className={`inline-flex h-9 w-9 items-center justify-center rounded-xl border transition ${
                captionsOn
                  ? 'border-[var(--acc)] bg-[var(--card-subtle)] text-[var(--acc)]'
                  : 'border-[var(--line)] bg-[var(--card)] text-[var(--ink-muted)]'
              }`}
            >
              <Subtitles className="h-4 w-4" />
            </button>

            {/* Fullscreen */}
            <button
              type="button"
              onClick={() => void toggleFullscreen()}
              aria-label={isFullscreen ? 'Exit fullscreen' : 'Fullscreen video class'}
              title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--card-subtle)] text-[var(--ink)] transition hover:border-[var(--acc)]"
            >
              {isFullscreen ? (
                <Minimize2 className="h-4 w-4" />
              ) : (
                <Maximize2 className="h-4 w-4" />
              )}
            </button>
          </div>
        </div>

        {/* Clickable Chapter Strip */}
        <div className="no-scrollbar mt-3 flex gap-1.5 overflow-x-auto pb-0.5">
          {slides.map((s, idx) => {
            const active = idx === slideIdx;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => handleSelectSlide(idx)}
                className={`shrink-0 whitespace-nowrap rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                  active
                    ? 'border-[var(--acc)] bg-[var(--acc)] text-[var(--on)]'
                    : 'border-[var(--line)] bg-[var(--card-subtle)] text-[var(--ink-muted)] hover:border-[var(--acc)] hover:text-[var(--ink)]'
                }`}
              >
                {idx === 0 ? 'Intro' : s.kind === 'tips' ? 'Exam Tips' : s.kind === 'outro' ? 'Wrap-up' : `Ch ${idx}`}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
