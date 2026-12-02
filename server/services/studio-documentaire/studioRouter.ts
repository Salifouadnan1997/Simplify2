/**
 * Simplify Studio Documentaire — Dedicated Express REST API Router (`/api/studio-documentaire/*`)
 *
 * Strictly isolated from legacy document routes.
 * Every endpoint enforces:
 * - Server-side authentication via `requireStrictAuth` (canonical `req.dbUser.id`)
 * - Strict owner isolation (`ownerUserId === req.dbUser.id`)
 * - Safe input validation, memory-only multer uploads, rate limiting, and sanitized error responses
 */

import { Router, type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import {
  createStudioProjectForOwner,
  createStudioSection,
  createStudioVersionSnapshot,
  deleteStudioProjectFile,
  deleteStudioProjectForOwner,
  deleteStudioProjectSource,
  deleteStudioSection,
  ensureStudioDocumentaireDatabaseInitialized,
  getActiveStudioJobForOwner,
  getLatestStudioQualityReport,
  getStudioJobById,
  getStudioOutline,
  getStudioProjectForOwner,
  getStudioProjectInputs,
  getStudioSection,
  getStudioTemplateById,
  insertStudioProjectFile,
  listStudioJobSteps,
  listStudioProjectFiles,
  listStudioProjectJobs,
  listStudioProjectSources,
  listStudioProjectsForOwner,
  listStudioSections,
  listStudioTemplates,
  listStudioUsageForOwner,
  listStudioVersions,
  markStaleRunningJobsAsInterrupted,
  requestStudioJobCancel,
  restoreStudioVersion,
  saveStudioOutline,
  StudioActiveJobConflictError,
  syncSectionsWithOutline,
  updateStudioProjectForOwner,
  updateStudioSectionContent,
  upsertStudioProjectInputs,
  upsertStudioProjectSources,
} from './studioDb.ts';
import { getStudioAiConfigurationStatus } from './ai/aiProviderConfiguration.ts';
import {
  getResearchConfigurationStatus,
  runExternalWebResearch,
} from './research/researchEngine.ts';
import {
  detectCrossFileContradictions,
  extractAndAnalyzeUploadedFile,
} from './files/fileAnalyzer.ts';
import { computeStudioCalculations } from './calculations/calculationEngine.ts';
import { generateAdaptiveOutline } from './orchestrator/outlinePlannerService.ts';
import { buildUpdatedProjectMemory } from './orchestrator/projectMemoryService.ts';
import {
  runTargetedSectionAiAction,
  startOrQueueFullDocumentGeneration,
  triggerStudioJobExecution,
  type StudioSectionAiAction,
} from './orchestrator/generationOrchestrator.ts';
import { studioJobEventBus } from './orchestrator/jobEventBus.ts';
import { runStudioQualityAudit } from './quality/qualityEngine.ts';
import {
  generateStudioCsvBuffer,
  generateStudioDocxBuffer,
  generateStudioPdfBuffer,
  generateStudioXlsxBuffer,
} from './exports/exportEngine.ts';
import {
  assertStudioCreditsAvailable,
  computeStudioGenerationEstimate,
  getStudioUserQuotaProfile,
} from './studioQuotas.ts';
import {
  STUDIO_TEMPLATE_CATALOG,
  findStudioTemplateById,
} from './templates/templateCatalog.ts';
import { StudioProviderError } from './ai/openaiProvider.ts';
import { dailyCounterRegistry, logFinancialAnomaly } from '../security/financialGuardrails.ts';
import type { StudioVisualStyle } from './studioTypes.ts';

type AuthMiddleware = (req: Request, res: Response, next: NextFunction) => any;

function sanitizeStudioError(err: any, fallback = 'Erreur dans Simplify Studio Documentaire.'): string {
  const raw = String(err?.message || err || '');
  if (!raw || /permission denied|schema public|relation |syntax error|postgresql|pg_|sqlstate/i.test(raw)) {
    return fallback;
  }
  return raw;
}

function safeDownloadFilename(title: string, ext: string): string {
  const slug = String(title || 'document-studio')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64);
  return `${slug || 'simplify_studio_document'}.${ext}`;
}

export function createStudioDocumentaireRouter(requireStrictAuth: AuthMiddleware) {
  const router = Router();

  const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: 20 * 1024 * 1024, // 20 MB per file
      files: 10,
    },
  });

  const heavyActionLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 30,
    standardHeaders: true,
    legacyHeaders: false,
    validate: {
      xForwardedForHeader: false,
      forwardedHeader: false,
    },
    keyGenerator: (req: any) => {
      if (req.dbUser?.id) return `studio_user:${req.dbUser.id}`;
      return ipKeyGenerator(String(req.ip || req.socket?.remoteAddress || '127.0.0.1'));
    },
    message: {
      success: false,
      error: 'Trop de requêtes sur le Studio Documentaire. Veuillez patienter quelques secondes.',
    },
  });

  // Public health endpoint (no sensitive info)
  router.get('/health', (_req: Request, res: Response) => {
    res.json({
      success: true,
      module: 'simplify-studio-documentaire',
      ai: getStudioAiConfigurationStatus(),
      research: getResearchConfigurationStatus(),
    });
  });

  // All operational endpoints require strict server-verified authentication
  router.use(requireStrictAuth);

  // -------------------------------------------------------------------------
  // 1. Studio Status, Quotas & Templates
  // -------------------------------------------------------------------------

  router.get('/status', async (req: any, res: Response) => {
    try {
      await ensureStudioDocumentaireDatabaseInitialized();
      const quota = await getStudioUserQuotaProfile(req.dbUser.id, req.dbUser.email || '');
      const usage = await listStudioUsageForOwner(req.dbUser.id, 15);
      res.json({
        success: true,
        ai: getStudioAiConfigurationStatus(),
        research: getResearchConfigurationStatus(),
        quota,
        usageTotals: usage.totals,
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: sanitizeStudioError(err) });
    }
  });

  router.get('/templates', async (_req: any, res: Response) => {
    try {
      const templates = await listStudioTemplates();
      res.json({
        success: true,
        templates: templates.length > 0 ? templates : STUDIO_TEMPLATE_CATALOG,
      });
    } catch (err: any) {
      console.warn('[Studio Documentaire] /templates DB fallback to catalog:', err?.message || err);
      res.json({
        success: true,
        templates: STUDIO_TEMPLATE_CATALOG,
      });
    }
  });

  router.get('/templates/:templateId', async (req: any, res: Response) => {
    try {
      const template = await getStudioTemplateById(req.params.templateId);
      if (!template) {
        return res.status(404).json({ success: false, error: 'Modèle introuvable.' });
      }
      res.json({ success: true, template });
    } catch (err: any) {
      res.status(500).json({ success: false, error: sanitizeStudioError(err) });
    }
  });

  // -------------------------------------------------------------------------
  // 2. Projects CRUD
  // -------------------------------------------------------------------------

  router.get('/projects', async (req: any, res: Response) => {
    try {
      const projects = await listStudioProjectsForOwner(req.dbUser.id);
      res.json({ success: true, projects });
    } catch (err: any) {
      res.status(500).json({ success: false, error: sanitizeStudioError(err) });
    }
  });

  router.post('/projects', async (req: any, res: Response) => {
    try {
      const { title, subtitle, templateId, language, targetPages, productionMode, aiProvider, bibliographyStyle, visualStyle, webResearchEnabled } = req.body || {};
      if (!title || String(title).trim().length < 3) {
        return res.status(400).json({ success: false, error: 'Veuillez saisir un titre de projet (minimum 3 caractères).' });
      }
      const quota = await getStudioUserQuotaProfile(req.dbUser.id, req.dbUser.email || '');
      if (!quota.isAdmin && quota.currentProjectsCount >= quota.maxProjects) {
        return res.status(403).json({
          success: false,
          code: 'QUOTA_MAX_PROJECTS',
          error: `Limite atteinte : ${quota.maxProjects} projets simultanés pour votre offre (${quota.planName}).`,
        });
      }

      const normalizedTemplateId = String(templateId || '').trim();
      if (!normalizedTemplateId) {
        return res.status(400).json({
          success: false,
          error: 'Veuillez sélectionner un type de document.',
        });
      }
      const matchedTemplate =
        (await getStudioTemplateById(normalizedTemplateId)) ||
        findStudioTemplateById(normalizedTemplateId);
      if (!matchedTemplate) {
        return res.status(400).json({
          success: false,
          error: 'Le type de document sélectionné est introuvable. Veuillez en choisir un dans la liste.',
        });
      }

      const clampedPages = Math.min(
        Number(targetPages || matchedTemplate.defaultPages || 25),
        quota.maxTargetPages
      );

      const project = await createStudioProjectForOwner({
        ownerUserId: req.dbUser.id,
        ownerUid: req.dbUser.uid,
        ownerEmail: req.dbUser.email || '',
        title: String(title).trim(),
        subtitle: subtitle ? String(subtitle).trim() : '',
        templateId: matchedTemplate.id,
        language: String(language || 'fr'),
        targetPages: clampedPages,
        productionMode: ['rapide', 'professionnel', 'approfondi'].includes(productionMode)
          ? productionMode
          : 'professionnel',
        aiProvider: ['auto', 'openai', 'gemini'].includes(aiProvider) ? aiProvider : 'auto',
        bibliographyStyle: ['APA', 'MLA', 'Chicago', 'Harvard', 'IEEE', 'Vancouver'].includes(bibliographyStyle)
          ? bibliographyStyle
          : undefined,
        visualStyle: ['academique', 'professionnel', 'institutionnel', 'minimaliste'].includes(visualStyle)
          ? visualStyle
          : undefined,
        webResearchEnabled: webResearchEnabled !== undefined ? Boolean(webResearchEnabled) : undefined,
      });

      const template = await getStudioTemplateById(project.templateId);
      const outline = await getStudioOutline(project.id);
      const sections = await listStudioSections(project.id);

      res.status(201).json({
        success: true,
        project,
        template,
        outline,
        sections,
      });
    } catch (err: any) {
      res.status(400).json({ success: false, error: sanitizeStudioError(err) });
    }
  });

  router.get('/projects/:projectId', async (req: any, res: Response) => {
    try {
      const project = await getStudioProjectForOwner(req.params.projectId, req.dbUser.id);
      if (!project) {
        return res.status(404).json({ success: false, error: 'Projet introuvable ou accès non autorisé.' });
      }
      const [template, inputs, files, sources, outline, sections, jobs, versions, latestQuality] =
        await Promise.all([
          getStudioTemplateById(project.templateId),
          getStudioProjectInputs(project.id),
          listStudioProjectFiles(project.id),
          listStudioProjectSources(project.id),
          getStudioOutline(project.id),
          listStudioSections(project.id),
          listStudioProjectJobs(project.id),
          listStudioVersions(project.id),
          getLatestStudioQualityReport(project.id),
        ]);

      const activeJob = jobs[0] || null;
      const activeJobSteps = activeJob ? await listStudioJobSteps(activeJob.id) : [];

      res.json({
        success: true,
        project,
        template,
        inputs,
        files,
        sources,
        outline,
        sections,
        jobs,
        activeJob,
        activeJobSteps,
        versions,
        latestQuality,
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: sanitizeStudioError(err) });
    }
  });

  router.patch('/projects/:projectId', async (req: any, res: Response) => {
    try {
      const updated = await updateStudioProjectForOwner(req.params.projectId, req.dbUser.id, req.body || {});
      if (!updated) {
        return res.status(404).json({ success: false, error: 'Projet introuvable.' });
      }
      res.json({ success: true, project: updated });
    } catch (err: any) {
      res.status(400).json({ success: false, error: sanitizeStudioError(err) });
    }
  });

  router.delete('/projects/:projectId', async (req: any, res: Response) => {
    try {
      const deleted = await deleteStudioProjectForOwner(req.params.projectId, req.dbUser.id);
      if (!deleted) {
        return res.status(404).json({ success: false, error: 'Projet introuvable.' });
      }
      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ success: false, error: sanitizeStudioError(err) });
    }
  });

  // -------------------------------------------------------------------------
  // 3. Smart Dynamic Form Inputs
  // -------------------------------------------------------------------------

  router.put('/projects/:projectId/inputs', async (req: any, res: Response) => {
    try {
      const project = await getStudioProjectForOwner(req.params.projectId, req.dbUser.id);
      if (!project) return res.status(404).json({ success: false, error: 'Projet introuvable.' });

      const items = Array.isArray(req.body?.inputs) ? req.body.inputs : [];
      const saved = await upsertStudioProjectInputs(project.id, items);
      const files = await listStudioProjectFiles(project.id);
      const sections = await listStudioSections(project.id);
      const memory = buildUpdatedProjectMemory({
        project,
        inputs: saved,
        files,
        sections,
        calculations: project.calculationsJson,
      });
      await updateStudioProjectForOwner(project.id, req.dbUser.id, { memoryJson: memory });

      res.json({ success: true, inputs: saved, memory });
    } catch (err: any) {
      res.status(400).json({ success: false, error: sanitizeStudioError(err) });
    }
  });

  // -------------------------------------------------------------------------
  // 4. Multi-File Upload & Analysis
  // -------------------------------------------------------------------------

  router.post(
    '/projects/:projectId/files',
    upload.array('files', 10),
    async (req: any, res: Response) => {
      try {
        const project = await getStudioProjectForOwner(req.params.projectId, req.dbUser.id);
        if (!project) return res.status(404).json({ success: false, error: 'Projet introuvable.' });

        const quota = await getStudioUserQuotaProfile(req.dbUser.id, req.dbUser.email || '');
        const existingFiles = await listStudioProjectFiles(project.id);
        const uploaded = (req.files || []) as Express.Multer.File[];
        if (!uploaded.length) {
          return res.status(400).json({ success: false, error: 'Aucun fichier reçu.' });
        }
        if (!quota.isAdmin && existingFiles.length + uploaded.length > quota.maxFilesPerProject) {
          return res.status(403).json({
            success: false,
            error: `Maximum ${quota.maxFilesPerProject} fichiers de référence par projet pour votre offre (${quota.planName}).`,
          });
        }

        const { scanAndInspectUploadedFile } = await import('../security/clamavScanner.ts');
        const outline = await getStudioOutline(project.id);
        const createdFiles = [];
        for (const f of uploaded) {
          const check = await scanAndInspectUploadedFile({
            buffer: f.buffer,
            filename: f.originalname,
            declaredMime: f.mimetype,
            allowHtmlDownload: false,
            actorUid: req.dbUser?.uid || req.user?.uid || null,
            actorEmail: req.dbUser?.email || req.userEmail || null,
            req,
          });
          if (!check.valid) {
            return res.status(400).json({
              success: false,
              error: check.error || `Fichier rejeté : ${f.originalname}`,
            });
          }
          const extracted = await extractAndAnalyzeUploadedFile({
            buffer: f.buffer,
            originalName: f.originalname,
            mimeType: f.mimetype,
            outline,
          });
          const saved = await insertStudioProjectFile({
            projectId: project.id,
            ownerUserId: req.dbUser.id,
            ...extracted,
          });
          createdFiles.push(saved);
        }

        const allFiles = await listStudioProjectFiles(project.id);
        const contradictions = detectCrossFileContradictions(allFiles);
        const inputs = await getStudioProjectInputs(project.id);
        const sections = await listStudioSections(project.id);
        const memory = buildUpdatedProjectMemory({
          project,
          inputs,
          files: allFiles,
          sections,
          calculations: project.calculationsJson,
        });
        await updateStudioProjectForOwner(project.id, req.dbUser.id, { memoryJson: memory });

        res.status(201).json({
          success: true,
          uploaded: createdFiles,
          files: allFiles,
          contradictions,
        });
      } catch (err: any) {
        res.status(400).json({ success: false, error: sanitizeStudioError(err) });
      }
    }
  );

  router.delete('/projects/:projectId/files/:fileId', async (req: any, res: Response) => {
    try {
      const project = await getStudioProjectForOwner(req.params.projectId, req.dbUser.id);
      if (!project) return res.status(404).json({ success: false, error: 'Projet introuvable.' });
      const ok = await deleteStudioProjectFile(req.params.fileId, project.id, req.dbUser.id);
      if (!ok) return res.status(404).json({ success: false, error: 'Fichier introuvable.' });
      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ success: false, error: sanitizeStudioError(err) });
    }
  });

  // -------------------------------------------------------------------------
  // 5. External Web Research & Sources
  // -------------------------------------------------------------------------

  router.post('/projects/:projectId/research', heavyActionLimiter, async (req: any, res: Response) => {
    try {
      const project = await getStudioProjectForOwner(req.params.projectId, req.dbUser.id);
      if (!project) return res.status(404).json({ success: false, error: 'Projet introuvable.' });

      const quota = await getStudioUserQuotaProfile(req.dbUser.id, req.dbUser.email || '');
      const currentResearchRuns = Number(project.metadataJson?.webResearchRunsCount || 0);
      if (!quota.isAdmin && currentResearchRuns >= quota.maxWebResearchPerProject) {
        return res.status(429).json({
          success: false,
          code: 'STUDIO_RESEARCH_QUOTA_EXCEEDED',
          error: `Limite de recherches externes atteinte pour ce projet (${quota.maxWebResearchPerProject} recherches max pour l’offre ${quota.planName}).`,
        });
      }

      if (!quota.isAdmin) {
        const {
          evaluateCapabilityAccess,
          consumePersistentUsageQuota,
          buildPeriodKey,
        } = await import('../monetization/entitlementEngine.ts');

        const entitlement = await evaluateCapabilityAccess({
          userId: req.dbUser.id,
          email: req.dbUser.email,
          role: req.dbUser.role,
          capabilityCode: 'studio.web_research',
          units: 1,
        });

        const dailyLimit =
          typeof entitlement.quota.limit === 'number' && entitlement.quota.limit !== 0
            ? entitlement.quota.limit
            : 40;

        if (!entitlement.allowed) {
          logFinancialAnomaly({
            category: 'daily_cap_blocked',
            service: 'studio_documentaire_research',
            userId: req.dbUser.id,
            details: {
              planId: entitlement.planId,
              used: entitlement.quota.used,
              limit: dailyLimit,
            },
          });
          return res.status(429).json({
            success: false,
            code: 'STUDIO_RESEARCH_DAILY_LIMIT',
            error: `Plafond journalier de recherches externes atteint (${entitlement.quota.used}/${dailyLimit} recherches/jour pour votre offre ${quota.planName}). Reprise demain à 00h00 UTC.`,
          });
        }

        const consumed = await consumePersistentUsageQuota({
          userId: req.dbUser.id,
          capabilityCode: 'studio.web_research',
          periodType: 'daily',
          periodKey: buildPeriodKey('daily'),
          limit: dailyLimit,
          units: 1,
        });

        if (!consumed.allowed) {
          logFinancialAnomaly({
            category: 'daily_cap_blocked',
            service: 'studio_documentaire_research',
            userId: req.dbUser.id,
            details: { planId: entitlement.planId, current: consumed.used, limit: consumed.limit },
          });
          return res.status(429).json({
            success: false,
            code: 'STUDIO_RESEARCH_DAILY_LIMIT',
            error: `Plafond journalier de recherches externes atteint (${consumed.used}/${consumed.limit} recherches/jour pour votre offre ${quota.planName}). Reprise demain à 00h00 UTC.`,
          });
        }
      }

      const customQueries = Array.isArray(req.body?.queries)
        ? req.body.queries
        : req.body?.query
          ? [String(req.body.query)]
          : undefined;

      const result = await runExternalWebResearch({
        title: project.memoryJson?.subject || project.title,
        category: project.category,
        language: project.language,
        customQueries,
        maxTotalSources: Number(req.body?.maxSources || 10),
        enrichPageContent: req.body?.enrichPageContent !== false,
      });

      const sources = await upsertStudioProjectSources(project.id, result.sources);
      await updateStudioProjectForOwner(project.id, req.dbUser.id, {
        metadataJson: {
          ...(project.metadataJson || {}),
          webResearchRunsCount: currentResearchRuns + 1,
          lastWebResearchAt: new Date().toISOString(),
        },
      }).catch(() => {});

      res.json({
        success: true,
        sources,
        queriesExecuted: result.queriesExecuted,
        providersUsed: result.providersUsed,
        warnings: result.warnings,
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: sanitizeStudioError(err) });
    }
  });

  router.delete('/projects/:projectId/sources/:sourceId', async (req: any, res: Response) => {
    try {
      const project = await getStudioProjectForOwner(req.params.projectId, req.dbUser.id);
      if (!project) return res.status(404).json({ success: false, error: 'Projet introuvable.' });
      await deleteStudioProjectSource(req.params.sourceId, project.id);
      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ success: false, error: sanitizeStudioError(err) });
    }
  });

  // -------------------------------------------------------------------------
  // 6. Outline Planning & Editing
  // -------------------------------------------------------------------------

  router.post('/projects/:projectId/outline/generate', heavyActionLimiter, async (req: any, res: Response) => {
    try {
      const project = await getStudioProjectForOwner(req.params.projectId, req.dbUser.id);
      if (!project) return res.status(404).json({ success: false, error: 'Projet introuvable.' });

      const useAiRequested = req.body?.useAi !== false;
      const aiConfig = getStudioAiConfigurationStatus();
      if (useAiRequested && aiConfig.anyConfigured) {
        const creditCheck = await assertStudioCreditsAvailable(
          req.dbUser.id,
          req.dbUser.email || '',
          1
        );
        if (!creditCheck.allowed) {
          return res.status(402).json({
            success: false,
            code: 'INSUFFICIENT_API_CREDITS',
            error: creditCheck.reason || 'Crédits insuffisants pour générer le plan par IA.',
            creditsRemaining: creditCheck.creditsRemaining,
            requiredCredits: creditCheck.requiredCredits,
          });
        }
      }

      const template =
        (await getStudioTemplateById(project.templateId)) ||
        findStudioTemplateById('tpl_document_libre_complexe')!;
      const inputs = await getStudioProjectInputs(project.id);

      const planned = await generateAdaptiveOutline({
        project,
        template,
        inputs,
        useAiIfAvailable: useAiRequested,
        idempotencyRef: req.body?.idempotencyRef ? String(req.body.idempotencyRef) : undefined,
      });

      const savedOutline = await saveStudioOutline(project.id, planned.nodes);
      const sections = await syncSectionsWithOutline(project.id, savedOutline);

      res.json({
        success: true,
        outline: savedOutline,
        sections,
        generatedWithAi: planned.generatedWithAi,
        providerUsed: planned.providerUsed || null,
      });
    } catch (err: any) {
      const status =
        err instanceof StudioProviderError
          ? err.statusCode || (err.code === 'INSUFFICIENT_API_CREDITS' ? 402 : err.code === 'OPERATION_IN_PROGRESS' ? 409 : 503)
          : 400;
      res.status(status).json({
        success: false,
        code: err instanceof StudioProviderError ? err.code : 'OUTLINE_GENERATION_FAILED',
        error: sanitizeStudioError(err),
      });
    }
  });

  router.put('/projects/:projectId/outline', async (req: any, res: Response) => {
    try {
      const project = await getStudioProjectForOwner(req.params.projectId, req.dbUser.id);
      if (!project) return res.status(404).json({ success: false, error: 'Projet introuvable.' });
      const nodes = Array.isArray(req.body?.nodes) ? req.body.nodes : [];
      if (!nodes.length) {
        return res.status(400).json({ success: false, error: 'Le plan doit contenir au moins une section.' });
      }
      const savedOutline = await saveStudioOutline(project.id, nodes);
      const sections = await syncSectionsWithOutline(project.id, savedOutline);
      res.json({ success: true, outline: savedOutline, sections });
    } catch (err: any) {
      res.status(400).json({ success: false, error: sanitizeStudioError(err) });
    }
  });

  // -------------------------------------------------------------------------
  // 7. Deterministic Calculations Engine
  // -------------------------------------------------------------------------

  router.post('/projects/:projectId/calculations/run', async (req: any, res: Response) => {
    try {
      const project = await getStudioProjectForOwner(req.params.projectId, req.dbUser.id);
      if (!project) return res.status(404).json({ success: false, error: 'Projet introuvable.' });
      const template =
        (await getStudioTemplateById(project.templateId)) ||
        findStudioTemplateById('tpl_document_libre_complexe')!;
      const inputs = await getStudioProjectInputs(project.id);
      const calculations = computeStudioCalculations({
        template,
        projectTitle: project.title,
        inputs,
      });

      const files = await listStudioProjectFiles(project.id);
      const sections = await listStudioSections(project.id);
      const memory = buildUpdatedProjectMemory({
        project,
        inputs,
        files,
        sections,
        calculations,
      });

      await updateStudioProjectForOwner(project.id, req.dbUser.id, {
        calculationsJson: calculations,
        memoryJson: memory,
      });

      res.json({ success: true, calculations });
    } catch (err: any) {
      res.status(400).json({ success: false, error: sanitizeStudioError(err) });
    }
  });

  // -------------------------------------------------------------------------
  // 8. Cost Estimation & Full Persistent Generation Jobs
  // -------------------------------------------------------------------------

  router.post('/projects/:projectId/estimate', async (req: any, res: Response) => {
    try {
      const project = await getStudioProjectForOwner(req.params.projectId, req.dbUser.id);
      if (!project) return res.status(404).json({ success: false, error: 'Projet introuvable.' });
      const quota = await getStudioUserQuotaProfile(req.dbUser.id, req.dbUser.email || '');
      const outline = await getStudioOutline(project.id);
      const estimate = computeStudioGenerationEstimate({
        quota,
        targetPages: Number(req.body?.targetPages || project.targetPages),
        sectionCount: outline.length || 8,
        productionMode: req.body?.productionMode || project.productionMode,
        webResearchEnabled:
          req.body?.webResearchEnabled !== undefined
            ? Boolean(req.body.webResearchEnabled)
            : project.webResearchEnabled,
        aiProvider: req.body?.aiProvider || project.aiProvider,
      });
      res.json({
        success: true,
        estimate,
        quota,
        ai: getStudioAiConfigurationStatus(),
      });
    } catch (err: any) {
      res.status(400).json({ success: false, error: sanitizeStudioError(err) });
    }
  });

  router.post('/projects/:projectId/generate', heavyActionLimiter, async (req: any, res: Response) => {
    try {
      const project = await getStudioProjectForOwner(req.params.projectId, req.dbUser.id);
      if (!project) return res.status(404).json({ success: false, error: 'Projet introuvable.' });

      const quota = await getStudioUserQuotaProfile(req.dbUser.id, req.dbUser.email || '');
      const outline = await getStudioOutline(project.id);
      const estimate = computeStudioGenerationEstimate({
        quota,
        targetPages: project.targetPages,
        sectionCount: outline.length || 8,
        productionMode: project.productionMode,
        webResearchEnabled: project.webResearchEnabled,
        aiProvider: project.aiProvider,
      });

      if (!estimate.canProceed) {
        const isCreditsBlocked = estimate.blockingCode === 'INSUFFICIENT_API_CREDITS';
        return res.status(isCreditsBlocked ? 402 : 403).json({
          success: false,
          code: estimate.blockingCode || 'STUDIO_QUOTA_BLOCKED',
          error: estimate.blockingReason || 'Quota insuffisant pour lancer cette génération.',
          creditsRemaining: quota.creditsRemaining,
          estimatedCredits: estimate.estimatedCredits,
        });
      }

      const started = await startOrQueueFullDocumentGeneration({
        projectId: project.id,
        ownerUserId: req.dbUser.id,
        ownerEmail: req.dbUser.email || '',
        estimatedCredits: estimate.estimatedCredits,
        isAdmin: quota.isAdmin,
        idempotencyKey: req.body?.idempotencyKey ? String(req.body.idempotencyKey) : undefined,
      });

      res.status(202).json({
        success: true,
        job: started.job,
        steps: started.steps,
        alreadyExisted: started.alreadyExisted,
        estimate,
      });
    } catch (err: any) {
      if (err instanceof StudioActiveJobConflictError) {
        return res.status(409).json({
          success: false,
          code: err.code,
          activeJobId: err.activeJobId,
          activeProjectId: err.activeProjectId,
          error: err.message,
        });
      }
      const status =
        err instanceof StudioProviderError
          ? err.statusCode || (err.code === 'INSUFFICIENT_API_CREDITS' ? 402 : 503)
          : 400;
      res.status(status).json({
        success: false,
        code: err instanceof StudioProviderError ? err.code : 'GENERATION_START_FAILED',
        error: sanitizeStudioError(err),
      });
    }
  });

  router.get('/jobs/:jobId', async (req: any, res: Response) => {
    try {
      const job = await getStudioJobById(req.params.jobId);
      if (!job || job.ownerUserId !== req.dbUser.id) {
        return res.status(404).json({ success: false, error: 'Tâche de génération introuvable.' });
      }
      const steps = await listStudioJobSteps(job.id);
      const sections = await listStudioSections(job.projectId);
      const project = await getStudioProjectForOwner(job.projectId, req.dbUser.id);
      res.json({ success: true, job, steps, sections, project });
    } catch (err: any) {
      res.status(500).json({ success: false, error: sanitizeStudioError(err) });
    }
  });

  // Real-time Server-Sent Events (SSE) stream for live generation progress & sections
  router.get('/jobs/:jobId/stream', async (req: any, res: Response) => {
    try {
      const job = await getStudioJobById(req.params.jobId);
      if (!job || job.ownerUserId !== req.dbUser.id) {
        return res.status(404).json({ success: false, error: 'Tâche de génération introuvable.' });
      }

      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.setHeader('X-Accel-Buffering', 'no');
      if (typeof (res as any).flushHeaders === 'function') {
        (res as any).flushHeaders();
      }

      const sendSse = (eventName: string, data: unknown) => {
        if (res.writableEnded) return;
        res.write(`event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`);
      };

      const pushFullSnapshot = async (eventName: string) => {
        const latestJob = await getStudioJobById(job.id);
        if (!latestJob) return;
        const [steps, sections, project] = await Promise.all([
          listStudioJobSteps(job.id),
          listStudioSections(job.projectId),
          getStudioProjectForOwner(job.projectId, req.dbUser.id),
        ]);
        sendSse(eventName, { job: latestJob, steps, sections, project });
        if (['completed', 'failed', 'cancelled'].includes(latestJob.status)) {
          cleanup();
          res.end();
        }
      };

      let closed = false;
      const heartbeat = setInterval(() => {
        if (!closed && !res.writableEnded) {
          res.write(`: heartbeat ${Date.now()}\n\n`);
        }
      }, 18000);

      const unsubscribe = studioJobEventBus.subscribe(job.id, (ev) => {
        if (closed || res.writableEnded) return;
        if (ev.type === 'section') {
          sendSse('section', ev.payload);
        } else if (ev.type === 'step') {
          void pushFullSnapshot('snapshot').catch(() => {});
        } else if (ev.type === 'done' || ev.type === 'error') {
          void pushFullSnapshot(ev.type).catch(() => {
            cleanup();
            if (!res.writableEnded) res.end();
          });
        }
      });

      const cleanup = () => {
        if (closed) return;
        closed = true;
        clearInterval(heartbeat);
        unsubscribe();
      };

      req.on('close', cleanup);
      await pushFullSnapshot('snapshot');
    } catch (err: any) {
      if (!res.headersSent) {
        res.status(500).json({ success: false, error: sanitizeStudioError(err) });
      } else if (!res.writableEnded) {
        res.end();
      }
    }
  });

  router.post('/jobs/:jobId/resume', heavyActionLimiter, async (req: any, res: Response) => {
    try {
      const job = await getStudioJobById(req.params.jobId);
      if (!job || job.ownerUserId !== req.dbUser.id) {
        return res.status(404).json({ success: false, error: 'Tâche introuvable.' });
      }
      if (job.status === 'completed') {
        return res.json({ success: true, job, message: 'Cette génération est déjà terminée.' });
      }
      const quota = await getStudioUserQuotaProfile(req.dbUser.id, req.dbUser.email || '');
      if (!quota.isAdmin) {
        const otherActive = await getActiveStudioJobForOwner(req.dbUser.id, job.id);
        if (otherActive) {
          return res.status(409).json({
            success: false,
            code: 'STUDIO_ACTIVE_JOB_EXISTS',
            activeJobId: otherActive.id,
            activeProjectId: otherActive.projectId,
            error: 'Une autre génération Studio Documentaire est déjà active pour votre compte.',
          });
        }
        const creditCheck = await assertStudioCreditsAvailable(req.dbUser.id, req.dbUser.email || '', 1);
        if (!creditCheck.allowed) {
          return res.status(402).json({
            success: false,
            code: 'INSUFFICIENT_API_CREDITS',
            error: creditCheck.reason || 'Crédits insuffisants pour reprendre cette génération.',
            creditsRemaining: creditCheck.creditsRemaining,
            requiredCredits: creditCheck.requiredCredits,
          });
        }
      }
      const aiConfig = getStudioAiConfigurationStatus();
      if (!aiConfig.anyConfigured) {
        return res.status(503).json({
          success: false,
          code: 'AI_PROVIDERS_NOT_CONFIGURED',
          error: `Impossible de reprendre : fournisseurs IA non configurés (${aiConfig.missingEnvVars.join(', ')}).`,
        });
      }
      triggerStudioJobExecution(job.id);
      res.json({ success: true, job, resumed: true });
    } catch (err: any) {
      res.status(400).json({ success: false, error: sanitizeStudioError(err) });
    }
  });

  router.post('/jobs/:jobId/cancel', async (req: any, res: Response) => {
    try {
      const ok = await requestStudioJobCancel(req.params.jobId, req.dbUser.id);
      if (!ok) return res.status(404).json({ success: false, error: 'Tâche introuvable.' });
      res.json({ success: true, cancelled: true });
    } catch (err: any) {
      res.status(500).json({ success: false, error: sanitizeStudioError(err) });
    }
  });

  // -------------------------------------------------------------------------
  // 9. Document Sections Editor & Targeted AI Actions
  // -------------------------------------------------------------------------

  router.post('/projects/:projectId/sections', async (req: any, res: Response) => {
    try {
      const project = await getStudioProjectForOwner(req.params.projectId, req.dbUser.id);
      if (!project) return res.status(404).json({ success: false, error: 'Projet introuvable.' });
      const title = String(req.body?.title || '').trim();
      if (!title) return res.status(400).json({ success: false, error: 'Titre de section requis.' });
      const section = await createStudioSection(project.id, {
        title,
        code: req.body?.code,
        level: Number(req.body?.level || 1),
        sectionType: req.body?.sectionType || 'chapter',
        objective: req.body?.objective || '',
        targetWords: Number(req.body?.targetWords || 800),
        contentMarkdown: req.body?.contentMarkdown || '',
      });
      res.status(201).json({ success: true, section });
    } catch (err: any) {
      res.status(400).json({ success: false, error: sanitizeStudioError(err) });
    }
  });

  router.patch('/projects/:projectId/sections/:sectionId', async (req: any, res: Response) => {
    try {
      const project = await getStudioProjectForOwner(req.params.projectId, req.dbUser.id);
      if (!project) return res.status(404).json({ success: false, error: 'Projet introuvable.' });
      const updated = await updateStudioSectionContent(project.id, req.params.sectionId, {
        title: req.body?.title,
        code: req.body?.code,
        objective: req.body?.objective,
        contentMarkdown: req.body?.contentMarkdown,
        status: req.body?.status || 'edited',
        orderIndex: req.body?.orderIndex,
      });
      if (!updated) return res.status(404).json({ success: false, error: 'Section introuvable.' });
      res.json({ success: true, section: updated });
    } catch (err: any) {
      res.status(400).json({ success: false, error: sanitizeStudioError(err) });
    }
  });

  router.delete('/projects/:projectId/sections/:sectionId', async (req: any, res: Response) => {
    try {
      const project = await getStudioProjectForOwner(req.params.projectId, req.dbUser.id);
      if (!project) return res.status(404).json({ success: false, error: 'Projet introuvable.' });
      const ok = await deleteStudioSection(project.id, req.params.sectionId);
      if (!ok) return res.status(404).json({ success: false, error: 'Section introuvable.' });
      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ success: false, error: sanitizeStudioError(err) });
    }
  });

  router.post(
    '/projects/:projectId/sections/:sectionId/ai-action',
    heavyActionLimiter,
    async (req: any, res: Response) => {
      try {
        const project = await getStudioProjectForOwner(req.params.projectId, req.dbUser.id);
        if (!project) return res.status(404).json({ success: false, error: 'Projet introuvable.' });
        const section = await getStudioSection(project.id, req.params.sectionId);
        if (!section) return res.status(404).json({ success: false, error: 'Section introuvable.' });

        const allowedActions: StudioSectionAiAction[] = [
          'regenerate',
          'develop',
          'summarize',
          'reformulate',
          'fix_quality',
          'add_references',
          'add_table',
          'targeted_edit',
        ];
        const action = req.body?.action as StudioSectionAiAction;
        if (!allowedActions.includes(action)) {
          return res.status(400).json({ success: false, error: 'Action IA non reconnue.' });
        }

        const creditCheck = await assertStudioCreditsAvailable(
          req.dbUser.id,
          req.dbUser.email || '',
          1
        );
        if (!creditCheck.allowed) {
          return res.status(402).json({
            success: false,
            code: 'INSUFFICIENT_API_CREDITS',
            error: creditCheck.reason || 'Crédits insuffisants pour exécuter cette action IA.',
            creditsRemaining: creditCheck.creditsRemaining,
            requiredCredits: creditCheck.requiredCredits,
          });
        }

        const result = await runTargetedSectionAiAction({
          project,
          section,
          action,
          instruction: req.body?.instruction ? String(req.body.instruction) : undefined,
          selectedPassage: req.body?.selectedPassage ? String(req.body.selectedPassage) : undefined,
          idempotencyRef: req.body?.idempotencyRef ? String(req.body.idempotencyRef) : undefined,
        });

        res.json({ success: true, ...result });
      } catch (err: any) {
        const status =
          err instanceof StudioProviderError
            ? err.statusCode || (err.code === 'INSUFFICIENT_API_CREDITS' ? 402 : err.code === 'OPERATION_IN_PROGRESS' ? 409 : 503)
            : 400;
        res.status(status).json({
          success: false,
          code: err instanceof StudioProviderError ? err.code : 'SECTION_AI_ACTION_FAILED',
          error: sanitizeStudioError(err),
        });
      }
    }
  );

  // -------------------------------------------------------------------------
  // 10. Versions & Restore
  // -------------------------------------------------------------------------

  router.get('/projects/:projectId/versions', async (req: any, res: Response) => {
    try {
      const project = await getStudioProjectForOwner(req.params.projectId, req.dbUser.id);
      if (!project) return res.status(404).json({ success: false, error: 'Projet introuvable.' });
      const versions = await listStudioVersions(project.id);
      res.json({ success: true, versions });
    } catch (err: any) {
      res.status(500).json({ success: false, error: sanitizeStudioError(err) });
    }
  });

  router.post('/projects/:projectId/versions', async (req: any, res: Response) => {
    try {
      const project = await getStudioProjectForOwner(req.params.projectId, req.dbUser.id);
      if (!project) return res.status(404).json({ success: false, error: 'Projet introuvable.' });
      const label = String(req.body?.label || '').trim() || `Sauvegarde manuelle`;
      const version = await createStudioVersionSnapshot(project.id, label, 'manual');
      res.status(201).json({ success: true, version });
    } catch (err: any) {
      res.status(400).json({ success: false, error: sanitizeStudioError(err) });
    }
  });

  router.post('/projects/:projectId/versions/:versionId/restore', async (req: any, res: Response) => {
    try {
      const project = await getStudioProjectForOwner(req.params.projectId, req.dbUser.id);
      if (!project) return res.status(404).json({ success: false, error: 'Projet introuvable.' });
      const sections = await restoreStudioVersion(project.id, req.params.versionId);
      const versions = await listStudioVersions(project.id);
      res.json({ success: true, sections, versions });
    } catch (err: any) {
      res.status(400).json({ success: false, error: sanitizeStudioError(err) });
    }
  });

  // -------------------------------------------------------------------------
  // 11. Independent Quality Control Engine
  // -------------------------------------------------------------------------

  router.post('/projects/:projectId/quality/run', async (req: any, res: Response) => {
    try {
      const project = await getStudioProjectForOwner(req.params.projectId, req.dbUser.id);
      if (!project) return res.status(404).json({ success: false, error: 'Projet introuvable.' });
      const [outline, sections, sources] = await Promise.all([
        getStudioOutline(project.id),
        listStudioSections(project.id),
        listStudioProjectSources(project.id),
      ]);
      const report = await runStudioQualityAudit({
        project,
        outline,
        sections,
        sources,
        calculations: project.calculationsJson,
      });
      res.json({ success: true, report });
    } catch (err: any) {
      res.status(500).json({ success: false, error: sanitizeStudioError(err) });
    }
  });

  router.get('/projects/:projectId/quality/latest', async (req: any, res: Response) => {
    try {
      const project = await getStudioProjectForOwner(req.params.projectId, req.dbUser.id);
      if (!project) return res.status(404).json({ success: false, error: 'Projet introuvable.' });
      const report = await getLatestStudioQualityReport(project.id);
      res.json({ success: true, report });
    } catch (err: any) {
      res.status(500).json({ success: false, error: sanitizeStudioError(err) });
    }
  });

  // -------------------------------------------------------------------------
  // 12. Multi-Format Verified Exports (DOCX, PDF, XLSX, CSV)
  // -------------------------------------------------------------------------

  router.get('/projects/:projectId/export/:format', async (req: any, res: Response) => {
    try {
      const project = await getStudioProjectForOwner(req.params.projectId, req.dbUser.id);
      if (!project) return res.status(404).json({ success: false, error: 'Projet introuvable.' });

      const format = String(req.params.format || '').toLowerCase();
      const requestedStyle = String(req.query?.style || project.visualStyle || 'professionnel') as StudioVisualStyle;
      const visualStyle: StudioVisualStyle = ['academique', 'professionnel', 'institutionnel', 'minimaliste'].includes(requestedStyle)
        ? requestedStyle
        : 'professionnel';

      const sections = await listStudioSections(project.id);

      if (format === 'docx') {
        const buffer = await generateStudioDocxBuffer({ project, sections, visualStyle });
        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
        res.setHeader('Content-Disposition', `attachment; filename="${safeDownloadFilename(project.title, 'docx')}"`);
        return res.send(buffer);
      }

      if (format === 'pdf') {
        const buffer = await generateStudioPdfBuffer({ project, sections, visualStyle });
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename="${safeDownloadFilename(project.title, 'pdf')}"`);
        return res.send(buffer);
      }

      if (format === 'xlsx') {
        const buffer = await generateStudioXlsxBuffer({ project, calculations: project.calculationsJson });
        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.setHeader('Content-Disposition', `attachment; filename="${safeDownloadFilename(project.title, 'xlsx')}"`);
        return res.send(buffer);
      }

      if (format === 'csv') {
        const buffer = generateStudioCsvBuffer({ project, calculations: project.calculationsJson });
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', `attachment; filename="${safeDownloadFilename(project.title, 'csv')}"`);
        return res.send(buffer);
      }

      return res.status(400).json({
        success: false,
        error: 'Format non pris en charge. Utilisez : docx, pdf, xlsx ou csv.',
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: sanitizeStudioError(err) });
    }
  });

  // -------------------------------------------------------------------------
  // 13. Usage History
  // -------------------------------------------------------------------------

  router.get('/usage', async (req: any, res: Response) => {
    try {
      const usage = await listStudioUsageForOwner(req.dbUser.id, 50);
      res.json({ success: true, ...usage });
    } catch (err: any) {
      res.status(500).json({ success: false, error: sanitizeStudioError(err) });
    }
  });

  return {
    router,
    ensureDbReady: async () => {
      await ensureStudioDocumentaireDatabaseInitialized();
      await markStaleRunningJobsAsInterrupted().catch(() => 0);
    },
  };
}
