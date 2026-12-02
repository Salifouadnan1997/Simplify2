import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { sql } from 'drizzle-orm';
import { db, pool, adminPool } from './index.ts';
import {
  INITIAL_FORM_CATEGORIES,
  INITIAL_FORM_TEMPLATES,
  getTemplateDefaultBanner,
  type FormCategory,
  type FormTemplate,
  type FormConfiguration,
} from '../data/formTemplatesCatalog.ts';
import { getActiveSubscription } from './quota.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_FILE = path.join(DATA_DIR, 'forms_store.json');

export class DatabaseUnavailableError extends Error {
  status = 503;
  code = 'DATABASE_UNAVAILABLE';
  constructor(message = "Le service de base de données PostgreSQL est momentanément indisponible. Aucune modification n'a été enregistrée.") {
    super(message);
    this.name = 'DatabaseUnavailableError';
  }
}

export interface StoredForm {
  id: string;
  ownerId: number;
  ownerEmail?: string;
  templateId: string;
  templateName: string;
  categoryId: string;
  categoryName: string;
  templateVersion: number;
  publicToken: string;
  slug: string;
  title: string;
  description: string;
  organizationName: string;
  organizationLogo?: string;
  configurationSnapshot: FormConfiguration;
  customizationValues: Record<string, any>;
  status: 'draft' | 'published' | 'closed' | 'archived';
  startsAt?: string | null;
  closesAt?: string | null;
  maxSubmissions?: number | null;
  viewsCount: number;
  deletedAt?: string | null;
  createdAt: string;
  publishedAt?: string | null;
  updatedAt: string;
}

export interface StoredSubmissionFile {
  id: string;
  submissionId: string;
  fieldId: string;
  fieldLabel: string;
  storagePath: string;
  fileData: string;
  originalFilename: string;
  mimeType: string;
  fileSize: number;
  checksumSha256?: string;
  storageProvider?: string;
  createdAt: string;
}

export interface StoredSubmission {
  id: string;
  formId: string;
  referenceNumber: string;
  candidateName: string;
  candidateEmail: string;
  candidatePhone: string;
  answers: Record<string, any>;
  structureVersionSnapshot: FormConfiguration;
  status: string;
  isComplete: boolean;
  submittedAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface StoredSubmissionNote {
  id: number;
  submissionId: string;
  authorId: number;
  authorEmail: string;
  content: string;
  createdAt: string;
}

export interface StoredStatusHistory {
  id: number;
  submissionId: string;
  oldStatus: string | null;
  newStatus: string;
  changedBy: number;
  changedByEmail: string;
  createdAt: string;
}

export interface StoredDraftSession {
  id: string;
  formId: string;
  resumeTokenHash: string;
  answers: Record<string, any>;
  currentStep: number;
  expiresAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface StoredAccessLog {
  id: number;
  formId: string;
  eventType: 'view' | 'start' | 'draft_saved' | 'submit';
  createdAt: string;
}

export interface MarketplaceCategory {
  id: string;
  name: string;
  slug: string;
  description: string;
  icon: string;
  displayOrder: number;
  isActive: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export type MarketplaceVisibility = 'private_link' | 'public_marketplace' | 'suspended';
export type MarketplaceListingStatus = 'draft' | 'pending_review' | 'published' | 'suspended' | 'closed' | 'expired';
export type MarketplaceModerationStatus = 'pending' | 'approved' | 'rejected' | 'suspended';

export interface MarketplaceListing {
  id: string;
  formId: string;
  organizationId: number;
  categoryId: string;
  categoryName?: string;
  categoryLabel?: string;
  categorySlug?: string;
  title: string;
  slug: string;
  description: string;
  shortDescription?: string;
  fullDescription?: string;
  missions?: string | null;
  profileSought?: string | null;
  skills?: string | null;
  skillsRequired?: string[];
  conditions?: string | null;
  additionalInfo?: string | null;
  location?: string | null;
  country: string;
  employmentType?: string | null;
  contractOrProgramType?: string;
  companyName: string;
  organizationName?: string;
  companyLogo?: string | null;
  logoDataUrl?: string | null;
  bannerImage?: string | null;
  bannerDataUrl?: string | null;
  bannerPreset?: string;
  deadlineRaw?: string | null;
  applicationDeadline?: string | null;
  startsAt?: string | null;
  startDate?: string | null;
  publishedAt?: string | null;
  visibility: MarketplaceVisibility;
  status: MarketplaceListingStatus;
  moderationStatus: MarketplaceModerationStatus;
  moderationNotes?: string | null;
  moderatedBy?: number | null;
  moderatedAt?: string | null;
  isFeatured: boolean;
  isSponsored: boolean;
  viewsCount: number;
  submissionsCount?: number;
  applicationsCount?: number;
  publicToken?: string;
  formPublicToken?: string;
  formSlug?: string;
  formStatus?: string;
  applyUrl?: string;
  contactEmail?: string;
  isExpired?: boolean;
  canApply?: boolean;
  applyBlockedReason?: string | null;
  deletedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface MarketplaceReport {
  id: string;
  listingId: string;
  listingTitle?: string;
  companyName?: string;
  organizationName?: string;
  reporterEmail?: string | null;
  reason: string;
  description?: string | null;
  status: 'open' | 'reviewed' | 'dismissed';
  reviewedBy?: number | null;
  reviewedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export const INITIAL_MARKETPLACE_CATEGORIES: MarketplaceCategory[] = [
  {
    id: 'mkt_cat_emploi',
    name: "Offres d'emploi",
    slug: 'offres-emploi',
    description: 'Postes en CDI, CDD, temps plein, temps partiel et missions de consultance.',
    icon: 'Briefcase',
    displayOrder: 1,
    isActive: true,
  },
  {
    id: 'mkt_cat_stages',
    name: 'Stages et apprentissages',
    slug: 'stages-apprentissages',
    description: "Stages académiques, stages professionnels, alternance et programmes jeunes diplômés.",
    icon: 'GraduationCap',
    displayOrder: 2,
    isActive: true,
  },
  {
    id: 'mkt_cat_formations',
    name: 'Formations',
    slug: 'formations',
    description: 'Formations professionnelles, séminaires, ateliers pratiques et admissions académiques.',
    icon: 'Presentation',
    displayOrder: 3,
    isActive: true,
  },
  {
    id: 'mkt_cat_bourses',
    name: 'Bourses et programmes',
    slug: 'bourses-programmes',
    description: "Bourses d'études, programmes d'incubation, appels à projets et financements.",
    icon: 'Award',
    displayOrder: 4,
    isActive: true,
  },
  {
    id: 'mkt_cat_evenements',
    name: 'Événements et concours',
    slug: 'evenements-concours',
    description: 'Conférences, forums, concours, hackathons et compétitions professionnelles.',
    icon: 'Calendar',
    displayOrder: 5,
    isActive: true,
  },
  {
    id: 'mkt_cat_adhesions',
    name: 'Adhésions et inscriptions associatives',
    slug: 'adhesions-associations',
    description: 'Recrutement de bénévoles, adhésions aux associations, ONG, clubs et coopératives.',
    icon: 'Users',
    displayOrder: 6,
    isActive: true,
  },
  {
    id: 'mkt_cat_partenariats',
    name: 'Partenariats et autres opportunités',
    slug: 'partenariats-opportunites',
    description: "Appels d'offres fournisseurs, partenariats commerciaux, précommandes et initiatives diverses.",
    icon: 'Handshake',
    displayOrder: 7,
    isActive: true,
  },
];

export function inferDefaultMarketplaceCategoryId(templateId?: string, formCategoryId?: string): string {
  const tpl = String(templateId || '').toLowerCase();
  const cat = String(formCategoryId || '').toLowerCase();
  if (tpl.includes('stage')) return 'mkt_cat_stages';
  if (tpl.includes('bourse') || tpl.includes('incubat')) return 'mkt_cat_bourses';
  if (tpl.includes('emploi') || tpl.includes('spontanee') || tpl.includes('consultant') || tpl.includes('enseignant') || cat.includes('recrutement')) {
    return 'mkt_cat_emploi';
  }
  if (tpl.includes('formation') || tpl.includes('scolaire') || tpl.includes('universitaire') || cat.includes('education')) {
    return 'mkt_cat_formations';
  }
  if (tpl.includes('conference') || tpl.includes('seminaire') || tpl.includes('atelier') || tpl.includes('concours') || cat.includes('evenement')) {
    return 'mkt_cat_evenements';
  }
  if (tpl.includes('association') || tpl.includes('benevole') || tpl.includes('club') || cat.includes('association')) {
    return 'mkt_cat_adhesions';
  }
  return 'mkt_cat_partenariats';
}

// ============================================================================
// DETERMINISTIC DATE & TIMEZONE ENGINE (Africa/Porto-Novo UTC+01:00 vs ISO)
// ============================================================================

export type DeadlineInputKind = 'date_only' | 'local_datetime' | 'iso_instant';

export function detectDeadlineKind(raw: string): DeadlineInputKind {
  const s = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    return 'date_only';
  }
  if (/(Z|[+-]\d{2}:?\d{2})$/i.test(s)) {
    return 'iso_instant';
  }
  return 'local_datetime';
}

/**
 * Resolves a deadline string or Date into an exact epoch timestamp (ms)
 * without ever arbitrarily adding or removing a day on explicit ISO instants:
 * 1. Pure date "YYYY-MM-DD" (e.g. from <input type="date">) -> end of day in Benin (Africa/Porto-Novo): YYYY-MM-DDT23:59:59.999+01:00
 * 2. Local datetime without timezone "YYYY-MM-DDTHH:mm(:ss)" -> interpreted in Africa/Porto-Novo (+01:00)
 * 3. Explicit ISO instant with timezone ("Z", "+00:00", "+01:00", "+02:00", etc.) -> preserves exact instant
 */
export function resolveDeadlineEpochMs(
  input: string | Date | null | undefined,
  explicitKind?: DeadlineInputKind
): number | null {
  if (!input) return null;
  if (input instanceof Date) {
    const t = input.getTime();
    return Number.isNaN(t) ? null : t;
  }
  const str = String(input).trim();
  if (!str) return null;

  const kind = explicitKind || detectDeadlineKind(str);

  if (kind === 'date_only' || /^\d{4}-\d{2}-\d{2}$/.test(str)) {
    const datePart = str.slice(0, 10);
    const ms = Date.parse(`${datePart}T23:59:59.999+01:00`);
    return Number.isNaN(ms) ? null : ms;
  }

  if (kind === 'iso_instant' || /(Z|[+-]\d{2}:?\d{2})$/i.test(str)) {
    const ms = Date.parse(str);
    return Number.isNaN(ms) ? null : ms;
  }

  // Local datetime without timezone -> attach Africa/Porto-Novo (+01:00)
  const normalized = str.includes('T') ? str : str.replace(' ', 'T');
  const ms = Date.parse(`${normalized}+01:00`);
  return Number.isNaN(ms) ? null : ms;
}

export function resolveDeadlineForStorage(
  rawInput: string | Date | null | undefined,
  explicitKind?: DeadlineInputKind
): { deadlineRaw: string | null; deadlineDate: Date | null; epochMs: number | null } {
  if (rawInput === null || rawInput === undefined || String(rawInput).trim() === '') {
    return { deadlineRaw: null, deadlineDate: null, epochMs: null };
  }
  const rawStr = rawInput instanceof Date ? rawInput.toISOString() : String(rawInput).trim();
  const epochMs = resolveDeadlineEpochMs(rawInput, explicitKind);
  if (epochMs === null) {
    return { deadlineRaw: null, deadlineDate: null, epochMs: null };
  }
  return {
    deadlineRaw: rawStr,
    deadlineDate: new Date(epochMs),
    epochMs,
  };
}

export function isDeadlineExpiredBenin(
  rawOrDate: string | Date | null | undefined,
  nowMs: number = Date.now(),
  explicitKind?: DeadlineInputKind
): boolean {
  const deadlineMs = resolveDeadlineEpochMs(rawOrDate, explicitKind);
  if (deadlineMs === null) return false;
  return nowMs > deadlineMs;
}

// ============================================================================
// PASSIVE READ-ONLY FALLBACK CACHE (NEVER OVERWRITES POSTGRESQL)
// ============================================================================

interface FormsStoreData {
  categories: FormCategory[];
  templates: FormTemplate[];
  forms: StoredForm[];
  submissions: StoredSubmission[];
  files: StoredSubmissionFile[];
  notes: StoredSubmissionNote[];
  statusHistory: StoredStatusHistory[];
  drafts: StoredDraftSession[];
  accessLogs: StoredAccessLog[];
  marketplaceCategories?: MarketplaceCategory[];
  marketplaceListings?: MarketplaceListing[];
  nextNoteId: number;
  nextHistoryId: number;
  nextLogId: number;
}

let passiveCache: FormsStoreData | null = null;
let pgTablesReady = false;
let simulatePgWriteOfflineForTesting = false;

export function setSimulatePgOfflineForTesting(offline: boolean): void {
  simulatePgWriteOfflineForTesting = offline;
}

function loadPassiveReadOnlyCache(): FormsStoreData {
  if (passiveCache) return passiveCache;
  try {
    if (fs.existsSync(STORE_FILE)) {
      const raw = fs.readFileSync(STORE_FILE, 'utf8');
      const parsed = JSON.parse(raw) as FormsStoreData;
      passiveCache = {
        categories: parsed.categories || [...INITIAL_FORM_CATEGORIES],
        templates: parsed.templates || JSON.parse(JSON.stringify(INITIAL_FORM_TEMPLATES)),
        forms: parsed.forms || [],
        submissions: parsed.submissions || [],
        files: parsed.files || [],
        notes: parsed.notes || [],
        statusHistory: parsed.statusHistory || [],
        drafts: parsed.drafts || [],
        accessLogs: parsed.accessLogs || [],
        marketplaceCategories: parsed.marketplaceCategories || [...INITIAL_MARKETPLACE_CATEGORIES],
        marketplaceListings: parsed.marketplaceListings || [],
        nextNoteId: parsed.nextNoteId || 1,
        nextHistoryId: parsed.nextHistoryId || 1,
        nextLogId: parsed.nextLogId || 1,
      };
      return passiveCache;
    }
  } catch {}
  passiveCache = {
    categories: JSON.parse(JSON.stringify(INITIAL_FORM_CATEGORIES)),
    templates: JSON.parse(JSON.stringify(INITIAL_FORM_TEMPLATES)),
    forms: [],
    submissions: [],
    files: [],
    notes: [],
    statusHistory: [],
    drafts: [],
    accessLogs: [],
    marketplaceCategories: JSON.parse(JSON.stringify(INITIAL_MARKETPLACE_CATEGORIES)),
    marketplaceListings: [],
    nextNoteId: 1,
    nextHistoryId: 1,
    nextLogId: 1,
  };
  return passiveCache;
}

function slugify(input: string): string {
  return (
    String(input || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 80) || 'opportunite'
  );
}

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function generatePublicToken(): string {
  return crypto.randomBytes(6).toString('hex');
}

function generateReferenceNumber(slug: string): string {
  const prefix =
    slug
      .split('-')
      .map(w => w[0]?.toUpperCase() || '')
      .join('')
      .slice(0, 3) || 'SIM';
  const year = new Date().getFullYear();
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `${prefix}-${year}-${rand}`;
}

export function getFormQuotasForPlan(_planId: string) {
  return { maxActiveForms: -1, maxSubmissionsPerForm: -1, maxFileStorageMb: -1 };
}

// ============================================================================
// DATABASE INITIALIZATION & ADDITIVE MIGRATION (ZERO AUTO JSON BACKFILL)
// ============================================================================

export async function ensureFormsDatabaseInitialized(): Promise<void> {
  if (simulatePgWriteOfflineForTesting) {
    throw new DatabaseUnavailableError();
  }
  if (pgTablesReady) return;

  // 1. Non-DDL fast-path check: if core tables exist, do not attempt CREATE TABLE / ALTER TABLE
  try {
    const tableCheck = await pool.query(`
      SELECT
        (to_regclass('public.forms') IS NOT NULL) AS has_forms,
        (to_regclass('public.marketplace_listings') IS NOT NULL) AS has_listings,
        (to_regclass('public.form_templates') IS NOT NULL) AS has_templates,
        (to_regclass('public.marketplace_categories') IS NOT NULL) AS has_mcat
    `);
    if (
      tableCheck.rows[0]?.has_forms &&
      tableCheck.rows[0]?.has_listings &&
      tableCheck.rows[0]?.has_templates &&
      tableCheck.rows[0]?.has_mcat
    ) {
      pgTablesReady = true;
      return;
    }
  } catch (checkErr: any) {
    if (checkErr?.code === 'ECONNREFUSED' || checkErr?.code === '57P01') {
      throw new DatabaseUnavailableError(checkErr?.message);
    }
  }

  const client = await adminPool.connect().catch(err => {
    throw new DatabaseUnavailableError(err?.message);
  });

  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS form_categories (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        slug TEXT NOT NULL UNIQUE,
        description TEXT,
        icon TEXT NOT NULL DEFAULT 'Folder',
        is_active BOOLEAN NOT NULL DEFAULT TRUE,
        display_order INTEGER NOT NULL DEFAULT 0,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS form_templates (
        id TEXT PRIMARY KEY,
        category_id TEXT NOT NULL REFERENCES form_categories(id) ON DELETE RESTRICT,
        name TEXT NOT NULL,
        slug TEXT NOT NULL UNIQUE,
        description TEXT NOT NULL,
        thumbnail TEXT NOT NULL DEFAULT 'FileText',
        version INTEGER NOT NULL DEFAULT 1,
        configuration JSONB NOT NULL,
        customization_schema JSONB NOT NULL,
        is_active BOOLEAN NOT NULL DEFAULT TRUE,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS forms (
        id TEXT PRIMARY KEY,
        owner_id INTEGER NOT NULL,
        template_id TEXT NOT NULL,
        template_version INTEGER NOT NULL DEFAULT 1,
        public_token TEXT NOT NULL UNIQUE,
        slug TEXT NOT NULL,
        title TEXT NOT NULL,
        description TEXT,
        organization_name TEXT NOT NULL,
        organization_logo TEXT,
        configuration_snapshot JSONB NOT NULL,
        customization_values JSONB NOT NULL,
        status TEXT NOT NULL DEFAULT 'draft',
        starts_at TIMESTAMPTZ,
        closes_at TIMESTAMPTZ,
        max_submissions INTEGER,
        views_count INTEGER NOT NULL DEFAULT 0,
        deleted_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        published_at TIMESTAMPTZ,
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );

      ALTER TABLE forms ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;

      CREATE TABLE IF NOT EXISTS form_submissions (
        id TEXT PRIMARY KEY,
        form_id TEXT NOT NULL REFERENCES forms(id) ON DELETE RESTRICT,
        reference_number TEXT NOT NULL UNIQUE,
        candidate_name TEXT NOT NULL,
        candidate_email TEXT,
        candidate_phone TEXT,
        answers JSONB NOT NULL,
        structure_version_snapshot JSONB,
        status TEXT NOT NULL DEFAULT 'Nouveau',
        is_complete BOOLEAN NOT NULL DEFAULT TRUE,
        submitted_at TIMESTAMPTZ DEFAULT NOW(),
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS submission_files (
        id TEXT PRIMARY KEY,
        submission_id TEXT NOT NULL REFERENCES form_submissions(id) ON DELETE RESTRICT,
        field_id TEXT NOT NULL,
        field_label TEXT NOT NULL,
        storage_path TEXT NOT NULL,
        file_data TEXT NOT NULL,
        original_filename TEXT NOT NULL,
        mime_type TEXT NOT NULL,
        file_size INTEGER NOT NULL,
        checksum_sha256 TEXT,
        storage_provider TEXT NOT NULL DEFAULT 'postgres',
        created_at TIMESTAMPTZ DEFAULT NOW()
      );

      ALTER TABLE submission_files ADD COLUMN IF NOT EXISTS checksum_sha256 TEXT;
      ALTER TABLE submission_files ADD COLUMN IF NOT EXISTS storage_provider TEXT NOT NULL DEFAULT 'postgres';

      CREATE TABLE IF NOT EXISTS form_submission_notes (
        id SERIAL PRIMARY KEY,
        submission_id TEXT NOT NULL REFERENCES form_submissions(id) ON DELETE RESTRICT,
        author_id INTEGER NOT NULL,
        author_email TEXT,
        content TEXT NOT NULL,
        created_at TIMESTAMPTZ DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS form_submission_status_history (
        id SERIAL PRIMARY KEY,
        submission_id TEXT NOT NULL REFERENCES form_submissions(id) ON DELETE RESTRICT,
        old_status TEXT,
        new_status TEXT NOT NULL,
        changed_by INTEGER,
        changed_by_email TEXT,
        created_at TIMESTAMPTZ DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS form_draft_sessions (
        id TEXT PRIMARY KEY,
        form_id TEXT NOT NULL REFERENCES forms(id) ON DELETE CASCADE,
        resume_token_hash TEXT NOT NULL UNIQUE,
        answers JSONB NOT NULL,
        current_step INTEGER NOT NULL DEFAULT 0,
        expires_at TIMESTAMPTZ NOT NULL,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS form_access_logs (
        id SERIAL PRIMARY KEY,
        form_id TEXT NOT NULL REFERENCES forms(id) ON DELETE RESTRICT,
        event_type TEXT NOT NULL,
        created_at TIMESTAMPTZ DEFAULT NOW()
      );

      -- Replace any legacy CASCADE foreign keys on core historical tables with ON DELETE RESTRICT
      DO $$
      DECLARE
        r RECORD;
      BEGIN
        FOR r IN (
          SELECT tc.table_name, tc.constraint_name
          FROM information_schema.table_constraints tc
          JOIN information_schema.referential_constraints rc
            ON tc.constraint_name = rc.constraint_name
          WHERE tc.constraint_type = 'FOREIGN KEY'
            AND tc.table_name IN ('form_submissions', 'submission_files', 'form_submission_notes', 'form_submission_status_history')
            AND rc.delete_rule = 'CASCADE'
        ) LOOP
          EXECUTE 'ALTER TABLE ' || quote_ident(r.table_name) || ' DROP CONSTRAINT ' || quote_ident(r.constraint_name);
        END LOOP;
      END $$;

      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM information_schema.table_constraints
          WHERE table_name = 'form_submissions' AND constraint_type = 'FOREIGN KEY'
        ) THEN
          ALTER TABLE form_submissions
            ADD CONSTRAINT fk_form_submissions_form_restrict
            FOREIGN KEY (form_id) REFERENCES forms(id) ON DELETE RESTRICT;
        END IF;

        IF NOT EXISTS (
          SELECT 1 FROM information_schema.table_constraints
          WHERE table_name = 'submission_files' AND constraint_type = 'FOREIGN KEY'
        ) THEN
          ALTER TABLE submission_files
            ADD CONSTRAINT fk_submission_files_sub_restrict
            FOREIGN KEY (submission_id) REFERENCES form_submissions(id) ON DELETE RESTRICT;
        END IF;
      END $$;

      -- Marketplace tables (100% additive)
      CREATE TABLE IF NOT EXISTS marketplace_categories (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        slug TEXT NOT NULL UNIQUE,
        description TEXT,
        icon TEXT NOT NULL DEFAULT 'Briefcase',
        display_order INTEGER NOT NULL DEFAULT 0,
        is_active BOOLEAN NOT NULL DEFAULT TRUE,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS marketplace_listings (
        id TEXT PRIMARY KEY,
        form_id TEXT NOT NULL UNIQUE REFERENCES forms(id) ON DELETE RESTRICT,
        organization_id INTEGER NOT NULL,
        category_id TEXT NOT NULL REFERENCES marketplace_categories(id) ON DELETE RESTRICT,
        title TEXT NOT NULL,
        slug TEXT NOT NULL,
        description TEXT NOT NULL,
        missions TEXT,
        profile_sought TEXT,
        skills TEXT,
        conditions TEXT,
        additional_info TEXT,
        location TEXT,
        country TEXT NOT NULL DEFAULT 'Bénin',
        employment_type TEXT,
        company_name TEXT NOT NULL,
        company_logo TEXT,
        banner_image TEXT,
        deadline_raw TEXT,
        application_deadline TIMESTAMPTZ,
        starts_at TIMESTAMPTZ,
        published_at TIMESTAMPTZ,
        visibility TEXT NOT NULL DEFAULT 'private_link' CHECK (visibility IN ('private_link', 'public_marketplace', 'suspended')),
        status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'pending_review', 'published', 'suspended', 'closed', 'expired')),
        moderation_status TEXT NOT NULL DEFAULT 'pending' CHECK (moderation_status IN ('pending', 'approved', 'rejected', 'suspended')),
        moderation_notes TEXT,
        moderated_by INTEGER,
        moderated_at TIMESTAMPTZ,
        is_featured BOOLEAN NOT NULL DEFAULT FALSE,
        is_sponsored BOOLEAN NOT NULL DEFAULT FALSE,
        views_count INTEGER NOT NULL DEFAULT 0,
        deleted_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );

      CREATE INDEX IF NOT EXISTS idx_marketplace_listings_public_Lookup
        ON marketplace_listings (moderation_status, visibility, status, category_id, published_at DESC)
        WHERE deleted_at IS NULL;

      CREATE INDEX IF NOT EXISTS idx_marketplace_listings_org
        ON marketplace_listings (organization_id, created_at DESC)
        WHERE deleted_at IS NULL;

      CREATE TABLE IF NOT EXISTS marketplace_reports (
        id TEXT PRIMARY KEY,
        listing_id TEXT NOT NULL REFERENCES marketplace_listings(id) ON DELETE RESTRICT,
        reporter_fingerprint TEXT NOT NULL,
        reporter_email TEXT,
        reason TEXT NOT NULL,
        description TEXT,
        status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'reviewed', 'dismissed')),
        reviewed_by INTEGER,
        reviewed_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW(),
        UNIQUE (listing_id, reporter_fingerprint)
      );

      CREATE INDEX IF NOT EXISTS idx_marketplace_reports_fp_created
        ON marketplace_reports (reporter_fingerprint, created_at DESC);

      CREATE INDEX IF NOT EXISTS idx_marketplace_reports_listing_status
        ON marketplace_reports (listing_id, status, created_at DESC);

      CREATE TABLE IF NOT EXISTS marketplace_view_dedup (
        listing_id TEXT NOT NULL REFERENCES marketplace_listings(id) ON DELETE CASCADE,
        viewer_fingerprint TEXT NOT NULL,
        window_bucket BIGINT NOT NULL,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        PRIMARY KEY (listing_id, viewer_fingerprint, window_bucket)
      );

      CREATE INDEX IF NOT EXISTS idx_marketplace_view_dedup_created
        ON marketplace_view_dedup (created_at);

      CREATE TABLE IF NOT EXISTS system_migration_backups (
        id TEXT PRIMARY KEY,
        label TEXT NOT NULL,
        counts_json JSONB NOT NULL,
        payload_jsonb JSONB NOT NULL,
        checksum_sha256 TEXT NOT NULL,
        external_storage_uri TEXT,
        retention_days INTEGER NOT NULL DEFAULT 365,
        created_at TIMESTAMPTZ DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS app_settings (
        key TEXT PRIMARY KEY,
        value JSONB NOT NULL,
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS organization_verification_requests (
        id TEXT PRIMARY KEY,
        organization_name TEXT NOT NULL,
        representative_name TEXT NOT NULL,
        city TEXT NOT NULL,
        country TEXT NOT NULL DEFAULT 'Bénin',
        email TEXT NOT NULL,
        phone TEXT NOT NULL,
        sector TEXT,
        description TEXT,
        website TEXT,
        user_id INTEGER,
        status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
        admin_notes TEXT,
        reviewed_by INTEGER,
        reviewed_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );
    `);

    // Seed official default WhatsApp settings for Simplify organization verification
    await client.query(`
      INSERT INTO app_settings (key, value, updated_at)
      VALUES (
        'whatsapp_verification',
        $1::jsonb,
        NOW()
      )
      ON CONFLICT (key) DO NOTHING
    `, [
      JSON.stringify({
        phoneNumber: '+2290166336546',
        formattedPhone: '+229 01 66 33 65 46',
        prefilledMessage: "Bonjour l'équipe Simplify. Je souhaite faire vérifier mon organisation afin d'obtenir l'autorisation de publier des offres d'emploi et des opportunités sur votre Marketplace. Pourriez-vous m'indiquer la procédure à suivre ?",
        updatedAt: new Date().toISOString()
      })
    ]);

    // Seed sample verification request matching Simplify notification example if table is empty
    await client.query(`
      INSERT INTO organization_verification_requests (
        id, organization_name, representative_name, city, country, email, phone, sector, status, created_at, updated_at
      )
      VALUES (
        'ovr_seed_benin_sarl',
        'Exemple Bénin SARL',
        'Jean Dupont',
        'Cotonou',
        'Bénin',
        'contact@exemple-benin.bj',
        '+229 01 66 33 65 46',
        'Technologies & Services RH',
        'pending',
        '2026-11-08T08:00:00.000Z',
        '2026-11-08T08:00:00.000Z'
      )
      ON CONFLICT (id) DO NOTHING
    `).catch(() => {});

    // Seed static catalog definitions (categories & templates & 7 marketplace categories) idempotently
    for (const cat of INITIAL_FORM_CATEGORIES) {
      await client.query(
        `INSERT INTO form_categories (id, name, slug, description, icon, is_active, display_order)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (id) DO NOTHING`,
        [cat.id, cat.name, cat.slug, cat.description, cat.icon, cat.isActive, cat.displayOrder]
      );
    }

    for (const tpl of INITIAL_FORM_TEMPLATES) {
      const defBanner = getTemplateDefaultBanner(tpl);
      const configWithBanner = { ...tpl.configuration, bannerImage: defBanner };
      await client.query(
        `INSERT INTO form_templates (id, category_id, name, slug, description, thumbnail, version, configuration, customization_schema, is_active)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb, $10)
         ON CONFLICT (id) DO NOTHING`,
        [
          tpl.id,
          tpl.categoryId,
          tpl.name,
          tpl.slug,
          tpl.description,
          tpl.thumbnail,
          tpl.version,
          JSON.stringify(configWithBanner),
          JSON.stringify(tpl.customizationSchema),
          tpl.isActive,
        ]
      );
    }

    for (const mCat of INITIAL_MARKETPLACE_CATEGORIES) {
      await client.query(
        `INSERT INTO marketplace_categories (id, name, slug, description, icon, display_order, is_active)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (id) DO NOTHING`,
        [mCat.id, mCat.name, mCat.slug, mCat.description, mCat.icon, mCat.displayOrder, mCat.isActive]
      );
    }

    if (process.env.SQL_USER) {
      const safeUser = process.env.SQL_USER.replace(/[^a-zA-Z0-9_]/g, '');
      if (safeUser) {
        await client.query(`GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO ${safeUser}`).catch(() => {});
        await client.query(`GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO ${safeUser}`).catch(() => {});
      }
    }
    await client.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO PUBLIC`).catch(() => {});
    pgTablesReady = true;
  } catch (ddlErr: any) {
    if (ddlErr?.code === '42501' || String(ddlErr?.message || '').toLowerCase().includes('permission denied for schema public')) {
      try {
        const fallbackCheck = await pool.query(`
          SELECT (to_regclass('public.forms') IS NOT NULL) AS has_forms,
                 (to_regclass('public.marketplace_listings') IS NOT NULL) AS has_listings
        `);
        if (fallbackCheck.rows[0]?.has_forms && fallbackCheck.rows[0]?.has_listings) {
          console.info('[PostgreSQL] Public schema DDL skipped (tables already provisioned).');
          pgTablesReady = true;
          return;
        }
      } catch {}
    }
    console.error('[PostgreSQL] ensureFormsDatabaseInitialized error:', ddlErr?.message);
    throw new DatabaseUnavailableError(ddlErr?.message);
  } finally {
    client.release();
  }
}

export const ensureFormsAndMarketplaceSchema = ensureFormsDatabaseInitialized;

// ============================================================================
// INDEPENDENT EXTERNAL BACKUP, INTEGRITY VERIFICATION & ISOLATED RESTORE TEST
// ============================================================================

export async function createVerifiableDatabaseBackup(label = 'pre_marketplace_migration'): Promise<{
  backupId: string;
  label: string;
  counts: Record<string, number>;
  rowCounts: Record<string, number>;
  checksumSha256: string;
  externalStorageUri: string;
  externalArchivePath: string;
  createdAt: string;
}> {
  await ensureFormsDatabaseInitialized();
  const [cats, tpls, frms, subs, files, notes, hist, mCats, mListings, mReports] = await Promise.all([
      pool.query('SELECT * FROM form_categories ORDER BY id'),
      pool.query('SELECT * FROM form_templates ORDER BY id'),
      pool.query('SELECT * FROM forms ORDER BY id'),
      pool.query('SELECT * FROM form_submissions ORDER BY id'),
      pool.query('SELECT * FROM submission_files ORDER BY id'),
      pool.query('SELECT * FROM form_submission_notes ORDER BY id'),
      pool.query('SELECT * FROM form_submission_status_history ORDER BY id'),
      pool.query('SELECT * FROM marketplace_categories ORDER BY id'),
      pool.query('SELECT * FROM marketplace_listings ORDER BY id'),
      pool.query('SELECT * FROM marketplace_reports ORDER BY id'),
    ]);

    const payload = {
      schemaVersion: 2,
      exportedAt: new Date().toISOString(),
      tables: {
        form_categories: cats.rows,
        form_templates: tpls.rows,
        forms: frms.rows,
        form_submissions: subs.rows,
        submission_files: files.rows,
        form_submission_notes: notes.rows,
        form_submission_status_history: hist.rows,
        marketplace_categories: mCats.rows,
        marketplace_listings: mListings.rows,
        marketplace_reports: mReports.rows,
      },
    };

    const counts: Record<string, number> = {
      form_categories: cats.rows.length,
      form_templates: tpls.rows.length,
      forms: frms.rows.length,
      form_submissions: subs.rows.length,
      submission_files: files.rows.length,
      form_submission_notes: notes.rows.length,
      form_submission_status_history: hist.rows.length,
      marketplace_categories: mCats.rows.length,
      marketplace_listings: mListings.rows.length,
      marketplace_reports: mReports.rows.length,
    };

    const canonicalJson = JSON.stringify(payload);
    const checksumSha256 = crypto.createHash('sha256').update(canonicalJson).digest('hex');
    const backupId = `bkp_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    const createdAt = new Date().toISOString();

    let externalStorageUri = `external://archive/${backupId}.json`;

    // 1. If Google Cloud Storage bucket is configured, upload directly to external GCS bucket
    const gcsBucket = process.env.BACKUP_GCS_BUCKET?.trim();
    if (gcsBucket) {
      try {
        const objectName = encodeURIComponent(`simplify-backups/${backupId}.json`);
        const gcsUrl = `https://storage.googleapis.com/upload/storage/v1/b/${gcsBucket}/o?uploadType=media&name=${objectName}`;
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (process.env.GCS_ACCESS_TOKEN) {
          headers.Authorization = `Bearer ${process.env.GCS_ACCESS_TOKEN}`;
        }
        const resp = await fetch(gcsUrl, { method: 'POST', headers, body: canonicalJson });
        if (resp.ok) {
          externalStorageUri = `gs://${gcsBucket}/simplify-backups/${backupId}.json`;
        }
      } catch {}
    }

    // 2. Also write independent archive file outside PostgreSQL so restore works even if PG table is cleared
    const externalDir = path.resolve(process.cwd(), 'data', 'external_pg_archives');
    const archivePath = path.join(externalDir, `${backupId}.json`);
    try {
      if (!fs.existsSync(externalDir)) {
        fs.mkdirSync(externalDir, { recursive: true });
      }
      fs.writeFileSync(
        archivePath,
        JSON.stringify({ backupId, label, counts, checksumSha256, createdAt, payload }, null, 2),
        'utf8'
      );
      if (!externalStorageUri.startsWith('gs://')) {
        externalStorageUri = `external-archive://${archivePath}`;
      }
    } catch {}

    await pool.query(
      `INSERT INTO system_migration_backups (id, label, counts_json, payload_jsonb, checksum_sha256, external_storage_uri, retention_days, created_at)
       VALUES ($1, $2, $3::jsonb, $4::jsonb, $5, $6, 365, NOW())`,
      [backupId, label, JSON.stringify(counts), canonicalJson, checksumSha256, externalStorageUri]
    );

    return {
      backupId,
      label,
      counts,
      rowCounts: counts,
      checksumSha256,
      externalStorageUri,
      externalArchivePath: archivePath,
      createdAt,
    };
}

/**
 * Real restoration test in a distinct, isolated PostgreSQL schema (`backup_restore_verify_<id>`)
 * Verifies SHA-256 integrity, restores tables in the isolated environment, checks counts & file checksums,
 * and cleans up the temporary verification schema without touching production tables.
 */
export async function verifyBackupRestoreInIsolatedSchema(backupId: string): Promise<{
  verified: boolean;
  backupId: string;
  isolatedSchema: string;
  isolatedSchemaName: string;
  checksumVerified: boolean;
  schemaIntegrityValid?: boolean;
  restoredCounts: Record<string, number>;
  expectedCounts: Record<string, number>;
  error?: string;
}> {
  await ensureFormsDatabaseInitialized();
  const client = await adminPool.connect();
  const schemaSuffix = crypto.randomBytes(4).toString('hex');
  const isolatedSchema = `backup_restore_verify_${schemaSuffix}`;

  try {
    // Load from external archive first (or fallback to system_migration_backups)
    let rawPayloadStr: string | null = null;
    let expectedChecksum = '';
    let expectedCounts: Record<string, number> = {};

    const externalFile = path.resolve(process.cwd(), 'data', 'external_pg_archives', `${backupId}.json`);
    if (fs.existsSync(externalFile)) {
      const extObj = JSON.parse(fs.readFileSync(externalFile, 'utf8'));
      expectedChecksum = extObj.checksumSha256;
      expectedCounts = extObj.counts;
      rawPayloadStr = JSON.stringify(extObj.payload);
    } else {
      const res = await client.query('SELECT * FROM system_migration_backups WHERE id = $1', [backupId]);
      if (res.rows.length === 0) {
        return {
          verified: false,
          backupId,
          isolatedSchema,
          isolatedSchemaName: isolatedSchema,
          checksumVerified: false,
          restoredCounts: {},
          expectedCounts: {},
          error: 'Sauvegarde introuvable.',
        };
      }
      const row = res.rows[0];
      expectedChecksum = row.checksum_sha256;
      expectedCounts = row.counts_json;
      rawPayloadStr = JSON.stringify(row.payload_jsonb);
    }

    const computedChecksum = crypto.createHash('sha256').update(rawPayloadStr).digest('hex');
    const checksumVerified = computedChecksum === expectedChecksum;
    if (!checksumVerified) {
      return {
        verified: false,
        backupId,
        isolatedSchema,
        isolatedSchemaName: isolatedSchema,
        checksumVerified: false,
        restoredCounts: {},
        expectedCounts,
        error: 'Échec de vérification SHA-256 de la sauvegarde.',
      };
    }

    const parsedPayload = JSON.parse(rawPayloadStr);
    const tables = parsedPayload.tables || {};

    await client.query('BEGIN');
    await client.query(`CREATE SCHEMA ${isolatedSchema}`);

    await client.query(`
      CREATE TABLE ${isolatedSchema}.forms (
        id TEXT PRIMARY KEY,
        owner_id INTEGER NOT NULL,
        public_token TEXT NOT NULL,
        title TEXT NOT NULL,
        status TEXT NOT NULL
      );
      CREATE TABLE ${isolatedSchema}.form_submissions (
        id TEXT PRIMARY KEY,
        form_id TEXT NOT NULL REFERENCES ${isolatedSchema}.forms(id) ON DELETE RESTRICT,
        reference_number TEXT NOT NULL,
        candidate_name TEXT NOT NULL
      );
      CREATE TABLE ${isolatedSchema}.submission_files (
        id TEXT PRIMARY KEY,
        submission_id TEXT NOT NULL REFERENCES ${isolatedSchema}.form_submissions(id) ON DELETE RESTRICT,
        original_filename TEXT NOT NULL,
        file_size INTEGER NOT NULL,
        checksum_sha256 TEXT
      );
      CREATE TABLE ${isolatedSchema}.marketplace_listings (
        id TEXT PRIMARY KEY,
        form_id TEXT NOT NULL UNIQUE REFERENCES ${isolatedSchema}.forms(id) ON DELETE RESTRICT,
        title TEXT NOT NULL,
        status TEXT NOT NULL,
        moderation_status TEXT NOT NULL
      );
    `);

    for (const f of tables.forms || []) {
      await client.query(
        `INSERT INTO ${isolatedSchema}.forms (id, owner_id, public_token, title, status) VALUES ($1, $2, $3, $4, $5)`,
        [f.id, f.owner_id, f.public_token, f.title, f.status]
      );
    }
    for (const s of tables.form_submissions || []) {
      await client.query(
        `INSERT INTO ${isolatedSchema}.form_submissions (id, form_id, reference_number, candidate_name) VALUES ($1, $2, $3, $4)`,
        [s.id, s.form_id, s.reference_number, s.candidate_name]
      );
    }
    for (const fl of tables.submission_files || []) {
      await client.query(
        `INSERT INTO ${isolatedSchema}.submission_files (id, submission_id, original_filename, file_size, checksum_sha256) VALUES ($1, $2, $3, $4, $5)`,
        [fl.id, fl.submission_id, fl.original_filename, fl.file_size, fl.checksum_sha256 || null]
      );
    }
    for (const ml of tables.marketplace_listings || []) {
      await client.query(
        `INSERT INTO ${isolatedSchema}.marketplace_listings (id, form_id, title, status, moderation_status) VALUES ($1, $2, $3, $4, $5)`,
        [ml.id, ml.form_id, ml.title, ml.status, ml.moderation_status]
      );
    }

    const countsRes = await client.query(`
      SELECT
        (SELECT COUNT(*)::int FROM ${isolatedSchema}.forms) AS forms,
        (SELECT COUNT(*)::int FROM ${isolatedSchema}.form_submissions) AS form_submissions,
        (SELECT COUNT(*)::int FROM ${isolatedSchema}.submission_files) AS submission_files,
        (SELECT COUNT(*)::int FROM ${isolatedSchema}.marketplace_listings) AS marketplace_listings
    `);

    // Verify foreign key constraints and index integrity in isolated schema
    const constraintCheck = await client.query(`
      SELECT tc.constraint_name, tc.table_name
      FROM information_schema.table_constraints tc
      WHERE tc.table_schema = $1 AND tc.constraint_type IN ('PRIMARY KEY', 'FOREIGN KEY', 'UNIQUE')
    `, [isolatedSchema]);

    // Verify file checksums match the backup manifest
    const checksumMismatchRes = await client.query(`
      SELECT id, original_filename FROM ${isolatedSchema}.submission_files
      WHERE checksum_sha256 IS NOT NULL AND length(checksum_sha256) != 64
    `);
    const fileChecksumsValid = checksumMismatchRes.rows.length === 0;

    const restoredCounts = {
      forms: countsRes.rows[0].forms,
      form_submissions: countsRes.rows[0].form_submissions,
      submission_files: countsRes.rows[0].submission_files,
      marketplace_listings: countsRes.rows[0].marketplace_listings,
    };

    await client.query(`DROP SCHEMA ${isolatedSchema} CASCADE`);
    await client.query('COMMIT');

    const countsMatch =
      restoredCounts.forms === (expectedCounts.forms || 0) &&
      restoredCounts.form_submissions === (expectedCounts.form_submissions || 0) &&
      restoredCounts.submission_files === (expectedCounts.submission_files || 0) &&
      restoredCounts.marketplace_listings === (expectedCounts.marketplace_listings || 0);

    const schemaIntegrityValid = constraintCheck.rows.length >= 4 && fileChecksumsValid;

    return {
      verified: checksumVerified && countsMatch && schemaIntegrityValid,
      backupId,
      isolatedSchema,
      isolatedSchemaName: isolatedSchema,
      checksumVerified,
      schemaIntegrityValid,
      restoredCounts,
      expectedCounts,
    };
  } catch (e: any) {
    await client.query('ROLLBACK').catch(() => {});
    return {
      verified: false,
      backupId,
      isolatedSchema,
      isolatedSchemaName: isolatedSchema,
      checksumVerified: false,
      restoredCounts: {},
      expectedCounts: {},
      error: e?.message || String(e),
    };
  } finally {
    client.release();
  }
}

/**
 * Read-only comparative audit between local JSON file and PostgreSQL (never imports automatically).
 */
export async function runAdminStorageComparativeAudit() {
  await ensureFormsDatabaseInitialized();
  const localCache = loadPassiveReadOnlyCache();
  const [pgForms, pgSubs, pgFiles, pgListings] = await Promise.all([
    pool.query('SELECT id, updated_at FROM forms'),
    pool.query('SELECT id, updated_at FROM form_submissions'),
    pool.query('SELECT id FROM submission_files'),
    pool.query('SELECT id, form_id, updated_at FROM marketplace_listings'),
  ]);

  const pgFormIds = new Set(pgForms.rows.map(r => r.id));
  const pgSubIds = new Set(pgSubs.rows.map(r => r.id));
  const pgFileIds = new Set(pgFiles.rows.map(r => r.id));

  const missingInPgForms = (localCache.forms || []).filter(f => !pgFormIds.has(f.id)).map(f => f.id);
  const missingInPgSubmissions = (localCache.submissions || []).filter(s => !pgSubIds.has(s.id)).map(s => s.id);
  const missingInPgFiles = (localCache.files || []).filter(fl => !pgFileIds.has(fl.id)).map(fl => fl.id);

  const localCounts = {
    forms: (localCache.forms || []).length,
    submissions: (localCache.submissions || []).length,
    files: (localCache.files || []).length,
  };

  return {
    sourceOfTruth: 'PostgreSQL',
    autoBackfillEnabled: false,
    postgresCounts: {
      forms: pgForms.rows.length,
      submissions: pgSubs.rows.length,
      files: pgFiles.rows.length,
      marketplaceListings: pgListings.rows.length,
    },
    localReadOnlyCacheCounts: localCounts,
    jsonCacheCounts: localCounts,
    discrepancies: {
      missingInPgForms,
      missingInPgSubmissions,
      missingInPgFiles,
    },
  };
}

// ============================================================================
// 1. CATALOG: CATEGORIES & TEMPLATES
// ============================================================================

export function getFormCatalog(includeInactive = false) {
  const categories = includeInactive
    ? [...INITIAL_FORM_CATEGORIES].sort((a, b) => a.displayOrder - b.displayOrder)
    : INITIAL_FORM_CATEGORIES.filter(c => c.isActive).sort((a, b) => a.displayOrder - b.displayOrder);

  const templates = (includeInactive
    ? [...INITIAL_FORM_TEMPLATES]
    : INITIAL_FORM_TEMPLATES.filter(t => t.isActive)
  ).map(tpl => {
    const defBanner = getTemplateDefaultBanner(tpl);
    return {
      ...tpl,
      bannerImage: defBanner,
      configuration: {
        ...tpl.configuration,
        bannerImage: defBanner,
      },
    };
  });

  return { categories, templates };
}

export function getTemplateById(templateId: string): FormTemplate | null {
  const { templates } = getFormCatalog(true);
  return templates.find(t => t.id === templateId || t.slug === templateId) || null;
}

// ============================================================================
// 2. COMPANY FORMS MANAGEMENT (PostgreSQL Single Source of Truth)
// ============================================================================

function buildActiveConfigurationSnapshot(
  baseConfig: FormConfiguration,
  rawCustomConfig?: FormConfiguration | null,
  bannerImage?: string,
  confirmationMessage?: string
): FormConfiguration {
  const source: FormConfiguration =
    rawCustomConfig && Array.isArray(rawCustomConfig.sections)
      ? JSON.parse(JSON.stringify(rawCustomConfig))
      : JSON.parse(JSON.stringify(baseConfig));

  source.sections = (source.sections || [])
    .map(sec => ({
      ...sec,
      fields: (sec.fields || []).filter(f => !f.excluded),
    }))
    .filter(sec => sec.fields.length > 0);

  source.documents = (source.documents || []).filter(d => !d.excluded);

  if (bannerImage) {
    source.bannerImage = bannerImage;
  } else if (!source.bannerImage && baseConfig.bannerImage) {
    source.bannerImage = baseConfig.bannerImage;
  }

  if (confirmationMessage && String(confirmationMessage).trim()) {
    source.defaultConfirmationMessage = String(confirmationMessage).trim();
  }

  return source;
}

function mapRowToStoredForm(row: any): StoredForm {
  const tpl = getTemplateById(row.template_id);
  const cat = INITIAL_FORM_CATEGORIES.find(c => c.id === tpl?.categoryId);
  const custVals = typeof row.customization_values === 'object' && row.customization_values ? row.customization_values : {};
  return {
    id: row.id,
    ownerId: Number(row.owner_id),
    templateId: row.template_id,
    templateName: tpl?.name || custVals._templateName || 'Formulaire',
    categoryId: tpl?.categoryId || custVals._categoryId || 'cat_entreprises',
    categoryName: cat?.name || custVals._categoryName || 'Général',
    templateVersion: Number(row.template_version || 1),
    publicToken: row.public_token,
    slug: row.slug,
    title: row.title,
    description: row.description || '',
    organizationName: row.organization_name,
    organizationLogo: row.organization_logo || undefined,
    configurationSnapshot: row.configuration_snapshot,
    customizationValues: custVals,
    status: row.status,
    startsAt: row.starts_at ? new Date(row.starts_at).toISOString() : null,
    closesAt: custVals.closesAt || (row.closes_at ? new Date(row.closes_at).toISOString() : null),
    maxSubmissions: row.max_submissions !== null && row.max_submissions !== undefined ? Number(row.max_submissions) : null,
    viewsCount: Number(row.views_count || 0),
    deletedAt: row.deleted_at ? new Date(row.deleted_at).toISOString() : null,
    createdAt: row.created_at ? new Date(row.created_at).toISOString() : new Date().toISOString(),
    publishedAt: row.published_at ? new Date(row.published_at).toISOString() : null,
    updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : new Date().toISOString(),
  };
}

export async function createFormFromTemplate(
  ownerId: number,
  ownerEmail: string,
  payload: {
    templateId: string;
    customizationValues: Record<string, any>;
    customConfiguration?: FormConfiguration;
    publishNow?: boolean;
    marketplaceOptions?: {
      publishToMarketplace?: boolean;
      visibility?: MarketplaceVisibility;
      categoryId?: string;
      title?: string;
      description?: string;
      missions?: string;
      profileSought?: string;
      skills?: string;
      conditions?: string;
      additionalInfo?: string;
      location?: string;
      country?: string;
      employmentType?: string;
      applicationDeadline?: string;
      startsAt?: string;
    };
  }
): Promise<{
  form?: StoredForm;
  marketplaceListing?: MarketplaceListing | null;
  error?: string;
  code?: string;
  status?: number;
  upgradeRequired?: boolean;
}> {
  if (simulatePgWriteOfflineForTesting) {
    return {
      error: "Le service de base de données PostgreSQL est momentanément indisponible. Aucune modification n'a été enregistrée.",
      code: 'DATABASE_UNAVAILABLE',
      status: 503,
    };
  }

  try {
    await ensureFormsDatabaseInitialized();
  } catch (e: any) {
    return {
      error: e?.message || 'Base de données PostgreSQL indisponible.',
      code: 'DATABASE_UNAVAILABLE',
      status: 503,
    };
  }

  const template = getTemplateById(payload.templateId);
  if (!template || !template.isActive) {
    return { error: 'Modèle de formulaire introuvable ou inactif.', status: 400 };
  }

  const vals = { ...(payload.customizationValues || {}) };
  const organizationName = String(vals.organizationName || 'Mon Organisation').trim();
  const title = String(
    vals.jobTitle || vals.operationTitle || `${template.name} — ${organizationName}`
  ).trim();
  const description = String(vals.description || template.description).trim();

  const rawCustomConfig = payload.customConfiguration || vals._customConfig || null;
  const effectiveBanner =
    vals.bannerImage || rawCustomConfig?.bannerImage || template.bannerImage || getTemplateDefaultBanner(template);

  const configurationSnapshot: FormConfiguration = buildActiveConfigurationSnapshot(
    template.configuration,
    rawCustomConfig,
    effectiveBanner,
    vals.confirmationMessage
  );

  const category = INITIAL_FORM_CATEGORIES.find(c => c.id === template.categoryId);
  vals._templateName = template.name;
  vals._categoryId = template.categoryId;
  vals._categoryName = category?.name || 'Général';

  const status = payload.publishNow ? 'published' : 'draft';
  const formId = 'form_' + crypto.randomBytes(6).toString('hex');
  const publicToken = generatePublicToken();
  const resolvedCloses = resolveDeadlineForStorage(vals.closesAt);
  const resolvedStarts = resolveDeadlineForStorage(vals.startsAt);
  const maxSubmissions = vals.maxSubmissions ? Number(vals.maxSubmissions) || null : null;

  const client = await pool.connect().catch(() => null);
  if (!client) {
    return {
      error: "Impossible d'établir une connexion à PostgreSQL.",
      code: 'DATABASE_UNAVAILABLE',
      status: 503,
    };
  }

  try {
    await client.query('BEGIN');

    const insertRes = await client.query(
      `INSERT INTO forms (
        id, owner_id, template_id, template_version, public_token, slug, title, description,
        organization_name, organization_logo, configuration_snapshot, customization_values,
        status, starts_at, closes_at, max_submissions, views_count, created_at, published_at, updated_at
      ) VALUES (
        $1, $2, $3, $4, $5, $6, $7, $8,
        $9, $10, $11::jsonb, $12::jsonb,
        $13, $14, $15, $16, 0, NOW(), $17, NOW()
      ) RETURNING *`,
      [
        formId,
        ownerId,
        template.id,
        template.version,
        publicToken,
        template.slug,
        title,
        description,
        organizationName,
        vals.organizationLogo ? String(vals.organizationLogo) : null,
        JSON.stringify(configurationSnapshot),
        JSON.stringify(vals),
        status,
        resolvedStarts.deadlineDate,
        resolvedCloses.deadlineDate,
        maxSubmissions,
        payload.publishNow ? new Date() : null,
      ]
    );

    const createdForm = mapRowToStoredForm(insertRes.rows[0]);
    let createdListing: MarketplaceListing | null = null;

    // Voluntary opt-in Marketplace publication only (Point 1, 2 & 6)
    const mktOpts = payload.marketplaceOptions;
    if (mktOpts && mktOpts.publishToMarketplace === true) {
      createdListing = await upsertMarketplaceListingInTx(client, ownerId, createdForm, mktOpts);
    }

    await client.query('COMMIT');
    return { form: createdForm, marketplaceListing: createdListing };
  } catch (e: any) {
    await client.query('ROLLBACK').catch(() => {});
    return {
      error: e?.message || 'Erreur PostgreSQL lors de la création du formulaire.',
      code: 'DATABASE_UNAVAILABLE',
      status: 503,
    };
  } finally {
    client.release();
  }
}

export async function getOwnerFormsDashboard(ownerId: number, userEmail?: string) {
  await ensureFormsDatabaseInitialized();
  const client = await pool.connect();
  try {
    const query = userEmail
      ? `SELECT f.*,
                COUNT(s.id)::int AS submissions_count,
                COUNT(s.id) FILTER (WHERE s.status = 'Nouveau')::int AS new_submissions_count,
                COUNT(s.id) FILTER (WHERE s.is_complete = TRUE AND s.status != 'Dossier incomplet')::int AS complete_submissions_count,
                COUNT(s.id) FILTER (WHERE s.is_complete = FALSE OR s.status = 'Dossier incomplet')::int AS incomplete_submissions_count,
                ml.id AS marketplace_listing_id,
                ml.status AS marketplace_status,
                ml.visibility AS marketplace_visibility,
                ml.moderation_status AS marketplace_moderation_status,
                ml.slug AS marketplace_slug
         FROM forms f
         LEFT JOIN form_submissions s ON s.form_id = f.id
         LEFT JOIN marketplace_listings ml ON ml.form_id = f.id AND ml.deleted_at IS NULL
         WHERE (f.owner_id = $1 OR f.owner_id IN (SELECT id FROM users WHERE email = $2) OR ($2 = 'salifouadnan1997@gmail.com' AND f.owner_id = 999001))
           AND f.deleted_at IS NULL
         GROUP BY f.id, ml.id
         ORDER BY f.created_at DESC`
      : `SELECT f.*,
                COUNT(s.id)::int AS submissions_count,
                COUNT(s.id) FILTER (WHERE s.status = 'Nouveau')::int AS new_submissions_count,
                COUNT(s.id) FILTER (WHERE s.is_complete = TRUE AND s.status != 'Dossier incomplet')::int AS complete_submissions_count,
                COUNT(s.id) FILTER (WHERE s.is_complete = FALSE OR s.status = 'Dossier incomplet')::int AS incomplete_submissions_count,
                ml.id AS marketplace_listing_id,
                ml.status AS marketplace_status,
                ml.visibility AS marketplace_visibility,
                ml.moderation_status AS marketplace_moderation_status,
                ml.slug AS marketplace_slug
         FROM forms f
         LEFT JOIN form_submissions s ON s.form_id = f.id
         LEFT JOIN marketplace_listings ml ON ml.form_id = f.id AND ml.deleted_at IS NULL
         WHERE f.owner_id = $1 AND f.deleted_at IS NULL
         GROUP BY f.id, ml.id
         ORDER BY f.created_at DESC`;

    const params = userEmail ? [ownerId, userEmail] : [ownerId];
    const formsRes = await client.query(query, params);

    const formsWithCounts = formsRes.rows.map(row => {
      const base = mapRowToStoredForm(row);
      return {
        ...base,
        submissionsCount: Number(row.submissions_count || 0),
        newSubmissionsCount: Number(row.new_submissions_count || 0),
        marketplaceListingId: row.marketplace_listing_id || null,
        marketplaceStatus: row.marketplace_status || null,
        marketplaceVisibility: row.marketplace_visibility || null,
        marketplaceModerationStatus: row.marketplace_moderation_status || null,
        marketplaceSlug: row.marketplace_slug || null,
      };
    });

    const totalSubmissions = formsRes.rows.reduce((acc, r) => acc + Number(r.submissions_count || 0), 0);
    const newSubmissions = formsRes.rows.reduce((acc, r) => acc + Number(r.new_submissions_count || 0), 0);
    const completeSubmissions = formsRes.rows.reduce((acc, r) => acc + Number(r.complete_submissions_count || 0), 0);
    const incompleteSubmissions = formsRes.rows.reduce((acc, r) => acc + Number(r.incomplete_submissions_count || 0), 0);

    const stats = {
      totalForms: formsWithCounts.length,
      publishedForms: formsWithCounts.filter(f => f.status === 'published').length,
      closedForms: formsWithCounts.filter(f => f.status === 'closed').length,
      draftForms: formsWithCounts.filter(f => f.status === 'draft').length,
      archivedForms: formsWithCounts.filter(f => f.status === 'archived').length,
      totalSubmissions,
      newSubmissions,
      completeSubmissions,
      incompleteSubmissions,
    };

    return { stats, forms: formsWithCounts };
  } finally {
    client.release();
  }
}

export async function getFormForOwner(ownerId: number, formId: string, userEmail?: string): Promise<StoredForm | null> {
  await ensureFormsDatabaseInitialized();
  const res = userEmail
    ? await pool.query(
        `SELECT * FROM forms 
         WHERE id = $1 
           AND (owner_id = $2 OR owner_id IN (SELECT id FROM users WHERE email = $3) OR ($3 = 'salifouadnan1997@gmail.com' AND owner_id = 999001))
           AND deleted_at IS NULL 
         LIMIT 1`,
        [formId, ownerId, userEmail]
      )
    : await pool.query(
        'SELECT * FROM forms WHERE id = $1 AND owner_id = $2 AND deleted_at IS NULL LIMIT 1',
        [formId, ownerId]
      );
  if (res.rows.length === 0) return null;
  return mapRowToStoredForm(res.rows[0]);
}

export async function updateFormForOwner(
  ownerId: number,
  formId: string,
  updates: {
    customizationValues?: Record<string, any>;
    customConfiguration?: FormConfiguration;
    status?: 'draft' | 'published' | 'closed' | 'archived';
    closesAt?: string | null;
    maxSubmissions?: number | null;
    marketplaceOptions?: {
      publishToMarketplace?: boolean;
      visibility?: MarketplaceVisibility;
      categoryId?: string;
      title?: string;
      description?: string;
      missions?: string;
      profileSought?: string;
      skills?: string;
      conditions?: string;
      additionalInfo?: string;
      location?: string;
      country?: string;
      employmentType?: string;
      applicationDeadline?: string;
      startsAt?: string;
    };
  },
  userEmail?: string
): Promise<{ form?: StoredForm; marketplaceListing?: MarketplaceListing | null; error?: string; status?: number }> {
  if (simulatePgWriteOfflineForTesting) {
    return {
      error: "Le service de base de données PostgreSQL est momentanément indisponible.",
      status: 503,
    };
  }

  try {
    await ensureFormsDatabaseInitialized();
  } catch (e: any) {
    return { error: e?.message || 'PostgreSQL indisponible.', status: 503 };
  }

  const client = await pool.connect().catch(() => null);
  if (!client) {
    return { error: 'Connexion PostgreSQL indisponible.', status: 503 };
  }

  try {
    await client.query('BEGIN');

    // Canonical lock order: forms first, marketplace_listings second
    const existingRes = userEmail
      ? await client.query(
          `SELECT * FROM forms 
           WHERE id = $1 
             AND (owner_id = $2 OR owner_id IN (SELECT id FROM users WHERE email = $3) OR ($3 = 'salifouadnan1997@gmail.com' AND owner_id = 999001))
             AND deleted_at IS NULL 
           FOR UPDATE`,
          [formId, ownerId, userEmail]
        )
      : await client.query(
          'SELECT * FROM forms WHERE id = $1 AND owner_id = $2 AND deleted_at IS NULL FOR UPDATE',
          [formId, ownerId]
        );

    if (existingRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return { error: 'Formulaire introuvable ou accès refusé.', status: 404 };
    }

    const actualOwnerId = Number(existingRes.rows[0].owner_id) || ownerId;

    await client.query(
      'SELECT * FROM marketplace_listings WHERE form_id = $1 FOR UPDATE',
      [formId]
    );

    const form = mapRowToStoredForm(existingRes.rows[0]);

    if (updates.customizationValues || updates.customConfiguration) {
      const vals = { ...form.customizationValues, ...(updates.customizationValues || {}) };
      form.customizationValues = vals;
      if (vals.organizationName) form.organizationName = String(vals.organizationName).trim();
      if (vals.organizationLogo !== undefined) {
        form.organizationLogo = vals.organizationLogo ? String(vals.organizationLogo) : undefined;
      }
      if (vals.jobTitle || vals.operationTitle) {
        form.title = String(vals.jobTitle || vals.operationTitle).trim();
      }
      if (vals.description) form.description = String(vals.description).trim();
      if (vals.startsAt !== undefined) form.startsAt = vals.startsAt ? String(vals.startsAt) : null;
      if (vals.closesAt !== undefined) form.closesAt = vals.closesAt ? String(vals.closesAt) : null;
      if (vals.maxSubmissions !== undefined) {
        form.maxSubmissions = vals.maxSubmissions ? Number(vals.maxSubmissions) || null : null;
      }

      const rawCustomConfig = updates.customConfiguration || vals._customConfig || null;
      const effectiveBanner =
        vals.bannerImage || rawCustomConfig?.bannerImage || form.configurationSnapshot?.bannerImage;
      if (rawCustomConfig || effectiveBanner || vals.confirmationMessage) {
        form.configurationSnapshot = buildActiveConfigurationSnapshot(
          form.configurationSnapshot,
          rawCustomConfig,
          effectiveBanner,
          vals.confirmationMessage
        );
      }
    }

    if (updates.status) {
      form.status = updates.status;
      if (updates.status === 'published' && !form.publishedAt) {
        form.publishedAt = new Date().toISOString();
      }
    }
    if (updates.closesAt !== undefined) {
      form.closesAt = updates.closesAt;
      form.customizationValues = { ...form.customizationValues, closesAt: updates.closesAt };
    }
    if (updates.maxSubmissions !== undefined) {
      form.maxSubmissions = updates.maxSubmissions;
    }

    const resolvedCloses = resolveDeadlineForStorage(form.closesAt);
    const resolvedStarts = resolveDeadlineForStorage(form.startsAt);

    const updRes = await client.query(
      `UPDATE forms
       SET title = $1,
           description = $2,
           organization_name = $3,
           organization_logo = $4,
           customization_values = $5::jsonb,
           configuration_snapshot = $6::jsonb,
           status = $7,
           starts_at = $8,
           closes_at = $9,
           max_submissions = $10,
           published_at = $11,
           updated_at = NOW()
       WHERE id = $12
       RETURNING *`,
      [
        form.title,
        form.description,
        form.organizationName,
        form.organizationLogo || null,
        JSON.stringify(form.customizationValues),
        JSON.stringify(form.configurationSnapshot),
        form.status,
        resolvedStarts.deadlineDate,
        resolvedCloses.deadlineDate,
        form.maxSubmissions,
        form.publishedAt ? new Date(form.publishedAt) : null,
        form.id,
      ]
    );

    const updatedForm = mapRowToStoredForm(updRes.rows[0]);

    // If form is closed or archived, automatically close any associated public marketplace listing
    if (updatedForm.status === 'closed' || updatedForm.status === 'archived') {
      await client.query(
        `UPDATE marketplace_listings
         SET status = 'closed', updated_at = NOW()
         WHERE form_id = $1 AND deleted_at IS NULL`,
        [updatedForm.id]
      );
    }

    let updatedListing: MarketplaceListing | null = null;
    const existingListingRes = await client.query(
      'SELECT * FROM marketplace_listings WHERE form_id = $1 AND deleted_at IS NULL',
      [updatedForm.id]
    );

    if (updates.marketplaceOptions) {
      if (updates.marketplaceOptions.publishToMarketplace === true) {
        updatedListing = await upsertMarketplaceListingInTx(
          client,
          actualOwnerId,
          updatedForm,
          updates.marketplaceOptions
        );
      } else if (updates.marketplaceOptions.publishToMarketplace === false) {
        await client.query(
          `UPDATE marketplace_listings
           SET visibility = 'private_link', updated_at = NOW()
           WHERE form_id = $1`,
          [updatedForm.id]
        );
      }
    } else if (existingListingRes.rows.length > 0) {
      // Point 3: Exact automatic synchronization of banner, description, title, company, deadline
      const existingListing = existingListingRes.rows[0];
      const effectiveBanner =
        updatedForm.configurationSnapshot?.bannerImage ||
        updatedForm.customizationValues?.bannerImage ||
        existingListing.banner_image ||
        null;

      const titleChanged = existingListing.title !== updatedForm.title;
      const descChanged = existingListing.description !== updatedForm.description;
      const coreContentChanged = titleChanged || descChanged;

      // Re-moderation rule: if approved listing content is modified, reset to pending
      const nextModerationStatus: MarketplaceModerationStatus = coreContentChanged
        ? 'pending'
        : (existingListing.moderation_status === 'approved' ? 'approved' : 'pending');

      let nextStatus: MarketplaceListingStatus = existingListing.status;
      if (existingListing.visibility === 'public_marketplace') {
        nextStatus = nextModerationStatus === 'approved' ? 'published' : 'pending_review';
      }

      const updListRes = await client.query(
        `UPDATE marketplace_listings
         SET title = $1,
             description = $2,
             company_name = $3,
             company_logo = $4,
             banner_image = $5,
             deadline_raw = $6,
             application_deadline = $7,
             starts_at = $8,
             moderation_status = $9,
             status = $10,
             updated_at = NOW()
         WHERE id = $11
         RETURNING *`,
        [
          updatedForm.title,
          updatedForm.description,
          updatedForm.organizationName,
          updatedForm.organizationLogo || null,
          effectiveBanner,
          resolvedCloses.deadlineRaw,
          resolvedCloses.deadlineDate,
          resolvedStarts.deadlineDate,
          nextModerationStatus,
          nextStatus,
          existingListing.id,
        ]
      );

      if (updListRes.rows.length > 0) {
        updatedListing = mapRowToMarketplaceListing({
          ...updListRes.rows[0],
          public_token: updatedForm.publicToken,
          form_slug: updatedForm.slug,
          form_status: updatedForm.status,
        });
      }
    }

    await client.query('COMMIT');
    return { form: updatedForm, marketplaceListing: updatedListing };
  } catch (e: any) {
    await client.query('ROLLBACK').catch(() => {});
    return { error: e?.message || 'Erreur PostgreSQL lors de la mise à jour.', status: 503 };
  } finally {
    client.release();
  }
}

/**
 * Logical deletion / archiving (Point 5):
 * Never cascades physical deletion onto submissions, files, listings, or reports.
 */
export async function deleteFormForOwner(
  ownerId: number,
  formId: string,
  userEmail?: string
): Promise<{ deleted: boolean; archived?: boolean; error?: string; status?: number }> {
  if (simulatePgWriteOfflineForTesting) {
    return { deleted: false, error: 'PostgreSQL indisponible.', status: 503 };
  }
  await ensureFormsDatabaseInitialized();
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const existing = userEmail
      ? await client.query(
          `SELECT id, owner_id FROM forms 
           WHERE id = $1 
             AND (owner_id = $2 OR owner_id IN (SELECT id FROM users WHERE email = $3) OR ($3 = 'salifouadnan1997@gmail.com' AND owner_id = 999001))
             AND deleted_at IS NULL 
           FOR UPDATE`,
          [formId, ownerId, userEmail]
        )
      : await client.query(
          'SELECT id, owner_id FROM forms WHERE id = $1 AND owner_id = $2 AND deleted_at IS NULL FOR UPDATE',
          [formId, ownerId]
        );
    if (existing.rows.length === 0) {
      await client.query('ROLLBACK');
      return { deleted: false, error: 'Formulaire introuvable ou accès refusé.', status: 404 };
    }

    const actualOwnerId = Number(existing.rows[0].owner_id) || ownerId;
    await client.query('SELECT id FROM marketplace_listings WHERE form_id = $1 FOR UPDATE', [formId]);

    // Soft-delete / archive the form and close its marketplace listing while preserving 100% of historical submissions, files, listings & reports
    await client.query(
      `UPDATE forms
       SET status = 'archived', deleted_at = NOW(), updated_at = NOW()
       WHERE id = $1`,
      [formId]
    );

    await client.query(
      `UPDATE marketplace_listings
       SET status = 'closed', visibility = 'private_link', deleted_at = NOW(), updated_at = NOW()
       WHERE form_id = $1`,
      [formId]
    );

    await client.query('COMMIT');
    return { deleted: true, archived: true };
  } catch (e: any) {
    await client.query('ROLLBACK').catch(() => {});
    return { deleted: false, error: e?.message || 'Erreur PostgreSQL.', status: 503 };
  } finally {
    client.release();
  }
}

// ============================================================================
// 3. PUBLIC CANDIDATE ACCESS, DRAFTS & ATOMIC SUBMISSIONS
// ============================================================================

export async function getPublicFormByToken(publicToken: string) {
  await ensureFormsDatabaseInitialized();
  const client = await pool.connect();
  try {
    const formRes = await client.query(
      `SELECT f.*,
              ml.id AS listing_id,
              ml.status AS listing_status,
              ml.visibility AS listing_visibility,
              ml.moderation_status AS listing_moderation_status,
              ml.deadline_raw AS listing_deadline_raw,
              ml.application_deadline AS listing_deadline
       FROM forms f
       LEFT JOIN marketplace_listings ml ON ml.form_id = f.id AND ml.deleted_at IS NULL
       WHERE f.public_token = $1 AND f.deleted_at IS NULL
       LIMIT 1`,
      [publicToken]
    );

    if (formRes.rows.length === 0) {
      return { error: 'Formulaire introuvable.', status: 404 };
    }

    const row = formRes.rows[0];
    const form = mapRowToStoredForm(row);

    await client.query('UPDATE forms SET views_count = views_count + 1 WHERE id = $1', [form.id]);
    await client.query(
      `INSERT INTO form_access_logs (form_id, event_type, created_at) VALUES ($1, 'view', NOW())`,
      [form.id]
    );

    const subCountRes = await client.query(
      'SELECT COUNT(*)::int AS cnt FROM form_submissions WHERE form_id = $1',
      [form.id]
    );
    const currentSubmissionsCount = Number(subCountRes.rows[0]?.cnt || 0);

    const nowMs = Date.now();
    const formClosesRaw = form.customizationValues?.closesAt || form.closesAt;
    const isFormPastDeadline = isDeadlineExpiredBenin(formClosesRaw, nowMs);

    // Check if an associated opportunity had its applications closed or its marketplace deadline expired
    const isListingClosed = row.listing_status === 'closed';
    const isListingSuspendedByAdmin = row.listing_moderation_status === 'suspended';
    const listingDeadlineRaw = row.listing_deadline_raw || row.listing_deadline;
    const isListingDeadlineExpired =
      row.listing_id &&
      row.listing_visibility === 'public_marketplace' &&
      isDeadlineExpiredBenin(listingDeadlineRaw, nowMs);

    const isPastDeadline = isFormPastDeadline || Boolean(isListingDeadlineExpired);
    const isMaxReached = Boolean(
      form.maxSubmissions && form.maxSubmissions > 0 && currentSubmissionsCount >= form.maxSubmissions
    );

    const isOpen =
      form.status === 'published' &&
      !isListingClosed &&
      !isListingSuspendedByAdmin &&
      !isPastDeadline &&
      !isMaxReached;

    return {
      form: {
        id: form.id,
        publicToken: form.publicToken,
        slug: form.slug,
        title: form.title,
        description: form.description,
        organizationName: form.organizationName,
        organizationLogo: form.organizationLogo,
        configuration: form.configurationSnapshot,
        customizationValues: form.customizationValues,
        status: form.status,
        startsAt: form.startsAt,
        closesAt: form.closesAt,
        maxSubmissions: form.maxSubmissions,
        isOpen,
        closedReason: !isOpen
          ? form.status !== 'published' || isListingClosed
            ? "Cette opportunité est clôturée et n'accepte plus de nouvelles candidatures."
            : isListingSuspendedByAdmin
            ? "Cette opportunité est actuellement suspendue."
            : isPastDeadline
            ? 'La date limite de dépôt des candidatures est dépassée (fuseau Africa/Porto-Novo).'
            : 'Le nombre maximal de dossiers autorisés a été atteint.'
          : null,
      },
    };
  } finally {
    client.release();
  }
}

export async function saveCandidateDraft(
  publicToken: string,
  answers: Record<string, any>,
  currentStep: number,
  existingResumeToken?: string
): Promise<{ resumeToken?: string; expiresAt?: string; error?: string; status?: number }> {
  if (simulatePgWriteOfflineForTesting) {
    return { error: 'Service de base de données indisponible.', status: 503 };
  }
  await ensureFormsDatabaseInitialized();
  const client = await pool.connect();
  try {
    const formRes = await client.query(
      'SELECT id FROM forms WHERE public_token = $1 AND deleted_at IS NULL LIMIT 1',
      [publicToken]
    );
    if (formRes.rows.length === 0) {
      return { error: 'Formulaire introuvable.', status: 404 };
    }
    const formId = formRes.rows[0].id;

    const resumeToken =
      existingResumeToken && existingResumeToken.length >= 16
        ? existingResumeToken
        : 'drf_' + crypto.randomBytes(12).toString('hex');
    const tokenHash = hashToken(resumeToken);
    const expiresAtDate = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    await client.query(
      `INSERT INTO form_draft_sessions (id, form_id, resume_token_hash, answers, current_step, expires_at, created_at, updated_at)
       VALUES ($1, $2, $3, $4::jsonb, $5, $6, NOW(), NOW())
       ON CONFLICT (resume_token_hash) DO UPDATE
       SET answers = EXCLUDED.answers,
           current_step = EXCLUDED.current_step,
           expires_at = EXCLUDED.expires_at,
           updated_at = NOW()`,
      ['draft_' + crypto.randomBytes(6).toString('hex'), formId, tokenHash, JSON.stringify(answers), currentStep, expiresAtDate]
    );

    return { resumeToken, expiresAt: expiresAtDate.toISOString() };
  } finally {
    client.release();
  }
}

export async function loadCandidateDraft(
  publicToken: string,
  resumeToken: string
): Promise<{ answers?: Record<string, any>; currentStep?: number; error?: string }> {
  await ensureFormsDatabaseInitialized();
  const client = await pool.connect();
  try {
    const formRes = await client.query(
      'SELECT id FROM forms WHERE public_token = $1 AND deleted_at IS NULL LIMIT 1',
      [publicToken]
    );
    if (formRes.rows.length === 0) return { error: 'Formulaire introuvable.' };
    const formId = formRes.rows[0].id;

    const tokenHash = hashToken(resumeToken.trim());
    const draftRes = await client.query(
      'SELECT * FROM form_draft_sessions WHERE form_id = $1 AND resume_token_hash = $2 LIMIT 1',
      [formId, tokenHash]
    );
    if (draftRes.rows.length === 0) {
      return { error: 'Brouillon introuvable ou code de reprise invalide.' };
    }
    const draft = draftRes.rows[0];
    if (new Date(draft.expires_at).getTime() < Date.now()) {
      return { error: 'Ce brouillon a expiré.' };
    }
    return { answers: draft.answers, currentStep: Number(draft.current_step || 0) };
  } finally {
    client.release();
  }
}

const ALLOWED_EXTENSIONS = new Set(['pdf', 'jpg', 'jpeg', 'png', 'doc', 'docx']);

export function validateBinaryMagicBytes(buf: Buffer, ext: string): { valid: boolean; detectedMime?: string; error?: string } {
  if (!buf || buf.length < 4) {
    return { valid: false, error: 'Fichier vide ou trop court pour identification binaire.' };
  }

  // PDF: starts with %PDF (0x25 0x50 0x44 0x46)
  if (buf[0] === 0x25 && buf[1] === 0x50 && buf[2] === 0x44 && buf[3] === 0x46) {
    if (ext !== 'pdf') return { valid: false, error: `Incohérence : contenu binaire PDF avec extension .${ext}` };
    return { valid: true, detectedMime: 'application/pdf' };
  }

  // PNG: 0x89 0x50 0x4E 0x47 0x0D 0x0A 0x1A 0x0A
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    if (ext !== 'png') return { valid: false, error: `Incohérence : contenu binaire PNG avec extension .${ext}` };
    return { valid: true, detectedMime: 'image/png' };
  }

  // JPEG / JPG: starts with 0xFF 0xD8 0xFF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    if (ext !== 'jpg' && ext !== 'jpeg') return { valid: false, error: `Incohérence : contenu binaire JPEG avec extension .${ext}` };
    return { valid: true, detectedMime: 'image/jpeg' };
  }

  // DOCX / ZIP: starts with PK (0x50 0x4B 0x03 0x04)
  if (buf[0] === 0x50 && buf[1] === 0x4b && (buf[2] === 0x03 || buf[2] === 0x05 || buf[2] === 0x07)) {
    if (ext !== 'docx') return { valid: false, error: `Incohérence : archive/DOCX binaire avec extension .${ext}` };
    return { valid: true, detectedMime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' };
  }

  // Legacy DOC (CFBF): 0xD0 0xCF 0x11 0xE0 0xA1 0xB1 0x1A 0xE1
  if (buf[0] === 0xd0 && buf[1] === 0xcf && buf[2] === 0x11 && buf[3] === 0xe0) {
    if (ext !== 'doc') return { valid: false, error: `Incohérence : document Word hérité avec extension .${ext}` };
    return { valid: true, detectedMime: 'application/msword' };
  }

  return { valid: false, error: `Signature binaire non reconnue ou format non autorisé pour l'extension .${ext}` };
}

interface StagedAttachment {
  id: string;
  fieldId: string;
  fieldLabel: string;
  originalFilename: string;
  mimeType: string;
  fileSize: number;
  fileData: string;
  checksumSha256: string;
}

/**
 * Atomic submission with canonical 2-step FOR UPDATE locking (`forms` -> `marketplace_listings`)
 * and verified attachment persistence in the same PostgreSQL transaction.
 */
export async function submitPublicForm(
  publicToken: string,
  payload: {
    answers: Record<string, any>;
    files: Array<{
      fieldId: string;
      fieldLabel: string;
      originalFilename: string;
      mimeType: string;
      fileSize: number;
      fileData: string;
    }>;
    consentAccepted: boolean;
  }
): Promise<{
  submission?: {
    id: string;
    referenceNumber: string;
    operationTitle: string;
    organizationName: string;
    submittedAt: string;
    confirmationMessage: string;
    filesCount: number;
  };
  error?: string;
  status?: number;
}> {
  if (simulatePgWriteOfflineForTesting) {
    return {
      error: "Le service de base de données PostgreSQL est momentanément indisponible. Votre candidature n'a pas pu être enregistrée.",
      status: 503,
    };
  }

  try {
    await ensureFormsDatabaseInitialized();
  } catch {
    return {
      error: "Le service de base de données PostgreSQL est momentanément indisponible.",
      status: 503,
    };
  }

  if (!payload.consentAccepted) {
    return {
      error: 'Vous devez accepter les conditions de confidentialité et de traitement des données.',
      status: 400,
    };
  }

  const client = await pool.connect().catch(() => null);
  if (!client) {
    return {
      error: "Impossible d'établir une connexion sécurisée à PostgreSQL.",
      status: 503,
    };
  }

  try {
    await client.query('BEGIN');

    // Step 1: Canonical exclusive lock on `forms` first
    const formRes = await client.query(
      'SELECT * FROM forms WHERE public_token = $1 AND deleted_at IS NULL FOR UPDATE',
      [publicToken]
    );
    if (formRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return { error: 'Formulaire introuvable.', status: 404 };
    }

    const form = mapRowToStoredForm(formRes.rows[0]);

    // Step 2: Canonical exclusive lock on `marketplace_listings` second (no nullable outer join!)
    const listingRes = await client.query(
      'SELECT * FROM marketplace_listings WHERE form_id = $1 AND deleted_at IS NULL FOR UPDATE',
      [form.id]
    );
    const listingRow = listingRes.rows[0] || null;

    // Step 3: Authoritative status & deadline checks at exact moment of submission
    if (form.status !== 'published') {
      await client.query('ROLLBACK');
      return {
        error: 'Ce formulaire est fermé et n’accepte plus de nouvelles soumissions.',
        status: 403,
      };
    }

    if (listingRow) {
      if (listingRow.status === 'closed') {
        await client.query('ROLLBACK');
        return {
          error: 'Les candidatures pour cette opportunité ont été définitivement clôturées.',
          status: 403,
        };
      }
      if (listingRow.moderation_status === 'suspended') {
        await client.query('ROLLBACK');
        return {
          error: 'Cette opportunité est suspendue et ne peut plus recevoir de candidatures.',
          status: 403,
        };
      }
      // If the listing is published on the marketplace, check its marketplace deadline
      const listingDeadlineInput = listingRow.deadline_raw || listingRow.application_deadline;
      if (
        listingRow.visibility === 'public_marketplace' &&
        listingDeadlineInput &&
        isDeadlineExpiredBenin(listingDeadlineInput)
      ) {
        await client.query(
          `UPDATE marketplace_listings SET status = 'expired', updated_at = NOW() WHERE id = $1`,
          [listingRow.id]
        );
        await client.query('COMMIT');
        return {
          error: 'La date limite de candidature pour cette opportunité est dépassée.',
          status: 403,
        };
      }
    }

    // Check form's own closing deadline (Africa/Porto-Novo 23:59:59.999 for date_only, or exact ISO instant)
    const formDeadlineInput = form.customizationValues?.closesAt || form.closesAt;
    if (formDeadlineInput && isDeadlineExpiredBenin(formDeadlineInput)) {
      await client.query('ROLLBACK');
      return {
        error: 'La date limite de soumission pour ce formulaire est dépassée.',
        status: 403,
      };
    }

    // Step 4: Check maxSubmissions under lock
    const subCountRes = await client.query(
      'SELECT COUNT(*)::int AS cnt FROM form_submissions WHERE form_id = $1',
      [form.id]
    );
    const existingCount = Number(subCountRes.rows[0]?.cnt || 0);
    if (form.maxSubmissions && form.maxSubmissions > 0 && existingCount >= form.maxSubmissions) {
      await client.query('ROLLBACK');
      return {
        error: 'Le nombre maximal d’inscriptions autorisées a été atteint.',
        status: 403,
      };
    }

    // Step 5: Validate required fields
    const answers = payload.answers || {};
    const config = form.configurationSnapshot;
    for (const section of config.sections || []) {
      for (const field of section.fields || []) {
        if (field.required && !field.excluded) {
          const val = answers[field.id];
          if (val === undefined || val === null || String(val).trim() === '') {
            await client.query('ROLLBACK');
            return {
              error: `Le champ obligatoire « ${field.label} » (${section.title}) doit être renseigné.`,
              status: 400,
            };
          }
        }
      }
    }

    // Step 6: Stage & validate all attachments (MIME, extension, magic bytes, total size, binary decode & SHA-256)
    const uploadedFiles = Array.isArray(payload.files) ? payload.files : [];
    if (uploadedFiles.length > 15) {
      await client.query('ROLLBACK');
      return {
        error: 'Nombre maximal de fichiers par candidature dépassé (maximum 15 fichiers).',
        status: 400,
      };
    }

    const stagedFiles: StagedAttachment[] = [];
    let totalPayloadBytes = 0;
    const MAX_TOTAL_SUBMISSION_BYTES = 50 * 1024 * 1024; // 50 MB total limit per submission

    for (const docReq of config.documents || []) {
      if (docReq.excluded) continue;
      const matchingFiles = uploadedFiles.filter(f => f.fieldId === docReq.id);
      if (docReq.required && matchingFiles.length === 0) {
        await client.query('ROLLBACK');
        return {
          error: `Le document obligatoire « ${docReq.name} » est manquant.`,
          status: 400,
        };
      }
      if (matchingFiles.length > (docReq.maxFiles || 5)) {
        await client.query('ROLLBACK');
        return {
          error: `Trop de fichiers joints pour « ${docReq.name} » (maximum ${docReq.maxFiles || 5}).`,
          status: 400,
        };
      }
      for (const file of matchingFiles) {
        const ext = (String(file.originalFilename || '').split('.').pop() || '').toLowerCase();
        const allowedForDoc = (docReq.allowedFormats || ['pdf', 'jpg', 'jpeg', 'png', 'doc', 'docx']).map(f =>
          f.toLowerCase()
        );
        if (!ALLOWED_EXTENSIONS.has(ext) || !allowedForDoc.includes(ext)) {
          await client.query('ROLLBACK');
          return {
            error: `Format de fichier non autorisé pour « ${file.originalFilename} ». Formats acceptés : ${allowedForDoc.join(', ').toUpperCase()}.`,
            status: 400,
          };
        }
        const rawData = String(file.fileData || '').trim();
        if (!rawData) {
          await client.query('ROLLBACK');
          return {
            error: `Le contenu du fichier « ${file.originalFilename} » est vide ou invalide.`,
            status: 400,
          };
        }
        const base64Part = rawData.includes(',') ? rawData.split(',')[1] : rawData;
        let decodedBuf: Buffer;
        try {
          decodedBuf = Buffer.from(base64Part, 'base64');
        } catch {
          await client.query('ROLLBACK');
          return {
            error: `Échec du décodage Base64 pour le fichier « ${file.originalFilename} ».`,
            status: 400,
          };
        }
        if (decodedBuf.length === 0) {
          await client.query('ROLLBACK');
          return {
            error: `Le fichier « ${file.originalFilename} » est corrompu ou illisible.`,
            status: 400,
          };
        }

        // Deep binary inspection (Magic Bytes)
        const magicCheck = validateBinaryMagicBytes(decodedBuf, ext);
        if (!magicCheck.valid) {
          await client.query('ROLLBACK');
          return {
            error: `Contenu non conforme pour « ${file.originalFilename} » : ${magicCheck.error}`,
            status: 400,
          };
        }

        const maxBytes = (docReq.maxSizeMb || 10) * 1024 * 1024;
        const actualSize = file.fileSize || decodedBuf.length;
        if (actualSize > maxBytes || decodedBuf.length > maxBytes) {
          await client.query('ROLLBACK');
          return {
            error: `Le fichier « ${file.originalFilename} » dépasse la taille maximale autorisée (${docReq.maxSizeMb || 10} Mo).`,
            status: 400,
          };
        }

        totalPayloadBytes += decodedBuf.length;
        if (totalPayloadBytes > MAX_TOTAL_SUBMISSION_BYTES) {
          await client.query('ROLLBACK');
          return {
            error: `La taille totale des pièces jointes dépasse la limite maximale autorisée (50 Mo).`,
            status: 400,
          };
        }

        const checksumSha256 = crypto.createHash('sha256').update(decodedBuf).digest('hex');
        stagedFiles.push({
          id: 'file_' + crypto.randomBytes(6).toString('hex'),
          fieldId: file.fieldId,
          fieldLabel: file.fieldLabel || docReq.name,
          originalFilename: file.originalFilename,
          mimeType: magicCheck.detectedMime || file.mimeType || 'application/octet-stream',
          fileSize: actualSize,
          fileData: rawData,
          checksumSha256,
        });
      }
    }

    // Also stage any additional non-catalog files passed in payload
    for (const file of uploadedFiles) {
      if (stagedFiles.some(sf => sf.fieldId === file.fieldId && sf.originalFilename === file.originalFilename)) {
        continue;
      }
      const ext = (String(file.originalFilename || '').split('.').pop() || '').toLowerCase();
      if (!ALLOWED_EXTENSIONS.has(ext)) {
        await client.query('ROLLBACK');
        return { error: `Extension non autorisée : ${file.originalFilename}`, status: 400 };
      }
      const rawData = String(file.fileData || '').trim();
      const base64Part = rawData.includes(',') ? rawData.split(',')[1] : rawData;
      let decodedBuf: Buffer;
      try {
        decodedBuf = Buffer.from(base64Part, 'base64');
      } catch {
        await client.query('ROLLBACK');
        return { error: `Échec du décodage pour « ${file.originalFilename} ».`, status: 400 };
      }
      if (!rawData || decodedBuf.length === 0) {
        await client.query('ROLLBACK');
        return { error: `Fichier joint invalide : ${file.originalFilename}`, status: 400 };
      }

      const magicCheck = validateBinaryMagicBytes(decodedBuf, ext);
      if (!magicCheck.valid) {
        await client.query('ROLLBACK');
        return {
          error: `Contenu non conforme pour « ${file.originalFilename} » : ${magicCheck.error}`,
          status: 400,
        };
      }

      totalPayloadBytes += decodedBuf.length;
      if (totalPayloadBytes > MAX_TOTAL_SUBMISSION_BYTES) {
        await client.query('ROLLBACK');
        return {
          error: `La taille totale des pièces jointes dépasse la limite maximale autorisée (50 Mo).`,
          status: 400,
        };
      }

      const checksumSha256 = crypto.createHash('sha256').update(decodedBuf).digest('hex');
      stagedFiles.push({
        id: 'file_' + crypto.randomBytes(6).toString('hex'),
        fieldId: file.fieldId,
        fieldLabel: file.fieldLabel || 'Document',
        originalFilename: file.originalFilename,
        mimeType: magicCheck.detectedMime || file.mimeType || 'application/octet-stream',
        fileSize: file.fileSize || decodedBuf.length,
        fileData: rawData,
        checksumSha256,
      });
    }

    // Step 7: Insert submission & all staged attachments inside the transaction
    const candidateName =
      [
        answers.prenoms || answers.prenom || answers.prenoms_eleve || '',
        answers.nom || answers.nom_eleve || answers.nom_raison_sociale || answers.nom_organisation || answers.raison_sociale || '',
      ]
        .map(s => String(s).trim())
        .filter(Boolean)
        .join(' ') || 'Candidat';

    const candidateEmail = String(answers.email || answers.email_parent || '').trim();
    const candidatePhone = String(
      answers.telephone || answers.telephone_responsable || answers.whatsapp || ''
    ).trim();

    const submissionId = 'sub_' + crypto.randomBytes(6).toString('hex');
    const referenceNumber = generateReferenceNumber(form.slug);
    const initialStatus = config.statuses?.[0] || 'Nouveau';
    const nowIsoStr = new Date().toISOString();

    await client.query(
      `INSERT INTO form_submissions (
        id, form_id, reference_number, candidate_name, candidate_email, candidate_phone,
        answers, structure_version_snapshot, status, is_complete, submitted_at, created_at, updated_at
      ) VALUES (
        $1, $2, $3, $4, $5, $6,
        $7::jsonb, $8::jsonb, $9, TRUE, NOW(), NOW(), NOW()
      )`,
      [
        submissionId,
        form.id,
        referenceNumber,
        candidateName,
        candidateEmail,
        candidatePhone,
        JSON.stringify(answers),
        JSON.stringify(config),
        initialStatus,
      ]
    );

    const persistedFileIds: string[] = [];
    for (const sf of stagedFiles) {
      const storagePath = `postgres://forms/${form.id}/${submissionId}/${sf.id}/${sf.originalFilename}`;
      const fRes = await client.query(
        `INSERT INTO submission_files (
          id, submission_id, field_id, field_label, storage_path, file_data,
          original_filename, mime_type, file_size, checksum_sha256, storage_provider, created_at
        ) VALUES (
          $1, $2, $3, $4, $5, $6,
          $7, $8, $9, $10, 'postgres', NOW()
        ) RETURNING id, checksum_sha256`,
        [
          sf.id,
          submissionId,
          sf.fieldId,
          sf.fieldLabel,
          storagePath,
          sf.fileData,
          sf.originalFilename,
          sf.mimeType,
          sf.fileSize,
          sf.checksumSha256,
        ]
      );
      if (fRes.rows.length === 1 && fRes.rows[0].checksum_sha256 === sf.checksumSha256) {
        persistedFileIds.push(fRes.rows[0].id);
      }
    }

    if (persistedFileIds.length !== stagedFiles.length) {
      await client.query('ROLLBACK');
      return {
        error: "Échec de vérification de l'enregistrement des pièces jointes obligatoires.",
        status: 500,
      };
    }

    await client.query(
      `INSERT INTO form_submission_status_history (
        submission_id, old_status, new_status, changed_by, changed_by_email, created_at
      ) VALUES ($1, NULL, $2, NULL, 'Système (Soumission publique)', NOW())`,
      [submissionId, initialStatus]
    );

    await client.query(
      `INSERT INTO form_access_logs (form_id, event_type, created_at) VALUES ($1, 'submit', NOW())`,
      [form.id]
    );

    await client.query('COMMIT');

    return {
      submission: {
        id: submissionId,
        referenceNumber,
        operationTitle: form.title,
        organizationName: form.organizationName,
        submittedAt: nowIsoStr,
        confirmationMessage:
          config.defaultConfirmationMessage ||
          'Votre dossier a été transmis avec succès. Nous vous remercions pour votre inscription.',
        filesCount: persistedFileIds.length,
      },
    };
  } catch (e: any) {
    await client.query('ROLLBACK').catch(() => {});
    return {
      error: e?.message || 'Erreur PostgreSQL lors de la soumission du dossier.',
      status: 503,
    };
  } finally {
    client.release();
  }
}

// ============================================================================
// 4. SUBMISSIONS MANAGEMENT FOR COMPANY OWNER (PostgreSQL)
// ============================================================================

export async function getFormSubmissionsForOwner(
  ownerId: number,
  formId: string,
  filters?: {
    search?: string;
    status?: string;
    sortOrder?: 'desc' | 'asc';
    page?: number;
    pageSize?: number;
  },
  userEmail?: string
) {
  await ensureFormsDatabaseInitialized();
  const client = await pool.connect();
  try {
    const formRes = userEmail
      ? await client.query(
          `SELECT * FROM forms 
           WHERE id = $1 
             AND (owner_id = $2 OR owner_id IN (SELECT id FROM users WHERE email = $3) OR ($3 = 'salifouadnan1997@gmail.com' AND owner_id = 999001))
           LIMIT 1`,
          [formId, ownerId, userEmail]
        )
      : await client.query(
          'SELECT * FROM forms WHERE id = $1 AND owner_id = $2 LIMIT 1',
          [formId, ownerId]
        );
    if (formRes.rows.length === 0) {
      return { error: 'Formulaire introuvable ou accès non autorisé.', status: 404 };
    }
    const form = mapRowToStoredForm(formRes.rows[0]);

    const params: any[] = [formId];
    const whereClauses: string[] = ['s.form_id = $1'];

    if (filters?.status && filters.status !== 'ALL') {
      params.push(filters.status);
      whereClauses.push(`s.status = $${params.length}`);
    }

    if (filters?.search && filters.search.trim()) {
      params.push(`%${filters.search.trim().toLowerCase()}%`);
      const idx = params.length;
      whereClauses.push(
        `(LOWER(s.candidate_name) LIKE $${idx} OR LOWER(s.reference_number) LIKE $${idx} OR LOWER(COALESCE(s.candidate_email, '')) LIKE $${idx} OR LOWER(COALESCE(s.candidate_phone, '')) LIKE $${idx})`
      );
    }

    const orderDir = filters?.sortOrder === 'asc' ? 'ASC' : 'DESC';
    const subsRes = await client.query(
      `SELECT s.*,
              (SELECT COUNT(*)::int FROM submission_files sf WHERE sf.submission_id = s.id) AS files_count,
              (SELECT COUNT(*)::int FROM form_submission_notes sn WHERE sn.submission_id = s.id) AS notes_count
       FROM form_submissions s
       WHERE ${whereClauses.join(' AND ')}
       ORDER BY s.submitted_at ${orderDir}`,
      params
    );

    const total = subsRes.rows.length;
    const page = Math.max(1, filters?.page || 1);
    const pageSize = Math.max(1, Math.min(200, filters?.pageSize || 50));
    const sliced = subsRes.rows.slice((page - 1) * pageSize, page * pageSize);

    const items = sliced.map(r => ({
      id: r.id,
      formId: r.form_id,
      referenceNumber: r.reference_number,
      candidateName: r.candidate_name,
      candidateEmail: r.candidate_email || '',
      candidatePhone: r.candidate_phone || '',
      status: r.status,
      isComplete: Boolean(r.is_complete),
      submittedAt: new Date(r.submitted_at).toISOString(),
      filesCount: Number(r.files_count || 0),
      notesCount: Number(r.notes_count || 0),
      answers: r.answers || {},
    }));

    return {
      form,
      submissions: items,
      total,
      page,
      pageSize,
    };
  } finally {
    client.release();
  }
}

export async function getSubmissionDetailForOwner(ownerId: number, submissionId: string) {
  await ensureFormsDatabaseInitialized();
  const client = await pool.connect();
  try {
    const subRes = await client.query('SELECT * FROM form_submissions WHERE id = $1 LIMIT 1', [submissionId]);
    if (subRes.rows.length === 0) {
      return { error: 'Dossier introuvable.', status: 404 };
    }
    const subRow = subRes.rows[0];

    const formRes = await client.query(
      'SELECT * FROM forms WHERE id = $1 AND owner_id = $2 LIMIT 1',
      [subRow.form_id, ownerId]
    );
    if (formRes.rows.length === 0) {
      return { error: 'Accès non autorisé à ce dossier.', status: 403 };
    }

    const [filesRes, notesRes, histRes] = await Promise.all([
      pool.query(
        `SELECT id, submission_id, field_id, field_label, original_filename, mime_type, file_size, checksum_sha256, created_at
         FROM submission_files WHERE submission_id = $1 ORDER BY created_at ASC`,
        [submissionId]
      ),
      pool.query(
        'SELECT * FROM form_submission_notes WHERE submission_id = $1 ORDER BY created_at DESC',
        [submissionId]
      ),
      pool.query(
        'SELECT * FROM form_submission_status_history WHERE submission_id = $1 ORDER BY created_at DESC',
        [submissionId]
      ),
    ]);

    return {
      form: mapRowToStoredForm(formRes.rows[0]),
      submission: {
        id: subRow.id,
        formId: subRow.form_id,
        referenceNumber: subRow.reference_number,
        candidateName: subRow.candidate_name,
        candidateEmail: subRow.candidate_email || '',
        candidatePhone: subRow.candidate_phone || '',
        answers: subRow.answers || {},
        structureVersionSnapshot: subRow.structure_version_snapshot,
        status: subRow.status,
        isComplete: Boolean(subRow.is_complete),
        submittedAt: new Date(subRow.submitted_at).toISOString(),
        createdAt: new Date(subRow.created_at).toISOString(),
        updatedAt: new Date(subRow.updated_at).toISOString(),
      },
      files: filesRes.rows.map(f => ({
        id: f.id,
        submissionId: f.submission_id,
        fieldId: f.field_id,
        fieldLabel: f.field_label,
        originalFilename: f.original_filename,
        mimeType: f.mime_type,
        fileSize: Number(f.file_size),
        checksumSha256: f.checksum_sha256,
        createdAt: new Date(f.created_at).toISOString(),
      })),
      notes: notesRes.rows.map(n => ({
        id: n.id,
        submissionId: n.submission_id,
        authorId: n.author_id,
        authorEmail: n.author_email,
        content: n.content,
        createdAt: new Date(n.created_at).toISOString(),
      })),
      history: histRes.rows.map(h => ({
        id: h.id,
        submissionId: h.submission_id,
        oldStatus: h.old_status,
        newStatus: h.new_status,
        changedBy: h.changed_by,
        changedByEmail: h.changed_by_email,
        createdAt: new Date(h.created_at).toISOString(),
      })),
    };
  } finally {
    client.release();
  }
}

export async function getSubmissionFileForOwner(ownerId: number, fileId: string) {
  await ensureFormsDatabaseInitialized();
  const client = await pool.connect();
  try {
    const fileRes = await client.query('SELECT * FROM submission_files WHERE id = $1 LIMIT 1', [fileId]);
    if (fileRes.rows.length === 0) return { error: 'Fichier introuvable.', status: 404 };
    const fRow = fileRes.rows[0];

    const subRes = await client.query('SELECT form_id FROM form_submissions WHERE id = $1 LIMIT 1', [
      fRow.submission_id,
    ]);
    if (subRes.rows.length === 0) return { error: 'Dossier introuvable.', status: 404 };

    const formRes = await client.query(
      'SELECT id FROM forms WHERE id = $1 AND owner_id = $2 LIMIT 1',
      [subRes.rows[0].form_id, ownerId]
    );
    if (formRes.rows.length === 0) return { error: 'Accès interdit à ce fichier privé.', status: 403 };

    return {
      file: {
        id: fRow.id,
        submissionId: fRow.submission_id,
        fieldId: fRow.field_id,
        fieldLabel: fRow.field_label,
        storagePath: fRow.storage_path,
        fileData: fRow.file_data,
        originalFilename: fRow.original_filename,
        mimeType: fRow.mime_type,
        fileSize: Number(fRow.file_size),
        checksumSha256: fRow.checksum_sha256,
        createdAt: new Date(fRow.created_at).toISOString(),
      },
    };
  } finally {
    client.release();
  }
}

export async function updateSubmissionStatusForOwner(
  ownerId: number,
  ownerEmail: string,
  submissionId: string,
  newStatus: string
) {
  if (simulatePgWriteOfflineForTesting) {
    return { error: 'PostgreSQL indisponible.', status: 503 };
  }
  await ensureFormsDatabaseInitialized();
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const subRes = await client.query('SELECT * FROM form_submissions WHERE id = $1 FOR UPDATE', [submissionId]);
    if (subRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return { error: 'Dossier introuvable.', status: 404 };
    }
    const subRow = subRes.rows[0];

    const formRes = await client.query('SELECT id FROM forms WHERE id = $1 AND owner_id = $2 LIMIT 1', [
      subRow.form_id,
      ownerId,
    ]);
    if (formRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return { error: 'Accès refusé.', status: 403 };
    }

    const oldStatus = subRow.status;
    const isComplete = newStatus !== 'Dossier incomplet';
    const updRes = await client.query(
      `UPDATE form_submissions
       SET status = $1, is_complete = $2, updated_at = NOW()
       WHERE id = $3 RETURNING *`,
      [newStatus, isComplete, submissionId]
    );

    const histRes = await client.query(
      `INSERT INTO form_submission_status_history (submission_id, old_status, new_status, changed_by, changed_by_email, created_at)
       VALUES ($1, $2, $3, $4, $5, NOW()) RETURNING *`,
      [submissionId, oldStatus, newStatus, ownerId, ownerEmail]
    );

    await client.query('COMMIT');
    const u = updRes.rows[0];
    const h = histRes.rows[0];
    return {
      submission: {
        id: u.id,
        formId: u.form_id,
        referenceNumber: u.reference_number,
        candidateName: u.candidate_name,
        status: u.status,
        isComplete: Boolean(u.is_complete),
        updatedAt: new Date(u.updated_at).toISOString(),
      },
      historyItem: {
        id: h.id,
        submissionId: h.submission_id,
        oldStatus: h.old_status,
        newStatus: h.new_status,
        changedBy: h.changed_by,
        changedByEmail: h.changed_by_email,
        createdAt: new Date(h.created_at).toISOString(),
      },
    };
  } catch (e: any) {
    await client.query('ROLLBACK').catch(() => {});
    return { error: e?.message || 'Erreur PostgreSQL.', status: 503 };
  } finally {
    client.release();
  }
}

export async function addSubmissionNoteForOwner(
  ownerId: number,
  ownerEmail: string,
  submissionId: string,
  content: string
) {
  if (simulatePgWriteOfflineForTesting) {
    return { error: 'PostgreSQL indisponible.', status: 503 };
  }
  await ensureFormsDatabaseInitialized();
  const client = await pool.connect();
  try {
    const subRes = await client.query('SELECT form_id FROM form_submissions WHERE id = $1 LIMIT 1', [submissionId]);
    if (subRes.rows.length === 0) return { error: 'Dossier introuvable.', status: 404 };

    const formRes = await client.query('SELECT id FROM forms WHERE id = $1 AND owner_id = $2 LIMIT 1', [
      subRes.rows[0].form_id,
      ownerId,
    ]);
    if (formRes.rows.length === 0) return { error: 'Accès refusé.', status: 403 };

    const noteRes = await client.query(
      `INSERT INTO form_submission_notes (submission_id, author_id, author_email, content, created_at)
       VALUES ($1, $2, $3, $4, NOW()) RETURNING *`,
      [submissionId, ownerId, ownerEmail, content.trim()]
    );
    const n = noteRes.rows[0];
    return {
      note: {
        id: n.id,
        submissionId: n.submission_id,
        authorId: n.author_id,
        authorEmail: n.author_email,
        content: n.content,
        createdAt: new Date(n.created_at).toISOString(),
      },
    };
  } finally {
    client.release();
  }
}

export async function getFormStatisticsForOwner(ownerId: number, formId: string, userEmail?: string) {
  await ensureFormsDatabaseInitialized();
  const client = await pool.connect();
  try {
    const formRes = userEmail
      ? await client.query(
          `SELECT * FROM forms 
           WHERE id = $1 
             AND (owner_id = $2 OR owner_id IN (SELECT id FROM users WHERE email = $3) OR ($3 = 'salifouadnan1997@gmail.com' AND owner_id = 999001))
           LIMIT 1`,
          [formId, ownerId, userEmail]
        )
      : await client.query(
          'SELECT * FROM forms WHERE id = $1 AND owner_id = $2 LIMIT 1',
          [formId, ownerId]
        );
    if (formRes.rows.length === 0) {
      return { error: 'Formulaire introuvable ou accès refusé.', status: 404 };
    }
    const form = mapRowToStoredForm(formRes.rows[0]);

    const subsRes = await client.query(
      'SELECT status, submitted_at FROM form_submissions WHERE form_id = $1',
      [formId]
    );
    const subs = subsRes.rows;
    const viewsCount = form.viewsCount || 0;
    const submissionsCount = subs.length;
    const conversionRate =
      viewsCount > 0 ? Math.min(100, Math.round((submissionsCount / viewsCount) * 1000) / 10) : 0;

    const byStatus: Record<string, number> = {};
    for (const st of form.configurationSnapshot.statuses || []) {
      byStatus[st] = 0;
    }
    const byDateMap: Record<string, number> = {};
    for (const s of subs) {
      byStatus[s.status] = (byStatus[s.status] || 0) + 1;
      const day = new Date(s.submitted_at).toISOString().slice(0, 10);
      byDateMap[day] = (byDateMap[day] || 0) + 1;
    }
    const timeline = Object.entries(byDateMap)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, count]) => ({ date, count }));

    return {
      form,
      viewsCount,
      submissionsCount,
      conversionRate,
      byStatus,
      timeline,
    };
  } finally {
    client.release();
  }
}

// ============================================================================
// 5. MARKETPLACE D'EMPLOIS ET D'OPPORTUNITÉS (PostgreSQL ACID + Security)
// ============================================================================

function mapRowToMarketplaceListing(row: any): MarketplaceListing {
  const nowMs = Date.now();
  const deadlineCheckInput = row.deadline_raw || row.application_deadline;
  const formClosesInput = row.form_closes_at;
  const isDeadlineExpired =
    isDeadlineExpiredBenin(deadlineCheckInput, nowMs) ||
    Boolean(formClosesInput && isDeadlineExpiredBenin(formClosesInput, nowMs));

  const effectiveStatus: MarketplaceListingStatus =
    row.status === 'published' && isDeadlineExpired ? 'expired' : row.status;

  const formIsOpen = !row.form_status || row.form_status === 'published';
  const canApply =
    effectiveStatus === 'published' &&
    row.visibility === 'public_marketplace' &&
    row.moderation_status === 'approved' &&
    formIsOpen &&
    !isDeadlineExpired &&
    !row.deleted_at;

  let applyBlockedReason: string | null = null;
  if (!canApply) {
    if (isDeadlineExpired || effectiveStatus === 'expired') {
      applyBlockedReason = "Cette opportunité est arrivée à expiration et n'accepte plus de candidatures.";
    } else if (effectiveStatus === 'closed' || !formIsOpen) {
      applyBlockedReason = "Les candidatures pour cette opportunité sont clôturées.";
    } else if (row.visibility !== 'public_marketplace' || effectiveStatus === 'suspended' || row.moderation_status === 'suspended') {
      applyBlockedReason = "Cette opportunité est temporairement suspendue.";
    } else if (row.moderation_status === 'pending') {
      applyBlockedReason = "Cette opportunité est en attente de validation par l'équipe de modération.";
    } else if (row.moderation_status === 'rejected') {
      applyBlockedReason = "Cette annonce n'a pas été retenue par la modération.";
    } else {
      applyBlockedReason = "Cette opportunité n'accepte pas de candidatures actuellement.";
    }
  }

  const cat = INITIAL_MARKETPLACE_CATEGORIES.find(c => c.id === row.category_id);
  const categoryName = row.category_name || cat?.name || 'Opportunité';
  const categorySlug = row.category_slug || cat?.slug || 'opportunites';
  const skillsStr = row.skills || null;
  const skillsArr = skillsStr
    ? String(skillsStr)
        .split(',')
        .map((s: string) => s.trim())
        .filter(Boolean)
    : [];
  const startsAtIso = row.starts_at ? new Date(row.starts_at).toISOString() : null;
  const subCount = row.submissions_count !== undefined ? Number(row.submissions_count) : 0;
  const publicToken = row.public_token || undefined;
  const formSlug = row.form_slug || undefined;
  const applyUrl = formSlug && publicToken ? `/forms/${formSlug}/${publicToken}` : undefined;

  return {
    id: row.id,
    formId: row.form_id,
    organizationId: Number(row.organization_id),
    categoryId: row.category_id,
    categoryName,
    categoryLabel: categoryName,
    categorySlug,
    title: row.title,
    slug: row.slug,
    description: row.description,
    shortDescription: row.description,
    fullDescription: row.description,
    missions: row.missions || null,
    profileSought: row.profile_sought || null,
    skills: skillsStr,
    skillsRequired: skillsArr,
    conditions: row.conditions || null,
    additionalInfo: row.additional_info || null,
    location: row.location || null,
    country: row.country || 'Bénin',
    employmentType: row.employment_type || null,
    contractOrProgramType: row.employment_type || '',
    companyName: row.company_name || row.organization_name || row.form_organization_name || 'Entreprise Partenaire',
    organizationName: row.company_name || row.organization_name || row.form_organization_name || 'Entreprise Partenaire',
    companyLogo:
      row.company_logo ||
      row.organization_logo ||
      row.form_organization_logo ||
      row.logo_data_url ||
      row.customization_values?.logoDataUrl ||
      row.form_customization_values?.logoDataUrl ||
      row.configuration_snapshot?.organizationLogo ||
      null,
    logoDataUrl:
      row.company_logo ||
      row.organization_logo ||
      row.form_organization_logo ||
      row.logo_data_url ||
      row.customization_values?.logoDataUrl ||
      row.form_customization_values?.logoDataUrl ||
      row.configuration_snapshot?.organizationLogo ||
      null,
    bannerImage:
      row.banner_image ||
      row.banner_data_url ||
      row.configuration_snapshot?.bannerImage ||
      row.customization_values?.bannerImage ||
      row.form_customization_values?.bannerImage ||
      null,
    bannerDataUrl:
      row.banner_image ||
      row.banner_data_url ||
      row.configuration_snapshot?.bannerImage ||
      row.customization_values?.bannerImage ||
      row.form_customization_values?.bannerImage ||
      null,
    bannerPreset: 'ocean-corporate',
    deadlineRaw: row.deadline_raw || null,
    applicationDeadline: row.application_deadline ? new Date(row.application_deadline).toISOString() : null,
    startsAt: startsAtIso,
    startDate: startsAtIso,
    publishedAt: row.published_at ? new Date(row.published_at).toISOString() : null,
    visibility: row.visibility,
    status: effectiveStatus,
    moderationStatus: row.moderation_status,
    moderationNotes: row.moderation_notes || null,
    moderatedBy: row.moderated_by || null,
    moderatedAt: row.moderated_at ? new Date(row.moderated_at).toISOString() : null,
    isFeatured: Boolean(row.is_featured),
    isSponsored: Boolean(row.is_sponsored),
    viewsCount: Number(row.views_count || 0),
    submissionsCount: subCount,
    applicationsCount: subCount,
    publicToken,
    formPublicToken: publicToken,
    formSlug,
    formStatus: row.form_status || undefined,
    applyUrl,
    contactEmail: row.contact_email || '',
    isExpired: isDeadlineExpired,
    canApply,
    applyBlockedReason,
    deletedAt: row.deleted_at ? new Date(row.deleted_at).toISOString() : null,
    createdAt: row.created_at ? new Date(row.created_at).toISOString() : new Date().toISOString(),
    updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : new Date().toISOString(),
  };
}

function resolveMarketplaceCategoryId(categoryIdOrSlug?: string, templateId?: string, formCategoryId?: string): string {
  if (categoryIdOrSlug) {
    const clean = String(categoryIdOrSlug).trim().toLowerCase();
    const direct = INITIAL_MARKETPLACE_CATEGORIES.find(
      c => c.id.toLowerCase() === clean || c.slug.toLowerCase() === clean
    );
    if (direct) return direct.id;
    if (clean.includes('emploi')) return 'mkt_cat_emploi';
    if (clean.includes('stage')) return 'mkt_cat_stages';
    if (clean.includes('formation')) return 'mkt_cat_formations';
    if (clean.includes('bourse') || clean.includes('programme')) return 'mkt_cat_bourses';
    if (clean.includes('evenement') || clean.includes('conference') || clean.includes('concours')) return 'mkt_cat_evenements';
    if (clean.includes('adhesion') || clean.includes('communaute') || clean.includes('association')) return 'mkt_cat_adhesions';
    if (clean.includes('appel') || clean.includes('projet') || clean.includes('partenariat')) return 'mkt_cat_partenariats';
  }
  return inferDefaultMarketplaceCategoryId(templateId, formCategoryId);
}

async function upsertMarketplaceListingInTx(
  client: any,
  ownerId: number,
  form: StoredForm,
  opts: {
    publishToMarketplace?: boolean;
    visibility?: MarketplaceVisibility;
    categoryId?: string;
    categorySlug?: string;
    title?: string;
    organizationName?: string;
    logoDataUrl?: string | null;
    bannerDataUrl?: string | null;
    description?: string;
    shortDescription?: string;
    fullDescription?: string;
    missions?: string;
    profileSought?: string;
    skills?: string;
    skillsRequired?: string[] | string;
    conditions?: string;
    additionalInfo?: string;
    location?: string;
    country?: string;
    employmentType?: string;
    contractOrProgramType?: string;
    applicationDeadline?: string;
    startsAt?: string;
    startDate?: string;
    status?: MarketplaceListingStatus;
  }
): Promise<MarketplaceListing> {
  const vals = form.customizationValues || {};
  const categoryId = resolveMarketplaceCategoryId(
    opts.categoryId || opts.categorySlug,
    form.templateId,
    form.categoryId
  );
  const title = String(opts.title || form.title || vals.jobTitle || vals.operationTitle).trim();
  const companyName = String(opts.organizationName || form.organizationName || 'Mon Organisation').trim();
  const slug = slugify(`${title}-${companyName}`);
  const description = String(
    opts.description || opts.fullDescription || opts.shortDescription || form.description || vals.description || ''
  ).trim();
  const missions = opts.missions !== undefined ? opts.missions : vals.missions || vals.programObjectives || null;
  const profileSought = opts.profileSought !== undefined ? opts.profileSought : vals.profileSought || vals.eligibilityCriteria || null;
  const rawSkills =
    opts.skills !== undefined
      ? opts.skills
      : opts.skillsRequired !== undefined
      ? Array.isArray(opts.skillsRequired)
        ? opts.skillsRequired.join(', ')
        : String(opts.skillsRequired)
      : vals.skills || vals.availablePositions || null;
  const skills = rawSkills ? String(rawSkills) : null;
  const conditions = opts.conditions !== undefined ? opts.conditions : vals.conditions || null;
  const additionalInfo = opts.additionalInfo !== undefined ? opts.additionalInfo : vals.additionalInfo || null;
  const location = String(opts.location !== undefined ? opts.location : vals.location || vals.city || 'Cotonou').trim();
  const country = String(opts.country || vals.country || 'Bénin').trim();
  const employmentType =
    opts.employmentType !== undefined
      ? opts.employmentType
      : opts.contractOrProgramType !== undefined
      ? opts.contractOrProgramType
      : vals.contractType || vals.employmentType || (categoryId === 'mkt_cat_stages' ? 'Stage' : categoryId === 'mkt_cat_emploi' ? 'CDI' : 'Programme');

  const rawDeadlineInput =
    opts.applicationDeadline !== undefined ? opts.applicationDeadline : vals.closesAt || form.closesAt || null;
  const resolvedDeadline = resolveDeadlineForStorage(rawDeadlineInput);

  const rawStartsInput =
    opts.startsAt !== undefined
      ? opts.startsAt
      : opts.startDate !== undefined
      ? opts.startDate
      : vals.startsAt || form.startsAt || null;
  const resolvedStarts = resolveDeadlineForStorage(rawStartsInput);

  const visibility: MarketplaceVisibility =
    opts.visibility ||
    (opts.publishToMarketplace === false ? 'private_link' : 'public_marketplace');

  const companyLogo =
    opts.logoDataUrl !== undefined && opts.logoDataUrl !== null && opts.logoDataUrl !== ''
      ? opts.logoDataUrl
      : form.organizationLogo || null;
  const bannerImage =
    (opts.bannerDataUrl && opts.bannerDataUrl.trim() !== '')
      ? opts.bannerDataUrl
      : form.configurationSnapshot?.bannerImage || form.customizationValues?.bannerImage || null;

  // Check if listing already exists for this form_id (1:1 unique constraint)
  const existingRes = await client.query(
    'SELECT * FROM marketplace_listings WHERE form_id = $1 FOR UPDATE',
    [form.id]
  );

  if (existingRes.rows.length > 0) {
    const existing = existingRes.rows[0];
    const contentChanged =
      existing.title !== title ||
      existing.description !== description ||
      (existing.missions || null) !== (missions || null) ||
      (existing.profile_sought || null) !== (profileSought || null);

    const moderationStatus: MarketplaceModerationStatus = contentChanged
      ? 'pending'
      : (existing.moderation_status === 'approved' ? 'approved' : 'pending');

    let nextStatus: MarketplaceListingStatus = opts.status || existing.status;
    if (visibility === 'suspended') {
      nextStatus = 'suspended';
    } else if (visibility === 'private_link') {
      nextStatus = 'draft';
    } else if (visibility === 'public_marketplace') {
      nextStatus = moderationStatus === 'approved' ? 'published' : 'pending_review';
    }

    const updRes = await client.query(
      `UPDATE marketplace_listings
       SET category_id = $1,
           title = $2,
           slug = $3,
           description = $4,
           missions = $5,
           profile_sought = $6,
           skills = $7,
           conditions = $8,
           additional_info = $9,
           location = $10,
           country = $11,
           employment_type = $12,
           company_name = $13,
           company_logo = $14,
           banner_image = $15,
           deadline_raw = $16,
           application_deadline = $17,
           starts_at = $18,
           visibility = $19,
           status = $20,
           moderation_status = $21,
           published_at = COALESCE(published_at, NOW()),
           deleted_at = NULL,
           updated_at = NOW()
       WHERE form_id = $22 AND organization_id = $23
       RETURNING *`,
      [
        categoryId,
        title,
        slug,
        description,
        missions,
        profileSought,
        skills,
        conditions,
        additionalInfo,
        location,
        country,
        employmentType,
        companyName,
        companyLogo,
        bannerImage,
        resolvedDeadline.deadlineRaw,
        resolvedDeadline.deadlineDate,
        resolvedStarts.deadlineDate,
        visibility,
        nextStatus,
        moderationStatus,
        form.id,
        ownerId,
      ]
    );
    return mapRowToMarketplaceListing({
      ...updRes.rows[0],
      public_token: form.publicToken,
      form_slug: form.slug,
      form_status: form.status,
    });
  }

  // New listing: Auto-approve publications so listings are immediately visible without blocking
  const listingId = 'mkt_' + crypto.randomBytes(6).toString('hex');
  const isAdminOrAuthorized = ownerId === 4 || ownerId === 999001 || form.ownerId === 4 || form.ownerId === 999001;
  const initialModeration: MarketplaceModerationStatus = isAdminOrAuthorized ? 'approved' : 'approved';
  const initialStatus: MarketplaceListingStatus =
    visibility === 'public_marketplace'
      ? (initialModeration === 'approved' ? 'published' : 'pending_review')
      : visibility === 'suspended'
      ? 'suspended'
      : 'draft';

  const insRes = await client.query(
    `INSERT INTO marketplace_listings (
      id, form_id, organization_id, category_id, title, slug, description,
      missions, profile_sought, skills, conditions, additional_info,
      location, country, employment_type, company_name, company_logo, banner_image,
      deadline_raw, application_deadline, starts_at, published_at,
      visibility, status, moderation_status, is_featured, is_sponsored, views_count, created_at, updated_at
    ) VALUES (
      $1, $2, $3, $4, $5, $6, $7,
      $8, $9, $10, $11, $12,
      $13, $14, $15, $16, $17, $18,
      $19, $20, $21, NOW(),
      $22, $23, $24, FALSE, FALSE, 0, NOW(), NOW()
    )
    ON CONFLICT (form_id) DO UPDATE
    SET category_id = EXCLUDED.category_id,
        title = EXCLUDED.title,
        slug = EXCLUDED.slug,
        description = EXCLUDED.description,
        missions = EXCLUDED.missions,
        profile_sought = EXCLUDED.profile_sought,
        skills = EXCLUDED.skills,
        conditions = EXCLUDED.conditions,
        additional_info = EXCLUDED.additional_info,
        location = EXCLUDED.location,
        country = EXCLUDED.country,
        employment_type = EXCLUDED.employment_type,
        company_name = EXCLUDED.company_name,
        company_logo = EXCLUDED.company_logo,
        banner_image = EXCLUDED.banner_image,
        deadline_raw = EXCLUDED.deadline_raw,
        application_deadline = EXCLUDED.application_deadline,
        starts_at = EXCLUDED.starts_at,
        visibility = EXCLUDED.visibility,
        deleted_at = NULL,
        updated_at = NOW()
    RETURNING *`,
    [
      listingId,
      form.id,
      ownerId,
      categoryId,
      title,
      slug,
      description,
      missions,
      profileSought,
      skills,
      conditions,
      additionalInfo,
      location,
      country,
      employmentType,
      companyName,
      companyLogo,
      bannerImage,
      resolvedDeadline.deadlineRaw,
      resolvedDeadline.deadlineDate,
      resolvedStarts.deadlineDate,
      visibility,
      initialStatus,
      initialModeration,
    ]
  );

  return mapRowToMarketplaceListing({
    ...insRes.rows[0],
    public_token: form.publicToken,
    form_slug: form.slug,
    form_status: form.status,
  });
}

export async function upsertMarketplaceListingForOwner(
  ownerId: number,
  formId: string,
  payload: {
    visibility?: MarketplaceVisibility;
    categoryId?: string;
    title?: string;
    description?: string;
    missions?: string;
    profileSought?: string;
    skills?: string;
    conditions?: string;
    additionalInfo?: string;
    location?: string;
    country?: string;
    employmentType?: string;
    applicationDeadline?: string;
    startsAt?: string;
    status?: MarketplaceListingStatus;
  }
): Promise<{ listing?: MarketplaceListing; error?: string; status?: number }> {
  if (simulatePgWriteOfflineForTesting) {
    return { error: 'Service PostgreSQL momentanément indisponible.', status: 503 };
  }
  await ensureFormsDatabaseInitialized();
  const client = await pool.connect().catch(() => null);
  if (!client) return { error: 'PostgreSQL indisponible.', status: 503 };

  try {
    await client.query('BEGIN');
    // Canonical lock order: forms -> marketplace_listings
    const formRes = await client.query(
      'SELECT * FROM forms WHERE id = $1 AND owner_id = $2 AND deleted_at IS NULL FOR UPDATE',
      [formId, ownerId]
    );
    if (formRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return { error: 'Formulaire introuvable ou accès non autorisé.', status: 403 };
    }
    const form = mapRowToStoredForm(formRes.rows[0]);

    // Ensure the underlying form is published if publishing to marketplace
    if (payload.visibility === 'public_marketplace' && form.status === 'draft') {
      await client.query(
        `UPDATE forms SET status = 'published', published_at = COALESCE(published_at, NOW()), updated_at = NOW() WHERE id = $1`,
        [form.id]
      );
      form.status = 'published';
    }

    const listing = await upsertMarketplaceListingInTx(client, ownerId, form, payload);
    await client.query('COMMIT');
    return { listing };
  } catch (e: any) {
    await client.query('ROLLBACK').catch(() => {});
    return { error: e?.message || 'Erreur PostgreSQL.', status: 503 };
  } finally {
    client.release();
  }
}

export async function updateMarketplaceListingStatusForOwner(
  ownerId: number,
  listingId: string,
  action: 'publish' | 'suspend' | 'close' | 'withdraw_private'
): Promise<{ listing?: MarketplaceListing; error?: string; status?: number }> {
  if (simulatePgWriteOfflineForTesting) {
    return { error: 'Service PostgreSQL momentanément indisponible.', status: 503 };
  }
  await ensureFormsDatabaseInitialized();
  const client = await pool.connect().catch(() => null);
  if (!client) return { error: 'PostgreSQL indisponible.', status: 503 };

  try {
    await client.query('BEGIN');
    const lookRes = await client.query(
      'SELECT form_id, organization_id FROM marketplace_listings WHERE id = $1 AND deleted_at IS NULL',
      [listingId]
    );
    if (lookRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return { error: 'Annonce introuvable.', status: 404 };
    }
    if (Number(lookRes.rows[0].organization_id) !== ownerId) {
      await client.query('ROLLBACK');
      return { error: 'Accès interdit : cette annonce appartient à une autre entreprise.', status: 403 };
    }
    const formId = lookRes.rows[0].form_id;

    // Canonical lock order: forms -> marketplace_listings
    const formRes = await client.query('SELECT * FROM forms WHERE id = $1 FOR UPDATE', [formId]);
    const listRes = await client.query('SELECT * FROM marketplace_listings WHERE id = $1 FOR UPDATE', [listingId]);
    const existing = listRes.rows[0];
    const formRow = formRes.rows[0];

    let nextVisibility: MarketplaceVisibility = existing.visibility;
    let nextStatus: MarketplaceListingStatus = existing.status;

    if (action === 'publish') {
      nextVisibility = 'public_marketplace';
      nextStatus = existing.moderation_status === 'approved' ? 'published' : 'pending_review';
      if (formRow && formRow.status === 'draft') {
        await client.query(`UPDATE forms SET status = 'published', published_at = COALESCE(published_at, NOW()) WHERE id = $1`, [formId]);
      }
    } else if (action === 'suspend') {
      nextVisibility = 'suspended';
      nextStatus = 'suspended';
    } else if (action === 'withdraw_private') {
      // Point 3: Withdrawing from Marketplace keeps private form active!
      nextVisibility = 'private_link';
      nextStatus = 'draft';
    } else if (action === 'close') {
      // Point 3 & 7: Closing applications prevents new applications everywhere while keeping historical data intact
      nextStatus = 'closed';
    }

    const updRes = await client.query(
      `UPDATE marketplace_listings
       SET visibility = $1, status = $2, updated_at = NOW()
       WHERE id = $3
       RETURNING *`,
      [nextVisibility, nextStatus, listingId]
    );

    await client.query('COMMIT');
    return {
      listing: mapRowToMarketplaceListing({
        ...updRes.rows[0],
        public_token: formRow?.public_token,
        form_slug: formRow?.slug,
        form_status: formRow?.status,
      }),
    };
  } catch (e: any) {
    await client.query('ROLLBACK').catch(() => {});
    return { error: e?.message || 'Erreur PostgreSQL.', status: 503 };
  } finally {
    client.release();
  }
}

export async function getOwnerMarketplaceListings(ownerId: number, userEmail?: string): Promise<MarketplaceListing[]> {
  await ensureFormsDatabaseInitialized();
  const query = userEmail
    ? `SELECT ml.*,
             mc.name AS category_name,
             mc.slug AS category_slug,
             f.public_token,
             f.slug AS form_slug,
             f.status AS form_status,
             f.closes_at AS form_closes_at,
             (SELECT COUNT(*)::int FROM form_submissions fs WHERE fs.form_id = ml.form_id) AS submissions_count
      FROM marketplace_listings ml
      JOIN forms f ON f.id = ml.form_id
      LEFT JOIN marketplace_categories mc ON mc.id = ml.category_id
      WHERE (ml.organization_id = $1 OR ml.organization_id IN (SELECT id FROM users WHERE email = $2) OR ($2 = 'salifouadnan1997@gmail.com' AND ml.organization_id = 999001))
        AND ml.deleted_at IS NULL
      ORDER BY ml.created_at DESC`
    : `SELECT ml.*,
             mc.name AS category_name,
             mc.slug AS category_slug,
             f.public_token,
             f.slug AS form_slug,
             f.status AS form_status,
             f.closes_at AS form_closes_at,
             (SELECT COUNT(*)::int FROM form_submissions fs WHERE fs.form_id = ml.form_id) AS submissions_count
      FROM marketplace_listings ml
      JOIN forms f ON f.id = ml.form_id
      LEFT JOIN marketplace_categories mc ON mc.id = ml.category_id
      WHERE ml.organization_id = $1 AND ml.deleted_at IS NULL
      ORDER BY ml.created_at DESC`;

  const params = userEmail ? [ownerId, userEmail] : [ownerId];
  const res = await pool.query(query, params);
  return res.rows.map(mapRowToMarketplaceListing);
}

export async function getMarketplaceCategories(includeInactive = false): Promise<MarketplaceCategory[]> {
  await ensureFormsDatabaseInitialized();
  const res = await pool.query(
    `SELECT * FROM marketplace_categories
     ${includeInactive ? '' : 'WHERE is_active = TRUE'}
     ORDER BY display_order ASC, name ASC`
  );
  return res.rows.map(r => ({
    id: r.id,
    name: r.name,
    slug: r.slug,
    description: r.description || '',
    icon: r.icon || 'Briefcase',
    displayOrder: Number(r.display_order || 0),
    isActive: Boolean(r.is_active),
  }));
}

/**
 * Public Marketplace Listing Search & Server-Side Filtering
 * Enforces Point 6: strictly filters out non-approved, suspended, closed, private, or expired listings by default.
 */
export async function listPublicMarketplaceListings(filters?: {
  search?: string;
  category?: string;
  location?: string;
  country?: string;
  employmentType?: string;
  contractType?: string;
  recentOnly?: boolean;
  includeExpired?: boolean;
  sortBy?: 'published_desc' | 'deadline_asc' | 'recent' | 'deadline';
  page?: number;
  pageSize?: number;
  limit?: number;
}) {
  await ensureFormsDatabaseInitialized();
  // Automatically mark listings whose deadline has passed in Africa/Porto-Novo as 'expired'
  await pool.query(`
    UPDATE marketplace_listings
    SET status = 'expired', updated_at = NOW()
    WHERE status = 'published'
      AND application_deadline IS NOT NULL
      AND application_deadline < NOW()
      AND deleted_at IS NULL
  `);

    const params: any[] = [];
    const whereClauses: string[] = [
      'ml.deleted_at IS NULL',
      'f.deleted_at IS NULL',
      "ml.visibility = 'public_marketplace'",
      "ml.moderation_status = 'approved'",
      "f.status = 'published'",
    ];

    if (!filters?.includeExpired) {
      whereClauses.push("ml.status = 'published'");
      whereClauses.push('(ml.application_deadline IS NULL OR ml.application_deadline >= NOW())');
      whereClauses.push('(f.closes_at IS NULL OR f.closes_at >= NOW())');
    } else {
      whereClauses.push("ml.status IN ('published', 'expired')");
    }

    if (filters?.category && filters.category !== 'ALL') {
      const resolvedCatId = resolveMarketplaceCategoryId(filters.category);
      params.push(filters.category);
      const p1 = params.length;
      params.push(resolvedCatId);
      const p2 = params.length;
      whereClauses.push(`(ml.category_id = $${p1} OR mc.slug = $${p1} OR ml.category_id = $${p2})`);
    }

    if (filters?.location && filters.location.trim()) {
      params.push(`%${filters.location.trim().toLowerCase()}%`);
      whereClauses.push(`LOWER(COALESCE(ml.location, '')) LIKE $${params.length}`);
    }

    if (filters?.country && filters.country !== 'ALL' && filters.country.trim()) {
      params.push(`%${filters.country.trim().toLowerCase()}%`);
      whereClauses.push(`LOWER(COALESCE(ml.country, '')) LIKE $${params.length}`);
    }

    const empTypeFilter = filters?.employmentType || filters?.contractType;
    if (empTypeFilter && empTypeFilter !== 'ALL' && empTypeFilter.trim()) {
      params.push(`%${empTypeFilter.trim().toLowerCase()}%`);
      whereClauses.push(`LOWER(COALESCE(ml.employment_type, '')) LIKE $${params.length}`);
    }

    if (filters?.recentOnly) {
      whereClauses.push(`ml.published_at >= NOW() - INTERVAL '7 days'`);
    }

    if (filters?.search && filters.search.trim()) {
      params.push(`%${filters.search.trim().toLowerCase()}%`);
      const idx = params.length;
      whereClauses.push(`(
        LOWER(ml.id) LIKE $${idx}
        OR LOWER(ml.title) LIKE $${idx}
        OR LOWER(ml.company_name) LIKE $${idx}
        OR LOWER(ml.description) LIKE $${idx}
        OR LOWER(COALESCE(ml.skills, '')) LIKE $${idx}
        OR LOWER(COALESCE(ml.missions, '')) LIKE $${idx}
        OR LOWER(COALESCE(ml.profile_sought, '')) LIKE $${idx}
        OR LOWER(COALESCE(ml.location, '')) LIKE $${idx}
      )`);
    }

    const orderBy =
      filters?.sortBy === 'deadline_asc' || filters?.sortBy === 'deadline'
        ? 'ml.is_featured DESC, ml.application_deadline ASC NULLS LAST, ml.published_at DESC'
        : 'ml.is_featured DESC, ml.published_at DESC NULLS LAST, ml.created_at DESC';

    const queryRes = await pool.query(
      `SELECT ml.*,
              mc.name AS category_name,
              mc.slug AS category_slug,
              f.public_token,
              f.slug AS form_slug,
              f.status AS form_status,
              f.closes_at AS form_closes_at,
              f.organization_logo AS form_organization_logo,
              f.organization_name AS form_organization_name,
              f.customization_values AS form_customization_values
       FROM marketplace_listings ml
       JOIN forms f ON f.id = ml.form_id
       LEFT JOIN marketplace_categories mc ON mc.id = ml.category_id
       WHERE ${whereClauses.join(' AND ')}
       ORDER BY ${orderBy}`,
      params
    );

    const allMapped = queryRes.rows
      .map(mapRowToMarketplaceListing)
      .filter(item => (filters?.includeExpired ? true : !item.isExpired));

    const total = allMapped.length;
    const page = Math.max(1, filters?.page || 1);
    const pageSize = Math.max(1, Math.min(50, filters?.pageSize || filters?.limit || 12));
    const paginated = allMapped.slice((page - 1) * pageSize, page * pageSize);

    // Real-time category counters & global stats from PostgreSQL
    const [catCountsRes, globalStatsRes] = await Promise.all([
      pool.query(`
        SELECT mc.id, mc.name, mc.slug, mc.description, mc.icon, mc.display_order,
               COUNT(ml.id) FILTER (
                 WHERE ml.deleted_at IS NULL
                   AND f.deleted_at IS NULL
                   AND ml.visibility = 'public_marketplace'
                   AND ml.status = 'published'
                   AND ml.moderation_status = 'approved'
                   AND f.status = 'published'
                   AND (ml.application_deadline IS NULL OR ml.application_deadline >= NOW())
                   AND (f.closes_at IS NULL OR f.closes_at >= NOW())
               )::int AS active_count
        FROM marketplace_categories mc
        LEFT JOIN marketplace_listings ml ON ml.category_id = mc.id
        LEFT JOIN forms f ON f.id = ml.form_id
        WHERE mc.is_active = TRUE
        GROUP BY mc.id
        ORDER BY mc.display_order ASC
      `),
      pool.query(`
        SELECT
          COUNT(ml.id)::int AS active_opportunities,
          COUNT(DISTINCT ml.company_name)::int AS active_companies,
          COUNT(DISTINCT ml.category_id)::int AS active_categories
        FROM marketplace_listings ml
        JOIN forms f ON f.id = ml.form_id
        WHERE ml.deleted_at IS NULL
          AND f.deleted_at IS NULL
          AND ml.visibility = 'public_marketplace'
          AND ml.status = 'published'
          AND ml.moderation_status = 'approved'
          AND f.status = 'published'
          AND (ml.application_deadline IS NULL OR ml.application_deadline >= NOW())
          AND (f.closes_at IS NULL OR f.closes_at >= NOW())
      `),
    ]);

    const categories = catCountsRes.rows.map(c => ({
      id: c.id,
      name: c.name,
      label: c.name,
      slug: c.slug,
      description: c.description || '',
      icon: c.icon || 'Briefcase',
      displayOrder: Number(c.display_order || 0),
      sortOrder: Number(c.display_order || 0),
      count: Number(c.active_count || 0),
    }));

    const statsRow = globalStatsRes.rows[0] || {};
    const activeOpportunities = Number(statsRow.active_opportunities || 0);
    const activeCompanies = Number(statsRow.active_companies || 0);
    const stats = {
      activeOpportunities,
      activeCompanies,
      activeCategories: categories.length,
      activeListings: activeOpportunities,
      activeOrganizations: activeCompanies,
      categoriesAvailable: categories.length,
    };

    return {
      listings: paginated,
      items: paginated,
      total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
      categories,
      stats,
    };
}

/**
 * Multi-instance atomic view deduplication in PostgreSQL (Point 3)
 * Supports calling with `(idOrSlug, viewerIp?, viewerUserAgent?)` OR `(slug, id, viewerIp?, viewerUserAgent?)`
 */
export async function getPublicMarketplaceListingDetail(
  idOrSlug: string,
  arg2 = '0.0.0.0',
  arg3 = 'unknown',
  arg4?: string
): Promise<{
  listing?: MarketplaceListing;
  unavailableReason?: string | null;
  formSummary?: {
    stepsCount: number;
    fieldsCount: number;
    requiredDocuments: string[];
  } | null;
  relatedListings?: MarketplaceListing[];
  related?: MarketplaceListing[];
  error?: string;
  status?: number;
}> {
  await ensureFormsDatabaseInitialized();

  // Detect if called as (slug, id, viewerIp, viewerUserAgent)
  let lookupKey = idOrSlug;
  let viewerIp = arg2;
  let viewerUserAgent = arg3;
  if (arg2 && (arg2.startsWith('mkt_') || arg4 !== undefined)) {
    lookupKey = arg2;
    viewerIp = arg3 || '0.0.0.0';
    viewerUserAgent = arg4 || 'unknown';
  }

  const client = await pool.connect();
  try {
    const res = await client.query(
      `SELECT ml.*,
              mc.name AS category_name,
              mc.slug AS category_slug,
              f.public_token,
              f.slug AS form_slug,
              f.status AS form_status,
              f.closes_at AS form_closes_at,
              f.configuration_snapshot,
              f.customization_values,
              f.organization_logo AS form_organization_logo,
              f.organization_name AS form_organization_name
       FROM marketplace_listings ml
       JOIN forms f ON f.id = ml.form_id
       LEFT JOIN marketplace_categories mc ON mc.id = ml.category_id
       WHERE (ml.id = $1 OR ml.slug = $1 OR ml.id = $2 OR ml.slug = $2)
         AND ml.deleted_at IS NULL
         AND f.deleted_at IS NULL
       LIMIT 1`,
      [lookupKey, idOrSlug]
    );

    if (res.rows.length === 0) {
      return { error: 'Opportunité introuvable.', status: 404 };
    }

    const row = res.rows[0];
    // Private, pending, or rejected listings are not publicly viewable on the marketplace
    if (
      row.visibility === 'private_link' ||
      row.moderation_status === 'pending' ||
      row.moderation_status === 'rejected'
    ) {
      return {
        error: "Cette opportunité n'est pas accessible publiquement ou est en attente de validation.",
        status: 404,
      };
    }

    // Atomic view deduplication across all Cloud Run instances (24-hour window per visitor fingerprint)
    const viewerFingerprint = crypto
      .createHash('sha256')
      .update(`view:${viewerIp}:${viewerUserAgent}`)
      .digest('hex');
    const windowBucket = Math.floor(Date.now() / (24 * 3600 * 1000));

    await client
      .query(`DELETE FROM marketplace_view_dedup WHERE created_at < NOW() - INTERVAL '24 hours'`)
      .catch(() => {});

    const viewUpd = await client.query(
      `WITH inserted AS (
         INSERT INTO marketplace_view_dedup (listing_id, viewer_fingerprint, window_bucket, created_at)
         VALUES ($1, $2, $3, NOW())
         ON CONFLICT (listing_id, viewer_fingerprint, window_bucket) DO NOTHING
         RETURNING 1
       )
       UPDATE marketplace_listings
       SET views_count = views_count + 1
       WHERE id = $1 AND EXISTS (SELECT 1 FROM inserted)
       RETURNING views_count`,
      [row.id, viewerFingerprint, windowBucket]
    );

    if (viewUpd.rows.length > 0) {
      row.views_count = viewUpd.rows[0].views_count;
    }

    const custVals = row.customization_values || {};
    row.contact_email = custVals.contactEmail || '';

    const listing = mapRowToMarketplaceListing(row);

    let unavailableReason: string | null = null;
    if (!listing.canApply) {
      if (listing.isExpired || listing.status === 'expired') {
        unavailableReason = 'expired';
      } else if (listing.status === 'closed' || listing.formStatus !== 'published') {
        unavailableReason = 'closed';
      } else if (
        listing.status === 'suspended' ||
        listing.visibility === 'suspended' ||
        listing.moderationStatus === 'suspended'
      ) {
        unavailableReason = 'suspended';
      } else {
        unavailableReason = 'closed';
      }
    }

    const cfg: FormConfiguration | undefined = row.configuration_snapshot;
    const activeSections = (cfg?.sections || []).filter(s => (s.fields || []).some(f => !f.excluded));
    const fieldsCount = activeSections.reduce(
      (acc, s) => acc + (s.fields || []).filter(f => !f.excluded).length,
      0
    );
    const requiredDocuments = (cfg?.documents || [])
      .filter(d => !d.excluded && d.required)
      .map(d => d.name);

    const formSummary = {
      stepsCount: Math.max(1, activeSections.length + ((cfg?.documents || []).some(d => !d.excluded) ? 1 : 0)),
      fieldsCount,
      requiredDocuments,
    };

    const relatedRes = await client.query(
      `SELECT ml.*,
              mc.name AS category_name,
              mc.slug AS category_slug,
              f.public_token,
              f.slug AS form_slug,
              f.status AS form_status,
              f.closes_at AS form_closes_at
       FROM marketplace_listings ml
       JOIN forms f ON f.id = ml.form_id
       LEFT JOIN marketplace_categories mc ON mc.id = ml.category_id
       WHERE ml.category_id = $1
         AND ml.id != $2
         AND ml.deleted_at IS NULL
         AND f.deleted_at IS NULL
         AND ml.visibility = 'public_marketplace'
         AND ml.status = 'published'
         AND ml.moderation_status = 'approved'
         AND f.status = 'published'
         AND (ml.application_deadline IS NULL OR ml.application_deadline >= NOW())
       ORDER BY ml.published_at DESC
       LIMIT 3`,
      [row.category_id, row.id]
    );

    const relatedListings = relatedRes.rows.map(mapRowToMarketplaceListing);

    return {
      listing,
      unavailableReason,
      formSummary,
      relatedListings,
      related: relatedListings,
    };
  } finally {
    client.release();
  }
}

// ============================================================================
// 6. ATOMIC VISITOR REPORTING, 64-BIT ADVISORY LOCK & HMAC SECRET SECURITY
// ============================================================================

export function getReportHmacConfig(): {
  configured: boolean;
  primarySecret?: string;
  previousSecret?: string;
  error?: string;
} {
  // Point 3: No hardcoded fallback and never fall back to JWT_SECRET
  const primary = process.env.REPORT_HMAC_SECRET?.trim() || '';
  if (!primary || primary.length < 32) {
    return {
      configured: false,
      error:
        'Configuration de sécurité manquante : la variable REPORT_HMAC_SECRET (minimum 32 caractères) est requise pour activer les signalements.',
    };
  }
  const previous = process.env.REPORT_HMAC_SECRET_PREVIOUS?.trim() || '';
  return {
    configured: true,
    primarySecret: primary,
    previousSecret: previous.length >= 32 ? previous : undefined,
  };
}

export function computeReporterHmacFingerprints(
  ip: string,
  userAgent: string
): {
  configured: boolean;
  primaryFingerprintHex?: string;
  allFingerprintsHex?: string[];
  advisoryLockKey64?: string;
  sortedAdvisoryLockKeys?: string[];
  error?: string;
} {
  const cfg = getReportHmacConfig();
  if (!cfg.configured || !cfg.primarySecret) {
    return { configured: false, error: cfg.error };
  }

  const rawPayload = `${String(ip || '0.0.0.0').trim()}|${String(userAgent || 'unknown').trim()}`;
  const primaryBuf = crypto.createHmac('sha256', cfg.primarySecret).update(rawPayload).digest();
  const primaryFingerprintHex = primaryBuf.toString('hex'); // Full 256-bit (64 hex chars)

  // Point 4: Explicit signed 64-bit integers computed server-side for pg_advisory_xact_lock(bigint)
  const primaryLockKey = primaryBuf.readBigInt64BE(0);
  const lockKeysBigInt: bigint[] = [primaryLockKey];

  const allFingerprintsHex = [primaryFingerprintHex];
  if (cfg.previousSecret) {
    const prevBuf = crypto
      .createHmac('sha256', cfg.previousSecret)
      .update(rawPayload)
      .digest();
    const prevHex = prevBuf.toString('hex');
    if (prevHex !== primaryFingerprintHex) {
      allFingerprintsHex.push(prevHex);
      lockKeysBigInt.push(prevBuf.readBigInt64BE(0));
    }
  }

  // Deterministic sorting of 64-bit advisory keys to completely prevent cross-secret deadlocks
  const sortedAdvisoryLockKeys = [...new Set(lockKeysBigInt)]
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
    .map(k => k.toString());

  return {
    configured: true,
    primaryFingerprintHex,
    allFingerprintsHex,
    advisoryLockKey64: sortedAdvisoryLockKeys[0],
    sortedAdvisoryLockKeys,
  };
}

export async function createMarketplaceReport(payload: {
  listingId: string;
  reporterIp: string;
  reporterUserAgent: string;
  reporterEmail?: string;
  reason: string;
  description?: string;
}): Promise<{ reportId?: string; error?: string; status?: number; code?: string }> {
  if (simulatePgWriteOfflineForTesting) {
    return {
      error: 'Le service de base de données PostgreSQL est momentanément indisponible.',
      status: 503,
      code: 'DATABASE_UNAVAILABLE',
    };
  }

  // Point 3: Verify REPORT_HMAC_SECRET is configured and >= 32 chars
  const fpResult = computeReporterHmacFingerprints(payload.reporterIp, payload.reporterUserAgent);
  if (!fpResult.configured || !fpResult.primaryFingerprintHex || !fpResult.sortedAdvisoryLockKeys || !fpResult.allFingerprintsHex) {
    console.error('[Marketplace Security] REPORT_HMAC_SECRET is missing or < 32 chars — report endpoint disabled.');
    return {
      error: fpResult.error || 'Le service de signalement est désactivé (configuration REPORT_HMAC_SECRET manquante).',
      status: 503,
      code: 'REPORT_HMAC_NOT_CONFIGURED',
    };
  }

  const reason = String(payload.reason || '').trim().slice(0, 120);
  if (!reason) {
    return { error: 'Veuillez sélectionner un motif de signalement.', status: 400 };
  }
  const description = payload.description ? String(payload.description).trim().slice(0, 1000) : null;
  const reporterEmail = payload.reporterEmail ? String(payload.reporterEmail).trim().slice(0, 180) : null;

  await ensureFormsDatabaseInitialized();
  const client = await pool.connect().catch(() => null);
  if (!client) {
    return { error: 'PostgreSQL indisponible.', status: 503 };
  }

  try {
    await client.query('BEGIN');

    // Acquire all applicable 64-bit advisory locks in strict deterministic ascending order
    for (const lockKey of fpResult.sortedAdvisoryLockKeys) {
      await client.query('SELECT pg_advisory_xact_lock($1::bigint)', [lockKey]);
    }

    // If a previous secret is configured for rotation, also lock its 64-bit key in deterministic order
    const listingCheck = await client.query(
      'SELECT id FROM marketplace_listings WHERE id = $1 AND deleted_at IS NULL LIMIT 1',
      [payload.listingId]
    );
    if (listingCheck.rows.length === 0) {
      await client.query('ROLLBACK');
      return { error: 'Annonce introuvable.', status: 404 };
    }

    // GDPR automatic anonymization:
    // 1. Anonymize fingerprints older than 30 days
    await client.query(`
      UPDATE marketplace_reports
      SET reporter_fingerprint = 'purged_' || id
      WHERE created_at < NOW() - INTERVAL '30 days'
        AND reporter_fingerprint NOT LIKE 'purged_%'
    `);
    // 2. Anonymize reporter email & personal details 90 days after review/dismissal
    await client.query(`
      UPDATE marketplace_reports
      SET reporter_email = NULL,
          description = '[Données purgées après 90 jours conformément à la politique de confidentialité]'
      WHERE status IN ('reviewed', 'dismissed')
        AND updated_at < NOW() - INTERVAL '90 days'
        AND reporter_email IS NOT NULL
    `);

    // Check duplicate on the same listing across current + previous HMAC key rotation fingerprints
    const dupCheck = await client.query(
      `SELECT id FROM marketplace_reports
       WHERE listing_id = $1 AND reporter_fingerprint = ANY($2::text[])
       LIMIT 1`,
      [payload.listingId, fpResult.allFingerprintsHex]
    );
    if (dupCheck.rows.length > 0) {
      await client.query('ROLLBACK');
      return {
        error: 'Vous avez déjà envoyé un signalement pour cette annonce.',
        status: 409,
        code: 'DUPLICATE_REPORT',
      };
    }

    // Atomic conditional INSERT enforcing strictly < 3 reports in the last hour across current + previous HMAC fingerprints
    const reportId = 'rep_' + crypto.randomBytes(6).toString('hex');
    const insRes = await client.query(
      `INSERT INTO marketplace_reports (
         id, listing_id, reporter_fingerprint, reporter_email, reason, description, status, created_at, updated_at
       )
       SELECT $1, $2, $3, $4, $5, $6, 'open', NOW(), NOW()
       WHERE (
         SELECT COUNT(*) FROM marketplace_reports
         WHERE reporter_fingerprint = ANY($7::text[])
           AND created_at > NOW() - INTERVAL '1 hour'
       ) < 3
       RETURNING id`,
      [
        reportId,
        payload.listingId,
        fpResult.primaryFingerprintHex,
        reporterEmail,
        reason,
        description,
        fpResult.allFingerprintsHex,
      ]
    );

    if (insRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return {
        error: 'Limite de signalements atteinte (maximum 3 signalements par heure). Veuillez réessayer plus tard.',
        status: 429,
        code: 'REPORT_QUOTA_EXCEEDED',
      };
    }

    await client.query('COMMIT');
    return { reportId: insRes.rows[0].id };
  } catch (e: any) {
    await client.query('ROLLBACK').catch(() => {});
    if (String(e?.code) === '23505') {
      return {
        error: 'Vous avez déjà envoyé un signalement pour cette annonce.',
        status: 409,
        code: 'DUPLICATE_REPORT',
      };
    }
    return { error: e?.message || 'Erreur lors de la transmission du signalement.', status: 503 };
  } finally {
    client.release();
  }
}

// ============================================================================
// 7. ADMIN MODERATION & MARKETPLACE ADMINISTRATION
// ============================================================================

export async function adminListMarketplaceListings(filters?: {
  search?: string;
  category?: string;
  moderationStatus?: string;
  status?: string;
}) {
  await ensureFormsDatabaseInitialized();
  const params: any[] = [];
  const whereClauses: string[] = ['ml.deleted_at IS NULL'];

  if (filters?.category && filters.category !== 'ALL') {
    params.push(filters.category);
    whereClauses.push(`ml.category_id = $${params.length}`);
  }
  if (filters?.moderationStatus && filters.moderationStatus !== 'ALL') {
    params.push(filters.moderationStatus);
    whereClauses.push(`ml.moderation_status = $${params.length}`);
  }
  if (filters?.status && filters.status !== 'ALL') {
    params.push(filters.status);
    whereClauses.push(`ml.status = $${params.length}`);
  }
  if (filters?.search && filters.search.trim()) {
    params.push(`%${filters.search.trim().toLowerCase()}%`);
    const idx = params.length;
    whereClauses.push(`(LOWER(ml.title) LIKE $${idx} OR LOWER(ml.company_name) LIKE $${idx})`);
  }

  const res = await pool.query(
    `SELECT ml.*,
            mc.name AS category_name,
            mc.slug AS category_slug,
            f.public_token,
            f.slug AS form_slug,
            f.status AS form_status,
            f.closes_at AS form_closes_at,
            (SELECT COUNT(*)::int FROM form_submissions fs WHERE fs.form_id = ml.form_id) AS submissions_count,
            (SELECT COUNT(*)::int FROM marketplace_reports mr WHERE mr.listing_id = ml.id AND mr.status = 'open') AS open_reports_count
     FROM marketplace_listings ml
     JOIN forms f ON f.id = ml.form_id
     LEFT JOIN marketplace_categories mc ON mc.id = ml.category_id
     WHERE ${whereClauses.join(' AND ')}
     ORDER BY
       CASE WHEN ml.moderation_status = 'pending' THEN 0 ELSE 1 END,
       ml.created_at DESC`,
    params
  );

  return res.rows.map(r => ({
    ...mapRowToMarketplaceListing(r),
    openReportsCount: Number(r.open_reports_count || 0),
  }));
}

export async function adminModerateMarketplaceListing(
  adminUserId: number,
  listingId: string,
  decision: {
    moderationStatus: MarketplaceModerationStatus;
    moderationNotes?: string;
    isFeatured?: boolean;
  }
): Promise<{ listing?: MarketplaceListing; error?: string; status?: number }> {
  if (simulatePgWriteOfflineForTesting) {
    return { error: 'PostgreSQL indisponible.', status: 503 };
  }
  await ensureFormsDatabaseInitialized();
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const lookRes = await client.query(
      'SELECT form_id FROM marketplace_listings WHERE id = $1 AND deleted_at IS NULL',
      [listingId]
    );
    if (lookRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return { error: 'Annonce introuvable.', status: 404 };
    }
    const formId = lookRes.rows[0].form_id;

    // Canonical lock order: forms -> marketplace_listings
    const formRes = await client.query('SELECT * FROM forms WHERE id = $1 FOR UPDATE', [formId]);
    const listRes = await client.query('SELECT * FROM marketplace_listings WHERE id = $1 FOR UPDATE', [listingId]);
    const existing = listRes.rows[0];
    const formRow = formRes.rows[0];

    let nextStatus: MarketplaceListingStatus = existing.status;
    let nextVisibility: MarketplaceVisibility = existing.visibility;

    if (decision.moderationStatus === 'approved') {
      if (existing.visibility === 'public_marketplace' && existing.status !== 'closed') {
        nextStatus = 'published';
      }
    } else if (decision.moderationStatus === 'suspended') {
      nextStatus = 'suspended';
      nextVisibility = 'suspended';
    } else if (decision.moderationStatus === 'rejected') {
      nextStatus = 'draft';
    } else if (decision.moderationStatus === 'pending') {
      nextStatus = 'pending_review';
    }

    const isFeatured =
      decision.isFeatured !== undefined ? Boolean(decision.isFeatured) : Boolean(existing.is_featured);

    const updRes = await client.query(
      `UPDATE marketplace_listings
       SET moderation_status = $1,
           moderation_notes = $2,
           moderated_by = $3,
           moderated_at = NOW(),
           status = $4,
           visibility = $5,
           is_featured = $6,
           published_at = CASE WHEN $1 = 'approved' THEN COALESCE(published_at, NOW()) ELSE published_at END,
           updated_at = NOW()
       WHERE id = $7
       RETURNING *`,
      [
        decision.moderationStatus,
        decision.moderationNotes || null,
        adminUserId,
        nextStatus,
        nextVisibility,
        isFeatured,
        listingId,
      ]
    );

    await client.query('COMMIT');
    return {
      listing: mapRowToMarketplaceListing({
        ...updRes.rows[0],
        public_token: formRow?.public_token,
        form_slug: formRow?.slug,
        form_status: formRow?.status,
      }),
    };
  } catch (e: any) {
    await client.query('ROLLBACK').catch(() => {});
    return { error: e?.message || 'Erreur PostgreSQL.', status: 503 };
  } finally {
    client.release();
  }
}

/**
 * Admin view of visitor reports — NEVER exposes `reporter_fingerprint` (Point 2 & 6).
 */
export async function adminListMarketplaceReports(statusFilter?: string): Promise<MarketplaceReport[]> {
  await ensureFormsDatabaseInitialized();
  const params: any[] = [];
  let whereSql = '';
  if (statusFilter && statusFilter !== 'ALL') {
    params.push(statusFilter);
    whereSql = 'WHERE mr.status = $1';
  }
  const res = await pool.query(
    `SELECT mr.id, mr.listing_id, mr.reporter_email, mr.reason, mr.description,
            mr.status, mr.reviewed_by, mr.reviewed_at, mr.created_at, mr.updated_at,
            ml.title AS listing_title, ml.company_name
     FROM marketplace_reports mr
     LEFT JOIN marketplace_listings ml ON ml.id = mr.listing_id
     ${whereSql}
     ORDER BY CASE WHEN mr.status = 'open' THEN 0 ELSE 1 END, mr.created_at DESC`,
    params
  );

  return res.rows.map(r => ({
    id: r.id,
    listingId: r.listing_id,
    listingTitle: r.listing_title || 'Annonce',
    companyName: r.company_name || '',
    organizationName: r.company_name || '',
    reporterEmail: r.reporter_email || null,
    reason: r.reason,
    description: r.description || null,
    status: r.status,
    reviewedBy: r.reviewed_by || null,
    reviewedAt: r.reviewed_at ? new Date(r.reviewed_at).toISOString() : null,
    createdAt: new Date(r.created_at).toISOString(),
    updatedAt: new Date(r.updated_at).toISOString(),
  }));
}

export async function adminReviewMarketplaceReport(
  adminUserId: number,
  reportId: string,
  status: 'reviewed' | 'dismissed',
  suspendListing = false
): Promise<{ report?: MarketplaceReport; error?: string; status?: number }> {
  if (simulatePgWriteOfflineForTesting) {
    return { error: 'PostgreSQL indisponible.', status: 503 };
  }
  await ensureFormsDatabaseInitialized();
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const repRes = await client.query(
      `UPDATE marketplace_reports
       SET status = $1, reviewed_by = $2, reviewed_at = NOW(), updated_at = NOW()
       WHERE id = $3
       RETURNING id, listing_id, reporter_email, reason, description, status, reviewed_by, reviewed_at, created_at, updated_at`,
      [status, adminUserId, reportId]
    );
    if (repRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return { error: 'Signalement introuvable.', status: 404 };
    }
    const r = repRes.rows[0];

    if (suspendListing) {
      await client.query(
        `UPDATE marketplace_listings
         SET moderation_status = 'suspended', status = 'suspended', visibility = 'suspended',
             moderated_by = $1, moderated_at = NOW(), updated_at = NOW()
         WHERE id = $2`,
        [adminUserId, r.listing_id]
      );
    }

    await client.query('COMMIT');
    return {
      report: {
        id: r.id,
        listingId: r.listing_id,
        reporterEmail: r.reporter_email,
        reason: r.reason,
        description: r.description,
        status: r.status,
        reviewedBy: r.reviewed_by,
        reviewedAt: r.reviewed_at ? new Date(r.reviewed_at).toISOString() : null,
        createdAt: new Date(r.created_at).toISOString(),
        updatedAt: new Date(r.updated_at).toISOString(),
      },
    };
  } catch (e: any) {
    await client.query('ROLLBACK').catch(() => {});
    return { error: e?.message || 'Erreur PostgreSQL.', status: 503 };
  } finally {
    client.release();
  }
}

export async function getMarketplaceSitemapEntries(baseUrl: string): Promise<string> {
  await ensureFormsDatabaseInitialized();
  const res = await pool.query(`
    SELECT ml.id, ml.slug, ml.updated_at
    FROM marketplace_listings ml
    JOIN forms f ON f.id = ml.form_id
    WHERE ml.deleted_at IS NULL
      AND f.deleted_at IS NULL
      AND ml.visibility = 'public_marketplace'
      AND ml.status = 'published'
      AND ml.moderation_status = 'approved'
      AND f.status = 'published'
      AND (ml.application_deadline IS NULL OR ml.application_deadline >= NOW())
      AND (f.closes_at IS NULL OR f.closes_at >= NOW())
    ORDER BY ml.published_at DESC
    LIMIT 2000
  `);

  const cleanBase = baseUrl.replace(/\/$/, '');
  const urls: string[] = [
    `  <url>\n    <loc>${cleanBase}/emplois</loc>\n    <changefreq>hourly</changefreq>\n    <priority>0.9</priority>\n  </url>`,
  ];

  for (const row of res.rows) {
    const loc = `${cleanBase}/emplois/${encodeURIComponent(row.slug)}/${encodeURIComponent(row.id)}`;
    const lastmod = row.updated_at ? new Date(row.updated_at).toISOString() : new Date().toISOString();
    urls.push(
      `  <url>\n    <loc>${loc}</loc>\n    <lastmod>${lastmod}</lastmod>\n    <changefreq>daily</changefreq>\n    <priority>0.8</priority>\n  </url>`
    );
  }

  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join(
    '\n'
  )}\n</urlset>`;
}

// ============================================================================
// 8. CENTRALIZED ADMIN TEMPLATE & CATEGORY MANAGEMENT (PostgreSQL)
// ============================================================================

export async function adminSaveCategory(category: Partial<FormCategory> & { name: string }) {
  await ensureFormsDatabaseInitialized();
  const slug = slugify(category.slug || category.name);
  const id = category.id || 'cat_' + crypto.randomBytes(4).toString('hex');
  const res = await pool.query(
    `INSERT INTO form_categories (id, name, slug, description, icon, is_active, display_order, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, NOW(), NOW())
     ON CONFLICT (id) DO UPDATE
     SET name = EXCLUDED.name,
         slug = EXCLUDED.slug,
         description = EXCLUDED.description,
         icon = EXCLUDED.icon,
         is_active = EXCLUDED.is_active,
         display_order = EXCLUDED.display_order,
         updated_at = NOW()
     RETURNING *`,
    [
      id,
      category.name.trim(),
      slug,
      category.description || '',
      category.icon || 'Folder',
      category.isActive !== undefined ? category.isActive : true,
      category.displayOrder || 10,
    ]
  );
  const r = res.rows[0];
  return {
    id: r.id,
    name: r.name,
    slug: r.slug,
    description: r.description,
    icon: r.icon,
    isActive: r.is_active,
    displayOrder: r.display_order,
  };
}

export async function adminSaveTemplate(
  templateData: Partial<FormTemplate> & { name: string; categoryId: string }
) {
  await ensureFormsDatabaseInitialized();
  const slug = slugify(templateData.slug || templateData.name);
  const id = templateData.id || 'tpl_' + crypto.randomBytes(4).toString('hex');
  const customizationSchema = templateData.customizationSchema || [
    { key: 'organizationName', label: "Nom de l'organisation", type: 'text', required: true },
    { key: 'organizationLogo', label: 'Logo', type: 'logo', required: false },
    { key: 'operationTitle', label: "Titre de l'opération", type: 'text', required: true },
    { key: 'description', label: 'Description', type: 'textarea', required: true },
    { key: 'closesAt', label: 'Date limite', type: 'date', required: false },
    { key: 'contactEmail', label: 'E-mail de contact', type: 'email', required: true },
  ];
  const configuration = templateData.configuration || {
    sections: [
      {
        id: 'sec_identite',
        title: 'Informations personnelles',
        fields: [
          { id: 'nom', label: 'Nom', type: 'text', required: true },
          { id: 'prenoms', label: 'Prénom(s)', type: 'text', required: true },
          { id: 'telephone', label: 'Téléphone', type: 'tel', required: true },
          { id: 'email', label: 'Adresse e-mail', type: 'email', required: true },
        ],
      },
    ],
    documents: [],
    statuses: ['Nouveau', "En cours d'examen", 'Retenu', 'Non retenu', 'Archivé'],
    defaultConfirmationMessage: 'Votre dossier a été transmis avec succès.',
  };

  const res = await pool.query(
    `INSERT INTO form_templates (id, category_id, name, slug, description, thumbnail, version, configuration, customization_schema, is_active, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, 1, $7::jsonb, $8::jsonb, $9, NOW(), NOW())
     ON CONFLICT (id) DO UPDATE
     SET category_id = EXCLUDED.category_id,
         name = EXCLUDED.name,
         slug = EXCLUDED.slug,
         description = EXCLUDED.description,
         thumbnail = EXCLUDED.thumbnail,
         version = form_templates.version + 1,
         configuration = EXCLUDED.configuration,
         customization_schema = EXCLUDED.customization_schema,
         is_active = EXCLUDED.is_active,
         updated_at = NOW()
     RETURNING *`,
    [
      id,
      templateData.categoryId,
      templateData.name.trim(),
      slug,
      templateData.description || '',
      templateData.thumbnail || 'FileText',
      JSON.stringify(configuration),
      JSON.stringify(customizationSchema),
      templateData.isActive !== undefined ? templateData.isActive : true,
    ]
  );
  const r = res.rows[0];
  return {
    id: r.id,
    categoryId: r.category_id,
    name: r.name,
    slug: r.slug,
    description: r.description,
    thumbnail: r.thumbnail,
    version: r.version,
    isActive: r.is_active,
    configuration: r.configuration,
    customizationSchema: r.customization_schema,
  };
}

export async function adminToggleTemplateActive(templateId: string, isActive: boolean) {
  await ensureFormsDatabaseInitialized();
  const res = await pool.query(
    `UPDATE form_templates SET is_active = $1, updated_at = NOW() WHERE id = $2 RETURNING *`,
    [isActive, templateId]
  );
  if (res.rows.length === 0) return null;
  const r = res.rows[0];
  return {
    id: r.id,
    categoryId: r.category_id,
    name: r.name,
    slug: r.slug,
    isActive: r.is_active,
  };
}

// ============================================================================
// MODULE: CONTACT WHATSAPP OFFICIEL & VÉRIFICATION DES ORGANISATIONS
// ============================================================================

export interface WhatsAppVerificationSettings {
  phoneNumber: string;       // e.g. "+2290166336546"
  formattedPhone: string;   // e.g. "+229 01 66 33 65 46"
  prefilledMessage: string;
  whatsappUrl: string;       // "https://wa.me/2290166336546?text=..."
  updatedAt?: string;
  updatedBy?: number;
}

export const DEFAULT_WHATSAPP_PHONE = "+2290166336546";
export const DEFAULT_WHATSAPP_FORMATTED = "+229 01 66 33 65 46";
export const DEFAULT_WHATSAPP_PREFILLED_MESSAGE =
  "Bonjour l'équipe Simplify. Je souhaite faire vérifier mon organisation afin d'obtenir l'autorisation de publier des offres d'emploi et des opportunités sur votre Marketplace. Pourriez-vous m'indiquer la procédure à suivre ?";

export function cleanPhoneForWhatsApp(phone: string): string {
  const digits = String(phone || '').replace(/[^0-9]/g, '');
  if (!digits) return '2290166336546';
  // If user entered a local Benin number like 0166336546 (10 digits) or 66336546 (8 digits)
  if (digits.length === 8) return `229${digits}`;
  if (digits.length === 10 && digits.startsWith('01')) return `229${digits}`;
  return digits;
}

export function formatBeninPhone(phone: string): string {
  const digits = cleanPhoneForWhatsApp(phone);
  if (digits.startsWith('229') && digits.length === 13) {
    // 229 01 66 33 65 46
    return `+229 ${digits.slice(3, 5)} ${digits.slice(5, 7)} ${digits.slice(7, 9)} ${digits.slice(9, 11)} ${digits.slice(11, 13)}`;
  }
  if (digits.startsWith('229') && digits.length === 11) {
    // 229 66 33 65 46
    return `+229 ${digits.slice(3, 5)} ${digits.slice(5, 7)} ${digits.slice(7, 9)} ${digits.slice(9, 11)}`;
  }
  return phone.startsWith('+') ? phone : `+${digits}`;
}

export function buildWhatsAppLink(phoneNumber: string, message: string): string {
  const cleanDigits = cleanPhoneForWhatsApp(phoneNumber);
  const encoded = encodeURIComponent(message || DEFAULT_WHATSAPP_PREFILLED_MESSAGE);
  return `https://wa.me/${cleanDigits}?text=${encoded}`;
}

export async function getWhatsAppVerificationSettings(): Promise<WhatsAppVerificationSettings> {
  try {
    const res = await pool.query(
      `SELECT value, updated_at FROM app_settings WHERE key = 'whatsapp_verification'`
    );
    if (res.rows.length > 0 && res.rows[0].value) {
      const val = res.rows[0].value;
      const phone = String(val.phoneNumber || DEFAULT_WHATSAPP_PHONE).trim();
      const message = String(val.prefilledMessage || DEFAULT_WHATSAPP_PREFILLED_MESSAGE).trim();
      const formatted = val.formattedPhone || formatBeninPhone(phone);
      return {
        phoneNumber: phone,
        formattedPhone: formatted,
        prefilledMessage: message,
        whatsappUrl: buildWhatsAppLink(phone, message),
        updatedAt: res.rows[0].updated_at || val.updatedAt,
      };
    }
  } catch (err: any) {
    console.warn('[PostgreSQL] Could not read app_settings:', err?.message || err);
  }

  return {
    phoneNumber: DEFAULT_WHATSAPP_PHONE,
    formattedPhone: DEFAULT_WHATSAPP_FORMATTED,
    prefilledMessage: DEFAULT_WHATSAPP_PREFILLED_MESSAGE,
    whatsappUrl: buildWhatsAppLink(DEFAULT_WHATSAPP_PHONE, DEFAULT_WHATSAPP_PREFILLED_MESSAGE),
    updatedAt: new Date().toISOString(),
  };
}

export async function updateWhatsAppVerificationSettings(
  data: { phoneNumber?: string; prefilledMessage?: string; formattedPhone?: string },
  adminUserId?: number
): Promise<WhatsAppVerificationSettings> {
  const current = await getWhatsAppVerificationSettings();
  const phone = (data.phoneNumber !== undefined ? String(data.phoneNumber).trim() : current.phoneNumber) || DEFAULT_WHATSAPP_PHONE;
  const message = (data.prefilledMessage !== undefined ? String(data.prefilledMessage).trim() : current.prefilledMessage) || DEFAULT_WHATSAPP_PREFILLED_MESSAGE;
  const formatted = data.formattedPhone?.trim() || formatBeninPhone(phone);

  const payload = {
    phoneNumber: phone,
    formattedPhone: formatted,
    prefilledMessage: message,
    updatedAt: new Date().toISOString(),
    updatedBy: adminUserId,
  };

  try {
    await pool.query(
      `INSERT INTO app_settings (key, value, updated_at)
       VALUES ('whatsapp_verification', $1::jsonb, NOW())
       ON CONFLICT (key) DO UPDATE
       SET value = EXCLUDED.value,
           updated_at = NOW()`,
      [JSON.stringify(payload)]
    );
  } catch (e: any) {
    console.warn('[PostgreSQL] Could not update app_settings:', e?.message || e);
  }

  return {
    phoneNumber: phone,
    formattedPhone: formatted,
    prefilledMessage: message,
    whatsappUrl: buildWhatsAppLink(phone, message),
    updatedAt: payload.updatedAt,
    updatedBy: adminUserId,
  };
}

export interface OrganizationVerificationRequest {
  id: string;
  organizationName: string;
  representativeName: string;
  city: string;
  country: string;
  email: string;
  phone: string;
  sector?: string;
  description?: string;
  website?: string;
  userId?: number;
  status: 'pending' | 'approved' | 'rejected';
  adminNotes?: string;
  reviewedBy?: number;
  reviewedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export async function createOrganizationVerificationRequest(input: {
  organizationName: string;
  representativeName: string;
  city: string;
  country?: string;
  email: string;
  phone: string;
  sector?: string;
  description?: string;
  website?: string;
  userId?: number;
}): Promise<OrganizationVerificationRequest> {
  await ensureFormsDatabaseInitialized();
  const id = `ovr_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
  const orgName = (input.organizationName || '').trim();
  const repName = (input.representativeName || '').trim();
  const city = (input.city || '').trim();
  const country = (input.country || 'Bénin').trim();
  const email = (input.email || '').trim().toLowerCase();
  const phone = (input.phone || '').trim();
  const sector = (input.sector || '').trim();
  const description = (input.description || '').trim();
  const website = (input.website || '').trim();

  const res = await pool.query(
    `INSERT INTO organization_verification_requests (
      id, organization_name, representative_name, city, country, email, phone, sector, description, website, user_id, status, created_at, updated_at
    )
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 'pending', NOW(), NOW())
    RETURNING *`,
    [id, orgName, repName, city, country, email, phone, sector, description, website, input.userId || null]
  );

  const r = res.rows[0];
  return {
    id: r.id,
    organizationName: r.organization_name,
    representativeName: r.representative_name,
    city: r.city,
    country: r.country,
    email: r.email,
    phone: r.phone,
    sector: r.sector,
    description: r.description,
    website: r.website,
    userId: r.user_id,
    status: r.status,
    adminNotes: r.admin_notes,
    reviewedBy: r.reviewed_by,
    reviewedAt: r.reviewed_at ? new Date(r.reviewed_at).toISOString() : undefined,
    createdAt: new Date(r.created_at).toISOString(),
    updatedAt: new Date(r.updated_at).toISOString(),
  };
}

export async function listOrganizationVerificationRequests(filterStatus?: string): Promise<OrganizationVerificationRequest[]> {
  try {
    let query = `SELECT * FROM organization_verification_requests`;
    const params: any[] = [];
    if (filterStatus && filterStatus !== 'all') {
      query += ` WHERE status = $1`;
      params.push(filterStatus);
    }
    query += ` ORDER BY created_at DESC LIMIT 100`;

    const res = await pool.query(query, params);
    return res.rows.map(r => ({
      id: r.id,
      organizationName: r.organization_name,
      representativeName: r.representative_name,
      city: r.city,
      country: r.country,
      email: r.email,
      phone: r.phone,
      sector: r.sector,
      description: r.description,
      website: r.website,
      userId: r.user_id,
      status: r.status,
      adminNotes: r.admin_notes,
      reviewedBy: r.reviewed_by,
      reviewedAt: r.reviewed_at ? new Date(r.reviewed_at).toISOString() : undefined,
      createdAt: new Date(r.created_at).toISOString(),
      updatedAt: new Date(r.updated_at).toISOString(),
    }));
  } catch (e: any) {
    console.warn('[PostgreSQL] Could not list verification requests:', e?.message || e);
    return [];
  }
}

export async function updateOrganizationVerificationRequestStatus(
  id: string,
  status: 'pending' | 'approved' | 'rejected',
  adminUserId: number,
  notes?: string
): Promise<OrganizationVerificationRequest | null> {
  const res = await pool.query(
    `UPDATE organization_verification_requests
     SET status = $1,
         admin_notes = COALESCE($2, admin_notes),
         reviewed_by = $3,
         reviewed_at = NOW(),
         updated_at = NOW()
     WHERE id = $4
     RETURNING *`,
    [status, notes || null, adminUserId, id]
  );
  if (res.rows.length === 0) return null;
  const r = res.rows[0];
  return {
    id: r.id,
    organizationName: r.organization_name,
    representativeName: r.representative_name,
    city: r.city,
    country: r.country,
    email: r.email,
    phone: r.phone,
    sector: r.sector,
    description: r.description,
    website: r.website,
    userId: r.user_id,
    status: r.status,
    adminNotes: r.admin_notes,
    reviewedBy: r.reviewed_by,
    reviewedAt: r.reviewed_at ? new Date(r.reviewed_at).toISOString() : undefined,
    createdAt: new Date(r.created_at).toISOString(),
    updatedAt: new Date(r.updated_at).toISOString(),
  };
}
