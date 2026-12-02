/**
 * Simplify Studio Documentaire — Client-Side Types
 */

export type StudioProjectStatus =
  | 'draft'
  | 'configured'
  | 'queued'
  | 'generating'
  | 'completed'
  | 'interrupted'
  | 'failed'
  | 'archived';

export type StudioProductionMode = 'rapide' | 'professionnel' | 'approfondi';
export type StudioAiProviderChoice = 'auto' | 'openai' | 'gemini';
export type StudioBibliographyStyle = 'APA' | 'MLA' | 'Chicago' | 'Harvard' | 'IEEE' | 'Vancouver';
export type StudioVisualStyle = 'academique' | 'professionnel' | 'institutionnel' | 'minimaliste';
export type StudioFieldValueStatus = 'confirmed' | 'unknown' | 'to_research' | 'to_estimate';

export interface StudioTemplateField {
  id: string;
  fieldKey: string;
  label: string;
  fieldType: 'text' | 'textarea' | 'number' | 'select' | 'multiselect' | 'date' | 'currency' | 'boolean';
  sectionGroup: string;
  placeholder?: string;
  helpText?: string;
  required: boolean;
  options?: string[];
  allowStatusSelection: boolean;
  defaultValue?: string;
  orderIndex: number;
}

export interface StudioOutlineNode {
  id: string;
  code: string;
  title: string;
  level: 1 | 2 | 3;
  objective: string;
  targetWords: number;
  sectionType: string;
  orderIndex: number;
}

export interface StudioTemplate {
  id: string;
  slug: string;
  name: string;
  category: string;
  shortDescription: string;
  detailedDescription: string;
  iconEmoji: string;
  defaultPages: number;
  minPages: number;
  maxPages: number;
  supportsCalculations: boolean;
  calculationTypes: string[];
  defaultBibliographyStyle: StudioBibliographyStyle;
  defaultVisualStyle: StudioVisualStyle;
  recommendedWebResearch: boolean;
  defaultOutline: Omit<StudioOutlineNode, 'id'>[];
  fields: StudioTemplateField[];
}

export type StudioLocationMode =
  | 'confirmed'
  | 'to_determine'
  | 'multiple'
  | 'extended_zone';

export type StudioMapboxStyleId =
  | 'streets-v12'
  | 'outdoors-v12'
  | 'satellite-streets-v12';

export interface StudioGeographicLocation {
  id: string;
  placeName: string;
  country: string;
  region: string;
  city: string;
  district: string;
  formattedAddress: string;
  latitude: number | null;
  longitude: number | null;
  mapboxId: string;
  locationType: string;
  addressDetermined?: boolean;
  provider?: string;
  updatedAt: string;
}

export interface StudioGeographicFieldConfig {
  fieldKey: string;
  label: string;
  mode: StudioLocationMode;
  mapStyle?: StudioMapboxStyleId;
  notes?: string;
  locations: StudioGeographicLocation[];
  updatedAt: string;
}

export interface StudioProject {
  id: string;
  title: string;
  subtitle: string;
  templateId: string;
  category: string;
  language: string;
  targetPages: number;
  productionMode: StudioProductionMode;
  aiProvider: StudioAiProviderChoice;
  bibliographyStyle: StudioBibliographyStyle;
  visualStyle: StudioVisualStyle;
  webResearchEnabled: boolean;
  status: StudioProjectStatus;
  progressPercent: number;
  wordCount: number;
  estimatedPages: number;
  metadataJson: Record<string, any>;
  memoryJson: {
    subject: string;
    objectives: string[];
    problematic: string;
    confirmedFacts: Array<{ key: string; label: string; value: string; provenance: string }>;
    explicitHypotheses: Array<{ key: string; label: string; assumption: string; rationale: string }>;
    chapterSummaries: Array<{ sectionId: string; code: string; title: string; summary: string }>;
    detectedContradictions: Array<{ topic: string; description: string; sources: string[] }>;
    geographicContext?: StudioGeographicFieldConfig[];
  };
  calculationsJson: any | null;
  createdAt: string;
  updatedAt: string;
}

export interface StudioProjectInput {
  fieldKey: string;
  label: string;
  valueText: string;
  valueStatus: StudioFieldValueStatus;
  provenance?: string;
}

export interface StudioFileItem {
  id: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  summaryText: string;
  detectedHeadings: string[];
  extractedTablesJson: Array<{ title: string; headers: string[]; rows: string[][] }>;
  keyFactsJson: string[];
  mappedSectionCodes: string[];
  analysisStatus: 'pending' | 'analyzed' | 'error';
  errorMessage: string | null;
  createdAt: string;
}

export interface StudioSourceItem {
  id: string;
  title: string;
  url: string;
  domain: string;
  author: string;
  publicationDate: string;
  accessedAt: string;
  provider: string;
  snippet: string;
  doi: string;
  verificationStatus: 'verified' | 'unverified';
  formattedCitationsJson: Record<StudioBibliographyStyle, string>;
}

export interface StudioSection {
  id: string;
  outlineNodeId: string;
  code: string;
  title: string;
  level: number;
  sectionType: string;
  objective: string;
  targetWords: number;
  contentMarkdown: string;
  wordCount: number;
  status: 'pending' | 'generating' | 'completed' | 'edited' | 'error';
  provenanceTagsJson: string[];
  orderIndex: number;
  updatedAt: string;
}

export interface StudioJob {
  id: string;
  projectId: string;
  status: 'pending' | 'running' | 'completed' | 'failed' | 'cancelled';
  productionMode: StudioProductionMode;
  aiProvider: StudioAiProviderChoice;
  currentStepIndex: number;
  totalSteps: number;
  progressPercent: number;
  currentStepLabel: string;
  estimatedCredits: number;
  consumedCredits: number;
  errorMessage: string | null;
  errorCode: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface StudioJobStep {
  id: string;
  stepOrder: number;
  stepKey: string;
  stepTitle: string;
  sectionId: string | null;
  status: 'pending' | 'running' | 'completed' | 'failed' | 'skipped';
  providerUsed: string | null;
  modelUsed: string | null;
  outputSummary: string;
  errorMessage: string | null;
}

export interface StudioVersion {
  id: string;
  versionNumber: number;
  label: string;
  createdByAction: string;
  wordCount: number;
  snapshotJson?: {
    title?: string;
    subtitle?: string;
    outline?: StudioOutlineNode[];
    sections?: Array<{
      id?: string;
      outlineNodeId?: string;
      code: string;
      title: string;
      level?: number;
      sectionType?: string;
      objective?: string;
      targetWords?: number;
      contentMarkdown: string;
      orderIndex?: number;
    }>;
  };
  createdAt: string;
}

export interface StudioQualityReport {
  id: string;
  executedAt: string;
  overallScore: number;
  verifiedStatus: 'verified' | 'needs_review' | 'failed_checks';
  checksExecutedJson: Array<{
    key: string;
    label: string;
    passed: boolean;
    score: number;
    details: string;
  }>;
  issuesJson: Array<{
    id: string;
    severity: 'critical' | 'warning' | 'info';
    category: string;
    sectionCode?: string;
    title: string;
    description: string;
    suggestion: string;
  }>;
  summaryText: string;
}

export interface StudioStatusPayload {
  ai: {
    openai: { configured: boolean; label: string; fastModel: string; proModel: string };
    gemini: { configured: boolean; label: string; fastModel: string; proModel: string };
    anyConfigured: boolean;
    availableProviders: string[];
    missingEnvVars: string[];
  };
  research: {
    generalWebSearchConfigured: boolean;
    openAcademicSourcesActive: boolean;
    activeProviders: string[];
    missingGeneralWebKeys: string[];
  };
  quota: {
    planKey: string;
    planName: string;
    isAdmin: boolean;
    creditsRemaining: number;
    maxProjects: number;
    maxTargetPages: number;
    maxMonthlyGenerations: number;
    maxFilesPerProject: number;
    currentProjectsCount: number;
    currentMonthlyGenerations: number;
  };
  usageTotals: {
    totalTokens: number;
    totalCredits: number;
    totalCostUsd: number;
    monthlyJobsCount: number;
  };
}

export interface StudioProjectBundle {
  project: StudioProject;
  template: StudioTemplate | null;
  inputs: StudioProjectInput[];
  files: StudioFileItem[];
  sources: StudioSourceItem[];
  outline: StudioOutlineNode[];
  sections: StudioSection[];
  jobs: StudioJob[];
  activeJob: StudioJob | null;
  activeJobSteps: StudioJobStep[];
  versions: StudioVersion[];
  latestQuality: StudioQualityReport | null;
}
