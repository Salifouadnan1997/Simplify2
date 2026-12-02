/**
 * Simplify Évaluation — Smart Exam Sheet Library & Template Generation Service
 *
 * Strictly reuses Simplify Learn's document sources (`src/db/quizzes.ts`) and
 * deterministic fact/section extraction engine (`src/utils/quizGeneratorEngine.ts`)
 * without creating any parallel document engine or inventing facts outside the source text.
 */

import crypto from 'crypto';
import { pool } from '../../../src/db/index.ts';
import {
  createOrReuseSourceFromSimplifyDocument,
  getSourceDocumentForOwner,
  saveOrGetSourceDocumentForOwner,
} from '../../../src/db/quizzes.ts';
import {
  computeJaccardSimilarity,
  ensureSentenceMasksAnswers,
  extractBestKeywordFromSentence,
  extractFactsFromSections,
  generateQuizFromText,
  maskTermInSentence,
  normalizeToken,
  parseDocumentIntoSections,
  type ExtractedFact,
  type ParsedSection,
} from '../../../src/utils/quizGeneratorEngine.ts';
import { PREDEFINED_EXAM_TEMPLATES } from '../../../src/modules/simplify-evaluation/utils/evaluationConstants.ts';
import type {
  AnalyzedDocumentSection,
  ChapterQuestionQuota,
  DifficultyDistributionMode,
  DocumentAnalysisReport,
  EvaluationChoiceItem,
  EvaluationDifficulty,
  EvaluationQuestionItem,
  EvaluationQuestionType,
  EvaluationSummary,
  ExamSheetCategory,
  ExamSheetTemplate,
  ExamTemplateSection,
  ExamTemplateSnapshot,
  PrintableExamStyle,
  PrintableHeaderConfig,
  QuestionStructureData,
  TemplateEducationLevel,
  TemplateGenerationQualityReport,
  TemplatePedagogicalLevel,
} from '../../../src/modules/simplify-evaluation/types/evaluationTypes.ts';
import {
  createEvaluationForOwner,
  ensureEvaluationsDatabaseInitialized,
} from './evaluationStore.ts';

function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${crypto.randomBytes(5).toString('hex')}`;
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

export class TemplateHttpError extends Error {
  status: number;
  code: string;
  constructor(message: string, status = 400, code = 'TEMPLATE_ERROR') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function normalizeTemplateSection(
  raw: Partial<ExamTemplateSection>,
  idx: number
): ExamTemplateSection {
  const questionCount = Math.max(1, Math.min(40, Number(raw.questionCount ?? 4)));
  const pointsPerQuestion = Math.max(0.25, Number(raw.pointsPerQuestion ?? 1));
  const rawTotal = raw.totalSectionPoints ?? raw.totalPoints;
  const totalSectionPoints =
    rawTotal !== undefined
      ? Math.max(0.25, Number(rawTotal))
      : Math.round(questionCount * pointsPerQuestion * 100) / 100;

  return {
    id: makeId('tsec'),
    position: idx,
    title: String(raw.title || `Partie ${idx + 1}`).trim(),
    instructions: String(raw.instructions || 'Répondez aux questions suivantes.').trim(),
    questionType: (raw.questionType || 'qcu') as EvaluationQuestionType,
    subVariant: raw.subVariant || 'standard',
    questionCount,
    pointsPerQuestion: Math.round((totalSectionPoints / questionCount) * 100) / 100,
    totalPoints: totalSectionPoints,
    totalSectionPoints,
    difficulty: (raw.difficulty || 'medium') as EvaluationDifficulty,
    wordBankEnabled: Boolean(raw.wordBankEnabled),
    targetChapterHint: raw.targetChapterHint ? String(raw.targetChapterHint).trim() : undefined,
  };
}

function enrichSystemTemplate(tpl: ExamSheetTemplate, favoriteIds: Set<string>): ExamSheetTemplate {
  const sections = tpl.sections.map((s, idx) => normalizeTemplateSection(s, idx));
  const totalQ = sections.reduce((sum, s) => sum + s.questionCount, 0) || tpl.defaultQuestionCount;
  const code =
    tpl.code ||
    tpl.id
      .replace(/^tpl_sys_/, 'MOD-')
      .slice(0, 12)
      .toUpperCase();
  const shortDesc = tpl.shortDescription || tpl.description || '';
  const pedObj = tpl.pedagogicalObjective || tpl.objective || '';
  const recSubj =
    tpl.recommendedSubjects && tpl.recommendedSubjects.length > 0
      ? tpl.recommendedSubjects
      : [tpl.recommendedSubject || 'Toutes matières'];
  const eduLvls =
    tpl.educationLevels && tpl.educationLevels.length > 0
      ? tpl.educationLevels
      : [tpl.educationLevel || 'all'];
  const defPedLvl = tpl.defaultPedagogicalLevel || tpl.defaultDifficulty || 'intermediate';
  const defDiffDist = tpl.defaultDifficultyDistribution || tpl.difficultyDistribution || 'balanced';

  return {
    ...tpl,
    isFavorite: favoriteIds.has(tpl.id),
    code,
    shortDescription: shortDesc,
    description: shortDesc,
    pedagogicalObjective: pedObj,
    objective: pedObj,
    recommendedSubjects: recSubj,
    recommendedSubject: recSubj.join(', '),
    educationLevels: eduLvls,
    educationLevel: eduLvls[0] || 'all',
    defaultPedagogicalLevel: defPedLvl,
    defaultDifficulty: defPedLvl,
    defaultDifficultyDistribution: defDiffDist,
    difficultyDistribution: defDiffDist,
    totalQuestions: totalQ,
    defaultQuestionCount: totalQ,
    sections,
  };
}

function mapCustomTemplateRow(
  row: any,
  favoriteIds: Set<string>,
  sectionsOverride?: ExamTemplateSection[]
): ExamSheetTemplate {
  const rawSections =
    sectionsOverride && sectionsOverride.length > 0
      ? sectionsOverride
      : parseJsonSafe<ExamTemplateSection[]>(row.sections_json, []);
  const sections = rawSections.map((s, idx) => normalizeTemplateSection(s, idx));
  const totalQuestions =
    sections.reduce((sum, s) => sum + s.questionCount, 0) || Number(row.total_questions || 10);
  const id = String(row.id);
  const shortDescription = String(row.short_description || '');
  const pedagogicalObjective = String(row.pedagogical_objective || '');
  const recommendedSubjects = parseJsonSafe<string[]>(row.recommended_subjects_json, [
    'Toutes matières',
  ]);
  const rawEduLevels = parseJsonSafe<string[]>(row.education_levels_json, ['all']);
  const educationLevels = rawEduLevels.map((l) =>
    l === 'all_levels' ? 'all' : (l as TemplateEducationLevel)
  );
  const defaultPedagogicalLevel = (row.default_pedagogical_level ||
    'intermediate') as TemplatePedagogicalLevel;
  const defaultDifficultyDistribution = (row.default_difficulty_distribution ||
    'balanced') as DifficultyDistributionMode;
  const rawCat = String(row.category || 'category_e_complete_exams');
  const category = (
    rawCat === 'category_e_complete' ? 'category_e_complete_exams' : rawCat
  ) as ExamSheetCategory;

  return {
    id,
    ownerId: row.owner_id !== null && row.owner_id !== undefined ? Number(row.owner_id) : null,
    isSystem: Boolean(row.is_system),
    isFavorite: favoriteIds.has(id),
    category,
    code: String(row.code || 'CUSTOM'),
    name: String(row.name || 'Fiche personnalisée'),
    description: shortDescription,
    shortDescription,
    objective: pedagogicalObjective,
    pedagogicalObjective,
    recommendedSubject: recommendedSubjects.join(', '),
    recommendedSubjects,
    educationLevel: educationLevels[0] || 'all',
    educationLevels,
    defaultQuestionCount: totalQuestions,
    totalQuestions,
    defaultDurationMinutes: Math.max(5, Number(row.default_duration_minutes || 60)),
    defaultMaxScore: Math.max(1, Number(row.default_max_score || 20)),
    defaultDifficulty: defaultPedagogicalLevel,
    defaultPedagogicalLevel,
    difficultyDistribution: defaultDifficultyDistribution,
    defaultDifficultyDistribution,
    generalInstructions: String(
      row.general_instructions ||
        'Lisez attentivement chaque question avant de répondre.'
    ),
    printStyle: (row.print_style || 'classic_framed') as PrintableExamStyle,
    headerConfig: parseJsonSafe<PrintableHeaderConfig>(row.header_config_json, {
      institutionName: '',
      institutionLogoUrl: null,
      academicYear: '2025-2026',
      showCandidateBox: true,
      showScoreBox: true,
      showGeneralInstructions: true,
    }),
    sections,
    createdAt: row.created_at ? new Date(row.created_at).toISOString() : new Date().toISOString(),
    updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : new Date().toISOString(),
  };
}

async function getFavoriteTemplateIdsForOwner(ownerId: number): Promise<Set<string>> {
  await ensureEvaluationsDatabaseInitialized();
  const res = await pool.query(
    `SELECT template_id FROM evaluation_template_favorites WHERE owner_id = $1`,
    [ownerId]
  );
  return new Set(res.rows.map((r: any) => String(r.template_id)));
}

// ============================================================================
// 1. TEMPLATE LIBRARY & CUSTOM TEMPLATES CRUD
// ============================================================================

export async function listTemplatesForTeacher(
  ownerId: number,
  filters?: {
    category?: string;
    educationLevel?: string;
    search?: string;
    onlyFavorites?: boolean;
    onlyCustom?: boolean;
    sortBy?: 'category' | 'alphabetical' | 'date';
  }
): Promise<ExamSheetTemplate[]> {
  await ensureEvaluationsDatabaseInitialized();
  const favoriteIds = await getFavoriteTemplateIdsForOwner(ownerId);

  const customRes = await pool.query(
    `SELECT * FROM evaluation_templates
     WHERE owner_id = $1 AND is_system = FALSE
     ORDER BY updated_at DESC`,
    [ownerId]
  );

  const customTemplates = customRes.rows.map((r: any) => mapCustomTemplateRow(r, favoriteIds));

  const systemTemplates: ExamSheetTemplate[] = PREDEFINED_EXAM_TEMPLATES.map((tpl) =>
    enrichSystemTemplate(tpl, favoriteIds)
  );

  let combined = filters?.onlyCustom
    ? customTemplates
    : [...systemTemplates, ...customTemplates];

  if (filters?.onlyFavorites) {
    combined = combined.filter((t) => Boolean(t.isFavorite));
  }

  if (filters?.category && filters.category !== 'all') {
    combined = combined.filter((t) => t.category === filters.category);
  }

  if (filters?.educationLevel && filters.educationLevel !== 'all') {
    combined = combined.filter(
      (t) =>
        (t.educationLevels || [t.educationLevel || 'all']).includes('all') ||
        (t.educationLevels || [t.educationLevel || 'all']).includes(
          filters.educationLevel as TemplateEducationLevel
        )
    );
  }

  if (filters?.search && filters.search.trim()) {
    const q = filters.search.trim().toLowerCase();
    combined = combined.filter(
      (t) =>
        t.name.toLowerCase().includes(q) ||
        (t.shortDescription || t.description || '').toLowerCase().includes(q) ||
        (t.pedagogicalObjective || t.objective || '').toLowerCase().includes(q) ||
        (t.code || '').toLowerCase().includes(q) ||
        (t.recommendedSubjects || [t.recommendedSubject || '']).some((s) =>
          s.toLowerCase().includes(q)
        )
    );
  }

  if (filters?.sortBy === 'alphabetical') {
    combined.sort((a, b) => a.name.localeCompare(b.name, 'fr'));
  } else if (filters?.sortBy === 'date') {
    combined.sort(
      (a, b) =>
        new Date(b.updatedAt || 0).getTime() - new Date(a.updatedAt || 0).getTime()
    );
  }

  return combined;
}

export async function getTemplateForTeacher(
  ownerId: number,
  templateId: string
): Promise<ExamSheetTemplate | null> {
  await ensureEvaluationsDatabaseInitialized();
  const favoriteIds = await getFavoriteTemplateIdsForOwner(ownerId);

  const sysMatch = PREDEFINED_EXAM_TEMPLATES.find((t) => t.id === templateId);
  if (sysMatch) {
    return enrichSystemTemplate(sysMatch, favoriteIds);
  }

  const res = await pool.query(
    `SELECT * FROM evaluation_templates WHERE id = $1 AND owner_id = $2 LIMIT 1`,
    [templateId, ownerId]
  );
  if (res.rows.length === 0) return null;
  return mapCustomTemplateRow(res.rows[0], favoriteIds);
}

export async function createOrUpdateCustomTemplateForOwner(
  ownerId: number,
  input: Partial<ExamSheetTemplate> & { id?: string }
): Promise<ExamSheetTemplate> {
  await ensureEvaluationsDatabaseInitialized();

  const rawId = input.id ? String(input.id).trim() : '';
  if (rawId && (rawId.startsWith('tpl_sys_') || PREDEFINED_EXAM_TEMPLATES.some((t) => t.id === rawId))) {
    throw new TemplateHttpError(
      'Les fiches prédéfinies du système sont en lecture seule. Dupliquez la fiche pour créer votre propre modèle.',
      403,
      'SYSTEM_TEMPLATE_READONLY'
    );
  }

  const name = String(input.name || '').trim();
  if (!name) {
    throw new TemplateHttpError('Veuillez saisir un nom pour votre fiche personnalisée.', 400);
  }

  const rawSections = Array.isArray(input.sections) ? input.sections : [];
  if (rawSections.length === 0) {
    throw new TemplateHttpError('Votre fiche doit comporter au moins une section de questions.', 400);
  }

  const sections = rawSections.map((s, idx) => normalizeTemplateSection(s, idx));
  const totalQuestions = sections.reduce((sum, s) => sum + s.questionCount, 0);
  const totalSectionPoints = sections.reduce(
    (sum, s) => sum + (s.totalSectionPoints ?? s.totalPoints),
    0
  );
  const defaultMaxScore = Math.max(
    1,
    Number(input.defaultMaxScore ?? (totalSectionPoints > 0 ? totalSectionPoints : 20))
  );

  let targetId = rawId;
  let isUpdate = false;

  if (targetId) {
    const existingRes = await pool.query(
      `SELECT id, owner_id, is_system FROM evaluation_templates WHERE id = $1 LIMIT 1`,
      [targetId]
    );
    if (existingRes.rows.length > 0) {
      const row = existingRes.rows[0];
      if (row.is_system) {
        throw new TemplateHttpError(
          'Impossible de modifier une fiche système prédéfinie.',
          403,
          'SYSTEM_TEMPLATE_READONLY'
        );
      }
      if (Number(row.owner_id) !== Number(ownerId)) {
        throw new TemplateHttpError('Fiche introuvable ou accès non autorisé.', 404, 'NOT_FOUND');
      }
      isUpdate = true;
    } else {
      throw new TemplateHttpError('Fiche personnalisée introuvable.', 404, 'NOT_FOUND');
    }
  } else {
    targetId = makeId('tpl_usr');
  }

  const category: ExamSheetCategory = (input.category || 'category_e_complete_exams') as ExamSheetCategory;
  const code = String(input.code || 'PERSO').trim().slice(0, 16);
  const shortDescription = String(
    input.shortDescription || input.description || `Modèle personnalisé (${sections.length} partie(s), ${totalQuestions} questions)`
  ).trim();
  const pedagogicalObjective = String(
    input.pedagogicalObjective || input.objective || 'Évaluation sur mesure créée par l’enseignant.'
  ).trim();
  const recommendedSubjects = Array.isArray(input.recommendedSubjects) && input.recommendedSubjects.length > 0
    ? input.recommendedSubjects.map((s) => String(s).trim()).filter(Boolean)
    : ['Toutes matières'];
  const educationLevels: TemplateEducationLevel[] =
    Array.isArray(input.educationLevels) && input.educationLevels.length > 0
      ? (input.educationLevels as TemplateEducationLevel[])
      : ['all'];
  const defaultDurationMinutes = Math.max(5, Number(input.defaultDurationMinutes || 60));
  const defaultPedagogicalLevel: TemplatePedagogicalLevel = (input.defaultPedagogicalLevel ||
    'intermediate') as TemplatePedagogicalLevel;
  const defaultDifficultyDistribution: DifficultyDistributionMode =
    (input.defaultDifficultyDistribution || 'balanced') as DifficultyDistributionMode;
  const generalInstructions = String(
    input.generalInstructions ||
      'Lisez attentivement chaque énoncé avant de répondre. Soignez la présentation.'
  ).trim();
  const printStyle: PrintableExamStyle = (input.printStyle || 'classic_framed') as PrintableExamStyle;
  const headerConfig: PrintableHeaderConfig = {
    institutionName: String(input.headerConfig?.institutionName || '').trim(),
    institutionLogoUrl: input.headerConfig?.institutionLogoUrl || null,
    academicYear: String(input.headerConfig?.academicYear || '2025-2026').trim(),
    showCandidateBox: input.headerConfig?.showCandidateBox !== false,
    showScoreBox: input.headerConfig?.showScoreBox !== false,
    showGeneralInstructions: input.headerConfig?.showGeneralInstructions !== false,
  };

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    if (isUpdate) {
      await client.query(
        `UPDATE evaluation_templates SET
          category = $1,
          code = $2,
          name = $3,
          short_description = $4,
          pedagogical_objective = $5,
          recommended_subjects_json = $6::jsonb,
          education_levels_json = $7::jsonb,
          default_duration_minutes = $8,
          default_max_score = $9,
          default_pedagogical_level = $10,
          default_difficulty_distribution = $11,
          general_instructions = $12,
          print_style = $13,
          header_config_json = $14::jsonb,
          sections_json = $15::jsonb,
          total_questions = $16,
          updated_at = NOW()
        WHERE id = $17 AND owner_id = $18`,
        [
          category,
          code,
          name,
          shortDescription,
          pedagogicalObjective,
          JSON.stringify(recommendedSubjects),
          JSON.stringify(educationLevels),
          defaultDurationMinutes,
          defaultMaxScore,
          defaultPedagogicalLevel,
          defaultDifficultyDistribution,
          generalInstructions,
          printStyle,
          JSON.stringify(headerConfig),
          JSON.stringify(sections),
          totalQuestions,
          targetId,
          ownerId,
        ]
      );
    } else {
      await client.query(
        `INSERT INTO evaluation_templates (
          id, owner_id, is_system, category, code, name, short_description,
          pedagogical_objective, recommended_subjects_json, education_levels_json,
          default_duration_minutes, default_max_score, default_pedagogical_level,
          default_difficulty_distribution, general_instructions, print_style,
          header_config_json, sections_json, total_questions, created_at, updated_at
        ) VALUES (
          $1, $2, FALSE, $3, $4, $5, $6,
          $7, $8::jsonb, $9::jsonb,
          $10, $11, $12,
          $13, $14, $15,
          $16::jsonb, $17::jsonb, $18, NOW(), NOW()
        )`,
        [
          targetId,
          ownerId,
          category,
          code,
          name,
          shortDescription,
          pedagogicalObjective,
          JSON.stringify(recommendedSubjects),
          JSON.stringify(educationLevels),
          defaultDurationMinutes,
          defaultMaxScore,
          defaultPedagogicalLevel,
          defaultDifficultyDistribution,
          generalInstructions,
          printStyle,
          JSON.stringify(headerConfig),
          JSON.stringify(sections),
          totalQuestions,
        ]
      );
    }

    await client.query(`DELETE FROM evaluation_template_sections WHERE template_id = $1`, [targetId]);
    for (let i = 0; i < sections.length; i++) {
      const s = sections[i];
      await client.query(
        `INSERT INTO evaluation_template_sections (
          id, template_id, position, title, instructions, question_type, sub_variant,
          question_count, points_per_question, total_section_points, difficulty,
          word_bank_enabled, target_chapter_hint, created_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, NOW())`,
        [
          s.id || makeId('tsec'),
          targetId,
          i,
          s.title,
          s.instructions,
          s.questionType,
          s.subVariant || 'standard',
          s.questionCount,
          s.pointsPerQuestion,
          s.totalSectionPoints,
          s.difficulty,
          Boolean(s.wordBankEnabled),
          s.targetChapterHint || null,
        ]
      );
    }

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }

  const saved = await getTemplateForTeacher(ownerId, targetId);
  if (!saved) {
    throw new TemplateHttpError('Erreur lors de la sauvegarde de la fiche.', 500);
  }
  return saved;
}

export async function duplicateTemplateForOwner(
  ownerId: number,
  templateId: string
): Promise<ExamSheetTemplate> {
  const source = await getTemplateForTeacher(ownerId, templateId);
  if (!source) {
    throw new TemplateHttpError('Fiche modèle introuvable.', 404, 'NOT_FOUND');
  }

  return createOrUpdateCustomTemplateForOwner(ownerId, {
    category: source.category,
    code: `${source.code}-COPIE`.slice(0, 14),
    name: `${source.name} (Copie)`,
    shortDescription: source.shortDescription,
    pedagogicalObjective: source.pedagogicalObjective,
    recommendedSubjects: source.recommendedSubjects,
    educationLevels: source.educationLevels,
    defaultDurationMinutes: source.defaultDurationMinutes,
    defaultMaxScore: source.defaultMaxScore,
    defaultPedagogicalLevel: source.defaultPedagogicalLevel,
    defaultDifficultyDistribution: source.defaultDifficultyDistribution,
    generalInstructions: source.generalInstructions,
    printStyle: source.printStyle,
    headerConfig: source.headerConfig,
    sections: source.sections.map((s, idx) => ({
      ...s,
      id: makeId('tsec'),
      position: idx,
    })),
  });
}

export async function deleteCustomTemplateForOwner(
  ownerId: number,
  templateId: string
): Promise<boolean> {
  await ensureEvaluationsDatabaseInitialized();
  if (
    templateId.startsWith('tpl_sys_') ||
    PREDEFINED_EXAM_TEMPLATES.some((t) => t.id === templateId)
  ) {
    throw new TemplateHttpError(
      'Les fiches prédéfinies du système ne peuvent pas être supprimées.',
      403,
      'SYSTEM_TEMPLATE_READONLY'
    );
  }

  const res = await pool.query(
    `DELETE FROM evaluation_templates WHERE id = $1 AND owner_id = $2 AND is_system = FALSE`,
    [templateId, ownerId]
  );
  if ((res.rowCount || 0) === 0) {
    throw new TemplateHttpError('Fiche personnalisée introuvable ou accès refusé.', 404, 'NOT_FOUND');
  }
  await pool.query(
    `DELETE FROM evaluation_template_favorites WHERE owner_id = $1 AND template_id = $2`,
    [ownerId, templateId]
  );
  return true;
}

export async function toggleTemplateFavoriteForOwner(
  ownerId: number,
  templateId: string
): Promise<{ templateId: string; isFavorite: boolean }> {
  const existing = await getTemplateForTeacher(ownerId, templateId);
  if (!existing) {
    throw new TemplateHttpError('Fiche introuvable.', 404, 'NOT_FOUND');
  }

  const check = await pool.query(
    `SELECT id FROM evaluation_template_favorites WHERE owner_id = $1 AND template_id = $2 LIMIT 1`,
    [ownerId, templateId]
  );

  if (check.rows.length > 0) {
    await pool.query(
      `DELETE FROM evaluation_template_favorites WHERE owner_id = $1 AND template_id = $2`,
      [ownerId, templateId]
    );
    return { templateId, isFavorite: false };
  } else {
    await pool.query(
      `INSERT INTO evaluation_template_favorites (id, owner_id, template_id, created_at)
       VALUES ($1, $2, $3, NOW())`,
      [makeId('tfav'), ownerId, templateId]
    );
    return { templateId, isFavorite: true };
  }
}

// ============================================================================
// 2. DOCUMENT ANALYSIS ENGINE (REUSING SIMPLIFY LEARN)
// ============================================================================

interface LoadedSourceDoc {
  id: string;
  originalFilename: string;
  mimeType: string;
  pageCount: number;
  wordCount: number;
  extractedText: string;
  parsedSections: ParsedSection[];
  extractedFacts: ExtractedFact[];
}

async function resolveMultipleSourcesForOwner(
  ownerId: number,
  params: {
    simplifyDocumentIds?: string[];
    sourceDocumentIds?: string[];
    uploadedDocuments?: Array<{
      extractedText: string;
      originalFilename?: string;
      mimeType?: string;
      fileSize?: number;
      pageCount?: number;
      usedOcr?: boolean;
    }>;
  }
): Promise<LoadedSourceDoc[]> {
  const loaded: LoadedSourceDoc[] = [];
  const seenIds = new Set<string>();

  const simplifyIds = Array.isArray(params.simplifyDocumentIds)
    ? params.simplifyDocumentIds.map((s) => String(s).trim()).filter(Boolean)
    : [];
  const sourceIds = Array.isArray(params.sourceDocumentIds)
    ? params.sourceDocumentIds.map((s) => String(s).trim()).filter(Boolean)
    : [];
  const uploadedList = Array.isArray(params.uploadedDocuments) ? params.uploadedDocuments : [];

  for (const simId of simplifyIds) {
    const res = await createOrReuseSourceFromSimplifyDocument(ownerId, simId);
    if (res.status !== 'ok' || !res.sourceDocument) {
      throw new TemplateHttpError(
        res.errorMessage || 'Document Simplify Learn introuvable ou vide.',
        400
      );
    }
    const doc = res.sourceDocument;
    if (seenIds.has(doc.id)) continue;
    seenIds.add(doc.id);
    const parsedSections = parseDocumentIntoSections(doc.extractedText || '');
    const extractedFacts = extractFactsFromSections(parsedSections);
    loaded.push({
      id: doc.id,
      originalFilename: doc.originalFilename,
      mimeType: doc.mimeType,
      pageCount: doc.pageCount || 1,
      wordCount: (doc.extractedText || '').trim().split(/\s+/).filter(Boolean).length,
      extractedText: doc.extractedText || '',
      parsedSections,
      extractedFacts,
    });
  }

  for (const srcId of sourceIds) {
    if (seenIds.has(srcId)) continue;
    const doc = await getSourceDocumentForOwner(ownerId, srcId);
    if (!doc) {
      throw new TemplateHttpError('Document source introuvable ou accès refusé.', 404);
    }
    seenIds.add(doc.id);
    const parsedSections = parseDocumentIntoSections(doc.extractedText || '');
    const extractedFacts = extractFactsFromSections(parsedSections);
    loaded.push({
      id: doc.id,
      originalFilename: doc.originalFilename,
      mimeType: doc.mimeType,
      pageCount: doc.pageCount || 1,
      wordCount: (doc.extractedText || '').trim().split(/\s+/).filter(Boolean).length,
      extractedText: doc.extractedText || '',
      parsedSections,
      extractedFacts,
    });
  }

  for (const up of uploadedList) {
    const cleanText = String(up?.extractedText || '').trim();
    if (!cleanText) {
      throw new TemplateHttpError(
        `Le fichier « ${up?.originalFilename || 'Document'} » ne contient aucun texte exploitable.`,
        400
      );
    }
    if (cleanText.length < 25) {
      throw new TemplateHttpError(
        `Le contenu extrait de « ${up?.originalFilename || 'Document'} » est trop court pour générer une épreuve fiable.`,
        400
      );
    }
    const doc = await saveOrGetSourceDocumentForOwner(ownerId, {
      originalFilename: up.originalFilename || 'Cours importé.txt',
      mimeType: up.mimeType || 'text/plain',
      fileSize: up.fileSize || cleanText.length,
      extractedText: cleanText,
      pageCount: up.pageCount || 1,
      usedOcr: Boolean(up.usedOcr),
    });
    if (!doc) {
      throw new TemplateHttpError("Impossible d'enregistrer le document importé.", 500);
    }
    if (seenIds.has(doc.id)) continue;
    seenIds.add(doc.id);
    const parsedSections = parseDocumentIntoSections(doc.extractedText || '');
    const extractedFacts = extractFactsFromSections(parsedSections);
    loaded.push({
      id: doc.id,
      originalFilename: doc.originalFilename,
      mimeType: doc.mimeType,
      pageCount: doc.pageCount || 1,
      wordCount: (doc.extractedText || '').trim().split(/\s+/).filter(Boolean).length,
      extractedText: doc.extractedText || '',
      parsedSections,
      extractedFacts,
    });
  }

  if (loaded.length === 0) {
    throw new TemplateHttpError(
      'Veuillez sélectionner au moins un document Simplify Learn ou importer un fichier de cours.',
      400
    );
  }

  return loaded;
}

const GEO_REGEX =
  /\b(carte|continent|pays|océan|mer|fleuve|rivière|capitale|région|territoire|frontière|nord|sud|est|ouest|latitude|longitude|relief|climat|population|ville|afrique|europe|asie|amérique)\b/i;
const SCIENCE_REGEX =
  /\b(cellule|organe|anatomie|molécule|atome|circuit|tension|courant|énergie|réaction|photosynthèse|noyau|membrane|appareil|système|schéma|expérience|physique|chimie|biologie|force|vitesse|pression)\b/i;

function computeTypeCapabilities(
  facts: ExtractedFact[],
  rawText: string
): DocumentAnalysisReport['typeCapabilities'] {
  const totalFacts = facts.length;
  const definitions = facts.filter((f) => f.kind === 'definition');
  const dates = facts.filter((f) => f.kind === 'date');
  const numbers = facts.filter((f) => f.kind === 'number');
  const enumerations = facts.filter((f) => f.kind === 'enumeration');
  const pairableFacts = facts.filter(
    (f) => f.subject && f.targetValue && f.subject.length >= 3 && f.targetValue.length >= 3
  );

  const hasGeoTerms = GEO_REGEX.test(rawText);
  const hasScienceTerms = SCIENCE_REGEX.test(rawText);

  const allTypes: EvaluationQuestionType[] = [
    'qcu',
    'qcm',
    'true_false',
    'fill_blank',
    'short_answer',
    'essay',
    'matching',
    'ordering',
    'table_question',
    'numeric',
    'image_question',
    'geo_map',
    'science_diagram',
    'file_upload',
  ];

  return allTypes.map((type) => {
    switch (type) {
      case 'qcu':
      case 'true_false':
      case 'fill_blank':
      case 'short_answer':
        return {
          questionType: type,
          supported: totalFacts >= 1,
          maxQuestionsEstimate: Math.max(0, totalFacts),
          reason:
            totalFacts >= 1
              ? undefined
              : 'Le document ne contient pas assez d’énoncés factuels exploitables.',
        };
      case 'qcm':
        return {
          questionType: 'qcm',
          supported: totalFacts >= 2,
          maxQuestionsEstimate: Math.max(0, Math.floor(totalFacts * 0.8)),
          reason:
            totalFacts >= 2
              ? undefined
              : 'Au moins 2 faits distincts sont requis pour construire des QCM à réponses multiples.',
        };
      case 'essay':
      case 'file_upload':
        return {
          questionType: type,
          supported: totalFacts >= 1,
          maxQuestionsEstimate: Math.max(0, Math.min(10, Math.ceil(totalFacts / 2))),
          reason:
            totalFacts >= 1
              ? undefined
              : 'Contenu insuffisant pour formuler un sujet de réflexion ou d’étude.',
        };
      case 'matching':
        return {
          questionType: 'matching',
          supported: pairableFacts.length >= 3,
          maxQuestionsEstimate: Math.floor(pairableFacts.length / 3),
          reason:
            pairableFacts.length >= 3
              ? undefined
              : 'Moins de 3 couples notion/définition ont été détectés pour créer un exercice d’association.',
        };
      case 'ordering': {
        const orderableCount = enumerations.length + dates.length + Math.floor(totalFacts / 4);
        return {
          questionType: 'ordering',
          supported: totalFacts >= 3,
          maxQuestionsEstimate: Math.max(1, Math.floor(orderableCount / 2)),
          reason:
            totalFacts >= 3
              ? undefined
              : 'Au moins 3 étapes, dates ou énoncés séquentiels sont requis pour un classement.',
        };
      }
      case 'table_question':
        return {
          questionType: 'table_question',
          supported: pairableFacts.length >= 2,
          maxQuestionsEstimate: Math.max(0, Math.floor(pairableFacts.length / 2)),
          reason:
            pairableFacts.length >= 2
              ? undefined
              : 'Pas assez de données structurées pour construire un tableau à compléter.',
        };
      case 'numeric': {
        const numPool = numbers.length + dates.length;
        return {
          questionType: 'numeric',
          supported: numPool >= 1,
          maxQuestionsEstimate: numPool,
          reason:
            numPool >= 1
              ? undefined
              : 'Aucune donnée chiffrée, mesure, pourcentage ou date numérique n’a été détectée dans ce document.',
        };
      }
      case 'geo_map':
        return {
          questionType: 'geo_map',
          supported: totalFacts >= 2,
          maxQuestionsEstimate: hasGeoTerms ? Math.min(6, Math.ceil(totalFacts / 3)) : 2,
          reason: hasGeoTerms
            ? undefined
            : 'Peu de repères géographiques explicites détectés ; un fond de carte générique de repérage sera proposé.',
        };
      case 'science_diagram':
        return {
          questionType: 'science_diagram',
          supported: totalFacts >= 2,
          maxQuestionsEstimate: hasScienceTerms ? Math.min(6, Math.ceil(totalFacts / 3)) : 2,
          reason: hasScienceTerms
            ? undefined
            : 'Peu de termes anatomiques ou expérimentaux détectés ; un schéma fonctionnel générique sera proposé.',
        };
      case 'image_question':
        return {
          questionType: 'image_question',
          supported: totalFacts >= 1,
          maxQuestionsEstimate: Math.min(6, Math.ceil(totalFacts / 3)),
          reason:
            'Génère un support visuel schématique basé sur les notions du cours (vous pouvez aussi importer votre propre image).',
        };
    }
  });
}

export async function analyzeDocumentsForTemplate(
  ownerId: number,
  params: {
    simplifyDocumentIds?: string[];
    sourceDocumentIds?: string[];
    uploadedDocuments?: Array<{
      extractedText: string;
      originalFilename?: string;
      mimeType?: string;
      fileSize?: number;
      pageCount?: number;
      usedOcr?: boolean;
    }>;
  }
): Promise<DocumentAnalysisReport> {
  await ensureEvaluationsDatabaseInitialized();
  const docs = await resolveMultipleSourcesForOwner(ownerId, params);

  const combinedText = docs.map((d) => d.extractedText).join('\n\n');
  const totalWordCount = docs.reduce((sum, d) => sum + d.wordCount, 0);
  const allFacts = docs.flatMap((d) => d.extractedFacts);

  const analyzedSections: AnalyzedDocumentSection[] = [];
  for (const doc of docs) {
    for (const sec of doc.parsedSections) {
      const secFacts = extractFactsFromSections([sec]);
      analyzedSections.push({
        sourceDocumentId: doc.id,
        documentTitle: doc.originalFilename,
        index: sec.index,
        compositeId: `${doc.id}::${sec.index}`,
        reference: sec.reference,
        heading: docs.length > 1 ? `${doc.originalFilename} — ${sec.heading}` : sec.heading,
        sentenceCount: sec.sentences.length,
        bulletCount: sec.bulletItems.length,
        factCount: secFacts.length,
        preview: (sec.sentences[0] || sec.bulletItems[0] || '').slice(0, 160),
      });
    }
  }

  const definitionsCount = allFacts.filter((f) => f.kind === 'definition').length;
  const datesCount = allFacts.filter((f) => f.kind === 'date').length;
  const numbersCount = allFacts.filter((f) => f.kind === 'number').length;
  const enumerationsCount = allFacts.filter((f) => f.kind === 'enumeration').length;
  const causePurposeCount = allFacts.filter((f) => f.kind === 'cause_purpose').length;
  const keyStatementsCount = allFacts.filter((f) => f.kind === 'key_statement').length;

  const warnings: string[] = [];
  if (totalWordCount < 80) {
    warnings.push(
      `Le contenu sélectionné est très court (${totalWordCount} mots). Le nombre de questions générées pourra être limité.`
    );
  }
  if (allFacts.length < 4) {
    warnings.push(
      `Seulement ${allFacts.length} fait(s) pédagogique(s) distinct(s) détecté(s). Privilégiez un document plus détaillé pour les grandes épreuves.`
    );
  }
  if (numbersCount === 0 && datesCount === 0) {
    warnings.push(
      'Aucune donnée numérique ou date chiffrée détectée : les questions de type « Calcul numérique » ne pourront pas être générées automatiquement.'
    );
  }

  const keyNotionsPreview = Array.from(
    new Set(
      allFacts
        .map((f) => f.subject.trim())
        .filter((s) => s.length >= 3 && s.length <= 65)
    )
  ).slice(0, 12);

  return {
    sourceDocuments: docs.map((d) => ({
      id: d.id,
      originalFilename: d.originalFilename,
      mimeType: d.mimeType,
      pageCount: d.pageCount,
      wordCount: d.wordCount,
    })),
    totalWordCount,
    totalFactsCount: allFacts.length,
    extractedCounts: {
      definitions: definitionsCount,
      dates: datesCount,
      numbers: numbersCount,
      enumerations: enumerationsCount,
      causesAndPurposes: causePurposeCount,
      keyStatements: keyStatementsCount,
    },
    typeCapabilities: computeTypeCapabilities(allFacts, combinedText),
    sections: analyzedSections,
    keyNotionsPreview,
    isContentSufficient: allFacts.length >= 1 && totalWordCount >= 15,
    warnings,
  };
}

// ============================================================================
// 3. DETERMINISTIC QUESTION BUILDERS FOR ALL 14 QUESTION TYPES
// ============================================================================

interface SectionFactPool {
  docTitle: string;
  sourceDocumentId: string;
  compositeId: string;
  sectionHeading: string;
  sectionReference: string;
  facts: ExtractedFact[];
}

function createPlaceholderDiagramSvgDataUrl(
  title: string,
  zones: Array<{ id: string; label: string; x: number; y: number }>,
  variant: 'geo_map' | 'science_diagram' | 'image_question'
): string {
  const bg =
    variant === 'geo_map'
      ? '#EFF6FF'
      : variant === 'science_diagram'
      ? '#F0FDF4'
      : '#F8FAFC';
  const border =
    variant === 'geo_map'
      ? '#93C5FD'
      : variant === 'science_diagram'
      ? '#86EFAC'
      : '#CBD5E1';
  const accent =
    variant === 'geo_map'
      ? '#1D4ED8'
      : variant === 'science_diagram'
      ? '#15803D'
      : '#334155';

  const safeTitle = title.replace(/[<>&"']/g, ' ').slice(0, 64);
  const shapesSvg = zones
    .map((z, idx) => {
      const cx = Math.round((z.x / 100) * 600);
      const cy = Math.round((z.y / 100) * 340);
      return `
        <g>
          <line x1="${cx}" y1="${cy}" x2="${Math.min(560, cx + 55)}" y2="${Math.max(55, cy - 25)}" stroke="${accent}" stroke-width="2" stroke-dasharray="4 2" />
          <circle cx="${cx}" cy="${cy}" r="16" fill="${accent}" stroke="#FFFFFF" stroke-width="2.5" />
          <text x="${cx}" y="${cy + 5}" text-anchor="middle" fill="#FFFFFF" font-family="Arial, sans-serif" font-size="13" font-weight="bold">${idx + 1}</text>
          <rect x="${Math.min(450, cx + 22)}" y="${Math.max(38, cy - 38)}" width="110" height="24" rx="4" fill="#FFFFFF" stroke="${border}" stroke-width="1.5" />
          <text x="${Math.min(505, cx + 77)}" y="${Math.max(54, cy - 22)}" text-anchor="middle" fill="${accent}" font-family="Arial, sans-serif" font-size="11" font-weight="bold">Repere [${idx + 1}]</text>
        </g>
      `;
    })
    .join('\n');

  const decorativeGrid =
    variant === 'geo_map'
      ? `<path d="M 70 90 Q 190 60 310 120 T 520 110 L 540 270 Q 370 310 210 260 T 60 250 Z" fill="#DBEAFE" stroke="#60A5FA" stroke-width="2" />`
      : variant === 'science_diagram'
      ? `<ellipse cx="300" cy="185" rx="195" ry="110" fill="#DCFCE7" stroke="#4ADE80" stroke-width="2.5" />
         <ellipse cx="285" cy="185" rx="75" ry="48" fill="#BBF7D0" stroke="#22C55E" stroke-width="2" />`
      : `<rect x="85" y="75" width="430" height="215" rx="14" fill="#E2E8F0" stroke="#94A3B8" stroke-width="2" />`;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="340" viewBox="0 0 600 340">
    <rect width="600" height="340" rx="12" fill="${bg}" stroke="${border}" stroke-width="2" />
    <text x="300" y="32" text-anchor="middle" fill="${accent}" font-family="Arial, sans-serif" font-size="15" font-weight="bold">${safeTitle}</text>
    ${decorativeGrid}
    ${shapesSvg}
  </svg>`;

  return `data:image/svg+xml;base64,${Buffer.from(svg, 'utf8').toString('base64')}`;
}

export function buildSpecializedQuestionFromFacts(params: {
  questionType: EvaluationQuestionType;
  subVariant?: ExamTemplateSection['subVariant'];
  wordBankEnabled?: boolean;
  sectionTitle: string;
  difficulty: EvaluationDifficulty;
  points: number;
  subject: string;
  classLevel: string;
  language: 'fr' | 'en';
  facts: ExtractedFact[];
  allDocumentFacts: ExtractedFact[];
  usedFactIndices: Set<number>;
  usedPromptFingerprints: Set<string>;
}): {
  question: Partial<EvaluationQuestionItem> | null;
  limitationReason?: string;
} {
  const {
    questionType,
    subVariant,
    wordBankEnabled,
    sectionTitle,
    difficulty,
    points,
    subject,
    classLevel,
    language,
    facts,
    allDocumentFacts,
    usedFactIndices,
  } = params;

  const isEn = language === 'en';
  const availableFacts = facts.filter((_, idx) => !usedFactIndices.has(idx));
  const candidatePool = availableFacts.length > 0 ? availableFacts : facts;

  if (candidatePool.length === 0) {
    return {
      question: null,
      limitationReason: 'Aucun fait pédagogique exploitable dans ce chapitre.',
    };
  }

  const markFactUsed = (fact: ExtractedFact) => {
    const idx = facts.indexOf(fact);
    if (idx >= 0) usedFactIndices.add(idx);
  };

  const isMeaningfulSubject = (f: ExtractedFact): boolean => {
    const s = (f.subject || '').trim();
    if (s.length < 3 || s.length > 65) return false;
    const normS = normalizeToken(s);
    if (!normS || normS === 'generalites' || normS === 'repere temporel') return false;
    if (
      (f.kind === 'key_statement' || f.kind === 'date' || f.kind === 'number') &&
      normS === normalizeToken(f.heading || '')
    ) {
      return false;
    }
    return true;
  };

  const extractCleanPairFromFact = (
    f: ExtractedFact
  ): { left: string; right: string } | null => {
    if (isMeaningfulSubject(f) && f.targetValue && normalizeToken(f.subject) !== normalizeToken(f.targetValue)) {
      const safeRight = ensureSentenceMasksAnswers(f.targetValue, [f.subject]).slice(0, 120);
      if (safeRight.length >= 3 && normalizeToken(safeRight) !== normalizeToken(f.subject)) {
        return { left: f.subject.slice(0, 90), right: safeRight };
      }
    }
    const term =
      f.targetValue && f.targetValue.length >= 3 && f.targetValue.length <= 45
        ? f.targetValue
        : extractBestKeywordFromSentence(f.fullSentence);
    if (!term) return null;
    const clue = ensureSentenceMasksAnswers(maskTermInSentence(f.fullSentence, term), [term]);
    if (!clue.includes('______')) return null;
    const blankPos = clue.indexOf('______');
    let conciseClue = clue;
    if (clue.length > 95) {
      if (blankPos < 85) {
        conciseClue = `${clue.slice(0, 92).trimEnd()}...`;
      } else {
        const start = Math.max(0, blankPos - 42);
        const end = Math.min(clue.length, blankPos + 50);
        conciseClue = `${start > 0 ? '...' : ''}${clue.slice(start, end).trim()}${end < clue.length ? '...' : ''}`;
      }
    }
    return {
      left: conciseClue,
      right: term.replace(/[.;]+$/, '').trim().slice(0, 80),
    };
  };

  // 1. NUMERIC QUESTION
  if (questionType === 'numeric') {
    const numFacts = candidatePool.filter(
      (f) =>
        (f.kind === 'number' || f.kind === 'date') &&
        /-?\d+(?:[.,]\d+)?/.test(f.targetValue)
    );
    const fallbackNumFacts = facts.filter(
      (f) =>
        (f.kind === 'number' || f.kind === 'date') &&
        /-?\d+(?:[.,]\d+)?/.test(f.targetValue)
    );
    const chosen = numFacts[0] || fallbackNumFacts[0];
    if (!chosen) {
      return {
        question: null,
        limitationReason:
          'Aucune valeur numérique ou date chiffrée disponible dans le document pour générer un exercice numérique.',
      };
    }
    markFactUsed(chosen);
    const numMatch = chosen.targetValue.match(/-?\d+(?:[.,]\d+)?/);
    const numericValue = numMatch ? Number(numMatch[0].replace(',', '.')) : NaN;
    if (Number.isNaN(numericValue)) {
      return {
        question: null,
        limitationReason: 'Impossible d’extraire une valeur numérique exacte.',
      };
    }
    const unitMatch = chosen.targetValue
      .replace(numMatch![0], '')
      .trim()
      .slice(0, 20);
    const maskedSentence = maskTermInSentence(chosen.fullSentence, numMatch![0]);
    if (!maskedSentence.includes('______')) {
      return {
        question: null,
        limitationReason: 'Impossible de masquer la valeur numérique dans l’énoncé source.',
      };
    }

    const prompt = isEn
      ? `[${sectionTitle}] Based on the document, provide the exact numerical value missing in the following statement: "${maskedSentence}"`
      : `[${sectionTitle}] D'après le document, indiquez la valeur numérique exacte qui complète l'énoncé suivant : « ${maskedSentence} »`;

    return {
      question: {
        id: makeId('eq'),
        questionType: 'numeric',
        prompt,
        points,
        difficulty,
        subject,
        chapter: chosen.heading || sectionTitle,
        classLevel,
        sourceType: 'document',
        sourceReference: chosen.reference,
        sourceExcerpt: chosen.fullSentence,
        explanation: isEn
          ? `According to ${chosen.reference}: "${chosen.fullSentence}" (Expected value: ${numericValue}${unitMatch ? ' ' + unitMatch : ''}).`
          : `D'après ${chosen.reference} : « ${chosen.fullSentence} » (Valeur attendue : ${numericValue}${unitMatch ? ' ' + unitMatch : ''}).`,
        requiresManualGrading: false,
        structureJson: {
          subVariant: subVariant || 'standard',
          expectedNumber: numericValue,
          tolerance: 0,
          toleranceType: 'absolute',
          unitLabel: unitMatch || '',
          numericValue,
          numericTolerance: 0,
          unit: unitMatch || undefined,
        },
        choices: [],
      },
    };
  }

  // 2. MATCHING QUESTION (ASSOCIATION)
  if (questionType === 'matching') {
    const rawPool = [...candidatePool, ...allDocumentFacts];
    const selectedPairs: Array<{ id: string; left: string; right: string; fact: ExtractedFact }> = [];
    const seenLeft = new Set<string>();
    const seenRight = new Set<string>();

    // Prefer definition & cause_purpose facts first
    const orderedCandidates = [
      ...rawPool.filter((f) => f.kind === 'definition' || f.kind === 'cause_purpose'),
      ...rawPool.filter((f) => f.kind !== 'definition' && f.kind !== 'cause_purpose'),
    ];

    for (const f of orderedCandidates) {
      const pair = extractCleanPairFromFact(f);
      if (!pair) continue;
      const nL = normalizeToken(pair.left);
      const nR = normalizeToken(pair.right);
      if (!nL || !nR || nL === nR || seenLeft.has(nL) || seenRight.has(nR)) continue;
      seenLeft.add(nL);
      seenRight.add(nR);
      selectedPairs.push({
        id: `p_${selectedPairs.length + 1}`,
        left: pair.left,
        right: pair.right,
        fact: f,
      });
      markFactUsed(f);
      if (selectedPairs.length >= 4) break;
    }

    if (selectedPairs.length < 2) {
      return {
        question: null,
        limitationReason:
          'Nombre insuffisant de couples notion/définition distincts dans le document pour construire une association.',
      };
    }

    const choices: EvaluationChoiceItem[] = selectedPairs.map((p, idx) => ({
      id: makeId('ec'),
      questionId: '',
      position: idx,
      choiceText: p.left,
      isCorrect: true,
      matchTarget: p.right,
      weight: 1,
    }));

    return {
      question: {
        id: makeId('eq'),
        questionType: 'matching',
        prompt: isEn
          ? `[${sectionTitle}] Match each element in Column A with its corresponding definition or missing concept in Column B according to the course.`
          : `[${sectionTitle}] Associez chaque élément de la Colonne A à la définition ou notion correspondante de la Colonne B d'après le cours.`,
        points,
        difficulty,
        subject,
        chapter: selectedPairs[0].fact.heading || sectionTitle,
        classLevel,
        sourceType: 'document',
        sourceReference: selectedPairs[0].fact.reference,
        sourceExcerpt: selectedPairs.map((p) => p.fact.fullSentence).join(' | '),
        explanation: selectedPairs.map((p) => `${p.left} -> ${p.right}`).join(' ; '),
        requiresManualGrading: false,
        structureJson: {
          subVariant: subVariant || 'standard',
          pairs: selectedPairs.map((p) => ({ id: p.id, left: p.left, right: p.right })),
        },
        choices,
      },
    };
  }

  // 3. ORDERING QUESTION (CLASSEMENT / MISE EN ORDRE)
  if (questionType === 'ordering') {
    const enumFact = candidatePool.find(
      (f) => f.kind === 'enumeration' && f.bulletGroup && f.bulletGroup.length >= 3
    );

    let orderedTexts: string[] = [];
    let refFact = candidatePool[0];

    if (enumFact && enumFact.bulletGroup && enumFact.bulletGroup.length >= 3) {
      markFactUsed(enumFact);
      refFact = enumFact;
      orderedTexts = enumFact.bulletGroup.slice(0, 5).map((b) => b.slice(0, 120));
    } else {
      const dateFacts = candidatePool.filter((f) => f.kind === 'date');
      const seqFacts = dateFacts.length >= 3 ? dateFacts.slice(0, 4) : candidatePool.slice(0, 4);
      if (seqFacts.length < 3) {
        const docFallback = allDocumentFacts.slice(0, 4);
        if (docFallback.length < 3) {
          return {
            question: null,
            limitationReason:
              'Au moins 3 éléments ou étapes séquentielles sont requis dans le document pour construire un classement.',
          };
        }
        seqFacts.splice(0, seqFacts.length, ...docFallback);
      }
      seqFacts.forEach(markFactUsed);
      refFact = seqFacts[0];
      orderedTexts = seqFacts.map((f) => {
        if (isMeaningfulSubject(f)) {
          return `${f.subject} : ${f.targetValue}`.slice(0, 120);
        }
        return f.fullSentence.replace(/\.$/, '').slice(0, 120);
      });
    }

    const orderedItems = orderedTexts.map((text, idx) => ({
      id: `ord_${idx + 1}`,
      text,
      correctPosition: idx + 1,
    }));

    return {
      question: {
        id: makeId('eq'),
        questionType: 'ordering',
        prompt: isEn
          ? `[${sectionTitle}] Place the following elements or steps in the exact logical/chronological order presented in "${refFact.heading}":`
          : `[${sectionTitle}] Remettez les éléments ou étapes suivants dans l'ordre logique ou chronologique présenté dans la section « ${refFact.heading} » :`,
        points,
        difficulty,
        subject,
        chapter: refFact.heading || sectionTitle,
        classLevel,
        sourceType: 'document',
        sourceReference: refFact.reference,
        sourceExcerpt: refFact.fullSentence,
        explanation: orderedItems.map((it) => `${it.correctPosition}. ${it.text}`).join(' -> '),
        requiresManualGrading: false,
        structureJson: {
          subVariant: subVariant || 'standard',
          orderedItems,
        },
        choices: [],
      },
    };
  }

  // 4. TABLE QUESTION (TABLEAU À COMPLÉTER — EvaluationTableCell[][])
  if (questionType === 'table_question') {
    const rawPool = [...candidatePool, ...allDocumentFacts];
    const orderedCandidates = [
      ...rawPool.filter((f) => f.kind === 'definition' || f.kind === 'cause_purpose'),
      ...rawPool.filter((f) => f.kind !== 'definition' && f.kind !== 'cause_purpose'),
    ];
    const selectedEntries: Array<{ left: string; right: string; fact: ExtractedFact }> = [];
    const seenLeft = new Set<string>();

    for (const f of orderedCandidates) {
      const pair = extractCleanPairFromFact(f);
      if (!pair) continue;
      const nL = normalizeToken(pair.left);
      if (!nL || seenLeft.has(nL)) continue;
      seenLeft.add(nL);
      selectedEntries.push({ left: pair.left.slice(0, 80), right: pair.right.slice(0, 120), fact: f });
      markFactUsed(f);
      if (selectedEntries.length >= 3) break;
    }

    if (selectedEntries.length < 2) {
      return {
        question: null,
        limitationReason:
          'Pas assez de données comparatives ou de définitions distinctes dans le document pour construire un tableau à compléter.',
      };
    }

    const tableRows = selectedEntries.map((entry, rIdx) => [
      {
        row: rIdx,
        col: 0,
        value: entry.left,
        editable: false,
      },
      {
        row: rIdx,
        col: 1,
        value: '',
        editable: true,
        expectedAnswer: entry.right,
        acceptedVariants: [],
      },
    ]);

    return {
      question: {
        id: makeId('eq'),
        questionType: 'table_question',
        prompt: isEn
          ? `[${sectionTitle}] Complete the empty cells in the summary table below using the exact information from the course.`
          : `[${sectionTitle}] Complétez les cellules vides du tableau récapitulatif ci-dessous à partir des informations exactes du cours.`,
        points,
        difficulty,
        subject,
        chapter: selectedEntries[0].fact.heading || sectionTitle,
        classLevel,
        sourceType: 'document',
        sourceReference: selectedEntries[0].fact.reference,
        sourceExcerpt: selectedEntries.map((e) => e.fact.fullSentence).join(' | '),
        explanation: selectedEntries.map((e) => `${e.left} : ${e.right}`).join(' ; '),
        requiresManualGrading: false,
        structureJson: {
          subVariant: subVariant || 'standard',
          tableHeaders: isEn
            ? ['Course Element / Statement', 'Expected Answer']
            : ['Élément / Énoncé du cours', 'Réponse attendue'],
          tableRows,
        },
        choices: [],
      },
    };
  }

  // 5. VISUAL / PRACTICAL ZONES: GEO_MAP, SCIENCE_DIAGRAM, IMAGE_QUESTION
  if (
    questionType === 'geo_map' ||
    questionType === 'science_diagram' ||
    questionType === 'image_question'
  ) {
    const rawPool = [...candidatePool, ...allDocumentFacts];
    const visualEntries: Array<{ expected: string; clue: string; fact: ExtractedFact }> = [];
    const seenExp = new Set<string>();

    for (const f of rawPool) {
      const pair = extractCleanPairFromFact(f);
      if (!pair) continue;
      // For definitions, left = concept (expected), right = clue; for masked sentences, right = term (expected), left = masked clue
      const expected = isMeaningfulSubject(f) ? pair.left : pair.right;
      const clue = isMeaningfulSubject(f) ? pair.right : pair.left;
      const normExp = normalizeToken(expected);
      if (!normExp || seenExp.has(normExp)) continue;
      if (clue.toLowerCase().includes(expected.toLowerCase())) continue;
      seenExp.add(normExp);
      visualEntries.push({ expected: expected.slice(0, 55), clue: clue.slice(0, 75), fact: f });
      markFactUsed(f);
      if (visualEntries.length >= 3) break;
    }

    if (visualEntries.length < 1) {
      return {
        question: null,
        limitationReason: 'Contenu insuffisant pour générer une question visuelle légendée.',
      };
    }

    const coords = [
      { x: 24, y: 36 },
      { x: 52, y: 58 },
      { x: 34, y: 74 },
    ];
    const zones = visualEntries.map((entry, idx) => ({
      id: `z_${idx + 1}`,
      label: isEn ? `Marker ${idx + 1}` : `Repère ${idx + 1}`,
      xPercent: coords[idx % coords.length].x,
      yPercent: coords[idx % coords.length].y,
      x: coords[idx % coords.length].x,
      y: coords[idx % coords.length].y,
      expectedAnswer: entry.expected,
      acceptedVariants: [],
    }));

    const svgTitle =
      questionType === 'geo_map'
        ? `Carte de reperage — ${visualEntries[0].fact.heading}`
        : questionType === 'science_diagram'
        ? `Schema fonctionnel — ${visualEntries[0].fact.heading}`
        : `Support visuel — ${visualEntries[0].fact.heading}`;

    const mediaUrl = createPlaceholderDiagramSvgDataUrl(svgTitle, zones, questionType);
    const clueLines = visualEntries
      .map((entry, idx) => `${isEn ? 'Marker' : 'Repère'} [${idx + 1}] : ${entry.clue}`)
      .join(' ; ');

    const prompt = isEn
      ? `[${sectionTitle}] Using the visual diagram and these clues (${clueLines}), identify the exact concept for each numbered marker.`
      : questionType === 'geo_map'
      ? `[${sectionTitle}] À partir de la carte et des indications du cours (${clueLines}), identifiez la notion ou l'entité correspondant à chaque repère numéroté.`
      : questionType === 'science_diagram'
      ? `[${sectionTitle}] Légendez le schéma scientifique ci-dessous en identifiant chaque repère numéroté d'après les indications suivantes : ${clueLines}.`
      : `[${sectionTitle}] Observez le support visuel ci-dessous et associez chaque repère numéroté à la notion correspondante (${clueLines}).`;

    return {
      question: {
        id: makeId('eq'),
        questionType,
        prompt,
        points,
        difficulty,
        subject,
        chapter: visualEntries[0].fact.heading || sectionTitle,
        classLevel,
        sourceType: 'document',
        sourceReference: visualEntries[0].fact.reference,
        sourceExcerpt: visualEntries.map((e) => e.fact.fullSentence).join(' | '),
        explanation: visualEntries
          .map((e, idx) => `Repère [${idx + 1}] = ${e.expected} (${e.clue})`)
          .join(' ; '),
        requiresManualGrading: false,
        mediaUrl,
        mediaCaption: svgTitle,
        structureJson: {
          subVariant: subVariant || 'standard',
          responseSubMode: 'zone_labels',
          zones,
        },
        choices: [],
      },
    };
  }

  // 6. ESSAY / PROBLEM SOLVING / PRACTICAL CASE / FILE UPLOAD
  if (questionType === 'essay' || questionType === 'file_upload') {
    const chosen = candidatePool[0];
    markFactUsed(chosen);
    const secondary = candidatePool[1] || allDocumentFacts.find((f) => f !== chosen);
    if (secondary) markFactUsed(secondary);
    const focusTopic = isMeaningfulSubject(chosen)
      ? chosen.subject
      : chosen.targetValue.slice(0, 60);

    let prompt: string;
    if (subVariant === 'problem_solving') {
      prompt = isEn
        ? `[${sectionTitle}] Problem Solving — Considering the principle from "${chosen.heading}" ("${chosen.fullSentence}"), explain step by step the method and reasoning required to analyze and solve this situation.`
        : `[${sectionTitle}] Résolution de problème — À partir du principe exposé dans « ${chosen.heading} » (« ${chosen.fullSentence} »), détaillez étape par étape la démarche méthodologique et le raisonnement permettant d'analyser et de résoudre cette situation.`;
    } else if (subVariant === 'case_study') {
      prompt = isEn
        ? `[${sectionTitle}] Practical Case Study — Context: "${chosen.fullSentence}"${secondary ? ` and "${secondary.fullSentence}"` : ''}. Diagnose the situation, identify the key stakes, and propose justified operational recommendations.`
        : `[${sectionTitle}] Étude de cas pratique — Contexte : « ${chosen.fullSentence} »${secondary ? ` ainsi que « ${secondary.fullSentence} »` : ''}. Posez un diagnostic précis de la situation, identifiez les enjeux clés et formulez des recommandations argumentées.`;
    } else {
      prompt = isEn
        ? `[${sectionTitle}] Structured Development — Based on the section "${chosen.heading}" ("${chosen.fullSentence}"), write a structured and argued analysis explaining the mechanisms, causes, and implications of "${focusTopic}".`
        : `[${sectionTitle}] Développement structuré — En vous appuyant sur le chapitre « ${chosen.heading} » (« ${chosen.fullSentence} »), rédigez une analyse structurée et argumentée expliquant les mécanismes, les enjeux et la portée de « ${focusTopic} ».`;
    }

    const rubric = `Critères d'évaluation : 1) Exactitude des notions issues de « ${chosen.heading} » ; 2) Mobilisation de l'élément clé : ${focusTopic}${secondary ? ` et ${isMeaningfulSubject(secondary) ? secondary.subject : secondary.targetValue}` : ''} ; 3) Clarté de l'argumentation et rigueur de la démonstration.`;

    return {
      question: {
        id: makeId('eq'),
        questionType,
        prompt,
        points,
        difficulty,
        subject,
        chapter: chosen.heading || sectionTitle,
        classLevel,
        sourceType: 'document',
        sourceReference: chosen.reference,
        sourceExcerpt: chosen.fullSentence,
        explanation: `Éléments de réponse attendus d'après ${chosen.reference} : ${chosen.fullSentence}${secondary ? ` / ${secondary.fullSentence}` : ''}`,
        requiresManualGrading: true,
        structureJson: {
          subVariant: subVariant || 'standard',
          rubricGuidelines: rubric,
          expectedKeywords: [
            focusTopic,
            ...(secondary ? [isMeaningfulSubject(secondary) ? secondary.subject : secondary.targetValue] : []),
          ],
          minWords: 40,
          maxWords: 450,
          allowedExtensions: questionType === 'file_upload' ? ['.pdf', '.docx', '.png', '.jpg'] : undefined,
          maxFileSizeMb: questionType === 'file_upload' ? 10 : undefined,
        },
        choices: [],
      },
    };
  }

  // 7. FILL IN THE BLANK (TEXTE À TROUS — Guaranteed masked term, zero sentence duplication)
  if (questionType === 'fill_blank') {
    const basePool = candidatePool.length > 0 ? candidatePool : facts;
    const orderedPool = [
      ...basePool.filter((f) => f.kind === 'definition' || f.kind === 'date' || f.kind === 'number'),
      ...basePool.filter((f) => f.kind !== 'definition' && f.kind !== 'date' && f.kind !== 'number'),
    ];

    let chosenFact: ExtractedFact | null = null;
    let maskedSentence = '';
    let expectedAnswer = '';

    for (const candidate of orderedPool) {
      const possibleTerms: string[] = [];
      if (isMeaningfulSubject(candidate) && candidate.subject.length <= 45) {
        possibleTerms.push(candidate.subject);
      }
      if (
        (candidate.kind === 'date' || candidate.kind === 'number' || candidate.kind === 'key_statement') &&
        candidate.targetValue &&
        candidate.targetValue.length >= 2 &&
        candidate.targetValue.length <= 45
      ) {
        possibleTerms.push(candidate.targetValue);
      }
      const extractedKw = extractBestKeywordFromSentence(candidate.fullSentence);
      if (extractedKw) {
        possibleTerms.push(extractedKw);
      }

      for (const term of possibleTerms) {
        const cleanTerm = term.replace(/[.;,:!?]+$/, '').trim();
        if (cleanTerm.length < 2) continue;
        const attemptMask = ensureSentenceMasksAnswers(
          maskTermInSentence(candidate.fullSentence, cleanTerm),
          [cleanTerm]
        );
        if (
          attemptMask.includes('______') &&
          normalizeToken(attemptMask) !== normalizeToken(candidate.fullSentence) &&
          normalizeToken(cleanTerm) !== normalizeToken(candidate.fullSentence)
        ) {
          chosenFact = candidate;
          maskedSentence = attemptMask;
          expectedAnswer = cleanTerm;
          break;
        }
      }
      if (chosenFact) break;
    }

    if (!chosenFact || !maskedSentence.includes('______') || !expectedAnswer) {
      return {
        question: null,
        limitationReason:
          'Aucune phrase exploitable avec un terme clé masquable dans cette section pour un texte à trous.',
      };
    }

    markFactUsed(chosenFact);

    const templateText = maskedSentence.replace('______', `{{${expectedAnswer}}}`);

    const distractors = allDocumentFacts
      .map((f) => (isMeaningfulSubject(f) ? f.subject : f.targetValue))
      .map((s) => s.replace(/[.;,:!?]+$/, '').trim())
      .filter(
        (s) =>
          s.length >= 3 &&
          s.length <= 42 &&
          normalizeToken(s) !== normalizeToken(expectedAnswer) &&
          !maskedSentence.toLowerCase().includes(s.toLowerCase())
      )
      .slice(0, 3);
    const wordBank = wordBankEnabled
      ? Array.from(new Set([expectedAnswer, ...distractors]))
      : undefined;

    return {
      question: {
        id: makeId('eq'),
        questionType: 'fill_blank',
        // Clean instruction only — the masked sentence is rendered once in structureJson.templateText
        prompt: isEn
          ? `[${sectionTitle}] Complete the statement below by filling in the missing term:`
          : `[${sectionTitle}] Complétez l'énoncé ci-dessous en saisissant le terme manquant :`,
        points,
        difficulty,
        subject,
        chapter: chosenFact.heading || sectionTitle,
        classLevel,
        sourceType: 'document',
        sourceReference: chosenFact.reference,
        sourceExcerpt: chosenFact.fullSentence,
        explanation: isEn
          ? `Expected term: "${expectedAnswer}" (Source: ${chosenFact.fullSentence}).`
          : `Terme attendu : « ${expectedAnswer} » (Source : ${chosenFact.fullSentence}).`,
        requiresManualGrading: false,
        structureJson: {
          subVariant: subVariant || 'standard',
          templateText,
          wordBank,
          blanks: [
            {
              id: 'b1',
              label: isEn ? 'Missing term' : 'Terme manquant',
              acceptedAnswers: [expectedAnswer],
              caseSensitive: false,
            },
          ],
        },
        choices: [],
      },
    };
  }

  // 8. SHORT ANSWER (DÉFINITIONS / RÉPONSES COURTES / COMPRÉHENSION / JUSTIFICATION VRAI-FAUX)
  if (questionType === 'short_answer') {
    const defFacts = candidatePool.filter(
      (f) => f.kind === 'definition' && isMeaningfulSubject(f)
    );
    const chosen =
      (subVariant === 'definition_completion' || subVariant === 'definitions') && defFacts.length > 0
        ? defFacts[0]
        : candidatePool[0];
    markFactUsed(chosen);

    let prompt = '';
    let acceptedAnswers: string[] = [];
    let requiresManualReview = false;

    if (subVariant === 'justified_true_false') {
      const shouldNegate = usedFactIndices.size % 2 === 1;
      const statement = chosen.fullSentence;
      let displayed = statement;
      let isFalse = false;
      if (shouldNegate) {
        if (/\b(est|sont|permet|doit|peut|garantit|assure|vise|constitue|représente|désigne)\b/i.test(statement)) {
          const mutated = statement.replace(
            /\b(est|sont|permet|doit|peut|garantit|assure|vise|constitue|représente|désigne)\b/i,
            (m) => (/^[aeiouyéèê]/i.test(m) ? `n'${m} aucunement` : `ne ${m} aucunement`)
          );
          if (mutated !== statement) {
            displayed = mutated;
            isFalse = true;
          }
        } else if (/\b(is|are|was|were)\b/i.test(statement) && !/\b(is|are|was|were)\s+not\b/i.test(statement)) {
          const mutated = statement.replace(/\b(is|are|was|were)\b/i, (m) => `${m} not`);
          if (mutated !== statement) {
            displayed = mutated;
            isFalse = true;
          }
        } else if (/\b(allows|enables|ensures|guarantees|represents|means|requires|provides)\b/i.test(statement)) {
          const mutated = statement.replace(
            /\b(allows|enables|ensures|guarantees|represents|means|requires|provides)\b/i,
            (m) => `does not ${m.replace(/s$/, '')}`
          );
          if (mutated !== statement) {
            displayed = mutated;
            isFalse = true;
          }
        }
      }
      prompt = isEn
        ? `[${sectionTitle}] True or False with justification — State whether this statement is True or False and briefly justify using the course: "${displayed}"`
        : `[${sectionTitle}] Vrai ou Faux avec justification — Indiquez si l'énoncé suivant est Vrai ou Faux puis justifiez brièvement d'après le cours : « ${displayed} »`;
      const verdict = isFalse ? (isEn ? 'False' : 'Faux') : (isEn ? 'True' : 'Vrai');
      acceptedAnswers = [
        isEn
          ? `${verdict} — Justification: ${chosen.fullSentence}`
          : `${verdict} — Justification : ${chosen.fullSentence}`,
      ];
      requiresManualReview = true;
    } else if (
      (subVariant === 'definition_completion' || subVariant === 'definitions') &&
      chosen.kind === 'definition' &&
      isMeaningfulSubject(chosen)
    ) {
      const safeDef = ensureSentenceMasksAnswers(chosen.targetValue, [chosen.subject]);
      prompt = isEn
        ? `[${sectionTitle}] Definition — Which concept or technical term corresponds to the following definition: "${safeDef}"?`
        : `[${sectionTitle}] Définition — Quel terme ou concept du cours correspond à la définition suivante : « ${safeDef} » ?`;
      acceptedAnswers = [chosen.subject];
    } else if (subVariant === 'reading_comprehension') {
      if (isMeaningfulSubject(chosen) && chosen.targetValue) {
        const safeSubject = chosen.subject;
        prompt = isEn
          ? `[${sectionTitle}] Comprehension — Based on "${chosen.heading}", explain concisely what characterizes "${safeSubject}".`
          : `[${sectionTitle}] Compréhension — D'après le passage « ${chosen.heading} », expliquez brièvement ce qui caractérise « ${safeSubject} ».`;
        acceptedAnswers = [chosen.targetValue.replace(/[.;]+$/, '').trim()];
      } else {
        const kw =
          (chosen.targetValue && chosen.targetValue.length <= 45 ? chosen.targetValue : null) ||
          extractBestKeywordFromSentence(chosen.fullSentence) ||
          chosen.targetValue;
        const masked = ensureSentenceMasksAnswers(maskTermInSentence(chosen.fullSentence, kw), [kw]);
        prompt = isEn
          ? `[${sectionTitle}] Comprehension — Which key concept or term completes this statement from the course: "${masked.includes('______') ? masked : chosen.predicate}"?`
          : `[${sectionTitle}] Compréhension — Quel élément ou concept clé complète cet extrait du cours : « ${masked.includes('______') ? masked : chosen.predicate} » ?`;
        acceptedAnswers = [kw.replace(/[.;]+$/, '').trim()];
      }
      requiresManualReview = true;
    } else {
      // Standard short answer: NEVER use section.heading ("Généralités") as the concept and NEVER match prompt == answer
      if (isMeaningfulSubject(chosen) && chosen.kind === 'definition') {
        const safeDef = ensureSentenceMasksAnswers(chosen.targetValue, [chosen.subject]);
        prompt = isEn
          ? `[${sectionTitle}] Short Answer — Which exact term matches this description: "${safeDef}"?`
          : `[${sectionTitle}] Réponse courte — Quel terme exact correspond à la description suivante : « ${safeDef} » ?`;
        acceptedAnswers = [chosen.subject];
      } else if (isMeaningfulSubject(chosen) && chosen.kind === 'cause_purpose') {
        prompt = isEn
          ? `[${sectionTitle}] Short Answer — What is the role or objective of "${chosen.subject}" according to the course?`
          : `[${sectionTitle}] Réponse courte — Quel est le rôle ou l'objectif principal de « ${chosen.subject} » selon le cours ?`;
        acceptedAnswers = [`${chosen.predicate} ${chosen.targetValue}`.replace(/[.;]+$/, '').trim()];
        requiresManualReview = true;
      } else if (chosen.kind === 'enumeration' && isMeaningfulSubject(chosen)) {
        prompt = isEn
          ? `[${sectionTitle}] Short Answer — Name one key element associated with "${chosen.subject}" according to the course:`
          : `[${sectionTitle}] Réponse courte — Citez un élément clé associé à « ${chosen.subject} » selon le cours :`;
        acceptedAnswers = [chosen.targetValue.replace(/[.;]+$/, '').trim()];
      } else {
        let term =
          chosen.targetValue && chosen.targetValue.length <= 45
            ? chosen.targetValue.replace(/[.;]+$/, '').trim()
            : '';
        let masked = term
          ? ensureSentenceMasksAnswers(maskTermInSentence(chosen.fullSentence, term), [term])
          : '';
        if (!masked.includes('______')) {
          const kw = extractBestKeywordFromSentence(chosen.fullSentence);
          if (kw) {
            term = kw.replace(/[.;]+$/, '').trim();
            masked = ensureSentenceMasksAnswers(maskTermInSentence(chosen.fullSentence, term), [term]);
          }
        }
        if (masked.includes('______') && term) {
          prompt = isEn
            ? `[${sectionTitle}] Short Answer — Provide the exact missing term or value in this statement: "${masked}"`
            : `[${sectionTitle}] Réponse courte — Indiquez le terme ou la valeur exacte qui complète cet énoncé : « ${masked} »`;
          acceptedAnswers = [term];
        } else {
          const safeTopic = isMeaningfulSubject(chosen) ? chosen.subject : chosen.heading;
          prompt = isEn
            ? `[${sectionTitle}] Short Answer — Explain briefly the key point stated in the course regarding "${safeTopic}":`
            : `[${sectionTitle}] Réponse courte — Expliquez brièvement le point clé du cours concernant « ${safeTopic} » :`;
          acceptedAnswers = [chosen.fullSentence];
          requiresManualReview = true;
        }
      }
    }

    return {
      question: {
        id: makeId('eq'),
        questionType: 'short_answer',
        prompt,
        points,
        difficulty,
        subject,
        chapter: chosen.heading || sectionTitle,
        classLevel,
        sourceType: 'document',
        sourceReference: chosen.reference,
        sourceExcerpt: chosen.fullSentence,
        explanation: isEn
          ? `Expected answer (${chosen.reference}): ${acceptedAnswers[0]} — Source: "${chosen.fullSentence}".`
          : `Réponse attendue (${chosen.reference}) : ${acceptedAnswers[0]} — Source : « ${chosen.fullSentence} ».`,
        requiresManualGrading: false,
        structureJson: {
          subVariant: subVariant || 'standard',
          acceptedAnswers: Array.from(new Set(acceptedAnswers.filter(Boolean))),
          caseSensitive: false,
          requiresManualReview,
          rubricGuidelines: `Vérifier la mention de : ${acceptedAnswers[0]}`,
        },
        choices: [],
      },
    };
  }

  return { question: null };
}

// ============================================================================
// 4. FULL TEMPLATE-BASED EVALUATION GENERATOR & QUALITY VERIFIER
// ============================================================================

function mapPedagogicalLevelToDifficulty(
  pedLevel: TemplatePedagogicalLevel,
  distribution: DifficultyDistributionMode,
  questionIndex: number,
  totalInSection: number
): EvaluationDifficulty {
  if (pedLevel === 'beginner' || pedLevel === 'easy') {
    return distribution === 'advanced_majority' && questionIndex >= totalInSection / 2
      ? 'medium'
      : 'easy';
  }
  if (pedLevel === 'advanced' || pedLevel === 'expert') {
    return distribution === 'easy_majority' && questionIndex < totalInSection / 2
      ? 'medium'
      : 'hard';
  }
  const ratio = totalInSection > 1 ? questionIndex / totalInSection : 0.5;
  if (distribution === 'easy_majority') {
    if (ratio < 0.6) return 'easy';
    if (ratio < 0.85) return 'medium';
    return 'hard';
  }
  if (distribution === 'advanced_majority') {
    if (ratio < 0.2) return 'easy';
    if (ratio < 0.5) return 'medium';
    return 'hard';
  }
  if (ratio < 0.3) return 'easy';
  if (ratio < 0.75) return 'medium';
  return 'hard';
}

export async function generateEvaluationFromTemplateForOwner(
  ownerId: number,
  params: {
    templateId: string;
    title?: string;
    description?: string;
    subject?: string;
    classGroup?: string;
    durationMinutes?: number;
    maxScore?: number;
    passingScore?: number;
    pedagogicalLevel?: TemplatePedagogicalLevel;
    difficultyDistribution?: DifficultyDistributionMode;
    generalInstructions?: string;
    printStyle?: PrintableExamStyle;
    headerConfig?: Partial<PrintableHeaderConfig>;
    language?: 'fr' | 'en' | 'auto';
    sections?: Partial<ExamTemplateSection>[];
    simplifyDocumentIds?: string[];
    sourceDocumentIds?: string[];
    uploadedDocuments?: Array<{
      extractedText: string;
      originalFilename?: string;
      mimeType?: string;
      fileSize?: number;
      pageCount?: number;
      usedOcr?: boolean;
    }>;
    selectedCompositeSectionIds?: string[];
    chapterQuotas?: ChapterQuestionQuota[];
    saveAsDraftEvaluation?: boolean;
  }
): Promise<{
  evaluation?: EvaluationSummary;
  questions: EvaluationQuestionItem[];
  templateSnapshot: ExamTemplateSnapshot;
  qualityReport: TemplateGenerationQualityReport;
}> {
  await ensureEvaluationsDatabaseInitialized();

  const template = await getTemplateForTeacher(ownerId, params.templateId);
  if (!template) {
    throw new TemplateHttpError('Fiche d’épreuve introuvable.', 404, 'TEMPLATE_NOT_FOUND');
  }

  const docs = await resolveMultipleSourcesForOwner(ownerId, {
    simplifyDocumentIds: params.simplifyDocumentIds,
    sourceDocumentIds: params.sourceDocumentIds,
    uploadedDocuments: params.uploadedDocuments,
  });

  const configuredSections = (
    Array.isArray(params.sections) && params.sections.length > 0
      ? params.sections
      : template.sections
  ).map((s, idx) => normalizeTemplateSection(s, idx));

  if (configuredSections.length === 0) {
    throw new TemplateHttpError('Aucune section de questions configurée dans la fiche.', 400);
  }

  const pedagogicalLevel: TemplatePedagogicalLevel =
    params.pedagogicalLevel || template.defaultPedagogicalLevel || 'intermediate';
  const difficultyDistribution: DifficultyDistributionMode =
    params.difficultyDistribution || template.defaultDifficultyDistribution || 'balanced';
  const printStyle: PrintableExamStyle =
    params.printStyle || template.printStyle || 'classic_framed';
  const generalInstructions = String(
    params.generalInstructions !== undefined
      ? params.generalInstructions
      : template.generalInstructions
  ).trim();

  const headerConfig: PrintableHeaderConfig = {
    institutionName: String(
      params.headerConfig?.institutionName ?? template.headerConfig?.institutionName ?? ''
    ).trim(),
    institutionLogoUrl:
      params.headerConfig?.institutionLogoUrl !== undefined
        ? params.headerConfig.institutionLogoUrl
        : template.headerConfig?.institutionLogoUrl || null,
    academicYear: String(
      params.headerConfig?.academicYear ?? template.headerConfig?.academicYear ?? '2025-2026'
    ).trim(),
    showCandidateBox:
      params.headerConfig?.showCandidateBox ?? template.headerConfig?.showCandidateBox ?? true,
    showScoreBox:
      params.headerConfig?.showScoreBox ?? template.headerConfig?.showScoreBox ?? true,
    showGeneralInstructions:
      params.headerConfig?.showGeneralInstructions ??
      template.headerConfig?.showGeneralInstructions ??
      true,
  };

  // Filter sections based on selectedCompositeSectionIds or chapterQuotas
  const selectedComposites = new Set(
    Array.isArray(params.selectedCompositeSectionIds)
      ? params.selectedCompositeSectionIds.map((id) => String(id))
      : []
  );
  const quotaMap = new Map<string, number>();
  if (Array.isArray(params.chapterQuotas)) {
    for (const cq of params.chapterQuotas) {
      if (cq && cq.compositeId && Number(cq.questionCount) > 0) {
        quotaMap.set(String(cq.compositeId), Number(cq.questionCount));
      }
    }
  }

  const sectionPools: SectionFactPool[] = [];
  for (const doc of docs) {
    for (const sec of doc.parsedSections) {
      const compositeId = `${doc.id}::${sec.index}`;
      if (selectedComposites.size > 0 && !selectedComposites.has(compositeId)) {
        continue;
      }
      if (quotaMap.size > 0 && !quotaMap.has(compositeId)) {
        continue;
      }
      const facts = extractFactsFromSections([sec]);
      if (facts.length > 0) {
        sectionPools.push({
          docTitle: doc.originalFilename,
          sourceDocumentId: doc.id,
          compositeId,
          sectionHeading:
            docs.length > 1 ? `${doc.originalFilename} — ${sec.heading}` : sec.heading,
          sectionReference: sec.reference,
          facts,
        });
      }
    }
  }

  // Fallback to all document sections if filter left 0 facts
  if (sectionPools.length === 0) {
    for (const doc of docs) {
      for (const sec of doc.parsedSections) {
        const facts = extractFactsFromSections([sec]);
        if (facts.length > 0) {
          sectionPools.push({
            docTitle: doc.originalFilename,
            sourceDocumentId: doc.id,
            compositeId: `${doc.id}::${sec.index}`,
            sectionHeading:
              docs.length > 1 ? `${doc.originalFilename} — ${sec.heading}` : sec.heading,
            sectionReference: sec.reference,
            facts,
          });
        }
      }
    }
  }

  const allFacts = sectionPools.flatMap((sp) => sp.facts);
  if (allFacts.length === 0) {
    throw new TemplateHttpError(
      'Le document sélectionné ne contient pas suffisamment d’énoncés pédagogiques exploitables pour générer une épreuve.',
      400,
      'INSUFFICIENT_DOCUMENT_FACTS'
    );
  }

  const combinedRawText = docs.map((d) => d.extractedText).join('\n\n');
  const detectedLang: 'fr' | 'en' =
    params.language === 'en'
      ? 'en'
      : params.language === 'fr'
      ? 'fr'
      : /\b(the|and|with|from|which|what)\b/i.test(combinedRawText.slice(0, 600)) &&
        !/\b(le|la|les|des|dans|pour|avec)\b/i.test(combinedRawText.slice(0, 600))
      ? 'en'
      : 'fr';

  const usedFactIndices = new Set<number>();
  const usedPrompts: string[] = [];
  const generatedQuestions: Partial<EvaluationQuestionItem>[] = [];
  const warnings: string[] = [];
  const typeLimitations: TemplateGenerationQualityReport['typeLimitations'] = [];
  let deduplicatedCount = 0;

  const subject = String(
    params.subject ||
      (template.recommendedSubjects && template.recommendedSubjects[0]) ||
      template.recommendedSubject ||
      'Général'
  ).trim();
  const classGroup = String(params.classGroup || '').trim();

  // Track chapter quota remaining if teacher specified per-chapter quotas
  const remainingQuotaByComposite = new Map<string, number>(quotaMap);

  const pickFactsForNextQuestion = (): ExtractedFact[] => {
    if (remainingQuotaByComposite.size > 0) {
      for (const [compId, rem] of remainingQuotaByComposite.entries()) {
        if (rem > 0) {
          const poolMatch = sectionPools.find((sp) => sp.compositeId === compId);
          if (poolMatch && poolMatch.facts.length > 0) {
            remainingQuotaByComposite.set(compId, rem - 1);
            return poolMatch.facts;
          }
        }
      }
    }
    return allFacts;
  };

  for (const sec of configuredSections) {
    const requestedCount = sec.questionCount;
    let generatedInSection = 0;
    let lastLimitationReason: string | undefined;

    // For QCU / QCM / True-False, leverage Simplify Learn's generateQuizFromText first
    if (
      sec.questionType === 'qcu' ||
      sec.questionType === 'qcm' ||
      sec.questionType === 'true_false'
    ) {
      const quizMode =
        sec.questionType === 'qcm'
          ? 'mcq_multiple'
          : sec.questionType === 'true_false'
          ? 'true_false'
          : 'mcq';

      const quizResult = generateQuizFromText({
        rawText: combinedRawText,
        documentTitle: docs[0].originalFilename,
        questionCount: Math.min(30, requestedCount + 4),
        difficulty: sec.difficulty || 'medium',
        questionTypeMode: quizMode,
        language: detectedLang,
        excludePrompts: usedPrompts,
      });

      for (const gq of quizResult.questions) {
        if (generatedInSection >= requestedCount) break;

        // Check duplicate similarity
        const isDup = usedPrompts.some(
          (prev) => computeJaccardSimilarity(prev, gq.prompt) >= 0.78
        );
        if (isDup) {
          deduplicatedCount++;
          continue;
        }
        usedPrompts.push(gq.prompt);

        const qDiff = mapPedagogicalLevelToDifficulty(
          pedagogicalLevel,
          difficultyDistribution,
          generatedInSection,
          requestedCount
        );

        const isJustifiedTf =
          sec.questionType === 'true_false' && sec.subVariant === 'justified_true_false';

        const promptText = isJustifiedTf
          ? `[${sec.title}] Vrai ou Faux (Justifiez votre réponse) — ${gq.prompt}`
          : `[${sec.title}] ${gq.prompt}`;

        generatedQuestions.push({
          id: makeId('eq'),
          questionType: sec.questionType,
          prompt: promptText,
          points: sec.pointsPerQuestion,
          difficulty: qDiff,
          subject,
          chapter: gq.sourceReference || sec.title,
          classLevel: classGroup,
          sourceType: 'document',
          sourceReference: gq.sourceReference || docs[0].originalFilename,
          sourceExcerpt: gq.sourceExcerpt,
          explanation: gq.explanation,
          requiresManualGrading: isJustifiedTf,
          structureJson: {
            subVariant: sec.subVariant || 'standard',
            justificationRequired: isJustifiedTf,
            rubricGuidelines: isJustifiedTf
              ? `1er point : choix Vrai/Faux exact. Justification attendue d'après le cours : ${gq.explanation}`
              : undefined,
          },
          choices: gq.options.map((opt, cIdx) => ({
            id: makeId('ec'),
            questionId: '',
            position: cIdx,
            choiceText: opt.optionText,
            isCorrect: opt.isCorrect,
            weight: 1,
          })),
        });
        generatedInSection++;
      }

      if (generatedInSection < requestedCount) {
        lastLimitationReason =
          quizResult.documentStats.warningMessage ||
          'Nombre limité de faits distincts dans le document pour ce type de question.';
      }
    } else {
      // Specialized builder for fill_blank, short_answer, essay, matching, ordering, table_question, numeric, visual
      for (let qIdx = 0; qIdx < requestedCount; qIdx++) {
        const qDiff = mapPedagogicalLevelToDifficulty(
          pedagogicalLevel,
          difficultyDistribution,
          qIdx,
          requestedCount
        );
        const targetFacts = pickFactsForNextQuestion();
        const built = buildSpecializedQuestionFromFacts({
          questionType: sec.questionType,
          subVariant: sec.subVariant,
          wordBankEnabled: sec.wordBankEnabled,
          sectionTitle: sec.title,
          difficulty: qDiff,
          points: sec.pointsPerQuestion,
          subject,
          classLevel: classGroup,
          language: detectedLang,
          facts: targetFacts,
          allDocumentFacts: allFacts,
          usedFactIndices,
          usedPromptFingerprints: new Set(usedPrompts),
        });

        if (!built.question) {
          lastLimitationReason =
            built.limitationReason ||
            `Le document ne contient pas assez d'éléments pour générer toutes les questions de la section « ${sec.title} ».`;
          break;
        }

        const candidatePrompt = String(built.question.prompt || '');
        const isDup = usedPrompts.some(
          (prev) => computeJaccardSimilarity(prev, candidatePrompt) >= 0.85
        );
        if (isDup && allFacts.length > requestedCount) {
          deduplicatedCount++;
        }
        usedPrompts.push(candidatePrompt);
        generatedQuestions.push(built.question);
        generatedInSection++;
      }
    }

    if (generatedInSection < requestedCount) {
      const reason =
        lastLimitationReason ||
        `Seulement ${generatedInSection} question(s) sur ${requestedCount} ont pu être générées pour « ${sec.title} » à partir des faits vérifiés du document.`;
      typeLimitations.push({
        sectionTitle: sec.title,
        requestedType: sec.questionType,
        requestedCount,
        generatedCount: generatedInSection,
        reason,
      });
      warnings.push(`${sec.title} (${sec.questionType}) : ${reason}`);
    }
  }

  if (generatedQuestions.length === 0) {
    throw new TemplateHttpError(
      warnings[0] ||
        'Aucune question compatible avec le modèle choisi n’a pu être extraite de ce document. Essayez une autre fiche ou un document plus complet.',
      400,
      'ZERO_QUESTIONS_GENERATED'
    );
  }

  const totalRequestedCount = configuredSections.reduce((sum, s) => sum + s.questionCount, 0);
  const templateSnapshot: ExamTemplateSnapshot = {
    templateId: template.id,
    templateName: template.name,
    templateCode: template.code,
    category: template.category,
    pedagogicalLevel,
    difficultyDistribution,
    generalInstructions,
    printStyle,
    headerConfig,
    sections: configuredSections,
    sourceDocumentIds: docs.map((d) => d.id),
    sourceDocumentTitles: docs.map((d) => d.originalFilename),
    appliedAt: new Date().toISOString(),
  };

  const qualityReport: TemplateGenerationQualityReport = {
    requestedQuestionCount: totalRequestedCount,
    generatedQuestionCount: generatedQuestions.length,
    deduplicatedCount,
    allQuestionsVerifiedFromSource: true,
    warnings,
    typeLimitations,
  };

  const evalTitle = String(
    params.title || `${template.name} — ${docs[0].originalFilename.replace(/\.[^.]+$/, '')}`
  ).trim();
  const evalDescription = String(
    params.description || `${template.pedagogicalObjective} (Source : ${docs.map((d) => d.originalFilename).join(', ')})`
  ).trim();
  const durationMinutes = Math.max(
    5,
    Number(params.durationMinutes ?? template.defaultDurationMinutes ?? 60)
  );
  const maxScore = Math.max(
    1,
    Number(params.maxScore ?? template.defaultMaxScore ?? 20)
  );

  if (params.saveAsDraftEvaluation !== false) {
    const created = await createEvaluationForOwner(ownerId, {
      title: evalTitle,
      description: evalDescription,
      subject,
      classGroup,
      sourceDocumentId: docs[0].id,
      templateId: template.id,
      templateSnapshot,
      durationMinutes,
      maxScore,
      passingScore: params.passingScore ?? maxScore / 2,
      questions: generatedQuestions,
    });

    return {
      evaluation: created.evaluation,
      questions: created.questions,
      templateSnapshot,
      qualityReport,
    };
  }

  return {
    questions: generatedQuestions as EvaluationQuestionItem[],
    templateSnapshot,
    qualityReport,
  };
}

// ============================================================================
// 5. SINGLE-QUESTION REGENERATION FROM SOURCE DOCUMENT
// ============================================================================

export async function regenerateSingleQuestionFromSourceForOwner(
  ownerId: number,
  params: {
    sourceDocumentId?: string;
    simplifyDocumentId?: string;
    questionType: EvaluationQuestionType;
    subVariant?: ExamTemplateSection['subVariant'];
    sectionTitle?: string;
    difficulty?: EvaluationDifficulty;
    points?: number;
    subject?: string;
    classLevel?: string;
    excludePrompts?: string[];
  }
): Promise<{ question: EvaluationQuestionItem }> {
  await ensureEvaluationsDatabaseInitialized();

  const docs = await resolveMultipleSourcesForOwner(ownerId, {
    sourceDocumentIds: params.sourceDocumentId ? [params.sourceDocumentId] : undefined,
    simplifyDocumentIds: params.simplifyDocumentId ? [params.simplifyDocumentId] : undefined,
  });

  const doc = docs[0];
  const allFacts = doc.extractedFacts;
  if (allFacts.length === 0) {
    throw new TemplateHttpError(
      'Ce document ne contient pas assez de faits pédagogiques pour régénérer une question.',
      400
    );
  }

  const excludePrompts = Array.isArray(params.excludePrompts)
    ? params.excludePrompts.map((p) => String(p))
    : [];
  const sectionTitle = String(params.sectionTitle || 'Partie').trim();
  const difficulty: EvaluationDifficulty = params.difficulty || 'medium';
  const points = Math.max(0.25, Number(params.points ?? 1));
  const subject = String(params.subject || '').trim();
  const classLevel = String(params.classLevel || '').trim();

  if (
    params.questionType === 'qcu' ||
    params.questionType === 'qcm' ||
    params.questionType === 'true_false'
  ) {
    const quizMode =
      params.questionType === 'qcm'
        ? 'mcq_multiple'
        : params.questionType === 'true_false'
        ? 'true_false'
        : 'mcq';

    const generated = generateQuizFromText({
      rawText: doc.extractedText,
      documentTitle: doc.originalFilename,
      questionCount: 5,
      difficulty,
      questionTypeMode: quizMode,
      language: 'auto',
      excludePrompts,
    });

    const gq =
      generated.questions.find(
        (q) => !excludePrompts.some((ex) => computeJaccardSimilarity(ex, q.prompt) >= 0.78)
      ) || generated.questions[0];

    if (!gq) {
      throw new TemplateHttpError(
        'Impossible de générer une nouvelle variante distincte à partir de ce document.',
        400
      );
    }

    const isJustifiedTf =
      params.questionType === 'true_false' && params.subVariant === 'justified_true_false';
    const qId = makeId('eq');

    return {
      question: {
        id: qId,
        evaluationId: 'regenerated',
        position: 0,
        questionType: params.questionType,
        prompt: isJustifiedTf
          ? `[${sectionTitle}] Vrai ou Faux (Justifiez votre réponse) — ${gq.prompt}`
          : gq.prompt,
        points,
        difficulty,
        subject,
        chapter: gq.sourceReference || doc.originalFilename,
        classLevel,
        sourceType: 'document',
        sourceReference: gq.sourceReference || doc.originalFilename,
        sourceExcerpt: gq.sourceExcerpt,
        explanation: gq.explanation,
        requiresManualGrading: isJustifiedTf,
        structureJson: {
          subVariant: params.subVariant || 'standard',
          justificationRequired: isJustifiedTf,
        },
        choices: gq.options.map((opt, idx) => ({
          id: makeId('ec'),
          questionId: qId,
          position: idx,
          choiceText: opt.optionText,
          isCorrect: opt.isCorrect,
          weight: 1,
        })),
      },
    };
  }

  // Pick facts not yet used in excludePrompts
  const unusedFacts = allFacts.filter(
    (f) => !excludePrompts.some((ex) => ex.toLowerCase().includes(f.subject.toLowerCase()))
  );
  const poolToUse = unusedFacts.length > 0 ? unusedFacts : allFacts;

  const built = buildSpecializedQuestionFromFacts({
    questionType: params.questionType,
    subVariant: params.subVariant,
    sectionTitle,
    difficulty,
    points,
    subject,
    classLevel,
    language: 'fr',
    facts: poolToUse,
    allDocumentFacts: allFacts,
    usedFactIndices: new Set<number>(),
    usedPromptFingerprints: new Set(excludePrompts),
  });

  if (!built.question) {
    throw new TemplateHttpError(
      built.limitationReason ||
        'Impossible de régénérer ce type de question à partir du document source.',
      400
    );
  }

  const qId = String(built.question.id || makeId('eq'));
  return {
    question: {
      id: qId,
      evaluationId: 'regenerated',
      position: 0,
      questionType: params.questionType,
      prompt: String(built.question.prompt || ''),
      points,
      difficulty,
      subject,
      chapter: String(built.question.chapter || sectionTitle),
      classLevel,
      sourceType: 'document',
      sourceReference: String(built.question.sourceReference || doc.originalFilename),
      sourceExcerpt: String(built.question.sourceExcerpt || ''),
      explanation: String(built.question.explanation || ''),
      requiresManualGrading: Boolean(built.question.requiresManualGrading),
      structureJson: (built.question.structureJson || {}) as QuestionStructureData,
      mediaUrl: built.question.mediaUrl || null,
      mediaCaption: built.question.mediaCaption || null,
      choices: (built.question.choices || []).map((c, idx) => ({
        id: String(c.id || makeId('ec')),
        questionId: qId,
        position: idx,
        choiceText: String(c.choiceText || ''),
        isCorrect: Boolean(c.isCorrect),
        matchTarget: c.matchTarget || null,
        weight: Number(c.weight ?? 1),
      })),
    },
  };
}
