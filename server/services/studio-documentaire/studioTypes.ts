/**
 * Simplify Studio Documentaire — Shared Backend Domain Types
 * Strictly independent module (zero coupling to legacy DocumentEditor).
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
export type StudioAiConcreteProvider = 'openai' | 'gemini';

export type StudioAiTaskType =
  | 'analysis'
  | 'planning'
  | 'drafting'
  | 'editing'
  | 'quality'
  | 'research_synthesis';

export type StudioBibliographyStyle =
  | 'APA'
  | 'MLA'
  | 'Chicago'
  | 'Harvard'
  | 'IEEE'
  | 'Vancouver';

export type StudioVisualStyle =
  | 'academique'
  | 'professionnel'
  | 'institutionnel'
  | 'minimaliste';

export type StudioFieldValueStatus =
  | 'confirmed'
  | 'unknown'
  | 'to_research'
  | 'to_estimate';

export type StudioDataProvenance =
  | 'user_input'
  | 'imported_file'
  | 'web_research'
  | 'generated_hypothesis'
  | 'deterministic_calculation';

export type StudioTemplateCategory =
  | 'Académique'
  | 'Entrepreneuriat'
  | 'Gestion de projet'
  | 'Finance'
  | 'Administration'
  | 'Recherche'
  | 'Technique'
  | 'Institutionnel'
  | 'Autres';

export type StudioFieldType =
  | 'text'
  | 'textarea'
  | 'number'
  | 'select'
  | 'multiselect'
  | 'date'
  | 'currency'
  | 'boolean';

export interface StudioTemplateFieldDefinition {
  id: string;
  templateId: string;
  fieldKey: string;
  label: string;
  fieldType: StudioFieldType;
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
  code: string; // e.g. "1", "1.1", "2.3"
  title: string;
  level: 1 | 2 | 3;
  objective: string;
  targetWords: number;
  sectionType:
    | 'cover'
    | 'abstract'
    | 'introduction'
    | 'chapter'
    | 'methodology'
    | 'analysis'
    | 'financials'
    | 'recommendations'
    | 'conclusion'
    | 'bibliography'
    | 'annexe';
  orderIndex: number;
  parentId?: string | null;
}

export interface StudioTemplateDefinition {
  id: string;
  slug: string;
  name: string;
  category: StudioTemplateCategory;
  shortDescription: string;
  detailedDescription: string;
  iconEmoji: string;
  defaultPages: number;
  minPages: number;
  maxPages: number;
  supportsCalculations: boolean;
  calculationTypes: Array<'financial_plan' | 'project_management' | 'market_analysis'>;
  defaultBibliographyStyle: StudioBibliographyStyle;
  defaultVisualStyle: StudioVisualStyle;
  recommendedWebResearch: boolean;
  defaultOutline: Omit<StudioOutlineNode, 'id'>[];
  fields: Omit<StudioTemplateFieldDefinition, 'id' | 'templateId'>[];
}

export interface StudioProjectRecord {
  id: string;
  ownerUserId: number;
  ownerUid: string;
  ownerEmail: string;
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
  memoryJson: StudioProjectMemory;
  calculationsJson: StudioCalculationBundle | null;
  createdAt: string;
  updatedAt: string;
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

export interface StudioProjectMemory {
  subject: string;
  objectives: string[];
  problematic: string;
  specialInstructions: string;
  targetAudience: string;
  confirmedFacts: Array<{
    key: string;
    label: string;
    value: string;
    provenance: StudioDataProvenance;
  }>;
  explicitHypotheses: Array<{
    key: string;
    label: string;
    assumption: string;
    rationale: string;
  }>;
  terminologyGlossary: Array<{ term: string; definition: string }>;
  chapterSummaries: Array<{
    sectionId: string;
    code: string;
    title: string;
    summary: string;
    keyFigures: string[];
  }>;
  detectedContradictions: Array<{
    topic: string;
    description: string;
    sources: string[];
  }>;
  geographicContext?: StudioGeographicFieldConfig[];
  lastUpdatedAt: string;
}

export interface StudioProjectInputRecord {
  id: string;
  projectId: string;
  fieldKey: string;
  label: string;
  valueText: string;
  valueStatus: StudioFieldValueStatus;
  provenance: StudioDataProvenance;
  updatedAt: string;
}

export interface StudioFileRecord {
  id: string;
  projectId: string;
  ownerUserId: number;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  extractedText: string;
  summaryText: string;
  detectedHeadings: string[];
  extractedTablesJson: Array<{
    title: string;
    headers: string[];
    rows: string[][];
  }>;
  keyFactsJson: string[];
  mappedSectionCodes: string[];
  analysisStatus: 'pending' | 'analyzed' | 'error';
  errorMessage: string | null;
  createdAt: string;
}

export interface StudioSourceRecord {
  id: string;
  projectId: string;
  title: string;
  url: string;
  domain: string;
  author: string;
  publicationDate: string;
  accessedAt: string;
  provider: string;
  queryUsed: string;
  snippet: string;
  extractedContent: string;
  doi: string;
  verificationStatus: 'verified' | 'unverified';
  linkedSectionCodes: string[];
  formattedCitationsJson: Record<StudioBibliographyStyle, string>;
  createdAt: string;
}

export interface StudioSectionRecord {
  id: string;
  projectId: string;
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
  sourceIdsJson: string[];
  tablesJson: Array<{
    id: string;
    title: string;
    headers: string[];
    rows: string[][];
    footnote?: string;
  }>;
  chartsJson: Array<{
    id: string;
    title: string;
    chartType: 'bar' | 'line' | 'pie';
    labels: string[];
    datasets: Array<{ label: string; data: number[] }>;
    unit?: string;
  }>;
  orderIndex: number;
  updatedAt: string;
}

export type StudioJobStatus =
  | 'pending'
  | 'running'
  | 'completed'
  | 'failed'
  | 'cancelled';

export interface StudioGenerationJobRecord {
  id: string;
  projectId: string;
  ownerUserId: number;
  idempotencyKey: string;
  status: StudioJobStatus;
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
  cancelRequested: boolean;
  lockedByInstance: string | null;
  lockedAt: string | null;
  startedAt: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface StudioGenerationStepRecord {
  id: string;
  jobId: string;
  projectId: string;
  stepOrder: number;
  stepKey: string;
  stepTitle: string;
  sectionId: string | null;
  status: 'pending' | 'running' | 'completed' | 'failed' | 'skipped';
  attempts: number;
  providerUsed: string | null;
  modelUsed: string | null;
  tokensPrompt: number;
  tokensCompletion: number;
  durationMs: number;
  outputSummary: string;
  errorMessage: string | null;
  startedAt: string | null;
  completedAt: string | null;
}

export interface StudioVersionRecord {
  id: string;
  projectId: string;
  versionNumber: number;
  label: string;
  createdByAction: string;
  wordCount: number;
  snapshotJson: {
    title: string;
    subtitle: string;
    outline: StudioOutlineNode[];
    sections: Array<{
      id: string;
      code: string;
      title: string;
      level: number;
      sectionType: string;
      contentMarkdown: string;
      orderIndex: number;
    }>;
  };
  createdAt: string;
}

export interface StudioQualityIssue {
  id: string;
  severity: 'critical' | 'warning' | 'info';
  category:
    | 'structure'
    | 'coherence'
    | 'repetition'
    | 'contradiction'
    | 'language'
    | 'tables'
    | 'calculations'
    | 'bibliography'
    | 'objectives'
    | 'provenance';
  sectionCode?: string;
  title: string;
  description: string;
  suggestion: string;
}

export interface StudioQualityReportRecord {
  id: string;
  projectId: string;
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
  issuesJson: StudioQualityIssue[];
  summaryText: string;
  aiReviewUsed: boolean;
}

export interface StudioUsageRecord {
  id: string;
  projectId: string | null;
  ownerUserId: number;
  jobId: string | null;
  taskType: string;
  provider: string;
  model: string;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  estimatedCostUsd: number;
  creditsCharged: number;
  idempotencyRef: string;
  createdAt: string;
}

export interface StudioFinancialScenario {
  name: 'Prudent' | 'Central' | 'Optimiste';
  multiplier: number;
  yearlyRows: Array<{
    year: number;
    revenue: number;
    variableCosts: number;
    fixedCosts: number;
    grossMargin: number;
    netResult: number;
    cumulativeCashFlow: number;
  }>;
  totalRevenue: number;
  totalNetResult: number;
  breakEvenRevenue: number;
  roiPercent: number;
  paybackMonths: number | null;
}

export interface StudioCalculationBundle {
  generatedAt: string;
  currency: string;
  assumptions: Array<{
    key: string;
    label: string;
    value: string;
    provenance: 'confirmed' | 'hypothesis';
  }>;
  financialModel?: {
    initialInvestment: number;
    monthlyFixedCosts: number;
    variableCostRatio: number;
    workingCapitalBfr: number;
    year1Revenue: number;
    annualGrowthRate: number;
    horizonYears: number;
    scenarios: StudioFinancialScenario[];
    markdownSummary: string;
  };
  projectManagement?: {
    totalBudget: number;
    budgetBreakdown: Array<{
      category: string;
      amount: number;
      sharePercent: number;
      provenance: 'confirmed' | 'hypothesis';
    }>;
    milestones: Array<{
      phase: string;
      startMonth: number;
      endMonth: number;
      deliverable: string;
      owner: string;
    }>;
    raciMatrix: Array<{
      activity: string;
      R: string;
      A: string;
      C: string;
      I: string;
    }>;
    riskMatrix: Array<{
      risk: string;
      probability: 'Faible' | 'Moyenne' | 'Élevée';
      impact: 'Faible' | 'Moyen' | 'Élevé';
      score: number;
      mitigation: string;
    }>;
    kpis: Array<{
      indicator: string;
      target: string;
      frequency: string;
    }>;
    markdownSummary: string;
  };
  marketAnalysis?: {
    swot: {
      strengths: string[];
      weaknesses: string[];
      opportunities: string[];
      threats: string[];
    };
    pestel: Array<{
      dimension: 'Politique' | 'Économique' | 'Socioculturel' | 'Technologique' | 'Écologique' | 'Légal';
      factors: string[];
    }>;
    markdownSummary: string;
  };
}
