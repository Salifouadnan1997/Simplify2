import { relations, sql } from 'drizzle-orm';
import { bigint, boolean, check, doublePrecision, index, integer, jsonb, pgTable, primaryKey, serial, text, timestamp, unique } from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(), // Firebase Auth UID
  email: text('email').notNull(),
  role: text('role').notNull().default('standard'), // 'standard' | 'admin'
  organizationId: text('organization_id'),
  organizationName: text('organization_name'),
  createdAt: timestamp('created_at').defaultNow(),
});

export const documents = pgTable('documents', {
  id: text('id').primaryKey(),
  userId: integer('user_id').references(() => users.id).notNull(),
  payload: jsonb('payload').notNull(),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

export const shared_flipbooks = pgTable('shared_flipbooks', {
  id: text('id').primaryKey(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }),
  payload: jsonb('payload').notNull(),
  createdAt: timestamp('created_at').defaultNow(),
});

export const plans = pgTable('plans', {
  id: text('id').primaryKey(), // 'free', 'pro', 'business'
  name: text('name').notNull(),
  slug: text('slug'),
  description: text('description'),
  price: integer('price').notNull().default(0), // in currency base units (e.g. cents / FCFA)
  currency: text('currency').notNull().default('XOF'),
  billingPeriod: text('billing_period').notNull().default('monthly'), // 'monthly', 'yearly', 'lifetime'
  active: boolean('active').notNull().default(true),
  quotas: jsonb('quotas'), // Commercial quotas object { documents, ai_generations, downloads, ... }
  apiCredits: integer('api_credits').notNull().default(0),
  storageLimit: integer('storage_limit').notNull().default(100), // MB
  features: jsonb('features'), // String array of enabled feature identifiers
  // Legacy / Direct columns preserved for backward compatibility
  maxDocuments: integer('max_documents').notNull().default(5), // -1 for unlimited
  maxSharedFlipbooks: integer('max_shared_flipbooks').notNull().default(1),
  maxAssistantRequests: integer('max_assistant_requests').notNull().default(30),
  maxAudioRequests: integer('max_audio_requests').notNull().default(5),
  maxOcrRequests: integer('max_ocr_requests').notNull().default(5),
  maxCoverGenerations: integer('max_cover_generations').notNull().default(3),
  maxPdfAnalysis: integer('max_pdf_analysis').notNull().default(5),
  maxTtsRequests: integer('max_tts_requests').notNull().default(5),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

export const user_subscriptions = pgTable('user_subscriptions', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id).notNull().unique(),
  planId: text('plan_id').references(() => plans.id).notNull(),
  status: text('status').notNull().default('active'), // 'active', 'trial', 'expired', 'cancelled', 'pending', 'past_due'
  startDate: timestamp('start_date').defaultNow(),
  endDate: timestamp('end_date'),
  autoRenew: boolean('auto_renew').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

export const usage_periods = pgTable('usage_periods', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id).notNull(),
  subscriptionId: integer('subscription_id').references(() => user_subscriptions.id),
  periodStart: timestamp('period_start').notNull(),
  periodEnd: timestamp('period_end').notNull(),
  status: text('status').notNull().default('active'),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

export const usage_stats = pgTable('usage_stats', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id).notNull(),
  periodId: integer('period_id').references(() => usage_periods.id).notNull(),
  resource: text('resource'), // 'documents', 'ai_generations', 'downloads', 'signatures', 'storage', 'ocr', 'audio', 'tts', 'images', 'exports'
  used: integer('used').notNull().default(0),
  limit: integer('limit').notNull().default(0),
  remaining: integer('remaining').notNull().default(0),
  // Legacy / Direct counter columns preserved for backward compatibility
  assistant: integer('assistant').notNull().default(0),
  audio: integer('audio').notNull().default(0),
  ocr: integer('ocr').notNull().default(0),
  cover: integer('cover').notNull().default(0),
  pdfAnalysis: integer('pdf_analysis').notNull().default(0),
  tts: integer('tts').notNull().default(0),
  updatedAt: timestamp('updated_at').defaultNow(),
});

export const usage_logs = pgTable('usage_logs', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id).notNull(),
  subscriptionId: integer('subscription_id').references(() => user_subscriptions.id),
  periodId: integer('period_id').references(() => usage_periods.id).notNull(),
  resource: text('resource'),
  operation: text('operation'),
  feature: text('feature').notNull(), // Preserved for backward compatibility
  quantity: integer('quantity').notNull().default(1),
  creditsUsed: integer('credits_used').notNull().default(0),
  status: text('status').notNull(), // 'allowed', 'denied', 'success', 'failed'
  createdAt: timestamp('created_at').defaultNow(),
  metadata: jsonb('metadata'),
});

export const api_credits = pgTable('api_credits', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id).notNull().unique(),
  balance: integer('balance').notNull().default(0),
  totalEarned: integer('total_earned').notNull().default(0),
  totalUsed: integer('total_used').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
}, (table) => [
  check('balance_non_negative', sql`${table.balance} >= 0`),
]);

export const api_credit_transactions = pgTable('api_credit_transactions', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id).notNull(),
  type: text('type').notNull(), // 'credit', 'debit', 'refund', 'bonus', 'plan_allocation', 'purchase', 'admin_adjustment'
  amount: integer('amount').notNull(),
  balanceBefore: integer('balance_before').notNull(),
  balanceAfter: integer('balance_after').notNull(),
  operation: text('operation'),
  referenceId: text('reference_id'),
  metadata: jsonb('metadata'),
  createdAt: timestamp('created_at').defaultNow(),
});

export const plan_change_logs = pgTable('plan_change_logs', {
  id: serial('id').primaryKey(),
  planId: text('plan_id').references(() => plans.id).notNull(),
  adminUserId: integer('admin_user_id').references(() => users.id),
  field: text('field').notNull(),
  oldValue: text('old_value'),
  newValue: text('new_value'),
  reason: text('reason'),
  createdAt: timestamp('created_at').defaultNow(),
});

export const payments = pgTable('payments', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id).notNull(),
  planId: text('plan_id').references(() => plans.id),
  provider: text('provider').notNull().default('moneroo'), // 'moneroo', 'stripe', 'manual', 'admin'
  providerPaymentId: text('provider_payment_id').unique(),
  referenceId: text('reference_id').unique(),
  amount: integer('amount').notNull().default(0), // in currency base units (FCFA)
  currency: text('currency').notNull().default('XOF'),
  status: text('status').notNull().default('pending'), // 'pending', 'processing', 'success', 'failed', 'cancelled', 'refunded'
  paymentType: text('payment_type').notNull().default('subscription'), // 'subscription', 'credit_purchase', 'renewal'
  description: text('description'),
  metadata: jsonb('metadata'),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

// Relations Definitions
export const usersRelations = relations(users, ({ many, one }) => ({
  documents: many(documents),
  sharedFlipbooks: many(shared_flipbooks),
  subscriptions: many(user_subscriptions),
  usagePeriods: many(usage_periods),
  usageStats: many(usage_stats),
  usageLogs: many(usage_logs),
  creditTransactions: many(api_credit_transactions),
  payments: many(payments),
  apiCredits: one(api_credits, {
    fields: [users.id],
    references: [api_credits.userId],
  }),
  planChangeLogs: many(plan_change_logs),
}));

export const apiCreditTransactionsRelations = relations(api_credit_transactions, ({ one }) => ({
  user: one(users, {
    fields: [api_credit_transactions.userId],
    references: [users.id],
  }),
}));

export const documentsRelations = relations(documents, ({ one }) => ({
  author: one(users, {
    fields: [documents.userId],
    references: [users.id],
  }),
}));

export const sharedFlipbooksRelations = relations(shared_flipbooks, ({ one }) => ({
  user: one(users, {
    fields: [shared_flipbooks.userId],
    references: [users.id],
  }),
}));

export const plansRelations = relations(plans, ({ many }) => ({
  subscriptions: many(user_subscriptions),
  changeLogs: many(plan_change_logs),
  payments: many(payments),
}));

export const userSubscriptionsRelations = relations(user_subscriptions, ({ one, many }) => ({
  user: one(users, {
    fields: [user_subscriptions.userId],
    references: [users.id],
  }),
  plan: one(plans, {
    fields: [user_subscriptions.planId],
    references: [plans.id],
  }),
  usagePeriods: many(usage_periods),
  usageLogs: many(usage_logs),
}));

export const usagePeriodsRelations = relations(usage_periods, ({ one, many }) => ({
  user: one(users, {
    fields: [usage_periods.userId],
    references: [users.id],
  }),
  subscription: one(user_subscriptions, {
    fields: [usage_periods.subscriptionId],
    references: [user_subscriptions.id],
  }),
  stats: many(usage_stats),
  logs: many(usage_logs),
}));

export const usageStatsRelations = relations(usage_stats, ({ one }) => ({
  user: one(users, {
    fields: [usage_stats.userId],
    references: [users.id],
  }),
  period: one(usage_periods, {
    fields: [usage_stats.periodId],
    references: [usage_periods.id],
  }),
}));

export const usageLogsRelations = relations(usage_logs, ({ one }) => ({
  user: one(users, {
    fields: [usage_logs.userId],
    references: [users.id],
  }),
  subscription: one(user_subscriptions, {
    fields: [usage_logs.subscriptionId],
    references: [user_subscriptions.id],
  }),
  period: one(usage_periods, {
    fields: [usage_logs.periodId],
    references: [usage_periods.id],
  }),
}));

export const apiCreditsRelations = relations(api_credits, ({ one }) => ({
  user: one(users, {
    fields: [api_credits.userId],
    references: [users.id],
  }),
}));

export const planChangeLogsRelations = relations(plan_change_logs, ({ one }) => ({
  plan: one(plans, {
    fields: [plan_change_logs.planId],
    references: [plans.id],
  }),
  adminUser: one(users, {
    fields: [plan_change_logs.adminUserId],
    references: [users.id],
  }),
}));

export const paymentsRelations = relations(payments, ({ one }) => ({
  user: one(users, {
    fields: [payments.userId],
    references: [users.id],
  }),
  plan: one(plans, {
    fields: [payments.planId],
    references: [plans.id],
  }),
}));

// --- Module: Formulaires et Inscriptions ---

export const form_categories = pgTable('form_categories', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  slug: text('slug').notNull(),
  description: text('description'),
  icon: text('icon').notNull().default('Folder'),
  isActive: boolean('is_active').notNull().default(true),
  displayOrder: integer('display_order').notNull().default(0),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
}, (table) => [
  unique('form_categories_slug_key').on(table.slug),
]);

export const form_templates = pgTable('form_templates', {
  id: text('id').primaryKey(),
  categoryId: text('category_id').notNull(),
  name: text('name').notNull(),
  slug: text('slug').notNull(),
  description: text('description').notNull(),
  thumbnail: text('thumbnail').notNull().default('FileText'),
  version: integer('version').notNull().default(1),
  configuration: jsonb('configuration').notNull(),
  customizationSchema: jsonb('customization_schema').notNull(),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
}, (table) => [
  unique('form_templates_slug_key').on(table.slug),
]);

export const forms = pgTable('forms', {
  id: text('id').primaryKey(),
  ownerId: integer('owner_id').notNull(),
  templateId: text('template_id').notNull(),
  templateVersion: integer('template_version').notNull().default(1),
  publicToken: text('public_token').notNull(),
  slug: text('slug').notNull(),
  title: text('title').notNull(),
  description: text('description'),
  organizationName: text('organization_name').notNull(),
  organizationLogo: text('organization_logo'),
  configurationSnapshot: jsonb('configuration_snapshot').notNull(),
  customizationValues: jsonb('customization_values').notNull(),
  status: text('status').notNull().default('draft'),
  startsAt: timestamp('starts_at', { withTimezone: true }),
  closesAt: timestamp('closes_at', { withTimezone: true }),
  maxSubmissions: integer('max_submissions'),
  viewsCount: integer('views_count').notNull().default(0),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  publishedAt: timestamp('published_at', { withTimezone: true }),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
}, (table) => [
  unique('forms_public_token_key').on(table.publicToken),
]);

export const form_submissions = pgTable('form_submissions', {
  id: text('id').primaryKey(),
  formId: text('form_id').notNull(),
  referenceNumber: text('reference_number').notNull(),
  candidateName: text('candidate_name').notNull(),
  candidateEmail: text('candidate_email'),
  candidatePhone: text('candidate_phone'),
  answers: jsonb('answers').notNull(),
  structureVersionSnapshot: jsonb('structure_version_snapshot'),
  status: text('status').notNull().default('Nouveau'),
  isComplete: boolean('is_complete').notNull().default(true),
  submittedAt: timestamp('submitted_at', { withTimezone: true }).defaultNow(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
}, (table) => [
  unique('form_submissions_reference_number_key').on(table.referenceNumber),
]);

export const submission_files = pgTable('submission_files', {
  id: text('id').primaryKey(),
  submissionId: text('submission_id').notNull(),
  fieldId: text('field_id').notNull(),
  fieldLabel: text('field_label').notNull(),
  storagePath: text('storage_path').notNull(),
  fileData: text('file_data').notNull(),
  originalFilename: text('original_filename').notNull(),
  mimeType: text('mime_type').notNull(),
  fileSize: integer('file_size').notNull(),
  checksumSha256: text('checksum_sha256'),
  storageProvider: text('storage_provider').notNull().default('postgres'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
});

export const form_submission_notes = pgTable('form_submission_notes', {
  id: serial('id').primaryKey(),
  submissionId: text('submission_id').notNull(),
  authorId: integer('author_id').notNull(),
  authorEmail: text('author_email'),
  content: text('content').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
});

export const form_submission_status_history = pgTable('form_submission_status_history', {
  id: serial('id').primaryKey(),
  submissionId: text('submission_id').notNull(),
  oldStatus: text('old_status'),
  newStatus: text('new_status').notNull(),
  changedBy: integer('changed_by'),
  changedByEmail: text('changed_by_email'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
});

export const form_draft_sessions = pgTable('form_draft_sessions', {
  id: text('id').primaryKey(),
  formId: text('form_id').notNull(),
  resumeTokenHash: text('resume_token_hash').notNull(),
  answers: jsonb('answers').notNull(),
  currentStep: integer('current_step').notNull().default(0),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
}, (table) => [
  unique('form_draft_sessions_resume_token_hash_key').on(table.resumeTokenHash),
]);

export const form_access_logs = pgTable('form_access_logs', {
  id: serial('id').primaryKey(),
  formId: text('form_id').notNull(),
  eventType: text('event_type').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
});

// --- Module: Marketplace d'Emplois et d'Opportunités ---

export const marketplace_categories = pgTable('marketplace_categories', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  slug: text('slug').notNull(),
  description: text('description'),
  icon: text('icon').notNull().default('Briefcase'),
  displayOrder: integer('display_order').notNull().default(0),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
}, (table) => [
  unique('marketplace_categories_slug_key').on(table.slug),
]);

export const marketplace_listings = pgTable('marketplace_listings', {
  id: text('id').primaryKey(),
  formId: text('form_id').notNull(),
  organizationId: integer('organization_id').notNull(),
  categoryId: text('category_id').notNull(),
  title: text('title').notNull(),
  slug: text('slug').notNull(),
  description: text('description').notNull(),
  missions: text('missions'),
  profileSought: text('profile_sought'),
  skills: text('skills'),
  conditions: text('conditions'),
  additionalInfo: text('additional_info'),
  location: text('location'),
  country: text('country').notNull().default('Bénin'),
  employmentType: text('employment_type'),
  companyName: text('company_name').notNull(),
  companyLogo: text('company_logo'),
  bannerImage: text('banner_image'),
  deadlineRaw: text('deadline_raw'),
  applicationDeadline: timestamp('application_deadline', { withTimezone: true }),
  startsAt: timestamp('starts_at', { withTimezone: true }),
  publishedAt: timestamp('published_at', { withTimezone: true }),
  visibility: text('visibility').notNull().default('private_link'),
  status: text('status').notNull().default('draft'),
  moderationStatus: text('moderation_status').notNull().default('pending'),
  moderationNotes: text('moderation_notes'),
  moderatedBy: integer('moderated_by'),
  moderatedAt: timestamp('moderated_at', { withTimezone: true }),
  isFeatured: boolean('is_featured').notNull().default(false),
  isSponsored: boolean('is_sponsored').notNull().default(false),
  viewsCount: integer('views_count').notNull().default(0),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
}, (table) => [
  unique('marketplace_listings_form_id_key').on(table.formId),
]);

export const marketplace_reports = pgTable('marketplace_reports', {
  id: text('id').primaryKey(),
  listingId: text('listing_id').notNull(),
  reporterFingerprint: text('reporter_fingerprint').notNull(),
  reporterEmail: text('reporter_email'),
  reason: text('reason').notNull(),
  description: text('description'),
  status: text('status').notNull().default('open'),
  reviewedBy: integer('reviewed_by'),
  reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
}, (table) => [
  unique('marketplace_reports_listing_id_reporter_fingerprint_key').on(table.listingId, table.reporterFingerprint),
]);

export const marketplace_view_dedup = pgTable('marketplace_view_dedup', {
  listingId: text('listing_id').notNull(),
  viewerFingerprint: text('viewer_fingerprint').notNull(),
  windowBucket: integer('window_bucket').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
}, (table) => [
  primaryKey({ columns: [table.listingId, table.viewerFingerprint, table.windowBucket] }),
]);

export const system_migration_backups = pgTable('system_migration_backups', {
  id: text('id').primaryKey(),
  label: text('label').notNull(),
  countsJson: jsonb('counts_json').notNull(),
  payloadJsonb: jsonb('payload_jsonb').notNull(),
  checksumSha256: text('checksum_sha256').notNull(),
  externalStorageUri: text('external_storage_uri'),
  retentionDays: integer('retention_days').notNull().default(365),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
});

// Isolated restoration verification tables (used by verifyBackupRestoreInIsolatedSchema)
export const backup_verify_forms = pgTable('backup_verify_forms', {
  verifyRunId: text('verify_run_id').notNull(),
  id: text('id').notNull(),
  ownerId: integer('owner_id').notNull(),
  publicToken: text('public_token').notNull(),
  title: text('title').notNull(),
  status: text('status').notNull(),
}, (table) => [
  primaryKey({ columns: [table.verifyRunId, table.id] }),
]);

export const backup_verify_form_submissions = pgTable('backup_verify_form_submissions', {
  verifyRunId: text('verify_run_id').notNull(),
  id: text('id').notNull(),
  formId: text('form_id').notNull(),
  referenceNumber: text('reference_number').notNull(),
  candidateName: text('candidate_name').notNull(),
}, (table) => [
  primaryKey({ columns: [table.verifyRunId, table.id] }),
]);

export const backup_verify_submission_files = pgTable('backup_verify_submission_files', {
  verifyRunId: text('verify_run_id').notNull(),
  id: text('id').notNull(),
  submissionId: text('submission_id').notNull(),
  originalFilename: text('original_filename').notNull(),
  fileSize: integer('file_size').notNull(),
  checksumSha256: text('checksum_sha256'),
}, (table) => [
  primaryKey({ columns: [table.verifyRunId, table.id] }),
]);

export const backup_verify_marketplace_listings = pgTable('backup_verify_marketplace_listings', {
  verifyRunId: text('verify_run_id').notNull(),
  id: text('id').notNull(),
  formId: text('form_id').notNull(),
  title: text('title').notNull(),
  status: text('status').notNull(),
  moderationStatus: text('moderation_status').notNull(),
}, (table) => [
  primaryKey({ columns: [table.verifyRunId, table.id] }),
]);

export const app_settings = pgTable('app_settings', {
  key: text('key').primaryKey(),
  value: jsonb('value').notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
});

export const organizations = pgTable('organizations', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  slug: text('slug').notNull(),
  representativeName: text('representative_name'),
  email: text('email'),
  phone: text('phone'),
  city: text('city').default('Cotonou'),
  country: text('country').default('Bénin'),
  ifuRcmNumber: text('ifu_rcm_number'),
  formattedAddress: text('formatted_address'),
  latitude: doublePrecision('latitude'),
  longitude: doublePrecision('longitude'),
  geolocationProvider: text('geolocation_provider'),
  verificationAttachments: jsonb('verification_attachments').notNull().default([]),
  sector: text('sector'),
  description: text('description'),
  website: text('website'),
  ownerUserId: integer('owner_user_id'),
  verificationStatus: text('verification_status').notNull().default('unverified'),
  adminNotes: text('admin_notes'),
  verifiedBy: integer('verified_by'),
  verifiedAt: timestamp('verified_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
}, (table) => [
  unique('organizations_slug_key').on(table.slug),
]);

export const organization_members = pgTable('organization_members', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').notNull(),
  userId: integer('user_id'),
  memberEmail: text('member_email').notNull(),
  memberRole: text('member_role').notNull().default('publisher'),
  status: text('status').notNull().default('active'),
  addedBy: integer('added_by'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
}, (table) => [
  unique('organization_members_organization_id_member_email_key').on(table.organizationId, table.memberEmail),
]);

export const organization_verification_requests = pgTable('organization_verification_requests', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id'),
  organizationName: text('organization_name').notNull(),
  representativeName: text('representative_name').notNull(),
  city: text('city').notNull(),
  country: text('country').notNull().default('Bénin'),
  email: text('email').notNull(),
  phone: text('phone').notNull(),
  ifuRcmNumber: text('ifu_rcm_number'),
  formattedAddress: text('formatted_address'),
  latitude: doublePrecision('latitude'),
  longitude: doublePrecision('longitude'),
  geolocationProvider: text('geolocation_provider'),
  whatsappNotifiedAt: timestamp('whatsapp_notified_at', { withTimezone: true }),
  verificationAttachments: jsonb('verification_attachments').notNull().default([]),
  sector: text('sector'),
  description: text('description'),
  website: text('website'),
  userId: integer('user_id'),
  status: text('status').notNull().default('pending'),
  adminNotes: text('admin_notes'),
  reviewedBy: integer('reviewed_by'),
  reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
});

// --- Module: Quiz Autonome, Intelligent et Partageable (100% Sans IA) ---

export const quiz_source_documents = pgTable('quiz_source_documents', {
  id: text('id').primaryKey(),
  userId: integer('user_id').notNull(),
  originDocumentId: text('origin_document_id'),
  originalFilename: text('original_filename').notNull(),
  mimeType: text('mime_type').notNull(),
  fileSize: integer('file_size').notNull().default(0),
  extractedText: text('extracted_text').notNull(),
  structuredSectionsJson: jsonb('structured_sections_json').notNull().default([]),
  pageCount: integer('page_count').notNull().default(1),
  usedOcr: boolean('used_ocr').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
});

export const quizzes = pgTable('quizzes', {
  id: text('id').primaryKey(),
  ownerId: integer('owner_id').notNull(),
  sourceDocumentId: text('source_document_id'),
  slug: text('slug').notNull(),
  title: text('title').notNull(),
  description: text('description').notNull().default(''),
  difficulty: text('difficulty').notNull().default('medium'), // 'easy' | 'medium' | 'hard'
  questionTypeMode: text('question_type_mode').notNull().default('mixed'), // 'mcq' | 'mcq_multiple' | 'true_false' | 'short_answer' | 'mixed'
  answerMode: text('answer_mode').notNull().default('evaluation'), // 'evaluation' | 'demonstration'
  requestedQuestionCount: integer('requested_question_count').notNull().default(10),
  timeLimitMinutes: integer('time_limit_minutes'),
  shuffleQuestions: boolean('shuffle_questions').notNull().default(false),
  showExplanations: boolean('show_explanations').notNull().default(true),
  showLeaderboard: boolean('show_leaderboard').notNull().default(true),
  status: text('status').notNull().default('draft'), // 'draft' | 'published' | 'archived'
  currentPublishedVersion: integer('current_published_version').notNull().default(0),
  viewsCount: integer('views_count').notNull().default(0),
  participationsCount: integer('participations_count').notNull().default(0),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  publishedAt: timestamp('published_at', { withTimezone: true }),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
}, (table) => [
  unique('quizzes_slug_key').on(table.slug),
]);

export const quiz_questions = pgTable('quiz_questions', {
  id: text('id').primaryKey(),
  quizId: text('quiz_id').notNull(),
  position: integer('position').notNull().default(0),
  questionType: text('question_type').notNull().default('mcq'), // 'mcq' | 'mcq_multiple' | 'true_false' | 'short_answer'
  prompt: text('prompt').notNull(),
  hint: text('hint').notNull().default(''),
  explanation: text('explanation').notNull().default(''),
  correctAnswerText: text('correct_answer_text').notNull().default(''),
  sourceExcerpt: text('source_excerpt').notNull().default(''),
  sourceReference: text('source_reference').notNull().default(''),
  confidenceScore: integer('confidence_score').notNull().default(80),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
});

export const quiz_options = pgTable('quiz_options', {
  id: text('id').primaryKey(),
  questionId: text('question_id').notNull(),
  position: integer('position').notNull().default(0),
  optionText: text('option_text').notNull(),
  isCorrect: boolean('is_correct').notNull().default(false),
});

export const quiz_published_versions = pgTable('quiz_published_versions', {
  id: text('id').primaryKey(),
  quizId: text('quiz_id').notNull(),
  versionNumber: integer('version_number').notNull().default(1),
  snapshotJson: jsonb('snapshot_json').notNull(),
  publishedAt: timestamp('published_at', { withTimezone: true }).defaultNow(),
});

export const quiz_sessions = pgTable('quiz_sessions', {
  id: text('id').primaryKey(),
  quizId: text('quiz_id').notNull(),
  publishedVersionNumber: integer('published_version_number').notNull().default(1),
  participantName: text('participant_name'),
  participantFingerprint: text('participant_fingerprint'),
  status: text('status').notNull().default('in_progress'), // 'in_progress' | 'completed'
  score: integer('score').notNull().default(0),
  totalQuestions: integer('total_questions').notNull().default(0),
  skippedCount: integer('skipped_count').notNull().default(0),
  isDemo: boolean('is_demo').notNull().default(false),
  percentage: doublePrecision('percentage').notNull().default(0),
  durationSeconds: integer('duration_seconds').notNull().default(0),
  startedAt: timestamp('started_at', { withTimezone: true }).defaultNow(),
  completedAt: timestamp('completed_at', { withTimezone: true }),
});

export const quiz_answers = pgTable('quiz_answers', {
  id: text('id').primaryKey(),
  sessionId: text('session_id').notNull(),
  questionId: text('question_id').notNull(),
  selectedOptionId: text('selected_option_id'),
  submittedText: text('submitted_text'),
  isCorrect: boolean('is_correct').notNull().default(false),
  answeredAt: timestamp('answered_at', { withTimezone: true }).defaultNow(),
});

export const quiz_conversion_events = pgTable('quiz_conversion_events', {
  id: serial('id').primaryKey(),
  quizId: text('quiz_id').notNull(),
  sessionId: text('session_id'),
  eventType: text('event_type').notNull(), // 'cta_clicked' | 'signup_completed' | 'first_quiz_created'
  convertedUserId: integer('converted_user_id'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
});

// ============================================================================
// MODULE: APPRENTISSAGE — GUIDE D'ÉTUDE & CARTES MÉMOIRE (100% SANS IA)
// ============================================================================

export const study_guides = pgTable('study_guides', {
  id: text('id').primaryKey(),
  ownerId: integer('owner_id').notNull(),
  sourceDocumentId: text('source_document_id'),
  title: text('title').notNull(),
  presentation: text('presentation').notNull().default(''),
  executiveSummary: text('executive_summary').notNull().default(''),
  essentialConceptsJson: jsonb('essential_concepts_json').notNull().default([]),
  definitionsJson: jsonb('definitions_json').notNull().default([]),
  numbersDatesJson: jsonb('numbers_dates_json').notNull().default([]),
  proceduresJson: jsonb('procedures_json').notNull().default([]),
  memorizationPointsJson: jsonb('memorization_points_json').notNull().default([]),
  finalSynthesis: text('final_synthesis').notNull().default(''),
  language: text('language').notNull().default('fr'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
});

export const study_guide_sections = pgTable('study_guide_sections', {
  id: text('id').primaryKey(),
  guideId: text('guide_id').notNull(),
  position: integer('position').notNull().default(0),
  sectionReference: text('section_reference').notNull().default('Section 1'),
  heading: text('heading').notNull(),
  summary: text('summary').notNull().default(''),
  keyPointsJson: jsonb('key_points_json').notNull().default([]),
  sourceExcerpt: text('source_excerpt').notNull().default(''),
});

export const flashcard_decks = pgTable('flashcard_decks', {
  id: text('id').primaryKey(),
  ownerId: integer('owner_id').notNull(),
  sourceDocumentId: text('source_document_id'),
  studyGuideId: text('study_guide_id'),
  title: text('title').notNull(),
  description: text('description').notNull().default(''),
  difficulty: text('difficulty').notNull().default('medium'),
  language: text('language').notNull().default('fr'),
  cardCount: integer('card_count').notNull().default(0),
  masteredCount: integer('mastered_count').notNull().default(0),
  learningCount: integer('learning_count').notNull().default(0),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
});

export const flashcards = pgTable('flashcards', {
  id: text('id').primaryKey(),
  deckId: text('deck_id').notNull(),
  position: integer('position').notNull().default(0),
  frontPrompt: text('front_prompt').notNull(),
  backAnswer: text('back_answer').notNull(),
  category: text('category').notNull().default('concept'),
  sourceReference: text('source_reference').notNull().default(''),
  sourceExcerpt: text('source_excerpt').notNull().default(''),
  difficulty: text('difficulty').notNull().default('medium'),
  masteryStatus: text('mastery_status').notNull().default('unseen'), // 'unseen' | 'learning' | 'mastered'
  reviewCount: integer('review_count').notNull().default(0),
  correctStreak: integer('correct_streak').notNull().default(0),
  nextReviewAt: timestamp('next_review_at', { withTimezone: true }),
  lastReviewedAt: timestamp('last_reviewed_at', { withTimezone: true }),
});

export const flashcard_reviews = pgTable('flashcard_reviews', {
  id: serial('id').primaryKey(),
  deckId: text('deck_id').notNull(),
  cardId: text('card_id').notNull(),
  userId: integer('user_id').notNull(),
  rating: text('rating').notNull(), // 'learning' ('Pas encore') | 'mastered' ('Maîtrisé')
  reviewedAt: timestamp('reviewed_at', { withTimezone: true }).defaultNow(),
});

// ============================================================================
// MODULE: HISTORIQUE DES DOCUMENTS IMPORTÉS, AUDIOS ET TRADUCTIONS
// ============================================================================

export const translation_history = pgTable('translation_history', {
  id: text('id').primaryKey(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  sourceType: text('source_type').notNull().default('document'), // 'document' | 'audio' | 'voice'
  title: text('title').notNull(),
  originalFilename: text('original_filename').notNull(),
  fileFormat: text('file_format').notNull().default('TXT'),
  originalSizeBytes: integer('original_size_bytes').notNull().default(0),
  compressedSizeBytes: integer('compressed_size_bytes').notNull().default(0),
  pageCount: integer('page_count').notNull().default(1),
  sourceLang: text('source_lang').notNull().default('fr'),
  compressedSourceJson: jsonb('compressed_source_json').notNull(),
  compressedAudioJson: jsonb('compressed_audio_json'),
  translationsJson: jsonb('translations_json').notNull().default([]),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
});

// ============================================================================
// MODULE: SIMPLIFY ÉVALUATION (EXAMENS, PROGRAMMATION, COMPOSITION, CORRECTION)
// ============================================================================

export const evaluations = pgTable('evaluations', {
  id: text('id').primaryKey(),
  ownerId: integer('owner_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  publicToken: text('public_token').notNull(),
  title: text('title').notNull(),
  description: text('description').notNull().default(''),
  subject: text('subject').notNull().default(''),
  classGroup: text('class_group').notNull().default(''),
  sourceDocumentId: text('source_document_id'),
  status: text('status').notNull().default('draft'), // 'draft' | 'scheduled' | 'open' | 'closed' | 'archived'
  timezone: text('timezone').notNull().default('Africa/Porto-Novo'),
  timingMode: text('timing_mode').notNull().default('individual_duration'), // 'individual_duration' | 'common_end'
  scheduledDate: text('scheduled_date'), // YYYY-MM-DD
  startTime: text('start_time'), // HH:MM
  endTime: text('end_time'), // HH:MM
  durationMinutes: integer('duration_minutes').notNull().default(60),
  scheduledStartAt: timestamp('scheduled_start_at', { withTimezone: true }),
  scheduledEndAt: timestamp('scheduled_end_at', { withTimezone: true }),
  maxAttempts: integer('max_attempts').notNull().default(1),
  maxScore: doublePrecision('max_score').notNull().default(20),
  passingScore: doublePrecision('passing_score').notNull().default(10),
  coefficient: doublePrecision('coefficient').notNull().default(1),
  roundingRule: text('rounding_rule').notNull().default('0.25'), // '0.01' | '0.25' | '0.5' | '1'
  mentionsConfigJson: jsonb('mentions_config_json').notNull().default([]),
  accessMode: text('access_mode').notNull().default('free'), // 'free' | 'access_code' | 'allowed_list'
  accessCodeHash: text('access_code_hash'),
  allowedCandidatesJson: jsonb('allowed_candidates_json').notNull().default([]),
  candidateFieldsConfigJson: jsonb('candidate_fields_config_json').notNull().default({}),
  resultsPublishMode: text('results_publish_mode').notNull().default('manual'), // 'immediate' | 'manual' | 'scheduled'
  resultsPublishAt: timestamp('results_publish_at', { withTimezone: true }),
  resultsPublished: boolean('results_published').notNull().default(false),
  showCorrectAnswers: boolean('show_correct_answers').notNull().default(true),
  shuffleQuestions: boolean('shuffle_questions').notNull().default(false),
  shuffleChoices: boolean('shuffle_choices').notNull().default(false),
  versionCount: integer('version_count').notNull().default(1),
  versionsJson: jsonb('versions_json').notNull().default([]),
  templateId: text('template_id'),
  templateSnapshotJson: jsonb('template_snapshot_json').default({}),
  publishedSnapshotJson: jsonb('published_snapshot_json'),
  publishedAt: timestamp('published_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
}, (table) => [
  unique('evaluations_public_token_key').on(table.publicToken),
  index('idx_evaluations_owner_updated').on(table.ownerId, table.updatedAt),
]);

export const evaluation_questions = pgTable('evaluation_questions', {
  id: text('id').primaryKey(),
  evaluationId: text('evaluation_id').references(() => evaluations.id, { onDelete: 'cascade' }).notNull(),
  position: integer('position').notNull().default(0),
  questionType: text('question_type').notNull().default('qcu'),
  prompt: text('prompt').notNull(),
  points: doublePrecision('points').notNull().default(1),
  difficulty: text('difficulty').notNull().default('medium'), // 'easy' | 'medium' | 'hard'
  subject: text('subject').notNull().default(''),
  chapter: text('chapter').notNull().default(''),
  classLevel: text('class_level').notNull().default(''),
  sourceType: text('source_type').notNull().default('manual'), // 'document' | 'quiz' | 'bank' | 'manual'
  sourceReference: text('source_reference').notNull().default(''),
  sourceExcerpt: text('source_excerpt').notNull().default(''),
  explanation: text('explanation').notNull().default(''),
  requiresManualGrading: boolean('requires_manual_grading').notNull().default(false),
  structureJson: jsonb('structure_json').notNull().default({}),
  mediaUrl: text('media_url'),
  mediaCaption: text('media_caption'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
}, (table) => [
  index('idx_eval_questions_eval_pos').on(table.evaluationId, table.position),
]);

export const evaluation_choices = pgTable('evaluation_choices', {
  id: text('id').primaryKey(),
  questionId: text('question_id').references(() => evaluation_questions.id, { onDelete: 'cascade' }).notNull(),
  position: integer('position').notNull().default(0),
  choiceText: text('choice_text').notNull(),
  isCorrect: boolean('is_correct').notNull().default(false),
  matchTarget: text('match_target'),
  weight: doublePrecision('weight').notNull().default(1),
}, (table) => [
  index('idx_eval_choices_question_pos').on(table.questionId, table.position),
]);

export const evaluation_candidates = pgTable('evaluation_candidates', {
  id: text('id').primaryKey(),
  evaluationId: text('evaluation_id').references(() => evaluations.id, { onDelete: 'cascade' }).notNull(),
  lastName: text('last_name').notNull(),
  firstName: text('first_name').notNull(),
  matricule: text('matricule'),
  email: text('email'),
  phone: text('phone'),
  classGroup: text('class_group'),
  customFieldsJson: jsonb('custom_fields_json').notNull().default({}),
  whatsappOptIn: boolean('whatsapp_opt_in').notNull().default(false),
  fingerprint: text('fingerprint').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
}, (table) => [
  index('idx_eval_candidates_eval').on(table.evaluationId, table.fingerprint),
]);

export const evaluation_attempts = pgTable('evaluation_attempts', {
  id: text('id').primaryKey(),
  evaluationId: text('evaluation_id').references(() => evaluations.id, { onDelete: 'cascade' }).notNull(),
  candidateId: text('candidate_id').references(() => evaluation_candidates.id, { onDelete: 'cascade' }).notNull(),
  attemptToken: text('attempt_token').notNull(),
  attemptNumber: integer('attempt_number').notNull().default(1),
  versionCode: text('version_code').notNull().default('V1'),
  questionOrderJson: jsonb('question_order_json').notNull().default([]),
  status: text('status').notNull().default('in_progress'), // 'in_progress' | 'submitted' | 'auto_submitted' | 'locked'
  startedAt: timestamp('started_at', { withTimezone: true }).defaultNow().notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  lastSavedAt: timestamp('last_saved_at', { withTimezone: true }).defaultNow(),
  submittedAt: timestamp('submitted_at', { withTimezone: true }),
  autoSubmitted: boolean('auto_submitted').notNull().default(false),
  flaggedQuestionIdsJson: jsonb('flagged_question_ids_json').notNull().default([]),
  reminderEventsJson: jsonb('reminder_events_json').notNull().default([]),
  clientOfflineSyncCount: integer('client_offline_sync_count').notNull().default(0),
}, (table) => [
  unique('evaluation_attempts_token_key').on(table.attemptToken),
  index('idx_eval_attempts_eval_cand').on(table.evaluationId, table.candidateId),
]);

export const evaluation_answers = pgTable('evaluation_answers', {
  id: text('id').primaryKey(),
  attemptId: text('attempt_id').references(() => evaluation_attempts.id, { onDelete: 'cascade' }).notNull(),
  questionId: text('question_id').notNull(),
  answerPayloadJson: jsonb('answer_payload_json').notNull().default({}),
  isAutoGraded: boolean('is_auto_graded').notNull().default(false),
  isCorrect: boolean('is_correct'),
  awardedPoints: doublePrecision('awarded_points'),
  maxPoints: doublePrecision('max_points').notNull().default(1),
  manualPoints: doublePrecision('manual_points'),
  teacherComment: text('teacher_comment').notNull().default(''),
  gradedByUserId: integer('graded_by_user_id'),
  gradedAt: timestamp('graded_at', { withTimezone: true }),
  savedAt: timestamp('saved_at', { withTimezone: true }).defaultNow(),
}, (table) => [
  unique('eval_answers_attempt_question_key').on(table.attemptId, table.questionId),
  index('idx_eval_answers_attempt').on(table.attemptId),
]);

export const evaluation_results = pgTable('evaluation_results', {
  id: text('id').primaryKey(),
  evaluationId: text('evaluation_id').references(() => evaluations.id, { onDelete: 'cascade' }).notNull(),
  attemptId: text('attempt_id').references(() => evaluation_attempts.id, { onDelete: 'cascade' }).notNull(),
  candidateId: text('candidate_id').references(() => evaluation_candidates.id, { onDelete: 'cascade' }).notNull(),
  rawScore: doublePrecision('raw_score').notNull().default(0),
  rawMaxScore: doublePrecision('raw_max_score').notNull().default(0),
  scaledScore: doublePrecision('scaled_score').notNull().default(0),
  maxScore: doublePrecision('max_score').notNull().default(20),
  percentage: doublePrecision('percentage').notNull().default(0),
  mention: text('mention').notNull().default(''),
  passed: boolean('passed').notNull().default(false),
  gradingStatus: text('grading_status').notNull().default('provisional'), // 'provisional' | 'pending_manual_grading' | 'validated'
  teacherGlobalFeedback: text('teacher_global_feedback').notNull().default(''),
  isPublishedToCandidate: boolean('is_published_to_candidate').notNull().default(false),
  validatedByUserId: integer('validated_by_user_id'),
  validatedAt: timestamp('validated_at', { withTimezone: true }),
  publishedAt: timestamp('published_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
}, (table) => [
  unique('eval_results_attempt_key').on(table.attemptId),
  index('idx_eval_results_eval').on(table.evaluationId),
]);

export const evaluation_notifications = pgTable('evaluation_notifications', {
  id: text('id').primaryKey(),
  evaluationId: text('evaluation_id').references(() => evaluations.id, { onDelete: 'cascade' }).notNull(),
  candidateId: text('candidate_id').references(() => evaluation_candidates.id, { onDelete: 'cascade' }),
  attemptId: text('attempt_id'),
  channel: text('channel').notNull(), // 'email' | 'whatsapp'
  recipient: text('recipient').notNull(),
  subject: text('subject').notNull().default(''),
  messageBody: text('message_body').notNull().default(''),
  status: text('status').notNull().default('pending'), // 'pending' | 'sent' | 'delivered' | 'failed' | 'unconfigured'
  providerName: text('provider_name').notNull().default(''),
  providerMessageId: text('provider_message_id'),
  errorMessage: text('error_message'),
  sentAt: timestamp('sent_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
}, (table) => [
  index('idx_eval_notifications_eval').on(table.evaluationId, table.createdAt),
]);

export const evaluation_question_bank = pgTable('evaluation_question_bank', {
  id: text('id').primaryKey(),
  ownerId: integer('owner_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  questionType: text('question_type').notNull().default('qcu'),
  prompt: text('prompt').notNull(),
  points: doublePrecision('points').notNull().default(1),
  difficulty: text('difficulty').notNull().default('medium'),
  subject: text('subject').notNull().default(''),
  chapter: text('chapter').notNull().default(''),
  classLevel: text('class_level').notNull().default(''),
  sourceDocumentId: text('source_document_id'),
  sourceReference: text('source_reference').notNull().default(''),
  explanation: text('explanation').notNull().default(''),
  requiresManualGrading: boolean('requires_manual_grading').notNull().default(false),
  structureJson: jsonb('structure_json').notNull().default({}),
  choicesJson: jsonb('choices_json').notNull().default([]),
  mediaUrl: text('media_url'),
  mediaCaption: text('media_caption'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
}, (table) => [
  index('idx_eval_qbank_owner').on(table.ownerId, table.subject, table.difficulty),
]);

export const evaluation_audit_logs = pgTable('evaluation_audit_logs', {
  id: serial('id').primaryKey(),
  evaluationId: text('evaluation_id').notNull(),
  attemptId: text('attempt_id'),
  questionId: text('question_id'),
  actorUserId: integer('actor_user_id'),
  actorEmail: text('actor_email'),
  action: text('action').notNull(),
  previousValueJson: jsonb('previous_value_json'),
  newValueJson: jsonb('new_value_json'),
  reason: text('reason').notNull().default(''),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
}, (table) => [
  index('idx_eval_audit_eval').on(table.evaluationId, table.createdAt),
]);

export const evaluation_templates = pgTable('evaluation_templates', {
  id: text('id').primaryKey(),
  ownerId: integer('owner_id').references(() => users.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  category: text('category').notNull().default('category_e_complete_exams'),
  icon: text('icon').notNull().default('📄'),
  educationLevel: text('education_level').notNull().default('all'),
  defaultQuestionCount: integer('default_question_count').notNull().default(10),
  defaultDurationMinutes: integer('default_duration_minutes').notNull().default(60),
  defaultMaxScore: doublePrecision('default_max_score').notNull().default(20),
  defaultDifficulty: text('default_difficulty').notNull().default('intermediate'),
  difficultyDistribution: text('difficulty_distribution').notNull().default('balanced'),
  generalInstructions: text('general_instructions').notNull().default(''),
  printStyle: text('print_style').notNull().default('classic_framed'),
  headerConfigJson: jsonb('header_config_json').notNull().default({}),
  sectionsJson: jsonb('sections_json').notNull().default([]),
  isSystem: boolean('is_system').notNull().default(false),
  isShared: boolean('is_shared').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
}, (table) => [
  index('idx_eval_templates_owner').on(table.ownerId, table.updatedAt),
]);

export const evaluation_template_sections = pgTable('evaluation_template_sections', {
  id: text('id').primaryKey(),
  templateId: text('template_id').references(() => evaluation_templates.id, { onDelete: 'cascade' }).notNull(),
  position: integer('position').notNull().default(0),
  title: text('title').notNull(),
  instructions: text('instructions').notNull().default(''),
  questionType: text('question_type').notNull().default('qcu'),
  subVariant: text('sub_variant').notNull().default('standard'),
  questionCount: integer('question_count').notNull().default(5),
  pointsPerQuestion: doublePrecision('points_per_question').notNull().default(1),
  totalPoints: doublePrecision('total_points').notNull().default(5),
  difficulty: text('difficulty').notNull().default('medium'),
}, (table) => [
  index('idx_eval_tpl_sections_tpl_pos').on(table.templateId, table.position),
]);

export const evaluation_template_favorites = pgTable('evaluation_template_favorites', {
  ownerId: integer('owner_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  templateId: text('template_id').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
}, (table) => [
  primaryKey({ columns: [table.ownerId, table.templateId] }),
  index('idx_eval_tpl_fav_owner').on(table.ownerId),
]);

// ──────────────────────────────────────────────────────────────────────────────
// Simplify Live — Persistent Meetings, Participants, Meeting Collaborators & Audit
// Strictly scoped to meetings only (completely independent from Admin Collaborators)
// ──────────────────────────────────────────────────────────────────────────────

export const live_meetings = pgTable('live_meetings', {
  sessionId: text('session_id').primaryKey(),
  ownerUserId: integer('owner_user_id').references(() => users.id, { onDelete: 'set null' }),
  ownerUid: text('owner_uid').notNull(),
  ownerEmail: text('owner_email').notNull().default(''),
  organizerName: text('organizer_name').notNull().default('Organisateur'),
  title: text('title').notNull().default('Réunion bilingue'),
  description: text('description').notNull().default(''),
  guestToken: text('guest_token').notNull(),
  hostKey: text('host_key').notNull(),
  timezone: text('timezone').notNull().default('Africa/Porto-Novo'),
  schedulingMethod: text('scheduling_method').notNull().default('immediate'),
  isScheduled: boolean('is_scheduled').notNull().default(false),
  scheduledDate: text('scheduled_date'),
  startTime: text('start_time'),
  endTime: text('end_time'),
  durationMinutes: integer('duration_minutes'),
  scheduledStartAt: timestamp('scheduled_start_at', { withTimezone: true }),
  scheduledEndAt: timestamp('scheduled_end_at', { withTimezone: true }),
  status: text('status').notNull().default('LIVE'), // 'SCHEDULED' | 'OPEN' | 'LIVE' | 'ENDED' | 'CANCELLED'
  accessMode: text('access_mode').notNull().default('open'), // 'open' | 'waiting_room'
  entriesLocked: boolean('entries_locked').notNull().default(false),
  speakRequestsEnabled: boolean('speak_requests_enabled').notNull().default(true),
  allMicsMuted: boolean('all_mics_muted').notNull().default(false),
  moderationMode: text('moderation_mode').notNull().default('free'), // 'free' | 'moderated'
  userLang: text('user_lang').notNull().default('fr'),
  interlocutorLang: text('interlocutor_lang').notNull().default('en'),
  settingsJson: jsonb('settings_json').notNull().default({}),
  turnsJson: jsonb('turns_json').notNull().default([]),
  participantCount: integer('participant_count').notNull().default(0),
  startedAt: timestamp('started_at', { withTimezone: true }),
  endedAt: timestamp('ended_at', { withTimezone: true }),
  endedReason: text('ended_reason'),
  lastActivityAt: timestamp('last_activity_at', { withTimezone: true }).defaultNow(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
}, (table) => [
  index('idx_live_meetings_owner_uid').on(table.ownerUid, table.createdAt),
  index('idx_live_meetings_owner_status').on(table.ownerUid, table.status),
]);

export const live_meeting_participants = pgTable('live_meeting_participants', {
  id: text('id').primaryKey(),
  sessionId: text('session_id').references(() => live_meetings.sessionId, { onDelete: 'cascade' }).notNull(),
  participantId: text('participant_id').notNull(),
  firebaseUid: text('firebase_uid'),
  userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
  displayName: text('display_name').notNull().default('Participant'),
  spokenLang: text('spoken_lang').notNull().default('fr'),
  targetLang: text('target_lang').notNull().default('en'),
  meetingRole: text('meeting_role').notNull().default('participant'), // 'organizer' | 'collaborator' | 'participant'
  micAllowed: boolean('mic_allowed').notNull().default(true),
  micState: text('mic_state').notNull().default('idle'),
  speakRequestStatus: text('speak_request_status').notNull().default('none'), // 'none' | 'pending' | 'approved' | 'rejected' | 'cancelled'
  connected: boolean('connected').notNull().default(false),
  joinedAt: timestamp('joined_at', { withTimezone: true }).defaultNow(),
  lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).defaultNow(),
  leftAt: timestamp('left_at', { withTimezone: true }),
}, (table) => [
  unique('live_meeting_participants_session_pid_key').on(table.sessionId, table.participantId),
  index('idx_live_meeting_participants_session').on(table.sessionId),
]);

export const live_meeting_collaborators = pgTable('live_meeting_collaborators', {
  id: text('id').primaryKey(),
  sessionId: text('session_id').references(() => live_meetings.sessionId, { onDelete: 'cascade' }).notNull(),
  participantId: text('participant_id').notNull(),
  firebaseUid: text('firebase_uid'),
  userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
  displayName: text('display_name').notNull().default('Collaborateur'),
  email: text('email'),
  permissionsJson: jsonb('permissions_json').notNull().default([]),
  grantedByUid: text('granted_by_uid').notNull(),
  status: text('status').notNull().default('active'), // 'active' | 'revoked'
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
}, (table) => [
  unique('live_meeting_collaborators_session_pid_key').on(table.sessionId, table.participantId),
  index('idx_live_meeting_collaborators_session').on(table.sessionId, table.status),
]);

export const live_meeting_audit_logs = pgTable('live_meeting_audit_logs', {
  id: text('id').primaryKey(),
  sessionId: text('session_id').references(() => live_meetings.sessionId, { onDelete: 'cascade' }).notNull(),
  actorUid: text('actor_uid'),
  actorParticipantId: text('actor_participant_id'),
  actorRole: text('actor_role').notNull().default('organizer'),
  targetParticipantId: text('target_participant_id'),
  action: text('action').notNull(),
  detailsJson: jsonb('details_json').notNull().default({}),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
}, (table) => [
  index('idx_live_meeting_audit_session').on(table.sessionId, table.createdAt),
]);

// ──────────────────────────────────────────────────────────────────────────────
// Simplify Global Admin — Administrative Collaborators & Audit Trail
// Strictly separated from Meeting Collaborators (ZERO shared permissions/tables)
// ──────────────────────────────────────────────────────────────────────────────

export const admin_collaborators = pgTable('admin_collaborators', {
  id: text('id').primaryKey(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
  firebaseUid: text('firebase_uid'),
  email: text('email').notNull(),
  fullName: text('full_name').notNull(),
  rolePreset: text('role_preset').notNull().default('custom'),
  permissionsJson: jsonb('permissions_json').notNull().default([]),
  status: text('status').notNull().default('invited'), // 'invited' | 'active' | 'suspended' | 'revoked'
  inviteTokenHash: text('invite_token_hash'),
  inviteExpiresAt: timestamp('invite_expires_at', { withTimezone: true }),
  createdByUid: text('created_by_uid').notNull(),
  createdByEmail: text('created_by_email').notNull().default(''),
  lastActivityAt: timestamp('last_activity_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
}, (table) => [
  unique('admin_collaborators_email_key').on(table.email),
  index('idx_admin_collaborators_uid').on(table.firebaseUid),
  index('idx_admin_collaborators_status').on(table.status),
]);

export const admin_collaborator_audit_logs = pgTable('admin_collaborator_audit_logs', {
  id: text('id').primaryKey(),
  actorUid: text('actor_uid').notNull(),
  actorEmail: text('actor_email').notNull().default(''),
  actorType: text('actor_type').notNull().default('primary_admin'), // 'primary_admin' | 'admin_collaborator'
  targetCollaboratorId: text('target_collaborator_id'),
  targetEmail: text('target_email'),
  action: text('action').notNull(),
  detailsJson: jsonb('details_json').notNull().default({}),
  result: text('result').notNull().default('success'), // 'success' | 'denied' | 'error'
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
}, (table) => [
  index('idx_admin_collab_audit_created').on(table.createdAt),
  index('idx_admin_collab_audit_target').on(table.targetCollaboratorId),
]);

// ============================================================================
// SIMPLIFY STUDIO DOCUMENTAIRE (STRICTLY ISOLATED TABLES)
// ============================================================================

export const studio_documentaire_templates = pgTable('studio_documentaire_templates', {
  id: text('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  category: text('category').notNull(),
  shortDescription: text('short_description').notNull().default(''),
  detailedDescription: text('detailed_description').notNull().default(''),
  iconEmoji: text('icon_emoji').notNull().default('📘'),
  defaultPages: integer('default_pages').notNull().default(25),
  minPages: integer('min_pages').notNull().default(5),
  maxPages: integer('max_pages').notNull().default(120),
  supportsCalculations: boolean('supports_calculations').notNull().default(false),
  calculationTypesJson: jsonb('calculation_types_json').notNull().default([]),
  defaultBibliographyStyle: text('default_bibliography_style').notNull().default('APA'),
  defaultVisualStyle: text('default_visual_style').notNull().default('professionnel'),
  recommendedWebResearch: boolean('recommended_web_research').notNull().default(true),
  defaultOutlineJson: jsonb('default_outline_json').notNull().default([]),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
});

export const studio_documentaire_template_fields = pgTable('studio_documentaire_template_fields', {
  id: text('id').primaryKey(),
  templateId: text('template_id')
    .notNull()
    .references(() => studio_documentaire_templates.id, { onDelete: 'cascade' }),
  fieldKey: text('field_key').notNull(),
  label: text('label').notNull(),
  fieldType: text('field_type').notNull().default('text'),
  sectionGroup: text('section_group').notNull().default('Général'),
  placeholder: text('placeholder').notNull().default(''),
  helpText: text('help_text').notNull().default(''),
  required: boolean('required').notNull().default(false),
  optionsJson: jsonb('options_json').notNull().default([]),
  allowStatusSelection: boolean('allow_status_selection').notNull().default(true),
  defaultValue: text('default_value').notNull().default(''),
  orderIndex: integer('order_index').notNull().default(0),
}, (table) => [
  unique('studio_doc_tpl_fields_tpl_key').on(table.templateId, table.fieldKey),
]);

export const studio_documentaire_projects = pgTable('studio_documentaire_projects', {
  id: text('id').primaryKey(),
  ownerUserId: integer('owner_user_id').notNull(),
  ownerUid: text('owner_uid').notNull(),
  ownerEmail: text('owner_email').notNull().default(''),
  title: text('title').notNull(),
  subtitle: text('subtitle').notNull().default(''),
  templateId: text('template_id').notNull(),
  category: text('category').notNull().default('Autres'),
  language: text('language').notNull().default('fr'),
  targetPages: integer('target_pages').notNull().default(20),
  productionMode: text('production_mode').notNull().default('professionnel'),
  aiProvider: text('ai_provider').notNull().default('auto'),
  bibliographyStyle: text('bibliography_style').notNull().default('APA'),
  visualStyle: text('visual_style').notNull().default('professionnel'),
  webResearchEnabled: boolean('web_research_enabled').notNull().default(true),
  status: text('status').notNull().default('draft'),
  progressPercent: integer('progress_percent').notNull().default(0),
  wordCount: integer('word_count').notNull().default(0),
  estimatedPages: integer('estimated_pages').notNull().default(0),
  metadataJson: jsonb('metadata_json').notNull().default({}),
  memoryJson: jsonb('memory_json').notNull().default({}),
  calculationsJson: jsonb('calculations_json'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
}, (table) => [
  index('idx_studio_doc_projects_owner').on(table.ownerUserId, table.updatedAt),
  index('idx_studio_doc_projects_status').on(table.ownerUserId, table.status),
]);

export const studio_documentaire_inputs = pgTable('studio_documentaire_inputs', {
  id: text('id').primaryKey(),
  projectId: text('project_id')
    .notNull()
    .references(() => studio_documentaire_projects.id, { onDelete: 'cascade' }),
  fieldKey: text('field_key').notNull(),
  label: text('label').notNull().default(''),
  valueText: text('value_text').notNull().default(''),
  valueStatus: text('value_status').notNull().default('confirmed'),
  provenance: text('provenance').notNull().default('user_input'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
}, (table) => [
  unique('studio_doc_inputs_project_key').on(table.projectId, table.fieldKey),
  index('idx_studio_doc_inputs_project').on(table.projectId),
]);

export const studio_documentaire_files = pgTable('studio_documentaire_files', {
  id: text('id').primaryKey(),
  projectId: text('project_id')
    .notNull()
    .references(() => studio_documentaire_projects.id, { onDelete: 'cascade' }),
  ownerUserId: integer('owner_user_id').notNull(),
  originalName: text('original_name').notNull(),
  mimeType: text('mime_type').notNull().default('application/octet-stream'),
  sizeBytes: integer('size_bytes').notNull().default(0),
  extractedText: text('extracted_text').notNull().default(''),
  summaryText: text('summary_text').notNull().default(''),
  detectedHeadingsJson: jsonb('detected_headings_json').notNull().default([]),
  extractedTablesJson: jsonb('extracted_tables_json').notNull().default([]),
  keyFactsJson: jsonb('key_facts_json').notNull().default([]),
  mappedSectionCodesJson: jsonb('mapped_section_codes_json').notNull().default([]),
  analysisStatus: text('analysis_status').notNull().default('pending'),
  errorMessage: text('error_message'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
}, (table) => [
  index('idx_studio_doc_files_project').on(table.projectId),
]);

export const studio_documentaire_sources = pgTable('studio_documentaire_sources', {
  id: text('id').primaryKey(),
  projectId: text('project_id')
    .notNull()
    .references(() => studio_documentaire_projects.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  url: text('url').notNull(),
  domain: text('domain').notNull().default(''),
  author: text('author').notNull().default(''),
  publicationDate: text('publication_date').notNull().default(''),
  accessedAt: timestamp('accessed_at', { withTimezone: true }).defaultNow(),
  provider: text('provider').notNull().default('web'),
  queryUsed: text('query_used').notNull().default(''),
  snippet: text('snippet').notNull().default(''),
  extractedContent: text('extracted_content').notNull().default(''),
  doi: text('doi').notNull().default(''),
  verificationStatus: text('verification_status').notNull().default('verified'),
  linkedSectionCodesJson: jsonb('linked_section_codes_json').notNull().default([]),
  formattedCitationsJson: jsonb('formatted_citations_json').notNull().default({}),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
}, (table) => [
  index('idx_studio_doc_sources_project').on(table.projectId),
]);

export const studio_documentaire_outlines = pgTable('studio_documentaire_outlines', {
  id: text('id').primaryKey(),
  projectId: text('project_id')
    .notNull()
    .unique()
    .references(() => studio_documentaire_projects.id, { onDelete: 'cascade' }),
  nodesJson: jsonb('nodes_json').notNull().default([]),
  version: integer('version').notNull().default(1),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
});

export const studio_documentaire_sections = pgTable('studio_documentaire_sections', {
  id: text('id').primaryKey(),
  projectId: text('project_id')
    .notNull()
    .references(() => studio_documentaire_projects.id, { onDelete: 'cascade' }),
  outlineNodeId: text('outline_node_id').notNull().default(''),
  code: text('code').notNull().default(''),
  title: text('title').notNull(),
  level: integer('level').notNull().default(1),
  sectionType: text('section_type').notNull().default('chapter'),
  objective: text('objective').notNull().default(''),
  targetWords: integer('target_words').notNull().default(600),
  contentMarkdown: text('content_markdown').notNull().default(''),
  wordCount: integer('word_count').notNull().default(0),
  status: text('status').notNull().default('pending'),
  provenanceTagsJson: jsonb('provenance_tags_json').notNull().default([]),
  sourceIdsJson: jsonb('source_ids_json').notNull().default([]),
  tablesJson: jsonb('tables_json').notNull().default([]),
  chartsJson: jsonb('charts_json').notNull().default([]),
  orderIndex: integer('order_index').notNull().default(0),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
}, (table) => [
  index('idx_studio_doc_sections_project').on(table.projectId, table.orderIndex),
]);

export const studio_documentaire_generation_jobs = pgTable('studio_documentaire_generation_jobs', {
  id: text('id').primaryKey(),
  projectId: text('project_id')
    .notNull()
    .references(() => studio_documentaire_projects.id, { onDelete: 'cascade' }),
  ownerUserId: integer('owner_user_id').notNull(),
  idempotencyKey: text('idempotency_key').notNull().unique(),
  status: text('status').notNull().default('pending'),
  productionMode: text('production_mode').notNull().default('professionnel'),
  aiProvider: text('ai_provider').notNull().default('auto'),
  currentStepIndex: integer('current_step_index').notNull().default(0),
  totalSteps: integer('total_steps').notNull().default(14),
  progressPercent: integer('progress_percent').notNull().default(0),
  currentStepLabel: text('current_step_label').notNull().default('Initialisation'),
  estimatedCredits: integer('estimated_credits').notNull().default(0),
  consumedCredits: integer('consumed_credits').notNull().default(0),
  errorMessage: text('error_message'),
  errorCode: text('error_code'),
  cancelRequested: boolean('cancel_requested').notNull().default(false),
  lockedByInstance: text('locked_by_instance'),
  lockedAt: timestamp('locked_at', { withTimezone: true }),
  startedAt: timestamp('started_at', { withTimezone: true }),
  completedAt: timestamp('completed_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
}, (table) => [
  index('idx_studio_doc_jobs_project').on(table.projectId, table.createdAt),
  index('idx_studio_doc_jobs_status').on(table.status, table.updatedAt),
]);

export const studio_documentaire_generation_steps = pgTable('studio_documentaire_generation_steps', {
  id: text('id').primaryKey(),
  jobId: text('job_id')
    .notNull()
    .references(() => studio_documentaire_generation_jobs.id, { onDelete: 'cascade' }),
  projectId: text('project_id')
    .notNull()
    .references(() => studio_documentaire_projects.id, { onDelete: 'cascade' }),
  stepOrder: integer('step_order').notNull(),
  stepKey: text('step_key').notNull(),
  stepTitle: text('step_title').notNull(),
  sectionId: text('section_id'),
  status: text('status').notNull().default('pending'),
  attempts: integer('attempts').notNull().default(0),
  providerUsed: text('provider_used'),
  modelUsed: text('model_used'),
  tokensPrompt: integer('tokens_prompt').notNull().default(0),
  tokensCompletion: integer('tokens_completion').notNull().default(0),
  durationMs: integer('duration_ms').notNull().default(0),
  outputSummary: text('output_summary').notNull().default(''),
  errorMessage: text('error_message'),
  startedAt: timestamp('started_at', { withTimezone: true }),
  completedAt: timestamp('completed_at', { withTimezone: true }),
}, (table) => [
  index('idx_studio_doc_steps_job').on(table.jobId, table.stepOrder),
]);

export const studio_documentaire_versions = pgTable('studio_documentaire_versions', {
  id: text('id').primaryKey(),
  projectId: text('project_id')
    .notNull()
    .references(() => studio_documentaire_projects.id, { onDelete: 'cascade' }),
  versionNumber: integer('version_number').notNull(),
  label: text('label').notNull().default(''),
  createdByAction: text('created_by_action').notNull().default('manual'),
  wordCount: integer('word_count').notNull().default(0),
  snapshotJson: jsonb('snapshot_json').notNull().default({}),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
}, (table) => [
  index('idx_studio_doc_versions_project').on(table.projectId, table.versionNumber),
]);

export const studio_documentaire_quality_reports = pgTable('studio_documentaire_quality_reports', {
  id: text('id').primaryKey(),
  projectId: text('project_id')
    .notNull()
    .references(() => studio_documentaire_projects.id, { onDelete: 'cascade' }),
  executedAt: timestamp('executed_at', { withTimezone: true }).defaultNow(),
  overallScore: integer('overall_score').notNull().default(0),
  verifiedStatus: text('verified_status').notNull().default('needs_review'),
  checksExecutedJson: jsonb('checks_executed_json').notNull().default([]),
  issuesJson: jsonb('issues_json').notNull().default([]),
  summaryText: text('summary_text').notNull().default(''),
  aiReviewUsed: boolean('ai_review_used').notNull().default(false),
}, (table) => [
  index('idx_studio_doc_quality_project').on(table.projectId, table.executedAt),
]);

export const studio_documentaire_usage_records = pgTable('studio_documentaire_usage_records', {
  id: text('id').primaryKey(),
  projectId: text('project_id').references(() => studio_documentaire_projects.id, { onDelete: 'set null' }),
  ownerUserId: integer('owner_user_id').notNull(),
  jobId: text('job_id'),
  taskType: text('task_type').notNull(),
  provider: text('provider').notNull(),
  model: text('model').notNull(),
  promptTokens: integer('prompt_tokens').notNull().default(0),
  completionTokens: integer('completion_tokens').notNull().default(0),
  totalTokens: integer('total_tokens').notNull().default(0),
  estimatedCostUsd: doublePrecision('estimated_cost_usd').notNull().default(0),
  creditsCharged: integer('credits_charged').notNull().default(0),
  idempotencyRef: text('idempotency_ref').notNull().unique(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
}, (table) => [
  index('idx_studio_doc_usage_owner').on(table.ownerUserId, table.createdAt),
]);

// Existing runtime-created tables declared here so Drizzle schema matches PostgreSQL 1:1
export const flipbook_reactions = pgTable('flipbook_reactions', {
  id: serial('id').primaryKey(),
  documentId: text('document_id').notNull(),
  flipbookId: text('flipbook_id'),
  voterKey: text('voter_key').notNull(),
  reaction: text('reaction').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
}, (table) => [
  unique('flipbook_reactions_document_id_voter_key_key').on(table.documentId, table.voterKey),
  index('idx_flipbook_reactions_doc').on(table.documentId),
]);

export const shared_download_links = pgTable('shared_download_links', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull(),
  filename: text('filename').notNull(),
  mimeType: text('mime_type').notNull(),
  storedName: text('stored_name').notNull(),
  sizeBytes: bigint('size_bytes', { mode: 'number' }).notNull().default(0),
  downloadCount: integer('download_count').notNull().default(0),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
}, (table) => [
  index('idx_shared_downloads_expires').on(table.expiresAt),
]);

// ============================================================================
// PHASE 2 — ARCHITECTURE CENTRALE ET DÉCOUPLÉE DE MONÉTISATION (100% ADDITIVE)
// ============================================================================

export const monetization_modules = pgTable('monetization_modules', {
  code: text('code').primaryKey(), // e.g. 'studio_documentaire', 'ai_assistant', 'simplify_translate'
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  category: text('category').notNull().default('core'), // 'core' | 'ai' | 'productivity' | 'education' | 'communication' | 'enterprise'
  iconEmoji: text('icon_emoji').notNull().default('📦'),
  isActive: boolean('is_active').notNull().default(true),
  displayOrder: integer('display_order').notNull().default(0),
  metadataJson: jsonb('metadata_json').notNull().default({}),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
});

export const monetization_providers = pgTable('monetization_providers', {
  code: text('code').primaryKey(), // e.g. 'gemini', 'openai', 'anthropic', 'deepseek', 'tavily', 'serper', 'brave', 'mapbox', 'moneroo', 'local_free'
  name: text('name').notNull(),
  providerType: text('provider_type').notNull().default('ai_llm'), // 'ai_llm' | 'search' | 'geo' | 'payment' | 'audio' | 'local'
  defaultModel: text('default_model'),
  isPaidExternal: boolean('is_paid_external').notNull().default(true),
  isEnabled: boolean('is_enabled').notNull().default(true),
  priority: integer('priority').notNull().default(100),
  inputCostPer1mUsd: doublePrecision('input_cost_per_1m_usd').notNull().default(0),
  outputCostPer1mUsd: doublePrecision('output_cost_per_1m_usd').notNull().default(0),
  requestCostUsd: doublePrecision('request_cost_usd').notNull().default(0),
  dailySoftCap: integer('daily_soft_cap'),
  metadataJson: jsonb('metadata_json').notNull().default({}),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
});

export const monetization_capabilities = pgTable('monetization_capabilities', {
  code: text('code').primaryKey(), // e.g. 'ai.chat', 'studio.generate_section', 'translate.text', 'excel.assistant'
  moduleCode: text('module_code')
    .notNull()
    .references(() => monetization_modules.code, { onDelete: 'restrict' }),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  // Strictly supports the 6 validated billing modes:
  // 'FREE' | 'QUOTA' | 'SUBSCRIPTION_INCLUDED' | 'CREDITS' | 'USAGE_METERED' | 'HYBRID'
  billingMode: text('billing_mode').notNull().default('FREE'),
  // Explicit safety policy flag: true means this tool must NEVER become paid automatically
  isFreeByPolicy: boolean('is_free_by_policy').notNull().default(false),
  isAiPowered: boolean('is_ai_powered').notNull().default(false),
  requiresExternalApi: boolean('requires_external_api').notNull().default(false),
  defaultProviderCode: text('default_provider_code').references(() => monetization_providers.code, { onDelete: 'set null' }),
  creditCost: integer('credit_cost').notNull().default(0),
  unitLabel: text('unit_label').notNull().default('operation'), // 'operation' | 'section' | 'page' | 'minute' | '1k_chars' | 'search'
  estimatedUnitCostUsdMicros: integer('estimated_unit_cost_usd_micros').notNull().default(0),
  defaultQuotaPeriod: text('default_quota_period').notNull().default('monthly'), // 'none' | 'daily' | 'monthly' | 'lifetime' | 'per_project'
  legacyResourceKey: text('legacy_resource_key'),
  status: text('status').notNull().default('active'), // 'active' | 'beta' | 'deprecated' | 'disabled'
  metadataJson: jsonb('metadata_json').notNull().default({}),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
}, (table) => [
  index('idx_monetization_cap_module').on(table.moduleCode, table.status),
  index('idx_monetization_cap_mode').on(table.billingMode),
]);

export const plan_capability_rules = pgTable('plan_capability_rules', {
  id: serial('id').primaryKey(),
  planId: text('plan_id')
    .notNull()
    .references(() => plans.id, { onDelete: 'cascade' }),
  capabilityCode: text('capability_code')
    .notNull()
    .references(() => monetization_capabilities.code, { onDelete: 'cascade' }),
  enabled: boolean('enabled').notNull().default(true),
  billingModeOverride: text('billing_mode_override'), // Optional override among the 6 validated modes
  quotaLimit: integer('quota_limit'), // null = use default / none, -1 = unlimited, 0 = blocked, >0 = strict cap
  quotaPeriod: text('quota_period').notNull().default('monthly'), // 'none' | 'daily' | 'monthly' | 'lifetime' | 'per_project'
  creditCostOverride: integer('credit_cost_override'), // Optional plan-specific credit discount/override
  priorityTier: integer('priority_tier').notNull().default(0),
  metadataJson: jsonb('metadata_json').notNull().default({}),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
}, (table) => [
  unique('plan_capability_rules_plan_cap_key').on(table.planId, table.capabilityCode),
  index('idx_plan_cap_rules_plan').on(table.planId),
  index('idx_plan_cap_rules_cap').on(table.capabilityCode),
]);

export const credit_packs = pgTable('credit_packs', {
  id: text('id').primaryKey(), // e.g. 'pack_150', 'pack_500', 'pack_1500', 'pack_5000'
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  creditsAmount: integer('credits_amount').notNull(),
  price: integer('price').notNull(), // In currency base units (FCFA)
  currency: text('currency').notNull().default('XOF'),
  isActive: boolean('is_active').notNull().default(true),
  isPopular: boolean('is_popular').notNull().default(false),
  displayOrder: integer('display_order').notNull().default(0),
  metadataJson: jsonb('metadata_json').notNull().default({}),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
}, (table) => [
  check('credit_packs_positive_credits', sql`${table.creditsAmount} > 0`),
  check('credit_packs_positive_price', sql`${table.price} > 0`),
]);

export const credit_wallets = pgTable('credit_wallets', {
  userId: integer('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  // Strict separation: welcome bonus vs monthly subscription credits vs permanent PAYG purchased credits
  bonusBalance: integer('bonus_balance').notNull().default(0),
  subscriptionBalance: integer('subscription_balance').notNull().default(0),
  purchasedBalance: integer('purchased_balance').notNull().default(0),
  subscriptionExpiresAt: timestamp('subscription_expires_at', { withTimezone: true }),
  welcomeBonusClaimedAt: timestamp('welcome_bonus_claimed_at', { withTimezone: true }),
  totalGranted: integer('total_granted').notNull().default(0),
  totalConsumed: integer('total_consumed').notNull().default(0),
  totalRefunded: integer('total_refunded').notNull().default(0),
  legacySyncedAt: timestamp('legacy_synced_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
}, (table) => [
  check('credit_wallets_bonus_non_negative', sql`${table.bonusBalance} >= 0`),
  check('credit_wallets_subscription_non_negative', sql`${table.subscriptionBalance} >= 0`),
  check('credit_wallets_purchased_non_negative', sql`${table.purchasedBalance} >= 0`),
]);

export const credit_ledger_entries = pgTable('credit_ledger_entries', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  bucket: text('bucket').notNull(), // 'bonus' | 'subscription' | 'purchased'
  entryType: text('entry_type').notNull(), // 'grant' | 'debit' | 'refund' | 'expire' | 'adjustment' | 'legacy_sync'
  amountDelta: integer('amount_delta').notNull(), // Positive for grants/refunds, negative for debits/expirations
  balanceAfterBucket: integer('balance_after_bucket').notNull(),
  totalBalanceAfter: integer('total_balance_after').notNull(),
  capabilityCode: text('capability_code'),
  operationId: text('operation_id'),
  referenceId: text('reference_id'),
  paymentId: integer('payment_id').references(() => payments.id, { onDelete: 'set null' }),
  providerCode: text('provider_code'),
  estimatedCostUsdMicros: integer('estimated_cost_usd_micros').notNull().default(0),
  idempotencyKey: text('idempotency_key').unique(),
  metadataJson: jsonb('metadata_json').notNull().default({}),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
}, (table) => [
  index('idx_credit_ledger_user_created').on(table.userId, table.createdAt),
  index('idx_credit_ledger_operation').on(table.operationId),
  index('idx_credit_ledger_reference').on(table.userId, table.referenceId),
]);

export const ai_operations = pgTable('ai_operations', {
  id: text('id').primaryKey(), // e.g. 'op_<uuid>'
  idempotencyKey: text('idempotency_key').notNull().unique(),
  userId: integer('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  moduleCode: text('module_code').notNull().default('ai_assistant'),
  capabilityCode: text('capability_code').notNull(),
  providerCode: text('provider_code'),
  modelName: text('model_name'),
  // 'locked' | 'executing' | 'succeeded' | 'failed_certain' | 'pending_reconciliation' | 'refunded' | 'reconciled'
  status: text('status').notNull().default('locked'),
  creditsEstimated: integer('credits_estimated').notNull().default(0),
  creditsDebited: integer('credits_debited').notNull().default(0),
  creditsRefunded: integer('credits_refunded').notNull().default(0),
  walletSplitJson: jsonb('wallet_split_json').notNull().default({}), // { bonus: n, subscription: n, purchased: n }
  promptTokens: integer('prompt_tokens').notNull().default(0),
  completionTokens: integer('completion_tokens').notNull().default(0),
  totalTokens: integer('total_tokens').notNull().default(0),
  estimatedCostUsdMicros: integer('estimated_cost_usd_micros').notNull().default(0),
  errorCode: text('error_code'),
  errorMessage: text('error_message'),
  instanceId: text('instance_id'),
  lockedAt: timestamp('locked_at', { withTimezone: true }).defaultNow(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  completedAt: timestamp('completed_at', { withTimezone: true }),
  reconciledAt: timestamp('reconciled_at', { withTimezone: true }),
  metadataJson: jsonb('metadata_json').notNull().default({}),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
}, (table) => [
  index('idx_ai_operations_user_created').on(table.userId, table.createdAt),
  index('idx_ai_operations_status_expires').on(table.status, table.expiresAt),
  index('idx_ai_operations_capability').on(table.capabilityCode, table.createdAt),
]);

export const monetization_usage_counters = pgTable('monetization_usage_counters', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  capabilityCode: text('capability_code')
    .notNull()
    .references(() => monetization_capabilities.code, { onDelete: 'cascade' }),
  periodType: text('period_type').notNull().default('monthly'), // 'daily' | 'monthly' | 'lifetime' | 'per_project'
  periodKey: text('period_key').notNull(), // e.g. '2026-11', '2026-11-27', 'lifetime', 'project:<id>'
  usedCount: integer('used_count').notNull().default(0),
  limitSnapshot: integer('limit_snapshot'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
}, (table) => [
  unique('monetization_usage_counters_unique_key').on(table.userId, table.capabilityCode, table.periodType, table.periodKey),
  index('idx_monetization_usage_user_period').on(table.userId, table.periodType, table.periodKey),
]);



