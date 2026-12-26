import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  Brain,
  CheckCircle2,
  Clock,
  Flame,
  Lightbulb,
  Loader2,
  MessageSquare,
  RotateCcw,
  Search,
  Sparkles,
  Target,
  Trash2,
  Trophy,
  XCircle,
} from 'lucide-react';
import {
  BUILT_IN_IQ_PUZZLES,
  IQ_PUZZLE_CATEGORIES,
  computeReasoningBand,
} from '../data/iqPuzzles';
import { APP_LANGUAGES } from './SettingsModal';
import { resilientFetch, safeJson } from '../utils/apiClient';
import type {
  AiQualityMode,
  IqPuzzle,
  IqPuzzleCategory,
  IqPuzzleDifficulty,
  MatrixShape,
  VisualMatrixCell,
} from '../types';

type LabMode = 'practice' | 'sprint' | 'ai' | 'theory';

interface IqProgressState {
  solvedIds: string[];
  correctIds: string[];
  streak: number;
  bestStreak: number;
  totalPoints: number;
  bestSprintPct: number;
  categoryStats: Record<string, { attempted: number; correct: number }>;
  customPuzzles: IqPuzzle[];
}

const PROGRESS_STORAGE_KEY = 'notes-to-quiz-iq-progress';

const DEFAULT_PROGRESS: IqProgressState = {
  solvedIds: [],
  correctIds: [],
  streak: 0,
  bestStreak: 0,
  totalPoints: 0,
  bestSprintPct: 0,
  categoryStats: {},
  customPuzzles: [],
};

const DIFFICULTIES: IqPuzzleDifficulty[] = ['Warmup', 'Sharp', 'Genius', 'Olympiad'];

const DIFFICULTY_WEIGHT: Record<IqPuzzleDifficulty, number> = {
  Warmup: 0.4,
  Sharp: 0.65,
  Genius: 0.85,
  Olympiad: 1,
};

const EXAM_TARGETS = [
  'UPSC CSAT',
  'SSC CGL / CHSL',
  'CAT / MBA',
  'GATE Aptitude',
  'JEE Main / NEET',
  'CUET PG / UG',
  'IBPS / SBI PO',
  'CLAT / Law',
  'General IQ & Olympiad',
];

const LETTERS = ['A', 'B', 'C', 'D'];

function loadProgress(): IqProgressState {
  try {
    const raw = localStorage.getItem(PROGRESS_STORAGE_KEY);
    if (!raw) return DEFAULT_PROGRESS;
    const parsed = JSON.parse(raw) as Partial<IqProgressState>;
    return {
      solvedIds: Array.isArray(parsed.solvedIds) ? parsed.solvedIds : [],
      correctIds: Array.isArray(parsed.correctIds) ? parsed.correctIds : [],
      streak: typeof parsed.streak === 'number' ? parsed.streak : 0,
      bestStreak: typeof parsed.bestStreak === 'number' ? parsed.bestStreak : 0,
      totalPoints: typeof parsed.totalPoints === 'number' ? parsed.totalPoints : 0,
      bestSprintPct: typeof parsed.bestSprintPct === 'number' ? parsed.bestSprintPct : 0,
      categoryStats:
        parsed.categoryStats && typeof parsed.categoryStats === 'object'
          ? parsed.categoryStats
          : {},
      customPuzzles: Array.isArray(parsed.customPuzzles) ? parsed.customPuzzles.slice(0, 40) : [],
    };
  } catch {
    return DEFAULT_PROGRESS;
  }
}

function saveProgress(next: IqProgressState): void {
  try {
    localStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

function formatTimer(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function renderMatrixGlyph(shape: MatrixShape, filled?: boolean, rotation = 0) {
  const strokeColor = 'var(--ink)';
  const fillColor = filled ? 'var(--acc)' : 'none';
  const strokeWidth = filled ? 1.5 : 2.1;

  if (shape === 'circle') {
    return <circle cx="12" cy="12" r="7.2" fill={fillColor} stroke={filled ? 'var(--acc)' : strokeColor} strokeWidth={strokeWidth} />;
  }
  if (shape === 'square') {
    return <rect x="5" y="5" width="14" height="14" rx="1.5" fill={fillColor} stroke={filled ? 'var(--acc)' : strokeColor} strokeWidth={strokeWidth} />;
  }
  if (shape === 'triangle') {
    return <polygon points="12,4 20,19 4,19" fill={fillColor} stroke={filled ? 'var(--acc)' : strokeColor} strokeWidth={strokeWidth} strokeLinejoin="round" />;
  }
  if (shape === 'diamond') {
    return <polygon points="12,3.5 20.5,12 12,20.5 3.5,12" fill={fillColor} stroke={filled ? 'var(--acc)' : strokeColor} strokeWidth={strokeWidth} strokeLinejoin="round" />;
  }
  if (shape === 'cross') {
    return (
      <path
        d="M9.5 4h5v5.5H20v5h-5.5V20h-5v-5.5H4v-5h5.5V4z"
        fill={fillColor}
        stroke={filled ? 'var(--acc)' : strokeColor}
        strokeWidth={1.6}
        strokeLinejoin="round"
      />
    );
  }
  return (
    <g transform={`rotate(${rotation} 12 12)`}>
      <line x1="12" y1="20" x2="12" y2="5.5" stroke="var(--acc)" strokeWidth="2.8" strokeLinecap="round" />
      <polyline points="6.5,11 12,5 17.5,11" fill="none" stroke="var(--acc)" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
    </g>
  );
}

function MatrixCellView({ cell }: { cell: VisualMatrixCell }) {
  if (cell.missing) {
    return (
      <div className="flex aspect-square items-center justify-center rounded-xl border-2 border-dashed border-[var(--gold)] bg-[var(--gold-soft)]">
        <span className="text-2xl font-bold text-[var(--gold)]">?</span>
      </div>
    );
  }

  const indices = Array.from({ length: cell.count }, (_, i) => i);
  const gridCols = cell.count === 1 ? 'grid-cols-1' : 'grid-cols-2';
  const sizeClass = cell.count === 1 ? 'h-10 w-10 sm:h-11 sm:w-11' : 'h-6 w-6 sm:h-7 sm:w-7';

  return (
    <div className="flex aspect-square items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--card)] p-2">
      <div className={`grid ${gridCols} place-items-center gap-1`}>
        {indices.map((i) => (
          <svg
            key={i}
            viewBox="0 0 24 24"
            className={sizeClass}
            aria-hidden="true"
          >
            {renderMatrixGlyph(cell.shape, cell.filled, cell.rotation)}
          </svg>
        ))}
      </div>
    </div>
  );
}

function PuzzleVisualPanel({ puzzle }: { puzzle: IqPuzzle }) {
  if (!puzzle.visual) return null;

  if (puzzle.visual.kind === 'sequence' && puzzle.visual.items?.length) {
    return (
      <div className="mt-4 rounded-xl border border-[var(--line)] bg-[var(--card-subtle)] p-4">
        <div className="flex flex-wrap items-center justify-center gap-2 sm:gap-2.5">
          {puzzle.visual.items.map((item, idx) => {
            const isMissing = item === '?';
            return (
              <div key={`${item}-${idx}`} className="flex items-center gap-2">
                <div
                  className={`flex min-h-12 min-w-12 items-center justify-center rounded-xl border px-3 text-lg font-bold tabular-nums sm:min-h-14 sm:min-w-14 sm:text-xl ${
                    isMissing
                      ? 'border-2 border-dashed border-[var(--gold)] bg-[var(--gold-soft)] text-[var(--gold)]'
                      : 'border-[var(--line)] bg-[var(--card)] text-[var(--ink)]'
                  }`}
                >
                  {item}
                </div>
                {idx < puzzle.visual!.items!.length - 1 && (
                  <span className="text-sm font-semibold text-[var(--ink-muted)]" aria-hidden="true">
                    →
                  </span>
                )}
              </div>
            );
          })}
        </div>
        {puzzle.visual.caption && (
          <p className="mt-3 text-center text-xs text-[var(--ink-muted)]">{puzzle.visual.caption}</p>
        )}
      </div>
    );
  }

  if (puzzle.visual.kind === 'matrix' && puzzle.visual.cells?.length === 9) {
    return (
      <div className="mt-4 rounded-xl border border-[var(--line)] bg-[var(--card-subtle)] p-4">
        <div className="mx-auto grid max-w-[300px] grid-cols-3 gap-2 sm:gap-2.5">
          {puzzle.visual.cells.map((cell, idx) => (
            <MatrixCellView key={idx} cell={cell} />
          ))}
        </div>
        {puzzle.visual.caption && (
          <p className="mt-3 text-center text-xs text-[var(--ink-muted)]">{puzzle.visual.caption}</p>
        )}
      </div>
    );
  }

  return null;
}

function TheoryBreakdown({
  puzzle,
  isCorrect,
  onAskTutor,
  onSendToQuiz,
}: {
  puzzle: IqPuzzle;
  isCorrect: boolean;
  onAskTutor: (content: string) => void;
  onSendToQuiz: (content: string) => void;
}) {
  const studyPacket = [
    `Puzzle: ${puzzle.title} (${puzzle.category})`,
    `Question: ${puzzle.prompt}`,
    `Correct Answer: ${puzzle.options[puzzle.answer]}`,
    `Core Theory — ${puzzle.theoryName}: ${puzzle.theorySummary}`,
    `Steps:\n${puzzle.steps.map((s, i) => `${i + 1}. ${s}`).join('\n')}`,
    `Exam Shortcut: ${puzzle.shortcut}`,
    `Common Exam Trap: ${puzzle.examTrap}`,
  ].join('\n\n');

  return (
    <div className="mt-5 space-y-4 rounded-xl border border-[var(--line)] bg-[var(--card-subtle)] p-4 sm:p-5">
      <div
        className={`flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-sm font-semibold ${
          isCorrect
            ? 'border-[var(--ok-border)] bg-[var(--ok)] text-[var(--ok-ink)]'
            : 'border-[var(--no-border)] bg-[var(--no)] text-[var(--no-ink)]'
        }`}
      >
        {isCorrect ? (
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
        ) : (
          <XCircle className="mt-0.5 h-4 w-4 shrink-0" />
        )}
        <span>
          {isCorrect
            ? `Spot on! Answer: ${LETTERS[puzzle.answer]}. ${puzzle.options[puzzle.answer]}`
            : `Correct answer: ${LETTERS[puzzle.answer]}. ${puzzle.options[puzzle.answer]}`}
        </span>
      </div>

      <div>
        <p className="text-xs font-semibold text-[var(--gold)]">Core Theory Unlocked</p>
        <h4 className="mt-0.5 text-base font-bold text-[var(--ink)]">{puzzle.theoryName}</h4>
        <p className="mt-1.5 text-sm leading-relaxed text-[var(--ink)]">{puzzle.theorySummary}</p>
      </div>

      <div>
        <p className="text-xs font-semibold text-[var(--ink-muted)]">Step-by-Step Solution</p>
        <ol className="mt-2 space-y-1.5 text-sm leading-relaxed text-[var(--ink)]">
          {puzzle.steps.map((step, i) => (
            <li key={i} className="flex gap-2.5">
              <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-[var(--card)] text-[11px] font-bold text-[var(--acc)] tabular-nums">
                {i + 1}
              </span>
              <span>{step}</span>
            </li>
          ))}
        </ol>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-xl border border-[var(--line)] bg-[var(--card)] p-3">
          <p className="text-xs font-semibold text-[var(--ok-ink)]">Exam Shortcut</p>
          <p className="mt-1 text-xs leading-relaxed text-[var(--ink)]">{puzzle.shortcut}</p>
        </div>
        <div className="rounded-xl border border-[var(--line)] bg-[var(--card)] p-3">
          <p className="text-xs font-semibold text-[var(--no-ink)]">Watch Out For This Trap</p>
          <p className="mt-1 text-xs leading-relaxed text-[var(--ink)]">{puzzle.examTrap}</p>
        </div>
      </div>

      <div className="flex flex-wrap gap-2 border-t border-[var(--line)] pt-3">
        <button
          type="button"
          onClick={() => onAskTutor(studyPacket)}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[var(--line)] bg-[var(--card)] px-3 py-1.5 text-xs font-semibold text-[var(--ink)] transition-colors hover:border-[var(--acc)]"
        >
          <MessageSquare className="h-3.5 w-3.5 text-[var(--acc)]" />
          Ask Tutor to Go Deeper
        </button>
        <button
          type="button"
          onClick={() => onSendToQuiz(studyPacket)}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[var(--line)] bg-[var(--card)] px-3 py-1.5 text-xs font-semibold text-[var(--ink)] transition-colors hover:border-[var(--gold)]"
        >
          <Sparkles className="h-3.5 w-3.5 text-[var(--gold)]" />
          Turn Theory into Quiz
        </button>
      </div>
    </div>
  );
}

interface IqPuzzlesLabProps {
  quality: AiQualityMode;
  defaultLanguage: string;
  onUseForQuiz: (content: string) => void;
  onAskTutor: (content: string) => void;
}

export function IqPuzzlesLab({
  quality,
  defaultLanguage,
  onUseForQuiz,
  onAskTutor,
}: IqPuzzlesLabProps) {
  const [mode, setMode] = useState<LabMode>('practice');
  const [progress, setProgress] = useState<IqProgressState>(loadProgress);

  // Practice Arena filters & active puzzle
  const [selectedCategory, setSelectedCategory] = useState<'All' | IqPuzzleCategory>('All');
  const [selectedDifficulty, setSelectedDifficulty] = useState<'All' | IqPuzzleDifficulty>('All');
  const [activePuzzleId, setActivePuzzleId] = useState<string>(BUILT_IN_IQ_PUZZLES[0].id);
  const [pickedOption, setPickedOption] = useState<number | null>(null);
  const [showHint, setShowHint] = useState(false);

  // Timed IQ Sprint state
  const [sprintLength, setSprintLength] = useState<5 | 8 | 10>(8);
  const [sprintActive, setSprintActive] = useState(false);
  const [sprintFinished, setSprintFinished] = useState(false);
  const [sprintPuzzles, setSprintPuzzles] = useState<IqPuzzle[]>([]);
  const [sprintIndex, setSprintIndex] = useState(0);
  const [sprintAnswers, setSprintAnswers] = useState<Record<number, number>>({});
  const [sprintTimeLeft, setSprintTimeLeft] = useState(0);
  const [sprintHintsUsed, setSprintHintsUsed] = useState(0);

  // AI Puzzle Lab state
  const [aiCategory, setAiCategory] = useState<IqPuzzleCategory>('Logic & Deduction');
  const [aiDifficulty, setAiDifficulty] = useState<IqPuzzleDifficulty>('Sharp');
  const [aiExam, setAiExam] = useState<string>(EXAM_TARGETS[0]);
  const [aiLanguage, setAiLanguage] = useState<string>(defaultLanguage || 'English');
  const [aiTopic, setAiTopic] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState('');

  // Theory Library search
  const [theoryQuery, setTheoryQuery] = useState('');

  useEffect(() => {
    saveProgress(progress);
  }, [progress]);

  // Countdown timer for active sprint
  useEffect(() => {
    if (!sprintActive || sprintFinished) return;
    const id = window.setInterval(() => {
      setSprintTimeLeft((prev) => {
        if (prev <= 1) {
          setSprintActive(false);
          setSprintFinished(true);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [sprintActive, sprintFinished]);

  const allPuzzles = useMemo(
    () => [...progress.customPuzzles, ...BUILT_IN_IQ_PUZZLES],
    [progress.customPuzzles],
  );

  const filteredPuzzles = useMemo(() => {
    return allPuzzles.filter((p) => {
      if (selectedCategory !== 'All' && p.category !== selectedCategory) return false;
      if (selectedDifficulty !== 'All' && p.difficulty !== selectedDifficulty) return false;
      return true;
    });
  }, [allPuzzles, selectedCategory, selectedDifficulty]);

  const activePuzzle = useMemo(() => {
    return (
      filteredPuzzles.find((p) => p.id === activePuzzleId) ||
      filteredPuzzles[0] ||
      allPuzzles[0]
    );
  }, [filteredPuzzles, activePuzzleId, allPuzzles]);

  const theoryDeck = useMemo(() => {
    const q = theoryQuery.trim().toLowerCase();
    if (!q) return allPuzzles;
    return allPuzzles.filter((p) =>
      `${p.title} ${p.category} ${p.theoryName} ${p.theorySummary} ${p.shortcut} ${p.exams.join(' ')}`
        .toLowerCase()
        .includes(q),
    );
  }, [allPuzzles, theoryQuery]);

  function recordAttempt(puzzle: IqPuzzle, chosenIndex: number) {
    const isRight = chosenIndex === puzzle.answer;
    setProgress((prev) => {
      const alreadySolved = prev.solvedIds.includes(puzzle.id);
      const alreadyCorrect = prev.correctIds.includes(puzzle.id);
      const solvedIds = alreadySolved ? prev.solvedIds : [...prev.solvedIds, puzzle.id];
      const correctIds =
        isRight && !alreadyCorrect ? [...prev.correctIds, puzzle.id] : prev.correctIds;
      const nextStreak = isRight ? prev.streak + 1 : 0;
      const bestStreak = Math.max(prev.bestStreak, nextStreak);
      const addPoints = isRight && !alreadyCorrect ? puzzle.points : 0;
      const prevCat = prev.categoryStats[puzzle.category] ?? { attempted: 0, correct: 0 };
      const categoryStats = alreadySolved
        ? prev.categoryStats
        : {
            ...prev.categoryStats,
            [puzzle.category]: {
              attempted: prevCat.attempted + 1,
              correct: prevCat.correct + (isRight ? 1 : 0),
            },
          };
      return {
        ...prev,
        solvedIds,
        correctIds,
        streak: nextStreak,
        bestStreak,
        totalPoints: prev.totalPoints + addPoints,
        categoryStats,
      };
    });
  }

  function selectPracticePuzzle(id: string) {
    setActivePuzzleId(id);
    setPickedOption(null);
    setShowHint(false);
  }

  function handleNextPracticePuzzle() {
    if (filteredPuzzles.length <= 1) return;
    const idx = filteredPuzzles.findIndex((p) => p.id === activePuzzle.id);
    const next = filteredPuzzles[(idx + 1) % filteredPuzzles.length];
    selectPracticePuzzle(next.id);
  }

  function startSprint() {
    const pool = [...allPuzzles];
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    const chosen = pool.slice(0, Math.min(sprintLength, pool.length));
    const totalSec = chosen.reduce((sum, p) => sum + p.estimatedSec, 0);
    setSprintPuzzles(chosen);
    setSprintIndex(0);
    setSprintAnswers({});
    setSprintHintsUsed(0);
    setSprintTimeLeft(totalSec);
    setSprintFinished(false);
    setSprintActive(true);
    setShowHint(false);
  }

  function finishSprint(finalAnswers: Record<number, number>) {
    setSprintActive(false);
    setSprintFinished(true);
    let correctCount = 0;
    sprintPuzzles.forEach((p, i) => {
      if (finalAnswers[i] === p.answer) {
        correctCount += 1;
      }
      if (typeof finalAnswers[i] === 'number') {
        recordAttempt(p, finalAnswers[i]);
      }
    });
    const pct = sprintPuzzles.length > 0 ? Math.round((correctCount / sprintPuzzles.length) * 100) : 0;
    setProgress((prev) => ({
      ...prev,
      bestSprintPct: Math.max(prev.bestSprintPct, pct),
    }));
  }

  async function handleGenerateAiPuzzle() {
    setAiLoading(true);
    setAiError('');
    try {
      const res = await resilientFetch('/api/puzzles/generate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'fetch',
        },
        body: JSON.stringify({
          category: aiCategory,
          difficulty: aiDifficulty,
          exam: aiExam,
          topic: aiTopic.trim(),
          language: aiLanguage,
          quality,
        }),
      });
      const data = await safeJson<{ puzzle?: IqPuzzle; error?: string }>(res);
      if (!res.ok || !data.puzzle) {
        setAiError(data.error || 'Could not generate a puzzle right now. Please try again.');
        return;
      }
      const created = data.puzzle;
      setProgress((prev) => ({
        ...prev,
        customPuzzles: [created, ...prev.customPuzzles].slice(0, 40),
      }));
      setSelectedCategory('All');
      setSelectedDifficulty('All');
      setActivePuzzleId(created.id);
      setPickedOption(null);
      setShowHint(false);
      setMode('practice');
    } catch {
      setAiError('Could not reach the server. Please check your connection and retry.');
    } finally {
      setAiLoading(false);
    }
  }

  function handleDeleteCustomPuzzle(id: string) {
    setProgress((prev) => ({
      ...prev,
      customPuzzles: prev.customPuzzles.filter((p) => p.id !== id),
    }));
    if (activePuzzleId === id) {
      setActivePuzzleId(BUILT_IN_IQ_PUZZLES[0].id);
      setPickedOption(null);
      setShowHint(false);
    }
  }

  // Sprint results calculation
  const sprintSummary = useMemo(() => {
    if (!sprintFinished || sprintPuzzles.length === 0) return null;
    let correct = 0;
    let diffWeightSum = 0;
    const byCat: Record<string, { right: number; total: number }> = {};
    sprintPuzzles.forEach((p, idx) => {
      const isRight = sprintAnswers[idx] === p.answer;
      if (isRight) correct += 1;
      diffWeightSum += DIFFICULTY_WEIGHT[p.difficulty];
      const entry = byCat[p.category] ?? { right: 0, total: 0 };
      entry.total += 1;
      if (isRight) entry.right += 1;
      byCat[p.category] = entry;
    });
    const accuracy = Math.round((correct / sprintPuzzles.length) * 100);
    const band = computeReasoningBand(accuracy, diffWeightSum / sprintPuzzles.length);
    return { correct, total: sprintPuzzles.length, accuracy, band, byCat };
  }, [sprintFinished, sprintPuzzles, sprintAnswers]);

  const currentSprintPuzzle = sprintPuzzles[sprintIndex];

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      {/* Header */}
      <section className="flex flex-col justify-between gap-4 border-b border-[var(--line)] pb-5 sm:flex-row sm:items-end">
        <div>
          <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--gold)]">
            <Brain className="h-3.5 w-3.5" aria-hidden="true" />
            Reasoning &amp; Concept Lab
          </p>
          <h1 className="mt-1 font-display text-3xl font-bold tracking-tight text-[var(--ink)]">
            IQ Puzzles &amp; Theory Arena
          </h1>
          <p className="mt-1 text-sm text-[var(--ink-muted)]">
            Sharpen spatial logic, probability, and pattern speed — every puzzle unlocks the underlying exam theory.
          </p>
        </div>

        {/* Clean inline stats */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-semibold text-[var(--ink-muted)] tabular-nums">
          <span>
            <strong className="text-[var(--ink)]">{progress.correctIds.length}</strong>/{allPuzzles.length} solved
          </span>
          <span aria-hidden="true">·</span>
          <span className="inline-flex items-center gap-1">
            <Flame className="h-3.5 w-3.5 text-[var(--gold)]" aria-hidden="true" />
            <strong className="text-[var(--ink)]">{progress.streak}</strong> streak
          </span>
          <span aria-hidden="true">·</span>
          <span>
            <strong className="text-[var(--ink)]">{progress.totalPoints}</strong> pts
          </span>
        </div>
      </section>

      {/* Mode Switcher */}
      <div
        className="inline-flex w-full flex-wrap gap-1 rounded-xl bg-[var(--card-subtle)] p-1 sm:w-auto"
        role="tablist"
        aria-label="Puzzle Lab Modes"
      >
        {(
          [
            { id: 'practice', label: 'Practice Arena', Icon: Target },
            { id: 'sprint', label: 'Timed IQ Sprint', Icon: Clock },
            { id: 'ai', label: 'AI Puzzle Lab', Icon: Sparkles },
            { id: 'theory', label: 'Theory Library', Icon: BookOpen },
          ] as Array<{ id: LabMode; label: string; Icon: typeof Target }>
        ).map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={mode === id}
            onClick={() => setMode(id)}
            className={`inline-flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap sm:flex-none ${
              mode === id
                ? 'bg-[var(--card)] text-[var(--ink)] shadow-sm'
                : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
            }`}
          >
            <Icon className="h-3.5 w-3.5" aria-hidden="true" />
            {label}
          </button>
        ))}
      </div>

      {/* ── PRACTICE ARENA ─────────────────────────────────────────── */}
      {mode === 'practice' && (
        <div className="space-y-5">
          {/* Filters */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap gap-1.5">
              {(['All', ...IQ_PUZZLE_CATEGORIES] as Array<'All' | IqPuzzleCategory>).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => {
                    setSelectedCategory(cat);
                    setPickedOption(null);
                    setShowHint(false);
                  }}
                  className={`min-h-8 rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                    selectedCategory === cat
                      ? 'border-[var(--gold)] bg-[var(--gold-soft)] text-[var(--ink)]'
                      : 'border-[var(--line)] bg-[var(--card)] text-[var(--ink-muted)] hover:text-[var(--ink)]'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
            <select
              aria-label="Filter puzzle difficulty"
              value={selectedDifficulty}
              onChange={(e) => {
                setSelectedDifficulty(e.target.value as 'All' | IqPuzzleDifficulty);
                setPickedOption(null);
                setShowHint(false);
              }}
              className="min-h-9 rounded-lg border border-[var(--line)] bg-[var(--card)] px-3 py-1.5 text-xs font-semibold text-[var(--ink)]"
            >
              <option value="All">All levels</option>
              {DIFFICULTIES.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>

          {filteredPuzzles.length === 0 ? (
            <div className="rounded-2xl border border-[var(--line)] bg-[var(--card)] p-8 text-center">
              <p className="text-sm font-semibold text-[var(--ink)]">
                No puzzles match this category and level yet.
              </p>
              <button
                type="button"
                onClick={() => setMode('ai')}
                className="mt-3 inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[var(--acc)] px-4 py-2 text-xs font-semibold text-[var(--on)] hover:bg-[var(--acc-hover)]"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Generate one with AI
              </button>
            </div>
          ) : (
            <div className="grid gap-5 lg:grid-cols-[290px_1fr]">
              {/* Puzzle Selector Rail */}
              <aside className="max-h-[600px] space-y-2 overflow-y-auto pr-1">
                {filteredPuzzles.map((p) => {
                  const isActive = p.id === activePuzzle.id;
                  const isSolved = progress.correctIds.includes(p.id);
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => selectPracticePuzzle(p.id)}
                      className={`flex w-full items-start justify-between gap-2 rounded-xl border p-3 text-left transition-colors ${
                        isActive
                          ? 'border-[var(--acc)] bg-[var(--card)] ring-1 ring-[var(--acc)]'
                          : 'border-[var(--line)] bg-[var(--card)] hover:border-[var(--gold)]'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-[var(--ink)]">{p.title}</p>
                        <p className="mt-0.5 text-[11px] text-[var(--ink-muted)]">
                          {p.difficulty} · {p.points} pts{p.isAiGenerated ? ' · AI' : ''}
                        </p>
                      </div>
                      {isSolved && (
                        <CheckCircle2
                          className="mt-0.5 h-4 w-4 shrink-0 text-[var(--ok-ink)]"
                          aria-label="Solved"
                        />
                      )}
                    </button>
                  );
                })}
              </aside>

              {/* Active Puzzle Stage */}
              <section className="rounded-2xl border border-[var(--line)] bg-[var(--card)] p-5 sm:p-6">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--line)] pb-4">
                  <div>
                    <p className="text-xs font-medium text-[var(--ink-muted)]">
                      {activePuzzle.category} · {activePuzzle.difficulty} · ~{activePuzzle.estimatedSec}s · {activePuzzle.points} pts
                    </p>
                    <h2 className="mt-1 text-xl font-bold text-[var(--ink)] sm:text-2xl">
                      {activePuzzle.title}
                    </h2>
                    <p className="mt-1 text-[11px] text-[var(--ink-muted)]">
                      Exam fit: {activePuzzle.exams.join(' · ')}
                    </p>
                  </div>
                  {activePuzzle.isAiGenerated && (
                    <button
                      type="button"
                      onClick={() => handleDeleteCustomPuzzle(activePuzzle.id)}
                      aria-label="Delete generated puzzle"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--line)] text-[var(--ink-muted)] hover:border-[var(--no-border)] hover:text-[var(--no-ink)]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                <p className="mt-4 text-base leading-relaxed text-[var(--ink)]">
                  {activePuzzle.prompt}
                </p>

                <PuzzleVisualPanel puzzle={activePuzzle} />

                {/* Hint Toggle */}
                {pickedOption === null && (
                  <div className="mt-4">
                    <button
                      type="button"
                      onClick={() => setShowHint((prev) => !prev)}
                      className="inline-flex min-h-8 items-center gap-1.5 text-xs font-semibold text-[var(--gold)] hover:underline"
                    >
                      <Lightbulb className="h-3.5 w-3.5" />
                      {showHint ? 'Hide hint' : 'Need a hint?'}
                    </button>
                    {showHint && (
                      <p className="mt-2 rounded-xl border border-[var(--line)] bg-[var(--gold-soft)] px-3.5 py-2.5 text-xs leading-relaxed text-[var(--ink)]">
                        {activePuzzle.hint}
                      </p>
                    )}
                  </div>
                )}

                {/* Answer Options */}
                <div className="mt-5 grid gap-2.5 sm:grid-cols-2">
                  {activePuzzle.options.map((opt, idx) => {
                    const answered = pickedOption !== null;
                    const isPicked = pickedOption === idx;
                    const isRight = idx === activePuzzle.answer;
                    let cls =
                      'border-[var(--line)] bg-[var(--card-subtle)] text-[var(--ink)] hover:border-[var(--acc)]';
                    if (answered) {
                      if (isRight) {
                        cls = 'border-[var(--ok-border)] bg-[var(--ok)] text-[var(--ok-ink)]';
                      } else if (isPicked && !isRight) {
                        cls = 'border-[var(--no-border)] bg-[var(--no)] text-[var(--no-ink)]';
                      } else {
                        cls = 'border-[var(--line)] bg-[var(--card)] text-[var(--ink-muted)] opacity-75';
                      }
                    }

                    return (
                      <button
                        key={idx}
                        type="button"
                        disabled={answered}
                        onClick={() => {
                          setPickedOption(idx);
                          recordAttempt(activePuzzle, idx);
                        }}
                        className={`flex min-h-12 items-center gap-3 rounded-xl border px-3.5 py-2.5 text-left text-sm font-medium transition-colors ${cls}`}
                      >
                        <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-[var(--card)] text-xs font-bold text-[var(--ink)]">
                          {LETTERS[idx]}
                        </span>
                        <span>{opt}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Theory Breakdown after answer */}
                {pickedOption !== null && (
                  <>
                    <TheoryBreakdown
                      puzzle={activePuzzle}
                      isCorrect={pickedOption === activePuzzle.answer}
                      onAskTutor={onAskTutor}
                      onSendToQuiz={onUseForQuiz}
                    />
                    <div className="mt-4 flex flex-wrap justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setPickedOption(null);
                          setShowHint(false);
                        }}
                        className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[var(--line)] px-3.5 py-2 text-xs font-semibold text-[var(--ink)] hover:border-[var(--acc)]"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Try again
                      </button>
                      <button
                        type="button"
                        onClick={handleNextPracticePuzzle}
                        className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[var(--acc)] px-4 py-2 text-xs font-semibold text-[var(--on)] hover:bg-[var(--acc-hover)]"
                      >
                        Next puzzle
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </>
                )}
              </section>
            </div>
          )}
        </div>
      )}

      {/* ── TIMED IQ SPRINT ────────────────────────────────────────── */}
      {mode === 'sprint' && (
        <div className="rounded-2xl border border-[var(--line)] bg-[var(--card)] p-5 sm:p-6">
          {!sprintActive && !sprintFinished && (
            <div className="mx-auto max-w-xl py-4 text-center">
              <Trophy className="mx-auto h-10 w-10 text-[var(--gold)]" aria-hidden="true" />
              <h2 className="mt-3 text-2xl font-bold text-[var(--ink)]">
                Timed Reasoning &amp; IQ Sprint
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-[var(--ink-muted)]">
                Test speed across patterns, spatial matrices, probability, logic, and exam theory. Afterward, review every missed theory card and your cognitive-skill breakdown.
              </p>

              <div className="mt-5 flex justify-center gap-2">
                {([5, 8, 10] as const).map((len) => (
                  <button
                    key={len}
                    type="button"
                    onClick={() => setSprintLength(len)}
                    className={`min-h-10 rounded-xl border px-4 py-2 text-sm font-semibold transition-colors ${
                      sprintLength === len
                        ? 'border-[var(--acc)] bg-[var(--card-subtle)] text-[var(--ink)]'
                        : 'border-[var(--line)] text-[var(--ink-muted)] hover:text-[var(--ink)]'
                    }`}
                  >
                    {len} puzzles
                  </button>
                ))}
              </div>

              {progress.bestSprintPct > 0 && (
                <p className="mt-4 text-xs text-[var(--ink-muted)] tabular-nums">
                  Best Sprint accuracy: <strong className="text-[var(--ink)]">{progress.bestSprintPct}%</strong>
                </p>
              )}

              <button
                type="button"
                onClick={startSprint}
                className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-xl bg-[var(--acc)] px-6 py-2.5 text-sm font-semibold text-[var(--on)] hover:bg-[var(--acc-hover)]"
              >
                <Clock className="h-4 w-4" />
                Start Timed Sprint
              </button>
              <p className="mt-3 text-[11px] text-[var(--ink-muted)]">
                Practice reasoning estimate for exam readiness — not a clinical IQ score.
              </p>
            </div>
          )}

          {sprintActive && currentSprintPuzzle && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--line)] pb-3">
                <div className="text-xs font-semibold text-[var(--ink-muted)] tabular-nums">
                  Puzzle <strong className="text-[var(--ink)]">{sprintIndex + 1}</strong> of {sprintPuzzles.length}
                  <span className="mx-2" aria-hidden="true">·</span>
                  {currentSprintPuzzle.category} · {currentSprintPuzzle.difficulty}
                </div>
                <div
                  className={`inline-flex items-center gap-1.5 text-sm font-bold tabular-nums ${
                    sprintTimeLeft <= 30 ? 'text-[var(--no-ink)]' : 'text-[var(--ink)]'
                  }`}
                >
                  <Clock className="h-4 w-4" />
                  {formatTimer(sprintTimeLeft)}
                </div>
              </div>

              <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--card-subtle)]">
                <div
                  className="h-full rounded-full bg-[var(--acc)] transition-all"
                  style={{ width: `${((sprintIndex + 1) / sprintPuzzles.length) * 100}%` }}
                />
              </div>

              <div>
                <h3 className="text-lg font-bold text-[var(--ink)]">{currentSprintPuzzle.title}</h3>
                <p className="mt-1.5 text-base leading-relaxed text-[var(--ink)]">
                  {currentSprintPuzzle.prompt}
                </p>
                <PuzzleVisualPanel puzzle={currentSprintPuzzle} />
              </div>

              <div>
                <button
                  type="button"
                  onClick={() => {
                    if (!showHint) setSprintHintsUsed((c) => c + 1);
                    setShowHint((prev) => !prev);
                  }}
                  className="inline-flex min-h-8 items-center gap-1.5 text-xs font-semibold text-[var(--gold)] hover:underline"
                >
                  <Lightbulb className="h-3.5 w-3.5" />
                  {showHint ? 'Hide hint' : 'Reveal hint'}
                </button>
                {showHint && (
                  <p className="mt-2 rounded-xl border border-[var(--line)] bg-[var(--gold-soft)] px-3.5 py-2 text-xs text-[var(--ink)]">
                    {currentSprintPuzzle.hint}
                  </p>
                )}
              </div>

              <div className="grid gap-2.5 sm:grid-cols-2">
                {currentSprintPuzzle.options.map((opt, idx) => {
                  const selected = sprintAnswers[sprintIndex] === idx;
                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() =>
                        setSprintAnswers((prev) => ({ ...prev, [sprintIndex]: idx }))
                      }
                      className={`flex min-h-12 items-center gap-3 rounded-xl border px-3.5 py-2.5 text-left text-sm font-medium transition-colors ${
                        selected
                          ? 'border-[var(--acc)] bg-[var(--card-subtle)] text-[var(--ink)] ring-1 ring-[var(--acc)]'
                          : 'border-[var(--line)] bg-[var(--card)] text-[var(--ink)] hover:border-[var(--gold)]'
                      }`}
                    >
                      <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-[var(--card-subtle)] text-xs font-bold">
                        {LETTERS[idx]}
                      </span>
                      <span>{opt}</span>
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--line)] pt-4">
                <button
                  type="button"
                  disabled={sprintIndex === 0}
                  onClick={() => {
                    setSprintIndex((i) => Math.max(0, i - 1));
                    setShowHint(false);
                  }}
                  className="min-h-9 rounded-lg border border-[var(--line)] px-3.5 py-2 text-xs font-semibold text-[var(--ink)] disabled:opacity-40"
                >
                  Previous
                </button>
                {sprintIndex < sprintPuzzles.length - 1 ? (
                  <button
                    type="button"
                    onClick={() => {
                      setSprintIndex((i) => i + 1);
                      setShowHint(false);
                    }}
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[var(--acc)] px-4 py-2 text-xs font-semibold text-[var(--on)] hover:bg-[var(--acc-hover)]"
                  >
                    Next
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => finishSprint(sprintAnswers)}
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[var(--acc)] px-4 py-2 text-xs font-semibold text-[var(--on)] hover:bg-[var(--acc-hover)]"
                  >
                    Finish &amp; Analyze
                  </button>
                )}
              </div>
            </div>
          )}

          {sprintFinished && sprintSummary && (
            <div className="space-y-6">
              <div className="border-b border-[var(--line)] pb-5 text-center">
                <p className="text-xs font-semibold text-[var(--gold)]">Sprint Complete</p>
                <h2 className="mt-1 text-3xl font-bold text-[var(--ink)] tabular-nums">
                  {sprintSummary.correct} / {sprintSummary.total} ({sprintSummary.accuracy}%)
                </h2>
                <p className="mt-1 text-sm font-semibold text-[var(--ink)]">
                  {sprintSummary.band.label}
                </p>
                <p className="mx-auto mt-1 max-w-lg text-xs text-[var(--ink-muted)]">
                  {sprintSummary.band.summary} Hints used: {sprintHintsUsed}.
                </p>
                <button
                  type="button"
                  onClick={startSprint}
                  className="mt-4 inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[var(--acc)] px-4 py-2 text-xs font-semibold text-[var(--on)] hover:bg-[var(--acc-hover)]"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  New Sprint
                </button>
              </div>

              {/* Domain Breakdown */}
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {Object.entries(sprintSummary.byCat).map(([cat, stats]) => {
                  const pct = Math.round((stats.right / stats.total) * 100);
                  return (
                    <div key={cat} className="rounded-xl border border-[var(--line)] bg-[var(--card-subtle)] p-3.5">
                      <div className="flex items-center justify-between text-xs font-semibold text-[var(--ink)]">
                        <span className="truncate">{cat}</span>
                        <span className="tabular-nums">
                          {stats.right}/{stats.total}
                        </span>
                      </div>
                      <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[var(--card)]">
                        <div className="h-full rounded-full bg-[var(--acc)]" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Full Theory Review */}
              <div className="space-y-4">
                <h3 className="text-base font-bold text-[var(--ink)]">
                  Theory Review for Every Puzzle
                </h3>
                {sprintPuzzles.map((p, idx) => (
                  <div key={p.id} className="rounded-xl border border-[var(--line)] bg-[var(--card)] p-4">
                    <p className="text-xs text-[var(--ink-muted)]">
                      Puzzle {idx + 1} · {p.category} · {p.difficulty}
                    </p>
                    <p className="mt-0.5 text-sm font-bold text-[var(--ink)]">{p.title}</p>
                    <TheoryBreakdown
                      puzzle={p}
                      isCorrect={sprintAnswers[idx] === p.answer}
                      onAskTutor={onAskTutor}
                      onSendToQuiz={onUseForQuiz}
                    />
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ── AI PUZZLE LAB ──────────────────────────────────────────── */}
      {mode === 'ai' && (
        <section className="mx-auto max-w-2xl rounded-2xl border border-[var(--line)] bg-[var(--card)] p-5 sm:p-6">
          <h2 className="text-xl font-bold text-[var(--ink)]">Generate a Custom IQ &amp; Theory Puzzle</h2>
          <p className="mt-1 text-sm text-[var(--ink-muted)]">
            Create an original brain teaser tailored to your target exam, language, and any theory topic you want to master deeply.
          </p>

          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="iq-ai-cat" className="mb-1 block text-xs font-semibold text-[var(--ink)]">
                Puzzle Category
              </label>
              <select
                id="iq-ai-cat"
                value={aiCategory}
                onChange={(e) => setAiCategory(e.target.value as IqPuzzleCategory)}
                className="min-h-10 w-full rounded-xl border border-[var(--line)] bg-[var(--card-subtle)] px-3 text-sm text-[var(--ink)]"
              >
                {IQ_PUZZLE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="iq-ai-diff" className="mb-1 block text-xs font-semibold text-[var(--ink)]">
                Difficulty
              </label>
              <select
                id="iq-ai-diff"
                value={aiDifficulty}
                onChange={(e) => setAiDifficulty(e.target.value as IqPuzzleDifficulty)}
                className="min-h-10 w-full rounded-xl border border-[var(--line)] bg-[var(--card-subtle)] px-3 text-sm text-[var(--ink)]"
              >
                {DIFFICULTIES.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="iq-ai-exam" className="mb-1 block text-xs font-semibold text-[var(--ink)]">
                Target Exam
              </label>
              <select
                id="iq-ai-exam"
                value={aiExam}
                onChange={(e) => setAiExam(e.target.value)}
                className="min-h-10 w-full rounded-xl border border-[var(--line)] bg-[var(--card-subtle)] px-3 text-sm text-[var(--ink)]"
              >
                {EXAM_TARGETS.map((ex) => (
                  <option key={ex} value={ex}>
                    {ex}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="iq-ai-lang" className="mb-1 block text-xs font-semibold text-[var(--ink)]">
                Language
              </label>
              <select
                id="iq-ai-lang"
                value={aiLanguage}
                onChange={(e) => setAiLanguage(e.target.value)}
                className="min-h-10 w-full rounded-xl border border-[var(--line)] bg-[var(--card-subtle)] px-3 text-sm text-[var(--ink)]"
              >
                {APP_LANGUAGES.map((lang) => (
                  <option key={lang} value={lang}>
                    {lang}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="mt-4">
            <label htmlFor="iq-ai-topic" className="mb-1 block text-xs font-semibold text-[var(--ink)]">
              Theory Topic Focus (optional)
            </label>
            <input
              id="iq-ai-topic"
              type="text"
              value={aiTopic}
              onChange={(e) => setAiTopic(e.target.value)}
              placeholder="e.g. Bayes theorem, Pigeonhole principle, Thermodynamics, Clock angles, Blood relations..."
              className="min-h-10 w-full rounded-xl border border-[var(--line)] bg-[var(--card-subtle)] px-3.5 text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)]"
            />
          </div>

          {aiError && (
            <div className="mt-4 flex items-start gap-2 rounded-xl border border-[var(--no-border)] bg-[var(--no)] px-3.5 py-2.5 text-xs font-medium text-[var(--no-ink)]">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{aiError}</span>
            </div>
          )}

          <button
            type="button"
            disabled={aiLoading}
            onClick={handleGenerateAiPuzzle}
            className="mt-5 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[var(--acc)] px-5 py-2.5 text-sm font-semibold text-[var(--on)] hover:bg-[var(--acc-hover)] disabled:opacity-60"
          >
            {aiLoading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Crafting puzzle &amp; theory...
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4" />
                Generate Fresh Puzzle
              </>
            )}
          </button>
        </section>
      )}

      {/* ── THEORY LIBRARY ─────────────────────────────────────────── */}
      {mode === 'theory' && (
        <div className="space-y-4">
          <div className="relative max-w-md">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--ink-muted)]"
              aria-hidden="true"
            />
            <input
              type="text"
              value={theoryQuery}
              onChange={(e) => setTheoryQuery(e.target.value)}
              placeholder="Search theorems, shortcuts, or exams..."
              className="min-h-10 w-full rounded-xl border border-[var(--line)] bg-[var(--card)] pl-9 pr-3 text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)]"
            />
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            {theoryDeck.map((p) => (
              <article
                key={p.id}
                className="flex flex-col justify-between rounded-2xl border border-[var(--line)] bg-[var(--card)] p-4 sm:p-5"
              >
                <div>
                  <p className="text-[11px] font-medium text-[var(--ink-muted)]">
                    {p.category} · {p.exams.slice(0, 3).join(', ')}
                  </p>
                  <h3 className="mt-1 text-base font-bold text-[var(--ink)]">{p.theoryName}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-[var(--ink)]">{p.theorySummary}</p>
                  <p className="mt-2.5 text-xs leading-relaxed text-[var(--ok-ink)]">
                    <strong>Shortcut:</strong> {p.shortcut}
                  </p>
                  <p className="mt-1.5 text-xs leading-relaxed text-[var(--no-ink)]">
                    <strong>Exam trap:</strong> {p.examTrap}
                  </p>
                </div>
                <div className="mt-4 flex flex-wrap gap-2 border-t border-[var(--line)] pt-3">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedCategory('All');
                      setSelectedDifficulty('All');
                      selectPracticePuzzle(p.id);
                      setMode('practice');
                    }}
                    className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-[var(--line)] bg-[var(--card-subtle)] px-3 py-1 text-xs font-semibold text-[var(--ink)] hover:border-[var(--acc)]"
                  >
                    Try puzzle
                    <ArrowRight className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onAskTutor(`Explain this principle with 2 exam examples:\n${p.theoryName} — ${p.theorySummary}\nShortcut: ${p.shortcut}`)
                    }
                    className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-[var(--line)] px-3 py-1 text-xs font-semibold text-[var(--ink-muted)] hover:text-[var(--ink)]"
                  >
                    Ask Tutor
                  </button>
                </div>
              </article>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
