/**
 * Simplify Évaluation — PostgreSQL Store, Simplify Learn Bridge & Exports
 *
 * Strictly uses `adminPool || pool` for DDL creation of ONLY the 10 new `evaluation*`
 * tables (without touching existing tables like `organization_members` or Simplify Learn/Live).
 * Reuses Simplify Learn's document sources, chapter parser, and quiz engine cleanly.
 */

import crypto from 'crypto';
import JSZip from 'jszip';
import { buildXlsxBuffer, rowsFromObjects } from '../../../src/lib/excelWorkbook.ts';
import { generateCandidateCopyPdfBuffer } from './evaluationPdf.ts';
import { adminPool, pool } from '../../../src/db/index.ts';
import {
  createOrReuseSourceFromSimplifyDocument,
  getQuizDetailForOwner,
  getSourceDocumentForOwner,
  listUserQuizzes,
  listUserSimplifyDocumentsForLearning,
  listUserSourceDocuments,
  saveOrGetSourceDocumentForOwner,
} from '../../../src/db/quizzes.ts';
import {
  ensureSentenceMasksAnswers,
  generateQuizFromText,
  maskTermInSentence,
  parseDocumentIntoSections,
} from '../../../src/utils/quizGeneratorEngine.ts';
import type {
  CandidateAnswerPayload,
  CandidateFieldsConfig,
  EvaluationAccessMode,
  EvaluationChoiceItem,
  EvaluationCopyDetail,
  EvaluationCopyRow,
  EvaluationDifficulty,
  EvaluationNotificationItem,
  EvaluationQuestionItem,
  EvaluationQuestionType,
  EvaluationResultsPublishMode,
  EvaluationRoundingRule,
  EvaluationStatistics,
  EvaluationStatus,
  EvaluationSummary,
  EvaluationTimingMode,
  ExamTemplateSnapshot,
  ExamVersionDescriptor,
  MentionBracket,
  QuestionBankItem,
  QuestionStructureData,
} from '../../../src/modules/simplify-evaluation/types/evaluationTypes.ts';
import {
  DEFAULT_MENTIONS_ON_20,
  computeScaledScoreMetrics,
  gradeQuestionAnswer,
  isQuestionAutomaticallyGradable,
} from './evaluationGrading.ts';
import {
  DEFAULT_EVALUATION_TIMEZONE,
  EVALUATION_CLOSED_MESSAGE,
  buildEvaluationNotOpenMessage,
  computeEffectiveEvaluationStatus,
  formatFrenchEvaluationDateAndHour,
  normalizeEvaluationTimezone,
  resolveEvaluationSchedule,
} from './evaluationTimezone.ts';
import {
  dispatchEvaluationEmailNotification,
  dispatchEvaluationWhatsAppNotification,
  getNotificationChannelsAvailability,
} from './evaluationNotifications.ts';

function getDbPool() {
  return pool;
}

function getDdlPool() {
  return adminPool || pool;
}

function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${crypto.randomBytes(5).toString('hex')}`;
}

function makePublicToken(): string {
  return crypto.randomBytes(9).toString('base64url');
}

function hashAccessCode(code: string): string {
  return crypto.createHash('sha256').update(String(code || '').trim()).digest('hex');
}

function verifyAccessCodeConstantTime(inputCode: string, expectedHash: string): boolean {
  const inputHash = hashAccessCode(inputCode);
  const a = Buffer.from(inputHash, 'utf8');
  const b = Buffer.from(String(expectedHash || ''), 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export const DEFAULT_CANDIDATE_FIELDS_CONFIG: CandidateFieldsConfig = {
  lastName: 'required',
  firstName: 'required',
  matricule: 'optional',
  email: 'optional',
  phone: 'optional',
  classGroup: 'optional',
  whatsappOptInEnabled: true,
  customFields: [],
};

let initPromise: Promise<void> | null = null;

export async function ensureEvaluationsDatabaseInitialized(): Promise<void> {
  if (initPromise) return initPromise;
  initPromise = (async () => {
    const dbp = getDbPool();
    // Non-DDL fast-path: if all evaluation* tables + columns already exist and are readable by pool, skip DDL
    if (dbp) {
      try {
        const check = await dbp.query(`
          SELECT
            (to_regclass('public.evaluations') IS NOT NULL) AS t1,
            (to_regclass('public.evaluation_questions') IS NOT NULL) AS t2,
            (to_regclass('public.evaluation_choices') IS NOT NULL) AS t3,
            (to_regclass('public.evaluation_candidates') IS NOT NULL) AS t4,
            (to_regclass('public.evaluation_attempts') IS NOT NULL) AS t5,
            (to_regclass('public.evaluation_answers') IS NOT NULL) AS t6,
            (to_regclass('public.evaluation_results') IS NOT NULL) AS t7,
            (to_regclass('public.evaluation_notifications') IS NOT NULL) AS t8,
            (to_regclass('public.evaluation_question_bank') IS NOT NULL) AS t9,
            (to_regclass('public.evaluation_audit_logs') IS NOT NULL) AS t10,
            (to_regclass('public.evaluation_templates') IS NOT NULL) AS t11,
            (to_regclass('public.evaluation_template_sections') IS NOT NULL) AS t12,
            (to_regclass('public.evaluation_template_favorites') IS NOT NULL) AS t13,
            EXISTS (
              SELECT 1 FROM information_schema.columns
              WHERE table_schema = 'public' AND table_name = 'evaluations' AND column_name = 'template_id'
            ) AS has_tpl_col
        `);
        const row = check.rows[0];
        if (
          row?.t1 && row?.t2 && row?.t3 && row?.t4 && row?.t5 &&
          row?.t6 && row?.t7 && row?.t8 && row?.t9 && row?.t10 &&
          row?.t11 && row?.t12 && row?.t13 && row?.has_tpl_col
        ) {
          await dbp.query(`SELECT 1 FROM evaluations LIMIT 0`);
          await dbp.query(`SELECT 1 FROM evaluation_templates LIMIT 0`);
          return;
        }
      } catch {
        // Fall through to DDL + GRANT repair using adminPool
      }
    }

    const ddl = getDdlPool();
    if (!ddl) return;

    await ddl.query(`
      CREATE TABLE IF NOT EXISTS evaluations (
        id TEXT PRIMARY KEY,
        owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        public_token TEXT NOT NULL UNIQUE,
        title TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        subject TEXT NOT NULL DEFAULT '',
        class_group TEXT NOT NULL DEFAULT '',
        source_document_id TEXT,
        status TEXT NOT NULL DEFAULT 'draft',
        timezone TEXT NOT NULL DEFAULT 'Africa/Porto-Novo',
        timing_mode TEXT NOT NULL DEFAULT 'individual_duration',
        scheduled_date TEXT,
        start_time TEXT,
        end_time TEXT,
        duration_minutes INTEGER NOT NULL DEFAULT 60,
        scheduled_start_at TIMESTAMPTZ,
        scheduled_end_at TIMESTAMPTZ,
        max_attempts INTEGER NOT NULL DEFAULT 1,
        max_score DOUBLE PRECISION NOT NULL DEFAULT 20,
        passing_score DOUBLE PRECISION NOT NULL DEFAULT 10,
        coefficient DOUBLE PRECISION NOT NULL DEFAULT 1,
        rounding_rule TEXT NOT NULL DEFAULT '0.25',
        mentions_config_json JSONB NOT NULL DEFAULT '[]'::jsonb,
        access_mode TEXT NOT NULL DEFAULT 'free',
        access_code_hash TEXT,
        allowed_candidates_json JSONB NOT NULL DEFAULT '[]'::jsonb,
        candidate_fields_config_json JSONB NOT NULL DEFAULT '{}'::jsonb,
        results_publish_mode TEXT NOT NULL DEFAULT 'manual',
        results_publish_at TIMESTAMPTZ,
        results_published BOOLEAN NOT NULL DEFAULT FALSE,
        show_correct_answers BOOLEAN NOT NULL DEFAULT TRUE,
        shuffle_questions BOOLEAN NOT NULL DEFAULT FALSE,
        shuffle_choices BOOLEAN NOT NULL DEFAULT FALSE,
        version_count INTEGER NOT NULL DEFAULT 1,
        versions_json JSONB NOT NULL DEFAULT '[]'::jsonb,
        published_snapshot_json JSONB,
        published_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_evaluations_owner_updated ON evaluations (owner_id, updated_at DESC);

      CREATE TABLE IF NOT EXISTS evaluation_questions (
        id TEXT PRIMARY KEY,
        evaluation_id TEXT NOT NULL REFERENCES evaluations(id) ON DELETE CASCADE,
        position INTEGER NOT NULL DEFAULT 0,
        question_type TEXT NOT NULL DEFAULT 'qcu',
        prompt TEXT NOT NULL,
        points DOUBLE PRECISION NOT NULL DEFAULT 1,
        difficulty TEXT NOT NULL DEFAULT 'medium',
        subject TEXT NOT NULL DEFAULT '',
        chapter TEXT NOT NULL DEFAULT '',
        class_level TEXT NOT NULL DEFAULT '',
        source_type TEXT NOT NULL DEFAULT 'manual',
        source_reference TEXT NOT NULL DEFAULT '',
        source_excerpt TEXT NOT NULL DEFAULT '',
        explanation TEXT NOT NULL DEFAULT '',
        requires_manual_grading BOOLEAN NOT NULL DEFAULT FALSE,
        structure_json JSONB NOT NULL DEFAULT '{}'::jsonb,
        media_url TEXT,
        media_caption TEXT,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_eval_questions_eval_pos ON evaluation_questions (evaluation_id, position);

      CREATE TABLE IF NOT EXISTS evaluation_choices (
        id TEXT PRIMARY KEY,
        question_id TEXT NOT NULL REFERENCES evaluation_questions(id) ON DELETE CASCADE,
        position INTEGER NOT NULL DEFAULT 0,
        choice_text TEXT NOT NULL,
        is_correct BOOLEAN NOT NULL DEFAULT FALSE,
        match_target TEXT,
        weight DOUBLE PRECISION NOT NULL DEFAULT 1
      );
      CREATE INDEX IF NOT EXISTS idx_eval_choices_question_pos ON evaluation_choices (question_id, position);

      CREATE TABLE IF NOT EXISTS evaluation_candidates (
        id TEXT PRIMARY KEY,
        evaluation_id TEXT NOT NULL REFERENCES evaluations(id) ON DELETE CASCADE,
        last_name TEXT NOT NULL,
        first_name TEXT NOT NULL,
        matricule TEXT,
        email TEXT,
        phone TEXT,
        class_group TEXT,
        custom_fields_json JSONB NOT NULL DEFAULT '{}'::jsonb,
        whatsapp_opt_in BOOLEAN NOT NULL DEFAULT FALSE,
        fingerprint TEXT NOT NULL,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_eval_candidates_eval ON evaluation_candidates (evaluation_id, fingerprint);

      CREATE TABLE IF NOT EXISTS evaluation_attempts (
        id TEXT PRIMARY KEY,
        evaluation_id TEXT NOT NULL REFERENCES evaluations(id) ON DELETE CASCADE,
        candidate_id TEXT NOT NULL REFERENCES evaluation_candidates(id) ON DELETE CASCADE,
        attempt_token TEXT NOT NULL UNIQUE,
        attempt_number INTEGER NOT NULL DEFAULT 1,
        version_code TEXT NOT NULL DEFAULT 'V1',
        question_order_json JSONB NOT NULL DEFAULT '[]'::jsonb,
        status TEXT NOT NULL DEFAULT 'in_progress',
        started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        expires_at TIMESTAMPTZ NOT NULL,
        last_saved_at TIMESTAMPTZ DEFAULT NOW(),
        submitted_at TIMESTAMPTZ,
        auto_submitted BOOLEAN NOT NULL DEFAULT FALSE,
        flagged_question_ids_json JSONB NOT NULL DEFAULT '[]'::jsonb,
        reminder_events_json JSONB NOT NULL DEFAULT '[]'::jsonb,
        client_offline_sync_count INTEGER NOT NULL DEFAULT 0
      );
      CREATE INDEX IF NOT EXISTS idx_eval_attempts_eval_cand ON evaluation_attempts (evaluation_id, candidate_id);

      CREATE TABLE IF NOT EXISTS evaluation_answers (
        id TEXT PRIMARY KEY,
        attempt_id TEXT NOT NULL REFERENCES evaluation_attempts(id) ON DELETE CASCADE,
        question_id TEXT NOT NULL,
        answer_payload_json JSONB NOT NULL DEFAULT '{}'::jsonb,
        is_auto_graded BOOLEAN NOT NULL DEFAULT FALSE,
        is_correct BOOLEAN,
        awarded_points DOUBLE PRECISION,
        max_points DOUBLE PRECISION NOT NULL DEFAULT 1,
        manual_points DOUBLE PRECISION,
        teacher_comment TEXT NOT NULL DEFAULT '',
        graded_by_user_id INTEGER,
        graded_at TIMESTAMPTZ,
        saved_at TIMESTAMPTZ DEFAULT NOW(),
        UNIQUE (attempt_id, question_id)
      );
      CREATE INDEX IF NOT EXISTS idx_eval_answers_attempt ON evaluation_answers (attempt_id);

      CREATE TABLE IF NOT EXISTS evaluation_results (
        id TEXT PRIMARY KEY,
        evaluation_id TEXT NOT NULL REFERENCES evaluations(id) ON DELETE CASCADE,
        attempt_id TEXT NOT NULL UNIQUE REFERENCES evaluation_attempts(id) ON DELETE CASCADE,
        candidate_id TEXT NOT NULL REFERENCES evaluation_candidates(id) ON DELETE CASCADE,
        raw_score DOUBLE PRECISION NOT NULL DEFAULT 0,
        raw_max_score DOUBLE PRECISION NOT NULL DEFAULT 0,
        scaled_score DOUBLE PRECISION NOT NULL DEFAULT 0,
        max_score DOUBLE PRECISION NOT NULL DEFAULT 20,
        percentage DOUBLE PRECISION NOT NULL DEFAULT 0,
        mention TEXT NOT NULL DEFAULT '',
        passed BOOLEAN NOT NULL DEFAULT FALSE,
        grading_status TEXT NOT NULL DEFAULT 'provisional',
        teacher_global_feedback TEXT NOT NULL DEFAULT '',
        is_published_to_candidate BOOLEAN NOT NULL DEFAULT FALSE,
        validated_by_user_id INTEGER,
        validated_at TIMESTAMPTZ,
        published_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_eval_results_eval ON evaluation_results (evaluation_id);

      CREATE TABLE IF NOT EXISTS evaluation_notifications (
        id TEXT PRIMARY KEY,
        evaluation_id TEXT NOT NULL REFERENCES evaluations(id) ON DELETE CASCADE,
        candidate_id TEXT REFERENCES evaluation_candidates(id) ON DELETE CASCADE,
        attempt_id TEXT,
        channel TEXT NOT NULL,
        recipient TEXT NOT NULL,
        subject TEXT NOT NULL DEFAULT '',
        message_body TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'pending',
        provider_name TEXT NOT NULL DEFAULT '',
        provider_message_id TEXT,
        error_message TEXT,
        sent_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_eval_notifications_eval ON evaluation_notifications (evaluation_id, created_at DESC);

      CREATE TABLE IF NOT EXISTS evaluation_question_bank (
        id TEXT PRIMARY KEY,
        owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        question_type TEXT NOT NULL DEFAULT 'qcu',
        prompt TEXT NOT NULL,
        points DOUBLE PRECISION NOT NULL DEFAULT 1,
        difficulty TEXT NOT NULL DEFAULT 'medium',
        subject TEXT NOT NULL DEFAULT '',
        chapter TEXT NOT NULL DEFAULT '',
        class_level TEXT NOT NULL DEFAULT '',
        source_document_id TEXT,
        source_reference TEXT NOT NULL DEFAULT '',
        explanation TEXT NOT NULL DEFAULT '',
        requires_manual_grading BOOLEAN NOT NULL DEFAULT FALSE,
        structure_json JSONB NOT NULL DEFAULT '{}'::jsonb,
        choices_json JSONB NOT NULL DEFAULT '[]'::jsonb,
        media_url TEXT,
        media_caption TEXT,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_eval_qbank_owner ON evaluation_question_bank (owner_id, subject, difficulty);

      CREATE TABLE IF NOT EXISTS evaluation_audit_logs (
        id SERIAL PRIMARY KEY,
        evaluation_id TEXT NOT NULL,
        attempt_id TEXT,
        question_id TEXT,
        actor_user_id INTEGER,
        actor_email TEXT,
        action TEXT NOT NULL,
        previous_value_json JSONB,
        new_value_json JSONB,
        reason TEXT NOT NULL DEFAULT '',
        created_at TIMESTAMPTZ DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_eval_audit_eval ON evaluation_audit_logs (evaluation_id, created_at DESC);

      ALTER TABLE evaluations ADD COLUMN IF NOT EXISTS template_id TEXT;
      ALTER TABLE evaluations ADD COLUMN IF NOT EXISTS template_snapshot_json JSONB NOT NULL DEFAULT '{}'::jsonb;

      CREATE TABLE IF NOT EXISTS evaluation_templates (
        id TEXT PRIMARY KEY,
        owner_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
        is_system BOOLEAN NOT NULL DEFAULT FALSE,
        category TEXT NOT NULL DEFAULT 'category_a_choice',
        code TEXT NOT NULL DEFAULT 'CUSTOM',
        name TEXT NOT NULL,
        short_description TEXT NOT NULL DEFAULT '',
        pedagogical_objective TEXT NOT NULL DEFAULT '',
        recommended_subjects_json JSONB NOT NULL DEFAULT '[]'::jsonb,
        education_levels_json JSONB NOT NULL DEFAULT '[]'::jsonb,
        default_duration_minutes INTEGER NOT NULL DEFAULT 60,
        default_max_score DOUBLE PRECISION NOT NULL DEFAULT 20,
        default_pedagogical_level TEXT NOT NULL DEFAULT 'intermediate',
        default_difficulty_distribution TEXT NOT NULL DEFAULT 'balanced',
        general_instructions TEXT NOT NULL DEFAULT '',
        print_style TEXT NOT NULL DEFAULT 'classic_framed',
        header_config_json JSONB NOT NULL DEFAULT '{}'::jsonb,
        sections_json JSONB NOT NULL DEFAULT '[]'::jsonb,
        total_questions INTEGER NOT NULL DEFAULT 10,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_eval_templates_owner ON evaluation_templates (owner_id, is_system, updated_at DESC);

      CREATE TABLE IF NOT EXISTS evaluation_template_sections (
        id TEXT PRIMARY KEY,
        template_id TEXT NOT NULL REFERENCES evaluation_templates(id) ON DELETE CASCADE,
        position INTEGER NOT NULL DEFAULT 0,
        title TEXT NOT NULL,
        instructions TEXT NOT NULL DEFAULT '',
        question_type TEXT NOT NULL DEFAULT 'qcu',
        sub_variant TEXT NOT NULL DEFAULT 'standard',
        question_count INTEGER NOT NULL DEFAULT 5,
        points_per_question DOUBLE PRECISION NOT NULL DEFAULT 1,
        total_section_points DOUBLE PRECISION NOT NULL DEFAULT 5,
        difficulty TEXT NOT NULL DEFAULT 'medium',
        word_bank_enabled BOOLEAN NOT NULL DEFAULT FALSE,
        target_chapter_hint TEXT,
        created_at TIMESTAMPTZ DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_eval_tpl_sections_tpl ON evaluation_template_sections (template_id, position ASC);

      CREATE TABLE IF NOT EXISTS evaluation_template_favorites (
        id TEXT PRIMARY KEY,
        owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        template_id TEXT NOT NULL,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        UNIQUE (owner_id, template_id)
      );
      CREATE INDEX IF NOT EXISTS idx_eval_tpl_fav_owner ON evaluation_template_favorites (owner_id);
    `);

    if (process.env.SQL_USER) {
      const safeUser = process.env.SQL_USER.replace(/[^a-zA-Z0-9_]/g, '');
      if (safeUser) {
        await ddl.query(`GRANT ALL ON SCHEMA public TO ${safeUser}`).catch(() => {});
        await ddl.query(`GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO ${safeUser}`).catch(() => {});
        await ddl.query(`GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO ${safeUser}`).catch(() => {});
      }
    }
    await ddl.query(`GRANT USAGE ON SCHEMA public TO PUBLIC`).catch(() => {});
    await ddl.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO PUBLIC`).catch(() => {});
  })().catch((err) => {
    initPromise = null;
    throw err;
  });

  return initPromise;
}

function parseJsonSafe<T>(raw: any, fallback: T): T {
  if (raw === null || raw === undefined) return fallback;
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw) as T;
    } catch {
      return fallback;
    }
  }
  return raw as T;
}

function normalizeCandidateFieldsConfig(raw: any): CandidateFieldsConfig {
  const obj = parseJsonSafe<Partial<CandidateFieldsConfig>>(raw, {});
  const normMode = (v: any, def: 'required' | 'optional' | 'disabled') =>
    v === 'required' || v === 'optional' || v === 'disabled' ? v : def;
  return {
    lastName: 'required',
    firstName: 'required',
    matricule: normMode(obj.matricule, 'optional'),
    email: normMode(obj.email, 'optional'),
    phone: normMode(obj.phone, 'optional'),
    classGroup: normMode(obj.classGroup, 'optional'),
    whatsappOptInEnabled: obj.whatsappOptInEnabled !== false,
    customFields: Array.isArray(obj.customFields)
      ? obj.customFields
          .filter((f) => f && String(f.label || '').trim())
          .map((f, idx) => ({
            id: String(f.id || `cf_${idx + 1}`),
            label: String(f.label).trim(),
            required: Boolean(f.required),
            type: f.type === 'number' || f.type === 'select' ? f.type : 'text',
            options: Array.isArray(f.options) ? f.options.map((o) => String(o)) : undefined,
          }))
      : [],
  };
}

function normalizeMentionsConfig(raw: any): MentionBracket[] {
  const arr = parseJsonSafe<MentionBracket[]>(raw, []);
  if (!Array.isArray(arr) || arr.length === 0) return DEFAULT_MENTIONS_ON_20;
  return arr.map((m, idx) => ({
    id: String(m.id || `m_${idx + 1}`),
    label: String(m.label || 'Mention').trim(),
    minScore: Number(m.minScore ?? 0),
    maxScore: Number(m.maxScore ?? 20),
    color: String(m.color || '#2563EB'),
  }));
}

function mapEvaluationRow(row: any): EvaluationSummary {
  const computedStatus = computeEffectiveEvaluationStatus({
    storedStatus: row.status,
    scheduledStartAt: row.scheduled_start_at,
    scheduledEndAt: row.scheduled_end_at,
  });

  return {
    id: String(row.id),
    ownerId: Number(row.owner_id),
    publicToken: String(row.public_token),
    title: String(row.title || 'Évaluation sans titre'),
    description: String(row.description || ''),
    subject: String(row.subject || ''),
    classGroup: String(row.class_group || ''),
    sourceDocumentId: row.source_document_id ? String(row.source_document_id) : null,
    templateId: row.template_id ? String(row.template_id) : null,
    templateSnapshot: (() => {
      const parsed = parseJsonSafe<ExamTemplateSnapshot | null>(row.template_snapshot_json, null);
      return parsed && parsed.templateId ? parsed : null;
    })(),
    status: computedStatus,
    computedStatus,
    timezone: normalizeEvaluationTimezone(row.timezone),
    timingMode: row.timing_mode === 'common_end' ? 'common_end' : 'individual_duration',
    scheduledDate: row.scheduled_date ? String(row.scheduled_date) : null,
    startTime: row.start_time ? String(row.start_time) : null,
    endTime: row.end_time ? String(row.end_time) : null,
    durationMinutes: Number(row.duration_minutes || 60),
    scheduledStartAt: row.scheduled_start_at ? new Date(row.scheduled_start_at).toISOString() : null,
    scheduledEndAt: row.scheduled_end_at ? new Date(row.scheduled_end_at).toISOString() : null,
    maxAttempts: Math.max(1, Number(row.max_attempts || 1)),
    maxScore: Number(row.max_score || 20),
    passingScore: Number(row.passing_score ?? 10),
    coefficient: Number(row.coefficient || 1),
    roundingRule: (row.rounding_rule || '0.25') as EvaluationRoundingRule,
    mentionsConfig: normalizeMentionsConfig(row.mentions_config_json),
    accessMode: (row.access_mode || 'free') as EvaluationAccessMode,
    hasAccessCode: Boolean(row.access_code_hash),
    allowedCandidates: parseJsonSafe<string[]>(row.allowed_candidates_json, []),
    candidateFieldsConfig: normalizeCandidateFieldsConfig(row.candidate_fields_config_json),
    resultsPublishMode: (row.results_publish_mode || 'manual') as EvaluationResultsPublishMode,
    resultsPublishAt: row.results_publish_at ? new Date(row.results_publish_at).toISOString() : null,
    resultsPublished: Boolean(row.results_published),
    showCorrectAnswers: row.show_correct_answers !== false,
    shuffleQuestions: Boolean(row.shuffle_questions),
    shuffleChoices: Boolean(row.shuffle_choices),
    versionCount: Math.max(1, Number(row.version_count || 1)),
    versions: parseJsonSafe<ExamVersionDescriptor[]>(row.versions_json, []),
    publishedAt: row.published_at ? new Date(row.published_at).toISOString() : null,
    createdAt: row.created_at ? new Date(row.created_at).toISOString() : new Date().toISOString(),
    updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : new Date().toISOString(),
  };
}

function normalizeQuestionPayload(
  q: Partial<EvaluationQuestionItem>,
  evaluationId: string,
  position: number
): EvaluationQuestionItem {
  const id = String(q.id || makeId('eq'));
  const questionType: EvaluationQuestionType = (q.questionType || 'qcu') as EvaluationQuestionType;
  const rawChoices = Array.isArray(q.choices) ? q.choices : [];
  let choices: EvaluationChoiceItem[] = rawChoices.map((c, idx) => ({
    id: String(c.id || makeId('ec')),
    questionId: id,
    position: idx,
    choiceText: String(c.choiceText || ''),
    isCorrect: Boolean(c.isCorrect),
    matchTarget: c.matchTarget ?? null,
    weight: Number(c.weight ?? 1),
  }));

  if (questionType === 'true_false' && choices.length === 0) {
    choices = [
      { id: makeId('ec'), questionId: id, position: 0, choiceText: 'Vrai', isCorrect: true },
      { id: makeId('ec'), questionId: id, position: 1, choiceText: 'Faux', isCorrect: false },
    ];
  }

  const structureJson: QuestionStructureData = parseJsonSafe<QuestionStructureData>(
    q.structureJson,
    {}
  );

  let normalizedPrompt = String(q.prompt || '').trim();
  if (questionType === 'fill_blank') {
    let tpl = String(structureJson.templateText || '').trim();
    let blanks = Array.isArray(structureJson.blanks) ? [...structureJson.blanks] : [];
    const existingAccepted = blanks.flatMap((b) => b.acceptedAnswers || []).filter(Boolean);

    if (tpl) {
      const tokenMatches = Array.from(tpl.matchAll(/\{\{([^}]+)\}\}/g));
      if (tokenMatches.length > 0) {
        if (blanks.length === 0) {
          blanks = tokenMatches.map((m, idx) => ({
            id: `b${idx + 1}`,
            label: tokenMatches.length > 1 ? `Terme manquant ${idx + 1}` : 'Terme manquant',
            acceptedAnswers: m[1].split('|').map((s) => s.trim()).filter(Boolean),
            caseSensitive: false,
          }));
        }
        // Ensure any accidental unmasked occurrences outside {{...}} are masked
        const placeholders: string[] = [];
        const withSentinels = tpl.replace(/\{\{([^}]+)\}\}/g, (full) => {
          const idx = placeholders.length;
          placeholders.push(full);
          return `__SIMPLIFY_BLANK_TOK_${idx}__`;
        });
        const allAcc = Array.from(
          new Set([
            ...existingAccepted,
            ...blanks.flatMap((b) => b.acceptedAnswers || []).filter(Boolean),
          ])
        );
        const maskedRest = ensureSentenceMasksAnswers(withSentinels, allAcc);
        tpl = maskedRest.replace(/__SIMPLIFY_BLANK_TOK_(\d+)__/g, (_, i) => placeholders[Number(i)] || '______');
      } else if (/_{3,}/.test(tpl)) {
        if (existingAccepted.length > 0) {
          tpl = ensureSentenceMasksAnswers(tpl, existingAccepted);
          tpl = tpl.replace(/_{3,}/, `{{${existingAccepted[0]}}}`);
        }
      } else if (existingAccepted.length > 0) {
        // Complete unmasked sentence passed into templateText — force mask accepted answers!
        const primary = existingAccepted[0];
        const masked = ensureSentenceMasksAnswers(tpl, existingAccepted);
        if (masked.includes('______')) {
          tpl = masked.replace('______', `{{${primary}}}`);
        }
      }
      structureJson.templateText = tpl;
      if (blanks.length > 0) structureJson.blanks = blanks;
    }

    // Never allow fill_blank prompt to repeat the unmasked sentence or leak answers
    if (tpl) {
      const strippedTpl = tpl
        .replace(/\{\{([^}]+)\}\}/g, ' ')
        .replace(/_{3,}/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .toLowerCase();
      const snippet = strippedTpl.slice(0, 32);
      const allAcc = blanks.flatMap((b) => b.acceptedAnswers || []).filter(Boolean);
      const promptLeaksAnswer = allAcc.some((ans) =>
        ans.length >= 3 && maskTermInSentence(normalizedPrompt, ans) !== normalizedPrompt
      );
      if (
        promptLeaksAnswer ||
        normalizedPrompt.includes('______') ||
        (snippet.length >= 16 && normalizedPrompt.toLowerCase().includes(snippet))
      ) {
        const secMatch = normalizedPrompt.match(/^\[([^\]]+)\]/);
        const secPrefix = secMatch ? `[${secMatch[1]}] ` : '';
        normalizedPrompt = `${secPrefix}Complétez l'énoncé ci-dessous en saisissant le terme manquant :`;
      }
    }
  }

  const candidateItem: EvaluationQuestionItem = {
    id,
    evaluationId,
    position,
    questionType,
    prompt: normalizedPrompt,
    points: Math.max(0.25, Number(q.points ?? 1)),
    difficulty: (q.difficulty || 'medium') as EvaluationDifficulty,
    subject: String(q.subject || '').trim(),
    chapter: String(q.chapter || '').trim(),
    classLevel: String(q.classLevel || '').trim(),
    sourceType: (q.sourceType || 'manual') as any,
    sourceReference: String(q.sourceReference || '').trim(),
    sourceExcerpt: String(q.sourceExcerpt || '').trim(),
    explanation: String(q.explanation || '').trim(),
    requiresManualGrading: Boolean(q.requiresManualGrading),
    structureJson,
    mediaUrl: q.mediaUrl ? String(q.mediaUrl) : null,
    mediaCaption: q.mediaCaption ? String(q.mediaCaption) : null,
    choices,
  };

  // Enforce deterministic requiresManualGrading unless explicitly manual
  const autoCapable = isQuestionAutomaticallyGradable({
    ...candidateItem,
    requiresManualGrading: false,
  });
  candidateItem.requiresManualGrading =
    Boolean(q.requiresManualGrading) || !autoCapable;

  return candidateItem;
}

async function fetchEvaluationQuestionsWithChoices(
  evaluationId: string
): Promise<EvaluationQuestionItem[]> {
  const dbp = getDbPool();
  const qRes = await dbp.query(
    `SELECT * FROM evaluation_questions WHERE evaluation_id = $1 ORDER BY position ASC, created_at ASC`,
    [evaluationId]
  );
  if (qRes.rows.length === 0) return [];
  const qIds = qRes.rows.map((r: any) => r.id);
  const cRes = await dbp.query(
    `SELECT * FROM evaluation_choices WHERE question_id = ANY($1::text[]) ORDER BY position ASC`,
    [qIds]
  );
  const choicesByQ = new Map<string, EvaluationChoiceItem[]>();
  for (const c of cRes.rows) {
    const qId = String(c.question_id);
    if (!choicesByQ.has(qId)) choicesByQ.set(qId, []);
    choicesByQ.get(qId)!.push({
      id: String(c.id),
      questionId: qId,
      position: Number(c.position || 0),
      choiceText: String(c.choice_text || ''),
      isCorrect: Boolean(c.is_correct),
      matchTarget: c.match_target ? String(c.match_target) : null,
      weight: Number(c.weight ?? 1),
    });
  }

  return qRes.rows.map((r: any) => {
    const baseItem: EvaluationQuestionItem = {
      id: String(r.id),
      evaluationId: String(r.evaluation_id),
      position: Number(r.position || 0),
      questionType: r.question_type as EvaluationQuestionType,
      prompt: String(r.prompt || ''),
      points: Number(r.points || 1),
      difficulty: (r.difficulty || 'medium') as EvaluationDifficulty,
      subject: String(r.subject || ''),
      chapter: String(r.chapter || ''),
      classLevel: String(r.class_level || ''),
      sourceType: (r.source_type || 'manual') as any,
      sourceReference: String(r.source_reference || ''),
      sourceExcerpt: String(r.source_excerpt || ''),
      explanation: String(r.explanation || ''),
      requiresManualGrading: Boolean(r.requires_manual_grading),
      structureJson: parseJsonSafe<QuestionStructureData>(r.structure_json, {}),
      mediaUrl: r.media_url ? String(r.media_url) : null,
      mediaCaption: r.media_caption ? String(r.media_caption) : null,
      choices: choicesByQ.get(String(r.id)) || [],
    };
    if (baseItem.questionType === 'fill_blank') {
      return normalizeQuestionPayload(baseItem, baseItem.evaluationId, baseItem.position);
    }
    return baseItem;
  });
}

async function replaceEvaluationQuestionsInTx(
  client: any,
  evaluationId: string,
  questionsInput: Partial<EvaluationQuestionItem>[]
): Promise<EvaluationQuestionItem[]> {
  await client.query(`DELETE FROM evaluation_questions WHERE evaluation_id = $1`, [evaluationId]);

  const saved: EvaluationQuestionItem[] = [];
  for (let i = 0; i < questionsInput.length; i++) {
    const q = normalizeQuestionPayload(questionsInput[i], evaluationId, i);
    if (!q.prompt) continue;

    await client.query(
      `INSERT INTO evaluation_questions (
        id, evaluation_id, position, question_type, prompt, points, difficulty,
        subject, chapter, class_level, source_type, source_reference, source_excerpt,
        explanation, requires_manual_grading, structure_json, media_url, media_caption,
        created_at, updated_at
      ) VALUES (
        $1, $2, $3, $4, $5, $6, $7,
        $8, $9, $10, $11, $12, $13,
        $14, $15, $16::jsonb, $17, $18,
        NOW(), NOW()
      )`,
      [
        q.id,
        evaluationId,
        i,
        q.questionType,
        q.prompt,
        q.points,
        q.difficulty,
        q.subject,
        q.chapter,
        q.classLevel,
        q.sourceType,
        q.sourceReference,
        q.sourceExcerpt,
        q.explanation,
        q.requiresManualGrading,
        JSON.stringify(q.structureJson || {}),
        q.mediaUrl || null,
        q.mediaCaption || null,
      ]
    );

    for (let cIdx = 0; cIdx < q.choices.length; cIdx++) {
      const ch = q.choices[cIdx];
      await client.query(
        `INSERT INTO evaluation_choices (
          id, question_id, position, choice_text, is_correct, match_target, weight
        ) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          ch.id,
          q.id,
          cIdx,
          ch.choiceText,
          Boolean(ch.isCorrect),
          ch.matchTarget || null,
          Number(ch.weight ?? 1),
        ]
      );
    }

    saved.push(q);
  }
  return saved;
}

function deterministicShuffle<T>(arr: T[], seedStr: string): T[] {
  const copy = [...arr];
  let seed = 0;
  const hash = crypto.createHash('sha256').update(seedStr).digest();
  for (let i = copy.length - 1; i > 0; i--) {
    seed = hash[(i * 7) % hash.length] + hash[(i * 13 + 3) % hash.length] * 256;
    const j = seed % (i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function buildExamVersions(params: {
  evaluationId: string;
  questions: EvaluationQuestionItem[];
  versionCount: number;
  shuffleQuestions: boolean;
  shuffleChoices: boolean;
}): ExamVersionDescriptor[] {
  const count = Math.max(1, Math.min(20, Number(params.versionCount || 1)));
  const versions: ExamVersionDescriptor[] = [];

  for (let v = 1; v <= count; v++) {
    const versionCode = `V${v}`;
    const shouldShuffleQ = params.shuffleQuestions || count > 1;
    const shouldShuffleC = params.shuffleChoices || count > 1;

    const orderedQs =
      v === 1 && !params.shuffleQuestions
        ? params.questions
        : shouldShuffleQ
        ? deterministicShuffle(params.questions, `${params.evaluationId}_${versionCode}_qs`)
        : params.questions;

    const choiceOrderByQuestion: Record<string, string[]> = {};
    for (const q of orderedQs) {
      if (q.choices && q.choices.length > 1) {
        const orderedChoices =
          v === 1 && !params.shuffleChoices
            ? q.choices
            : shouldShuffleC
            ? deterministicShuffle(q.choices, `${params.evaluationId}_${versionCode}_${q.id}_ch`)
            : q.choices;
        choiceOrderByQuestion[q.id] = orderedChoices.map((c) => c.id);
      }
    }

    versions.push({
      versionCode,
      questionIds: orderedQs.map((q) => q.id),
      choiceOrderByQuestion,
    });
  }

  return versions;
}

async function appendAuditLog(params: {
  evaluationId: string;
  attemptId?: string | null;
  questionId?: string | null;
  actorUserId?: number | null;
  actorEmail?: string | null;
  action: string;
  previousValue?: any;
  newValue?: any;
  reason?: string;
}): Promise<void> {
  try {
    await getDbPool().query(
      `INSERT INTO evaluation_audit_logs (
        evaluation_id, attempt_id, question_id, actor_user_id, actor_email,
        action, previous_value_json, new_value_json, reason, created_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9, NOW())`,
      [
        params.evaluationId,
        params.attemptId || null,
        params.questionId || null,
        params.actorUserId ?? null,
        params.actorEmail || null,
        params.action,
        params.previousValue !== undefined ? JSON.stringify(params.previousValue) : null,
        params.newValue !== undefined ? JSON.stringify(params.newValue) : null,
        String(params.reason || ''),
      ]
    );
  } catch (e: any) {
    console.warn('[SimplifyEval] Audit log warning:', e?.message);
  }
}

// ============================================================================
// TEACHER CRUD & DASHBOARD
// ============================================================================

export async function listEvaluationsForOwner(ownerId: number): Promise<EvaluationSummary[]> {
  await ensureEvaluationsDatabaseInitialized();
  const dbp = getDbPool();
  const res = await dbp.query(
    `SELECT e.*,
      (SELECT COUNT(*)::int FROM evaluation_questions q WHERE q.evaluation_id = e.id) AS question_count,
      (SELECT COALESCE(SUM(q.points), 0)::float FROM evaluation_questions q WHERE q.evaluation_id = e.id) AS total_raw_points,
      (SELECT COUNT(*)::int FROM evaluation_attempts a WHERE a.evaluation_id = e.id) AS started_count,
      (SELECT COUNT(*)::int FROM evaluation_results r WHERE r.evaluation_id = e.id) AS submitted_count,
      (SELECT COUNT(*)::int FROM evaluation_results r WHERE r.evaluation_id = e.id AND r.grading_status = 'pending_manual_grading') AS pending_manual_count,
      (SELECT AVG(r.scaled_score)::float FROM evaluation_results r WHERE r.evaluation_id = e.id) AS avg_score,
      (SELECT MAX(r.scaled_score)::float FROM evaluation_results r WHERE r.evaluation_id = e.id) AS max_scaled_score,
      (SELECT MIN(r.scaled_score)::float FROM evaluation_results r WHERE r.evaluation_id = e.id) AS min_scaled_score,
      (SELECT COUNT(*)::int FROM evaluation_results r WHERE r.evaluation_id = e.id AND r.passed = true) AS passed_count
    FROM evaluations e
    WHERE e.owner_id = $1
    ORDER BY e.updated_at DESC`,
    [ownerId]
  );

  return res.rows.map((r: any) => {
    const summary = mapEvaluationRow(r);
    const submittedCount = Number(r.submitted_count || 0);
    const passedCount = Number(r.passed_count || 0);
    const allowedList = summary.allowedCandidates || [];
    return {
      ...summary,
      questionCount: Number(r.question_count || 0),
      totalRawPoints: Math.round(Number(r.total_raw_points || 0) * 100) / 100,
      metrics: {
        invitedCount: allowedList.length,
        startedCount: Number(r.started_count || 0),
        submittedCount,
        pendingManualGradingCount: Number(r.pending_manual_count || 0),
        averageScore:
          submittedCount > 0 && r.avg_score !== null
            ? Math.round(Number(r.avg_score) * 100) / 100
            : null,
        passRate:
          submittedCount > 0
            ? Math.round((passedCount / submittedCount) * 1000) / 10
            : null,
        highestScore:
          submittedCount > 0 && r.max_scaled_score !== null
            ? Number(r.max_scaled_score)
            : null,
        lowestScore:
          submittedCount > 0 && r.min_scaled_score !== null
            ? Number(r.min_scaled_score)
            : null,
      },
    };
  });
}

export async function getEvaluationDetailForOwner(
  ownerId: number,
  evaluationId: string
): Promise<{ evaluation: EvaluationSummary; questions: EvaluationQuestionItem[] } | null> {
  await ensureEvaluationsDatabaseInitialized();
  const dbp = getDbPool();
  const res = await dbp.query(
    `SELECT * FROM evaluations WHERE id = $1 AND owner_id = $2 LIMIT 1`,
    [evaluationId, ownerId]
  );
  if (res.rows.length === 0) return null;
  const evaluation = mapEvaluationRow(res.rows[0]);
  const questions = await fetchEvaluationQuestionsWithChoices(evaluation.id);
  const totalRawPoints = questions.reduce((acc, q) => acc + Number(q.points || 1), 0);
  return {
    evaluation: {
      ...evaluation,
      questionCount: questions.length,
      totalRawPoints: Math.round(totalRawPoints * 100) / 100,
    },
    questions,
  };
}

export async function createEvaluationForOwner(
  ownerId: number,
  input: {
    title: string;
    description?: string;
    subject?: string;
    classGroup?: string;
    sourceDocumentId?: string | null;
    templateId?: string | null;
    templateSnapshot?: ExamTemplateSnapshot | null;
    timezone?: string;
    timingMode?: EvaluationTimingMode;
    scheduledDate?: string | null;
    startTime?: string | null;
    endTime?: string | null;
    durationMinutes?: number;
    maxAttempts?: number;
    maxScore?: number;
    passingScore?: number;
    coefficient?: number;
    roundingRule?: EvaluationRoundingRule;
    mentionsConfig?: MentionBracket[];
    accessMode?: EvaluationAccessMode;
    accessCode?: string;
    allowedCandidates?: string[];
    candidateFieldsConfig?: Partial<CandidateFieldsConfig>;
    resultsPublishMode?: EvaluationResultsPublishMode;
    resultsPublishAt?: string | null;
    showCorrectAnswers?: boolean;
    shuffleQuestions?: boolean;
    shuffleChoices?: boolean;
    versionCount?: number;
    questions?: Partial<EvaluationQuestionItem>[];
  }
): Promise<{ evaluation: EvaluationSummary; questions: EvaluationQuestionItem[] }> {
  await ensureEvaluationsDatabaseInitialized();
  const dbp = getDbPool();
  const evalId = makeId('eval');
  const publicToken = makePublicToken();

  const schedule = resolveEvaluationSchedule({
    timezone: input.timezone || DEFAULT_EVALUATION_TIMEZONE,
    timingMode: input.timingMode || 'individual_duration',
    scheduledDate: input.scheduledDate || null,
    startTime: input.startTime || null,
    endTime: input.endTime || null,
    durationMinutes: input.durationMinutes ?? 60,
  });

  if (!schedule.ok) {
    throw new Error(schedule.error || 'Paramètres horaires invalides.');
  }

  const maxScore = Math.max(1, Number(input.maxScore ?? 20));
  const passingScore = Math.max(0, Math.min(maxScore, Number(input.passingScore ?? maxScore / 2)));
  const mentions = normalizeMentionsConfig(input.mentionsConfig);
  const candidateFields = normalizeCandidateFieldsConfig(input.candidateFieldsConfig || {});
  const accessCodeHash =
    input.accessMode === 'access_code' && input.accessCode?.trim()
      ? hashAccessCode(input.accessCode.trim())
      : null;

  const client = await dbp.connect();
  try {
    await client.query('BEGIN');

    await client.query(
      `INSERT INTO evaluations (
        id, owner_id, public_token, title, description, subject, class_group, source_document_id,
        template_id, template_snapshot_json,
        status, timezone, timing_mode, scheduled_date, start_time, end_time, duration_minutes,
        scheduled_start_at, scheduled_end_at, max_attempts, max_score, passing_score,
        coefficient, rounding_rule, mentions_config_json, access_mode, access_code_hash,
        allowed_candidates_json, candidate_fields_config_json, results_publish_mode,
        results_publish_at, results_published, show_correct_answers, shuffle_questions,
        shuffle_choices, version_count, versions_json, created_at, updated_at
      ) VALUES (
        $1, $2, $3, $4, $5, $6, $7, $8,
        $33, $34::jsonb,
        'draft', $9, $10, $11, $12, $13, $14,
        $15, $16, $17, $18, $19,
        $20, $21, $22::jsonb, $23, $24,
        $25::jsonb, $26::jsonb, $27,
        $28, false, $29, $30,
        $31, $32, '[]'::jsonb, NOW(), NOW()
      )`,
      [
        evalId,
        ownerId,
        publicToken,
        String(input.title || 'Nouvelle évaluation').trim(),
        String(input.description || '').trim(),
        String(input.subject || '').trim(),
        String(input.classGroup || '').trim(),
        input.sourceDocumentId || null,
        schedule.timezone,
        schedule.timingMode,
        schedule.scheduledDate,
        schedule.startTime,
        schedule.endTime,
        schedule.durationMinutes,
        schedule.scheduledStartAt,
        schedule.scheduledEndAt,
        Math.max(1, Number(input.maxAttempts ?? 1)),
        maxScore,
        passingScore,
        Math.max(0.1, Number(input.coefficient ?? 1)),
        input.roundingRule || '0.25',
        JSON.stringify(mentions),
        input.accessMode || 'free',
        accessCodeHash,
        JSON.stringify(Array.isArray(input.allowedCandidates) ? input.allowedCandidates : []),
        JSON.stringify(candidateFields),
        input.resultsPublishMode || 'manual',
        input.resultsPublishAt ? new Date(input.resultsPublishAt) : null,
        input.showCorrectAnswers !== false,
        Boolean(input.shuffleQuestions),
        Boolean(input.shuffleChoices),
        Math.max(1, Math.min(20, Number(input.versionCount ?? 1))),
        input.templateId || null,
        JSON.stringify(input.templateSnapshot || {}),
      ]
    );

    const savedQuestions = await replaceEvaluationQuestionsInTx(
      client,
      evalId,
      Array.isArray(input.questions) ? input.questions : []
    );

    const versions = buildExamVersions({
      evaluationId: evalId,
      questions: savedQuestions,
      versionCount: Number(input.versionCount ?? 1),
      shuffleQuestions: Boolean(input.shuffleQuestions),
      shuffleChoices: Boolean(input.shuffleChoices),
    });

    await client.query(`UPDATE evaluations SET versions_json = $1::jsonb WHERE id = $2`, [
      JSON.stringify(versions),
      evalId,
    ]);

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }

  const created = await getEvaluationDetailForOwner(ownerId, evalId);
  if (!created) throw new Error("Impossible de relire l'évaluation créée.");
  return created;
}

export async function updateEvaluationForOwner(
  ownerId: number,
  evaluationId: string,
  updates: Record<string, any>
): Promise<{ evaluation: EvaluationSummary; questions: EvaluationQuestionItem[] } | null> {
  const existing = await getEvaluationDetailForOwner(ownerId, evaluationId);
  if (!existing) return null;

  const dbp = getDbPool();
  const prev = existing.evaluation;

  const nextSchedule = resolveEvaluationSchedule({
    timezone: updates.timezone !== undefined ? updates.timezone : prev.timezone,
    timingMode: updates.timingMode !== undefined ? updates.timingMode : prev.timingMode,
    scheduledDate:
      updates.scheduledDate !== undefined ? updates.scheduledDate : prev.scheduledDate,
    startTime: updates.startTime !== undefined ? updates.startTime : prev.startTime,
    endTime: updates.endTime !== undefined ? updates.endTime : prev.endTime,
    durationMinutes:
      updates.durationMinutes !== undefined ? updates.durationMinutes : prev.durationMinutes,
  });

  if (!nextSchedule.ok) {
    throw new Error(nextSchedule.error || 'Paramètres horaires invalides.');
  }

  const nextAccessMode: EvaluationAccessMode = updates.accessMode || prev.accessMode;
  let accessCodeClause = '';
  let newAccessCodeHash: string | null | undefined = undefined;
  if (updates.accessCode !== undefined && String(updates.accessCode).trim() !== '') {
    newAccessCodeHash = hashAccessCode(String(updates.accessCode).trim());
  } else if (nextAccessMode !== 'access_code') {
    newAccessCodeHash = null;
  }

  const nextShuffleQuestions =
    updates.shuffleQuestions !== undefined
      ? Boolean(updates.shuffleQuestions)
      : prev.shuffleQuestions;
  const nextShuffleChoices =
    updates.shuffleChoices !== undefined
      ? Boolean(updates.shuffleChoices)
      : prev.shuffleChoices;
  const nextVersionCount =
    updates.versionCount !== undefined
      ? Math.max(1, Math.min(20, Number(updates.versionCount)))
      : prev.versionCount;

  const client = await dbp.connect();
  try {
    await client.query('BEGIN');

    let questions = existing.questions;
    if (Array.isArray(updates.questions)) {
      questions = await replaceEvaluationQuestionsInTx(client, evaluationId, updates.questions);
    }

    const versions = buildExamVersions({
      evaluationId,
      questions,
      versionCount: nextVersionCount,
      shuffleQuestions: nextShuffleQuestions,
      shuffleChoices: nextShuffleChoices,
    });

    const rowRes = await client.query(`SELECT access_code_hash FROM evaluations WHERE id = $1`, [
      evaluationId,
    ]);
    const finalAccessHash =
      newAccessCodeHash !== undefined
        ? newAccessCodeHash
        : rowRes.rows[0]?.access_code_hash || null;

    if (nextAccessMode === 'access_code' && !finalAccessHash) {
      throw new Error("Veuillez définir un code d'accès pour le mode « Code d'accès ».");
    }

    const nextResultsPublishAt =
      updates.resultsPublishAt !== undefined
        ? updates.resultsPublishAt
          ? new Date(updates.resultsPublishAt)
          : null
        : prev.resultsPublishAt
        ? new Date(prev.resultsPublishAt)
        : null;

    const nextStatus =
      updates.status !== undefined
        ? String(updates.status)
        : prev.status === 'draft' || prev.status === 'archived'
        ? prev.status
        : nextSchedule.scheduledStartAt && nextSchedule.scheduledStartAt.getTime() > Date.now()
        ? 'scheduled'
        : 'open';

    await client.query(
      `UPDATE evaluations SET
        title = $1,
        description = $2,
        subject = $3,
        class_group = $4,
        timezone = $5,
        timing_mode = $6,
        scheduled_date = $7,
        start_time = $8,
        end_time = $9,
        duration_minutes = $10,
        scheduled_start_at = $11,
        scheduled_end_at = $12,
        max_attempts = $13,
        max_score = $14,
        passing_score = $15,
        coefficient = $16,
        rounding_rule = $17,
        mentions_config_json = $18::jsonb,
        access_mode = $19,
        access_code_hash = $20,
        allowed_candidates_json = $21::jsonb,
        candidate_fields_config_json = $22::jsonb,
        results_publish_mode = $23,
        results_publish_at = $24,
        show_correct_answers = $25,
        shuffle_questions = $26,
        shuffle_choices = $27,
        version_count = $28,
        versions_json = $29::jsonb,
        status = $30,
        template_id = $33,
        template_snapshot_json = $34::jsonb,
        updated_at = NOW()
      WHERE id = $31 AND owner_id = $32`,
      [
        updates.title !== undefined ? String(updates.title).trim() || prev.title : prev.title,
        updates.description !== undefined ? String(updates.description).trim() : prev.description,
        updates.subject !== undefined ? String(updates.subject).trim() : prev.subject,
        updates.classGroup !== undefined ? String(updates.classGroup).trim() : prev.classGroup,
        nextSchedule.timezone,
        nextSchedule.timingMode,
        nextSchedule.scheduledDate,
        nextSchedule.startTime,
        nextSchedule.endTime,
        nextSchedule.durationMinutes,
        nextSchedule.scheduledStartAt,
        nextSchedule.scheduledEndAt,
        updates.maxAttempts !== undefined
          ? Math.max(1, Number(updates.maxAttempts))
          : prev.maxAttempts,
        updates.maxScore !== undefined ? Math.max(1, Number(updates.maxScore)) : prev.maxScore,
        updates.passingScore !== undefined ? Math.max(0, Number(updates.passingScore)) : prev.passingScore,
        updates.coefficient !== undefined
          ? Math.max(0.1, Number(updates.coefficient))
          : prev.coefficient,
        updates.roundingRule || prev.roundingRule,
        JSON.stringify(
          updates.mentionsConfig !== undefined
            ? normalizeMentionsConfig(updates.mentionsConfig)
            : prev.mentionsConfig
        ),
        nextAccessMode,
        finalAccessHash,
        JSON.stringify(
          updates.allowedCandidates !== undefined
            ? Array.isArray(updates.allowedCandidates)
              ? updates.allowedCandidates
              : []
            : prev.allowedCandidates
        ),
        JSON.stringify(
          updates.candidateFieldsConfig !== undefined
            ? normalizeCandidateFieldsConfig(updates.candidateFieldsConfig)
            : prev.candidateFieldsConfig
        ),
        updates.resultsPublishMode || prev.resultsPublishMode,
        nextResultsPublishAt,
        updates.showCorrectAnswers !== undefined
          ? Boolean(updates.showCorrectAnswers)
          : prev.showCorrectAnswers,
        nextShuffleQuestions,
        nextShuffleChoices,
        nextVersionCount,
        JSON.stringify(versions),
        nextStatus,
        evaluationId,
        ownerId,
        updates.templateId !== undefined ? updates.templateId : prev.templateId || null,
        JSON.stringify(
          updates.templateSnapshot !== undefined
            ? updates.templateSnapshot || {}
            : prev.templateSnapshot || {}
        ),
      ]
    );

    // Keep published snapshot synchronized if teacher edited parameters before results exist,
    // or specifically keep schedule/publication settings synced when already published
    const existingRow = await client.query(
      `SELECT published_snapshot_json FROM evaluations WHERE id = $1`,
      [evaluationId]
    );
    if (existingRow.rows[0]?.published_snapshot_json && nextStatus !== 'draft') {
      const snap = parseJsonSafe<any>(existingRow.rows[0].published_snapshot_json, null);
      if (snap) {
        snap.questions = questions;
        snap.maxScore = updates.maxScore !== undefined ? Math.max(1, Number(updates.maxScore)) : prev.maxScore;
        snap.passingScore = updates.passingScore !== undefined ? Math.max(0, Number(updates.passingScore)) : prev.passingScore;
        snap.coefficient = updates.coefficient !== undefined ? Math.max(0.1, Number(updates.coefficient)) : prev.coefficient;
        snap.roundingRule = updates.roundingRule || prev.roundingRule;
        snap.mentionsConfig = updates.mentionsConfig !== undefined ? normalizeMentionsConfig(updates.mentionsConfig) : prev.mentionsConfig;
        snap.resultsPublishMode = updates.resultsPublishMode || prev.resultsPublishMode;
        snap.resultsPublishAt = nextResultsPublishAt ? nextResultsPublishAt.toISOString() : null;
        snap.showCorrectAnswers = updates.showCorrectAnswers !== undefined ? Boolean(updates.showCorrectAnswers) : prev.showCorrectAnswers;
        snap.timingMode = nextSchedule.timingMode;
        snap.durationMinutes = nextSchedule.durationMinutes;
        snap.scheduledStartAt = nextSchedule.scheduledStartAt ? nextSchedule.scheduledStartAt.toISOString() : null;
        snap.scheduledEndAt = nextSchedule.scheduledEndAt ? nextSchedule.scheduledEndAt.toISOString() : null;
        await client.query(
          `UPDATE evaluations SET published_snapshot_json = $1::jsonb WHERE id = $2`,
          [JSON.stringify(snap), evaluationId]
        );
      }
    }

    await client.query('COMMIT');
    void accessCodeClause;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }

  return getEvaluationDetailForOwner(ownerId, evaluationId);
}

export async function publishEvaluationForOwner(
  ownerId: number,
  evaluationId: string
): Promise<{ evaluation: EvaluationSummary; questions: EvaluationQuestionItem[] }> {
  const detail = await getEvaluationDetailForOwner(ownerId, evaluationId);
  if (!detail) throw new Error('Évaluation introuvable.');
  if (detail.questions.length === 0) {
    throw new Error('Ajoutez au moins une question avant de publier cette évaluation.');
  }

  const ev = detail.evaluation;
  if (ev.accessMode === 'access_code' && !ev.hasAccessCode) {
    throw new Error("Veuillez définir un code d'accès avant de publier.");
  }

  const versions =
    ev.versions && ev.versions.length >= ev.versionCount
      ? ev.versions
      : buildExamVersions({
          evaluationId,
          questions: detail.questions,
          versionCount: ev.versionCount,
          shuffleQuestions: ev.shuffleQuestions,
          shuffleChoices: ev.shuffleChoices,
        });

  const snapshot = {
    publishedAt: new Date().toISOString(),
    maxScore: ev.maxScore,
    passingScore: ev.passingScore,
    coefficient: ev.coefficient,
    roundingRule: ev.roundingRule,
    mentionsConfig: ev.mentionsConfig,
    resultsPublishMode: ev.resultsPublishMode,
    resultsPublishAt: ev.resultsPublishAt,
    showCorrectAnswers: ev.showCorrectAnswers,
    timingMode: ev.timingMode,
    durationMinutes: ev.durationMinutes,
    scheduledStartAt: ev.scheduledStartAt,
    scheduledEndAt: ev.scheduledEndAt,
    questions: detail.questions,
  };

  const nowMs = Date.now();
  const startMs = ev.scheduledStartAt ? new Date(ev.scheduledStartAt).getTime() : null;
  const nextStatus: EvaluationStatus = startMs && startMs > nowMs ? 'scheduled' : 'open';

  await getDbPool().query(
    `UPDATE evaluations SET
      status = $1,
      versions_json = $2::jsonb,
      published_snapshot_json = $3::jsonb,
      published_at = COALESCE(published_at, NOW()),
      updated_at = NOW()
    WHERE id = $4 AND owner_id = $5`,
    [nextStatus, JSON.stringify(versions), JSON.stringify(snapshot), evaluationId, ownerId]
  );

  await appendAuditLog({
    evaluationId,
    actorUserId: ownerId,
    action: 'EVALUATION_PUBLISHED',
    newValue: { status: nextStatus, questionCount: detail.questions.length, versionCount: versions.length },
  });

  const refreshed = await getEvaluationDetailForOwner(ownerId, evaluationId);
  if (!refreshed) throw new Error('Évaluation introuvable après publication.');
  return refreshed;
}

export async function closeOrArchiveEvaluationForOwner(
  ownerId: number,
  evaluationId: string,
  targetStatus: 'closed' | 'archived' | 'open'
): Promise<EvaluationSummary | null> {
  await ensureEvaluationsDatabaseInitialized();
  const res = await getDbPool().query(
    `UPDATE evaluations SET status = $1, updated_at = NOW() WHERE id = $2 AND owner_id = $3 RETURNING *`,
    [targetStatus, evaluationId, ownerId]
  );
  if (res.rows.length === 0) return null;
  return mapEvaluationRow(res.rows[0]);
}

export async function duplicateEvaluationForOwner(
  ownerId: number,
  evaluationId: string
): Promise<{ evaluation: EvaluationSummary; questions: EvaluationQuestionItem[] } | null> {
  const existing = await getEvaluationDetailForOwner(ownerId, evaluationId);
  if (!existing) return null;
  const ev = existing.evaluation;
  const clonedQuestions = existing.questions.map((q) => ({
    ...q,
    id: undefined,
    choices: q.choices.map((c) => ({ ...c, id: undefined })),
  }));
  return createEvaluationForOwner(ownerId, {
    title: `${ev.title} (Copie)`,
    description: ev.description,
    subject: ev.subject,
    classGroup: ev.classGroup,
    sourceDocumentId: ev.sourceDocumentId,
    templateId: ev.templateId,
    templateSnapshot: ev.templateSnapshot,
    timezone: ev.timezone,
    timingMode: ev.timingMode,
    durationMinutes: ev.durationMinutes,
    maxAttempts: ev.maxAttempts,
    maxScore: ev.maxScore,
    passingScore: ev.passingScore,
    coefficient: ev.coefficient,
    roundingRule: ev.roundingRule,
    mentionsConfig: ev.mentionsConfig,
    accessMode: ev.accessMode === 'access_code' ? 'free' : ev.accessMode,
    allowedCandidates: ev.allowedCandidates,
    candidateFieldsConfig: ev.candidateFieldsConfig,
    resultsPublishMode: ev.resultsPublishMode,
    showCorrectAnswers: ev.showCorrectAnswers,
    shuffleQuestions: ev.shuffleQuestions,
    shuffleChoices: ev.shuffleChoices,
    versionCount: ev.versionCount,
    questions: clonedQuestions,
  });
}

export async function deleteEvaluationForOwner(
  ownerId: number,
  evaluationId: string
): Promise<boolean> {
  await ensureEvaluationsDatabaseInitialized();
  const res = await getDbPool().query(
    `DELETE FROM evaluations WHERE id = $1 AND owner_id = $2`,
    [evaluationId, ownerId]
  );
  return (res.rowCount || 0) > 0;
}

// ============================================================================
// SIMPLIFY LEARN REUSE BRIDGE (MÉTHODES A & C)
// ============================================================================

export async function getTeacherCreationSources(ownerId: number) {
  await ensureEvaluationsDatabaseInitialized();
  const [simplifyDocs, learningSources, quizzes, bankRes, pastEvals] = await Promise.all([
    listUserSimplifyDocumentsForLearning(ownerId),
    listUserSourceDocuments(ownerId),
    listUserQuizzes(ownerId),
    getDbPool().query(
      `SELECT COUNT(*)::int AS cnt FROM evaluation_question_bank WHERE owner_id = $1`,
      [ownerId]
    ),
    listEvaluationsForOwner(ownerId),
  ]);

  return {
    simplifyDocuments: simplifyDocs,
    learningSources,
    quizzes,
    bankQuestionsCount: Number(bankRes.rows[0]?.cnt || 0),
    pastEvaluations: pastEvals.map((e) => ({
      id: e.id,
      title: e.title,
      subject: e.subject,
      classGroup: e.classGroup,
      questionCount: e.questionCount || 0,
      status: e.status,
      updatedAt: e.updatedAt,
    })),
  };
}

export async function resolveSourceSectionsForTeacher(
  ownerId: number,
  params: {
    sourceDocumentId?: string;
    simplifyDocumentId?: string;
    extractedText?: string;
    originalFilename?: string;
    mimeType?: string;
    fileSize?: number;
    pageCount?: number;
    usedOcr?: boolean;
  }
) {
  let sourceDoc = null;

  if (params.simplifyDocumentId) {
    const res = await createOrReuseSourceFromSimplifyDocument(ownerId, params.simplifyDocumentId);
    if (res.status !== 'ok' || !res.sourceDocument) {
      throw new Error(res.errorMessage || 'Document Simplify introuvable ou vide.');
    }
    sourceDoc = res.sourceDocument;
  } else if (params.sourceDocumentId) {
    sourceDoc = await getSourceDocumentForOwner(ownerId, params.sourceDocumentId);
    if (!sourceDoc) {
      throw new Error('Source documentaire introuvable.');
    }
  } else if (params.extractedText && params.extractedText.trim().length >= 20) {
    sourceDoc = await saveOrGetSourceDocumentForOwner(ownerId, {
      originalFilename: params.originalFilename || 'Document importé.txt',
      mimeType: params.mimeType || 'text/plain',
      fileSize: params.fileSize || params.extractedText.length,
      extractedText: params.extractedText,
      pageCount: params.pageCount || 1,
      usedOcr: Boolean(params.usedOcr),
    });
  } else {
    throw new Error('Veuillez fournir un document valide contenant du texte exploitable.');
  }

  if (!sourceDoc) {
    throw new Error('Impossible de charger le document source.');
  }

  const sections = parseDocumentIntoSections(sourceDoc.extractedText || '');
  return {
    sourceDocument: {
      id: sourceDoc.id,
      originalFilename: sourceDoc.originalFilename,
      pageCount: sourceDoc.pageCount,
      wordCount: (sourceDoc.extractedText || '').trim().split(/\s+/).filter(Boolean).length,
      detectedFormat: sourceDoc.mimeType,
    },
    sections: sections.map((s) => ({
      index: s.index,
      reference: s.reference,
      heading: s.heading,
      sentenceCount: s.sentences.length,
      bulletCount: s.bulletItems.length,
      preview: (s.sentences[0] || s.bulletItems[0] || '').slice(0, 140),
    })),
  };
}

export async function generateDraftQuestionsFromLearnSource(
  ownerId: number,
  params: {
    sourceDocumentId?: string;
    simplifyDocumentId?: string;
    questionCount?: number;
    difficulty?: EvaluationDifficulty;
    questionTypeMode?: 'mcq' | 'mcq_multiple' | 'true_false' | 'short_answer' | 'mixed';
    selectedSectionIndices?: number[];
    subject?: string;
    classLevel?: string;
    includeFillBlank?: boolean;
  }
): Promise<{
  sourceDocumentId: string;
  suggestedTitle: string;
  suggestedDescription: string;
  questions: EvaluationQuestionItem[];
  warningMessage?: string;
}> {
  let sourceDoc = null;
  if (params.simplifyDocumentId) {
    const res = await createOrReuseSourceFromSimplifyDocument(ownerId, params.simplifyDocumentId);
    if (res.status !== 'ok' || !res.sourceDocument) {
      throw new Error(res.errorMessage || 'Document Simplify introuvable ou vide.');
    }
    sourceDoc = res.sourceDocument;
  } else if (params.sourceDocumentId) {
    sourceDoc = await getSourceDocumentForOwner(ownerId, params.sourceDocumentId);
  }
  if (!sourceDoc) {
    throw new Error('Document source introuvable pour cette session.');
  }

  const count = Math.max(3, Math.min(30, Number(params.questionCount || 10)));
  const generated = generateQuizFromText({
    rawText: sourceDoc.extractedText,
    documentTitle: sourceDoc.originalFilename,
    questionCount: count,
    difficulty: params.difficulty || 'medium',
    questionTypeMode: params.questionTypeMode || 'mixed',
    language: 'auto',
    selectedSectionIndices:
      Array.isArray(params.selectedSectionIndices) && params.selectedSectionIndices.length > 0
        ? params.selectedSectionIndices
        : undefined,
  });

  const questions: EvaluationQuestionItem[] = generated.questions.map((gq, idx) => {
    let mappedType: EvaluationQuestionType = 'qcu';
    if (gq.questionType === 'mcq_multiple') mappedType = 'qcm';
    else if (gq.questionType === 'true_false') mappedType = 'true_false';
    else if (gq.questionType === 'short_answer') mappedType = 'short_answer';

    // Convert some short_answer fill-in prompts containing ______ into true fill_blank if requested
    const hasBlank = mappedType === 'short_answer' && gq.prompt.includes('______');
    if (hasBlank && params.includeFillBlank !== false && gq.correctAnswerText) {
      const blankId = 'b1';
      const quotedMatch = gq.prompt.match(/[«"](.+______.*)[»"]\s*\??$/);
      const rawMaskedSentence = quotedMatch
        ? quotedMatch[1].trim()
        : maskTermInSentence(gq.sourceExcerpt || '', gq.correctAnswerText);
      const verifiedMasked = ensureSentenceMasksAnswers(
        rawMaskedSentence.includes('______')
          ? rawMaskedSentence
          : maskTermInSentence(gq.sourceExcerpt || '', gq.correctAnswerText),
        [gq.correctAnswerText]
      );
      if (verifiedMasked.includes('______')) {
        const safeTemplateText = verifiedMasked.replace('______', `{{${gq.correctAnswerText}}}`);
        return normalizeQuestionPayload(
          {
            id: makeId('eq'),
            questionType: 'fill_blank',
            prompt: "Complétez l'énoncé ci-dessous en saisissant le terme manquant :",
            points: 1,
            difficulty: params.difficulty || 'medium',
            subject: params.subject || '',
            chapter: gq.sourceReference || 'Chapitre général',
            classLevel: params.classLevel || '',
            sourceType: 'document',
            sourceReference: gq.sourceReference || sourceDoc.originalFilename,
            sourceExcerpt: gq.sourceExcerpt,
            explanation: gq.explanation,
            structureJson: {
              templateText: safeTemplateText,
              blanks: [
                {
                  id: blankId,
                  label: 'Terme manquant',
                  acceptedAnswers: [gq.correctAnswerText],
                  caseSensitive: false,
                },
              ],
            },
            choices: [],
          },
          'draft_preview',
          idx
        );
      }
    }

    const structureJson: QuestionStructureData =
      mappedType === 'short_answer'
        ? {
            acceptedAnswers: gq.correctAnswerText ? [gq.correctAnswerText] : [],
            caseSensitive: false,
            requiresManualReview: !gq.correctAnswerText,
          }
        : {};

    return normalizeQuestionPayload(
      {
        id: makeId('eq'),
        questionType: mappedType,
        prompt: gq.prompt,
        points: 1,
        difficulty: params.difficulty || 'medium',
        subject: params.subject || '',
        chapter: gq.sourceReference || 'Chapitre général',
        classLevel: params.classLevel || '',
        sourceType: 'document',
        sourceReference: gq.sourceReference || sourceDoc.originalFilename,
        sourceExcerpt: gq.sourceExcerpt,
        explanation: gq.explanation,
        structureJson,
        choices: gq.options.map((opt, cIdx) => ({
          id: makeId('ec'),
          position: cIdx,
          choiceText: opt.optionText,
          isCorrect: opt.isCorrect,
        })),
      },
      'draft_preview',
      idx
    );
  });

  return {
    sourceDocumentId: sourceDoc.id,
    suggestedTitle: generated.suggestedTitle,
    suggestedDescription: generated.suggestedDescription,
    questions,
    warningMessage: generated.documentStats.warningMessage,
  };
}

export async function importQuestionsFromQuizForTeacher(
  ownerId: number,
  quizId: string,
  subject = '',
  classLevel = ''
): Promise<{ quizTitle: string; questions: EvaluationQuestionItem[] }> {
  const detail = await getQuizDetailForOwner(ownerId, quizId);
  if (!detail) {
    throw new Error('Quiz Simplify Learn introuvable ou accès refusé.');
  }

  const questions: EvaluationQuestionItem[] = detail.questions.map((q, idx) => {
    let mappedType: EvaluationQuestionType = 'qcu';
    if (q.questionType === 'mcq_multiple') mappedType = 'qcm';
    else if (q.questionType === 'true_false') mappedType = 'true_false';
    else if (q.questionType === 'short_answer') mappedType = 'short_answer';

    return normalizeQuestionPayload(
      {
        id: makeId('eq'),
        questionType: mappedType,
        prompt: q.prompt,
        points: 1,
        difficulty: detail.quiz.difficulty || 'medium',
        subject,
        chapter: q.sourceReference || detail.quiz.title,
        classLevel,
        sourceType: 'quiz',
        sourceReference: detail.quiz.title,
        sourceExcerpt: q.sourceExcerpt,
        explanation: q.explanation,
        structureJson:
          mappedType === 'short_answer'
            ? {
                acceptedAnswers: q.correctAnswerText ? [q.correctAnswerText] : [],
                caseSensitive: false,
              }
            : {},
        choices: (q.options || []).map((opt, cIdx) => ({
          id: makeId('ec'),
          position: cIdx,
          choiceText: opt.optionText,
          isCorrect: opt.isCorrect,
        })),
      },
      'quiz_import',
      idx
    );
  });

  return { quizTitle: detail.quiz.title, questions };
}

// ============================================================================
// QUESTION BANK CRUD (BANQUE DE QUESTIONS RÉUTILISABLES)
// ============================================================================

export async function listQuestionBankForOwner(
  ownerId: number,
  filters?: {
    subject?: string;
    chapter?: string;
    classLevel?: string;
    questionType?: string;
    difficulty?: string;
    search?: string;
  }
): Promise<QuestionBankItem[]> {
  await ensureEvaluationsDatabaseInitialized();
  const dbp = getDbPool();
  const clauses: string[] = ['owner_id = $1'];
  const values: any[] = [ownerId];

  if (filters?.subject) {
    values.push(`%${filters.subject.trim()}%`);
    clauses.push(`subject ILIKE $${values.length}`);
  }
  if (filters?.chapter) {
    values.push(`%${filters.chapter.trim()}%`);
    clauses.push(`chapter ILIKE $${values.length}`);
  }
  if (filters?.classLevel) {
    values.push(`%${filters.classLevel.trim()}%`);
    clauses.push(`class_level ILIKE $${values.length}`);
  }
  if (filters?.questionType) {
    values.push(filters.questionType);
    clauses.push(`question_type = $${values.length}`);
  }
  if (filters?.difficulty) {
    values.push(filters.difficulty);
    clauses.push(`difficulty = $${values.length}`);
  }
  if (filters?.search) {
    values.push(`%${filters.search.trim()}%`);
    clauses.push(`(prompt ILIKE $${values.length} OR chapter ILIKE $${values.length} OR subject ILIKE $${values.length})`);
  }

  const res = await dbp.query(
    `SELECT * FROM evaluation_question_bank WHERE ${clauses.join(' AND ')} ORDER BY updated_at DESC`,
    values
  );

  return res.rows.map((r: any) => ({
    id: String(r.id),
    ownerId: Number(r.owner_id),
    questionType: r.question_type as EvaluationQuestionType,
    prompt: String(r.prompt || ''),
    points: Number(r.points || 1),
    difficulty: (r.difficulty || 'medium') as EvaluationDifficulty,
    subject: String(r.subject || ''),
    chapter: String(r.chapter || ''),
    classLevel: String(r.class_level || ''),
    sourceDocumentId: r.source_document_id ? String(r.source_document_id) : null,
    sourceReference: String(r.source_reference || ''),
    explanation: String(r.explanation || ''),
    requiresManualGrading: Boolean(r.requires_manual_grading),
    structureJson: parseJsonSafe<QuestionStructureData>(r.structure_json, {}),
    choicesJson: parseJsonSafe<EvaluationChoiceItem[]>(r.choices_json, []),
    mediaUrl: r.media_url ? String(r.media_url) : null,
    mediaCaption: r.media_caption ? String(r.media_caption) : null,
    createdAt: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString(),
    updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : new Date().toISOString(),
  }));
}

export async function upsertQuestionBankItemForOwner(
  ownerId: number,
  item: Partial<QuestionBankItem>
): Promise<QuestionBankItem> {
  await ensureEvaluationsDatabaseInitialized();
  const normalized = normalizeQuestionPayload(
    {
      ...item,
      choices: item.choicesJson || [],
    },
    'bank',
    0
  );
  const id = item.id ? String(item.id) : makeId('qbank');

  const res = await getDbPool().query(
    `INSERT INTO evaluation_question_bank (
      id, owner_id, question_type, prompt, points, difficulty, subject, chapter, class_level,
      source_document_id, source_reference, explanation, requires_manual_grading,
      structure_json, choices_json, media_url, media_caption, created_at, updated_at
    ) VALUES (
      $1, $2, $3, $4, $5, $6, $7, $8, $9,
      $10, $11, $12, $13,
      $14::jsonb, $15::jsonb, $16, $17, NOW(), NOW()
    )
    ON CONFLICT (id) DO UPDATE SET
      question_type = EXCLUDED.question_type,
      prompt = EXCLUDED.prompt,
      points = EXCLUDED.points,
      difficulty = EXCLUDED.difficulty,
      subject = EXCLUDED.subject,
      chapter = EXCLUDED.chapter,
      class_level = EXCLUDED.class_level,
      source_reference = EXCLUDED.source_reference,
      explanation = EXCLUDED.explanation,
      requires_manual_grading = EXCLUDED.requires_manual_grading,
      structure_json = EXCLUDED.structure_json,
      choices_json = EXCLUDED.choices_json,
      media_url = EXCLUDED.media_url,
      media_caption = EXCLUDED.media_caption,
      updated_at = NOW()
    WHERE evaluation_question_bank.owner_id = $2
    RETURNING *`,
    [
      id,
      ownerId,
      normalized.questionType,
      normalized.prompt,
      normalized.points,
      normalized.difficulty,
      normalized.subject,
      normalized.chapter,
      normalized.classLevel,
      item.sourceDocumentId || null,
      normalized.sourceReference,
      normalized.explanation,
      normalized.requiresManualGrading,
      JSON.stringify(normalized.structureJson),
      JSON.stringify(normalized.choices),
      normalized.mediaUrl,
      normalized.mediaCaption,
    ]
  );

  if (res.rows.length === 0) {
    throw new Error('Question introuvable ou accès refusé.');
  }
  const r = res.rows[0];
  return {
    id: String(r.id),
    ownerId: Number(r.owner_id),
    questionType: r.question_type,
    prompt: r.prompt,
    points: Number(r.points || 1),
    difficulty: r.difficulty,
    subject: r.subject,
    chapter: r.chapter,
    classLevel: r.class_level,
    sourceDocumentId: r.source_document_id,
    sourceReference: r.source_reference,
    explanation: r.explanation,
    requiresManualGrading: Boolean(r.requires_manual_grading),
    structureJson: parseJsonSafe(r.structure_json, {}),
    choicesJson: parseJsonSafe(r.choices_json, []),
    mediaUrl: r.media_url,
    mediaCaption: r.media_caption,
    createdAt: new Date(r.created_at).toISOString(),
    updatedAt: new Date(r.updated_at).toISOString(),
  };
}

export async function deleteQuestionBankItemForOwner(
  ownerId: number,
  bankId: string
): Promise<boolean> {
  await ensureEvaluationsDatabaseInitialized();
  const res = await getDbPool().query(
    `DELETE FROM evaluation_question_bank WHERE id = $1 AND owner_id = $2`,
    [bankId, ownerId]
  );
  return (res.rowCount || 0) > 0;
}

// ============================================================================
// CANDIDATE PUBLIC FLOW (STRICT DATA ISOLATION & SERVER-AUTHORITATIVE TIMERS)
// ============================================================================

function sanitizeStructureForCandidate(
  question: EvaluationQuestionItem
): QuestionStructureData {
  const s = parseJsonSafe<QuestionStructureData>(question.structureJson, {});
  const out: QuestionStructureData = {};

  if (question.questionType === 'fill_blank') {
    // Strip {{answers}} from templateText, ensure NO accepted answer remains unmasked, and omit acceptedAnswers
    const rawTpl = String(s.templateText || '');
    const allAccepted = (s.blanks || []).flatMap((b) => b.acceptedAnswers || []).filter(Boolean);
    const stripped = rawTpl.replace(/\{\{([^}]+)\}\}/g, '______');
    out.templateText = ensureSentenceMasksAnswers(stripped, allAccepted);
    if (Array.isArray(s.wordBank) && s.wordBank.length > 0) {
      out.wordBank = deterministicShuffle(s.wordBank, `wb_${question.id}`);
    }
    out.blanks = (s.blanks || []).map((b, idx) => ({
      id: b.id,
      label: b.label || `Terme manquant ${idx + 1}`,
      acceptedAnswers: [],
    }));
  }
  if (question.questionType === 'true_false') {
    out.subVariant = s.subVariant;
    out.justificationRequired = Boolean(s.justificationRequired || s.subVariant === 'justified_true_false');
  }
  if (question.questionType === 'essay') {
    out.minWords = s.minWords;
    out.maxWords = s.maxWords;
  }
  if (question.questionType === 'numeric') {
    out.unitLabel = s.unitLabel || s.unit;
    // Do NOT expose expectedNumber or tolerance
  }
  if (question.questionType === 'matching') {
    const pairs = s.pairs || [];
    const shuffledRights = deterministicShuffle(
      pairs.map((p) => p.right),
      `match_${question.id}`
    );
    out.pairs = pairs.map((p, idx) => ({
      id: p.id,
      left: p.left,
      right: shuffledRights[idx] || p.right,
    }));
  }
  if (question.questionType === 'ordering') {
    const items = s.orderedItems || [];
    out.orderedItems = deterministicShuffle(items, `order_${question.id}`);
  }
  if (
    question.questionType === 'image_question' ||
    question.questionType === 'geo_map' ||
    question.questionType === 'science_diagram'
  ) {
    out.responseSubMode = s.responseSubMode || 'qcu';
    out.mapPresetId = s.mapPresetId;
    out.diagramPresetId = s.diagramPresetId;
    if (Array.isArray(s.zones)) {
      out.zones = s.zones.map((z) => ({
        id: z.id,
        label: z.label,
        xPercent: z.xPercent,
        yPercent: z.yPercent,
        expectedAnswer: '', // STRIPPED
      }));
    }
  }
  if (question.questionType === 'table_question') {
    out.tableHeaders = s.tableHeaders || [];
    out.tableRows = (s.tableRows || []).map((row: any, rIdx: number) => {
      const cells = Array.isArray(row) ? row : row?.cells || [];
      return cells.map((cell: any, cIdx: number) => {
        const isEdit = Boolean(cell?.editable ?? cell?.isEditable);
        return {
          row: cell?.row ?? rIdx,
          col: cell?.col ?? cIdx,
          value: isEdit ? '' : String(cell?.value || ''),
          editable: isEdit,
          // expectedAnswer STRIPPED
        };
      });
    });
  }
  if (question.questionType === 'file_upload') {
    out.allowedExtensions = s.allowedExtensions || ['.pdf', '.jpg', '.jpeg', '.png', '.docx'];
    out.maxFileSizeMb = s.maxFileSizeMb || 5;
    out.instructions = s.instructions || '';
  }
  return out;
}

function sanitizeQuestionsForCandidate(
  questions: EvaluationQuestionItem[],
  version: ExamVersionDescriptor | null
) {
  const byId = new Map(questions.map((q) => [q.id, q]));
  const orderedQs =
    version && Array.isArray(version.questionIds) && version.questionIds.length > 0
      ? version.questionIds.map((id) => byId.get(id)).filter((q): q is EvaluationQuestionItem => Boolean(q))
      : questions;

  // Include any questions not listed just in case
  const seen = new Set(orderedQs.map((q) => q.id));
  for (const q of questions) {
    if (!seen.has(q.id)) orderedQs.push(q);
  }

  return orderedQs.map((q, idx) => {
    let orderedChoices = q.choices || [];
    const choiceOrder = version?.choiceOrderByQuestion?.[q.id];
    if (Array.isArray(choiceOrder) && choiceOrder.length > 0) {
      const chMap = new Map(orderedChoices.map((c) => [c.id, c]));
      orderedChoices = choiceOrder
        .map((cid) => chMap.get(cid))
        .filter((c): c is EvaluationChoiceItem => Boolean(c));
    }

    return {
      id: q.id,
      position: idx,
      questionType: q.questionType,
      prompt: q.prompt,
      points: q.points,
      chapter: q.chapter,
      mediaUrl: q.mediaUrl || null,
      mediaCaption: q.mediaCaption || null,
      structureJson: sanitizeStructureForCandidate(q),
      choices: orderedChoices.map((c, cIdx) => ({
        id: c.id,
        position: cIdx,
        choiceText: c.choiceText,
        // isCorrect explicitly OMITTED for candidate safety
      })),
    };
  });
}

export async function getPublicEvaluationInfo(publicToken: string) {
  await ensureEvaluationsDatabaseInitialized();
  const dbp = getDbPool();
  const res = await dbp.query(`SELECT * FROM evaluations WHERE public_token = $1 LIMIT 1`, [
    publicToken,
  ]);
  if (res.rows.length === 0) return null;

  const row = res.rows[0];
  const ev = mapEvaluationRow(row);
  const nowMs = Date.now();
  const startMs = ev.scheduledStartAt ? new Date(ev.scheduledStartAt).getTime() : null;
  const effectiveStatus = computeEffectiveEvaluationStatus({
    storedStatus: row.status,
    scheduledStartAt: row.scheduled_start_at,
    scheduledEndAt: row.scheduled_end_at,
    nowMs,
  });

  const snap = parseJsonSafe<any>(row.published_snapshot_json, null);
  const questionCount = Array.isArray(snap?.questions)
    ? snap.questions.length
    : Number(
        (
          await dbp.query(
            `SELECT COUNT(*)::int AS cnt FROM evaluation_questions WHERE evaluation_id = $1`,
            [ev.id]
          )
        ).rows[0]?.cnt || 0
      );

  let gateState: 'open' | 'before_open' | 'closed' | 'not_published' = 'open';
  let gateMessage = '';

  if (effectiveStatus === 'draft' || !snap) {
    gateState = 'not_published';
    gateMessage = "Cette évaluation n'est pas encore publiée par l'enseignant.";
  } else if (effectiveStatus === 'scheduled' && startMs) {
    gateState = 'before_open';
    gateMessage = buildEvaluationNotOpenMessage(startMs, ev.timezone);
  } else if (effectiveStatus === 'closed' || effectiveStatus === 'archived') {
    gateState = 'closed';
    gateMessage = EVALUATION_CLOSED_MESSAGE;
  }

  return {
    id: ev.id,
    publicToken: ev.publicToken,
    title: ev.title,
    description: ev.description,
    subject: ev.subject,
    classGroup: ev.classGroup,
    status: effectiveStatus,
    gateState,
    gateMessage,
    serverNowMs: nowMs,
    scheduledStartAtMs: startMs,
    scheduledEndAtMs: ev.scheduledEndAt ? new Date(ev.scheduledEndAt).getTime() : null,
    timezone: ev.timezone,
    timingMode: ev.timingMode,
    durationMinutes: ev.durationMinutes,
    maxAttempts: ev.maxAttempts,
    maxScore: ev.maxScore,
    accessMode: ev.accessMode,
    candidateFieldsConfig: ev.candidateFieldsConfig,
    questionCount,
    scheduledStartFormatted: startMs
      ? formatFrenchEvaluationDateAndHour(startMs, ev.timezone).fullLabel
      : null,
  };
}

export async function startCandidateAttempt(
  publicToken: string,
  input: {
    accessCode?: string;
    lastName: string;
    firstName: string;
    matricule?: string;
    email?: string;
    phone?: string;
    classGroup?: string;
    whatsappOptIn?: boolean;
    customFields?: Record<string, string>;
  }
) {
  await ensureEvaluationsDatabaseInitialized();
  const dbp = getDbPool();
  const res = await dbp.query(`SELECT * FROM evaluations WHERE public_token = $1 LIMIT 1`, [
    publicToken,
  ]);
  if (res.rows.length === 0) {
    throw Object.assign(new Error('Évaluation introuvable.'), { status: 404 });
  }

  const row = res.rows[0];
  const ev = mapEvaluationRow(row);
  const nowMs = Date.now();
  const effectiveStatus = computeEffectiveEvaluationStatus({
    storedStatus: row.status,
    scheduledStartAt: row.scheduled_start_at,
    scheduledEndAt: row.scheduled_end_at,
    nowMs,
  });

  const snap = parseJsonSafe<any>(row.published_snapshot_json, null);
  if (effectiveStatus === 'draft' || !snap) {
    throw Object.assign(new Error("Cette évaluation n'est pas encore ouverte."), {
      status: 403,
      code: 'NOT_PUBLISHED',
    });
  }
  if (effectiveStatus === 'scheduled' && ev.scheduledStartAt) {
    const startMs = new Date(ev.scheduledStartAt).getTime();
    throw Object.assign(new Error(buildEvaluationNotOpenMessage(startMs, ev.timezone)), {
      status: 403,
      code: 'NOT_OPEN_YET',
      scheduledStartAtMs: startMs,
      serverNowMs: nowMs,
    });
  }
  if (effectiveStatus === 'closed' || effectiveStatus === 'archived') {
    throw Object.assign(new Error(EVALUATION_CLOSED_MESSAGE), {
      status: 403,
      code: 'EVALUATION_CLOSED',
    });
  }

  // Access mode enforcement
  if (ev.accessMode === 'access_code') {
    const expectedHash = row.access_code_hash ? String(row.access_code_hash) : '';
    if (!input.accessCode || !verifyAccessCodeConstantTime(input.accessCode, expectedHash)) {
      throw Object.assign(new Error("Code d'accès invalide pour cette évaluation."), {
        status: 403,
        code: 'INVALID_ACCESS_CODE',
      });
    }
  }

  const lastName = String(input.lastName || '').trim();
  const firstName = String(input.firstName || '').trim();
  const matricule = String(input.matricule || '').trim();
  const email = String(input.email || '').trim().toLowerCase();
  const phone = String(input.phone || '').trim();
  const classGroup = String(input.classGroup || '').trim();

  if (!lastName || !firstName) {
    throw Object.assign(new Error('Le nom et le prénom sont obligatoires.'), { status: 400 });
  }

  const cfg = ev.candidateFieldsConfig;
  if (cfg.matricule === 'required' && !matricule) {
    throw Object.assign(new Error('Le matricule / identifiant est obligatoire.'), { status: 400 });
  }
  if (cfg.email === 'required' && (!email || !email.includes('@'))) {
    throw Object.assign(new Error("Une adresse e-mail valide est obligatoire."), { status: 400 });
  }
  if (cfg.phone === 'required' && !phone) {
    throw Object.assign(new Error('Le numéro de téléphone est obligatoire.'), { status: 400 });
  }
  if (cfg.classGroup === 'required' && !classGroup) {
    throw Object.assign(new Error('La classe / le groupe est obligatoire.'), { status: 400 });
  }

  const customFields: Record<string, string> = {};
  for (const cf of cfg.customFields || []) {
    const val = String(input.customFields?.[cf.id] || '').trim();
    if (cf.required && !val) {
      throw Object.assign(new Error(`Le champ « ${cf.label} » est obligatoire.`), { status: 400 });
    }
    if (val) customFields[cf.id] = val;
  }

  if (ev.accessMode === 'allowed_list') {
    const allowed = (ev.allowedCandidates || []).map((a) => a.trim().toLowerCase()).filter(Boolean);
    const fullA = `${firstName} ${lastName}`.toLowerCase();
    const fullB = `${lastName} ${firstName}`.toLowerCase();
    const matched = allowed.some(
      (entry) =>
        (email && entry === email) ||
        (matricule && entry === matricule.toLowerCase()) ||
        entry === fullA ||
        entry === fullB
    );
    if (!matched) {
      throw Object.assign(
        new Error("Vous ne figurez pas dans la liste des candidats autorisés pour cette évaluation."),
        { status: 403, code: 'NOT_ON_ALLOWED_LIST' }
      );
    }
  }

  // Compute deterministic candidate fingerprint within this evaluation
  const identityKey =
    matricule
      ? `mat:${matricule.toLowerCase()}`
      : email
      ? `mail:${email}`
      : phone
      ? `tel:${phone.replace(/[^0-9]/g, '')}`
      : `name:${firstName.toLowerCase()}|${lastName.toLowerCase()}|${classGroup.toLowerCase()}`;
  const fingerprint = crypto.createHash('sha256').update(identityKey).digest('hex').slice(0, 32);

  // Upsert candidate
  const candCheck = await dbp.query(
    `SELECT * FROM evaluation_candidates WHERE evaluation_id = $1 AND fingerprint = $2 LIMIT 1`,
    [ev.id, fingerprint]
  );

  let candidateId: string;
  let existingAttemptRows: any[] = [];
  if (candCheck.rows.length > 0) {
    candidateId = candCheck.rows[0].id;
    const attemptsRes = await dbp.query(
      `SELECT * FROM evaluation_attempts WHERE evaluation_id = $1 AND candidate_id = $2 ORDER BY attempt_number DESC`,
      [ev.id, candidateId]
    );
    existingAttemptRows = attemptsRes.rows;

    for (const att of existingAttemptRows) {
      if (att.status === 'in_progress') {
        const attExpMs = new Date(att.expires_at).getTime();
        if (nowMs < attExpMs) {
          // Resume active in-progress attempt cleanly!
          const savedAnswersRes = await dbp.query(
            `SELECT question_id, answer_payload_json FROM evaluation_answers WHERE attempt_id = $1`,
            [att.id]
          );
          const savedAnswers: Record<string, CandidateAnswerPayload> = {};
          for (const ar of savedAnswersRes.rows) {
            savedAnswers[String(ar.question_id)] = parseJsonSafe<CandidateAnswerPayload>(
              ar.answer_payload_json,
              {}
            );
          }
          const versions = ev.versions || [];
          const assignedVersion =
            versions.find((v) => v.versionCode === att.version_code) || versions[0] || null;
          const snapshotQuestions: EvaluationQuestionItem[] = Array.isArray(snap.questions)
            ? snap.questions
            : [];

          return {
            attemptToken: String(att.attempt_token),
            attemptNumber: Number(att.attempt_number),
            versionCode: String(att.version_code),
            startedAtMs: new Date(att.started_at).getTime(),
            expiresAtMs: attExpMs,
            serverNowMs: nowMs,
            flaggedQuestionIds: parseJsonSafe<string[]>(att.flagged_question_ids_json, []),
            savedAnswers,
            questions: sanitizeQuestionsForCandidate(snapshotQuestions, assignedVersion),
            resumed: true,
          };
        } else {
          // Auto-submit expired stale attempt before checking maxAttempts
          await submitCandidateAttempt(String(att.attempt_token), { autoSubmitted: true });
        }
      }
    }

    if (existingAttemptRows.length >= ev.maxAttempts) {
      throw Object.assign(
        new Error(
          `Nombre maximal de tentatives autorisées atteint (${ev.maxAttempts}).`
        ),
        { status: 403, code: 'MAX_ATTEMPTS_REACHED' }
      );
    }

    await dbp.query(
      `UPDATE evaluation_candidates SET
        last_name = $1, first_name = $2,
        matricule = COALESCE(NULLIF($3, ''), matricule),
        email = COALESCE(NULLIF($4, ''), email),
        phone = COALESCE(NULLIF($5, ''), phone),
        class_group = COALESCE(NULLIF($6, ''), class_group),
        custom_fields_json = $7::jsonb,
        whatsapp_opt_in = COALESCE($8, whatsapp_opt_in),
        updated_at = NOW()
      WHERE id = $9`,
      [
        lastName,
        firstName,
        matricule,
        email,
        phone,
        classGroup,
        JSON.stringify(customFields),
        typeof input.whatsappOptIn === 'boolean' ? input.whatsappOptIn : null,
        candidateId,
      ]
    );
  } else {
    candidateId = makeId('cand');
    await dbp.query(
      `INSERT INTO evaluation_candidates (
        id, evaluation_id, last_name, first_name, matricule, email, phone, class_group,
        custom_fields_json, whatsapp_opt_in, fingerprint, created_at, updated_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10, $11, NOW(), NOW())`,
      [
        candidateId,
        ev.id,
        lastName,
        firstName,
        matricule || null,
        email || null,
        phone || null,
        classGroup || null,
        JSON.stringify(customFields),
        Boolean(input.whatsappOptIn),
        fingerprint,
      ]
    );
  }

  const completedCount = existingAttemptRows.length;

  // Compute server-authoritative expiration timestamp
  let expiresAtMs: number;
  if (ev.timingMode === 'common_end') {
    const commonEndMs = ev.scheduledEndAt
      ? new Date(ev.scheduledEndAt).getTime()
      : nowMs + ev.durationMinutes * 60_000;
    expiresAtMs = commonEndMs;
  } else {
    // Mode 1: individual_duration — candidate receives full durationMinutes from personal start
    expiresAtMs = nowMs + ev.durationMinutes * 60_000;
  }

  const versions = ev.versions || [];
  const nextAttemptNumber = completedCount + 1;
  const totalPreviousAttemptsRes = await dbp.query(
    `SELECT COUNT(*)::int AS cnt FROM evaluation_attempts WHERE evaluation_id = $1`,
    [ev.id]
  );
  const totalEvalAttempts = Number(totalPreviousAttemptsRes.rows[0]?.cnt || 0);
  const assignedVersion: ExamVersionDescriptor | null =
    versions.length > 0 ? versions[totalEvalAttempts % versions.length] : null;
  const versionCode = assignedVersion?.versionCode || 'V1';

  const snapshotQuestions: EvaluationQuestionItem[] = Array.isArray(snap.questions)
    ? snap.questions
    : [];
  const sanitizedQuestions = sanitizeQuestionsForCandidate(snapshotQuestions, assignedVersion);
  const questionOrder = sanitizedQuestions.map((q) => q.id);

  const attemptId = makeId('att');
  const attemptToken = crypto.randomBytes(18).toString('base64url');

  await dbp.query(
    `INSERT INTO evaluation_attempts (
      id, evaluation_id, candidate_id, attempt_token, attempt_number, version_code,
      question_order_json, status, started_at, expires_at, last_saved_at
    ) VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, 'in_progress', $8, $9, NOW())`,
    [
      attemptId,
      ev.id,
      candidateId,
      attemptToken,
      nextAttemptNumber,
      versionCode,
      JSON.stringify(questionOrder),
      new Date(nowMs),
      new Date(expiresAtMs),
    ]
  );

  return {
    attemptToken,
    attemptNumber: nextAttemptNumber,
    versionCode,
    startedAtMs: nowMs,
    expiresAtMs,
    serverNowMs: nowMs,
    flaggedQuestionIds: [],
    savedAnswers: {},
    questions: sanitizedQuestions,
    resumed: false,
  };
}

export async function saveCandidateAttemptProgress(
  attemptToken: string,
  payload: {
    answers: Record<string, CandidateAnswerPayload>;
    flaggedQuestionIds?: string[];
    reminderEvents?: string[];
    offlineSync?: boolean;
  }
) {
  await ensureEvaluationsDatabaseInitialized();
  const dbp = getDbPool();
  const attRes = await dbp.query(
    `SELECT * FROM evaluation_attempts WHERE attempt_token = $1 LIMIT 1`,
    [attemptToken]
  );
  if (attRes.rows.length === 0) {
    throw Object.assign(new Error('Session de composition introuvable.'), { status: 404 });
  }
  const att = attRes.rows[0];
  const nowMs = Date.now();
  const expiresAtMs = new Date(att.expires_at).getTime();

  if (att.status !== 'in_progress') {
    return {
      saved: false,
      locked: true,
      expired: true,
      serverNowMs: nowMs,
      expiresAtMs,
      error: 'Cette copie a déjà été soumise et verrouillée.',
    };
  }

  // Strictly reject late offline synchronization past server deadline (+ 5s network grace)
  if (nowMs > expiresAtMs + 5_000) {
    await submitCandidateAttempt(attemptToken, { autoSubmitted: true });
    return {
      saved: false,
      locked: true,
      expired: true,
      serverNowMs: nowMs,
      expiresAtMs,
      error:
        'Le temps imparti est expiré côté serveur. La copie a été verrouillée automatiquement.',
    };
  }

  const answersMap = payload.answers || {};
  for (const [questionId, ansPayload] of Object.entries(answersMap)) {
    await dbp.query(
      `INSERT INTO evaluation_answers (
        id, attempt_id, question_id, answer_payload_json, saved_at
      ) VALUES ($1, $2, $3, $4::jsonb, NOW())
      ON CONFLICT (attempt_id, question_id) DO UPDATE SET
        answer_payload_json = EXCLUDED.answer_payload_json,
        saved_at = NOW()`,
      [makeId('ans'), att.id, questionId, JSON.stringify(ansPayload || {})]
    );
  }

  await dbp.query(
    `UPDATE evaluation_attempts SET
      last_saved_at = NOW(),
      flagged_question_ids_json = COALESCE($1::jsonb, flagged_question_ids_json),
      reminder_events_json = COALESCE($2::jsonb, reminder_events_json),
      client_offline_sync_count = client_offline_sync_count + $3
    WHERE id = $4`,
    [
      Array.isArray(payload.flaggedQuestionIds)
        ? JSON.stringify(payload.flaggedQuestionIds)
        : null,
      Array.isArray(payload.reminderEvents) ? JSON.stringify(payload.reminderEvents) : null,
      payload.offlineSync ? 1 : 0,
      att.id,
    ]
  );

  return {
    saved: true,
    locked: false,
    expired: false,
    serverNowMs: nowMs,
    expiresAtMs,
  };
}

export async function submitCandidateAttempt(
  attemptToken: string,
  options?: {
    answers?: Record<string, CandidateAnswerPayload>;
    autoSubmitted?: boolean;
  }
) {
  await ensureEvaluationsDatabaseInitialized();
  const dbp = getDbPool();
  const attRes = await dbp.query(
    `SELECT * FROM evaluation_attempts WHERE attempt_token = $1 LIMIT 1`,
    [attemptToken]
  );
  if (attRes.rows.length === 0) {
    throw Object.assign(new Error('Session de composition introuvable.'), { status: 404 });
  }
  const att = attRes.rows[0];

  // If already submitted, return existing result safely
  if (att.status !== 'in_progress') {
    return getCandidateAttemptResult(attemptToken);
  }

  const evRes = await dbp.query(`SELECT * FROM evaluations WHERE id = $1 LIMIT 1`, [
    att.evaluation_id,
  ]);
  if (evRes.rows.length === 0) {
    throw Object.assign(new Error('Évaluation introuvable.'), { status: 404 });
  }
  const evRow = evRes.rows[0];
  const ev = mapEvaluationRow(evRow);
  const snap = parseJsonSafe<any>(evRow.published_snapshot_json, null);
  const questions: EvaluationQuestionItem[] = Array.isArray(snap?.questions)
    ? snap.questions
    : await fetchEvaluationQuestionsWithChoices(ev.id);

  const nowMs = Date.now();
  const expiresAtMs = new Date(att.expires_at).getTime();
  const wasLate = nowMs > expiresAtMs + 15_000;
  const isAuto = Boolean(options?.autoSubmitted) || wasLate;

  // Save incoming answers ONLY if within reasonable submission window
  if (options?.answers && !wasLate) {
    for (const [qId, ansPayload] of Object.entries(options.answers)) {
      await dbp.query(
        `INSERT INTO evaluation_answers (
          id, attempt_id, question_id, answer_payload_json, saved_at
        ) VALUES ($1, $2, $3, $4::jsonb, NOW())
        ON CONFLICT (attempt_id, question_id) DO UPDATE SET
          answer_payload_json = EXCLUDED.answer_payload_json,
          saved_at = NOW()`,
        [makeId('ans'), att.id, qId, JSON.stringify(ansPayload || {})]
      );
    }
  }

  // Read consolidated saved answers from DB
  const savedAnsRes = await dbp.query(
    `SELECT * FROM evaluation_answers WHERE attempt_id = $1`,
    [att.id]
  );
  const ansByQuestion = new Map<string, CandidateAnswerPayload>();
  for (const r of savedAnsRes.rows) {
    ansByQuestion.set(String(r.question_id), parseJsonSafe(r.answer_payload_json, {}));
  }

  let rawScore = 0;
  let rawMaxScore = 0;
  let hasManualQuestion = false;

  for (const q of questions) {
    const payload = ansByQuestion.get(q.id) || {};
    const grade = gradeQuestionAnswer(q, payload);
    rawMaxScore += grade.maxPoints;
    if (grade.requiresManual) {
      hasManualQuestion = true;
    } else {
      rawScore += Number(grade.awardedPoints || 0);
    }

    await dbp.query(
      `INSERT INTO evaluation_answers (
        id, attempt_id, question_id, answer_payload_json,
        is_auto_graded, is_correct, awarded_points, max_points, saved_at
      ) VALUES ($1, $2, $3, $4::jsonb, $5, $6, $7, $8, NOW())
      ON CONFLICT (attempt_id, question_id) DO UPDATE SET
        is_auto_graded = EXCLUDED.is_auto_graded,
        is_correct = EXCLUDED.is_correct,
        awarded_points = EXCLUDED.awarded_points,
        max_points = EXCLUDED.max_points`,
      [
        makeId('ans'),
        att.id,
        q.id,
        JSON.stringify(payload),
        grade.isAutoGraded,
        grade.isCorrect,
        grade.awardedPoints,
        grade.maxPoints,
      ]
    );
  }

  const maxScore = Number(snap?.maxScore ?? ev.maxScore ?? 20);
  const passingScore = Number(snap?.passingScore ?? ev.passingScore ?? 10);
  const roundingRule = (snap?.roundingRule ?? ev.roundingRule ?? '0.25') as EvaluationRoundingRule;
  const mentionsConfig = normalizeMentionsConfig(snap?.mentionsConfig ?? ev.mentionsConfig);

  const scaled = computeScaledScoreMetrics({
    rawScore,
    rawMaxScore,
    maxScore,
    passingScore,
    roundingRule,
    mentionsConfig,
  });

  const gradingStatus: 'pending_manual_grading' | 'validated' = hasManualQuestion
    ? 'pending_manual_grading'
    : 'validated';

  const publishMode: EvaluationResultsPublishMode =
    snap?.resultsPublishMode || ev.resultsPublishMode || 'manual';
  const publishAtMs = snap?.resultsPublishAt
    ? new Date(snap.resultsPublishAt).getTime()
    : ev.resultsPublishAt
    ? new Date(ev.resultsPublishAt).getTime()
    : null;

  const canPublishNow =
    gradingStatus === 'validated' &&
    (publishMode === 'immediate' ||
      (publishMode === 'scheduled' && publishAtMs !== null && nowMs >= publishAtMs));

  const finalStatus = isAuto ? 'auto_submitted' : 'submitted';

  await dbp.query(
    `UPDATE evaluation_attempts SET
      status = $1,
      submitted_at = NOW(),
      auto_submitted = $2
    WHERE id = $3`,
    [finalStatus, isAuto, att.id]
  );

  await dbp.query(
    `INSERT INTO evaluation_results (
      id, evaluation_id, attempt_id, candidate_id,
      raw_score, raw_max_score, scaled_score, max_score, percentage,
      mention, passed, grading_status, is_published_to_candidate,
      validated_at, published_at, created_at, updated_at
    ) VALUES (
      $1, $2, $3, $4,
      $5, $6, $7, $8, $9,
      $10, $11, $12, $13,
      $14, $15, NOW(), NOW()
    )
    ON CONFLICT (attempt_id) DO NOTHING`,
    [
      makeId('res'),
      ev.id,
      att.id,
      att.candidate_id,
      Math.round(rawScore * 100) / 100,
      Math.round(rawMaxScore * 100) / 100,
      scaled.scaledScore,
      maxScore,
      scaled.percentage,
      scaled.mention,
      scaled.passed,
      gradingStatus,
      canPublishNow,
      gradingStatus === 'validated' ? new Date() : null,
      canPublishNow ? new Date() : null,
    ]
  );

  await appendAuditLog({
    evaluationId: ev.id,
    attemptId: att.id,
    action: isAuto ? 'ATTEMPT_AUTO_SUBMITTED' : 'ATTEMPT_SUBMITTED',
    newValue: {
      gradingStatus,
      isPublishedToCandidate: canPublishNow,
      rawScore,
      rawMaxScore,
    },
  });

  return getCandidateAttemptResult(attemptToken);
}

export async function getCandidateAttemptResult(attemptToken: string) {
  await ensureEvaluationsDatabaseInitialized();
  const dbp = getDbPool();
  const attRes = await dbp.query(
    `SELECT a.*, c.first_name, c.last_name, c.matricule, c.email, c.class_group
     FROM evaluation_attempts a
     JOIN evaluation_candidates c ON c.id = a.candidate_id
     WHERE a.attempt_token = $1 LIMIT 1`,
    [attemptToken]
  );
  if (attRes.rows.length === 0) {
    throw Object.assign(new Error('Copie introuvable.'), { status: 404 });
  }

  let att = attRes.rows[0];
  const nowMs = Date.now();
  if (att.status === 'in_progress' && nowMs >= new Date(att.expires_at).getTime()) {
    return submitCandidateAttempt(attemptToken, { autoSubmitted: true });
  }
  if (att.status === 'in_progress') {
    return {
      submitted: false,
      published: false,
      status: 'in_progress',
      message: 'Cette épreuve est toujours en cours de composition.',
    };
  }

  const evRes = await dbp.query(`SELECT * FROM evaluations WHERE id = $1 LIMIT 1`, [
    att.evaluation_id,
  ]);
  const evRow = evRes.rows[0];
  const ev = mapEvaluationRow(evRow);
  const snap = parseJsonSafe<any>(evRow.published_snapshot_json, null);

  let rRes = await dbp.query(
    `SELECT * FROM evaluation_results WHERE attempt_id = $1 LIMIT 1`,
    [att.id]
  );
  if (rRes.rows.length === 0) {
    return submitCandidateAttempt(attemptToken, { autoSubmitted: Boolean(att.auto_submitted) });
  }
  let resRow = rRes.rows[0];

  // Auto-release scheduled results once scheduled timestamp has passed AND grading is validated
  if (
    !resRow.is_published_to_candidate &&
    resRow.grading_status === 'validated' &&
    ev.resultsPublishMode === 'scheduled' &&
    ev.resultsPublishAt &&
    nowMs >= new Date(ev.resultsPublishAt).getTime()
  ) {
    const upd = await dbp.query(
      `UPDATE evaluation_results SET is_published_to_candidate = true, published_at = NOW(), updated_at = NOW() WHERE id = $1 RETURNING *`,
      [resRow.id]
    );
    resRow = upd.rows[0] || resRow;
  }

  const candidateInfo = {
    firstName: String(att.first_name || ''),
    lastName: String(att.last_name || ''),
    matricule: att.matricule ? String(att.matricule) : null,
    classGroup: att.class_group ? String(att.class_group) : null,
    attemptNumber: Number(att.attempt_number || 1),
    versionCode: String(att.version_code || 'V1'),
    submittedAt: att.submitted_at ? new Date(att.submitted_at).toISOString() : null,
    autoSubmitted: Boolean(att.auto_submitted),
  };

  // STRICT RULE: Never display provisional scores as final or leak answers before publication & validation
  if (resRow.grading_status !== 'validated' || !resRow.is_published_to_candidate) {
    return {
      submitted: true,
      published: false,
      gradingStatus: String(resRow.grading_status),
      evaluationTitle: ev.title,
      subject: ev.subject,
      candidate: candidateInfo,
      message:
        resRow.grading_status === 'pending_manual_grading'
          ? "Votre copie a bien été enregistrée. Elle contient des questions nécessitant une correction manuelle par l'enseignant : les résultats finaux seront publiés après validation."
          : "Votre copie a bien été enregistrée. Les résultats seront rendus disponibles selon la programmation de publication définie par l'enseignant.",
    };
  }

  const questions: EvaluationQuestionItem[] = Array.isArray(snap?.questions)
    ? snap.questions
    : await fetchEvaluationQuestionsWithChoices(ev.id);
  const ansRes = await dbp.query(`SELECT * FROM evaluation_answers WHERE attempt_id = $1`, [
    att.id,
  ]);
  const ansMap = new Map(ansRes.rows.map((r: any) => [String(r.question_id), r]));
  const showCorrect = ev.showCorrectAnswers;

  const questionBreakdown = questions.map((q) => {
    const a: any = ansMap.get(q.id);
    const awarded =
      a?.manual_points !== null && a?.manual_points !== undefined
        ? Number(a.manual_points)
        : a?.awarded_points !== null && a?.awarded_points !== undefined
        ? Number(a.awarded_points)
        : 0;
    return {
      questionId: q.id,
      prompt: q.prompt,
      questionType: q.questionType,
      points: q.points,
      awardedPoints: awarded,
      isCorrect: a?.is_correct ?? null,
      teacherComment: a?.teacher_comment || '',
      answerPayload: parseJsonSafe(a?.answer_payload_json, {}),
      explanation: showCorrect ? q.explanation : '',
      correctSummary: showCorrect ? buildQuestionCorrectSummary(q) : null,
    };
  });

  return {
    submitted: true,
    published: true,
    gradingStatus: 'validated',
    evaluationTitle: ev.title,
    subject: ev.subject,
    showCorrectAnswers: showCorrect,
    candidate: candidateInfo,
    result: {
      rawScore: Number(resRow.raw_score),
      rawMaxScore: Number(resRow.raw_max_score),
      scaledScore: Number(resRow.scaled_score),
      maxScore: Number(resRow.max_score),
      percentage: Number(resRow.percentage),
      mention: String(resRow.mention || ''),
      passed: Boolean(resRow.passed),
      teacherGlobalFeedback: String(resRow.teacher_global_feedback || ''),
      publishedAt: resRow.published_at ? new Date(resRow.published_at).toISOString() : null,
    },
    questionBreakdown,
  };
}

function buildQuestionCorrectSummary(q: EvaluationQuestionItem): string {
  if (q.questionType === 'qcu' || q.questionType === 'qcm' || q.questionType === 'true_false') {
    return (q.choices || [])
      .filter((c) => c.isCorrect)
      .map((c) => c.choiceText)
      .join(', ');
  }
  if (q.questionType === 'fill_blank') {
    return (q.structureJson?.blanks || [])
      .map((b, i) => `${b.label || `Trou ${i + 1}`}: ${(b.acceptedAnswers || [])[0] || ''}`)
      .join(' | ');
  }
  if (q.questionType === 'short_answer') {
    return (q.structureJson?.acceptedAnswers || []).join(' / ');
  }
  if (q.questionType === 'numeric') {
    const u = q.structureJson?.unitLabel ? ` ${q.structureJson.unitLabel}` : '';
    return `${q.structureJson?.expectedNumber ?? ''}${u} (±${q.structureJson?.tolerance ?? 0})`;
  }
  if (q.questionType === 'matching') {
    return (q.structureJson?.pairs || []).map((p) => `${p.left} → ${p.right}`).join(' ; ');
  }
  if (q.questionType === 'ordering') {
    return (q.structureJson?.orderedItems || []).map((it, i) => `${i + 1}. ${it.text}`).join(' → ');
  }
  if (
    q.questionType === 'geo_map' ||
    q.questionType === 'science_diagram' ||
    q.questionType === 'image_question'
  ) {
    if (q.structureJson?.responseSubMode === 'zone_labels') {
      return (q.structureJson?.zones || [])
        .map((z) => `${z.label}: ${z.expectedAnswer}`)
        .join(' ; ');
    }
    if (q.structureJson?.responseSubMode === 'short_answer') {
      return (q.structureJson?.acceptedAnswers || []).join(' / ');
    }
    return (q.choices || [])
      .filter((c) => c.isCorrect)
      .map((c) => c.choiceText)
      .join(', ');
  }
  if (q.questionType === 'table_question') {
    return (q.structureJson?.tableRows || [])
      .flat()
      .filter((c) => c.editable && c.expectedAnswer)
      .map((c) => `[${c.row + 1},${c.col + 1}]: ${c.expectedAnswer}`)
      .join(' ; ');
  }
  return q.structureJson?.rubricGuidelines || 'Correction manuelle';
}

// ============================================================================
// TEACHER GRADING, AUDIT LOGS, PUBLICATION & STATISTICS
// ============================================================================

async function recalculateAttemptResult(attemptId: string): Promise<void> {
  const dbp = getDbPool();
  const attRes = await dbp.query(`SELECT * FROM evaluation_attempts WHERE id = $1 LIMIT 1`, [
    attemptId,
  ]);
  if (attRes.rows.length === 0) return;
  const att = attRes.rows[0];

  const evRes = await dbp.query(`SELECT * FROM evaluations WHERE id = $1 LIMIT 1`, [
    att.evaluation_id,
  ]);
  if (evRes.rows.length === 0) return;
  const evRow = evRes.rows[0];
  const ev = mapEvaluationRow(evRow);
  const snap = parseJsonSafe<any>(evRow.published_snapshot_json, null);

  const ansRes = await dbp.query(`SELECT * FROM evaluation_answers WHERE attempt_id = $1`, [
    attemptId,
  ]);

  let rawScore = 0;
  let rawMaxScore = 0;
  let hasUngradedManual = false;

  for (const a of ansRes.rows) {
    const maxPts = Number(a.max_points || 1);
    rawMaxScore += maxPts;
    if (a.manual_points !== null && a.manual_points !== undefined) {
      rawScore += Number(a.manual_points);
    } else if (a.awarded_points !== null && a.awarded_points !== undefined) {
      rawScore += Number(a.awarded_points);
    } else {
      hasUngradedManual = true;
    }
  }

  const maxScore = Number(snap?.maxScore ?? ev.maxScore ?? 20);
  const passingScore = Number(snap?.passingScore ?? ev.passingScore ?? 10);
  const roundingRule = (snap?.roundingRule ?? ev.roundingRule ?? '0.25') as EvaluationRoundingRule;
  const mentionsConfig = normalizeMentionsConfig(snap?.mentionsConfig ?? ev.mentionsConfig);

  const scaled = computeScaledScoreMetrics({
    rawScore,
    rawMaxScore,
    maxScore,
    passingScore,
    roundingRule,
    mentionsConfig,
  });

  await dbp.query(
    `UPDATE evaluation_results SET
      raw_score = $1,
      raw_max_score = $2,
      scaled_score = $3,
      max_score = $4,
      percentage = $5,
      mention = $6,
      passed = $7,
      grading_status = $8,
      updated_at = NOW()
    WHERE attempt_id = $9`,
    [
      Math.round(rawScore * 100) / 100,
      Math.round(rawMaxScore * 100) / 100,
      scaled.scaledScore,
      maxScore,
      scaled.percentage,
      scaled.mention,
      scaled.passed,
      hasUngradedManual ? 'pending_manual_grading' : 'validated',
      attemptId,
    ]
  );
}

export async function listEvaluationCopiesForOwner(
  ownerId: number,
  evaluationId: string
): Promise<EvaluationCopyRow[]> {
  await ensureEvaluationsDatabaseInitialized();
  const dbp = getDbPool();
  const check = await dbp.query(
    `SELECT id FROM evaluations WHERE id = $1 AND owner_id = $2 LIMIT 1`,
    [evaluationId, ownerId]
  );
  if (check.rows.length === 0) throw new Error('Évaluation introuvable.');

  const res = await dbp.query(
    `SELECT
      a.id AS attempt_id, a.evaluation_id, a.candidate_id, a.attempt_number, a.version_code,
      a.status AS attempt_status, a.started_at, a.expires_at, a.submitted_at, a.auto_submitted,
      c.last_name, c.first_name, c.matricule, c.email, c.phone, c.class_group,
      c.whatsapp_opt_in, c.custom_fields_json,
      r.raw_score, r.raw_max_score, r.scaled_score, r.max_score, r.percentage,
      r.mention, r.passed, r.grading_status, r.teacher_global_feedback,
      r.is_published_to_candidate, r.validated_at, r.published_at
    FROM evaluation_attempts a
    JOIN evaluation_candidates c ON c.id = a.candidate_id
    LEFT JOIN evaluation_results r ON r.attempt_id = a.id
    WHERE a.evaluation_id = $1
    ORDER BY COALESCE(a.submitted_at, a.started_at) DESC`,
    [evaluationId]
  );

  return res.rows.map((r: any) => ({
    attemptId: String(r.attempt_id),
    evaluationId: String(r.evaluation_id),
    candidateId: String(r.candidate_id),
    lastName: String(r.last_name || ''),
    firstName: String(r.first_name || ''),
    matricule: r.matricule ? String(r.matricule) : null,
    email: r.email ? String(r.email) : null,
    phone: r.phone ? String(r.phone) : null,
    classGroup: r.class_group ? String(r.class_group) : null,
    whatsappOptIn: Boolean(r.whatsapp_opt_in),
    customFieldsJson: parseJsonSafe<Record<string, string>>(r.custom_fields_json, {}),
    attemptNumber: Number(r.attempt_number || 1),
    versionCode: String(r.version_code || 'V1'),
    attemptStatus: String(r.attempt_status || 'in_progress'),
    startedAt: new Date(r.started_at).toISOString(),
    expiresAt: new Date(r.expires_at).toISOString(),
    submittedAt: r.submitted_at ? new Date(r.submitted_at).toISOString() : null,
    autoSubmitted: Boolean(r.auto_submitted),
    rawScore: Number(r.raw_score ?? 0),
    rawMaxScore: Number(r.raw_max_score ?? 0),
    scaledScore: Number(r.scaled_score ?? 0),
    maxScore: Number(r.max_score ?? 20),
    percentage: Number(r.percentage ?? 0),
    mention: String(r.mention || ''),
    passed: Boolean(r.passed),
    gradingStatus: (r.grading_status || 'provisional') as any,
    teacherGlobalFeedback: String(r.teacher_global_feedback || ''),
    isPublishedToCandidate: Boolean(r.is_published_to_candidate),
    validatedAt: r.validated_at ? new Date(r.validated_at).toISOString() : null,
    publishedAt: r.published_at ? new Date(r.published_at).toISOString() : null,
  }));
}

export async function getEvaluationCopyDetailForOwner(
  ownerId: number,
  evaluationId: string,
  attemptId: string
): Promise<EvaluationCopyDetail | null> {
  const copies = await listEvaluationCopiesForOwner(ownerId, evaluationId);
  const copy = copies.find((c) => c.attemptId === attemptId);
  if (!copy) return null;

  const dbp = getDbPool();
  const evRes = await dbp.query(`SELECT published_snapshot_json FROM evaluations WHERE id = $1`, [
    evaluationId,
  ]);
  const snap = parseJsonSafe<any>(evRes.rows[0]?.published_snapshot_json, null);
  const questions: EvaluationQuestionItem[] = Array.isArray(snap?.questions)
    ? snap.questions
    : await fetchEvaluationQuestionsWithChoices(evaluationId);

  const ansRes = await dbp.query(`SELECT * FROM evaluation_answers WHERE attempt_id = $1`, [
    attemptId,
  ]);
  const logsRes = await dbp.query(
    `SELECT * FROM evaluation_audit_logs WHERE evaluation_id = $1 AND attempt_id = $2 ORDER BY created_at DESC LIMIT 100`,
    [evaluationId, attemptId]
  );

  return {
    copy,
    questions,
    answers: ansRes.rows.map((a: any) => ({
      questionId: String(a.question_id),
      answerPayload: parseJsonSafe<CandidateAnswerPayload>(a.answer_payload_json, {}),
      isAutoGraded: Boolean(a.is_auto_graded),
      isCorrect: a.is_correct === null ? null : Boolean(a.is_correct),
      awardedPoints:
        a.awarded_points === null || a.awarded_points === undefined
          ? null
          : Number(a.awarded_points),
      maxPoints: Number(a.max_points ?? 1),
      manualPoints:
        a.manual_points === null || a.manual_points === undefined
          ? null
          : Number(a.manual_points),
      teacherComment: String(a.teacher_comment || ''),
      gradedAt: a.graded_at ? new Date(a.graded_at).toISOString() : null,
    })),
    auditLogs: logsRes.rows.map((l: any) => ({
      id: Number(l.id),
      action: String(l.action),
      questionId: l.question_id ? String(l.question_id) : null,
      actorEmail: l.actor_email ? String(l.actor_email) : null,
      previousValueJson: parseJsonSafe(l.previous_value_json, null),
      newValueJson: parseJsonSafe(l.new_value_json, null),
      reason: String(l.reason || ''),
      createdAt: new Date(l.created_at).toISOString(),
    })),
  };
}

export async function gradeCopyQuestionManuallyForOwner(params: {
  ownerId: number;
  actorEmail: string;
  evaluationId: string;
  attemptId: string;
  questionId: string;
  manualPoints: number;
  teacherComment?: string;
  reason?: string;
}): Promise<EvaluationCopyDetail | null> {
  const detail = await getEvaluationCopyDetailForOwner(
    params.ownerId,
    params.evaluationId,
    params.attemptId
  );
  if (!detail) return null;

  const existingAns = detail.answers.find((a) => a.questionId === params.questionId);
  const question = detail.questions.find((q) => q.id === params.questionId);
  const maxPts = existingAns?.maxPoints ?? question?.points ?? 1;
  const clamped = Math.max(0, Math.min(maxPts, Number(params.manualPoints || 0)));

  const prevValue = {
    awardedPoints: existingAns?.awardedPoints ?? null,
    manualPoints: existingAns?.manualPoints ?? null,
    teacherComment: existingAns?.teacherComment ?? '',
  };

  await getDbPool().query(
    `INSERT INTO evaluation_answers (
      id, attempt_id, question_id, answer_payload_json,
      is_auto_graded, is_correct, awarded_points, max_points,
      manual_points, teacher_comment, graded_by_user_id, graded_at, saved_at
    ) VALUES ($1, $2, $3, '{}'::jsonb, false, $4, $5, $6, $5, $7, $8, NOW(), NOW())
    ON CONFLICT (attempt_id, question_id) DO UPDATE SET
      manual_points = EXCLUDED.manual_points,
      awarded_points = EXCLUDED.awarded_points,
      is_correct = EXCLUDED.is_correct,
      teacher_comment = EXCLUDED.teacher_comment,
      graded_by_user_id = EXCLUDED.graded_by_user_id,
      graded_at = NOW()`,
    [
      makeId('ans'),
      params.attemptId,
      params.questionId,
      clamped >= maxPts * 0.5,
      clamped,
      maxPts,
      String(params.teacherComment || ''),
      params.ownerId,
    ]
  );

  await appendAuditLog({
    evaluationId: params.evaluationId,
    attemptId: params.attemptId,
    questionId: params.questionId,
    actorUserId: params.ownerId,
    actorEmail: params.actorEmail,
    action: 'SCORE_UPDATED',
    previousValue: prevValue,
    newValue: { manualPoints: clamped, teacherComment: params.teacherComment || '' },
    reason: params.reason || 'Correction manuelle / ajustement barème enseignant',
  });

  await recalculateAttemptResult(params.attemptId);
  return getEvaluationCopyDetailForOwner(params.ownerId, params.evaluationId, params.attemptId);
}

export async function validateAndPublishCopyForOwner(params: {
  ownerId: number;
  actorEmail: string;
  evaluationId: string;
  attemptId: string;
  teacherGlobalFeedback?: string;
  publishToCandidate?: boolean;
}) {
  const detail = await getEvaluationCopyDetailForOwner(
    params.ownerId,
    params.evaluationId,
    params.attemptId
  );
  if (!detail) return null;

  // Ensure any remaining ungraded manual question defaults safely only if explicitly validated
  await recalculateAttemptResult(params.attemptId);
  const pub = params.publishToCandidate !== false;

  await getDbPool().query(
    `UPDATE evaluation_results SET
      grading_status = 'validated',
      teacher_global_feedback = COALESCE($1, teacher_global_feedback),
      is_published_to_candidate = $2,
      validated_by_user_id = $3,
      validated_at = NOW(),
      published_at = CASE WHEN $2 THEN COALESCE(published_at, NOW()) ELSE published_at END,
      updated_at = NOW()
    WHERE evaluation_id = $4 AND attempt_id = $5`,
    [
      params.teacherGlobalFeedback !== undefined ? params.teacherGlobalFeedback : null,
      pub,
      params.ownerId,
      params.evaluationId,
      params.attemptId,
    ]
  );

  await appendAuditLog({
    evaluationId: params.evaluationId,
    attemptId: params.attemptId,
    actorUserId: params.ownerId,
    actorEmail: params.actorEmail,
    action: pub ? 'COPY_VALIDATED_AND_PUBLISHED' : 'COPY_VALIDATED',
    newValue: { publishedToCandidate: pub },
  });

  return getEvaluationCopyDetailForOwner(params.ownerId, params.evaluationId, params.attemptId);
}

export async function publishAllValidatedResultsForOwner(
  ownerId: number,
  actorEmail: string,
  evaluationId: string
): Promise<{ publishedCount: number }> {
  await ensureEvaluationsDatabaseInitialized();
  const dbp = getDbPool();
  const check = await dbp.query(
    `SELECT id FROM evaluations WHERE id = $1 AND owner_id = $2 LIMIT 1`,
    [evaluationId, ownerId]
  );
  if (check.rows.length === 0) throw new Error('Évaluation introuvable.');

  const res = await dbp.query(
    `UPDATE evaluation_results SET
      is_published_to_candidate = true,
      published_at = COALESCE(published_at, NOW()),
      updated_at = NOW()
    WHERE evaluation_id = $1 AND grading_status = 'validated' AND is_published_to_candidate = false`,
    [evaluationId]
  );

  await dbp.query(
    `UPDATE evaluations SET results_published = true, updated_at = NOW() WHERE id = $1`,
    [evaluationId]
  );

  await appendAuditLog({
    evaluationId,
    actorUserId: ownerId,
    actorEmail,
    action: 'ALL_VALIDATED_RESULTS_PUBLISHED',
    newValue: { publishedCount: res.rowCount || 0 },
  });

  return { publishedCount: res.rowCount || 0 };
}

export async function computeEvaluationStatisticsForOwner(
  ownerId: number,
  evaluationId: string
): Promise<EvaluationStatistics> {
  const detail = await getEvaluationDetailForOwner(ownerId, evaluationId);
  if (!detail) throw new Error('Évaluation introuvable.');
  const copies = await listEvaluationCopiesForOwner(ownerId, evaluationId);
  const submittedCopies = copies.filter(
    (c) => c.attemptStatus === 'submitted' || c.attemptStatus === 'auto_submitted'
  );

  const totalSubmitted = submittedCopies.length;
  const validatedCount = submittedCopies.filter((c) => c.gradingStatus === 'validated').length;
  const pendingManualCount = submittedCopies.filter(
    (c) => c.gradingStatus === 'pending_manual_grading'
  ).length;

  const scores = submittedCopies.map((c) => Number(c.scaledScore || 0)).sort((a, b) => a - b);
  const maxScore = detail.evaluation.maxScore || 20;

  const averageScore =
    totalSubmitted > 0
      ? Math.round((scores.reduce((s, x) => s + x, 0) / totalSubmitted) * 100) / 100
      : 0;
  const medianScore =
    totalSubmitted === 0
      ? 0
      : totalSubmitted % 2 === 1
      ? scores[(totalSubmitted - 1) / 2]
      : Math.round(((scores[totalSubmitted / 2 - 1] + scores[totalSubmitted / 2]) / 2) * 100) / 100;
  const passRate =
    totalSubmitted > 0
      ? Math.round(
          (submittedCopies.filter((c) => c.passed).length / totalSubmitted) * 1000
        ) / 10
      : 0;
  const highestScore = totalSubmitted > 0 ? scores[scores.length - 1] : 0;
  const lowestScore = totalSubmitted > 0 ? scores[0] : 0;

  // 5 distribution buckets proportional to maxScore
  const step = maxScore / 5;
  const scoreDistribution = Array.from({ length: 5 }, (_, idx) => {
    const low = Math.round(idx * step * 10) / 10;
    const high = Math.round((idx + 1) * step * 10) / 10;
    const isLast = idx === 4;
    const count = submittedCopies.filter(
      (c) => c.scaledScore >= low && (isLast ? c.scaledScore <= high + 0.01 : c.scaledScore < high)
    ).length;
    return {
      bucketLabel: `${low} - ${high}`,
      count,
      percentage: totalSubmitted > 0 ? Math.round((count / totalSubmitted) * 1000) / 10 : 0,
    };
  });

  // Mention breakdown
  const mentionCounts = new Map<string, number>();
  for (const c of submittedCopies) {
    const m = c.mention || 'Non classé';
    mentionCounts.set(m, (mentionCounts.get(m) || 0) + 1);
  }
  const mentionBreakdown = Array.from(mentionCounts.entries()).map(([mention, count]) => ({
    mention,
    count,
    percentage: totalSubmitted > 0 ? Math.round((count / totalSubmitted) * 1000) / 10 : 0,
  }));

  // Per-question and chapter metrics from evaluation_answers
  const dbp = getDbPool();
  const ansRes = await dbp.query(
    `SELECT ea.question_id, ea.awarded_points, ea.manual_points, ea.max_points, ea.is_correct
     FROM evaluation_answers ea
     JOIN evaluation_attempts at ON at.id = ea.attempt_id
     WHERE at.evaluation_id = $1 AND at.status IN ('submitted', 'auto_submitted')`,
    [evaluationId]
  );

  const answersByQ = new Map<string, any[]>();
  for (const r of ansRes.rows) {
    const qId = String(r.question_id);
    if (!answersByQ.has(qId)) answersByQ.set(qId, []);
    answersByQ.get(qId)!.push(r);
  }

  const questionStats = detail.questions.map((q) => {
    const rows = answersByQ.get(q.id) || [];
    const answeredCount = rows.length;
    const totalMax = rows.reduce((s, r) => s + Number(r.max_points || q.points || 1), 0);
    const totalAwarded = rows.reduce((s, r) => {
      const pts =
        r.manual_points !== null && r.manual_points !== undefined
          ? Number(r.manual_points)
          : Number(r.awarded_points || 0);
      return s + pts;
    }, 0);
    const correctRate = totalMax > 0 ? Math.round((totalAwarded / totalMax) * 1000) / 10 : 0;
    const averagePoints =
      answeredCount > 0 ? Math.round((totalAwarded / answeredCount) * 100) / 100 : 0;

    return {
      questionId: q.id,
      position: q.position,
      prompt: q.prompt,
      questionType: q.questionType,
      chapter: q.chapter || 'Général',
      maxPoints: q.points,
      answeredCount,
      correctRate,
      averagePoints,
    };
  });

  const hardestQuestions = [...questionStats]
    .filter((q) => q.answeredCount > 0)
    .sort((a, b) => a.correctRate - b.correctRate)
    .slice(0, 5)
    .map((q) => ({
      questionId: q.questionId,
      prompt: q.prompt,
      correctRate: q.correctRate,
      chapter: q.chapter,
    }));

  // Chapter breakdown
  const chapMap = new Map<string, { qCount: number; rates: number[] }>();
  for (const qs of questionStats) {
    if (!chapMap.has(qs.chapter)) chapMap.set(qs.chapter, { qCount: 0, rates: [] });
    const entry = chapMap.get(qs.chapter)!;
    entry.qCount++;
    if (qs.answeredCount > 0) entry.rates.push(qs.correctRate);
  }
  const weakestChapters = Array.from(chapMap.entries())
    .map(([chapter, data]) => ({
      chapter,
      questionCount: data.qCount,
      averageSuccessRate:
        data.rates.length > 0
          ? Math.round((data.rates.reduce((a, b) => a + b, 0) / data.rates.length) * 10) / 10
          : 0,
    }))
    .sort((a, b) => a.averageSuccessRate - b.averageSuccessRate);

  // Performance by class/group
  const classMap = new Map<string, EvaluationCopyRow[]>();
  for (const c of submittedCopies) {
    const cg = c.classGroup || 'Non précisée';
    if (!classMap.has(cg)) classMap.set(cg, []);
    classMap.get(cg)!.push(c);
  }
  const performanceByClass = Array.from(classMap.entries()).map(([classGroup, list]) => ({
    classGroup,
    candidateCount: list.length,
    averageScore:
      Math.round((list.reduce((s, c) => s + c.scaledScore, 0) / list.length) * 100) / 100,
    passRate: Math.round((list.filter((c) => c.passed).length / list.length) * 1000) / 10,
  }));

  return {
    totalSubmitted,
    validatedCount,
    pendingManualCount,
    averageScore,
    medianScore,
    passRate,
    highestScore,
    lowestScore,
    scoreDistribution,
    mentionBreakdown,
    questionStats,
    hardestQuestions,
    weakestChapters,
    performanceByClass,
  };
}

// ============================================================================
// EXPORTS (PDF, ZIP, CSV, EXCEL) & HONEST NOTIFICATIONS
// ============================================================================

export async function exportEvaluationExcelBuffer(
  ownerId: number,
  evaluationId: string
): Promise<{ buffer: Buffer; filename: string }> {
  const detail = await getEvaluationDetailForOwner(ownerId, evaluationId);
  if (!detail) throw new Error('Évaluation introuvable.');
  const copies = await listEvaluationCopiesForOwner(ownerId, evaluationId);

  const rows = copies.map((c, idx) => ({
    '#': idx + 1,
    Nom: c.lastName,
    Prénom: c.firstName,
    Matricule: c.matricule || '',
    Classe: c.classGroup || '',
    Email: c.email || '',
    Téléphone: c.phone || '',
    Version: c.versionCode,
    Tentative: c.attemptNumber,
    Statut_Copie: c.attemptStatus,
    Statut_Correction: c.gradingStatus,
    Points_Bruts: c.rawScore,
    Points_Max_Bruts: c.rawMaxScore,
    Note_Finale: c.scaledScore,
    Barème: c.maxScore,
    Pourcentage: `${c.percentage}%`,
    Mention: c.mention,
    Réussite: c.passed ? 'Admis' : 'Ajourné',
    Publiée: c.isPublishedToCandidate ? 'Oui' : 'Non',
    Soumise_le: c.submittedAt || '',
  }));

  const exportRows = rows.length > 0 ? rows : [{ Message: 'Aucune copie soumise' }];
  const { headers, rows: matrixRows } = rowsFromObjects(exportRows);
  const rawBuf = await buildXlsxBuffer([
    {
      name: 'Résultats',
      rows: [headers, ...matrixRows],
      autoColumnWidth: true,
    },
  ]);
  const buf = Buffer.from(rawBuf);
  const slug = detail.evaluation.title.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 40) || 'evaluation';
  return { buffer: buf, filename: `resultats-${slug}.xlsx` };
}

export async function exportEvaluationCsvContent(
  ownerId: number,
  evaluationId: string
): Promise<{ csv: string; filename: string }> {
  const detail = await getEvaluationDetailForOwner(ownerId, evaluationId);
  if (!detail) throw new Error('Évaluation introuvable.');
  const copies = await listEvaluationCopiesForOwner(ownerId, evaluationId);

  const headers = [
    'Nom',
    'Prénom',
    'Matricule',
    'Classe',
    'Email',
    'Téléphone',
    'Version',
    'Statut',
    'Points Bruts',
    'Note',
    'Barème',
    'Pourcentage',
    'Mention',
    'Décision',
    'Soumise le',
  ];
  const esc = (v: any) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = [
    headers.map(esc).join(';'),
    ...copies.map((c) =>
      [
        c.lastName,
        c.firstName,
        c.matricule || '',
        c.classGroup || '',
        c.email || '',
        c.phone || '',
        c.versionCode,
        c.gradingStatus,
        `${c.rawScore}/${c.rawMaxScore}`,
        c.scaledScore,
        c.maxScore,
        `${c.percentage}%`,
        c.mention,
        c.passed ? 'Admis' : 'Non admis',
        c.submittedAt || '',
      ]
        .map(esc)
        .join(';')
    ),
  ];

  const slug = detail.evaluation.title.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 40) || 'evaluation';
  return { csv: `\uFEFF${lines.join('\n')}`, filename: `resultats-${slug}.csv` };
}

export async function buildCandidateCopyPdfBuffer(params: {
  evaluationTitle: string;
  subject: string;
  copyDetail: EvaluationCopyDetail;
}): Promise<Buffer> {
  return generateCandidateCopyPdfBuffer(params);
}

export async function exportEvaluationZipCopiesBuffer(
  ownerId: number,
  evaluationId: string
): Promise<{ buffer: Buffer; filename: string }> {
  const detail = await getEvaluationDetailForOwner(ownerId, evaluationId);
  if (!detail) throw new Error('Évaluation introuvable.');
  const copies = await listEvaluationCopiesForOwner(ownerId, evaluationId);

  const zip = new JSZip();
  for (const copy of copies) {
    const copyDetail = await getEvaluationCopyDetailForOwner(ownerId, evaluationId, copy.attemptId);
    if (!copyDetail) continue;
    const pdfBuf = await buildCandidateCopyPdfBuffer({
      evaluationTitle: detail.evaluation.title,
      subject: detail.evaluation.subject,
      copyDetail,
    });
    const safeName = `${copy.lastName}_${copy.firstName}_${copy.attemptId.slice(-6)}`
      .replace(/[^a-zA-Z0-9_-]+/g, '_');
    zip.file(`${safeName}.pdf`, pdfBuf);
  }

  const zipBuf = await zip.generateAsync({ type: 'nodebuffer' });
  const slug = detail.evaluation.title.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 40) || 'copies';
  return { buffer: zipBuf, filename: `copies-${slug}.zip` };
}

export async function listEvaluationNotificationsForOwner(
  ownerId: number,
  evaluationId: string
): Promise<{
  availability: ReturnType<typeof getNotificationChannelsAvailability>;
  notifications: EvaluationNotificationItem[];
}> {
  await ensureEvaluationsDatabaseInitialized();
  const dbp = getDbPool();
  const check = await dbp.query(
    `SELECT id FROM evaluations WHERE id = $1 AND owner_id = $2 LIMIT 1`,
    [evaluationId, ownerId]
  );
  if (check.rows.length === 0) throw new Error('Évaluation introuvable.');

  const res = await dbp.query(
    `SELECT * FROM evaluation_notifications WHERE evaluation_id = $1 ORDER BY created_at DESC LIMIT 200`,
    [evaluationId]
  );

  return {
    availability: getNotificationChannelsAvailability(),
    notifications: res.rows.map((r: any) => ({
      id: String(r.id),
      evaluationId: String(r.evaluation_id),
      candidateId: r.candidate_id ? String(r.candidate_id) : null,
      attemptId: r.attempt_id ? String(r.attempt_id) : null,
      channel: r.channel === 'whatsapp' ? 'whatsapp' : 'email',
      recipient: String(r.recipient || ''),
      subject: String(r.subject || ''),
      messageBody: String(r.message_body || ''),
      status: r.status as any,
      providerName: String(r.provider_name || ''),
      providerMessageId: r.provider_message_id ? String(r.provider_message_id) : null,
      errorMessage: r.error_message ? String(r.error_message) : null,
      sentAt: r.sent_at ? new Date(r.sent_at).toISOString() : null,
      createdAt: new Date(r.created_at).toISOString(),
    })),
  };
}

export async function sendEvaluationNotificationsForOwner(params: {
  ownerId: number;
  evaluationId: string;
  attemptIds?: string[];
  channels: Array<'email' | 'whatsapp'>;
  baseAppUrl: string;
}): Promise<{
  availability: ReturnType<typeof getNotificationChannelsAvailability>;
  dispatchedCount: number;
  results: EvaluationNotificationItem[];
}> {
  const detail = await getEvaluationDetailForOwner(params.ownerId, params.evaluationId);
  if (!detail) throw new Error('Évaluation introuvable.');

  const copies = await listEvaluationCopiesForOwner(params.ownerId, params.evaluationId);
  const targets =
    Array.isArray(params.attemptIds) && params.attemptIds.length > 0
      ? copies.filter((c) => params.attemptIds!.includes(c.attemptId))
      : copies.filter((c) => c.gradingStatus === 'validated' && c.isPublishedToCandidate);

  const dbp = getDbPool();
  const createdRecords: EvaluationNotificationItem[] = [];

  for (const c of targets) {
    if (c.gradingStatus !== 'validated' || !c.isPublishedToCandidate) continue;

    const attTokenRes = await dbp.query(
      `SELECT attempt_token FROM evaluation_attempts WHERE id = $1 LIMIT 1`,
      [c.attemptId]
    );
    const attemptToken = attTokenRes.rows[0]?.attempt_token || '';
    const resultLink = `${params.baseAppUrl}/eval/${detail.evaluation.publicToken}?result=${encodeURIComponent(attemptToken)}`;
    const subject = `Résultat disponible — ${detail.evaluation.title}`;
    const bodyText = `Bonjour ${c.firstName} ${c.lastName},\nVotre copie pour « ${detail.evaluation.title} » a été corrigée.\nNote finale : ${c.scaledScore}/${c.maxScore} (${c.mention}).`;

    for (const channel of params.channels) {
      let sendRes;
      let recipient = '';
      if (channel === 'email') {
        recipient = c.email || 'Email non renseigné';
        sendRes = await dispatchEvaluationEmailNotification({
          toEmail: c.email || '',
          subject,
          messageBody: bodyText,
          resultLink,
        });
      } else {
        recipient = c.phone || 'Téléphone non renseigné';
        sendRes = await dispatchEvaluationWhatsAppNotification({
          toPhone: c.phone || '',
          hasOptIn: c.whatsappOptIn,
          messageBody: `${bodyText}\nLien : ${resultLink}`,
        });
      }

      const notifId = makeId('notif');
      await dbp.query(
        `INSERT INTO evaluation_notifications (
          id, evaluation_id, candidate_id, attempt_id, channel, recipient, subject, message_body,
          status, provider_name, provider_message_id, error_message, sent_at, created_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, NOW())`,
        [
          notifId,
          params.evaluationId,
          c.candidateId,
          c.attemptId,
          channel,
          recipient,
          subject,
          bodyText,
          sendRes.status,
          sendRes.providerName,
          sendRes.providerMessageId,
          sendRes.errorMessage,
          sendRes.status === 'sent' ? new Date() : null,
        ]
      );

      createdRecords.push({
        id: notifId,
        evaluationId: params.evaluationId,
        candidateId: c.candidateId,
        attemptId: c.attemptId,
        channel,
        recipient,
        subject,
        messageBody: bodyText,
        status: sendRes.status,
        providerName: sendRes.providerName,
        providerMessageId: sendRes.providerMessageId,
        errorMessage: sendRes.errorMessage,
        sentAt: sendRes.status === 'sent' ? new Date().toISOString() : null,
        createdAt: new Date().toISOString(),
      });
    }
  }

  return {
    availability: getNotificationChannelsAvailability(),
    dispatchedCount: createdRecords.length,
    results: createdRecords,
  };
}
