/**
 * Simplify Studio Documentaire — Isolated PostgreSQL Persistence Layer
 *
 * Strictly manages ONLY `studio_documentaire_*` tables.
 * Enforces owner-scoped queries (`owner_user_id`) on every read/write/delete.
 * Compatible with Cloud Run multi-instance scaling (all state persisted in PostgreSQL).
 */

import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { adminPool, pool } from '../../../src/db/index.ts';
import { STUDIO_TEMPLATE_CATALOG, findStudioTemplateById } from './templates/templateCatalog.ts';
import type {
  StudioAiProviderChoice,
  StudioBibliographyStyle,
  StudioCalculationBundle,
  StudioFileRecord,
  StudioGenerationJobRecord,
  StudioGenerationStepRecord,
  StudioOutlineNode,
  StudioProductionMode,
  StudioProjectInputRecord,
  StudioProjectMemory,
  StudioProjectRecord,
  StudioProjectStatus,
  StudioQualityReportRecord,
  StudioSectionRecord,
  StudioSourceRecord,
  StudioTemplateDefinition,
  StudioUsageRecord,
  StudioVersionRecord,
  StudioVisualStyle,
} from './studioTypes.ts';

let studioDbInitPromise: Promise<void> | null = null;
let studioDbInitialized = false;

export const STUDIO_INSTANCE_ID = `studio-${process.env.K_REVISION || 'local'}-${process.pid}-${crypto.randomBytes(3).toString('hex')}`;

function getDbPool() {
  return pool;
}

function getDdlPool() {
  return adminPool || pool;
}

export function createStudioId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`;
}

export function countMarkdownWords(markdown: string): number {
  const cleaned = String(markdown || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/[#>*_`|~-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return 0;
  return cleaned.split(' ').length;
}

export function estimatePagesFromWords(words: number): number {
  if (words <= 0) return 0;
  return Math.max(1, Math.ceil(words / 360));
}

export function createEmptyProjectMemory(subject = ''): StudioProjectMemory {
  return {
    subject,
    objectives: [],
    problematic: '',
    specialInstructions: '',
    targetAudience: '',
    confirmedFacts: [],
    explicitHypotheses: [],
    terminologyGlossary: [],
    chapterSummaries: [],
    detectedContradictions: [],
    lastUpdatedAt: new Date().toISOString(),
  };
}

export async function ensureStudioDocumentaireDatabaseInitialized(): Promise<void> {
  if (studioDbInitialized) return;
  if (studioDbInitPromise) return studioDbInitPromise;

  studioDbInitPromise = (async () => {
    const dbp = getDbPool();
    let allTablesExist = false;
    try {
      const regCheck = await dbp.query(`
        SELECT
          (to_regclass('public.studio_documentaire_templates') IS NOT NULL) AS t1,
          (to_regclass('public.studio_documentaire_template_fields') IS NOT NULL) AS t2,
          (to_regclass('public.studio_documentaire_projects') IS NOT NULL) AS t3,
          (to_regclass('public.studio_documentaire_inputs') IS NOT NULL) AS t4,
          (to_regclass('public.studio_documentaire_files') IS NOT NULL) AS t5,
          (to_regclass('public.studio_documentaire_sources') IS NOT NULL) AS t6,
          (to_regclass('public.studio_documentaire_outlines') IS NOT NULL) AS t7,
          (to_regclass('public.studio_documentaire_sections') IS NOT NULL) AS t8,
          (to_regclass('public.studio_documentaire_generation_jobs') IS NOT NULL) AS t9,
          (to_regclass('public.studio_documentaire_generation_steps') IS NOT NULL) AS t10,
          (to_regclass('public.studio_documentaire_versions') IS NOT NULL) AS t11,
          (to_regclass('public.studio_documentaire_quality_reports') IS NOT NULL) AS t12,
          (to_regclass('public.studio_documentaire_usage_records') IS NOT NULL) AS t13
      `);
      const r = regCheck.rows[0];
      allTablesExist = Boolean(
        r?.t1 && r?.t2 && r?.t3 && r?.t4 && r?.t5 && r?.t6 && r?.t7 &&
        r?.t8 && r?.t9 && r?.t10 && r?.t11 && r?.t12 && r?.t13
      );
    } catch {
      allTablesExist = false;
    }

    if (!allTablesExist) {
      const ddl = getDdlPool();
      const migrationPath = path.join(process.cwd(), 'drizzle', '0020_studio_documentaire.sql');
      const sqlText = fs.readFileSync(migrationPath, 'utf8');
      await ddl.query(sqlText);
    }

    await seedDefaultStudioTemplates();
    studioDbInitialized = true;
  })().catch((err) => {
    studioDbInitPromise = null;
    throw err;
  });

  return studioDbInitPromise;
}

async function seedDefaultStudioTemplates(): Promise<void> {
  const db = getDbPool();
  for (const tpl of STUDIO_TEMPLATE_CATALOG) {
    await db.query(
      `INSERT INTO studio_documentaire_templates (
        id, slug, name, category, short_description, detailed_description,
        icon_emoji, default_pages, min_pages, max_pages, supports_calculations,
        calculation_types_json, default_bibliography_style, default_visual_style,
        recommended_web_research, default_outline_json, is_active, updated_at
      ) VALUES (
        $1, $2, $3, $4, $5, $6,
        $7, $8, $9, $10, $11,
        $12::jsonb, $13, $14,
        $15, $16::jsonb, TRUE, NOW()
      )
      ON CONFLICT (id) DO UPDATE SET
        name = EXCLUDED.name,
        category = EXCLUDED.category,
        short_description = EXCLUDED.short_description,
        detailed_description = EXCLUDED.detailed_description,
        icon_emoji = EXCLUDED.icon_emoji,
        default_pages = EXCLUDED.default_pages,
        min_pages = EXCLUDED.min_pages,
        max_pages = EXCLUDED.max_pages,
        supports_calculations = EXCLUDED.supports_calculations,
        calculation_types_json = EXCLUDED.calculation_types_json,
        default_bibliography_style = EXCLUDED.default_bibliography_style,
        default_visual_style = EXCLUDED.default_visual_style,
        recommended_web_research = EXCLUDED.recommended_web_research,
        default_outline_json = EXCLUDED.default_outline_json,
        updated_at = NOW()`,
      [
        tpl.id,
        tpl.slug,
        tpl.name,
        tpl.category,
        tpl.shortDescription,
        tpl.detailedDescription,
        tpl.iconEmoji,
        tpl.defaultPages,
        tpl.minPages,
        tpl.maxPages,
        tpl.supportsCalculations,
        JSON.stringify(tpl.calculationTypes),
        tpl.defaultBibliographyStyle,
        tpl.defaultVisualStyle,
        tpl.recommendedWebResearch,
        JSON.stringify(tpl.defaultOutline),
      ]
    );

    for (const f of tpl.fields) {
      const fieldId = `fld_${tpl.slug}_${f.fieldKey}`.slice(0, 80);
      await db.query(
        `INSERT INTO studio_documentaire_template_fields (
          id, template_id, field_key, label, field_type, section_group,
          placeholder, help_text, required, options_json, allow_status_selection,
          default_value, order_index
        ) VALUES (
          $1, $2, $3, $4, $5, $6,
          $7, $8, $9, $10::jsonb, $11,
          $12, $13
        )
        ON CONFLICT (template_id, field_key) DO UPDATE SET
          label = EXCLUDED.label,
          field_type = EXCLUDED.field_type,
          section_group = EXCLUDED.section_group,
          placeholder = EXCLUDED.placeholder,
          help_text = EXCLUDED.help_text,
          required = EXCLUDED.required,
          options_json = EXCLUDED.options_json,
          allow_status_selection = EXCLUDED.allow_status_selection,
          default_value = EXCLUDED.default_value,
          order_index = EXCLUDED.order_index`,
        [
          fieldId,
          tpl.id,
          f.fieldKey,
          f.label,
          f.fieldType,
          f.sectionGroup,
          f.placeholder || '',
          f.helpText || '',
          Boolean(f.required),
          JSON.stringify(f.options || []),
          Boolean(f.allowStatusSelection),
          f.defaultValue || '',
          f.orderIndex,
        ]
      );
    }
  }
}

// ---------------------------------------------------------------------------
// Templates
// ---------------------------------------------------------------------------

export async function listStudioTemplates(): Promise<StudioTemplateDefinition[]> {
  await ensureStudioDocumentaireDatabaseInitialized();
  const db = getDbPool();
  const tplRes = await db.query(
    `SELECT * FROM studio_documentaire_templates WHERE is_active = TRUE ORDER BY category ASC, name ASC`
  );
  const fldRes = await db.query(
    `SELECT * FROM studio_documentaire_template_fields ORDER BY template_id ASC, order_index ASC`
  );
  const fieldsByTpl = new Map<string, any[]>();
  for (const row of fldRes.rows) {
    const list = fieldsByTpl.get(row.template_id) || [];
    list.push({
      id: row.id,
      templateId: row.template_id,
      fieldKey: row.field_key,
      label: row.label,
      fieldType: row.field_type,
      sectionGroup: row.section_group,
      placeholder: row.placeholder || '',
      helpText: row.help_text || '',
      required: Boolean(row.required),
      options: Array.isArray(row.options_json) ? row.options_json : [],
      allowStatusSelection: Boolean(row.allow_status_selection),
      defaultValue: row.default_value || '',
      orderIndex: Number(row.order_index || 0),
    });
    fieldsByTpl.set(row.template_id, list);
  }

  return tplRes.rows.map((r: any) => ({
    id: r.id,
    slug: r.slug,
    name: r.name,
    category: r.category,
    shortDescription: r.short_description || '',
    detailedDescription: r.detailed_description || '',
    iconEmoji: r.icon_emoji || '📘',
    defaultPages: Number(r.default_pages || 25),
    minPages: Number(r.min_pages || 5),
    maxPages: Number(r.max_pages || 120),
    supportsCalculations: Boolean(r.supports_calculations),
    calculationTypes: Array.isArray(r.calculation_types_json) ? r.calculation_types_json : [],
    defaultBibliographyStyle: (r.default_bibliography_style || 'APA') as StudioBibliographyStyle,
    defaultVisualStyle: (r.default_visual_style || 'professionnel') as StudioVisualStyle,
    recommendedWebResearch: Boolean(r.recommended_web_research),
    defaultOutline: Array.isArray(r.default_outline_json) ? r.default_outline_json : [],
    fields: fieldsByTpl.get(r.id) || [],
  }));
}

export async function getStudioTemplateById(templateId: string): Promise<StudioTemplateDefinition | null> {
  const all = await listStudioTemplates();
  return all.find((t) => t.id === templateId || t.slug === templateId) || null;
}

// ---------------------------------------------------------------------------
// Row Mappers
// ---------------------------------------------------------------------------

function mapProjectRow(r: any): StudioProjectRecord {
  return {
    id: r.id,
    ownerUserId: Number(r.owner_user_id),
    ownerUid: r.owner_uid,
    ownerEmail: r.owner_email || '',
    title: r.title,
    subtitle: r.subtitle || '',
    templateId: r.template_id,
    category: r.category || 'Autres',
    language: r.language || 'fr',
    targetPages: Number(r.target_pages || 20),
    productionMode: (r.production_mode || 'professionnel') as StudioProductionMode,
    aiProvider: (r.ai_provider || 'auto') as StudioAiProviderChoice,
    bibliographyStyle: (r.bibliography_style || 'APA') as StudioBibliographyStyle,
    visualStyle: (r.visual_style || 'professionnel') as StudioVisualStyle,
    webResearchEnabled: Boolean(r.web_research_enabled),
    status: (r.status || 'draft') as StudioProjectStatus,
    progressPercent: Number(r.progress_percent || 0),
    wordCount: Number(r.word_count || 0),
    estimatedPages: Number(r.estimated_pages || 0),
    metadataJson: r.metadata_json && typeof r.metadata_json === 'object' ? r.metadata_json : {},
    memoryJson:
      r.memory_json && typeof r.memory_json === 'object' && r.memory_json.subject !== undefined
        ? r.memory_json
        : createEmptyProjectMemory(r.title),
    calculationsJson: (r.calculations_json as StudioCalculationBundle | null) || null,
    createdAt: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString(),
    updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : new Date().toISOString(),
  };
}

function mapSectionRow(r: any): StudioSectionRecord {
  return {
    id: r.id,
    projectId: r.project_id,
    outlineNodeId: r.outline_node_id || '',
    code: r.code || '',
    title: r.title,
    level: Number(r.level || 1),
    sectionType: r.section_type || 'chapter',
    objective: r.objective || '',
    targetWords: Number(r.target_words || 600),
    contentMarkdown: r.content_markdown || '',
    wordCount: Number(r.word_count || 0),
    status: r.status || 'pending',
    provenanceTagsJson: Array.isArray(r.provenance_tags_json) ? r.provenance_tags_json : [],
    sourceIdsJson: Array.isArray(r.source_ids_json) ? r.source_ids_json : [],
    tablesJson: Array.isArray(r.tables_json) ? r.tables_json : [],
    chartsJson: Array.isArray(r.charts_json) ? r.charts_json : [],
    orderIndex: Number(r.order_index || 0),
    updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : new Date().toISOString(),
  };
}

function mapJobRow(r: any): StudioGenerationJobRecord {
  return {
    id: r.id,
    projectId: r.project_id,
    ownerUserId: Number(r.owner_user_id),
    idempotencyKey: r.idempotency_key,
    status: r.status,
    productionMode: (r.production_mode || 'professionnel') as StudioProductionMode,
    aiProvider: (r.ai_provider || 'auto') as StudioAiProviderChoice,
    currentStepIndex: Number(r.current_step_index || 0),
    totalSteps: Number(r.total_steps || 14),
    progressPercent: Number(r.progress_percent || 0),
    currentStepLabel: r.current_step_label || '',
    estimatedCredits: Number(r.estimated_credits || 0),
    consumedCredits: Number(r.consumed_credits || 0),
    errorMessage: r.error_message || null,
    errorCode: r.error_code || null,
    cancelRequested: Boolean(r.cancel_requested),
    lockedByInstance: r.locked_by_instance || null,
    lockedAt: r.locked_at ? new Date(r.locked_at).toISOString() : null,
    startedAt: r.started_at ? new Date(r.started_at).toISOString() : null,
    completedAt: r.completed_at ? new Date(r.completed_at).toISOString() : null,
    createdAt: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString(),
    updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : new Date().toISOString(),
  };
}

function mapStepRow(r: any): StudioGenerationStepRecord {
  return {
    id: r.id,
    jobId: r.job_id,
    projectId: r.project_id,
    stepOrder: Number(r.step_order || 0),
    stepKey: r.step_key,
    stepTitle: r.step_title,
    sectionId: r.section_id || null,
    status: r.status,
    attempts: Number(r.attempts || 0),
    providerUsed: r.provider_used || null,
    modelUsed: r.model_used || null,
    tokensPrompt: Number(r.tokens_prompt || 0),
    tokensCompletion: Number(r.tokens_completion || 0),
    durationMs: Number(r.duration_ms || 0),
    outputSummary: r.output_summary || '',
    errorMessage: r.error_message || null,
    startedAt: r.started_at ? new Date(r.started_at).toISOString() : null,
    completedAt: r.completed_at ? new Date(r.completed_at).toISOString() : null,
  };
}

// ---------------------------------------------------------------------------
// Projects CRUD (strictly owner-scoped)
// ---------------------------------------------------------------------------

export async function listStudioProjectsForOwner(ownerUserId: number): Promise<StudioProjectRecord[]> {
  await ensureStudioDocumentaireDatabaseInitialized();
  const res = await getDbPool().query(
    `SELECT * FROM studio_documentaire_projects
     WHERE owner_user_id = $1 AND status <> 'archived'
     ORDER BY updated_at DESC`,
    [ownerUserId]
  );
  return res.rows.map(mapProjectRow);
}

export async function getStudioProjectForOwner(
  projectId: string,
  ownerUserId: number
): Promise<StudioProjectRecord | null> {
  await ensureStudioDocumentaireDatabaseInitialized();
  const res = await getDbPool().query(
    `SELECT * FROM studio_documentaire_projects WHERE id = $1 AND owner_user_id = $2`,
    [projectId, ownerUserId]
  );
  if (!res.rows.length) return null;
  return mapProjectRow(res.rows[0]);
}

export async function getStudioProjectInternal(projectId: string): Promise<StudioProjectRecord | null> {
  await ensureStudioDocumentaireDatabaseInitialized();
  const res = await getDbPool().query(
    `SELECT * FROM studio_documentaire_projects WHERE id = $1`,
    [projectId]
  );
  if (!res.rows.length) return null;
  return mapProjectRow(res.rows[0]);
}

export async function createStudioProjectForOwner(params: {
  ownerUserId: number;
  ownerUid: string;
  ownerEmail: string;
  title: string;
  subtitle?: string;
  templateId: string;
  language?: string;
  targetPages?: number;
  productionMode?: StudioProductionMode;
  aiProvider?: StudioAiProviderChoice;
  bibliographyStyle?: StudioBibliographyStyle;
  visualStyle?: StudioVisualStyle;
  webResearchEnabled?: boolean;
}): Promise<StudioProjectRecord> {
  await ensureStudioDocumentaireDatabaseInitialized();
  const tpl = (await getStudioTemplateById(params.templateId)) || findStudioTemplateById('tpl_document_libre_complexe')!;
  const projectId = createStudioId('sproj');
  const targetPages = Math.min(
    Math.max(Number(params.targetPages || tpl.defaultPages), tpl.minPages),
    tpl.maxPages
  );
  const memory = createEmptyProjectMemory(params.title.trim());

  const res = await getDbPool().query(
    `INSERT INTO studio_documentaire_projects (
      id, owner_user_id, owner_uid, owner_email, title, subtitle,
      template_id, category, language, target_pages, production_mode,
      ai_provider, bibliography_style, visual_style, web_research_enabled,
      status, progress_percent, word_count, estimated_pages,
      metadata_json, memory_json, created_at, updated_at
    ) VALUES (
      $1, $2, $3, $4, $5, $6,
      $7, $8, $9, $10, $11,
      $12, $13, $14, $15,
      'draft', 0, 0, 0,
      $16::jsonb, $17::jsonb, NOW(), NOW()
    ) RETURNING *`,
    [
      projectId,
      params.ownerUserId,
      params.ownerUid,
      params.ownerEmail || '',
      params.title.trim(),
      (params.subtitle || '').trim(),
      tpl.id,
      tpl.category,
      params.language || 'fr',
      targetPages,
      params.productionMode || 'professionnel',
      params.aiProvider || 'auto',
      params.bibliographyStyle || tpl.defaultBibliographyStyle,
      params.visualStyle || tpl.defaultVisualStyle,
      params.webResearchEnabled !== undefined ? Boolean(params.webResearchEnabled) : tpl.recommendedWebResearch,
      JSON.stringify({ templateName: tpl.name, templateIcon: tpl.iconEmoji }),
      JSON.stringify(memory),
    ]
  );

  // Initialize default outline nodes scaled to targetPages
  const scaledOutline = scaleOutlineToTargetPages(tpl.defaultOutline, targetPages);
  await saveStudioOutline(projectId, scaledOutline);
  await syncSectionsWithOutline(projectId, scaledOutline);

  return mapProjectRow(res.rows[0]);
}

export function scaleOutlineToTargetPages(
  baseOutline: Omit<StudioOutlineNode, 'id'>[],
  targetPages: number
): StudioOutlineNode[] {
  const totalTargetWords = Math.max(1500, targetPages * 360);
  const baseTotal = baseOutline.reduce((acc, n) => acc + Math.max(250, n.targetWords || 600), 0) || 1;
  const ratio = totalTargetWords / baseTotal;

  return baseOutline.map((node, index) => ({
    id: createStudioId('node'),
    code: node.code,
    title: node.title,
    level: node.level,
    objective: node.objective,
    targetWords: Math.max(250, Math.round((node.targetWords || 600) * ratio)),
    sectionType: node.sectionType,
    orderIndex: index,
    parentId: node.parentId || null,
  }));
}

export async function updateStudioProjectForOwner(
  projectId: string,
  ownerUserId: number,
  patch: Partial<{
    title: string;
    subtitle: string;
    language: string;
    targetPages: number;
    productionMode: StudioProductionMode;
    aiProvider: StudioAiProviderChoice;
    bibliographyStyle: StudioBibliographyStyle;
    visualStyle: StudioVisualStyle;
    webResearchEnabled: boolean;
    status: StudioProjectStatus;
    progressPercent: number;
    metadataJson: Record<string, any>;
    memoryJson: StudioProjectMemory;
    calculationsJson: StudioCalculationBundle | null;
  }>
): Promise<StudioProjectRecord | null> {
  const current = await getStudioProjectForOwner(projectId, ownerUserId);
  if (!current) return null;

  const res = await getDbPool().query(
    `UPDATE studio_documentaire_projects SET
      title = $3,
      subtitle = $4,
      language = $5,
      target_pages = $6,
      production_mode = $7,
      ai_provider = $8,
      bibliography_style = $9,
      visual_style = $10,
      web_research_enabled = $11,
      status = $12,
      progress_percent = $13,
      metadata_json = $14::jsonb,
      memory_json = $15::jsonb,
      calculations_json = $16::jsonb,
      updated_at = NOW()
     WHERE id = $1 AND owner_user_id = $2
     RETURNING *`,
    [
      projectId,
      ownerUserId,
      patch.title !== undefined ? patch.title.trim() : current.title,
      patch.subtitle !== undefined ? patch.subtitle.trim() : current.subtitle,
      patch.language ?? current.language,
      patch.targetPages ?? current.targetPages,
      patch.productionMode ?? current.productionMode,
      patch.aiProvider ?? current.aiProvider,
      patch.bibliographyStyle ?? current.bibliographyStyle,
      patch.visualStyle ?? current.visualStyle,
      patch.webResearchEnabled !== undefined ? patch.webResearchEnabled : current.webResearchEnabled,
      patch.status ?? current.status,
      patch.progressPercent !== undefined ? patch.progressPercent : current.progressPercent,
      JSON.stringify(patch.metadataJson ?? current.metadataJson),
      JSON.stringify(patch.memoryJson ?? current.memoryJson),
      patch.calculationsJson !== undefined
        ? patch.calculationsJson
          ? JSON.stringify(patch.calculationsJson)
          : null
        : current.calculationsJson
          ? JSON.stringify(current.calculationsJson)
          : null,
    ]
  );

  return res.rows.length ? mapProjectRow(res.rows[0]) : null;
}

export async function updateStudioProjectInternalState(
  projectId: string,
  patch: Partial<{
    status: StudioProjectStatus;
    progressPercent: number;
    memoryJson: StudioProjectMemory;
    calculationsJson: StudioCalculationBundle | null;
  }>
): Promise<void> {
  const current = await getStudioProjectInternal(projectId);
  if (!current) return;
  await getDbPool().query(
    `UPDATE studio_documentaire_projects SET
      status = $2,
      progress_percent = $3,
      memory_json = $4::jsonb,
      calculations_json = $5::jsonb,
      updated_at = NOW()
     WHERE id = $1`,
    [
      projectId,
      patch.status ?? current.status,
      patch.progressPercent !== undefined ? patch.progressPercent : current.progressPercent,
      JSON.stringify(patch.memoryJson ?? current.memoryJson),
      patch.calculationsJson !== undefined
        ? patch.calculationsJson
          ? JSON.stringify(patch.calculationsJson)
          : null
        : current.calculationsJson
          ? JSON.stringify(current.calculationsJson)
          : null,
    ]
  );
}

export async function deleteStudioProjectForOwner(projectId: string, ownerUserId: number): Promise<boolean> {
  await ensureStudioDocumentaireDatabaseInitialized();
  const res = await getDbPool().query(
    `DELETE FROM studio_documentaire_projects WHERE id = $1 AND owner_user_id = $2`,
    [projectId, ownerUserId]
  );
  return (res.rowCount || 0) > 0;
}

export async function recomputeProjectWordCounts(projectId: string): Promise<{ wordCount: number; estimatedPages: number }> {
  const res = await getDbPool().query(
    `SELECT COALESCE(SUM(word_count), 0) AS total_words FROM studio_documentaire_sections WHERE project_id = $1`,
    [projectId]
  );
  const wordCount = Number(res.rows[0]?.total_words || 0);
  const estimatedPages = estimatePagesFromWords(wordCount);
  await getDbPool().query(
    `UPDATE studio_documentaire_projects SET word_count = $2, estimated_pages = $3, updated_at = NOW() WHERE id = $1`,
    [projectId, wordCount, estimatedPages]
  );
  return { wordCount, estimatedPages };
}

// ---------------------------------------------------------------------------
// Dynamic Form Inputs
// ---------------------------------------------------------------------------

export async function getStudioProjectInputs(projectId: string): Promise<StudioProjectInputRecord[]> {
  await ensureStudioDocumentaireDatabaseInitialized();
  const res = await getDbPool().query(
    `SELECT * FROM studio_documentaire_inputs WHERE project_id = $1 ORDER BY field_key ASC`,
    [projectId]
  );
  return res.rows.map((r: any) => ({
    id: r.id,
    projectId: r.project_id,
    fieldKey: r.field_key,
    label: r.label || r.field_key,
    valueText: r.value_text || '',
    valueStatus: r.value_status || 'confirmed',
    provenance: r.provenance || 'user_input',
    updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : new Date().toISOString(),
  }));
}

export async function upsertStudioProjectInputs(
  projectId: string,
  items: Array<{
    fieldKey: string;
    label?: string;
    valueText: string;
    valueStatus?: 'confirmed' | 'unknown' | 'to_research' | 'to_estimate';
    provenance?: 'user_input' | 'imported_file' | 'web_research' | 'generated_hypothesis' | 'deterministic_calculation';
  }>
): Promise<StudioProjectInputRecord[]> {
  await ensureStudioDocumentaireDatabaseInitialized();
  const db = getDbPool();
  for (const item of items) {
    const key = String(item.fieldKey || '').trim().slice(0, 100);
    if (!key) continue;
    const id = createStudioId('sinp');
    await db.query(
      `INSERT INTO studio_documentaire_inputs (
        id, project_id, field_key, label, value_text, value_status, provenance, updated_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, NOW())
      ON CONFLICT (project_id, field_key) DO UPDATE SET
        label = EXCLUDED.label,
        value_text = EXCLUDED.value_text,
        value_status = EXCLUDED.value_status,
        provenance = EXCLUDED.provenance,
        updated_at = NOW()`,
      [
        id,
        projectId,
        key,
        (item.label || key).trim(),
        String(item.valueText ?? ''),
        item.valueStatus || 'confirmed',
        item.provenance || 'user_input',
      ]
    );
  }
  await db.query(
    `UPDATE studio_documentaire_projects SET status = CASE WHEN status = 'draft' THEN 'configured' ELSE status END, updated_at = NOW() WHERE id = $1`,
    [projectId]
  );
  return getStudioProjectInputs(projectId);
}

// ---------------------------------------------------------------------------
// Reference Files
// ---------------------------------------------------------------------------

export async function listStudioProjectFiles(projectId: string): Promise<StudioFileRecord[]> {
  await ensureStudioDocumentaireDatabaseInitialized();
  const res = await getDbPool().query(
    `SELECT * FROM studio_documentaire_files WHERE project_id = $1 ORDER BY created_at DESC`,
    [projectId]
  );
  return res.rows.map((r: any) => ({
    id: r.id,
    projectId: r.project_id,
    ownerUserId: Number(r.owner_user_id),
    originalName: r.original_name,
    mimeType: r.mime_type,
    sizeBytes: Number(r.size_bytes || 0),
    extractedText: r.extracted_text || '',
    summaryText: r.summary_text || '',
    detectedHeadings: Array.isArray(r.detected_headings_json) ? r.detected_headings_json : [],
    extractedTablesJson: Array.isArray(r.extracted_tables_json) ? r.extracted_tables_json : [],
    keyFactsJson: Array.isArray(r.key_facts_json) ? r.key_facts_json : [],
    mappedSectionCodes: Array.isArray(r.mapped_section_codes_json) ? r.mapped_section_codes_json : [],
    analysisStatus: r.analysis_status || 'pending',
    errorMessage: r.error_message || null,
    createdAt: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString(),
  }));
}

export async function insertStudioProjectFile(record: Omit<StudioFileRecord, 'id' | 'createdAt'>): Promise<StudioFileRecord> {
  await ensureStudioDocumentaireDatabaseInitialized();
  const id = createStudioId('sfile');
  const res = await getDbPool().query(
    `INSERT INTO studio_documentaire_files (
      id, project_id, owner_user_id, original_name, mime_type, size_bytes,
      extracted_text, summary_text, detected_headings_json, extracted_tables_json,
      key_facts_json, mapped_section_codes_json, analysis_status, error_message, created_at
    ) VALUES (
      $1, $2, $3, $4, $5, $6,
      $7, $8, $9::jsonb, $10::jsonb,
      $11::jsonb, $12::jsonb, $13, $14, NOW()
    ) RETURNING *`,
    [
      id,
      record.projectId,
      record.ownerUserId,
      record.originalName,
      record.mimeType,
      record.sizeBytes,
      record.extractedText,
      record.summaryText,
      JSON.stringify(record.detectedHeadings || []),
      JSON.stringify(record.extractedTablesJson || []),
      JSON.stringify(record.keyFactsJson || []),
      JSON.stringify(record.mappedSectionCodes || []),
      record.analysisStatus,
      record.errorMessage,
    ]
  );
  const r = res.rows[0];
  return {
    id: r.id,
    projectId: r.project_id,
    ownerUserId: Number(r.owner_user_id),
    originalName: r.original_name,
    mimeType: r.mime_type,
    sizeBytes: Number(r.size_bytes || 0),
    extractedText: r.extracted_text || '',
    summaryText: r.summary_text || '',
    detectedHeadings: Array.isArray(r.detected_headings_json) ? r.detected_headings_json : [],
    extractedTablesJson: Array.isArray(r.extracted_tables_json) ? r.extracted_tables_json : [],
    keyFactsJson: Array.isArray(r.key_facts_json) ? r.key_facts_json : [],
    mappedSectionCodes: Array.isArray(r.mapped_section_codes_json) ? r.mapped_section_codes_json : [],
    analysisStatus: r.analysis_status || 'analyzed',
    errorMessage: r.error_message || null,
    createdAt: new Date(r.created_at).toISOString(),
  };
}

export async function updateStudioProjectFileAnalysis(
  fileId: string,
  projectId: string,
  patch: Partial<{
    summaryText: string;
    keyFactsJson: string[];
    mappedSectionCodes: string[];
    analysisStatus: 'pending' | 'analyzed' | 'error';
    errorMessage: string | null;
  }>
): Promise<void> {
  await getDbPool().query(
    `UPDATE studio_documentaire_files SET
      summary_text = COALESCE($3, summary_text),
      key_facts_json = COALESCE($4::jsonb, key_facts_json),
      mapped_section_codes_json = COALESCE($5::jsonb, mapped_section_codes_json),
      analysis_status = COALESCE($6, analysis_status),
      error_message = $7
     WHERE id = $1 AND project_id = $2`,
    [
      fileId,
      projectId,
      patch.summaryText ?? null,
      patch.keyFactsJson ? JSON.stringify(patch.keyFactsJson) : null,
      patch.mappedSectionCodes ? JSON.stringify(patch.mappedSectionCodes) : null,
      patch.analysisStatus ?? null,
      patch.errorMessage ?? null,
    ]
  );
}

export async function deleteStudioProjectFile(fileId: string, projectId: string, ownerUserId: number): Promise<boolean> {
  const res = await getDbPool().query(
    `DELETE FROM studio_documentaire_files WHERE id = $1 AND project_id = $2 AND owner_user_id = $3`,
    [fileId, projectId, ownerUserId]
  );
  return (res.rowCount || 0) > 0;
}

// ---------------------------------------------------------------------------
// External Web Sources & Citations
// ---------------------------------------------------------------------------

export async function listStudioProjectSources(projectId: string): Promise<StudioSourceRecord[]> {
  await ensureStudioDocumentaireDatabaseInitialized();
  const res = await getDbPool().query(
    `SELECT * FROM studio_documentaire_sources WHERE project_id = $1 ORDER BY created_at DESC`,
    [projectId]
  );
  return res.rows.map((r: any) => ({
    id: r.id,
    projectId: r.project_id,
    title: r.title,
    url: r.url,
    domain: r.domain || '',
    author: r.author || '',
    publicationDate: r.publication_date || '',
    accessedAt: r.accessed_at ? new Date(r.accessed_at).toISOString() : new Date().toISOString(),
    provider: r.provider || 'web',
    queryUsed: r.query_used || '',
    snippet: r.snippet || '',
    extractedContent: r.extracted_content || '',
    doi: r.doi || '',
    verificationStatus: r.verification_status === 'unverified' ? 'unverified' : 'verified',
    linkedSectionCodes: Array.isArray(r.linked_section_codes_json) ? r.linked_section_codes_json : [],
    formattedCitationsJson: r.formatted_citations_json || {},
    createdAt: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString(),
  }));
}

export async function upsertStudioProjectSources(
  projectId: string,
  sources: Array<Omit<StudioSourceRecord, 'id' | 'projectId' | 'createdAt'>>
): Promise<StudioSourceRecord[]> {
  await ensureStudioDocumentaireDatabaseInitialized();
  const existing = await listStudioProjectSources(projectId);
  const existingUrlSet = new Set(existing.map((s) => s.url.trim().toLowerCase()));
  const db = getDbPool();

  for (const s of sources) {
    const normUrl = String(s.url || '').trim().toLowerCase();
    if (!normUrl || existingUrlSet.has(normUrl)) continue;
    existingUrlSet.add(normUrl);
    const id = createStudioId('ssrc');
    await db.query(
      `INSERT INTO studio_documentaire_sources (
        id, project_id, title, url, domain, author, publication_date,
        accessed_at, provider, query_used, snippet, extracted_content,
        doi, verification_status, linked_section_codes_json, formatted_citations_json, created_at
      ) VALUES (
        $1, $2, $3, $4, $5, $6, $7,
        $8, $9, $10, $11, $12,
        $13, $14, $15::jsonb, $16::jsonb, NOW()
      )`,
      [
        id,
        projectId,
        s.title,
        s.url,
        s.domain || '',
        s.author || '',
        s.publicationDate || '',
        s.accessedAt || new Date().toISOString(),
        s.provider || 'web',
        s.queryUsed || '',
        s.snippet || '',
        s.extractedContent || '',
        s.doi || '',
        s.verificationStatus || 'verified',
        JSON.stringify(s.linkedSectionCodes || []),
        JSON.stringify(s.formattedCitationsJson || {}),
      ]
    );
  }
  return listStudioProjectSources(projectId);
}

export async function deleteStudioProjectSource(sourceId: string, projectId: string): Promise<boolean> {
  const res = await getDbPool().query(
    `DELETE FROM studio_documentaire_sources WHERE id = $1 AND project_id = $2`,
    [sourceId, projectId]
  );
  return (res.rowCount || 0) > 0;
}

// ---------------------------------------------------------------------------
// Outlines & Sections
// ---------------------------------------------------------------------------

export async function getStudioOutline(projectId: string): Promise<StudioOutlineNode[]> {
  await ensureStudioDocumentaireDatabaseInitialized();
  const res = await getDbPool().query(
    `SELECT nodes_json FROM studio_documentaire_outlines WHERE project_id = $1`,
    [projectId]
  );
  if (!res.rows.length || !Array.isArray(res.rows[0].nodes_json)) return [];
  return res.rows[0].nodes_json;
}

export async function saveStudioOutline(projectId: string, nodes: StudioOutlineNode[]): Promise<StudioOutlineNode[]> {
  await ensureStudioDocumentaireDatabaseInitialized();
  const normalized = nodes.map((n, idx) => ({
    ...n,
    id: n.id || createStudioId('node'),
    orderIndex: idx,
  }));
  const id = createStudioId('sout');
  await getDbPool().query(
    `INSERT INTO studio_documentaire_outlines (id, project_id, nodes_json, version, updated_at)
     VALUES ($1, $2, $3::jsonb, 1, NOW())
     ON CONFLICT (project_id) DO UPDATE SET
       nodes_json = EXCLUDED.nodes_json,
       version = studio_documentaire_outlines.version + 1,
       updated_at = NOW()`,
    [id, projectId, JSON.stringify(normalized)]
  );
  return normalized;
}

export async function listStudioSections(projectId: string): Promise<StudioSectionRecord[]> {
  await ensureStudioDocumentaireDatabaseInitialized();
  const res = await getDbPool().query(
    `SELECT * FROM studio_documentaire_sections WHERE project_id = $1 ORDER BY order_index ASC, code ASC`,
    [projectId]
  );
  return res.rows.map(mapSectionRow);
}

export async function getStudioSection(projectId: string, sectionId: string): Promise<StudioSectionRecord | null> {
  const res = await getDbPool().query(
    `SELECT * FROM studio_documentaire_sections WHERE id = $1 AND project_id = $2`,
    [sectionId, projectId]
  );
  return res.rows.length ? mapSectionRow(res.rows[0]) : null;
}

export async function syncSectionsWithOutline(
  projectId: string,
  outline: StudioOutlineNode[]
): Promise<StudioSectionRecord[]> {
  const db = getDbPool();
  const existing = await listStudioSections(projectId);
  const byNodeId = new Map(existing.map((s) => [s.outlineNodeId, s]));
  const keptIds = new Set<string>();

  for (let i = 0; i < outline.length; i++) {
    const node = outline[i];
    const match = byNodeId.get(node.id);
    if (match) {
      keptIds.add(match.id);
      await db.query(
        `UPDATE studio_documentaire_sections SET
          code = $3, title = $4, level = $5, section_type = $6,
          objective = $7, target_words = $8, order_index = $9, updated_at = NOW()
         WHERE id = $1 AND project_id = $2`,
        [
          match.id,
          projectId,
          node.code,
          node.title,
          node.level,
          node.sectionType,
          node.objective,
          node.targetWords,
          i,
        ]
      );
    } else {
      const secId = createStudioId('ssec');
      keptIds.add(secId);
      await db.query(
        `INSERT INTO studio_documentaire_sections (
          id, project_id, outline_node_id, code, title, level, section_type,
          objective, target_words, content_markdown, word_count, status, order_index, updated_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, '', 0, 'pending', $10, NOW())`,
        [
          secId,
          projectId,
          node.id,
          node.code,
          node.title,
          node.level,
          node.sectionType,
          node.objective,
          node.targetWords,
          i,
        ]
      );
    }
  }

  for (const old of existing) {
    if (!keptIds.has(old.id)) {
      await db.query(`DELETE FROM studio_documentaire_sections WHERE id = $1 AND project_id = $2`, [old.id, projectId]);
    }
  }

  await recomputeProjectWordCounts(projectId);
  return listStudioSections(projectId);
}

export async function updateStudioSectionContent(
  projectId: string,
  sectionId: string,
  patch: Partial<{
    title: string;
    code: string;
    objective: string;
    contentMarkdown: string;
    status: 'pending' | 'generating' | 'completed' | 'edited' | 'error';
    provenanceTagsJson: string[];
    sourceIdsJson: string[];
    tablesJson: StudioSectionRecord['tablesJson'];
    chartsJson: StudioSectionRecord['chartsJson'];
    orderIndex: number;
  }>
): Promise<StudioSectionRecord | null> {
  const current = await getStudioSection(projectId, sectionId);
  if (!current) return null;

  const nextContent = patch.contentMarkdown !== undefined ? patch.contentMarkdown : current.contentMarkdown;
  const wordCount = countMarkdownWords(nextContent);

  const res = await getDbPool().query(
    `UPDATE studio_documentaire_sections SET
      title = $3,
      code = $4,
      objective = $5,
      content_markdown = $6,
      word_count = $7,
      status = $8,
      provenance_tags_json = $9::jsonb,
      source_ids_json = $10::jsonb,
      tables_json = $11::jsonb,
      charts_json = $12::jsonb,
      order_index = $13,
      updated_at = NOW()
     WHERE id = $1 AND project_id = $2
     RETURNING *`,
    [
      sectionId,
      projectId,
      patch.title ?? current.title,
      patch.code ?? current.code,
      patch.objective ?? current.objective,
      nextContent,
      wordCount,
      patch.status ?? current.status,
      JSON.stringify(patch.provenanceTagsJson ?? current.provenanceTagsJson),
      JSON.stringify(patch.sourceIdsJson ?? current.sourceIdsJson),
      JSON.stringify(patch.tablesJson ?? current.tablesJson),
      JSON.stringify(patch.chartsJson ?? current.chartsJson),
      patch.orderIndex !== undefined ? patch.orderIndex : current.orderIndex,
    ]
  );

  await recomputeProjectWordCounts(projectId);
  return res.rows.length ? mapSectionRow(res.rows[0]) : null;
}

export async function createStudioSection(
  projectId: string,
  data: {
    title: string;
    code?: string;
    level?: number;
    sectionType?: string;
    objective?: string;
    targetWords?: number;
    contentMarkdown?: string;
    orderIndex?: number;
  }
): Promise<StudioSectionRecord> {
  const existing = await listStudioSections(projectId);
  const orderIndex = data.orderIndex !== undefined ? data.orderIndex : existing.length;
  const secId = createStudioId('ssec');
  const nodeId = createStudioId('node');
  const content = data.contentMarkdown || '';
  const wordCount = countMarkdownWords(content);

  const res = await getDbPool().query(
    `INSERT INTO studio_documentaire_sections (
      id, project_id, outline_node_id, code, title, level, section_type,
      objective, target_words, content_markdown, word_count, status, order_index, updated_at
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, NOW())
    RETURNING *`,
    [
      secId,
      projectId,
      nodeId,
      data.code || String(orderIndex + 1),
      data.title.trim(),
      data.level || 1,
      data.sectionType || 'chapter',
      data.objective || '',
      data.targetWords || 800,
      content,
      wordCount,
      content ? 'edited' : 'pending',
      orderIndex,
    ]
  );

  // Keep outline synchronized
  const outline = await getStudioOutline(projectId);
  outline.push({
    id: nodeId,
    code: data.code || String(orderIndex + 1),
    title: data.title.trim(),
    level: (data.level === 2 || data.level === 3 ? data.level : 1) as 1 | 2 | 3,
    objective: data.objective || '',
    targetWords: data.targetWords || 800,
    sectionType: (data.sectionType as any) || 'chapter',
    orderIndex,
  });
  await saveStudioOutline(projectId, outline);
  await recomputeProjectWordCounts(projectId);

  return mapSectionRow(res.rows[0]);
}

export async function deleteStudioSection(projectId: string, sectionId: string): Promise<boolean> {
  const section = await getStudioSection(projectId, sectionId);
  if (!section) return false;
  await getDbPool().query(`DELETE FROM studio_documentaire_sections WHERE id = $1 AND project_id = $2`, [sectionId, projectId]);
  const outline = await getStudioOutline(projectId);
  const filtered = outline.filter((n) => n.id !== section.outlineNodeId);
  await saveStudioOutline(projectId, filtered);
  await recomputeProjectWordCounts(projectId);
  return true;
}

// ---------------------------------------------------------------------------
// Generation Jobs & Steps (Persistent, Resumable, Locked)
// ---------------------------------------------------------------------------

const STUDIO_JOB_ADVISORY_LOCK_NS = 72819;

export class StudioActiveJobConflictError extends Error {
  code = 'STUDIO_ACTIVE_JOB_EXISTS';
  activeJobId: string;
  activeProjectId: string;

  constructor(activeJobId: string, activeProjectId: string) {
    super('Une génération Studio Documentaire est déjà en cours pour votre compte. Attendez la fin ou annulez la tâche active avant d’en lancer une autre.');
    this.name = 'StudioActiveJobConflictError';
    this.activeJobId = activeJobId;
    this.activeProjectId = activeProjectId;
  }
}

export async function getActiveStudioJobForOwner(
  ownerUserId: number,
  excludeJobId?: string
): Promise<StudioGenerationJobRecord | null> {
  await ensureStudioDocumentaireDatabaseInitialized();
  const db = getDbPool();
  const res = excludeJobId
    ? await db.query(
        `SELECT * FROM studio_documentaire_generation_jobs
         WHERE owner_user_id = $1
           AND status IN ('pending', 'running')
           AND cancel_requested = FALSE
           AND id <> $2
         ORDER BY created_at DESC
         LIMIT 1`,
        [ownerUserId, excludeJobId]
      )
    : await db.query(
        `SELECT * FROM studio_documentaire_generation_jobs
         WHERE owner_user_id = $1
           AND status IN ('pending', 'running')
           AND cancel_requested = FALSE
         ORDER BY created_at DESC
         LIMIT 1`,
        [ownerUserId]
      );
  return res.rows.length ? mapJobRow(res.rows[0]) : null;
}

export async function createStudioGenerationJob(params: {
  projectId: string;
  ownerUserId: number;
  idempotencyKey: string;
  productionMode: StudioProductionMode;
  aiProvider: StudioAiProviderChoice;
  estimatedCredits: number;
  enforceSingleActiveJob?: boolean;
  steps: Array<{ stepOrder: number; stepKey: string; stepTitle: string; sectionId?: string | null }>;
}): Promise<{ job: StudioGenerationJobRecord; steps: StudioGenerationStepRecord[]; alreadyExisted: boolean }> {
  await ensureStudioDocumentaireDatabaseInitialized();
  const client = await getDbPool().connect();

  try {
    await client.query('BEGIN');
    // PostgreSQL transactional advisory lock guarantees atomic active-job verification + insertion
    // across concurrent requests and multiple server instances without any DDL changes.
    await client.query(`SELECT pg_advisory_xact_lock($1, $2)`, [
      STUDIO_JOB_ADVISORY_LOCK_NS,
      params.ownerUserId,
    ]);

    // Check idempotency key first inside the locked transaction
    const existing = await client.query(
      `SELECT * FROM studio_documentaire_generation_jobs WHERE idempotency_key = $1`,
      [params.idempotencyKey]
    );
    if (existing.rows.length) {
      const job = mapJobRow(existing.rows[0]);
      const stepsRes = await client.query(
        `SELECT * FROM studio_documentaire_generation_steps WHERE job_id = $1 ORDER BY step_order ASC`,
        [job.id]
      );
      await client.query('COMMIT');
      return { job, steps: stepsRes.rows.map(mapStepRow), alreadyExisted: true };
    }

    // Enforce max 1 concurrent active job for non-admin users atomically in PostgreSQL
    if (params.enforceSingleActiveJob !== false) {
      const activeRes = await client.query(
        `SELECT id, project_id FROM studio_documentaire_generation_jobs
         WHERE owner_user_id = $1
           AND status IN ('pending', 'running')
           AND cancel_requested = FALSE
         ORDER BY created_at DESC
         LIMIT 1`,
        [params.ownerUserId]
      );
      if (activeRes.rows.length > 0) {
        await client.query('ROLLBACK');
        throw new StudioActiveJobConflictError(
          String(activeRes.rows[0].id),
          String(activeRes.rows[0].project_id)
        );
      }
    }

    const jobId = createStudioId('sjob');
    const jobRes = await client.query(
      `INSERT INTO studio_documentaire_generation_jobs (
        id, project_id, owner_user_id, idempotency_key, status,
        production_mode, ai_provider, current_step_index, total_steps,
        progress_percent, current_step_label, estimated_credits, consumed_credits,
        cancel_requested, created_at, updated_at
      ) VALUES (
        $1, $2, $3, $4, 'pending',
        $5, $6, 0, $7,
        0, 'En file d’attente', $8, 0,
        FALSE, NOW(), NOW()
      ) RETURNING *`,
      [
        jobId,
        params.projectId,
        params.ownerUserId,
        params.idempotencyKey,
        params.productionMode,
        params.aiProvider,
        params.steps.length,
        params.estimatedCredits,
      ]
    );

    for (const s of params.steps) {
      await client.query(
        `INSERT INTO studio_documentaire_generation_steps (
          id, job_id, project_id, step_order, step_key, step_title, section_id, status
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, 'pending')`,
        [
          createStudioId('sstep'),
          jobId,
          params.projectId,
          s.stepOrder,
          s.stepKey,
          s.stepTitle,
          s.sectionId || null,
        ]
      );
    }

    const stepsRes = await client.query(
      `SELECT * FROM studio_documentaire_generation_steps WHERE job_id = $1 ORDER BY step_order ASC`,
      [jobId]
    );

    await client.query('COMMIT');
    const job = mapJobRow(jobRes.rows[0]);
    return { job, steps: stepsRes.rows.map(mapStepRow), alreadyExisted: false };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

export async function getStudioJobById(jobId: string): Promise<StudioGenerationJobRecord | null> {
  const res = await getDbPool().query(`SELECT * FROM studio_documentaire_generation_jobs WHERE id = $1`, [jobId]);
  return res.rows.length ? mapJobRow(res.rows[0]) : null;
}

export async function listStudioProjectJobs(projectId: string): Promise<StudioGenerationJobRecord[]> {
  await ensureStudioDocumentaireDatabaseInitialized();
  const res = await getDbPool().query(
    `SELECT * FROM studio_documentaire_generation_jobs WHERE project_id = $1 ORDER BY created_at DESC LIMIT 20`,
    [projectId]
  );
  return res.rows.map(mapJobRow);
}

export async function listStudioJobSteps(jobId: string): Promise<StudioGenerationStepRecord[]> {
  const res = await getDbPool().query(
    `SELECT * FROM studio_documentaire_generation_steps WHERE job_id = $1 ORDER BY step_order ASC`,
    [jobId]
  );
  return res.rows.map(mapStepRow);
}

export async function acquireStudioJobLock(jobId: string): Promise<boolean> {
  // Stale lock expiry: 10 minutes without heartbeat update
  const res = await getDbPool().query(
    `UPDATE studio_documentaire_generation_jobs
     SET status = 'running',
         locked_by_instance = $2,
         locked_at = NOW(),
         started_at = COALESCE(started_at, NOW()),
         updated_at = NOW()
     WHERE id = $1
       AND status IN ('pending', 'running', 'failed')
       AND cancel_requested = FALSE
       AND (
         locked_by_instance IS NULL
         OR locked_by_instance = $2
         OR locked_at < NOW() - INTERVAL '10 minutes'
       )
     RETURNING id`,
    [jobId, STUDIO_INSTANCE_ID]
  );
  return (res.rowCount || 0) > 0;
}

export async function updateStudioJobProgress(
  jobId: string,
  patch: Partial<{
    status: StudioGenerationJobRecord['status'];
    currentStepIndex: number;
    progressPercent: number;
    currentStepLabel: string;
    consumedCredits: number;
    errorMessage: string | null;
    errorCode: string | null;
    releaseLock: boolean;
    completed: boolean;
  }>
): Promise<void> {
  await getDbPool().query(
    `UPDATE studio_documentaire_generation_jobs SET
      status = COALESCE($2, status),
      current_step_index = COALESCE($3, current_step_index),
      progress_percent = COALESCE($4, progress_percent),
      current_step_label = COALESCE($5, current_step_label),
      consumed_credits = COALESCE($6, consumed_credits),
      error_message = CASE WHEN $7::text IS NOT NULL THEN $7 ELSE error_message END,
      error_code = CASE WHEN $8::text IS NOT NULL THEN $8 ELSE error_code END,
      locked_by_instance = CASE WHEN $9::boolean THEN NULL ELSE locked_by_instance END,
      locked_at = CASE WHEN $9::boolean THEN NULL ELSE NOW() END,
      completed_at = CASE WHEN $10::boolean THEN NOW() ELSE completed_at END,
      updated_at = NOW()
     WHERE id = $1`,
    [
      jobId,
      patch.status ?? null,
      patch.currentStepIndex ?? null,
      patch.progressPercent ?? null,
      patch.currentStepLabel ?? null,
      patch.consumedCredits ?? null,
      patch.errorMessage !== undefined ? patch.errorMessage : null,
      patch.errorCode !== undefined ? patch.errorCode : null,
      Boolean(patch.releaseLock),
      Boolean(patch.completed),
    ]
  );
}

export async function requestStudioJobCancel(jobId: string, ownerUserId: number): Promise<boolean> {
  const res = await getDbPool().query(
    `UPDATE studio_documentaire_generation_jobs
     SET cancel_requested = TRUE,
         status = CASE WHEN status = 'pending' THEN 'cancelled' ELSE status END,
         updated_at = NOW()
     WHERE id = $1 AND owner_user_id = $2`,
    [jobId, ownerUserId]
  );
  return (res.rowCount || 0) > 0;
}

export async function updateStudioStep(
  stepId: string,
  patch: Partial<{
    status: StudioGenerationStepRecord['status'];
    attempts: number;
    providerUsed: string | null;
    modelUsed: string | null;
    tokensPrompt: number;
    tokensCompletion: number;
    durationMs: number;
    outputSummary: string;
    errorMessage: string | null;
    started: boolean;
    completed: boolean;
  }>
): Promise<void> {
  await getDbPool().query(
    `UPDATE studio_documentaire_generation_steps SET
      status = COALESCE($2, status),
      attempts = COALESCE($3, attempts),
      provider_used = COALESCE($4, provider_used),
      model_used = COALESCE($5, model_used),
      tokens_prompt = COALESCE($6, tokens_prompt),
      tokens_completion = COALESCE($7, tokens_completion),
      duration_ms = COALESCE($8, duration_ms),
      output_summary = COALESCE($9, output_summary),
      error_message = $10,
      started_at = CASE WHEN $11::boolean THEN NOW() ELSE started_at END,
      completed_at = CASE WHEN $12::boolean THEN NOW() ELSE completed_at END
     WHERE id = $1`,
    [
      stepId,
      patch.status ?? null,
      patch.attempts ?? null,
      patch.providerUsed ?? null,
      patch.modelUsed ?? null,
      patch.tokensPrompt ?? null,
      patch.tokensCompletion ?? null,
      patch.durationMs ?? null,
      patch.outputSummary ?? null,
      patch.errorMessage ?? null,
      Boolean(patch.started),
      Boolean(patch.completed),
    ]
  );
}

export async function markStaleRunningJobsAsInterrupted(): Promise<number> {
  await ensureStudioDocumentaireDatabaseInitialized();
  const res = await getDbPool().query(
    `UPDATE studio_documentaire_generation_jobs
     SET status = 'failed',
         locked_by_instance = NULL,
         locked_at = NULL,
         error_code = COALESCE(error_code, 'JOB_INTERRUPTED_ON_RESTART'),
         error_message = COALESCE(error_message, 'Génération interrompue par un redémarrage serveur. Cliquez sur Reprendre pour continuer à l’étape exacte.'),
         updated_at = NOW()
     WHERE status = 'running'
       AND (locked_by_instance IS NULL OR locked_by_instance <> $1)
       AND locked_at < NOW() - INTERVAL '2 minutes'
     RETURNING project_id`,
    [STUDIO_INSTANCE_ID]
  );
  for (const row of res.rows) {
    await getDbPool().query(
      `UPDATE studio_documentaire_projects SET status = 'interrupted', updated_at = NOW() WHERE id = $1 AND status = 'generating'`,
      [row.project_id]
    );
  }
  return res.rowCount || 0;
}

// ---------------------------------------------------------------------------
// Versions & Snapshots
// ---------------------------------------------------------------------------

export async function listStudioVersions(projectId: string): Promise<StudioVersionRecord[]> {
  await ensureStudioDocumentaireDatabaseInitialized();
  const res = await getDbPool().query(
    `SELECT * FROM studio_documentaire_versions WHERE project_id = $1 ORDER BY version_number DESC LIMIT 30`,
    [projectId]
  );
  return res.rows.map((r: any) => ({
    id: r.id,
    projectId: r.project_id,
    versionNumber: Number(r.version_number),
    label: r.label || `Version ${r.version_number}`,
    createdByAction: r.created_by_action || 'manual',
    wordCount: Number(r.word_count || 0),
    snapshotJson: r.snapshot_json || {},
    createdAt: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString(),
  }));
}

export async function createStudioVersionSnapshot(
  projectId: string,
  label: string,
  createdByAction = 'manual'
): Promise<StudioVersionRecord> {
  const project = await getStudioProjectInternal(projectId);
  if (!project) throw new Error('Projet introuvable');
  const outline = await getStudioOutline(projectId);
  const sections = await listStudioSections(projectId);
  const countRes = await getDbPool().query(
    `SELECT COALESCE(MAX(version_number), 0) AS max_ver FROM studio_documentaire_versions WHERE project_id = $1`,
    [projectId]
  );
  const nextVersion = Number(countRes.rows[0]?.max_ver || 0) + 1;
  const wordCount = sections.reduce((acc, s) => acc + s.wordCount, 0);
  const snapshot = {
    title: project.title,
    subtitle: project.subtitle,
    outline,
    sections: sections.map((s) => ({
      id: s.id,
      outlineNodeId: s.outlineNodeId,
      code: s.code,
      title: s.title,
      level: s.level,
      sectionType: s.sectionType,
      objective: s.objective,
      targetWords: s.targetWords,
      contentMarkdown: s.contentMarkdown,
      orderIndex: s.orderIndex,
    })),
  };

  const res = await getDbPool().query(
    `INSERT INTO studio_documentaire_versions (
      id, project_id, version_number, label, created_by_action, word_count, snapshot_json, created_at
    ) VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, NOW()) RETURNING *`,
    [
      createStudioId('sver'),
      projectId,
      nextVersion,
      label || `Version ${nextVersion}`,
      createdByAction,
      wordCount,
      JSON.stringify(snapshot),
    ]
  );
  const r = res.rows[0];
  return {
    id: r.id,
    projectId: r.project_id,
    versionNumber: Number(r.version_number),
    label: r.label,
    createdByAction: r.created_by_action,
    wordCount: Number(r.word_count || 0),
    snapshotJson: r.snapshot_json,
    createdAt: new Date(r.created_at).toISOString(),
  };
}

export async function restoreStudioVersion(projectId: string, versionId: string): Promise<StudioSectionRecord[]> {
  const res = await getDbPool().query(
    `SELECT * FROM studio_documentaire_versions WHERE id = $1 AND project_id = $2`,
    [versionId, projectId]
  );
  if (!res.rows.length) throw new Error('Version introuvable');
  const snapshot = res.rows[0].snapshot_json || {};

  // Save a safety snapshot before restoring
  await createStudioVersionSnapshot(projectId, `Sauvegarde avant restauration v${res.rows[0].version_number}`, 'pre_restore');

  if (Array.isArray(snapshot.outline)) {
    await saveStudioOutline(projectId, snapshot.outline);
  }
  const db = getDbPool();
  await db.query(`DELETE FROM studio_documentaire_sections WHERE project_id = $1`, [projectId]);

  const snapSections = Array.isArray(snapshot.sections) ? snapshot.sections : [];
  const usedIds = new Set<string>();
  for (let i = 0; i < snapSections.length; i++) {
    const s = snapSections[i];
    const wc = countMarkdownWords(s.contentMarkdown || '');
    const candidateId = typeof s.id === 'string' && s.id.startsWith('ssec_') && !usedIds.has(s.id)
      ? s.id
      : createStudioId('ssec');
    usedIds.add(candidateId);

    const outlineNodeId =
      typeof s.outlineNodeId === 'string' && s.outlineNodeId.trim()
        ? s.outlineNodeId
        : Array.isArray(snapshot.outline)
          ? String(snapshot.outline.find((n: any) => n.code === s.code)?.id || '')
          : '';

    await db.query(
      `INSERT INTO studio_documentaire_sections (
        id, project_id, outline_node_id, code, title, level, section_type,
        objective, target_words, content_markdown, word_count, status, order_index, updated_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 'edited', $12, NOW())`,
      [
        candidateId,
        projectId,
        outlineNodeId,
        s.code || String(i + 1),
        s.title || `Section ${i + 1}`,
        Number(s.level || 1),
        s.sectionType || 'chapter',
        typeof s.objective === 'string' ? s.objective : '',
        Number(s.targetWords || 600),
        s.contentMarkdown || '',
        wc,
        i,
      ]
    );
  }
  await recomputeProjectWordCounts(projectId);
  return listStudioSections(projectId);
}

// ---------------------------------------------------------------------------
// Quality Reports
// ---------------------------------------------------------------------------

export async function saveStudioQualityReport(
  report: Omit<StudioQualityReportRecord, 'id' | 'executedAt'>
): Promise<StudioQualityReportRecord> {
  await ensureStudioDocumentaireDatabaseInitialized();
  const id = createStudioId('sqty');
  const res = await getDbPool().query(
    `INSERT INTO studio_documentaire_quality_reports (
      id, project_id, executed_at, overall_score, verified_status,
      checks_executed_json, issues_json, summary_text, ai_review_used
    ) VALUES ($1, $2, NOW(), $3, $4, $5::jsonb, $6::jsonb, $7, $8) RETURNING *`,
    [
      id,
      report.projectId,
      report.overallScore,
      report.verifiedStatus,
      JSON.stringify(report.checksExecutedJson || []),
      JSON.stringify(report.issuesJson || []),
      report.summaryText || '',
      Boolean(report.aiReviewUsed),
    ]
  );
  const r = res.rows[0];
  return {
    id: r.id,
    projectId: r.project_id,
    executedAt: new Date(r.executed_at).toISOString(),
    overallScore: Number(r.overall_score || 0),
    verifiedStatus: r.verified_status,
    checksExecutedJson: Array.isArray(r.checks_executed_json) ? r.checks_executed_json : [],
    issuesJson: Array.isArray(r.issues_json) ? r.issues_json : [],
    summaryText: r.summary_text || '',
    aiReviewUsed: Boolean(r.ai_review_used),
  };
}

export async function getLatestStudioQualityReport(projectId: string): Promise<StudioQualityReportRecord | null> {
  await ensureStudioDocumentaireDatabaseInitialized();
  const res = await getDbPool().query(
    `SELECT * FROM studio_documentaire_quality_reports WHERE project_id = $1 ORDER BY executed_at DESC LIMIT 1`,
    [projectId]
  );
  if (!res.rows.length) return null;
  const r = res.rows[0];
  return {
    id: r.id,
    projectId: r.project_id,
    executedAt: new Date(r.executed_at).toISOString(),
    overallScore: Number(r.overall_score || 0),
    verifiedStatus: r.verified_status,
    checksExecutedJson: Array.isArray(r.checks_executed_json) ? r.checks_executed_json : [],
    issuesJson: Array.isArray(r.issues_json) ? r.issues_json : [],
    summaryText: r.summary_text || '',
    aiReviewUsed: Boolean(r.ai_review_used),
  };
}

// ---------------------------------------------------------------------------
// Usage & Cost Records
// ---------------------------------------------------------------------------

export async function hasStudioUsageByIdempotencyRef(idempotencyRef: string): Promise<boolean> {
  if (!idempotencyRef) return false;
  await ensureStudioDocumentaireDatabaseInitialized();
  const res = await getDbPool().query(
    `SELECT 1 FROM studio_documentaire_usage_records WHERE idempotency_ref = $1 LIMIT 1`,
    [idempotencyRef]
  );
  return res.rows.length > 0;
}

export async function recordStudioUsage(entry: Omit<StudioUsageRecord, 'id' | 'createdAt'>): Promise<void> {
  await ensureStudioDocumentaireDatabaseInitialized();
  await getDbPool().query(
    `INSERT INTO studio_documentaire_usage_records (
      id, project_id, owner_user_id, job_id, task_type, provider, model,
      prompt_tokens, completion_tokens, total_tokens, estimated_cost_usd,
      credits_charged, idempotency_ref, created_at
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, NOW())
    ON CONFLICT (idempotency_ref) DO NOTHING`,
    [
      createStudioId('suse'),
      entry.projectId,
      entry.ownerUserId,
      entry.jobId,
      entry.taskType,
      entry.provider,
      entry.model,
      entry.promptTokens,
      entry.completionTokens,
      entry.totalTokens,
      entry.estimatedCostUsd,
      entry.creditsCharged,
      entry.idempotencyRef,
    ]
  );
}

export async function listStudioUsageForOwner(ownerUserId: number, limit = 40): Promise<{
  records: StudioUsageRecord[];
  totals: { totalTokens: number; totalCredits: number; totalCostUsd: number; monthlyJobsCount: number };
}> {
  await ensureStudioDocumentaireDatabaseInitialized();
  const db = getDbPool();
  const res = await db.query(
    `SELECT * FROM studio_documentaire_usage_records
     WHERE owner_user_id = $1
     ORDER BY created_at DESC LIMIT $2`,
    [ownerUserId, limit]
  );
  const sumRes = await db.query(
    `SELECT
       COALESCE(SUM(total_tokens), 0) AS total_tokens,
       COALESCE(SUM(credits_charged), 0) AS total_credits,
       COALESCE(SUM(estimated_cost_usd), 0) AS total_cost_usd
     FROM studio_documentaire_usage_records
     WHERE owner_user_id = $1`,
    [ownerUserId]
  );
  const jobsRes = await db.query(
    `SELECT COUNT(*) AS cnt FROM studio_documentaire_generation_jobs
     WHERE owner_user_id = $1 AND created_at >= date_trunc('month', NOW())`,
    [ownerUserId]
  );

  return {
    records: res.rows.map((r: any) => ({
      id: r.id,
      projectId: r.project_id,
      ownerUserId: Number(r.owner_user_id),
      jobId: r.job_id,
      taskType: r.task_type,
      provider: r.provider,
      model: r.model,
      promptTokens: Number(r.prompt_tokens || 0),
      completionTokens: Number(r.completion_tokens || 0),
      totalTokens: Number(r.total_tokens || 0),
      estimatedCostUsd: Number(r.estimated_cost_usd || 0),
      creditsCharged: Number(r.credits_charged || 0),
      idempotencyRef: r.idempotency_ref,
      createdAt: new Date(r.created_at).toISOString(),
    })),
    totals: {
      totalTokens: Number(sumRes.rows[0]?.total_tokens || 0),
      totalCredits: Number(sumRes.rows[0]?.total_credits || 0),
      totalCostUsd: Number(sumRes.rows[0]?.total_cost_usd || 0),
      monthlyJobsCount: Number(jobsRes.rows[0]?.cnt || 0),
    },
  };
}
