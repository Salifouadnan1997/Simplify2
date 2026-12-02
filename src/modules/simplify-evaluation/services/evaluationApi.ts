import { authService } from '../../../lib/authService';
import type {
  CandidateAnswerPayload,
  ChapterQuestionQuota,
  DifficultyDistributionMode,
  DocumentAnalysisReport,
  EvaluationCopyDetail,
  EvaluationCopyRow,
  EvaluationDifficulty,
  EvaluationNotificationItem,
  EvaluationQuestionItem,
  EvaluationQuestionType,
  EvaluationStatistics,
  EvaluationSummary,
  ExamSheetTemplate,
  ExamTemplateSection,
  ExamTemplateSnapshot,
  PrintableExamStyle,
  PrintableHeaderConfig,
  QuestionBankItem,
  TemplateGenerationQualityReport,
  TemplatePedagogicalLevel,
} from '../types/evaluationTypes';

async function getAuthHeaders(json = true): Promise<Record<string, string>> {
  const token = await authService.getFreshToken();
  const headers: Record<string, string> = {};
  if (json) headers['Content-Type'] = 'application/json';
  if (token) headers['Authorization'] = `Bearer ${token}`;
  return headers;
}

async function requestJson<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, options);
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data?.success === false) {
    const err: any = new Error(data?.error || `Erreur serveur (${res.status})`);
    err.status = res.status;
    err.code = data?.code;
    err.payload = data;
    throw err;
  }
  return data as T;
}

export async function downloadAuthorizedFile(url: string, fallbackFilename: string): Promise<void> {
  const headers = await getAuthHeaders(false);
  const res = await fetch(url, { headers });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data?.error || `Échec du téléchargement (${res.status})`);
  }
  const blob = await res.blob();
  const disp = res.headers.get('Content-Disposition') || '';
  const match = /filename="?([^";]+)"?/i.exec(disp);
  const filename = match?.[1] || fallbackFilename;
  const objUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = objUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(objUrl), 2500);
}

export async function downloadPublicFile(url: string, fallbackFilename: string): Promise<void> {
  const res = await fetch(url);
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data?.error || `Échec du téléchargement (${res.status})`);
  }
  const blob = await res.blob();
  const objUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = objUrl;
  a.download = fallbackFilename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(objUrl), 2500);
}

export const evaluationApi = {
  // Teacher endpoints
  async listEvaluations() {
    const headers = await getAuthHeaders();
    return requestJson<{ evaluations: EvaluationSummary[] }>('/api/evaluations', { headers });
  },

  async getCreationSources() {
    const headers = await getAuthHeaders();
    return requestJson<{
      simplifyDocuments: any[];
      learningSources: any[];
      quizzes: any[];
      bankQuestionsCount: number;
      pastEvaluations: any[];
    }>('/api/evaluations/sources', { headers });
  },

  async resolveSourceSections(payload: {
    sourceDocumentId?: string;
    simplifyDocumentId?: string;
    extractedText?: string;
    originalFilename?: string;
    mimeType?: string;
    fileSize?: number;
    pageCount?: number;
    usedOcr?: boolean;
  }) {
    const headers = await getAuthHeaders();
    return requestJson<{
      sourceDocument: {
        id: string;
        originalFilename: string;
        pageCount: number;
        wordCount: number;
      };
      sections: Array<{
        index: number;
        reference: string;
        heading: string;
        sentenceCount: number;
        bulletCount: number;
        preview: string;
      }>;
    }>('/api/evaluations/sources/sections', {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    });
  },

  async generateQuestionsFromSource(payload: {
    sourceDocumentId?: string;
    simplifyDocumentId?: string;
    questionCount?: number;
    difficulty?: string;
    questionTypeMode?: string;
    selectedSectionIndices?: number[];
    subject?: string;
    classLevel?: string;
    includeFillBlank?: boolean;
  }) {
    const headers = await getAuthHeaders();
    return requestJson<{
      sourceDocumentId: string;
      suggestedTitle: string;
      suggestedDescription: string;
      questions: EvaluationQuestionItem[];
      warningMessage?: string;
    }>('/api/evaluations/generate-from-source', {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    });
  },

  async importFromQuiz(quizId: string, subject = '', classLevel = '') {
    const headers = await getAuthHeaders();
    return requestJson<{ quizTitle: string; questions: EvaluationQuestionItem[] }>(
      '/api/evaluations/import-from-quiz',
      {
        method: 'POST',
        headers,
        body: JSON.stringify({ quizId, subject, classLevel }),
      }
    );
  },

  async createEvaluation(payload: any) {
    const headers = await getAuthHeaders();
    return requestJson<{ evaluation: EvaluationSummary; questions: EvaluationQuestionItem[] }>(
      '/api/evaluations',
      { method: 'POST', headers, body: JSON.stringify(payload) }
    );
  },

  async getEvaluation(id: string) {
    const headers = await getAuthHeaders();
    return requestJson<{ evaluation: EvaluationSummary; questions: EvaluationQuestionItem[] }>(
      `/api/evaluations/${encodeURIComponent(id)}`,
      { headers }
    );
  },

  async updateEvaluation(id: string, updates: any) {
    const headers = await getAuthHeaders();
    return requestJson<{ evaluation: EvaluationSummary; questions: EvaluationQuestionItem[] }>(
      `/api/evaluations/${encodeURIComponent(id)}`,
      { method: 'PUT', headers, body: JSON.stringify(updates) }
    );
  },

  async deleteEvaluation(id: string) {
    const headers = await getAuthHeaders();
    return requestJson<{ success: boolean }>(`/api/evaluations/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers,
    });
  },

  async duplicateEvaluation(id: string) {
    const headers = await getAuthHeaders();
    return requestJson<{ evaluation: EvaluationSummary; questions: EvaluationQuestionItem[] }>(
      `/api/evaluations/${encodeURIComponent(id)}/duplicate`,
      { method: 'POST', headers }
    );
  },

  async publishEvaluation(id: string) {
    const headers = await getAuthHeaders();
    return requestJson<{ evaluation: EvaluationSummary; questions: EvaluationQuestionItem[] }>(
      `/api/evaluations/${encodeURIComponent(id)}/publish`,
      { method: 'POST', headers }
    );
  },

  async setEvaluationStatus(id: string, status: 'closed' | 'archived' | 'open') {
    const headers = await getAuthHeaders();
    return requestJson<{ evaluation: EvaluationSummary }>(
      `/api/evaluations/${encodeURIComponent(id)}/status`,
      { method: 'POST', headers, body: JSON.stringify({ status }) }
    );
  },

  // Question Bank
  async listQuestionBank(filters?: Record<string, string>) {
    const headers = await getAuthHeaders();
    const qs = filters ? `?${new URLSearchParams(filters).toString()}` : '';
    return requestJson<{ items: QuestionBankItem[] }>(`/api/evaluations/question-bank${qs}`, {
      headers,
    });
  },

  async saveQuestionBankItem(item: Partial<QuestionBankItem>) {
    const headers = await getAuthHeaders();
    return requestJson<{ item: QuestionBankItem }>('/api/evaluations/question-bank', {
      method: 'POST',
      headers,
      body: JSON.stringify(item),
    });
  },

  async deleteQuestionBankItem(bankId: string) {
    const headers = await getAuthHeaders();
    return requestJson<{ success: boolean }>(
      `/api/evaluations/question-bank/${encodeURIComponent(bankId)}`,
      { method: 'DELETE', headers }
    );
  },

  // Smart Exam Sheet Library (Fiches d'épreuves)
  async listTemplates(filters?: {
    category?: string;
    educationLevel?: string;
    search?: string;
    onlyFavorites?: boolean;
    onlyCustom?: boolean;
    sortBy?: 'category' | 'alphabetical' | 'date';
  }) {
    const headers = await getAuthHeaders();
    const params = new URLSearchParams();
    if (filters?.category) params.set('category', filters.category);
    if (filters?.educationLevel) params.set('educationLevel', filters.educationLevel);
    if (filters?.search) params.set('search', filters.search);
    if (filters?.onlyFavorites) params.set('onlyFavorites', 'true');
    if (filters?.onlyCustom) params.set('onlyCustom', 'true');
    if (filters?.sortBy) params.set('sortBy', filters.sortBy);
    const qs = params.toString() ? `?${params.toString()}` : '';
    return requestJson<{ templates: ExamSheetTemplate[] }>(
      `/api/evaluations/templates${qs}`,
      { headers }
    );
  },

  async getTemplate(templateId: string) {
    const headers = await getAuthHeaders();
    return requestJson<{ template: ExamSheetTemplate }>(
      `/api/evaluations/templates/${encodeURIComponent(templateId)}`,
      { headers }
    );
  },

  async createCustomTemplate(payload: Partial<ExamSheetTemplate>) {
    const headers = await getAuthHeaders();
    return requestJson<{ template: ExamSheetTemplate }>('/api/evaluations/templates', {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    });
  },

  async updateCustomTemplate(templateId: string, payload: Partial<ExamSheetTemplate>) {
    const headers = await getAuthHeaders();
    return requestJson<{ template: ExamSheetTemplate }>(
      `/api/evaluations/templates/${encodeURIComponent(templateId)}`,
      {
        method: 'PUT',
        headers,
        body: JSON.stringify(payload),
      }
    );
  },

  async deleteCustomTemplate(templateId: string) {
    const headers = await getAuthHeaders();
    return requestJson<{ success: boolean }>(
      `/api/evaluations/templates/${encodeURIComponent(templateId)}`,
      { method: 'DELETE', headers }
    );
  },

  async duplicateTemplate(templateId: string) {
    const headers = await getAuthHeaders();
    return requestJson<{ template: ExamSheetTemplate }>(
      `/api/evaluations/templates/${encodeURIComponent(templateId)}/duplicate`,
      { method: 'POST', headers }
    );
  },

  async toggleTemplateFavorite(templateId: string) {
    const headers = await getAuthHeaders();
    return requestJson<{ templateId: string; isFavorite: boolean }>(
      `/api/evaluations/templates/${encodeURIComponent(templateId)}/favorite`,
      { method: 'POST', headers }
    );
  },

  async analyzeDocumentsForTemplate(payload: {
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
  }) {
    const headers = await getAuthHeaders();
    return requestJson<{ report: DocumentAnalysisReport }>(
      '/api/evaluations/templates/analyze-documents',
      {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
      }
    );
  },

  async generateEvaluationFromTemplate(payload: {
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
  }) {
    const headers = await getAuthHeaders();
    return requestJson<{
      evaluation?: EvaluationSummary;
      questions: EvaluationQuestionItem[];
      templateSnapshot: ExamTemplateSnapshot;
      qualityReport: TemplateGenerationQualityReport;
    }>('/api/evaluations/templates/generate-evaluation', {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    });
  },

  async regenerateSingleQuestion(payload: {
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
  }) {
    const headers = await getAuthHeaders();
    return requestJson<{ question: EvaluationQuestionItem }>(
      '/api/evaluations/regenerate-question',
      {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
      }
    );
  },

  async downloadPrintableExamSubjectPdf(
    evaluationId: string,
    opts?: {
      style?: PrintableExamStyle;
      institutionName?: string;
      academicYear?: string;
      showWordBank?: boolean;
      fallbackFilename?: string;
    }
  ) {
    const params = new URLSearchParams();
    if (opts?.style) params.set('style', opts.style);
    if (opts?.institutionName !== undefined) params.set('institutionName', opts.institutionName);
    if (opts?.academicYear !== undefined) params.set('academicYear', opts.academicYear);
    if (opts?.showWordBank) params.set('showWordBank', 'true');
    const qs = params.toString() ? `?${params.toString()}` : '';
    return downloadAuthorizedFile(
      `/api/evaluations/${encodeURIComponent(evaluationId)}/export/printable-exam${qs}`,
      opts?.fallbackFilename || 'sujet-examen-imprimable.pdf'
    );
  },

  async downloadPrintableAnswerKeyPdf(evaluationId: string, fallbackFilename?: string) {
    return downloadAuthorizedFile(
      `/api/evaluations/${encodeURIComponent(evaluationId)}/export/printable-answer-key`,
      fallbackFilename || 'corrige-enseignant-separe.pdf'
    );
  },

  // Copies & Manual Grading
  async listCopies(evaluationId: string) {
    const headers = await getAuthHeaders();
    return requestJson<{ copies: EvaluationCopyRow[] }>(
      `/api/evaluations/${encodeURIComponent(evaluationId)}/copies`,
      { headers }
    );
  },

  async getCopyDetail(evaluationId: string, attemptId: string) {
    const headers = await getAuthHeaders();
    return requestJson<EvaluationCopyDetail>(
      `/api/evaluations/${encodeURIComponent(evaluationId)}/copies/${encodeURIComponent(attemptId)}`,
      { headers }
    );
  },

  async gradeCopyQuestion(
    evaluationId: string,
    attemptId: string,
    payload: { questionId: string; manualPoints: number; teacherComment: string; reason?: string }
  ) {
    const headers = await getAuthHeaders();
    return requestJson<EvaluationCopyDetail>(
      `/api/evaluations/${encodeURIComponent(evaluationId)}/copies/${encodeURIComponent(attemptId)}/grade`,
      { method: 'POST', headers, body: JSON.stringify(payload) }
    );
  },

  async validateCopy(
    evaluationId: string,
    attemptId: string,
    payload: { teacherGlobalFeedback?: string; publishToCandidate?: boolean }
  ) {
    const headers = await getAuthHeaders();
    return requestJson<EvaluationCopyDetail>(
      `/api/evaluations/${encodeURIComponent(evaluationId)}/copies/${encodeURIComponent(attemptId)}/validate`,
      { method: 'POST', headers, body: JSON.stringify(payload) }
    );
  },

  async publishAllValidatedResults(evaluationId: string) {
    const headers = await getAuthHeaders();
    return requestJson<{ publishedCount: number }>(
      `/api/evaluations/${encodeURIComponent(evaluationId)}/publish-results`,
      { method: 'POST', headers }
    );
  },

  async getStatistics(evaluationId: string) {
    const headers = await getAuthHeaders();
    return requestJson<{ stats: EvaluationStatistics }>(
      `/api/evaluations/${encodeURIComponent(evaluationId)}/stats`,
      { headers }
    );
  },

  async listNotifications(evaluationId: string) {
    const headers = await getAuthHeaders();
    return requestJson<{
      availability: {
        emailConfigured: boolean;
        emailProviderName: string;
        whatsappConfigured: boolean;
        whatsappProviderName: string;
      };
      notifications: EvaluationNotificationItem[];
    }>(`/api/evaluations/${encodeURIComponent(evaluationId)}/notifications`, { headers });
  },

  async sendNotifications(
    evaluationId: string,
    payload: { attemptIds?: string[]; channels: Array<'email' | 'whatsapp'> }
  ) {
    const headers = await getAuthHeaders();
    return requestJson<{
      availability: any;
      dispatchedCount: number;
      results: EvaluationNotificationItem[];
    }>(`/api/evaluations/${encodeURIComponent(evaluationId)}/notifications/send`, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    });
  },

  // Public candidate endpoints
  async getPublicEvaluation(publicToken: string) {
    return requestJson<{ evaluation: any }>(
      `/api/public/evaluations/${encodeURIComponent(publicToken)}`
    );
  },

  async startCandidateAttempt(publicToken: string, payload: any) {
    return requestJson<any>(`/api/public/evaluations/${encodeURIComponent(publicToken)}/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },

  async saveAttemptProgress(
    attemptToken: string,
    payload: {
      answers: Record<string, CandidateAnswerPayload>;
      flaggedQuestionIds?: string[];
      reminderEvents?: string[];
      offlineSync?: boolean;
    }
  ) {
    return requestJson<{
      saved: boolean;
      locked: boolean;
      expired: boolean;
      serverNowMs: number;
      expiresAtMs: number;
    }>(`/api/public/evaluations/attempts/${encodeURIComponent(attemptToken)}/save`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },

  async submitAttempt(attemptToken: string, answers?: Record<string, CandidateAnswerPayload>) {
    return requestJson<any>(
      `/api/public/evaluations/attempts/${encodeURIComponent(attemptToken)}/submit`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ answers }),
      }
    );
  },

  async getAttemptResult(attemptToken: string) {
    return requestJson<any>(
      `/api/public/evaluations/attempts/${encodeURIComponent(attemptToken)}/result`
    );
  },
};

// LocalStorage offline answer queue helpers (survives brief network drops safely)
export function saveOfflineAttemptDraft(
  attemptToken: string,
  data: {
    answers: Record<string, CandidateAnswerPayload>;
    flaggedQuestionIds: string[];
    updatedAtMs: number;
  }
) {
  try {
    localStorage.setItem(`simplify_eval_offline_${attemptToken}`, JSON.stringify(data));
  } catch {}
}

export function loadOfflineAttemptDraft(attemptToken: string): {
  answers: Record<string, CandidateAnswerPayload>;
  flaggedQuestionIds: string[];
  updatedAtMs: number;
} | null {
  try {
    const raw = localStorage.getItem(`simplify_eval_offline_${attemptToken}`);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function clearOfflineAttemptDraft(attemptToken: string) {
  try {
    localStorage.removeItem(`simplify_eval_offline_${attemptToken}`);
  } catch {}
}
