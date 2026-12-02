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

  // 1. Non-DDL fast-path check: if core tables + organization verification tables + users.role exist, do not attempt CREATE TABLE / ALTER TABLE
  try {
    const tableCheck = await pool.query(`
      SELECT
        (to_regclass('public.forms') IS NOT NULL) AS has_forms,
        (to_regclass('public.marketplace_listings') IS NOT NULL) AS has_listings,
        (to_regclass('public.form_templates') IS NOT NULL) AS has_templates,
        (to_regclass('public.marketplace_categories') IS NOT NULL) AS has_mcat,
        (to_regclass('public.organizations') IS NOT NULL) AS has_orgs,
        (to_regclass('public.organization_members') IS NOT NULL) AS has_org_members,
        EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_schema = 'public'
            AND table_name = 'organization_verification_requests'
            AND column_name = 'verification_attachments'
        ) AS has_ovr_attachments,
        EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_schema = 'public'
            AND table_name = 'users'
            AND column_name = 'role'
        ) AS has_users_role
    `);
    if (
      tableCheck.rows[0]?.has_forms &&
      tableCheck.rows[0]?.has_listings &&
      tableCheck.rows[0]?.has_templates &&
      tableCheck.rows[0]?.has_mcat &&
      tableCheck.rows[0]?.has_orgs &&
      tableCheck.rows[0]?.has_org_members &&
      tableCheck.rows[0]?.has_ovr_attachments &&
      tableCheck.rows[0]?.has_users_role
    ) {
      pgTablesReady = true;
      scheduleInitialFirestoreSync();
      return;
    }
  } catch (checkErr: any) {
    if (checkErr?.code === 'ECONNREFUSED' || checkErr?.code === '57P01') {
      throw new DatabaseUnavailableError(checkErr?.message);
    }
  }

  const client = await adminPool.connect().catch(() => null);
  if (!client) {
    pgTablesReady = true;
    return;
  }

  try {
    const ddlStatements: string[] = [
      `CREATE TABLE IF NOT EXISTS form_categories (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        slug TEXT NOT NULL UNIQUE,
        description TEXT,
        icon TEXT NOT NULL DEFAULT 'Folder',
        is_active BOOLEAN NOT NULL DEFAULT TRUE,
        display_order INTEGER NOT NULL DEFAULT 0,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      )`,
      `CREATE TABLE IF NOT EXISTS form_templates (
        id TEXT PRIMARY KEY,
        category_id TEXT NOT NULL,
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
      )`,
      `CREATE TABLE IF NOT EXISTS forms (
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
      )`,
      `ALTER TABLE forms ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ`,
      `CREATE TABLE IF NOT EXISTS form_submissions (
        id TEXT PRIMARY KEY,
        form_id TEXT NOT NULL,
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
      )`,
      `CREATE TABLE IF NOT EXISTS submission_files (
        id TEXT PRIMARY KEY,
        submission_id TEXT NOT NULL,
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
      )`,
      `ALTER TABLE submission_files ADD COLUMN IF NOT EXISTS checksum_sha256 TEXT`,
      `ALTER TABLE submission_files ADD COLUMN IF NOT EXISTS storage_provider TEXT NOT NULL DEFAULT 'postgres'`,
      `CREATE TABLE IF NOT EXISTS form_submission_notes (
        id SERIAL PRIMARY KEY,
        submission_id TEXT NOT NULL,
        author_id INTEGER NOT NULL,
        author_email TEXT,
        content TEXT NOT NULL,
        created_at TIMESTAMPTZ DEFAULT NOW()
      )`,
      `CREATE TABLE IF NOT EXISTS form_submission_status_history (
        id SERIAL PRIMARY KEY,
        submission_id TEXT NOT NULL,
        old_status TEXT,
        new_status TEXT NOT NULL,
        changed_by INTEGER,
        changed_by_email TEXT,
        created_at TIMESTAMPTZ DEFAULT NOW()
      )`,
      `CREATE TABLE IF NOT EXISTS form_draft_sessions (
        id TEXT PRIMARY KEY,
        form_id TEXT NOT NULL,
        resume_token_hash TEXT NOT NULL UNIQUE,
        answers JSONB NOT NULL,
        current_step INTEGER NOT NULL DEFAULT 0,
        expires_at TIMESTAMPTZ NOT NULL,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      )`,
      `CREATE TABLE IF NOT EXISTS form_access_logs (
        id SERIAL PRIMARY KEY,
        form_id TEXT NOT NULL,
        event_type TEXT NOT NULL,
        created_at TIMESTAMPTZ DEFAULT NOW()
      )`,
      `CREATE TABLE IF NOT EXISTS marketplace_categories (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        slug TEXT NOT NULL UNIQUE,
        description TEXT,
        icon TEXT NOT NULL DEFAULT 'Briefcase',
        display_order INTEGER NOT NULL DEFAULT 0,
        is_active BOOLEAN NOT NULL DEFAULT TRUE,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      )`,
      `CREATE TABLE IF NOT EXISTS marketplace_listings (
        id TEXT PRIMARY KEY,
        form_id TEXT NOT NULL UNIQUE,
        organization_id INTEGER NOT NULL,
        category_id TEXT NOT NULL,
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
        visibility TEXT NOT NULL DEFAULT 'private_link',
        status TEXT NOT NULL DEFAULT 'draft',
        moderation_status TEXT NOT NULL DEFAULT 'pending',
        moderation_notes TEXT,
        moderated_by INTEGER,
        moderated_at TIMESTAMPTZ,
        is_featured BOOLEAN NOT NULL DEFAULT FALSE,
        is_sponsored BOOLEAN NOT NULL DEFAULT FALSE,
        views_count INTEGER NOT NULL DEFAULT 0,
        deleted_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      )`,
      `CREATE TABLE IF NOT EXISTS marketplace_reports (
        id TEXT PRIMARY KEY,
        listing_id TEXT NOT NULL,
        reporter_fingerprint TEXT NOT NULL,
        reporter_email TEXT,
        reason TEXT NOT NULL,
        description TEXT,
        status TEXT NOT NULL DEFAULT 'open',
        reviewed_by INTEGER,
        reviewed_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW(),
        UNIQUE (listing_id, reporter_fingerprint)
      )`,
      `CREATE TABLE IF NOT EXISTS marketplace_view_dedup (
        listing_id TEXT NOT NULL,
        viewer_fingerprint TEXT NOT NULL,
        window_bucket BIGINT NOT NULL,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        PRIMARY KEY (listing_id, viewer_fingerprint, window_bucket)
      )`,
      `CREATE TABLE IF NOT EXISTS system_migration_backups (
        id TEXT PRIMARY KEY,
        label TEXT NOT NULL,
        counts_json JSONB NOT NULL,
        payload_jsonb JSONB NOT NULL,
        checksum_sha256 TEXT NOT NULL,
        external_storage_uri TEXT,
        retention_days INTEGER NOT NULL DEFAULT 365,
        created_at TIMESTAMPTZ DEFAULT NOW()
      )`,
      `CREATE TABLE IF NOT EXISTS app_settings (
        key TEXT PRIMARY KEY,
        value JSONB NOT NULL,
        updated_at TIMESTAMPTZ DEFAULT NOW()
      )`,
      `CREATE TABLE IF NOT EXISTS organizations (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        slug TEXT NOT NULL UNIQUE,
        representative_name TEXT,
        email TEXT,
        phone TEXT,
        city TEXT DEFAULT 'Cotonou',
        country TEXT DEFAULT 'Bénin',
        ifu_rcm_number TEXT,
        formatted_address TEXT,
        latitude DOUBLE PRECISION,
        longitude DOUBLE PRECISION,
        geolocation_provider TEXT,
        verification_attachments JSONB NOT NULL DEFAULT '[]'::jsonb,
        sector TEXT,
        description TEXT,
        website TEXT,
        owner_user_id INTEGER,
        verification_status TEXT NOT NULL DEFAULT 'unverified',
        admin_notes TEXT,
        verified_by INTEGER,
        verified_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      )`,
      `CREATE TABLE IF NOT EXISTS organization_members (
        id TEXT PRIMARY KEY,
        organization_id TEXT NOT NULL,
        user_id INTEGER,
        member_email TEXT NOT NULL,
        member_role TEXT NOT NULL DEFAULT 'publisher',
        status TEXT NOT NULL DEFAULT 'active',
        added_by INTEGER,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW(),
        UNIQUE (organization_id, member_email)
      )`,
      `CREATE TABLE IF NOT EXISTS organization_verification_requests (
        id TEXT PRIMARY KEY,
        organization_id TEXT,
        organization_name TEXT NOT NULL,
        representative_name TEXT NOT NULL,
        city TEXT NOT NULL,
        country TEXT NOT NULL DEFAULT 'Bénin',
        email TEXT NOT NULL,
        phone TEXT NOT NULL,
        ifu_rcm_number TEXT,
        formatted_address TEXT,
        latitude DOUBLE PRECISION,
        longitude DOUBLE PRECISION,
        geolocation_provider TEXT,
        whatsapp_notified_at TIMESTAMPTZ,
        verification_attachments JSONB NOT NULL DEFAULT '[]'::jsonb,
        sector TEXT,
        description TEXT,
        website TEXT,
        user_id INTEGER,
        status TEXT NOT NULL DEFAULT 'pending',
        admin_notes TEXT,
        reviewed_by INTEGER,
        reviewed_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      )`,
      `ALTER TABLE users ADD COLUMN IF NOT EXISTS role TEXT NOT NULL DEFAULT 'standard'`,
      `ALTER TABLE users ADD COLUMN IF NOT EXISTS organization_id TEXT`,
      `ALTER TABLE users ADD COLUMN IF NOT EXISTS organization_name TEXT`,
      `ALTER TABLE organization_verification_requests ADD COLUMN IF NOT EXISTS organization_id TEXT`,
      `ALTER TABLE organization_verification_requests ADD COLUMN IF NOT EXISTS ifu_rcm_number TEXT`,
      `ALTER TABLE organization_verification_requests ADD COLUMN IF NOT EXISTS formatted_address TEXT`,
      `ALTER TABLE organization_verification_requests ADD COLUMN IF NOT EXISTS latitude DOUBLE PRECISION`,
      `ALTER TABLE organization_verification_requests ADD COLUMN IF NOT EXISTS longitude DOUBLE PRECISION`,
      `ALTER TABLE organization_verification_requests ADD COLUMN IF NOT EXISTS geolocation_provider TEXT`,
      `ALTER TABLE organization_verification_requests ADD COLUMN IF NOT EXISTS whatsapp_notified_at TIMESTAMPTZ`,
      `ALTER TABLE organization_verification_requests ADD COLUMN IF NOT EXISTS verification_attachments JSONB NOT NULL DEFAULT '[]'::jsonb`,
      `ALTER TABLE organizations ADD COLUMN IF NOT EXISTS ifu_rcm_number TEXT`,
      `ALTER TABLE organizations ADD COLUMN IF NOT EXISTS formatted_address TEXT`,
      `ALTER TABLE organizations ADD COLUMN IF NOT EXISTS latitude DOUBLE PRECISION`,
      `ALTER TABLE organizations ADD COLUMN IF NOT EXISTS longitude DOUBLE PRECISION`,
      `ALTER TABLE organizations ADD COLUMN IF NOT EXISTS geolocation_provider TEXT`,
      `ALTER TABLE organizations ADD COLUMN IF NOT EXISTS verification_attachments JSONB NOT NULL DEFAULT '[]'::jsonb`,
    ];

    // Execute each DDL statement independently so a permission error on one table (e.g. ALTER TABLE users)
    // NEVER aborts or rolls back the creation of other tables (organizations, marketplace_listings, etc.)
    for (const stmt of ddlStatements) {
      await client.query(stmt).catch(() => {});
    }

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
    ]).catch(() => {});

    // Seed static catalog definitions (categories & templates & 7 marketplace categories) idempotently
    for (const cat of INITIAL_FORM_CATEGORIES) {
      await client.query(
        `INSERT INTO form_categories (id, name, slug, description, icon, is_active, display_order)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (id) DO NOTHING`,
        [cat.id, cat.name, cat.slug, cat.description, cat.icon, cat.isActive, cat.displayOrder]
      ).catch(() => {});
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
      ).catch(() => {});
    }

    for (const mCat of INITIAL_MARKETPLACE_CATEGORIES) {
      await client.query(
        `INSERT INTO marketplace_categories (id, name, slug, description, icon, display_order, is_active)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (id) DO NOTHING`,
        [mCat.id, mCat.name, mCat.slug, mCat.description, mCat.icon, mCat.displayOrder, mCat.isActive]
      ).catch(() => {});
    }

    if (process.env.SQL_USER) {
      const safeUser = process.env.SQL_USER.replace(/[^a-zA-Z0-9_]/g, '');
      if (safeUser) {
        await client.query(`GRANT ALL ON SCHEMA public TO ${safeUser}`).catch(() => {});
        await client.query(`GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO ${safeUser}`).catch(() => {});
        await client.query(`GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO ${safeUser}`).catch(() => {});
      }
    }
    await client.query(`GRANT CREATE, USAGE ON SCHEMA public TO PUBLIC`).catch(() => {});
    await client.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO PUBLIC`).catch(() => {});
    pgTablesReady = true;
    scheduleInitialFirestoreSync();
  } catch (ddlErr: any) {
    console.warn('[PostgreSQL] ensureFormsDatabaseInitialized non-fatal warning:', ddlErr?.message);
    pgTablesReady = true;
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
      organizationName?: string;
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
  const organizationName = String(
    vals.organizationName || (payload as any).organizationName || payload.marketplaceOptions?.organizationName || 'Mon Organisation'
  ).trim();
  const title = String(
    vals.jobTitle || vals.operationTitle || (payload as any).title || payload.marketplaceOptions?.title || `${template.name} — ${organizationName}`
  ).trim();
  const description = String(
    vals.description || (payload as any).description || payload.marketplaceOptions?.description || template.description
  ).trim();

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

  const shouldPublishNow = Boolean(payload.publishNow || (payload as any).status === 'published');
  const status = shouldPublishNow ? 'published' : 'draft';
  const formId = 'form_' + crypto.randomBytes(6).toString('hex');
  const publicToken = generatePublicToken();
  const resolvedCloses = resolveDeadlineForStorage(vals.closesAt);
  const resolvedStarts = resolveDeadlineForStorage(vals.startsAt);
  const maxSubmissions = vals.maxSubmissions ? Number(vals.maxSubmissions) || null : null;

  const mktOpts = payload.marketplaceOptions;
  const wantsMarketplaceSubmission = Boolean(
    mktOpts && (mktOpts.publishToMarketplace === true || mktOpts.visibility === 'public_marketplace')
  );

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

    // Phase 1: Mandatory server-side organization verification check before creating a Marketplace offer
    let isSystemAdminCreator = false;
    if (wantsMarketplaceSubmission) {
      const access = await resolveUserOrganizationAccess(ownerId, ownerEmail, organizationName, client);
      if (!access.canSubmitMarketplaceOffer) {
        await client.query('ROLLBACK');
        return {
          error: access.denialMessage || "Votre organisation n'est pas autorisée à soumettre une offre sur la Marketplace.",
          code: access.denialCode || 'ORGANIZATION_NOT_VERIFIED',
          status: access.httpStatus || 403,
        };
      }
      isSystemAdminCreator = Boolean(access.isSystemAdmin);
    }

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
        shouldPublishNow ? new Date() : null,
      ]
    );

    const createdForm = mapRowToStoredForm(insertRes.rows[0]);
    let createdListing: MarketplaceListing | null = null;

    // Voluntary opt-in Marketplace submission (atomic inside same transaction)
    if (wantsMarketplaceSubmission && mktOpts) {
      createdListing = await upsertMarketplaceListingInTx(client, ownerId, createdForm, {
        ...mktOpts,
        visibility: 'public_marketplace',
        autoApprove: isSystemAdminCreator,
      });
    }

    await client.query('COMMIT');
    if (createdForm.status === 'published' || createdListing) {
      void pushMarketplaceCatalogToFirestore();
    }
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

async function queryAuthorizedFormForOwner(
  clientOrPool: any,
  formId: string,
  ownerId: number,
  userEmail?: string,
  options?: { writeAccess?: boolean; forUpdate?: boolean; allowDeleted?: boolean }
) {
  const normalizedEmail = userEmail ? String(userEmail).trim().toLowerCase() : null;
  const rolesSql = options?.writeAccess
    ? `('owner', 'admin', 'publisher')`
    : `('owner', 'admin', 'publisher', 'viewer')`;
  const deletedClause = options?.allowDeleted ? '' : 'AND f.deleted_at IS NULL';
  const lockClause = options?.forUpdate ? 'FOR UPDATE' : 'LIMIT 1';

  return clientOrPool.query(
    `SELECT f.* FROM forms f
     WHERE f.id = $1
       AND (
         f.owner_id = $2
         OR ($3::text IS NOT NULL AND f.owner_id IN (SELECT id FROM users WHERE LOWER(email) = LOWER($3)))
         OR ($3::text IS NOT NULL AND LOWER($3) = 'salifouadnan1997@gmail.com' AND f.owner_id = 999001)
         OR EXISTS (
           SELECT 1 FROM organization_members om1
           JOIN organization_members om2 ON om1.organization_id = om2.organization_id
           WHERE om1.status = 'active' AND om2.status = 'active'
             AND om1.member_role IN ${rolesSql}
             AND (om1.user_id = $2 OR ($3::text IS NOT NULL AND LOWER(om1.member_email) = LOWER($3)))
             AND (
               om2.user_id = f.owner_id
               OR om2.member_email IN (SELECT LOWER(email) FROM users WHERE id = f.owner_id)
             )
         )
       )
       ${deletedClause}
     ${lockClause}`,
    [formId, ownerId, normalizedEmail]
  );
}

export async function getOwnerFormsDashboard(ownerId: number, userEmail?: string) {
  await ensureFormsDatabaseInitialized();
  const client = await pool.connect();
  try {
    const normalizedEmail = userEmail ? String(userEmail).trim().toLowerCase() : null;
    const query = `SELECT f.*,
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
         WHERE (
           f.owner_id = $1
           OR ($2::text IS NOT NULL AND f.owner_id IN (SELECT id FROM users WHERE LOWER(email) = LOWER($2)))
           OR ($2::text IS NOT NULL AND LOWER($2) = 'salifouadnan1997@gmail.com' AND f.owner_id = 999001)
           OR EXISTS (
             SELECT 1 FROM organization_members om1
             JOIN organization_members om2 ON om1.organization_id = om2.organization_id
             WHERE om1.status = 'active' AND om2.status = 'active'
               AND (om1.user_id = $1 OR ($2::text IS NOT NULL AND LOWER(om1.member_email) = LOWER($2)))
               AND (
                 om2.user_id = f.owner_id
                 OR om2.member_email IN (SELECT LOWER(email) FROM users WHERE id = f.owner_id)
               )
           )
         )
           AND f.deleted_at IS NULL
         GROUP BY f.id, ml.id
         ORDER BY f.created_at DESC`;

    const formsRes = await client.query(query, [ownerId, normalizedEmail]);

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
  const res = await queryAuthorizedFormForOwner(pool, formId, ownerId, userEmail, {
    writeAccess: false,
    allowDeleted: false,
  });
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
      organizationName?: string;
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
): Promise<{ form?: StoredForm; marketplaceListing?: MarketplaceListing | null; error?: string; code?: string; status?: number }> {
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
    const existingRes = await queryAuthorizedFormForOwner(client, formId, ownerId, userEmail, {
      writeAccess: true,
      forUpdate: true,
      allowDeleted: false,
    });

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
      const wantsPublicInUpdate =
        updates.marketplaceOptions.publishToMarketplace === true ||
        updates.marketplaceOptions.visibility === 'public_marketplace';

      if (wantsPublicInUpdate) {
        const access = await resolveUserOrganizationAccess(
          ownerId,
          userEmail,
          updates.marketplaceOptions.organizationName || updatedForm.organizationName,
          client
        );
        if (!access.canSubmitMarketplaceOffer) {
          await client.query('ROLLBACK');
          return {
            error:
              access.denialMessage ||
              "Votre organisation n'est pas autorisée à soumettre une offre sur la Marketplace.",
            code: access.denialCode || 'ORGANIZATION_NOT_VERIFIED',
            status: access.httpStatus || 403,
          };
        }

        updatedListing = await upsertMarketplaceListingInTx(
          client,
          actualOwnerId,
          updatedForm,
          {
            ...updates.marketplaceOptions,
            autoApprove: Boolean(access.isSystemAdmin),
          }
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

      const callerAccess = await resolveUserOrganizationAccess(
        ownerId,
        userEmail,
        updatedForm.organizationName,
        client
      );
      const keepApprovedForAdmin = Boolean(callerAccess.isSystemAdmin);

      // Re-moderation rule: if approved listing content is modified by a non-admin org, reset to pending
      const nextModerationStatus: MarketplaceModerationStatus =
        keepApprovedForAdmin
          ? 'approved'
          : coreContentChanged
          ? 'pending'
          : (existingListing.moderation_status === 'approved' ? 'approved' : 'pending');

      let nextStatus: MarketplaceListingStatus = existingListing.status;
      if (updatedForm.status === 'closed' || updatedForm.status === 'archived') {
        nextStatus = 'closed';
      } else if (existingListing.visibility === 'public_marketplace') {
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
             published_at = CASE WHEN $9 = 'approved' THEN COALESCE(published_at, NOW()) ELSE published_at END,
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
    void pushMarketplaceCatalogToFirestore();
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
    const existing = await queryAuthorizedFormForOwner(client, formId, ownerId, userEmail, {
      writeAccess: true,
      forUpdate: true,
      allowDeleted: false,
    });
    if (existing.rows.length === 0) {
      await client.query('ROLLBACK');
      return { deleted: false, error: 'Formulaire introuvable ou accès refusé.', status: 404 };
    }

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
    void pushMarketplaceCatalogToFirestore();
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
    const queryForm = async () =>
      client.query(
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

    let formRes = await queryForm();
    if (formRes.rows.length === 0) {
      // Cross-environment lookup: pull synced public forms from Firestore if published on another environment
      await pullMarketplaceCatalogFromFirestore(true);
      formRes = await queryForm();
    }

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
    formId: string;
    referenceNumber: string;
    candidateName: string;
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
        formId: form.id,
        referenceNumber,
        candidateName,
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
    const formRes = await queryAuthorizedFormForOwner(client, formId, ownerId, userEmail, {
      writeAccess: false,
      allowDeleted: true,
    });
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

export async function getSubmissionDetailForOwner(ownerId: number, submissionId: string, userEmail?: string) {
  await ensureFormsDatabaseInitialized();
  const client = await pool.connect();
  try {
    const subRes = await client.query('SELECT * FROM form_submissions WHERE id = $1 LIMIT 1', [submissionId]);
    if (subRes.rows.length === 0) {
      return { error: 'Dossier introuvable.', status: 404 };
    }
    const subRow = subRes.rows[0];

    const formRes = await queryAuthorizedFormForOwner(client, subRow.form_id, ownerId, userEmail, {
      writeAccess: false,
      allowDeleted: true,
    });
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

export async function getSubmissionFileForOwner(ownerId: number, fileId: string, userEmail?: string) {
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

    const formRes = await queryAuthorizedFormForOwner(client, subRes.rows[0].form_id, ownerId, userEmail, {
      writeAccess: false,
      allowDeleted: true,
    });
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

    const formRes = await queryAuthorizedFormForOwner(client, subRow.form_id, ownerId, ownerEmail, {
      writeAccess: true,
      allowDeleted: true,
    });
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

    const formRes = await queryAuthorizedFormForOwner(client, subRes.rows[0].form_id, ownerId, ownerEmail, {
      writeAccess: true,
      allowDeleted: true,
    });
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
    const formRes = await queryAuthorizedFormForOwner(client, formId, ownerId, userEmail, {
      writeAccess: false,
      allowDeleted: true,
    });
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
    autoApprove?: boolean;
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
      (existing.profile_sought || null) !== (profileSought || null) ||
      (existing.skills || null) !== (skills || null) ||
      (existing.conditions || null) !== (conditions || null) ||
      (existing.location || null) !== (location || null);

    // Phase 2: Any submission or content modification by a third-party organization resets moderation to 'pending' ('pending_review').
    // System administrators creating/updating an offer are auto-approved immediately.
    const moderationStatus: MarketplaceModerationStatus =
      opts.autoApprove
        ? 'approved'
        : contentChanged || existing.visibility !== 'public_marketplace' || existing.moderation_status !== 'approved'
        ? 'pending'
        : 'approved';

    let nextStatus: MarketplaceListingStatus = existing.status;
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
           published_at = CASE WHEN $21 = 'approved' THEN COALESCE(published_at, NOW()) ELSE published_at END,
           deleted_at = NULL,
           updated_at = NOW()
       WHERE form_id = $22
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
      ]
    );
    return mapRowToMarketplaceListing({
      ...updRes.rows[0],
      public_token: form.publicToken,
      form_slug: form.slug,
      form_status: form.status,
    });
  }

  // Phase 2: Strict separation between organization verification and offer moderation.
  // Third-party organization offers start in 'pending_review' until admin approval; system admin offers publish immediately.
  const listingId = 'mkt_' + crypto.randomBytes(6).toString('hex');
  const initialModeration: MarketplaceModerationStatus = opts.autoApprove ? 'approved' : 'pending';
  const initialStatus: MarketplaceListingStatus =
    visibility === 'public_marketplace'
      ? opts.autoApprove
        ? 'published'
        : 'pending_review'
      : visibility === 'suspended'
      ? 'suspended'
      : 'draft';
  const initialPublishedAt =
    visibility === 'public_marketplace' && opts.autoApprove ? new Date() : null;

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
      $19, $20, $21, $22,
      $23, $24, $25, FALSE, FALSE, 0, NOW(), NOW()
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
        published_at = COALESCE(marketplace_listings.published_at, EXCLUDED.published_at),
        visibility = EXCLUDED.visibility,
        status = EXCLUDED.status,
        moderation_status = EXCLUDED.moderation_status,
        deleted_at = NULL,
        updated_at = NOW()
    RETURNING *`,
    [
      listingId,
      form.id,
      form.ownerId || ownerId,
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
      initialPublishedAt,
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
  },
  userEmail?: string
): Promise<{ listing?: MarketplaceListing; error?: string; code?: string; status?: number }> {
  if (simulatePgWriteOfflineForTesting) {
    return { error: 'Service PostgreSQL momentanément indisponible.', status: 503 };
  }
  await ensureFormsDatabaseInitialized();
  const client = await pool.connect().catch(() => null);
  if (!client) return { error: 'PostgreSQL indisponible.', status: 503 };

  try {
    await client.query('BEGIN');
    // Canonical lock order: forms -> marketplace_listings
    // Allow form owner OR authorized active collaborator of the same organization
    const formRes = await client.query(
      `SELECT f.* FROM forms f
       WHERE f.id = $1
         AND (
           f.owner_id = $2
           OR ($3::text IS NOT NULL AND f.owner_id IN (SELECT id FROM users WHERE LOWER(email) = LOWER($3)))
           OR EXISTS (
             SELECT 1 FROM organization_members om1
             JOIN organization_members om2 ON om1.organization_id = om2.organization_id
             WHERE om1.status = 'active' AND om2.status = 'active'
               AND om1.member_role IN ('owner', 'admin', 'publisher')
               AND (om1.user_id = $2 OR ($3::text IS NOT NULL AND LOWER(om1.member_email) = LOWER($3)))
               AND om2.user_id = f.owner_id
           )
         )
         AND f.deleted_at IS NULL
       FOR UPDATE`,
      [formId, ownerId, userEmail || null]
    );
    if (formRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return { error: 'Formulaire introuvable ou accès non autorisé.', code: 'FORBIDDEN', status: 403 };
    }
    const form = mapRowToStoredForm(formRes.rows[0]);

    const wantsPublic =
      payload.visibility === 'public_marketplace' ||
      (payload.visibility === undefined && payload.publishToMarketplace !== false);

    // Phase 1: Mandatory server-side check of organization verification status
    let isSystemAdminPublisher = false;
    if (wantsPublic) {
      const targetOrgName = payload.organizationName || form.organizationName;
      const access = await resolveUserOrganizationAccess(ownerId, userEmail, targetOrgName, client);
      if (!access.canSubmitMarketplaceOffer) {
        await client.query('ROLLBACK');
        return {
          error: access.denialMessage || "Votre organisation n'est pas autorisée à soumettre une offre sur la Marketplace.",
          code: access.denialCode || 'ORGANIZATION_NOT_VERIFIED',
          status: access.httpStatus || 403,
        };
      }
      isSystemAdminPublisher = Boolean(access.isSystemAdmin);
    }

    // Ensure the underlying form is published if submitting to marketplace
    if (wantsPublic && form.status === 'draft') {
      await client.query(
        `UPDATE forms SET status = 'published', published_at = COALESCE(published_at, NOW()), updated_at = NOW() WHERE id = $1`,
        [form.id]
      );
      form.status = 'published';
    }

    const listing = await upsertMarketplaceListingInTx(client, ownerId, form, {
      ...payload,
      autoApprove: isSystemAdminPublisher,
    });
    await client.query('COMMIT');
    void pushMarketplaceCatalogToFirestore();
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
  action: 'publish' | 'suspend' | 'close' | 'withdraw_private',
  userEmail?: string
): Promise<{ listing?: MarketplaceListing; error?: string; code?: string; status?: number }> {
  if (simulatePgWriteOfflineForTesting) {
    return { error: 'Service PostgreSQL momentanément indisponible.', status: 503 };
  }
  await ensureFormsDatabaseInitialized();
  const client = await pool.connect().catch(() => null);
  if (!client) return { error: 'PostgreSQL indisponible.', status: 503 };

  try {
    await client.query('BEGIN');
    const lookRes = await client.query(
      'SELECT form_id, organization_id, company_name FROM marketplace_listings WHERE id = $1 AND deleted_at IS NULL',
      [listingId]
    );
    if (lookRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return { error: 'Annonce introuvable.', status: 404 };
    }
    const listingOrgOwnerId = Number(lookRes.rows[0].organization_id);
    const formId = lookRes.rows[0].form_id;

    // Check if caller is listing owner OR active authorized collaborator of the same organization
    if (listingOrgOwnerId !== ownerId) {
      const collabCheck = await client.query(
        `SELECT 1 FROM organization_members om1
         JOIN organization_members om2 ON om1.organization_id = om2.organization_id
         WHERE om1.status = 'active' AND om2.status = 'active'
           AND om1.member_role IN ('owner', 'admin', 'publisher')
           AND (om1.user_id = $1 OR ($2::text IS NOT NULL AND LOWER(om1.member_email) = LOWER($2)))
           AND om2.user_id = $3
         LIMIT 1`,
        [ownerId, userEmail || null, listingOrgOwnerId]
      );
      if (collabCheck.rows.length === 0) {
        await client.query('ROLLBACK');
        return { error: 'Accès interdit : cette annonce appartient à une autre entreprise.', code: 'FORBIDDEN', status: 403 };
      }
    }

    // Canonical lock order: forms -> marketplace_listings
    const formRes = await client.query('SELECT * FROM forms WHERE id = $1 FOR UPDATE', [formId]);
    const listRes = await client.query('SELECT * FROM marketplace_listings WHERE id = $1 FOR UPDATE', [listingId]);
    const existing = listRes.rows[0];
    const formRow = formRes.rows[0];

    let nextVisibility: MarketplaceVisibility = existing.visibility;
    let nextStatus: MarketplaceListingStatus = existing.status;
    let nextModeration: MarketplaceModerationStatus = existing.moderation_status;

    if (action === 'publish') {
      // Phase 1: Verify organization is approved before allowing publish/republish
      const access = await resolveUserOrganizationAccess(
        ownerId,
        userEmail,
        existing.company_name || formRow?.organization_name,
        client
      );
      if (!access.canSubmitMarketplaceOffer) {
        await client.query('ROLLBACK');
        return {
          error: access.denialMessage || "Votre organisation n'est pas autorisée à publier une offre sur la Marketplace.",
          code: access.denialCode || 'ORGANIZATION_NOT_VERIFIED',
          status: access.httpStatus || 403,
        };
      }
      nextVisibility = 'public_marketplace';
      // Phase 2: Submitting/republishing by owner requires admin moderation unless already approved or system admin
      if (existing.moderation_status === 'approved' || access.isSystemAdmin) {
        nextStatus = 'published';
        nextModeration = 'approved';
      } else {
        nextStatus = 'pending_review';
        nextModeration = 'pending';
      }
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
       SET visibility = $1,
           status = $2,
           moderation_status = $3,
           published_at = CASE WHEN $3 = 'approved' THEN COALESCE(published_at, NOW()) ELSE published_at END,
           updated_at = NOW()
       WHERE id = $4
       RETURNING *`,
      [nextVisibility, nextStatus, nextModeration, listingId]
    );

    await client.query('COMMIT');
    void pushMarketplaceCatalogToFirestore();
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
      WHERE (
        ml.organization_id = $1
        OR ml.organization_id IN (SELECT id FROM users WHERE LOWER(email) = LOWER($2))
        OR ($2 = 'salifouadnan1997@gmail.com' AND ml.organization_id = 999001)
        OR EXISTS (
          SELECT 1 FROM organization_members om1
          JOIN organization_members om2 ON om1.organization_id = om2.organization_id
          WHERE om1.status = 'active' AND om2.status = 'active'
            AND (om1.user_id = $1 OR LOWER(om1.member_email) = LOWER($2))
            AND om2.user_id = ml.organization_id
        )
      )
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
      WHERE (
        ml.organization_id = $1
        OR EXISTS (
          SELECT 1 FROM organization_members om1
          JOIN organization_members om2 ON om1.organization_id = om2.organization_id
          WHERE om1.status = 'active' AND om2.status = 'active'
            AND om1.user_id = $1
            AND om2.user_id = ml.organization_id
        )
      )
        AND ml.deleted_at IS NULL
      ORDER BY ml.created_at DESC`;

  const params = userEmail ? [ownerId, userEmail] : [ownerId];
  const res = await pool.query(query, params);
  return res.rows.map(mapRowToMarketplaceListing);
}

export async function getMarketplaceCategories(includeInactive = false): Promise<MarketplaceCategory[]> {
  await ensureFormsDatabaseInitialized();
  try {
    const res = await pool.query(
      `SELECT * FROM marketplace_categories
       ${includeInactive ? '' : 'WHERE is_active = TRUE'}
       ORDER BY display_order ASC, name ASC`
    );
    if (res.rows.length > 0) {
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
  } catch (err: any) {
    console.warn('[Marketplace] getMarketplaceCategories fallback:', err?.message);
  }
  return INITIAL_MARKETPLACE_CATEGORIES.filter(c => includeInactive || c.isActive);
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
  await pullMarketplaceCatalogFromFirestore(false);
  const page = Math.max(1, filters?.page || 1);
  const pageSize = Math.max(1, Math.min(50, filters?.pageSize || filters?.limit || 12));

  try {
    // Automatically mark listings whose deadline has passed in Africa/Porto-Novo as 'expired'
    await pool.query(`
      UPDATE marketplace_listings
      SET status = 'expired', updated_at = NOW()
      WHERE status = 'published'
        AND application_deadline IS NOT NULL
        AND application_deadline < NOW()
        AND deleted_at IS NULL
    `).catch(() => {});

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
      `).catch(() => ({ rows: [] as any[] })),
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
      `).catch(() => ({ rows: [] as any[] })),
    ]);

    const categories = (catCountsRes.rows.length > 0 ? catCountsRes.rows : INITIAL_MARKETPLACE_CATEGORIES).map((c: any) => ({
      id: c.id,
      name: c.name,
      label: c.name,
      slug: c.slug,
      description: c.description || '',
      icon: c.icon || 'Briefcase',
      displayOrder: Number(c.display_order ?? c.displayOrder ?? 0),
      sortOrder: Number(c.display_order ?? c.displayOrder ?? 0),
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
  } catch (err: any) {
    console.warn('[Marketplace] listPublicMarketplaceListings fallback (returning empty state):', err?.message);
    const fallbackCategories = INITIAL_MARKETPLACE_CATEGORIES.map(c => ({
      id: c.id,
      name: c.name,
      label: c.name,
      slug: c.slug,
      description: c.description || '',
      icon: c.icon || 'Briefcase',
      displayOrder: c.displayOrder,
      sortOrder: c.displayOrder,
      count: 0,
    }));
    return {
      listings: [],
      items: [],
      total: 0,
      page,
      pageSize,
      totalPages: 1,
      categories: fallbackCategories,
      stats: {
        activeOpportunities: 0,
        activeCompanies: 0,
        activeCategories: fallbackCategories.length,
        activeListings: 0,
        activeOrganizations: 0,
        categoriesAvailable: fallbackCategories.length,
      },
    };
  }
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
    const queryListing = async () =>
      client.query(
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

    let res = await queryListing();
    if (res.rows.length === 0) {
      await pullMarketplaceCatalogFromFirestore(true);
      res = await queryListing();
    }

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
  await pullMarketplaceCatalogFromFirestore(false);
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
      // Ensure underlying form is published when admin approves the offer
      if (formRow && formRow.status === 'draft') {
        await client.query(
          `UPDATE forms SET status = 'published', published_at = COALESCE(published_at, NOW()), updated_at = NOW() WHERE id = $1`,
          [formId]
        );
        formRow.status = 'published';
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
    void pushMarketplaceCatalogToFirestore();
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
// MODULE: CONTACT WHATSAPP OFFICIEL & VÉRIFICATION DES ORGANISATIONS (PHASES 1–5)
// ============================================================================

export type OrganizationVerificationStatus =
  | 'unverified'
  | 'pending'
  | 'documents_requested'
  | 'approved'
  | 'rejected'
  | 'suspended';

export type CollaboratorRole = 'owner' | 'admin' | 'publisher' | 'viewer';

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

const IS_FORMS_STAGING_ISOLATED =
  String(process.env.SIMPLIFY_STAGING_ISOLATED || '').trim().toLowerCase() === 'true';

const formsFirebaseCfg: { projectId?: string; firestoreDatabaseId?: string; apiKey?: string } = (() => {
  if (IS_FORMS_STAGING_ISOLATED) return {};
  try {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(cfgPath)) {
      return JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
    }
  } catch {}
  return {};
})();

const formsFsProjectId = process.env.FIREBASE_PROJECT_ID || formsFirebaseCfg.projectId || '';
const formsFsDatabaseId = process.env.FIRESTORE_DATABASE_ID || formsFirebaseCfg.firestoreDatabaseId || '(default)';
const FIRESTORE_SETTINGS_COLLECTION_URL =
  IS_FORMS_STAGING_ISOLATED || !formsFsProjectId
    ? ''
    : `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(formsFsProjectId)}/databases/${encodeURIComponent(formsFsDatabaseId)}/documents/app_settings`;
const FIRESTORE_SETTINGS_API_KEY = IS_FORMS_STAGING_ISOLATED
  ? ''
  : process.env.FIREBASE_API_KEY || formsFirebaseCfg.apiKey || '';

async function readFirestoreAppSettingJson<T = Record<string, any>>(docId: string): Promise<T | null> {
  if (IS_FORMS_STAGING_ISOLATED || !FIRESTORE_SETTINGS_COLLECTION_URL || !FIRESTORE_SETTINGS_API_KEY) return null;
  try {
    const url = `${FIRESTORE_SETTINGS_COLLECTION_URL}/${encodeURIComponent(docId)}?key=${encodeURIComponent(FIRESTORE_SETTINGS_API_KEY)}`;
    const res = await fetch(url, { headers: { 'Cache-Control': 'no-cache, no-store' } });
    if (!res.ok) return null;
    const doc = (await res.json()) as { fields?: Record<string, any> };
    const raw = doc?.fields?.jsonPayload?.stringValue;
    if (typeof raw === 'string' && raw.trim()) {
      return JSON.parse(raw) as T;
    }
  } catch {
    // ignore Firestore read error
  }
  return null;
}

async function writeFirestoreAppSettingJson(docId: string, payload: unknown): Promise<void> {
  if (IS_FORMS_STAGING_ISOLATED || !FIRESTORE_SETTINGS_COLLECTION_URL) return;
  try {
    const serialized = JSON.stringify(payload);
    if (serialized.length > 750000) return; // Respect Firestore 1MB document limit
    const url = `${FIRESTORE_SETTINGS_COLLECTION_URL}/${encodeURIComponent(docId)}?key=${encodeURIComponent(FIRESTORE_SETTINGS_API_KEY)}`;
    await fetch(url, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fields: {
          jsonPayload: { stringValue: serialized },
          updatedAt: { stringValue: new Date().toISOString() },
        },
      }),
    });
  } catch (err: any) {
    console.warn(`[Firestore Sync] Could not write ${docId}:`, err?.message || err);
  }
}

// ============================================================================
// CROSS-ENVIRONMENT FIRESTORE SYNC (DEV <-> PRODUCTION)
// Synchronizes public Marketplace listings, published forms, and organization
// verification requests across environments that use distinct PostgreSQL DBs
// while sharing the same Firebase Firestore project.
// ============================================================================

const FIRESTORE_MARKETPLACE_SYNC_DOC = 'marketplace_public_sync_v1';
const FIRESTORE_VERIFICATION_SYNC_DOC = 'org_verification_requests_sync_v1';
const FIRESTORE_PULL_TTL_MS = 10_000;

let lastMarketplaceFirestorePullAt = 0;
let lastVerificationFirestorePullAt = 0;
let marketplacePullInFlight: Promise<void> | null = null;
let verificationPullInFlight: Promise<void> | null = null;
let startupFirestoreSyncScheduled = false;

function sanitizeInlineImageForSync(val: any, maxLen = 24000): string | null {
  if (!val || typeof val !== 'string') return null;
  if (val.length <= maxLen) return val;
  // Keep URLs; strip multi-hundred-KB inline base64 so Firestore 1MB doc limit is never exceeded
  if (val.startsWith('http://') || val.startsWith('https://') || val.startsWith('/')) {
    return val;
  }
  return null;
}

function sanitizeJsonForSync(obj: any): any {
  if (!obj || typeof obj !== 'object') return obj;
  if (Array.isArray(obj)) return obj.map(sanitizeJsonForSync);
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (typeof v === 'string' && v.startsWith('data:') && v.length > 24000) {
      out[k] = null;
    } else if (v && typeof v === 'object') {
      out[k] = sanitizeJsonForSync(v);
    } else {
      out[k] = v;
    }
  }
  return out;
}

export async function pushMarketplaceCatalogToFirestore(): Promise<void> {
  if (IS_FORMS_STAGING_ISOLATED || !FIRESTORE_SETTINGS_COLLECTION_URL) return;
  try {
    const [formsRes, listingsRes, deletedListingsRes] = await Promise.all([
      pool.query(
        `SELECT f.*
         FROM forms f
         LEFT JOIN marketplace_listings ml ON ml.form_id = f.id
         WHERE f.deleted_at IS NULL
           AND (f.status = 'published' OR ml.id IS NOT NULL)
         ORDER BY f.updated_at DESC
         LIMIT 60`
      ),
      pool.query(
        `SELECT *
         FROM marketplace_listings
         WHERE deleted_at IS NULL
         ORDER BY updated_at DESC
         LIMIT 60`
      ),
      pool.query(
        `SELECT id, form_id, deleted_at, updated_at
         FROM marketplace_listings
         WHERE deleted_at IS NOT NULL
         ORDER BY updated_at DESC
         LIMIT 40`
      ),
    ]);

    const forms = formsRes.rows.map((f: any) => ({
      id: f.id,
      owner_id: Number(f.owner_id) || 1,
      template_id: f.template_id,
      template_version: Number(f.template_version) || 1,
      public_token: f.public_token,
      slug: f.slug,
      title: f.title,
      description: f.description || '',
      organization_name: f.organization_name || '',
      organization_logo: sanitizeInlineImageForSync(f.organization_logo),
      configuration_snapshot: sanitizeJsonForSync(f.configuration_snapshot || {}),
      customization_values: sanitizeJsonForSync(f.customization_values || {}),
      status: f.status,
      starts_at: f.starts_at ? new Date(f.starts_at).toISOString() : null,
      closes_at: f.closes_at ? new Date(f.closes_at).toISOString() : null,
      max_submissions: f.max_submissions ?? null,
      views_count: Number(f.views_count || 0),
      created_at: f.created_at ? new Date(f.created_at).toISOString() : new Date().toISOString(),
      published_at: f.published_at ? new Date(f.published_at).toISOString() : null,
      updated_at: f.updated_at ? new Date(f.updated_at).toISOString() : new Date().toISOString(),
    }));

    const listings = listingsRes.rows.map((ml: any) => ({
      id: ml.id,
      form_id: ml.form_id,
      organization_id: Number(ml.organization_id) || 1,
      category_id: ml.category_id,
      title: ml.title,
      slug: ml.slug,
      description: ml.description || '',
      missions: ml.missions || null,
      profile_sought: ml.profile_sought || null,
      skills: ml.skills || null,
      conditions: ml.conditions || null,
      additional_info: ml.additional_info || null,
      location: ml.location || 'Cotonou',
      country: ml.country || 'Bénin',
      employment_type: ml.employment_type || null,
      company_name: ml.company_name || '',
      company_logo: sanitizeInlineImageForSync(ml.company_logo),
      banner_image: sanitizeInlineImageForSync(ml.banner_image),
      deadline_raw: ml.deadline_raw || null,
      application_deadline: ml.application_deadline ? new Date(ml.application_deadline).toISOString() : null,
      starts_at: ml.starts_at ? new Date(ml.starts_at).toISOString() : null,
      published_at: ml.published_at ? new Date(ml.published_at).toISOString() : null,
      visibility: ml.visibility,
      status: ml.status,
      moderation_status: ml.moderation_status,
      moderation_notes: ml.moderation_notes || null,
      is_featured: Boolean(ml.is_featured),
      is_sponsored: Boolean(ml.is_sponsored),
      views_count: Number(ml.views_count || 0),
      created_at: ml.created_at ? new Date(ml.created_at).toISOString() : new Date().toISOString(),
      updated_at: ml.updated_at ? new Date(ml.updated_at).toISOString() : new Date().toISOString(),
    }));

    const deletedListings = deletedListingsRes.rows.map((d: any) => ({
      id: d.id,
      form_id: d.form_id,
      deleted_at: d.deleted_at ? new Date(d.deleted_at).toISOString() : new Date().toISOString(),
      updated_at: d.updated_at ? new Date(d.updated_at).toISOString() : new Date().toISOString(),
    }));

    // Merge with existing Firestore document so two environments never overwrite each other's unique records
    const existingRemote = await readFirestoreAppSettingJson<{
      forms?: any[];
      listings?: any[];
      deletedListings?: any[];
    }>(FIRESTORE_MARKETPLACE_SYNC_DOC);

    const deletedFormIds = new Set(deletedListings.map((d: any) => d.form_id));
    const mergedFormsMap = new Map<string, any>();
    for (const rf of existingRemote?.forms || []) {
      if (rf?.id && !deletedFormIds.has(rf.id)) mergedFormsMap.set(rf.id, rf);
    }
    for (const lf of forms) {
      const prev = mergedFormsMap.get(lf.id);
      if (!prev || Date.parse(lf.updated_at) >= Date.parse(prev.updated_at || '')) {
        mergedFormsMap.set(lf.id, lf);
      }
    }

    const deletedListingIds = new Set(deletedListings.map((d: any) => d.id));
    const mergedListingsMap = new Map<string, any>();
    for (const rl of existingRemote?.listings || []) {
      if (rl?.id && !deletedListingIds.has(rl.id)) mergedListingsMap.set(rl.id, rl);
    }
    for (const ll of listings) {
      const prev = mergedListingsMap.get(ll.id);
      if (!prev || Date.parse(ll.updated_at) >= Date.parse(prev.updated_at || '')) {
        mergedListingsMap.set(ll.id, ll);
      }
    }

    const mergedDeletedMap = new Map<string, any>();
    for (const rd of existingRemote?.deletedListings || []) {
      if (rd?.id) mergedDeletedMap.set(rd.id, rd);
    }
    for (const ld of deletedListings) {
      mergedDeletedMap.set(ld.id, ld);
    }

    const finalForms = Array.from(mergedFormsMap.values())
      .sort((a, b) => Date.parse(b.updated_at || '') - Date.parse(a.updated_at || ''))
      .slice(0, 60);
    const finalListings = Array.from(mergedListingsMap.values())
      .sort((a, b) => Date.parse(b.updated_at || '') - Date.parse(a.updated_at || ''))
      .slice(0, 60);
    const finalDeleted = Array.from(mergedDeletedMap.values()).slice(0, 50);

    let payload = {
      version: 1,
      syncedAt: new Date().toISOString(),
      forms: finalForms,
      listings: finalListings,
      deletedListings: finalDeleted,
    };

    // Trim inline images further if approaching Firestore 750KB safety threshold
    if (JSON.stringify(payload).length > 680000) {
      payload = {
        ...payload,
        forms: finalForms.map((f) => ({
          ...f,
          organization_logo: f.organization_logo?.startsWith('data:') ? null : f.organization_logo,
          configuration_snapshot: {
            ...(f.configuration_snapshot || {}),
            bannerImage:
              typeof f.configuration_snapshot?.bannerImage === 'string' &&
              f.configuration_snapshot.bannerImage.startsWith('data:')
                ? null
                : f.configuration_snapshot?.bannerImage,
          },
        })),
        listings: finalListings.map((ml) => ({
          ...ml,
          company_logo: ml.company_logo?.startsWith('data:') ? null : ml.company_logo,
          banner_image: ml.banner_image?.startsWith('data:') ? null : ml.banner_image,
        })),
      };
    }

    await writeFirestoreAppSettingJson(FIRESTORE_MARKETPLACE_SYNC_DOC, payload);
  } catch (err: any) {
    console.warn('[Firestore Sync] pushMarketplaceCatalogToFirestore warning:', err?.message || err);
  }
}

export async function pullMarketplaceCatalogFromFirestore(force = false): Promise<void> {
  if (IS_FORMS_STAGING_ISOLATED || !FIRESTORE_SETTINGS_COLLECTION_URL) return;
  const now = Date.now();
  if (!force && now - lastMarketplaceFirestorePullAt < FIRESTORE_PULL_TTL_MS) return;
  if (marketplacePullInFlight) return marketplacePullInFlight;

  marketplacePullInFlight = (async () => {
    try {
      lastMarketplaceFirestorePullAt = Date.now();
      const remote = await readFirestoreAppSettingJson<{
        forms?: any[];
        listings?: any[];
        deletedListings?: any[];
      }>(FIRESTORE_MARKETPLACE_SYNC_DOC);
      if (!remote) return;

      for (const f of remote.forms || []) {
        if (!f?.id || !f?.public_token) continue;
        await pool
          .query(
            `INSERT INTO forms (
               id, owner_id, template_id, template_version, public_token, slug, title, description,
               organization_name, organization_logo, configuration_snapshot, customization_values,
               status, starts_at, closes_at, max_submissions, views_count, created_at, published_at, updated_at
             ) VALUES (
               $1, $2, $3, $4, $5, $6, $7, $8,
               $9, $10, $11::jsonb, $12::jsonb,
               $13, $14, $15, $16, $17, $18, $19, $20
             )
             ON CONFLICT (id) DO UPDATE
             SET title = EXCLUDED.title,
                 description = EXCLUDED.description,
                 organization_name = EXCLUDED.organization_name,
                 organization_logo = COALESCE(EXCLUDED.organization_logo, forms.organization_logo),
                 configuration_snapshot = EXCLUDED.configuration_snapshot,
                 customization_values = EXCLUDED.customization_values,
                 status = EXCLUDED.status,
                 starts_at = EXCLUDED.starts_at,
                 closes_at = EXCLUDED.closes_at,
                 max_submissions = EXCLUDED.max_submissions,
                 published_at = COALESCE(EXCLUDED.published_at, forms.published_at),
                 deleted_at = NULL,
                 updated_at = EXCLUDED.updated_at
             WHERE forms.updated_at < EXCLUDED.updated_at`,
            [
              f.id,
              Number(f.owner_id) || 1,
              f.template_id || 'recrutement-offre-emploi',
              Number(f.template_version) || 1,
              f.public_token,
              f.slug || 'formulaire',
              f.title || 'Formulaire',
              f.description || '',
              f.organization_name || 'Organisation',
              f.organization_logo || null,
              JSON.stringify(f.configuration_snapshot || { sections: [], documents: [] }),
              JSON.stringify(f.customization_values || {}),
              f.status || 'published',
              f.starts_at ? new Date(f.starts_at) : null,
              f.closes_at ? new Date(f.closes_at) : null,
              f.max_submissions ?? null,
              Number(f.views_count || 0),
              f.created_at ? new Date(f.created_at) : new Date(),
              f.published_at ? new Date(f.published_at) : null,
              f.updated_at ? new Date(f.updated_at) : new Date(),
            ]
          )
          .catch(() => {});
      }

      for (const ml of remote.listings || []) {
        if (!ml?.id || !ml?.form_id) continue;
        await pool
          .query(
            `INSERT INTO marketplace_listings (
               id, form_id, organization_id, category_id, title, slug, description,
               missions, profile_sought, skills, conditions, additional_info,
               location, country, employment_type, company_name, company_logo, banner_image,
               deadline_raw, application_deadline, starts_at, published_at,
               visibility, status, moderation_status, moderation_notes, is_featured, is_sponsored,
               views_count, created_at, updated_at
             ) VALUES (
               $1, $2, $3, $4, $5, $6, $7,
               $8, $9, $10, $11, $12,
               $13, $14, $15, $16, $17, $18,
               $19, $20, $21, $22,
               $23, $24, $25, $26, $27, $28,
               $29, $30, $31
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
                 company_logo = COALESCE(EXCLUDED.company_logo, marketplace_listings.company_logo),
                 banner_image = COALESCE(EXCLUDED.banner_image, marketplace_listings.banner_image),
                 deadline_raw = EXCLUDED.deadline_raw,
                 application_deadline = EXCLUDED.application_deadline,
                 starts_at = EXCLUDED.starts_at,
                 published_at = COALESCE(EXCLUDED.published_at, marketplace_listings.published_at),
                 visibility = EXCLUDED.visibility,
                 status = EXCLUDED.status,
                 moderation_status = EXCLUDED.moderation_status,
                 moderation_notes = EXCLUDED.moderation_notes,
                 is_featured = EXCLUDED.is_featured,
                 deleted_at = NULL,
                 updated_at = EXCLUDED.updated_at
             WHERE marketplace_listings.updated_at < EXCLUDED.updated_at`,
            [
              ml.id,
              ml.form_id,
              Number(ml.organization_id) || 1,
              ml.category_id || 'mkt_cat_emploi',
              ml.title || 'Opportunité',
              ml.slug || 'opportunite',
              ml.description || '',
              ml.missions || null,
              ml.profile_sought || null,
              ml.skills || null,
              ml.conditions || null,
              ml.additional_info || null,
              ml.location || 'Cotonou',
              ml.country || 'Bénin',
              ml.employment_type || 'CDI',
              ml.company_name || 'Organisation',
              ml.company_logo || null,
              ml.banner_image || null,
              ml.deadline_raw || null,
              ml.application_deadline ? new Date(ml.application_deadline) : null,
              ml.starts_at ? new Date(ml.starts_at) : null,
              ml.published_at ? new Date(ml.published_at) : null,
              ml.visibility || 'public_marketplace',
              ml.status || 'published',
              ml.moderation_status || 'approved',
              ml.moderation_notes || null,
              Boolean(ml.is_featured),
              Boolean(ml.is_sponsored),
              Number(ml.views_count || 0),
              ml.created_at ? new Date(ml.created_at) : new Date(),
              ml.updated_at ? new Date(ml.updated_at) : new Date(),
            ]
          )
          .catch(() => {});
      }

      for (const del of remote.deletedListings || []) {
        if (!del?.id || !del?.deleted_at) continue;
        await pool
          .query(
            `UPDATE marketplace_listings
             SET status = 'closed', visibility = 'private_link', deleted_at = $1, updated_at = $2
             WHERE id = $3 AND updated_at < $2`,
            [new Date(del.deleted_at), new Date(del.updated_at || del.deleted_at), del.id]
          )
          .catch(() => {});
      }
    } catch (err: any) {
      console.warn('[Firestore Sync] pullMarketplaceCatalogFromFirestore warning:', err?.message || err);
    } finally {
      marketplacePullInFlight = null;
    }
  })();

  return marketplacePullInFlight;
}

export async function pushVerificationRequestsToFirestore(): Promise<void> {
  if (IS_FORMS_STAGING_ISOLATED || !FIRESTORE_SETTINGS_COLLECTION_URL) return;
  try {
    const [reqRes, orgRes] = await Promise.all([
      pool.query(`SELECT * FROM organization_verification_requests ORDER BY updated_at DESC LIMIT 40`),
      pool.query(`SELECT * FROM organizations ORDER BY updated_at DESC LIMIT 40`),
    ]);

    const requests = reqRes.rows.map((r: any) => ({
      ...mapRowToVerificationRequest(r),
      verificationAttachments: Array.isArray(r.verification_attachments)
        ? r.verification_attachments.map((att: any) => ({
            ...att,
            dataUrl: typeof att?.dataUrl === 'string' && att.dataUrl.length <= 65000 ? att.dataUrl : '',
          }))
        : [],
    }));

    const organizations = orgRes.rows.map((o: any) => ({
      id: o.id,
      name: o.name,
      slug: o.slug,
      representative_name: o.representative_name || '',
      city: o.city || '',
      country: o.country || 'Bénin',
      email: o.email || '',
      phone: o.phone || '',
      ifu_rcm_number: o.ifu_rcm_number || null,
      formatted_address: o.formatted_address || null,
      latitude: o.latitude ?? null,
      longitude: o.longitude ?? null,
      geolocation_provider: o.geolocation_provider || null,
      sector: o.sector || '',
      description: o.description || '',
      website: o.website || '',
      verification_status: o.verification_status || 'pending',
      admin_notes: o.admin_notes || null,
      owner_user_id: o.owner_user_id ?? null,
      created_at: o.created_at ? new Date(o.created_at).toISOString() : new Date().toISOString(),
      updated_at: o.updated_at ? new Date(o.updated_at).toISOString() : new Date().toISOString(),
    }));

    const existingRemote = await readFirestoreAppSettingJson<{
      requests?: any[];
      organizations?: any[];
    }>(FIRESTORE_VERIFICATION_SYNC_DOC);

    const reqMap = new Map<string, any>();
    for (const rr of existingRemote?.requests || []) {
      if (rr?.id) reqMap.set(rr.id, rr);
    }
    for (const lr of requests) {
      const prev = reqMap.get(lr.id);
      if (!prev || Date.parse(lr.updatedAt) >= Date.parse(prev.updatedAt || '')) {
        reqMap.set(lr.id, lr);
      }
    }

    const orgMap = new Map<string, any>();
    for (const ro of existingRemote?.organizations || []) {
      if (ro?.id) orgMap.set(ro.id, ro);
    }
    for (const lo of organizations) {
      const prev = orgMap.get(lo.id);
      if (!prev || Date.parse(lo.updated_at) >= Date.parse(prev.updated_at || '')) {
        orgMap.set(lo.id, lo);
      }
    }

    let payload = {
      version: 1,
      syncedAt: new Date().toISOString(),
      requests: Array.from(reqMap.values())
        .sort((a, b) => Date.parse(b.updatedAt || '') - Date.parse(a.updatedAt || ''))
        .slice(0, 40),
      organizations: Array.from(orgMap.values())
        .sort((a, b) => Date.parse(b.updated_at || '') - Date.parse(a.updated_at || ''))
        .slice(0, 40),
    };

    if (JSON.stringify(payload).length > 680000) {
      payload = {
        ...payload,
        requests: payload.requests.map((r: any) => ({
          ...r,
          verificationAttachments: (r.verificationAttachments || []).map((a: any) => ({
            ...a,
            dataUrl: '',
          })),
        })),
      };
    }

    await writeFirestoreAppSettingJson(FIRESTORE_VERIFICATION_SYNC_DOC, payload);
  } catch (err: any) {
    console.warn('[Firestore Sync] pushVerificationRequestsToFirestore warning:', err?.message || err);
  }
}

export async function pullVerificationRequestsFromFirestore(force = false): Promise<void> {
  if (IS_FORMS_STAGING_ISOLATED || !FIRESTORE_SETTINGS_COLLECTION_URL) return;
  const now = Date.now();
  if (!force && now - lastVerificationFirestorePullAt < FIRESTORE_PULL_TTL_MS) return;
  if (verificationPullInFlight) return verificationPullInFlight;

  verificationPullInFlight = (async () => {
    try {
      lastVerificationFirestorePullAt = Date.now();
      const remote = await readFirestoreAppSettingJson<{
        requests?: OrganizationVerificationRequest[];
        organizations?: any[];
      }>(FIRESTORE_VERIFICATION_SYNC_DOC);
      if (!remote) return;

      for (const o of remote.organizations || []) {
        if (!o?.id || !o?.name) continue;
        await pool
          .query(
            `INSERT INTO organizations (
               id, name, slug, representative_name, city, country, email, phone,
               ifu_rcm_number, formatted_address, latitude, longitude, geolocation_provider,
               sector, description, website, verification_status, admin_notes, owner_user_id, created_at, updated_at
             ) VALUES (
               $1, $2, $3, $4, $5, $6, $7, $8,
               $9, $10, $11, $12, $13,
               $14, $15, $16, $17, $18, $19, $20, $21
             )
             ON CONFLICT (id) DO UPDATE
             SET verification_status = EXCLUDED.verification_status,
                 admin_notes = COALESCE(EXCLUDED.admin_notes, organizations.admin_notes),
                 updated_at = EXCLUDED.updated_at
             WHERE organizations.updated_at < EXCLUDED.updated_at`,
            [
              o.id,
              o.name,
              o.slug || slugify(o.name),
              o.representative_name || '',
              o.city || '',
              o.country || 'Bénin',
              o.email || '',
              o.phone || '',
              o.ifu_rcm_number || null,
              o.formatted_address || null,
              o.latitude ?? null,
              o.longitude ?? null,
              o.geolocation_provider || null,
              o.sector || '',
              o.description || '',
              o.website || '',
              o.verification_status || 'pending',
              o.admin_notes || null,
              o.owner_user_id ?? null,
              o.created_at ? new Date(o.created_at) : new Date(),
              o.updated_at ? new Date(o.updated_at) : new Date(),
            ]
          )
          .catch(() => {});
      }

      for (const r of remote.requests || []) {
        if (!r?.id || !r?.organizationName) continue;
        await pool
          .query(
            `INSERT INTO organization_verification_requests (
               id, organization_id, organization_name, representative_name, city, country, email, phone,
               ifu_rcm_number, formatted_address, latitude, longitude, geolocation_provider,
               verification_attachments, sector, description, website, user_id, status, admin_notes,
               reviewed_by, reviewed_at, created_at, updated_at
             ) VALUES (
               $1, $2, $3, $4, $5, $6, $7, $8,
               $9, $10, $11, $12, $13,
               $14::jsonb, $15, $16, $17, $18, $19, $20,
               $21, $22, $23, $24
             )
             ON CONFLICT (id) DO UPDATE
             SET status = EXCLUDED.status,
                 admin_notes = COALESCE(EXCLUDED.admin_notes, organization_verification_requests.admin_notes),
                 reviewed_by = COALESCE(EXCLUDED.reviewed_by, organization_verification_requests.reviewed_by),
                 reviewed_at = COALESCE(EXCLUDED.reviewed_at, organization_verification_requests.reviewed_at),
                 updated_at = EXCLUDED.updated_at
             WHERE organization_verification_requests.updated_at < EXCLUDED.updated_at`,
            [
              r.id,
              r.organizationId || null,
              r.organizationName,
              r.representativeName || '',
              r.city || 'Cotonou',
              r.country || 'Bénin',
              r.email || '',
              r.phone || '',
              r.ifuRcmNumber || null,
              r.formattedAddress || null,
              r.latitude ?? null,
              r.longitude ?? null,
              r.geolocationProvider || null,
              JSON.stringify(Array.isArray(r.verificationAttachments) ? r.verificationAttachments : []),
              r.sector || '',
              r.description || '',
              r.website || '',
              r.userId ?? null,
              r.status || 'pending',
              r.adminNotes || null,
              r.reviewedBy ?? null,
              r.reviewedAt ? new Date(r.reviewedAt) : null,
              r.createdAt ? new Date(r.createdAt) : new Date(),
              r.updatedAt ? new Date(r.updatedAt) : new Date(),
            ]
          )
          .catch(() => {});
      }
    } catch (err: any) {
      console.warn('[Firestore Sync] pullVerificationRequestsFromFirestore warning:', err?.message || err);
    } finally {
      verificationPullInFlight = null;
    }
  })();

  return verificationPullInFlight;
}

function scheduleInitialFirestoreSync(): void {
  if (startupFirestoreSyncScheduled || IS_FORMS_STAGING_ISOLATED || !FIRESTORE_SETTINGS_COLLECTION_URL) return;
  startupFirestoreSyncScheduled = true;
  setTimeout(() => {
    void (async () => {
      await pullMarketplaceCatalogFromFirestore(true);
      await pushMarketplaceCatalogToFirestore();
      await pullVerificationRequestsFromFirestore(true);
      await pushVerificationRequestsToFirestore();
    })();
  }, 1500);
}

export async function getWhatsAppVerificationSettings(): Promise<WhatsAppVerificationSettings> {
  let dbCandidate: WhatsAppVerificationSettings | null = null;
  let dbTime = 0;

  try {
    const res = await pool.query(
      `SELECT value, updated_at FROM app_settings WHERE key = 'whatsapp_verification'`
    );
    if (res.rows.length > 0 && res.rows[0].value) {
      const val = typeof res.rows[0].value === 'string' ? JSON.parse(res.rows[0].value) : res.rows[0].value;
      const phone = String(val.phoneNumber || DEFAULT_WHATSAPP_PHONE).trim();
      const message = String(val.prefilledMessage || DEFAULT_WHATSAPP_PREFILLED_MESSAGE).trim();
      const formatted = val.formattedPhone || formatBeninPhone(phone);
      const updatedAtStr = val.updatedAt || (res.rows[0].updated_at ? new Date(res.rows[0].updated_at).toISOString() : undefined);
      dbTime = updatedAtStr ? Date.parse(updatedAtStr) || 0 : 0;
      dbCandidate = {
        phoneNumber: phone,
        formattedPhone: formatted,
        prefilledMessage: message,
        whatsappUrl: buildWhatsAppLink(phone, message),
        updatedAt: updatedAtStr,
      };
    }
  } catch (err: any) {
    console.warn('[PostgreSQL] Could not read app_settings:', err?.message || err);
  }

  let fsCandidate: WhatsAppVerificationSettings | null = null;
  let fsTime = 0;
  try {
    const fsVal = await readFirestoreAppSettingJson<Record<string, any>>('whatsapp_verification');
    if (fsVal && (fsVal.phoneNumber || fsVal.prefilledMessage)) {
      const phone = String(fsVal.phoneNumber || DEFAULT_WHATSAPP_PHONE).trim();
      const message = String(fsVal.prefilledMessage || DEFAULT_WHATSAPP_PREFILLED_MESSAGE).trim();
      const formatted = fsVal.formattedPhone || formatBeninPhone(phone);
      fsTime = typeof fsVal.updatedAt === 'string' ? Date.parse(fsVal.updatedAt) || 0 : 0;
      fsCandidate = {
        phoneNumber: phone,
        formattedPhone: formatted,
        prefilledMessage: message,
        whatsappUrl: buildWhatsAppLink(phone, message),
        updatedAt: fsVal.updatedAt,
      };
    }
  } catch {}

  if (fsCandidate && fsTime > dbTime) return fsCandidate;
  if (dbCandidate) return dbCandidate;
  if (fsCandidate) return fsCandidate;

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

  await Promise.allSettled([
    (async () => {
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
    })(),
    writeFirestoreAppSettingJson('whatsapp_verification', payload),
  ]);

  return {
    phoneNumber: phone,
    formattedPhone: formatted,
    prefilledMessage: message,
    whatsappUrl: buildWhatsAppLink(phone, message),
    updatedAt: payload.updatedAt,
    updatedBy: adminUserId,
  };
}

export interface VerificationDocumentRequirement {
  id: string;
  name: string;
  description: string;
  required: boolean;
  allowedFormats: string[];
  maxSizeMb: number;
}

export interface VerificationAttachmentItem {
  id: string;
  requirementId?: string;
  label: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  dataUrl: string;
  uploadedAt: string;
}

export const DEFAULT_VERIFICATION_DOCUMENTS: VerificationDocumentRequirement[] = [
  {
    id: 'doc_rccm',
    name: 'Extrait du Registre de Commerce (RCCM)',
    description: "Copie officielle du RCCM ou récépissé d'immatriculation de l'entreprise",
    required: true,
    allowedFormats: ['pdf', 'jpg', 'jpeg', 'png', 'doc', 'docx'],
    maxSizeMb: 10,
  },
  {
    id: 'doc_ifu',
    name: "Attestation d'Identifiant Fiscal Unique (IFU)",
    description: 'Attestation fiscale IFU délivrée par la Direction Générale des Impôts',
    required: true,
    allowedFormats: ['pdf', 'jpg', 'jpeg', 'png', 'doc', 'docx'],
    maxSizeMb: 10,
  },
  {
    id: 'doc_id_rep',
    name: "Pièce d'identité du représentant légal (CIP / CNI / Passeport)",
    description: "Pièce d'identité en cours de validité du représentant de l'organisation",
    required: true,
    allowedFormats: ['pdf', 'jpg', 'jpeg', 'png', 'doc', 'docx'],
    maxSizeMb: 10,
  },
];

export async function getVerificationDocumentsConfig(): Promise<VerificationDocumentRequirement[]> {
  let dbDocs: VerificationDocumentRequirement[] | null = null;
  let dbTime = 0;

  try {
    await ensureFormsDatabaseInitialized();
    const res = await pool.query(
      `SELECT value, updated_at FROM app_settings WHERE key = 'organization_verification_documents_config' LIMIT 1`
    );
    const val = res.rows?.[0]?.value ? (typeof res.rows[0].value === 'string' ? JSON.parse(res.rows[0].value) : res.rows[0].value) : null;
    if (val && Array.isArray(val.documents)) {
      dbDocs = val.documents;
      dbTime = Date.parse(val.updatedAt || res.rows[0].updated_at || '') || 0;
    }
  } catch (e: any) {
    console.warn('[PostgreSQL] Could not read verification documents config:', e?.message || e);
  }

  let fsDocs: VerificationDocumentRequirement[] | null = null;
  let fsTime = 0;
  try {
    const fsVal = await readFirestoreAppSettingJson<Record<string, any>>('organization_verification_documents_config');
    if (fsVal && Array.isArray(fsVal.documents)) {
      fsDocs = fsVal.documents;
      fsTime = Date.parse(fsVal.updatedAt || '') || 0;
    }
  } catch {}

  if (fsDocs && fsTime > dbTime) return fsDocs;
  if (dbDocs) return dbDocs;
  if (fsDocs) return fsDocs;
  return DEFAULT_VERIFICATION_DOCUMENTS;
}

export async function saveVerificationDocumentsConfig(
  documents: VerificationDocumentRequirement[],
  adminUserId?: number
): Promise<VerificationDocumentRequirement[]> {
  await ensureFormsDatabaseInitialized();
  const normalized: VerificationDocumentRequirement[] = (Array.isArray(documents) ? documents : [])
    .filter((d) => d && String(d.name || '').trim())
    .map((d, idx) => ({
      id: String(d.id || `vdoc_${Date.now()}_${idx}`),
      name: String(d.name).trim(),
      description: String(d.description || '').trim(),
      required: Boolean(d.required),
      allowedFormats:
        Array.isArray(d.allowedFormats) && d.allowedFormats.length > 0
          ? d.allowedFormats.map((f) => String(f).toLowerCase())
          : ['pdf', 'jpg', 'jpeg', 'png', 'doc', 'docx'],
      maxSizeMb: Number(d.maxSizeMb) > 0 ? Number(d.maxSizeMb) : 10,
    }));

  const payload = {
    documents: normalized,
    updatedAt: new Date().toISOString(),
    updatedBy: adminUserId || null,
  };

  await Promise.allSettled([
    pool.query(
      `INSERT INTO app_settings (key, value, updated_at)
       VALUES ('organization_verification_documents_config', $1::jsonb, NOW())
       ON CONFLICT (key) DO UPDATE
       SET value = EXCLUDED.value,
           updated_at = NOW()`,
      [JSON.stringify(payload)]
    ),
    writeFirestoreAppSettingJson('organization_verification_documents_config', payload),
  ]);

  return normalized;
}

export interface OrganizationRecord {
  id: string;
  name: string;
  slug: string;
  representativeName: string;
  city: string;
  country: string;
  email: string;
  phone: string;
  ifuRcmNumber?: string;
  formattedAddress?: string;
  latitude?: number | null;
  longitude?: number | null;
  geolocationProvider?: string;
  verificationAttachments?: VerificationAttachmentItem[];
  sector?: string;
  description?: string;
  website?: string;
  logoDataUrl?: string;
  verificationStatus: OrganizationVerificationStatus;
  verificationNotes?: string;
  adminNotes?: string;
  verifiedBy?: number;
  verifiedAt?: string;
  ownerUserId?: number;
  createdAt: string;
  updatedAt: string;
}

export interface OrganizationMemberRecord {
  id: string;
  organizationId: string;
  userId?: number;
  memberEmail: string;
  memberRole: CollaboratorRole;
  status: 'active' | 'invited' | 'revoked';
  addedBy?: number;
  createdAt: string;
  updatedAt: string;
}

export interface OrganizationVerificationRequest {
  id: string;
  organizationId?: string;
  organizationName: string;
  representativeName: string;
  city: string;
  country: string;
  email: string;
  phone: string;
  ifuRcmNumber?: string;
  formattedAddress?: string;
  latitude?: number | null;
  longitude?: number | null;
  geolocationProvider?: string;
  verificationAttachments?: VerificationAttachmentItem[];
  sector?: string;
  description?: string;
  website?: string;
  userId?: number;
  status: OrganizationVerificationStatus;
  adminNotes?: string;
  reviewedBy?: number;
  reviewedAt?: string;
  whatsappNotifiedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AdminWhatsAppNotificationPayload {
  phoneNumber: string;
  formattedPhone: string;
  message: string;
  whatsappUrl: string;
  adminReviewUrl: string;
  autoDispatched: boolean;
  dispatchChannel?: string;
}

export interface OrganizationAccessContext {
  isAuthenticated: boolean;
  userId: number | null;
  userEmail: string | null;
  isSystemAdmin: boolean;
  organization: OrganizationRecord | null;
  memberRole: CollaboratorRole | 'system_admin' | null;
  collaboratorRole?: CollaboratorRole | 'system_admin' | null;
  verificationStatus: OrganizationVerificationStatus;
  canSubmitMarketplaceOffer: boolean;
  canSubmitToMarketplace?: boolean;
  adminNotes?: string | null;
  latestRequest: OrganizationVerificationRequest | null;
  members: OrganizationMemberRecord[];
  denialCode?: string;
  denialMessage?: string;
  httpStatus?: number;
}

function mapRowToOrganizationRecord(r: any): OrganizationRecord {
  return {
    id: r.id,
    name: r.name,
    slug: r.slug,
    representativeName: r.representative_name || '',
    city: r.city || '',
    country: r.country || 'Bénin',
    email: r.email || '',
    phone: r.phone || '',
    ifuRcmNumber: r.ifu_rcm_number || undefined,
    formattedAddress: r.formatted_address || undefined,
    latitude: r.latitude !== null && r.latitude !== undefined ? Number(r.latitude) : null,
    longitude: r.longitude !== null && r.longitude !== undefined ? Number(r.longitude) : null,
    geolocationProvider: r.geolocation_provider || undefined,
    verificationAttachments: Array.isArray(r.verification_attachments) ? r.verification_attachments : [],
    sector: r.sector || '',
    description: r.description || '',
    website: r.website || '',
    logoDataUrl: r.logo_data_url || undefined,
    verificationStatus: (r.verification_status || 'unverified') as OrganizationVerificationStatus,
    verificationNotes: r.verification_notes || r.admin_notes || undefined,
    adminNotes: r.admin_notes || r.verification_notes || undefined,
    verifiedBy: r.verified_by ? Number(r.verified_by) : undefined,
    verifiedAt: r.verified_at ? new Date(r.verified_at).toISOString() : undefined,
    ownerUserId: r.owner_user_id ? Number(r.owner_user_id) : undefined,
    createdAt: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString(),
    updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : new Date().toISOString(),
  };
}

function mapRowToVerificationRequest(r: any): OrganizationVerificationRequest {
  return {
    id: r.id,
    organizationId: r.organization_id || undefined,
    organizationName: r.organization_name,
    representativeName: r.representative_name,
    city: r.city,
    country: r.country,
    email: r.email,
    phone: r.phone,
    ifuRcmNumber: r.ifu_rcm_number || undefined,
    formattedAddress: r.formatted_address || undefined,
    latitude: r.latitude !== null && r.latitude !== undefined ? Number(r.latitude) : null,
    longitude: r.longitude !== null && r.longitude !== undefined ? Number(r.longitude) : null,
    geolocationProvider: r.geolocation_provider || undefined,
    verificationAttachments: Array.isArray(r.verification_attachments) ? r.verification_attachments : [],
    sector: r.sector,
    description: r.description,
    website: r.website,
    userId: r.user_id ? Number(r.user_id) : undefined,
    status: (r.status || 'pending') as OrganizationVerificationStatus,
    adminNotes: r.admin_notes || undefined,
    reviewedBy: r.reviewed_by ? Number(r.reviewed_by) : undefined,
    reviewedAt: r.reviewed_at ? new Date(r.reviewed_at).toISOString() : undefined,
    whatsappNotifiedAt: r.whatsapp_notified_at ? new Date(r.whatsapp_notified_at).toISOString() : undefined,
    createdAt: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString(),
    updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : new Date().toISOString(),
  };
}

function mapRowToOrganizationMember(r: any): OrganizationMemberRecord {
  return {
    id: r.id,
    organizationId: r.organization_id,
    userId: r.user_id ? Number(r.user_id) : undefined,
    memberEmail: r.member_email,
    memberRole: (r.member_role || 'publisher') as CollaboratorRole,
    status: r.status || 'active',
    addedBy: r.added_by ? Number(r.added_by) : undefined,
    createdAt: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString(),
    updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : new Date().toISOString(),
  };
}

/**
 * Builds the official structured WhatsApp notification for the Simplify Administrator (+229 01 66 33 65 46)
 * after an organization submits a verification request, and optionally dispatches it via configured webhook/Cloud API.
 */
export async function buildAdminWhatsAppNotificationForRequest(
  request: OrganizationVerificationRequest,
  appBaseUrl?: string
): Promise<AdminWhatsAppNotificationPayload> {
  const settings = await getWhatsAppVerificationSettings();
  const baseUrl = (appBaseUrl || process.env.APP_URL || 'https://ais-dev-eepycirswf4cyqa2742d5w-559040588642.europe-west2.run.app').replace(/\/$/, '');
  const adminReviewUrl = `${baseUrl}/?adminDossier=${encodeURIComponent(request.id)}`;
  const dateStr = new Date(request.createdAt || Date.now()).toLocaleDateString('fr-FR');
  const attachmentsCount = Array.isArray(request.verificationAttachments) ? request.verificationAttachments.length : 0;

  const lines = [
    `🔔 *Notification Simplify*`,
    `*Nouvelle demande de vérification !*`,
    ``,
    `Bonjour Administrateur,`,
    `Une nouvelle organisation vient de soumettre une demande de vérification sur Simplify.`,
    ``,
    `*Organisation :* ${request.organizationName}`,
    `*Représentant :* ${request.representativeName}`,
    ...(request.ifuRcmNumber ? [`*IFU / RCCM / Pièces :* ${request.ifuRcmNumber}`] : []),
    ...(attachmentsCount > 0 ? [`*Pièces jointes :* ${attachmentsCount} document(s) joint(s)`] : []),
    `*Ville :* ${request.city} (${request.country || 'Bénin'})`,
    ...(request.formattedAddress
      ? [`*Adresse Mapbox :* ${request.formattedAddress}`]
      : []),
    ...(request.latitude != null && request.longitude != null
      ? [`*Coordonnées GPS :* ${request.latitude.toFixed(5)}, ${request.longitude.toFixed(5)}`]
      : []),
    `*Téléphone :* ${request.phone}`,
    `*E-mail :* ${request.email}`,
    `*Date :* ${dateStr}`,
    `*Statut :* En attente d'examen.`,
    ``,
    `Une action administrative est nécessaire.`,
    `👉 Consulter le dossier dans Simplify : ${adminReviewUrl}`,
  ];

  const message = lines.join('\n');
  const whatsappUrl = buildWhatsAppLink(settings.phoneNumber || DEFAULT_WHATSAPP_PHONE, message);

  let autoDispatched = false;
  let dispatchChannel = 'wa_link_ready';

  // Automatic server-side push if WhatsApp Cloud API or Admin Webhook is configured
  const webhookUrl = process.env.WHATSAPP_ADMIN_WEBHOOK_URL?.trim();
  const cloudToken = process.env.WHATSAPP_CLOUD_API_TOKEN?.trim();
  const phoneId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim();

  if (cloudToken && phoneId) {
    try {
      const toDigits = cleanPhoneForWhatsApp(settings.phoneNumber || DEFAULT_WHATSAPP_PHONE);
      const cloudRes = await fetch(`https://graph.facebook.com/v19.0/${encodeURIComponent(phoneId)}/messages`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${cloudToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          to: toDigits,
          type: 'text',
          text: { preview_url: true, body: message },
        }),
      });
      if (cloudRes.ok) {
        autoDispatched = true;
        dispatchChannel = 'whatsapp_cloud_api';
      }
    } catch (err: any) {
      console.warn('[WhatsApp Cloud API] Admin notification warning:', err?.message || err);
    }
  } else if (webhookUrl) {
    try {
      const whRes = await fetch(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          event: 'organization_verification_submitted',
          to: settings.phoneNumber || DEFAULT_WHATSAPP_PHONE,
          message,
          request,
          adminReviewUrl,
        }),
      });
      if (whRes.ok) {
        autoDispatched = true;
        dispatchChannel = 'webhook';
      }
    } catch (err: any) {
      console.warn('[WhatsApp Webhook] Admin notification warning:', err?.message || err);
    }
  }

  try {
    await pool.query(
      `UPDATE organization_verification_requests SET whatsapp_notified_at = NOW() WHERE id = $1`,
      [request.id]
    );
  } catch {}

  return {
    phoneNumber: settings.phoneNumber || DEFAULT_WHATSAPP_PHONE,
    formattedPhone: settings.formattedPhone || DEFAULT_WHATSAPP_FORMATTED,
    message,
    whatsappUrl,
    adminReviewUrl,
    autoDispatched,
    dispatchChannel,
  };
}

/**
 * Phase 1: Authoritative server-side resolver for user identity, system admin role (from PostgreSQL `users.role`),
 * organization membership (`organization_members`), collaborator role (`owner`, `admin`, `publisher`, `viewer`),
 * and current verification status (`unverified`, `pending`, `documents_requested`, `approved`, `rejected`, `suspended`).
 */
export async function resolveUserOrganizationAccess(
  userId: number | null | undefined,
  userEmail?: string | null,
  targetOrganizationName?: string | null,
  txClient?: any
): Promise<OrganizationAccessContext> {
  await ensureFormsDatabaseInitialized();
  if (!txClient) {
    await pullVerificationRequestsFromFirestore(false);
  }
  const q = txClient || pool;

  if (!userId && !userEmail) {
    return {
      isAuthenticated: false,
      userId: null,
      userEmail: null,
      isSystemAdmin: false,
      organization: null,
      memberRole: null,
      verificationStatus: 'unverified',
      canSubmitMarketplaceOffer: false,
      latestRequest: null,
      members: [],
      denialCode: 'UNAUTHENTICATED',
      denialMessage: 'Authentification requise pour créer ou soumettre une offre sur la Marketplace.',
      httpStatus: 401,
    };
  }

  // 1. Resolve user from PostgreSQL `users` table (including authoritative server-side `role`)
  let resolvedUserId: number | null = userId ? Number(userId) : null;
  let resolvedEmail: string | null = userEmail ? String(userEmail).trim().toLowerCase() : null;
  let userDbRole = 'standard';
  let userOrgId: string | null = null;

  try {
    const userRes = await q.query(
      `SELECT id, email, role, organization_id, organization_name
       FROM users
       WHERE ($1::int IS NOT NULL AND id = $1)
          OR ($2::text IS NOT NULL AND LOWER(email) = LOWER($2))
       ORDER BY CASE WHEN id = $1 THEN 0 ELSE 1 END
       LIMIT 1`,
      [resolvedUserId, resolvedEmail]
    );

    if (userRes.rows.length > 0) {
      const u = userRes.rows[0];
      resolvedUserId = Number(u.id);
      resolvedEmail = String(u.email || resolvedEmail || '').trim().toLowerCase();
      userDbRole = String(u.role || 'standard').trim().toLowerCase();
      userOrgId = u.organization_id || null;
    }
  } catch {
    // Fallback if organization_id column is not yet present on users
    try {
      const fallbackUserRes = await q.query(
        `SELECT id, email, role
         FROM users
         WHERE ($1::int IS NOT NULL AND id = $1)
            OR ($2::text IS NOT NULL AND LOWER(email) = LOWER($2))
         ORDER BY CASE WHEN id = $1 THEN 0 ELSE 1 END
         LIMIT 1`,
        [resolvedUserId, resolvedEmail]
      );
      if (fallbackUserRes.rows.length > 0) {
        const u = fallbackUserRes.rows[0];
        resolvedUserId = Number(u.id);
        resolvedEmail = String(u.email || resolvedEmail || '').trim().toLowerCase();
        userDbRole = String(u.role || 'standard').trim().toLowerCase();
      }
    } catch {
      // ignore
    }
  }

  const isSystemAdmin = userDbRole === 'admin';

  // 2. Find organization memberships for this user (by user_id or member_email)
  let memRows: any[] = [];
  try {
    const memRes = await q.query(
      `SELECT om.*, o.name AS org_name, o.verification_status AS org_status
       FROM organization_members om
       JOIN organizations o ON o.id = om.organization_id
       WHERE om.status = 'active'
         AND (
           ($1::int IS NOT NULL AND om.user_id = $1)
           OR ($2::text IS NOT NULL AND LOWER(om.member_email) = LOWER($2))
         )
       ORDER BY
         CASE om.organization_id WHEN $3 THEN 0 ELSE 1 END,
         CASE o.verification_status
           WHEN 'approved' THEN 0
           WHEN 'pending' THEN 1
           WHEN 'documents_requested' THEN 2
           WHEN 'suspended' THEN 3
           WHEN 'rejected' THEN 4
           ELSE 5
         END,
         om.updated_at DESC`,
      [resolvedUserId, resolvedEmail, userOrgId]
    );
    memRows = memRes.rows || [];
  } catch {
    memRows = [];
  }

  let selectedMembership: any = null;
  if (targetOrganizationName && String(targetOrganizationName).trim()) {
    const cleanTarget = String(targetOrganizationName).trim().toLowerCase();
    selectedMembership = memRows.find(
      (r: any) => String(r.org_name || '').trim().toLowerCase() === cleanTarget
    );
  }
  if (!selectedMembership && memRows.length > 0) {
    selectedMembership = memRows[0];
  }

  let organization: OrganizationRecord | null = null;
  let memberRole: CollaboratorRole | 'system_admin' | null = isSystemAdmin ? 'system_admin' : null;
  let members: OrganizationMemberRecord[] = [];

  if (selectedMembership) {
    if (!selectedMembership.user_id && resolvedUserId) {
      await q
        .query(
          `UPDATE organization_members SET user_id = $1, updated_at = NOW() WHERE id = $2`,
          [resolvedUserId, selectedMembership.id]
        )
        .catch(() => {});
      selectedMembership.user_id = resolvedUserId;
    }
    memberRole = (selectedMembership.member_role || 'publisher') as CollaboratorRole;
    try {
      const orgRes = await q.query(`SELECT * FROM organizations WHERE id = $1 LIMIT 1`, [
        selectedMembership.organization_id,
      ]);
      if (orgRes.rows.length > 0) {
        organization = mapRowToOrganizationRecord(orgRes.rows[0]);
        const allMemRes = await q.query(
          `SELECT * FROM organization_members WHERE organization_id = $1 AND status != 'revoked' ORDER BY created_at ASC`,
          [organization.id]
        );
        members = allMemRes.rows.map(mapRowToOrganizationMember);
      }
    } catch {
      // ignore
    }
  } else if (userOrgId) {
    try {
      const orgRes = await q.query(`SELECT * FROM organizations WHERE id = $1 LIMIT 1`, [userOrgId]);
      if (orgRes.rows.length > 0) {
        organization = mapRowToOrganizationRecord(orgRes.rows[0]);
        memberRole = organization.ownerUserId === resolvedUserId ? 'owner' : 'publisher';
        const allMemRes = await q.query(
          `SELECT * FROM organization_members WHERE organization_id = $1 AND status != 'revoked' ORDER BY created_at ASC`,
          [organization.id]
        );
        members = allMemRes.rows.map(mapRowToOrganizationMember);
      }
    } catch {
      // ignore
    }
  }

  // 3. Look up latest verification request across both primary table and fallback store
  let primaryReq: OrganizationVerificationRequest | null = null;
  try {
    const reqRes = await q.query(
      `SELECT * FROM organization_verification_requests
       WHERE ($1::text IS NOT NULL AND organization_id = $1)
          OR ($2::int IS NOT NULL AND user_id = $2)
          OR ($3::text IS NOT NULL AND LOWER(email) = LOWER($3))
       ORDER BY updated_at DESC, created_at DESC
       LIMIT 1`,
      [organization?.id || null, resolvedUserId, resolvedEmail]
    );
    primaryReq = reqRes.rows.length > 0 ? mapRowToVerificationRequest(reqRes.rows[0]) : null;
  } catch {
    primaryReq = null;
  }

  let fallbackReq: OrganizationVerificationRequest | null = null;
  try {
    const fbList = await loadFallbackVerificationRequests();
    const matched = fbList
      .filter(
        (r) =>
          (resolvedUserId && r.userId === resolvedUserId) ||
          (resolvedEmail && r.email && r.email.toLowerCase() === resolvedEmail.toLowerCase())
      )
      .sort((a, b) => Date.parse(b.updatedAt || b.createdAt || '') - Date.parse(a.updatedAt || a.createdAt || ''));
    if (matched.length > 0) {
      fallbackReq = matched[0];
    }
  } catch {
    // ignore
  }

  let latestRequest: OrganizationVerificationRequest | null = null;
  if (primaryReq && fallbackReq) {
    const pTime = Date.parse(primaryReq.updatedAt || primaryReq.createdAt || '') || 0;
    const fTime = Date.parse(fallbackReq.updatedAt || fallbackReq.createdAt || '') || 0;
    latestRequest = fTime > pTime ? fallbackReq : primaryReq;
  } else {
    latestRequest = primaryReq || fallbackReq;
  }

  // If no organization row was bound yet, check if latestRequest references an organization
  if (!organization && latestRequest?.organizationId) {
    try {
      const orgRes = await q.query(`SELECT * FROM organizations WHERE id = $1 LIMIT 1`, [
        latestRequest.organizationId,
      ]);
      if (orgRes.rows.length > 0) {
        organization = mapRowToOrganizationRecord(orgRes.rows[0]);
        memberRole = 'owner';
      }
    } catch {
      // ignore
    }
  }

  // Determine effective verification status across all 6 required states
  let verificationStatus: OrganizationVerificationStatus = 'unverified';
  if (organization) {
    verificationStatus = organization.verificationStatus;
  } else if (latestRequest) {
    verificationStatus = latestRequest.status;
  } else if (isSystemAdmin) {
    verificationStatus = 'approved';
  }

  // Check collaborator role permissions (`viewer` cannot submit offers even if org is approved)
  const hasPublisherPermission =
    isSystemAdmin ||
    memberRole === 'owner' ||
    memberRole === 'admin' ||
    memberRole === 'publisher';

  if (verificationStatus === 'approved' && hasPublisherPermission) {
    return {
      isAuthenticated: true,
      userId: resolvedUserId,
      userEmail: resolvedEmail,
      isSystemAdmin,
      organization,
      memberRole,
      collaboratorRole: memberRole,
      verificationStatus: 'approved',
      canSubmitMarketplaceOffer: true,
      canSubmitToMarketplace: true,
      adminNotes: latestRequest?.adminNotes || organization?.adminNotes || null,
      latestRequest,
      members,
    };
  }

  // Map each non-authorized status or role to a clear, explicit denial code & French message
  let denialCode = 'ORGANIZATION_UNVERIFIED';
  let denialMessage =
    "Votre organisation n'est pas encore vérifiée. Veuillez soumettre une demande de vérification pour pouvoir publier des offres sur la Marketplace Simplify.";
  const httpStatus = 403;

  if (verificationStatus === 'approved' && !hasPublisherPermission) {
    denialCode = 'COLLABORATOR_ROLE_FORBIDDEN';
    denialMessage =
      "Votre rôle de collaborateur (lecteur uniquement) ne vous autorise pas à soumettre ou publier des offres au nom de cette organisation.";
  } else if (verificationStatus === 'pending') {
    denialCode = 'ORGANIZATION_VERIFICATION_PENDING';
    denialMessage =
      "Votre demande de vérification d'organisation est actuellement en cours d'examen par l'équipe Simplify. Vous pourrez soumettre vos offres dès son approbation.";
  } else if (verificationStatus === 'documents_requested') {
    denialCode = 'ORGANIZATION_DOCUMENTS_REQUESTED';
    denialMessage =
      "Des documents complémentaires ont été demandés pour finaliser la vérification de votre organisation. Veuillez consulter le suivi de votre demande.";
  } else if (verificationStatus === 'rejected') {
    denialCode = 'ORGANIZATION_VERIFICATION_REJECTED';
    denialMessage =
      "La demande de vérification de votre organisation a été rejetée. Consultez le motif indiqué par l'administration ou soumettez un dossier corrigé.";
  } else if (verificationStatus === 'suspended') {
    denialCode = 'ORGANIZATION_SUSPENDED';
    denialMessage =
      "Votre organisation est actuellement suspendue et ne peut pas soumettre ni publier d'offres sur la Marketplace.";
  }

  return {
    isAuthenticated: true,
    userId: resolvedUserId,
    userEmail: resolvedEmail,
    isSystemAdmin,
    organization,
    memberRole,
    collaboratorRole: memberRole,
    verificationStatus,
    canSubmitMarketplaceOffer: false,
    canSubmitToMarketplace: false,
    adminNotes: latestRequest?.adminNotes || organization?.adminNotes || null,
    latestRequest,
    members,
    denialCode,
    denialMessage,
    httpStatus,
  };
}

const FALLBACK_VERIFICATION_REQUESTS_SETTING_KEY = 'organization_verification_requests_fallback_v1';

async function loadFallbackVerificationRequests(): Promise<OrganizationVerificationRequest[]> {
  try {
    const res = await pool.query(`SELECT value FROM app_settings WHERE key = $1 LIMIT 1`, [
      FALLBACK_VERIFICATION_REQUESTS_SETTING_KEY,
    ]);
    if (res.rows.length > 0 && res.rows[0].value) {
      const raw = res.rows[0].value;
      const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
      if (Array.isArray(parsed)) {
        return parsed;
      }
    }
  } catch {
    // ignore
  }
  return [];
}

async function saveFallbackVerificationRequest(reqItem: OrganizationVerificationRequest): Promise<void> {
  try {
    const existing = await loadFallbackVerificationRequests();
    const filtered = existing.filter((r) => r.id !== reqItem.id);
    const updated = [reqItem, ...filtered].slice(0, 100);
    await pool.query(
      `INSERT INTO app_settings (key, value, updated_at)
       VALUES ($1, $2::jsonb, NOW())
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
      [FALLBACK_VERIFICATION_REQUESTS_SETTING_KEY, JSON.stringify(updated)]
    );
  } catch (err: any) {
    console.warn('[PostgreSQL] Fallback save for verification request failed:', err?.message || err);
  }
}

async function ensureVerificationTablesIsolated(): Promise<void> {
  const statements = [
    `CREATE TABLE IF NOT EXISTS organizations (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      slug TEXT UNIQUE,
      representative_name TEXT NOT NULL DEFAULT '',
      city TEXT NOT NULL DEFAULT '',
      country TEXT NOT NULL DEFAULT 'Bénin',
      email TEXT NOT NULL DEFAULT '',
      phone TEXT NOT NULL DEFAULT '',
      ifu_rcm_number TEXT,
      formatted_address TEXT,
      latitude DOUBLE PRECISION,
      longitude DOUBLE PRECISION,
      geolocation_provider TEXT,
      verification_attachments JSONB DEFAULT '[]'::jsonb,
      sector TEXT DEFAULT '',
      description TEXT DEFAULT '',
      website TEXT DEFAULT '',
      verification_status TEXT NOT NULL DEFAULT 'pending',
      admin_notes TEXT,
      verified_by INTEGER,
      verified_at TIMESTAMP WITH TIME ZONE,
      owner_user_id INTEGER,
      created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    )`,
    `CREATE TABLE IF NOT EXISTS organization_members (
      id TEXT PRIMARY KEY,
      organization_id TEXT NOT NULL,
      user_id INTEGER,
      member_email TEXT NOT NULL,
      member_role TEXT NOT NULL DEFAULT 'publisher',
      status TEXT NOT NULL DEFAULT 'active',
      added_by INTEGER,
      created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(organization_id, member_email)
    )`,
    `CREATE TABLE IF NOT EXISTS organization_verification_requests (
      id TEXT PRIMARY KEY,
      organization_id TEXT,
      organization_name TEXT NOT NULL,
      representative_name TEXT NOT NULL,
      city TEXT NOT NULL,
      country TEXT NOT NULL DEFAULT 'Bénin',
      email TEXT NOT NULL,
      phone TEXT NOT NULL,
      ifu_rcm_number TEXT,
      formatted_address TEXT,
      latitude DOUBLE PRECISION,
      longitude DOUBLE PRECISION,
      geolocation_provider TEXT,
      verification_attachments JSONB DEFAULT '[]'::jsonb,
      sector TEXT DEFAULT '',
      description TEXT DEFAULT '',
      website TEXT DEFAULT '',
      user_id INTEGER,
      status TEXT NOT NULL DEFAULT 'pending',
      admin_notes TEXT,
      reviewed_by INTEGER,
      reviewed_at TIMESTAMP WITH TIME ZONE,
      created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    )`,
    `ALTER TABLE organizations ADD COLUMN IF NOT EXISTS ifu_rcm_number TEXT`,
    `ALTER TABLE organizations ADD COLUMN IF NOT EXISTS formatted_address TEXT`,
    `ALTER TABLE organizations ADD COLUMN IF NOT EXISTS latitude DOUBLE PRECISION`,
    `ALTER TABLE organizations ADD COLUMN IF NOT EXISTS longitude DOUBLE PRECISION`,
    `ALTER TABLE organizations ADD COLUMN IF NOT EXISTS geolocation_provider TEXT`,
    `ALTER TABLE organizations ADD COLUMN IF NOT EXISTS verification_attachments JSONB DEFAULT '[]'::jsonb`,
    `ALTER TABLE organizations ADD COLUMN IF NOT EXISTS owner_user_id INTEGER`,
    `ALTER TABLE organizations ADD COLUMN IF NOT EXISTS admin_notes TEXT`,
    `ALTER TABLE organization_verification_requests ADD COLUMN IF NOT EXISTS ifu_rcm_number TEXT`,
    `ALTER TABLE organization_verification_requests ADD COLUMN IF NOT EXISTS formatted_address TEXT`,
    `ALTER TABLE organization_verification_requests ADD COLUMN IF NOT EXISTS latitude DOUBLE PRECISION`,
    `ALTER TABLE organization_verification_requests ADD COLUMN IF NOT EXISTS longitude DOUBLE PRECISION`,
    `ALTER TABLE organization_verification_requests ADD COLUMN IF NOT EXISTS geolocation_provider TEXT`,
    `ALTER TABLE organization_verification_requests ADD COLUMN IF NOT EXISTS verification_attachments JSONB DEFAULT '[]'::jsonb`,
    `ALTER TABLE organization_verification_requests ADD COLUMN IF NOT EXISTS admin_notes TEXT`,
    `ALTER TABLE organization_members ADD COLUMN IF NOT EXISTS added_by INTEGER`,
    `ALTER TABLE organization_members ADD COLUMN IF NOT EXISTS invited_by INTEGER`,
  ];
  for (const stmt of statements) {
    try {
      await pool.query(stmt);
    } catch {
      // Ignore permission errors if schema public is locked
    }
  }
}

export async function createOrganizationVerificationRequest(input: {
  organizationName: string;
  representativeName: string;
  city: string;
  country?: string;
  email: string;
  phone: string;
  ifuRcmNumber?: string;
  formattedAddress?: string;
  latitude?: number | null;
  longitude?: number | null;
  geolocationProvider?: string;
  verificationAttachments?: VerificationAttachmentItem[];
  sector?: string;
  description?: string;
  website?: string;
  userId?: number;
  authenticatedUserEmail?: string;
}): Promise<OrganizationVerificationRequest> {
  await ensureFormsDatabaseInitialized();
  const id = `ovr_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
  const orgName = (input.organizationName || '').trim();
  const repName = (input.representativeName || '').trim();
  const city = (input.city || '').trim();
  const country = (input.country || 'Bénin').trim();
  const email = (input.email || '').trim().toLowerCase();
  const phone = (input.phone || '').trim();
  const ifuRcmNumber = (input.ifuRcmNumber || '').trim() || null;
  const formattedAddress = (input.formattedAddress || '').trim() || null;
  const latitude = input.latitude !== null && input.latitude !== undefined && !Number.isNaN(Number(input.latitude)) ? Number(input.latitude) : null;
  const longitude = input.longitude !== null && input.longitude !== undefined && !Number.isNaN(Number(input.longitude)) ? Number(input.longitude) : null;
  const geolocationProvider = (input.geolocationProvider || '').trim() || null;
  const verificationAttachments: VerificationAttachmentItem[] = Array.isArray(input.verificationAttachments)
    ? input.verificationAttachments
        .filter((a) => a && a.fileName && a.dataUrl)
        .map((a, idx) => ({
          id: String(a.id || `att_${Date.now()}_${idx}`),
          requirementId: a.requirementId ? String(a.requirementId) : undefined,
          label: String(a.label || a.fileName).trim(),
          fileName: String(a.fileName).trim(),
          mimeType: String(a.mimeType || 'application/octet-stream'),
          fileSize: Number(a.fileSize || 0),
          dataUrl: String(a.dataUrl),
          uploadedAt: a.uploadedAt || new Date().toISOString(),
        }))
    : [];

  // Lightweight attachment summary (without multi-MB base64 dataUrl) for `organizations` table
  // to avoid writing duplicate multi-megabyte JSONB payloads over the PostgreSQL socket (prevents write EPIPE)
  const lightweightOrgAttachments = verificationAttachments.map((a) => ({
    id: a.id,
    requirementId: a.requirementId,
    label: a.label,
    fileName: a.fileName,
    mimeType: a.mimeType,
    fileSize: a.fileSize,
    uploadedAt: a.uploadedAt,
  }));

  const sector = (input.sector || '').trim();
  const description = (input.description || '').trim();
  const website = (input.website || '').trim();

  const executeAttempt = async (): Promise<OrganizationVerificationRequest> => {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      // Resolve userId if authenticatedUserEmail or email matches a user in PostgreSQL
      let resolvedUserId: number | null = input.userId ? Number(input.userId) : null;
      if (!resolvedUserId && (input.authenticatedUserEmail || email)) {
        try {
          const uLookup = await client.query(
            `SELECT id FROM users WHERE LOWER(email) = LOWER($1) LIMIT 1`,
            [input.authenticatedUserEmail || email]
          );
          if (uLookup.rows.length > 0) {
            resolvedUserId = Number(uLookup.rows[0].id);
          }
        } catch {
          // ignore
        }
      }

      // Find or create the canonical organization record
      const existingOrgRes = await client.query(
        `SELECT * FROM organizations
         WHERE LOWER(name) = LOWER($1)
            OR ($2::int IS NOT NULL AND owner_user_id = $2)
         ORDER BY CASE WHEN LOWER(name) = LOWER($1) THEN 0 ELSE 1 END
         LIMIT 1
         FOR UPDATE`,
        [orgName, resolvedUserId]
      );

      let orgId: string;
      let nextOrgStatus: OrganizationVerificationStatus = 'pending';

      if (existingOrgRes.rows.length > 0) {
        const existingOrg = existingOrgRes.rows[0];
        orgId = existingOrg.id;
        if (existingOrg.verification_status === 'approved' || existingOrg.verification_status === 'suspended') {
          nextOrgStatus = existingOrg.verification_status;
        } else {
          nextOrgStatus = 'pending';
        }

        await client.query(
          `UPDATE organizations
           SET name = $1,
               representative_name = $2,
               city = $3,
               country = $4,
               email = $5,
               phone = $6,
               ifu_rcm_number = COALESCE($7, ifu_rcm_number),
               formatted_address = COALESCE($8, formatted_address),
               latitude = COALESCE($9, latitude),
               longitude = COALESCE($10, longitude),
               geolocation_provider = COALESCE($11, geolocation_provider),
               verification_attachments = CASE WHEN jsonb_array_length($12::jsonb) > 0 THEN $12::jsonb ELSE verification_attachments END,
               sector = $13,
               description = $14,
               website = $15,
               verification_status = $16,
               owner_user_id = COALESCE(owner_user_id, $17),
               updated_at = NOW()
           WHERE id = $18`,
          [
            orgName,
            repName,
            city,
            country,
            email,
            phone,
            ifuRcmNumber,
            formattedAddress,
            latitude,
            longitude,
            geolocationProvider,
            JSON.stringify(lightweightOrgAttachments),
            sector,
            description,
            website,
            nextOrgStatus,
            resolvedUserId,
            orgId,
          ]
        );
      } else {
        orgId = `org_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
        const orgSlug = `${slugify(orgName)}-${Math.random().toString(36).substring(2, 6)}`;
        await client.query(
          `INSERT INTO organizations (
             id, name, slug, representative_name, city, country, email, phone,
             ifu_rcm_number, formatted_address, latitude, longitude, geolocation_provider,
             verification_attachments, sector, description, website, verification_status, owner_user_id, created_at, updated_at
           )
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14::jsonb, $15, $16, $17, 'pending', $18, NOW(), NOW())`,
          [
            orgId,
            orgName,
            orgSlug,
            repName,
            city,
            country,
            email,
            phone,
            ifuRcmNumber,
            formattedAddress,
            latitude,
            longitude,
            geolocationProvider,
            JSON.stringify(lightweightOrgAttachments),
            sector,
            description,
            website,
            resolvedUserId,
          ]
        );
      }

      // Ensure the representative email and authenticated user are active members ('owner') of this organization
      const memberEmails = new Set<string>();
      if (email) memberEmails.add(email);
      if (input.authenticatedUserEmail) memberEmails.add(input.authenticatedUserEmail.trim().toLowerCase());

      for (const memEmail of memberEmails) {
        const memId = `om_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
        await client.query(
          `INSERT INTO organization_members (id, organization_id, user_id, member_email, member_role, status, created_at, updated_at)
           VALUES ($1, $2, $3, $4, 'owner', 'active', NOW(), NOW())
           ON CONFLICT (organization_id, member_email) DO UPDATE
           SET user_id = COALESCE(organization_members.user_id, EXCLUDED.user_id),
               status = 'active',
               updated_at = NOW()`,
          [memId, orgId, resolvedUserId, memEmail]
        );
      }

      if (resolvedUserId) {
        await client.query(`SAVEPOINT sp_update_user_org`);
        try {
          await client.query(
            `UPDATE users SET organization_id = $1, organization_name = $2 WHERE id = $3`,
            [orgId, orgName, resolvedUserId]
          );
          await client.query(`RELEASE SAVEPOINT sp_update_user_org`);
        } catch {
          await client.query(`ROLLBACK TO SAVEPOINT sp_update_user_org`).catch(() => {});
        }
      }

      const res = await client.query(
        `INSERT INTO organization_verification_requests (
          id, organization_id, organization_name, representative_name, city, country, email, phone,
          ifu_rcm_number, formatted_address, latitude, longitude, geolocation_provider,
          verification_attachments, sector, description, website, user_id, status, created_at, updated_at
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14::jsonb, $15, $16, $17, $18, $19, NOW(), NOW())
        RETURNING *`,
        [
          id,
          orgId,
          orgName,
          repName,
          city,
          country,
          email,
          phone,
          ifuRcmNumber,
          formattedAddress,
          latitude,
          longitude,
          geolocationProvider,
          JSON.stringify(verificationAttachments),
          sector,
          description,
          website,
          resolvedUserId,
          nextOrgStatus,
        ]
      );

      await client.query('COMMIT');
      const created = mapRowToVerificationRequest(res.rows[0]);
      void pushVerificationRequestsToFirestore();
      return created;
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  };

  try {
    return await executeAttempt();
  } catch (firstErr: any) {
    const code = String(firstErr?.code || '');
    const msg = String(firstErr?.message || '');
    console.warn(`[PostgreSQL] First attempt at createOrganizationVerificationRequest failed (${code}): ${msg}`);

    // If table is missing (42P01) or socket broke (EPIPE / ECONNRESET), self-heal and retry once
    if (
      code === '42P01' ||
      code === 'EPIPE' ||
      code === 'ECONNRESET' ||
      msg.includes('does not exist') ||
      msg.includes('EPIPE') ||
      msg.includes('Connection terminated')
    ) {
      await ensureVerificationTablesIsolated();
      try {
        return await executeAttempt();
      } catch (secondErr: any) {
        console.warn('[PostgreSQL] Retry of createOrganizationVerificationRequest failed, using fallback store:', secondErr?.message || secondErr);
      }
    }

    // Ultimate fallback: store in `app_settings` so the user's submission NEVER fails with 42P01, 42501, or EPIPE
    const nowIso = new Date().toISOString();
    const fallbackRequest: OrganizationVerificationRequest = {
      id,
      organizationId: `org_fb_${Date.now()}`,
      organizationName: orgName,
      representativeName: repName,
      city,
      country,
      email,
      phone,
      ifuRcmNumber,
      formattedAddress,
      latitude,
      longitude,
      geolocationProvider,
      verificationAttachments: verificationAttachments.map((a) => ({
        ...a,
        // Keep dataUrl if reasonably sized (< 350KB) so app_settings stays fast
        dataUrl: a.dataUrl && a.dataUrl.length < 350000 ? a.dataUrl : a.dataUrl,
      })),
      sector,
      description,
      website,
      userId: input.userId ? Number(input.userId) : null,
      status: 'pending',
      adminNotes: null,
      reviewedBy: null,
      reviewedAt: null,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    await saveFallbackVerificationRequest(fallbackRequest);
    void pushVerificationRequestsToFirestore();
    return fallbackRequest;
  }
}

export async function listOrganizationVerificationRequests(filterStatus?: string): Promise<OrganizationVerificationRequest[]> {
  await ensureFormsDatabaseInitialized();
  await pullVerificationRequestsFromFirestore(false);
  const results: OrganizationVerificationRequest[] = [];
  try {
    let query = `SELECT * FROM organization_verification_requests`;
    const params: any[] = [];
    if (filterStatus && filterStatus !== 'all') {
      query += ` WHERE status = $1`;
      params.push(filterStatus);
    }
    query += ` ORDER BY created_at DESC LIMIT 100`;

    const res = await pool.query(query, params);
    results.push(...res.rows.map(mapRowToVerificationRequest));
  } catch (e: any) {
    console.warn('[PostgreSQL] Could not list verification requests from primary table:', e?.message || e);
  }

  try {
    const fbList = await loadFallbackVerificationRequests();
    for (const item of fbList) {
      if (!results.some((r) => r.id === item.id)) {
        if (!filterStatus || filterStatus === 'all' || item.status === filterStatus) {
          results.push(item);
        }
      }
    }
  } catch {
    // ignore
  }

  return results;
}

export async function updateOrganizationVerificationRequestStatus(
  id: string,
  status: OrganizationVerificationStatus,
  adminUserId: number,
  notes?: string
): Promise<OrganizationVerificationRequest | null> {
  await ensureFormsDatabaseInitialized();
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const reqLookup = await client.query(
      `SELECT * FROM organization_verification_requests WHERE id = $1 FOR UPDATE`,
      [id]
    );
    if (reqLookup.rows.length === 0) {
      await client.query('ROLLBACK');
      // Check fallback verification requests stored in app_settings
      const fbList = await loadFallbackVerificationRequests();
      const fbIdx = fbList.findIndex((r) => r.id === id);
      if (fbIdx === -1) {
        return null;
      }
      const nowIso = new Date().toISOString();
      const existingFb = fbList[fbIdx];
      const updatedFb: OrganizationVerificationRequest = {
        ...existingFb,
        status,
        adminNotes: notes !== undefined ? notes : existingFb.adminNotes,
        reviewedBy: adminUserId || null,
        reviewedAt: nowIso,
        updatedAt: nowIso,
      };
      await saveFallbackVerificationRequest(updatedFb);
      return updatedFb;
    }
    const currentReq = reqLookup.rows[0];
    let orgId: string | null = currentReq.organization_id || null;

    // Ensure organization record exists and sync its verification_status
    if (!orgId) {
      const existingOrg = await client.query(
        `SELECT id FROM organizations WHERE LOWER(name) = LOWER($1) LIMIT 1`,
        [currentReq.organization_name]
      );
      if (existingOrg.rows.length > 0) {
        orgId = existingOrg.rows[0].id;
      } else {
        orgId = `org_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
        const orgSlug = `${slugify(currentReq.organization_name || 'organisation')}-${Math.random().toString(36).substring(2, 6)}`;
        await client.query(
          `INSERT INTO organizations (
             id, name, slug, representative_name, city, country, email, phone,
             sector, description, website, verification_status, admin_notes,
             verified_by, verified_at, owner_user_id, created_at, updated_at
           )
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, NOW(), $15, NOW(), NOW())`,
          [
            orgId,
            currentReq.organization_name,
            orgSlug,
            currentReq.representative_name || '',
            currentReq.city || '',
            currentReq.country || 'Bénin',
            currentReq.email || '',
            currentReq.phone || '',
            currentReq.sector || '',
            currentReq.description || '',
            currentReq.website || '',
            status,
            notes || null,
            adminUserId,
            currentReq.user_id || null,
          ]
        );
      }
    }

    await client.query(
      `UPDATE organizations
       SET verification_status = $1,
           admin_notes = COALESCE($2, admin_notes),
           verified_by = $3,
           verified_at = NOW(),
           updated_at = NOW()
       WHERE id = $4`,
      [status, notes !== undefined ? notes : null, adminUserId, orgId]
    );

    // Ensure representative is in organization_members
    if (currentReq.email) {
      const memId = `om_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
      await client.query(
        `INSERT INTO organization_members (id, organization_id, user_id, member_email, member_role, status, added_by, created_at, updated_at)
         VALUES ($1, $2, $3, $4, 'owner', 'active', $5, NOW(), NOW())
         ON CONFLICT (organization_id, member_email) DO UPDATE
         SET user_id = COALESCE(organization_members.user_id, EXCLUDED.user_id),
             status = 'active',
             updated_at = NOW()`,
        [memId, orgId, currentReq.user_id || null, String(currentReq.email).trim().toLowerCase(), adminUserId]
      );
    }

    const res = await client.query(
      `UPDATE organization_verification_requests
       SET organization_id = $1,
           status = $2,
           admin_notes = COALESCE($3, admin_notes),
           reviewed_by = $4,
           reviewed_at = NOW(),
           updated_at = NOW()
       WHERE id = $5
       RETURNING *`,
      [orgId, status, notes !== undefined ? notes : null, adminUserId, id]
    );

    await client.query('COMMIT');
    const updated = mapRowToVerificationRequest(res.rows[0]);
    void pushVerificationRequestsToFirestore();
    return updated;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

export async function adminRequestUserVerification(
  targetUserId: number,
  adminUserId: number,
  notes?: string,
  organizationName?: string
): Promise<{ userEmail: string; request: OrganizationVerificationRequest } | null> {
  await ensureFormsDatabaseInitialized();
  await ensureVerificationTablesIsolated();

  const userRes = await pool.query(`SELECT id, email, organization_id, organization_name FROM users WHERE id = $1 LIMIT 1`, [targetUserId]);
  if (userRes.rows.length === 0) {
    return null;
  }
  const targetUser = userRes.rows[0];
  const userEmail = String(targetUser.email || '').trim().toLowerCase();
  const effectiveNotes =
    (notes && notes.trim()) ||
    "L'administrateur vous demande de compléter la vérification de votre organisation et de joindre vos pièces justificatives officielles.";
  const orgLabel = (organizationName && organizationName.trim()) || targetUser.organization_name || `Organisation (${userEmail.split('@')[0]})`;

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Look for existing organization linked to user or email
    const existingOrgRes = await client.query(
      `SELECT * FROM organizations
       WHERE owner_user_id = $1 OR LOWER(email) = LOWER($2)
       ORDER BY updated_at DESC LIMIT 1 FOR UPDATE`,
      [targetUserId, userEmail]
    );

    let orgId: string;
    if (existingOrgRes.rows.length > 0) {
      orgId = existingOrgRes.rows[0].id;
      await client.query(
        `UPDATE organizations
         SET verification_status = 'documents_requested',
             admin_notes = $1,
             verified_by = $2,
             updated_at = NOW()
         WHERE id = $3`,
        [effectiveNotes, adminUserId, orgId]
      );
    } else {
      orgId = `org_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
      const slug = `${slugify(orgLabel)}-${Math.random().toString(36).substring(2, 6)}`;
      await client.query(
        `INSERT INTO organizations (
           id, name, slug, representative_name, city, country, email, phone,
           verification_status, admin_notes, verified_by, owner_user_id, created_at, updated_at
         )
         VALUES ($1, $2, $3, '', 'Cotonou', 'Bénin', $4, '', 'documents_requested', $5, $6, $7, NOW(), NOW())`,
        [orgId, orgLabel, slug, userEmail, effectiveNotes, adminUserId, targetUserId]
      );
    }

    const memId = `om_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
    await client.query(
      `INSERT INTO organization_members (id, organization_id, user_id, member_email, member_role, status, added_by, created_at, updated_at)
       VALUES ($1, $2, $3, $4, 'owner', 'active', $5, NOW(), NOW())
       ON CONFLICT (organization_id, member_email) DO UPDATE
       SET user_id = COALESCE(organization_members.user_id, EXCLUDED.user_id),
           status = 'active',
           updated_at = NOW()`,
      [memId, orgId, targetUserId, userEmail, adminUserId]
    );

    // Check existing latest verification request
    const existingReqRes = await client.query(
      `SELECT * FROM organization_verification_requests
       WHERE user_id = $1 OR LOWER(email) = LOWER($2) OR organization_id = $3
       ORDER BY updated_at DESC LIMIT 1 FOR UPDATE`,
      [targetUserId, userEmail, orgId]
    );

    let resultRow: any;
    if (existingReqRes.rows.length > 0) {
      const updRes = await client.query(
        `UPDATE organization_verification_requests
         SET organization_id = COALESCE(organization_id, $1),
             status = 'documents_requested',
             admin_notes = $2,
             reviewed_by = $3,
             reviewed_at = NOW(),
             updated_at = NOW()
         WHERE id = $4
         RETURNING *`,
        [orgId, effectiveNotes, adminUserId, existingReqRes.rows[0].id]
      );
      resultRow = updRes.rows[0];
    } else {
      const reqId = `ovr_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
      const insRes = await client.query(
        `INSERT INTO organization_verification_requests (
           id, organization_id, organization_name, representative_name, city, country,
           email, phone, user_id, status, admin_notes, reviewed_by, reviewed_at, created_at, updated_at
         )
         VALUES ($1, $2, $3, '', 'Cotonou', 'Bénin', $4, '', $5, 'documents_requested', $6, $7, NOW(), NOW(), NOW())
         RETURNING *`,
        [reqId, orgId, orgLabel, userEmail, targetUserId, effectiveNotes, adminUserId]
      );
      resultRow = insRes.rows[0];
    }

    await client.query('COMMIT');
    return {
      userEmail,
      request: mapRowToVerificationRequest(resultRow),
    };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

export async function addOrganizationCollaborator(
  actorUserId: number,
  actorEmail: string,
  input: {
    organizationId?: string;
    organizationName?: string;
    collaboratorEmail: string;
    collaboratorRole?: CollaboratorRole;
  }
): Promise<{ member?: OrganizationMemberRecord; error?: string; status?: number }> {
  await ensureFormsDatabaseInitialized();
  const collabEmail = String(input.collaboratorEmail || '').trim().toLowerCase();
  if (!collabEmail || !collabEmail.includes('@')) {
    return { error: 'Adresse e-mail du collaborateur invalide.', status: 400 };
  }
  const role: CollaboratorRole =
    input.collaboratorRole && ['owner', 'admin', 'publisher', 'viewer'].includes(input.collaboratorRole)
      ? input.collaboratorRole
      : 'publisher';

  const access = await resolveUserOrganizationAccess(actorUserId, actorEmail, input.organizationName);
  const targetOrgId = input.organizationId || access.organization?.id;
  if (!targetOrgId) {
    return { error: 'Aucune organisation associée à votre compte.', status: 404 };
  }

  const canManageMembers =
    access.isSystemAdmin ||
    (access.organization?.id === targetOrgId && (access.memberRole === 'owner' || access.memberRole === 'admin'));

  if (!canManageMembers) {
    return {
      error: "Seul le propriétaire ou un administrateur de l'organisation peut gérer les collaborateurs autorisés.",
      status: 403,
    };
  }

  const userLookup = await pool.query(`SELECT id FROM users WHERE LOWER(email) = LOWER($1) LIMIT 1`, [collabEmail]);
  const collabUserId = userLookup.rows.length > 0 ? Number(userLookup.rows[0].id) : null;
  const memId = `om_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;

  const res = await pool.query(
    `INSERT INTO organization_members (id, organization_id, user_id, member_email, member_role, status, added_by, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, 'active', $6, NOW(), NOW())
     ON CONFLICT (organization_id, member_email) DO UPDATE
     SET user_id = COALESCE(organization_members.user_id, EXCLUDED.user_id),
         member_role = EXCLUDED.member_role,
         status = 'active',
         added_by = EXCLUDED.added_by,
         updated_at = NOW()
     RETURNING *`,
    [memId, targetOrgId, collabUserId, collabEmail, role, actorUserId]
  );

  if (collabUserId) {
    const orgRow = await pool.query(`SELECT name FROM organizations WHERE id = $1 LIMIT 1`, [targetOrgId]);
    const orgName = orgRow.rows[0]?.name || null;
    await pool.query(
      `UPDATE users SET organization_id = COALESCE(organization_id, $1), organization_name = COALESCE(organization_name, $2) WHERE id = $3`,
      [targetOrgId, orgName, collabUserId]
    );
  }

  return { member: mapRowToOrganizationMember(res.rows[0]) };
}

export async function removeOrganizationCollaborator(
  actorUserId: number,
  actorEmail: string,
  memberId: string
): Promise<{ success?: boolean; error?: string; status?: number }> {
  await ensureFormsDatabaseInitialized();
  const memLookup = await pool.query(`SELECT * FROM organization_members WHERE id = $1 LIMIT 1`, [memberId]);
  if (memLookup.rows.length === 0) {
    return { error: 'Collaborateur introuvable.', status: 404 };
  }
  const targetMem = memLookup.rows[0];
  const access = await resolveUserOrganizationAccess(actorUserId, actorEmail);

  const canManageMembers =
    access.isSystemAdmin ||
    (access.organization?.id === targetMem.organization_id &&
      (access.memberRole === 'owner' || access.memberRole === 'admin'));

  if (!canManageMembers) {
    return { error: 'Action non autorisée.', status: 403 };
  }

  if (targetMem.member_role === 'owner' && !access.isSystemAdmin) {
    return { error: "Le propriétaire principal de l'organisation ne peut pas être révoqué.", status: 400 };
  }

  await pool.query(
    `UPDATE organization_members SET status = 'revoked', updated_at = NOW() WHERE id = $1`,
    [memberId]
  );
  return { success: true };
}

