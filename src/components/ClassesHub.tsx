import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  BookOpen,
  Bookmark,
  BookmarkCheck,
  CheckCircle2,
  Clock,
  Globe,
  Languages,
  Lightbulb,
  Loader2,
  MessageSquare,
  Pause,
  Play,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Square,
  Target,
  Trash2,
  Video,
  Volume1,
  Volume2,
  VolumeX,
  XCircle,
} from 'lucide-react';
import type { AiQualityMode, ClassLevel, StudyClassDoc } from '../types';
import { EXAM_FAMILIES } from '../data/mockCatalog';
import { STARTER_CLASSES } from '../data/starterClasses';
import { APP_LANGUAGES } from './SettingsModal';
import { DownloadMenu } from './DownloadMenu';
import { ClassVideoPlayer } from './ClassVideoPlayer';
import {
  downloadDocumentAsImage,
  downloadPdf,
  downloadTextFile,
  slugifyFilename,
} from '../utils/download';
import { resilientFetch, safeJson } from '../utils/apiClient';

interface ClassesHubProps {
  quality: AiQualityMode;
  defaultLanguage: string;
  savedClasses: StudyClassDoc[];
  onSaveClass: (doc: StudyClassDoc) => void;
  onUpdateClass: (doc: StudyClassDoc) => void;
  onDeleteClass: (id: string) => void;
  onUseForQuiz: (content: string) => void;
  onAskTutor: (content: string) => void;
}

const EXTRA_EXAM_SUBJECTS: Record<string, Array<{ name: string; focusTopics: string[] }>> = {
  'CBSE Class 12': [
    { name: 'Physics', focusTopics: ['Electrostatics', 'Current Electricity', 'Ray Optics', 'Semiconductors'] },
    { name: 'Chemistry', focusTopics: ['Solutions', 'Electrochemistry', 'Coordination Compounds', 'Aldehydes & Ketones'] },
    { name: 'Mathematics', focusTopics: ['Matrices & Determinants', 'Continuity & Differentiability', 'Integrals', 'Probability'] },
    { name: 'Biology', focusTopics: ['Human Reproduction', 'Molecular Basis of Inheritance', 'Biotechnology', 'Ecosystem'] },
    { name: 'Accountancy', focusTopics: ['Partnership Accounts', 'Company Shares', 'Cash Flow Statement', 'Financial Ratios'] },
    { name: 'Economics', focusTopics: ['National Income', 'Money & Banking', 'Indian Economic Development', 'Government Budget'] },
    { name: 'English Core', focusTopics: ['Reading Comprehension', 'Writing Skills', 'Flamingo Prose & Poetry', 'Vistas'] },
    { name: 'Computer Science', focusTopics: ['Python Functions & Files', 'Data Structures', 'SQL & DBMS', 'Computer Networks'] },
  ],
  'CBSE Class 10': [
    { name: 'Mathematics', focusTopics: ['Quadratic Equations', 'Trigonometry', 'Triangles', 'Statistics & Probability'] },
    { name: 'Science', focusTopics: ['Chemical Reactions', 'Life Processes', 'Electricity', 'Light — Reflection & Refraction'] },
    { name: 'Social Science', focusTopics: ['Nationalism in India', 'Resources & Development', 'Power Sharing', 'Sectors of Economy'] },
    { name: 'English', focusTopics: ['Grammar & Tenses', 'Analytical Paragraph', 'First Flight', 'Footprints Without Feet'] },
    { name: 'Hindi', focusTopics: ['Vyakaran', 'Gadya Khand', 'Padya Khand', 'Patra & Anuchchhed'] },
  ],
  'ICSE / ISC Board': [
    { name: 'Mathematics', focusTopics: ['Calculus', 'Vectors', 'Coordinate Geometry', 'Commercial Maths'] },
    { name: 'Physics', focusTopics: ['Force & Work', 'Heat & Calorimetry', 'Magnetism', 'Radioactivity'] },
    { name: 'Chemistry', focusTopics: ['Periodic Table', 'Chemical Bonding', 'Mole Concept', 'Organic Chemistry'] },
    { name: 'Biology', focusTopics: ['Cell Division', 'Human Anatomy', 'Photosynthesis', 'Genetics'] },
    { name: 'English Literature', focusTopics: ['Drama Analysis', 'Short Stories', 'Poetry', 'Essay Writing'] },
  ],
  'State PSC': [
    { name: 'General Studies', focusTopics: ['Indian Polity', 'Modern History', 'Geography of India', 'Current Affairs'] },
    { name: 'State History & Culture', focusTopics: ['Regional Dynasties', 'Freedom Struggle', 'Art & Architecture', 'Literature'] },
    { name: 'Economy & Budget', focusTopics: ['State Economy', 'Five-Year Plans', 'Public Finance', 'Agriculture'] },
    { name: 'CSAT / Aptitude', focusTopics: ['Data Interpretation', 'Logical Reasoning', 'Comprehension', 'Basic Numeracy'] },
  ],
  'University Semester Exam': [
    { name: 'Computer Science', focusTopics: ['Data Structures', 'Operating Systems', 'DBMS', 'Software Engineering'] },
    { name: 'Commerce & Management', focusTopics: ['Financial Accounting', 'Business Law', 'Marketing Management', 'Corporate Finance'] },
    { name: 'Political Science & Law', focusTopics: ['Constitutional Law', 'International Politics', 'Public Administration', 'Political Theory'] },
    { name: 'Economics & Statistics', focusTopics: ['Microeconomics', 'Macroeconomics', 'Hypothesis Testing', 'Regression'] },
    { name: 'Science & Engineering', focusTopics: ['Thermodynamics', 'Linear Algebra', 'Differential Equations', 'Digital Electronics'] },
  ],
  'IELTS / TOEFL': [
    { name: 'Reading', focusTopics: ['True/False/Not Given', 'Matching Headings', 'Skimming & Scanning', 'Summary Completion'] },
    { name: 'Writing', focusTopics: ['Task 1 Graphs & Charts', 'Task 2 Opinion Essays', 'Cohesion & Coherence', 'Lexical Resource'] },
    { name: 'Listening', focusTopics: ['Academic Lectures', 'Note Completion', 'Speaker Attitude', 'Map Labeling'] },
    { name: 'Speaking', focusTopics: ['Part 1 Everyday Topics', 'Part 2 Cue Cards', 'Fluency & Pronunciation', 'Part 3 Discussion'] },
  ],
  'CLAT / Law Entrance': [
    { name: 'Legal Reasoning', focusTopics: ['Law of Torts', 'Law of Contracts', 'Criminal Law', 'Constitutional Law'] },
    { name: 'Logical Reasoning', focusTopics: ['Strengthen & Weaken', 'Assumptions', 'Inference Questions', 'Paradoxes'] },
    { name: 'English Language', focusTopics: ['Reading Passages', 'Tone & Main Idea', 'Vocabulary in Context', 'Grammar'] },
    { name: 'Current Affairs & GK', focusTopics: ['National Policy', 'International Treaties', 'Supreme Court Judgments', 'Awards & Reports'] },
    { name: 'Quantitative Techniques', focusTopics: ['Percentages', 'Ratios & Averages', 'Graphs & Tables', 'Profit & Loss'] },
  ],
  'NDA / Defence': [
    { name: 'Mathematics', focusTopics: ['Matrices & Determinants', 'Trigonometry', 'Calculus', 'Vectors & 3D'] },
    { name: 'English', focusTopics: ['Synonyms & Antonyms', 'Spotting Errors', 'Sentence Improvement', 'Comprehension'] },
    { name: 'General Ability Test', focusTopics: ['Physics Basics', 'Indian History', 'Geography', 'Defence Current Affairs'] },
  ],
  'CAT / MBA': [
    { name: 'Quantitative Ability', focusTopics: ['Arithmetic', 'Algebra', 'Geometry', 'Number System'] },
    { name: 'VARC', focusTopics: ['Reading Comprehension', 'Para Jumbles', 'Para Summary', 'Odd One Out'] },
    { name: 'DILR', focusTopics: ['Arrangements', 'Games & Tournaments', 'Venn Diagrams', 'Data Charts'] },
  ],
  'Railway / RRB': [
    { name: 'Mathematics', focusTopics: ['Number System', 'Time & Work', 'Simple & Compound Interest', 'Mensuration'] },
    { name: 'General Intelligence', focusTopics: ['Analogies', 'Syllogism', 'Coding-Decoding', 'Series'] },
    { name: 'General Science', focusTopics: ['Physics Units & Motion', 'Periodic Table', 'Human Body', 'Environment'] },
    { name: 'General Awareness', focusTopics: ['Indian Polity', 'Railways GK', 'Geography', 'Current Affairs'] },
  ],
};

const EXTRA_EXAMS = Object.keys(EXTRA_EXAM_SUBJECTS);

const POPULAR_LANGUAGES = [
  'English',
  'Hindi',
  'Hinglish',
  'Tamil',
  'Telugu',
  'Bengali',
  'Marathi',
  'Spanish',
];

const REGIONAL_INDIAN_LANGUAGES = [
  'Gujarati',
  'Kannada',
  'Malayalam',
  'Punjabi',
  'Odia',
  'Urdu',
  'Assamese',
  'Nepali',
  'Sanskrit',
];

const GLOBAL_LANGUAGES = [
  'French',
  'German',
  'Arabic',
  'Portuguese',
  'Japanese',
  'Korean',
  'Chinese (Mandarin)',
  'Russian',
  'Italian',
];

const CUSTOM_VALUE = '__custom__';

const CLASS_LEVELS: Array<{ id: ClassLevel; desc: string }> = [
  { id: 'Beginner', desc: 'Simple everyday words, zero jargon' },
  { id: 'Concept Builder', desc: 'Step-by-step logic + analogies' },
  { id: 'Exam Ready', desc: 'High-yield points, formulas & traps' },
  { id: 'Deep Mastery', desc: 'Analytical depth & edge cases' },
];

const VOLUME_STORAGE_KEY = 'notes-to-quiz-tutor-volume';

function loadSavedVolume(): number {
  try {
    const raw = localStorage.getItem(VOLUME_STORAGE_KEY);
    if (raw !== null) {
      const parsed = Number.parseFloat(raw);
      if (Number.isFinite(parsed) && parsed >= 0 && parsed <= 1.5) return parsed;
    }
  } catch {
    // ignore
  }
  return 1;
}

function classToText(doc: StudyClassDoc): string {
  const lines: string[] = [
    `${doc.title}`,
    `${doc.exam} · ${doc.subject} · ${doc.level} · ${doc.language}`,
    '',
    doc.summary,
    '',
  ];
  if (doc.learningGoals.length > 0) {
    lines.push('LEARNING GOALS:');
    doc.learningGoals.forEach((g) => lines.push(`- ${g}`));
    lines.push('');
  }
  doc.modules.forEach((m) => {
    lines.push(m.heading);
    lines.push(m.explanation);
    m.keyPoints.forEach((kp) => lines.push(`  • ${kp}`));
    if (m.analogy) lines.push(`  Example/Analogy: ${m.analogy}`);
    if (m.formulaOrTrick) lines.push(`  Formula/Trick: ${m.formulaOrTrick}`);
    lines.push('');
  });
  if (doc.examTips.length > 0) {
    lines.push('EXAM TIPS & MISTAKES TO AVOID:');
    doc.examTips.forEach((t) => lines.push(`- ${t}`));
    lines.push('');
  }
  if (doc.quickCheck.length > 0) {
    lines.push('QUICK CHECK QUESTIONS:');
    doc.quickCheck.forEach((q, idx) => {
      lines.push(`${idx + 1}. ${q.q}`);
      q.options.forEach((o, oi) => lines.push(`   ${String.fromCharCode(65 + oi)}) ${o}`));
      lines.push(`   Answer: ${String.fromCharCode(65 + q.answer)} — ${q.why}`);
    });
  }
  return lines.join('\n');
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

function getSubjectsForExam(examName: string): Array<{ name: string; focusTopics: string[] }> {
  const clean = examName.trim().toLowerCase();
  const fam = EXAM_FAMILIES.find(
    (f) => f.name.toLowerCase() === clean || f.shortName.toLowerCase() === clean,
  );
  if (fam) return fam.subjects.map((s) => ({ name: s.name, focusTopics: s.focusTopics }));
  const extraEntry = Object.entries(EXTRA_EXAM_SUBJECTS).find(
    ([key]) => key.toLowerCase() === clean,
  );
  if (extraEntry) return extraEntry[1];
  return [
    { name: 'General Studies', focusTopics: ['Core Concepts', 'Important Terms', 'Applied Examples'] },
    { name: 'Mathematics', focusTopics: ['Algebra', 'Geometry', 'Statistics'] },
    { name: 'Science', focusTopics: ['Physics Basics', 'Chemistry Basics', 'Biology Basics'] },
    { name: 'English', focusTopics: ['Reading Comprehension', 'Grammar', 'Writing'] },
    { name: 'Reasoning & Aptitude', focusTopics: ['Logical Puzzles', 'Quantitative Basics', 'Data Interpretation'] },
  ];
}

export function ClassesHub({
  quality,
  defaultLanguage,
  savedClasses,
  onSaveClass,
  onUpdateClass,
  onDeleteClass,
  onUseForQuiz,
  onAskTutor,
}: ClassesHubProps) {
  const competitiveExams = useMemo(() => EXAM_FAMILIES.map((f) => f.name), []);
  const allExams = useMemo(
    () => [...competitiveExams, ...EXTRA_EXAMS],
    [competitiveExams],
  );
  const allLanguages = useMemo(
    () =>
      Array.from(
        new Set([
          ...POPULAR_LANGUAGES,
          ...REGIONAL_INDIAN_LANGUAGES,
          ...GLOBAL_LANGUAGES,
          ...APP_LANGUAGES,
        ]),
      ),
    [],
  );

  // Builder state
  const [exam, setExam] = useState(EXAM_FAMILIES[0].name);
  const [customExam, setCustomExam] = useState('');
  const [useCustomExam, setUseCustomExam] = useState(false);

  const [subject, setSubject] = useState(EXAM_FAMILIES[0].subjects[0].name);
  const [customSubject, setCustomSubject] = useState('');
  const [useCustomSubject, setUseCustomSubject] = useState(false);

  const [topic, setTopic] = useState('');

  const initialLang = defaultLanguage || 'English';
  const [language, setLanguage] = useState(initialLang);
  const [customLanguage, setCustomLanguage] = useState('');
  const [useCustomLanguage, setUseCustomLanguage] = useState(false);
  const userChangedLangRef = useRef(false);

  const [level, setLevel] = useState<ClassLevel>('Concept Builder');
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState('');

  // Studio mode: Exam & Subject Classes vs Learn a Language
  const [builderMode, setBuilderMode] = useState<'exam' | 'language'>('exam');
  const [targetLang, setTargetLang] = useState('Spanish');
  const [customTargetLang, setCustomTargetLang] = useState('');
  const [useCustomTargetLang, setUseCustomTargetLang] = useState(false);
  const [langGoal, setLangGoal] = useState('Everyday Conversation & Greetings');

  const LANGUAGE_GOALS = [
    'Everyday Conversation & Greetings',
    'Alphabet, Script & Pronunciation',
    'Travel, Food & Shopping',
    'Grammar & Sentence Building',
    'Job Interview & Business',
    'Exam Prep (IELTS / JLPT / DELF / GOETHE)',
    'Slang, Culture & Native Phrases',
  ];

  const LANGUAGE_LEVELS: Array<{ id: ClassLevel; label: string; desc: string }> = [
    { id: 'Beginner', label: 'Beginner (A1)', desc: 'Sounds, script & first phrases' },
    { id: 'Concept Builder', label: 'Everyday (A2–B1)', desc: 'Dialogues & core grammar' },
    { id: 'Exam Ready', label: 'Intermediate (B2)', desc: 'Fluency, nuance & exam prep' },
    { id: 'Deep Mastery', label: 'Advanced (C1–C2)', desc: 'Native idioms & mastery' },
  ];

  const effectiveTargetLang = useCustomTargetLang ? customTargetLang.trim() : targetLang.trim();

  // Keep builder language aligned with global app default until user explicitly picks one
  useEffect(() => {
    if (!userChangedLangRef.current && defaultLanguage) {
      setLanguage(defaultLanguage);
      setUseCustomLanguage(false);
    }
  }, [defaultLanguage]);

  // Classroom & library state
  const [activeClass, setActiveClass] = useState<StudyClassDoc | null>(null);
  const [classViewMode, setClassViewMode] = useState<'video' | 'notes'>('video');
  const [libraryFilter, setLibraryFilter] = useState('');
  const [filterExam, setFilterExam] = useState('All');
  const [filterLanguage, setFilterLanguage] = useState('All');
  const [answers, setAnswers] = useState<Record<number, number>>({});

  // In-class quick switcher state
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [swExam, setSwExam] = useState(EXAM_FAMILIES[0].name);
  const [swCustomExam, setSwCustomExam] = useState('');
  const [swUseCustomExam, setSwUseCustomExam] = useState(false);
  const [swSubject, setSwSubject] = useState(EXAM_FAMILIES[0].subjects[0].name);
  const [swCustomSubject, setSwCustomSubject] = useState('');
  const [swUseCustomSubject, setSwUseCustomSubject] = useState(false);
  const [swLanguage, setSwLanguage] = useState(initialLang);
  const [swCustomLanguage, setSwCustomLanguage] = useState('');
  const [swUseCustomLanguage, setSwUseCustomLanguage] = useState(false);
  const [swLevel, setSwLevel] = useState<ClassLevel>('Concept Builder');
  const [swTopic, setSwTopic] = useState('');
  const [switchingClass, setSwitchingClass] = useState(false);
  const [switchError, setSwitchError] = useState('');

  // Audio lecture playback with Pause / Resume & adjustable volume
  const [speaking, setSpeaking] = useState(false);
  const [audioPaused, setAudioPaused] = useState(false);
  const [loadingAudio, setLoadingAudio] = useState(false);
  const [volume, setVolume] = useState<number>(loadSavedVolume);
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);
  const lastNonZeroVolumeRef = useRef<number>(volume > 0 ? volume : 1);

  const effectiveBuilderExam = useCustomExam ? customExam.trim() : exam.trim();
  const effectiveBuilderSubject = useCustomSubject ? customSubject.trim() : subject.trim();
  const effectiveBuilderLanguage = useCustomLanguage ? customLanguage.trim() : language.trim();

  const builderSubjectDefs = useMemo(
    () => getSubjectsForExam(effectiveBuilderExam),
    [effectiveBuilderExam],
  );
  const subjectSuggestions = useMemo(
    () => builderSubjectDefs.map((s) => s.name),
    [builderSubjectDefs],
  );
  const topicSuggestions = useMemo(() => {
    const found = builderSubjectDefs.find(
      (s) => s.name.toLowerCase() === effectiveBuilderSubject.toLowerCase(),
    );
    return found?.focusTopics ?? [];
  }, [builderSubjectDefs, effectiveBuilderSubject]);

  const effectiveSwExam = swUseCustomExam ? swCustomExam.trim() : swExam.trim();
  const effectiveSwSubject = swUseCustomSubject ? swCustomSubject.trim() : swSubject.trim();
  const effectiveSwLanguage = swUseCustomLanguage ? swCustomLanguage.trim() : swLanguage.trim();

  const swSubjectDefs = useMemo(
    () => getSubjectsForExam(effectiveSwExam),
    [effectiveSwExam],
  );
  const swSubjectSuggestions = useMemo(
    () => swSubjectDefs.map((s) => s.name),
    [swSubjectDefs],
  );

  const allClassesForFilters = useMemo(
    () => [...savedClasses, ...STARTER_CLASSES],
    [savedClasses],
  );
  const browseExamOptions = useMemo(
    () => Array.from(new Set(allClassesForFilters.map((c) => c.exam))),
    [allClassesForFilters],
  );
  const browseLanguageOptions = useMemo(
    () => Array.from(new Set(allClassesForFilters.map((c) => c.language))),
    [allClassesForFilters],
  );

  const savedIdSet = useMemo(() => new Set(savedClasses.map((c) => c.id)), [savedClasses]);

  const matchesBrowseFilters = useCallback(
    (c: StudyClassDoc) => {
      if (filterExam !== 'All' && c.exam !== filterExam) return false;
      if (filterLanguage !== 'All' && c.language !== filterLanguage) return false;
      const q = libraryFilter.trim().toLowerCase();
      if (!q) return true;
      return `${c.title} ${c.exam} ${c.subject} ${c.topic} ${c.language} ${c.level}`
        .toLowerCase()
        .includes(q);
    },
    [filterExam, filterLanguage, libraryFilter],
  );

  const filteredStarter = useMemo(
    () => STARTER_CLASSES.filter(matchesBrowseFilters),
    [matchesBrowseFilters],
  );

  const filteredSaved = useMemo(
    () => savedClasses.filter(matchesBrowseFilters),
    [matchesBrowseFilters],
  );

  const stopAudio = useCallback(() => {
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
    setSpeaking(false);
    setAudioPaused(false);
    setLoadingAudio(false);
  }, []);

  useEffect(() => {
    return () => stopAudio();
  }, [stopAudio]);

  useEffect(() => {
    if (audioElRef.current) {
      audioElRef.current.volume = Math.max(0, Math.min(1, volume));
    }
    if (volume > 0) lastNonZeroVolumeRef.current = volume;
    try {
      localStorage.setItem(VOLUME_STORAGE_KEY, String(volume));
    } catch {
      // ignore
    }
  }, [volume]);

  const handlePauseResumeAudio = () => {
    if (audioElRef.current) {
      if (audioPaused) {
        audioElRef.current.volume = Math.max(0, Math.min(1, volume));
        void audioElRef.current.play().catch(() => {});
        setAudioPaused(false);
        setSpeaking(true);
      } else {
        audioElRef.current.pause();
        setAudioPaused(true);
        setSpeaking(false);
      }
      return;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      if (audioPaused) {
        window.speechSynthesis.resume();
        setAudioPaused(false);
        setSpeaking(true);
      } else {
        window.speechSynthesis.pause();
        setAudioPaused(true);
        setSpeaking(false);
      }
    }
  };

  const handleListenClass = async (doc: StudyClassDoc) => {
    if (audioPaused) {
      handlePauseResumeAudio();
      return;
    }
    if (speaking || loadingAudio) {
      stopAudio();
      return;
    }
    stopAudio();

    const speechText = [
      doc.title,
      doc.summary,
      ...doc.modules.map((m) => `${m.heading}. ${m.explanation}. ${m.analogy ? `For example: ${m.analogy}` : ''}`),
    ]
      .join(' ')
      .replace(/[*#_`~]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 1200);

    setLoadingAudio(true);
    try {
      const res = await fetch('/api/tutor/speak', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'fetch' },
        body: JSON.stringify({ text: speechText, voice: 'Zephyr' }),
      });
      if (res.ok) {
        const data = (await res.json().catch(() => ({}))) as {
          audioBase64?: string;
          mimeType?: string;
        };
        if (data.audioBase64) {
          const bin = atob(data.audioBase64);
          const bytes = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
          const url = URL.createObjectURL(new Blob([bytes], { type: data.mimeType || 'audio/wav' }));
          audioUrlRef.current = url;
          const audio = new Audio(url);
          audio.volume = Math.max(0, Math.min(1, volume));
          audioElRef.current = audio;
          audio.onended = stopAudio;
          audio.onerror = stopAudio;
          setLoadingAudio(false);
          setAudioPaused(false);
          setSpeaking(true);
          await audio.play();
          return;
        }
      }
    } catch {
      // Fallback to browser speech below
    }

    setLoadingAudio(false);
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(speechText);
      utter.lang = mapLanguageToSpeechTag(doc.language);
      utter.rate = 0.98;
      utter.volume = Math.max(0, Math.min(1, volume));
      utter.onend = () => {
        setSpeaking(false);
        setAudioPaused(false);
      };
      utter.onerror = () => {
        setSpeaking(false);
        setAudioPaused(false);
      };
      setAudioPaused(false);
      setSpeaking(true);
      window.speechSynthesis.speak(utter);
    }
  };

  const syncSwitcherFromClass = useCallback(
    (doc: StudyClassDoc) => {
      const knownExam = allExams.find((x) => x.toLowerCase() === doc.exam.toLowerCase());
      if (knownExam) {
        setSwUseCustomExam(false);
        setSwExam(knownExam);
        setSwCustomExam('');
      } else {
        setSwUseCustomExam(true);
        setSwCustomExam(doc.exam);
      }

      const subList = getSubjectsForExam(doc.exam).map((s) => s.name);
      const knownSub = subList.find((x) => x.toLowerCase() === doc.subject.toLowerCase());
      if (knownSub) {
        setSwUseCustomSubject(false);
        setSwSubject(knownSub);
        setSwCustomSubject('');
      } else {
        setSwUseCustomSubject(true);
        setSwCustomSubject(doc.subject);
      }

      const knownLang = allLanguages.find((x) => x.toLowerCase() === doc.language.toLowerCase());
      if (knownLang) {
        setSwUseCustomLanguage(false);
        setSwLanguage(knownLang);
        setSwCustomLanguage('');
      } else {
        setSwUseCustomLanguage(true);
        setSwCustomLanguage(doc.language);
      }

      setSwLevel(doc.level);
      setSwTopic(doc.topic || doc.title);
      setSwitchError('');
    },
    [allExams, allLanguages],
  );

  const requestAndOpenClass = useCallback(
    async (
      params: {
        mode?: 'exam' | 'language';
        exam: string;
        subject: string;
        topic: string;
        language: string;
        level: ClassLevel;
      },
      opts: { fromSwitcher?: boolean } = {},
    ) => {
      const mode = params.mode ?? 'exam';
      const cleanExam = mode === 'language' ? 'Language Learning' : (params.exam.trim() || 'General Studies');
      const cleanSubject = params.subject.trim();
      const cleanTopic = params.topic.trim();
      const cleanLang = params.language.trim() || 'English';

      if (mode === 'language' && !cleanSubject) {
        setError('Please pick or enter the language you want to learn.');
        return false;
      }
      if (mode !== 'language' && !cleanSubject && !cleanTopic) {
        if (opts.fromSwitcher) {
          setSwitchError('Please pick a subject or enter a topic first.');
        } else {
          setError('Please pick a subject or enter a topic first.');
        }
        return false;
      }

      // Open matching saved or starter class instantly if available
      const expectedTopic = cleanTopic || (mode === 'language' ? 'Everyday Conversation & Greetings' : `${cleanSubject} Core Concepts`);
      const existing = [...savedClasses, ...STARTER_CLASSES].find(
        (c) =>
          c.exam.toLowerCase() === cleanExam.toLowerCase() &&
          c.subject.toLowerCase() === cleanSubject.toLowerCase() &&
          (c.topic || c.title).toLowerCase() === expectedTopic.toLowerCase() &&
          c.language.toLowerCase() === cleanLang.toLowerCase() &&
          c.level === params.level,
      );

      if (existing) {
        stopAudio();
        setAnswers({});
        setActiveClass(existing);
        syncSwitcherFromClass(existing);
        setSwitcherOpen(false);
        setError('');
        setSwitchError('');
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return true;
      }

      if (opts.fromSwitcher) {
        setSwitchError('');
        setSwitchingClass(true);
      } else {
        setError('');
        setGenerating(true);
      }

      try {
        const res = await resilientFetch('/api/classes/generate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          timeoutMs: 45000,
          retries: 1,
          body: JSON.stringify({
            mode,
            targetLanguage: mode === 'language' ? cleanSubject : undefined,
            homeLanguage: mode === 'language' ? cleanLang : undefined,
            exam: cleanExam,
            subject: cleanSubject,
            topic: cleanTopic,
            language: cleanLang,
            level: params.level,
            quality,
          }),
        });
        const json = await safeJson<{ classDoc?: StudyClassDoc; error?: string }>(res);
        if (!res.ok || !json.classDoc) {
          const msg = json.error || 'Could not generate class right now. Please try again.';
          if (opts.fromSwitcher) setSwitchError(msg);
          else setError(msg);
          return false;
        }

        stopAudio();
        setAnswers({});
        setClassViewMode('video');
        setActiveClass(json.classDoc);
        syncSwitcherFromClass(json.classDoc);
        setSwitcherOpen(false);
        onSaveClass(json.classDoc);
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return true;
      } catch {
        const msg = 'Connection hiccup while creating your class. Please retry in a moment.';
        if (opts.fromSwitcher) setSwitchError(msg);
        else setError(msg);
        return false;
      } finally {
        if (opts.fromSwitcher) setSwitchingClass(false);
        else setGenerating(false);
      }
    },
    [quality, savedClasses, stopAudio, onSaveClass, syncSwitcherFromClass],
  );

  const handleGenerateClass = async () => {
    if (builderMode === 'language') {
      await requestAndOpenClass({
        mode: 'language',
        exam: 'Language Learning',
        subject: effectiveTargetLang,
        topic: langGoal.trim() || 'Everyday Conversation & Greetings',
        language: effectiveBuilderLanguage || 'English',
        level,
      });
      return;
    }
    await requestAndOpenClass({
      mode: 'exam',
      exam: effectiveBuilderExam,
      subject: effectiveBuilderSubject,
      topic,
      language: effectiveBuilderLanguage || 'English',
      level,
    });
  };

  const handleQuickLanguageSwitch = async (nextLang: string) => {
    if (!activeClass) return;
    if (nextLang === CUSTOM_VALUE) {
      setSwUseCustomLanguage(true);
      setSwitcherOpen(true);
      return;
    }
    if (nextLang.toLowerCase() === activeClass.language.toLowerCase()) return;
    userChangedLangRef.current = true;
    setLanguage(nextLang);
    setUseCustomLanguage(false);
    setSwLanguage(nextLang);
    setSwUseCustomLanguage(false);
    await requestAndOpenClass(
      {
        mode: activeClass.exam.toLowerCase() === 'language learning' ? 'language' : 'exam',
        exam: activeClass.exam,
        subject: activeClass.subject,
        topic: activeClass.topic || activeClass.title,
        language: nextLang,
        level: activeClass.level,
      },
      { fromSwitcher: true },
    );
  };

  const handleApplySwitcher = async () => {
    if (!effectiveSwSubject && !swTopic.trim()) {
      setSwitchError('Please pick a subject or enter a topic.');
      return;
    }
    if (!effectiveSwLanguage) {
      setSwitchError('Please choose or type a language.');
      return;
    }
    // Sync builder preferences with the user's new selection
    if (swUseCustomExam) {
      setUseCustomExam(true);
      setCustomExam(swCustomExam);
    } else {
      setUseCustomExam(false);
      setExam(swExam);
    }
    if (swUseCustomSubject) {
      setUseCustomSubject(true);
      setCustomSubject(swCustomSubject);
    } else {
      setUseCustomSubject(false);
      setSubject(swSubject);
    }
    userChangedLangRef.current = true;
    if (swUseCustomLanguage) {
      setUseCustomLanguage(true);
      setCustomLanguage(swCustomLanguage);
    } else {
      setUseCustomLanguage(false);
      setLanguage(swLanguage);
    }
    setLevel(swLevel);

    await requestAndOpenClass(
      {
        mode: effectiveSwExam.toLowerCase() === 'language learning' ? 'language' : 'exam',
        exam: effectiveSwExam,
        subject: effectiveSwSubject,
        topic: swTopic,
        language: effectiveSwLanguage,
        level: swLevel,
      },
      { fromSwitcher: true },
    );
  };

  const toggleModuleComplete = (moduleId: string) => {
    if (!activeClass) return;
    const prev = activeClass.completedModuleIds ?? [];
    const nextIds = prev.includes(moduleId)
      ? prev.filter((id) => id !== moduleId)
      : [...prev, moduleId];
    const updated: StudyClassDoc = { ...activeClass, completedModuleIds: nextIds };
    setActiveClass(updated);
    if (savedIdSet.has(activeClass.id)) {
      onUpdateClass(updated);
    } else if (!activeClass.isBuiltIn) {
      onSaveClass(updated);
    }
  };

  const openClass = (doc: StudyClassDoc, mode: 'video' | 'notes' = 'video') => {
    stopAudio();
    setAnswers({});
    setClassViewMode(mode);
    setActiveClass(doc);
    syncSwitcherFromClass(doc);
    setSwitcherOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const markModuleViewed = useCallback(
    (moduleId: string) => {
      setActiveClass((prev) => {
        if (!prev) return prev;
        const existing = prev.completedModuleIds ?? [];
        if (existing.includes(moduleId)) return prev;
        const updated: StudyClassDoc = {
          ...prev,
          completedModuleIds: [...existing, moduleId],
        };
        if (savedIdSet.has(prev.id)) {
          onUpdateClass(updated);
        }
        return updated;
      });
    },
    [savedIdSet, onUpdateClass],
  );

  // ACTIVE CLASSROOM VIEW
  if (activeClass) {
    const completedIds = activeClass.completedModuleIds ?? [];
    const progressPct =
      activeClass.modules.length > 0
        ? Math.round((completedIds.length / activeClass.modules.length) * 100)
        : 0;
    const isSaved = savedIdSet.has(activeClass.id);

    return (
      <div className="mx-auto max-w-4xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              stopAudio();
              setActiveClass(null);
            }}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--ink-muted)] transition hover:text-[var(--ink)]"
          >
            <ArrowLeft className="h-4 w-4" />
            All video classes
          </button>

          <div className="flex flex-wrap items-center gap-2">
            {/* Instant Language Dropdown */}
            <label className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--card)] px-2.5 shadow-sm">
              {switchingClass ? (
                <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[var(--acc)]" />
              ) : (
                <Globe className="h-3.5 w-3.5 shrink-0 text-[var(--acc)]" />
              )}
              <select
                aria-label="Switch class language"
                disabled={switchingClass}
                value={
                  allLanguages.some((l) => l.toLowerCase() === activeClass.language.toLowerCase())
                    ? allLanguages.find((l) => l.toLowerCase() === activeClass.language.toLowerCase())!
                    : CUSTOM_VALUE
                }
                onChange={(e) => void handleQuickLanguageSwitch(e.target.value)}
                className="bg-transparent pr-1 text-xs font-bold text-[var(--ink)] focus:outline-none disabled:opacity-60"
              >
                <optgroup label="Popular">
                  {POPULAR_LANGUAGES.map((lang) => (
                    <option key={lang} value={lang}>
                      {lang}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Indian Regional">
                  {REGIONAL_INDIAN_LANGUAGES.map((lang) => (
                    <option key={lang} value={lang}>
                      {lang}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Global">
                  {GLOBAL_LANGUAGES.map((lang) => (
                    <option key={lang} value={lang}>
                      {lang}
                    </option>
                  ))}
                </optgroup>
                <option value={CUSTOM_VALUE}>Other language…</option>
              </select>
            </label>

            {/* Change Exam / Subject / Language toggle */}
            <button
              type="button"
              onClick={() => {
                if (!switcherOpen) syncSwitcherFromClass(activeClass);
                setSwitcherOpen((prev) => !prev);
              }}
              aria-expanded={switcherOpen}
              className={`inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-bold shadow-sm transition ${
                switcherOpen
                  ? 'border-[var(--acc)] bg-[var(--acc)] text-[var(--on)]'
                  : 'border-[var(--line)] bg-[var(--card)] text-[var(--ink)] hover:border-[var(--acc)]'
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              Change Exam / Subject
            </button>

            {/* Video Class / Reading Notes Toggle */}
            <div className="inline-flex rounded-xl border border-[var(--line)] bg-[var(--card)] p-1 shadow-sm">
              <button
                type="button"
                onClick={() => {
                  stopAudio();
                  setClassViewMode('video');
                }}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                  classViewMode === 'video'
                    ? 'bg-[var(--acc)] text-[var(--on)]'
                    : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
                }`}
              >
                <Video className="h-3.5 w-3.5" />
                Video Class
              </button>
              <button
                type="button"
                onClick={() => setClassViewMode('notes')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                  classViewMode === 'notes'
                    ? 'bg-[var(--acc)] text-[var(--on)]'
                    : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
                }`}
              >
                <BookOpen className="h-3.5 w-3.5" />
                Reading Notes
              </button>
            </div>
          </div>
        </div>

        {/* Inline Switch Error */}
        {switchError && !switcherOpen && (
          <div className="flex items-start gap-2 rounded-xl border border-[var(--no-border)] bg-[var(--no)] px-3.5 py-2.5 text-xs font-medium text-[var(--no-ink)]">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{switchError}</span>
          </div>
        )}

        {/* Expandable Quick Switcher: Exam Type, Subject, Language & Level */}
        {switcherOpen && (
          <section className="premium-card rounded-2xl border border-[var(--acc)]/40 bg-[var(--card)] p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
              <div>
                <h2 className="text-sm font-bold text-[var(--ink)]">
                  Change Exam Type, Subject or Language
                </h2>
                <p className="text-xs text-[var(--ink-muted)]">
                  Switch this class to a new language, or jump straight to another exam and subject.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSwitcherOpen(false)}
                className="text-xs font-semibold text-[var(--ink-muted)] hover:text-[var(--ink)]"
              >
                Close
              </button>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {/* Exam Type */}
              <div className="space-y-1">
                <label htmlFor="sw-exam" className="text-[11px] font-semibold uppercase tracking-wide text-[var(--ink-muted)]">
                  Exam type
                </label>
                <select
                  id="sw-exam"
                  value={swUseCustomExam ? CUSTOM_VALUE : swExam}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val === CUSTOM_VALUE) {
                      setSwUseCustomExam(true);
                      return;
                    }
                    setSwUseCustomExam(false);
                    setSwExam(val);
                    const subs = getSubjectsForExam(val);
                    if (subs.length > 0) {
                      setSwUseCustomSubject(false);
                      setSwSubject(subs[0].name);
                      if (val.toLowerCase() !== activeClass.exam.toLowerCase()) {
                        setSwTopic('');
                      }
                    }
                  }}
                  className="h-10 w-full rounded-xl border border-[var(--line)] bg-[var(--card-subtle)] px-3 text-xs font-semibold text-[var(--ink)] focus:border-[var(--acc)] focus:outline-none"
                >
                  <optgroup label="Competitive Exams">
                    {competitiveExams.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="Boards & More">
                    {EXTRA_EXAMS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </optgroup>
                  <option value={CUSTOM_VALUE}>Custom exam…</option>
                </select>
                {swUseCustomExam && (
                  <input
                    value={swCustomExam}
                    onChange={(e) => setSwCustomExam(e.target.value)}
                    placeholder="Type exam name…"
                    className="h-9 w-full rounded-lg border border-[var(--line)] bg-[var(--card)] px-2.5 text-xs text-[var(--ink)] focus:border-[var(--acc)] focus:outline-none"
                  />
                )}
              </div>

              {/* Subject */}
              <div className="space-y-1">
                <label htmlFor="sw-subject" className="text-[11px] font-semibold uppercase tracking-wide text-[var(--ink-muted)]">
                  Subject
                </label>
                <select
                  id="sw-subject"
                  value={swUseCustomSubject ? CUSTOM_VALUE : swSubject}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val === CUSTOM_VALUE) {
                      setSwUseCustomSubject(true);
                      return;
                    }
                    setSwUseCustomSubject(false);
                    setSwSubject(val);
                    if (val.toLowerCase() !== activeClass.subject.toLowerCase()) {
                      setSwTopic('');
                    }
                  }}
                  className="h-10 w-full rounded-xl border border-[var(--line)] bg-[var(--card-subtle)] px-3 text-xs font-semibold text-[var(--ink)] focus:border-[var(--acc)] focus:outline-none"
                >
                  {swSubjectSuggestions.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                  <option value={CUSTOM_VALUE}>Custom subject…</option>
                </select>
                {swUseCustomSubject && (
                  <input
                    value={swCustomSubject}
                    onChange={(e) => setSwCustomSubject(e.target.value)}
                    placeholder="Type subject name…"
                    className="h-9 w-full rounded-lg border border-[var(--line)] bg-[var(--card)] px-2.5 text-xs text-[var(--ink)] focus:border-[var(--acc)] focus:outline-none"
                  />
                )}
              </div>

              {/* Language */}
              <div className="space-y-1">
                <label htmlFor="sw-language" className="text-[11px] font-semibold uppercase tracking-wide text-[var(--ink-muted)]">
                  Language
                </label>
                <select
                  id="sw-language"
                  value={swUseCustomLanguage ? CUSTOM_VALUE : swLanguage}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val === CUSTOM_VALUE) {
                      setSwUseCustomLanguage(true);
                      return;
                    }
                    setSwUseCustomLanguage(false);
                    setSwLanguage(val);
                  }}
                  className="h-10 w-full rounded-xl border border-[var(--line)] bg-[var(--card-subtle)] px-3 text-xs font-semibold text-[var(--ink)] focus:border-[var(--acc)] focus:outline-none"
                >
                  <optgroup label="Popular">
                    {POPULAR_LANGUAGES.map((lang) => (
                      <option key={lang} value={lang}>
                        {lang}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="Indian Regional">
                    {REGIONAL_INDIAN_LANGUAGES.map((lang) => (
                      <option key={lang} value={lang}>
                        {lang}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="Global">
                    {GLOBAL_LANGUAGES.map((lang) => (
                      <option key={lang} value={lang}>
                        {lang}
                      </option>
                    ))}
                  </optgroup>
                  <option value={CUSTOM_VALUE}>Other language…</option>
                </select>
                {swUseCustomLanguage && (
                  <input
                    value={swCustomLanguage}
                    onChange={(e) => setSwCustomLanguage(e.target.value)}
                    placeholder="Type any language…"
                    className="h-9 w-full rounded-lg border border-[var(--line)] bg-[var(--card)] px-2.5 text-xs text-[var(--ink)] focus:border-[var(--acc)] focus:outline-none"
                  />
                )}
              </div>

              {/* Level */}
              <div className="space-y-1">
                <label htmlFor="sw-level" className="text-[11px] font-semibold uppercase tracking-wide text-[var(--ink-muted)]">
                  Level
                </label>
                <select
                  id="sw-level"
                  value={swLevel}
                  onChange={(e) => setSwLevel(e.target.value as ClassLevel)}
                  className="h-10 w-full rounded-xl border border-[var(--line)] bg-[var(--card-subtle)] px-3 text-xs font-semibold text-[var(--ink)] focus:border-[var(--acc)] focus:outline-none"
                >
                  {CLASS_LEVELS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.id}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Quick Language Buttons */}
            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-[11px] font-semibold text-[var(--ink-muted)]">
                Quick language:
              </span>
              {POPULAR_LANGUAGES.map((lang) => {
                const selected = !swUseCustomLanguage && swLanguage === lang;
                return (
                  <button
                    key={lang}
                    type="button"
                    onClick={() => {
                      setSwUseCustomLanguage(false);
                      setSwLanguage(lang);
                    }}
                    className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                      selected
                        ? 'border-[var(--acc)] bg-[var(--acc)] text-[var(--on)]'
                        : 'border-[var(--line)] bg-[var(--card-subtle)] text-[var(--ink-muted)] hover:border-[var(--acc)] hover:text-[var(--ink)]'
                    }`}
                  >
                    {lang}
                  </button>
                );
              })}
            </div>

            <div className="mt-3 flex flex-col gap-3 border-t border-[var(--line)] pt-3 sm:flex-row sm:items-end">
              <div className="flex-1 space-y-1">
                <label htmlFor="sw-topic" className="text-[11px] font-semibold uppercase tracking-wide text-[var(--ink-muted)]">
                  Topic (keep same or edit)
                </label>
                <input
                  id="sw-topic"
                  value={swTopic}
                  onChange={(e) => setSwTopic(e.target.value)}
                  placeholder="Leave blank for core concepts of this subject…"
                  className="h-10 w-full rounded-xl border border-[var(--line)] bg-[var(--card-subtle)] px-3 text-xs text-[var(--ink)] focus:border-[var(--acc)] focus:outline-none"
                />
              </div>
              <button
                type="button"
                disabled={switchingClass}
                onClick={() => void handleApplySwitcher()}
                className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-xl bg-[var(--acc)] px-5 text-xs font-bold text-[var(--on)] shadow-sm transition hover:bg-[var(--acc-hover)] disabled:opacity-60"
              >
                {switchingClass ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Updating class…
                  </>
                ) : effectiveSwExam.toLowerCase() === activeClass.exam.toLowerCase() &&
                  effectiveSwSubject.toLowerCase() === activeClass.subject.toLowerCase() ? (
                  <>
                    <RefreshCw className="h-3.5 w-3.5" />
                    Regenerate in {effectiveSwLanguage || 'selected language'}
                  </>
                ) : (
                  <>
                    <Video className="h-3.5 w-3.5" />
                    Switch Video Class
                  </>
                )}
              </button>
            </div>

            {switchError && (
              <div className="mt-3 flex items-start gap-2 rounded-xl border border-[var(--no-border)] bg-[var(--no)] px-3 py-2 text-xs font-medium text-[var(--no-ink)]">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{switchError}</span>
              </div>
            )}
          </section>
        )}

        {/* Visual Narrated Video Class Stage */}
        {classViewMode === 'video' && (
          <ClassVideoPlayer
            classDoc={activeClass}
            volume={volume}
            onVolumeChange={setVolume}
            onModuleViewed={markModuleViewed}
          />
        )}

        {/* Lesson Hero Card */}
        <section className="premium-card rounded-2xl border border-[var(--line)] bg-[var(--card)] p-5 sm:p-7">
          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
            <span className="rounded-lg bg-[var(--card-subtle)] px-2.5 py-1 text-[var(--acc)]">
              {activeClass.exam}
            </span>
            <span className="rounded-lg bg-[var(--gold-soft)] px-2.5 py-1 text-[var(--gold)]">
              {activeClass.level}
            </span>
            <span className="inline-flex items-center gap-1 rounded-lg border border-[var(--line)] px-2.5 py-1 text-[var(--ink-muted)]">
              <Globe className="h-3 w-3" />
              {activeClass.language}
            </span>
            <span className="inline-flex items-center gap-1 text-[var(--ink-muted)]">
              <Clock className="h-3.5 w-3.5" />
              {activeClass.estimatedMinutes} min class
            </span>
          </div>

          <h1 className="mt-3 font-display text-2xl font-bold text-[var(--ink)] sm:text-3xl">
            {activeClass.title}
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-[var(--ink-muted)] sm:text-base">
            {activeClass.summary}
          </p>

          {/* Progress Bar */}
          <div className="mt-5">
            <div className="mb-1.5 flex items-center justify-between text-xs font-semibold">
              <span className="text-[var(--ink-muted)]">Class progress</span>
              <span className="text-[var(--acc)] tabular-nums">
                {completedIds.length}/{activeClass.modules.length} chapters ({progressPct}%)
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--card-subtle)]">
              <div
                className="h-full rounded-full bg-[var(--acc)] transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>

          {/* Action Toolbar + Audio Pause/Resume & Volume */}
          <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-[var(--line)] pt-4">
            <button
              type="button"
              onClick={() => void handleListenClass(activeClass)}
              className={`inline-flex h-9 items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold transition ${
                speaking
                  ? 'border border-[var(--no-border)] bg-[var(--no)] text-[var(--no-ink)]'
                  : 'bg-[var(--acc)] text-[var(--on)] hover:bg-[var(--acc-hover)]'
              }`}
            >
              {loadingAudio ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : speaking ? (
                <Square className="h-3 w-3 fill-current" />
              ) : audioPaused ? (
                <Play className="h-3.5 w-3.5 fill-current" />
              ) : (
                <Volume2 className="h-3.5 w-3.5" />
              )}
              {loadingAudio
                ? 'Preparing audio…'
                : speaking
                  ? 'Stop Audio'
                  : audioPaused
                    ? 'Resume Audio'
                    : 'Listen to Class'}
            </button>

            {(speaking || audioPaused) && !loadingAudio && (
              <button
                type="button"
                onClick={handlePauseResumeAudio}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[var(--gold)] bg-[var(--gold-soft)] px-3 text-xs font-bold text-[var(--gold)] transition hover:opacity-90"
              >
                {audioPaused ? (
                  <>
                    <Play className="h-3.5 w-3.5 fill-current" />
                    Resume
                  </>
                ) : (
                  <>
                    <Pause className="h-3.5 w-3.5 fill-current" />
                    Pause
                  </>
                )}
              </button>
            )}

            <div className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--card-subtle)] px-2.5">
              <button
                type="button"
                onClick={() =>
                  setVolume((prev) => (prev > 0 ? 0 : lastNonZeroVolumeRef.current || 1))
                }
                aria-label="Toggle lecture mute"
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
                onChange={(e) => setVolume(Number.parseFloat(e.target.value))}
                aria-label="Class audio volume"
                className="h-1.5 w-16 cursor-pointer accent-[var(--acc)]"
              />
              <span className="font-mono-num w-8 text-right text-[10px] font-bold text-[var(--ink-muted)]">
                {Math.round(volume * 100)}%
              </span>
            </div>

            {!isSaved && (
              <button
                type="button"
                onClick={() => onSaveClass(activeClass)}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--card)] px-3 text-xs font-semibold text-[var(--ink)] hover:border-[var(--acc)]"
              >
                <Bookmark className="h-3.5 w-3.5" />
                Save Class
              </button>
            )}
            {isSaved && (
              <span className="inline-flex h-9 items-center gap-1 rounded-xl border border-[var(--ok-border)] bg-[var(--ok)] px-3 text-xs font-semibold text-[var(--ok-ink)]">
                <BookmarkCheck className="h-3.5 w-3.5" />
                Saved
              </span>
            )}

            <button
              type="button"
              onClick={() => onUseForQuiz(classToText(activeClass))}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--card)] px-3 text-xs font-semibold text-[var(--ink)] hover:border-[var(--acc)]"
            >
              <Sparkles className="h-3.5 w-3.5 text-[var(--gold)]" />
              Turn into Quiz
            </button>

            <button
              type="button"
              onClick={() => onAskTutor(classToText(activeClass))}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--card)] px-3 text-xs font-semibold text-[var(--ink)] hover:border-[var(--acc)]"
            >
              <MessageSquare className="h-3.5 w-3.5 text-[var(--acc)]" />
              Ask Tutor
            </button>

            <DownloadMenu
              label="Download"
              options={[
                {
                  id: 'pdf',
                  label: 'Class Notes (PDF)',
                  ext: '.pdf',
                  onSelect: () =>
                    downloadPdf(
                      `${slugifyFilename(activeClass.title)}.pdf`,
                      activeClass.title,
                      `${activeClass.exam} · ${activeClass.subject} · ${activeClass.language}`,
                      classToText(activeClass),
                    ),
                },
                {
                  id: 'png',
                  label: 'Summary Card (PNG)',
                  ext: '.png',
                  onSelect: () =>
                    downloadDocumentAsImage(
                      `${slugifyFilename(activeClass.title)}.png`,
                      activeClass.title,
                      `${activeClass.exam} · ${activeClass.language}`,
                      classToText(activeClass),
                      'png',
                    ),
                },
                {
                  id: 'txt',
                  label: 'Plain Text',
                  ext: '.txt',
                  onSelect: () =>
                    downloadTextFile(`${slugifyFilename(activeClass.title)}.txt`, classToText(activeClass)),
                },
              ]}
            />
          </div>
        </section>

        {/* Learning Goals */}
        {activeClass.learningGoals.length > 0 && (
          <section className="rounded-2xl border border-[var(--line)] bg-[var(--card-subtle)] p-4 sm:p-5">
            <h2 className="flex items-center gap-2 text-sm font-bold text-[var(--ink)]">
              <Target className="h-4 w-4 text-[var(--acc)]" />
              What you will understand in this class
            </h2>
            <ul className="mt-2.5 grid gap-2 sm:grid-cols-2">
              {activeClass.learningGoals.map((goal, idx) => (
                <li key={idx} className="flex items-start gap-2 text-xs leading-relaxed text-[var(--ink)] sm:text-sm">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--good)]" />
                  <span>{goal}</span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* Step-by-Step Class Modules */}
        <div className="space-y-4">
          {activeClass.modules.map((mod) => {
            const done = completedIds.includes(mod.id);
            return (
              <article
                key={mod.id}
                className={`premium-card rounded-2xl border bg-[var(--card)] p-5 transition sm:p-6 ${
                  done ? 'border-[var(--ok-border)]' : 'border-[var(--line)]'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <h2 className="font-display text-xl font-bold text-[var(--ink)]">
                    {mod.heading}
                  </h2>
                  <button
                    type="button"
                    onClick={() => toggleModuleComplete(mod.id)}
                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                      done
                        ? 'border-[var(--ok-border)] bg-[var(--ok)] text-[var(--ok-ink)]'
                        : 'border-[var(--line)] bg-[var(--card-subtle)] text-[var(--ink-muted)] hover:border-[var(--acc)] hover:text-[var(--ink)]'
                    }`}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {done ? 'Understood' : 'Mark understood'}
                  </button>
                </div>

                <p className="mt-3 text-sm leading-relaxed text-[var(--ink)] sm:text-[15px]">
                  {mod.explanation}
                </p>

                {mod.keyPoints.length > 0 && (
                  <ul className="mt-4 space-y-1.5">
                    {mod.keyPoints.map((kp, idx) => (
                      <li key={idx} className="flex items-start gap-2 text-xs leading-relaxed text-[var(--ink)] sm:text-sm">
                        <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--acc)]" />
                        <span>{kp}</span>
                      </li>
                    ))}
                  </ul>
                )}

                {mod.analogy && (
                  <div className="mt-4 rounded-xl border border-[var(--line)] bg-[var(--card-subtle)] p-3.5">
                    <p className="flex items-center gap-1.5 text-xs font-bold text-[var(--acc)]">
                      <Lightbulb className="h-3.5 w-3.5" />
                      Easy Real-Life Example
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-[var(--ink)] sm:text-sm">
                      {mod.analogy}
                    </p>
                  </div>
                )}

                {mod.formulaOrTrick && (
                  <div className="mt-3 rounded-xl border border-[var(--gold)]/35 bg-[var(--gold-soft)] p-3.5">
                    <p className="text-xs font-bold text-[var(--gold)]">Memory Trick / Key Rule</p>
                    <p className="mt-1 text-xs font-medium leading-relaxed text-[var(--ink)] sm:text-sm">
                      {mod.formulaOrTrick}
                    </p>
                  </div>
                )}
              </article>
            );
          })}
        </div>

        {/* Exam Tips */}
        {activeClass.examTips.length > 0 && (
          <section className="rounded-2xl border border-[var(--gold)]/40 bg-[var(--gold-soft)] p-5">
            <h2 className="text-sm font-bold text-[var(--gold)]">
              Exam Tips & Mistakes to Avoid
            </h2>
            <ul className="mt-2.5 space-y-2">
              {activeClass.examTips.map((tip, idx) => (
                <li key={idx} className="flex items-start gap-2 text-xs leading-relaxed text-[var(--ink)] sm:text-sm">
                  <span className="font-bold text-[var(--gold)]">{idx + 1}.</span>
                  <span>{tip}</span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* Built-in Quick Understanding Check */}
        {activeClass.quickCheck.length > 0 && (
          <section className="premium-card rounded-2xl border border-[var(--line)] bg-[var(--card)] p-5 sm:p-6">
            <h2 className="font-display text-xl font-bold text-[var(--ink)]">
              Quick Understanding Check
            </h2>
            <p className="mt-1 text-xs text-[var(--ink-muted)]">
              Test what you just learned right inside this class.
            </p>

            <div className="mt-4 space-y-5">
              {activeClass.quickCheck.map((q, qIdx) => {
                const chosen = answers[qIdx];
                const answered = chosen !== undefined;
                const isCorrect = chosen === q.answer;
                return (
                  <div key={qIdx} className="space-y-2.5 border-t border-[var(--line)] pt-4 first:border-t-0 first:pt-0">
                    <p className="text-sm font-semibold text-[var(--ink)]">
                      {qIdx + 1}. {q.q}
                    </p>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {q.options.map((opt, optIdx) => {
                        let cls = 'border-[var(--line)] bg-[var(--card-subtle)] text-[var(--ink)] hover:border-[var(--acc)]';
                        if (answered) {
                          if (optIdx === q.answer) {
                            cls = 'border-[var(--ok-border)] bg-[var(--ok)] text-[var(--ok-ink)]';
                          } else if (optIdx === chosen) {
                            cls = 'border-[var(--no-border)] bg-[var(--no)] text-[var(--no-ink)]';
                          } else {
                            cls = 'border-[var(--line)] bg-[var(--card-subtle)] text-[var(--ink-muted)] opacity-70';
                          }
                        }
                        return (
                          <button
                            key={optIdx}
                            type="button"
                            onClick={() => setAnswers((prev) => ({ ...prev, [qIdx]: optIdx }))}
                            className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-left text-xs font-medium transition sm:text-sm ${cls}`}
                          >
                            <span className="font-bold">{String.fromCharCode(65 + optIdx)}.</span>
                            <span>{opt}</span>
                          </button>
                        );
                      })}
                    </div>
                    {answered && (
                      <div
                        className={`flex items-start gap-2 rounded-xl border px-3 py-2 text-xs leading-relaxed ${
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
                        <span>{q.why}</span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        )}
      </div>
    );
  }

  // CLASS BUILDER & LIBRARY VIEW
  return (
    <div className="mx-auto max-w-5xl space-y-8">
      <section className="text-center">
        <h1 className="font-display text-3xl font-bold tracking-tight text-[var(--ink)] sm:text-4xl">
          {builderMode === 'language'
            ? 'Learn Any Language with AI'
            : 'Free Classes for Every Exam'}
        </h1>
        <p className="mx-auto mt-2 max-w-2xl text-sm text-[var(--ink-muted)] sm:text-base">
          {builderMode === 'language'
            ? 'Master pronunciation, native scripts, everyday dialogues, grammar, and exam prep in any world or regional language — explained in the language you already know.'
            : 'Learn any subject, for any exam, in your preferred language — explained step-by-step with real-life examples, pauseable video playback, and quick checks.'}
        </p>

        {/* Mode Switcher: Exam Classes vs Learn a Language */}
        <div className="mt-5 inline-flex rounded-2xl border border-[var(--line)] bg-[var(--card)] p-1 shadow-sm">
          <button
            type="button"
            onClick={() => {
              setBuilderMode('exam');
              setError('');
            }}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold transition sm:text-sm ${
              builderMode === 'exam'
                ? 'bg-[var(--acc)] text-[var(--on)]'
                : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
            }`}
          >
            <Video className="h-4 w-4" />
            Exam & Subject Classes
          </button>
          <button
            type="button"
            onClick={() => {
              setBuilderMode('language');
              setError('');
            }}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold transition sm:text-sm ${
              builderMode === 'language'
                ? 'bg-[var(--acc)] text-[var(--on)]'
                : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
            }`}
          >
            <Languages className="h-4 w-4" />
            Learn a Language
          </button>
        </div>
      </section>

      {/* Learn a Language Studio */}
      {builderMode === 'language' && (
        <section className="premium-card rounded-2xl border border-[var(--line)] bg-[var(--card)] p-5 sm:p-7">
          <div className="grid gap-4 sm:grid-cols-2">
            {/* Target Language to Learn */}
            <div className="space-y-1.5">
              <label htmlFor="learn-target-lang" className="text-xs font-semibold uppercase tracking-wide text-[var(--ink-muted)]">
                Language you want to learn
              </label>
              <select
                id="learn-target-lang"
                value={useCustomTargetLang ? CUSTOM_VALUE : targetLang}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val === CUSTOM_VALUE) {
                    setUseCustomTargetLang(true);
                    return;
                  }
                  setUseCustomTargetLang(false);
                  setTargetLang(val);
                }}
                className="h-11 w-full rounded-xl border border-[var(--line)] bg-[var(--card-subtle)] px-3.5 text-sm font-medium text-[var(--ink)] focus:border-[var(--acc)] focus:outline-none"
              >
                <optgroup label="Popular to Learn">
                  {['Spanish', 'Japanese', 'Korean', 'French', 'German', 'English', 'Hindi', 'Chinese (Mandarin)', 'Arabic', 'Italian', 'Portuguese', 'Russian'].map((lang) => (
                    <option key={lang} value={lang}>
                      {lang}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Indian Languages">
                  {['Tamil', 'Telugu', 'Bengali', 'Marathi', 'Gujarati', 'Kannada', 'Malayalam', 'Punjabi', 'Odia', 'Urdu', 'Assamese', 'Nepali', 'Sanskrit'].map((lang) => (
                    <option key={lang} value={lang}>
                      {lang}
                    </option>
                  ))}
                </optgroup>
                <option value={CUSTOM_VALUE}>Any other language (type custom)…</option>
              </select>
              {useCustomTargetLang && (
                <input
                  value={customTargetLang}
                  onChange={(e) => setCustomTargetLang(e.target.value)}
                  placeholder="e.g., Turkish, Swahili, Thai, Vietnamese, Greek, Dutch..."
                  className="h-10 w-full rounded-xl border border-[var(--line)] bg-[var(--card)] px-3 text-sm text-[var(--ink)] focus:border-[var(--acc)] focus:outline-none"
                />
              )}
            </div>

            {/* Home / Explanation Language */}
            <div className="space-y-1.5">
              <label htmlFor="learn-home-lang" className="text-xs font-semibold uppercase tracking-wide text-[var(--ink-muted)]">
                Explain everything in (your language)
              </label>
              <select
                id="learn-home-lang"
                value={useCustomLanguage ? CUSTOM_VALUE : language}
                onChange={(e) => {
                  const val = e.target.value;
                  userChangedLangRef.current = true;
                  if (val === CUSTOM_VALUE) {
                    setUseCustomLanguage(true);
                    return;
                  }
                  setUseCustomLanguage(false);
                  setLanguage(val);
                }}
                className="h-11 w-full rounded-xl border border-[var(--line)] bg-[var(--card-subtle)] px-3.5 text-sm font-medium text-[var(--ink)] focus:border-[var(--acc)] focus:outline-none"
              >
                <optgroup label="Popular">
                  {POPULAR_LANGUAGES.map((lang) => (
                    <option key={lang} value={lang}>
                      {lang}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Indian Regional">
                  {REGIONAL_INDIAN_LANGUAGES.map((lang) => (
                    <option key={lang} value={lang}>
                      {lang}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Global Languages">
                  {GLOBAL_LANGUAGES.map((lang) => (
                    <option key={lang} value={lang}>
                      {lang}
                    </option>
                  ))}
                </optgroup>
                <option value={CUSTOM_VALUE}>Other / Custom language…</option>
              </select>
              {useCustomLanguage && (
                <input
                  value={customLanguage}
                  onChange={(e) => setCustomLanguage(e.target.value)}
                  placeholder="Type your preferred explanation language…"
                  className="h-10 w-full rounded-xl border border-[var(--line)] bg-[var(--card)] px-3 text-sm text-[var(--ink)] focus:border-[var(--acc)] focus:outline-none"
                />
              )}
            </div>
          </div>

          {/* Learning Goal / Focus */}
          <div className="mt-4 space-y-2">
            <label htmlFor="learn-goal" className="text-xs font-semibold uppercase tracking-wide text-[var(--ink-muted)]">
              What do you want to learn today?
            </label>
            <input
              id="learn-goal"
              value={langGoal}
              onChange={(e) => setLangGoal(e.target.value)}
              placeholder="e.g., Greetings, ordering food, verb tenses, job interviews..."
              className="h-11 w-full rounded-xl border border-[var(--line)] bg-[var(--card-subtle)] px-3.5 text-sm text-[var(--ink)] focus:border-[var(--acc)] focus:outline-none"
            />
            <div className="flex flex-wrap gap-1.5">
              {LANGUAGE_GOALS.map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => setLangGoal(g)}
                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                    langGoal === g
                      ? 'border-[var(--acc)] bg-[var(--acc)] text-[var(--on)]'
                      : 'border-[var(--line)] bg-[var(--card-subtle)] text-[var(--ink-muted)] hover:border-[var(--acc)] hover:text-[var(--ink)]'
                  }`}
                >
                  {g}
                </button>
              ))}
            </div>
          </div>

          {/* Language Level Picker */}
          <div className="mt-5">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--ink-muted)]">
              Your current level in {effectiveTargetLang || 'this language'}
            </p>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {LANGUAGE_LEVELS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setLevel(opt.id)}
                  className={`rounded-xl border p-2.5 text-left transition ${
                    level === opt.id
                      ? 'border-[var(--acc)] bg-[var(--card-subtle)] ring-1 ring-[var(--acc)]'
                      : 'border-[var(--line)] bg-[var(--card)] hover:border-[var(--acc)]/60'
                  }`}
                >
                  <p className="text-xs font-bold text-[var(--ink)]">{opt.label}</p>
                  <p className="mt-0.5 text-[11px] text-[var(--ink-muted)]">{opt.desc}</p>
                </button>
              ))}
            </div>
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--line)] pt-4">
            <p className="text-xs font-medium text-[var(--ink-muted)]">
              Includes native script, phonetic pronunciation, mini-dialogue, pauseable video & quiz
            </p>
            <button
              type="button"
              onClick={() => void handleGenerateClass()}
              disabled={generating}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--acc)] px-6 py-2.5 text-sm font-semibold text-[var(--on)] shadow-sm transition hover:bg-[var(--acc-hover)] disabled:opacity-60 sm:w-auto"
            >
              {generating ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Preparing language class…
                </>
              ) : (
                <>
                  <Languages className="h-4 w-4" />
                  Teach Me {effectiveTargetLang || 'This Language'}
                </>
              )}
            </button>
          </div>

          {error && (
            <div className="mt-4 flex items-start gap-2 rounded-xl border border-[var(--no-border)] bg-[var(--no)] px-3.5 py-2.5 text-xs font-medium text-[var(--no-ink)]">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}
        </section>
      )}

      {/* Class Generator Card (Exam & Subject Mode) */}
      {builderMode === 'exam' && (
      <section className="premium-card rounded-2xl border border-[var(--line)] bg-[var(--card)] p-5 sm:p-7">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {/* Exam Type Dropdown */}
          <div className="space-y-1.5">
            <label htmlFor="class-exam" className="text-xs font-semibold uppercase tracking-wide text-[var(--ink-muted)]">
              Exam type
            </label>
            <select
              id="class-exam"
              value={useCustomExam ? CUSTOM_VALUE : exam}
              onChange={(e) => {
                const next = e.target.value;
                if (next === CUSTOM_VALUE) {
                  setUseCustomExam(true);
                  return;
                }
                setUseCustomExam(false);
                setExam(next);
                const subs = getSubjectsForExam(next);
                if (subs.length > 0) {
                  setUseCustomSubject(false);
                  setSubject(subs[0].name);
                }
              }}
              className="h-11 w-full rounded-xl border border-[var(--line)] bg-[var(--card-subtle)] px-3.5 text-sm font-medium text-[var(--ink)] focus:border-[var(--acc)] focus:outline-none"
            >
              <optgroup label="Competitive Exams">
                {competitiveExams.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </optgroup>
              <optgroup label="Boards, University & More">
                {EXTRA_EXAMS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </optgroup>
              <option value={CUSTOM_VALUE}>Other / Custom exam…</option>
            </select>
            {useCustomExam && (
              <input
                value={customExam}
                onChange={(e) => setCustomExam(e.target.value)}
                placeholder="Type your exam name (e.g. SAT, GRE, State Board)"
                className="h-10 w-full rounded-xl border border-[var(--line)] bg-[var(--card)] px-3 text-sm text-[var(--ink)] focus:border-[var(--acc)] focus:outline-none"
              />
            )}
          </div>

          {/* Subject Dropdown */}
          <div className="space-y-1.5">
            <label htmlFor="class-subject" className="text-xs font-semibold uppercase tracking-wide text-[var(--ink-muted)]">
              Subject
            </label>
            <select
              id="class-subject"
              value={useCustomSubject ? CUSTOM_VALUE : subject}
              onChange={(e) => {
                const next = e.target.value;
                if (next === CUSTOM_VALUE) {
                  setUseCustomSubject(true);
                  return;
                }
                setUseCustomSubject(false);
                setSubject(next);
              }}
              className="h-11 w-full rounded-xl border border-[var(--line)] bg-[var(--card-subtle)] px-3.5 text-sm font-medium text-[var(--ink)] focus:border-[var(--acc)] focus:outline-none"
            >
              {subjectSuggestions.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
              <option value={CUSTOM_VALUE}>Other / Custom subject…</option>
            </select>
            {useCustomSubject && (
              <input
                value={customSubject}
                onChange={(e) => setCustomSubject(e.target.value)}
                placeholder="Type any subject (e.g. Psychology, Law, Coding)"
                className="h-10 w-full rounded-xl border border-[var(--line)] bg-[var(--card)] px-3 text-sm text-[var(--ink)] focus:border-[var(--acc)] focus:outline-none"
              />
            )}
          </div>

          {/* Language Dropdown */}
          <div className="space-y-1.5">
            <label htmlFor="class-language" className="text-xs font-semibold uppercase tracking-wide text-[var(--ink-muted)]">
              Language
            </label>
            <select
              id="class-language"
              value={useCustomLanguage ? CUSTOM_VALUE : language}
              onChange={(e) => {
                const next = e.target.value;
                userChangedLangRef.current = true;
                if (next === CUSTOM_VALUE) {
                  setUseCustomLanguage(true);
                  return;
                }
                setUseCustomLanguage(false);
                setLanguage(next);
              }}
              className="h-11 w-full rounded-xl border border-[var(--line)] bg-[var(--card-subtle)] px-3.5 text-sm font-medium text-[var(--ink)] focus:border-[var(--acc)] focus:outline-none"
            >
              <optgroup label="Popular">
                {POPULAR_LANGUAGES.map((lang) => (
                  <option key={lang} value={lang}>
                    {lang}
                  </option>
                ))}
              </optgroup>
              <optgroup label="Indian Regional">
                {REGIONAL_INDIAN_LANGUAGES.map((lang) => (
                  <option key={lang} value={lang}>
                    {lang}
                  </option>
                ))}
              </optgroup>
              <optgroup label="Global Languages">
                {GLOBAL_LANGUAGES.map((lang) => (
                  <option key={lang} value={lang}>
                    {lang}
                  </option>
                ))}
              </optgroup>
              <option value={CUSTOM_VALUE}>Other / Custom language…</option>
            </select>
            {useCustomLanguage && (
              <input
                value={customLanguage}
                onChange={(e) => setCustomLanguage(e.target.value)}
                placeholder="Type any language (e.g. Sindhi, Swahili, Bhojpuri)"
                className="h-10 w-full rounded-xl border border-[var(--line)] bg-[var(--card)] px-3 text-sm text-[var(--ink)] focus:border-[var(--acc)] focus:outline-none"
              />
            )}
          </div>
        </div>

        {/* One-tap popular language selector */}
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          <span className="mr-1 inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--ink-muted)]">
            <Globe className="h-3.5 w-3.5 text-[var(--acc)]" />
            Quick language:
          </span>
          {POPULAR_LANGUAGES.map((lang) => {
            const active = !useCustomLanguage && language === lang;
            return (
              <button
                key={lang}
                type="button"
                onClick={() => {
                  userChangedLangRef.current = true;
                  setUseCustomLanguage(false);
                  setLanguage(lang);
                }}
                className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                  active
                    ? 'border-[var(--acc)] bg-[var(--acc)] text-[var(--on)]'
                    : 'border-[var(--line)] bg-[var(--card-subtle)] text-[var(--ink-muted)] hover:border-[var(--acc)] hover:text-[var(--ink)]'
                }`}
              >
                {lang}
              </button>
            );
          })}
        </div>

        <div className="mt-4 space-y-1.5">
          <label htmlFor="class-topic" className="text-xs font-semibold uppercase tracking-wide text-[var(--ink-muted)]">
            Chapter or topic (optional)
          </label>
          <input
            id="class-topic"
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            placeholder="e.g., Fundamental Rights, Photosynthesis, Quadratic Equations, GIS..."
            className="h-11 w-full rounded-xl border border-[var(--line)] bg-[var(--card-subtle)] px-3.5 text-sm text-[var(--ink)] focus:border-[var(--acc)] focus:outline-none"
          />
          {topicSuggestions.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {topicSuggestions.slice(0, 5).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTopic(t)}
                  className="rounded-lg border border-[var(--line)] bg-[var(--card)] px-2.5 py-1 text-[11px] font-semibold text-[var(--ink-muted)] transition hover:border-[var(--acc)] hover:text-[var(--ink)]"
                >
                  {t}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Understanding Level Picker */}
        <div className="mt-5">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--ink-muted)]">
            How easy should the explanation be?
          </p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {CLASS_LEVELS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setLevel(opt.id)}
                className={`rounded-xl border p-2.5 text-left transition ${
                  level === opt.id
                    ? 'border-[var(--acc)] bg-[var(--card-subtle)] ring-1 ring-[var(--acc)]'
                    : 'border-[var(--line)] bg-[var(--card)] hover:border-[var(--acc)]/60'
                }`}
              >
                <p className="text-xs font-bold text-[var(--ink)]">{opt.id}</p>
                <p className="mt-0.5 text-[11px] text-[var(--ink-muted)]">{opt.desc}</p>
              </button>
            ))}
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--line)] pt-4">
          <p className="text-xs font-medium text-[var(--ink-muted)]">
            Free & open to everyone · Includes examples, audio lecture & quick check quiz
          </p>
          <button
            type="button"
            onClick={() => void handleGenerateClass()}
            disabled={generating}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--acc)] px-6 py-2.5 text-sm font-semibold text-[var(--on)] shadow-sm transition hover:bg-[var(--acc-hover)] disabled:opacity-60 sm:w-auto"
          >
            {generating ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Preparing video class…
              </>
            ) : (
              <>
                <Video className="h-4 w-4" />
                Start Video Class
              </>
            )}
          </button>
        </div>

        {error && (
          <div className="mt-4 flex items-start gap-2 rounded-xl border border-[var(--no-border)] bg-[var(--no)] px-3.5 py-2.5 text-xs font-medium text-[var(--no-ink)]">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
      </section>
      )}

      {/* Search & Filter Bar for Starter & Saved Classes */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-2xl font-bold text-[var(--ink)]">
          Browse Classes
        </h2>
        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <select
            aria-label="Filter classes by exam type"
            value={filterExam}
            onChange={(e) => setFilterExam(e.target.value)}
            className="h-9 rounded-xl border border-[var(--line)] bg-[var(--card)] px-3 text-xs font-semibold text-[var(--ink)] focus:border-[var(--acc)] focus:outline-none"
          >
            <option value="All">All Exams</option>
            {browseExamOptions.map((ex) => (
              <option key={ex} value={ex}>
                {ex}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter classes by language"
            value={filterLanguage}
            onChange={(e) => setFilterLanguage(e.target.value)}
            className="h-9 rounded-xl border border-[var(--line)] bg-[var(--card)] px-3 text-xs font-semibold text-[var(--ink)] focus:border-[var(--acc)] focus:outline-none"
          >
            <option value="All">All Languages</option>
            {browseLanguageOptions.map((lang) => (
              <option key={lang} value={lang}>
                {lang}
              </option>
            ))}
          </select>

          <div className="flex flex-1 items-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--card)] px-3 py-2 sm:w-60 sm:flex-none">
            <Search className="h-4 w-4 shrink-0 text-[var(--ink-muted)]" />
            <input
              type="text"
              value={libraryFilter}
              onChange={(e) => setLibraryFilter(e.target.value)}
              placeholder="Search topic or subject..."
              className="w-full bg-transparent text-xs text-[var(--ink)] placeholder:text-[var(--ink-muted)] focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* Saved Classes */}
      {filteredSaved.length > 0 && (
        <section className="space-y-3">
          <p className="text-xs font-bold uppercase tracking-wide text-[var(--acc)]">
            Your Saved Classes ({filteredSaved.length})
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            {filteredSaved.map((doc) => {
              const doneCount = doc.completedModuleIds?.length ?? 0;
              return (
                <div
                  key={doc.id}
                  className="premium-card premium-card-hover flex flex-col justify-between rounded-2xl border border-[var(--line)] bg-[var(--card)] p-4"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <span className="rounded-md bg-[var(--card-subtle)] px-2 py-0.5 text-[10px] font-bold text-[var(--acc)]">
                        {doc.exam} · {doc.language}
                      </span>
                      <button
                        type="button"
                        onClick={() => onDeleteClass(doc.id)}
                        aria-label="Delete saved class"
                        className="text-[var(--ink-muted)] hover:text-[var(--no-ink)]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <h3 className="mt-2 text-base font-bold text-[var(--ink)]">{doc.title}</h3>
                    <p className="mt-1 line-clamp-2 text-xs text-[var(--ink-muted)]">{doc.summary}</p>
                  </div>
                  <div className="mt-4 flex items-center justify-between gap-2 border-t border-[var(--line)] pt-3">
                    <span className="text-[11px] font-semibold text-[var(--ink-muted)]">
                      {doneCount}/{doc.modules.length} chapters done · {doc.level}
                    </span>
                    <button
                      type="button"
                      onClick={() => openClass(doc, 'video')}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--acc)] px-3 py-1.5 text-xs font-semibold text-[var(--on)] hover:bg-[var(--acc-hover)]"
                    >
                      <Play className="h-3 w-3 fill-current" />
                      Watch Video
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Built-in Offline Starter Classes */}
      {filteredStarter.length > 0 && (
        <section className="space-y-3">
          <p className="text-xs font-bold uppercase tracking-wide text-[var(--gold)]">
            Instant Starter Classes (Works Offline)
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            {filteredStarter.map((doc) => (
              <div
                key={doc.id}
                className="premium-card premium-card-hover flex flex-col justify-between rounded-2xl border border-[var(--line)] bg-[var(--card)] p-4"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-bold">
                    <span className="rounded-md bg-[var(--card-subtle)] px-2 py-0.5 text-[var(--acc)]">
                      {doc.exam}
                    </span>
                    <span className="rounded-md bg-[var(--gold-soft)] px-2 py-0.5 text-[var(--gold)]">
                      {doc.language}
                    </span>
                    <span className="text-[var(--ink-muted)]">{doc.level}</span>
                  </div>
                  <h3 className="mt-2 text-base font-bold text-[var(--ink)]">{doc.title}</h3>
                  <p className="mt-1 line-clamp-2 text-xs text-[var(--ink-muted)]">{doc.summary}</p>
                </div>
                <div className="mt-4 flex items-center justify-between gap-2 border-t border-[var(--line)] pt-3">
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--ink-muted)]">
                    <BookOpen className="h-3.5 w-3.5" />
                    {doc.modules.length} chapters · {doc.estimatedMinutes} min
                  </span>
                  <button
                    type="button"
                    onClick={() => openClass(doc, 'video')}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--acc)] px-3 py-1.5 text-xs font-semibold text-[var(--on)] hover:bg-[var(--acc-hover)]"
                  >
                    <Play className="h-3 w-3 fill-current" />
                    Watch Video
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {filteredStarter.length === 0 && filteredSaved.length === 0 && (
        <section className="rounded-2xl border border-dashed border-[var(--line)] bg-[var(--card-subtle)] px-5 py-8 text-center">
          <p className="text-sm font-bold text-[var(--ink)]">
            No saved or starter classes match these filters yet.
          </p>
          <p className="mt-1 text-xs text-[var(--ink-muted)]">
            Use the builder above to create this exact video class in seconds, or clear filters to browse all classes.
          </p>
          <button
            type="button"
            onClick={() => {
              setFilterExam('All');
              setFilterLanguage('All');
              setLibraryFilter('');
            }}
            className="mt-4 inline-flex h-9 items-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--card)] px-4 text-xs font-bold text-[var(--ink)] hover:border-[var(--acc)]"
          >
            Reset filters
          </button>
        </section>
      )}
    </div>
  );
}
