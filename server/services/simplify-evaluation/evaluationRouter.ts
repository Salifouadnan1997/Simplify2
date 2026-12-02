/**
 * Simplify Évaluation — Express API Router
 *
 * Mounts:
 * - Teacher authenticated routes under `/api/evaluations/*`
 * - Public candidate composition & results routes under `/api/public/evaluations/*`
 */

import { Router, type NextFunction, type Request, type Response } from 'express';
import {
  buildCandidateCopyPdfBuffer,
  closeOrArchiveEvaluationForOwner,
  computeEvaluationStatisticsForOwner,
  createEvaluationForOwner,
  deleteEvaluationForOwner,
  deleteQuestionBankItemForOwner,
  duplicateEvaluationForOwner,
  ensureEvaluationsDatabaseInitialized,
  exportEvaluationCsvContent,
  exportEvaluationExcelBuffer,
  exportEvaluationZipCopiesBuffer,
  generateDraftQuestionsFromLearnSource,
  getCandidateAttemptResult,
  getEvaluationCopyDetailForOwner,
  getEvaluationDetailForOwner,
  getPublicEvaluationInfo,
  getTeacherCreationSources,
  gradeCopyQuestionManuallyForOwner,
  importQuestionsFromQuizForTeacher,
  listEvaluationCopiesForOwner,
  listEvaluationNotificationsForOwner,
  listEvaluationsForOwner,
  listQuestionBankForOwner,
  publishAllValidatedResultsForOwner,
  publishEvaluationForOwner,
  resolveSourceSectionsForTeacher,
  saveCandidateAttemptProgress,
  sendEvaluationNotificationsForOwner,
  startCandidateAttempt,
  submitCandidateAttempt,
  updateEvaluationForOwner,
  upsertQuestionBankItemForOwner,
  validateAndPublishCopyForOwner,
} from './evaluationStore.ts';
import {
  generateCandidateResultReportPdfBuffer,
  generatePrintableAnswerKeyPdfBuffer,
  generatePrintableExamSubjectPdfBuffer,
} from './evaluationPdf.ts';
import {
  analyzeDocumentsForTemplate,
  createOrUpdateCustomTemplateForOwner,
  deleteCustomTemplateForOwner,
  duplicateTemplateForOwner,
  generateEvaluationFromTemplateForOwner,
  getTemplateForTeacher,
  listTemplatesForTeacher,
  regenerateSingleQuestionFromSourceForOwner,
  toggleTemplateFavoriteForOwner,
} from './evaluationTemplates.ts';

type AuthMiddleware = (req: Request, res: Response, next: NextFunction) => any;

function sanitizeError(err: any, fallback = "Une erreur est survenue dans Simplify Évaluation."): string {
  const raw = String(err?.message || err || '');
  if (!raw || /permission denied|schema public|relation|syntax error|postgresql|pg_|sqlstate/i.test(raw)) {
    return fallback;
  }
  return raw;
}

export function createSimplifyEvaluationRouters(requireStrictAuth: AuthMiddleware) {
  const teacherRouter = Router();
  const publicRouter = Router();

  teacherRouter.use(requireStrictAuth);

  // Dashboard list
  teacherRouter.get('/', async (req: any, res: Response) => {
    try {
      const evaluations = await listEvaluationsForOwner(req.dbUser.id);
      res.json({ success: true, evaluations });
    } catch (e: any) {
      res.status(500).json({ success: false, error: sanitizeError(e) });
    }
  });

  // Simplify Learn + Question Bank + Past Evaluations sources
  teacherRouter.get('/sources', async (req: any, res: Response) => {
    try {
      const sources = await getTeacherCreationSources(req.dbUser.id);
      res.json({ success: true, ...sources });
    } catch (e: any) {
      res.status(500).json({ success: false, error: sanitizeError(e) });
    }
  });

  // Resolve sections/chapters from a Simplify document, existing learning source, or uploaded extracted text
  teacherRouter.post('/sources/sections', async (req: any, res: Response) => {
    try {
      const result = await resolveSourceSectionsForTeacher(req.dbUser.id, req.body || {});
      res.json({ success: true, ...result });
    } catch (e: any) {
      res.status(400).json({ success: false, error: sanitizeError(e) });
    }
  });

  // Generate draft questions via Simplify Learn deterministic engine (supports chapter selection)
  teacherRouter.post('/generate-from-source', async (req: any, res: Response) => {
    try {
      const result = await generateDraftQuestionsFromLearnSource(req.dbUser.id, req.body || {});
      res.json({ success: true, ...result });
    } catch (e: any) {
      res.status(400).json({ success: false, error: sanitizeError(e) });
    }
  });

  // Import questions from an existing Simplify Learn quiz
  teacherRouter.post('/import-from-quiz', async (req: any, res: Response) => {
    try {
      const quizId = String(req.body?.quizId || '').trim();
      if (!quizId) {
        return res.status(400).json({ success: false, error: 'Identifiant de quiz manquant.' });
      }
      const result = await importQuestionsFromQuizForTeacher(
        req.dbUser.id,
        quizId,
        req.body?.subject || '',
        req.body?.classLevel || ''
      );
      res.json({ success: true, ...result });
    } catch (e: any) {
      res.status(400).json({ success: false, error: sanitizeError(e) });
    }
  });

  // Question Bank CRUD (must come before `/:id`)
  teacherRouter.get('/question-bank', async (req: any, res: Response) => {
    try {
      const items = await listQuestionBankForOwner(req.dbUser.id, {
        subject: req.query?.subject ? String(req.query.subject) : undefined,
        chapter: req.query?.chapter ? String(req.query.chapter) : undefined,
        classLevel: req.query?.classLevel ? String(req.query.classLevel) : undefined,
        questionType: req.query?.questionType ? String(req.query.questionType) : undefined,
        difficulty: req.query?.difficulty ? String(req.query.difficulty) : undefined,
        search: req.query?.search ? String(req.query.search) : undefined,
      });
      res.json({ success: true, items });
    } catch (e: any) {
      res.status(500).json({ success: false, error: sanitizeError(e) });
    }
  });

  teacherRouter.post('/question-bank', async (req: any, res: Response) => {
    try {
      const item = await upsertQuestionBankItemForOwner(req.dbUser.id, req.body || {});
      res.json({ success: true, item });
    } catch (e: any) {
      res.status(400).json({ success: false, error: sanitizeError(e) });
    }
  });

  teacherRouter.delete('/question-bank/:bankId', async (req: any, res: Response) => {
    try {
      const ok = await deleteQuestionBankItemForOwner(req.dbUser.id, req.params.bankId);
      if (!ok) {
        return res.status(404).json({ success: false, error: 'Question introuvable.' });
      }
      res.json({ success: true });
    } catch (e: any) {
      res.status(500).json({ success: false, error: sanitizeError(e) });
    }
  });

  // ============================================================================
  // SMART EXAM SHEET LIBRARY (BIBLIOTHÈQUE INTELLIGENTE DE FICHES D'ÉPREUVES)
  // ============================================================================

  teacherRouter.get('/templates', async (req: any, res: Response) => {
    try {
      const templates = await listTemplatesForTeacher(req.dbUser.id, {
        category: req.query?.category ? String(req.query.category) : undefined,
        educationLevel: req.query?.educationLevel ? String(req.query.educationLevel) : undefined,
        search: req.query?.search ? String(req.query.search) : undefined,
        onlyFavorites: req.query?.onlyFavorites === 'true',
        onlyCustom: req.query?.onlyCustom === 'true',
        sortBy:
          req.query?.sortBy === 'alphabetical' || req.query?.sortBy === 'date'
            ? req.query.sortBy
            : 'category',
      });
      res.json({ success: true, templates });
    } catch (e: any) {
      res.status(e?.status || 500).json({ success: false, error: sanitizeError(e) });
    }
  });

  teacherRouter.post('/templates/analyze-documents', async (req: any, res: Response) => {
    try {
      const report = await analyzeDocumentsForTemplate(req.dbUser.id, req.body || {});
      res.json({ success: true, report });
    } catch (e: any) {
      res.status(e?.status || 400).json({
        success: false,
        code: e?.code || 'ANALYZE_ERROR',
        error: sanitizeError(e),
      });
    }
  });

  teacherRouter.post('/templates/generate-evaluation', async (req: any, res: Response) => {
    try {
      const generated = await generateEvaluationFromTemplateForOwner(
        req.dbUser.id,
        req.body || {}
      );
      res.status(201).json({ success: true, ...generated });
    } catch (e: any) {
      res.status(e?.status || 400).json({
        success: false,
        code: e?.code || 'GENERATE_ERROR',
        error: sanitizeError(e),
      });
    }
  });

  teacherRouter.post('/templates', async (req: any, res: Response) => {
    try {
      const template = await createOrUpdateCustomTemplateForOwner(req.dbUser.id, req.body || {});
      res.status(201).json({ success: true, template });
    } catch (e: any) {
      res.status(e?.status || 400).json({
        success: false,
        code: e?.code || 'TEMPLATE_CREATE_ERROR',
        error: sanitizeError(e),
      });
    }
  });

  teacherRouter.get('/templates/:templateId', async (req: any, res: Response) => {
    try {
      const template = await getTemplateForTeacher(req.dbUser.id, req.params.templateId);
      if (!template) {
        return res.status(404).json({ success: false, error: "Fiche d'épreuve introuvable." });
      }
      res.json({ success: true, template });
    } catch (e: any) {
      res.status(e?.status || 500).json({ success: false, error: sanitizeError(e) });
    }
  });

  teacherRouter.put('/templates/:templateId', async (req: any, res: Response) => {
    try {
      const template = await createOrUpdateCustomTemplateForOwner(req.dbUser.id, {
        ...(req.body || {}),
        id: req.params.templateId,
      });
      res.json({ success: true, template });
    } catch (e: any) {
      res.status(e?.status || 400).json({
        success: false,
        code: e?.code || 'TEMPLATE_UPDATE_ERROR',
        error: sanitizeError(e),
      });
    }
  });

  teacherRouter.delete('/templates/:templateId', async (req: any, res: Response) => {
    try {
      await deleteCustomTemplateForOwner(req.dbUser.id, req.params.templateId);
      res.json({ success: true });
    } catch (e: any) {
      res.status(e?.status || 400).json({
        success: false,
        code: e?.code || 'TEMPLATE_DELETE_ERROR',
        error: sanitizeError(e),
      });
    }
  });

  teacherRouter.post('/templates/:templateId/duplicate', async (req: any, res: Response) => {
    try {
      const template = await duplicateTemplateForOwner(req.dbUser.id, req.params.templateId);
      res.status(201).json({ success: true, template });
    } catch (e: any) {
      res.status(e?.status || 400).json({
        success: false,
        code: e?.code || 'TEMPLATE_DUPLICATE_ERROR',
        error: sanitizeError(e),
      });
    }
  });

  teacherRouter.post('/templates/:templateId/favorite', async (req: any, res: Response) => {
    try {
      const fav = await toggleTemplateFavoriteForOwner(req.dbUser.id, req.params.templateId);
      res.json({ success: true, ...fav });
    } catch (e: any) {
      res.status(e?.status || 400).json({
        success: false,
        code: e?.code || 'TEMPLATE_FAVORITE_ERROR',
        error: sanitizeError(e),
      });
    }
  });

  teacherRouter.post('/regenerate-question', async (req: any, res: Response) => {
    try {
      const result = await regenerateSingleQuestionFromSourceForOwner(
        req.dbUser.id,
        req.body || {}
      );
      res.json({ success: true, ...result });
    } catch (e: any) {
      res.status(e?.status || 400).json({
        success: false,
        code: e?.code || 'REGENERATE_ERROR',
        error: sanitizeError(e),
      });
    }
  });

  // Create evaluation
  teacherRouter.post('/', async (req: any, res: Response) => {
    try {
      const created = await createEvaluationForOwner(req.dbUser.id, req.body || {});
      res.status(201).json({ success: true, ...created });
    } catch (e: any) {
      res.status(400).json({ success: false, error: sanitizeError(e) });
    }
  });

  // Get evaluation detail
  teacherRouter.get('/:id', async (req: any, res: Response) => {
    try {
      const detail = await getEvaluationDetailForOwner(req.dbUser.id, req.params.id);
      if (!detail) {
        return res.status(404).json({ success: false, error: 'Évaluation introuvable.' });
      }
      res.json({ success: true, ...detail });
    } catch (e: any) {
      res.status(500).json({ success: false, error: sanitizeError(e) });
    }
  });

  // Update evaluation & questions
  teacherRouter.put('/:id', async (req: any, res: Response) => {
    try {
      const updated = await updateEvaluationForOwner(req.dbUser.id, req.params.id, req.body || {});
      if (!updated) {
        return res.status(404).json({ success: false, error: 'Évaluation introuvable.' });
      }
      res.json({ success: true, ...updated });
    } catch (e: any) {
      res.status(400).json({ success: false, error: sanitizeError(e) });
    }
  });

  teacherRouter.delete('/:id', async (req: any, res: Response) => {
    try {
      const ok = await deleteEvaluationForOwner(req.dbUser.id, req.params.id);
      if (!ok) {
        return res.status(404).json({ success: false, error: 'Évaluation introuvable.' });
      }
      res.json({ success: true });
    } catch (e: any) {
      res.status(500).json({ success: false, error: sanitizeError(e) });
    }
  });

  teacherRouter.post('/:id/duplicate', async (req: any, res: Response) => {
    try {
      const dup = await duplicateEvaluationForOwner(req.dbUser.id, req.params.id);
      if (!dup) {
        return res.status(404).json({ success: false, error: 'Évaluation introuvable.' });
      }
      res.status(201).json({ success: true, ...dup });
    } catch (e: any) {
      res.status(400).json({ success: false, error: sanitizeError(e) });
    }
  });

  teacherRouter.post('/:id/publish', async (req: any, res: Response) => {
    try {
      const result = await publishEvaluationForOwner(req.dbUser.id, req.params.id);
      res.json({ success: true, ...result });
    } catch (e: any) {
      res.status(400).json({ success: false, error: sanitizeError(e) });
    }
  });

  teacherRouter.post('/:id/status', async (req: any, res: Response) => {
    try {
      const status = String(req.body?.status || '') as 'closed' | 'archived' | 'open';
      if (!['closed', 'archived', 'open'].includes(status)) {
        return res.status(400).json({ success: false, error: 'Statut cible invalide.' });
      }
      const ev = await closeOrArchiveEvaluationForOwner(req.dbUser.id, req.params.id, status);
      if (!ev) {
        return res.status(404).json({ success: false, error: 'Évaluation introuvable.' });
      }
      res.json({ success: true, evaluation: ev });
    } catch (e: any) {
      res.status(400).json({ success: false, error: sanitizeError(e) });
    }
  });

  // Copies & Manual Grading
  teacherRouter.get('/:id/copies', async (req: any, res: Response) => {
    try {
      const copies = await listEvaluationCopiesForOwner(req.dbUser.id, req.params.id);
      res.json({ success: true, copies });
    } catch (e: any) {
      res.status(404).json({ success: false, error: sanitizeError(e) });
    }
  });

  teacherRouter.get('/:id/copies/:attemptId', async (req: any, res: Response) => {
    try {
      const detail = await getEvaluationCopyDetailForOwner(
        req.dbUser.id,
        req.params.id,
        req.params.attemptId
      );
      if (!detail) {
        return res.status(404).json({ success: false, error: 'Copie introuvable.' });
      }
      res.json({ success: true, ...detail });
    } catch (e: any) {
      res.status(404).json({ success: false, error: sanitizeError(e) });
    }
  });

  teacherRouter.post('/:id/copies/:attemptId/grade', async (req: any, res: Response) => {
    try {
      const updated = await gradeCopyQuestionManuallyForOwner({
        ownerId: req.dbUser.id,
        actorEmail: req.userEmail || req.dbUser.email || '',
        evaluationId: req.params.id,
        attemptId: req.params.attemptId,
        questionId: String(req.body?.questionId || ''),
        manualPoints: Number(req.body?.manualPoints ?? 0),
        teacherComment: req.body?.teacherComment || '',
        reason: req.body?.reason || '',
      });
      if (!updated) {
        return res.status(404).json({ success: false, error: 'Copie introuvable.' });
      }
      res.json({ success: true, ...updated });
    } catch (e: any) {
      res.status(400).json({ success: false, error: sanitizeError(e) });
    }
  });

  teacherRouter.post('/:id/copies/:attemptId/validate', async (req: any, res: Response) => {
    try {
      const updated = await validateAndPublishCopyForOwner({
        ownerId: req.dbUser.id,
        actorEmail: req.userEmail || req.dbUser.email || '',
        evaluationId: req.params.id,
        attemptId: req.params.attemptId,
        teacherGlobalFeedback: req.body?.teacherGlobalFeedback,
        publishToCandidate: req.body?.publishToCandidate !== false,
      });
      if (!updated) {
        return res.status(404).json({ success: false, error: 'Copie introuvable.' });
      }
      res.json({ success: true, ...updated });
    } catch (e: any) {
      res.status(400).json({ success: false, error: sanitizeError(e) });
    }
  });

  teacherRouter.post('/:id/publish-results', async (req: any, res: Response) => {
    try {
      const result = await publishAllValidatedResultsForOwner(
        req.dbUser.id,
        req.userEmail || req.dbUser.email || '',
        req.params.id
      );
      res.json({ success: true, ...result });
    } catch (e: any) {
      res.status(400).json({ success: false, error: sanitizeError(e) });
    }
  });

  // Pedagogical Statistics
  teacherRouter.get('/:id/stats', async (req: any, res: Response) => {
    try {
      const stats = await computeEvaluationStatisticsForOwner(req.dbUser.id, req.params.id);
      res.json({ success: true, stats });
    } catch (e: any) {
      res.status(404).json({ success: false, error: sanitizeError(e) });
    }
  });

  // Exports (Excel, CSV, ZIP, Individual PDF)
  teacherRouter.get('/:id/export/excel', async (req: any, res: Response) => {
    try {
      const { buffer, filename } = await exportEvaluationExcelBuffer(req.dbUser.id, req.params.id);
      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.send(buffer);
    } catch (e: any) {
      res.status(400).json({ success: false, error: sanitizeError(e) });
    }
  });

  teacherRouter.get('/:id/export/csv', async (req: any, res: Response) => {
    try {
      const { csv, filename } = await exportEvaluationCsvContent(req.dbUser.id, req.params.id);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.send(csv);
    } catch (e: any) {
      res.status(400).json({ success: false, error: sanitizeError(e) });
    }
  });

  teacherRouter.get('/:id/export/zip', async (req: any, res: Response) => {
    try {
      const { buffer, filename } = await exportEvaluationZipCopiesBuffer(
        req.dbUser.id,
        req.params.id
      );
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.send(buffer);
    } catch (e: any) {
      res.status(400).json({ success: false, error: sanitizeError(e) });
    }
  });

  teacherRouter.get('/:id/copies/:attemptId/export/pdf', async (req: any, res: Response) => {
    try {
      const evalDetail = await getEvaluationDetailForOwner(req.dbUser.id, req.params.id);
      const copyDetail = await getEvaluationCopyDetailForOwner(
        req.dbUser.id,
        req.params.id,
        req.params.attemptId
      );
      if (!evalDetail || !copyDetail) {
        return res.status(404).json({ success: false, error: 'Copie introuvable.' });
      }
      const pdfBuf = await buildCandidateCopyPdfBuffer({
        evaluationTitle: evalDetail.evaluation.title,
        subject: evalDetail.evaluation.subject,
        copyDetail,
      });
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="copie-${copyDetail.copy.lastName}-${copyDetail.copy.firstName}.pdf"`
      );
      res.send(pdfBuf);
    } catch (e: any) {
      res.status(400).json({ success: false, error: sanitizeError(e) });
    }
  });

  // Printable A4 Candidate Exam Subject PDF (WITHOUT ANSWERS)
  teacherRouter.get('/:id/export/printable-exam', async (req: any, res: Response) => {
    try {
      const detail = await getEvaluationDetailForOwner(req.dbUser.id, req.params.id);
      if (!detail) {
        return res.status(404).json({ success: false, error: 'Évaluation introuvable.' });
      }
      const style = req.query?.style ? String(req.query.style) : undefined;
      const institutionName = req.query?.institutionName
        ? String(req.query.institutionName)
        : undefined;
      const academicYear = req.query?.academicYear ? String(req.query.academicYear) : undefined;
      const showWordBank = req.query?.showWordBank === 'true';

      const pdfBuf = await generatePrintableExamSubjectPdfBuffer({
        evaluation: detail.evaluation,
        questions: detail.questions,
        style: style as any,
        headerConfig: {
          ...(detail.evaluation.templateSnapshot?.headerConfig || {}),
          ...(institutionName !== undefined ? { institutionName } : {}),
          ...(academicYear !== undefined ? { academicYear } : {}),
        },
        showWordBank,
      });

      const safeSlug =
        detail.evaluation.title
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '')
          .slice(0, 48) || 'epreuve';

      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="sujet-${safeSlug}.pdf"`);
      res.send(pdfBuf);
    } catch (e: any) {
      res.status(400).json({ success: false, error: sanitizeError(e) });
    }
  });

  // Separate Printable Teacher Answer Key PDF (CORRIGÉ ENSEIGNANT SÉPARÉ)
  teacherRouter.get('/:id/export/printable-answer-key', async (req: any, res: Response) => {
    try {
      const detail = await getEvaluationDetailForOwner(req.dbUser.id, req.params.id);
      if (!detail) {
        return res.status(404).json({ success: false, error: 'Évaluation introuvable.' });
      }
      const pdfBuf = await generatePrintableAnswerKeyPdfBuffer({
        evaluation: detail.evaluation,
        questions: detail.questions,
      });

      const safeSlug =
        detail.evaluation.title
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '')
          .slice(0, 48) || 'epreuve';

      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="corrige-enseignant-${safeSlug}.pdf"`
      );
      res.send(pdfBuf);
    } catch (e: any) {
      res.status(400).json({ success: false, error: sanitizeError(e) });
    }
  });

  // Notifications
  teacherRouter.get('/:id/notifications', async (req: any, res: Response) => {
    try {
      const data = await listEvaluationNotificationsForOwner(req.dbUser.id, req.params.id);
      res.json({ success: true, ...data });
    } catch (e: any) {
      res.status(404).json({ success: false, error: sanitizeError(e) });
    }
  });

  teacherRouter.post('/:id/notifications/send', async (req: any, res: Response) => {
    try {
      const baseAppUrl = `${req.protocol}://${req.get('host')}`;
      const channels = Array.isArray(req.body?.channels) ? req.body.channels : ['email'];
      const data = await sendEvaluationNotificationsForOwner({
        ownerId: req.dbUser.id,
        evaluationId: req.params.id,
        attemptIds: Array.isArray(req.body?.attemptIds) ? req.body.attemptIds : undefined,
        channels,
        baseAppUrl,
      });
      res.json({ success: true, ...data });
    } catch (e: any) {
      res.status(400).json({ success: false, error: sanitizeError(e) });
    }
  });

  // ============================================================================
  // PUBLIC CANDIDATE ROUTES (STRICTLY SANITIZED)
  // ============================================================================

  publicRouter.get('/:publicToken', async (req: Request, res: Response) => {
    try {
      const info = await getPublicEvaluationInfo(req.params.publicToken);
      if (!info) {
        return res.status(404).json({ success: false, error: 'Évaluation introuvable.' });
      }
      res.json({ success: true, evaluation: info });
    } catch (e: any) {
      res.status(500).json({ success: false, error: sanitizeError(e) });
    }
  });

  publicRouter.post('/:publicToken/start', async (req: Request, res: Response) => {
    try {
      const data = await startCandidateAttempt(req.params.publicToken, req.body || {});
      res.json({ success: true, ...data });
    } catch (e: any) {
      res.status(e?.status || 400).json({
        success: false,
        code: e?.code || 'START_ERROR',
        error: sanitizeError(e),
        scheduledStartAtMs: e?.scheduledStartAtMs,
        serverNowMs: e?.serverNowMs,
      });
    }
  });

  publicRouter.post('/attempts/:attemptToken/save', async (req: Request, res: Response) => {
    try {
      const data = await saveCandidateAttemptProgress(req.params.attemptToken, req.body || {});
      if (data.expired) {
        return res.status(409).json({ success: false, ...data });
      }
      res.json({ success: true, ...data });
    } catch (e: any) {
      res.status(e?.status || 400).json({ success: false, error: sanitizeError(e) });
    }
  });

  publicRouter.post('/attempts/:attemptToken/submit', async (req: Request, res: Response) => {
    try {
      const data = await submitCandidateAttempt(req.params.attemptToken, req.body || {});
      res.json({ success: true, ...data });
    } catch (e: any) {
      res.status(e?.status || 400).json({ success: false, error: sanitizeError(e) });
    }
  });

  publicRouter.get('/attempts/:attemptToken/result', async (req: Request, res: Response) => {
    try {
      const data = await getCandidateAttemptResult(req.params.attemptToken);
      res.json({ success: true, ...data });
    } catch (e: any) {
      res.status(e?.status || 404).json({ success: false, error: sanitizeError(e) });
    }
  });

  publicRouter.get('/attempts/:attemptToken/pdf', async (req: Request, res: Response) => {
    try {
      const data: any = await getCandidateAttemptResult(req.params.attemptToken);
      if (!data.published || !data.result) {
        return res.status(403).json({
          success: false,
          error: "Le relevé de notes PDF n'est pas encore disponible pour cette copie.",
        });
      }

      const buf = await generateCandidateResultReportPdfBuffer({
        evaluationTitle: data.evaluationTitle,
        subject: data.subject,
        candidate: data.candidate,
        result: data.result,
        questionBreakdown: data.questionBreakdown || [],
      });
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="releve-notes.pdf"`);
      res.send(buf);
    } catch (e: any) {
      res.status(e?.status || 400).json({ success: false, error: sanitizeError(e) });
    }
  });

  return {
    teacherRouter,
    publicRouter,
    ensureDbReady: ensureEvaluationsDatabaseInitialized,
  };
}
