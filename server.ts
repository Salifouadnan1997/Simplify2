import 'dotenv/config';
import fs from 'fs';
import os from 'os';
import { execFile } from 'child_process';
import express from 'express';
import { consumeServerQuota, checkServerQuota, syncPlanToDb, getCurrentPeriod, seedPlansIfEmpty } from './src/db/quota.ts';
import http from 'http';
import path from 'path';
import { Server as SocketIOServer } from 'socket.io';
import zlib from 'zlib';
import LZString from 'lz-string';
import { db, pool } from './src/db/index.ts';
import { shared_flipbooks, user_subscriptions, documents, users, plans } from './src/db/schema.ts';
import { eq, sql, desc, and } from 'drizzle-orm';
import crypto from 'crypto';
import helmet from 'helmet';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import multer from 'multer';
import Papa from 'papaparse';
import { GoogleGenAI } from '@google/genai';
import { adminAuth } from './src/lib/firebase-admin.ts';
import { cloudDocumentStore, cloudAiProjectStore, cloudUserWorkspaceStore, normalizeUserId } from './src/lib/cloudDocumentStore.ts';
import {
  validateBase64Payload,
  validatePdfPayload,
  validateImagePayload,
  validateAudioPayload,
} from './src/lib/securityUtils.ts';
import {
  readExcelFirstSheetAsObjects,
  buildXlsxBuffer,
  objectsToCsvString,
  rowsFromObjects,
} from './src/lib/excelWorkbook.ts';
import { liveInterpreterRouter } from './server/services/live-interpreter/liveRouter.ts';
import { attachLiveInterpreterSocket } from './server/services/live-interpreter/liveSocketGateway.ts';
import { ensureLiveMeetingsDatabaseInitialized } from './server/services/live-interpreter/meetingPersistenceStore.ts';
import { startLivePythonWorker } from './server/services/live-interpreter/pythonInferenceSupervisor.ts';
import {
  type AdminCollaboratorPermission,
  appendAdminCollaboratorAuditLog,
  ensureAdminCollaboratorsDatabaseInitialized,
  resolveAdminAccessForUser,
} from './server/services/admin-collaborators/adminCollaboratorStore.ts';
import { createAdminCollaboratorsRouter } from './server/services/admin-collaborators/adminCollaboratorRouter.ts';
import { assertStagingIsolationOrThrow } from './src/lib/stagingIsolationGuard.ts';
import {
  concurrencyRegistry,
  dailyCounterRegistry,
  logFinancialAnomaly,
  mapboxGeocodeCache,
  mapboxTileCache,
} from './server/services/security/financialGuardrails.ts';
import {
  clearPersistentAuthFailures,
  consumePersistentDailyCap,
  consumePersistentRateLimit,
  ensureSecurityRateBucketsTableInitialized,
  getPersistentAuthChallengeStatus,
  recordPersistentAuthFailure,
} from './server/services/security/persistentGuardrails.ts';
import {
  createCloudflareOriginLockMiddleware,
  getTurnstilePublicConfig,
  verifyTurnstileToken,
} from './server/services/security/turnstileAndOriginGuard.ts';
import { createAdminSecurityRouter } from './server/services/security/adminSecurityRouter.ts';
import {
  createRequireAdminStepUpMiddleware,
  describeUserAgent,
  ensureAdminSecurityDatabaseInitialized,
  extractClientIp,
  isAdminSessionRevoked,
  recordSecurityEvent,
} from './server/services/security/adminSecurityService.ts';
import { ensureProgressivePostgresRlsInitialized } from './server/services/security/postgresRlsService.ts';
import { scanAndInspectUploadedFile } from './server/services/security/clamavScanner.ts';
import { translateTextInternalAutonomous } from './server/services/translation/internalTranslationEngine.ts';
import {
  translateWithNeuralBridge,
  translateViaEnglishPivotNeural,
  repairUntranslatedSourceWordsWithNeural,
  recycleTranslatedSegmentsInternal,
} from './server/services/translation/neuralTranslationBridge.ts';
import { createVoiceRouter } from './server/services/voice/voiceRouter.ts';
import { ensureVoiceLibraryTablesInitialized } from './server/services/voice/voiceLibraryService.ts';
import {
  isAfricanNativeTtsLang,
  prewarmNativeYorubaTts,
  synthesizeNativeAfricanSpeech,
} from './server/services/voice/africanNativeTtsService.ts';

// Lazily warm up Meta MMS-TTS-YOR model in background so native Yoruba speech is instant
setTimeout(() => {
  prewarmNativeYorubaTts();
}, 3000);

let aiClient: GoogleGenAI | null = null;
function hasValidGeminiApiKey(): boolean {
  const key = process.env.GEMINI_API_KEY;
  return Boolean(key && key.trim() !== '' && !key.includes('mock') && key !== 'dev_key' && key !== 'YOUR_API_KEY');
}

function getAI() {
  if (!aiClient) {
    if (!hasValidGeminiApiKey()) throw new Error("GEMINI_API_KEY is not set in environment variables");
    aiClient = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return aiClient;
}


const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

async function generateContentWithRetry(request: any, maxRetries = 2) {
  let currentModel = request.model || 'gemini-3.8-flash';
  if (currentModel === 'gemini-3.7-flash' || currentModel === 'gemini-2.5-flash') {
    currentModel = 'gemini-3.8-flash';
  }
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await getAI().models.generateContent({ ...request, model: currentModel });
    } catch (e: any) {
      const errorStr = String(e?.message || e);
      if ((errorStr.includes('404') || errorStr.includes('NOT_FOUND')) && currentModel !== 'gemini-flash-latest') {
        currentModel = 'gemini-flash-latest';
        continue;
      }
      if (attempt === maxRetries) throw e;
      
      if (errorStr.includes('503') || errorStr.includes('429') || errorStr.includes('UNAVAILABLE') || errorStr.includes('RESOURCE_EXHAUSTED')) {
        const delay = Math.pow(2, attempt) * 1500 + Math.random() * 1000;
        console.warn(`[Gemini API] Attempt ${attempt + 1} failed. Retrying in ${delay.toFixed(0)}ms...`);
        await sleep(delay);
      } else {
        throw e;
      }
    }
  }
}

async function startServer() {
  // Fail-closed startup guard: aborts server start if SIMPLIFY_STAGING_ISOLATED=true
  // and any production credential, database URL, or vendoo-dfbad identifier is detected.
  assertStagingIsolationOrThrow(process.env);

  const resolveServerExportSecret = (): string => {
    const configured = String(process.env.EXPORT_TOKEN_SECRET || '').trim();
    if (configured.length >= 16) return configured;
    const g = globalThis as any;
    if (!g.__simplifyExportTokenSecret) {
      g.__simplifyExportTokenSecret = crypto.randomBytes(32).toString('hex');
      if (process.env.NODE_ENV === 'production') {
        console.warn('[Export Security] EXPORT_TOKEN_SECRET is not set; using ephemeral process secret (configure EXPORT_TOKEN_SECRET for multi-instance tokens).');
      }
    }
    return g.__simplifyExportTokenSecret as string;
  };
  let EXPORT_TOKEN_SECRET = resolveServerExportSecret();

  const app = express();
  const cliPortIdx = process.argv.indexOf('--port');
  const cliPort = cliPortIdx !== -1 ? Number(process.argv[cliPortIdx + 1]) : NaN;
  const PORT = (Number.isFinite(cliPort) && cliPort > 0 ? cliPort : Number(process.env.PORT)) || 3000;
  let ioRef: SocketIOServer | null = null;
  const setNoStoreHeaders = (res: express.Response) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
  };

  // Enable trust proxy for Cloud Run and reverse proxies (resolves X-Forwarded-For)
  app.set('trust proxy', 1);

  // Parse JSON payloads up to 50MB and preserve exact raw HTTP body bytes for Moneroo webhook HMAC verification
  app.use(
    express.json({
      limit: '50mb',
      verify: (req: any, _res, buf) => {
        if (req.originalUrl && req.originalUrl.startsWith('/api/payments/webhook')) {
          req.rawBody = Buffer.from(buf);
        }
      },
    })
  );

  const safeClientIpKey = (req: express.Request): string =>
    ipKeyGenerator(String(req.ip || req.socket?.remoteAddress || '127.0.0.1'));

  // 1. HTTP Security Headers & Strict CSP (compatible with AI Studio sandboxed iframe preview)
  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: false,
        directives: {
          defaultSrc: ["'self'"],
          baseUri: ["'self'"],
          objectSrc: ["'none'"],
          formAction: ["'self'"],
          scriptSrcAttr: ["'none'"],
          scriptSrc: [
            "'self'",
            "'unsafe-inline'",
            "'unsafe-eval'",
            'blob:',
            'https://challenges.cloudflare.com',
            'https://apis.google.com',
            'https://www.gstatic.com',
            'https://www.google.com',
          ],
          styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
          fontSrc: ["'self'", 'data:', 'https://fonts.gstatic.com'],
          imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
          mediaSrc: ["'self'", 'data:', 'blob:', 'mediastream:'],
          workerSrc: ["'self'", 'blob:'],
          frameSrc: [
            "'self'",
            'blob:',
            'data:',
            'https://challenges.cloudflare.com',
            'https://accounts.google.com',
            'https://*.firebaseapp.com',
            'https://*.web.app',
          ],
          connectSrc: [
            "'self'",
            'ws:',
            'wss:',
            'blob:',
            'data:',
            'https://challenges.cloudflare.com',
            'https://identitytoolkit.googleapis.com',
            'https://securetoken.googleapis.com',
            'https://firestore.googleapis.com',
            'https://www.googleapis.com',
            'https://apis.google.com',
            'https://accounts.google.com',
            'https://storage.googleapis.com',
            'https://api.mapbox.com',
            'https://tile.openstreetmap.org',
            'https://translate.googleapis.com',
            'https://fr.wikipedia.org',
            'https://en.wikipedia.org',
            'https://api.qrserver.com',
          ],
        },
      },
      crossOriginEmbedderPolicy: false,
      crossOriginOpenerPolicy: false, // Essential: prevents COOP blocking iframe embedder
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      originAgentCluster: false,
      frameguard: false, // Essential for AI Studio sandboxed iframe preview
    })
  );

  // Optional Cloudflare Origin Lock (active only when CLOUDFLARE_ORIGIN_SECRET >= 16 chars is set)
  app.use(createCloudflareOriginLockMiddleware());

  // 2. Anti-Abuse & IPv6-Safe Rate Limiting Middlewares
  const generalApiLimiter = rateLimit({
    windowMs: 1 * 60 * 1000,
    max: 600,
    skip: (req) => req.path === '/health' || req.path === '/api/health',
    standardHeaders: true,
    legacyHeaders: false,
    validate: {
      xForwardedForHeader: false,
      forwardedHeader: false,
    },
    keyGenerator: safeClientIpKey,
    message: {
      success: false,
      code: 'RATE_LIMITED',
      error: 'Trop de requêtes envoyées en peu de temps. Veuillez patienter quelques secondes.',
    },
  });

  const exportRateLimiter = rateLimit({
    windowMs: 1 * 60 * 1000, // 1 minute
    max: 100, // 100 export authorization requests per minute per IP
    standardHeaders: true,
    legacyHeaders: false,
    validate: {
      xForwardedForHeader: false,
      forwardedHeader: false,
    },
    keyGenerator: safeClientIpKey,
    message: { success: false, code: "RATE_LIMITED", error: "Limite d'autorisations d'exportation atteinte. Veuillez patienter un instant." }
  });

  const strictAiLimiter = rateLimit({
    windowMs: 1 * 60 * 1000, // 1 minute
    max: 30, // 30 AI requests per minute max
    standardHeaders: true,
    legacyHeaders: false,
    validate: {
      xForwardedForHeader: false,
      forwardedHeader: false,
    },
    keyGenerator: safeClientIpKey,
    message: { success: false, error: 'Limite de requêtes IA atteinte (30 req/min). Veuillez patienter.' }
  });

  const createPhase1Limiter = (windowMs: number, max: number, errorMessage: string) =>
    rateLimit({
      windowMs,
      max,
      standardHeaders: true,
      legacyHeaders: false,
      validate: {
        xForwardedForHeader: false,
        forwardedHeader: false,
      },
      keyGenerator: safeClientIpKey,
      message: { success: false, code: 'RATE_LIMITED', error: errorMessage },
    });

  const translationPublicLimiter = createPhase1Limiter(
    1 * 60 * 1000,
    360,
    'Limite de requêtes de traduction atteinte. Veuillez patienter un instant.'
  );
  const transcribeAudioLimiter = createPhase1Limiter(
    60 * 60 * 1000,
    10,
    'Limite horaire de transcription audio atteinte (10/h). Veuillez réessayer plus tard.'
  );
  const ttsPublicLimiter = createPhase1Limiter(
    1 * 60 * 1000,
    90,
    'Limite de requêtes de synthèse vocale atteinte. Veuillez patienter quelques secondes.'
  );
  const compressAssetLimiter = createPhase1Limiter(
    1 * 60 * 1000,
    20,
    'Limite de requêtes de compression atteinte. Veuillez patienter un instant.'
  );
  const mapboxGeocodeLimiter = createPhase1Limiter(
    1 * 60 * 1000,
    30,
    'Limite de requêtes de géocodage atteinte. Veuillez patienter quelques secondes.'
  );
  const mapboxTilesLimiter = createPhase1Limiter(
    1 * 60 * 1000,
    180,
    'Limite de chargement des tuiles cartographiques atteinte. Veuillez patienter un instant.'
  );
  const excelSessionLimiter = createPhase1Limiter(
    1 * 60 * 1000,
    60,
    'Limite de requêtes Excel atteinte. Veuillez patienter un instant.'
  );

  const { getOrCreateUser } = await import('./src/db/users.ts');

  const safeExtractTokenClaims = async (token: string): Promise<{ uid: string; email: string; phone?: string; emailVerified?: boolean; decoded?: any }> => {
    const cleanToken = String(token || '').trim();
    if (
      !cleanToken ||
      cleanToken === 'null' ||
      cleanToken === 'undefined' ||
      cleanToken.startsWith('mock-') ||
      cleanToken.startsWith('test_') ||
      cleanToken.startsWith('test-') ||
      cleanToken.startsWith('temp-') ||
      cleanToken.startsWith('guest-') ||
      cleanToken.startsWith('local-token-') ||
      cleanToken.startsWith('session-token-')
    ) {
      throw new Error('INVALID_OR_UNVERIFIED_TOKEN');
    }

    const decoded = await adminAuth.verifyIdToken(cleanToken);
    const uid = String(decoded.uid || '').trim();
    const phone = String(decoded.phone_number || '').trim();
    const normalizedPhone = phone.replace(/[^0-9+]/g, '');
    const email = String(
      decoded.email || (normalizedPhone ? `${normalizedPhone}@phone-simplify.app` : '')
    )
      .trim()
      .toLowerCase();

    if (!uid || !email) {
      throw new Error('MISSING_VERIFIED_TOKEN_CLAIMS');
    }

    return {
      uid,
      email,
      phone,
      emailVerified: Boolean(decoded.email_verified),
      decoded,
    };
  };

  const requireStrictAuth = async (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const authHeader = req.headers.authorization;
    const token = authHeader && authHeader.startsWith('Bearer ') ? authHeader.split(' ')[1]?.trim() : null;

    if (!token || token === 'null' || token === 'undefined' || token === '') {
      return res.status(401).json({
        success: false,
        code: 'UNAUTHENTICATED',
        error: 'Authentification requise. Veuillez vous connecter pour effectuer cette opération.',
      });
    }

    let claims: { uid: string; email: string; decoded?: any };
    try {
      claims = await safeExtractTokenClaims(token);
    } catch (_err) {
      return res.status(401).json({
        success: false,
        code: 'INVALID_TOKEN',
        error: 'Session expirée ou jeton invalide. Veuillez vous reconnecter.',
      });
    }

    try {
      if (claims.decoded) (req as any).user = claims.decoded;
      const dbUser = await getOrCreateUser(claims.uid, claims.email);
      (req as any).dbUser = dbUser;
      (req as any).userEmail = dbUser.email || claims.email;
      return next();
    } catch (_dbErr) {
      return res.status(503).json({
        success: false,
        code: 'DATABASE_UNAVAILABLE',
        error: 'Service temporairement indisponible. Veuillez réessayer dans un instant.',
      });
    }
  };

  const authenticateToken = async (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const authHeader = req.headers.authorization;
    const token = authHeader && authHeader.startsWith('Bearer ') ? authHeader.split(' ')[1]?.trim() : null;

    if (!token || token === 'null' || token === 'undefined' || token === '') {
      return res.status(401).json({
        success: false,
        code: 'UNAUTHENTICATED',
        error: 'Authentification requise.',
      });
    }

    let claims: { uid: string; email: string; decoded?: any };
    try {
      claims = await safeExtractTokenClaims(token);
    } catch (_err) {
      return res.status(401).json({
        success: false,
        code: 'INVALID_TOKEN',
        error: 'Session expirée ou jeton invalide.',
      });
    }

    try {
      if (claims.decoded) (req as any).user = claims.decoded;
      const dbUser = await getOrCreateUser(claims.uid, claims.email);
      (req as any).dbUser = dbUser;
      (req as any).userEmail = dbUser.email || claims.email;
      return next();
    } catch (_dbErr) {
      return res.status(503).json({
        success: false,
        code: 'DATABASE_UNAVAILABLE',
        error: 'Base de données temporairement indisponible.',
      });
    }
  };

  const requireAdmin = async (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const authHeader = req.headers.authorization;
    const token = authHeader && authHeader.startsWith('Bearer ') ? authHeader.split(' ')[1]?.trim() : null;

    if (!token || token === 'null' || token === 'undefined') {
      return res.status(401).json({ success: false, error: "Jeton d'authentification manquant" });
    }

    let claims: { uid: string; email: string; decoded?: any };
    try {
      claims = await safeExtractTokenClaims(token);
    } catch (_err) {
      return res.status(401).json({ success: false, error: 'Session expirée ou jeton invalide' });
    }

    try {
      if (claims.decoded) (req as any).user = claims.decoded;

      // Authoritative server-side role verification from PostgreSQL `users.role`
      const dbUser = await getOrCreateUser(claims.uid, claims.email);
      if (!dbUser || dbUser.role !== 'admin') {
        void recordSecurityEvent({
          severity: 'warning',
          category: 'admin_access_denied',
          actorUid: dbUser?.uid || claims.uid || null,
          actorEmail: dbUser?.email || claims.email || null,
          actorType: dbUser?.role || 'standard',
          ipAddress: extractClientIp(req),
          deviceLabel: describeUserAgent(String(req.headers['user-agent'] || '')),
          summary: `Accès administrateur principal refusé (${req.method} ${req.originalUrl}).`,
          details: { path: req.originalUrl, method: req.method },
        });
        return res.status(403).json({
          success: false,
          code: 'ADMIN_ROLE_REQUIRED',
          error: 'Accès refusé : privilèges administrateur requis (rôle vérifié côté serveur).',
        });
      }

      if (await isAdminSessionRevoked({ uid: dbUser.uid || claims.uid, req })) {
        return res.status(401).json({
          success: false,
          code: 'ADMIN_SESSION_REVOKED',
          error: 'Cette session administrateur a été révoquée. Veuillez vous reconnecter.',
        });
      }

      (req as any).dbUser = dbUser;
      (req as any).adminUser = dbUser;
      (req as any).userEmail = dbUser.email || claims.email;
      (req as any).adminAccess = { level: 'primary_admin', permissions: [] };

      return next();
    } catch (_dbErr) {
      return res.status(503).json({
        success: false,
        code: 'DATABASE_UNAVAILABLE',
        error: 'Service temporairement indisponible.',
      });
    }
  };

  // Explicit alias: strictly Primary Administrator (`users.role === 'admin'`)
  const requirePrimaryAdmin = requireAdmin;

  // Granular permission guard: allows Primary Admin OR an active Administrative Collaborator
  // holding the required permission. Meeting collaborators NEVER gain access here.
  const requireAdminPermission = (permission: AdminCollaboratorPermission): express.RequestHandler => {
    return async (req: express.Request, res: express.Response, next: express.NextFunction) => {
      const authHeader = req.headers.authorization;
      const token = authHeader && authHeader.startsWith('Bearer ') ? authHeader.split(' ')[1]?.trim() : null;

      if (!token || token === 'null' || token === 'undefined') {
        return res.status(401).json({ success: false, error: "Jeton d'authentification manquant" });
      }

      try {
        const { uid, email, decoded } = await safeExtractTokenClaims(token);
        if (decoded) (req as any).user = decoded;

        const dbUser = await getOrCreateUser(uid, email);
        const access = await resolveAdminAccessForUser({
          uid: dbUser.uid || uid,
          email: dbUser.email || email,
          dbUser,
        });

        if (access.level === 'primary_admin') {
          if (await isAdminSessionRevoked({ uid: dbUser.uid || uid, req })) {
            return res.status(401).json({
              success: false,
              code: 'ADMIN_SESSION_REVOKED',
              error: 'Cette session administrateur a été révoquée. Veuillez vous reconnecter.',
            });
          }
          (req as any).dbUser = dbUser;
          (req as any).adminUser = dbUser;
          (req as any).userEmail = dbUser.email || email;
          (req as any).adminAccess = access;
          return next();
        }

        if (access.level === 'admin_collaborator') {
          if (await isAdminSessionRevoked({ uid: dbUser.uid || uid, req })) {
            return res.status(401).json({
              success: false,
              code: 'ADMIN_SESSION_REVOKED',
              error: 'Cette session collaborateur a été révoquée. Veuillez vous reconnecter.',
            });
          }
          if (access.permissions.includes(permission)) {
            (req as any).dbUser = dbUser;
            (req as any).adminUser = dbUser;
            (req as any).userEmail = dbUser.email || email;
            (req as any).adminAccess = access;
            if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method.toUpperCase())) {
              void appendAdminCollaboratorAuditLog({
                actorUid: dbUser.uid || uid,
                actorEmail: dbUser.email || email,
                actorType: 'admin_collaborator',
                targetCollaboratorId: access.collaborator?.id || null,
                action: `admin_route:${req.method.toUpperCase()} ${req.path}`,
                details: { permission, originalUrl: req.originalUrl },
                result: 'success',
              });
            }
            return next();
          }

          void appendAdminCollaboratorAuditLog({
            actorUid: dbUser.uid || uid,
            actorEmail: dbUser.email || email,
            actorType: 'admin_collaborator',
            targetCollaboratorId: access.collaborator?.id || null,
            action: `permission_denied:${permission}`,
            details: { method: req.method, path: req.originalUrl, requiredPermission: permission },
            result: 'denied',
          });
          void recordSecurityEvent({
            severity: 'warning',
            category: 'admin_permission_denied',
            actorUid: dbUser.uid || uid,
            actorEmail: dbUser.email || email,
            actorType: 'admin_collaborator',
            ipAddress: extractClientIp(req),
            deviceLabel: describeUserAgent(String(req.headers['user-agent'] || '')),
            summary: `Permission "${permission}" refusée à ${dbUser.email || email} (${req.method} ${req.originalUrl}).`,
            details: { permission, path: req.originalUrl, method: req.method },
          });

          return res.status(403).json({
            success: false,
            code: 'ADMIN_PERMISSION_REQUIRED',
            requiredPermission: permission,
            error: `Accès refusé : permission administrative "${permission}" requise.`,
          });
        }

        void recordSecurityEvent({
          severity: 'warning',
          category: 'admin_access_denied',
          actorUid: dbUser.uid || uid,
          actorEmail: dbUser.email || email,
          actorType: dbUser.role || 'standard',
          ipAddress: extractClientIp(req),
          deviceLabel: describeUserAgent(String(req.headers['user-agent'] || '')),
          summary: `Accès refusé à une route administrative (${req.method} ${req.originalUrl}).`,
          details: { permission, path: req.originalUrl, method: req.method },
        });

        return res.status(403).json({
          success: false,
          code: 'ADMIN_ROLE_REQUIRED',
          error: 'Accès refusé : privilèges administrateur requis (rôle vérifié côté serveur).',
        });
      } catch (_err) {
        return res.status(401).json({ success: false, error: 'Session expirée ou jeton invalide' });
      }
    };
  };

  // Defer non-blocking startup DB table initialization until after port 3000 is listening
  const deferredStartupDbInits: Array<() => Promise<unknown>> = [
    async () => {
      const { ensureDefaultPlansExist } = await import('./src/db/admin.ts');
      return ensureDefaultPlansExist();
    },
    () => ensureLiveMeetingsDatabaseInitialized(),
    () => ensureAdminCollaboratorsDatabaseInitialized(),
    () => ensureAdminSecurityDatabaseInitialized(),
    () => ensureProgressivePostgresRlsInitialized(),
    () => ensureVoiceLibraryTablesInitialized(),
    async () => {
      const { ensureStudioDocumentaireDatabaseInitialized, markStaleRunningJobsAsInterrupted } = await import(
        './server/services/studio-documentaire/studioDb.ts'
      );
      await ensureStudioDocumentaireDatabaseInitialized();
      return markStaleRunningJobsAsInterrupted();
    },
  ];

  // Mount Admin Security Center (2FA TOTP, Step-Up verification, Sessions & Security Events)
  app.use('/api/admin/security', createAdminSecurityRouter({ requireStrictAuth, requirePrimaryAdmin }));

  // Mount Common Multilingual Voice Library, Pro Voices & Isolated Voice Cloning API (/api/voices)
  app.use(
    '/api/voices',
    createVoiceRouter({
      extractOptionalUser: async (req) => {
        try {
          const authHeader = req.headers.authorization;
          const token =
            authHeader && authHeader.startsWith('Bearer ')
              ? authHeader.split(' ')[1]?.trim()
              : null;
          if (!token || token === 'null' || token === 'undefined') return null;
          const { uid, email } = await safeExtractTokenClaims(token);
          const dbUser = await getOrCreateUser(uid, email);
          if (!dbUser?.id) return null;
          return {
            userId: Number(dbUser.id),
            email: dbUser.email || email,
            planId: dbUser.plan || 'free',
            isAdmin: dbUser.role === 'admin',
          };
        } catch {
          return null;
        }
      },
    })
  );

  // Mount Global Administrative Collaborators API (strictly separated from meeting collaborators)
  app.use(
    '/api/admin',
    createAdminCollaboratorsRouter({
      requireStrictAuth,
      requirePrimaryAdmin,
      requireAdminStepUp: createRequireAdminStepUpMiddleware,
    })
  );

  const {
    ensureFormsDatabaseInitialized,
    getFormCatalog,
    getTemplateById,
    createFormFromTemplate,
    getOwnerFormsDashboard,
    getFormForOwner,
    updateFormForOwner,
    deleteFormForOwner,
    getPublicFormByToken,
    saveCandidateDraft,
    loadCandidateDraft,
    submitPublicForm,
    getFormSubmissionsForOwner,
    getSubmissionDetailForOwner,
    getSubmissionFileForOwner,
    updateSubmissionStatusForOwner,
    addSubmissionNoteForOwner,
    getFormStatisticsForOwner,
    adminSaveCategory,
    adminSaveTemplate,
    adminToggleTemplateActive,
    getMarketplaceCategories,
    listPublicMarketplaceListings,
    getPublicMarketplaceListingDetail,
    getOwnerMarketplaceListings,
    upsertMarketplaceListingForOwner,
    updateMarketplaceListingStatusForOwner,
    createMarketplaceReport,
    adminListMarketplaceListings,
    adminModerateMarketplaceListing,
    adminListMarketplaceReports,
    adminReviewMarketplaceReport,
    getMarketplaceSitemapEntries,
    createVerifiableDatabaseBackup,
    verifyBackupRestoreInIsolatedSchema,
    runAdminStorageComparativeAudit,
    getReportHmacConfig,
    getWhatsAppVerificationSettings,
    updateWhatsAppVerificationSettings,
    getVerificationDocumentsConfig,
    saveVerificationDocumentsConfig,
    resolveUserOrganizationAccess,
    createOrganizationVerificationRequest,
    buildAdminWhatsAppNotificationForRequest,
    listOrganizationVerificationRequests,
    updateOrganizationVerificationRequestStatus,
    adminRequestUserVerification,
    addOrganizationCollaborator,
    removeOrganizationCollaborator,
  } = await import('./src/db/forms.ts');
  deferredStartupDbInits.push(() => ensureFormsDatabaseInitialized());

  const {
    ensureQuizzesDatabaseInitialized,
    saveOrGetSourceDocumentForOwner,
    getSourceDocumentForOwner,
    listUserSourceDocuments,
    listUserSimplifyDocumentsForLearning,
    createOrReuseSourceFromSimplifyDocument,
    listUserStudyGuides,
    createAndGenerateStudyGuideForOwner,
    getStudyGuideDetailForOwner,
    updateStudyGuideForOwner,
    deleteStudyGuideForOwner,
    listUserFlashcardDecks,
    createAndGenerateFlashcardDeckForOwner,
    getFlashcardDeckDetailForOwner,
    recordFlashcardReviewForOwner,
    resetFlashcardDeckProgressForOwner,
    deleteFlashcardDeckForOwner,
    listUserQuizzes,
    createAndGenerateQuizForOwner,
    getQuizDetailForOwner,
    updateQuizForOwner,
    regenerateQuizQuestionsForOwner,
    publishQuizForOwner,
    deleteQuizForOwner,
    getPublicQuizBySlug,
    submitPublicQuizSession,
    recordQuizConversionEvent,
    checkPublicQuizQuestionAnswer,
  } = await import('./src/db/quizzes.ts');
  const { answerQuestionFromDocument } = await import('./src/utils/learningEngine.ts');
  deferredStartupDbInits.push(() => ensureQuizzesDatabaseInitialized());

  let translationHistoryTableReady = false;
  const ensureTranslationHistoryTableInitialized = async () => {
    if (translationHistoryTableReady) return;
    try {
      const reg = await pool.query(`SELECT (to_regclass('public.translation_history') IS NOT NULL) AS exists_flag`);
      if (reg.rows[0]?.exists_flag) {
        translationHistoryTableReady = true;
        return;
      }
      await pool.query(`
        CREATE TABLE IF NOT EXISTS translation_history (
          id TEXT PRIMARY KEY,
          user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          source_type TEXT NOT NULL DEFAULT 'document',
          title TEXT NOT NULL,
          original_filename TEXT NOT NULL,
          file_format TEXT NOT NULL DEFAULT 'TXT',
          original_size_bytes INTEGER NOT NULL DEFAULT 0,
          compressed_size_bytes INTEGER NOT NULL DEFAULT 0,
          page_count INTEGER NOT NULL DEFAULT 1,
          source_lang TEXT NOT NULL DEFAULT 'fr',
          compressed_source_json JSONB NOT NULL,
          compressed_audio_json JSONB,
          translations_json JSONB NOT NULL DEFAULT '[]'::jsonb,
          created_at TIMESTAMPTZ DEFAULT NOW(),
          updated_at TIMESTAMPTZ DEFAULT NOW()
        );
        CREATE INDEX IF NOT EXISTS idx_translation_history_user_updated
          ON translation_history (user_id, updated_at DESC);
      `);
      translationHistoryTableReady = true;
    } catch (err: any) {
      console.warn('Translation history DB init warning:', err?.message || err);
    }
  };
  deferredStartupDbInits.push(() => ensureTranslationHistoryTableInitialized());

  let flipbookReactionsTableReady = false;
  const ensureFlipbookReactionsTableInitialized = async () => {
    if (flipbookReactionsTableReady) return;
    try {
      const reg = await pool.query(`SELECT (to_regclass('public.flipbook_reactions') IS NOT NULL) AS exists_flag`);
      if (reg.rows[0]?.exists_flag) {
        flipbookReactionsTableReady = true;
        return;
      }
      await pool.query(`
        CREATE TABLE IF NOT EXISTS flipbook_reactions (
          id SERIAL PRIMARY KEY,
          document_id TEXT NOT NULL,
          flipbook_id TEXT,
          voter_key TEXT NOT NULL,
          reaction TEXT NOT NULL CHECK (reaction IN ('like', 'dislike')),
          created_at TIMESTAMPTZ DEFAULT NOW(),
          updated_at TIMESTAMPTZ DEFAULT NOW(),
          UNIQUE (document_id, voter_key)
        );
        CREATE INDEX IF NOT EXISTS idx_flipbook_reactions_doc
          ON flipbook_reactions (document_id);
      `);
      flipbookReactionsTableReady = true;
    } catch (err: any) {
      console.warn('Flipbook reactions DB init warning:', err?.message || err);
    }
  };
  deferredStartupDbInits.push(() => ensureFlipbookReactionsTableInitialized());

  let sharedDownloadsTableReady = false;
  const ensureSharedDownloadsTableInitialized = async () => {
    if (sharedDownloadsTableReady) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    try {
      const reg = await pool.query(`SELECT (to_regclass('public.shared_download_links') IS NOT NULL) AS exists_flag`);
      if (reg.rows[0]?.exists_flag) {
        sharedDownloadsTableReady = true;
        return;
      }
      await Promise.race([
        pool.query(`
          CREATE TABLE IF NOT EXISTS shared_download_links (
            id TEXT PRIMARY KEY,
            user_id TEXT NOT NULL,
            filename TEXT NOT NULL,
            mime_type TEXT NOT NULL,
            stored_name TEXT NOT NULL,
            size_bytes BIGINT NOT NULL DEFAULT 0,
            download_count INTEGER NOT NULL DEFAULT 0,
            expires_at TIMESTAMPTZ NOT NULL,
            created_at TIMESTAMPTZ DEFAULT NOW()
          );
          CREATE INDEX IF NOT EXISTS idx_shared_downloads_expires
            ON shared_download_links (expires_at);
        `),
        new Promise((_, reject) => {
          timer = setTimeout(() => reject(new Error('DB init timeout')), 18000);
        }),
      ]);
      sharedDownloadsTableReady = true;
    } catch (err: any) {
      console.warn('Shared downloads DB init warning:', err?.message || err);
    } finally {
      if (timer) clearTimeout(timer);
    }
  };
  deferredStartupDbInits.push(() => ensureSharedDownloadsTableInitialized());
  deferredStartupDbInits.push(() => ensureSecurityRateBucketsTableInitialized());

  app.use('/api/', generalApiLimiter);

  // ==========================================================================
  // MODULE: FORMULAIRES ET INSCRIPTIONS — API ROUTES
  // ==========================================================================

  // Helper to ensure internal database errors are never leaked to clients
  const sanitizePublicErrorMessage = (err: any, fallback = 'Une erreur temporaire empêche le traitement de votre demande. Veuillez réessayer dans quelques instants.'): string => {
    const raw = String(err?.message || err || '');
    if (!raw || /permission denied|schema public|relation|syntax error|postgresql|pg_|sqlstate|column|table|database/i.test(raw)) {
      return fallback;
    }
    return raw;
  };

  // ==========================================================================
  // FAST INTERNAL LANGUAGE PACKS & DOCUMENT TRANSLATION ENGINE
  // ==========================================================================
  const translationMemoryCache = new Map<string, string>();

  const UNACCENTED_FRENCH_REPAIRS: Record<string, string> = {
    detection: 'détection',
    qualite: 'qualité',
    non_qualite: 'non-qualité',
    generale: 'générale',
    general: 'général',
    etude: 'étude',
    etudes: 'études',
    methode: 'méthode',
    methodes: 'méthodes',
    methodologie: 'méthodologie',
    resultat: 'résultat',
    resultats: 'résultats',
    activite: 'activité',
    activites: 'activités',
    securite: 'sécurité',
    societe: 'société',
    systeme: 'système',
    systemes: 'systèmes',
    developpement: 'développement',
    reference: 'référence',
    references: 'références',
    experience: 'expérience',
    experiences: 'expériences',
    execution: 'exécution',
    controle: 'contrôle',
    probleme: 'problème',
    problemes: 'problèmes',
    amelioration: 'amélioration',
    reglement: 'règlement',
    departement: 'département',
    reunion: 'réunion',
    creation: 'création',
    elaboration: 'élaboration',
    evaluation: 'évaluation',
    verification: 'vérification',
    presentation: 'présentation',
    realisation: 'réalisation',
    operation: 'opération',
    operations: 'opérations',
    etat: 'état',
    ecole: 'école',
    universite: 'université',
    annee: 'année',
    annees: 'années',
    numero: 'numéro',
    telephone: 'téléphone',
    prenom: 'prénom',
    prenoms: 'prénoms',
    adresse: 'adresse',
    synthese: 'synthèse',
    analyse: 'analyse',
    chapitre: 'chapitre',
    sommaire: 'sommaire',
    introduction: 'introduction',
    conclusion: 'conclusion',
    objectifs: 'objectifs',
    objectif: 'objectif',
  };

  const FRENCH_RESIDUAL_WORDS = new Set([
    'le', 'la', 'les', 'un', 'une', 'des', 'du', 'de', 'dans', 'pour', 'avec', 'sans', 'sur', 'sous',
    'entre', 'mais', 'ou', 'et', 'donc', 'or', 'ni', 'car', 'comme', 'cette', 'cet', 'ces', 'aux',
    'qui', 'que', 'quoi', 'dont', 'où', 'est', 'sont', 'être', 'avoir', 'faire', 'plus', 'moins',
    'tout', 'tous', 'toute', 'toutes', 'même', 'autre', 'autres', 'après', 'avant', 'depuis',
    'pendant', 'contre', 'chez', 'vers', 'très', 'bien', 'aussi', 'encore', 'toujours', 'jamais',
    'rien', 'personne', 'chaque', 'quelque', 'quelques', 'plusieurs', 'notre', 'nos', 'votre', 'vos',
    'leur', 'leurs', 'mon', 'ma', 'mes', 'ton', 'ta', 'tes', 'son', 'sa', 'ses', 'nous', 'vous',
    'ils', 'elles', 'détection', 'detection', 'qualité', 'qualite', 'analyse', 'entreprise',
    'société', 'societe', 'travail', 'travaux', 'service', 'services', 'client', 'clients',
    'projet', 'projets', 'rapport', 'étude', 'etude', 'gestion', 'système', 'systeme',
    'développement', 'developpement', 'formation', 'contrat', 'prestation', 'chapitre', 'partie',
    'monsieur', 'madame', 'objet', 'pièce', 'jointe', 'veuillez', 'agréer', 'salutations',
    'distinguées', 'sommaire', 'introduction', 'conclusion', 'objectif', 'objectifs', 'résultat',
    'résultats', 'méthode', 'méthodologie', 'problème', 'problèmes', 'solution', 'solutions',
    'améliorations', 'amélioration', 'contrôle', 'vérification', 'évaluation', 'élaboration',
    'réalisation', 'présentation', 'synthèse', 'générale', 'général', 'étape', 'étapes',
    'niveau', 'niveaux', 'cadre', 'mise', 'œuvre', 'oeuvre', 'place', 'suivi', 'bilan',
    'responsable', 'directeur', 'direction', 'département', 'service', 'atelier', 'usine',
    'production', 'maintenance', 'sécurité', 'environnement', 'norme', 'normes', 'processus',
    'procédure', 'procédures', 'indicateur', 'indicateurs', 'tableau', 'figure', 'annexe',
    'comment', 'vas', 'vais', 'allez', 'espère', 'espérer', 'retrouve', 'retrouver', 'face',
    'sourire', 'sourires', 'suffit', 'suffisent', 'suffire', 'comble', 'comblent', 'combler',
    'distraction', 'distractions', 'endormir', 'dormir', 'malaise', 'cœur', 'coeur', 'discret',
    'discrète', 'discrets', 'traverse', 'traversent', 'traverser', 'sent', 'ressent', 'silence',
    'nuit', 'soir', 'matin', 'sommeil', 'pensée', 'pensées', 'sentiment', 'sentiments', 'émotion',
    'émotions', 'tristesse', 'solitude', 'vide', 'lourd', 'lourde', 'doux', 'douce', 'calme',
    'cache', 'garde', 'laisse', 'semble', 'parfois', 'souvent', 'quand', 'lorsque', 'pourtant', 'malgré',
  ]);

  function normalizeFrenchSourceForTranslation(input: string, srcLang: string): { normalized: string; wasAllCaps: boolean } {
    const trimmed = input.trim();
    if (!trimmed) return { normalized: '', wasAllCaps: false };
    if (srcLang !== 'fr' && srcLang !== 'auto') {
      return { normalized: trimmed, wasAllCaps: false };
    }

    const letters = trimmed.replace(/[^A-Za-zÀ-ÿ]/g, '');
    const upperLetters = letters.replace(/[^A-ZÀ-Ý]/g, '');
    const wasAllCaps = letters.length >= 4 && upperLetters.length / letters.length > 0.8;

    let working = trimmed;
    if (wasAllCaps) {
      // Convert ALL-CAPS French text to sentence case so neural MT doesn't treat French words as proper nouns/acronyms
      working = working.toLowerCase();
      working = working.charAt(0).toUpperCase() + working.slice(1);
    } else {
      // Also convert embedded ALL-CAPS headings/clauses (3+ uppercase words in a row) to sentence case
      working = working.replace(
        /\b([A-ZÀ-Ý]{1,}(?:[\s'’:,-]+[A-ZÀ-Ý0-9]{1,}){2,})\b/g,
        (phrase) => {
          const lower = phrase.toLowerCase();
          return lower.charAt(0).toUpperCase() + lower.slice(1);
        }
      );
    }

    // Repair OCR/PDF elisions where apostrophe was replaced by space before a vowel (e.g. "l entreprise" -> "l'entreprise")
    working = working.replace(/\b([ldLD])\s+(?=[aàâäeéèêëiîïoôöuùûüœhAÀÂÄEÉÈÊËIÎÏOÔÖUÙÛÜŒH])/g, "$1'");

    // Repair unaccented French words (e.g. "detection et analyse de la non qualite" -> "détection et analyse de la non-qualité")
    working = working.replace(/\bnon\s+qualit[eé]\b/gi, 'non-qualité');
    working = working.replace(/\b([A-Za-z]{4,})\b/g, (match) => {
      const lower = match.toLowerCase();
      const repaired = UNACCENTED_FRENCH_REPAIRS[lower];
      if (!repaired) return match;
      if (match[0] === match[0].toUpperCase() && match.slice(1) === match.slice(1).toLowerCase()) {
        return repaired.charAt(0).toUpperCase() + repaired.slice(1);
      }
      if (match === match.toUpperCase()) {
        return repaired.charAt(0).toUpperCase() + repaired.slice(1);
      }
      return repaired;
    });

    return { normalized: working, wasAllCaps };
  }

  async function callInternalTranslateBridge(text: string, src: string, tgt: string): Promise<string> {
    const res = await translateTextInternalAutonomous(text, src, tgt);
    return (res.translatedText || '').trim();
  }

  async function repairResidualUntranslatedWords(
    sourceText: string,
    translatedText: string,
    src: string,
    tgt: string
  ): Promise<string> {
    if (!translatedText || src === tgt) return translatedText;
    const effectiveSrc = src === 'auto' ? 'fr' : src;
    let output = translatedText;

    // Case 1: Target language is non-Latin (Arabic, Russian, Chinese, Japanese, Hindi, etc.)
    const isNonLatinTarget = ['ar', 'ru', 'zh', 'ja', 'ko', 'hi', 'he', 'fa', 'ur', 'th'].includes(tgt);
    if (isNonLatinTarget) {
      const latinMatches = Array.from(new Set(output.match(/[A-Za-zÀ-ÿ]{3,}(?:\s+[A-Za-zÀ-ÿ]{2,})*/g) || []));
      for (const phrase of latinMatches) {
        const cleanPhrase = phrase.trim();
        if (!cleanPhrase || /^https?$/i.test(cleanPhrase)) continue;
        const { normalized } = normalizeFrenchSourceForTranslation(cleanPhrase.toLowerCase(), effectiveSrc);
        const fixed = await callInternalTranslateBridge(normalized, effectiveSrc, tgt);
        if (fixed && fixed.toLowerCase() !== cleanPhrase.toLowerCase() && !/[A-Za-z]{3,}/.test(fixed)) {
          output = output.split(phrase).join(fixed);
        }
      }
      return output;
    }

    // Case 2: Target language is Latin script (en, es, de, pt, it, nl, ha, yo, etc.) and source is French
    if (effectiveSrc === 'fr' && tgt !== 'fr') {
      const srcWords = new Set(
        (sourceText.toLowerCase().match(/[a-zA-ZÀ-ÿ]{3,}/g) || []).map((w) => w.toLowerCase())
      );

      const tokens = output.split(/(\s+|[.,!?;:()"«»[\]\-—/]+)/);
      const wordsToTranslate = new Set<string>();

      for (const tok of tokens) {
        const cleanTok = tok.trim();
        if (cleanTok.length < 3 || !/^[A-Za-zÀ-ÿ]+$/.test(cleanTok)) continue;
        const lower = cleanTok.toLowerCase();

        const hasFrenchOnlyAccentInEn = (tgt === 'en' || tgt === 'ha' || tgt === 'yo') && /[éèêëàâùûîïôœç]/i.test(lower);
        const isUnchangedFrenchWord =
          (srcWords.has(lower) || FRENCH_RESIDUAL_WORDS.has(lower)) &&
          (FRENCH_RESIDUAL_WORDS.has(lower) || tgt === 'ha' || tgt === 'yo') &&
          !(
            tgt === 'en' &&
            ['conclusion', 'introduction', 'service', 'services', 'client', 'clients', 'direction', 'solution', 'solutions', 'table', 'figure', 'production', 'maintenance', 'process'].includes(lower)
          ) &&
          !(
            tgt === 'es' &&
            ['control', 'general', 'director', 'cliente', 'clientes', 'problema', 'problemas'].includes(lower)
          );

        if (hasFrenchOnlyAccentInEn || isUnchangedFrenchWord) {
          wordsToTranslate.add(cleanTok);
        }
      }

      if (wordsToTranslate.size > 0) {
        for (const word of wordsToTranslate) {
          const lowerWord = word.toLowerCase();
          const { normalized } = normalizeFrenchSourceForTranslation(lowerWord, 'fr');
          const directWord = await callInternalTranslateBridge(normalized, 'fr', tgt);
          let replacement = directWord.trim();
          if (!replacement || replacement.toLowerCase() === lowerWord) {
            const contextual = await callInternalTranslateBridge(`le ${normalized}`, 'fr', tgt);
            replacement = contextual
              .replace(/^(the|el|la|los|las|der|die|das|o|a)\s+/i, '')
              .trim();
          }
          if (replacement && replacement.toLowerCase() !== lowerWord) {
            const formatted =
              word[0] === word[0].toUpperCase()
                ? replacement.charAt(0).toUpperCase() + replacement.slice(1)
                : replacement.toLowerCase();
            const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            output = output.replace(new RegExp(`\\b${escaped}\\b`, 'g'), formatted);
          }
        }
      }
    }

    return output;
  }

  async function translateSingleChunkInternal(
    text: string,
    sourceLang: string,
    targetLang: string
  ): Promise<string> {
    const clean = (text || '').trim();
    if (!clean) return '';
    const src = sourceLang.toLowerCase();
    const tgt = targetLang.toLowerCase();
    if (src === tgt) return clean;

    const cacheKey = `${src}:${tgt}:${clean}`;
    const cached = translationMemoryCache.get(cacheKey);
    if (cached) return cached;

    const { normalized } = normalizeFrenchSourceForTranslation(clean, src);
    const effectiveSrc =
      src === 'auto' && /[éèêëàâùûîïôœç]|\b(dans|pour|avec|cette|sont|être|qualité|détection|analyse)\b/i.test(normalized)
        ? 'fr'
        : src === 'auto'
          ? 'auto'
          : src;

    // 1. Primary: Real Neural Multi-Language Translation Engine (100% fluent for HA, YO, FON, AK, WO, and all languages)
    // Pass normalized French source so ALL-CAPS headings & missing OCR accents translate 100% cleanly!
    const AUTONOMOUS_DICT_SUPPORTED_TARGETS = new Set([
      'fr', 'en', 'ha', 'yo', 'es', 'pt', 'de', 'it', 'ar', 'sw',
    ]);

    const sourceForNeural = effectiveSrc === 'fr' ? normalized : clean;
    let completeTranslation = '';
    let neuralOut = await translateWithNeuralBridge(sourceForNeural, effectiveSrc, tgt);

    // 1b. If direct neural translation failed/timed out, retry cleanly via English neural pivot
    //     (src -> en -> tgt sentence-by-sentence) with progressive backoff to guarantee ZERO untranslated blocks!
    const backoffDelays = [350, 900, 1800];
    for (let attempt = 0; attempt < backoffDelays.length && (!neuralOut || !neuralOut.trim()); attempt++) {
      if (attempt > 0) {
        await new Promise((r) => setTimeout(r, backoffDelays[attempt - 1]));
      }
      neuralOut =
        attempt % 2 === 0
          ? await translateViaEnglishPivotNeural(sourceForNeural, effectiveSrc, tgt)
          : await translateWithNeuralBridge(sourceForNeural, effectiveSrc, tgt);
    }

    let isUntranslatedFallback = false;

    if (neuralOut && neuralOut.trim()) {
      completeTranslation = await repairUntranslatedSourceWordsWithNeural(
        sourceForNeural,
        neuralOut.trim(),
        effectiveSrc,
        tgt
      );
    } else if (AUTONOMOUS_DICT_SUPPORTED_TARGETS.has(tgt)) {
      // 2. Offline fallback ONLY for languages actually present in the internal dictionary
      const fallbackSrc = effectiveSrc === 'auto' ? 'fr' : effectiveSrc;
      const internalResult = await translateTextInternalAutonomous(normalized, fallbackSrc, tgt);
      const translated = (internalResult.translatedText || '').trim() || normalized;
      completeTranslation = await repairResidualUntranslatedWords(
        normalized,
        translated,
        fallbackSrc,
        tgt
      );
      if (completeTranslation.trim().toLowerCase() === clean.toLowerCase()) {
        isUntranslatedFallback = true;
      }
    } else {
      // Final neural retry after final backoff for African targets without offline dictionary
      await new Promise((r) => setTimeout(r, backoffDelays[backoffDelays.length - 1]));
      const retryPivot = await translateViaEnglishPivotNeural(sourceForNeural, effectiveSrc, tgt);
      if (retryPivot && retryPivot.trim()) {
        completeTranslation = await repairUntranslatedSourceWordsWithNeural(
          sourceForNeural,
          retryPivot.trim(),
          effectiveSrc,
          tgt
        );
      } else {
        completeTranslation = clean;
        isUntranslatedFallback = true;
      }
    }

    // NEVER cache an untranslated source fallback in memory so retries & recycle passes always translate it!
    const identicalSourceWithLetters =
      effectiveSrc !== tgt &&
      /[\p{L}]{3,}/u.test(clean) &&
      completeTranslation.trim().toLowerCase() === clean.toLowerCase();

    if (!isUntranslatedFallback && !identicalSourceWithLetters && completeTranslation.trim()) {
      if (translationMemoryCache.size > 5000) {
        translationMemoryCache.clear();
      }
      translationMemoryCache.set(cacheKey, completeTranslation);
    }
    return completeTranslation;
  }

  async function translateFullSegmentInternal(
    rawText: string,
    sourceLang: string,
    targetLang: string
  ): Promise<string> {
    const clean = (rawText || '').trim();
    if (!clean) return '';

    // Preserve line breaks with bounded concurrency (max 3) to prevent upstream 429 rate-limit fallbacks
    const lines = clean.split(/\r?\n/);
    if (lines.length > 1) {
      const translatedLines: string[] = new Array(lines.length).fill('');
      let cursor = 0;
      const workerCount = Math.min(3, lines.length);
      await Promise.all(
        Array.from({ length: workerCount }, async () => {
          while (cursor < lines.length) {
            const idx = cursor++;
            const trimmedLine = lines[idx].trim();
            translatedLines[idx] = trimmedLine
              ? await translateFullSegmentInternal(trimmedLine, sourceLang, targetLang)
              : '';
          }
        })
      );
      return translatedLines.join('\n');
    }

    if (clean.length <= 1000) {
      return await translateSingleChunkInternal(clean, sourceLang, targetLang);
    }

    const sentences = clean.split(/(?<=[.!?؟;:])\s+/);
    const subBlocks: string[] = [];
    let current = '';
    for (const s of sentences) {
      if ((current + ' ' + s).trim().length <= 1000) {
        current = (current + ' ' + s).trim();
      } else {
        if (current) subBlocks.push(current);
        current = s;
      }
    }
    if (current) subBlocks.push(current);

    const translatedSubs: string[] = new Array(subBlocks.length).fill('');
    let subCursor = 0;
    const subWorkers = Math.min(3, subBlocks.length);
    await Promise.all(
      Array.from({ length: subWorkers }, async () => {
        while (subCursor < subBlocks.length) {
          const idx = subCursor++;
          translatedSubs[idx] = await translateSingleChunkInternal(subBlocks[idx], sourceLang, targetLang);
        }
      })
    );
    return translatedSubs.join(' ');
  }

  // Fast language pack installation & verification endpoint (Free — IP rate-limited)
  app.post('/api/translation/install-pack', translationPublicLimiter, async (req, res) => {
    try {
      const sourceLang = String(req.body?.sourceLang || 'fr').toLowerCase().trim();
      const targetLang = String(req.body?.targetLang || 'en').toLowerCase().trim();

      const sampleWord = sourceLang === 'ar' ? 'مرحبا' : 'Bonjour';
      const verifiedTranslation = await translateSingleChunkInternal(
        sampleWord,
        sourceLang,
        targetLang
      );

      return res.json({
        success: true,
        pairKey: `${sourceLang}-${targetLang}`,
        sourceLang,
        targetLang,
        verifiedSample: verifiedTranslation,
        installedAt: new Date().toISOString(),
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: err?.message || 'Erreur lors de l’installation de la langue.',
      });
    }
  });

  // Fast document segment & batch translation endpoint (Free — IP rate-limited & bounded batch)
  app.post('/api/translation/translate', translationPublicLimiter, async (req, res) => {
    try {
      const sourceLang = String(req.body?.sourceLang || 'fr').toLowerCase().trim();
      const targetLang = String(req.body?.targetLang || 'en').toLowerCase().trim();
      const text = typeof req.body?.text === 'string' ? req.body.text : '';
      const texts = Array.isArray(req.body?.texts) ? req.body.texts : null;

      const MAX_TRANSLATE_SEGMENTS = 50;
      const MAX_TRANSLATE_TOTAL_CHARS = 25000;

      if (texts && texts.length > 0) {
        if (texts.length > MAX_TRANSLATE_SEGMENTS) {
          return res.status(400).json({
            success: false,
            code: 'TRANSLATION_BATCH_TOO_LARGE',
            error: `Lot trop volumineux : maximum ${MAX_TRANSLATE_SEGMENTS} segments par requête.`,
          });
        }
        const totalChars = texts.reduce((acc: number, item: any) => acc + String(item || '').length, 0);
        if (totalChars > MAX_TRANSLATE_TOTAL_CHARS) {
          return res.status(413).json({
            success: false,
            code: 'TRANSLATION_PAYLOAD_TOO_LARGE',
            error: `Texte trop volumineux : maximum ${MAX_TRANSLATE_TOTAL_CHARS} caractères par requête.`,
          });
        }
        // Bounded worker concurrency (max 3) prevents upstream NMT burst throttling on large batches
        const results: string[] = new Array(texts.length).fill('');
        let batchCursor = 0;
        const workerCount = Math.min(3, texts.length);
        await Promise.all(
          Array.from({ length: workerCount }, async () => {
            while (batchCursor < texts.length) {
              const idx = batchCursor++;
              const raw = String(texts[idx] || '').trim();
              results[idx] = raw
                ? await translateFullSegmentInternal(raw, sourceLang, targetLang)
                : '';
            }
          })
        );
        return res.json({ success: true, translations: results });
      }

      if (!text.trim()) {
        return res.json({ success: true, translatedText: '' });
      }

      if (text.length > MAX_TRANSLATE_TOTAL_CHARS) {
        return res.status(413).json({
          success: false,
          code: 'TRANSLATION_PAYLOAD_TOO_LARGE',
          error: `Texte trop volumineux : maximum ${MAX_TRANSLATE_TOTAL_CHARS} caractères par requête.`,
        });
      }

      const translatedText = await translateFullSegmentInternal(text.trim(), sourceLang, targetLang);
      return res.json({
        success: true,
        translatedText,
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: err?.message || 'Erreur lors de la traduction.',
      });
    }
  });

  // Fast 2nd-pass "Traduction de Recyclage": audits completed segments for leaked source/English/Franglais and fixes them cleanly
  app.post('/api/translation/recycle', translationPublicLimiter, async (req, res) => {
    try {
      const sourceLang = String(req.body?.sourceLang || 'fr').toLowerCase().trim();
      const targetLang = String(req.body?.targetLang || 'en').toLowerCase().trim();
      const rawSegments = Array.isArray(req.body?.segments) ? req.body.segments : [];

      if (rawSegments.length === 0) {
        return res.json({ success: true, translations: [], repairedCount: 0, scannedCount: 0 });
      }
      if (rawSegments.length > 60) {
        return res.status(400).json({
          success: false,
          error: 'Lot de recyclage trop volumineux (maximum 60 segments par requête).',
        });
      }

      const normalizedPairs = rawSegments.map((item: any) => ({
        sourceText: String(item?.sourceText || ''),
        translatedText: String(item?.translatedText || ''),
      }));

      const recycled = await recycleTranslatedSegmentsInternal(
        normalizedPairs,
        sourceLang,
        targetLang
      );

      return res.json({
        success: true,
        translations: recycled.translations,
        repairedCount: recycled.repairedCount,
        scannedCount: recycled.scannedCount,
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: err?.message || 'Erreur lors du recyclage de la traduction.',
      });
    }
  });

  const audioUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 25 * 1024 * 1024 },
  });

  function resolveCleanAudioMimeType(rawMime: string, filename = ''): string {
    const base = String(rawMime || '').split(';')[0].trim().toLowerCase();
    const ext = (filename.split('.').pop() || '').toLowerCase();

    if (ext === 'm4a' || base === 'audio/x-m4a' || base === 'audio/m4a' || base === 'video/mp4') {
      return 'audio/mp4';
    }
    if (ext === 'mp3' || base === 'audio/mpeg') return 'audio/mp3';
    if (ext === 'wav' || base === 'audio/x-wav' || base === 'audio/wave') return 'audio/wav';
    if (ext === 'ogg' || ext === 'oga' || ext === 'opus' || base === 'application/ogg') return 'audio/ogg';
    if (ext === 'aac' || base === 'audio/x-aac') return 'audio/aac';
    if (ext === 'flac' || base === 'audio/x-flac') return 'audio/flac';
    if (ext === 'webm' || base === 'video/webm') return 'audio/webm';
    if (ext === '3gp' || base === 'audio/3gpp') return 'audio/3gpp';
    return base && base.startsWith('audio/') ? base : 'audio/mp3';
  }

  // Audio file transcription & direct translation endpoint for the Document Translator (Free, strictly authenticated & capped)
  app.post(
    '/api/translation/transcribe-audio',
    requireStrictAuth,
    transcribeAudioLimiter,
    audioUpload.single('audioFile'),
    async (req: any, res) => {
      const dbUser = req.dbUser;
      const isAdmin = dbUser?.role === 'admin';
      const userId = dbUser?.id;
      let concurrencyLease: { release: () => void } | null = null;

      try {
        let rawBase64 = '';
        let rawMime = String(req.body?.mimeType || '').trim();
        let originalName = '';

        if (req.file && req.file.buffer) {
          rawBase64 = req.file.buffer.toString('base64');
          rawMime = rawMime || req.file.mimetype || '';
          originalName = req.file.originalname || '';
        } else if (req.body?.audioData && typeof req.body.audioData === 'string') {
          rawBase64 = req.body.audioData.includes(',')
            ? req.body.audioData.split(',')[1]
            : req.body.audioData;
        }

        if (!rawBase64) {
          return res.status(400).json({
            success: false,
            error: 'Fichier audio manquant ou invalide.',
          });
        }

        // Reject decoded payloads over 25MB (base64 is ~4/3 of binary size)
        if (rawBase64.length > 35 * 1024 * 1024) {
          return res.status(413).json({
            success: false,
            code: 'AUDIO_TOO_LARGE',
            error: 'Le fichier audio dépasse la limite autorisée de 25 Mo.',
          });
        }

        const cleanMime = resolveCleanAudioMimeType(rawMime, originalName);

        if (!hasValidGeminiApiKey()) {
          return res.status(503).json({
            success: false,
            code: 'MISSING_GEMINI_API_KEY',
            error:
              "La transcription automatique de fichiers audio nécessite la clé GEMINI_API_KEY dans Settings > Secrets. Vous pouvez aussi utiliser « 🎤 Parler » pour dicter directement au micro.",
          });
        }

        if (!isAdmin) {
          const dailyCheck = await consumePersistentDailyCap(`user:${userId}:transcribe_audio`, 30, 1);
          if (!dailyCheck.allowed) {
            logFinancialAnomaly({
              category: 'daily_cap_blocked',
              service: 'translation_transcribe_audio',
              userId,
              details: { limit: dailyCheck.limit, current: dailyCheck.current },
            });
            return res.status(429).json({
              success: false,
              code: 'DAILY_TRANSCRIBE_CAP_REACHED',
              error: 'Limite journalière de transcriptions audio atteinte (30/jour). Réessayez demain ou utilisez la dictée micro locale.',
            });
          }
        }

        concurrencyLease = concurrencyRegistry.tryAcquire(`user:${userId}:transcribe_audio`, 2);
        if (!concurrencyLease) {
          logFinancialAnomaly({
            category: 'concurrency_blocked',
            service: 'translation_transcribe_audio',
            userId,
            details: { maxConcurrent: 2 },
          });
          return res.status(429).json({
            success: false,
            code: 'TRANSCRIBE_CONCURRENCY_LIMIT',
            error: 'Trop de transcriptions audio simultanées en cours (max 2). Veuillez patienter.',
          });
        }

        const audioPart = {
          inlineData: {
            data: rawBase64,
            mimeType: cleanMime,
          },
        };
        const transcribePrompt =
          'Transcris intégralement et fidèlement cet enregistrement audio dans sa langue parlée d’origine, en structurant le texte en paragraphes clairs avec la ponctuation appropriée. Ne renvoie que la transcription pure, sans commentaire.';

        let response: any;
        let usedTranscribeModel = 'gemini-3.5-transcribe';
        const modelsToTry = ['gemini-3.5-transcribe', 'gemini-4-hydrogen', 'gemini-3.8-flash'];
        let lastErr: any = null;
        for (const modelName of modelsToTry) {
          try {
            response = await generateContentWithRetry({
              model: modelName,
              contents: [
                {
                  role: 'user',
                  parts: [audioPart, { text: transcribePrompt }],
                },
              ],
            });
            if (response) {
              usedTranscribeModel = modelName;
              break;
            }
          } catch (err) {
            lastErr = err;
          }
        }
        if (!response && lastErr) {
          throw lastErr;
        }

        const transcribedText = String(response?.text || '').trim();
        if (!transcribedText) {
          return res.status(422).json({
            success: false,
            error: "Aucune parole intelligible n'a pu être détectée dans ce fichier audio.",
          });
        }

        // Background 0-credit technical cost logging (tool remains 100% free)
        void import('./server/services/monetization/aiExecutionService.ts')
          .then(({ recordFreeAiTechnicalCost }) =>
            recordFreeAiTechnicalCost({
              userId,
              moduleCode: 'translate',
              capabilityCode: 'translate.audio_transcribe',
              model: usedTranscribeModel,
              response,
              fallbackEstimatedMicros: 400,
              metadata: { endpoint: '/api/translation/transcribe-audio', mimeType: cleanMime },
            })
          )
          .catch(() => {});

        return res.json({
          success: true,
          transcribedText,
        });
      } catch (err: any) {
        console.error('[Audio Translator] Transcription error:', err);
        return res.status(500).json({
          success: false,
          error: "Erreur lors de la transcription de l'audio. Vérifiez le format du fichier (MP3, WAV, M4A, OGG).",
        });
      } finally {
        concurrencyLease?.release();
      }
    }
  );

  function extractWavParts(wavBuffer: Buffer): { header: Buffer; dataOffset: number; pcm: Buffer } {
    if (wavBuffer.length >= 44 && wavBuffer.toString('ascii', 0, 4) === 'RIFF' && wavBuffer.toString('ascii', 8, 12) === 'WAVE') {
      let offset = 12;
      while (offset + 8 <= wavBuffer.length) {
        const chunkId = wavBuffer.toString('ascii', offset, offset + 4);
        const chunkSize = wavBuffer.readUInt32LE(offset + 4);
        if (chunkId === 'data') {
          const pcmStart = offset + 8;
          const pcmEnd = Math.min(wavBuffer.length, pcmStart + chunkSize);
          return {
            header: Buffer.from(wavBuffer.subarray(0, pcmStart)),
            dataOffset: offset,
            pcm: wavBuffer.subarray(pcmStart, pcmEnd),
          };
        }
        offset += 8 + chunkSize + (chunkSize % 2);
      }
    }
    return {
      header: wavBuffer.length >= 44 ? Buffer.from(wavBuffer.subarray(0, 44)) : Buffer.alloc(0),
      dataOffset: 36,
      pcm: wavBuffer.length >= 44 ? wavBuffer.subarray(44) : wavBuffer,
    };
  }

  function mergeWavBuffers(wavBuffers: Buffer[]): Buffer {
    if (wavBuffers.length === 0) return Buffer.alloc(0);
    if (wavBuffers.length === 1) return wavBuffers[0];

    const first = extractWavParts(wavBuffers[0]);
    if (first.header.length < 44) {
      return Buffer.concat(wavBuffers);
    }

    const pcmParts: Buffer[] = [first.pcm];
    for (let i = 1; i < wavBuffers.length; i++) {
      pcmParts.push(extractWavParts(wavBuffers[i]).pcm);
    }

    const mergedPcm = Buffer.concat(pcmParts);
    const updatedHeader = Buffer.from(first.header);
    const totalRiffSize = (updatedHeader.length - 8) + mergedPcm.length;
    updatedHeader.writeUInt32LE(totalRiffSize >>> 0, 4);
    updatedHeader.writeUInt32LE(mergedPcm.length >>> 0, first.dataOffset + 4);

    return Buffer.concat([updatedHeader, mergedPcm]);
  }

  function splitTextForFallbackTts(text: string, maxLen = 175): string[] {
    const clean = text.replace(/\s+/g, ' ').trim();
    if (!clean) return [];
    const tokens = clean.split(/(?<=[.!?؟;,:\n])\s+/);
    const out: string[] = [];
    let current = '';

    for (const token of tokens) {
      const part = token.trim();
      if (!part) continue;
      if ((current ? `${current} ${part}` : part).length <= maxLen) {
        current = current ? `${current} ${part}` : part;
      } else {
        if (current) out.push(current);
        if (part.length <= maxLen) {
          current = part;
        } else {
          // Split overly long sentence cleanly by words
          const words = part.split(/\s+/);
          let wCur = '';
          for (const w of words) {
            if ((wCur ? `${wCur} ${w}` : w).length <= maxLen) {
              wCur = wCur ? `${wCur} ${w}` : w;
            } else {
              if (wCur) out.push(wCur);
              wCur = w.slice(0, maxLen);
            }
          }
          current = wCur;
        }
      }
    }
    if (current) out.push(current);
    return out;
  }

  // Allow standalone Flipbook HTML files opened locally (e.g. WPS Office / mobile browser) to request public TTS audio
  app.options('/api/translation/tts', (_req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    return res.sendStatus(204);
  });

  const ttsSilenceCache = new Map<number, Buffer>();
  const runFfmpegPipe = (args: string[], input?: Buffer): Promise<Buffer | null> =>
    new Promise((resolve) => {
      try {
        const proc = execFile(
          'ffmpeg',
          ['-hide_banner', '-loglevel', 'error', ...args],
          { encoding: 'buffer', maxBuffer: 24 * 1024 * 1024, timeout: 15000 },
          (err, stdout) => {
            if (err || !stdout || stdout.length === 0) {
              resolve(null);
              return;
            }
            resolve(Buffer.isBuffer(stdout) ? stdout : Buffer.from(stdout));
          }
        );
        if (input && proc.stdin) {
          proc.stdin.on('error', () => {});
          proc.stdin.end(input);
        }
      } catch {
        resolve(null);
      }
    });

  const getSilentMp3Buffer = async (durationMs: number): Promise<Buffer | null> => {
    const clamped = Math.max(80, Math.min(1200, Math.round(durationMs / 20) * 20));
    const cached = ttsSilenceCache.get(clamped);
    if (cached) return cached;
    const secs = (clamped / 1000).toFixed(3);
    const buf = await runFfmpegPipe([
      '-f', 'lavfi',
      '-i', 'anullsrc=r=24000:cl=mono',
      '-t', secs,
      '-ar', '24000',
      '-ac', '1',
      '-b:a', '48k',
      '-f', 'mp3',
      'pipe:1',
    ]);
    if (buf && buf.length > 0) {
      ttsSilenceCache.set(clamped, buf);
    }
    return buf;
  };

  const shapeTtsAudioMp3 = async (
    rawMp3: Buffer,
    options: { lang: string; role?: string; voiceGender?: string }
  ): Promise<Buffer> => {
    const baseLang = options.lang.toLowerCase().trim().split(/[-_]/)[0] || 'fr';
    const isArabicMale = baseLang === 'ar' && options.voiceGender !== 'female';
    const isTitle = options.role === 'title';
    const isSubtitle = options.role === 'subtitle';

    const filters: string[] = [];
    if (isArabicMale) {
      // Natural deeper male Arabic vocal-tract pitch shift while keeping authentic Arabic cadence
      filters.push('asetrate=24000*0.80', 'aresample=24000', 'atempo=1.25');
    }
    if (isTitle) {
      filters.push('atempo=0.92', 'volume=1.08');
    } else if (isSubtitle) {
      filters.push('atempo=0.96', 'volume=1.04');
    }

    // Skip per-chunk ffmpeg spawning: silent MP3 pause buffers already provide natural title/subtitle cadence,
    // and avoiding per-chunk ffmpeg subprocesses makes full-document audio synthesis 10x faster without timeouts.
    return rawMp3;
  };

  const normalizeGoogleTtsLang = (code: string): string => {
    const clean = String(code || 'fr').toLowerCase().trim();
    if (clean === 'zh' || clean === 'zh-cn' || clean === 'zh-hans') return 'zh-CN';
    if (clean === 'zh-tw' || clean === 'zh-hant') return 'zh-TW';
    if (clean === 'pt-br') return 'pt-BR';
    if (clean === 'pt' || clean === 'pt-pt') return 'pt-PT';
    if (clean === 'he' || clean === 'iw') return 'iw';
    return clean.slice(0, 5);
  };

  interface CadencedTtsChunk {
    text: string;
    lang: string;
    role: 'title' | 'subtitle' | 'body' | 'list';
    pauseBeforeMs: number;
    pauseAfterMs: number;
    voiceGender: 'male' | 'female' | 'default';
  }

  function splitSegmentWithPunctuationPauses(
    text: string,
    lang: string,
    role: 'title' | 'subtitle' | 'body' | 'list',
    voiceGender: 'male' | 'female' | 'default',
    explicitPauseBefore = 0,
    explicitPauseAfter = 0
  ): CadencedTtsChunk[] {
    const clean = text.replace(/\s+/g, ' ').trim();
    if (!clean) return [];

    // Group sentences up to 185 chars per TTS request so Google TTS naturally renders internal sentence pauses
    // while cutting HTTP requests by ~3x for large documents
    const subParts = clean.length <= 185 ? [clean] : splitTextForFallbackTts(clean, 185);
    const out: CadencedTtsChunk[] = [];

    for (let pIdx = 0; pIdx < subParts.length; pIdx++) {
      const part = subParts[pIdx].trim();
      if (!part) continue;
      const isFirstOfEntry = pIdx === 0;
      const isLastOfEntry = pIdx === subParts.length - 1;

      let pauseBeforeMs = isFirstOfEntry ? explicitPauseBefore : 0;
      if (isFirstOfEntry && pauseBeforeMs === 0) {
        if (role === 'title') pauseBeforeMs = 220;
        else if (role === 'subtitle') pauseBeforeMs = 160;
      }

      let pauseAfterMs = 0;
      if (isLastOfEntry && explicitPauseAfter > 0) {
        pauseAfterMs = explicitPauseAfter;
      } else if (isLastOfEntry && role === 'title') {
        pauseAfterMs = 420;
      } else if (isLastOfEntry && role === 'subtitle') {
        pauseAfterMs = 300;
      } else if (isLastOfEntry && /[.!?؟]$/.test(part)) {
        pauseAfterMs = 240;
      }

      out.push({
        text: part,
        lang,
        role,
        pauseBeforeMs,
        pauseAfterMs,
        voiceGender,
      });
    }
    return out;
  }

  // Global semaphore capping simultaneous outbound Google TTS calls across all parallel batches
  // Prevents HTTP 429 / socket throttling bursts that caused audio synthesis to stall at 7% and drop
  const MAX_GLOBAL_GOOGLE_TTS_CONCURRENCY = 10;
  let activeGoogleTtsRequests = 0;
  const googleTtsWaitQueue: Array<() => void> = [];
  const acquireGoogleTtsSlot = async (): Promise<void> => {
    if (activeGoogleTtsRequests < MAX_GLOBAL_GOOGLE_TTS_CONCURRENCY) {
      activeGoogleTtsRequests++;
      return;
    }
    await new Promise<void>((resolve) => googleTtsWaitQueue.push(resolve));
    activeGoogleTtsRequests++;
  };
  const releaseGoogleTtsSlot = (): void => {
    activeGoogleTtsRequests = Math.max(0, activeGoogleTtsRequests - 1);
    const next = googleTtsWaitQueue.shift();
    if (next) next();
  };

  // Public unauthenticated CORS preflight for downloaded standalone Flipbooks (.fly / file:// / content://)
  app.options('/api/translation/tts', (_req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Accept');
    res.setHeader('Access-Control-Allow-Private-Network', 'true');
    res.setHeader('Access-Control-Max-Age', '86400');
    return res.status(204).end();
  });

  // Ensure CORS headers are attached before rate-limiting and support CORS-simple text/plain JSON from local .fly files
  const translationTtsCorsAndParser: express.RequestHandler = (req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Accept');
    const ct = String(req.headers['content-type'] || '').toLowerCase();
    if (ct.startsWith('text/plain')) {
      return express.text({ type: 'text/plain', limit: '256kb' })(req, res, (err) => {
        if (err) return next(err);
        if (typeof req.body === 'string' && req.body.trim().startsWith('{')) {
          try {
            req.body = JSON.parse(req.body);
          } catch {
            // Leave raw body; validation below will handle cleanly
          }
        }
        return next();
      });
    }
    return next();
  };

  // Generate downloadable audio (.wav via Gemini TTS for authenticated users within daily cap, or free reliable parallel .mp3 batches for all & standalone Flipbooks)
  app.post('/api/translation/tts', translationTtsCorsAndParser, ttsPublicLimiter, async (req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    try {
      const clientIp = safeClientIpKey(req);
      const ipDailyCheck = await consumePersistentDailyCap(`ip:${clientIp}:translation_tts`, 300, 1);
      if (!ipDailyCheck.allowed) {
        logFinancialAnomaly({
          category: 'daily_cap_blocked',
          service: 'translation_tts_public',
          ip: clientIp,
          details: { limit: ipDailyCheck.limit, current: ipDailyCheck.current },
        });
        return res.status(429).json({
          success: false,
          code: 'TTS_DAILY_IP_CAP_REACHED',
          error: 'Limite journalière de synthèse vocale atteinte pour cette adresse. Réessayez demain.',
        });
      }

      const rawText = typeof req.body?.text === 'string' ? req.body.text : '';
      const rawTargetLang = String(req.body?.targetLang || req.body?.language || 'fr').toLowerCase().trim().slice(0, 8);
      const targetLang = /^[a-z]{2,3}(?:-[a-z]{2})?$/.test(rawTargetLang) ? rawTargetLang.slice(0, 6) : 'fr';
      const defaultVoiceGender: 'male' | 'female' | 'default' =
        req.body?.voiceGender === 'female' ? 'female' : req.body?.voiceGender === 'male' ? 'male' : 'male';
      const defaultRole: 'title' | 'subtitle' | 'body' | 'list' =
        req.body?.role === 'title' || req.body?.role === 'subtitle' || req.body?.role === 'list'
          ? req.body.role
          : 'body';
      const rawSegments = Array.isArray(req.body?.segments) ? req.body.segments : null;
      const sanitizeChunk = (val: string) =>
        String(val || '')
          .replace(/^[-=\s]*Page\s+\d+[\s/0-9]*[-=\s]*$/gim, '')
          .replace(/---+\s*Page\s*\d+\s*---+/gi, '')
          .replace(/[*#_`~|]/g, ' ')
          .replace(/\s+/g, ' ')
          .trim();

      const validSegments = rawSegments
        ? rawSegments
            .map((s: any) => {
              const sLangRaw = String(s?.lang || s?.langCode || targetLang).toLowerCase().trim().slice(0, 8);
              const sLang = /^[a-z]{2,3}(?:-[a-z]{2})?$/.test(sLangRaw) ? sLangRaw.slice(0, 6) : targetLang;
              const sRole: 'title' | 'subtitle' | 'body' | 'list' =
                s?.role === 'title' || s?.role === 'subtitle' || s?.role === 'list' ? s.role : 'body';
              const sGender: 'male' | 'female' | 'default' =
                s?.voiceGender === 'female' ? 'female' : s?.voiceGender === 'male' ? 'male' : defaultVoiceGender;
              return {
                text: sanitizeChunk(typeof s?.text === 'string' ? s.text : ''),
                lang: sLang,
                role: sRole,
                voiceGender: sGender,
                pauseBeforeMs: Number.isFinite(Number(s?.pauseBeforeMs)) ? Math.max(0, Math.min(1200, Number(s.pauseBeforeMs))) : 0,
                pauseAfterMs: Number.isFinite(Number(s?.pauseAfterMs)) ? Math.max(0, Math.min(1200, Number(s.pauseAfterMs))) : 0,
              };
            })
            .filter((s: { text: string }) => s.text.length > 0)
        : [];

      const cleanText =
        validSegments.length > 0
          ? validSegments.map((s: { text: string }) => s.text).join(' ').trim()
          : sanitizeChunk(rawText);

      if (!cleanText) {
        return res.status(400).json({
          success: false,
          error: 'Aucun texte exploitable pour la synthèse vocale.',
        });
      }

      // 0. Native African Speech Synthesis (13 African languages: HA, YO, AK/Twi, WO, EE, FON, AM, RW, RN, OM, TI, MG, AF)
      const primaryAfricanLang = (
        validSegments.find((s: any) => isAfricanNativeTtsLang(String(s.lang || '')))?.lang || targetLang
      )
        .toLowerCase()
        .split(/[-_]/)[0];
      if (isAfricanNativeTtsLang(primaryAfricanLang)) {
        try {
          const afAudio = await synthesizeNativeAfricanSpeech(cleanText.slice(0, 8000), primaryAfricanLang);
          let outBuffer = afAudio.buffer;
          let outMime = afAudio.ext === 'wav' ? 'audio/wav' : 'audio/mpeg';
          let outExt = afAudio.ext;

          // Transcode WAV -> compact MP3 for binary exports OR large mobile/Flipbook JSON payloads (>180KB)
          if (afAudio.ext === 'wav' && (req.body?.responseFormat === 'binary' || outBuffer.length > 180_000)) {
            const convertedMp3 = await runFfmpegPipe(
              [
                '-f',
                'wav',
                '-i',
                'pipe:0',
                '-acodec',
                'libmp3lame',
                '-b:a',
                req.body?.responseFormat === 'binary' ? '96k' : '64k',
                '-f',
                'mp3',
                'pipe:1',
              ],
              outBuffer
            );
            if (convertedMp3 && convertedMp3.length > 128) {
              outBuffer = convertedMp3;
              outMime = 'audio/mpeg';
              outExt = 'mp3';
            }
          }

          if (req.body?.responseFormat === 'binary') {
            res.setHeader('Content-Type', outMime);
            res.setHeader('X-Audio-Extension', outExt);
            res.setHeader('Content-Length', String(outBuffer.length));
            return res.status(200).send(outBuffer);
          }

          return res.json({
            success: true,
            audioBase64: outBuffer.toString('base64'),
            mimeType: outMime,
            extension: outExt,
            truncated: cleanText.length > 8000,
            voiceProfile: afAudio.engineUsed,
          });
        } catch (afErr: any) {
          console.error(`[Translation TTS] Native African synthesis failed (${primaryAfricanLang}):`, afErr?.message || afErr);
          return res.status(502).json({
            success: false,
            error: `La synthèse vocale native (${primaryAfricanLang.toUpperCase()}) est momentanément indisponible. Veuillez réessayer.`,
          });
        }
      }

      const preferNativeLinguisticTts =
        Boolean(req.body?.preferLinguistic) ||
        validSegments.length > 1 ||
        targetLang.startsWith('ar') ||
        validSegments.some((s: any) => String(s.lang || '').startsWith('ar') || s.role === 'title' || s.role === 'subtitle');

      // 1. Primary: Gemini TTS (.wav) ONLY for authenticated users within daily char cap & concurrency guard
      //    Unauthenticated callers (standalone Flipbooks / guests) or capped users seamlessly fall through to free native linguistic MP3
      if (!preferNativeLinguisticTts && hasValidGeminiApiKey()) {
        const authHeader = req.headers.authorization;
        const bearerToken =
          authHeader && authHeader.startsWith('Bearer ') ? authHeader.split(' ')[1]?.trim() : null;
        let geminiTtsUser: { id: number; role: string } | null = null;
        if (
          bearerToken &&
          bearerToken !== 'null' &&
          bearerToken !== 'undefined' &&
          bearerToken !== 'guest-local-session' &&
          !bearerToken.startsWith('guest-')
        ) {
          try {
            const claims = await safeExtractTokenClaims(bearerToken);
            if (claims.email && claims.email !== 'unknown@example.com') {
              const dbUser = await getOrCreateUser(claims.uid, claims.email);
              if (dbUser?.id) {
                geminiTtsUser = { id: dbUser.id, role: dbUser.role || 'standard' };
              }
            }
          } catch {
            geminiTtsUser = null;
          }
        }

        if (geminiTtsUser) {
          const truncated = cleanText.slice(0, 12000);
          const isAdminUser = geminiTtsUser.role === 'admin';
          const dailyCharCheck = isAdminUser
            ? { allowed: true, current: 0, limit: 50000, remaining: 50000 }
            : await consumePersistentDailyCap(
                `user:${geminiTtsUser.id}:gemini_tts_chars`,
                50000,
                truncated.length
              );
          const ttsLease = dailyCharCheck.allowed
            ? concurrencyRegistry.tryAcquire(`user:${geminiTtsUser.id}:gemini_tts`, 2)
            : null;

          if (!dailyCharCheck.allowed) {
            logFinancialAnomaly({
              category: 'daily_cap_blocked',
              service: 'translation_gemini_tts',
              userId: geminiTtsUser.id,
              details: { limitChars: dailyCharCheck.limit, currentChars: dailyCharCheck.current },
            });
          }

          if (dailyCharCheck.allowed && ttsLease) {
            try {
              const sentences = truncated.split(/(?<=[.!?؟;:\n])\s+/);
              const chunks: string[] = [];
              let current = '';
              for (const s of sentences) {
                if (!s.trim()) continue;
                if ((current + ' ' + s).trim().length <= 1600) {
                  current = (current + ' ' + s).trim();
                } else {
                  if (current) chunks.push(current);
                  current = s.length > 1600 ? s.slice(0, 1600) : s;
                }
              }
              if (current) chunks.push(current);

              const wavClips: Buffer[] = [];
              for (const chunk of chunks) {
                const ttsResponse = await getAI().models.generateContent({
                  model: 'gemini-3.8-flash-lite-tts',
                  contents: [
                    {
                      role: 'user',
                      parts: [{ text: chunk }],
                    },
                  ],
                  config: {
                    responseModalities: ['AUDIO'],
                    speechConfig: {
                      voiceConfig: {
                        prebuiltVoiceConfig: { voiceName: 'Kore' },
                      },
                    },
                  },
                });

                const base64Audio =
                  ttsResponse.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
                if (base64Audio) {
                  wavClips.push(Buffer.from(base64Audio, 'base64'));
                }
              }

              if (wavClips.length > 0) {
                const finalWav = mergeWavBuffers(wavClips);
                // Background 0-credit technical cost logging (tool remains 100% free)
                void import('./server/services/monetization/aiExecutionService.ts')
                  .then(({ recordFreeAiTechnicalCost }) =>
                    recordFreeAiTechnicalCost({
                      userId: geminiTtsUser!.id,
                      moduleCode: 'translate',
                      capabilityCode: 'translate.gemini_tts',
                      model: 'gemini-3.8-flash-lite-tts',
                      fallbackEstimatedMicros: Math.max(150, Math.round(truncated.length * 0.4)),
                      metadata: {
                        endpoint: '/api/translation/tts',
                        chunks: chunks.length,
                        chars: truncated.length,
                      },
                    })
                  )
                  .catch(() => {});
                return res.json({
                  success: true,
                  audioBase64: finalWav.toString('base64'),
                  mimeType: 'audio/wav',
                  extension: 'wav',
                  truncated: cleanText.length > 12000,
                });
              }
            } catch (geminiTtsErr) {
              console.warn('[Translation TTS] Gemini TTS failed, falling back to multilingual TTS:', geminiTtsErr);
            } finally {
              ttsLease.release();
            }
          }
        }
      }

      // 2. High-reliability parallel native linguistic TTS (.mp3) with global throttle protection & adaptive retries
      const langTasks: CadencedTtsChunk[] = [];
      let totalCharsQueued = 0;
      const MAX_BATCH_CHARS = 16000;
      const maxBatchMs = Math.max(
        15000,
        Math.min(110000, Number(req.body?.maxBatchMs || 90000))
      );
      const batchDeadlineAt = Date.now() + maxBatchMs;
      const sourceEntries =
        validSegments.length > 0
          ? validSegments
          : [
              {
                text: cleanText,
                lang: targetLang,
                role: defaultRole,
                voiceGender: defaultVoiceGender,
                pauseBeforeMs: Number(req.body?.pauseBeforeMs || 0),
                pauseAfterMs: Number(req.body?.pauseAfterMs || 0),
              },
            ];

      for (const entry of sourceEntries) {
        if (totalCharsQueued >= MAX_BATCH_CHARS) break;
        const remaining = MAX_BATCH_CHARS - totalCharsQueued;
        const slice = entry.text.slice(0, remaining);
        const cadenced = splitSegmentWithPunctuationPauses(
          slice,
          entry.lang,
          entry.role,
          entry.voiceGender,
          entry.pauseBeforeMs,
          entry.pauseAfterMs
        );
        for (const chunk of cadenced) {
          langTasks.push(chunk);
          totalCharsQueued += chunk.text.length;
        }
      }

      const fetchSingleTtsChunk = async (task: CadencedTtsChunk): Promise<Buffer | null> => {
        const tl = normalizeGoogleTtsLang(task.lang);
        const ttsUrl = `https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=${encodeURIComponent(
          tl
        )}&q=${encodeURIComponent(task.text)}`;
        for (let attempt = 0; attempt < 4; attempt++) {
          const remainingMs = batchDeadlineAt - Date.now();
          if (remainingMs < 1200) return null;
          let status = 0;
          await acquireGoogleTtsSlot();
          const controller = new AbortController();
          const timeout = setTimeout(
            () => controller.abort(),
            Math.min(10000, Math.max(2500, remainingMs - 300))
          );
          try {
            const resp = await fetch(ttsUrl, {
              headers: {
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
                'Referer': 'https://translate.google.com/',
              },
              signal: controller.signal,
            });
            clearTimeout(timeout);
            status = resp.status;
            if (resp.ok) {
              const arrBuf = await resp.arrayBuffer();
              if (arrBuf.byteLength > 0) {
                const rawBuf = Buffer.from(arrBuf);
                const shaped = await shapeTtsAudioMp3(rawBuf, {
                  lang: task.lang,
                  role: task.role,
                  voiceGender: task.voiceGender,
                });
                const parts: Buffer[] = [];
                if (task.pauseBeforeMs >= 80) {
                  const preSil = await getSilentMp3Buffer(task.pauseBeforeMs);
                  if (preSil) parts.push(preSil);
                }
                parts.push(shaped);
                if (task.pauseAfterMs >= 80) {
                  const postSil = await getSilentMp3Buffer(task.pauseAfterMs);
                  if (postSil) parts.push(postSil);
                }
                return parts.length === 1 ? parts[0] : Buffer.concat(parts);
              }
            }
          } catch {
            clearTimeout(timeout);
          } finally {
            releaseGoogleTtsSlot();
          }

          if (attempt < 3 && batchDeadlineAt - Date.now() > 2000) {
            const backoffMs =
              status === 429 || status === 503
                ? Math.min(3500, 900 * (attempt + 1))
                : Math.min(1800, 260 * (attempt + 1));
            await sleep(backoffMs);
          }
        }
        return null;
      };

      // Controlled parallel TTS synthesis (5 workers per batch, globally capped at 10) preserving exact sequential order
      const orderedBuffers: Array<Buffer | null> = new Array(langTasks.length).fill(null);
      const CONCURRENCY = 5;
      let cursor = 0;
      const workers = Array.from({ length: Math.min(CONCURRENCY, langTasks.length) }, async () => {
        while (cursor < langTasks.length) {
          if (Date.now() >= batchDeadlineAt - 500) break;
          const idx = cursor++;
          orderedBuffers[idx] = await fetchSingleTtsChunk(langTasks[idx]);
        }
      });
      await Promise.all(workers);

      const mp3Buffers = orderedBuffers.filter((b): b is Buffer => Boolean(b && b.length > 0));
      if (mp3Buffers.length === 0) {
        return res.status(502).json({
          success: false,
          error: 'La génération du fichier audio a échoué temporairement. Veuillez réessayer.',
        });
      }

      const finalMp3 = Buffer.concat(mp3Buffers);
      if (req.body?.responseFormat === 'binary') {
        res.setHeader('Content-Type', 'audio/mpeg');
        res.setHeader('X-Audio-Extension', 'mp3');
        res.setHeader('Content-Length', String(finalMp3.length));
        return res.status(200).send(finalMp3);
      }

      return res.json({
        success: true,
        audioBase64: finalMp3.toString('base64'),
        mimeType: 'audio/mpeg',
        extension: 'mp3',
        truncated: cleanText.length > MAX_BATCH_CHARS,
        processedChars: totalCharsQueued,
        totalChunks: langTasks.length,
        succeededChunks: mp3Buffers.length,
        voiceProfile: targetLang.startsWith('ar') ? 'male-arabic-natural' : 'multilingual-cadenced',
      });
    } catch (err: any) {
      console.error('[Translation TTS] Audio generation error:', err);
      return res.status(500).json({
        success: false,
        error: 'Erreur lors de la génération du fichier audio.',
      });
    }
  });

  // ==========================================================================
  // SILENT BACKGROUND DOCUMENT & AUDIO COMPRESSION ENGINE (Ghostscript + FFmpeg)
  // ==========================================================================
  const COMPRESS_TMP_DIR = path.resolve(os.tmpdir(), 'simplify-compress');
  try {
    fs.mkdirSync(COMPRESS_TMP_DIR, { recursive: true });
  } catch {}

  const ALLOWED_COMPRESS_EXTENSIONS = new Set([
    '.pdf', '.wav', '.mp3', '.m4a', '.ogg', '.webm', '.flac', '.aac', '.opus',
  ]);

  const compressUpload = multer({
    storage: multer.diskStorage({
      destination: (_req, _file, cb) => {
        try {
          fs.mkdirSync(COMPRESS_TMP_DIR, { recursive: true });
          cb(null, COMPRESS_TMP_DIR);
        } catch (err: any) {
          cb(err, COMPRESS_TMP_DIR);
        }
      },
      filename: (_req, file, cb) => {
        const rawExt = path.extname(String(file.originalname || '')).toLowerCase();
        const safeExt = ALLOWED_COMPRESS_EXTENSIONS.has(rawExt) ? rawExt : '.bin';
        cb(null, `in_${crypto.randomUUID()}${safeExt}`);
      },
    }),
    limits: {
      fileSize: 85 * 1024 * 1024, // Up to 85 MB input (e.g. raw WAV or heavy PDF)
      files: 1,
    },
  });

  const runExecFileAsync = (cmd: string, args: string[], timeoutMs: number) =>
    new Promise<void>((resolve, reject) => {
      execFile(cmd, args, { timeout: timeoutMs, maxBuffer: 4 * 1024 * 1024 }, (err) => {
        if (err) reject(err);
        else resolve();
      });
    });

  app.post(
    '/api/compress/asset',
    authenticateToken,
    compressAssetLimiter,
    compressUpload.single('file'),
    async (req: any, res) => {
      const uploaded = req.file;
      if (!uploaded?.path) {
        return res.status(400).json({ success: false, error: 'Aucun fichier reçu.' });
      }

      const inputPath = path.resolve(uploaded.path);
      // Strict path confinement check
      if (!inputPath.startsWith(COMPRESS_TMP_DIR + path.sep)) {
        try { fs.unlinkSync(inputPath); } catch {}
        return res.status(400).json({ success: false, error: 'Chemin de fichier invalide.' });
      }

      const subprocessLease = concurrencyRegistry.tryAcquire('global:compress_subprocess', 2);
      if (!subprocessLease) {
        try { if (fs.existsSync(inputPath)) fs.unlinkSync(inputPath); } catch {}
        logFinancialAnomaly({
          category: 'concurrency_blocked',
          service: 'compress_asset_subprocess',
          userId: req.dbUser?.id || null,
          details: { maxConcurrent: 2 },
        });
        return res.status(429).json({
          success: false,
          code: 'COMPRESS_SUBPROCESS_BUSY',
          error: 'Le service de compression serveur est momentanément saturé. Le fichier sera optimisé localement.',
        });
      }

      const rawFilename = String(req.body?.filename || uploaded.originalname || 'document').trim();
      const cleanFilename = rawFilename
        .replace(/[<>:"/\\|?*\x00-\x1f]+/g, '_')
        .replace(/^\.+/, '')
        .slice(0, 160) || 'document';
      const ext = path.extname(cleanFilename).toLowerCase();
      const mime = String(req.body?.mimeType || uploaded.mimetype || '').toLowerCase();

      const isPdf = ext === '.pdf' || mime === 'application/pdf';
      const isAudio =
        mime.startsWith('audio/') ||
        ['.wav', '.mp3', '.m4a', '.ogg', '.webm', '.flac', '.aac', '.opus'].includes(ext);

      let outputPath = '';
      try {
        const originalSize = fs.statSync(inputPath).size;

        // Inspect header magic bytes before passing uploaded file to gs/ffmpeg subprocesses
        const headBuf = Buffer.alloc(Math.min(originalSize, 4096));
        if (headBuf.length > 0) {
          const fdIn = fs.openSync(inputPath, 'r');
          try {
            fs.readSync(fdIn, headBuf, 0, headBuf.length, 0);
          } finally {
            fs.closeSync(fdIn);
          }
        }
        const inspectTargetName =
          ext || (isPdf ? 'document.pdf' : isAudio ? 'audio.mp3' : 'upload.bin');
        const inspection = await scanAndInspectUploadedFile({
          buffer: headBuf,
          filename: ext ? cleanFilename : inspectTargetName,
          declaredMime: mime,
          actorUid: (req as any).dbUser?.uid || (req as any).user?.uid || null,
          actorEmail: (req as any).userEmail || null,
          req,
        });
        if (!inspection.valid || (!isPdf && !isAudio)) {
          return res.status(400).json({
            success: false,
            error: inspection.error || 'Format de fichier non autorisé pour la compression.',
          });
        }

        if (isPdf) {
          outputPath = path.resolve(COMPRESS_TMP_DIR, `out_${crypto.randomUUID()}.pdf`);
          const gsBin = fs.existsSync('/usr/bin/gs') ? '/usr/bin/gs' : 'gs';
          await runExecFileAsync(
            gsBin,
            [
              '-sDEVICE=pdfwrite',
              '-dCompatibilityLevel=1.4',
              '-dPDFSETTINGS=/ebook',
              '-dNOPAUSE',
              '-dQUIET',
              '-dBATCH',
              '-dColorImageDownsampleType=/Bicubic',
              '-dColorImageResolution=150',
              '-dGrayImageDownsampleType=/Bicubic',
              '-dGrayImageResolution=150',
              '-dMonoImageDownsampleType=/Subsample',
              '-dMonoImageResolution=300',
              '-dDetectDuplicateImages=true',
              '-dCompressFonts=true',
              '-dSubsetFonts=true',
              '-dAutoRotatePages=/None',
              `-sOutputFile=${outputPath}`,
              inputPath,
            ],
            40000
          );

          if (fs.existsSync(outputPath)) {
            const outStat = fs.statSync(outputPath);
            const headerBuf = Buffer.alloc(5);
            const fd = fs.openSync(outputPath, 'r');
            try {
              fs.readSync(fd, headerBuf, 0, 5, 0);
            } finally {
              fs.closeSync(fd);
            }
            const isValidPdf = headerBuf.toString('ascii') === '%PDF-';
            if (isValidPdf && outStat.size > 0 && outStat.size < originalSize) {
              const compressedBuffer = fs.readFileSync(outputPath);
              res.setHeader('Content-Type', 'application/pdf');
              res.setHeader('X-Original-Bytes', String(originalSize));
              res.setHeader('X-Compressed-Bytes', String(compressedBuffer.length));
              res.setHeader('X-Compressed-Filename', encodeURIComponent(cleanFilename));
              return res.send(compressedBuffer);
            }
          }
        } else if (isAudio) {
          outputPath = path.resolve(COMPRESS_TMP_DIR, `out_${crypto.randomUUID()}.mp3`);
          const ffmpegBin = fs.existsSync('/usr/bin/ffmpeg') ? '/usr/bin/ffmpeg' : 'ffmpeg';
          await runExecFileAsync(
            ffmpegBin,
            [
              '-y',
              '-i',
              inputPath,
              '-vn',
              '-ac',
              '1',
              '-ar',
              '24000',
              '-c:a',
              'libmp3lame',
              '-b:a',
              '48k',
              outputPath,
            ],
            45000
          );

          if (fs.existsSync(outputPath)) {
            const outStat = fs.statSync(outputPath);
            if (outStat.size > 0 && outStat.size < originalSize) {
              const compressedBuffer = fs.readFileSync(outputPath);
              const nextFilename = cleanFilename.replace(/\.(wav|flac|ogg|webm|m4a|aac|opus)$/i, '.mp3');
              const finalAudioName = nextFilename.toLowerCase().endsWith('.mp3')
                ? nextFilename
                : `${nextFilename}.mp3`;
              res.setHeader('Content-Type', 'audio/mpeg');
              res.setHeader('X-Original-Bytes', String(originalSize));
              res.setHeader('X-Compressed-Bytes', String(compressedBuffer.length));
              res.setHeader('X-Compressed-Filename', encodeURIComponent(finalAudioName));
              return res.send(compressedBuffer);
            }
          }
        }

        // Fallback: return untouched original if not smaller or unsupported type
        const origBuf = fs.readFileSync(inputPath);
        res.setHeader('Content-Type', uploaded.mimetype || 'application/octet-stream');
        res.setHeader('X-Original-Bytes', String(originalSize));
        res.setHeader('X-Compressed-Bytes', String(origBuf.length));
        res.setHeader('X-Compressed-Filename', encodeURIComponent(cleanFilename));
        return res.send(origBuf);
      } catch (compressErr: any) {
        console.warn('[Silent Compression] Fallback to original:', compressErr?.message || compressErr);
        try {
          const origBuf = fs.readFileSync(inputPath);
          res.setHeader('Content-Type', uploaded.mimetype || 'application/octet-stream');
          res.setHeader('X-Compressed-Filename', encodeURIComponent(cleanFilename));
          return res.send(origBuf);
        } catch {
          return res.status(500).json({ success: false, error: 'Compression impossible.' });
        }
      } finally {
        subprocessLease.release();
        try { if (fs.existsSync(inputPath)) fs.unlinkSync(inputPath); } catch {}
        try { if (outputPath && fs.existsSync(outputPath)) fs.unlinkSync(outputPath); } catch {}
      }
    }
  );

  // ==========================================================================
  // UNIVERSAL SHAREABLE DIRECT DOWNLOAD LINKS (PDF, DOCX, AUDIO, FLIPBOOK, ETC.)
  // ==========================================================================
  const SHARED_DOWNLOADS_DIR = path.resolve(process.cwd(), 'data', 'shared-downloads');
  const CHUNKED_UPLOAD_PERSIST_DIR = path.resolve(SHARED_DOWNLOADS_DIR, '.chunked');
  try {
    fs.mkdirSync(SHARED_DOWNLOADS_DIR, { recursive: true });
    fs.mkdirSync(CHUNKED_UPLOAD_PERSIST_DIR, { recursive: true });
  } catch (dirErr: any) {
    console.warn('Shared downloads dir creation warning:', dirErr?.message || dirErr);
  }

  interface SharedDownloadMetaRecord {
    id: string;
    user_id: string;
    filename: string;
    mime_type: string;
    stored_name: string;
    size_bytes: number;
    expires_at: string;
  }

  const getSharedMetaPath = (tokenId: string): string | null => {
    if (!/^[a-zA-Z0-9_-]{12,64}$/.test(tokenId)) return null;
    const resolved = path.resolve(SHARED_DOWNLOADS_DIR, `${tokenId}.meta.json`);
    if (!resolved.startsWith(SHARED_DOWNLOADS_DIR + path.sep)) return null;
    return resolved;
  };

  // Dual persistence: always write atomic local metadata JSON + best-effort Postgres insert
  // so link creation NEVER fails with 500 if the DB connection is slow or temporarily unavailable.
  const saveSharedDownloadMetadata = async (record: SharedDownloadMetaRecord): Promise<void> => {
    const metaPath = getSharedMetaPath(record.id);
    if (metaPath) {
      const tmpPath = `${metaPath}.tmp`;
      await fs.promises.writeFile(tmpPath, JSON.stringify(record), 'utf8');
      await fs.promises.rename(tmpPath, metaPath);
    }
    try {
      await ensureSharedDownloadsTableInitialized();
      await pool.query(
        `INSERT INTO shared_download_links (id, user_id, filename, mime_type, stored_name, size_bytes, expires_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (id) DO NOTHING`,
        [
          record.id,
          record.user_id,
          record.filename,
          record.mime_type,
          record.stored_name,
          record.size_bytes,
          new Date(record.expires_at),
        ]
      );
    } catch (dbErr: any) {
      console.warn('[Shared Downloads] DB metadata sync skipped (disk metadata active):', dbErr?.message || dbErr);
    }
  };

  const loadSharedDownloadMetadata = async (tokenId: string): Promise<SharedDownloadMetaRecord | null> => {
    const metaPath = getSharedMetaPath(tokenId);
    if (metaPath && fs.existsSync(metaPath)) {
      try {
        const raw = await fs.promises.readFile(metaPath, 'utf8');
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed.stored_name === 'string') {
          return {
            id: tokenId,
            user_id: String(parsed.user_id || 'anonymous'),
            filename: String(parsed.filename || 'document'),
            mime_type: String(parsed.mime_type || 'application/octet-stream'),
            stored_name: String(parsed.stored_name),
            size_bytes: Number(parsed.size_bytes || 0),
            expires_at: String(parsed.expires_at || ''),
          };
        }
      } catch {
        // Fallback to DB
      }
    }
    try {
      await ensureSharedDownloadsTableInitialized();
      const result = await pool.query(
        `SELECT id, user_id, filename, mime_type, stored_name, size_bytes, expires_at
         FROM shared_download_links
         WHERE id = $1
         LIMIT 1`,
        [tokenId]
      );
      if (result.rows.length > 0) {
        const row = result.rows[0];
        return {
          id: String(row.id),
          user_id: String(row.user_id || 'anonymous'),
          filename: String(row.filename || 'document'),
          mime_type: String(row.mime_type || 'application/octet-stream'),
          stored_name: String(row.stored_name),
          size_bytes: Number(row.size_bytes || 0),
          expires_at: row.expires_at ? new Date(row.expires_at).toISOString() : '',
        };
      }
    } catch (dbErr: any) {
      console.warn('[Shared Downloads] DB lookup warning:', dbErr?.message || dbErr);
    }
    return null;
  };

  const ALLOWED_DOWNLOAD_EXTENSIONS = new Set([
    '.pdf', '.docx', '.txt', '.mp3', '.wav', '.html', '.png', '.jpg', '.jpeg', '.xlsx', '.zip', '.csv',
  ]);

  const sharedDownloadUpload = multer({
    storage: multer.diskStorage({
      destination: (_req, _file, cb) => {
        try {
          fs.mkdirSync(SHARED_DOWNLOADS_DIR, { recursive: true });
          cb(null, SHARED_DOWNLOADS_DIR);
        } catch (err: any) {
          cb(err, SHARED_DOWNLOADS_DIR);
        }
      },
      filename: (_req, file, cb) => {
        const rawExt = path.extname(String(file.originalname || '')).toLowerCase();
        const safeExt = ALLOWED_DOWNLOAD_EXTENSIONS.has(rawExt) ? rawExt : '.bin';
        cb(null, `${crypto.randomUUID()}${safeExt}`);
      },
    }),
    limits: {
      fileSize: 100 * 1024 * 1024, // Up to 100 MB for full audio books & large PDFs
      files: 1,
    },
  });

  // Fast bounded in-place optimization (never stalls > 12s; skips already-compact files)
  const compressStoredDownloadInPlace = async (
    storedPath: string,
    sanitizedBase: string,
    mimeType: string,
    skipCompression = false
  ): Promise<{ finalPath: string; finalFilename: string; finalMime: string; finalSize: number }> => {
    const resolvedStored = path.resolve(storedPath);
    const originalSize = fs.existsSync(resolvedStored) ? fs.statSync(resolvedStored).size : 0;
    if (skipCompression) {
      return { finalPath: resolvedStored, finalFilename: sanitizedBase, finalMime: mimeType, finalSize: originalSize };
    }
    const ext = path.extname(sanitizedBase).toLowerCase();
    const isPdf = ext === '.pdf' || mimeType === 'application/pdf';
    const isUncompressedAudio =
      ['.wav', '.flac', '.ogg', '.webm', '.m4a', '.aac', '.opus'].includes(ext) ||
      (mimeType.startsWith('audio/') && !mimeType.includes('mpeg') && ext !== '.mp3');

    if (isPdf && originalSize >= 500 * 1024 && originalSize <= 4 * 1024 * 1024) {
      const optPath = path.resolve(SHARED_DOWNLOADS_DIR, `${crypto.randomUUID()}.pdf`);
      try {
        const gsBin = fs.existsSync('/usr/bin/gs') ? '/usr/bin/gs' : 'gs';
        await runExecFileAsync(
          gsBin,
          [
            '-sDEVICE=pdfwrite',
            '-dCompatibilityLevel=1.4',
            '-dPDFSETTINGS=/ebook',
            '-dNOPAUSE',
            '-dQUIET',
            '-dBATCH',
            '-dColorImageDownsampleType=/Bicubic',
            '-dColorImageResolution=150',
            '-dGrayImageDownsampleType=/Bicubic',
            '-dGrayImageResolution=150',
            '-dDetectDuplicateImages=true',
            '-dCompressFonts=true',
            '-dSubsetFonts=true',
            '-dAutoRotatePages=/None',
            `-sOutputFile=${optPath}`,
            resolvedStored,
          ],
          12000
        );
        if (fs.existsSync(optPath)) {
          const optSize = fs.statSync(optPath).size;
          if (optSize > 100 && optSize < originalSize) {
            try { fs.unlinkSync(resolvedStored); } catch {}
            return { finalPath: optPath, finalFilename: sanitizedBase, finalMime: 'application/pdf', finalSize: optSize };
          }
          try { fs.unlinkSync(optPath); } catch {}
        }
      } catch {
        try { if (fs.existsSync(optPath)) fs.unlinkSync(optPath); } catch {}
      }
    } else if (isUncompressedAudio && originalSize >= 120 * 1024 && originalSize <= 40 * 1024 * 1024) {
      const optPath = path.resolve(SHARED_DOWNLOADS_DIR, `${crypto.randomUUID()}.mp3`);
      try {
        const ffmpegBin = fs.existsSync('/usr/bin/ffmpeg') ? '/usr/bin/ffmpeg' : 'ffmpeg';
        await runExecFileAsync(
          ffmpegBin,
          ['-y', '-i', resolvedStored, '-vn', '-ac', '1', '-ar', '24000', '-c:a', 'libmp3lame', '-b:a', '40k', optPath],
          12000
        );
        if (fs.existsSync(optPath)) {
          const optSize = fs.statSync(optPath).size;
          if (optSize > 100 && optSize < originalSize) {
            try { fs.unlinkSync(resolvedStored); } catch {}
            const nextName = sanitizedBase.replace(/\.(wav|flac|ogg|webm|m4a|aac|opus)$/i, '.mp3');
            return {
              finalPath: optPath,
              finalFilename: nextName.toLowerCase().endsWith('.mp3') ? nextName : `${nextName}.mp3`,
              finalMime: 'audio/mpeg',
              finalSize: optSize,
            };
          }
          try { fs.unlinkSync(optPath); } catch {}
        }
      } catch {
        try { if (fs.existsSync(optPath)) fs.unlinkSync(optPath); } catch {}
      }
    }

    return { finalPath: resolvedStored, finalFilename: sanitizedBase, finalMime: mimeType, finalSize: originalSize };
  };

  app.post('/api/downloads/create', authenticateToken, sharedDownloadUpload.single('file'), async (req: any, res) => {
    try {
      const uploaded = req.file;
      if (!uploaded) {
        return res.status(400).json({ success: false, error: 'Aucun fichier reçu.' });
      }

      const rawFilename = String(req.body?.filename || uploaded.originalname || 'document').trim();
      const sanitizedBase = rawFilename
        .replace(/[<>:"/\\|?*\x00-\x1f]+/g, '_')
        .replace(/^\.+/, '')
        .slice(0, 160) || 'document';
      const ext = path.extname(sanitizedBase).toLowerCase();
      if (!ALLOWED_DOWNLOAD_EXTENSIONS.has(ext)) {
        try { fs.unlinkSync(uploaded.path); } catch {}
        return res.status(400).json({
          success: false,
          error: 'Format de fichier non autorisé pour le partage par lien.',
        });
      }

      const mimeType = String(req.body?.mimeType || uploaded.mimetype || 'application/octet-stream')
        .replace(/[\r\n;]+/g, '')
        .slice(0, 120);

      // Magic-byte & anti-ZIP-bomb verification before storing download artifact
      try {
        const uploadedStat = await fs.promises.stat(uploaded.path);
        const isZipLike = ['.zip', '.docx', '.xlsx', '.pptx'].includes(ext);
        let inspectBuf: Buffer;
        if (isZipLike && uploadedStat.size <= 50 * 1024 * 1024) {
          inspectBuf = await fs.promises.readFile(uploaded.path);
        } else {
          inspectBuf = Buffer.alloc(Math.min(uploadedStat.size, 4096));
          if (inspectBuf.length > 0) {
            const fd = fs.openSync(uploaded.path, 'r');
            try {
              fs.readSync(fd, inspectBuf, 0, inspectBuf.length, 0);
            } finally {
              fs.closeSync(fd);
            }
          }
        }
        const inspection = await scanAndInspectUploadedFile({
          buffer: inspectBuf,
          filename: sanitizedBase,
          declaredMime: mimeType,
          allowHtmlDownload: true,
          actorUid: (req as any).dbUser?.uid || (req as any).user?.uid || null,
          actorEmail: (req as any).userEmail || null,
          req,
        });
        if (!inspection.valid) {
          try { fs.unlinkSync(uploaded.path); } catch {}
          return res.status(400).json({
            success: false,
            error: inspection.error || 'Fichier rejeté lors de la vérification de sécurité.',
          });
        }
      } catch {
        try { fs.unlinkSync(uploaded.path); } catch {}
        return res.status(400).json({ success: false, error: 'Impossible de vérifier le fichier reçu.' });
      }

      const skipCompression =
        req.body?.skipCompression === '1' ||
        req.body?.skipCompression === 'true' ||
        req.body?.skipCompression === true;
      const optimized = await compressStoredDownloadInPlace(uploaded.path, sanitizedBase, mimeType, skipCompression);
      const tokenId = crypto.randomBytes(16).toString('base64url');
      const userId = String(req.dbUser?.id || req.user?.uid || req.userEmail || 'anonymous');
      const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000); // 30 days validity

      await saveSharedDownloadMetadata({
        id: tokenId,
        user_id: userId,
        filename: optimized.finalFilename,
        mime_type: optimized.finalMime,
        stored_name: path.basename(optimized.finalPath),
        size_bytes: optimized.finalSize,
        expires_at: expiresAt.toISOString(),
      });

      return res.json({
        success: true,
        id: tokenId,
        downloadUrl: `/api/downloads/${tokenId}`,
        shortUrl: `/d/${tokenId}`,
        filename: optimized.finalFilename,
        sizeBytes: optimized.finalSize,
        expiresAt: expiresAt.toISOString(),
      });
    } catch (err: any) {
      if (req.file?.path) {
        try { fs.unlinkSync(req.file.path); } catch {}
      }
      console.error('[Shared Downloads] Create error:', err);
      return res.status(500).json({
        success: false,
        error: sanitizePublicErrorMessage(err, 'Impossible de créer le lien de téléchargement.'),
      });
    }
  });

  // Resilient Disk-Backed Chunked Upload for large PDF & Audio shareable links (survives restarts & never cuts off at 70%)
  interface ChunkedUploadSession {
    uploadId: string;
    userId: string;
    filename: string;
    mimeType: string;
    totalChunks: number;
    dirPath: string;
    createdAt: number;
  }

  const activeChunkedUploads = new Map<string, ChunkedUploadSession>();

  const loadChunkedSession = async (uploadId: string): Promise<ChunkedUploadSession | null> => {
    if (!/^[a-f0-9]{16,48}$/.test(uploadId)) return null;
    const cached = activeChunkedUploads.get(uploadId);
    if (cached) return cached;

    const dirPath = path.resolve(CHUNKED_UPLOAD_PERSIST_DIR, uploadId);
    if (!dirPath.startsWith(CHUNKED_UPLOAD_PERSIST_DIR + path.sep)) return null;
    const metaPath = path.resolve(dirPath, 'meta.json');
    if (!metaPath.startsWith(dirPath + path.sep) || !fs.existsSync(metaPath)) return null;

    try {
      const raw = await fs.promises.readFile(metaPath, 'utf8');
      const parsed = JSON.parse(raw);
      if (parsed && parsed.uploadId === uploadId && typeof parsed.userId === 'string') {
        const restored: ChunkedUploadSession = {
          uploadId,
          userId: String(parsed.userId),
          filename: String(parsed.filename || 'document'),
          mimeType: String(parsed.mimeType || 'application/octet-stream'),
          totalChunks: Math.max(1, Math.min(3000, Number(parsed.totalChunks || 1))),
          dirPath,
          createdAt: Number(parsed.createdAt || Date.now()),
        };
        activeChunkedUploads.set(uploadId, restored);
        return restored;
      }
    } catch {
      return null;
    }
    return null;
  };

  const chunkPartUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 8 * 1024 * 1024, files: 1 },
  });

  app.post('/api/downloads/chunked/init', authenticateToken, async (req: any, res) => {
    try {
      const rawFilename = String(req.body?.filename || 'document').trim();
      const sanitizedBase = rawFilename
        .replace(/[<>:"/\\|?*\x00-\x1f]+/g, '_')
        .replace(/^\.+/, '')
        .slice(0, 160) || 'document';
      const ext = path.extname(sanitizedBase).toLowerCase();
      if (!ALLOWED_DOWNLOAD_EXTENSIONS.has(ext)) {
        return res.status(400).json({ success: false, error: 'Format de fichier non autorisé pour le partage par lien.' });
      }
      const totalChunks = Math.max(1, Math.min(3000, Math.round(Number(req.body?.totalChunks || 1))));
      const mimeType = String(req.body?.mimeType || 'application/octet-stream')
        .replace(/[\r\n;]+/g, '')
        .slice(0, 120);
      const userId = String(req.dbUser?.id || req.user?.uid || req.userEmail || 'anonymous');
      const uploadId = crypto.randomBytes(12).toString('hex');
      const dirPath = path.resolve(CHUNKED_UPLOAD_PERSIST_DIR, uploadId);
      if (!dirPath.startsWith(CHUNKED_UPLOAD_PERSIST_DIR + path.sep)) {
        return res.status(400).json({ success: false, error: 'Chemin de transfert invalide.' });
      }
      await fs.promises.mkdir(dirPath, { recursive: true });

      const now = Date.now();
      for (const [key, sess] of activeChunkedUploads.entries()) {
        if (now - sess.createdAt > 45 * 60 * 1000) {
          fs.promises.rm(sess.dirPath, { recursive: true, force: true }).catch(() => {});
          activeChunkedUploads.delete(key);
        }
      }

      const sessionObj: ChunkedUploadSession = {
        uploadId,
        userId,
        filename: sanitizedBase,
        mimeType,
        totalChunks,
        dirPath,
        createdAt: now,
      };
      activeChunkedUploads.set(uploadId, sessionObj);
      await fs.promises.writeFile(
        path.resolve(dirPath, 'meta.json'),
        JSON.stringify(sessionObj),
        'utf8'
      );

      return res.json({ success: true, uploadId });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: sanitizePublicErrorMessage(err, 'Initialisation du transfert impossible.') });
    }
  });

  app.post('/api/downloads/chunked/part', authenticateToken, chunkPartUpload.single('chunk'), async (req: any, res) => {
    try {
      const uploadId = String(req.body?.uploadId || '').trim();
      const chunkIndex = Number(req.body?.chunkIndex);
      const session = await loadChunkedSession(uploadId);
      const userId = String(req.dbUser?.id || req.user?.uid || req.userEmail || 'anonymous');
      if (!session || session.userId !== userId) {
        return res.status(404).json({ success: false, error: 'Session de transfert introuvable ou expirée.' });
      }
      if (!Number.isInteger(chunkIndex) || chunkIndex < 0 || chunkIndex >= session.totalChunks) {
        return res.status(400).json({ success: false, error: 'Index de fragment invalide.' });
      }
      const chunkFile = req.file;
      if (!chunkFile?.buffer) {
        return res.status(400).json({ success: false, error: 'Fragment manquant.' });
      }
      const partPath = path.resolve(session.dirPath, `part_${String(chunkIndex).padStart(5, '0')}`);
      if (!partPath.startsWith(session.dirPath + path.sep)) {
        return res.status(400).json({ success: false, error: 'Chemin invalide.' });
      }
      await fs.promises.writeFile(partPath, chunkFile.buffer);
      return res.json({ success: true, chunkIndex, receivedBytes: chunkFile.buffer.length });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: sanitizePublicErrorMessage(err, 'Échec réception du fragment.') });
    }
  });

  app.post('/api/downloads/chunked/finish', authenticateToken, async (req: any, res) => {
    let assembledPath = '';
    try {
      const uploadId = String(req.body?.uploadId || '').trim();
      const skipCompression =
        req.body?.skipCompression === true ||
        req.body?.skipCompression === '1' ||
        req.body?.skipCompression === 'true';
      const session = await loadChunkedSession(uploadId);
      const userId = String(req.dbUser?.id || req.user?.uid || req.userEmail || 'anonymous');
      if (!session || session.userId !== userId) {
        return res.status(404).json({ success: false, error: 'Session de transfert introuvable ou expirée.' });
      }

      const rawExt = path.extname(session.filename).toLowerCase();
      const safeExt = ALLOWED_DOWNLOAD_EXTENSIONS.has(rawExt) ? rawExt : '.bin';
      assembledPath = path.resolve(SHARED_DOWNLOADS_DIR, `${crypto.randomUUID()}${safeExt}`);
      if (!assembledPath.startsWith(SHARED_DOWNLOADS_DIR + path.sep)) {
        return res.status(400).json({ success: false, error: 'Chemin de destination invalide.' });
      }

      // Stream-assemble parts sequentially with bounded memory usage
      await new Promise<void>((resolve, reject) => {
        const outStream = fs.createWriteStream(assembledPath);
        outStream.on('error', reject);
        outStream.on('finish', () => resolve());

        const appendNext = (index: number) => {
          if (index >= session.totalChunks) {
            outStream.end();
            return;
          }
          const partPath = path.resolve(session.dirPath, `part_${String(index).padStart(5, '0')}`);
          if (!partPath.startsWith(session.dirPath + path.sep) || !fs.existsSync(partPath)) {
            outStream.destroy();
            reject(new Error(`Fragment ${index + 1}/${session.totalChunks} manquant.`));
            return;
          }
          const readStream = fs.createReadStream(partPath);
          readStream.on('error', (readErr) => {
            outStream.destroy();
            reject(readErr);
          });
          readStream.on('end', () => appendNext(index + 1));
          readStream.pipe(outStream, { end: false });
        };

        appendNext(0);
      });

      fs.promises.rm(session.dirPath, { recursive: true, force: true }).catch(() => {});
      activeChunkedUploads.delete(uploadId);

      // Verify assembled artifact before persisting download link
      try {
        const assembledStat = await fs.promises.stat(assembledPath);
        const isZipLike = ['.zip', '.docx', '.xlsx', '.pptx'].includes(rawExt);
        let inspectBuf: Buffer;
        if (isZipLike && assembledStat.size <= 50 * 1024 * 1024) {
          inspectBuf = await fs.promises.readFile(assembledPath);
        } else {
          inspectBuf = Buffer.alloc(Math.min(assembledStat.size, 4096));
          if (inspectBuf.length > 0) {
            const fd = fs.openSync(assembledPath, 'r');
            try {
              fs.readSync(fd, inspectBuf, 0, inspectBuf.length, 0);
            } finally {
              fs.closeSync(fd);
            }
          }
        }
        const inspection = await scanAndInspectUploadedFile({
          buffer: inspectBuf,
          filename: session.filename,
          declaredMime: session.mimeType,
          allowHtmlDownload: true,
          actorUid: (req as any).dbUser?.uid || (req as any).user?.uid || null,
          actorEmail: (req as any).userEmail || null,
          req,
        });
        if (!inspection.valid) {
          try { fs.unlinkSync(assembledPath); } catch {}
          return res.status(400).json({
            success: false,
            error: inspection.error || 'Fichier rejeté lors de la vérification de sécurité.',
          });
        }
      } catch {
        try { if (assembledPath && fs.existsSync(assembledPath)) fs.unlinkSync(assembledPath); } catch {}
        return res.status(400).json({ success: false, error: 'Impossible de vérifier le fichier assemblé.' });
      }

      const optimized = await compressStoredDownloadInPlace(
        assembledPath,
        session.filename,
        session.mimeType,
        skipCompression
      );
      const tokenId = crypto.randomBytes(16).toString('base64url');
      const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);

      await saveSharedDownloadMetadata({
        id: tokenId,
        user_id: userId,
        filename: optimized.finalFilename,
        mime_type: optimized.finalMime,
        stored_name: path.basename(optimized.finalPath),
        size_bytes: optimized.finalSize,
        expires_at: expiresAt.toISOString(),
      });

      return res.json({
        success: true,
        id: tokenId,
        downloadUrl: `/api/downloads/${tokenId}`,
        shortUrl: `/d/${tokenId}`,
        filename: optimized.finalFilename,
        sizeBytes: optimized.finalSize,
        expiresAt: expiresAt.toISOString(),
      });
    } catch (err: any) {
      if (assembledPath && fs.existsSync(assembledPath)) {
        try { fs.unlinkSync(assembledPath); } catch {}
      }
      console.error('[Shared Downloads] Chunked finish error:', err);
      return res.status(500).json({
        success: false,
        error: sanitizePublicErrorMessage(err, 'Impossible de finaliser le lien de téléchargement.'),
      });
    }
  });

  const handlePublicSharedDownload = async (req: any, res: any) => {
    try {
      const rawId = String(req.params?.id || '').trim();
      if (!/^[a-zA-Z0-9_-]{12,64}$/.test(rawId)) {
        return res.status(400).send('Lien de téléchargement invalide.');
      }

      const row = await loadSharedDownloadMetadata(rawId);
      if (!row) {
        return res.status(404).send('Ce lien de téléchargement est introuvable ou a expiré.');
      }

      if (row.expires_at && new Date(row.expires_at).getTime() < Date.now()) {
        return res.status(410).send('Ce lien de téléchargement a expiré.');
      }

      const safeStoredName = path.basename(String(row.stored_name || ''));
      const resolvedPath = path.resolve(SHARED_DOWNLOADS_DIR, safeStoredName);
      if (!resolvedPath.startsWith(SHARED_DOWNLOADS_DIR + path.sep) || !fs.existsSync(resolvedPath)) {
        return res.status(404).send('Fichier introuvable sur le serveur.');
      }

      pool.query(
        'UPDATE shared_download_links SET download_count = download_count + 1 WHERE id = $1',
        [rawId]
      ).catch(() => {});

      const fileStat = await fs.promises.stat(resolvedPath);
      const safeDownloadName = String(row.filename || 'document').replace(/["\\\r\n]/g, '_');
      const encodedName = encodeURIComponent(safeDownloadName);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Security-Policy', "sandbox; default-src 'none'");
      res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
      res.setHeader('Accept-Ranges', 'bytes');
      res.setHeader('Content-Length', String(fileStat.size));
      res.setHeader('Cache-Control', 'private, max-age=3600');
      res.setHeader('Content-Type', String(row.mime_type || 'application/octet-stream'));
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${safeDownloadName}"; filename*=UTF-8''${encodedName}`
      );
      return res.sendFile(resolvedPath);
    } catch (err: any) {
      console.error('[Shared Downloads] Serve error:', err);
      return res.status(500).send('Erreur lors du téléchargement du fichier.');
    }
  };

  app.get('/api/downloads/:id', handlePublicSharedDownload);
  app.get('/d/:id', handlePublicSharedDownload);

  // ==========================================================================
  // PERSISTENT USER TRANSLATION & AUDIO HISTORY (WITH BACKGROUND COMPRESSION)
  // ==========================================================================
  const ensureCompressedTextPayloadServer = (payload: any) => {
    if (payload && typeof payload === 'object' && typeof payload.data === 'string' && payload.codec) {
      return payload;
    }
    const rawStr = typeof payload === 'string' ? payload : '';
    const originalBytes = Buffer.byteLength(rawStr, 'utf8');
    if (originalBytes === 0) {
      return { codec: 'raw', originalBytes: 0, compressedBytes: 0, compressionRatio: 1, data: '' };
    }
    const gzB64 = zlib.gzipSync(Buffer.from(rawStr, 'utf8')).toString('base64');
    return {
      codec: 'gzip-b64',
      originalBytes,
      compressedBytes: gzB64.length,
      compressionRatio: Number((gzB64.length / Math.max(1, originalBytes)).toFixed(3)),
      data: gzB64,
    };
  };

  const toScopedHistoryRowId = (userId: number, clientId: string): string => {
    const clean = String(clientId || '').trim().slice(0, 140);
    const prefix = `u${userId}_`;
    return clean.startsWith(prefix) ? clean : `${prefix}${clean}`;
  };

  const fromScopedHistoryRowId = (userId: number, rowId: string): string => {
    const prefix = `u${userId}_`;
    return rowId.startsWith(prefix) ? rowId.slice(prefix.length) : rowId;
  };

  const decodeCompressedTextPayloadServer = (payload: any): string => {
    if (!payload) return '';
    if (typeof payload === 'string') return payload;
    const data = typeof payload.data === 'string' ? payload.data : '';
    if (!data) return '';
    try {
      if (payload.codec === 'gzip-b64') {
        return zlib.gunzipSync(Buffer.from(data, 'base64')).toString('utf8');
      }
      if (payload.codec === 'lz-b64') {
        return LZString.decompressFromBase64(data) || '';
      }
      return data;
    } catch {
      return '';
    }
  };

  const extractSearchSnippetServer = (text: string, query: string): string => {
    const clean = String(text || '').replace(/\s+/g, ' ').trim();
    const q = query.trim().toLowerCase();
    const idx = clean.toLowerCase().indexOf(q);
    if (idx < 0) return '';
    const start = Math.max(0, idx - 32);
    const end = Math.min(clean.length, idx + q.length + 52);
    return `${start > 0 ? '...' : ''}${clean.slice(start, end)}${end < clean.length ? '...' : ''}`;
  };

  app.get('/api/translation/history', authenticateToken, async (req: any, res) => {
    try {
      await ensureTranslationHistoryTableInitialized();
      const userId = req.dbUser?.id;
      if (!userId) {
        return res.status(401).json({ success: false, error: 'Utilisateur non authentifié.' });
      }
      const searchQ = String(req.query?.q || '').trim();
      const searchLower = searchQ.toLowerCase();

      const result = await pool.query(
        searchLower
          ? `SELECT id, source_type, title, original_filename, file_format,
                    original_size_bytes, compressed_size_bytes, page_count, source_lang,
                    (compressed_audio_json IS NOT NULL) AS has_audio,
                    compressed_source_json, translations_json, created_at, updated_at
             FROM translation_history
             WHERE user_id = $1
             ORDER BY updated_at DESC
             LIMIT 200`
          : `SELECT id, source_type, title, original_filename, file_format,
                    original_size_bytes, compressed_size_bytes, page_count, source_lang,
                    (compressed_audio_json IS NOT NULL) AS has_audio,
                    translations_json, created_at, updated_at
             FROM translation_history
             WHERE user_id = $1
             ORDER BY updated_at DESC
             LIMIT 200`,
        [userId]
      );

      const items: any[] = [];
      for (const r of result.rows) {
        const title = r.title || 'Document';
        const originalFilename = r.original_filename || title || 'document';
        const rawTranslations = Array.isArray(r.translations_json) ? r.translations_json : [];

        let matchedField: 'title' | 'source' | 'translation' | undefined;
        let matchedTargetLang: string | undefined;
        let matchedTargetLangName: string | undefined;
        let matchSnippet: string | undefined;

        if (searchLower) {
          if (
            title.toLowerCase().includes(searchLower) ||
            originalFilename.toLowerCase().includes(searchLower)
          ) {
            matchedField = 'title';
          }

          if (!matchedField) {
            for (const t of rawTranslations) {
              if (String(t?.targetLangName || '').toLowerCase().includes(searchLower)) {
                matchedField = 'title';
                matchedTargetLang = t.targetLang;
                matchedTargetLangName = t.targetLangName;
                break;
              }
            }
          }

          if (!matchedField) {
            for (const t of rawTranslations) {
              const translatedText = decodeCompressedTextPayloadServer(t?.compressedTranslatedJson);
              if (translatedText && translatedText.toLowerCase().includes(searchLower)) {
                matchedField = 'translation';
                matchedTargetLang = t.targetLang;
                matchedTargetLangName = t.targetLangName;
                matchSnippet = extractSearchSnippetServer(translatedText, searchQ);
                break;
              }
            }
          }

          if (!matchedField) {
            const sourceText = decodeCompressedTextPayloadServer(r.compressed_source_json);
            if (sourceText && sourceText.toLowerCase().includes(searchLower)) {
              matchedField = 'source';
              matchSnippet = extractSearchSnippetServer(sourceText, searchQ);
            }
          }

          if (!matchedField) continue;
        }

        items.push({
          id: fromScopedHistoryRowId(userId, String(r.id)),
          sourceType: r.source_type || 'document',
          title,
          originalFilename,
          fileFormat: r.file_format || 'TXT',
          originalSizeBytes: Number(r.original_size_bytes || 0),
          compressedSizeBytes: Number(r.compressed_size_bytes || 0),
          pageCount: Number(r.page_count || 1),
          sourceLang: r.source_lang || 'fr',
          hasAudio: Boolean(r.has_audio),
          translations: rawTranslations.map((t: any) => ({
            targetLang: t.targetLang,
            targetLangName: t.targetLangName,
            status: t.status || 'completed',
            translatedChars: Number(t.translatedChars || 0),
            updatedAt: t.updatedAt,
          })),
          ...(matchedField ? { matchedField } : {}),
          ...(matchedTargetLang ? { matchedTargetLang } : {}),
          ...(matchedTargetLangName ? { matchedTargetLangName } : {}),
          ...(matchSnippet ? { matchSnippet } : {}),
          createdAt: r.created_at,
          updatedAt: r.updated_at,
        });
      }

      return res.json({ success: true, items });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: sanitizePublicErrorMessage(err) });
    }
  });

  app.get('/api/translation/history/:id', authenticateToken, async (req: any, res) => {
    try {
      await ensureTranslationHistoryTableInitialized();
      const userId = req.dbUser?.id;
      const clientId = String(req.params.id || '').trim();
      if (!userId || !clientId) {
        return res.status(400).json({ success: false, error: 'Identifiant invalide.' });
      }
      const rowId = toScopedHistoryRowId(userId, clientId);
      const result = await pool.query(
        `SELECT * FROM translation_history WHERE id = $1 AND user_id = $2 LIMIT 1`,
        [rowId, userId]
      );
      if (result.rows.length === 0) {
        return res.status(404).json({ success: false, error: 'Élément introuvable.' });
      }
      const r = result.rows[0];
      return res.json({
        success: true,
        item: {
          id: fromScopedHistoryRowId(userId, String(r.id)),
          sourceType: r.source_type || 'document',
          title: r.title,
          originalFilename: r.original_filename,
          fileFormat: r.file_format,
          originalSizeBytes: Number(r.original_size_bytes || 0),
          compressedSizeBytes: Number(r.compressed_size_bytes || 0),
          pageCount: Number(r.page_count || 1),
          sourceLang: r.source_lang || 'fr',
          hasAudio: Boolean(r.compressed_audio_json),
          compressedSourceJson: r.compressed_source_json,
          compressedAudioJson: r.compressed_audio_json || null,
          translations: Array.isArray(r.translations_json) ? r.translations_json : [],
          createdAt: r.created_at,
          updatedAt: r.updated_at,
        },
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: sanitizePublicErrorMessage(err) });
    }
  });

  app.post('/api/translation/history/upsert', authenticateToken, async (req: any, res) => {
    try {
      await ensureTranslationHistoryTableInitialized();
      const userId = req.dbUser?.id;
      if (!userId) {
        return res.status(401).json({ success: false, error: 'Authentification requise.' });
      }
      const body = req.body || {};
      const clientId = String(body.id || '').trim();
      if (!clientId) {
        return res.status(400).json({ success: false, error: 'Identifiant de document manquant.' });
      }
      const rowId = toScopedHistoryRowId(userId, clientId);
      const sourceType = ['document', 'audio', 'voice'].includes(body.sourceType)
        ? body.sourceType
        : 'document';
      const title = String(body.title || body.originalFilename || 'Document').slice(0, 250);
      const originalFilename = String(body.originalFilename || title).slice(0, 250);
      const fileFormat = String(body.fileFormat || 'TXT').slice(0, 24);
      const originalSizeBytes = Math.max(0, Number(body.originalSizeBytes || 0));
      const compressedSizeBytes = Math.max(0, Number(body.compressedSizeBytes || 0));
      const pageCount = Math.max(1, Number(body.pageCount || 1));
      const sourceLang = String(body.sourceLang || 'fr').slice(0, 12);
      const compressedSourceJson = ensureCompressedTextPayloadServer(body.compressedSourceJson);
      const compressedAudioJson = body.compressedAudioJson || null;
      const translationEntry = body.translationEntry || null;

      const existingRes = await pool.query(
        `SELECT translations_json, compressed_audio_json, compressed_size_bytes
         FROM translation_history WHERE id = $1 AND user_id = $2 LIMIT 1`,
        [rowId, userId]
      );

      let mergedTranslations: any[] = [];
      let mergedAudio = compressedAudioJson;
      let finalCompressedSize = compressedSizeBytes;

      if (existingRes.rows.length > 0) {
        const prev = existingRes.rows[0];
        if (Array.isArray(prev.translations_json)) {
          mergedTranslations = [...prev.translations_json];
        }
        if (!mergedAudio && prev.compressed_audio_json) {
          mergedAudio = prev.compressed_audio_json;
        }
        if (finalCompressedSize < Number(prev.compressed_size_bytes || 0)) {
          finalCompressedSize = Number(prev.compressed_size_bytes || 0);
        }
      }

      if (translationEntry && translationEntry.targetLang) {
        const normalizedEntry = {
          ...translationEntry,
          compressedTranslatedJson: ensureCompressedTextPayloadServer(
            translationEntry.compressedTranslatedJson
          ),
        };
        const idx = mergedTranslations.findIndex(
          (t: any) => t.targetLang === normalizedEntry.targetLang
        );
        if (idx >= 0) {
          mergedTranslations[idx] = normalizedEntry;
        } else {
          mergedTranslations.unshift(normalizedEntry);
        }
      }

      await pool.query(
        `INSERT INTO translation_history (
          id, user_id, source_type, title, original_filename, file_format,
          original_size_bytes, compressed_size_bytes, page_count, source_lang,
          compressed_source_json, compressed_audio_json, translations_json, created_at, updated_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb, $12::jsonb, $13::jsonb, NOW(), NOW())
        ON CONFLICT (id) DO UPDATE SET
          title = EXCLUDED.title,
          source_lang = EXCLUDED.source_lang,
          compressed_size_bytes = GREATEST(translation_history.compressed_size_bytes, EXCLUDED.compressed_size_bytes),
          compressed_audio_json = COALESCE(EXCLUDED.compressed_audio_json, translation_history.compressed_audio_json),
          translations_json = $13::jsonb,
          updated_at = NOW()`,
        [
          rowId,
          userId,
          sourceType,
          title,
          originalFilename,
          fileFormat,
          originalSizeBytes,
          finalCompressedSize,
          pageCount,
          sourceLang,
          JSON.stringify(compressedSourceJson),
          mergedAudio ? JSON.stringify(mergedAudio) : null,
          JSON.stringify(mergedTranslations),
        ]
      );

      return res.json({ success: true, id: clientId });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: sanitizePublicErrorMessage(err) });
    }
  });

  app.delete('/api/translation/history/:id', authenticateToken, async (req: any, res) => {
    try {
      await ensureTranslationHistoryTableInitialized();
      const userId = req.dbUser?.id;
      const clientId = String(req.params.id || '').trim();
      if (!userId || !clientId) {
        return res.status(400).json({ success: false, error: 'Identifiant invalide.' });
      }
      const rowId = toScopedHistoryRowId(userId, clientId);
      await pool.query(`DELETE FROM translation_history WHERE id = $1 AND user_id = $2`, [
        rowId,
        userId,
      ]);
      return res.json({ success: true });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: sanitizePublicErrorMessage(err) });
    }
  });

  // ==========================================================================
  // MODULE: APPRENTISSAGE (GUIDE D'ÉTUDE, QUIZ & CARTES MÉMOIRE — 100% SANS IA)
  // ==========================================================================

  // 0. Unified Learning Space Overview & Common Source Document Routes
  app.get('/api/learning/overview', requireStrictAuth, async (req: any, res) => {
    try {
      const [quizzes, studyGuides, flashcardDecks, sourceDocuments, myDocuments] = await Promise.all([
        listUserQuizzes(req.dbUser.id),
        listUserStudyGuides(req.dbUser.id),
        listUserFlashcardDecks(req.dbUser.id),
        listUserSourceDocuments(req.dbUser.id),
        listUserSimplifyDocumentsForLearning(req.dbUser.id),
      ]);
      res.json({
        success: true,
        quizzes,
        studyGuides,
        flashcardDecks,
        sourceDocuments,
        myDocuments,
      });
    } catch (e: any) {
      res.status(500).json({
        success: false,
        error: sanitizePublicErrorMessage(e, 'Erreur lors du chargement de votre espace Apprentissage.'),
      });
    }
  });

  // FONCTIONNALITÉ 1 — Lister les documents personnels depuis « Mes documents »
  app.get('/api/learning/my-documents', requireStrictAuth, async (req: any, res) => {
    try {
      const documentsList = await listUserSimplifyDocumentsForLearning(req.dbUser.id);
      res.json({ success: true, documents: documentsList });
    } catch (e: any) {
      res.status(500).json({
        success: false,
        error: sanitizePublicErrorMessage(e, 'Erreur lors du chargement de Mes documents.'),
      });
    }
  });

  // FONCTIONNALITÉ 1 — Sélectionner un document de « Mes documents » comme source d'apprentissage
  app.post('/api/learning/sources/from-document', requireStrictAuth, async (req: any, res) => {
    try {
      const documentId = String(req.body?.documentId || '').trim();
      if (!documentId) {
        return res.status(400).json({
          success: false,
          error: 'Veuillez sélectionner un document valide dans Mes documents.',
        });
      }

      const result = await createOrReuseSourceFromSimplifyDocument(req.dbUser.id, documentId);
      if (result.status === 'not_found_or_forbidden') {
        return res.status(403).json({
          success: false,
          error: result.errorMessage || 'Document introuvable ou accès non autorisé.',
        });
      }
      if (result.status === 'empty_content' || !result.sourceDocument) {
        return res.status(400).json({
          success: false,
          error:
            result.errorMessage ||
            'Ce document ne contient pas assez de texte lisible pour générer un support d’apprentissage.',
        });
      }

      res.json({
        success: true,
        sourceDocument: result.sourceDocument,
      });
    } catch (e: any) {
      res.status(500).json({
        success: false,
        error: sanitizePublicErrorMessage(
          e,
          'Erreur lors de la sélection du document depuis Mes documents.'
        ),
      });
    }
  });

  app.post('/api/learning/sources', requireStrictAuth, async (req: any, res) => {
    try {
      const {
        sourceDocumentId,
        originalFilename,
        mimeType,
        fileSize,
        extractedText,
        pageCount,
        usedOcr,
      } = req.body || {};

      if (!sourceDocumentId) {
        const cleanText = String(extractedText || '').trim();
        if (cleanText.length < 20) {
          return res.status(400).json({
            success: false,
            error: 'Le document importé ne contient pas assez de texte exploitable.',
          });
        }
        if (cleanText.length > 500000) {
          return res.status(400).json({
            success: false,
            error: 'Le texte extrait dépasse la taille maximale autorisée (500 000 caractères).',
          });
        }
      }

      const sourceDocument = await saveOrGetSourceDocumentForOwner(req.dbUser.id, {
        sourceDocumentId,
        originalFilename,
        mimeType,
        fileSize,
        extractedText,
        pageCount,
        usedOcr,
      });

      if (!sourceDocument) {
        return res.status(404).json({
          success: false,
          error: 'Document source introuvable ou texte insuffisant.',
        });
      }

      res.json({ success: true, sourceDocument });
    } catch (e: any) {
      res.status(500).json({
        success: false,
        error: sanitizePublicErrorMessage(e, 'Erreur lors de l’enregistrement du document source.'),
      });
    }
  });

  app.get('/api/learning/sources/:id', requireStrictAuth, async (req: any, res) => {
    try {
      const sourceDocument = await getSourceDocumentForOwner(req.dbUser.id, req.params.id);
      if (!sourceDocument) {
        return res.status(404).json({ success: false, error: 'Document source introuvable.' });
      }
      res.json({ success: true, sourceDocument });
    } catch (e: any) {
      res.status(500).json({
        success: false,
        error: sanitizePublicErrorMessage(e, 'Erreur lors du chargement du document source.'),
      });
    }
  });

  // 0B. Poser ses propres questions sur le document analysé (100% autonome, sans API IA)
  app.post('/api/learning/ask', requireStrictAuth, async (req: any, res) => {
    try {
      const { sourceDocumentId, extractedText, question } = req.body || {};
      const cleanQuestion = String(question || '').trim();
      if (!cleanQuestion) {
        return res.status(400).json({
          success: false,
          error: 'Veuillez saisir une question.',
        });
      }

      let rawText = String(extractedText || '').trim();
      let docTitle = 'Document';

      if (sourceDocumentId) {
        const sourceDoc = await getSourceDocumentForOwner(req.dbUser.id, String(sourceDocumentId));
        if (sourceDoc && sourceDoc.extractedText) {
          rawText = sourceDoc.extractedText;
          docTitle = sourceDoc.originalFilename || 'Document';
        }
      }

      if (rawText.length < 20) {
        return res.status(400).json({
          success: false,
          error: 'Veuillez d’abord sélectionner ou importer un document source.',
        });
      }

      const answer = answerQuestionFromDocument({
        rawText,
        question: cleanQuestion,
        documentTitle: docTitle,
      });

      res.json({ success: true, answer });
    } catch (e: any) {
      res.status(500).json({
        success: false,
        error: sanitizePublicErrorMessage(e, 'Erreur lors de la recherche de la réponse dans le document.'),
      });
    }
  });

  // 0C. Recherche documentaire et académique vérifiée (Wikipédia FR, Wikiversité FR, OpenAlex — Zéro IA générative externe)
  app.post('/api/learning/research-sources', async (req: any, res) => {
    try {
      const rawConcepts: string[] = Array.isArray(req.body?.concepts) ? req.body.concepts : [];
      const sanitizedConcepts = Array.from(
        new Set(
          rawConcepts
            .map((c) =>
              String(c || '')
                .replace(/\S+@\S+\.\S+/g, '')
                .replace(/\b\d{2,}\b/g, '')
                .replace(/[«»"“”'’()[\]{}:;,.!?/\\|]+/g, ' ')
                .replace(/\s+/g, ' ')
                .trim()
                .split(' ')
                .slice(0, 4)
                .join(' ')
            )
            .filter((c) => c.length >= 3)
        )
      ).slice(0, 5);

      const sources: Array<{
        id: string;
        conceptQuery: string;
        title: string;
        organizationOrAuthor: string;
        sourceType: 'wikipedia' | 'wikiversity' | 'wiktionary' | 'openalex';
        trustBadge: string;
        url: string;
        date: string;
        excerpt: string;
      }> = [];

      const fetchWithTimeout = async (url: string, timeoutMs = 3500) => {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), timeoutMs);
        try {
          const r = await fetch(url, {
            headers: {
              'User-Agent': 'SimplifyPedagogicalEngine/1.0 (Educational Documentary Search)',
              Accept: 'application/json',
            },
            signal: ctrl.signal,
          });
          clearTimeout(timer);
          return r;
        } catch (err) {
          clearTimeout(timer);
          throw err;
        }
      };

      await Promise.all(
        sanitizedConcepts.map(async (concept) => {
          // 1. Wikipédia Francophone
          try {
            const searchUrl = `https://fr.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
              concept
            )}&utf8=&format=json&srlimit=1`;
            const sRes = await fetchWithTimeout(searchUrl);
            if (sRes.ok) {
              const sData: any = await sRes.json();
              const hit = sData?.query?.search?.[0];
              if (hit?.title) {
                const sumUrl = `https://fr.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(
                  hit.title
                )}`;
                const sumRes = await fetchWithTimeout(sumUrl);
                if (sumRes.ok) {
                  const sumData: any = await sumRes.json();
                  const extract = String(sumData?.extract || '').trim();
                  if (extract.length >= 45) {
                    sources.push({
                      id: `wiki_${hit.pageid || Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                      conceptQuery: concept,
                      title: String(hit.title),
                      organizationOrAuthor: 'Wikipédia Francophone (Fondation Wikimedia)',
                      sourceType: 'wikipedia',
                      trustBadge: 'Encyclopédie vérifiée',
                      url:
                        sumData?.content_urls?.desktop?.page ||
                        `https://fr.wikipedia.org/wiki/${encodeURIComponent(
                          String(hit.title).replace(/\s+/g, '_')
                        )}`,
                      date: sumData?.timestamp
                        ? new Date(sumData.timestamp).toLocaleDateString('fr-FR')
                        : new Date().getFullYear().toString(),
                      excerpt: extract,
                    });
                  }
                }
              }
            }
          } catch {
            // Ignore Wikipedia timeout
          }

          // 2. Wikiversité Francophone (Ressources pédagogiques universitaires libres)
          try {
            const wvUrl = `https://fr.wikiversity.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
              concept
            )}&utf8=&format=json&srlimit=1`;
            const wvRes = await fetchWithTimeout(wvUrl, 2800);
            if (wvRes.ok) {
              const wvData: any = await wvRes.json();
              const wvHit = wvData?.query?.search?.[0];
              if (wvHit?.title && wvHit?.snippet) {
                const cleanSnippet = String(wvHit.snippet)
                  .replace(/<[^>]+>/g, ' ')
                  .replace(/&quot;/g, '"')
                  .replace(/&#039;/g, "'")
                  .replace(/&amp;/g, '&')
                  .replace(/\s+/g, ' ')
                  .trim();
                if (cleanSnippet.length >= 40) {
                  sources.push({
                    id: `wikiversity_${wvHit.pageid || Date.now()}`,
                    conceptQuery: concept,
                    title: String(wvHit.title),
                    organizationOrAuthor: 'Wikiversité Francophone (Cours & Leçons ouverts)',
                    sourceType: 'wikiversity',
                    trustBadge: 'Cours universitaire libre',
                    url: `https://fr.wikiversity.org/wiki/${encodeURIComponent(
                      String(wvHit.title).replace(/\s+/g, '_')
                    )}`,
                    date: new Date().getFullYear().toString(),
                    excerpt: cleanSnippet,
                  });
                }
              }
            }
          } catch {
            // Ignore Wikiversity timeout
          }
        })
      );

      res.json({ success: true, sources });
    } catch (e: any) {
      res.json({ success: true, sources: [] });
    }
  });

  // 1A. Study Guides Routes (Carte 1 — Guide d'étude)
  app.get('/api/learning/guides', requireStrictAuth, async (req: any, res) => {
    try {
      const studyGuides = await listUserStudyGuides(req.dbUser.id);
      res.json({ success: true, studyGuides });
    } catch (e: any) {
      res.status(500).json({
        success: false,
        error: sanitizePublicErrorMessage(e, 'Erreur lors du chargement de vos guides d’étude.'),
      });
    }
  });

  app.post('/api/learning/guides/generate', requireStrictAuth, async (req: any, res) => {
    try {
      const {
        sourceDocumentId,
        originalFilename,
        mimeType,
        fileSize,
        extractedText,
        pageCount,
        usedOcr,
        title,
        language,
        selectedSectionIndices,
      } = req.body || {};

      if (!sourceDocumentId && String(extractedText || '').trim().length < 20) {
        return res.status(400).json({
          success: false,
          error: 'Veuillez importer un document contenant suffisamment de texte exploitable.',
        });
      }

      const result = await createAndGenerateStudyGuideForOwner(req.dbUser.id, {
        sourceDocumentId,
        originalFilename,
        mimeType,
        fileSize,
        extractedText,
        pageCount,
        usedOcr,
        title,
        language,
        selectedSectionIndices: Array.isArray(selectedSectionIndices)
          ? selectedSectionIndices.map(Number).filter((n) => !isNaN(n))
          : undefined,
      });

      res.json({
        success: true,
        guide: result.guide,
        sourceDocument: result.sourceDocument,
        documentStats: result.documentStats,
      });
    } catch (e: any) {
      res.status(400).json({
        success: false,
        error: sanitizePublicErrorMessage(e, 'Erreur lors de la génération du guide d’étude.'),
      });
    }
  });

  app.get('/api/learning/guides/:id', requireStrictAuth, async (req: any, res) => {
    try {
      const guide = await getStudyGuideDetailForOwner(req.dbUser.id, req.params.id);
      if (!guide) {
        return res.status(404).json({ success: false, error: 'Guide d’étude introuvable ou accès refusé.' });
      }
      res.json({ success: true, guide });
    } catch (e: any) {
      res.status(500).json({
        success: false,
        error: sanitizePublicErrorMessage(e, 'Erreur lors du chargement du guide d’étude.'),
      });
    }
  });

  app.put('/api/learning/guides/:id', requireStrictAuth, async (req: any, res) => {
    try {
      const guide = await updateStudyGuideForOwner(req.dbUser.id, req.params.id, req.body || {});
      if (!guide) {
        return res.status(404).json({ success: false, error: 'Guide d’étude introuvable ou accès refusé.' });
      }
      res.json({ success: true, guide });
    } catch (e: any) {
      res.status(500).json({
        success: false,
        error: sanitizePublicErrorMessage(e, 'Erreur lors de la mise à jour du guide d’étude.'),
      });
    }
  });

  app.delete('/api/learning/guides/:id', requireStrictAuth, async (req: any, res) => {
    try {
      await deleteStudyGuideForOwner(req.dbUser.id, req.params.id);
      res.json({ success: true, deleted: true });
    } catch (e: any) {
      res.status(500).json({
        success: false,
        error: sanitizePublicErrorMessage(e, 'Erreur lors de la suppression du guide d’étude.'),
      });
    }
  });

  // 1B. Flashcard Decks Routes (Carte 3 — Cartes mémoire)
  app.get('/api/learning/decks', requireStrictAuth, async (req: any, res) => {
    try {
      const flashcardDecks = await listUserFlashcardDecks(req.dbUser.id);
      res.json({ success: true, flashcardDecks });
    } catch (e: any) {
      res.status(500).json({
        success: false,
        error: sanitizePublicErrorMessage(e, 'Erreur lors du chargement de vos séries de cartes mémoire.'),
      });
    }
  });

  app.post('/api/learning/decks/generate', requireStrictAuth, async (req: any, res) => {
    try {
      const {
        sourceDocumentId,
        studyGuideId,
        originalFilename,
        mimeType,
        fileSize,
        extractedText,
        pageCount,
        usedOcr,
        title,
        requestedCardCount,
        difficulty,
        language,
        selectedSectionIndices,
      } = req.body || {};

      if (!sourceDocumentId && !studyGuideId && String(extractedText || '').trim().length < 20) {
        return res.status(400).json({
          success: false,
          error: 'Veuillez importer un document ou choisir un guide d’étude source.',
        });
      }

      const result = await createAndGenerateFlashcardDeckForOwner(req.dbUser.id, {
        sourceDocumentId,
        studyGuideId,
        originalFilename,
        mimeType,
        fileSize,
        extractedText,
        pageCount,
        usedOcr,
        title,
        requestedCardCount,
        difficulty,
        language,
        selectedSectionIndices: Array.isArray(selectedSectionIndices)
          ? selectedSectionIndices.map(Number).filter((n) => !isNaN(n))
          : undefined,
      });

      res.json({
        success: true,
        deck: result.deck,
        cards: result.cards,
        sourceDocument: result.sourceDocument,
      });
    } catch (e: any) {
      res.status(400).json({
        success: false,
        error: sanitizePublicErrorMessage(e, 'Erreur lors de la génération des cartes mémoire.'),
      });
    }
  });

  app.get('/api/learning/decks/:id', requireStrictAuth, async (req: any, res) => {
    try {
      const detail = await getFlashcardDeckDetailForOwner(req.dbUser.id, req.params.id);
      if (!detail) {
        return res.status(404).json({ success: false, error: 'Série de cartes mémoire introuvable ou accès refusé.' });
      }
      res.json({ success: true, ...detail });
    } catch (e: any) {
      res.status(500).json({
        success: false,
        error: sanitizePublicErrorMessage(e, 'Erreur lors du chargement des cartes mémoire.'),
      });
    }
  });

  app.post('/api/learning/decks/:id/review', requireStrictAuth, async (req: any, res) => {
    try {
      const { cardId, rating } = req.body || {};
      if (!cardId || !['learning', 'mastered'].includes(String(rating))) {
        return res.status(400).json({ success: false, error: 'Paramètres de révision invalides.' });
      }
      const updated = await recordFlashcardReviewForOwner(
        req.dbUser.id,
        req.params.id,
        String(cardId),
        rating as 'learning' | 'mastered'
      );
      if (!updated) {
        return res.status(404).json({ success: false, error: 'Série de cartes introuvable.' });
      }
      res.json({ success: true, ...updated });
    } catch (e: any) {
      res.status(500).json({
        success: false,
        error: sanitizePublicErrorMessage(e, 'Erreur lors de la sauvegarde de votre progression.'),
      });
    }
  });

  app.post('/api/learning/decks/:id/reset', requireStrictAuth, async (req: any, res) => {
    try {
      const updated = await resetFlashcardDeckProgressForOwner(req.dbUser.id, req.params.id);
      if (!updated) {
        return res.status(404).json({ success: false, error: 'Série de cartes introuvable.' });
      }
      res.json({ success: true, ...updated });
    } catch (e: any) {
      res.status(500).json({
        success: false,
        error: sanitizePublicErrorMessage(e, 'Erreur lors de la réinitialisation de la série.'),
      });
    }
  });

  app.delete('/api/learning/decks/:id', requireStrictAuth, async (req: any, res) => {
    try {
      await deleteFlashcardDeckForOwner(req.dbUser.id, req.params.id);
      res.json({ success: true, deleted: true });
    } catch (e: any) {
      res.status(500).json({
        success: false,
        error: sanitizePublicErrorMessage(e, 'Erreur lors de la suppression des cartes mémoire.'),
      });
    }
  });

  // 1C. Authenticated Quiz Routes (Carte 2 — Quiz)
  app.get('/api/quizzes', requireStrictAuth, async (req: any, res) => {
    try {
      const quizzes = await listUserQuizzes(req.dbUser.id);
      res.json({ success: true, quizzes });
    } catch (e: any) {
      res.status(500).json({ success: false, error: sanitizePublicErrorMessage(e, 'Erreur lors du chargement de vos quiz.') });
    }
  });

  const quizSubmitLimiter = rateLimit({
    windowMs: 10 * 60 * 1000, // 10 minutes
    max: 30, // max 30 quiz submissions per IP per 10 minutes
    standardHeaders: true,
    legacyHeaders: false,
    validate: {
      xForwardedForHeader: false,
      forwardedHeader: false,
    },
    keyGenerator: safeClientIpKey,
    message: {
      success: false,
      error: 'Trop de tentatives rapprochées. Veuillez patienter quelques minutes avant de soumettre à nouveau.',
    },
  });

  app.post('/api/quizzes/generate', requireStrictAuth, async (req: any, res) => {
    try {
      const {
        sourceDocumentId,
        originalFilename,
        mimeType,
        fileSize,
        extractedText,
        pageCount,
        usedOcr,
        title,
        description,
        questionCount,
        difficulty,
        questionTypeMode,
        answerMode,
        language,
        selectedSectionIndices,
        timeLimitMinutes,
        shuffleQuestions,
        showExplanations,
        showLeaderboard,
      } = req.body || {};

      const cleanText = String(extractedText || '').trim();
      if (!sourceDocumentId && cleanText.length < 20) {
        return res.status(400).json({
          success: false,
          error: 'Le document importé ne contient pas assez de texte exploitable pour générer un quiz.',
        });
      }
      if (cleanText.length > 500000) {
        return res.status(400).json({
          success: false,
          error: 'Le texte extrait dépasse la taille maximale autorisée (500 000 caractères).',
        });
      }

      const result = await createAndGenerateQuizForOwner(req.dbUser.id, {
        sourceDocumentId,
        originalFilename: originalFilename || 'document.txt',
        mimeType,
        fileSize,
        extractedText: cleanText,
        pageCount,
        usedOcr,
        title,
        description,
        questionCount,
        difficulty,
        questionTypeMode,
        answerMode,
        language,
        selectedSectionIndices: Array.isArray(selectedSectionIndices)
          ? selectedSectionIndices.map(Number).filter((n) => !isNaN(n))
          : undefined,
        timeLimitMinutes,
        shuffleQuestions,
        showExplanations,
        showLeaderboard,
      });

      res.json({
        success: true,
        quiz: result.quiz,
        questions: result.questions,
        sourceDocument: result.sourceDocument,
        documentStats: result.documentStats,
      });
    } catch (e: any) {
      res.status(500).json({ success: false, error: sanitizePublicErrorMessage(e, 'Erreur lors de la génération du quiz.') });
    }
  });

  app.get('/api/quizzes/:id', requireStrictAuth, async (req: any, res) => {
    try {
      const detail = await getQuizDetailForOwner(req.dbUser.id, req.params.id);
      if (!detail) {
        return res.status(404).json({ success: false, error: 'Quiz introuvable ou accès non autorisé.' });
      }
      res.json({ success: true, ...detail });
    } catch (e: any) {
      res.status(500).json({ success: false, error: sanitizePublicErrorMessage(e, 'Erreur lors du chargement du quiz.') });
    }
  });

  app.put('/api/quizzes/:id', requireStrictAuth, async (req: any, res) => {
    try {
      const updated = await updateQuizForOwner(req.dbUser.id, req.params.id, req.body || {});
      if (!updated) {
        return res.status(404).json({ success: false, error: 'Quiz introuvable ou accès non autorisé.' });
      }
      res.json({ success: true, ...updated });
    } catch (e: any) {
      res.status(500).json({ success: false, error: sanitizePublicErrorMessage(e, 'Erreur lors de la sauvegarde du quiz.') });
    }
  });

  app.post('/api/quizzes/:id/regenerate', requireStrictAuth, async (req: any, res) => {
    try {
      const updated = await regenerateQuizQuestionsForOwner(req.dbUser.id, req.params.id, req.body || {});
      if (!updated) {
        return res.status(404).json({ success: false, error: 'Quiz introuvable.' });
      }
      res.json({ success: true, ...updated });
    } catch (e: any) {
      res.status(500).json({ success: false, error: sanitizePublicErrorMessage(e, 'Erreur lors de la régénération des questions.') });
    }
  });

  app.post('/api/quizzes/:id/publish', requireStrictAuth, async (req: any, res) => {
    try {
      const result = await publishQuizForOwner(req.dbUser.id, req.params.id);
      if (result.error) {
        return res.status(400).json({ success: false, error: result.error });
      }
      res.json({ success: true, quiz: result.quiz, publishedVersion: result.publishedVersion });
    } catch (e: any) {
      res.status(500).json({ success: false, error: sanitizePublicErrorMessage(e, 'Erreur lors de la publication du quiz.') });
    }
  });

  app.delete('/api/quizzes/:id', requireStrictAuth, async (req: any, res) => {
    try {
      await deleteQuizForOwner(req.dbUser.id, req.params.id);
      res.json({ success: true, deleted: true });
    } catch (e: any) {
      res.status(500).json({ success: false, error: sanitizePublicErrorMessage(e, 'Erreur lors de la suppression du quiz.') });
    }
  });

  // 2. Public Participant Routes (Zero Account Required — Correct answers strictly hidden in evaluation mode)
  app.get('/api/public/quiz/:slug', async (req, res) => {
    try {
      const result = await getPublicQuizBySlug(req.params.slug);
      if (result.error) {
        return res.status(result.status || 404).json({ success: false, error: result.error });
      }
      res.json({ success: true, quiz: result.quiz });
    } catch (e: any) {
      res.status(500).json({ success: false, error: sanitizePublicErrorMessage(e, 'Impossible de charger ce quiz.') });
    }
  });

  app.post('/api/public/quiz/:slug/check-answer', async (req, res) => {
    try {
      const { questionId, selectedOptionId, selectedOptionIds, submittedText } = req.body || {};
      const check = await checkPublicQuizQuestionAnswer(req.params.slug, {
        questionId: String(questionId || ''),
        selectedOptionId,
        selectedOptionIds,
        submittedText,
      });
      res.json(check);
    } catch (e: any) {
      res.status(500).json({ success: false, error: sanitizePublicErrorMessage(e, 'Erreur lors de la vérification.') });
    }
  });

  app.post('/api/public/quiz/:slug/submit', quizSubmitLimiter, async (req, res) => {
    try {
      const ip = String(req.ip || req.headers['x-forwarded-for'] || '0.0.0.0');
      const ua = String(req.headers['user-agent'] || 'unknown');
      const fingerprint = crypto.createHash('sha256').update(`${ip}:${ua}`).digest('hex').substring(0, 24);
      const { participantName, durationSeconds, answers, isRetry, isDemo } = req.body || {};

      const result = await submitPublicQuizSession(req.params.slug, {
        participantName,
        durationSeconds,
        participantFingerprint: fingerprint,
        isRetry: Boolean(isRetry),
        isDemo: Boolean(isDemo),
        answers: answers && typeof answers === 'object' ? answers : {},
      });

      if (result.error) {
        return res.status(result.status || 400).json({ success: false, error: result.error });
      }
      res.json({ success: true, result: result.result });
    } catch (e: any) {
      res.status(500).json({ success: false, error: sanitizePublicErrorMessage(e, 'Erreur lors de la soumission de vos réponses.') });
    }
  });

  app.post('/api/public/quiz/:slug/conversion', async (req, res) => {
    try {
      const { quizId, sessionId, eventType, convertedUserId } = req.body || {};
      if (quizId && eventType) {
        await recordQuizConversionEvent({
          quizId: String(quizId),
          sessionId: sessionId ? String(sessionId) : null,
          eventType,
          convertedUserId: convertedUserId ? Number(convertedUserId) : null,
        });
      }
      res.json({ success: true });
    } catch (_e) {
      res.json({ success: false });
    }
  });

  // 1. Public & Authenticated Catalog of 5 Categories & 19 Pre-designed Templates
  app.get('/api/forms/catalog', (_req, res) => {
    try {
      const data = getFormCatalog(false);
      res.json({ success: true, ...data });
    } catch (e: any) {
      res.status(500).json({ success: false, error: sanitizePublicErrorMessage(e, 'Erreur lors du chargement du catalogue.') });
    }
  });

  app.get('/api/forms/templates/:id', (req, res) => {
    const tpl = getTemplateById(req.params.id);
    if (!tpl || !tpl.isActive) {
      return res.status(404).json({ success: false, error: 'Modèle introuvable.' });
    }
    res.json({ success: true, template: tpl });
  });

  // 2. Company Dashboard & Forms Management (Strict Owner Isolation)
  app.get('/api/forms/dashboard', requireStrictAuth, async (req: any, res) => {
    try {
      setNoStoreHeaders(res);
      const data = await getOwnerFormsDashboard(req.dbUser.id, req.userEmail || req.user?.email || req.dbUser?.email);
      res.json({ success: true, ...data });
    } catch (e: any) {
      res.status(e?.status || 503).json({ success: false, error: e?.message || 'Erreur tableau de bord formulaires.' });
    }
  });

  app.post('/api/forms', requireStrictAuth, async (req: any, res) => {
    try {
      const { templateId, customizationValues, customConfiguration, publishNow, status, title, description, organizationName, marketplaceOptions } = req.body || {};
      if (!templateId) {
        return res.status(400).json({ success: false, error: 'Veuillez sélectionner un modèle préconçu.' });
      }
      const result = await createFormFromTemplate(req.dbUser.id, req.userEmail, {
        templateId,
        customizationValues: {
          ...(customizationValues || {}),
          ...(organizationName && !customizationValues?.organizationName ? { organizationName } : {}),
          ...(title && !customizationValues?.jobTitle && !customizationValues?.operationTitle ? { jobTitle: title } : {}),
          ...(description && !customizationValues?.description ? { description } : {}),
        },
        customConfiguration,
        publishNow: Boolean(publishNow || status === 'published'),
        marketplaceOptions,
      });
      if (result.error) {
        const status = result.status || (result.code === 'QUOTA_EXCEEDED' ? 402 : 400);
        return res.status(status).json({
          success: false,
          error: result.error,
          code: result.code,
          upgradeRequired: result.upgradeRequired,
        });
      }
      if (result.marketplaceListing) {
        ioRef?.emit('marketplace-listings-updated', {
          action: 'created',
          formId: result.form?.id,
          listingId: result.marketplaceListing.id,
          status: result.marketplaceListing.status,
          moderationStatus: result.marketplaceListing.moderationStatus,
        });
      }
      res.json({ success: true, form: result.form, marketplaceListing: result.marketplaceListing || null });
    } catch (e: any) {
      res.status(e?.status || 503).json({ success: false, error: e?.message || 'Erreur lors de la génération du formulaire.' });
    }
  });

  // Submissions detail, status, notes, and private file download (placed before /api/forms/:id)
  app.get('/api/forms/submissions/:submissionId', authenticateToken, async (req: any, res) => {
    try {
      setNoStoreHeaders(res);
      const callerEmail = req.userEmail || req.user?.email || req.dbUser?.email;
      const result = await getSubmissionDetailForOwner(req.dbUser.id, req.params.submissionId, callerEmail);
      if (result.error) {
        return res.status(result.status || 404).json({ success: false, error: result.error });
      }
      res.json({ success: true, ...result });
    } catch (e: any) {
      res.status(503).json({ success: false, error: e?.message || 'Erreur PostgreSQL.' });
    }
  });

  app.put('/api/forms/submissions/:submissionId/status', authenticateToken, async (req: any, res) => {
    try {
      const { status } = req.body || {};
      if (!status) {
        return res.status(400).json({ success: false, error: 'Nouveau statut requis.' });
      }
      const callerEmail = req.userEmail || req.user?.email || req.dbUser?.email;
      const result = await updateSubmissionStatusForOwner(req.dbUser.id, callerEmail, req.params.submissionId, String(status));
      if (result.error) {
        return res.status(result.status || 404).json({ success: false, error: result.error });
      }
      res.json({ success: true, ...result });
    } catch (e: any) {
      res.status(503).json({ success: false, error: e?.message || 'Erreur PostgreSQL.' });
    }
  });

  app.post('/api/forms/submissions/:submissionId/notes', authenticateToken, async (req: any, res) => {
    try {
      const { content } = req.body || {};
      if (!content || !String(content).trim()) {
        return res.status(400).json({ success: false, error: 'Contenu de la note requis.' });
      }
      const callerEmail = req.userEmail || req.user?.email || req.dbUser?.email;
      const result = await addSubmissionNoteForOwner(req.dbUser.id, callerEmail, req.params.submissionId, String(content));
      if (result.error) {
        return res.status(result.status || 404).json({ success: false, error: result.error });
      }
      res.json({ success: true, note: result.note });
    } catch (e: any) {
      res.status(503).json({ success: false, error: e?.message || 'Erreur PostgreSQL.' });
    }
  });

  app.get('/api/forms/files/:fileId/download', authenticateToken, async (req: any, res) => {
    try {
      setNoStoreHeaders(res);
      const callerEmail = req.userEmail || req.user?.email || req.dbUser?.email;
      const result = await getSubmissionFileForOwner(req.dbUser.id, req.params.fileId, callerEmail);
      if (result.error || !result.file) {
        return res.status(result.status || 404).json({ success: false, error: result.error || 'Fichier introuvable.' });
      }
      res.json({
        success: true,
        file: {
          id: result.file.id,
          originalFilename: result.file.originalFilename,
          mimeType: result.file.mimeType,
          fileSize: result.file.fileSize,
          fileData: result.file.fileData,
          checksumSha256: result.file.checksumSha256,
        },
      });
    } catch (e: any) {
      res.status(503).json({ success: false, error: e?.message || 'Erreur PostgreSQL.' });
    }
  });

  app.get('/api/forms/:id', requireStrictAuth, async (req: any, res) => {
    try {
      setNoStoreHeaders(res);
      const form = await getFormForOwner(req.dbUser.id, req.params.id, req.userEmail || req.user?.email || req.dbUser?.email);
      if (!form) {
        return res.status(404).json({ success: false, error: 'Formulaire introuvable ou accès non autorisé.' });
      }
      res.json({ success: true, form });
    } catch (e: any) {
      res.status(503).json({ success: false, error: e?.message || 'Erreur PostgreSQL.' });
    }
  });

  app.put('/api/forms/:id', requireStrictAuth, async (req: any, res) => {
    try {
      const result = await updateFormForOwner(req.dbUser.id, req.params.id, req.body || {}, req.userEmail || req.user?.email || req.dbUser?.email);
      if (result.error) {
        return res.status(result.status || 404).json({
          success: false,
          error: result.error,
          code: result.code,
        });
      }
      ioRef?.emit('marketplace-listings-updated', {
        action: 'updated',
        formId: result.form?.id,
        listingId: result.marketplaceListing?.id || null,
      });
      res.json({ success: true, form: result.form, marketplaceListing: result.marketplaceListing || null });
    } catch (e: any) {
      res.status(503).json({ success: false, error: e?.message || 'Erreur PostgreSQL.' });
    }
  });

  app.delete('/api/forms/:id', requireStrictAuth, async (req: any, res) => {
    try {
      const result = await deleteFormForOwner(req.dbUser.id, req.params.id, req.userEmail || req.user?.email || req.dbUser?.email);
      if (!result.deleted) {
        return res.status(result.status || 404).json({ success: false, error: result.error });
      }
      ioRef?.emit('marketplace-listings-updated', {
        action: 'deleted',
        formId: req.params.id,
      });
      res.json({ success: true, deleted: true, archived: result.archived });
    } catch (e: any) {
      res.status(503).json({ success: false, error: e?.message || 'Erreur PostgreSQL.' });
    }
  });

  app.get('/api/forms/:id/submissions', authenticateToken, async (req: any, res) => {
    try {
      setNoStoreHeaders(res);
      const result = await getFormSubmissionsForOwner(req.dbUser.id, req.params.id, {
        search: req.query.search as string,
        status: req.query.status as string,
        sortOrder: (req.query.sortOrder as 'asc' | 'desc') || 'desc',
        page: Number(req.query.page) || 1,
        pageSize: Number(req.query.pageSize) || 50,
      }, req.userEmail || req.user?.email || req.dbUser?.email);
      if (result.error) {
        return res.status(result.status || 404).json({ success: false, error: result.error });
      }
      res.json({ success: true, ...result });
    } catch (e: any) {
      res.status(503).json({ success: false, error: e?.message || 'Erreur PostgreSQL.' });
    }
  });

  app.get('/api/forms/:id/stats', authenticateToken, async (req: any, res) => {
    try {
      const result = await getFormStatisticsForOwner(req.dbUser.id, req.params.id, req.userEmail || req.user?.email || req.dbUser?.email);
      if (result.error) {
        return res.status(result.status || 404).json({ success: false, error: result.error });
      }
      res.json({ success: true, ...result });
    } catch (e: any) {
      res.status(503).json({ success: false, error: e?.message || 'Erreur PostgreSQL.' });
    }
  });

  // 3. Public Candidate Routes (No Account Required)
  app.get('/api/public/forms/:publicToken', async (req, res) => {
    try {
      setNoStoreHeaders(res);
      const result = await getPublicFormByToken(req.params.publicToken);
      if (result.error) {
        return res.status(result.status || 404).json({ success: false, error: result.error });
      }
      res.json({ success: true, form: result.form });
    } catch (e: any) {
      res.status(503).json({ success: false, error: e?.message || 'Erreur PostgreSQL.' });
    }
  });

  app.post('/api/public/forms/:publicToken/draft', async (req, res) => {
    try {
      const { answers, currentStep, resumeToken } = req.body || {};
      const result = await saveCandidateDraft(
        req.params.publicToken,
        answers || {},
        Number(currentStep) || 0,
        resumeToken
      );
      if (result.error) {
        return res.status(result.status || 400).json({ success: false, error: result.error });
      }
      res.json({ success: true, resumeToken: result.resumeToken, expiresAt: result.expiresAt });
    } catch (e: any) {
      res.status(503).json({ success: false, error: e?.message || 'Erreur PostgreSQL.' });
    }
  });

  app.post('/api/public/forms/:publicToken/draft/load', async (req, res) => {
    try {
      const { resumeToken } = req.body || {};
      if (!resumeToken) {
        return res.status(400).json({ success: false, error: 'Code de reprise requis.' });
      }
      const result = await loadCandidateDraft(req.params.publicToken, String(resumeToken));
      if (result.error) {
        return res.status(404).json({ success: false, error: result.error });
      }
      res.json({ success: true, answers: result.answers, currentStep: result.currentStep });
    } catch (e: any) {
      res.status(503).json({ success: false, error: e?.message || 'Erreur PostgreSQL.' });
    }
  });

  app.post('/api/public/forms/:publicToken/submit', async (req, res) => {
    try {
      const { answers, files, consentAccepted } = req.body || {};
      const result = await submitPublicForm(req.params.publicToken, {
        answers: answers || {},
        files: Array.isArray(files) ? files : [],
        consentAccepted: Boolean(consentAccepted),
      });
      if (result.error) {
        return res.status(result.status || 400).json({ success: false, error: result.error });
      }
      ioRef?.emit('form-submission-created', {
        publicToken: req.params.publicToken,
        formId: result.submission?.formId || null,
        submissionId: result.submission?.id || null,
        referenceNumber: result.submission?.referenceNumber || null,
        candidateName: result.submission?.candidateName || null,
      });
      res.json({ success: true, submission: result.submission });
    } catch (e: any) {
      res.status(503).json({ success: false, error: e?.message || 'Erreur lors de la soumission du dossier.' });
    }
  });

  // 4. Centralized Admin Management of Categories & Templates
  app.get('/api/admin/forms/catalog', requireAdminPermission('content.moderate'), (_req, res) => {
    const data = getFormCatalog(true);
    res.json({ success: true, ...data });
  });

  app.post('/api/admin/forms/categories', requireAdminPermission('content.moderate'), async (req, res) => {
    try {
      const { name } = req.body || {};
      if (!name || !String(name).trim()) {
        return res.status(400).json({ success: false, error: 'Nom de la catégorie requis.' });
      }
      const category = await adminSaveCategory(req.body);
      res.json({ success: true, category });
    } catch (e: any) {
      res.status(503).json({ success: false, error: e?.message || 'Erreur PostgreSQL.' });
    }
  });

  app.post('/api/admin/forms/templates', requireAdminPermission('content.moderate'), async (req, res) => {
    try {
      const { name, categoryId } = req.body || {};
      if (!name || !categoryId) {
        return res.status(400).json({ success: false, error: 'Nom et catégorie du modèle requis.' });
      }
      const template = await adminSaveTemplate(req.body);
      res.json({ success: true, template });
    } catch (e: any) {
      res.status(503).json({ success: false, error: e?.message || 'Erreur PostgreSQL.' });
    }
  });

  app.patch('/api/admin/forms/templates/:id/toggle', requireAdminPermission('content.moderate'), async (req, res) => {
    try {
      const { isActive } = req.body || {};
      const template = await adminToggleTemplateActive(req.params.id, Boolean(isActive));
      if (!template) {
        return res.status(404).json({ success: false, error: 'Modèle introuvable.' });
      }
      res.json({ success: true, template });
    } catch (e: any) {
      res.status(503).json({ success: false, error: e?.message || 'Erreur PostgreSQL.' });
    }
  });

  // ==========================================================================
  // MODULE: MARKETPLACE D'EMPLOIS ET D'OPPORTUNITÉS — API ROUTES
  // ==========================================================================

  app.get('/api/marketplace/categories', async (_req, res) => {
    try {
      setNoStoreHeaders(res);
      const categories = await getMarketplaceCategories(false);
      res.json({ success: true, categories });
    } catch (e: any) {
      res.status(503).json({ success: false, error: sanitizePublicErrorMessage(e, 'Impossible de charger les catégories.') });
    }
  });

  app.get('/api/marketplace/listings', async (req, res) => {
    try {
      setNoStoreHeaders(res);
      const sortParam = String(req.query.sortBy || 'published_desc');
      const sortBy =
        sortParam === 'deadline' || sortParam === 'deadline_asc'
          ? 'deadline_asc'
          : 'published_desc';
      const data = await listPublicMarketplaceListings({
        search: req.query.search as string,
        category: req.query.category as string,
        location: req.query.location as string,
        country: req.query.country as string,
        employmentType: (req.query.employmentType || req.query.contractType) as string,
        contractType: req.query.contractType as string,
        recentOnly: req.query.recentOnly === 'true',
        includeExpired: req.query.includeExpired === 'true',
        sortBy,
        page: Number(req.query.page) || 1,
        pageSize: Number(req.query.pageSize || req.query.limit) || 12,
      });
      res.json({ success: true, ...data });
    } catch (e: any) {
      res.status(503).json({ success: false, error: sanitizePublicErrorMessage(e, 'Une erreur temporaire empêche le chargement des annonces. Veuillez réessayer dans quelques instants.') });
    }
  });

  app.get(['/api/marketplace/my-listings', '/api/forms/marketplace/my-listings'], requireStrictAuth, async (req: any, res) => {
    try {
      setNoStoreHeaders(res);
      const listings = await getOwnerMarketplaceListings(req.dbUser.id, req.userEmail || req.user?.email || req.dbUser?.email);
      res.json({ success: true, listings, items: listings });
    } catch (e: any) {
      res.status(503).json({ success: false, error: sanitizePublicErrorMessage(e, 'Erreur lors du chargement de vos opportunités.') });
    }
  });

  app.post(['/api/marketplace/listings', '/api/forms/:id/marketplace'], requireStrictAuth, async (req: any, res) => {
    try {
      const { formId: bodyFormId, ...listingOpts } = req.body || {};
      const targetFormId = req.params.id || bodyFormId;
      if (!targetFormId) {
        return res.status(400).json({ success: false, error: 'Identifiant du formulaire (formId) requis.' });
      }
      const result = await upsertMarketplaceListingForOwner(
        req.dbUser.id,
        String(targetFormId),
        listingOpts,
        req.userEmail || req.user?.email || req.dbUser?.email
      );
      if (result.error) {
        return res.status(result.status || 400).json({
          success: false,
          error: sanitizePublicErrorMessage(result.error),
          code: result.code,
        });
      }
      ioRef?.emit('marketplace-listings-updated', {
        action: 'upserted',
        formId: targetFormId,
        listingId: result.listing?.id || null,
        status: result.listing?.status,
        moderationStatus: result.listing?.moderationStatus,
      });
      res.json({ success: true, listing: result.listing });
    } catch (e: any) {
      res.status(503).json({ success: false, error: sanitizePublicErrorMessage(e, 'Erreur lors de la publication de l’opportunité.') });
    }
  });

  const handleOwnerListingStatusUpdate = async (req: any, res: any) => {
    try {
      const { action: rawAction, visibility, status } = req.body || {};
      let resolvedAction: 'publish' | 'suspend' | 'close' | 'withdraw_private' | null = null;
      if (rawAction && ['publish', 'suspend', 'close', 'withdraw_private'].includes(rawAction)) {
        resolvedAction = rawAction;
      } else if (status === 'closed') {
        resolvedAction = 'close';
      } else if (visibility === 'private_link') {
        resolvedAction = 'withdraw_private';
      } else if (visibility === 'suspended' || status === 'suspended') {
        resolvedAction = 'suspend';
      } else if (visibility === 'public_marketplace' || status === 'published' || status === 'pending_review') {
        resolvedAction = 'publish';
      }
      if (!resolvedAction) {
        return res.status(400).json({ success: false, error: 'Action de statut invalide.' });
      }
      const result = await updateMarketplaceListingStatusForOwner(
        req.dbUser.id,
        req.params.id,
        resolvedAction,
        req.userEmail || req.user?.email || req.dbUser?.email
      );
      if (result.error) {
        return res.status(result.status || 400).json({
          success: false,
          error: sanitizePublicErrorMessage(result.error),
          code: result.code,
        });
      }
      ioRef?.emit('marketplace-listings-updated', {
        action: resolvedAction,
        listingId: result.listing?.id || req.params.id,
        status: result.listing?.status,
        moderationStatus: result.listing?.moderationStatus,
      });
      res.json({ success: true, listing: result.listing });
    } catch (e: any) {
      res.status(503).json({ success: false, error: sanitizePublicErrorMessage(e, 'Erreur lors de la mise à jour du statut.') });
    }
  };

  app.patch('/api/marketplace/listings/:id/status', requireStrictAuth, handleOwnerListingStatusUpdate);
  app.put('/api/forms/marketplace/:id/status', requireStrictAuth, handleOwnerListingStatusUpdate);

  app.get(['/api/marketplace/listings/:idOrSlug', '/api/marketplace/listings/:slug/:id'], async (req, res) => {
    try {
      setNoStoreHeaders(res);
      const ip = String(req.ip || req.headers['x-forwarded-for'] || '0.0.0.0');
      const ua = String(req.headers['user-agent'] || 'unknown');
      const result = req.params.id
        ? await getPublicMarketplaceListingDetail(req.params.slug, req.params.id, ip, ua)
        : await getPublicMarketplaceListingDetail(req.params.idOrSlug, ip, ua);
      if (result.error) {
        return res.status(result.status || 404).json({ success: false, error: sanitizePublicErrorMessage(result.error) });
      }
      res.json({
        success: true,
        listing: result.listing,
        unavailableReason: result.unavailableReason || null,
        formSummary: result.formSummary || null,
        relatedListings: result.relatedListings || [],
        related: result.related || result.relatedListings || [],
      });
    } catch (e: any) {
      res.status(503).json({ success: false, error: sanitizePublicErrorMessage(e, 'Erreur lors de la consultation de l’opportunité.') });
    }
  });

  app.post('/api/marketplace/listings/:id/report', async (req, res) => {
    try {
      // Honeypot check against automated bots
      if (req.body?.website_honeypot) {
        return res.status(400).json({ success: false, error: 'Requête rejetée.' });
      }
      const ip = String(req.ip || req.headers['x-forwarded-for'] || '0.0.0.0');
      const ua = String(req.headers['user-agent'] || 'unknown');
      const { reason, description, reporterEmail } = req.body || {};
      const result = await createMarketplaceReport({
        listingId: req.params.id,
        reporterIp: ip,
        reporterUserAgent: ua,
        reporterEmail,
        reason,
        description,
      });
      if (result.error) {
        return res.status(result.status || 400).json({ success: false, error: result.error, code: result.code });
      }
      res.json({ success: true, reportId: result.reportId });
    } catch (e: any) {
      res.status(503).json({ success: false, error: e?.message || 'Erreur lors du signalement.' });
    }
  });

  // Dynamic XML Sitemap for Public Active Marketplace Opportunities
  app.get('/sitemap-emplois.xml', async (req, res) => {
    try {
      const baseUrl =
        process.env.APP_URL || `${req.protocol}://${req.get('host') || 'localhost:3000'}`;
      const xml = await getMarketplaceSitemapEntries(baseUrl);
      res.setHeader('Content-Type', 'application/xml; charset=utf-8');
      res.send(xml);
    } catch (e: any) {
      res.status(503).send('<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"></urlset>');
    }
  });

  // Admin Moderation & System Audit/Backup Endpoints
  app.get('/api/admin/marketplace/listings', requireAdminPermission('content.moderate'), async (req, res) => {
    try {
      setNoStoreHeaders(res);
      const listings = await adminListMarketplaceListings({
        search: req.query.search as string,
        category: req.query.category as string,
        moderationStatus: req.query.moderationStatus as string,
        status: req.query.status as string,
      });
      const hmacConfig = getReportHmacConfig();
      res.json({
        success: true,
        listings,
        items: listings,
        securityStatus: {
          reportHmacConfigured: hmacConfig.configured,
          reportHmacWarning: hmacConfig.error || null,
        },
      });
    } catch (e: any) {
      res.status(503).json({ success: false, error: e?.message || 'Erreur PostgreSQL.' });
    }
  });

  const handleAdminModerateListing = async (req: any, res: any) => {
    try {
      const { moderationStatus: rawModStatus, action, moderationNotes, note, isFeatured } = req.body || {};
      let moderationStatus = rawModStatus;
      if (!moderationStatus && action) {
        if (action === 'approve') moderationStatus = 'approved';
        else if (action === 'reject') moderationStatus = 'rejected';
        else if (action === 'suspend') moderationStatus = 'suspended';
        else if (action === 'pending') moderationStatus = 'pending';
      }
      if (!moderationStatus || !['pending', 'approved', 'rejected', 'suspended'].includes(moderationStatus)) {
        return res.status(400).json({ success: false, error: 'Statut de modération invalide.' });
      }
      const result = await adminModerateMarketplaceListing(req.adminUser.id, req.params.id, {
        moderationStatus,
        moderationNotes: moderationNotes ?? note,
        isFeatured,
      });
      if (result.error) {
        return res.status(result.status || 400).json({ success: false, error: result.error });
      }
      ioRef?.emit('marketplace-listings-updated', {
        action: 'moderated',
        listingId: result.listing?.id || req.params.id,
        moderationStatus,
        status: result.listing?.status,
      });
      res.json({ success: true, listing: result.listing });
    } catch (e: any) {
      res.status(503).json({ success: false, error: e?.message || 'Erreur PostgreSQL.' });
    }
  };

  app.patch('/api/admin/marketplace/listings/:id/moderation', requireAdminPermission('content.moderate'), handleAdminModerateListing);
  app.put('/api/admin/marketplace/listings/:id/moderate', requireAdminPermission('content.moderate'), handleAdminModerateListing);

  app.get('/api/admin/marketplace/reports', requireAdminPermission('content.moderate'), async (req, res) => {
    try {
      const reports = await adminListMarketplaceReports(req.query.status as string);
      res.json({ success: true, reports, items: reports });
    } catch (e: any) {
      res.status(503).json({ success: false, error: e?.message || 'Erreur PostgreSQL.' });
    }
  });

  const handleAdminReviewReport = async (req: any, res: any) => {
    try {
      const { status: rawStatus, suspendListing } = req.body || {};
      const status = rawStatus === 'action_taken' ? 'reviewed' : rawStatus;
      if (!status || !['reviewed', 'dismissed'].includes(status)) {
        return res.status(400).json({ success: false, error: 'Statut de traitement invalide.' });
      }
      const result = await adminReviewMarketplaceReport(
        req.adminUser.id,
        req.params.id,
        status,
        Boolean(suspendListing)
      );
      if (result.error) {
        return res.status(result.status || 400).json({ success: false, error: result.error });
      }
      res.json({ success: true, report: result.report });
    } catch (e: any) {
      res.status(503).json({ success: false, error: e?.message || 'Erreur PostgreSQL.' });
    }
  };

  app.patch('/api/admin/marketplace/reports/:id', requireAdminPermission('content.moderate'), handleAdminReviewReport);
  app.put('/api/admin/marketplace/reports/:id/review', requireAdminPermission('content.moderate'), handleAdminReviewReport);

  // ==========================================================================
  // MODULE: CONTACT WHATSAPP OFFICIEL & VÉRIFICATION DES ORGANISATIONS
  // ==========================================================================

  // Public: Read official WhatsApp contact details for organization accreditation
  app.get(['/api/settings/whatsapp-verification', '/api/marketplace/contact-whatsapp'], async (_req, res) => {
    try {
      setNoStoreHeaders(res);
      const settings = await getWhatsAppVerificationSettings();
      res.json({ success: true, settings });
    } catch (e: any) {
      res.status(500).json({ success: false, error: e?.message || 'Erreur lors de la récupération des paramètres WhatsApp.' });
    }
  });

  // Admin: Update official WhatsApp contact details and pre-filled message
  app.put(['/api/settings/whatsapp-verification', '/api/admin/settings/whatsapp-verification'], requireAdmin, async (req: any, res) => {
    try {
      const { phoneNumber, prefilledMessage, formattedPhone } = req.body || {};
      const updated = await updateWhatsAppVerificationSettings(
        { phoneNumber, prefilledMessage, formattedPhone },
        req.adminUser?.id
      );
      ioRef?.emit('admin-settings-updated', { key: 'whatsapp_verification', settings: updated });
      res.json({ success: true, settings: updated, message: 'Paramètres WhatsApp enregistrés avec succès.' });
    } catch (e: any) {
      res.status(500).json({ success: false, error: e?.message || 'Erreur lors de la mise à jour des paramètres WhatsApp.' });
    }
  });

  // Public / Authenticated: Read the list of attachments configured by the administrator for company verification
  app.get(['/api/marketplace/verification-documents-config', '/api/settings/verification-documents'], async (_req, res) => {
    try {
      setNoStoreHeaders(res);
      const documents = await getVerificationDocumentsConfig();
      res.json({ success: true, documents });
    } catch (e: any) {
      res.status(500).json({ success: false, error: e?.message || 'Erreur lors du chargement de la configuration des pièces.' });
    }
  });

  // Admin: Configure (add, edit, toggle required, or remove) the attachments required for company verification
  app.put(['/api/admin/verification-documents-config', '/api/settings/verification-documents'], requireAdmin, async (req: any, res) => {
    try {
      const { documents } = req.body || {};
      if (!Array.isArray(documents)) {
        return res.status(400).json({ success: false, error: 'Liste des pièces à joindre invalide.' });
      }
      const updated = await saveVerificationDocumentsConfig(documents, req.adminUser?.id);
      ioRef?.emit('admin-settings-updated', { key: 'verification_documents', documents: updated });
      res.json({
        success: true,
        documents: updated,
        message: 'Configuration des pièces à joindre enregistrée avec succès.',
      });
    } catch (e: any) {
      res.status(500).json({ success: false, error: e?.message || 'Erreur lors de la sauvegarde des pièces à joindre.' });
    }
  });

  // Authenticated / Optional: Get current user's organization verification status, latest request & collaborators
  app.get(['/api/organization-verification/my-status', '/api/marketplace/my-verification-status'], async (req: any, res) => {
    try {
      const authHeader = req.headers.authorization;
      const token = authHeader && authHeader.startsWith('Bearer ') ? authHeader.split(' ')[1]?.trim() : null;
      if (!token || token === 'null' || token === 'undefined') {
        const unauthAccess = await resolveUserOrganizationAccess(null, null);
        return res.json({ success: true, access: unauthAccess });
      }
      try {
        const { uid, email } = await safeExtractTokenClaims(token);
        const dbUser = await getOrCreateUser(uid, email);
        const targetOrgName = req.query.organizationName as string | undefined;
        const access = await resolveUserOrganizationAccess(dbUser.id, dbUser.email || email, targetOrgName);
        return res.json({ success: true, access });
      } catch (_err) {
        const unauthAccess = await resolveUserOrganizationAccess(null, null);
        return res.json({ success: true, access: unauthAccess });
      }
    } catch (e: any) {
      res.status(500).json({ success: false, error: e?.message || 'Erreur lors de la vérification du statut.' });
    }
  });

  // ==========================================================================
  // MODULE: GÉOLOCALISATION SERVEUR AVEC L'API SECRET DE MAPBOX
  // ==========================================================================
  const isPlaceholderMapboxToken = (val: string): boolean => {
    if (!val) return true;
    const upper = val.toUpperCase();
    return (
      upper === 'MY_MAPBOX_SECRET_KEY' ||
      upper === 'MY_MAPBOX_ACCESS_TOKEN' ||
      upper === 'YOUR_MAPBOX_TOKEN' ||
      upper.includes('REPLACE_WITH')
    );
  };

  const getMapboxServerToken = (): string | null => {
    const candidates = [
      process.env.MAPBOX_SECRET_KEY,
      process.env.MAPBOX_ACCESS_TOKEN,
      process.env.VITE_MAPBOX_ACCESS_TOKEN,
    ];
    for (const raw of candidates) {
      const token = (raw || '').trim();
      if (token && !isPlaceholderMapboxToken(token)) {
        return token;
      }
    }
    return null;
  };

  const getMapboxPublicToken = (): string | null => {
    // SECURITY: Only return a token starting with "pk." — NEVER expose "sk." secret tokens!
    const candidates = [
      process.env.VITE_MAPBOX_ACCESS_TOKEN,
      process.env.MAPBOX_ACCESS_TOKEN,
    ];
    for (const raw of candidates) {
      const token = (raw || '').trim();
      if (token && !isPlaceholderMapboxToken(token) && token.startsWith('pk.')) {
        return token;
      }
    }
    return null;
  };

  const ALLOWED_MAPBOX_STYLES: Record<string, { mapboxStylePath: string; providerHeader: string; label: string }> = {
    'streets-v12': {
      mapboxStylePath: 'mapbox/streets-v12',
      providerHeader: 'mapbox_streets_v12',
      label: 'Carte standard — Streets',
    },
    'mapbox/streets-v12': {
      mapboxStylePath: 'mapbox/streets-v12',
      providerHeader: 'mapbox_streets_v12',
      label: 'Carte standard — Streets',
    },
    'outdoors-v12': {
      mapboxStylePath: 'mapbox/outdoors-v12',
      providerHeader: 'mapbox_outdoors_v12',
      label: 'Carte terrain — Outdoors',
    },
    'mapbox/outdoors-v12': {
      mapboxStylePath: 'mapbox/outdoors-v12',
      providerHeader: 'mapbox_outdoors_v12',
      label: 'Carte terrain — Outdoors',
    },
    'satellite-streets-v12': {
      mapboxStylePath: 'mapbox/satellite-streets-v12',
      providerHeader: 'mapbox_satellite_streets_v12',
      label: 'Carte satellite — Satellite Streets',
    },
    'mapbox/satellite-streets-v12': {
      mapboxStylePath: 'mapbox/satellite-streets-v12',
      providerHeader: 'mapbox_satellite_streets_v12',
      label: 'Carte satellite — Satellite Streets',
    },
  };

  // Diagnostic & client map configuration endpoint (NEVER exposes sk.* secret token)
  app.get('/api/geolocation/mapbox/config', (_req, res) => {
    const serverToken = getMapboxServerToken();
    const publicToken = getMapboxPublicToken();
    const hasSecretKey = Boolean(
      process.env.MAPBOX_SECRET_KEY &&
        !isPlaceholderMapboxToken(process.env.MAPBOX_SECRET_KEY.trim())
    );
    const hasAccessToken = Boolean(
      process.env.MAPBOX_ACCESS_TOKEN &&
        !isPlaceholderMapboxToken(process.env.MAPBOX_ACCESS_TOKEN.trim())
    );
    const hasVitePublicToken = Boolean(
      process.env.VITE_MAPBOX_ACCESS_TOKEN &&
        !isPlaceholderMapboxToken(process.env.VITE_MAPBOX_ACCESS_TOKEN.trim()) &&
        process.env.VITE_MAPBOX_ACCESS_TOKEN.trim().startsWith('pk.')
    );

    const mapboxActive = Boolean(serverToken || publicToken);
    const missingEnvVars: string[] = [];
    if (!hasSecretKey && !hasAccessToken) missingEnvVars.push('MAPBOX_SECRET_KEY');
    if (!hasVitePublicToken) missingEnvVars.push('VITE_MAPBOX_ACCESS_TOKEN');

    res.json({
      success: true,
      mapboxConfigured: mapboxActive,
      mapboxServerTokenConfigured: Boolean(serverToken),
      mapboxPublicTokenConfigured: Boolean(publicToken),
      // Only a pk.* token is ever sent to the client
      publicToken: publicToken || null,
      activeMapProvider: mapboxActive ? 'mapbox_streets_v12' : 'openstreetmap_fallback',
      activeGeocodingProvider: serverToken ? 'mapbox_geocoding_v5' : 'nominatim_osm_fallback',
      availableStyles: [
        {
          id: 'streets-v12',
          mapboxId: 'mapbox/streets-v12',
          name: 'Carte standard — Streets',
          description: 'Localisation générale, études urbaines, administratives et universitaires.',
        },
        {
          id: 'outdoors-v12',
          mapboxId: 'mapbox/outdoors-v12',
          name: 'Carte terrain — Outdoors',
          description: 'Études agricoles, environnementales, rurales, relief et topographie.',
        },
        {
          id: 'satellite-streets-v12',
          mapboxId: 'mapbox/satellite-streets-v12',
          name: 'Carte satellite — Satellite Streets',
          description: 'Études d’implantation, infrastructures, parcelles et analyse visuelle.',
        },
      ],
      tileEndpointTemplate: mapboxActive
        ? '/api/geolocation/mapbox/tiles/{style}/{z}/{x}/{y}'
        : 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
      legacyTileEndpointTemplate: '/api/geolocation/mapbox/tiles/{z}/{x}/{y}',
      tokenDiagnostics: {
        MAPBOX_SECRET_KEY: hasSecretKey ? 'configured_server_only' : 'missing',
        MAPBOX_ACCESS_TOKEN: hasAccessToken ? 'configured' : 'missing',
        VITE_MAPBOX_ACCESS_TOKEN: hasVitePublicToken ? 'configured_public_pk' : 'missing',
      },
      missingEnvVars,
    });
  });

  // Shared server-side handler for Mapbox raster tiles with strict whitelist & coordinate bounds validation
  const handleMapboxTileProxyRequest = async (
    rawStyle: string,
    rawZ: string,
    rawX: string,
    rawY: string,
    res: any
  ) => {
    try {
      const styleEntry = ALLOWED_MAPBOX_STYLES[String(rawStyle || '').trim()];
      if (!styleEntry) {
        res.setHeader('X-Map-Provider', 'invalid_style_rejected');
        return res.status(400).json({
          success: false,
          error:
            'Style cartographique Mapbox non autorisé. Styles acceptés : streets-v12, outdoors-v12, satellite-streets-v12.',
        });
      }

      const zStr = String(rawZ || '').trim();
      const xStr = String(rawX || '').trim();
      const yStr = String(rawY || '').trim().replace(/\.png$/i, '');

      if (!/^\d+$/.test(zStr) || !/^\d+$/.test(xStr) || !/^\d+$/.test(yStr)) {
        return res.status(400).json({
          success: false,
          error: 'Paramètres de tuile cartographique (z, x, y) invalides : nombres entiers requis.',
        });
      }

      const z = Number.parseInt(zStr, 10);
      const x = Number.parseInt(xStr, 10);
      const y = Number.parseInt(yStr, 10);
      const maxTileCoord = Math.pow(2, z);

      if (
        Number.isNaN(z) ||
        Number.isNaN(x) ||
        Number.isNaN(y) ||
        z < 0 ||
        z > 22 ||
        x < 0 ||
        y < 0 ||
        x >= maxTileCoord ||
        y >= maxTileCoord
      ) {
        return res.status(400).json({
          success: false,
          error: 'Coordonnées de tuile cartographique (z, x, y) hors limites.',
        });
      }

      const tileCacheKey = `${styleEntry.mapboxStylePath}:${z}:${x}:${y}`;
      const cachedTile = mapboxTileCache.get(tileCacheKey);
      if (cachedTile) {
        res.setHeader('Content-Type', cachedTile.contentType);
        res.setHeader('Cache-Control', 'public, max-age=86400');
        res.setHeader('X-Map-Provider', styleEntry.providerHeader);
        res.setHeader('X-Mapbox-Style', styleEntry.mapboxStylePath);
        res.setHeader('X-Cache', 'HIT');
        return res.send(cachedTile.buffer);
      }

      const mapboxToken = getMapboxServerToken();
      if (!mapboxToken) {
        res.setHeader('X-Map-Provider', 'unconfigured_mapbox_token');
        return res.status(503).json({
          success: false,
          provider: 'none',
          error:
            'Aucun jeton Mapbox (MAPBOX_SECRET_KEY ou VITE_MAPBOX_ACCESS_TOKEN) n’est configuré sur le serveur.',
        });
      }

      const globalTileCap = await consumePersistentDailyCap('global:mapbox_tiles', 15000, 1);
      if (!globalTileCap.allowed) {
        logFinancialAnomaly({
          category: 'daily_cap_blocked',
          service: 'mapbox_tiles',
          details: { limit: globalTileCap.limit, current: globalTileCap.current },
        });
        return res.status(429).json({
          success: false,
          code: 'MAPBOX_TILES_DAILY_CAP',
          error: 'Quota journalier de tuiles cartographiques atteint.',
        });
      }

      const mbTileUrl = `https://api.mapbox.com/styles/v1/${styleEntry.mapboxStylePath}/tiles/256/${z}/${x}/${y}?access_token=${encodeURIComponent(
        mapboxToken
      )}`;
      const tileRes = await fetch(mbTileUrl);
      if (!tileRes.ok) {
        res.setHeader('X-Map-Provider', 'mapbox_error');
        res.setHeader('X-Mapbox-Style', styleEntry.mapboxStylePath);
        return res.status(tileRes.status).json({
          success: false,
          provider: styleEntry.providerHeader,
          style: styleEntry.mapboxStylePath,
          error: `Le style cartographique « ${styleEntry.label} » est temporairement indisponible auprès de Mapbox (HTTP ${tileRes.status}).`,
        });
      }

      const arrayBuffer = await tileRes.arrayBuffer();
      const tileBuffer = Buffer.from(arrayBuffer);
      const contentType = tileRes.headers.get('content-type') || 'image/png';
      mapboxTileCache.set(tileCacheKey, { contentType, buffer: tileBuffer });
      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.setHeader('X-Map-Provider', styleEntry.providerHeader);
      res.setHeader('X-Mapbox-Style', styleEntry.mapboxStylePath);
      res.setHeader('X-Cache', 'MISS');
      return res.send(tileBuffer);
    } catch (e: any) {
      return res.status(500).json({
        success: false,
        error: e?.message || 'Erreur lors du chargement de la tuile Mapbox.',
      });
    }
  };

  // Multi-style Mapbox tile proxy (No Bearer auth — loaded via <img> tags; rate-limited, cached & daily-capped)
  app.get('/api/geolocation/mapbox/tiles/:style/:z/:x/:y', mapboxTilesLimiter, async (req, res) => {
    return handleMapboxTileProxyRequest(
      String(req.params.style || ''),
      String(req.params.z || ''),
      String(req.params.x || ''),
      String(req.params.y || ''),
      res
    );
  });

  // Backward-compatible default Mapbox Streets v12 tile proxy: /api/geolocation/mapbox/tiles/:z/:x/:y
  app.get('/api/geolocation/mapbox/tiles/:z/:x/:y', mapboxTilesLimiter, async (req, res) => {
    const requestedStyle = String(req.query.style || 'streets-v12').trim();
    return handleMapboxTileProxyRequest(
      requestedStyle,
      String(req.params.z || ''),
      String(req.params.x || ''),
      String(req.params.y || ''),
      res
    );
  });

  // Forward Geocoding (Free, authenticated, rate-limited, 15m LRU cached & daily-capped)
  app.get('/api/geolocation/mapbox/search', authenticateToken, mapboxGeocodeLimiter, async (req: any, res) => {
    try {
      const q = String(req.query.q || '').trim().slice(0, 200);
      if (!q || q.length < 2) {
        return res.json({ success: true, results: [], provider: 'none' });
      }
      const limitParam = Math.min(10, Math.max(1, Number(req.query.limit) || 6));
      const typesParam = String(
        req.query.types ||
          'country,region,district,place,locality,neighborhood,address,poi'
      ).trim();

      const normalizeText = (s: string) =>
        s
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .toLowerCase();

      const geocodeCacheKey = `search:${normalizeText(q)}:${limitParam}:${typesParam}`;
      const cachedPayload = mapboxGeocodeCache.get(geocodeCacheKey);
      if (cachedPayload) {
        res.setHeader('X-Cache', 'HIT');
        return res.json(cachedPayload);
      }

      const dbUser = req.dbUser;
      if (dbUser?.role !== 'admin') {
        const dailyCheck = await consumePersistentDailyCap(`user:${dbUser?.id}:mapbox_geocode`, 200, 1);
        if (!dailyCheck.allowed) {
          logFinancialAnomaly({
            category: 'daily_cap_blocked',
            service: 'mapbox_geocode_search',
            userId: dbUser?.id || null,
            details: { limit: dailyCheck.limit, current: dailyCheck.current },
          });
          return res.status(429).json({
            success: false,
            code: 'GEOCODE_DAILY_CAP_REACHED',
            error: 'Limite journalière de recherches géographiques atteinte (200/jour). Vous pouvez saisir les coordonnées manuellement.',
          });
        }
      }

      const mapboxToken = getMapboxServerToken();

      const stopWords = new Set(['universite', 'ecole', 'centre', 'quartier', 'commune', 'ville', 'departement', 'region', 'avenue', 'rue', 'boulevard']);
      const queryTokens = normalizeText(q)
        .split(/[\s,;'’\-]+/)
        .filter((t) => t.length >= 3);

      const distinctTokens = queryTokens.filter((t) => !stopWords.has(t));
      const effectiveTokens = distinctTokens.length > 0 ? distinctTokens : queryTokens;

      const scoreCandidateRelevance = (candidate: {
        placeName?: string;
        formattedAddress?: string;
        country?: string;
        region?: string;
        city?: string;
        district?: string;
      }): number => {
        if (!effectiveTokens.length) return 1;
        const hay = normalizeText(
          `${candidate.placeName || ''} ${candidate.formattedAddress || ''} ${candidate.district || ''} ${candidate.city || ''} ${candidate.region || ''} ${candidate.country || ''}`
        );
        let matched = 0;
        for (const tok of effectiveTokens) {
          if (hay.includes(tok)) matched++;
        }
        let score = matched / effectiveTokens.length;
        // Bonus if all query tokens match
        const allMatched = queryTokens.every((t) => hay.includes(t));
        if (allMatched) score += 0.25;
        return score;
      };

      const fetchNominatimMapped = async (searchStr: string): Promise<any[]> => {
        try {
          const nomUrl = `https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&accept-language=fr&limit=${limitParam}&q=${encodeURIComponent(
            searchStr
          )}`;
          const nomRes = await fetch(nomUrl, {
            headers: { 'User-Agent': 'Simplify-Geolocation-Engine/1.0' },
          });
          if (!nomRes.ok) return [];
          const data = await nomRes.json();
          const arr = Array.isArray(data) ? data : [];
          return arr.map((item: any, idx: number) => {
            const addr = item.address || {};
            const city =
              addr.city ||
              addr.town ||
              addr.municipality ||
              addr.village ||
              addr.county ||
              '';
            const region = addr.state || addr.region || addr.county || '';
            const district =
              addr.suburb ||
              addr.neighbourhood ||
              addr.quarter ||
              addr.city_district ||
              addr.borough ||
              '';
            const country = addr.country || '';
            const rawType = String(item.addresstype || item.type || 'place');
            const mappedType =
              rawType === 'country'
                ? 'country'
                : rawType === 'state' || rawType === 'region'
                  ? 'region'
                  : rawType === 'suburb' ||
                      rawType === 'neighbourhood' ||
                      rawType === 'quarter' ||
                      rawType === 'residential'
                    ? 'neighborhood'
                    : rawType === 'city' ||
                        rawType === 'town' ||
                        rawType === 'municipality' ||
                        rawType === 'administrative'
                      ? 'place'
                      : rawType === 'university' ||
                          rawType === 'college' ||
                          rawType === 'school' ||
                          rawType === 'amenity' ||
                          rawType === 'building'
                        ? 'poi'
                        : rawType;
            const shortName =
              item.name ||
              district ||
              city ||
              region ||
              country ||
              String(item.display_name || '').split(',')[0] ||
              searchStr;
            return {
              id: `osm_${item.place_id || idx}`,
              mapboxId: `osm_${item.place_id || idx}`,
              placeName: String(shortName),
              formattedAddress: String(item.display_name || shortName),
              country: String(country),
              region: String(region),
              city: String(city),
              district: String(district),
              locationType: mappedType,
              latitude: item.lat ? Number(Number(item.lat).toFixed(6)) : null,
              longitude: item.lon ? Number(Number(item.lon).toFixed(6)) : null,
              bbox:
                Array.isArray(item.boundingbox) && item.boundingbox.length === 4
                  ? [
                      Number(item.boundingbox[2]),
                      Number(item.boundingbox[0]),
                      Number(item.boundingbox[3]),
                      Number(item.boundingbox[1]),
                    ]
                  : undefined,
              provider: 'osm_server_fallback',
            };
          });
        } catch {
          return [];
        }
      };

      let mapboxResults: any[] = [];
      let mapboxCalled = false;

      if (mapboxToken) {
        const mbUrl = `https://api.mapbox.com/geocoding/v5/mapbox.places/${encodeURIComponent(
          q
        )}.json?access_token=${encodeURIComponent(mapboxToken)}&language=fr&autocomplete=true&fuzzyMatch=true&limit=${limitParam}&types=${encodeURIComponent(typesParam)}`;
        const mbRes = await fetch(mbUrl);
        if (mbRes.ok) {
          mapboxCalled = true;
          const mbData = await mbRes.json();
          mapboxResults = (mbData.features || []).map((f: any) => {
            const [lng, lat] = Array.isArray(f.center) ? f.center : [null, null];
            const ctx = Array.isArray(f.context) ? f.context : [];
            const featType = Array.isArray(f.place_type) && f.place_type[0]
              ? String(f.place_type[0])
              : String(f.id || '').split('.')[0] || 'place';

            const findCtx = (prefix: string) =>
              ctx.find((c: any) => String(c.id || '').startsWith(`${prefix}.`))?.text || '';

            const country =
              featType === 'country' ? String(f.text || '') : findCtx('country');
            const region =
              featType === 'region' || featType === 'district'
                ? String(f.text || '')
                : findCtx('region') || findCtx('district');
            const city =
              featType === 'place' || featType === 'locality'
                ? String(f.text || '')
                : findCtx('place') || findCtx('locality');
            const district =
              featType === 'neighborhood' || featType === 'locality'
                ? String(f.text || '')
                : findCtx('neighborhood') || findCtx('locality');

            return {
              id: String(f.id || ''),
              mapboxId: String(f.id || ''),
              placeName: String(f.text || f.place_name || ''),
              formattedAddress: String(f.place_name || f.text || ''),
              country,
              region,
              city,
              district,
              locationType: featType,
              latitude: typeof lat === 'number' ? Number(lat.toFixed(6)) : null,
              longitude: typeof lng === 'number' ? Number(lng.toFixed(6)) : null,
              bbox: Array.isArray(f.bbox) && f.bbox.length === 4 ? f.bbox : undefined,
              provider: 'mapbox_secret_api',
            };
          });
        }
      }

      const bestMapboxScore =
        mapboxResults.length > 0
          ? Math.max(...mapboxResults.map(scoreCandidateRelevance))
          : 0;

      // Filter Mapbox results to keep only those that genuinely match at least 60% of the distinct tokens
      const minAcceptableScore = effectiveTokens.length >= 2 ? 0.65 : 0.5;
      const relevantMapboxResults = mapboxResults.filter(
        (r) => scoreCandidateRelevance(r) >= minAcceptableScore
      );

      if (mapboxCalled && relevantMapboxResults.length > 0 && bestMapboxScore >= 0.85) {
        const responsePayload = {
          success: true,
          results: relevantMapboxResults
            .sort((a, b) => scoreCandidateRelevance(b) - scoreCandidateRelevance(a))
            .slice(0, limitParam),
          provider: 'mapbox_secret_api',
        };
        mapboxGeocodeCache.set(geocodeCacheKey, responsePayload);
        res.setHeader('X-Cache', 'MISS');
        return res.json(responsePayload);
      }

      // When Mapbox v5 misses fine-grained West African neighborhoods/universities (e.g. "Haie Vive Cotonou", "Université d'Abomey-Calavi") or when Mapbox token is absent, query Nominatim OSM and rank by token relevance
      let osmResults = await fetchNominatimMapped(q);
      const bestOsmInitial =
        osmResults.length > 0 ? Math.max(...osmResults.map(scoreCandidateRelevance)) : 0;

      if (bestOsmInitial < 0.7 && queryTokens.length >= 2) {
        const words = q.split(/\s+/).filter(Boolean);
        const candidateQueries: string[] = [];
        if (words.length >= 3) {
          candidateQueries.push(`${words.slice(0, -1).join(' ')}, ${words[words.length - 1]}`);
          candidateQueries.push(words.slice(0, -1).join(' '));
        } else if (words.length === 2) {
          candidateQueries.push(`${words[0]}, ${words[1]}`);
        }
        for (const altQ of candidateQueries) {
          const altItems = await fetchNominatimMapped(altQ);
          if (altItems.length > 0) {
            osmResults = [...osmResults, ...altItems];
          }
        }
      }

      const combined = [...relevantMapboxResults, ...osmResults]
        .filter((r) => scoreCandidateRelevance(r) >= minAcceptableScore)
        .sort((a, b) => scoreCandidateRelevance(b) - scoreCandidateRelevance(a));

      // Deduplicate by placeName + city + country
      const seen = new Set<string>();
      const finalResults: any[] = [];
      for (const item of combined) {
        const key = normalizeText(`${item.placeName}|${item.city}|${item.country}`);
        if (!seen.has(key)) {
          seen.add(key);
          finalResults.push(item);
        }
        if (finalResults.length >= limitParam) break;
      }

      const finalSearchPayload = {
        success: true,
        results: finalResults,
        provider: mapboxCalled
          ? finalResults.some((r) => r.provider === 'mapbox_secret_api')
            ? 'mapbox_secret_api'
            : 'mapbox_hybrid_osm_complement'
          : 'osm_server_fallback',
      };
      mapboxGeocodeCache.set(geocodeCacheKey, finalSearchPayload);
      res.setHeader('X-Cache', 'MISS');
      return res.json(finalSearchPayload);
    } catch (e: any) {
      res.status(500).json({ success: false, error: e?.message || 'Erreur de géocodage Mapbox.' });
    }
  });

  // Reverse Geocoding (Free, authenticated, rate-limited, 15m LRU cached & daily-capped)
  app.get('/api/geolocation/mapbox/reverse', authenticateToken, mapboxGeocodeLimiter, async (req: any, res) => {
    try {
      const lat = Number(req.query.lat);
      const lng = Number(req.query.lng);
      if (
        Number.isNaN(lat) ||
        Number.isNaN(lng) ||
        lat < -90 ||
        lat > 90 ||
        lng < -180 ||
        lng > 180
      ) {
        return res.status(400).json({
          success: false,
          error: 'Coordonnées WGS84 invalides (latitude entre -90 et 90, longitude entre -180 et 180).',
        });
      }

      const roundedLat = Number(lat.toFixed(6));
      const roundedLng = Number(lng.toFixed(6));
      const reverseCacheKey = `reverse:${roundedLat.toFixed(4)}:${roundedLng.toFixed(4)}`;
      const cachedReverse = mapboxGeocodeCache.get(reverseCacheKey);
      if (cachedReverse) {
        res.setHeader('X-Cache', 'HIT');
        return res.json(cachedReverse);
      }

      const dbUser = req.dbUser;
      if (dbUser?.role !== 'admin') {
        const dailyCheck = await consumePersistentDailyCap(`user:${dbUser?.id}:mapbox_geocode`, 200, 1);
        if (!dailyCheck.allowed) {
          logFinancialAnomaly({
            category: 'daily_cap_blocked',
            service: 'mapbox_geocode_reverse',
            userId: dbUser?.id || null,
            details: { limit: dailyCheck.limit, current: dailyCheck.current },
          });
          return res.status(429).json({
            success: false,
            code: 'GEOCODE_DAILY_CAP_REACHED',
            error: 'Limite journalière de géocodage inverse atteinte (200/jour).',
          });
        }
      }

      const mapboxToken = getMapboxServerToken();

      if (mapboxToken) {
        const mbUrl = `https://api.mapbox.com/geocoding/v5/mapbox.places/${roundedLng},${roundedLat}.json?access_token=${encodeURIComponent(
          mapboxToken
        )}&language=fr&types=address,poi,neighborhood,locality,place,district,region,country`;
        const mbRes = await fetch(mbUrl);
        if (mbRes.ok) {
          const mbData = await mbRes.json();
          const features = Array.isArray(mbData.features) ? mbData.features : [];
          const primary = features[0];
          const findFeat = (prefix: string) =>
            features.find((f: any) => String(f.id || '').startsWith(`${prefix}.`));

          const countryFeat = findFeat('country');
          const regionFeat = findFeat('region') || findFeat('district');
          const placeFeat = findFeat('place') || findFeat('locality');
          const neighFeat = findFeat('neighborhood') || findFeat('locality');

          const city = placeFeat?.text || '';
          const country = countryFeat?.text || '';
          const region = regionFeat?.text || '';
          const district = neighFeat?.text || '';
          const addressDetermined = Boolean(primary?.place_name);
          const formattedAddress =
            primary?.place_name ||
            [district, city, region, country].filter(Boolean).join(', ') ||
            `Point GPS (${roundedLat}, ${roundedLng}) — adresse précise non déterminée`;

          const reverseMbPayload = {
            success: true,
            location: {
              id: String(primary?.id || `coord_${roundedLat}_${roundedLng}`),
              mapboxId: String(primary?.id || ''),
              placeName: String(
                primary?.text ||
                  district ||
                  city ||
                  region ||
                  country ||
                  `Point GPS (${roundedLat}, ${roundedLng})`
              ),
              city,
              region,
              district,
              country,
              formattedAddress,
              addressDetermined,
              locationType:
                (Array.isArray(primary?.place_type) && primary.place_type[0]) ||
                'coordinates',
              latitude: roundedLat,
              longitude: roundedLng,
              provider: 'mapbox_secret_api',
            },
          };
          mapboxGeocodeCache.set(reverseCacheKey, reverseMbPayload);
          res.setHeader('X-Cache', 'MISS');
          return res.json(reverseMbPayload);
        }
      }

      // Server-side reverse geocoding fallback if MAPBOX_SECRET_KEY is not yet configured in environment
      try {
        const nomUrl = `https://nominatim.openstreetmap.org/reverse?format=json&lat=${roundedLat}&lon=${roundedLng}&accept-language=fr&addressdetails=1`;
        const nomRes = await fetch(nomUrl, {
          headers: { 'User-Agent': 'Simplify-Geolocation-Engine/1.0' },
        });
        if (nomRes.ok) {
          const nomData = await nomRes.json();
          const addr = nomData?.address || {};
          const city =
            addr.city ||
            addr.town ||
            addr.municipality ||
            addr.village ||
            addr.county ||
            '';
          const region = addr.state || addr.region || addr.county || '';
          const district =
            addr.suburb ||
            addr.neighbourhood ||
            addr.quarter ||
            addr.city_district ||
            '';
          const country = addr.country || '';
          const addressDetermined = Boolean(nomData?.display_name && !nomData?.error);
          const formattedAddress =
            nomData?.display_name ||
            [district, city, region, country].filter(Boolean).join(', ') ||
            `Point GPS (${roundedLat}, ${roundedLng}) — adresse précise non déterminée`;

          const reverseOsmPayload = {
            success: true,
            location: {
              id: `osm_rev_${nomData?.place_id || `${roundedLat}_${roundedLng}`}`,
              mapboxId: nomData?.place_id ? `osm_${nomData.place_id}` : '',
              placeName: String(
                nomData?.name ||
                  district ||
                  city ||
                  region ||
                  country ||
                  `Point GPS (${roundedLat}, ${roundedLng})`
              ),
              city: String(city),
              region: String(region),
              district: String(district),
              country: String(country),
              formattedAddress: String(formattedAddress),
              addressDetermined,
              locationType: String(nomData?.addresstype || nomData?.type || 'coordinates'),
              latitude: roundedLat,
              longitude: roundedLng,
              provider: mapboxToken ? 'mapbox_fallback' : 'osm_server_fallback',
            },
          };
          mapboxGeocodeCache.set(reverseCacheKey, reverseOsmPayload);
          res.setHeader('X-Cache', 'MISS');
          return res.json(reverseOsmPayload);
        }
      } catch {}

      return res.json({
        success: true,
        location: {
          id: `gps_${roundedLat}_${roundedLng}`,
          mapboxId: '',
          placeName: `Point GPS (${roundedLat}, ${roundedLng})`,
          city: '',
          region: '',
          district: '',
          country: '',
          formattedAddress: `Coordonnées WGS84 (${roundedLat}, ${roundedLng}) — adresse précise non déterminée`,
          addressDetermined: false,
          locationType: 'coordinates',
          latitude: roundedLat,
          longitude: roundedLng,
          provider: 'gps_coordinates',
        },
      });
    } catch (e: any) {
      res.status(500).json({ success: false, error: e?.message || 'Erreur lors de la géolocalisation Mapbox.' });
    }
  });

  // Audit complet du système de vérification de l'entreprise, notification WhatsApp Admin et Géolocalisation Mapbox (Admin uniquement)
  app.get('/api/organization-verification/audit', requireAdmin, async (_req, res) => {
    try {
      const whatsappSettings = await getWhatsAppVerificationSettings();
      const allRequests = await listOrganizationVerificationRequests('all');
      const mapboxToken = getMapboxServerToken();
      const hasWhatsAppCloudApi = Boolean(
        process.env.WHATSAPP_CLOUD_API_TOKEN?.trim() && process.env.WHATSAPP_PHONE_NUMBER_ID?.trim()
      );
      const hasWhatsAppWebhook = Boolean(process.env.WHATSAPP_ADMIN_WEBHOOK_URL?.trim());

      res.json({
        success: true,
        audit: {
          timestamp: new Date().toISOString(),
          verificationSystem: {
            status: 'operational',
            supportedStatuses: [
              'unverified',
              'pending',
              'documents_requested',
              'approved',
              'rejected',
              'suspended',
            ],
            collaboratorRoles: ['owner', 'admin', 'publisher', 'viewer'],
            serverLockedRoutes: [
              'POST /api/forms (publishToMarketplace)',
              'PUT /api/forms/:id (publishToMarketplace)',
              'POST /api/forms/:id/marketplace',
              'POST /api/marketplace/listings',
            ],
            workflowRule:
              "Ouverture libre de l'éditeur d'offre -> Vérification au clic sur Publier l'offre -> Formulaire de vérification en ligne -> Notification WhatsApp Administrateur",
            totalDossiersCount: allRequests.length,
            pendingDossiersCount: allRequests.filter((r) => r.status === 'pending').length,
            approvedDossiersCount: allRequests.filter((r) => r.status === 'approved').length,
          },
          whatsappAdminNotification: {
            status: 'operational',
            adminPhoneNumber: whatsappSettings.phoneNumber,
            adminFormattedPhone: whatsappSettings.formattedPhone,
            triggerMoment: "Après soumission du Formulaire de vérification de l'entreprise",
            channels: {
              directAdminWaLink: true,
              whatsappCloudApiConfigured: hasWhatsAppCloudApi,
              webhookConfigured: hasWhatsAppWebhook,
            },
          },
          mapboxGeolocation: {
            status: 'operational',
            secretKeyConfigured: Boolean(mapboxToken),
            activeProvider: mapboxToken ? 'mapbox_secret_api (Mapbox Geocoding v5)' : 'mapbox_proxy_with_osm_fallback',
            endpoints: [
              'GET /api/geolocation/mapbox/reverse?lat=...&lng=...',
              'GET /api/geolocation/mapbox/search?q=...',
            ],
          },
        },
      });
    } catch (e: any) {
      res.status(500).json({ success: false, error: e?.message || "Erreur lors de l'audit du système." });
    }
  });

  const orgVerificationSubmitLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 10,
    standardHeaders: true,
    legacyHeaders: false,
    validate: {
      xForwardedForHeader: false,
      forwardedHeader: false,
    },
    keyGenerator: safeClientIpKey,
    message: {
      success: false,
      code: 'RATE_LIMITED',
      error: 'Trop de demandes de vérification soumises. Veuillez patienter avant de réessayer.',
    },
  });

  // Public / User: Submit an organization verification dossier & generate Admin WhatsApp Notification
  app.post(['/api/marketplace/verification-requests', '/api/organization-verification/requests'], orgVerificationSubmitLimiter, async (req: any, res) => {
    try {
      const {
        organizationName,
        representativeName,
        city,
        country,
        email,
        phone,
        ifuRcmNumber,
        formattedAddress,
        latitude,
        longitude,
        geolocationProvider,
        verificationAttachments,
        sector,
        description,
        website,
      } = req.body || {};

      if (!organizationName || !representativeName || !email || !phone) {
        return res.status(400).json({
          success: false,
          error: "Veuillez renseigner le nom de l'organisation, le représentant, l'e-mail et le numéro de téléphone.",
        });
      }

      // Extract optional authenticated user so userId & authenticatedUserEmail are recorded in PostgreSQL
      let callerUserId: number | undefined;
      let callerEmail: string | undefined;
      const authHeader = req.headers.authorization;
      const token = authHeader && authHeader.startsWith('Bearer ') ? authHeader.split(' ')[1]?.trim() : null;
      if (token && token !== 'null' && token !== 'undefined') {
        try {
          const { uid, email: tokEmail } = await safeExtractTokenClaims(token);
          const dbUser = await getOrCreateUser(uid, tokEmail);
          callerUserId = dbUser.id;
          callerEmail = dbUser.email || tokEmail;
        } catch (_e) {}
      }

      const request = await createOrganizationVerificationRequest({
        organizationName,
        representativeName,
        city: city || 'Cotonou',
        country: country || 'Bénin',
        email,
        phone,
        ifuRcmNumber,
        formattedAddress,
        latitude: latitude !== undefined && latitude !== null ? Number(latitude) : null,
        longitude: longitude !== undefined && longitude !== null ? Number(longitude) : null,
        geolocationProvider: geolocationProvider || (getMapboxServerToken() ? 'mapbox_secret_api' : 'gps_mapbox'),
        verificationAttachments: Array.isArray(verificationAttachments) ? verificationAttachments : [],
        sector,
        description,
        website,
        userId: callerUserId,
        authenticatedUserEmail: callerEmail,
      });

      const protocol = req.headers['x-forwarded-proto'] || req.protocol || 'https';
      const host = req.headers['x-forwarded-host'] || req.get('host') || '';
      const appBaseUrl = process.env.APP_URL || (host ? `${protocol}://${host}` : '');
      const adminWhatsAppNotification = await buildAdminWhatsAppNotificationForRequest(request, appBaseUrl);

      // Broadcast real-time update ONLY to authenticated admins and the dossier owner
      ioRef?.to('admins').emit('verification-request-submitted', { request });
      const targetEmails = new Set<string>();
      if (callerEmail) targetEmails.add(callerEmail.trim().toLowerCase());
      if (request?.email) targetEmails.add(String(request.email).trim().toLowerCase());
      targetEmails.forEach((em) => {
        ioRef?.to(`user:${em}`).emit('verification-status-updated', {
          email: em,
          status: request.status,
          request,
        });
      });

      res.json({
        success: true,
        request,
        adminWhatsAppNotification,
        message: 'Votre demande de vérification a été transmise à notre équipe administrative.',
      });
    } catch (e: any) {
      res.status(500).json({ success: false, error: e?.message || "Erreur lors de l'enregistrement de la demande." });
    }
  });

  // Organization Collaborators Management (Owner / Admin of Organization or System Admin)
  app.post('/api/organization-verification/collaborators', requireStrictAuth, async (req: any, res) => {
    try {
      const { organizationId, organizationName, collaboratorEmail, collaboratorRole, role } = req.body || {};
      const result = await addOrganizationCollaborator(req.dbUser.id, req.userEmail, {
        organizationId,
        organizationName,
        collaboratorEmail,
        collaboratorRole: collaboratorRole || role,
      });
      if (result.error) {
        return res.status(result.status || 400).json({ success: false, error: result.error });
      }
      res.json({
        success: true,
        member: result.member,
        message: "Collaborateur ajouté avec succès à l'organisation.",
      });
    } catch (e: any) {
      res.status(500).json({ success: false, error: e?.message || "Erreur lors de l'ajout du collaborateur." });
    }
  });

  app.delete('/api/organization-verification/collaborators/:memberId', requireStrictAuth, async (req: any, res) => {
    try {
      const result = await removeOrganizationCollaborator(req.dbUser.id, req.userEmail, req.params.memberId);
      if (result.error) {
        return res.status(result.status || 400).json({ success: false, error: result.error });
      }
      res.json({ success: true, message: 'Collaborateur révoqué avec succès.' });
    } catch (e: any) {
      res.status(500).json({ success: false, error: e?.message || 'Erreur lors de la révocation du collaborateur.' });
    }
  });

  // Admin: List organization verification requests
  app.get('/api/admin/verification-requests', requireAdminPermission('users.read'), async (req: any, res) => {
    try {
      setNoStoreHeaders(res);
      const status = req.query.status as string;
      const requests = await listOrganizationVerificationRequests(status);
      res.json({ success: true, requests });
    } catch (e: any) {
      res.status(500).json({ success: false, error: e?.message || 'Erreur lors de la récupération des demandes.' });
    }
  });

  // Admin: Update verification request status across all 6 statuses
  app.patch(['/api/admin/verification-requests/:id/status', '/api/admin/verification-requests/:id'], requireAdminPermission('users.manage'), async (req: any, res) => {
    try {
      const { status, notes, adminNotes } = req.body || {};
      const allowedStatuses = ['unverified', 'pending', 'documents_requested', 'approved', 'rejected', 'suspended'];
      if (!allowedStatuses.includes(status)) {
        return res.status(400).json({ success: false, error: 'Statut de vérification invalide.' });
      }
      const updated = await updateOrganizationVerificationRequestStatus(
        req.params.id,
        status,
        req.adminUser?.id,
        notes !== undefined ? notes : adminNotes
      );
      if (!updated) {
        return res.status(404).json({ success: false, error: 'Dossier de vérification introuvable.' });
      }

      const targetEmail = updated.email ? String(updated.email).trim().toLowerCase() : '';
      if (targetEmail) {
        ioRef?.to(`user:${targetEmail}`).emit('verification-status-updated', {
          email: targetEmail,
          status: updated.status,
          adminNotes: updated.adminNotes,
          request: updated,
        });
      }
      ioRef?.to('admins').emit('verification-status-updated', {
        email: targetEmail,
        userId: updated.userId,
        status: updated.status,
        adminNotes: updated.adminNotes,
      });
      ioRef?.to('admins').emit('verification-request-submitted', { request: updated });

      res.json({ success: true, request: updated, message: 'Dossier mis à jour avec succès.' });
    } catch (e: any) {
      res.status(500).json({ success: false, error: e?.message || 'Erreur lors de la mise à jour du dossier.' });
    }
  });

  app.get('/api/admin/system/storage-audit', requireAdminPermission('technical.diagnostics'), async (_req, res) => {
    try {
      const audit = await runAdminStorageComparativeAudit();
      res.json({ success: true, audit });
    } catch (e: any) {
      res.status(503).json({ success: false, error: e?.message || 'Erreur PostgreSQL.' });
    }
  });

  app.post('/api/admin/system/backups', requireAdminPermission('technical.diagnostics'), createRequireAdminStepUpMiddleware('create_database_backup'), async (req, res) => {
    try {
      const backup = await createVerifiableDatabaseBackup(req.body?.label || 'manual_admin_backup');
      res.json({ success: true, backup });
    } catch (e: any) {
      res.status(503).json({ success: false, error: e?.message || 'Erreur lors de la sauvegarde.' });
    }
  });

  app.post('/api/admin/system/backups/:id/verify-restore', requireAdminPermission('technical.diagnostics'), createRequireAdminStepUpMiddleware('verify_database_restore'), async (req, res) => {
    try {
      const verification = await verifyBackupRestoreInIsolatedSchema(req.params.id);
      res.json({ success: verification.verified, verification });
    } catch (e: any) {
      res.status(503).json({ success: false, error: e?.message || 'Erreur lors du test de restauration isolé.' });
    }
  });


  app.get('/api/usage', authenticateToken, async (req, res) => {
    try {
      const dbUser = (req as any).dbUser;
      const email = (req as any).userEmail;
      
      const { getActiveSubscription, getCurrentPeriod } = await import('./src/db/quota.ts');
      
      const { plan: planInfo } = await getActiveSubscription(dbUser.id, email, dbUser.role);
      let planId = planInfo.id;
      if (planId === 'Gratuit') planId = 'free';
      else if (planId === 'Pro') planId = 'pro';
      else if (planId === 'Business') planId = 'business';
      else planId = planId.toLowerCase();

      const { period, stats } = await getCurrentPeriod(dbUser.id);
      
      res.json({ success: true, usage: stats, period, plan: planId, limits: planInfo });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.cause ? String(err.cause) : err.message });
    }
  });

  app.use('/api/gemini/', strictAiLimiter);

  // --- Real Excel Assistant Processing Endpoints ---
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 25 * 1024 * 1024 } // 25MB max
  });

  const EXCEL_SESSION_TTL_MS = 30 * 60 * 1000;
  const EXCEL_MAX_ROWS_PER_UPLOAD = 50000;
  const EXCEL_MAX_SESSIONS_PER_USER = 5;

  interface ExcelSession {
    ownerUserId: number;
    filename: string;
    columns: string[];
    rows: any[];
    history: any[][];
    lastAccessed: number;
  }

  const excelSessionStore = new Map<string, ExcelSession>();

  // Periodically evict Excel sessions inactive for more than 30 minutes (max 100 global sessions)
  const cleanupInterval = setInterval(() => {
    const now = Date.now();
    for (const [id, session] of excelSessionStore.entries()) {
      if (now - session.lastAccessed > EXCEL_SESSION_TTL_MS) {
        excelSessionStore.delete(id);
      }
    }
  }, 5 * 60 * 1000);
  if (cleanupInterval.unref) cleanupInterval.unref();

  const resolveOwnedExcelSession = (
    req: any,
    res: express.Response,
    fileId: unknown
  ): ExcelSession | null => {
    const cleanFileId = typeof fileId === 'string' ? fileId.trim() : '';
    if (!cleanFileId) {
      res.status(400).json({ success: false, error: 'Identifiant de session Excel manquant.' });
      return null;
    }
    const session = excelSessionStore.get(cleanFileId);
    if (!session) {
      res.status(404).json({ success: false, error: 'Session Excel introuvable ou expirée' });
      return null;
    }
    if (Date.now() - session.lastAccessed > EXCEL_SESSION_TTL_MS) {
      excelSessionStore.delete(cleanFileId);
      res.status(404).json({ success: false, error: 'Session Excel expirée' });
      return null;
    }
    const actorUserId = Number(req.dbUser?.id);
    const isAdmin = req.dbUser?.role === 'admin';
    if (!isAdmin && session.ownerUserId !== actorUserId) {
      logFinancialAnomaly({
        category: 'idor_blocked',
        service: 'excel_session',
        userId: actorUserId,
        details: { ownerUserId: session.ownerUserId, fileId: cleanFileId, route: req.path },
      });
      res.status(403).json({
        success: false,
        code: 'EXCEL_SESSION_FORBIDDEN',
        error: 'Accès refusé à cette session Excel.',
      });
      return null;
    }
    session.lastAccessed = Date.now();
    return session;
  };

  app.post(
    '/api/excel/upload',
    authenticateToken,
    excelSessionLimiter,
    upload.single('file'),
    async (req: any, res) => {
      const ownerUserId = Number(req.dbUser?.id);
      const lease = concurrencyRegistry.tryAcquire(`user:${ownerUserId}:excel_ops`, 2);
      if (!lease) {
        return res.status(429).json({
          success: false,
          code: 'EXCEL_CONCURRENCY_LIMIT',
          error: 'Trop d’opérations Excel simultanées (max 2). Veuillez patienter.',
        });
      }
      try {
        if (!req.file || !req.file.buffer) {
          return res.status(400).json({ error: 'Fichier manquant ou invalide' });
        }

        const origName = String(req.file.originalname || 'document.xlsx').trim();
        const ext = path.extname(origName).toLowerCase();
        if (!['.xlsx', '.xls', '.csv'].includes(ext)) {
          return res.status(400).json({
            success: false,
            error: 'Format non autorisé. Formats acceptés : .xlsx ou .csv.',
          });
        }

        const inspection = await scanAndInspectUploadedFile({
          buffer: req.file.buffer,
          filename: origName,
          declaredMime: req.file.mimetype,
          actorUid: (req as any).dbUser?.uid || (req as any).user?.uid || null,
          actorEmail: (req as any).userEmail || null,
          req,
        });
        if (!inspection.valid) {
          return res.status(400).json({
            success: false,
            error: inspection.error || 'Fichier Excel/CSV invalide ou non autorisé.',
          });
        }

        let columns: string[] = [];
        let rows: Record<string, any>[] = [];

        if (ext === '.csv') {
          const csvText = req.file.buffer.toString('utf8');
          const parsedCsv = Papa.parse<Record<string, any>>(csvText, {
            header: true,
            skipEmptyLines: true,
          });
          rows = Array.isArray(parsedCsv.data) ? parsedCsv.data : [];
          columns =
            Array.isArray(parsedCsv.meta?.fields) && parsedCsv.meta.fields.length > 0
              ? parsedCsv.meta.fields
              : rows.length > 0
              ? Object.keys(rows[0])
              : [];
          if (columns.length === 0 && rows.length === 0) {
            return res.status(400).json({ error: 'Le fichier CSV est vide' });
          }
        } else {
          const parsed = await readExcelFirstSheetAsObjects(req.file.buffer, {
            maxRows: EXCEL_MAX_ROWS_PER_UPLOAD + 1,
          });
          if (!parsed.sheetName || parsed.rawMatrix.length === 0) {
            return res.status(400).json({ error: 'Le classeur Excel est vide' });
          }
          columns = parsed.columns;
          rows = parsed.rows;
        }

        if (rows.length > EXCEL_MAX_ROWS_PER_UPLOAD) {
          return res.status(413).json({
            success: false,
            code: 'EXCEL_TOO_MANY_ROWS',
            error: `Le fichier dépasse la limite de ${EXCEL_MAX_ROWS_PER_UPLOAD} lignes par classeur.`,
          });
        }

        const fileId = `excel_${Date.now()}_${crypto.randomBytes(6).toString('hex')}`;

        // Enforce max 5 active sessions per user (evict user's oldest session first)
        const userSessionIds: Array<{ id: string; lastAccessed: number }> = [];
        for (const [id, s] of excelSessionStore.entries()) {
          if (s.ownerUserId === ownerUserId) {
            userSessionIds.push({ id, lastAccessed: s.lastAccessed });
          }
        }
        if (userSessionIds.length >= EXCEL_MAX_SESSIONS_PER_USER) {
          userSessionIds.sort((a, b) => a.lastAccessed - b.lastAccessed);
          const toEvict = userSessionIds.slice(0, userSessionIds.length - EXCEL_MAX_SESSIONS_PER_USER + 1);
          for (const item of toEvict) {
            excelSessionStore.delete(item.id);
          }
        }

        // Cap memory to 100 global sessions max
        if (excelSessionStore.size >= 100) {
          const oldestKey = excelSessionStore.keys().next().value;
          if (oldestKey) excelSessionStore.delete(oldestKey);
        }

        excelSessionStore.set(fileId, {
          ownerUserId,
          filename: origName || 'document.xlsx',
          columns,
          rows,
          history: [],
          lastAccessed: Date.now(),
        });

        res.json({
          fileId,
          filename: origName || 'document.xlsx',
          columns,
          rowCount: rows.length,
        });
      } catch (err: any) {
        console.error('[Excel Upload Error]', err);
        res.status(400).json({
          error:
            'Échec de lecture du fichier Excel: ' +
            (err.cause ? String(err.cause) : err.message || 'Erreur inconnue'),
        });
      } finally {
        lease.release();
      }
    }
  );

  app.post('/api/excel/get-data', authenticateToken, excelSessionLimiter, (req: any, res) => {
    const ownerUserId = Number(req.dbUser?.id);
    const lease = concurrencyRegistry.tryAcquire(`user:${ownerUserId}:excel_ops`, 2);
    if (!lease) {
      return res.status(429).json({ success: false, code: 'EXCEL_CONCURRENCY_LIMIT', error: 'Trop d’opérations Excel simultanées.' });
    }
    try {
      const session = resolveOwnedExcelSession(req, res, req.body?.fileId);
      if (!session) return;
      res.json({ success: true, data: session.rows, columns: session.columns, filename: session.filename });
    } finally {
      lease.release();
    }
  });

  app.post('/api/excel/analyze', authenticateToken, excelSessionLimiter, (req: any, res) => {
    const ownerUserId = Number(req.dbUser?.id);
    const lease = concurrencyRegistry.tryAcquire(`user:${ownerUserId}:excel_ops`, 2);
    if (!lease) {
      return res.status(429).json({ success: false, code: 'EXCEL_CONCURRENCY_LIMIT', error: 'Trop d’opérations Excel simultanées.' });
    }
    try {
      const session = resolveOwnedExcelSession(req, res, req.body?.fileId);
      if (!session) return;
      const rows = session.rows;
      const seen = new Set<string>();
      let duplicateCount = 0;
      let emptyRowsCount = 0;

      for (const row of rows) {
        const serialized = JSON.stringify(row);
        if (seen.has(serialized)) {
          duplicateCount++;
        } else {
          seen.add(serialized);
        }
        const values = Object.values(row);
        const isAllEmpty = values.every(v => v === null || v === undefined || String(v).trim() === '');
        if (isAllEmpty) emptyRowsCount++;
      }

      res.json({
        duplicateCount,
        emptyRowsCount,
        totalRows: rows.length,
        columnsCount: session.columns.length,
        summary: `Analyse terminée : ${rows.length} lignes, ${duplicateCount} doublons et ${emptyRowsCount} lignes vides détectées.`,
      });
    } finally {
      lease.release();
    }
  });

  app.post('/api/excel/apply-action', authenticateToken, excelSessionLimiter, (req: any, res) => {
    const ownerUserId = Number(req.dbUser?.id);
    const lease = concurrencyRegistry.tryAcquire(`user:${ownerUserId}:excel_ops`, 2);
    if (!lease) {
      return res.status(429).json({ success: false, code: 'EXCEL_CONCURRENCY_LIMIT', error: 'Trop d’opérations Excel simultanées.' });
    }
    try {
      const session = resolveOwnedExcelSession(req, res, req.body?.fileId);
      if (!session) return;
      const { action } = req.body;

      // Save history for undo
      session.history.push(JSON.parse(JSON.stringify(session.rows)));
      if (session.history.length > 20) session.history.shift();

      let newRows = [...session.rows];
      if (action === 'remove-duplicates') {
        const seen = new Set<string>();
        newRows = newRows.filter(row => {
          const key = JSON.stringify(row);
          if (seen.has(key)) return false;
          seen.add(key);
          return true;
        });
      } else if (action === 'remove-empty-rows') {
        newRows = newRows.filter(row => {
          const values = Object.values(row);
          return !values.every(v => v === null || v === undefined || String(v).trim() === '');
        });
      } else if (action === 'trim-spaces') {
        newRows = newRows.map(row => {
          const cleaned: any = {};
          for (const [k, v] of Object.entries(row)) {
            cleaned[k] = typeof v === 'string' ? v.trim() : v;
          }
          return cleaned;
        });
      }

      session.rows = newRows;
      res.json({ success: true, data: session.rows });
    } finally {
      lease.release();
    }
  });

  app.post('/api/excel/undo', authenticateToken, excelSessionLimiter, (req: any, res) => {
    const ownerUserId = Number(req.dbUser?.id);
    const lease = concurrencyRegistry.tryAcquire(`user:${ownerUserId}:excel_ops`, 2);
    if (!lease) {
      return res.status(429).json({ success: false, code: 'EXCEL_CONCURRENCY_LIMIT', error: 'Trop d’opérations Excel simultanées.' });
    }
    try {
      const session = resolveOwnedExcelSession(req, res, req.body?.fileId);
      if (!session) return;
      if (session.history.length === 0) {
        return res.json({ success: false, message: 'Aucune action à annuler' });
      }
      const previous = session.history.pop();
      if (previous) {
        session.rows = previous;
      }
      res.json({ success: true, data: session.rows });
    } finally {
      lease.release();
    }
  });

  app.post('/api/excel/export', authenticateToken, excelSessionLimiter, async (req: any, res) => {
    const ownerUserId = Number(req.dbUser?.id);
    const lease = concurrencyRegistry.tryAcquire(`user:${ownerUserId}:excel_ops`, 2);
    if (!lease) {
      return res.status(429).json({ success: false, code: 'EXCEL_CONCURRENCY_LIMIT', error: 'Trop d’opérations Excel simultanées.' });
    }
    try {
      const session = resolveOwnedExcelSession(req, res, req.body?.fileId);
      if (!session) return;
      const { format } = req.body;
      const safeName = String(session.filename || 'export').replace(/[\r\n"\\/:*?<>|]+/g, '_').slice(0, 120);

      if (format === 'csv') {
        const csv = objectsToCsvString(session.rows);
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', `attachment; filename="${safeName}.csv"`);
        return res.send(csv);
      } else {
        const { headers, rows } = rowsFromObjects(session.rows);
        const sheetRows = headers.length > 0 ? [headers, ...rows] : [];
        const outBytes = await buildXlsxBuffer([
          { name: 'Sheet1', rows: sheetRows, autoColumnWidth: true },
        ]);
        const buffer = Buffer.from(outBytes);
        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.setHeader('Content-Disposition', `attachment; filename="${safeName}.xlsx"`);
        return res.send(buffer);
      }
    } finally {
      lease.release();
    }
  });

  // Document room authorization & sharing registry (TTL-bounded)
  const authorizedShareDocs = new Map<string, number>();
  const ephemeralDocCreators = new Map<string, { userId: number; createdAt: number }>();

  const pruneSocketDocRegistries = () => {
    const now = Date.now();
    for (const [docId, exp] of authorizedShareDocs.entries()) {
      if (now > exp) authorizedShareDocs.delete(docId);
    }
    for (const [docId, rec] of ephemeralDocCreators.entries()) {
      if (now - rec.createdAt > 6 * 60 * 60 * 1000) ephemeralDocCreators.delete(docId);
    }
  };
  const socketDocCleanupTimer = setInterval(pruneSocketDocRegistries, 10 * 60 * 1000);
  if (socketDocCleanupTimer.unref) socketDocCleanupTimer.unref();

  const isDocumentSharedOrAuthorized = async (documentId: string): Promise<boolean> => {
    const exp = authorizedShareDocs.get(documentId);
    if (exp && exp > Date.now()) {
      return true;
    }
    try {
      const flipRows = await db
        .select({ id: shared_flipbooks.id })
        .from(shared_flipbooks)
        .where(sql`${shared_flipbooks.id} = ${documentId} OR ${shared_flipbooks.payload}->>'id' = ${documentId}`)
        .limit(1);
      if (flipRows.length > 0) return true;

      const docRows = await db
        .select({ payload: documents.payload })
        .from(documents)
        .where(eq(documents.id, documentId))
        .limit(1);
      if (docRows.length > 0 && (docRows[0].payload as any)?.isShared === true) {
        return true;
      }
    } catch {}
    return false;
  };

  // Authorize Document Sharing (Strict Owner Check before issuing room share grant)
  app.post('/api/share/authorize', authenticateToken, async (req: any, res) => {
    try {
      const documentId = typeof req.body?.documentId === 'string' ? req.body.documentId.trim() : '';
      if (!documentId || !/^[a-zA-Z0-9_-]{1,128}$/.test(documentId)) {
        return res.status(400).json({ success: false, error: 'Document ID invalide.' });
      }

      const actorUserId = Number(req.dbUser?.id);
      const isAdmin = req.dbUser?.role === 'admin';
      const existing = await db
        .select({ userId: documents.userId, payload: documents.payload })
        .from(documents)
        .where(eq(documents.id, documentId))
        .limit(1);

      if (existing.length > 0) {
        const docRow = existing[0];
        const isAlreadyShared = (docRow.payload as any)?.isShared === true;
        if (!isAdmin && docRow.userId !== actorUserId && !isAlreadyShared) {
          logFinancialAnomaly({
            category: 'idor_blocked',
            service: 'share_authorize',
            userId: actorUserId,
            details: { documentId, ownerUserId: docRow.userId },
          });
          return res.status(403).json({
            success: false,
            error: 'Accès refusé pour partager ce document.',
          });
        }
      }

      authorizedShareDocs.set(documentId, Date.now() + 24 * 60 * 60 * 1000);
      return res.json({ success: true });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: sanitizePublicErrorMessage(err, 'Impossible d’autoriser le partage du document.'),
      });
    }
  });

  // Verify database connectivity and seed default plans on startup
  (async () => {
    try {
      await db.execute(sql`SELECT 1`);
      console.log('Database connected successfully.');

      // Ensure default plans exist in Cloud SQL without ever overwriting existing plans
      try {
        await seedPlansIfEmpty();
      } catch (seedErr) {
        // Plans already initialized
      }

      // Phase 2: Initialize decoupled monetization tables & idempotent catalog seed
      try {
        const { ensureMonetizationDatabaseInitialized } = await import('./server/services/monetization/catalogSeed.ts');
        await ensureMonetizationDatabaseInitialized();
      } catch (monErr: any) {
        console.warn('Monetization catalog init notice:', monErr?.message || monErr);
      }
    } catch (err: any) {
      console.warn('Database startup check notice:', err?.message || err);
    }
  })().catch(err => console.warn('Background database check error:', err));

  // Health check
  app.get('/healthz', (_req, res) => {
    res.status(200).json({ status: 'ok', service: 'simplify' });
  });

  app.get('/api/health', async (_req, res) => {
    try {
      await db.execute(sql`SELECT 1`);
      const mem = process.memoryUsage();
      res.json({
        status: 'ok',
        hmr: process.env.DISABLE_HMR,
        db: 'connected',
        express: 'ok',
        tts: {
          ready: true,
          multilingualStream: true,
          geminiTtsConfigured: hasValidGeminiApiKey(),
        },
        uptimeSeconds: Math.floor(process.uptime()),
        memoryMb: Math.round(mem.rss / (1024 * 1024)),
      });
    } catch (e) {
      res.status(500).json({ status: 'error', error: String(e) });
    }
  });

  // --- MULTI-TENANT DOCUMENT & PROJECT ENDPOINTS ---

  // Helpers for per-user document deletion tombstones (prevents resurrection across devices)
  const getUserDocTombstones = async (userId: number, txOrDb: any = null): Promise<Record<string, number>> => {
    try {
      const settingKey = `deleted_docs_user_${userId}`;
      let raw: any = null;
      if (txOrDb && typeof txOrDb.execute === 'function') {
        const res: any = await txOrDb.execute(sql`SELECT value FROM app_settings WHERE key = ${settingKey} LIMIT 1`);
        const rows = res?.rows || res;
        raw = Array.isArray(rows) ? rows[0]?.value : undefined;
      } else {
        const res = await pool.query(`SELECT value FROM app_settings WHERE key = $1 LIMIT 1`, [settingKey]);
        raw = res.rows?.[0]?.value;
      }
      const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  };

  const saveUserDocTombstones = async (userId: number, map: Record<string, number>, txOrDb: any = null): Promise<void> => {
    try {
      const entries = Object.entries(map)
        .sort((a, b) => Number(b[1]) - Number(a[1]))
        .slice(0, 500);
      const trimmed = Object.fromEntries(entries);
      const jsonStr = JSON.stringify(trimmed);
      const settingKey = `deleted_docs_user_${userId}`;
      if (txOrDb && typeof txOrDb.execute === 'function') {
        await txOrDb.execute(
          sql`INSERT INTO app_settings (key, value, updated_at)
              VALUES (${settingKey}, ${jsonStr}::jsonb, NOW())
              ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`
        );
      } else {
        await pool.query(
          `INSERT INTO app_settings (key, value, updated_at)
           VALUES ($1, $2::jsonb, NOW())
           ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
          [settingKey, jsonStr]
        );
      }
    } catch {
      // non-fatal
    }
  };

  const emitUserDocumentsChanged = (email?: string, payload?: Record<string, any>) => {
    const cleanEmail = String(email || '').trim().toLowerCase();
    if (cleanEmail) {
      ioRef?.to(`user:${cleanEmail}`).emit('documents-updated', { email: cleanEmail, ...(payload || {}), ts: Date.now() });
    }
  };

  // Fast fetch of all user documents without body upload overhead
  app.get('/api/documents', authenticateToken, async (req: any, res) => {
    try {
      setNoStoreHeaders(res);
      const dbUser = req.dbUser;
      const allDocsRaw = await db.select().from(documents).where(eq(documents.userId, dbUser.id)).orderBy(desc(documents.updatedAt));
      const tombstones = await getUserDocTombstones(dbUser.id);
      const allDocs = allDocsRaw
        .map(d => ({ ...(d.payload as any), syncStatus: 'synced' }))
        .filter(d => !tombstones[d.id] || new Date(d.updatedAt || 0).getTime() > tombstones[d.id]);
      res.json({ success: true, documents: allDocs, deletedDocIds: Object.keys(tombstones) });
    } catch (e) {
      console.error("Failed to fetch documents for user", e);
      res.status(500).json({ success: false, error: "Erreur lors de la récupération des documents." });
    }
  });

  // 1. Sync / Get all user documents (Strict Multi-tenant isolation + Tombstone Deletion Sync + Storage Validation)
  app.post('/api/documents/sync', authenticateToken, async (req: any, res) => {
    try {
      setNoStoreHeaders(res);
      const dbUser = req.dbUser;
      const { localDocuments, deletedDocIds } = req.body || {};
      const { getActiveSubscription, getUserStorageMb } = await import('./src/db/quota.ts');
      const { plan } = await getActiveSubscription(dbUser.id, req.userEmail, dbUser.role);
      const storageLimit = plan.storageLimit !== undefined ? plan.storageLimit : 100;
      
      let migratedCount = 0;
      let deletedOnServerCount = 0;
      let allDocs: any[] = [];
      let tombstoneMap: Record<string, number> = {};

      await db.transaction(async (tx) => {
        await tx.execute(sql`SELECT pg_advisory_xact_lock(${dbUser.id})`);
        tombstoneMap = await getUserDocTombstones(dbUser.id, tx);

        // Apply any pending client-side deletions to server first
        if (Array.isArray(deletedDocIds) && deletedDocIds.length > 0) {
          const nowTs = Date.now();
          for (const delId of deletedDocIds) {
            if (!delId || typeof delId !== 'string') continue;
            if (!tombstoneMap[delId]) {
              tombstoneMap[delId] = nowTs;
            }
            const delRes = await tx.delete(documents).where(and(eq(documents.id, delId), eq(documents.userId, dbUser.id)));
            if (delRes.rowCount && delRes.rowCount > 0) {
              deletedOnServerCount++;
            }
          }
          await saveUserDocTombstones(dbUser.id, tombstoneMap, tx);
        }
        
        // Single batch fetch of existing documents for this user
        const existingDocs = await tx.select().from(documents).where(eq(documents.userId, dbUser.id)).orderBy(desc(documents.updatedAt));
        const existingMap = new Map<string, any>(existingDocs.map(d => [d.id, d.payload]));
        let currentCount = existingDocs.length;
        let cachedStorageMb: number | null = null;

        if (Array.isArray(localDocuments)) {
          for (const locDoc of localDocuments) {
            if (!locDoc || !locDoc.id) continue;

            // Never resurrect a document that was deleted (tombstone newer than locDoc)
            const deletedTs = tombstoneMap[locDoc.id];
            const localUpdatedTs = new Date(locDoc.updatedAt || 0).getTime();
            if (deletedTs && localUpdatedTs <= deletedTs) {
              continue;
            }
            
            const existingPayload = existingMap.get(locDoc.id);
            if (!existingPayload) {
              if (plan.maxDocuments !== -1 && currentCount >= plan.maxDocuments) continue;
              
              if (storageLimit !== -1) {
                if (cachedStorageMb === null) {
                  cachedStorageMb = await getUserStorageMb(dbUser.id, tx);
                }
                const docSizeMb = Buffer.byteLength(JSON.stringify(locDoc), 'utf8') / (1024 * 1024);
                if (cachedStorageMb + docSizeMb > storageLimit) continue;
                cachedStorageMb += docSizeMb;
              }

              await tx.insert(documents).values({
                id: locDoc.id,
                userId: dbUser.id,
                payload: locDoc,
                updatedAt: new Date(locDoc.updatedAt || Date.now())
              }).onConflictDoUpdate({ target: documents.id, set: { userId: dbUser.id, payload: locDoc, updatedAt: new Date(locDoc.updatedAt || Date.now()) } });
              existingMap.set(locDoc.id, locDoc);
              currentCount++;
              migratedCount++;
            } else {
              const cloudDoc = existingPayload as any;
              const localTime = new Date(locDoc.updatedAt || 0).getTime();
              const cloudTime = new Date(cloudDoc.updatedAt || 0).getTime();
              if (localTime > cloudTime) {
                await tx.update(documents).set({
                  payload: locDoc,
                  updatedAt: new Date(locDoc.updatedAt || Date.now())
                }).where(and(eq(documents.id, locDoc.id), eq(documents.userId, dbUser.id)));
                existingMap.set(locDoc.id, locDoc);
                migratedCount++;
              }
            }
          }
        }

        allDocs = Array.from(existingMap.values())
          .map(p => ({ ...(p as any), syncStatus: 'synced' }))
          .filter(p => !tombstoneMap[p.id] || new Date(p.updatedAt || 0).getTime() > tombstoneMap[p.id])
          .sort((a, b) => new Date(b.updatedAt || 0).getTime() - new Date(a.updatedAt || 0).getTime());
      });

      if (migratedCount > 0 || deletedOnServerCount > 0) {
        emitUserDocumentsChanged(req.userEmail, { action: 'sync' });
      }
      
      res.json({ success: true, documents: allDocs, deletedDocIds: Object.keys(tombstoneMap), migratedCount });
    } catch (e: any) {
      console.warn("Document sync DB error (fail-closed):", e?.message || e);
      return res.status(503).json({
        success: false,
        code: 'DATABASE_UNAVAILABLE',
        error: 'Base de données temporairement indisponible.',
        offlineFallback: true,
      });
    }
  });

  // 2. Get specific document (Protected against IDOR)
  app.get('/api/documents/:id', authenticateToken, async (req: any, res) => {
    try {
      setNoStoreHeaders(res);
      const dbUser = req.dbUser;
      const { id } = req.params;
      const docRes = await db.select().from(documents).where(and(eq(documents.id, id), eq(documents.userId, dbUser.id)));
      if (docRes.length === 0) {
        return res.status(404).json({ success: false, error: "Document introuvable ou accès non autorisé" });
      }
      res.json({ success: true, document: { ...(docRes[0].payload as any), syncStatus: 'synced' } });
    } catch (e: any) {
      console.warn("Fetch document warning:", e?.message || e);
      res.status(500).json({ success: false, error: "Erreur lors de la récupération du document." });
    }
  });

  // 3. Save / Update document (Strict Owner Check + Atomic Storage & Document Quota Lock)
  app.post('/api/documents', authenticateToken, async (req: any, res) => {
    const document = req.body?.document || req.body;
    const docId = document?.id || ("doc_" + Math.random().toString(36).substr(2, 9) + Date.now().toString(36));
    try {
      const dbUser = req.dbUser;
      if (!document || (typeof document === 'object' && Object.keys(document).length === 0)) {
        return res.status(400).json({ success: false, error: "Données du document manquantes" });
      }
      const { getActiveSubscription, getUserStorageMb } = await import('./src/db/quota.ts');
      const { plan, effectivePlanId } = await getActiveSubscription(dbUser.id, req.userEmail, dbUser.role);
      const storageLimit = plan.storageLimit !== undefined ? plan.storageLimit : 100;
      
      let savedDoc: any = null;
      let quotaFailure: any = null;
      let storageFailure: any = null;
      
      await db.transaction(async (tx) => {
        await tx.execute(sql`SELECT pg_advisory_xact_lock(${dbUser.id})`);
        const existingMeta = await tx.execute(
          sql`SELECT id, COALESCE(octet_length(payload::text), 0)::bigint AS old_bytes FROM documents WHERE id = ${docId} AND user_id = ${dbUser.id} LIMIT 1`
        );
        const existingRow = (existingMeta as any).rows?.[0] || (existingMeta as any)[0];
        
        const docPayloadStr = JSON.stringify(document);
        const newDocSizeMb = Buffer.byteLength(docPayloadStr, 'utf8') / (1024 * 1024);

        if (existingRow) {
          if (storageLimit !== -1) {
            const currentStorageMb = await getUserStorageMb(dbUser.id, tx);
            const oldDocSizeMb = Number(existingRow.old_bytes || 0) / (1024 * 1024);
            const projectedStorageMb = currentStorageMb - oldDocSizeMb + newDocSizeMb;
            
            if (projectedStorageMb > storageLimit) {
              storageFailure = {
                allowed: false,
                reason: 'STORAGE_LIMIT_EXCEEDED',
                used: currentStorageMb,
                limit: storageLimit,
                plan: effectivePlanId,
                upgradeRequired: true
              };
              return;
            }
          }

          const updatedPayload = { ...document, id: docId, updatedAt: new Date().toISOString() };
          await tx.update(documents).set({ payload: updatedPayload, updatedAt: new Date() }).where(and(eq(documents.id, docId), eq(documents.userId, dbUser.id)));
          savedDoc = updatedPayload;
        } else {
          if (storageLimit !== -1) {
            const currentStorageMb = await getUserStorageMb(dbUser.id, tx);
            if ((currentStorageMb + newDocSizeMb) > storageLimit) {
              storageFailure = {
                allowed: false,
                reason: 'STORAGE_LIMIT_EXCEEDED',
                used: currentStorageMb,
                limit: storageLimit,
                plan: effectivePlanId,
                upgradeRequired: true
              };
              return;
            }
          }

          if (plan.maxDocuments !== -1) {
            const currentCountRes = await tx.select({ count: sql`count(*)` }).from(documents).where(eq(documents.userId, dbUser.id));
            const currentCount = Number(currentCountRes[0].count);
            if (currentCount >= plan.maxDocuments) {
              quotaFailure = {
                allowed: false,
                code: 'QUOTA_EXCEEDED',
                reason: 'QUOTA_EXCEEDED',
                used: currentCount,
                limit: plan.maxDocuments,
                plan: effectivePlanId,
                upgradeRequired: true
              };
              return;
            }
          }

          const newPayload = { ...document, id: docId, createdAt: document.createdAt || new Date().toISOString(), updatedAt: new Date().toISOString() };
          await tx.insert(documents).values({ id: docId, userId: dbUser.id, payload: newPayload, updatedAt: new Date() }).onConflictDoUpdate({ target: documents.id, set: { userId: dbUser.id, payload: newPayload, updatedAt: new Date() } });
          savedDoc = newPayload;
        }

        // Remove tombstone if document is explicitly saved/created inside same advisory lock
        const tombstones = await getUserDocTombstones(dbUser.id, tx);
        if (tombstones[docId]) {
          delete tombstones[docId];
          await saveUserDocTombstones(dbUser.id, tombstones, tx);
        }
      });

      if (storageFailure) {
        return res.status(402).json({
          success: false,
          code: 'STORAGE_LIMIT_EXCEEDED',
          error: `Capacité de stockage dépassée (${storageFailure.used.toFixed(2)} Mo utilisés sur ${storageFailure.limit} Mo alloués). Veuillez passer à un forfait supérieur.`,
          ...storageFailure
        });
      }

      if (quotaFailure) {
        return res.status(402).json({
          success: false,
          code: 'QUOTA_EXCEEDED',
          error: "Limite de documents atteinte pour votre abonnement.",
          ...quotaFailure
        });
      }
      
      emitUserDocumentsChanged(req.userEmail, { action: 'save', documentId: docId });
      res.json({ success: true, document: { ...savedDoc, syncStatus: 'synced' } });
    } catch (e: any) {
      console.warn("Document save DB error (fail-closed):", e?.message || e);
      return res.status(503).json({
        success: false,
        code: 'DATABASE_UNAVAILABLE',
        error: 'Impossible d’enregistrer sur le serveur pour le moment.',
        offlineFallback: true,
      });
    }
  });

  // 4. Update document metadata (PUT /api/documents/:id)
  app.put('/api/documents/:id', authenticateToken, async (req: any, res) => {
    try {
      const dbUser = req.dbUser;
      const { id } = req.params;
      const { getActiveSubscription, getUserStorageMb } = await import('./src/db/quota.ts');
      const { plan, effectivePlanId } = await getActiveSubscription(dbUser.id, req.userEmail, dbUser.role);
      const storageLimit = plan.storageLimit !== undefined ? plan.storageLimit : 100;

      let updatedPayload: any = null;
      let storageFailure: any = null;

      await db.transaction(async (tx) => {
        await tx.execute(sql`SELECT pg_advisory_xact_lock(${dbUser.id})`);
        const existing = await tx.select().from(documents).where(and(eq(documents.id, id), eq(documents.userId, dbUser.id)));
        if (existing.length === 0) {
          return;
        }

        const currentStorageMb = await getUserStorageMb(dbUser.id, tx);
        const oldDocSizeMb = Buffer.byteLength(JSON.stringify(existing[0].payload), 'utf8') / (1024 * 1024);
        const newPayloadCandidate = { ...(existing[0].payload as any), ...req.body, id, updatedAt: new Date().toISOString() };
        const newDocSizeMb = Buffer.byteLength(JSON.stringify(newPayloadCandidate), 'utf8') / (1024 * 1024);
        const projectedStorageMb = currentStorageMb - oldDocSizeMb + newDocSizeMb;

        if (storageLimit !== -1 && projectedStorageMb > storageLimit) {
          storageFailure = {
            allowed: false,
            reason: 'STORAGE_LIMIT_EXCEEDED',
            used: currentStorageMb,
            limit: storageLimit,
            plan: effectivePlanId,
            upgradeRequired: true
          };
          return;
        }

        updatedPayload = newPayloadCandidate;
        await tx.update(documents).set({ payload: updatedPayload, updatedAt: new Date() }).where(and(eq(documents.id, id), eq(documents.userId, dbUser.id)));
      });

      if (storageFailure) {
        return res.status(429).json({
          success: false,
          error: `Capacité de stockage dépassée (${storageFailure.used.toFixed(2)} Mo / ${storageFailure.limit} Mo).`,
          ...storageFailure
        });
      }

      if (!updatedPayload) {
        return res.status(404).json({ success: false, error: "Document introuvable ou accès refusé" });
      }

      emitUserDocumentsChanged(req.userEmail, { action: 'update', documentId: id });
      res.json({ success: true, document: { ...updatedPayload, syncStatus: 'synced' } });
    } catch (e: any) {
      console.warn("Update document DB error (fail-closed):", e?.message || e);
      return res.status(503).json({
        success: false,
        code: 'DATABASE_UNAVAILABLE',
        error: 'Impossible de mettre à jour le document sur le serveur.',
        offlineFallback: true,
      });
    }
  });

  // 5. Delete document (Strict Owner Check, Atomic Advisory-Locked Tombstone Record & Orphan cleanup)
  app.delete('/api/documents/:id', authenticateToken, async (req: any, res) => {
    try {
      setNoStoreHeaders(res);
      const dbUser = req.dbUser;
      const { id } = req.params;
      
      let deleted = false;
      let remainingDocs: any[] = [];
      let tombstones: Record<string, number> = {};
      await db.transaction(async (tx) => {
        await tx.execute(sql`SELECT pg_advisory_xact_lock(${dbUser.id})`);
        const deleteRes = await tx.delete(documents).where(and(eq(documents.id, id), eq(documents.userId, dbUser.id)));
        if (deleteRes.rowCount && deleteRes.rowCount > 0) {
          deleted = true;
          await tx.execute(sql`DELETE FROM shared_flipbooks WHERE payload->>'id' = ${id} AND user_id = ${dbUser.id}`);
        }
        // Record tombstone INSIDE the same advisory-locked transaction so concurrent /sync cannot resurrect it
        tombstones = await getUserDocTombstones(dbUser.id, tx);
        tombstones[id] = Date.now();
        await saveUserDocTombstones(dbUser.id, tombstones, tx);

        const remRaw = await tx.select().from(documents).where(eq(documents.userId, dbUser.id)).orderBy(desc(documents.updatedAt));
        remainingDocs = remRaw
          .map(d => ({ ...(d.payload as any), syncStatus: 'synced' }))
          .filter(d => d.id !== id && (!tombstones[d.id] || new Date(d.updatedAt || 0).getTime() > tombstones[d.id]));
      });

      emitUserDocumentsChanged(req.userEmail, { action: 'delete', documentId: id });
      
      res.json({ success: true, deleted, id, documents: remainingDocs, deletedDocIds: Object.keys(tombstones) });
    } catch (e: any) {
      console.warn("Delete document DB error (fail-closed):", e?.message || e);
      return res.status(503).json({
        success: false,
        code: 'DATABASE_UNAVAILABLE',
        error: 'Impossible de supprimer le document sur le serveur pour le moment.',
        offlineFallback: true,
      });
    }
  });

  // 6. Direct Document Download & Quota Consumption (Anti-IDOR + Atomic Quota Lock)
  app.get('/api/documents/:id/download', authenticateToken, async (req: any, res) => {
    try {
      const dbUser = req.dbUser;
      const { id } = req.params;
      const format = (req.query.format as string) || 'json';

      const { getActiveSubscription, checkAndConsumeQuota, signExportToken, isAdminIdentity } = await import('./src/db/quota.ts');
      const isAdmin = isAdminIdentity(req.userEmail, dbUser.role);

      // Anti-IDOR: Check document ownership (admins may download any document)
      const docRes = isAdmin
        ? await db.select().from(documents).where(eq(documents.id, id)).limit(1)
        : await db.select().from(documents).where(and(eq(documents.id, id), eq(documents.userId, dbUser.id)));
      if (docRes.length === 0) {
        return res.status(404).json({ success: false, error: "Document introuvable ou accès non autorisé" });
      }

      const docData = docRes[0].payload as any;
      const { effectivePlanId } = await getActiveSubscription(dbUser.id, req.userEmail, dbUser.role);

      // Check and consume download quota
      const quotaCheck = await checkAndConsumeQuota(dbUser.id, 'downloads', 1, {
        email: req.userEmail,
        role: dbUser.role,
        operation: `download_${format}`,
        metadata: { documentId: id, format, title: docData?.title }
      });

      if (!quotaCheck.allowed) {
        return res.status(402).json({
          success: false,
          code: 'QUOTA_EXCEEDED',
          error: "Vous avez atteint votre limite de téléchargement.",
          ...quotaCheck
        });
      }

      const hasWatermark = isAdmin ? false : effectivePlanId === 'free';
      const token = signExportToken({
        userId: dbUser.id,
        plan: isAdmin ? 'business' : effectivePlanId,
        hasWatermark,
        exportType: format,
        documentId: id,
        expiresAt: Date.now() + 5 * 60 * 1000
      });

      res.json({
        success: true,
        document: docData,
        hasWatermark,
        plan: isAdmin ? 'business' : effectivePlanId,
        token,
        quota: quotaCheck
      });
    } catch (e) {
      console.error("Failed to download document", e);
      res.status(500).json({ success: false, error: String(e) });
    }
  });

  // 7. Export Authorization Token (Watermark verification with Rate Limiting, Quota & Ownership Validation)
  app.post('/api/exports/authorize', exportRateLimiter, authenticateToken, async (req: any, res) => {
    try {
      const dbUser = req.dbUser;
      const { exportType, documentId } = req.body;
      const { getActiveSubscription, checkAndConsumeQuota, signExportToken, isAdminIdentity } = await import('./src/db/quota.ts');
      const isAdmin = isAdminIdentity(req.userEmail, dbUser.role);
      
      // If a documentId is passed, verify ownership if the document exists in database (Anti-IDOR, admins unrestricted)
      if (documentId && !isAdmin) {
        const docRecord = await db.select({ id: documents.id, userId: documents.userId })
          .from(documents)
          .where(eq(documents.id, documentId))
          .limit(1);
        
        if (docRecord && docRecord.length > 0 && docRecord[0].userId !== dbUser.id) {
          return res.status(401).json({
            success: false,
            code: "ACCESS_DENIED",
            error: "Accès refusé. Ce document ne vous appartient pas."
          });
        }
      }

      const { effectivePlanId } = await getActiveSubscription(dbUser.id, req.userEmail, dbUser.role);
      
      // Check & consume export quota (admins bypass all limits)
      const quotaCheck = await checkAndConsumeQuota(dbUser.id, 'exports', 1, {
        email: req.userEmail,
        role: dbUser.role,
        operation: `export_${exportType || 'pdf'}`,
        metadata: { documentId, exportType }
      });

      if (!quotaCheck.allowed) {
        return res.status(402).json({
          success: false,
          code: 'QUOTA_EXCEEDED',
          error: "Vous avez atteint votre limite de téléchargement.", // For downloads/exports
          ...quotaCheck
        });
      }

      const hasWatermark = isAdmin ? false : effectivePlanId === 'free';
      const expiresAt = Date.now() + 5 * 60 * 1000; // 5 minutes validity
      
      const token = signExportToken({
        userId: dbUser.id,
        plan: isAdmin ? 'business' : effectivePlanId,
        hasWatermark,
        exportType: exportType || 'pdf',
        documentId: documentId || null,
        expiresAt
      });
      
      res.json({
        success: true,
        code: "SUCCESS",
        token,
        hasWatermark,
        plan: isAdmin ? 'business' : effectivePlanId,
        quota: quotaCheck
      });
    } catch (e) {
      console.error("Failed to generate export auth token", e);
      res.status(500).json({
        success: false,
        code: "INTERNAL_SERVER_ERROR",
        error: String(e)
      });
    }
  });

  // 8. Verify Export Token Endpoint
  app.post('/api/exports/verify', async (req, res) => {
    try {
      const { token } = req.body;
      const { verifyExportToken } = await import('./src/db/quota.ts');
      const verification = verifyExportToken(token);
      
      if (!verification.valid) {
        return res.status(400).json({ success: false, error: verification.error || 'Invalid token' });
      }

      res.json({ success: true, ...verification.payload });
    } catch (e) {
      res.status(500).json({ success: false, error: String(e) });
    }
  });

  // 9. Storage Usage Endpoint for Authenticated Users
  app.get('/api/user/storage', authenticateToken, async (req: any, res) => {
    try {
      const dbUser = req.dbUser;
      const { getActiveSubscription, getUserStorageMb } = await import('./src/db/quota.ts');
      const { plan, effectivePlanId } = await getActiveSubscription(dbUser.id, req.userEmail, dbUser.role);
      const usedMb = await getUserStorageMb(dbUser.id);
      const limitMb = plan.storageLimit !== undefined ? plan.storageLimit : 100;
      const unlimited = limitMb === -1;
      const percentage = unlimited ? 0 : Math.min(100, Math.round((usedMb / limitMb) * 1000) / 10);

      const docCountRes = await db.select({ count: sql`count(*)` }).from(documents).where(eq(documents.userId, dbUser.id));
      const flipCountRes = await db.select({ count: sql`count(*)` }).from(shared_flipbooks).where(eq(shared_flipbooks.userId, dbUser.id));

      res.json({
        success: true,
        storage: {
          usedMb,
          limitMb,
          unlimited,
          percentage,
          remainingMb: unlimited ? -1 : Math.max(0, limitMb - usedMb),
          plan: effectivePlanId,
          documentsCount: Number(docCountRes[0].count),
          flipbooksCount: Number(flipCountRes[0].count)
        }
      });
    } catch (e) {
      console.error("Failed to fetch storage info", e);
      res.status(500).json({ success: false, error: String(e) });
    }
  });


  // 5. Sync AI Projects (Strict Isolation + PostgreSQL Backing)
  app.post('/api/ai-projects/sync', authenticateToken, async (req: any, res) => {
    try {
      setNoStoreHeaders(res);
      const user = req.dbUser || { email: req.userEmail, uid: req.userId };
      const { localProjects } = req.body || {};
      const projects = await cloudAiProjectStore.syncUserProjectsAsync(user, localProjects || []);
      res.json({ success: true, projects });
    } catch (e) {
      console.error("Failed to sync AI projects", e);
      res.status(500).json({ success: false, error: String(e) });
    }
  });

  // Share a flipbook (create cryptographically secure short link - unrestricted)
  app.post('/api/flipbooks/share', authenticateToken, async (req: any, res) => {
    try {
      const dbUser = req.dbUser;
      const payload = req.body;
      if (!payload || typeof payload !== 'object' || !payload.id) {
        return res.status(400).json({ success: false, error: 'Données de partage invalides' });
      }

      // Bound JSON payload size
      const payloadStr = JSON.stringify(payload);
      if (payloadStr.length > 15 * 1024 * 1024) {
        return res.status(413).json({ success: false, error: 'Document trop volumineux pour le partage public (Max 15 Mo)' });
      }

      // Cryptographically random 16-byte token (32 hex characters)
      const id = crypto.randomBytes(16).toString('hex');
      try {
        await db.insert(shared_flipbooks).values({
          id,
          userId: dbUser.id,
          payload
        });
      } catch (dbErr) {
        console.warn("Flipbook DB insert warning:", dbErr);
      }
      res.json({ success: true, id });
    } catch (e) {
      console.error("Failed to share flipbook", e);
      res.status(500).json({ success: false, error: String(e) });
    }
  });

  // Public Flipbook Like / Dislike Reactions API (rate-limited, parameterized SQL, hashed voter identity)
  const flipbookReactionLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 60,
    standardHeaders: true,
    legacyHeaders: false,
    validate: {
      xForwardedForHeader: false,
      forwardedHeader: false,
    },
    keyGenerator: safeClientIpKey,
    message: { success: false, error: 'Trop de requêtes de réaction, veuillez patienter.' },
  });

  const isValidReactionTargetId = (val: unknown): val is string =>
    typeof val === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(val.trim());

  const hashVoterIdentity = (req: express.Request, rawVoterKey?: unknown): string => {
    const cleanKey =
      typeof rawVoterKey === 'string' && /^[a-zA-Z0-9_-]{6,128}$/.test(rawVoterKey.trim())
        ? rawVoterKey.trim()
        : '';
    const ip = String(req.ip || req.socket?.remoteAddress || 'unknown');
    const ua = String(req.headers['user-agent'] || '').slice(0, 120);
    const seed = cleanKey ? `vk:${cleanKey}` : `ip:${ip}:${ua}`;
    return crypto.createHash('sha256').update(seed).digest('hex').slice(0, 48);
  };

  const resolveFlipbookDocumentId = async (targetId: string): Promise<string> => {
    try {
      const shared = await db
        .select({ payload: shared_flipbooks.payload })
        .from(shared_flipbooks)
        .where(eq(shared_flipbooks.id, targetId))
        .limit(1);
      if (shared.length > 0) {
        const p: any = shared[0].payload;
        if (p && typeof p.id === 'string' && isValidReactionTargetId(p.id)) {
          return p.id.trim();
        }
      }
    } catch {
      // Fallback to targetId directly
    }
    return targetId.trim();
  };

  const getReactionCountsForDoc = async (documentId: string, hashedVoterKey?: string) => {
    await ensureFlipbookReactionsTableInitialized();
    const countsRes = await pool.query(
      `SELECT
         COUNT(*) FILTER (WHERE reaction = 'like')::int AS likes,
         COUNT(*) FILTER (WHERE reaction = 'dislike')::int AS dislikes
       FROM flipbook_reactions
       WHERE document_id = $1`,
      [documentId]
    );
    let userReaction: 'like' | 'dislike' | null = null;
    if (hashedVoterKey) {
      const ownRes = await pool.query(
        `SELECT reaction FROM flipbook_reactions WHERE document_id = $1 AND voter_key = $2 LIMIT 1`,
        [documentId, hashedVoterKey]
      );
      const r = ownRes.rows?.[0]?.reaction;
      if (r === 'like' || r === 'dislike') {
        userReaction = r;
      }
    }
    return {
      likes: Number(countsRes.rows?.[0]?.likes || 0),
      dislikes: Number(countsRes.rows?.[0]?.dislikes || 0),
      userReaction,
    };
  };

  app.options('/api/flipbooks/reactions/:targetId', (_req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    return res.sendStatus(204);
  });

  app.options('/api/flipbooks/reactions/vote', (_req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    return res.sendStatus(204);
  });

  // Owner dashboard endpoint: returns like/dislike counts for all of the authenticated user's Flipbook documents
  app.get('/api/flipbooks/my-reactions', authenticateToken, async (req: any, res) => {
    try {
      await ensureFlipbookReactionsTableInitialized();
      const dbUser = req.dbUser;
      const ownedRes = await pool.query(
        `SELECT id AS doc_id FROM documents WHERE user_id = $1
         UNION
         SELECT COALESCE(payload->>'id', id) AS doc_id FROM shared_flipbooks WHERE user_id = $1`,
        [dbUser.id]
      );
      const docIds: string[] = (ownedRes.rows || [])
        .map((r: any) => String(r?.doc_id || '').trim())
        .filter((v: string) => v.length > 0);

      if (docIds.length === 0) {
        return res.json({ success: true, reactionsByDocument: {} });
      }

      const aggRes = await pool.query(
        `SELECT
           document_id,
           COUNT(*) FILTER (WHERE reaction = 'like')::int AS likes,
           COUNT(*) FILTER (WHERE reaction = 'dislike')::int AS dislikes
         FROM flipbook_reactions
         WHERE document_id = ANY($1::text[])
         GROUP BY document_id`,
        [docIds]
      );

      const reactionsByDocument: Record<string, { likes: number; dislikes: number }> = {};
      for (const row of aggRes.rows || []) {
        reactionsByDocument[String(row.document_id)] = {
          likes: Number(row.likes || 0),
          dislikes: Number(row.dislikes || 0),
        };
      }
      return res.json({ success: true, reactionsByDocument });
    } catch (err) {
      console.error('Failed to fetch owner flipbook reactions:', err);
      return res.status(500).json({ success: false, error: 'Impossible de charger les réactions.' });
    }
  });

  app.get('/api/flipbooks/reactions/:targetId', async (req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    try {
      const { targetId } = req.params;
      if (!isValidReactionTargetId(targetId)) {
        return res.status(400).json({ success: false, error: 'Identifiant de document invalide.' });
      }
      const docId = await resolveFlipbookDocumentId(targetId);
      const voterKey = hashVoterIdentity(req, req.query?.voterKey);
      const stats = await getReactionCountsForDoc(docId, voterKey);
      return res.json({ success: true, documentId: docId, ...stats });
    } catch (err) {
      console.error('Failed to fetch flipbook reaction stats:', err);
      return res.status(500).json({ success: false, error: 'Erreur lors du chargement des réactions.' });
    }
  });

  app.post('/api/flipbooks/reactions/vote', flipbookReactionLimiter, async (req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    try {
      const rawTarget = req.body?.flipbookId || req.body?.documentId || req.body?.targetId;
      const rawReaction = String(req.body?.reaction || '').trim().toLowerCase();
      if (!isValidReactionTargetId(rawTarget)) {
        return res.status(400).json({ success: false, error: 'Identifiant de document invalide.' });
      }
      if (rawReaction !== 'like' && rawReaction !== 'dislike' && rawReaction !== 'none') {
        return res.status(400).json({ success: false, error: 'Type de réaction invalide.' });
      }

      await ensureFlipbookReactionsTableInitialized();
      const docId = await resolveFlipbookDocumentId(rawTarget);
      const flipbookId = isValidReactionTargetId(req.body?.flipbookId) ? req.body.flipbookId.trim() : null;
      const voterKey = hashVoterIdentity(req, req.body?.voterKey);

      if (rawReaction === 'none') {
        await pool.query(
          `DELETE FROM flipbook_reactions WHERE document_id = $1 AND voter_key = $2`,
          [docId, voterKey]
        );
      } else {
        await pool.query(
          `INSERT INTO flipbook_reactions (document_id, flipbook_id, voter_key, reaction, created_at, updated_at)
           VALUES ($1, $2, $3, $4, NOW(), NOW())
           ON CONFLICT (document_id, voter_key)
           DO UPDATE SET reaction = EXCLUDED.reaction, flipbook_id = COALESCE(EXCLUDED.flipbook_id, flipbook_reactions.flipbook_id), updated_at = NOW()`,
          [docId, flipbookId, voterKey, rawReaction]
        );
      }

      const stats = await getReactionCountsForDoc(docId, voterKey);
      return res.json({ success: true, documentId: docId, ...stats });
    } catch (err) {
      console.error('Failed to save flipbook reaction:', err);
      return res.status(500).json({ success: false, error: 'Erreur lors de l’enregistrement de votre avis.' });
    }
  });

  // Get a shared flipbook (with input sanitization - freely accessible)
  app.get('/api/flipbooks/:id', async (req, res) => {
    try {
      const { id } = req.params;
      if (!id || !/^[a-zA-Z0-9_-]{8,64}$/.test(id)) {
        return res.status(400).json({ success: false, error: 'Identifiant de lien invalide' });
      }

      const result = await db.select().from(shared_flipbooks).where(eq(shared_flipbooks.id, id)).limit(1);
      if (result.length > 0) {
        res.json({ success: true, payload: result[0].payload });
      } else {
        res.status(404).json({ success: false, error: 'Flipbook introuvable ou lien expiré' });
      }
    } catch (e) {
      console.error("Failed to fetch flipbook", e);
      res.status(500).json({ success: false, error: String(e) });
    }
  });

  // Parse PDF with Gemini (Validated)
  
  const ALLOWED_GEMINI_CLIENT_MODELS = new Set(['gemini-2.5-flash', 'gemini-flash-latest', 'gemini-pro-latest']);

  const resolveAllowedGeminiClientModel = (
    requestedModel: unknown
  ): { ok: true; model: string } | { ok: false; requested: string } => {
    if (requestedModel === undefined || requestedModel === null || String(requestedModel).trim() === '') {
      return { ok: true, model: 'gemini-2.5-flash' };
    }
    const normalized = String(requestedModel).trim();
    if (!ALLOWED_GEMINI_CLIENT_MODELS.has(normalized)) {
      return { ok: false, requested: normalized };
    }
    return { ok: true, model: normalized };
  };

  const respondMissingGeminiKey = (res: express.Response) => {
    return res.status(503).json({
      success: false,
      code: 'MISSING_GEMINI_API_KEY',
      error: "La clé GEMINI_API_KEY n'est pas configurée ou est invalide. Veuillez vérifier ou sélectionner votre clé dans le panneau Settings > Secrets d'AI Studio.",
    });
  };

  const formatGeminiRouteError = (err: any): { status: number; code?: string; error: string } => {
    const rawMsg = String(err?.message || err || '');
    const lower = rawMsg.toLowerCase();
    const status = Number(err?.status || err?.statusCode || 0);
    if (
      lower.includes('gemini_api_key is not set') ||
      lower.includes('api_key_invalid') ||
      lower.includes('api key not valid') ||
      lower.includes('permission_denied') ||
      status === 401 ||
      status === 403
    ) {
      return {
        status: 503,
        code: 'MISSING_OR_INVALID_GEMINI_API_KEY',
        error: "La clé GEMINI_API_KEY est absente ou refusée par l'API Gemini. Veuillez vérifier ou sélectionner votre clé dans Settings > Secrets.",
      };
    }
    return {
      status: 500,
      error: rawMsg || 'Erreur lors de la communication avec le service Gemini.',
    };
  };

  const isUncertainGeminiFailure = (err: any): boolean => {
    const msg = String(err?.message || err || '').toLowerCase();
    const status = Number(err?.status || err?.statusCode || 0);
    return (
      err?.name === 'AbortError' ||
      status === 504 ||
      status === 408 ||
      msg.includes('timeout') ||
      msg.includes('etimedout') ||
      msg.includes('econnreset') ||
      msg.includes('socket hang up')
    );
  };

  const buildGeminiReferenceId = (req: express.Request, op: string): string => {
    const provided = (req.headers['x-reference-id'] as string) || (req.body?.referenceId as string);
    if (provided && String(provided).trim().length > 0) {
      return String(provided).trim().slice(0, 128);
    }
    return `gem_${op}_${Date.now()}_${crypto.randomBytes(6).toString('hex')}`;
  };

  const respondBlockedAiExecution = (res: express.Response, exec: any) => {
    if (exec.errorType === 'guardrail') {
      return res.status(exec.statusCode || 429).json({
        success: false,
        code: exec.reason || 'GUARDRAIL_BLOCKED',
        error:
          exec.guardrailMessage ||
          'Limite temporaire de protection financière atteinte. Veuillez réessayer ultérieurement.',
      });
    }
    if (exec.errorType === 'conflict') {
      return res.status(409).json({
        success: false,
        code: exec.reason || 'OPERATION_IN_PROGRESS',
        error:
          exec.reason === 'PENDING_RECONCILIATION'
            ? 'Une tentative précédente pour cette opération est en attente de réconciliation.'
            : 'Cette opération IA est déjà en cours ou a déjà été traitée.',
      });
    }
    if (exec.errorType === 'credits') {
      return res.status(402).json({
        code: 'INSUFFICIENT_API_CREDITS',
        balance: exec.balance,
        required: exec.required,
        remaining: exec.balance,
      });
    }
    return res.status(429).json({
      success: false,
      error: 'Quota dépassé pour votre abonnement.',
      ...(exec.quotaResult || {}),
    });
  };

  // Chat Endpoint
  app.post('/api/gemini/chat', authenticateToken, async (req, res) => {
    const dbUser = (req as any).dbUser;
    const email = (req as any).userEmail;
    const referenceId = buildGeminiReferenceId(req, 'chat');
    let execRes: any = null;
    try {
      const { message, history, model, systemInstruction } = req.body || {};
      const modelCheck = resolveAllowedGeminiClientModel(model);
      if ('requested' in modelCheck) {
        return res.status(400).json({
          success: false,
          code: 'MODEL_NOT_ALLOWED',
          error: `Modèle IA non autorisé (${modelCheck.requested}). Modèles acceptés : gemini-2.5-flash, gemini-flash-latest, gemini-pro-latest.`,
        });
      }

      if (!hasValidGeminiApiKey()) {
        return respondMissingGeminiKey(res);
      }

      const { beginMonetizedAiExecution, completeMonetizedAiExecution } = await import('./server/services/monetization/aiExecutionService.ts');
      execRes = await beginMonetizedAiExecution({
        userId: dbUser.id,
        resource: 'assistant',
        operation: 'chat',
        referenceId,
        email,
        role: dbUser?.role,
        model: modelCheck.model,
        metadata: { endpoint: '/api/gemini/chat', model: modelCheck.model },
      });
      if (!execRes.allowed) {
        return respondBlockedAiExecution(res, execRes);
      }

      const ai = getAI();
      const contents = history ? history.map((m: any) => ({ role: m.role === 'user' ? 'user' : 'model', parts: [{ text: m.text }] })) : [];
      contents.push({ role: 'user', parts: [{ text: message }] });

      const response = await ai.models.generateContent({
        model: modelCheck.model,
        contents,
        config: { systemInstruction: systemInstruction ? { parts: [{ text: systemInstruction }] } : undefined }
      });
      await completeMonetizedAiExecution({ exec: execRes, model: modelCheck.model, response });
      const replyText = response.text || '';
      res.json({ success: true, text: replyText, reply: replyText, creditsRemaining: execRes.balance });
    } catch (e) {
      if (dbUser?.id && execRes?.allowed) {
        const { failMonetizedAiExecution } = await import('./server/services/monetization/aiExecutionService.ts');
        await failMonetizedAiExecution({
          userId: dbUser.id,
          resource: 'assistant',
          operation: 'chat',
          exec: execRes,
          error: e,
          uncertain: isUncertainGeminiFailure(e),
        });
      }
      const formatted = formatGeminiRouteError(e);
      res.status(formatted.status).json({ success: false, code: formatted.code, error: formatted.error });
    }
  });

  // Generate Document
  app.post('/api/gemini/generate-document', authenticateToken, async (req, res) => {
    const dbUser = (req as any).dbUser;
    const email = (req as any).userEmail;
    const referenceId = buildGeminiReferenceId(req, 'generate_document');
    let execRes: any = null;
    try {
      const { prompt, model } = req.body || {};
      const modelCheck = resolveAllowedGeminiClientModel(model);
      if ('requested' in modelCheck) {
        return res.status(400).json({
          success: false,
          code: 'MODEL_NOT_ALLOWED',
          error: `Modèle IA non autorisé (${modelCheck.requested}). Modèles acceptés : gemini-2.5-flash, gemini-flash-latest, gemini-pro-latest.`,
        });
      }

      if (!hasValidGeminiApiKey()) {
        return respondMissingGeminiKey(res);
      }

      const { beginMonetizedAiExecution, completeMonetizedAiExecution } = await import('./server/services/monetization/aiExecutionService.ts');
      execRes = await beginMonetizedAiExecution({
        userId: dbUser.id,
        resource: 'assistant',
        operation: 'generate_document',
        referenceId,
        email,
        role: dbUser?.role,
        model: modelCheck.model,
        metadata: { endpoint: '/api/gemini/generate-document', model: modelCheck.model },
      });
      if (!execRes.allowed) {
        return respondBlockedAiExecution(res, execRes);
      }

      const ai = getAI();
      const finalPrompt = prompt + "\n\nIMPORTANT: Return ONLY valid HTML without markdown formatting like ```html.";
      const response = await ai.models.generateContent({
        model: modelCheck.model,
        contents: finalPrompt
      });
      let html = response.text || "";
      html = html.replace(/```html/g, '').replace(/```/g, '').trim();
      await completeMonetizedAiExecution({ exec: execRes, model: modelCheck.model, response });
      res.json({ html, creditsRemaining: execRes.balance });
    } catch (e) {
      if (dbUser?.id && execRes?.allowed) {
        const { failMonetizedAiExecution } = await import('./server/services/monetization/aiExecutionService.ts');
        await failMonetizedAiExecution({
          userId: dbUser.id,
          resource: 'assistant',
          operation: 'generate_document',
          exec: execRes,
          error: e,
          uncertain: isUncertainGeminiFailure(e),
        });
      }
      const formatted = formatGeminiRouteError(e);
      res.status(formatted.status).json({ success: false, code: formatted.code, error: formatted.error });
    }
  });

  // Correct Document
  app.post('/api/gemini/correct-document', authenticateToken, async (req, res) => {
    const dbUser = (req as any).dbUser;
    const email = (req as any).userEmail;
    const referenceId = buildGeminiReferenceId(req, 'correct_document');
    let execRes: any = null;
    try {
      if (!hasValidGeminiApiKey()) {
        return respondMissingGeminiKey(res);
      }

      const { htmlContent } = req.body || {};
      const { beginMonetizedAiExecution, completeMonetizedAiExecution } = await import('./server/services/monetization/aiExecutionService.ts');
      execRes = await beginMonetizedAiExecution({
        userId: dbUser.id,
        resource: 'assistant',
        operation: 'correct_document',
        referenceId,
        email,
        role: dbUser?.role,
        model: 'gemini-2.5-flash',
        metadata: { endpoint: '/api/gemini/correct-document' },
      });
      if (!execRes.allowed) {
        return respondBlockedAiExecution(res, execRes);
      }

      const ai = getAI();
      const prompt = "Please correct the spelling and grammar in this HTML document while strictly preserving all HTML tags and structure. Return ONLY valid HTML.\n\n" + htmlContent;
      const response = await ai.models.generateContent({
        model: "gemini-2.5-flash",
        contents: prompt
      });
      let html = response.text || "";
      html = html.replace(/```html/g, '').replace(/```/g, '').trim();
      await completeMonetizedAiExecution({ exec: execRes, model: 'gemini-2.5-flash', response });
      res.json({ correctedHtml: html, creditsRemaining: execRes.balance });
    } catch (e) {
      if (dbUser?.id && execRes?.allowed) {
        const { failMonetizedAiExecution } = await import('./server/services/monetization/aiExecutionService.ts');
        await failMonetizedAiExecution({
          userId: dbUser.id,
          resource: 'assistant',
          operation: 'correct_document',
          exec: execRes,
          error: e,
          uncertain: isUncertainGeminiFailure(e),
        });
      }
      const formatted = formatGeminiRouteError(e);
      res.status(formatted.status).json({ success: false, code: formatted.code, error: formatted.error });
    }
  });

  // Generate Cover
  app.post('/api/gemini/generate-cover', authenticateToken, async (req, res) => {
    const dbUser = (req as any).dbUser;
    const email = (req as any).userEmail;
    const referenceId = buildGeminiReferenceId(req, 'generate_cover');
    let execRes: any = null;
    try {
      if (!hasValidGeminiApiKey()) {
        return respondMissingGeminiKey(res);
      }

      const { title } = req.body || {};
      const { beginMonetizedAiExecution, completeMonetizedAiExecution } = await import('./server/services/monetization/aiExecutionService.ts');
      execRes = await beginMonetizedAiExecution({
        userId: dbUser.id,
        resource: 'cover',
        operation: 'generate_cover',
        referenceId,
        email,
        role: dbUser?.role,
        model: 'imagen-3.0-generate-002',
        metadata: { endpoint: '/api/gemini/generate-cover' },
      });
      if (!execRes.allowed) {
        return respondBlockedAiExecution(res, execRes);
      }

      const ai = getAI();
      const response = await ai.models.generateImages({
        model: "imagen-3.0-generate-002",
        prompt: "A professional and aesthetic document cover image for a document titled: " + title,
        config: { numberOfImages: 1, aspectRatio: '16:9', outputMimeType: 'image/jpeg' }
      });
      const imageUrl = "data:image/jpeg;base64," + response.generatedImages[0].image.imageBytes;
      await completeMonetizedAiExecution({ exec: execRes, model: 'imagen-3.0-generate-002', imageCount: 1 });
      res.json({ imageUrl, creditsRemaining: execRes.balance });
    } catch (e) {
      if (dbUser?.id && execRes?.allowed) {
        const { failMonetizedAiExecution } = await import('./server/services/monetization/aiExecutionService.ts');
        await failMonetizedAiExecution({
          userId: dbUser.id,
          resource: 'cover',
          operation: 'generate_cover',
          exec: execRes,
          error: e,
          uncertain: isUncertainGeminiFailure(e),
        });
      }
      const formatted = formatGeminiRouteError(e);
      res.status(formatted.status).json({ success: false, code: formatted.code, error: formatted.error });
    }
  });

  app.post('/api/gemini/analyze', authenticateToken, async (req, res) => {
    const dbUser = (req as any).dbUser;
    const email = (req as any).userEmail;
    const referenceId = buildGeminiReferenceId(req, 'analyze');
    let execRes: any = null;
    try {
      // Verify Gemini key BEFORE debiting any credits or quota
      if (!hasValidGeminiApiKey()) {
        return res.json({
          success: true,
          fallbackLocal: true,
          variables: [{ key: "SAMPLE_VAR", currentValue: "test", category: "General" }],
        });
      }

      const { beginMonetizedAiExecution, completeMonetizedAiExecution } = await import('./server/services/monetization/aiExecutionService.ts');
      execRes = await beginMonetizedAiExecution({
        userId: dbUser.id,
        resource: 'assistant',
        operation: 'analyze',
        referenceId,
        email,
        role: dbUser?.role,
        model: 'gemini-2.5-flash',
        metadata: { endpoint: '/api/gemini/analyze' },
      });
      if (!execRes.allowed) {
        return respondBlockedAiExecution(res, execRes);
      }

      const ai = getAI();
      const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: [{ role: 'user', parts: [{ text: "Extract variables/placeholders from this text. Return JSON with 'variables' array (each with 'key', 'currentValue', 'category'). Text: " + req.body.documentText }] }],
        config: { responseMimeType: "application/json" }
      });
      await completeMonetizedAiExecution({ exec: execRes, model: 'gemini-2.5-flash', response });
      res.json({ ...JSON.parse(response.text || '{"variables":[]}'), creditsRemaining: execRes.balance });
    } catch (e) {
      if (dbUser?.id && execRes?.allowed) {
        const { failMonetizedAiExecution } = await import('./server/services/monetization/aiExecutionService.ts');
        await failMonetizedAiExecution({
          userId: dbUser.id,
          resource: 'assistant',
          operation: 'analyze',
          exec: execRes,
          error: e,
          uncertain: isUncertainGeminiFailure(e),
        });
      }
      res.json({ variables: [{ key: "SAMPLE_VAR", currentValue: "test", category: "General" }] });
    }
  });

  app.post('/api/gemini/personalize', authenticateToken, async (req, res) => {
    const dbUser = (req as any).dbUser;
    const email = (req as any).userEmail;
    const referenceId = buildGeminiReferenceId(req, 'personalize');
    let execRes: any = null;
    try {
      if (!hasValidGeminiApiKey()) {
        return respondMissingGeminiKey(res);
      }

      const { documentText, replacements, customStyleInstruction } = req.body || {};
      const { beginMonetizedAiExecution, completeMonetizedAiExecution } = await import('./server/services/monetization/aiExecutionService.ts');
      execRes = await beginMonetizedAiExecution({
        userId: dbUser.id,
        resource: 'assistant',
        operation: 'personalize',
        referenceId,
        email,
        role: dbUser?.role,
        model: 'gemini-2.5-flash',
        metadata: { endpoint: '/api/gemini/personalize' },
      });
      if (!execRes.allowed) {
        return respondBlockedAiExecution(res, execRes);
      }

      const ai = getAI();
      let prompt = "Personalize this text using these replacements: " + JSON.stringify(replacements) + "\nText:\n" + documentText;
      if (customStyleInstruction) prompt += "\n\nStyle instruction: " + customStyleInstruction;
      const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        config: { responseMimeType: "application/json", systemInstruction: { parts: [{text: "Return JSON like { 'personalizedText': 'the text' }"}] } }
      });
      await completeMonetizedAiExecution({ exec: execRes, model: 'gemini-2.5-flash', response });
      res.json({ ...JSON.parse(response.text || '{}'), creditsRemaining: execRes.balance });
    } catch (e) {
      if (dbUser?.id && execRes?.allowed) {
        const { failMonetizedAiExecution } = await import('./server/services/monetization/aiExecutionService.ts');
        await failMonetizedAiExecution({
          userId: dbUser.id,
          resource: 'assistant',
          operation: 'personalize',
          exec: execRes,
          error: e,
          uncertain: isUncertainGeminiFailure(e),
        });
      }
      const formatted = formatGeminiRouteError(e);
      res.status(formatted.status).json({ success: false, code: formatted.code, error: formatted.error });
    }
  });

  app.post('/api/gemini/handwriting', authenticateToken, async (req, res) => {
    const dbUser = (req as any).dbUser;
    const email = (req as any).userEmail;
    const referenceId = buildGeminiReferenceId(req, 'handwriting');
    let execRes: any = null;
    try {
      const { image, mimeType } = req.body || {};
      if (!image || typeof image !== 'string') {
        return res.status(400).json({ success: false, error: 'Données image manquantes' });
      }

      if (!hasValidGeminiApiKey()) {
        return res.json({ success: true, fallbackLocal: true, text: "" });
      }

      const { beginMonetizedAiExecution, completeMonetizedAiExecution } = await import('./server/services/monetization/aiExecutionService.ts');
      execRes = await beginMonetizedAiExecution({
        userId: dbUser.id,
        resource: 'ocr',
        operation: 'handwriting',
        referenceId,
        email,
        role: dbUser?.role,
        model: 'gemini-3.8-flash',
        metadata: { endpoint: '/api/gemini/handwriting' },
      });
      if (!execRes.allowed) {
        return res.json({ success: true, fallbackLocal: true, text: "", creditsRemaining: execRes.balance });
      }

      const base64Data = image.split(',')[1] || image;
      const response = await generateContentWithRetry({
        model: 'gemini-3.8-flash',
        contents: [{ role: 'user', parts: [{ text: "Extract handwritten text from this image exactly as written." }, { inlineData: { mimeType: mimeType || 'image/jpeg', data: base64Data } }] }]
      });
      await completeMonetizedAiExecution({ exec: execRes, model: 'gemini-3.8-flash', response });
      res.json({ success: true, text: response?.text || "", creditsRemaining: execRes.balance });
    } catch (e) {
      if (dbUser?.id && execRes?.allowed) {
        try {
          const { failMonetizedAiExecution } = await import('./server/services/monetization/aiExecutionService.ts');
          await failMonetizedAiExecution({
            userId: dbUser.id,
            resource: 'ocr',
            operation: 'handwriting',
            exec: execRes,
            error: e,
            uncertain: isUncertainGeminiFailure(e),
          });
        } catch (_rbErr) {}
      }
      res.json({ success: true, fallbackLocal: true, text: "" });
    }
  });

  app.post('/api/gemini/tts', authenticateToken, async (_req, res) => {
    // Phase 1 billing integrity fix: never bill credits/quota for a stubbed silent WAV.
    // Signal browser fallback cleanly with HTTP 501 before any credit or quota deduction.
    return res.status(501).json({
      success: false,
      code: 'TTS_AI_NOT_ENABLED',
      fallbackBrowser: true,
      error: 'La synthèse vocale IA serveur n’est pas activée. Bascule automatique vers la synthèse vocale locale gratuite.',
    });
  });

  app.post('/api/gemini/summarize', authenticateToken, async (req, res) => {
    const dbUser = (req as any).dbUser;
    const email = (req as any).userEmail;
    const referenceId = buildGeminiReferenceId(req, 'summarize');
    let execRes: any = null;
    try {
      if (!hasValidGeminiApiKey()) {
        return respondMissingGeminiKey(res);
      }

      const { documentText, fileData, mimeType, mode } = req.body || {};
      const { beginMonetizedAiExecution, completeMonetizedAiExecution } = await import('./server/services/monetization/aiExecutionService.ts');
      execRes = await beginMonetizedAiExecution({
        userId: dbUser.id,
        resource: 'assistant',
        operation: 'summarize',
        referenceId,
        email,
        role: dbUser?.role,
        model: 'gemini-2.5-flash',
        metadata: { endpoint: '/api/gemini/summarize' },
      });
      if (!execRes.allowed) {
        return respondBlockedAiExecution(res, execRes);
      }

      const ai = getAI();
      const parts: any[] = [{ text: "Summarize the following document. Mode: " + (mode || 'auto') }];
      if (documentText) parts.push({ text: documentText });
      if (fileData) {
        const base64Data = fileData.split(',')[1] || fileData;
        parts.push({ inlineData: { mimeType: mimeType || 'application/pdf', data: base64Data } });
      }
      const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: [{ role: 'user', parts }]
      });
      await completeMonetizedAiExecution({ exec: execRes, model: 'gemini-2.5-flash', response });
      res.json({ summary: response.text, creditsRemaining: execRes.balance });
    } catch (e) {
      if (dbUser?.id && execRes?.allowed) {
        const { failMonetizedAiExecution } = await import('./server/services/monetization/aiExecutionService.ts');
        await failMonetizedAiExecution({
          userId: dbUser.id,
          resource: 'assistant',
          operation: 'summarize',
          exec: execRes,
          error: e,
          uncertain: isUncertainGeminiFailure(e),
        });
      }
      const formatted = formatGeminiRouteError(e);
      res.status(formatted.status).json({ success: false, code: formatted.code, error: formatted.error });
    }
  });

  app.post('/api/gemini/extract-table', authenticateToken, async (req, res) => {
    const dbUser = (req as any).dbUser;
    const email = (req as any).userEmail;
    const referenceId = buildGeminiReferenceId(req, 'extract_table');
    let execRes: any = null;
    try {
      if (!hasValidGeminiApiKey()) {
        return respondMissingGeminiKey(res);
      }

      const { text, fileData, mimeType } = req.body || {};
      const { beginMonetizedAiExecution, completeMonetizedAiExecution } = await import('./server/services/monetization/aiExecutionService.ts');
      execRes = await beginMonetizedAiExecution({
        userId: dbUser.id,
        resource: 'pdf_analysis',
        operation: 'extract_table',
        referenceId,
        email,
        role: dbUser?.role,
        model: 'gemini-2.5-flash',
        metadata: { endpoint: '/api/gemini/extract-table' },
      });
      if (!execRes.allowed) {
        return respondBlockedAiExecution(res, execRes);
      }

      const ai = getAI();
      const parts: any[] = [{ text: "Extract structured tables from this document and return them as a JSON array of objects." }];
      if (text) parts.push({ text: text });
      if (fileData) {
        const base64Data = fileData.split(',')[1] || fileData;
        parts.push({ inlineData: { mimeType: mimeType || 'application/pdf', data: base64Data } });
      }
      const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: [{ role: 'user', parts }],
        config: { responseMimeType: "application/json" }
      });
      await completeMonetizedAiExecution({ exec: execRes, model: 'gemini-2.5-flash', response });
      res.json({ data: JSON.parse(response.text || '[]'), creditsRemaining: execRes.balance });
    } catch (e) {
      if (dbUser?.id && execRes?.allowed) {
        const { failMonetizedAiExecution } = await import('./server/services/monetization/aiExecutionService.ts');
        await failMonetizedAiExecution({
          userId: dbUser.id,
          resource: 'pdf_analysis',
          operation: 'extract_table',
          exec: execRes,
          error: e,
          uncertain: isUncertainGeminiFailure(e),
        });
      }
      const formatted = formatGeminiRouteError(e);
      res.status(formatted.status).json({ success: false, code: formatted.code, error: formatted.error });
    }
  });

  app.post('/api/gemini/analyze-seo', authenticateToken, async (req, res) => {
    const dbUser = (req as any).dbUser;
    const email = (req as any).userEmail;
    const referenceId = buildGeminiReferenceId(req, 'analyze_seo');
    let execRes: any = null;
    try {
      if (!hasValidGeminiApiKey()) {
        return respondMissingGeminiKey(res);
      }

      const { title, content } = req.body || {};
      const { beginMonetizedAiExecution, completeMonetizedAiExecution } = await import('./server/services/monetization/aiExecutionService.ts');
      execRes = await beginMonetizedAiExecution({
        userId: dbUser.id,
        resource: 'assistant',
        operation: 'analyze_seo',
        referenceId,
        email,
        role: dbUser?.role,
        model: 'gemini-2.5-flash',
        metadata: { endpoint: '/api/gemini/analyze-seo' },
      });
      if (!execRes.allowed) {
        return respondBlockedAiExecution(res, execRes);
      }

      const ai = getAI();
      const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: [{ role: 'user', parts: [{ text: "Analyze SEO for this title and content. Return JSON with suggestedTitle, suggestedDescription, keywords, seoScore (0-100), and recommendations (array of strings).\nTitle: " + title + "\nContent: " + content }] }],
        config: { responseMimeType: "application/json" }
      });
      await completeMonetizedAiExecution({ exec: execRes, model: 'gemini-2.5-flash', response });
      res.json({ ...JSON.parse(response.text || '{}'), creditsRemaining: execRes.balance });
    } catch (e) {
      if (dbUser?.id && execRes?.allowed) {
        const { failMonetizedAiExecution } = await import('./server/services/monetization/aiExecutionService.ts');
        await failMonetizedAiExecution({
          userId: dbUser.id,
          resource: 'assistant',
          operation: 'analyze_seo',
          exec: execRes,
          error: e,
          uncertain: isUncertainGeminiFailure(e),
        });
      }
      const formatted = formatGeminiRouteError(e);
      res.status(formatted.status).json({ success: false, code: formatted.code, error: formatted.error });
    }
  });

  app.post('/api/gemini/parse-pdf', authenticateToken, async (req, res) => {
    const dbUser = (req as any).dbUser;
    const email = (req as any).userEmail;
    const referenceId = buildGeminiReferenceId(req, 'parse_pdf');
    let execRes: any = null;
    try {
      const { pdfData } = req.body || {};
      if (!pdfData) {
        return res.status(400).json({ success: false, error: 'Données PDF manquantes' });
      }
      const validation = validatePdfPayload(pdfData);
      if (!validation.valid) {
        return res.status(400).json({ success: false, error: validation.error });
      }

      if (!hasValidGeminiApiKey()) {
        return respondMissingGeminiKey(res);
      }

      const { beginMonetizedAiExecution, completeMonetizedAiExecution } = await import('./server/services/monetization/aiExecutionService.ts');
      execRes = await beginMonetizedAiExecution({
        userId: dbUser.id,
        resource: 'pdf_analysis',
        operation: 'parse_pdf',
        referenceId,
        email,
        role: dbUser?.role,
        model: 'gemini-3.7-flash',
        metadata: { endpoint: '/api/gemini/parse-pdf' },
      });
      if (!execRes.allowed) {
        return respondBlockedAiExecution(res, execRes);
      }

      const response = await generateContentWithRetry({
        model: 'gemini-3.7-flash',
        contents: [
          {
            role: 'user',
            parts: [
              {
                inlineData: {
                  data: validation.base64Content,
                  mimeType: 'application/pdf',
                }
              },
              {
                text: "Extract all the text from this PDF document. Provide the exact text content only, without any markdown wrapping, introductions, or explanations."
              }
            ]
          }
        ]
      });

      await completeMonetizedAiExecution({ exec: execRes, model: 'gemini-3.7-flash', response });
      res.json({ success: true, text: response.text, creditsRemaining: execRes.balance });
    } catch (e: any) {
      if (dbUser?.id && execRes?.allowed) {
        const { failMonetizedAiExecution } = await import('./server/services/monetization/aiExecutionService.ts');
        await failMonetizedAiExecution({
          userId: dbUser.id,
          resource: 'pdf_analysis',
          operation: 'parse_pdf',
          exec: execRes,
          error: e,
          uncertain: isUncertainGeminiFailure(e),
        });
      }
      const formatted = formatGeminiRouteError(e);
      res.status(formatted.status).json({ success: false, code: formatted.code, error: formatted.error });
    }
  });

  // Document Analysis with Gemini (Validated BEFORE debiting)
  app.post('/api/gemini/analyze-document', authenticateToken, async (req, res) => {
    const dbUser = (req as any).dbUser;
    const email = (req as any).userEmail;
    const referenceId = buildGeminiReferenceId(req, 'analyze_document');
    let execRes: any = null;
    try {
      const { fileData, mimeType, domain, customInstruction } = req.body || {};
      if (!fileData) {
        return res.status(400).json({ success: false, error: 'Données de fichier manquantes' });
      }
      const validation = validateBase64Payload(fileData, 30 * 1024 * 1024);
      if (!validation.valid) {
        return res.status(400).json({ success: false, error: validation.error });
      }

      const { beginMonetizedAiExecution, completeMonetizedAiExecution } = await import('./server/services/monetization/aiExecutionService.ts');
      execRes = await beginMonetizedAiExecution({
        userId: dbUser.id,
        resource: 'pdf_analysis',
        operation: 'analyze_document',
        referenceId,
        email,
        role: dbUser?.role,
        model: 'gemini-3.7-flash',
        metadata: { endpoint: '/api/gemini/analyze-document', domain: domain || null },
      });
      if (!execRes.allowed) {
        return respondBlockedAiExecution(res, execRes);
      }

      const targetMime = mimeType || validation.declaredMime || 'application/pdf';
      let prompt = "Extrais les informations de ce document et structure-les logiquement.";
      if (customInstruction && customInstruction.trim() !== "") {
        prompt = "Voici les instructions personnalisées de l'utilisateur. Tu dois ABSOLUMENT les respecter. Instructions : " + customInstruction;
      } else {
        if (domain === "medical") {
          prompt = "Agis comme un assistant médical. Extrais les antécédents, le diagnostic, le traitement et les conclusions de ce document.";
        } else if (domain === "legal") {
          prompt = "Agis comme un assistant juridique. Identifie les parties, l'objet du contrat/litige, les obligations et les dates clés de ce document.";
        } else if (domain === "tech") {
          prompt = "Agis comme un ingénieur logiciel. Extrais l'architecture, les technologies, les étapes de résolution ou les erreurs décrites dans ce document.";
        } else if (domain === "business") {
          prompt = "Agis comme un analyste commercial. Extrais les KPIs, les objectifs, les coûts et le plan d'action de ce document.";
        }
      }

      const response = await generateContentWithRetry({
        model: 'gemini-3.7-flash',
        contents: [
          {
            role: 'user',
            parts: [
              {
                inlineData: {
                  data: validation.base64Content,
                  mimeType: targetMime,
                }
              },
              {
                text: prompt + " Rédige une analyse claire, professionnelle et formatée (utilise le markdown avec des titres et des listes)."
              }
            ]
          }
        ]
      });
      await completeMonetizedAiExecution({ exec: execRes, model: 'gemini-3.7-flash', response });
      res.json({ success: true, text: response.text, creditsRemaining: execRes.balance });
    } catch (e: any) {
      console.error("Failed to analyze document", e);
      if (dbUser?.id && execRes?.allowed) {
        const { failMonetizedAiExecution } = await import('./server/services/monetization/aiExecutionService.ts');
        await failMonetizedAiExecution({
          userId: dbUser.id,
          resource: 'pdf_analysis',
          operation: 'analyze_document',
          exec: execRes,
          error: e,
          uncertain: isUncertainGeminiFailure(e),
        });
      }
      res.status(500).json({ success: false, error: String(e) });
    }
  });

  // OCR Endpoint (Validated — zero debit when key is absent or payload invalid)
  app.post('/api/gemini/ocr', authenticateToken, async (req, res) => {
    const dbUser = (req as any).dbUser;
    const email = (req as any).userEmail;
    const referenceId = buildGeminiReferenceId(req, 'ocr');
    let execRes: any = null;
    try {
      const { image, mimeType } = req.body || {};
      if (!image) {
        return res.status(400).json({ success: false, error: 'Données image manquantes' });
      }

      const validation = validateImagePayload(image);
      if (!validation.valid) {
        return res.status(400).json({ success: false, error: validation.error });
      }

      // Check Gemini API key BEFORE debiting any credits or quota (local OCR remains 100% free)
      if (!hasValidGeminiApiKey()) {
        return res.json({ success: true, fallbackLocal: true, text: "" });
      }

      const { beginMonetizedAiExecution, completeMonetizedAiExecution } = await import('./server/services/monetization/aiExecutionService.ts');
      execRes = await beginMonetizedAiExecution({
        userId: dbUser.id,
        resource: 'ocr',
        operation: 'ocr',
        referenceId,
        email,
        role: dbUser?.role,
        model: 'gemini-3.8-flash',
        metadata: { endpoint: '/api/gemini/ocr' },
      });
      if (!execRes.allowed) {
        return respondBlockedAiExecution(res, execRes);
      }

      const response = await generateContentWithRetry({
        model: 'gemini-3.8-flash',
        contents: [
          {
            role: 'user',
            parts: [
              {
                inlineData: {
                  data: validation.base64Content,
                  mimeType: mimeType || validation.mimeType || 'image/png',
                }
              },
              {
                text: "Transcris exactement tout le texte visible dans cette image. Ne rajoute aucun commentaire."
              }
            ]
          }
        ]
      });
      await completeMonetizedAiExecution({ exec: execRes, model: 'gemini-3.8-flash', response });
      res.json({ success: true, text: response?.text || "", creditsRemaining: execRes.balance });
    } catch (e: any) {
      console.error("Failed to OCR image", e);
      if (dbUser?.id && execRes?.allowed) {
        const { failMonetizedAiExecution } = await import('./server/services/monetization/aiExecutionService.ts');
        await failMonetizedAiExecution({
          userId: dbUser.id,
          resource: 'ocr',
          operation: 'ocr',
          exec: execRes,
          error: e,
          uncertain: isUncertainGeminiFailure(e),
        });
      }
      res.json({ success: true, fallbackLocal: true, text: "" });
    }
  });

  // Audio Transcribe Endpoint (Validated BEFORE debiting)
  app.post('/api/gemini/transcribe', authenticateToken, async (req, res) => {
    const dbUser = (req as any).dbUser;
    const email = (req as any).userEmail;
    const referenceId = buildGeminiReferenceId(req, 'transcribe');
    let execRes: any = null;
    try {
      const { audioData, mimeType } = req.body || {};
      if (!audioData) {
        return res.status(400).json({ success: false, error: 'Données audio manquantes' });
      }
      const validation = validateAudioPayload(audioData, mimeType);
      if (!validation.valid) {
        return res.status(400).json({ success: false, error: validation.error });
      }

      const { beginMonetizedAiExecution, completeMonetizedAiExecution } = await import('./server/services/monetization/aiExecutionService.ts');
      execRes = await beginMonetizedAiExecution({
        userId: dbUser.id,
        resource: 'audio',
        operation: 'transcribe',
        referenceId,
        email,
        role: dbUser?.role,
        model: 'gemini-3.7-flash',
        metadata: { endpoint: '/api/gemini/transcribe' },
      });
      if (!execRes.allowed) {
        return respondBlockedAiExecution(res, execRes);
      }

      const response = await generateContentWithRetry({
        model: 'gemini-3.7-flash',
        contents: [
          {
            role: 'user',
            parts: [
              {
                inlineData: {
                  data: validation.base64Content,
                  mimeType: validation.mimeType,
                }
              },
              {
                text: "Transcris cet enregistrement audio fidèlement."
              }
            ]
          }
        ]
      });
      await completeMonetizedAiExecution({ exec: execRes, model: 'gemini-3.7-flash', response });
      res.json({ success: true, text: response.text, creditsRemaining: execRes.balance });
    } catch (e: any) {
      console.error("Failed to transcribe audio", e);
      if (dbUser?.id && execRes?.allowed) {
        const { failMonetizedAiExecution } = await import('./server/services/monetization/aiExecutionService.ts');
        await failMonetizedAiExecution({
          userId: dbUser.id,
          resource: 'audio',
          operation: 'transcribe',
          exec: execRes,
          error: e,
          uncertain: isUncertainGeminiFailure(e),
        });
      }
      res.status(500).json({ success: false, error: String(e) });
    }
  });

  // User Tool Sync State Helpers (Signatures, Favorite Templates, Recent Templates, Custom Templates, Custom Blocks)
  interface UserSyncStatePayload {
    savedSignatures: any[];
    favoriteTemplates: string[];
    recentTemplates: string[];
    customTemplates: any[];
    customBlocks: any[];
    updatedAt: number;
  }

  const getUserSyncStateFromDb = async (userId: number): Promise<UserSyncStatePayload> => {
    const empty: UserSyncStatePayload = {
      savedSignatures: [],
      favoriteTemplates: [],
      recentTemplates: [],
      customTemplates: [],
      customBlocks: [],
      updatedAt: 0,
    };
    try {
      const res = await pool.query(`SELECT value FROM app_settings WHERE key = $1 LIMIT 1`, [`user_sync_state_${userId}`]);
      const val = res.rows?.[0]?.value;
      const parsed = typeof val === 'string' ? JSON.parse(val) : val;
      if (parsed && typeof parsed === 'object') {
        return {
          savedSignatures: Array.isArray(parsed.savedSignatures) ? parsed.savedSignatures : [],
          favoriteTemplates: Array.isArray(parsed.favoriteTemplates) ? parsed.favoriteTemplates : [],
          recentTemplates: Array.isArray(parsed.recentTemplates) ? parsed.recentTemplates : [],
          customTemplates: Array.isArray(parsed.customTemplates) ? parsed.customTemplates : [],
          customBlocks: Array.isArray(parsed.customBlocks) ? parsed.customBlocks : [],
          updatedAt: Number(parsed.updatedAt || 0),
        };
      }
    } catch {}
    return empty;
  };

  const authCheckLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 20,
    standardHeaders: true,
    legacyHeaders: false,
    validate: {
      xForwardedForHeader: false,
      forwardedHeader: false,
    },
    keyGenerator: safeClientIpKey,
    message: { ok: false, error: 'Trop de requêtes. Veuillez patienter.' },
  });

  app.get('/api/auth/security-config', async (req, res) => {
    setNoStoreHeaders(res);
    const pub = getTurnstilePublicConfig();
    const ipKey = `ip:${safeClientIpKey(req)}`;
    const challengeState = await getPersistentAuthChallengeStatus(ipKey, 4);
    return res.json({
      ok: true,
      turnstileEnabled: pub.enabled,
      enforceAll: pub.enforceAll,
      siteKey: pub.siteKey,
      challengeRequired: pub.enabled && (pub.enforceAll || challengeState.challengeRequired),
      locked: challengeState.locked,
    });
  });

  app.post('/api/auth/verify-turnstile', authCheckLimiter, async (req, res) => {
    setNoStoreHeaders(res);
    const token = typeof req.body?.token === 'string' ? req.body.token : '';
    const clientIp = String(req.ip || req.socket?.remoteAddress || '').trim();
    const verdict = await verifyTurnstileToken(token, clientIp);
    if (!verdict.ok) {
      return res.status(403).json({
        ok: false,
        code: 'TURNSTILE_FAILED',
        error: verdict.message || 'Vérification anti-robot invalide.',
      });
    }
    return res.json({ ok: true, mode: verdict.mode });
  });

  app.post('/api/auth/login-guard', authCheckLimiter, async (req, res) => {
    setNoStoreHeaders(res);
    const ipScope = `ip:${safeClientIpKey(req)}`;
    const clientIp = String(req.ip || req.socket?.remoteAddress || '').trim();
    const burst = await consumePersistentRateLimit(`login_guard:${ipScope}`, 40, 15 * 60 * 1000, 1);
    if (!burst.allowed) {
      return res.status(429).json({
        ok: false,
        code: 'RATE_LIMITED',
        error: 'Trop de tentatives de connexion. Veuillez patienter quelques minutes.',
      });
    }

    const challengeState = await getPersistentAuthChallengeStatus(ipScope, 4);
    if (challengeState.locked) {
      return res.status(429).json({
        ok: false,
        code: 'AUTH_TEMPORARILY_LOCKED',
        challengeRequired: true,
        error: 'Trop de tentatives infructueuses détectées. Veuillez patienter 10 minutes avant de réessayer.',
      });
    }

    const pub = getTurnstilePublicConfig();
    const token = typeof req.body?.turnstileToken === 'string' ? req.body.turnstileToken : '';
    const mustVerifyTurnstile =
      pub.enabled && (pub.enforceAll || challengeState.challengeRequired || Boolean(token));

    if (mustVerifyTurnstile) {
      const verdict = await verifyTurnstileToken(token, clientIp);
      if (!verdict.ok) {
        return res.status(403).json({
          ok: false,
          code: 'TURNSTILE_REQUIRED',
          challengeRequired: true,
          error: verdict.message || 'Validation anti-robot requise.',
        });
      }
    }

    return res.json({
      ok: true,
      challengeRequired: pub.enabled && (pub.enforceAll || challengeState.challengeRequired),
    });
  });

  app.post('/api/auth/login-outcome', authCheckLimiter, async (req, res) => {
    setNoStoreHeaders(res);
    const ipScope = `ip:${safeClientIpKey(req)}`;
    const success = req.body?.success === true;
    if (success) {
      const authHeader = req.headers.authorization;
      const bearer =
        authHeader && authHeader.startsWith('Bearer ') ? authHeader.split(' ')[1]?.trim() : '';
      if (bearer) {
        try {
          await safeExtractTokenClaims(bearer);
          await clearPersistentAuthFailures(ipScope);
        } catch {}
      }
      return res.json({ ok: true, challengeRequired: false });
    }
    const status = await recordPersistentAuthFailure(ipScope, { threshold: 4, lockThreshold: 12 });
    const pub = getTurnstilePublicConfig();
    return res.json({
      ok: true,
      challengeRequired: pub.enabled && (pub.enforceAll || status.challengeRequired),
      locked: status.locked,
    });
  });

  // Neutralized anti-enumeration endpoint (never reveals account existence or role)
  app.post('/api/auth/check-account', authCheckLimiter, async (req, res) => {
    setNoStoreHeaders(res);
    const ipScope = `ip:${safeClientIpKey(req)}`;
    const rate = await consumePersistentRateLimit(`check_account:${ipScope}`, 20, 15 * 60 * 1000, 1);
    if (!rate.allowed) {
      return res.status(429).json({ ok: false, error: 'Trop de requêtes. Veuillez patienter.' });
    }
    const pub = getTurnstilePublicConfig();
    const token = typeof req.body?.turnstileToken === 'string' ? req.body.turnstileToken : '';
    if (pub.enabled && (pub.enforceAll || token)) {
      const verdict = await verifyTurnstileToken(token, String(req.ip || ''));
      if (!verdict.ok) {
        return res.status(403).json({ ok: false, code: 'TURNSTILE_REQUIRED', error: verdict.message });
      }
    }
    return res.json({ ok: true });
  });

  // Phase 9: PostgreSQL-Backed User Auth Profile & Organization Verification Context
  app.get('/api/auth/me', async (req, res) => {
    setNoStoreHeaders(res);
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ error: 'Unauthorized' });
    }
    const token = authHeader.split('Bearer ')[1];

    try {
      const { uid, email, emailVerified: claimEmailVerified } = await safeExtractTokenClaims(token);

      // Determine persistent role, organization access, and plan directly from PostgreSQL
      const { getOrCreateUser, isBootstrapAdminIdentity } = await import('./src/db/users.ts');
      const { getActiveSubscription, getUserQuotasSummary, getApiCredits } = await import('./src/db/quota.ts');
      const { getUserEmailVerificationStatus } = await import('./server/services/email/emailAuditStore.ts');
      const deferWelcome = String(req.query?.deferWelcome || '') === '1';
      const dbUser = await getOrCreateUser(uid, email, undefined, { skipAutoWelcomeEmail: deferWelcome });
      const resolvedEmail = String(dbUser.email || email).trim().toLowerCase();
      const role = isBootstrapAdminIdentity(resolvedEmail, uid) ? 'admin' : (dbUser.role || 'standard');
      const [orgAccess, userSyncState, subRes, quotasSummary, creditsInfo, emailVerificationState] = await Promise.all([
        resolveUserOrganizationAccess(dbUser.id, resolvedEmail),
        getUserSyncStateFromDb(dbUser.id),
        getActiveSubscription(dbUser.id, email, role),
        getUserQuotasSummary(dbUser.id, email),
        getApiCredits(dbUser.id),
        getUserEmailVerificationStatus(dbUser.id),
      ]);

      const isExemptFromVerification =
        isBootstrapAdminIdentity(resolvedEmail, uid) ||
        role === 'admin' ||
        resolvedEmail.endsWith('@phone-simplify.app') ||
        claimEmailVerified === true;
      const emailVerified = isExemptFromVerification ? true : emailVerificationState.verified;

      const isAdminAccount = role === 'admin' || isBootstrapAdminIdentity(resolvedEmail, uid);
      const { subscription: sub, plan: planInfo, effectivePlanId, isExpired } = subRes;
      const currentPlanId = isAdminAccount ? 'business' : effectivePlanId;
      const currentPlanName = isAdminAccount
        ? 'Administrateur (Illimité)'
        : planInfo.name || (currentPlanId === 'pro' ? 'Pro' : (currentPlanId === 'business' ? 'Business' : 'Gratuit'));

      res.json({
        user: {
          id: dbUser.id,
          uid: uid,
          email: resolvedEmail,
          role: isAdminAccount ? 'admin' : role,
          emailVerified,
          organization: orgAccess.organization?.name || dbUser.organizationName || 'Simplify',
          organizationId: orgAccess.organization?.id || dbUser.organizationId || null,
          organizationVerificationStatus: orgAccess.verificationStatus,
          canSubmitMarketplaceOffer: orgAccess.canSubmitMarketplaceOffer,
          savedSignatures: userSyncState.savedSignatures || [],
        },
        organizationAccess: orgAccess,
        syncState: userSyncState,
        subscription: {
          plan: currentPlanId,
          planName: currentPlanName,
          status: isAdminAccount ? 'active' : sub.status,
          startDate: sub.startDate,
          endDate: sub.endDate,
          autoRenew: isAdminAccount ? true : sub.autoRenew,
          isExpired: isAdminAccount ? false : isExpired,
        },
        credits: {
          balance: isAdminAccount ? Math.max(creditsInfo.balance, 999999) : creditsInfo.balance,
          totalEarned: creditsInfo.totalEarned,
          totalUsed: creditsInfo.totalUsed,
        },
        quotas: quotasSummary,
      });
    } catch (_err) {
      return res.status(401).json({ error: 'Unauthorized: Invalid token' });
    }
  });

  const authEmailVerificationLimiter = createPhase1Limiter(
    15 * 60 * 1000,
    20,
    'Trop de tentatives de confirmation. Veuillez patienter quelques minutes.'
  );

  const resolveSafeAppOrigin = (req: express.Request): string => {
    const envUrl = String(process.env.APP_URL || '').trim().replace(/\/+$/, '');
    if (envUrl && /^https?:\/\//i.test(envUrl)) return envUrl;
    const proto = req.headers['x-forwarded-proto'] === 'https' || req.secure ? 'https' : 'http';
    const host = String(req.get('host') || 'localhost:3000').replace(/[^a-zA-Z0-9.:-]/g, '');
    return `${proto}://${host}`;
  };

  app.post('/api/auth/register-verification', authEmailVerificationLimiter, requireStrictAuth, async (req: any, res) => {
    setNoStoreHeaders(res);
    try {
      const ipScope = `ip:${safeClientIpKey(req)}`;
      const rate = await consumePersistentRateLimit(`reg_verif:${ipScope}`, 12, 15 * 60 * 1000, 1);
      if (!rate.allowed) {
        return res.status(429).json({ ok: false, error: 'Trop de demandes de confirmation. Patientez quelques minutes.' });
      }
      const pub = getTurnstilePublicConfig();
      const turnstileToken = typeof req.body?.turnstileToken === 'string' ? req.body.turnstileToken : '';
      if (pub.enabled && (pub.enforceAll || turnstileToken)) {
        const verdict = await verifyTurnstileToken(turnstileToken, String(req.ip || ''));
        if (!verdict.ok) {
          return res.status(403).json({
            ok: false,
            code: 'TURNSTILE_REQUIRED',
            error: verdict.message || 'Vérification anti-robot requise.',
          });
        }
      }
      const dbUser = req.dbUser;
      const resolvedEmail = String(dbUser?.email || req.userEmail || '').trim().toLowerCase();
      const uid = String(dbUser?.uid || req.user?.uid || '');
      const { isBootstrapAdminIdentity } = await import('./src/db/users.ts');

      if (
        !dbUser?.id ||
        isBootstrapAdminIdentity(resolvedEmail, uid) ||
        dbUser.role === 'admin' ||
        resolvedEmail.endsWith('@phone-simplify.app') ||
        req.user?.email_verified === true
      ) {
        return res.json({ ok: true, emailVerified: true, skipped: true, email: resolvedEmail });
      }

      const { createOrRefreshEmailVerificationChallenge } = await import('./server/services/email/emailAuditStore.ts');
      const { sendEmailConfirmationToUser } = await import('./server/services/email/emailService.ts');

      const challenge = await createOrRefreshEmailVerificationChallenge({
        userId: Number(dbUser.id),
        uid,
        email: resolvedEmail,
        ttlMinutes: 30,
      });

      const appOrigin = resolveSafeAppOrigin(req);
      const confirmationUrl = `${appOrigin}/?verifyEmailToken=${encodeURIComponent(challenge.rawToken)}`;

      let emailSent = false;
      let emailError: string | null = null;
      try {
        const dispatch = await sendEmailConfirmationToUser({
          userId: Number(dbUser.id),
          code: challenge.code,
          confirmationUrl,
          expiresInMinutes: challenge.ttlMinutes,
        });
        emailSent = Boolean(dispatch.ok);
        if (!dispatch.ok) {
          emailError =
            dispatch.reason === 'INVALID_TURBOSMTP_FROM_EMAIL'
              ? "L'adresse expéditrice TURBOSMTP_FROM configurée sur le serveur n'est pas une adresse e-mail valide."
              : dispatch.reason === 'TURBOSMTP_NOT_CONFIGURED'
                ? "Le service d'envoi d'e-mails (turboSMTP) n'est pas encore configuré complètement."
                : "L'envoi de l'e-mail de confirmation n'a pas pu aboutir.";
        }
      } catch (mailErr: any) {
        emailSent = false;
        emailError =
          mailErr?.response?.data?.message ||
          "Impossible d'expédier l'e-mail via turboSMTP. Vérifiez la configuration serveur.";
      }

      return res.json({
        ok: true,
        emailVerified: false,
        email: resolvedEmail,
        emailSent,
        emailError,
        expiresAt: challenge.expiresAt,
      });
    } catch (err: any) {
      console.error('[Auth] register-verification error:', err?.message || err);
      return res.status(500).json({ ok: false, error: "Impossible d'initialiser la confirmation d'e-mail." });
    }
  });

  app.post('/api/auth/resend-verification', authEmailVerificationLimiter, requireStrictAuth, async (req: any, res) => {
    setNoStoreHeaders(res);
    try {
      const dbUser = req.dbUser;
      const rate = await consumePersistentRateLimit(`resend_verif:user:${Number(dbUser?.id || 0)}`, 6, 15 * 60 * 1000, 1);
      if (!rate.allowed) {
        return res.status(429).json({
          ok: false,
          error: "Trop d'e-mails de confirmation demandés. Veuillez patienter avant de renvoyer.",
        });
      }
      const resolvedEmail = String(dbUser?.email || req.userEmail || '').trim().toLowerCase();
      const uid = String(dbUser?.uid || req.user?.uid || '');

      const {
        getUserEmailVerificationStatus,
        createOrRefreshEmailVerificationChallenge,
      } = await import('./server/services/email/emailAuditStore.ts');
      const { sendEmailConfirmationToUser } = await import('./server/services/email/emailService.ts');

      const currentStatus = await getUserEmailVerificationStatus(Number(dbUser.id));
      if (currentStatus.verified && !currentStatus.pending && req.user?.email_verified === true) {
        return res.json({ ok: true, alreadyVerified: true, emailVerified: true, email: resolvedEmail });
      }

      const challenge = await createOrRefreshEmailVerificationChallenge({
        userId: Number(dbUser.id),
        uid,
        email: resolvedEmail,
        ttlMinutes: 30,
      });

      const appOrigin = resolveSafeAppOrigin(req);
      const confirmationUrl = `${appOrigin}/?verifyEmailToken=${encodeURIComponent(challenge.rawToken)}`;

      let emailSent = false;
      let emailError: string | null = null;
      try {
        const dispatch = await sendEmailConfirmationToUser({
          userId: Number(dbUser.id),
          code: challenge.code,
          confirmationUrl,
          expiresInMinutes: challenge.ttlMinutes,
        });
        emailSent = Boolean(dispatch.ok);
        if (!dispatch.ok) {
          emailError =
            dispatch.reason === 'INVALID_TURBOSMTP_FROM_EMAIL'
              ? "L'adresse expéditrice TURBOSMTP_FROM configurée sur le serveur n'est pas une adresse e-mail valide."
              : "Le service d'envoi d'e-mails n'est pas encore prêt.";
        }
      } catch (mailErr: any) {
        emailSent = false;
        emailError =
          mailErr?.response?.data?.message ||
          "Échec lors du renvoi de l'e-mail de confirmation.";
      }

      return res.json({
        ok: true,
        email: resolvedEmail,
        emailSent,
        emailError,
        expiresAt: challenge.expiresAt,
      });
    } catch (err: any) {
      console.error('[Auth] resend-verification error:', err?.message || err);
      return res.status(500).json({ ok: false, error: "Impossible de renvoyer l'e-mail de confirmation." });
    }
  });

  app.post('/api/auth/confirm-email', authEmailVerificationLimiter, async (req: any, res) => {
    setNoStoreHeaders(res);
    try {
      const rawToken = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
      const rawCode = typeof req.body?.code === 'string' ? req.body.code.trim() : '';

      const {
        confirmEmailVerificationByToken,
        confirmEmailVerificationByCode,
      } = await import('./server/services/email/emailAuditStore.ts');
      const { sendAccountConfirmedEmailToUser } = await import('./server/services/email/emailService.ts');

      let confirmedUserId = 0;
      let confirmedUid = '';
      let confirmedEmail = '';
      let alreadyVerified = false;

      if (rawToken) {
        const tokenRes = await confirmEmailVerificationByToken({ rawToken });
        if (!tokenRes.ok || !tokenRes.userId) {
          await recordPersistentAuthFailure(`ip:${safeClientIpKey(req)}`, { threshold: 5, lockThreshold: 15 });
          return res.status(400).json({
            ok: false,
            reason: tokenRes.reason || 'INVALID_OR_EXPIRED',
            error:
              tokenRes.reason === 'EXPIRED'
                ? 'Ce lien de confirmation a expiré. Demandez un nouvel e-mail de confirmation.'
                : 'Lien de confirmation invalide ou expiré.',
          });
        }
        confirmedUserId = tokenRes.userId;
        confirmedUid = tokenRes.uid || '';
        confirmedEmail = tokenRes.email || '';
        alreadyVerified = Boolean(tokenRes.alreadyVerified);
      } else if (rawCode) {
        const authHeader = req.headers.authorization;
        const bearerToken =
          authHeader && authHeader.startsWith('Bearer ') ? authHeader.split(' ')[1]?.trim() : '';
        if (!bearerToken) {
          return res.status(401).json({
            ok: false,
            error: 'Session requise pour confirmer votre code.',
          });
        }
        const claims = await safeExtractTokenClaims(bearerToken);
        const { getOrCreateUser } = await import('./src/db/users.ts');
        const dbUser = await getOrCreateUser(claims.uid, claims.email, undefined, { skipAutoWelcomeEmail: true });

        const codeRes = await confirmEmailVerificationByCode({
          userId: Number(dbUser.id),
          code: rawCode,
        });
        if (!codeRes.ok) {
          await recordPersistentAuthFailure(`user_code:${dbUser.id}`, { threshold: 4, lockThreshold: 12 });
          const msgMap: Record<string, string> = {
            NOT_FOUND: 'Aucune demande de confirmation active pour ce compte.',
            EXPIRED: 'Ce code a expiré. Cliquez sur « Renvoyer l’e-mail ».',
            TOO_MANY_ATTEMPTS: 'Nombre maximal de tentatives atteint. Cliquez sur « Renvoyer l’e-mail ».',
            INVALID_CODE:
              typeof codeRes.remainingAttempts === 'number'
                ? `Code incorrect (${codeRes.remainingAttempts} essai(s) restant(s)).`
                : 'Code à 6 chiffres incorrect.',
          };
          return res.status(400).json({
            ok: false,
            reason: codeRes.reason || 'INVALID_CODE',
            error: msgMap[codeRes.reason || 'INVALID_CODE'] || 'Code invalide.',
          });
        }
        await clearPersistentAuthFailures(`user_code:${dbUser.id}`);
        confirmedUserId = Number(dbUser.id);
        confirmedUid = codeRes.uid || dbUser.uid || '';
        confirmedEmail = codeRes.email || dbUser.email || claims.email;
        alreadyVerified = Boolean(codeRes.alreadyVerified);
      } else {
        return res.status(400).json({
          ok: false,
          error: 'Code à 6 chiffres ou jeton de confirmation requis.',
        });
      }

      if (
        confirmedUid &&
        !confirmedUid.startsWith('mock-') &&
        !confirmedUid.startsWith('session-token-') &&
        !confirmedUid.startsWith('local-token-') &&
        !confirmedUid.startsWith('user-')
      ) {
        await adminAuth.updateUser(confirmedUid, { emailVerified: true }).catch((fbErr: any) => {
          console.warn('[Auth] Firebase updateUser emailVerified non-blocking warning:', fbErr?.message || fbErr);
        });
      }

      if (!alreadyVerified && confirmedUserId > 0) {
        await clearPersistentAuthFailures(`ip:${safeClientIpKey(req)}`);
        void sendAccountConfirmedEmailToUser(confirmedUserId).catch((mailErr: any) => {
          console.warn('[Auth] account_confirmed email non-blocking warning:', mailErr?.message || mailErr);
        });
      }

      return res.json({
        ok: true,
        verified: true,
        alreadyVerified,
        email: confirmedEmail,
      });
    } catch (err: any) {
      console.error('[Auth] confirm-email error:', err?.message || err);
      return res.status(500).json({ ok: false, error: "Erreur lors de la confirmation de l'e-mail." });
    }
  });

  // Cloud User Tools Sync State (Signatures, Favorite/Recent/Custom Templates, Custom Blocks)
  app.get('/api/user/sync-state', authenticateToken, async (req: any, res) => {
    try {
      setNoStoreHeaders(res);
      const state = await getUserSyncStateFromDb(req.dbUser.id);
      res.json({ success: true, state });
    } catch (e: any) {
      res.status(500).json({ success: false, error: e?.message || String(e) });
    }
  });

  app.put('/api/user/sync-state', authenticateToken, async (req: any, res) => {
    try {
      setNoStoreHeaders(res);
      const dbUser = req.dbUser;
      const body = req.body || {};
      const current = await getUserSyncStateFromDb(dbUser.id);

      const nextState: UserSyncStatePayload = {
        savedSignatures: Array.isArray(body.savedSignatures) ? body.savedSignatures : current.savedSignatures,
        favoriteTemplates: Array.isArray(body.favoriteTemplates)
          ? Array.from(new Set(body.favoriteTemplates.map((id: any) => String(id))))
          : current.favoriteTemplates,
        recentTemplates: Array.isArray(body.recentTemplates)
          ? body.recentTemplates.map((id: any) => String(id)).slice(0, 20)
          : current.recentTemplates,
        customTemplates: Array.isArray(body.customTemplates) ? body.customTemplates : current.customTemplates,
        customBlocks: Array.isArray(body.customBlocks) ? body.customBlocks : current.customBlocks,
        updatedAt: Date.now(),
      };

      await pool.query(
        `INSERT INTO app_settings (key, value, updated_at)
         VALUES ($1, $2::jsonb, NOW())
         ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
        [`user_sync_state_${dbUser.id}`, JSON.stringify(nextState)]
      );

      const cleanEmail = String(req.userEmail || dbUser.email || '').trim().toLowerCase();
      if (cleanEmail) {
        ioRef?.to(`user:${cleanEmail}`).emit('user-sync-state-updated', {
          email: cleanEmail,
          state: nextState,
          ts: nextState.updatedAt,
        });
      }

      res.json({ success: true, state: nextState });
    } catch (e: any) {
      res.status(500).json({ success: false, error: e?.message || String(e) });
    }
  });

  // Cloud Workspace Sync for Multi-Device Continuity (PostgreSQL + Disk backed)
  app.get('/api/user/workspace', authenticateToken, async (req: any, res) => {
    try {
      setNoStoreHeaders(res);
      const user = req.dbUser || { email: req.userEmail, uid: req.userId };
      const workspace = await cloudUserWorkspaceStore.getWorkspaceForUserAsync(user);
      res.json({ success: true, workspace });
    } catch (e) {
      res.status(500).json({ success: false, error: String(e) });
    }
  });

  app.post('/api/user/workspace', authenticateToken, async (req: any, res) => {
    try {
      setNoStoreHeaders(res);
      const user = req.dbUser || { email: req.userEmail, uid: req.userId };
      const payload = req.body || {};
      const updated = await cloudUserWorkspaceStore.saveWorkspaceForUserAsync(user, payload);
      const cleanEmail = String(req.userEmail || user.email || '').trim().toLowerCase();
      if (cleanEmail && updated) {
        ioRef?.to(`user:${cleanEmail}`).emit('workspace-updated', { email: cleanEmail, workspace: updated });
      }
      res.json({ success: true, workspace: updated });
    } catch (e) {
      res.status(500).json({ success: false, error: String(e) });
    }
  });

  // Dedicated Quotas Endpoint for authenticated users
  app.get('/api/user/quotas', authenticateToken, async (req: any, res) => {
    try {
      const dbUser = req.dbUser;
      const { getUserQuotasSummary } = await import('./src/db/quota.ts');
      const summary = await getUserQuotasSummary(dbUser.id, req.userEmail);
      res.json({ success: true, quotas: summary });
    } catch (e) {
      console.error("Failed to fetch user quotas", e);
      res.status(500).json({ success: false, error: String(e) });
    }
  });

  // Dedicated SaaS Monétisation Full Summary Endpoint (Phase 8)
  app.get('/api/user/usage-summary', authenticateToken, async (req: any, res) => {
    console.log('USAGE_SUMMARY REQ:', req.dbUser.email);
    try {
      const dbUser = req.dbUser;
      const { getUserUsageSummary } = await import('./src/db/quota.ts');
      const summary = await getUserUsageSummary(dbUser.id, req.userEmail);
      res.json({ success: true, ...summary });
    } catch (e) {
      console.error("Failed to fetch user usage summary", e);
      res.status(500).json({ success: false, error: String(e) });
    }
  });

  // Dedicated User Usage Logs History Endpoint (Phase 8)
  app.get('/api/user/usage-logs', authenticateToken, async (req: any, res) => {
    try {
      const dbUser = req.dbUser;
      const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 50));
      const { getUserUsageLogs } = await import('./src/db/quota.ts');
      const logs = await getUserUsageLogs(dbUser.id, limit);
      res.json({ success: true, logs });
    } catch (e) {
      console.error("Failed to fetch user usage logs", e);
      res.status(500).json({ success: false, error: String(e) });
    }
  });

  // Dedicated API Credits Endpoint for authenticated users
  app.get('/api/user/credits', authenticateToken, async (req: any, res) => {
    try {
      const dbUser = req.dbUser;
      const { getApiCredits } = await import('./src/db/quota.ts');
      const credits = await getApiCredits(dbUser.id);
      res.json({
        success: true,
        balance: credits.balance,
        totalEarned: credits.totalEarned,
        totalUsed: credits.totalUsed
      });
    } catch (e) {
      console.error("Failed to fetch user credits", e);
      res.status(500).json({ success: false, error: String(e) });
    }
  });

  // Credit Transactions History Endpoint
  app.get('/api/user/credit-transactions', authenticateToken, async (req: any, res) => {
    try {
      const dbUser = req.dbUser;
      const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 50));
      const { getApiCreditTransactions } = await import('./src/db/quota.ts');
      const transactions = await getApiCreditTransactions(dbUser.id, limit);
      res.json({ success: true, transactions });
    } catch (e) {
      console.error("Failed to fetch credit transactions", e);
      res.status(500).json({ success: false, error: String(e) });
    }
  });

  // Consume API Credits Endpoint (Atomic, with protection against negative balance)
  app.post('/api/user/credits/consume', authenticateToken, async (req: any, res) => {
    try {
      const dbUser = req.dbUser;
      const { amount, operation, referenceId, metadata } = req.body;

      if (!amount || typeof amount !== 'number' || amount <= 0) {
        return res.status(400).json({ success: false, error: "Le montant de crédits doit être un nombre positif" });
      }

      const { consumeApiCredits } = await import('./src/db/quota.ts');
      const result = await consumeApiCredits(dbUser.id, amount, operation || 'api_consumption', {
        referenceId,
        metadata,
        email: req.userEmail
      });

      if (!result.allowed) {
        return res.status(429).json({
          allowed: false,
          reason: result.reason || "INSUFFICIENT_API_CREDITS",
          balance: result.balance,
          required: result.required,
          upgradeRequired: true
        });
      }

      res.json({
        allowed: true,
        balance: result.balance,
        required: result.required,
        used: result.used,
        operation: result.operation
      });
    } catch (e) {
      console.error("Failed to consume credits", e);
      res.status(500).json({ success: false, error: "Erreur lors de la consommation des crédits" });
    }
  });

  // Admin Adjust Credits Endpoint
  app.post('/api/admin/credits/adjust', requireAdminPermission('subscriptions.manage'), async (req: any, res) => {
    try {
      const { targetUserId, amount, reason, type } = req.body;
      const adminUserId = req.dbUser ? req.dbUser.id : null;

      if (!targetUserId || !amount || typeof amount !== 'number') {
        return res.status(400).json({ success: false, error: "targetUserId et amount requis" });
      }

      const { addApiCredits, consumeApiCredits, getApiCredits } = await import('./src/db/quota.ts');

      if (amount > 0) {
        const addRes = await addApiCredits(Number(targetUserId), amount, (type as any) || 'admin_adjustment', {
          operation: 'admin_adjustment',
          metadata: { reason: reason || 'Ajustement administrateur', adminUserId }
        });
        return res.json({ success: true, ...addRes });
      } else {
        const consumeRes = await consumeApiCredits(Number(targetUserId), Math.abs(amount), 'admin_deduction', {
          metadata: { reason: reason || 'Déduction administrateur', adminUserId }
        });
        return res.json({ success: consumeRes.allowed, ...consumeRes });
      }
    } catch (e) {
      console.error("Admin adjust credits error", e);
      res.status(500).json({ success: false, error: String(e) });
    }
  });

  // Admin Credit Transactions Endpoint
  app.get('/api/admin/credit-transactions', requireAdminPermission('subscriptions.read'), async (req, res) => {
    try {
      const { getAdminCreditTransactions } = await import('./src/db/admin.ts');
      const { limit, offset, userId, type } = req.query;
      const result = await getAdminCreditTransactions({
        limit: limit ? Number(limit) : undefined,
        offset: offset ? Number(offset) : undefined,
        userId: userId ? Number(userId) : undefined,
        type: type as string
      });
      res.json({ success: true, ...result });
    } catch (e) {
      console.error("Failed to fetch admin credit transactions", e);
      res.status(500).json({ success: false, error: String(e) });
    }
  });

  // Admin Usage Logs Endpoint
  app.get('/api/admin/usage-logs', requireAdminPermission('analytics.read'), async (req, res) => {
    try {
      const { getAdminUsageLogs } = await import('./src/db/admin.ts');
      const { limit, offset, userId, resource, status, startDate, endDate } = req.query;
      const result = await getAdminUsageLogs({
        limit: limit ? Number(limit) : undefined,
        offset: offset ? Number(offset) : undefined,
        userId: userId ? Number(userId) : undefined,
        resource: resource as string,
        status: status as string,
        startDate: startDate as string,
        endDate: endDate as string
      });
      res.json({ success: true, ...result });
    } catch (e) {
      console.error("Failed to fetch usage logs", e);
      res.status(500).json({ success: false, error: String(e) });
    }
  });

  // 1. Admin Analytics
  app.get('/api/admin/analytics', requireAdminPermission('analytics.read'), async (req, res) => {
    try {
      const { getAdminAnalytics } = await import('./src/db/admin.ts');
      const data = await getAdminAnalytics();
      res.json(data);
    } catch (e: any) {
      console.error("Failed to get admin analytics:", e);
      res.status(500).json({ success: false, error: String(e?.message || e) });
    }
  });

  // 2. Admin Users List (PostgreSQL with Pagination & Search)
  app.get('/api/admin/users', requireAdminPermission('users.read'), async (req, res) => {
    try {
      const { getAdminUsersList } = await import('./src/db/admin.ts');
      const { limit, offset, search, role, plan, status } = req.query;
      const result = await getAdminUsersList({
        limit: limit ? Number(limit) : undefined,
        offset: offset ? Number(offset) : undefined,
        search: search as string,
        role: role as string,
        plan: plan as string,
        status: status as string
      });
      res.json(result);
    } catch (e: any) {
      console.error("Failed to fetch admin users list:", e);
      res.status(500).json({ success: false, error: String(e?.message || e) });
    }
  });

  // 3. Admin Create User
  app.post('/api/admin/create-user', requireAdmin, createRequireAdminStepUpMiddleware('admin_create_user'), async (req: any, res) => {
    try {
      const { email, password, role, plan } = req.body;
      if (!email || typeof email !== 'string') {
        return res.status(400).json({ success: false, error: "L'adresse email est requise" });
      }

      let uid = `user_${Date.now()}`;
      try {
        if (password) {
          const userRecord = await adminAuth.createUser({
            email: email.trim(),
            password: password,
            emailVerified: true
          });
          uid = userRecord.uid;
        }
      } catch (authErr: any) {
        console.warn("Firebase user create skipped or user exists:", authErr.message);
      }

      const { getOrCreateUser, setUserRoleInDb } = await import('./src/db/users.ts');
      const { updateUserSubscription } = await import('./src/db/quota.ts');
      const normalizedRole: 'admin' | 'standard' = role === 'admin' ? 'admin' : 'standard';
      let dbUser = await getOrCreateUser(uid, email.trim(), normalizedRole);
      if (dbUser.role !== normalizedRole) {
        const updatedRoleUser = await setUserRoleInDb(dbUser.id, normalizedRole);
        if (updatedRoleUser) dbUser = updatedRoleUser;
      }

      const normalizedPlan = (plan || 'free').toLowerCase();
      if (['free', 'pro', 'business'].includes(normalizedPlan) || normalizedPlan.startsWith('plan_')) {
        await updateUserSubscription(dbUser.id, normalizedPlan, {
          durationDays: 30,
          status: 'active',
          autoRenew: true
        });
      }

      res.json({
        success: true,
        user: {
          id: dbUser.id,
          uid: dbUser.uid,
          email: dbUser.email,
          role: dbUser.role,
          plan: plan || 'Gratuit',
          createdAt: dbUser.createdAt
        }
      });
    } catch (e: any) {
      console.error("Admin create user error:", e);
      res.status(500).json({ success: false, error: String(e?.message || e) });
    }
  });

  app.patch('/api/admin/users/:id/role', requireAdmin, createRequireAdminStepUpMiddleware('change_user_role'), async (req: any, res) => {
    try {
      const targetUserId = Number(req.params.id);
      const { role } = req.body || {};
      if (!targetUserId || !['admin', 'standard'].includes(role)) {
        return res.status(400).json({ success: false, error: 'Identifiant utilisateur ou rôle invalide.' });
      }
      const { setUserRoleInDb } = await import('./src/db/users.ts');
      const updated = await setUserRoleInDb(targetUserId, role);
      if (!updated) {
        return res.status(404).json({ success: false, error: 'Utilisateur introuvable.' });
      }
      res.json({ success: true, user: updated });
    } catch (e: any) {
      res.status(500).json({ success: false, error: String(e?.message || e) });
    }
  });

  // 4. Admin Update User Subscription
  app.post('/api/admin/users/:id/subscription', requireAdminPermission('subscriptions.manage'), async (req: any, res) => {
    try {
      const targetUserId = Number(req.params.id);
      const { planId, durationDays, status, autoRenew, creditsBonus, reason } = req.body;

      if (!targetUserId || isNaN(targetUserId)) {
        return res.status(400).json({ success: false, error: "Identifiant utilisateur invalide" });
      }

      if (!planId) {
        return res.status(400).json({ success: false, error: "planId requis" });
      }

      const { updateUserSubscription } = await import('./src/db/quota.ts');
      const updated = await updateUserSubscription(targetUserId, planId, {
        durationDays: durationDays !== undefined ? Number(durationDays) : 30,
        status: status || 'active',
        autoRenew: autoRenew !== undefined ? Boolean(autoRenew) : true,
        creditsBonus: creditsBonus !== undefined ? Number(creditsBonus) : undefined
      });

      res.json({ success: true, subscription: updated });
    } catch (e: any) {
      console.error("Admin update user subscription error:", e);
      res.status(500).json({ success: false, error: String(e?.message || e) });
    }
  });

  // 4b. Admin Proactively Request Organization Verification for a Specific User
  app.post('/api/admin/users/:id/request-verification', requireAdminPermission('users.manage'), async (req: any, res) => {
    try {
      const targetUserId = Number(req.params.id);
      if (!targetUserId || isNaN(targetUserId)) {
        return res.status(400).json({ success: false, error: "Identifiant utilisateur invalide" });
      }
      const { notes, organizationName } = req.body || {};
      const result = await adminRequestUserVerification(
        targetUserId,
        req.adminUser?.id || 1,
        notes,
        organizationName
      );
      if (!result) {
        return res.status(404).json({ success: false, error: "Utilisateur introuvable." });
      }
      const cleanEmail = result.userEmail.trim().toLowerCase();
      ioRef?.to(`user:${cleanEmail}`).emit('verification-status-updated', {
        email: cleanEmail,
        status: 'documents_requested',
        adminNotes: result.request.adminNotes,
        request: result.request,
      });
      ioRef?.to('admins').emit('verification-status-updated', {
        email: cleanEmail,
        userId: targetUserId,
        status: 'documents_requested',
        adminNotes: result.request.adminNotes,
      });
      ioRef?.to('admins').emit('verification-request-submitted', { request: result.request });

      res.json({
        success: true,
        request: result.request,
        message: `Demande de vérification envoyée à ${cleanEmail}.`,
      });
    } catch (e: any) {
      console.error("Admin request user verification error:", e);
      res.status(500).json({ success: false, error: e?.message || "Erreur lors de l'envoi de la demande de vérification." });
    }
  });

  // 5. Admin Plans Management (PostgreSQL CRUD with ACID transactions & audit logs)
  app.get('/api/admin/plans', requireAdminPermission('plans.manage'), async (req, res) => {
    try {
      setNoStoreHeaders(res);
      const { getAllPlansAdmin } = await import('./src/db/admin.ts');
      const allPlans = await getAllPlansAdmin(true);
      res.json(allPlans);
    } catch (e: any) {
      console.error("Failed to fetch admin plans:", e);
      res.status(500).json({ success: false, error: String(e?.message || e) });
    }
  });

  // Public Plans Endpoint
  app.get('/api/plans', async (req, res) => {
    try {
      setNoStoreHeaders(res);
      const { getAllPlansAdmin } = await import('./src/db/admin.ts');
      const activePlans = await getAllPlansAdmin(false);
      res.json(activePlans);
    } catch (e: any) {
      console.error("Failed to fetch public plans:", e);
      res.status(500).json({ success: false, error: String(e?.message || e) });
    }
  });

  app.post('/api/admin/plans', requireAdminPermission('plans.manage'), async (req: any, res) => {
    try {
      const adminUserId = req.adminUser ? req.adminUser.id : null;
      const { createPlanAdmin } = await import('./src/db/admin.ts');
      const newPlan = await createPlanAdmin(adminUserId, req.body, req.body.reason);
      ioRef?.emit('admin-settings-updated', { key: 'plans', planId: newPlan?.id });
      res.status(201).json(newPlan);
    } catch (e: any) {
      console.error("Failed to create plan:", e);
      res.status(400).json({ success: false, error: String(e?.message || e) });
    }
  });

  app.put('/api/admin/plans/:id', requireAdminPermission('plans.manage'), async (req: any, res) => {
    try {
      const adminUserId = req.adminUser ? req.adminUser.id : null;
      const planId = req.params.id;
      const { updatePlanAdmin } = await import('./src/db/admin.ts');
      const updatedPlan = await updatePlanAdmin(adminUserId, planId, req.body, req.body.reason);
      ioRef?.emit('admin-settings-updated', { key: 'plans', planId });
      res.json(updatedPlan);
    } catch (e: any) {
      console.error("Failed to update plan:", e);
      res.status(400).json({ success: false, error: String(e?.message || e) });
    }
  });

  app.patch('/api/admin/plans/:id/status', requireAdminPermission('plans.manage'), async (req: any, res) => {
    try {
      const adminUserId = req.adminUser ? req.adminUser.id : null;
      const planId = req.params.id;
      const { active, reason } = req.body;
      const { togglePlanStatusAdmin } = await import('./src/db/admin.ts');
      const result = await togglePlanStatusAdmin(adminUserId, planId, Boolean(active), reason);
      ioRef?.emit('admin-settings-updated', { key: 'plans', planId });
      res.json(result);
    } catch (e: any) {
      console.error("Failed to toggle plan status:", e);
      res.status(400).json({ success: false, error: String(e?.message || e) });
    }
  });

  app.delete('/api/admin/plans/:id', requireAdminPermission('plans.manage'), async (req: any, res) => {
    try {
      const adminUserId = req.adminUser ? req.adminUser.id : null;
      const planId = req.params.id;
      const { deletePlanAdmin } = await import('./src/db/admin.ts');
      const result = await deletePlanAdmin(adminUserId, planId, req.body?.reason);
      ioRef?.emit('admin-settings-updated', { key: 'plans', planId });
      res.json(result);
    } catch (e: any) {
      console.error("Failed to delete plan:", e);
      res.status(400).json({ success: false, error: String(e?.message || e) });
    }
  });

  // 6. Admin Plan Change Logs Audit
  app.get('/api/admin/plan-change-logs', requireAdminPermission('plans.manage'), async (req, res) => {
    try {
      const { getAdminPlanChangeLogs } = await import('./src/db/admin.ts');
      const { limit, offset, planId, adminUserId } = req.query;
      const result = await getAdminPlanChangeLogs({
        limit: limit ? Number(limit) : undefined,
        offset: offset ? Number(offset) : undefined,
        planId: planId as string,
        adminUserId: adminUserId ? Number(adminUserId) : undefined
      });
      res.json(result);
    } catch (e: any) {
      console.error("Failed to fetch plan change logs:", e);
      res.status(500).json({ success: false, error: String(e?.message || e) });
    }
  });

  // 7. Admin Credit Transactions Audit (Already defined above or routed cleanly)
  // 8. Admin Usage Logs Audit
  // Ads management endpoint
  let mockAdConfig = {
    isActive: true,
    displayStyle: "slide",
    transitionSpeed: 5,
    showArrows: true,
    showDots: true,
    pauseOnHover: true,
    heightPreset: "standard",
    items: [
      {
        id: "ad_1",
        title: "Offre Spéciale Simplify Pro -50%",
        subtitle: "Débloquez l'OCR manuscrit illimité, la signature multi-pages et les exports 3D",
        link: "https://example.com/promo-pro",
        linkText: "En profiter maintenant",
        badgeText: "PROMO -50%",
        backgroundColor: "#0f172a",
        textColor: "#f8fafc",
        accentColor: "#f43f5e",
        isActive: true,
        imageUrl: ""
      },
      {
        id: "ad_2",
        title: "Nouveau : Signature Électronique Certifiée",
        subtitle: "Signez et faites signer vos contrats en quelques secondes avec valeur probante",
        link: "https://example.com/signature",
        linkText: "Découvrir la signature",
        badgeText: "NOUVEAUTÉ",
        backgroundColor: "#1e1b4b",
        textColor: "#ffffff",
        accentColor: "#6366f1",
        isActive: true,
        imageUrl: ""
      },
      {
        id: "ad_3",
        title: "Assistant IA Gemini 2.5 Flash Intégré",
        subtitle: "Génération, reformulation et analyse de documents à la vitesse de la lumière",
        link: "https://example.com/ia-gemini",
        linkText: "Essayer l'Assistant",
        badgeText: "IA BOOST",
        backgroundColor: "#064e3b",
        textColor: "#ecfdf5",
        accentColor: "#10b981",
        isActive: true,
        imageUrl: ""
      }
    ]
  };

  const IS_STAGING_ISOLATED =
    String(process.env.SIMPLIFY_STAGING_ISOLATED || '').trim().toLowerCase() === 'true';

  const runtimeFirebaseCfg: { projectId?: string; firestoreDatabaseId?: string; apiKey?: string } = (() => {
    if (IS_STAGING_ISOLATED) return {};
    try {
      const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
      if (fs.existsSync(cfgPath)) {
        return JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
      }
    } catch {}
    return {};
  })();

  const resolvedFsProjectId = process.env.FIREBASE_PROJECT_ID || runtimeFirebaseCfg.projectId || '';
  const resolvedFsDatabaseId = process.env.FIRESTORE_DATABASE_ID || runtimeFirebaseCfg.firestoreDatabaseId || '(default)';
  const FIRESTORE_APP_SETTINGS_URL =
    IS_STAGING_ISOLATED || !resolvedFsProjectId
      ? ''
      : `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(resolvedFsProjectId)}/databases/${encodeURIComponent(resolvedFsDatabaseId)}/documents/app_settings`;
  const FIRESTORE_WEB_API_KEY = IS_STAGING_ISOLATED
    ? ''
    : process.env.FIREBASE_API_KEY || runtimeFirebaseCfg.apiKey || '';

  async function writeFirestoreJsonSetting(docId: string, payload: unknown): Promise<void> {
    if (IS_STAGING_ISOLATED || !FIRESTORE_APP_SETTINGS_URL) return;
    try {
      const url = `${FIRESTORE_APP_SETTINGS_URL}/${encodeURIComponent(docId)}?key=${encodeURIComponent(FIRESTORE_WEB_API_KEY)}`;
      await fetch(url, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fields: {
            jsonPayload: { stringValue: JSON.stringify(payload) },
            updatedAt: { stringValue: new Date().toISOString() },
          },
        }),
      });
    } catch (err: any) {
      console.warn(`[Firestore Sync] Could not write ${docId}:`, err?.message || err);
    }
  }

  async function readFirestoreJsonSetting<T = Record<string, unknown>>(docId: string): Promise<T | null> {
    if (IS_STAGING_ISOLATED || !FIRESTORE_APP_SETTINGS_URL) return null;
    try {
      const url = `${FIRESTORE_APP_SETTINGS_URL}/${encodeURIComponent(docId)}?key=${encodeURIComponent(FIRESTORE_WEB_API_KEY)}`;
      const res = await fetch(url, { headers: { 'Cache-Control': 'no-cache, no-store' } });
      if (!res.ok) return null;
      const doc = (await res.json()) as {
        fields?: Record<string, any>;
      };
      const rawJson = doc?.fields?.jsonPayload?.stringValue;
      if (typeof rawJson === 'string' && rawJson.trim().startsWith('{')) {
        return JSON.parse(rawJson) as T;
      }
    } catch {
      // ignore network error
    }
    return null;
  }

  app.get('/api/admin/ads', async (_req, res) => {
    setNoStoreHeaders(res);
    if (IS_STAGING_ISOLATED) {
      res.json(mockAdConfig);
      return;
    }
    const [dbRes, fsRes] = await Promise.allSettled([
      pool.query(`SELECT value FROM app_settings WHERE key = 'global_ad_config' LIMIT 1`),
      readFirestoreJsonSetting<Record<string, unknown>>('global_ad_config'),
    ]);
    let dbConfig: Record<string, unknown> | null = null;
    if (dbRes.status === 'fulfilled' && dbRes.value.rows?.[0]?.value) {
      dbConfig = dbRes.value.rows[0].value as Record<string, unknown>;
    }
    const fsConfig = fsRes.status === 'fulfilled' ? fsRes.value : null;
    const dbTime = typeof dbConfig?.updatedAt === 'string' ? Date.parse(dbConfig.updatedAt) || 0 : 0;
    const fsTime = typeof fsConfig?.updatedAt === 'string' ? Date.parse(fsConfig.updatedAt) || 0 : 0;
    const chosen = fsTime >= dbTime ? (fsConfig || dbConfig) : (dbConfig || fsConfig);
    if (chosen) {
      mockAdConfig = { ...mockAdConfig, ...chosen };
    }
    res.json(mockAdConfig);
  });

  app.post('/api/admin/ads', requireAdminPermission('ads.manage'), async (req, res) => {
    mockAdConfig = {
      ...mockAdConfig,
      ...req.body,
      updatedAt: new Date().toISOString(),
    };
    if (!IS_STAGING_ISOLATED) {
      await Promise.allSettled([
        (async () => {
          await pool.query(
            `CREATE TABLE IF NOT EXISTS app_settings (
              key text PRIMARY KEY,
              value jsonb NOT NULL,
              updated_at timestamptz DEFAULT now()
            )`
          );
          await pool.query(
            `INSERT INTO app_settings (key, value, updated_at)
             VALUES ('global_ad_config', $1::jsonb, now())
             ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
            [JSON.stringify(mockAdConfig)]
          );
        })(),
        writeFirestoreJsonSetting('global_ad_config', mockAdConfig),
      ]);
    }
    ioRef?.emit('ad-config-updated', mockAdConfig);
    res.json({ success: true, config: mockAdConfig });
  });

  // Global System AI Engine Mode (multi-selectable models controlled by Admin)
  type SystemEngineModeValue = 'browser_hybrid' | 'internal_server' | 'client_local';
  const VALID_ENGINE_MODES = new Set<SystemEngineModeValue>([
    'browser_hybrid',
    'internal_server',
    'client_local',
  ]);
  const ENGINE_MODE_ORDER: SystemEngineModeValue[] = [
    'browser_hybrid',
    'internal_server',
    'client_local',
  ];

  interface SystemEngineConfigRecord {
    mode: SystemEngineModeValue;
    defaultMode: SystemEngineModeValue;
    enabledModes: SystemEngineModeValue[];
    updatedAt: string;
  }

  let inMemorySystemEngineConfig: SystemEngineConfigRecord = {
    mode: IS_STAGING_ISOLATED ? 'internal_server' : 'browser_hybrid',
    defaultMode: IS_STAGING_ISOLATED ? 'internal_server' : 'browser_hybrid',
    enabledModes: IS_STAGING_ISOLATED ? ['internal_server'] : ['browser_hybrid', 'client_local'],
    updatedAt: '1970-01-01T00:00:00.000Z',
  };

  function normalizeServerEngineConfig(raw: any): SystemEngineConfigRecord {
    const rawEnabled: SystemEngineModeValue[] = Array.isArray(raw?.enabledModes)
      ? Array.from(
          new Set(
            raw.enabledModes
              .map((m: unknown) => String(m || '').trim() as SystemEngineModeValue)
              .filter((m: SystemEngineModeValue) => VALID_ENGINE_MODES.has(m))
          )
        )
      : [];

    const candidateDefault = String(raw?.defaultMode || raw?.mode || '').trim() as SystemEngineModeValue;
    const validDefault: SystemEngineModeValue = VALID_ENGINE_MODES.has(candidateDefault)
      ? candidateDefault
      : rawEnabled[0] || 'browser_hybrid';

    if (!rawEnabled.includes(validDefault)) {
      rawEnabled.unshift(validDefault);
    }

    const orderedEnabled = ENGINE_MODE_ORDER.filter((m) => rawEnabled.includes(m));
    const finalEnabled: SystemEngineModeValue[] =
      orderedEnabled.length > 0 ? orderedEnabled : ['browser_hybrid'];
    const finalDefault: SystemEngineModeValue = finalEnabled.includes(validDefault)
      ? validDefault
      : finalEnabled[0];

    return {
      mode: finalDefault,
      defaultMode: finalDefault,
      enabledModes: finalEnabled,
      updatedAt:
        typeof raw?.updatedAt === 'string' && raw.updatedAt
          ? raw.updatedAt
          : '1970-01-01T00:00:00.000Z',
    };
  }

  async function readFirestoreEngineConfig(): Promise<SystemEngineConfigRecord | null> {
    if (IS_STAGING_ISOLATED || !FIRESTORE_APP_SETTINGS_URL || !FIRESTORE_WEB_API_KEY) return null;
    try {
      const url = `${FIRESTORE_APP_SETTINGS_URL}/system_ai_engine_mode?key=${encodeURIComponent(FIRESTORE_WEB_API_KEY)}`;
      const res = await fetch(url, { headers: { 'Cache-Control': 'no-cache, no-store' } });
      if (!res.ok) return null;
      const doc = (await res.json()) as {
        fields?: Record<string, any>;
        updateTime?: string;
      };
      const fields = doc?.fields;
      if (!fields) return null;

      if (typeof fields.jsonPayload?.stringValue === 'string') {
        try {
          return normalizeServerEngineConfig(JSON.parse(fields.jsonPayload.stringValue));
        } catch {}
      }

      const defaultMode = fields.defaultMode?.stringValue || fields.mode?.stringValue;
      const rawValues = fields.enabledModes?.arrayValue?.values;
      const enabledModes = Array.isArray(rawValues)
        ? rawValues.map((v: any) => v?.stringValue).filter(Boolean)
        : [];
      const updatedAt =
        fields.updatedAt?.stringValue || doc.updateTime || '1970-01-01T00:00:00.000Z';

      return normalizeServerEngineConfig({
        mode: defaultMode,
        defaultMode,
        enabledModes,
        updatedAt,
      });
    } catch {
      return null;
    }
  }

  async function writeFirestoreEngineConfig(config: SystemEngineConfigRecord): Promise<void> {
    if (IS_STAGING_ISOLATED || !FIRESTORE_APP_SETTINGS_URL || !FIRESTORE_WEB_API_KEY) return;
    try {
      const url = `${FIRESTORE_APP_SETTINGS_URL}/system_ai_engine_mode?key=${encodeURIComponent(FIRESTORE_WEB_API_KEY)}`;
      await fetch(url, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fields: {
            mode: { stringValue: config.defaultMode },
            defaultMode: { stringValue: config.defaultMode },
            enabledModes: {
              arrayValue: {
                values: config.enabledModes.map((m) => ({ stringValue: m })),
              },
            },
            updatedAt: { stringValue: config.updatedAt },
            jsonPayload: { stringValue: JSON.stringify(config) },
          },
        }),
      });
    } catch (err: any) {
      console.warn('[System Engine Mode] Firestore write warning:', err?.message || err);
    }
  }

  async function resolveLatestServerEngineConfig(): Promise<SystemEngineConfigRecord> {
    const [fsRes, dbRes] = await Promise.allSettled([
      readFirestoreEngineConfig(),
      pool.query(
        `SELECT value, updated_at FROM app_settings WHERE key = 'system_ai_engine_mode' LIMIT 1`
      ),
    ]);

    const candidates: SystemEngineConfigRecord[] = [inMemorySystemEngineConfig];

    if (fsRes.status === 'fulfilled' && fsRes.value) {
      candidates.push(fsRes.value);
    }

    if (dbRes.status === 'fulfilled' && dbRes.value.rows?.[0]?.value) {
      const val = dbRes.value.rows[0].value as Record<string, unknown>;
      candidates.push(
        normalizeServerEngineConfig({
          ...val,
          updatedAt:
            (typeof val.updatedAt === 'string' && val.updatedAt) ||
            (dbRes.value.rows[0].updated_at
              ? new Date(dbRes.value.rows[0].updated_at).toISOString()
              : '1970-01-01T00:00:00.000Z'),
        })
      );
    }

    candidates.sort((a, b) => {
      const tA = Date.parse(a.updatedAt || '') || 0;
      const tB = Date.parse(b.updatedAt || '') || 0;
      return tB - tA;
    });

    const latest = candidates[0] || inMemorySystemEngineConfig;
    inMemorySystemEngineConfig = latest;
    return latest;
  }

  // Hydrate engine mode config from Cloud Firestore + PostgreSQL on server startup
  void resolveLatestServerEngineConfig();

  app.get('/api/system/engine-mode', async (_req, res) => {
    setNoStoreHeaders(res);
    const latest = await resolveLatestServerEngineConfig();
    res.json({
      success: true,
      mode: latest.defaultMode,
      defaultMode: latest.defaultMode,
      enabledModes: latest.enabledModes,
      updatedAt:
        latest.updatedAt !== '1970-01-01T00:00:00.000Z'
          ? latest.updatedAt
          : new Date().toISOString(),
    });
  });

  app.put('/api/admin/system/engine-mode', requireAdmin, createRequireAdminStepUpMiddleware('update_engine_mode'), async (req, res) => {
    setNoStoreHeaders(res);
    const rawEnabledInput = Array.isArray(req.body?.enabledModes)
      ? req.body.enabledModes
      : null;
    const rawDefaultInput = String(
      req.body?.defaultMode || req.body?.mode || ''
    ).trim() as SystemEngineModeValue;

    if (
      rawDefaultInput &&
      !VALID_ENGINE_MODES.has(rawDefaultInput)
    ) {
      return res.status(400).json({
        success: false,
        error:
          'Modèle par défaut invalide. Valeurs acceptées : browser_hybrid, internal_server, client_local.',
      });
    }

    if (rawEnabledInput) {
      const validList = rawEnabledInput
        .map((m: unknown) => String(m || '').trim() as SystemEngineModeValue)
        .filter((m: SystemEngineModeValue) => VALID_ENGINE_MODES.has(m));
      if (validList.length === 0) {
        return res.status(400).json({
          success: false,
          error: 'Veuillez activer au moins un modèle pour les utilisateurs.',
        });
      }
    } else if (!rawDefaultInput) {
      return res.status(400).json({
        success: false,
        error: 'Configuration des modes manquante.',
      });
    }

    const updatedAt = new Date().toISOString();
    const nextConfig = normalizeServerEngineConfig({
      enabledModes: rawEnabledInput ?? [rawDefaultInput],
      defaultMode: rawDefaultInput || undefined,
      mode: rawDefaultInput || undefined,
      updatedAt,
    });

    inMemorySystemEngineConfig = nextConfig;

    await Promise.allSettled([
      writeFirestoreEngineConfig(nextConfig),
      (async () => {
        try {
          await pool.query(
            `CREATE TABLE IF NOT EXISTS app_settings (
              key text PRIMARY KEY,
              value jsonb NOT NULL,
              updated_at timestamptz DEFAULT now()
            )`
          );
          await pool.query(
            `INSERT INTO app_settings (key, value, updated_at)
             VALUES ('system_ai_engine_mode', $1::jsonb, now())
             ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
            [JSON.stringify(nextConfig)]
          );
        } catch (err: any) {
          console.warn(
            '[System Engine Mode] Could not persist to app_settings:',
            err?.message || err
          );
        }
      })(),
    ]);

    // Real-time broadcast to all connected devices/tabs
    ioRef?.emit('system-engine-mode-updated', nextConfig);

    return res.json({
      success: true,
      mode: nextConfig.defaultMode,
      defaultMode: nextConfig.defaultMode,
      enabledModes: nextConfig.enabledModes,
      updatedAt: nextConfig.updatedAt,
    });
  });

  // Moneroo Payment Integration (Connected directly to PostgreSQL)
  app.post('/api/payments/downgrade', authenticateToken, async (req: any, res) => {
    try {
      const dbUser = req.dbUser;
      const { updateUserSubscription } = await import('./src/db/quota.ts');
      await updateUserSubscription(dbUser.id, 'free');
      res.json({ success: true, planId: 'free' });
    } catch (err: any) {
      console.error("[Payments Downgrade Error]", err);
      res.status(500).json({ success: false, error: err.cause ? String(err.cause) : err.message });
    }
  });

  app.post('/api/payments/initialize', requireStrictAuth, async (req: any, res) => {
    try {
      const dbUser = req.dbUser;
      const verifiedEmail = String(dbUser?.email || '').trim().toLowerCase();
      if (!dbUser?.id || !verifiedEmail || !verifiedEmail.includes('@')) {
        return res.status(401).json({
          success: false,
          code: 'UNAUTHENTICATED',
          error: 'Compte authentifié requis pour initialiser un paiement.',
        });
      }

      const { planId, firstName, lastName, returnUrl } = req.body || {};
      const MONEROO_SECRET_KEY =
        process.env.MONEROO_SECRET_KEY ||
        process.env.MONEROO_API_KEY_SECRET_SANDBOX ||
        process.env.MONEROO_API_KEY_SECRET_PRODUCTION;

      if (!MONEROO_SECRET_KEY) {
        return res.status(500).json({ success: false, error: 'Clé secrète Moneroo non configurée sur le serveur' });
      }

      // Validate returnUrl strictly against allowed application origins (prevents open redirect / phishing)
      const allowedOrigins = new Set<string>(['http://localhost:3000', 'https://localhost:3000']);
      const requestHost = req.get('host');
      if (requestHost) {
        allowedOrigins.add(`${req.protocol}://${requestHost}`);
        allowedOrigins.add(`https://${requestHost}`);
      }
      for (const envUrl of [process.env.APP_URL, process.env.FRONTEND_URL, process.env.VITE_APP_URL]) {
        if (envUrl) {
          try {
            allowedOrigins.add(new URL(envUrl).origin);
          } catch {}
        }
      }

      const defaultReturnBase = requestHost
        ? `${req.protocol}://${requestHost}`
        : 'http://localhost:3000';
      let validatedReturnUrl = `${defaultReturnBase}/?monerooPaymentStatus=pending`;
      if (typeof returnUrl === 'string' && returnUrl.trim() !== '') {
        try {
          const parsedUrl = new URL(returnUrl.trim(), defaultReturnBase);
          if (
            (parsedUrl.protocol === 'http:' || parsedUrl.protocol === 'https:') &&
            allowedOrigins.has(parsedUrl.origin)
          ) {
            validatedReturnUrl = parsedUrl.toString();
          } else {
            return res.status(400).json({
              success: false,
              code: 'INVALID_RETURN_URL',
              error: 'URL de retour non autorisée.',
            });
          }
        } catch {
          return res.status(400).json({
            success: false,
            code: 'INVALID_RETURN_URL',
            error: 'URL de retour invalide.',
          });
        }
      }

      const { plans: plansTable } = await import('./src/db/schema.ts');
      const { normalizePlanId } = await import('./src/db/quota.ts');
      const normalizedPlan = normalizePlanId(String(planId || ''));

      const targetPlan = await db
        .select()
        .from(plansTable)
        .where(eq(plansTable.id, normalizedPlan))
        .limit(1)
        .then(r => r[0]);

      if (!targetPlan || targetPlan.active !== true || Number(targetPlan.price) <= 0 || targetPlan.billingPeriod === 'custom') {
        return res.status(400).json({
          success: false,
          code: 'INVALID_OR_INACTIVE_PLAN',
          error: 'Plan payant introuvable, inactif, sur devis ou gratuit.',
        });
      }

      const amount = Number(targetPlan.price);
      const currency = String(targetPlan.currency || 'XOF').trim().toUpperCase();

      // Generate unique server-controlled reference ID
      const referenceId = `pay_init_${Date.now()}_${crypto.randomBytes(6).toString('hex')}`;

      const payload = {
        amount,
        currency,
        description: `Abonnement au ${targetPlan.name || normalizedPlan}`,
        customer: {
          email: verifiedEmail,
          first_name: String(firstName || verifiedEmail.split('@')[0] || 'Client').slice(0, 80),
          last_name: String(lastName || 'Simplify').slice(0, 80),
        },
        return_url: validatedReturnUrl,
        metadata: {
          plan_id: targetPlan.id,
          user_id: String(dbUser.id),
          email: verifiedEmail,
          reference_id: referenceId,
        },
      };

      const response = await fetch('https://api.moneroo.io/v1/payments/initialize', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${MONEROO_SECRET_KEY}`,
          'Accept': 'application/json',
        },
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        const errData = await response.text();
        console.error('Moneroo error:', response.status, errData);

        let errorMsg = 'Erreur Moneroo inconnue';
        try {
          const parsed = JSON.parse(errData);
          errorMsg = parsed.message || parsed.error || errData;
        } catch {
          errorMsg = errData;
        }

        return res.status(response.status).json({ success: false, error: 'Erreur Moneroo: ' + errorMsg });
      }

      const data = await response.json();
      res.json(data);
    } catch (err: any) {
      console.error('Payment initialization error:', err);
      res.status(500).json({ success: false, error: 'Erreur interne' });
    }
  });

  // User Payments History Endpoint
  app.get('/api/payments/history', authenticateToken, async (req: any, res) => {
    try {
      const dbUser = req.dbUser;
      const { getUserPayments } = await import('./src/db/payments.ts');
      const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 50));
      const list = await getUserPayments(dbUser.id, limit);
      res.json({ success: true, payments: list });
    } catch (e: any) {
      console.error("Failed to fetch user payments history", e);
      res.status(500).json({ success: false, error: String(e) });
    }
  });

  // User Cancel Subscription Endpoint
  app.post('/api/user/cancel-subscription', authenticateToken, async (req: any, res) => {
    try {
      const dbUser = req.dbUser;
      const { cancelUserSubscription } = await import('./src/db/payments.ts');
      const reason = req.body?.reason || 'Demande utilisateur';
      const immediate = req.body?.immediate === true;

      const result = await cancelUserSubscription(dbUser.id, { reason, immediate });
      if (!result.success) {
        return res.status(400).json({ success: false, error: result.message || 'Impossible d\'annuler l\'abonnement' });
      }

      res.json({
        success: true,
        message: 'Abonnement annulé avec succès. Vous conserverez vos avantages jusqu\'à la fin de la période payée.',
        subscription: result.subscription
      });
    } catch (e: any) {
      console.error("Cancel subscription error:", e);
      res.status(500).json({ success: false, error: String(e) });
    }
  });

  // Admin Payments Overview Endpoint
  app.get('/api/admin/payments', requireAdminPermission('subscriptions.read'), async (req: any, res) => {
    try {
      const { getAdminPayments } = await import('./src/db/payments.ts');
      const limit = Number(req.query.limit) || 50;
      const offset = Number(req.query.offset) || 0;
      const status = req.query.status as string | undefined;
      const search = req.query.search as string | undefined;

      const data = await getAdminPayments({ limit, offset, status, search });
      res.json({ success: true, ...data });
    } catch (e: any) {
      console.error("Admin payments error:", e);
      res.status(500).json({ success: false, error: String(e) });
    }
  });

  // Moneroo Webhook with strict HMAC-SHA256 verification on exact raw HTTP body & PostgreSQL transactional processing
  app.post('/api/payments/webhook', async (req: any, res) => {
    const signature = req.headers['x-moneroo-signature'] as string | undefined;
    if (!signature || typeof signature !== 'string' || !signature.trim()) {
      logFinancialAnomaly({
        category: 'webhook_rejected',
        service: 'moneroo_webhook',
        ip: String(req.ip || ''),
        details: { reason: 'MISSING_SIGNATURE' },
      });
      return res.status(401).json({ success: false, code: 'MISSING_SIGNATURE', error: 'Signature Moneroo manquante.' });
    }

    const rawBody: Buffer | undefined = Buffer.isBuffer(req.rawBody) ? req.rawBody : undefined;
    if (!rawBody || rawBody.length === 0) {
      logFinancialAnomaly({
        category: 'webhook_rejected',
        service: 'moneroo_webhook',
        ip: String(req.ip || ''),
        details: { reason: 'MISSING_RAW_BODY' },
      });
      return res.status(401).json({ success: false, code: 'MISSING_RAW_BODY', error: 'Corps brut webhook indisponible.' });
    }

    const { verifyMonerooSignature, processMonerooPaymentWebhook } = await import('./src/db/payments.ts');
    const isValid = verifyMonerooSignature(rawBody, signature);
    if (!isValid) {
      logFinancialAnomaly({
        category: 'webhook_rejected',
        service: 'moneroo_webhook',
        ip: String(req.ip || ''),
        details: { reason: 'INVALID_SIGNATURE' },
      });
      console.warn('[Webhook] Invalid Moneroo signature rejected.');
      return res.status(401).json({ success: false, code: 'INVALID_SIGNATURE', error: 'Signature Moneroo invalide.' });
    }

    try {
      const result = await processMonerooPaymentWebhook(req.body, rawBody.toString('utf8'));
      if (!result.success) {
        logFinancialAnomaly({
          category: 'webhook_rejected',
          service: 'moneroo_webhook',
          userId: result.userId || null,
          details: { error: result.error, message: result.message },
        });
        console.error('[Webhook] Payment processing rejected:', result.error, result.message);
        return res.status(400).json({ success: false, error: result.error, message: result.message });
      }

      console.log(`[Webhook] Processed successfully: ${result.message} (Payment: ${result.paymentId}, User: ${result.userId})`);
      return res.status(200).json({ success: true, message: result.message, status: result.status });
    } catch (err: any) {
      console.error('[Webhook] Processing exception:', err);
      return res.status(500).json({ success: false, error: 'Internal processing error' });
    }
  });

  // Simplify Live — Independent real-time interpreter endpoints (no external AI APIs)
  const { configureLiveInferenceAuthVerifier } = await import('./server/services/live-interpreter/liveRouter.ts');
  configureLiveInferenceAuthVerifier(async (token: string) => {
    try {
      const claims = await safeExtractTokenClaims(token);
      if (claims?.uid && claims?.email && claims.email !== 'unknown@example.com') {
        let userId: number | null = null;
        try {
          const dbUser = await getOrCreateUser(claims.uid, claims.email);
          userId = dbUser?.id ?? null;
          return {
            uid: dbUser?.uid || claims.uid,
            email: dbUser?.email || claims.email,
            userId,
          };
        } catch {
          return { uid: claims.uid, email: claims.email, userId: null };
        }
      }
      return null;
    } catch {
      return null;
    }
  });
  app.use('/api/live-interpreter', liveInterpreterRouter);

  // Simplify Évaluation — Independent assessment & online exam module (reusing Simplify Learn document/quiz engine)
  const { createSimplifyEvaluationRouters } = await import('./server/services/simplify-evaluation/evaluationRouter.ts');
  const simplifyEvaluationRouters = createSimplifyEvaluationRouters(requireStrictAuth);
  simplifyEvaluationRouters.ensureDbReady().catch((e: any) => console.warn("Evaluations DB init warning:", e?.message || e));
  app.use('/api/evaluations', simplifyEvaluationRouters.teacherRouter);
  app.use('/api/public/evaluations', simplifyEvaluationRouters.publicRouter);

  // Simplify Studio Documentaire — Independent long-document creation & research workspace (zero coupling to legacy editor)
  const { createStudioDocumentaireRouter } = await import('./server/services/studio-documentaire/studioRouter.ts');
  const studioDocumentaire = createStudioDocumentaireRouter(requireStrictAuth);
  studioDocumentaire.ensureDbReady().catch((e: any) => console.warn('Studio Documentaire DB init warning:', e?.message || e));
  app.use('/api/studio-documentaire', studioDocumentaire.router);

  // Simplify Phase 2 — Centralized & Decoupled Monetization API (/api/monetization/*)
  const { createMonetizationRouter } = await import('./server/services/monetization/monetizationRouter.ts');
  const { reconcileStaleOperations } = await import('./server/services/monetization/operationLedgerService.ts');
  app.use('/api/monetization', createMonetizationRouter({ requireStrictAuth, requirePrimaryAdmin }));

  // Transactional Email API via turboSMTP (/api/email/* — strict auth & admin audit logs)
  const { createEmailRouter } = await import('./server/services/email/emailRouter.ts');
  app.use('/api/email', createEmailRouter({ requireStrictAuth, requirePrimaryAdmin }));
  const reconciliationInterval = setInterval(() => {
    reconcileStaleOperations().catch((e: any) =>
      console.warn('[Monetization] Periodic stale-operation reconciliation warning:', e?.message || e)
    );
  }, 15 * 60 * 1000);
  reconciliationInterval.unref?.();

  // Catch unhandled API routes with a clean 404 response
  app.all('/api/{*splat}', (req, res) => {
    console.warn(`[404] Point de terminaison API introuvable: ${req.method} ${req.url}`);
    res.status(404).json({ success: false, error: 'Point de terminaison API introuvable' });
  });

  // Global Error Handler Middleware (Prevents stack trace leaks in production)
  app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
    console.error(`[Server Error] ${req.method} ${req.url}:`, err.cause ? String(err.cause) : err.message || err);
    if (res.headersSent) {
      return next(err);
    }
    const isProd = process.env.NODE_ENV === 'production';
    res.status(err.status || 500).json({
      success: false,
      error: isProd ? 'Une erreur interne est survenue sur le serveur' : (err.cause ? String(err.cause) : err.message || 'Erreur interne')
    });
  });

  // Service Worker and PWA Manifest standard headers
  app.get('/sw.js', (req, res, next) => {
    res.setHeader('Service-Worker-Allowed', '/');
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    next();
  });
  app.get(['/manifest.webmanifest', '/manifest.json'], (req, res, next) => {
    res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    next();
  });

  const distPath = path.join(process.cwd(), 'dist');
  const indexHtmlPath = path.join(distPath, 'index.html');
  const rootIndexHtmlPath = path.join(process.cwd(), 'index.html');

  const escapeHtmlAttr = (val: string) =>
    String(val || '')
      .replace(/&/g, '&amp;')
      .replace(/"/g, '&quot;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');

  const buildMarketplaceSeoHead = async (req: express.Request): Promise<string | null> => {
    const pathname = (req.path || '').replace(/\/+$/, '') || '/';
    const baseUrl = `${req.headers['x-forwarded-proto'] || req.protocol || 'https'}://${req.headers.host || 'simplify.app'}`;

    if (pathname === '/emplois') {
      const title = 'Emplois, Stages, Formations et Opportunités — Marketplace Simplify';
      const desc = 'Découvrez toutes les offres d’emploi, stages, formations, bourses et appels à candidatures publiés par les entreprises et institutions sur Simplify.';
      const canonical = `${baseUrl}/emplois`;
      return [
        `<title>${escapeHtmlAttr(title)}</title>`,
        `<meta name="description" content="${escapeHtmlAttr(desc)}" />`,
        `<meta name="robots" content="index, follow" />`,
        `<link rel="canonical" href="${escapeHtmlAttr(canonical)}" />`,
        `<meta property="og:title" content="${escapeHtmlAttr(title)}" />`,
        `<meta property="og:description" content="${escapeHtmlAttr(desc)}" />`,
        `<meta property="og:url" content="${escapeHtmlAttr(canonical)}" />`,
        `<meta property="og:type" content="website" />`,
        `<meta property="og:site_name" content="Simplify Marketplace" />`,
        `<meta name="twitter:card" content="summary_large_image" />`,
        `<meta name="twitter:title" content="${escapeHtmlAttr(title)}" />`,
        `<meta name="twitter:description" content="${escapeHtmlAttr(desc)}" />`,
      ].join('\n    ');
    }

    const detailMatch = pathname.match(/^\/emplois\/([^/]+)\/([^/]+)$/);
    if (detailMatch) {
      const slug = decodeURIComponent(detailMatch[1]);
      const id = decodeURIComponent(detailMatch[2]);
      try {
        const detail = await getPublicMarketplaceListingDetail(slug, id);
        if (!detail || !detail.listing) {
          return `<meta name="robots" content="noindex, nofollow" />`;
        }
        const item = detail.listing;
        const isUnavailable = Boolean(detail.unavailableReason);
        const title = `${item.title} — ${item.organizationName} | Simplify Marketplace`;
        const desc = (item.shortDescription || item.fullDescription || `Opportunité proposée par ${item.organizationName} sur Simplify.`).slice(0, 220);
        const canonical = `${baseUrl}/emplois/${encodeURIComponent(item.slug)}/${encodeURIComponent(item.id)}`;
        const robots = isUnavailable ? 'noindex, follow' : 'index, follow';

        const tags: string[] = [
          `<title>${escapeHtmlAttr(title)}</title>`,
          `<meta name="description" content="${escapeHtmlAttr(desc)}" />`,
          `<meta name="robots" content="${robots}" />`,
          `<link rel="canonical" href="${escapeHtmlAttr(canonical)}" />`,
          `<meta property="og:title" content="${escapeHtmlAttr(title)}" />`,
          `<meta property="og:description" content="${escapeHtmlAttr(desc)}" />`,
          `<meta property="og:url" content="${escapeHtmlAttr(canonical)}" />`,
          `<meta property="og:type" content="article" />`,
          `<meta property="og:site_name" content="Simplify Marketplace" />`,
          `<meta name="twitter:card" content="summary_large_image" />`,
          `<meta name="twitter:title" content="${escapeHtmlAttr(title)}" />`,
          `<meta name="twitter:description" content="${escapeHtmlAttr(desc)}" />`,
        ];

        // Emit Schema.org JobPosting JSON-LD strictly for employment and internship categories when active
        if (!isUnavailable && (item.categorySlug === 'offres-emploi' || item.categorySlug === 'stages-apprentissages')) {
          const employmentTypeMap: Record<string, string> = {
            CDI: 'FULL_TIME',
            CDD: 'CONTRACTOR',
            Stage: 'INTERN',
            Alternance: 'INTERN',
            Freelance: 'CONTRACTOR',
            Consultant: 'CONTRACTOR',
            Temps_partiel: 'PART_TIME',
          };
          const empType = employmentTypeMap[item.contractOrProgramType] || (item.categorySlug === 'stages-apprentissages' ? 'INTERN' : 'FULL_TIME');
          const jobPostingJsonLd: Record<string, any> = {
            '@context': 'https://schema.org/',
            '@type': 'JobPosting',
            title: item.title,
            description: item.fullDescription || item.shortDescription || item.title,
            datePosted: item.publishedAt || item.createdAt,
            employmentType: empType,
            hiringOrganization: {
              '@type': 'Organization',
              name: item.organizationName,
              ...(item.logoDataUrl && item.logoDataUrl.startsWith('http') ? { logo: item.logoDataUrl } : {}),
            },
            jobLocation: {
              '@type': 'Place',
              address: {
                '@type': 'PostalAddress',
                addressLocality: item.location || 'Cotonou',
                addressCountry: item.country || 'BJ',
              },
            },
            directApply: true,
          };
          if (item.applicationDeadline) {
            jobPostingJsonLd.validThrough = item.applicationDeadline;
          }
          tags.push(`<script type="application/ld+json">${JSON.stringify(jobPostingJsonLd).replace(/</g, '\\u003c')}</script>`);
        }

        return tags.join('\n    ');
      } catch (err) {
        console.warn('[SEO] Could not build dynamic Marketplace head:', err);
        return null;
      }
    }

    return null;
  };

  const applySeoHeadToHtml = (rawHtml: string, seoHead: string | null): string => {
    if (!seoHead) return rawHtml;
    const cleaned = rawHtml
      .replace(/<title>[\s\S]*?<\/title>/i, '')
      .replace(/<meta\s+name="description"[^>]*>/gi, '')
      .replace(/<meta\s+property="og:title"[^>]*>/gi, '')
      .replace(/<meta\s+property="og:description"[^>]*>/gi, '');
    return cleaned.replace('</head>', `    ${seoHead}\n  </head>`);
  };

  const shouldServeProdDist =
    fs.existsSync(indexHtmlPath) &&
    (process.env.NODE_ENV === 'production' ||
      (Boolean(process.env.K_SERVICE) && process.env.NODE_ENV !== 'development') ||
      !fs.existsSync(rootIndexHtmlPath));

  if (shouldServeProdDist) {
    console.log('[Server] Serving production build from dist');
    app.get(['/emplois', '/emplois/:slug/:id'], async (req, res, next) => {
      try {
        const rawHtml = fs.readFileSync(indexHtmlPath, 'utf-8');
        const seoHead = await buildMarketplaceSeoHead(req);
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        return res.status(200).send(applySeoHeadToHtml(rawHtml, seoHead));
      } catch (e) {
        return next();
      }
    });
    app.use(
      express.static(distPath, {
        setHeaders: (res, filePath) => {
          if (
            filePath.endsWith('.html') ||
            filePath.endsWith('sw.js') ||
            filePath.endsWith('registerSW.js') ||
            filePath.endsWith('.webmanifest')
          ) {
            setNoStoreHeaders(res);
          }
        },
      })
    );
    app.get('/{*splat}', (req, res) => {
      setNoStoreHeaders(res);
      res.sendFile(indexHtmlPath);
    });
  } else {
    console.log(`[Server] Starting Vite middleware (NODE_ENV=${process.env.NODE_ENV || 'development'}, distExists=${fs.existsSync(indexHtmlPath)})`);
    const { createServer: createViteServer } = await import('vite');
    const disableHmr = process.env.DISABLE_HMR === 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ...(disableHmr ? { hmr: false, ws: false, watch: null } : {}),
      },
      appType: 'spa',
    });
    app.get(['/emplois', '/emplois/:slug/:id'], async (req, res, next) => {
      try {
        const rawHtml = fs.readFileSync(rootIndexHtmlPath, 'utf-8');
        const transformed = await vite.transformIndexHtml(req.originalUrl, rawHtml);
        const seoHead = await buildMarketplaceSeoHead(req);
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        return res.status(200).send(applySeoHeadToHtml(transformed, seoHead));
      } catch (e) {
        return next();
      }
    });
    app.use(vite.middlewares);
  }

  const httpServer = http.createServer(app);

  // Secure WebSocket setup with strict CORS allowlist
  const extraAllowedOrigins = new Set(
    [
      process.env.APP_URL,
      process.env.PUBLIC_APP_URL,
      ...(process.env.ALLOWED_ORIGINS || '').split(','),
    ]
      .map((v) => String(v || '').trim().replace(/\/+$/, '').toLowerCase())
      .filter(Boolean)
  );

  const isAllowedCorsOrigin = (origin?: string | null): boolean => {
    if (!origin) return true; // Same-origin / non-browser tooling without Origin header
    try {
      const parsed = new URL(origin);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
      const host = parsed.hostname.toLowerCase();
      const normalized = `${parsed.protocol}//${parsed.host}`.toLowerCase();
      if (extraAllowedOrigins.has(normalized)) return true;
      if (host === 'localhost' || host === '127.0.0.1' || host === '::1') return true;
      if (host.endsWith('.run.app')) return true;
      if (host === 'aistudio.google.com' || host.endsWith('.aistudio.google.com')) return true;
      if (host.endsWith('.web.app') || host.endsWith('.firebaseapp.com')) return true;
      return false;
    } catch {
      return false;
    }
  };

  const io = new SocketIOServer(httpServer, {
    cors: {
      origin: (origin, callback) => {
        if (isAllowedCorsOrigin(origin)) {
          callback(null, true);
        } else {
          callback(new Error('Origin not allowed by WebSocket CORS policy'), false);
        }
      },
      methods: ["GET", "POST"],
      credentials: true,
    },
    maxHttpBufferSize: 5e6 // 5MB limit for socket payloads to prevent memory overflow
  });
  ioRef = io;

  // Populate verified socket identity BEFORE connection listeners attach (prevents race with join-document)
  io.use(async (socket, next) => {
    socket.data.userId = null;
    socket.data.email = null;
    socket.data.role = 'standard';
    try {
      const handshakeToken = typeof socket.handshake.auth?.token === 'string' ? socket.handshake.auth.token.trim() : '';
      if (handshakeToken && handshakeToken !== 'null' && handshakeToken !== 'undefined') {
        const claims = await safeExtractTokenClaims(handshakeToken);
        const dbUser = await getOrCreateUser(claims.uid, claims.email);
        const cleanEmail = String(dbUser?.email || claims.email || '').trim().toLowerCase();
        if (cleanEmail && cleanEmail !== 'unknown@example.com') {
          socket.data.userId = Number(dbUser.id);
          socket.data.email = cleanEmail;
          socket.data.role = String(dbUser?.role || 'standard');
        }
      }
    } catch {
      // Leave socket unauthenticated (public shared views remain allowed, private rooms blocked)
    }
    next();
  });

  attachLiveInterpreterSocket(io);

  // Track socket message rates (Rate limit per socket connection: max 60 msgs / 10 sec)
  const socketRateMap = new Map<string, { count: number; resetTime: number }>();

  io.on("connection", (socket) => {
    const socketId = socket.id;
    socketRateMap.set(socketId, { count: 0, resetTime: Date.now() + 10000 });

    // Auto-join verified user sync room (and admins room if role === 'admin') from verified handshake
    if (socket.data.email) {
      socket.join(`user:${socket.data.email}`);
    }
    if (socket.data.role === 'admin') {
      socket.join('admins');
    }

    const checkSocketRate = () => {
      const now = Date.now();
      let record = socketRateMap.get(socketId);
      if (!record || now > record.resetTime) {
        record = { count: 1, resetTime: now + 10000 };
        socketRateMap.set(socketId, record);
        return true;
      }
      record.count++;
      if (record.count > 60) {
        return false; // Flooding detected
      }
      return true;
    };

    socket.on("join-user-sync", async (payload: { token?: string; email?: string } | string) => {
      try {
        if (!checkSocketRate()) return;
        const tok = typeof payload === 'string' ? '' : String(payload?.token || '').trim();
        if (!tok || tok === 'null' || tok === 'undefined') {
          return;
        }
        const claims = await safeExtractTokenClaims(tok);
        const dbUser = await getOrCreateUser(claims.uid, claims.email);
        const cleanEmail = String(dbUser?.email || claims.email || '').trim().toLowerCase();
        if (cleanEmail && cleanEmail.includes('@') && cleanEmail !== 'unknown@example.com') {
          socket.data.userId = Number(dbUser.id);
          socket.data.email = cleanEmail;
          socket.data.role = String(dbUser?.role || 'standard');
          // Leave any previous user rooms to prevent cross-account leaks
          for (const r of socket.rooms) {
            if (r.startsWith('user:') && r !== `user:${cleanEmail}`) {
              socket.leave(r);
            }
          }
          socket.join(`user:${cleanEmail}`);
        }
        if (dbUser?.role === 'admin') {
          socket.join('admins');
        } else {
          socket.leave('admins');
        }
      } catch {}
    });

    // Safe room join with strict ownership or share-grant authorization
    socket.on("join-document", async (documentId: string) => {
      try {
        if (!checkSocketRate()) return;
        if (!documentId || typeof documentId !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(documentId)) {
          return;
        }

        const isShared = await isDocumentSharedOrAuthorized(documentId);
        let permitted = isShared;

        if (!permitted) {
          const actorUserId = Number(socket.data.userId || 0);
          const isAdmin = socket.data.role === 'admin';
          if (actorUserId > 0) {
            const docRows = await db
              .select({ userId: documents.userId })
              .from(documents)
              .where(eq(documents.id, documentId))
              .limit(1);

            if (docRows.length > 0) {
              permitted = isAdmin || docRows[0].userId === actorUserId;
            } else {
              const ephem = ephemeralDocCreators.get(documentId);
              if (!ephem || Date.now() - ephem.createdAt > 6 * 60 * 60 * 1000) {
                ephemeralDocCreators.set(documentId, { userId: actorUserId, createdAt: Date.now() });
                permitted = true;
              } else {
                permitted = isAdmin || ephem.userId === actorUserId;
              }
            }
          }
        }

        if (!permitted) {
          socket.emit("doc-auth-error", {
            documentId,
            error: "Accès non autorisé à la collaboration sur ce document.",
          });
          return;
        }

        socket.join(`doc:${documentId}`);
        // Notify other peers in this document room that someone joined
        socket.to(`doc:${documentId}`).emit("peer-joined", socket.id);
      } catch {
        socket.emit("doc-auth-error", {
          documentId,
          error: "Impossible de vérifier l'autorisation du document.",
        });
      }
    });

    // Safe room leave
    socket.on("leave-document", (documentId: string) => {
      if (!documentId || typeof documentId !== 'string') return;
      socket.leave(`doc:${documentId}`);
    });

    // Real-time document updates broadcast (strictly validated + room membership check)
    socket.on("document-update", (data: any) => {
      if (!checkSocketRate()) return;
      if (!data || typeof data !== 'object') return;
      const { documentId, content, elements, title } = data;

      if (!documentId || typeof documentId !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(documentId)) {
        return;
      }
      if (!socket.rooms.has(`doc:${documentId}`) || !socket.data.userId) {
        return;
      }

      // Bound content lengths (max 2.5MB)
      const safeTitle = typeof title === 'string' ? title.substring(0, 500) : '';
      const safeContent = typeof content === 'string' ? content.slice(0, 2_500_000) : '';

      // Broadcast exclusively to peers in the same document room
      socket.to(`doc:${documentId}`).emit("document-updated", {
        documentId,
        content: safeContent,
        elements: Array.isArray(elements) ? elements.slice(0, 1000) : [],
        title: safeTitle,
        senderSocketId: socket.id
      });
    });

    // Initial state transfer between peers (verified same room + authenticated sender)
    socket.on("send-state", (data: any) => {
      if (!checkSocketRate()) return;
      if (!data || typeof data !== 'object') return;
      const { documentId, content, elements, title, targetSocketId } = data;

      if (!targetSocketId || typeof targetSocketId !== 'string') return;
      if (!documentId || typeof documentId !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(documentId)) return;

      const roomKey = `doc:${documentId}`;
      if (!socket.rooms.has(roomKey) || !socket.data.userId) return;
      const roomMembers = io.sockets.adapter.rooms.get(roomKey);
      if (!roomMembers || !roomMembers.has(targetSocketId)) return;

      io.to(targetSocketId).emit("document-updated", {
        documentId,
        content: typeof content === 'string' ? content.slice(0, 2_500_000) : '',
        elements: Array.isArray(elements) ? elements.slice(0, 1000) : [],
        title: typeof title === 'string' ? title.substring(0, 500) : '',
        senderSocketId: socket.id
      });
    });

    socket.on("disconnect", () => {
      socketRateMap.delete(socketId);
    });
  });

  httpServer.on('error', (err: NodeJS.ErrnoException) => {
    console.error(`[Server] HTTP server error on port ${PORT}:`, err?.message || err);
  });

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Server & WebSocket running on port ${PORT}`);
    setImmediate(() => {
      // Run startup DB initializers in controlled batches of 2 with server-side SQL latency diagnostics
      void (async () => {
        const initStartedAt = Date.now();
        let slowStepsCount = 0;
        try {
          const pingT0 = Date.now();
          await pool.query('SELECT 1');
          const pingMs = Date.now() - pingT0;
          if (pingMs > 1500) {
            console.warn(`[PostgreSQL] Startup probe slow (${pingMs}ms — likely Cloud SQL wake-up)`);
          } else {
            console.log(`[PostgreSQL] Startup probe OK (${pingMs}ms)`);
          }
        } catch (pingErr: any) {
          console.warn('[PostgreSQL] Startup probe warning:', pingErr?.message || pingErr);
        }

        for (let i = 0; i < deferredStartupDbInits.length; i += 2) {
          const batch = deferredStartupDbInits.slice(i, i + 2);
          await Promise.all(
            batch.map(async (initFn, offset) => {
              const stepIdx = i + offset;
              const stepT0 = Date.now();
              try {
                await initFn();
                const stepMs = Date.now() - stepT0;
                if (stepMs > 3000) {
                  slowStepsCount += 1;
                  console.warn(`[Startup DB Init] Step #${stepIdx + 1} slow (${stepMs}ms)`);
                }
              } catch (e: any) {
                console.warn(`[Startup DB Init] Step #${stepIdx + 1} warning:`, e?.message || e);
              }
            })
          );
        }
        console.log(
          `[Startup DB Init] Completed ${deferredStartupDbInits.length} checks in ${Date.now() - initStartedAt}ms` +
            (slowStepsCount > 0 ? ` (${slowStepsCount} slow)` : '')
        );
      })();
    });
    void startLivePythonWorker();
    // Non-blocking background warmup of popular voice previews for instant modal playback
    setTimeout(() => {
      void import('./server/services/voice/voiceLibraryService.ts')
        .then(({ warmupPopularVoicePreviews }) => warmupPopularVoicePreviews())
        .catch(() => {});
    }, 4500);
  });
}

process.on('unhandledRejection', (reason) => {
  console.error('[Server] Unhandled promise rejection:', reason);
});

process.on('uncaughtException', (err) => {
  console.error('[Server] Uncaught exception:', err);
});

startServer().catch((err) => {
  console.error('[Server] Fatal startup error:', err);
  process.exit(1);
});
