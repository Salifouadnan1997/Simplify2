-- Simplify Studio Documentaire — Additive Isolated PostgreSQL Migration
-- Strictly prefixed `studio_documentaire_*` with ZERO modifications to existing tables.

CREATE TABLE IF NOT EXISTS studio_documentaire_templates (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  short_description TEXT NOT NULL DEFAULT '',
  detailed_description TEXT NOT NULL DEFAULT '',
  icon_emoji TEXT NOT NULL DEFAULT '📘',
  default_pages INTEGER NOT NULL DEFAULT 25,
  min_pages INTEGER NOT NULL DEFAULT 5,
  max_pages INTEGER NOT NULL DEFAULT 120,
  supports_calculations BOOLEAN NOT NULL DEFAULT FALSE,
  calculation_types_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  default_bibliography_style TEXT NOT NULL DEFAULT 'APA',
  default_visual_style TEXT NOT NULL DEFAULT 'professionnel',
  recommended_web_research BOOLEAN NOT NULL DEFAULT TRUE,
  default_outline_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS studio_documentaire_template_fields (
  id TEXT PRIMARY KEY,
  template_id TEXT NOT NULL REFERENCES studio_documentaire_templates(id) ON DELETE CASCADE,
  field_key TEXT NOT NULL,
  label TEXT NOT NULL,
  field_type TEXT NOT NULL DEFAULT 'text',
  section_group TEXT NOT NULL DEFAULT 'Général',
  placeholder TEXT NOT NULL DEFAULT '',
  help_text TEXT NOT NULL DEFAULT '',
  required BOOLEAN NOT NULL DEFAULT FALSE,
  options_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  allow_status_selection BOOLEAN NOT NULL DEFAULT TRUE,
  default_value TEXT NOT NULL DEFAULT '',
  order_index INTEGER NOT NULL DEFAULT 0,
  UNIQUE(template_id, field_key)
);

CREATE TABLE IF NOT EXISTS studio_documentaire_projects (
  id TEXT PRIMARY KEY,
  owner_user_id INTEGER NOT NULL,
  owner_uid TEXT NOT NULL,
  owner_email TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL,
  subtitle TEXT NOT NULL DEFAULT '',
  template_id TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'Autres',
  language TEXT NOT NULL DEFAULT 'fr',
  target_pages INTEGER NOT NULL DEFAULT 20,
  production_mode TEXT NOT NULL DEFAULT 'professionnel',
  ai_provider TEXT NOT NULL DEFAULT 'auto',
  bibliography_style TEXT NOT NULL DEFAULT 'APA',
  visual_style TEXT NOT NULL DEFAULT 'professionnel',
  web_research_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  status TEXT NOT NULL DEFAULT 'draft',
  progress_percent INTEGER NOT NULL DEFAULT 0,
  word_count INTEGER NOT NULL DEFAULT 0,
  estimated_pages INTEGER NOT NULL DEFAULT 0,
  metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  memory_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  calculations_json JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_studio_doc_projects_owner ON studio_documentaire_projects(owner_user_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_studio_doc_projects_status ON studio_documentaire_projects(owner_user_id, status);

CREATE TABLE IF NOT EXISTS studio_documentaire_inputs (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES studio_documentaire_projects(id) ON DELETE CASCADE,
  field_key TEXT NOT NULL,
  label TEXT NOT NULL DEFAULT '',
  value_text TEXT NOT NULL DEFAULT '',
  value_status TEXT NOT NULL DEFAULT 'confirmed',
  provenance TEXT NOT NULL DEFAULT 'user_input',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(project_id, field_key)
);
CREATE INDEX IF NOT EXISTS idx_studio_doc_inputs_project ON studio_documentaire_inputs(project_id);

CREATE TABLE IF NOT EXISTS studio_documentaire_files (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES studio_documentaire_projects(id) ON DELETE CASCADE,
  owner_user_id INTEGER NOT NULL,
  original_name TEXT NOT NULL,
  mime_type TEXT NOT NULL DEFAULT 'application/octet-stream',
  size_bytes INTEGER NOT NULL DEFAULT 0,
  extracted_text TEXT NOT NULL DEFAULT '',
  summary_text TEXT NOT NULL DEFAULT '',
  detected_headings_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  extracted_tables_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  key_facts_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  mapped_section_codes_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  analysis_status TEXT NOT NULL DEFAULT 'pending',
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_studio_doc_files_project ON studio_documentaire_files(project_id);

CREATE TABLE IF NOT EXISTS studio_documentaire_sources (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES studio_documentaire_projects(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  url TEXT NOT NULL,
  domain TEXT NOT NULL DEFAULT '',
  author TEXT NOT NULL DEFAULT '',
  publication_date TEXT NOT NULL DEFAULT '',
  accessed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  provider TEXT NOT NULL DEFAULT 'web',
  query_used TEXT NOT NULL DEFAULT '',
  snippet TEXT NOT NULL DEFAULT '',
  extracted_content TEXT NOT NULL DEFAULT '',
  doi TEXT NOT NULL DEFAULT '',
  verification_status TEXT NOT NULL DEFAULT 'verified',
  linked_section_codes_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  formatted_citations_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_studio_doc_sources_project ON studio_documentaire_sources(project_id);

CREATE TABLE IF NOT EXISTS studio_documentaire_outlines (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL UNIQUE REFERENCES studio_documentaire_projects(id) ON DELETE CASCADE,
  nodes_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  version INTEGER NOT NULL DEFAULT 1,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS studio_documentaire_sections (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES studio_documentaire_projects(id) ON DELETE CASCADE,
  outline_node_id TEXT NOT NULL DEFAULT '',
  code TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL,
  level INTEGER NOT NULL DEFAULT 1,
  section_type TEXT NOT NULL DEFAULT 'chapter',
  objective TEXT NOT NULL DEFAULT '',
  target_words INTEGER NOT NULL DEFAULT 600,
  content_markdown TEXT NOT NULL DEFAULT '',
  word_count INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending',
  provenance_tags_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  source_ids_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  tables_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  charts_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  order_index INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_studio_doc_sections_project ON studio_documentaire_sections(project_id, order_index);

CREATE TABLE IF NOT EXISTS studio_documentaire_generation_jobs (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES studio_documentaire_projects(id) ON DELETE CASCADE,
  owner_user_id INTEGER NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'pending',
  production_mode TEXT NOT NULL DEFAULT 'professionnel',
  ai_provider TEXT NOT NULL DEFAULT 'auto',
  current_step_index INTEGER NOT NULL DEFAULT 0,
  total_steps INTEGER NOT NULL DEFAULT 14,
  progress_percent INTEGER NOT NULL DEFAULT 0,
  current_step_label TEXT NOT NULL DEFAULT 'Initialisation',
  estimated_credits INTEGER NOT NULL DEFAULT 0,
  consumed_credits INTEGER NOT NULL DEFAULT 0,
  error_message TEXT,
  error_code TEXT,
  cancel_requested BOOLEAN NOT NULL DEFAULT FALSE,
  locked_by_instance TEXT,
  locked_at TIMESTAMPTZ,
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_studio_doc_jobs_project ON studio_documentaire_generation_jobs(project_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_studio_doc_jobs_status ON studio_documentaire_generation_jobs(status, updated_at DESC);

CREATE TABLE IF NOT EXISTS studio_documentaire_generation_steps (
  id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL REFERENCES studio_documentaire_generation_jobs(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL REFERENCES studio_documentaire_projects(id) ON DELETE CASCADE,
  step_order INTEGER NOT NULL,
  step_key TEXT NOT NULL,
  step_title TEXT NOT NULL,
  section_id TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  attempts INTEGER NOT NULL DEFAULT 0,
  provider_used TEXT,
  model_used TEXT,
  tokens_prompt INTEGER NOT NULL DEFAULT 0,
  tokens_completion INTEGER NOT NULL DEFAULT 0,
  duration_ms INTEGER NOT NULL DEFAULT 0,
  output_summary TEXT NOT NULL DEFAULT '',
  error_message TEXT,
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_studio_doc_steps_job ON studio_documentaire_generation_steps(job_id, step_order);

CREATE TABLE IF NOT EXISTS studio_documentaire_versions (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES studio_documentaire_projects(id) ON DELETE CASCADE,
  version_number INTEGER NOT NULL,
  label TEXT NOT NULL DEFAULT '',
  created_by_action TEXT NOT NULL DEFAULT 'manual',
  word_count INTEGER NOT NULL DEFAULT 0,
  snapshot_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_studio_doc_versions_project ON studio_documentaire_versions(project_id, version_number DESC);

CREATE TABLE IF NOT EXISTS studio_documentaire_quality_reports (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES studio_documentaire_projects(id) ON DELETE CASCADE,
  executed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  overall_score INTEGER NOT NULL DEFAULT 0,
  verified_status TEXT NOT NULL DEFAULT 'needs_review',
  checks_executed_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  issues_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  summary_text TEXT NOT NULL DEFAULT '',
  ai_review_used BOOLEAN NOT NULL DEFAULT FALSE
);
CREATE INDEX IF NOT EXISTS idx_studio_doc_quality_project ON studio_documentaire_quality_reports(project_id, executed_at DESC);

CREATE TABLE IF NOT EXISTS studio_documentaire_usage_records (
  id TEXT PRIMARY KEY,
  project_id TEXT REFERENCES studio_documentaire_projects(id) ON DELETE SET NULL,
  owner_user_id INTEGER NOT NULL,
  job_id TEXT,
  task_type TEXT NOT NULL,
  provider TEXT NOT NULL,
  model TEXT NOT NULL,
  prompt_tokens INTEGER NOT NULL DEFAULT 0,
  completion_tokens INTEGER NOT NULL DEFAULT 0,
  total_tokens INTEGER NOT NULL DEFAULT 0,
  estimated_cost_usd DOUBLE PRECISION NOT NULL DEFAULT 0,
  credits_charged INTEGER NOT NULL DEFAULT 0,
  idempotency_ref TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_studio_doc_usage_owner ON studio_documentaire_usage_records(owner_user_id, created_at DESC);
