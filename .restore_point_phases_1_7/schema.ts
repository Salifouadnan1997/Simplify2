import { relations, sql } from 'drizzle-orm';
import { boolean, check, index, integer, jsonb, pgTable, primaryKey, serial, text, timestamp, unique } from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(), // Firebase Auth UID
  email: text('email').notNull(),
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
  slug: text('slug').notNull().unique(),
  description: text('description'),
  icon: text('icon').notNull().default('Folder'),
  isActive: boolean('is_active').notNull().default(true),
  displayOrder: integer('display_order').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

export const form_templates = pgTable('form_templates', {
  id: text('id').primaryKey(),
  categoryId: text('category_id').references(() => form_categories.id).notNull(),
  name: text('name').notNull(),
  slug: text('slug').notNull().unique(),
  description: text('description').notNull(),
  thumbnail: text('thumbnail').notNull().default('FileText'),
  version: integer('version').notNull().default(1),
  configuration: jsonb('configuration').notNull(), // { sections, documents, statuses, defaultConfirmationMessage }
  customizationSchema: jsonb('customization_schema').notNull(), // Allowed customization fields for this template
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

export const forms = pgTable('forms', {
  id: text('id').primaryKey(),
  ownerId: integer('owner_id').notNull(),
  templateId: text('template_id').references(() => form_templates.id, { onDelete: 'restrict' }).notNull(),
  templateVersion: integer('template_version').notNull().default(1),
  publicToken: text('public_token').notNull().unique(),
  slug: text('slug').notNull(),
  title: text('title').notNull(),
  description: text('description'),
  organizationName: text('organization_name').notNull(),
  organizationLogo: text('organization_logo'),
  configurationSnapshot: jsonb('configuration_snapshot').notNull(), // Independent copy of template structure at creation
  customizationValues: jsonb('customization_values').notNull(), // Values entered by the company
  status: text('status').notNull().default('draft'), // 'draft', 'published', 'closed', 'archived'
  startsAt: timestamp('starts_at'),
  closesAt: timestamp('closes_at'),
  maxSubmissions: integer('max_submissions'),
  viewsCount: integer('views_count').notNull().default(0),
  deletedAt: timestamp('deleted_at'),
  createdAt: timestamp('created_at').defaultNow(),
  publishedAt: timestamp('published_at'),
  updatedAt: timestamp('updated_at').defaultNow(),
});

export const form_submissions = pgTable('form_submissions', {
  id: text('id').primaryKey(),
  formId: text('form_id').references(() => forms.id, { onDelete: 'restrict' }).notNull(),
  referenceNumber: text('reference_number').notNull().unique(),
  candidateName: text('candidate_name').notNull(),
  candidateEmail: text('candidate_email'),
  candidatePhone: text('candidate_phone'),
  answers: jsonb('answers').notNull(),
  structureVersionSnapshot: jsonb('structure_version_snapshot'),
  status: text('status').notNull().default('Nouveau'),
  isComplete: boolean('is_complete').notNull().default(true),
  submittedAt: timestamp('submitted_at').defaultNow(),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

export const submission_files = pgTable('submission_files', {
  id: text('id').primaryKey(),
  submissionId: text('submission_id').references(() => form_submissions.id, { onDelete: 'restrict' }).notNull(),
  fieldId: text('field_id').notNull(),
  fieldLabel: text('field_label').notNull(),
  storagePath: text('storage_path').notNull(),
  fileData: text('file_data').notNull(), // Secure private base64 / data payload served only via authenticated owner download token
  originalFilename: text('original_filename').notNull(),
  mimeType: text('mime_type').notNull(),
  fileSize: integer('file_size').notNull(),
  checksumSha256: text('checksum_sha256'),
  storageProvider: text('storage_provider').notNull().default('postgres'),
  createdAt: timestamp('created_at').defaultNow(),
});

export const form_submission_notes = pgTable('form_submission_notes', {
  id: serial('id').primaryKey(),
  submissionId: text('submission_id').references(() => form_submissions.id, { onDelete: 'restrict' }).notNull(),
  authorId: integer('author_id').notNull(),
  authorEmail: text('author_email'),
  content: text('content').notNull(),
  createdAt: timestamp('created_at').defaultNow(),
});

export const form_submission_status_history = pgTable('form_submission_status_history', {
  id: serial('id').primaryKey(),
  submissionId: text('submission_id').references(() => form_submissions.id, { onDelete: 'restrict' }).notNull(),
  oldStatus: text('old_status'),
  newStatus: text('new_status').notNull(),
  changedBy: integer('changed_by'),
  changedByEmail: text('changed_by_email'),
  createdAt: timestamp('created_at').defaultNow(),
});

export const form_draft_sessions = pgTable('form_draft_sessions', {
  id: text('id').primaryKey(),
  formId: text('form_id').references(() => forms.id, { onDelete: 'cascade' }).notNull(),
  resumeTokenHash: text('resume_token_hash').notNull().unique(),
  answers: jsonb('answers').notNull(),
  currentStep: integer('current_step').notNull().default(0),
  expiresAt: timestamp('expires_at').notNull(),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

export const form_access_logs = pgTable('form_access_logs', {
  id: serial('id').primaryKey(),
  formId: text('form_id').references(() => forms.id, { onDelete: 'restrict' }).notNull(),
  eventType: text('event_type').notNull(), // 'view', 'start', 'draft_saved', 'submit'
  createdAt: timestamp('created_at').defaultNow(),
});

// --- Module: Marketplace d'Emplois et d'Opportunités ---

export const marketplace_categories = pgTable('marketplace_categories', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  slug: text('slug').notNull().unique(),
  description: text('description'),
  icon: text('icon').notNull().default('Briefcase'),
  displayOrder: integer('display_order').notNull().default(0),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

export const marketplace_listings = pgTable('marketplace_listings', {
  id: text('id').primaryKey(),
  formId: text('form_id').references(() => forms.id, { onDelete: 'restrict' }).notNull().unique(),
  organizationId: integer('organization_id').notNull(),
  categoryId: text('category_id').references(() => marketplace_categories.id, { onDelete: 'restrict' }).notNull(),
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
  applicationDeadline: timestamp('application_deadline'),
  startsAt: timestamp('starts_at'),
  publishedAt: timestamp('published_at'),
  visibility: text('visibility').notNull().default('private_link'), // 'private_link' | 'public_marketplace' | 'suspended'
  status: text('status').notNull().default('draft'), // 'draft' | 'pending_review' | 'published' | 'suspended' | 'closed' | 'expired'
  moderationStatus: text('moderation_status').notNull().default('pending'), // 'pending' | 'approved' | 'rejected' | 'suspended'
  moderationNotes: text('moderation_notes'),
  moderatedBy: integer('moderated_by'),
  moderatedAt: timestamp('moderated_at'),
  isFeatured: boolean('is_featured').notNull().default(false),
  isSponsored: boolean('is_sponsored').notNull().default(false),
  viewsCount: integer('views_count').notNull().default(0),
  deletedAt: timestamp('deleted_at'),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

export const marketplace_reports = pgTable('marketplace_reports', {
  id: text('id').primaryKey(),
  listingId: text('listing_id').references(() => marketplace_listings.id, { onDelete: 'restrict' }).notNull(),
  reporterFingerprint: text('reporter_fingerprint').notNull(),
  reporterEmail: text('reporter_email'),
  reason: text('reason').notNull(),
  description: text('description'),
  status: text('status').notNull().default('open'), // 'open' | 'reviewed' | 'dismissed'
  reviewedBy: integer('reviewed_by'),
  reviewedAt: timestamp('reviewed_at'),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
}, (table) => [
  unique('uq_marketplace_reports_listing_reporter').on(table.listingId, table.reporterFingerprint),
  index('idx_marketplace_reports_fp_created').on(table.reporterFingerprint, table.createdAt),
]);

export const marketplace_view_dedup = pgTable('marketplace_view_dedup', {
  listingId: text('listing_id').references(() => marketplace_listings.id, { onDelete: 'cascade' }).notNull(),
  viewerFingerprint: text('viewer_fingerprint').notNull(),
  windowBucket: integer('window_bucket').notNull(),
  createdAt: timestamp('created_at').defaultNow(),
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
  createdAt: timestamp('created_at').defaultNow(),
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




