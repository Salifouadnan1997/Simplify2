import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { pool, adminPool } from './index.ts';
import {
  generateQuizFromText,
  parseDocumentIntoSections,
  type GeneratedQuizQuestion,
  type QuizDifficulty,
  type QuizQuestionType,
  type QuizQuestionTypeMode,
  type QuizLanguage,
} from '../utils/quizGeneratorEngine.ts';
import {
  generateStudyGuideFromText,
  generateFlashcardsFromText,
  extractReadableTextFromSmartDocument,
  type StudyGuideChapterSection,
  type StudyGuideConcept,
  type StudyGuideDefinition,
  type StudyGuideNumberOrDate,
  type StudyGuideProcedure,
  type FlashcardCategory,
  type FlashcardMasteryStatus,
} from '../utils/learningEngine.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const QUIZ_STORE_FILE = path.join(DATA_DIR, 'quizzes_store.json');

export type QuizAnswerMode = 'evaluation' | 'demonstration';

export interface StoredQuizOption {
  id: string;
  questionId: string;
  position: number;
  optionText: string;
  isCorrect: boolean;
}

export interface StoredQuizQuestion {
  id: string;
  quizId: string;
  position: number;
  questionType: QuizQuestionType;
  prompt: string;
  hint: string;
  explanation: string;
  correctAnswerText: string;
  sourceExcerpt: string;
  sourceReference: string;
  confidenceScore: number;
  options: StoredQuizOption[];
  createdAt: string;
  updatedAt: string;
}

export interface StoredQuizSourceDoc {
  id: string;
  userId: number;
  originDocumentId?: string | null;
  originalFilename: string;
  mimeType: string;
  fileSize: number;
  extractedText: string;
  structuredSectionsJson: any[];
  pageCount: number;
  usedOcr: boolean;
  createdAt: string;
}

export interface SimplifyDocumentForLearningSummary {
  id: string;
  title: string;
  format: string;
  mimeType: string;
  createdAt: string;
  updatedAt: string;
  coverImage?: string | null;
  pageCount: number;
  wordCount: number;
  hasExtractableText: boolean;
  previewExcerpt: string;
}

export interface StoredQuiz {
  id: string;
  ownerId: number;
  ownerEmail?: string;
  sourceDocumentId?: string | null;
  slug: string;
  title: string;
  description: string;
  difficulty: QuizDifficulty;
  questionTypeMode: QuizQuestionTypeMode;
  answerMode: QuizAnswerMode;
  requestedQuestionCount: number;
  timeLimitMinutes: number | null;
  shuffleQuestions: boolean;
  showExplanations: boolean;
  showLeaderboard: boolean;
  status: 'draft' | 'published' | 'archived';
  currentPublishedVersion: number;
  viewsCount: number;
  participationsCount: number;
  createdAt: string;
  publishedAt: string | null;
  updatedAt: string;
}

export interface StoredQuizPublishedVersion {
  id: string;
  quizId: string;
  versionNumber: number;
  snapshotJson: {
    title: string;
    description: string;
    difficulty: QuizDifficulty;
    answerMode?: QuizAnswerMode;
    timeLimitMinutes: number | null;
    shuffleQuestions: boolean;
    showExplanations: boolean;
    showLeaderboard: boolean;
    questions: StoredQuizQuestion[];
  };
  publishedAt: string;
}

export interface StoredQuizSession {
  id: string;
  quizId: string;
  publishedVersionNumber: number;
  participantName: string | null;
  participantFingerprint: string | null;
  status: 'in_progress' | 'completed';
  score: number;
  totalQuestions: number;
  skippedCount: number;
  isDemo: boolean;
  percentage: number;
  durationSeconds: number;
  startedAt: string;
  completedAt: string | null;
}

export interface StoredQuizAnswer {
  id: string;
  sessionId: string;
  questionId: string;
  selectedOptionId: string | null;
  submittedText: string | null;
  isCorrect: boolean;
  answeredAt: string;
}

export interface StoredStudyGuide {
  id: string;
  ownerId: number;
  sourceDocumentId: string | null;
  title: string;
  presentation: string;
  executiveSummary: string;
  essentialConcepts: StudyGuideConcept[];
  definitions: StudyGuideDefinition[];
  numbersAndDates: StudyGuideNumberOrDate[];
  proceduresAndConditions: StudyGuideProcedure[];
  keyMemorizationPoints: string[];
  finalSynthesis: string;
  language: 'fr' | 'en';
  chapters: StudyGuideChapterSection[];
  createdAt: string;
  updatedAt: string;
}

export interface StoredFlashcard {
  id: string;
  deckId: string;
  position: number;
  frontPrompt: string;
  backAnswer: string;
  category: FlashcardCategory;
  sourceReference: string;
  sourceExcerpt: string;
  difficulty: QuizDifficulty;
  masteryStatus: FlashcardMasteryStatus;
  reviewCount: number;
  correctStreak: number;
  nextReviewAt: string | null;
  lastReviewedAt: string | null;
}

export interface StoredFlashcardDeck {
  id: string;
  ownerId: number;
  sourceDocumentId: string | null;
  studyGuideId: string | null;
  title: string;
  description: string;
  difficulty: QuizDifficulty;
  language: 'fr' | 'en';
  cardCount: number;
  masteredCount: number;
  learningCount: number;
  createdAt: string;
  updatedAt: string;
}

interface LocalQuizStoreData {
  sourceDocuments: StoredQuizSourceDoc[];
  quizzes: StoredQuiz[];
  questions: StoredQuizQuestion[];
  publishedVersions: StoredQuizPublishedVersion[];
  sessions: StoredQuizSession[];
  answers: StoredQuizAnswer[];
  conversionEvents: Array<{
    id: number;
    quizId: string;
    sessionId?: string | null;
    eventType: string;
    convertedUserId?: number | null;
    createdAt: string;
  }>;
  studyGuides: StoredStudyGuide[];
  flashcardDecks: StoredFlashcardDeck[];
  flashcards: StoredFlashcard[];
  flashcardReviews: Array<{
    id: number;
    deckId: string;
    cardId: string;
    userId: number;
    rating: 'learning' | 'mastered';
    reviewedAt: string;
  }>;
}

let memoryStore: LocalQuizStoreData = {
  sourceDocuments: [],
  quizzes: [],
  questions: [],
  publishedVersions: [],
  sessions: [],
  answers: [],
  conversionEvents: [],
  studyGuides: [],
  flashcardDecks: [],
  flashcards: [],
  flashcardReviews: [],
};

function loadLocalQuizStore(): LocalQuizStoreData {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (fs.existsSync(QUIZ_STORE_FILE)) {
      const raw = fs.readFileSync(QUIZ_STORE_FILE, 'utf-8');
      const parsed = JSON.parse(raw);
      memoryStore = {
        sourceDocuments: parsed.sourceDocuments || [],
        quizzes: parsed.quizzes || [],
        questions: parsed.questions || [],
        publishedVersions: parsed.publishedVersions || [],
        sessions: parsed.sessions || [],
        answers: parsed.answers || [],
        conversionEvents: parsed.conversionEvents || [],
        studyGuides: parsed.studyGuides || [],
        flashcardDecks: parsed.flashcardDecks || [],
        flashcards: parsed.flashcards || [],
        flashcardReviews: parsed.flashcardReviews || [],
      };
    }
  } catch (e) {
    console.warn('[QuizStore] Local cache load warning:', e);
  }
  return memoryStore;
}

function saveLocalQuizStore() {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(QUIZ_STORE_FILE, JSON.stringify(memoryStore, null, 2), 'utf-8');
  } catch (e) {
    console.warn('[QuizStore] Local cache save warning:', e);
  }
}

loadLocalQuizStore();

function slugifyQuizTitle(title: string): string {
  const base = (title || 'quiz-simplify')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .substring(0, 42);
  const rand = crypto.randomBytes(3).toString('hex');
  return `${base || 'quiz'}-${rand}`;
}

function normalizeShortAnswer(str: string): string {
  return (str || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s.,%]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

let quizzesTablesReady = false;
let quizzesInitPromise: Promise<void> | null = null;

export async function ensureQuizzesDatabaseInitialized(): Promise<void> {
  if (quizzesTablesReady) return;
  if (quizzesInitPromise) return quizzesInitPromise;

  const activePool = adminPool || pool;
  if (!activePool) return;

  quizzesInitPromise = (async () => {
    try {
      // Fast read-only check before acquiring DDL locks
      try {
        const regCheck = await pool.query(`
          SELECT
            (to_regclass('public.quiz_source_documents') IS NOT NULL) AS t1,
            (to_regclass('public.quizzes') IS NOT NULL) AS t2,
            (to_regclass('public.quiz_questions') IS NOT NULL) AS t3,
            (to_regclass('public.quiz_options') IS NOT NULL) AS t4,
            (to_regclass('public.quiz_published_versions') IS NOT NULL) AS t5,
            (to_regclass('public.quiz_sessions') IS NOT NULL) AS t6,
            (to_regclass('public.quiz_answers') IS NOT NULL) AS t7,
            (to_regclass('public.quiz_conversion_events') IS NOT NULL) AS t8,
            (to_regclass('public.study_guides') IS NOT NULL) AS t9,
            (to_regclass('public.study_guide_sections') IS NOT NULL) AS t10,
            (to_regclass('public.flashcard_decks') IS NOT NULL) AS t11,
            (to_regclass('public.flashcards') IS NOT NULL) AS t12,
            (to_regclass('public.flashcard_reviews') IS NOT NULL) AS t13,
            EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='quizzes' AND column_name='answer_mode') AS c1,
            EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='quiz_questions' AND column_name='hint') AS c2,
            EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='quiz_sessions' AND column_name='is_demo') AS c3
        `);
        const r = regCheck.rows[0];
        if (
          r?.t1 && r?.t2 && r?.t3 && r?.t4 && r?.t5 && r?.t6 && r?.t7 &&
          r?.t8 && r?.t9 && r?.t10 && r?.t11 && r?.t12 && r?.t13 &&
          r?.c1 && r?.c2 && r?.c3
        ) {
          quizzesTablesReady = true;
          return;
        }
      } catch {
        // Fall through to full DDL creation below
      }

      await activePool.query(`
        CREATE TABLE IF NOT EXISTS quiz_source_documents (
        id TEXT PRIMARY KEY,
        user_id INTEGER NOT NULL,
        origin_document_id TEXT,
        original_filename TEXT NOT NULL,
        mime_type TEXT NOT NULL,
        file_size INTEGER NOT NULL DEFAULT 0,
        extracted_text TEXT NOT NULL,
        structured_sections_json JSONB NOT NULL DEFAULT '[]'::jsonb,
        page_count INTEGER NOT NULL DEFAULT 1,
        used_ocr BOOLEAN NOT NULL DEFAULT FALSE,
        created_at TIMESTAMPTZ DEFAULT NOW()
      );

      ALTER TABLE quiz_source_documents ADD COLUMN IF NOT EXISTS origin_document_id TEXT;

      CREATE TABLE IF NOT EXISTS quizzes (
        id TEXT PRIMARY KEY,
        owner_id INTEGER NOT NULL,
        source_document_id TEXT,
        slug TEXT NOT NULL UNIQUE,
        title TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        difficulty TEXT NOT NULL DEFAULT 'medium',
        question_type_mode TEXT NOT NULL DEFAULT 'mixed',
        answer_mode TEXT NOT NULL DEFAULT 'evaluation',
        requested_question_count INTEGER NOT NULL DEFAULT 10,
        time_limit_minutes INTEGER,
        shuffle_questions BOOLEAN NOT NULL DEFAULT FALSE,
        show_explanations BOOLEAN NOT NULL DEFAULT TRUE,
        show_leaderboard BOOLEAN NOT NULL DEFAULT TRUE,
        status TEXT NOT NULL DEFAULT 'draft',
        current_published_version INTEGER NOT NULL DEFAULT 0,
        views_count INTEGER NOT NULL DEFAULT 0,
        participations_count INTEGER NOT NULL DEFAULT 0,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        published_at TIMESTAMPTZ,
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );

      ALTER TABLE quizzes ADD COLUMN IF NOT EXISTS answer_mode TEXT NOT NULL DEFAULT 'evaluation';

      CREATE TABLE IF NOT EXISTS quiz_questions (
        id TEXT PRIMARY KEY,
        quiz_id TEXT NOT NULL,
        position INTEGER NOT NULL DEFAULT 0,
        question_type TEXT NOT NULL DEFAULT 'mcq',
        prompt TEXT NOT NULL,
        hint TEXT NOT NULL DEFAULT '',
        explanation TEXT NOT NULL DEFAULT '',
        correct_answer_text TEXT NOT NULL DEFAULT '',
        source_excerpt TEXT NOT NULL DEFAULT '',
        source_reference TEXT NOT NULL DEFAULT '',
        confidence_score INTEGER NOT NULL DEFAULT 80,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );

      ALTER TABLE quiz_questions ADD COLUMN IF NOT EXISTS hint TEXT NOT NULL DEFAULT '';

      CREATE TABLE IF NOT EXISTS quiz_options (
        id TEXT PRIMARY KEY,
        question_id TEXT NOT NULL,
        position INTEGER NOT NULL DEFAULT 0,
        option_text TEXT NOT NULL,
        is_correct BOOLEAN NOT NULL DEFAULT FALSE
      );

      CREATE TABLE IF NOT EXISTS quiz_published_versions (
        id TEXT PRIMARY KEY,
        quiz_id TEXT NOT NULL,
        version_number INTEGER NOT NULL DEFAULT 1,
        snapshot_json JSONB NOT NULL,
        published_at TIMESTAMPTZ DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS quiz_sessions (
        id TEXT PRIMARY KEY,
        quiz_id TEXT NOT NULL,
        published_version_number INTEGER NOT NULL DEFAULT 1,
        participant_name TEXT,
        participant_fingerprint TEXT,
        status TEXT NOT NULL DEFAULT 'in_progress',
        score INTEGER NOT NULL DEFAULT 0,
        total_questions INTEGER NOT NULL DEFAULT 0,
        skipped_count INTEGER NOT NULL DEFAULT 0,
        is_demo BOOLEAN NOT NULL DEFAULT FALSE,
        percentage DOUBLE PRECISION NOT NULL DEFAULT 0,
        duration_seconds INTEGER NOT NULL DEFAULT 0,
        started_at TIMESTAMPTZ DEFAULT NOW(),
        completed_at TIMESTAMPTZ
      );

      ALTER TABLE quiz_sessions ADD COLUMN IF NOT EXISTS skipped_count INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE quiz_sessions ADD COLUMN IF NOT EXISTS is_demo BOOLEAN NOT NULL DEFAULT FALSE;

      CREATE TABLE IF NOT EXISTS quiz_answers (
        id TEXT PRIMARY KEY,
        session_id TEXT NOT NULL,
        question_id TEXT NOT NULL,
        selected_option_id TEXT,
        submitted_text TEXT,
        is_correct BOOLEAN NOT NULL DEFAULT FALSE,
        answered_at TIMESTAMPTZ DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS quiz_conversion_events (
        id SERIAL PRIMARY KEY,
        quiz_id TEXT NOT NULL,
        session_id TEXT,
        event_type TEXT NOT NULL,
        converted_user_id INTEGER,
        created_at TIMESTAMPTZ DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS study_guides (
        id TEXT PRIMARY KEY,
        owner_id INTEGER NOT NULL,
        source_document_id TEXT,
        title TEXT NOT NULL,
        presentation TEXT NOT NULL DEFAULT '',
        executive_summary TEXT NOT NULL DEFAULT '',
        essential_concepts_json JSONB NOT NULL DEFAULT '[]'::jsonb,
        definitions_json JSONB NOT NULL DEFAULT '[]'::jsonb,
        numbers_dates_json JSONB NOT NULL DEFAULT '[]'::jsonb,
        procedures_json JSONB NOT NULL DEFAULT '[]'::jsonb,
        memorization_points_json JSONB NOT NULL DEFAULT '[]'::jsonb,
        final_synthesis TEXT NOT NULL DEFAULT '',
        language TEXT NOT NULL DEFAULT 'fr',
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS study_guide_sections (
        id TEXT PRIMARY KEY,
        guide_id TEXT NOT NULL,
        position INTEGER NOT NULL DEFAULT 0,
        section_reference TEXT NOT NULL DEFAULT 'Section 1',
        heading TEXT NOT NULL,
        summary TEXT NOT NULL DEFAULT '',
        key_points_json JSONB NOT NULL DEFAULT '[]'::jsonb,
        source_excerpt TEXT NOT NULL DEFAULT ''
      );

      CREATE TABLE IF NOT EXISTS flashcard_decks (
        id TEXT PRIMARY KEY,
        owner_id INTEGER NOT NULL,
        source_document_id TEXT,
        study_guide_id TEXT,
        title TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        difficulty TEXT NOT NULL DEFAULT 'medium',
        language TEXT NOT NULL DEFAULT 'fr',
        card_count INTEGER NOT NULL DEFAULT 0,
        mastered_count INTEGER NOT NULL DEFAULT 0,
        learning_count INTEGER NOT NULL DEFAULT 0,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS flashcards (
        id TEXT PRIMARY KEY,
        deck_id TEXT NOT NULL,
        position INTEGER NOT NULL DEFAULT 0,
        front_prompt TEXT NOT NULL,
        back_answer TEXT NOT NULL,
        category TEXT NOT NULL DEFAULT 'concept',
        source_reference TEXT NOT NULL DEFAULT '',
        source_excerpt TEXT NOT NULL DEFAULT '',
        difficulty TEXT NOT NULL DEFAULT 'medium',
        mastery_status TEXT NOT NULL DEFAULT 'unseen',
        review_count INTEGER NOT NULL DEFAULT 0,
        correct_streak INTEGER NOT NULL DEFAULT 0,
        next_review_at TIMESTAMPTZ,
        last_reviewed_at TIMESTAMPTZ
      );

      CREATE TABLE IF NOT EXISTS flashcard_reviews (
        id SERIAL PRIMARY KEY,
        deck_id TEXT NOT NULL,
        card_id TEXT NOT NULL,
        user_id INTEGER NOT NULL,
        rating TEXT NOT NULL,
        reviewed_at TIMESTAMPTZ DEFAULT NOW()
      );
      `);
      quizzesTablesReady = true;
    } catch (e: any) {
      console.warn('[QuizDB] Table initialization notice:', e?.message || e);
    } finally {
      quizzesInitPromise = null;
    }
  })();

  return quizzesInitPromise;
}

function mapDbQuizRow(r: any): StoredQuiz {
  return {
    id: r.id,
    ownerId: Number(r.owner_id),
    sourceDocumentId: r.source_document_id,
    slug: r.slug,
    title: r.title,
    description: r.description || '',
    difficulty: (r.difficulty || 'medium') as QuizDifficulty,
    questionTypeMode: (r.question_type_mode || 'mixed') as QuizQuestionTypeMode,
    answerMode: (r.answer_mode === 'demonstration' ? 'demonstration' : 'evaluation') as QuizAnswerMode,
    requestedQuestionCount: Number(r.requested_question_count || 10),
    timeLimitMinutes:
      r.time_limit_minutes !== null && r.time_limit_minutes !== undefined
        ? Number(r.time_limit_minutes)
        : null,
    shuffleQuestions: Boolean(r.shuffle_questions),
    showExplanations: r.show_explanations !== false,
    showLeaderboard: r.show_leaderboard !== false,
    status: (r.status || 'draft') as 'draft' | 'published' | 'archived',
    currentPublishedVersion: Number(r.current_published_version || 0),
    viewsCount: Number(r.views_count || 0),
    participationsCount: Number(r.participations_count || 0),
    createdAt: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString(),
    publishedAt: r.published_at ? new Date(r.published_at).toISOString() : null,
    updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : new Date().toISOString(),
  };
}

function mapDbSourceDocRow(r: any): StoredQuizSourceDoc {
  return {
    id: r.id,
    userId: Number(r.user_id),
    originDocumentId: r.origin_document_id || null,
    originalFilename: r.original_filename || 'document.txt',
    mimeType: r.mime_type || 'text/plain',
    fileSize: Number(r.file_size || 0),
    extractedText: r.extracted_text || '',
    structuredSectionsJson: Array.isArray(r.structured_sections_json)
      ? r.structured_sections_json.map((sec: any, idx: number) => ({
          ...sec,
          index: typeof sec?.index === 'number' ? sec.index : idx,
        }))
      : [],
    pageCount: Number(r.page_count || 1),
    usedOcr: Boolean(r.used_ocr),
    createdAt: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString(),
  };
}

// ============================================================================
// COMMON DOCUMENT SOURCE MANAGEMENT (SHARED ACROSS GUIDE, QUIZ & FLASHCARDS)
// ============================================================================

export async function saveOrGetSourceDocumentForOwner(
  ownerId: number,
  payload: {
    sourceDocumentId?: string | null;
    originDocumentId?: string | null;
    originalFilename?: string;
    mimeType?: string;
    fileSize?: number;
    extractedText?: string;
    pageCount?: number;
    usedOcr?: boolean;
  }
): Promise<StoredQuizSourceDoc | null> {
  if (payload.sourceDocumentId) {
    const existing = await getSourceDocumentForOwner(ownerId, payload.sourceDocumentId);
    if (existing) return existing;
  }

  const cleanText = String(payload.extractedText || '').trim();
  if (!cleanText) return null;

  const now = new Date().toISOString();
  const sourceDocId = `qdoc_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  const sections = parseDocumentIntoSections(cleanText);

  const sourceDoc: StoredQuizSourceDoc = {
    id: sourceDocId,
    userId: ownerId,
    originDocumentId: payload.originDocumentId || null,
    originalFilename: payload.originalFilename || 'document.txt',
    mimeType: payload.mimeType || 'text/plain',
    fileSize: Number(payload.fileSize || cleanText.length),
    extractedText: cleanText,
    structuredSectionsJson: sections,
    pageCount: Number(payload.pageCount || Math.max(1, sections.length)),
    usedOcr: Boolean(payload.usedOcr),
    createdAt: now,
  };

  if (pool) {
    try {
      await pool.query(
        `INSERT INTO quiz_source_documents
          (id, user_id, origin_document_id, original_filename, mime_type, file_size, extracted_text, structured_sections_json, page_count, used_ocr, created_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
        [
          sourceDoc.id,
          sourceDoc.userId,
          sourceDoc.originDocumentId || null,
          sourceDoc.originalFilename,
          sourceDoc.mimeType,
          sourceDoc.fileSize,
          sourceDoc.extractedText,
          JSON.stringify(sourceDoc.structuredSectionsJson),
          sourceDoc.pageCount,
          sourceDoc.usedOcr,
          sourceDoc.createdAt,
        ]
      );
      return sourceDoc;
    } catch (e: any) {
      console.warn('[QuizDB] saveOrGetSourceDocumentForOwner fallback:', e?.message);
    }
  }

  memoryStore.sourceDocuments.unshift(sourceDoc);
  saveLocalQuizStore();
  return sourceDoc;
}

export async function getSourceDocumentForOwner(
  ownerId: number,
  sourceDocumentId: string
): Promise<StoredQuizSourceDoc | null> {
  if (pool) {
    try {
      const res = await pool.query(
        `SELECT * FROM quiz_source_documents WHERE id = $1 AND user_id = $2 LIMIT 1`,
        [sourceDocumentId, ownerId]
      );
      if (res.rows.length > 0) {
        return mapDbSourceDocRow(res.rows[0]);
      }
      return null;
    } catch (e: any) {
      console.warn('[QuizDB] getSourceDocumentForOwner fallback:', e?.message);
    }
  }

  return (
    memoryStore.sourceDocuments.find(
      (d) => d.id === sourceDocumentId && d.userId === ownerId
    ) || null
  );
}

export async function listUserSourceDocuments(ownerId: number): Promise<StoredQuizSourceDoc[]> {
  if (pool) {
    try {
      const res = await pool.query(
        `SELECT * FROM quiz_source_documents WHERE user_id = $1 ORDER BY created_at DESC LIMIT 30`,
        [ownerId]
      );
      return res.rows.map(mapDbSourceDocRow);
    } catch (e: any) {
      console.warn('[QuizDB] listUserSourceDocuments fallback:', e?.message);
    }
  }

  return memoryStore.sourceDocuments
    .filter((d) => d.userId === ownerId)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

/**
 * FONCTIONNALITÉ 1 — Liste les documents personnels de l'utilisateur depuis « Mes documents » (table documents)
 * Isolation stricte : filtre exclusivement par user_id = ownerId.
 */
export async function listUserSimplifyDocumentsForLearning(
  ownerId: number
): Promise<SimplifyDocumentForLearningSummary[]> {
  if (!pool) return [];
  try {
    const res = await pool.query(
      `SELECT id, payload, created_at, updated_at
       FROM documents
       WHERE user_id = $1
       ORDER BY updated_at DESC`,
      [ownerId]
    );

    return res.rows.map((row: any) => {
      const payload = row.payload && typeof row.payload === 'object' ? row.payload : {};
      const extracted = extractReadableTextFromSmartDocument(payload);
      const cleanWords = extracted.extractedText
        .replace(/---\s*Page\s+\d+\s*---/gi, ' ')
        .trim()
        .split(/\s+/)
        .filter(Boolean);
      const wordCount = cleanWords.length;
      const previewExcerpt = extracted.extractedText
        .replace(/---\s*Page\s+\d+\s*---/gi, '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 220);

      const createdAt =
        payload.createdAt ||
        (row.created_at ? new Date(row.created_at).toISOString() : new Date().toISOString());
      const updatedAt =
        payload.updatedAt ||
        (row.updated_at ? new Date(row.updated_at).toISOString() : createdAt);

      return {
        id: String(row.id),
        title: String(payload.title || 'Document sans titre').trim() || 'Document sans titre',
        format: extracted.detectedFormat,
        mimeType: extracted.mimeType,
        createdAt,
        updatedAt,
        coverImage: typeof payload.coverImage === 'string' ? payload.coverImage : null,
        pageCount: extracted.pageCount,
        wordCount,
        hasExtractableText: extracted.extractedText.trim().length >= 20,
        previewExcerpt,
      };
    });
  } catch (e: any) {
    console.warn('[QuizDB] listUserSimplifyDocumentsForLearning error:', e?.message);
    return [];
  }
}

/**
 * FONCTIONNALITÉ 1 — Sélectionne un document existant de « Mes documents » comme source d'apprentissage.
 * - Vérifie strictement que le document appartient à ownerId (protection anti-IDOR).
 * - Si ce document a déjà été converti en source d'apprentissage non vide, réutilise ou met à jour la source.
 * - Ne modifie, ne déplace et ne supprime JAMAIS le document original dans la table `documents`.
 */
export async function createOrReuseSourceFromSimplifyDocument(
  ownerId: number,
  documentId: string
): Promise<{
  status: 'ok' | 'not_found_or_forbidden' | 'empty_content';
  sourceDocument?: StoredQuizSourceDoc;
  errorMessage?: string;
}> {
  if (!pool) {
    return {
      status: 'not_found_or_forbidden',
      errorMessage: 'Base de données indisponible.',
    };
  }

  const docRes = await pool.query(
    `SELECT id, user_id, payload, created_at, updated_at
     FROM documents
     WHERE id = $1 AND user_id = $2
     LIMIT 1`,
    [documentId, ownerId]
  );

  if (docRes.rows.length === 0) {
    return {
      status: 'not_found_or_forbidden',
      errorMessage: 'Document introuvable ou accès non autorisé.',
    };
  }

  const docRow = docRes.rows[0];
  const payload = docRow.payload && typeof docRow.payload === 'object' ? docRow.payload : {};

  // Check if an existing quiz_source_documents entry already references this origin_document_id for this user
  try {
    const existingSourceRes = await pool.query(
      `SELECT * FROM quiz_source_documents
       WHERE user_id = $1 AND origin_document_id = $2
       ORDER BY created_at DESC
       LIMIT 1`,
      [ownerId, documentId]
    );
    if (existingSourceRes.rows.length > 0) {
      const existingSource = mapDbSourceDocRow(existingSourceRes.rows[0]);
      if (existingSource.extractedText && existingSource.extractedText.trim().length >= 20) {
        return {
          status: 'ok',
          sourceDocument: existingSource,
        };
      }
    }
  } catch (e: any) {
    console.warn('[QuizDB] Check existing origin_document_id warning:', e?.message);
  }

  const extracted = extractReadableTextFromSmartDocument(payload);
  if (!extracted.extractedText || extracted.extractedText.trim().length < 20) {
    return {
      status: 'empty_content',
      errorMessage:
        'Ce document ne contient pas assez de texte lisible (moins de 20 caractères) pour générer un guide d’étude, des cartes mémoire ou un quiz.',
    };
  }

  const docTitle = String(payload.title || 'Document Simplify').trim() || 'Document Simplify';
  const extSuffix =
    extracted.detectedFormat === 'PDF' && !docTitle.toLowerCase().endsWith('.pdf')
      ? '.pdf'
      : extracted.detectedFormat === 'DOCX' && !docTitle.toLowerCase().endsWith('.docx')
      ? '.docx'
      : extracted.detectedFormat === 'PPTX' && !docTitle.toLowerCase().endsWith('.pptx')
      ? '.pptx'
      : '';

  const savedSource = await saveOrGetSourceDocumentForOwner(ownerId, {
    originDocumentId: String(docRow.id),
    originalFilename: `${docTitle}${extSuffix}`,
    mimeType: extracted.mimeType,
    fileSize: extracted.fileSize,
    extractedText: extracted.extractedText,
    pageCount: extracted.pageCount,
    usedOcr: false,
  });

  if (!savedSource) {
    return {
      status: 'empty_content',
      errorMessage: 'Impossible d’extraire le contenu du document sélectionné.',
    };
  }

  return {
    status: 'ok',
    sourceDocument: savedSource,
  };
}

// ============================================================================
// STUDY GUIDES CRUD & GENERATION (PHASE C)
// ============================================================================

export async function listUserStudyGuides(ownerId: number): Promise<StoredStudyGuide[]> {
  if (pool) {
    try {
      const res = await pool.query(
        `SELECT * FROM study_guides WHERE owner_id = $1 ORDER BY created_at DESC`,
        [ownerId]
      );
      const guides: StoredStudyGuide[] = [];
      for (const r of res.rows) {
        const secRes = await pool.query(
          `SELECT * FROM study_guide_sections WHERE guide_id = $1 ORDER BY position ASC`,
          [r.id]
        );
        guides.push({
          id: r.id,
          ownerId: Number(r.owner_id),
          sourceDocumentId: r.source_document_id,
          title: r.title,
          presentation: r.presentation || '',
          executiveSummary: r.executive_summary || '',
          essentialConcepts: Array.isArray(r.essential_concepts_json) ? r.essential_concepts_json : [],
          definitions: Array.isArray(r.definitions_json) ? r.definitions_json : [],
          numbersAndDates: Array.isArray(r.numbers_dates_json) ? r.numbers_dates_json : [],
          proceduresAndConditions: Array.isArray(r.procedures_json) ? r.procedures_json : [],
          keyMemorizationPoints: Array.isArray(r.memorization_points_json) ? r.memorization_points_json : [],
          finalSynthesis: r.final_synthesis || '',
          language: r.language === 'en' ? 'en' : 'fr',
          chapters: secRes.rows.map((sr: any) => ({
            id: sr.id,
            position: Number(sr.position || 0),
            sectionReference: sr.section_reference || 'Section 1',
            heading: sr.heading || '',
            summary: sr.summary || '',
            keyPoints: Array.isArray(sr.key_points_json) ? sr.key_points_json : [],
            sourceExcerpt: sr.source_excerpt || '',
          })),
          createdAt: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString(),
          updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : new Date().toISOString(),
        });
      }
      return guides;
    } catch (e: any) {
      console.warn('[QuizDB] listUserStudyGuides fallback:', e?.message);
    }
  }

  return memoryStore.studyGuides
    .filter((g) => g.ownerId === ownerId)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

export async function createAndGenerateStudyGuideForOwner(
  ownerId: number,
  payload: {
    sourceDocumentId?: string | null;
    originalFilename?: string;
    mimeType?: string;
    fileSize?: number;
    extractedText?: string;
    pageCount?: number;
    usedOcr?: boolean;
    title?: string;
    language?: QuizLanguage;
    selectedSectionIndices?: number[];
  }
): Promise<{
  guide: StoredStudyGuide;
  sourceDocument: StoredQuizSourceDoc;
  documentStats: any;
}> {
  const sourceDoc = await saveOrGetSourceDocumentForOwner(ownerId, payload);
  if (!sourceDoc || !sourceDoc.extractedText || sourceDoc.extractedText.trim().length < 20) {
    throw new Error('Le document source ne contient pas assez de texte exploitable pour générer un guide d’étude.');
  }

  const generated = generateStudyGuideFromText({
    rawText: sourceDoc.extractedText,
    documentTitle: payload.title || sourceDoc.originalFilename,
    language: payload.language || 'auto',
    selectedSectionIndices: payload.selectedSectionIndices,
  });

  const now = new Date().toISOString();
  const guideId = `sguide_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  const finalTitle = (payload.title || '').trim() || generated.title;

  const chapters: StudyGuideChapterSection[] = generated.chapters.map((c, idx) => ({
    ...c,
    id: `sgsec_${Date.now()}_${idx}_${crypto.randomBytes(3).toString('hex')}`,
    position: idx,
  }));

  const guide: StoredStudyGuide = {
    id: guideId,
    ownerId,
    sourceDocumentId: sourceDoc.id,
    title: finalTitle,
    presentation: generated.presentation,
    executiveSummary: generated.executiveSummary,
    essentialConcepts: generated.essentialConcepts,
    definitions: generated.definitions,
    numbersAndDates: generated.numbersAndDates,
    proceduresAndConditions: generated.proceduresAndConditions,
    keyMemorizationPoints: generated.keyMemorizationPoints,
    finalSynthesis: generated.finalSynthesis,
    language: generated.language,
    chapters,
    createdAt: now,
    updatedAt: now,
  };

  if (pool) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `INSERT INTO study_guides
          (id, owner_id, source_document_id, title, presentation, executive_summary,
           essential_concepts_json, definitions_json, numbers_dates_json, procedures_json,
           memorization_points_json, final_synthesis, language, created_at, updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)`,
        [
          guide.id,
          guide.ownerId,
          guide.sourceDocumentId,
          guide.title,
          guide.presentation,
          guide.executiveSummary,
          JSON.stringify(guide.essentialConcepts),
          JSON.stringify(guide.definitions),
          JSON.stringify(guide.numbersAndDates),
          JSON.stringify(guide.proceduresAndConditions),
          JSON.stringify(guide.keyMemorizationPoints),
          guide.finalSynthesis,
          guide.language,
          guide.createdAt,
          guide.updatedAt,
        ]
      );

      for (const ch of chapters) {
        await client.query(
          `INSERT INTO study_guide_sections
            (id, guide_id, position, section_reference, heading, summary, key_points_json, source_excerpt)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
          [
            ch.id,
            guide.id,
            ch.position,
            ch.sectionReference,
            ch.heading,
            ch.summary,
            JSON.stringify(ch.keyPoints),
            ch.sourceExcerpt,
          ]
        );
      }

      await client.query('COMMIT');
      return { guide, sourceDocument: sourceDoc, documentStats: generated.documentStats };
    } catch (e: any) {
      await client.query('ROLLBACK').catch(() => {});
      console.warn('[QuizDB] createAndGenerateStudyGuideForOwner fallback:', e?.message);
    } finally {
      client.release();
    }
  }

  memoryStore.studyGuides.unshift(guide);
  saveLocalQuizStore();
  return { guide, sourceDocument: sourceDoc, documentStats: generated.documentStats };
}

export async function getStudyGuideDetailForOwner(
  ownerId: number,
  guideId: string
): Promise<StoredStudyGuide | null> {
  if (pool) {
    try {
      const res = await pool.query(
        `SELECT * FROM study_guides WHERE id = $1 AND owner_id = $2 LIMIT 1`,
        [guideId, ownerId]
      );
      if (res.rows.length === 0) return null;
      const r = res.rows[0];
      const secRes = await pool.query(
        `SELECT * FROM study_guide_sections WHERE guide_id = $1 ORDER BY position ASC`,
        [guideId]
      );
      return {
        id: r.id,
        ownerId: Number(r.owner_id),
        sourceDocumentId: r.source_document_id,
        title: r.title,
        presentation: r.presentation || '',
        executiveSummary: r.executive_summary || '',
        essentialConcepts: Array.isArray(r.essential_concepts_json) ? r.essential_concepts_json : [],
        definitions: Array.isArray(r.definitions_json) ? r.definitions_json : [],
        numbersAndDates: Array.isArray(r.numbers_dates_json) ? r.numbers_dates_json : [],
        proceduresAndConditions: Array.isArray(r.procedures_json) ? r.procedures_json : [],
        keyMemorizationPoints: Array.isArray(r.memorization_points_json) ? r.memorization_points_json : [],
        finalSynthesis: r.final_synthesis || '',
        language: r.language === 'en' ? 'en' : 'fr',
        chapters: secRes.rows.map((sr: any) => ({
          id: sr.id,
          position: Number(sr.position || 0),
          sectionReference: sr.section_reference || 'Section 1',
          heading: sr.heading || '',
          summary: sr.summary || '',
          keyPoints: Array.isArray(sr.key_points_json) ? sr.key_points_json : [],
          sourceExcerpt: sr.source_excerpt || '',
        })),
        createdAt: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString(),
        updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : new Date().toISOString(),
      };
    } catch (e: any) {
      console.warn('[QuizDB] getStudyGuideDetailForOwner fallback:', e?.message);
    }
  }

  return memoryStore.studyGuides.find((g) => g.id === guideId && g.ownerId === ownerId) || null;
}

export async function updateStudyGuideForOwner(
  ownerId: number,
  guideId: string,
  updates: {
    title?: string;
    presentation?: string;
    executiveSummary?: string;
    finalSynthesis?: string;
    keyMemorizationPoints?: string[];
    chapters?: Array<{
      id?: string;
      sectionReference?: string;
      heading: string;
      summary: string;
      keyPoints?: string[];
      sourceExcerpt?: string;
    }>;
  }
): Promise<StoredStudyGuide | null> {
  const existing = await getStudyGuideDetailForOwner(ownerId, guideId);
  if (!existing) return null;

  const now = new Date().toISOString();
  const updated: StoredStudyGuide = {
    ...existing,
    title: updates.title !== undefined ? String(updates.title).trim() || existing.title : existing.title,
    presentation:
      updates.presentation !== undefined ? String(updates.presentation).trim() : existing.presentation,
    executiveSummary:
      updates.executiveSummary !== undefined
        ? String(updates.executiveSummary).trim()
        : existing.executiveSummary,
    finalSynthesis:
      updates.finalSynthesis !== undefined
        ? String(updates.finalSynthesis).trim()
        : existing.finalSynthesis,
    keyMemorizationPoints: Array.isArray(updates.keyMemorizationPoints)
      ? updates.keyMemorizationPoints
      : existing.keyMemorizationPoints,
    chapters: Array.isArray(updates.chapters)
      ? updates.chapters.map((ch, idx) => ({
          id: ch.id || existing.chapters[idx]?.id || `sgsec_${Date.now()}_${idx}`,
          position: idx,
          sectionReference: ch.sectionReference || existing.chapters[idx]?.sectionReference || `Section ${idx + 1}`,
          heading: String(ch.heading || '').trim(),
          summary: String(ch.summary || '').trim(),
          keyPoints: Array.isArray(ch.keyPoints)
            ? ch.keyPoints
            : existing.chapters[idx]?.keyPoints || [],
          sourceExcerpt: ch.sourceExcerpt ?? existing.chapters[idx]?.sourceExcerpt ?? '',
        }))
      : existing.chapters,
    updatedAt: now,
  };

  if (pool) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `UPDATE study_guides
         SET title = $1, presentation = $2, executive_summary = $3,
             memorization_points_json = $4, final_synthesis = $5, updated_at = $6
         WHERE id = $7 AND owner_id = $8`,
        [
          updated.title,
          updated.presentation,
          updated.executiveSummary,
          JSON.stringify(updated.keyMemorizationPoints),
          updated.finalSynthesis,
          updated.updatedAt,
          guideId,
          ownerId,
        ]
      );

      if (Array.isArray(updates.chapters)) {
        await client.query(`DELETE FROM study_guide_sections WHERE guide_id = $1`, [guideId]);
        for (const ch of updated.chapters) {
          await client.query(
            `INSERT INTO study_guide_sections
              (id, guide_id, position, section_reference, heading, summary, key_points_json, source_excerpt)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
            [
              ch.id,
              guideId,
              ch.position,
              ch.sectionReference,
              ch.heading,
              ch.summary,
              JSON.stringify(ch.keyPoints),
              ch.sourceExcerpt,
            ]
          );
        }
      }
      await client.query('COMMIT');
      return updated;
    } catch (e: any) {
      await client.query('ROLLBACK').catch(() => {});
      console.warn('[QuizDB] updateStudyGuideForOwner fallback:', e?.message);
    } finally {
      client.release();
    }
  }

  memoryStore.studyGuides = memoryStore.studyGuides.map((g) => (g.id === guideId ? updated : g));
  saveLocalQuizStore();
  return updated;
}

export async function deleteStudyGuideForOwner(ownerId: number, guideId: string): Promise<boolean> {
  memoryStore.studyGuides = memoryStore.studyGuides.filter(
    (g) => !(g.id === guideId && g.ownerId === ownerId)
  );
  saveLocalQuizStore();

  if (pool) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const check = await client.query(
        `SELECT id FROM study_guides WHERE id = $1 AND owner_id = $2 LIMIT 1`,
        [guideId, ownerId]
      );
      if (check.rows.length === 0) {
        await client.query('ROLLBACK');
        return false;
      }
      await client.query(`DELETE FROM study_guide_sections WHERE guide_id = $1`, [guideId]);
      await client.query(`DELETE FROM study_guides WHERE id = $1 AND owner_id = $2`, [
        guideId,
        ownerId,
      ]);
      await client.query('COMMIT');
      return true;
    } catch (e: any) {
      await client.query('ROLLBACK').catch(() => {});
      console.warn('[QuizDB] deleteStudyGuideForOwner fallback:', e?.message);
    } finally {
      client.release();
    }
  }
  return true;
}

// ============================================================================
// FLASHCARD DECKS CRUD, GENERATION & SPACED REPETITION (PHASE D)
// ============================================================================

function mapDbFlashcardDeckRow(r: any): StoredFlashcardDeck {
  return {
    id: r.id,
    ownerId: Number(r.owner_id),
    sourceDocumentId: r.source_document_id,
    studyGuideId: r.study_guide_id,
    title: r.title,
    description: r.description || '',
    difficulty: (r.difficulty || 'medium') as QuizDifficulty,
    language: r.language === 'en' ? 'en' : 'fr',
    cardCount: Number(r.card_count || 0),
    masteredCount: Number(r.mastered_count || 0),
    learningCount: Number(r.learning_count || 0),
    createdAt: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString(),
    updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : new Date().toISOString(),
  };
}

function mapDbFlashcardRow(r: any): StoredFlashcard {
  return {
    id: r.id,
    deckId: r.deck_id,
    position: Number(r.position || 0),
    frontPrompt: r.front_prompt,
    backAnswer: r.back_answer,
    category: (r.category || 'concept') as FlashcardCategory,
    sourceReference: r.source_reference || '',
    sourceExcerpt: r.source_excerpt || '',
    difficulty: (r.difficulty || 'medium') as QuizDifficulty,
    masteryStatus: (r.mastery_status || 'unseen') as FlashcardMasteryStatus,
    reviewCount: Number(r.review_count || 0),
    correctStreak: Number(r.correct_streak || 0),
    nextReviewAt: r.next_review_at ? new Date(r.next_review_at).toISOString() : null,
    lastReviewedAt: r.last_reviewed_at ? new Date(r.last_reviewed_at).toISOString() : null,
  };
}

export async function listUserFlashcardDecks(ownerId: number): Promise<StoredFlashcardDeck[]> {
  if (pool) {
    try {
      const res = await pool.query(
        `SELECT * FROM flashcard_decks WHERE owner_id = $1 ORDER BY created_at DESC`,
        [ownerId]
      );
      return res.rows.map(mapDbFlashcardDeckRow);
    } catch (e: any) {
      console.warn('[QuizDB] listUserFlashcardDecks fallback:', e?.message);
    }
  }

  return memoryStore.flashcardDecks
    .filter((d) => d.ownerId === ownerId)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

export async function createAndGenerateFlashcardDeckForOwner(
  ownerId: number,
  payload: {
    sourceDocumentId?: string | null;
    studyGuideId?: string | null;
    originalFilename?: string;
    mimeType?: string;
    fileSize?: number;
    extractedText?: string;
    pageCount?: number;
    usedOcr?: boolean;
    title?: string;
    requestedCardCount?: number | 'auto';
    difficulty?: QuizDifficulty;
    language?: QuizLanguage;
    selectedSectionIndices?: number[];
  }
): Promise<{
  deck: StoredFlashcardDeck;
  cards: StoredFlashcard[];
  sourceDocument: StoredQuizSourceDoc;
}> {
  let effectiveSourceDocId = payload.sourceDocumentId || null;

  if (!effectiveSourceDocId && payload.studyGuideId) {
    const guide = await getStudyGuideDetailForOwner(ownerId, payload.studyGuideId);
    if (guide?.sourceDocumentId) {
      effectiveSourceDocId = guide.sourceDocumentId;
    }
  }

  const sourceDoc = await saveOrGetSourceDocumentForOwner(ownerId, {
    ...payload,
    sourceDocumentId: effectiveSourceDocId,
  });

  if (!sourceDoc || !sourceDoc.extractedText || sourceDoc.extractedText.trim().length < 20) {
    throw new Error('Le document source ne contient pas assez de texte exploitable pour générer des cartes mémoire.');
  }

  const difficulty: QuizDifficulty = ['easy', 'medium', 'hard'].includes(String(payload.difficulty))
    ? (payload.difficulty as QuizDifficulty)
    : 'medium';

  const generated = generateFlashcardsFromText({
    rawText: sourceDoc.extractedText,
    documentTitle: payload.title || sourceDoc.originalFilename,
    requestedCardCount: payload.requestedCardCount || 'auto',
    difficulty,
    language: payload.language || 'auto',
    selectedSectionIndices: payload.selectedSectionIndices,
  });

  const now = new Date().toISOString();
  const deckId = `fcdeck_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  const finalTitle = (payload.title || '').trim() || generated.suggestedTitle;

  const cards: StoredFlashcard[] = generated.cards.map((c, idx) => ({
    id: `fcard_${Date.now()}_${idx}_${crypto.randomBytes(3).toString('hex')}`,
    deckId,
    position: idx,
    frontPrompt: c.frontPrompt,
    backAnswer: c.backAnswer,
    category: c.category,
    sourceReference: c.sourceReference,
    sourceExcerpt: c.sourceExcerpt,
    difficulty: c.difficulty,
    masteryStatus: 'unseen',
    reviewCount: 0,
    correctStreak: 0,
    nextReviewAt: null,
    lastReviewedAt: null,
  }));

  const deck: StoredFlashcardDeck = {
    id: deckId,
    ownerId,
    sourceDocumentId: sourceDoc.id,
    studyGuideId: payload.studyGuideId || null,
    title: finalTitle,
    description: generated.suggestedDescription,
    difficulty,
    language: generated.language,
    cardCount: cards.length,
    masteredCount: 0,
    learningCount: 0,
    createdAt: now,
    updatedAt: now,
  };

  if (pool) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `INSERT INTO flashcard_decks
          (id, owner_id, source_document_id, study_guide_id, title, description, difficulty, language, card_count, mastered_count, learning_count, created_at, updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
        [
          deck.id,
          deck.ownerId,
          deck.sourceDocumentId,
          deck.studyGuideId,
          deck.title,
          deck.description,
          deck.difficulty,
          deck.language,
          deck.cardCount,
          deck.masteredCount,
          deck.learningCount,
          deck.createdAt,
          deck.updatedAt,
        ]
      );

      for (const card of cards) {
        await client.query(
          `INSERT INTO flashcards
            (id, deck_id, position, front_prompt, back_answer, category, source_reference, source_excerpt, difficulty, mastery_status, review_count, correct_streak, next_review_at, last_reviewed_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
          [
            card.id,
            card.deckId,
            card.position,
            card.frontPrompt,
            card.backAnswer,
            card.category,
            card.sourceReference,
            card.sourceExcerpt,
            card.difficulty,
            card.masteryStatus,
            card.reviewCount,
            card.correctStreak,
            card.nextReviewAt,
            card.lastReviewedAt,
          ]
        );
      }

      await client.query('COMMIT');
      return { deck, cards, sourceDocument: sourceDoc };
    } catch (e: any) {
      await client.query('ROLLBACK').catch(() => {});
      console.warn('[QuizDB] createAndGenerateFlashcardDeckForOwner fallback:', e?.message);
    } finally {
      client.release();
    }
  }

  memoryStore.flashcardDecks.unshift(deck);
  memoryStore.flashcards.push(...cards);
  saveLocalQuizStore();
  return { deck, cards, sourceDocument: sourceDoc };
}

export async function getFlashcardDeckDetailForOwner(
  ownerId: number,
  deckId: string
): Promise<{ deck: StoredFlashcardDeck; cards: StoredFlashcard[] } | null> {
  if (pool) {
    try {
      const dRes = await pool.query(
        `SELECT * FROM flashcard_decks WHERE id = $1 AND owner_id = $2 LIMIT 1`,
        [deckId, ownerId]
      );
      if (dRes.rows.length === 0) return null;
      const deck = mapDbFlashcardDeckRow(dRes.rows[0]);
      const cRes = await pool.query(
        `SELECT * FROM flashcards WHERE deck_id = $1 ORDER BY position ASC`,
        [deckId]
      );
      const cards = cRes.rows.map(mapDbFlashcardRow);
      return { deck, cards };
    } catch (e: any) {
      console.warn('[QuizDB] getFlashcardDeckDetailForOwner fallback:', e?.message);
    }
  }

  const deck = memoryStore.flashcardDecks.find((d) => d.id === deckId && d.ownerId === ownerId);
  if (!deck) return null;
  const cards = memoryStore.flashcards
    .filter((c) => c.deckId === deckId)
    .sort((a, b) => a.position - b.position);
  return { deck, cards };
}

/**
 * Record a self-evaluation on a flashcard ("learning" = Pas encore, "mastered" = Maîtrisé)
 */
export async function recordFlashcardReviewForOwner(
  ownerId: number,
  deckId: string,
  cardId: string,
  rating: 'learning' | 'mastered'
): Promise<{ deck: StoredFlashcardDeck; cards: StoredFlashcard[] } | null> {
  const detail = await getFlashcardDeckDetailForOwner(ownerId, deckId);
  if (!detail) return null;

  const now = new Date();
  const nowIso = now.toISOString();
  const nextReview =
    rating === 'mastered'
      ? new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString() // +24h when mastered
      : new Date(now.getTime() + 5 * 60 * 1000).toISOString(); // +5m priority when "Pas encore"

  const updatedCards = detail.cards.map((c) => {
    if (c.id !== cardId) return c;
    return {
      ...c,
      masteryStatus: rating as FlashcardMasteryStatus,
      reviewCount: c.reviewCount + 1,
      correctStreak: rating === 'mastered' ? c.correctStreak + 1 : 0,
      lastReviewedAt: nowIso,
      nextReviewAt: nextReview,
    };
  });

  const masteredCount = updatedCards.filter((c) => c.masteryStatus === 'mastered').length;
  const learningCount = updatedCards.filter((c) => c.masteryStatus === 'learning').length;

  const updatedDeck: StoredFlashcardDeck = {
    ...detail.deck,
    masteredCount,
    learningCount,
    updatedAt: nowIso,
  };

  if (pool) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const targetCard = updatedCards.find((c) => c.id === cardId);
      if (targetCard) {
        await client.query(
          `UPDATE flashcards
           SET mastery_status = $1, review_count = $2, correct_streak = $3,
               last_reviewed_at = $4, next_review_at = $5
           WHERE id = $6 AND deck_id = $7`,
          [
            targetCard.masteryStatus,
            targetCard.reviewCount,
            targetCard.correctStreak,
            targetCard.lastReviewedAt,
            targetCard.nextReviewAt,
            cardId,
            deckId,
          ]
        );
      }

      await client.query(
        `INSERT INTO flashcard_reviews (deck_id, card_id, user_id, rating, reviewed_at)
         VALUES ($1, $2, $3, $4, $5)`,
        [deckId, cardId, ownerId, rating, nowIso]
      );

      await client.query(
        `UPDATE flashcard_decks
         SET mastered_count = $1, learning_count = $2, updated_at = $3
         WHERE id = $4 AND owner_id = $5`,
        [masteredCount, learningCount, nowIso, deckId, ownerId]
      );

      await client.query('COMMIT');
      return { deck: updatedDeck, cards: updatedCards };
    } catch (e: any) {
      await client.query('ROLLBACK').catch(() => {});
      console.warn('[QuizDB] recordFlashcardReviewForOwner fallback:', e?.message);
    } finally {
      client.release();
    }
  }

  memoryStore.flashcards = memoryStore.flashcards.map((c) => {
    const found = updatedCards.find((u) => u.id === c.id);
    return found || c;
  });
  memoryStore.flashcardDecks = memoryStore.flashcardDecks.map((d) =>
    d.id === deckId ? updatedDeck : d
  );
  memoryStore.flashcardReviews.push({
    id: memoryStore.flashcardReviews.length + 1,
    deckId,
    cardId,
    userId: ownerId,
    rating,
    reviewedAt: nowIso,
  });
  saveLocalQuizStore();

  return { deck: updatedDeck, cards: updatedCards };
}

export async function resetFlashcardDeckProgressForOwner(
  ownerId: number,
  deckId: string
): Promise<{ deck: StoredFlashcardDeck; cards: StoredFlashcard[] } | null> {
  const detail = await getFlashcardDeckDetailForOwner(ownerId, deckId);
  if (!detail) return null;

  const nowIso = new Date().toISOString();
  const resetCards = detail.cards.map((c) => ({
    ...c,
    masteryStatus: 'unseen' as FlashcardMasteryStatus,
    correctStreak: 0,
  }));
  const updatedDeck: StoredFlashcardDeck = {
    ...detail.deck,
    masteredCount: 0,
    learningCount: 0,
    updatedAt: nowIso,
  };

  if (pool) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `UPDATE flashcards SET mastery_status = 'unseen', correct_streak = 0 WHERE deck_id = $1`,
        [deckId]
      );
      await client.query(
        `UPDATE flashcard_decks SET mastered_count = 0, learning_count = 0, updated_at = $1 WHERE id = $2 AND owner_id = $3`,
        [nowIso, deckId, ownerId]
      );
      await client.query('COMMIT');
      return { deck: updatedDeck, cards: resetCards };
    } catch (e: any) {
      await client.query('ROLLBACK').catch(() => {});
    } finally {
      client.release();
    }
  }

  memoryStore.flashcards = memoryStore.flashcards.map((c) =>
    c.deckId === deckId ? { ...c, masteryStatus: 'unseen', correctStreak: 0 } : c
  );
  memoryStore.flashcardDecks = memoryStore.flashcardDecks.map((d) =>
    d.id === deckId ? updatedDeck : d
  );
  saveLocalQuizStore();
  return { deck: updatedDeck, cards: resetCards };
}

export async function deleteFlashcardDeckForOwner(
  ownerId: number,
  deckId: string
): Promise<boolean> {
  memoryStore.flashcards = memoryStore.flashcards.filter((c) => c.deckId !== deckId);
  memoryStore.flashcardReviews = memoryStore.flashcardReviews.filter((r) => r.deckId !== deckId);
  memoryStore.flashcardDecks = memoryStore.flashcardDecks.filter(
    (d) => !(d.id === deckId && d.ownerId === ownerId)
  );
  saveLocalQuizStore();

  if (pool) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const check = await client.query(
        `SELECT id FROM flashcard_decks WHERE id = $1 AND owner_id = $2 LIMIT 1`,
        [deckId, ownerId]
      );
      if (check.rows.length === 0) {
        await client.query('ROLLBACK');
        return false;
      }
      await client.query(`DELETE FROM flashcard_reviews WHERE deck_id = $1`, [deckId]);
      await client.query(`DELETE FROM flashcards WHERE deck_id = $1`, [deckId]);
      await client.query(`DELETE FROM flashcard_decks WHERE id = $1 AND owner_id = $2`, [
        deckId,
        ownerId,
      ]);
      await client.query('COMMIT');
      return true;
    } catch (e: any) {
      await client.query('ROLLBACK').catch(() => {});
    } finally {
      client.release();
    }
  }
  return true;
}

// ============================================================================
// QUIZZES CRUD, GENERATION & PUBLIC PARTICIPATION (PHASE B)
// ============================================================================

export async function listUserQuizzes(ownerId: number): Promise<StoredQuiz[]> {
  if (pool) {
    try {
      const res = await pool.query(
        `SELECT * FROM quizzes WHERE owner_id = $1 ORDER BY created_at DESC`,
        [ownerId]
      );
      return res.rows.map(mapDbQuizRow);
    } catch (e) {
      console.warn('[QuizDB] Fallback to local store on listUserQuizzes:', (e as any)?.message);
    }
  }
  return memoryStore.quizzes
    .filter((q) => q.ownerId === ownerId)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

/**
 * Create a new Quiz from an extracted document or an existing shared sourceDocumentId
 * using the 100% deterministic non-AI engine inside an atomic SQL transaction.
 */
export async function createAndGenerateQuizForOwner(
  ownerId: number,
  payload: {
    sourceDocumentId?: string | null;
    originalFilename?: string;
    mimeType?: string;
    fileSize?: number;
    extractedText?: string;
    pageCount?: number;
    usedOcr?: boolean;
    title?: string;
    description?: string;
    questionCount?: number;
    difficulty?: QuizDifficulty;
    questionTypeMode?: QuizQuestionTypeMode;
    answerMode?: QuizAnswerMode;
    language?: QuizLanguage;
    selectedSectionIndices?: number[];
    timeLimitMinutes?: number | null;
    shuffleQuestions?: boolean;
    showExplanations?: boolean;
    showLeaderboard?: boolean;
  }
): Promise<{
  quiz: StoredQuiz;
  questions: StoredQuizQuestion[];
  sourceDocument: StoredQuizSourceDoc;
  documentStats: any;
}> {
  const now = new Date().toISOString();
  const quizId = `quiz_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;

  let existingSourceDoc: StoredQuizSourceDoc | null = null;
  if (payload.sourceDocumentId) {
    existingSourceDoc = await getSourceDocumentForOwner(ownerId, payload.sourceDocumentId);
  }

  const effectiveText = existingSourceDoc
    ? existingSourceDoc.extractedText
    : String(payload.extractedText || '');
  const effectiveFilename = existingSourceDoc
    ? existingSourceDoc.originalFilename
    : payload.originalFilename || 'document.txt';

  const rawCount = Number(payload.questionCount);
  const reqCount = !isNaN(rawCount) && rawCount >= 1 && rawCount <= 500 ? Math.round(rawCount) : 10;

  const difficulty: QuizDifficulty = ['easy', 'medium', 'hard'].includes(String(payload.difficulty))
    ? (payload.difficulty as QuizDifficulty)
    : 'medium';
  const questionTypeMode: QuizQuestionTypeMode = [
    'mcq',
    'mcq_multiple',
    'true_false',
    'short_answer',
    'mixed',
  ].includes(String(payload.questionTypeMode))
    ? (payload.questionTypeMode as QuizQuestionTypeMode)
    : 'mixed';
  const answerMode: QuizAnswerMode =
    payload.answerMode === 'demonstration' ? 'demonstration' : 'evaluation';

  const sections = parseDocumentIntoSections(effectiveText);
  const genResult = generateQuizFromText({
    rawText: effectiveText,
    documentTitle: payload.title || effectiveFilename,
    questionCount: reqCount,
    difficulty,
    questionTypeMode,
    language: payload.language || 'auto',
    selectedSectionIndices: payload.selectedSectionIndices,
  });

  const finalTitle = (payload.title || '').trim() || genResult.suggestedTitle;
  const finalDescription = (payload.description || '').trim() || genResult.suggestedDescription;
  const slug = slugifyQuizTitle(finalTitle);

  const sourceDoc: StoredQuizSourceDoc =
    existingSourceDoc || {
      id: `qdoc_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
      userId: ownerId,
      originalFilename: effectiveFilename,
      mimeType: payload.mimeType || 'text/plain',
      fileSize: Number(payload.fileSize || effectiveText.length),
      extractedText: effectiveText,
      structuredSectionsJson: sections,
      pageCount: Number(payload.pageCount || Math.max(1, sections.length)),
      usedOcr: Boolean(payload.usedOcr),
      createdAt: now,
    };

  const quiz: StoredQuiz = {
    id: quizId,
    ownerId,
    sourceDocumentId: sourceDoc.id,
    slug,
    title: finalTitle,
    description: finalDescription,
    difficulty,
    questionTypeMode,
    answerMode,
    requestedQuestionCount: reqCount,
    timeLimitMinutes:
      payload.timeLimitMinutes && Number(payload.timeLimitMinutes) > 0
        ? Number(payload.timeLimitMinutes)
        : null,
    shuffleQuestions: Boolean(payload.shuffleQuestions),
    showExplanations: payload.showExplanations !== false,
    showLeaderboard: payload.showLeaderboard !== false,
    status: 'draft',
    currentPublishedVersion: 0,
    viewsCount: 0,
    participationsCount: 0,
    createdAt: now,
    publishedAt: null,
    updatedAt: now,
  };

  const storedQuestions: StoredQuizQuestion[] = genResult.questions.map((q, idx) => {
    const qId = `qq_${Date.now()}_${idx}_${crypto.randomBytes(3).toString('hex')}`;
    const opts: StoredQuizOption[] = (q.options || []).map((o, oIdx) => ({
      id: `qo_${Date.now()}_${idx}_${oIdx}_${crypto.randomBytes(2).toString('hex')}`,
      questionId: qId,
      position: oIdx,
      optionText: o.optionText,
      isCorrect: Boolean(o.isCorrect),
    }));
    return {
      id: qId,
      quizId,
      position: idx,
      questionType: q.questionType,
      prompt: q.prompt,
      hint: q.hint || '',
      explanation: q.explanation,
      correctAnswerText: q.correctAnswerText,
      sourceExcerpt: q.sourceExcerpt,
      sourceReference: q.sourceReference,
      confidenceScore: q.confidenceScore,
      options: opts,
      createdAt: now,
      updatedAt: now,
    };
  });

  if (pool) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      if (!existingSourceDoc) {
        await client.query(
          `INSERT INTO quiz_source_documents
            (id, user_id, original_filename, mime_type, file_size, extracted_text, structured_sections_json, page_count, used_ocr, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
          [
            sourceDoc.id,
            sourceDoc.userId,
            sourceDoc.originalFilename,
            sourceDoc.mimeType,
            sourceDoc.fileSize,
            sourceDoc.extractedText,
            JSON.stringify(sourceDoc.structuredSectionsJson),
            sourceDoc.pageCount,
            sourceDoc.usedOcr,
            sourceDoc.createdAt,
          ]
        );
      }

      await client.query(
        `INSERT INTO quizzes
          (id, owner_id, source_document_id, slug, title, description, difficulty, question_type_mode, answer_mode, requested_question_count, time_limit_minutes, shuffle_questions, show_explanations, show_leaderboard, status, current_published_version, views_count, participations_count, created_at, published_at, updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21)`,
        [
          quiz.id,
          quiz.ownerId,
          quiz.sourceDocumentId,
          quiz.slug,
          quiz.title,
          quiz.description,
          quiz.difficulty,
          quiz.questionTypeMode,
          quiz.answerMode,
          quiz.requestedQuestionCount,
          quiz.timeLimitMinutes,
          quiz.shuffleQuestions,
          quiz.showExplanations,
          quiz.showLeaderboard,
          quiz.status,
          quiz.currentPublishedVersion,
          quiz.viewsCount,
          quiz.participationsCount,
          quiz.createdAt,
          quiz.publishedAt,
          quiz.updatedAt,
        ]
      );

      for (const q of storedQuestions) {
        await client.query(
          `INSERT INTO quiz_questions
            (id, quiz_id, position, question_type, prompt, hint, explanation, correct_answer_text, source_excerpt, source_reference, confidence_score, created_at, updated_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
          [
            q.id,
            q.quizId,
            q.position,
            q.questionType,
            q.prompt,
            q.hint,
            q.explanation,
            q.correctAnswerText,
            q.sourceExcerpt,
            q.sourceReference,
            q.confidenceScore,
            q.createdAt,
            q.updatedAt,
          ]
        );
        for (const opt of q.options) {
          await client.query(
            `INSERT INTO quiz_options (id, question_id, position, option_text, is_correct)
             VALUES ($1,$2,$3,$4,$5)`,
            [opt.id, opt.questionId, opt.position, opt.optionText, opt.isCorrect]
          );
        }
      }
      await client.query('COMMIT');
      return {
        quiz,
        questions: storedQuestions,
        sourceDocument: sourceDoc,
        documentStats: genResult.documentStats,
      };
    } catch (e: any) {
      await client.query('ROLLBACK').catch(() => {});
      console.warn('[QuizDB] PostgreSQL insert fallback to local store:', e?.message);
    } finally {
      client.release();
    }
  }

  if (!existingSourceDoc) {
    memoryStore.sourceDocuments.push(sourceDoc);
  }
  memoryStore.quizzes.unshift(quiz);
  memoryStore.questions.push(...storedQuestions);
  saveLocalQuizStore();

  return {
    quiz,
    questions: storedQuestions,
    sourceDocument: sourceDoc,
    documentStats: genResult.documentStats,
  };
}

export async function getQuizDetailForOwner(
  ownerId: number,
  quizId: string
): Promise<{
  quiz: StoredQuiz;
  questions: StoredQuizQuestion[];
  sessions: StoredQuizSession[];
} | null> {
  if (pool) {
    try {
      const qRes = await pool.query(
        `SELECT * FROM quizzes WHERE id = $1 AND owner_id = $2 LIMIT 1`,
        [quizId, ownerId]
      );
      if (qRes.rows.length === 0) {
        return null;
      }
      const quiz = mapDbQuizRow(qRes.rows[0]);
      const questionsRes = await pool.query(
        `SELECT * FROM quiz_questions WHERE quiz_id = $1 ORDER BY position ASC`,
        [quizId]
      );
      const questions: StoredQuizQuestion[] = [];
      for (const qr of questionsRes.rows) {
        const optsRes = await pool.query(
          `SELECT * FROM quiz_options WHERE question_id = $1 ORDER BY position ASC`,
          [qr.id]
        );
        questions.push({
          id: qr.id,
          quizId: qr.quiz_id,
          position: Number(qr.position || 0),
          questionType: qr.question_type as QuizQuestionType,
          prompt: qr.prompt,
          hint: qr.hint || '',
          explanation: qr.explanation || '',
          correctAnswerText: qr.correct_answer_text || '',
          sourceExcerpt: qr.source_excerpt || '',
          sourceReference: qr.source_reference || '',
          confidenceScore: Number(qr.confidence_score || 80),
          options: optsRes.rows.map((or: any) => ({
            id: or.id,
            questionId: or.question_id,
            position: Number(or.position || 0),
            optionText: or.option_text,
            isCorrect: Boolean(or.is_correct),
          })),
          createdAt: qr.created_at ? new Date(qr.created_at).toISOString() : new Date().toISOString(),
          updatedAt: qr.updated_at ? new Date(qr.updated_at).toISOString() : new Date().toISOString(),
        });
      }
      const sessRes = await pool.query(
        `SELECT * FROM quiz_sessions WHERE quiz_id = $1 AND status = 'completed' ORDER BY completed_at DESC LIMIT 100`,
        [quizId]
      );
      const sessions: StoredQuizSession[] = sessRes.rows.map((sr: any) => ({
        id: sr.id,
        quizId: sr.quiz_id,
        publishedVersionNumber: Number(sr.published_version_number || 1),
        participantName: sr.participant_name,
        participantFingerprint: sr.participant_fingerprint,
        status: sr.status,
        score: Number(sr.score || 0),
        totalQuestions: Number(sr.total_questions || 0),
        skippedCount: Number(sr.skipped_count || 0),
        isDemo: Boolean(sr.is_demo),
        percentage: Number(sr.percentage || 0),
        durationSeconds: Number(sr.duration_seconds || 0),
        startedAt: sr.started_at ? new Date(sr.started_at).toISOString() : new Date().toISOString(),
        completedAt: sr.completed_at ? new Date(sr.completed_at).toISOString() : null,
      }));
      return { quiz, questions, sessions };
    } catch (e: any) {
      console.warn('[QuizDB] getQuizDetailForOwner fallback:', e?.message);
    }
  }

  const quiz = memoryStore.quizzes.find((q) => q.id === quizId && q.ownerId === ownerId);
  if (!quiz) return null;
  const questions = memoryStore.questions
    .filter((q) => q.quizId === quizId)
    .sort((a, b) => a.position - b.position);
  const sessions = memoryStore.sessions
    .filter((s) => s.quizId === quizId && s.status === 'completed')
    .sort(
      (a, b) =>
        new Date(b.completedAt || b.startedAt).getTime() -
        new Date(a.completedAt || a.startedAt).getTime()
    );

  return { quiz, questions, sessions };
}

export async function updateQuizForOwner(
  ownerId: number,
  quizId: string,
  updates: {
    title?: string;
    description?: string;
    difficulty?: QuizDifficulty;
    questionTypeMode?: QuizQuestionTypeMode;
    answerMode?: QuizAnswerMode;
    timeLimitMinutes?: number | null;
    shuffleQuestions?: boolean;
    showExplanations?: boolean;
    showLeaderboard?: boolean;
    questions?: Array<{
      id?: string;
      questionType: QuizQuestionType;
      prompt: string;
      hint?: string;
      explanation?: string;
      correctAnswerText?: string;
      sourceExcerpt?: string;
      sourceReference?: string;
      confidenceScore?: number;
      options?: Array<{
        id?: string;
        optionText: string;
        isCorrect: boolean;
      }>;
    }>;
  }
): Promise<{ quiz: StoredQuiz; questions: StoredQuizQuestion[] } | null> {
  const existing = await getQuizDetailForOwner(ownerId, quizId);
  if (!existing) return null;

  const now = new Date().toISOString();
  const updatedQuiz: StoredQuiz = {
    ...existing.quiz,
    title:
      updates.title !== undefined
        ? String(updates.title).trim() || existing.quiz.title
        : existing.quiz.title,
    description:
      updates.description !== undefined
        ? String(updates.description).trim()
        : existing.quiz.description,
    difficulty: updates.difficulty || existing.quiz.difficulty,
    questionTypeMode: updates.questionTypeMode || existing.quiz.questionTypeMode,
    answerMode:
      updates.answerMode !== undefined
        ? updates.answerMode === 'demonstration'
          ? 'demonstration'
          : 'evaluation'
        : existing.quiz.answerMode,
    timeLimitMinutes:
      updates.timeLimitMinutes !== undefined
        ? updates.timeLimitMinutes && Number(updates.timeLimitMinutes) > 0
          ? Number(updates.timeLimitMinutes)
          : null
        : existing.quiz.timeLimitMinutes,
    shuffleQuestions:
      updates.shuffleQuestions !== undefined
        ? Boolean(updates.shuffleQuestions)
        : existing.quiz.shuffleQuestions,
    showExplanations:
      updates.showExplanations !== undefined
        ? Boolean(updates.showExplanations)
        : existing.quiz.showExplanations,
    showLeaderboard:
      updates.showLeaderboard !== undefined
        ? Boolean(updates.showLeaderboard)
        : existing.quiz.showLeaderboard,
    updatedAt: now,
  };

  let updatedQuestions = existing.questions;
  if (Array.isArray(updates.questions)) {
    updatedQuestions = updates.questions.map((q, idx) => {
      const qId = q.id || `qq_${Date.now()}_${idx}_${crypto.randomBytes(3).toString('hex')}`;
      const opts: StoredQuizOption[] = Array.isArray(q.options)
        ? q.options.map((o, oIdx) => ({
            id: o.id || `qo_${Date.now()}_${idx}_${oIdx}_${crypto.randomBytes(2).toString('hex')}`,
            questionId: qId,
            position: oIdx,
            optionText: String(o.optionText || '').trim(),
            isCorrect: Boolean(o.isCorrect),
          }))
        : [];
      const correctOpts = opts.filter((o) => o.isCorrect);
      return {
        id: qId,
        quizId,
        position: idx,
        questionType: q.questionType || 'mcq',
        prompt: String(q.prompt || '').trim(),
        hint: String(q.hint ?? existing.questions[idx]?.hint ?? '').trim(),
        explanation: String(q.explanation || '').trim(),
        correctAnswerText:
          q.questionType === 'short_answer'
            ? String(q.correctAnswerText || '').trim()
            : correctOpts.length > 0
            ? correctOpts.map((o) => o.optionText).join(' ; ')
            : String(q.correctAnswerText || '').trim(),
        sourceExcerpt: String(q.sourceExcerpt || ''),
        sourceReference: String(q.sourceReference || ''),
        confidenceScore: Number(q.confidenceScore || 85),
        options: opts,
        createdAt: now,
        updatedAt: now,
      };
    });
  }

  if (pool) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `UPDATE quizzes
         SET title = $1, description = $2, difficulty = $3, question_type_mode = $4,
             answer_mode = $5, time_limit_minutes = $6, shuffle_questions = $7,
             show_explanations = $8, show_leaderboard = $9, updated_at = $10
         WHERE id = $11 AND owner_id = $12`,
        [
          updatedQuiz.title,
          updatedQuiz.description,
          updatedQuiz.difficulty,
          updatedQuiz.questionTypeMode,
          updatedQuiz.answerMode,
          updatedQuiz.timeLimitMinutes,
          updatedQuiz.shuffleQuestions,
          updatedQuiz.showExplanations,
          updatedQuiz.showLeaderboard,
          updatedQuiz.updatedAt,
          quizId,
          ownerId,
        ]
      );

      if (Array.isArray(updates.questions)) {
        const oldQIds = existing.questions.map((q) => q.id);
        if (oldQIds.length > 0) {
          await client.query(`DELETE FROM quiz_options WHERE question_id = ANY($1::text[])`, [oldQIds]);
        }
        await client.query(`DELETE FROM quiz_questions WHERE quiz_id = $1`, [quizId]);

        for (const q of updatedQuestions) {
          await client.query(
            `INSERT INTO quiz_questions
              (id, quiz_id, position, question_type, prompt, hint, explanation, correct_answer_text, source_excerpt, source_reference, confidence_score, created_at, updated_at)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
            [
              q.id,
              q.quizId,
              q.position,
              q.questionType,
              q.prompt,
              q.hint,
              q.explanation,
              q.correctAnswerText,
              q.sourceExcerpt,
              q.sourceReference,
              q.confidenceScore,
              q.createdAt,
              q.updatedAt,
            ]
          );
          for (const opt of q.options) {
            await client.query(
              `INSERT INTO quiz_options (id, question_id, position, option_text, is_correct)
               VALUES ($1,$2,$3,$4,$5)`,
              [opt.id, opt.questionId, opt.position, opt.optionText, opt.isCorrect]
            );
          }
        }
      }
      await client.query('COMMIT');
      return { quiz: updatedQuiz, questions: updatedQuestions };
    } catch (e: any) {
      await client.query('ROLLBACK').catch(() => {});
      console.warn('[QuizDB] updateQuizForOwner fallback:', e?.message);
    } finally {
      client.release();
    }
  }

  memoryStore.quizzes = memoryStore.quizzes.map((q) => (q.id === quizId ? updatedQuiz : q));
  memoryStore.questions = [
    ...memoryStore.questions.filter((q) => q.quizId !== quizId),
    ...updatedQuestions,
  ];
  saveLocalQuizStore();

  return { quiz: updatedQuiz, questions: updatedQuestions };
}

export async function regenerateQuizQuestionsForOwner(
  ownerId: number,
  quizId: string,
  options: {
    replaceQuestionId?: string;
    questionCount?: number;
    difficulty?: QuizDifficulty;
    questionTypeMode?: QuizQuestionTypeMode;
  }
): Promise<{ quiz: StoredQuiz; questions: StoredQuizQuestion[] } | null> {
  const detail = await getQuizDetailForOwner(ownerId, quizId);
  if (!detail) return null;

  let extractedText = '';
  if (pool && detail.quiz.sourceDocumentId) {
    try {
      const docRes = await pool.query(
        `SELECT extracted_text FROM quiz_source_documents WHERE id = $1 LIMIT 1`,
        [detail.quiz.sourceDocumentId]
      );
      if (docRes.rows.length > 0) {
        extractedText = docRes.rows[0].extracted_text || '';
      }
    } catch (_e) {}
  }
  if (!extractedText && detail.quiz.sourceDocumentId) {
    const localDoc = memoryStore.sourceDocuments.find((d) => d.id === detail.quiz.sourceDocumentId);
    if (localDoc) extractedText = localDoc.extractedText;
  }

  if (!extractedText) {
    extractedText = detail.questions
      .map((q) => q.sourceExcerpt || q.explanation || q.prompt)
      .join('\n\n');
  }

  const targetDifficulty = options.difficulty || detail.quiz.difficulty;
  const targetMode = options.questionTypeMode || detail.quiz.questionTypeMode;
  const targetCount = options.questionCount || detail.quiz.requestedQuestionCount || 10;

  if (options.replaceQuestionId) {
    const existingPrompts = detail.questions.map((q) => q.prompt);
    const gen = generateQuizFromText({
      rawText: extractedText,
      documentTitle: detail.quiz.title,
      questionCount: 5,
      difficulty: targetDifficulty,
      questionTypeMode: targetMode,
      excludePrompts: existingPrompts,
    });
    const replacement = gen.questions[0];
    if (!replacement) {
      return { quiz: detail.quiz, questions: detail.questions };
    }

    const updatedList = detail.questions.map((q) =>
      q.id === options.replaceQuestionId
        ? {
            ...q,
            questionType: replacement.questionType,
            prompt: replacement.prompt,
            hint: replacement.hint,
            explanation: replacement.explanation,
            correctAnswerText: replacement.correctAnswerText,
            sourceExcerpt: replacement.sourceExcerpt,
            sourceReference: replacement.sourceReference,
            confidenceScore: replacement.confidenceScore,
            options: replacement.options.map((o, idx) => ({
              id: `qo_${Date.now()}_${idx}`,
              questionId: q.id,
              position: idx,
              optionText: o.optionText,
              isCorrect: o.isCorrect,
            })),
          }
        : q
    );

    return updateQuizForOwner(ownerId, quizId, { questions: updatedList });
  }

  const genAll = generateQuizFromText({
    rawText: extractedText,
    documentTitle: detail.quiz.title,
    questionCount: targetCount,
    difficulty: targetDifficulty,
    questionTypeMode: targetMode,
  });

  return updateQuizForOwner(ownerId, quizId, {
    difficulty: targetDifficulty,
    questionTypeMode: targetMode,
    questions: genAll.questions,
  });
}

export async function publishQuizForOwner(
  ownerId: number,
  quizId: string
): Promise<{
  quiz?: StoredQuiz;
  publishedVersion?: StoredQuizPublishedVersion;
  error?: string;
}> {
  const detail = await getQuizDetailForOwner(ownerId, quizId);
  if (!detail) {
    return { error: 'Quiz introuvable ou accès non autorisé.' };
  }

  if (detail.questions.length === 0) {
    return { error: 'Votre quiz doit contenir au moins une question valide avant d’être publié.' };
  }

  for (let i = 0; i < detail.questions.length; i++) {
    const q = detail.questions[i];
    if (!q.prompt || !q.prompt.trim()) {
      return { error: `La question n°${i + 1} ne contient aucun énoncé.` };
    }
    if (
      q.questionType === 'mcq' ||
      q.questionType === 'mcq_multiple' ||
      q.questionType === 'true_false'
    ) {
      if (!q.options || q.options.length < 2) {
        return { error: `La question n°${i + 1} doit comporter au moins 2 choix de réponse.` };
      }
      if (!q.options.some((o) => o.isCorrect)) {
        return { error: `Veuillez sélectionner au moins une bonne réponse pour la question n°${i + 1}.` };
      }
    } else if (q.questionType === 'short_answer' && !q.correctAnswerText?.trim()) {
      return { error: `Veuillez indiquer la réponse attendue pour la question n°${i + 1}.` };
    }
  }

  const now = new Date().toISOString();
  const nextVersionNumber = (detail.quiz.currentPublishedVersion || 0) + 1;
  const pubVersionId = `qpub_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;

  const publishedVersion: StoredQuizPublishedVersion = {
    id: pubVersionId,
    quizId,
    versionNumber: nextVersionNumber,
    snapshotJson: {
      title: detail.quiz.title,
      description: detail.quiz.description,
      difficulty: detail.quiz.difficulty,
      answerMode: detail.quiz.answerMode,
      timeLimitMinutes: detail.quiz.timeLimitMinutes,
      shuffleQuestions: detail.quiz.shuffleQuestions,
      showExplanations: detail.quiz.showExplanations,
      showLeaderboard: detail.quiz.showLeaderboard,
      questions: detail.questions,
    },
    publishedAt: now,
  };

  const updatedQuiz: StoredQuiz = {
    ...detail.quiz,
    status: 'published',
    currentPublishedVersion: nextVersionNumber,
    publishedAt: now,
    updatedAt: now,
  };

  if (pool) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `INSERT INTO quiz_published_versions (id, quiz_id, version_number, snapshot_json, published_at)
         VALUES ($1, $2, $3, $4, $5)`,
        [
          publishedVersion.id,
          publishedVersion.quizId,
          publishedVersion.versionNumber,
          JSON.stringify(publishedVersion.snapshotJson),
          publishedVersion.publishedAt,
        ]
      );
      await client.query(
        `UPDATE quizzes
         SET status = 'published', current_published_version = $1, published_at = $2, updated_at = $3
         WHERE id = $4 AND owner_id = $5`,
        [nextVersionNumber, now, now, quizId, ownerId]
      );
      await client.query('COMMIT');
      return { quiz: updatedQuiz, publishedVersion };
    } catch (e: any) {
      await client.query('ROLLBACK').catch(() => {});
      console.warn('[QuizDB] publishQuizForOwner fallback:', e?.message);
    } finally {
      client.release();
    }
  }

  memoryStore.quizzes = memoryStore.quizzes.map((q) => (q.id === quizId ? updatedQuiz : q));
  memoryStore.publishedVersions.push(publishedVersion);
  saveLocalQuizStore();

  return { quiz: updatedQuiz, publishedVersion };
}

export async function deleteQuizForOwner(ownerId: number, quizId: string): Promise<boolean> {
  const sessionIds = new Set(
    memoryStore.sessions.filter((s) => s.quizId === quizId).map((s) => s.id)
  );
  memoryStore.answers = memoryStore.answers.filter((a) => !sessionIds.has(a.sessionId));
  memoryStore.sessions = memoryStore.sessions.filter((s) => s.quizId !== quizId);
  memoryStore.questions = memoryStore.questions.filter((q) => q.quizId !== quizId);
  memoryStore.publishedVersions = memoryStore.publishedVersions.filter((p) => p.quizId !== quizId);
  memoryStore.conversionEvents = memoryStore.conversionEvents.filter((c) => c.quizId !== quizId);
  memoryStore.quizzes = memoryStore.quizzes.filter(
    (q) => !(q.id === quizId && q.ownerId === ownerId)
  );
  saveLocalQuizStore();

  if (pool) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const checkRes = await client.query(
        `SELECT id, source_document_id FROM quizzes WHERE id = $1 AND owner_id = $2 LIMIT 1`,
        [quizId, ownerId]
      );
      if (checkRes.rows.length === 0) {
        await client.query('ROLLBACK');
        return false;
      }

      await client.query(
        `DELETE FROM quiz_answers WHERE session_id IN (SELECT id FROM quiz_sessions WHERE quiz_id = $1)`,
        [quizId]
      );
      await client.query(`DELETE FROM quiz_sessions WHERE quiz_id = $1`, [quizId]);
      await client.query(
        `DELETE FROM quiz_options WHERE question_id IN (SELECT id FROM quiz_questions WHERE quiz_id = $1)`,
        [quizId]
      );
      await client.query(`DELETE FROM quiz_questions WHERE quiz_id = $1`, [quizId]);
      await client.query(`DELETE FROM quiz_published_versions WHERE quiz_id = $1`, [quizId]);
      await client.query(`DELETE FROM quiz_conversion_events WHERE quiz_id = $1`, [quizId]);
      await client.query(`DELETE FROM quizzes WHERE id = $1 AND owner_id = $2`, [quizId, ownerId]);
      await client.query('COMMIT');
      return true;
    } catch (e: any) {
      await client.query('ROLLBACK').catch(() => {});
      console.warn('[QuizDB] deleteQuizForOwner fallback:', e?.message);
    } finally {
      client.release();
    }
  }
  return true;
}

/**
 * PUBLIC ROUTE: Load a published quiz by its slug.
 * - In 'evaluation' mode (default): NEVER expose isCorrect, correctAnswerText, or explanation before submission.
 * - In 'demonstration' mode: include isCorrect, correctAnswerText, and explanation for pedagogical demonstration.
 */
export async function getPublicQuizBySlug(slug: string): Promise<{
  error?: string;
  status?: number;
  quiz?: {
    id: string;
    slug: string;
    title: string;
    description: string;
    difficulty: QuizDifficulty;
    answerMode: QuizAnswerMode;
    timeLimitMinutes: number | null;
    shuffleQuestions: boolean;
    showExplanations: boolean;
    showLeaderboard: boolean;
    versionNumber: number;
    questionCount: number;
    participationsCount: number;
    questions: Array<{
      id: string;
      position: number;
      questionType: QuizQuestionType;
      prompt: string;
      hint: string;
      sourceReference?: string;
      explanation?: string;
      correctAnswerText?: string;
      options: Array<{
        id: string;
        position: number;
        optionText: string;
        isCorrect?: boolean;
      }>;
    }>;
    leaderboard: Array<{
      participantName: string;
      score: number;
      totalQuestions: number;
      percentage: number;
      durationSeconds: number;
      completedAt: string;
    }>;
  };
}> {
  let quizRecord: StoredQuiz | null = null;
  let snapshot: StoredQuizPublishedVersion['snapshotJson'] | null = null;
  let versionNumber = 1;

  if (pool) {
    try {
      const qRes = await pool.query(`SELECT * FROM quizzes WHERE slug = $1 LIMIT 1`, [slug]);
      if (qRes.rows.length > 0) {
        quizRecord = mapDbQuizRow(qRes.rows[0]);
        if (quizRecord.status === 'published') {
          await pool.query(`UPDATE quizzes SET views_count = views_count + 1 WHERE id = $1`, [
            quizRecord.id,
          ]);
          const vRes = await pool.query(
            `SELECT * FROM quiz_published_versions WHERE quiz_id = $1 ORDER BY version_number DESC LIMIT 1`,
            [quizRecord.id]
          );
          if (vRes.rows.length > 0) {
            versionNumber = Number(vRes.rows[0].version_number || 1);
            snapshot = vRes.rows[0].snapshot_json;
          }
        }
      }
    } catch (e: any) {
      console.warn('[QuizDB] getPublicQuizBySlug DB fallback:', e?.message);
    }
  }

  if (!quizRecord && !pool) {
    const localQuiz = memoryStore.quizzes.find((q) => q.slug === slug);
    if (localQuiz) {
      localQuiz.viewsCount = (localQuiz.viewsCount || 0) + 1;
      quizRecord = localQuiz;
      const latestVer = memoryStore.publishedVersions
        .filter((v) => v.quizId === localQuiz.id)
        .sort((a, b) => b.versionNumber - a.versionNumber)[0];
      if (latestVer) {
        versionNumber = latestVer.versionNumber;
        snapshot = latestVer.snapshotJson;
      }
    }
  }

  if (!quizRecord || quizRecord.status !== 'published' || !snapshot) {
    return {
      status: 404,
      error: 'Ce quiz est introuvable ou n’est plus publié.',
    };
  }

  const effectiveAnswerMode: QuizAnswerMode =
    snapshot.answerMode === 'demonstration' || quizRecord.answerMode === 'demonstration'
      ? 'demonstration'
      : 'evaluation';
  const isDemoMode = effectiveAnswerMode === 'demonstration';

  let publicQuestions = (snapshot.questions || []).map((q, idx) => ({
    id: q.id,
    position: idx,
    questionType: q.questionType,
    prompt: q.prompt,
    hint: q.hint || (q.sourceReference ? `Indice : reportez-vous à ${q.sourceReference} du document.` : 'Indice : relisez attentivement les termes clés de la question.'),
    sourceReference: q.sourceReference || '',
    ...(isDemoMode
      ? {
          explanation: q.explanation || '',
          correctAnswerText: q.correctAnswerText || '',
        }
      : {}),
    options: (q.options || []).map((o, oIdx) => ({
      id: o.id,
      position: oIdx,
      optionText: o.optionText,
      ...(isDemoMode ? { isCorrect: Boolean(o.isCorrect) } : {}),
    })),
  }));

  if (snapshot.shuffleQuestions) {
    publicQuestions = [...publicQuestions].sort(() => Math.random() - 0.5);
  }

  const leaderboard = await getQuizLeaderboard(quizRecord.id);

  return {
    quiz: {
      id: quizRecord.id,
      slug: quizRecord.slug,
      title: snapshot.title || quizRecord.title,
      description: snapshot.description || quizRecord.description,
      difficulty: snapshot.difficulty || quizRecord.difficulty,
      answerMode: effectiveAnswerMode,
      timeLimitMinutes: snapshot.timeLimitMinutes ?? quizRecord.timeLimitMinutes,
      shuffleQuestions: Boolean(snapshot.shuffleQuestions),
      showExplanations: snapshot.showExplanations !== false,
      showLeaderboard: snapshot.showLeaderboard !== false,
      versionNumber,
      questionCount: publicQuestions.length,
      participationsCount: quizRecord.participationsCount,
      questions: publicQuestions,
      leaderboard: snapshot.showLeaderboard !== false ? leaderboard : [],
    },
  };
}

export async function getQuizLeaderboard(quizId: string) {
  if (pool) {
    try {
      const res = await pool.query(
        `SELECT participant_name, score, total_questions, percentage, duration_seconds, completed_at
         FROM quiz_sessions
         WHERE quiz_id = $1 AND status = 'completed' AND (is_demo IS FALSE OR is_demo IS NULL)
           AND participant_name IS NOT NULL AND TRIM(participant_name) <> ''
         ORDER BY percentage DESC, duration_seconds ASC, completed_at ASC
         LIMIT 5`,
        [quizId]
      );
      return res.rows.map((r: any) => ({
        participantName: r.participant_name,
        score: Number(r.score || 0),
        totalQuestions: Number(r.total_questions || 0),
        percentage: Number(r.percentage || 0),
        durationSeconds: Number(r.duration_seconds || 0),
        completedAt: r.completed_at
          ? new Date(r.completed_at).toISOString()
          : new Date().toISOString(),
      }));
    } catch (_e) {}
  }

  return memoryStore.sessions
    .filter(
      (s) =>
        s.quizId === quizId &&
        s.status === 'completed' &&
        !s.isDemo &&
        s.participantName &&
        s.participantName.trim()
    )
    .sort((a, b) => b.percentage - a.percentage || a.durationSeconds - b.durationSeconds)
    .slice(0, 5)
    .map((s) => ({
      participantName: s.participantName || 'Participant',
      score: s.score,
      totalQuestions: s.totalQuestions,
      percentage: s.percentage,
      durationSeconds: s.durationSeconds,
      completedAt: s.completedAt || s.startedAt,
    }));
}

/**
 * PUBLIC ROUTE: Submit answers, grade on the server against the frozen published version,
 * protect against rapid accidental double-clicks (while permitting intentional "Recommencer ce quiz"),
 * and return detailed results including skippedCount and wrongCount.
 */
export async function submitPublicQuizSession(
  slug: string,
  payload: {
    participantName?: string;
    durationSeconds?: number;
    participantFingerprint?: string;
    isRetry?: boolean;
    isDemo?: boolean;
    answers: Record<
      string,
      { selectedOptionId?: string; selectedOptionIds?: string[]; submittedText?: string }
    >;
  }
): Promise<{
  error?: string;
  status?: number;
  result?: {
    sessionId: string;
    score: number;
    totalQuestions: number;
    correctCount: number;
    wrongCount: number;
    skippedCount: number;
    percentage: number;
    durationSeconds: number;
    isDemo: boolean;
    appreciation: string;
    corrections: Array<{
      questionId: string;
      prompt: string;
      questionType: QuizQuestionType;
      isCorrect: boolean;
      isSkipped: boolean;
      userAnswerText: string;
      correctAnswerText: string;
      explanation: string;
      sourceReference: string;
    }>;
    leaderboard: Array<{
      participantName: string;
      score: number;
      totalQuestions: number;
      percentage: number;
      durationSeconds: number;
      completedAt: string;
    }>;
  };
}> {
  let quizRecord: StoredQuiz | null = null;
  let snapshot: StoredQuizPublishedVersion['snapshotJson'] | null = null;
  let versionNumber = 1;

  if (pool) {
    try {
      const qRes = await pool.query(`SELECT * FROM quizzes WHERE slug = $1 LIMIT 1`, [slug]);
      if (qRes.rows.length > 0) {
        quizRecord = mapDbQuizRow(qRes.rows[0]);
        const vRes = await pool.query(
          `SELECT * FROM quiz_published_versions WHERE quiz_id = $1 ORDER BY version_number DESC LIMIT 1`,
          [quizRecord.id]
        );
        if (vRes.rows.length > 0) {
          versionNumber = Number(vRes.rows[0].version_number || 1);
          snapshot = vRes.rows[0].snapshot_json;
        }
      }
    } catch (_e) {}
  }

  if (!quizRecord && !pool) {
    const localQuiz = memoryStore.quizzes.find((q) => q.slug === slug);
    if (localQuiz) {
      quizRecord = localQuiz;
      const latestVer = memoryStore.publishedVersions
        .filter((v) => v.quizId === localQuiz.id)
        .sort((a, b) => b.versionNumber - a.versionNumber)[0];
      if (latestVer) {
        versionNumber = latestVer.versionNumber;
        snapshot = latestVer.snapshotJson;
      }
    }
  }

  if (!quizRecord || quizRecord.status !== 'published' || !snapshot) {
    return { status: 404, error: 'Quiz introuvable ou fermé.' };
  }

  // Anti-duplicate submission check (reject accidental rapid double-clicks within 8 seconds unless explicit retry)
  if (payload.participantFingerprint && !payload.isRetry && pool) {
    try {
      const dupRes = await pool.query(
        `SELECT id, completed_at FROM quiz_sessions
         WHERE quiz_id = $1 AND participant_fingerprint = $2
           AND completed_at > NOW() - INTERVAL '8 seconds'
         LIMIT 1`,
        [quizRecord.id, payload.participantFingerprint]
      );
      if (dupRes.rows.length > 0) {
        return {
          status: 429,
          error: 'Vos réponses viennent déjà d’être enregistrées. Veuillez patienter quelques secondes.',
        };
      }
    } catch (_e) {}
  }

  const isDemo =
    Boolean(payload.isDemo) ||
    snapshot.answerMode === 'demonstration' ||
    quizRecord.answerMode === 'demonstration';

  const questions = snapshot.questions || [];
  const totalQuestions = questions.length;
  let score = 0;
  let skippedCount = 0;
  const now = new Date().toISOString();
  const sessionId = `qses_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  const storedAnswers: StoredQuizAnswer[] = [];
  const corrections: Array<{
    questionId: string;
    prompt: string;
    questionType: QuizQuestionType;
    isCorrect: boolean;
    isSkipped: boolean;
    userAnswerText: string;
    correctAnswerText: string;
    explanation: string;
    sourceReference: string;
  }> = [];

  for (const q of questions) {
    const userAns = payload.answers?.[q.id] || {};
    let isCorrect = false;
    let isSkipped = false;
    let userAnswerText = 'Aucune réponse (Question passée)';
    let correctAnswerText = q.correctAnswerText || '';

    if (q.questionType === 'mcq_multiple') {
      const correctOptions = (q.options || []).filter((o) => o.isCorrect);
      const correctIds = new Set(correctOptions.map((o) => o.id));
      correctAnswerText = correctOptions.map((o) => o.optionText).join(' ; ');

      const submittedIds = Array.isArray(userAns.selectedOptionIds)
        ? userAns.selectedOptionIds
        : userAns.selectedOptionId
        ? [userAns.selectedOptionId]
        : [];
      const chosenOptions = (q.options || []).filter((o) => submittedIds.includes(o.id));
      if (chosenOptions.length > 0) {
        userAnswerText = chosenOptions.map((o) => o.optionText).join(' ; ');
        isCorrect =
          chosenOptions.length === correctIds.size &&
          chosenOptions.every((o) => correctIds.has(o.id));
      } else {
        isSkipped = true;
      }
    } else if (q.questionType === 'mcq' || q.questionType === 'true_false') {
      const correctOption = (q.options || []).find((o) => o.isCorrect);
      if (correctOption) {
        correctAnswerText = correctOption.optionText;
      }
      const chosenOption = (q.options || []).find((o) => o.id === userAns.selectedOptionId);
      if (chosenOption) {
        userAnswerText = chosenOption.optionText;
        isCorrect = Boolean(chosenOption.isCorrect);
      } else {
        isSkipped = true;
      }
    } else if (q.questionType === 'short_answer') {
      const submitted = String(userAns.submittedText || '')
        .trim()
        .substring(0, 300);
      if (submitted) {
        userAnswerText = submitted;
        const normSub = normalizeShortAnswer(submitted);
        const normExpected = normalizeShortAnswer(q.correctAnswerText);
        isCorrect =
          normSub.length > 0 &&
          (normSub === normExpected ||
            (normExpected.length >= 5 && normSub.includes(normExpected)) ||
            (normSub.length >= 5 && normExpected.includes(normSub)));
      } else {
        isSkipped = true;
      }
    }

    if (isCorrect) score++;
    if (isSkipped) skippedCount++;

    storedAnswers.push({
      id: `qans_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      sessionId,
      questionId: q.id,
      selectedOptionId:
        Array.isArray(userAns.selectedOptionIds) && userAns.selectedOptionIds.length > 0
          ? userAns.selectedOptionIds.join(',')
          : userAns.selectedOptionId || null,
      submittedText: userAns.submittedText ? String(userAns.submittedText).substring(0, 300) : null,
      isCorrect,
      answeredAt: now,
    });

    corrections.push({
      questionId: q.id,
      prompt: q.prompt,
      questionType: q.questionType,
      isCorrect,
      isSkipped,
      userAnswerText,
      correctAnswerText,
      explanation: snapshot.showExplanations !== false ? q.explanation : '',
      sourceReference: q.sourceReference || '',
    });
  }

  const wrongCount = Math.max(0, totalQuestions - score - skippedCount);
  const percentage = totalQuestions > 0 ? Math.round((score / totalQuestions) * 100) : 0;
  const durationSeconds = Math.max(1, Math.min(86400, Number(payload.durationSeconds || 0)));

  let appreciation =
    'Continuez vos efforts ! Relisez les explications ci-dessous pour progresser.';
  if (percentage >= 90) {
    appreciation = 'Excellent travail ! Vous maîtrisez parfaitement le contenu de ce document.';
  } else if (percentage >= 70) {
    appreciation = 'Très bon résultat ! Les notions essentielles du document sont bien acquises.';
  } else if (percentage >= 50) {
    appreciation = 'Résultat encourageant ! Quelques points clés méritent encore une relecture.';
  }

  const sessionRecord: StoredQuizSession = {
    id: sessionId,
    quizId: quizRecord.id,
    publishedVersionNumber: versionNumber,
    participantName: payload.participantName
      ? String(payload.participantName).trim().substring(0, 60)
      : null,
    participantFingerprint: payload.participantFingerprint || null,
    status: 'completed',
    score,
    totalQuestions,
    skippedCount,
    isDemo,
    percentage,
    durationSeconds,
    startedAt: now,
    completedAt: now,
  };

  if (pool) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `INSERT INTO quiz_sessions
          (id, quiz_id, published_version_number, participant_name, participant_fingerprint, status, score, total_questions, skipped_count, is_demo, percentage, duration_seconds, started_at, completed_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
        [
          sessionRecord.id,
          sessionRecord.quizId,
          sessionRecord.publishedVersionNumber,
          sessionRecord.participantName,
          sessionRecord.participantFingerprint,
          sessionRecord.status,
          sessionRecord.score,
          sessionRecord.totalQuestions,
          sessionRecord.skippedCount,
          sessionRecord.isDemo,
          sessionRecord.percentage,
          sessionRecord.durationSeconds,
          sessionRecord.startedAt,
          sessionRecord.completedAt,
        ]
      );
      for (const ans of storedAnswers) {
        await client.query(
          `INSERT INTO quiz_answers (id, session_id, question_id, selected_option_id, submitted_text, is_correct, answered_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7)`,
          [
            ans.id,
            ans.sessionId,
            ans.questionId,
            ans.selectedOptionId,
            ans.submittedText,
            ans.isCorrect,
            ans.answeredAt,
          ]
        );
      }
      // Only increment evaluation participations_count when not in demonstration mode
      if (!isDemo) {
        await client.query(
          `UPDATE quizzes SET participations_count = participations_count + 1 WHERE id = $1`,
          [quizRecord.id]
        );
      }
      await client.query('COMMIT');
    } catch (e: any) {
      await client.query('ROLLBACK').catch(() => {});
      console.warn('[QuizDB] submitPublicQuizSession fallback:', e?.message);
    } finally {
      client.release();
    }
  } else {
    memoryStore.sessions.unshift(sessionRecord);
    memoryStore.answers.push(...storedAnswers);
    if (!isDemo) {
      const localQ = memoryStore.quizzes.find((q) => q.id === quizRecord!.id);
      if (localQ) {
        localQ.participationsCount = (localQ.participationsCount || 0) + 1;
      }
    }
    saveLocalQuizStore();
  }

  const leaderboard =
    snapshot.showLeaderboard !== false ? await getQuizLeaderboard(quizRecord.id) : [];

  return {
    result: {
      sessionId,
      score,
      totalQuestions,
      correctCount: score,
      wrongCount,
      skippedCount,
      percentage,
      durationSeconds,
      isDemo,
      appreciation,
      corrections,
      leaderboard,
    },
  };
}

export async function recordQuizConversionEvent(payload: {
  quizId: string;
  sessionId?: string | null;
  eventType: 'cta_clicked' | 'signup_completed' | 'first_quiz_created';
  convertedUserId?: number | null;
}): Promise<void> {
  const now = new Date().toISOString();

  if (pool) {
    try {
      await pool.query(
        `INSERT INTO quiz_conversion_events (quiz_id, session_id, event_type, converted_user_id, created_at)
         VALUES ($1, $2, $3, $4, $5)`,
        [
          payload.quizId,
          payload.sessionId || null,
          payload.eventType,
          payload.convertedUserId || null,
          now,
        ]
      );
      return;
    } catch (_e) {}
  }

  memoryStore.conversionEvents.push({
    id: memoryStore.conversionEvents.length + 1,
    quizId: payload.quizId,
    sessionId: payload.sessionId || null,
    eventType: payload.eventType,
    convertedUserId: payload.convertedUserId || null,
    createdAt: now,
  });
  saveLocalQuizStore();
}

export async function checkPublicQuizQuestionAnswer(
  slug: string,
  payload: {
    questionId: string;
    selectedOptionId?: string;
    selectedOptionIds?: string[];
    submittedText?: string;
  }
): Promise<{
  success: boolean;
  isCorrect: boolean;
  correctOptionIds: string[];
  correctAnswerText: string;
  explanation: string;
}> {
  let snapshot: StoredQuizPublishedVersion['snapshotJson'] | null = null;

  if (pool) {
    try {
      const qRes = await pool.query(`SELECT id, status FROM quizzes WHERE slug = $1 LIMIT 1`, [slug]);
      if (qRes.rows.length > 0 && qRes.rows[0].status === 'published') {
        const vRes = await pool.query(
          `SELECT snapshot_json FROM quiz_published_versions WHERE quiz_id = $1 ORDER BY version_number DESC LIMIT 1`,
          [qRes.rows[0].id]
        );
        if (vRes.rows.length > 0) {
          snapshot = vRes.rows[0].snapshot_json;
        }
      }
    } catch (_e) {}
  }

  if (!snapshot) {
    const localQuiz = memoryStore.quizzes.find((q) => q.slug === slug);
    if (localQuiz) {
      const latestVer = memoryStore.publishedVersions
        .filter((v) => v.quizId === localQuiz.id)
        .sort((a, b) => b.versionNumber - a.versionNumber)[0];
      if (latestVer) snapshot = latestVer.snapshotJson;
    }
  }

  const q = (snapshot?.questions || []).find((item) => item.id === payload.questionId);
  if (!q) {
    return {
      success: false,
      isCorrect: false,
      correctOptionIds: [],
      correctAnswerText: '',
      explanation: '',
    };
  }

  const correctOpts = (q.options || []).filter((o) => o.isCorrect);
  const correctOptionIds = correctOpts.map((o) => o.id);
  let isCorrect = false;

  if (q.questionType === 'short_answer') {
    const sub = normalizeShortAnswer(payload.submittedText || '');
    const exp = normalizeShortAnswer(q.correctAnswerText || '');
    isCorrect = Boolean(sub && exp && (sub === exp || exp.includes(sub) || sub.includes(exp)));
  } else if (q.questionType === 'mcq_multiple') {
    const chosen = Array.isArray(payload.selectedOptionIds) ? payload.selectedOptionIds : [];
    const correctSet = new Set(correctOptionIds);
    isCorrect =
      chosen.length > 0 &&
      chosen.length === correctSet.size &&
      chosen.every((id) => correctSet.has(id));
  } else {
    isCorrect = Boolean(
      payload.selectedOptionId && correctOptionIds.includes(payload.selectedOptionId)
    );
  }

  return {
    success: true,
    isCorrect,
    correctOptionIds,
    correctAnswerText:
      q.correctAnswerText || correctOpts.map((o) => o.optionText).join(' ; '),
    explanation: q.explanation || '',
  };
}

