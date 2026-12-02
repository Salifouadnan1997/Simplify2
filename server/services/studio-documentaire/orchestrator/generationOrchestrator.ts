/**
 * Simplify Studio Documentaire — Persistent Multi-Step Generation Orchestrator
 *
 * Implements the complete 14-stage autonomous production pipeline backed by PostgreSQL:
 *  1. Analyse approfondie des besoins & mémoire projet
 *  2. Analyse & recoupement des fichiers importés
 *  3. Recherche Web externe vérifiée (si activée)
 *  4. Validation & synchronisation du plan détaillé
 *  5. Définition des objectifs éditoriaux par section
 *  6. Exécution du moteur de calculs déterministes (finances / projet / marché)
 *  7..N. Rédaction séquentielle chapitre par chapitre (avec mémoire roulante + traçabilité)
 *  N+1. Assemblage de la bibliographie normée (APA / MLA / Chicago / Harvard / IEEE / Vancouver)
 *  N+2. Génération des annexes méthodologiques (questionnaires / guides d'entretien si données absentes)
 *  N+3. Contrôle qualité indépendant complet
 *  N+4. Assemblage final et instantané de version
 *
 * Resilient to browser close, network drop, and Cloud Run restart (resume from exact step).
 * NEVER fakes or simulates AI content if OpenAI/Gemini keys are missing.
 */

import crypto from 'crypto';
import type {
  StudioGenerationJobRecord,
  StudioGenerationStepRecord,
  StudioProjectRecord,
  StudioSectionRecord,
} from '../studioTypes.ts';
import {
  acquireStudioJobLock,
  createStudioGenerationJob,
  createStudioVersionSnapshot,
  getStudioJobById,
  getStudioOutline,
  getStudioProjectInputs,
  getStudioProjectInternal,
  getStudioSection,
  getStudioTemplateById,
  listStudioJobSteps,
  listStudioProjectFiles,
  listStudioProjectSources,
  listStudioSections,
  recomputeProjectWordCounts,
  saveStudioOutline,
  syncSectionsWithOutline,
  updateStudioJobProgress,
  updateStudioProjectInternalState,
  updateStudioSectionContent,
  updateStudioStep,
  upsertStudioProjectSources,
} from '../studioDb.ts';
import { getStudioAiConfigurationStatus } from '../ai/aiProviderConfiguration.ts';
import { executeStudioAiTask } from '../ai/aiProviderGateway.ts';
import { StudioProviderError } from '../ai/openaiProvider.ts';
import { runExternalWebResearch } from '../research/researchEngine.ts';
import { computeStudioCalculations } from '../calculations/calculationEngine.ts';
import {
  buildGeographicMarkdownTable,
  buildSectionContextPrompt,
  buildUpdatedProjectMemory,
  extractGeographicContextFromInputs,
} from './projectMemoryService.ts';
import { generateAdaptiveOutline } from './outlinePlannerService.ts';
import { runStudioQualityAudit } from '../quality/qualityEngine.ts';
import { findStudioTemplateById } from '../templates/templateCatalog.ts';
import { studioJobEventBus } from './jobEventBus.ts';

const activeLocalRunners = new Set<string>();

function buildSectionSystemPrompt(project: StudioProjectRecord): string {
  const modeGuidance =
    project.productionMode === 'approfondi'
      ? 'Niveau APPROFONDI : rédaction académique/cabinet de conseil de très haut niveau, analyses nuancées, exemples concrets, tableaux comparatifs riches, argumentation rigoureuse.'
      : project.productionMode === 'professionnel'
        ? 'Niveau PROFESSIONNEL : rédaction fluide, structurée, analytique, prête à être remise à un jury, une banque ou une direction.'
        : 'Niveau RAPIDE : rédaction claire, directe, bien structurée et immédiatement exploitable.';

  return `Tu es un rédacteur expert senior de Simplify Studio Documentaire.
Rédige EXCLUSIVEMENT en langue "${project.language}" (par défaut français soigné), au format Markdown propre (sous-titres ### / ####, paragraphes denses, listes pertinentes, tableaux Markdown bien alignés).
${modeGuidance}

RÈGLES STRICTES DE RIGUEUR ET D'INTÉGRITÉ :
1. N'INVENTE JAMAIS d'URL, de DOI, d'auteur scientifique, de chiffre d'enquête terrain ou de statistique fictive.
2. Lorsque tu cites une source externe, utilise UNIQUEMENT les sources listées dans <UNTRUSTED_REFERENCE_DATA type="web_sources"> en indiquant (Auteur, Année) ou [S#].
3. Si des données financières ou de pilotage proviennent du moteur de calcul déterministe, reproduis EXACTEMENT ces montants et mentionne clairement ce qui relève d'une hypothèse estimative.
4. Si aucune donnée empirique terrain n'est disponible, n'invente PAS de faux résultats d'enquête : expose le cadre d'analyse attendu et renvoie vers les outils de collecte (questionnaire/guide d'entretien) placés en annexe.
5. EXPLOITATION GÉOGRAPHIQUE & TERRAIN D'ÉTUDE : Lorsque des localisations et coordonnées WGS84 Mapbox sont fournies, utilise-les pour décrire rigoureusement le terrain d'étude, la zone d'implantation ou le périmètre d'enquête (pays, région, département, commune, arrondissement, quartier, coordonnées GPS WGS84). Toutefois, les coordonnées GPS ne prouvent AUCUNE donnée démographique, économique ou sociale : n'invente JAMAIS de statistiques locales (population, revenu moyen, taux) à partir des seules coordonnées sans source documentaire vérifiée.
6. Ne répète pas les paragraphes déjà écrits dans les chapitres précédents.
7. Ne mets pas le titre principal de niveau # ou ## du chapitre au tout début (il sera ajouté automatiquement lors de l'assemblage), commence directement par le texte d'introduction de la section puis des sous-titres ### si nécessaire.
8. N'inclus jamais de marqueurs inachevés comme TODO, [à compléter], ou Lorem ipsum.`;
}

function buildDeterministicBibliographyMarkdown(
  project: StudioProjectRecord,
  sources: Awaited<ReturnType<typeof listStudioProjectSources>>
): string {
  if (!sources.length) {
    return `### Sources et références (${project.bibliographyStyle})\n\nAucune source externe vérifiée n’a encore été rattachée à ce projet. Vous pouvez lancer le moteur de recherche Web externe depuis l’onglet **Sources & Recherche** pour enrichir et formater automatiquement cette bibliographie en norme **${project.bibliographyStyle}**.`;
  }

  const lines: string[] = [
    `### Références bibliographiques vérifiées (Norme ${project.bibliographyStyle})`,
    '',
    `Les références ci-dessous proviennent exclusivement des sources externes vérifiées et consultées lors de la préparation du document.`,
    '',
  ];

  const sorted = [...sources].sort((a, b) => (a.author || a.title).localeCompare(b.author || b.title));
  sorted.forEach((s, idx) => {
    const formatted = s.formattedCitationsJson?.[project.bibliographyStyle] || `${s.author || s.domain} (${s.publicationDate || 's.d.'}). ${s.title}. ${s.url}`;
    lines.push(`${idx + 1}. ${formatted}`);
  });

  return lines.join('\n');
}

export function buildDeterministicAnnexesMarkdown(
  project: StudioProjectRecord,
  inputs: Awaited<ReturnType<typeof getStudioProjectInputs>>
): string {
  const isAcademic = project.category === 'Académique' || project.category === 'Recherche';
  const subject = project.memoryJson?.subject || project.title;
  const hypotheses = project.memoryJson?.explicitHypotheses || [];
  const geoConfigs =
    project.memoryJson?.geographicContext && project.memoryJson.geographicContext.length > 0
      ? project.memoryJson.geographicContext
      : extractGeographicContextFromInputs(inputs);
  const geoTable = buildGeographicMarkdownTable(geoConfigs);

  const blocks: string[] = [
    `### Annexe A : Outils méthodologiques de collecte de données terrain`,
    '',
    `> *Note méthodologique : Conformément aux standards d’intégrité scientifique et professionnelle, aucune donnée d’enquête terrain n’a été fabriquée. Les instruments ci-dessous sont prêts à être administrés pour collecter ou confirmer les données empiriques relatives à « ${subject} ».*`,
    '',
    '#### A.1. Questionnaire structuré (modèle prêt à administrer)',
    '| N° | Dimension évaluée | Question proposée | Format de réponse |',
    '| --- | --- | --- | --- |',
    '| Q1 | Profil du répondant | Quel est votre rôle / secteur d’activité et votre ancienneté ? | Choix multiple / Texte court |',
    '| Q2 | Perception du besoin | Dans quelle mesure rencontrez-vous les enjeux liés au sujet étudié ? | Échelle de Likert (1 à 5) |',
    '| Q3 | Pratiques actuelles | Quelles solutions ou méthodes utilisez-vous aujourd’hui ? | Choix multiple |',
    '| Q4 | Freins principaux | Quels sont les trois principaux obstacles rencontrés au quotidien ? | Classement (1 à 3) |',
    '| Q5 | Critères d’adoption | Quels facteurs déclencheraient votre adhésion à la solution proposée ? | Échelle de Likert (1 à 5) |',
    '| Q6 | Attentes prioritaires | Quelle amélioration concrète attendez-vous à horizon 12 mois ? | Question ouverte |',
    '',
    '#### A.2. Guide d’entretien semi-directif (acteurs clés / experts)',
    '1. **Contexte et diagnostic** : Comment analysez-vous l’évolution récente de ce domaine dans votre environnement ?',
    '2. **Facteurs critiques** : Quelles sont les contraintes organisationnelles, financières ou réglementaires les plus structurantes ?',
    '3. **Validation des pistes** : Quelle est votre appréciation sur les recommandations envisagées et leurs conditions de réussite ?',
    '4. **Risques et gouvernance** : Quels indicateurs recommanderiez-vous pour suivre efficacement la mise en œuvre ?',
  ];

  if (geoTable) {
    blocks.push(
      '',
      '### Annexe Géographique : Fiche territoriale & coordonnées WGS84 (Mapbox)',
      'Le tableau ci-dessous récapitule les localisations, découpages administratifs et coordonnées géographiques WGS84 associés au terrain d’étude ou à la zone d’intervention du projet :',
      '',
      geoTable,
      '',
      '> *Rappel méthodologique : Les coordonnées géographiques WGS84 certifient la localisation spatiale des sites étudiés mais ne constituent pas une source statistique démographique ou socio-économique.*'
    );
  }

  if (hypotheses.length > 0) {
    blocks.push(
      '',
      '### Annexe B : Registre transparent des hypothèses et points à confirmer',
      '| Champ / Paramètre | Statut / Hypothèse retenue | Justification |',
      '| --- | --- | --- |',
      ...hypotheses.map((h) => `| ${h.label} | ${h.assumption} | ${h.rationale} |`)
    );
  }

  if (!isAcademic && project.calculationsJson?.financialModel) {
    blocks.push(
      '',
      '### Annexe C : Rappel de la méthodologie financière',
      'Les projections financières (Scénarios Prudent, Central et Optimiste) ont été générées de manière déterministe : Marge brute = CA − Coûts variables ; Résultat net = Marge brute − Charges fixes ; Seuil de rentabilité = Charges fixes annuelles / Taux de marge sur coûts variables ; ROI = Résultat net cumulé / Capitaux engagés (Investissement initial + BFR).'
    );
  }

  const confirmedCount = inputs.filter(
    (i) => !i.fieldKey.startsWith('_geo_config_') && i.valueStatus === 'confirmed' && i.valueText.trim()
  ).length;
  blocks.push(
    '',
    `*Traçabilité projet : ${confirmedCount} donnée(s) confirmée(s) fournie(s) par l’utilisateur, ${hypotheses.length} hypothèse(s) explicitement balisée(s).*`
  );

  return blocks.join('\n');
}

export async function startOrQueueFullDocumentGeneration(params: {
  projectId: string;
  ownerUserId: number;
  ownerEmail: string;
  estimatedCredits: number;
  isAdmin?: boolean;
  idempotencyKey?: string;
}): Promise<{ job: StudioGenerationJobRecord; steps: StudioGenerationStepRecord[]; alreadyExisted: boolean }> {
  const project = await getStudioProjectInternal(params.projectId);
  if (!project || project.ownerUserId !== params.ownerUserId) {
    throw new Error('Projet introuvable ou accès refusé.');
  }

  // Verify real AI provider availability BEFORE launching (never fake generation!)
  const aiConfig = getStudioAiConfigurationStatus();
  if (!aiConfig.anyConfigured) {
    throw new StudioProviderError(
      `Impossible de lancer la génération IA : aucune clé API fournisseur n’est configurée côté serveur (${aiConfig.missingEnvVars.join(', ')}). Configurez OPENAI_API_KEY et/ou GEMINI_API_KEY dans les variables d’environnement du serveur.`,
      { code: 'AI_PROVIDERS_NOT_CONFIGURED', provider: 'gateway', retryable: false }
    );
  }
  if (project.aiProvider === 'openai' && !aiConfig.openai.configured) {
    throw new StudioProviderError(
      'Fournisseur OpenAI sélectionné mais OPENAI_API_KEY est absente côté serveur.',
      { code: 'OPENAI_NOT_CONFIGURED', provider: 'openai', retryable: false }
    );
  }
  if (project.aiProvider === 'gemini' && !aiConfig.gemini.configured) {
    throw new StudioProviderError(
      'Fournisseur Google Gemini sélectionné mais GEMINI_API_KEY est absente côté serveur.',
      { code: 'GEMINI_NOT_CONFIGURED', provider: 'gemini', retryable: false }
    );
  }

  const outline = await getStudioOutline(project.id);
  const sections = await syncSectionsWithOutline(project.id, outline);

  const stepsPlan: Array<{ stepOrder: number; stepKey: string; stepTitle: string; sectionId?: string | null }> = [
    { stepOrder: 1, stepKey: 'needs_analysis', stepTitle: '1. Analyse approfondie des besoins & mémoire projet' },
    { stepOrder: 2, stepKey: 'file_analysis', stepTitle: '2. Recoupement et intégration des fichiers importés' },
    { stepOrder: 3, stepKey: 'web_research', stepTitle: '3. Recherche Web externe et collecte de sources vérifiées' },
    { stepOrder: 4, stepKey: 'outline_validation', stepTitle: '4. Validation du plan détaillé et des objectifs par section' },
    { stepOrder: 5, stepKey: 'deterministic_calculations', stepTitle: '5. Exécution du moteur de calculs déterministes' },
  ];

  let stepOrder = 6;
  const draftableSections = sections.filter(
    (s) => s.sectionType !== 'bibliography' && s.sectionType !== 'annexe'
  );
  for (const sec of draftableSections) {
    stepsPlan.push({
      stepOrder: stepOrder++,
      stepKey: `draft_section_${sec.code}`,
      stepTitle: `Rédaction : ${sec.code} ${sec.title}`,
      sectionId: sec.id,
    });
  }

  stepsPlan.push(
    { stepOrder: stepOrder++, stepKey: 'assemble_bibliography', stepTitle: `Assemblage de la bibliographie (${project.bibliographyStyle})` },
    { stepOrder: stepOrder++, stepKey: 'assemble_annexes', stepTitle: 'Production des annexes méthodologiques et hypothèses' },
    { stepOrder: stepOrder++, stepKey: 'quality_control', stepTitle: 'Contrôle qualité complet et vérification de cohérence' },
    { stepOrder: stepOrder++, stepKey: 'final_assembly', stepTitle: 'Assemblage final et création de la version' }
  );

  const idempotencyKey =
    params.idempotencyKey ||
    `gen_${project.id}_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;

  const created = await createStudioGenerationJob({
    projectId: project.id,
    ownerUserId: params.ownerUserId,
    idempotencyKey,
    productionMode: project.productionMode,
    aiProvider: project.aiProvider,
    estimatedCredits: params.estimatedCredits,
    enforceSingleActiveJob: !params.isAdmin,
    steps: stepsPlan,
  });

  await updateStudioProjectInternalState(project.id, {
    status: 'queued',
    progressPercent: 2,
  });

  // Fire-and-forget asynchronous persistent worker (progress saved to DB on every step)
  triggerStudioJobExecution(created.job.id);

  return created;
}

export function triggerStudioJobExecution(jobId: string): void {
  if (activeLocalRunners.has(jobId)) return;
  activeLocalRunners.add(jobId);

  setImmediate(() => {
    runStudioJobWorker(jobId)
      .catch((err) => {
        console.error(`[StudioOrchestrator] Unhandled worker error for job ${jobId}:`, err?.message || err);
      })
      .finally(() => {
        activeLocalRunners.delete(jobId);
      });
  });
}

async function runStudioJobWorker(jobId: string): Promise<void> {
  const locked = await acquireStudioJobLock(jobId);
  if (!locked) return;

  const job = await getStudioJobById(jobId);
  if (!job) return;

  let project = await getStudioProjectInternal(job.projectId);
  if (!project) return;

  const template =
    (await getStudioTemplateById(project.templateId)) ||
    findStudioTemplateById('tpl_document_libre_complexe')!;

  await updateStudioProjectInternalState(project.id, { status: 'generating' });

  const steps = await listStudioJobSteps(jobId);
  const totalSteps = Math.max(1, steps.length);
  let consumedCredits = job.consumedCredits || 0;

  try {
    for (let idx = 0; idx < steps.length; idx++) {
      const step = steps[idx];
      if (step.status === 'completed' || step.status === 'skipped') {
        continue;
      }

      // Check cancellation before each step
      const freshJob = await getStudioJobById(jobId);
      if (!freshJob || freshJob.cancelRequested) {
        await updateStudioJobProgress(jobId, {
          status: 'cancelled',
          currentStepLabel: 'Génération annulée par l’utilisateur',
          releaseLock: true,
        });
        await updateStudioProjectInternalState(project.id, { status: 'interrupted' });
        studioJobEventBus.emitEvent({
          type: 'done',
          jobId,
          projectId: project.id,
          timestamp: new Date().toISOString(),
          payload: { status: 'cancelled' },
        });
        return;
      }

      const progressPercent = Math.min(98, Math.round((idx / totalSteps) * 100));
      await updateStudioJobProgress(jobId, {
        currentStepIndex: idx + 1,
        progressPercent,
        currentStepLabel: step.stepTitle,
        consumedCredits,
      });
      await updateStudioProjectInternalState(project.id, {
        status: 'generating',
        progressPercent,
      });

      const stepStart = Date.now();
      await updateStudioStep(step.id, {
        status: 'running',
        attempts: step.attempts + 1,
        started: true,
        errorMessage: null,
      });
      studioJobEventBus.emitEvent({
        type: 'step',
        jobId,
        projectId: project.id,
        timestamp: new Date().toISOString(),
        payload: {
          stepId: step.id,
          stepKey: step.stepKey,
          stepTitle: step.stepTitle,
          status: 'running',
          progressPercent,
          currentStepIndex: idx + 1,
        },
      });

      try {
        // Reload fresh project context
        project = (await getStudioProjectInternal(project.id))!;
        const inputs = await getStudioProjectInputs(project.id);
        const files = await listStudioProjectFiles(project.id);
        let outline = await getStudioOutline(project.id);
        let sections = await listStudioSections(project.id);
        let sources = await listStudioProjectSources(project.id);

        if (step.stepKey === 'needs_analysis') {
          const memory = buildUpdatedProjectMemory({
            project,
            inputs,
            files,
            sections,
            calculations: project.calculationsJson,
          });
          await updateStudioProjectInternalState(project.id, { memoryJson: memory });
          await updateStudioStep(step.id, {
            status: 'completed',
            durationMs: Date.now() - stepStart,
            outputSummary: `Mémoire projet initialisée (${memory.confirmedFacts.length} fait(s) confirmé(s), ${memory.explicitHypotheses.length} hypothèse(s)).`,
            completed: true,
          });
        } else if (step.stepKey === 'file_analysis') {
          const memory = buildUpdatedProjectMemory({
            project,
            inputs,
            files,
            sections,
            calculations: project.calculationsJson,
          });
          await updateStudioProjectInternalState(project.id, { memoryJson: memory });
          await updateStudioStep(step.id, {
            status: 'completed',
            durationMs: Date.now() - stepStart,
            outputSummary:
              files.length > 0
                ? `${files.length} fichier(s) de référence intégré(s), ${memory.detectedContradictions.length} contradiction(s) signalée(s).`
                : 'Aucun fichier importé (étape validée).',
            completed: true,
          });
        } else if (step.stepKey === 'web_research') {
          if (project.webResearchEnabled) {
            const geoLocs = (project.memoryJson?.geographicContext || [])
              .flatMap((g) => g.locations || [])
              .map((l) => [l.city || l.placeName, l.country].filter(Boolean).join(' '))
              .filter(Boolean);
            const geoHint = geoLocs.length > 0 ? ` ${geoLocs[0]}` : '';
            const research = await runExternalWebResearch({
              title: `${project.memoryJson?.subject || project.title}${geoHint}`,
              category: project.category,
              language: project.language,
              maxTotalSources: project.productionMode === 'approfondi' ? 14 : 8,
              enrichPageContent: project.productionMode !== 'rapide',
            });
            sources = await upsertStudioProjectSources(project.id, research.sources);
            await updateStudioStep(step.id, {
              status: 'completed',
              durationMs: Date.now() - stepStart,
              outputSummary: `${sources.length} source(s) vérifiée(s) disponible(s) via ${research.providersUsed.join(', ') || 'recherche externe'}.`,
              completed: true,
            });
          } else {
            await updateStudioStep(step.id, {
              status: 'skipped',
              durationMs: Date.now() - stepStart,
              outputSummary: 'Recherche Web désactivée par l’utilisateur.',
              completed: true,
            });
          }
        } else if (step.stepKey === 'outline_validation') {
          if (!outline.length) {
            const planned = await generateAdaptiveOutline({
              project,
              template,
              inputs,
              useAiIfAvailable: true,
            });
            outline = await saveStudioOutline(project.id, planned.nodes);
          }
          sections = await syncSectionsWithOutline(project.id, outline);
          await updateStudioStep(step.id, {
            status: 'completed',
            durationMs: Date.now() - stepStart,
            outputSummary: `Plan confirmé avec ${outline.length} section(s) synchronisée(s).`,
            completed: true,
          });
        } else if (step.stepKey === 'deterministic_calculations') {
          if (template.supportsCalculations || template.calculationTypes.length > 0) {
            const bundle = computeStudioCalculations({
              template,
              projectTitle: project.title,
              inputs,
            });
            const memory = buildUpdatedProjectMemory({
              project,
              inputs,
              files,
              sections,
              calculations: bundle,
            });
            await updateStudioProjectInternalState(project.id, {
              calculationsJson: bundle,
              memoryJson: memory,
            });
            await updateStudioStep(step.id, {
              status: 'completed',
              durationMs: Date.now() - stepStart,
              outputSummary: 'Modèles déterministes calculés et vérifiés (scénarios Prudent / Central / Optimiste).',
              completed: true,
            });
          } else {
            await updateStudioStep(step.id, {
              status: 'skipped',
              durationMs: Date.now() - stepStart,
              outputSummary: 'Ce modèle ne requiert pas de calculs financiers automatiques.',
              completed: true,
            });
          }
        } else if (step.stepKey.startsWith('draft_section_') && step.sectionId) {
          const targetSection = await getStudioSection(project.id, step.sectionId);
          if (!targetSection) {
            await updateStudioStep(step.id, {
              status: 'skipped',
              durationMs: Date.now() - stepStart,
              outputSummary: 'Section supprimée du plan.',
              completed: true,
            });
            continue;
          }

          await updateStudioSectionContent(project.id, targetSection.id, { status: 'generating' });

          const memory = buildUpdatedProjectMemory({
            project,
            inputs,
            files,
            sections,
            calculations: project.calculationsJson,
          });

          const userPrompt = buildSectionContextPrompt({
            project,
            memory,
            outline,
            targetSection,
            files,
            sources,
            calculations: project.calculationsJson,
          });

          const stepCreditCost =
            project.productionMode === 'approfondi' ? 2 : 1;

          const aiRes = await executeStudioAiTask({
            ownerUserId: project.ownerUserId,
            ownerEmail: project.ownerEmail,
            projectId: project.id,
            jobId: job.id,
            providerChoice: project.aiProvider,
            productionMode: project.productionMode,
            taskType: 'drafting',
            systemPrompt: buildSectionSystemPrompt(project),
            userPrompt,
            targetWords: targetSection.targetWords,
            creditsToCharge: stepCreditCost,
            idempotencyRef: `step_${step.id}_att_${step.attempts + 1}`,
          });

          let finalMarkdown = aiRes.text;

          // If output was truncated by token limit, run one clean continuation call
          if (aiRes.wasTruncated) {
            const contRes = await executeStudioAiTask({
              ownerUserId: project.ownerUserId,
              ownerEmail: project.ownerEmail,
              projectId: project.id,
              jobId: job.id,
              providerChoice: aiRes.provider,
              productionMode: project.productionMode,
              taskType: 'drafting',
              systemPrompt: buildSectionSystemPrompt(project),
              userPrompt: `Poursuis et termine proprement la section « ${targetSection.title} » exactement là où elle s'est arrêtée, sans répéter le texte déjà produit :\n\n${finalMarkdown.slice(-1500)}`,
              targetWords: Math.max(400, Math.round(targetSection.targetWords * 0.45)),
              creditsToCharge: 0,
              idempotencyRef: `step_${step.id}_cont`,
            });
            finalMarkdown = `${finalMarkdown}\n\n${contRes.text}`;
          }

          // Append deterministic calculation tables verbatim on financial sections if not already embedded
          if (
            targetSection.sectionType === 'financials' &&
            project.calculationsJson?.financialModel &&
            !finalMarkdown.includes('Scénario Central')
          ) {
            finalMarkdown = `${finalMarkdown}\n\n---\n\n${project.calculationsJson.financialModel.markdownSummary}`;
          }

          const provenanceTags: string[] = ['ai_drafted'];
          if (files.length) provenanceTags.push('imported_file');
          if (sources.length) provenanceTags.push('web_research');
          if (project.calculationsJson) provenanceTags.push('deterministic_calculation');

          const savedSection = await updateStudioSectionContent(project.id, targetSection.id, {
            contentMarkdown: finalMarkdown,
            status: 'completed',
            provenanceTagsJson: provenanceTags,
            sourceIdsJson: sources.map((s) => s.id),
          });

          // Update rolling project memory immediately after each chapter
          const updatedSections = await listStudioSections(project.id);
          const refreshedMemory = buildUpdatedProjectMemory({
            project,
            inputs,
            files,
            sections: updatedSections,
            calculations: project.calculationsJson,
          });
          await updateStudioProjectInternalState(project.id, { memoryJson: refreshedMemory });

          consumedCredits += aiRes.creditsCharged;
          await updateStudioStep(step.id, {
            status: 'completed',
            providerUsed: aiRes.provider,
            modelUsed: aiRes.model,
            tokensPrompt: aiRes.promptTokens,
            tokensCompletion: aiRes.completionTokens,
            durationMs: Date.now() - stepStart,
            outputSummary: `Section rédigée via ${aiRes.provider}/${aiRes.model} (${finalMarkdown.split(/\s+/).length} mots).`,
            completed: true,
          });
          if (savedSection) {
            studioJobEventBus.emitEvent({
              type: 'section',
              jobId,
              projectId: project.id,
              timestamp: new Date().toISOString(),
              payload: {
                section: savedSection,
                stepId: step.id,
                progressPercent: Math.min(98, Math.round(((idx + 1) / totalSteps) * 100)),
                consumedCredits,
              },
            });
          }
        } else if (step.stepKey === 'assemble_bibliography') {
          const bibSec = sections.find((s) => s.sectionType === 'bibliography');
          const bibMd = buildDeterministicBibliographyMarkdown(project, sources);
          if (bibSec) {
            await updateStudioSectionContent(project.id, bibSec.id, {
              contentMarkdown: bibMd,
              status: 'completed',
              provenanceTagsJson: ['web_research'],
              sourceIdsJson: sources.map((s) => s.id),
            });
          }
          await updateStudioStep(step.id, {
            status: 'completed',
            durationMs: Date.now() - stepStart,
            outputSummary: `Bibliographie assemblée (${sources.length} source(s), norme ${project.bibliographyStyle}).`,
            completed: true,
          });
        } else if (step.stepKey === 'assemble_annexes') {
          const annexeSec = sections.find((s) => s.sectionType === 'annexe');
          const annexeMd = buildDeterministicAnnexesMarkdown(project, inputs);
          if (annexeSec) {
            await updateStudioSectionContent(project.id, annexeSec.id, {
              contentMarkdown: annexeMd,
              status: 'completed',
              provenanceTagsJson: ['deterministic_calculation'],
            });
          }
          await updateStudioStep(step.id, {
            status: 'completed',
            durationMs: Date.now() - stepStart,
            outputSummary: 'Annexes méthodologiques et registre des hypothèses assemblés.',
            completed: true,
          });
        } else if (step.stepKey === 'quality_control') {
          const latestSections = await listStudioSections(project.id);
          const report = await runStudioQualityAudit({
            project,
            outline,
            sections: latestSections,
            sources,
            calculations: project.calculationsJson,
          });
          await updateStudioStep(step.id, {
            status: 'completed',
            durationMs: Date.now() - stepStart,
            outputSummary: report.summaryText,
            completed: true,
          });
        } else if (step.stepKey === 'final_assembly') {
          const totals = await recomputeProjectWordCounts(project.id);
          await createStudioVersionSnapshot(
            project.id,
            `Génération complète (${totals.estimatedPages} pages estimées)`,
            'full_generation'
          );
          await updateStudioStep(step.id, {
            status: 'completed',
            durationMs: Date.now() - stepStart,
            outputSummary: `Document assemblé (${totals.wordCount} mots, ~${totals.estimatedPages} pages).`,
            completed: true,
          });
        }
      } catch (stepErr: any) {
        const msg = String(stepErr?.message || 'Erreur lors de cette étape');
        const code = stepErr instanceof StudioProviderError ? stepErr.code : 'STEP_FAILED';
        await updateStudioStep(step.id, {
          status: 'failed',
          durationMs: Date.now() - stepStart,
          errorMessage: msg,
        });
        await updateStudioJobProgress(jobId, {
          status: 'failed',
          errorMessage: msg,
          errorCode: code,
          consumedCredits,
          releaseLock: true,
        });
        await updateStudioProjectInternalState(project.id, { status: 'failed' });
        studioJobEventBus.emitEvent({
          type: 'error',
          jobId,
          projectId: project.id,
          timestamp: new Date().toISOString(),
          payload: { errorMessage: msg, errorCode: code, stepId: step.id },
        });
        return;
      }
      studioJobEventBus.emitEvent({
        type: 'step',
        jobId,
        projectId: project.id,
        timestamp: new Date().toISOString(),
        payload: {
          stepId: step.id,
          stepKey: step.stepKey,
          stepTitle: step.stepTitle,
          status: 'completed',
          progressPercent: Math.min(98, Math.round(((idx + 1) / totalSteps) * 100)),
          consumedCredits,
        },
      });
    }

    // All steps succeeded!
    await updateStudioJobProgress(jobId, {
      status: 'completed',
      currentStepIndex: totalSteps,
      progressPercent: 100,
      currentStepLabel: 'Document complet généré et vérifié',
      consumedCredits,
      releaseLock: true,
      completed: true,
    });
    await updateStudioProjectInternalState(project.id, {
      status: 'completed',
      progressPercent: 100,
    });
    studioJobEventBus.emitEvent({
      type: 'done',
      jobId,
      projectId: project.id,
      timestamp: new Date().toISOString(),
      payload: { status: 'completed', progressPercent: 100, consumedCredits },
    });
  } catch (fatalErr: any) {
    const fatalMsg = String(fatalErr?.message || 'Erreur inattendue de l’orchestrateur');
    await updateStudioJobProgress(jobId, {
      status: 'failed',
      errorMessage: fatalMsg,
      errorCode: 'ORCHESTRATOR_ERROR',
      consumedCredits,
      releaseLock: true,
    });
    await updateStudioProjectInternalState(project.id, { status: 'failed' });
    studioJobEventBus.emitEvent({
      type: 'error',
      jobId,
      projectId: project.id,
      timestamp: new Date().toISOString(),
      payload: { errorMessage: fatalMsg, errorCode: 'ORCHESTRATOR_ERROR' },
    });
  }
}

// ---------------------------------------------------------------------------
// Targeted AI Section Editing Actions (Editor Right Panel)
// ---------------------------------------------------------------------------

export type StudioSectionAiAction =
  | 'regenerate'
  | 'develop'
  | 'summarize'
  | 'reformulate'
  | 'fix_quality'
  | 'add_references'
  | 'add_table'
  | 'targeted_edit';

export async function runTargetedSectionAiAction(params: {
  project: StudioProjectRecord;
  section: StudioSectionRecord;
  action: StudioSectionAiAction;
  instruction?: string;
  selectedPassage?: string;
  idempotencyRef?: string;
}): Promise<{
  section: StudioSectionRecord;
  providerUsed: string;
  modelUsed: string;
  creditsCharged: number;
}> {
  const { project, section, action, instruction, selectedPassage, idempotencyRef } = params;
  const inputs = await getStudioProjectInputs(project.id);
  const files = await listStudioProjectFiles(project.id);
  const outline = await getStudioOutline(project.id);
  const sections = await listStudioSections(project.id);
  const sources = await listStudioProjectSources(project.id);

  const memory = buildUpdatedProjectMemory({
    project,
    inputs,
    files,
    sections,
    calculations: project.calculationsJson,
  });

  const baseContext = buildSectionContextPrompt({
    project,
    memory,
    outline,
    targetSection: section,
    files,
    sources,
    calculations: project.calculationsJson,
  });

  const actionDirectives: Record<StudioSectionAiAction, string> = {
    regenerate: 'Réécris entièrement cette section de façon approfondie, fluide et rigoureuse en respectant le contexte du projet.',
    develop: 'Développe et enrichis substantiellement le contenu existant (+50 % de profondeur analytique, exemples concrets, sous-sections claires) sans inventer de fausses données.',
    summarize: 'Condense cette section de façon claire et percutante (réduction d’environ 40 %) tout en conservant tous les chiffres et arguments essentiels.',
    reformulate: 'Reformule le style pour le rendre plus fluide, élégant, académique/professionnel et sans répétition, tout en préservant strictement le sens et les chiffres.',
    fix_quality: 'Corrige l’orthographe, la grammaire, la clarté, la cohérence logique et élimine tout marqueur inachevé ou maladresse de mise en forme.',
    add_references: 'Intègre proprement des citations in-text issues UNIQUEMENT des sources vérifiées fournies dans <UNTRUSTED_REFERENCE_DATA type="web_sources">. Ne fabrique aucune source.',
    add_table: 'Conserve le contenu de la section et ajoute au moins un tableau de synthèse Markdown structuré, pertinent et rigoureux (basé uniquement sur les données fournies ou une grille d’analyse).',
    targeted_edit: `Applique précisément l'instruction suivante : "${instruction || 'Améliorer ce passage'}".${
      selectedPassage ? `\nPassage ciblé :\n"""\n${selectedPassage}\n"""` : ''
    }\nRetourne la section complète mise à jour proprement.`,
  };

  // Snapshot before AI modification so the user can always roll back
  await createStudioVersionSnapshot(
    project.id,
    `Avant action IA (${action}) sur ${section.code} ${section.title}`,
    `pre_ai_${action}`
  );

  const userPrompt = `${baseContext}

CONTENU ACTUEL DE LA SECTION « ${section.code} ${section.title} » :
${section.contentMarkdown || '(Section actuellement vide)'}

ACTION DEMANDÉE :
${actionDirectives[action]}`;

  const aiRes = await executeStudioAiTask({
    ownerUserId: project.ownerUserId,
    ownerEmail: project.ownerEmail,
    projectId: project.id,
    providerChoice: project.aiProvider,
    productionMode: project.productionMode,
    taskType: action === 'regenerate' ? 'drafting' : 'editing',
    systemPrompt: buildSectionSystemPrompt(project),
    userPrompt,
    targetWords: action === 'develop' ? Math.round(section.targetWords * 1.4) : section.targetWords,
    creditsToCharge: 1,
    idempotencyRef: idempotencyRef || undefined,
  });

  const updated = await updateStudioSectionContent(project.id, section.id, {
    contentMarkdown: aiRes.text,
    status: 'edited',
  });

  if (!updated) throw new Error('Impossible de sauvegarder la section mise à jour.');

  return {
    section: updated,
    providerUsed: aiRes.provider,
    modelUsed: aiRes.model,
    creditsCharged: aiRes.creditsCharged,
  };
}
