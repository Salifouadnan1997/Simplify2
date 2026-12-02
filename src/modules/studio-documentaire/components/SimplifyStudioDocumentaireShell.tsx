/**
 * Simplify Studio Documentaire — Independent Root Workspace Shell
 *
 * Orchestrates:
 * - Dashboard view
 * - New Project Template Selection
 * - 3-Tab Project Cadrage Wizard (Smart Form -> Files & Research -> Outline & Launch)
 * - 3-Panel Independent Document Editor
 * - Live polling of persistent server-side generation jobs
 *
 * Zero coupling to legacy DocumentEditor or legacy document routes.
 */

import React, { useCallback, useEffect, useState } from 'react';
import { studioApiClient } from '../services/studioApiClient';
import type {
  StudioBibliographyStyle,
  StudioOutlineNode,
  StudioProject,
  StudioProjectBundle,
  StudioProjectInput,
  StudioStatusPayload,
  StudioTemplate,
  StudioVisualStyle,
} from '../types/studioClientTypes';
import { StudioDashboard } from './StudioDashboard';
import { TemplateGalleryStep } from './TemplateGalleryStep';
import { SmartFormStep } from './SmartFormStep';
import { FilesAndResearchStep } from './FilesAndResearchStep';
import { OutlineAndLaunchStep } from './OutlineAndLaunchStep';
import { StudioDocumentEditor } from './StudioDocumentEditor';

interface SimplifyStudioDocumentaireShellProps {
  currentUser: { uid: string; email?: string | null; displayName?: string | null } | null;
  onRequestLogin?: () => void;
  onClose?: () => void;
}

type StudioScreen = 'dashboard' | 'create' | 'wizard' | 'editor';
type WizardSubStep = 'form' | 'files_research' | 'outline_launch';

export const SimplifyStudioDocumentaireShell: React.FC<SimplifyStudioDocumentaireShellProps> = ({
  currentUser,
  onRequestLogin,
}) => {
  const [screen, setScreen] = useState<StudioScreen>('dashboard');
  const [wizardStep, setWizardStep] = useState<WizardSubStep>('form');

  const [status, setStatus] = useState<StudioStatusPayload | null>(null);
  const [templates, setTemplates] = useState<StudioTemplate[]>([]);
  const [projects, setProjects] = useState<StudioProject[]>([]);
  const [bundle, setBundle] = useState<StudioProjectBundle | null>(null);
  const [estimate, setEstimate] = useState<{
    estimatedCredits: number;
    estimatedSections: number;
    estimatedDurationMinutes: number;
    canProceed: boolean;
    blockingReason?: string;
  } | null>(null);

  const [loadingDashboard, setLoadingDashboard] = useState(true);
  const [loadingTemplates, setLoadingTemplates] = useState(false);
  const [templatesError, setTemplatesError] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [toast, setToast] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);
  const [researchWarnings, setResearchWarnings] = useState<string[]>([]);

  const showToast = useCallback((type: 'success' | 'error' | 'info', text: string) => {
    setToast({ type, text });
    setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 6500);
  }, []);

  const loadTemplatesOnly = useCallback(async () => {
    if (!currentUser) return;
    setLoadingTemplates(true);
    setTemplatesError(null);
    try {
      const tplRes = await studioApiClient.listTemplates();
      const nextList = Array.isArray(tplRes?.templates) ? tplRes.templates : [];
      setTemplates(nextList);
      if (nextList.length === 0) {
        setTemplatesError('Aucun type de document n’a été retourné par le serveur.');
      }
    } catch (err: any) {
      setTemplatesError(err?.message || 'Impossible de charger les types de documents.');
    } finally {
      setLoadingTemplates(false);
    }
  }, [currentUser]);

  const loadDashboardData = useCallback(async () => {
    if (!currentUser) {
      setLoadingDashboard(false);
      return;
    }
    setLoadingDashboard(true);
    setLoadingTemplates(true);
    setTemplatesError(null);
    try {
      const [stSettled, tplSettled, projSettled] = await Promise.allSettled([
        studioApiClient.getStatus(),
        studioApiClient.listTemplates(),
        studioApiClient.listProjects(),
      ]);

      if (stSettled.status === 'fulfilled') {
        setStatus(stSettled.value);
      }
      if (tplSettled.status === 'fulfilled') {
        setTemplates(tplSettled.value.templates || []);
      } else {
        setTemplatesError(
          tplSettled.reason?.message || 'Impossible de charger les types de documents.'
        );
      }
      if (projSettled.status === 'fulfilled') {
        setProjects(projSettled.value.projects || []);
      }

      if (
        stSettled.status === 'rejected' &&
        tplSettled.status === 'rejected' &&
        projSettled.status === 'rejected'
      ) {
        showToast(
          'error',
          stSettled.reason?.message || 'Impossible de charger Simplify Studio Documentaire.'
        );
      }
    } finally {
      setLoadingDashboard(false);
      setLoadingTemplates(false);
    }
  }, [currentUser, showToast]);

  useEffect(() => {
    void loadDashboardData();
  }, [loadDashboardData]);

  // Ensure templates are loaded automatically if the user navigates to 'create' while templates is still empty
  useEffect(() => {
    if (screen === 'create' && currentUser && templates.length === 0 && !loadingTemplates) {
      void loadTemplatesOnly();
    }
  }, [screen, currentUser, templates.length, loadingTemplates, loadTemplatesOnly]);

  const loadProjectBundle = useCallback(
    async (projectId: string, refreshEstimate = false) => {
      const res = await studioApiClient.getProjectBundle(projectId);
      setBundle(res);
      if (refreshEstimate) {
        try {
          const estRes = await studioApiClient.estimateGeneration(projectId);
          setEstimate(estRes.estimate);
        } catch {
          // ignore estimate failure
        }
      }
      return res;
    },
    []
  );

  // Live SSE streaming whenever an active generation job is running or pending (with polling fallback)
  useEffect(() => {
    const job = bundle?.activeJob;
    if (!job || (job.status !== 'running' && job.status !== 'pending')) return;

    let fallbackTimer: ReturnType<typeof setInterval> | null = null;

    const startPollingFallback = () => {
      if (fallbackTimer) return;
      fallbackTimer = setInterval(async () => {
        try {
          const res = await studioApiClient.getJobStatus(job.id);
          setBundle((prev) =>
            prev
              ? {
                  ...prev,
                  project: res.project || prev.project,
                  activeJob: res.job || prev.activeJob,
                  activeJobSteps: Array.isArray(res.steps) ? res.steps : prev.activeJobSteps,
                  sections: Array.isArray(res.sections)
                    ? res.sections.filter((s): s is NonNullable<typeof s> => Boolean(s && s.id))
                    : prev.sections,
                }
              : prev
          );
          if (res.job?.status === 'completed') {
            showToast('success', 'Document complet généré et vérifié avec succès !');
            void loadProjectBundle(job.projectId, false);
            void loadDashboardData();
          } else if (res.job?.status === 'failed') {
            showToast('error', res.job.errorMessage || 'La génération s’est interrompue. Vous pouvez la reprendre.');
          }
        } catch {
          // transient hiccup — next poll will recover
        }
      }, 4000);
    };

    const stopSse = studioApiClient.streamJobEvents(job.id, {
      onSnapshot: (res) => {
        if (!res) return;
        setBundle((prev) =>
          prev
            ? {
                ...prev,
                project: res.project || prev.project,
                activeJob: res.job || prev.activeJob,
                activeJobSteps: Array.isArray(res.steps) ? res.steps : prev.activeJobSteps,
                sections: Array.isArray(res.sections)
                  ? res.sections.filter((s): s is NonNullable<typeof s> => Boolean(s && s.id))
                  : prev.sections,
              }
            : prev
        );
      },
      onSection: (ev) => {
        const incomingSection = (ev as any)?.section || ((ev as any)?.payload?.section);
        if (!incomingSection || !incomingSection.id) return;
        const progressPercent =
          typeof (ev as any)?.progressPercent === 'number'
            ? (ev as any).progressPercent
            : (ev as any)?.payload?.progressPercent;
        const consumedCredits =
          typeof (ev as any)?.consumedCredits === 'number'
            ? (ev as any).consumedCredits
            : (ev as any)?.payload?.consumedCredits;
        setBundle((prev) => {
          if (!prev) return prev;
          const cleanPrev = (prev.sections || []).filter((s): s is NonNullable<typeof s> => Boolean(s && s.id));
          const exists = cleanPrev.some((s) => s.id === incomingSection.id);
          const nextSections = exists
            ? cleanPrev.map((s) => (s.id === incomingSection.id ? incomingSection : s))
            : [...cleanPrev, incomingSection];
          return {
            ...prev,
            sections: nextSections,
            activeJob: prev.activeJob
              ? {
                  ...prev.activeJob,
                  progressPercent: typeof progressPercent === 'number' ? progressPercent : prev.activeJob.progressPercent,
                  consumedCredits: typeof consumedCredits === 'number' ? consumedCredits : prev.activeJob.consumedCredits,
                }
              : prev.activeJob,
          };
        });
      },
      onDone: (res) => {
        if (!res) return;
        setBundle((prev) =>
          prev
            ? {
                ...prev,
                project: res.project || prev.project,
                activeJob: res.job || prev.activeJob,
                activeJobSteps: Array.isArray(res.steps) ? res.steps : prev.activeJobSteps,
                sections: Array.isArray(res.sections)
                  ? res.sections.filter((s): s is NonNullable<typeof s> => Boolean(s && s.id))
                  : prev.sections,
              }
            : prev
        );
        if (res.job?.status === 'completed') {
          showToast('success', 'Document complet généré et vérifié avec succès !');
          void loadProjectBundle(job.projectId, false);
          void loadDashboardData();
        } else if (res.job.status === 'failed') {
          showToast('error', res.job.errorMessage || 'La génération s’est interrompue. Vous pouvez la reprendre.');
        }
      },
      onError: () => {
        startPollingFallback();
      },
    });

    return () => {
      stopSse();
      if (fallbackTimer) clearInterval(fallbackTimer);
    };
  }, [bundle?.activeJob?.id, bundle?.activeJob?.status, loadDashboardData, loadProjectBundle, showToast]);

  if (!currentUser) {
    return (
      <div className="max-w-xl mx-auto my-12 rounded-2xl border border-slate-200 bg-white p-8 text-center space-y-4">
        <p className="text-4xl">📚</p>
        <h2 className="text-xl font-bold text-slate-900">Simplify Studio Documentaire</h2>
        <p className="text-sm text-slate-600">
          Connectez-vous à votre compte Simplify pour créer, sauvegarder et produire des mémoires, business plans, études de faisabilité et rapports professionnels complets.
        </p>
        {onRequestLogin && (
          <button
            type="button"
            onClick={onRequestLogin}
            className="px-5 py-2.5 rounded-xl bg-teal-700 text-white text-sm font-semibold hover:bg-teal-800"
          >
            🔐 Se connecter à Simplify
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="min-h-full bg-slate-50/70 px-1.5 sm:px-6 py-4 sm:py-5">
      <div className="max-w-[1440px] mx-auto space-y-4 sm:space-y-5">
        {/* Global Feedback Toast */}
        {toast && (
          <div
            className={`rounded-xl border px-4 py-3 text-xs sm:text-sm font-medium flex items-center justify-between gap-3 ${
              toast.type === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                : toast.type === 'error'
                  ? 'border-rose-200 bg-rose-50 text-rose-900'
                  : 'border-sky-200 bg-sky-50 text-sky-900'
            }`}
          >
            <span>
              {toast.type === 'success' ? '✅ ' : toast.type === 'error' ? '⚠️ ' : 'ℹ️ '}
              {toast.text}
            </span>
            <button type="button" onClick={() => setToast(null)} className="text-xs underline">
              Fermer
            </button>
          </div>
        )}

        {/* VIEW 1: DASHBOARD */}
        {screen === 'dashboard' && (
          <StudioDashboard
            projects={projects}
            status={status}
            loading={loadingDashboard}
            onCreateNew={() => setScreen('create')}
            onRefresh={loadDashboardData}
            onOpenProject={async (proj, mode) => {
              try {
                setBusyAction('open_project');
                await loadProjectBundle(proj.id, mode === 'wizard');
                setWizardStep('form');
                setScreen(mode);
              } catch (err: any) {
                showToast('error', err?.message || 'Impossible d’ouvrir ce projet.');
              } finally {
                setBusyAction(null);
              }
            }}
            onDeleteProject={async (projectId) => {
              try {
                await studioApiClient.deleteProject(projectId);
                setProjects((prev) => prev.filter((p) => p.id !== projectId));
                showToast('success', 'Projet supprimé.');
              } catch (err: any) {
                showToast('error', err?.message || 'Erreur lors de la suppression.');
              }
            }}
          />
        )}

        {/* VIEW 2: CREATE NEW PROJECT */}
        {screen === 'create' && (
          <TemplateGalleryStep
            templates={templates}
            loadingTemplates={loadingTemplates}
            templatesError={templatesError}
            onReloadTemplates={loadTemplatesOnly}
            maxTargetPages={status?.quota?.maxTargetPages || 40}
            creating={busyAction === 'create'}
            onCancel={() => setScreen('dashboard')}
            onCreateProject={async (payload) => {
              setBusyAction('create');
              try {
                const res = await studioApiClient.createProject(payload);
                await loadProjectBundle(res.project.id, true);
                void loadDashboardData();
                setWizardStep('form');
                setScreen('wizard');
                showToast('success', 'Projet initialisé ! Complétez le formulaire intelligent.');
              } catch (err: any) {
                showToast('error', err?.message || 'Erreur lors de la création du projet.');
              } finally {
                setBusyAction(null);
              }
            }}
          />
        )}

        {/* VIEW 3: PROJECT CADRAGE WIZARD */}
        {screen === 'wizard' && bundle && (
          <div className="space-y-5">
            <div className="rounded-xl border border-slate-200 bg-white px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
              <div>
                <button
                  type="button"
                  onClick={() => {
                    setScreen('dashboard');
                    void loadDashboardData();
                  }}
                  className="text-xs font-semibold text-teal-700 hover:underline"
                >
                  ← Retour au tableau de bord
                </button>
                <h2 className="mt-0.5 text-lg font-bold text-slate-900">{bundle.project.title}</h2>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: 'form', label: '2. Formulaire intelligent' },
                    { id: 'files_research', label: '3. Fichiers & Sources' },
                    { id: 'outline_launch', label: '4. Plan & Lancement' },
                  ] as const
                ).map((step) => (
                  <button
                    key={step.id}
                    type="button"
                    onClick={async () => {
                      setWizardStep(step.id);
                      if (step.id === 'outline_launch') {
                        const est = await studioApiClient.estimateGeneration(bundle.project.id).catch(() => null);
                        if (est) setEstimate(est.estimate);
                      }
                    }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                      wizardStep === step.id
                        ? 'bg-teal-700 text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {step.label}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setScreen('editor')}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800 hover:bg-slate-50"
                >
                  ✍️ Éditeur
                </button>
              </div>
            </div>

            {wizardStep === 'form' && (
              <SmartFormStep
                template={bundle.template}
                initialInputs={bundle.inputs}
                saving={busyAction === 'save_inputs'}
                onSaveOnly={async (inputs: StudioProjectInput[]) => {
                  setBusyAction('save_inputs');
                  try {
                    const res = await studioApiClient.saveInputs(bundle.project.id, inputs);
                    setBundle((prev) => (prev ? { ...prev, inputs: res.inputs } : prev));
                    showToast('success', 'Réponses enregistrées.');
                  } catch (err: any) {
                    showToast('error', err?.message || 'Erreur de sauvegarde.');
                  } finally {
                    setBusyAction(null);
                  }
                }}
                onSaveAndContinue={async (inputs: StudioProjectInput[]) => {
                  setBusyAction('save_inputs');
                  try {
                    const res = await studioApiClient.saveInputs(bundle.project.id, inputs);
                    setBundle((prev) => (prev ? { ...prev, inputs: res.inputs } : prev));
                    setWizardStep('files_research');
                    showToast('success', 'Formulaire enregistré.');
                  } catch (err: any) {
                    showToast('error', err?.message || 'Erreur de sauvegarde.');
                  } finally {
                    setBusyAction(null);
                  }
                }}
              />
            )}

            {wizardStep === 'files_research' && (
              <FilesAndResearchStep
                files={bundle.files}
                sources={bundle.sources}
                contradictions={bundle.project.memoryJson?.detectedContradictions || []}
                bibliographyStyle={bundle.project.bibliographyStyle}
                webResearchEnabled={bundle.project.webResearchEnabled}
                uploadingFiles={busyAction === 'upload_files'}
                searchingWeb={busyAction === 'research'}
                researchWarnings={researchWarnings}
                onUploadFiles={async (files) => {
                  setBusyAction('upload_files');
                  try {
                    const res = await studioApiClient.uploadFiles(bundle.project.id, files);
                    setBundle((prev) =>
                      prev
                        ? {
                            ...prev,
                            files: res.files,
                            project: {
                              ...prev.project,
                              memoryJson: {
                                ...prev.project.memoryJson,
                                detectedContradictions: res.contradictions || [],
                              },
                            },
                          }
                        : prev
                    );
                    showToast('success', `${res.uploaded.length} fichier(s) importé(s) et analysé(s).`);
                  } catch (err: any) {
                    showToast('error', err?.message || 'Erreur lors de l’import des fichiers.');
                  } finally {
                    setBusyAction(null);
                  }
                }}
                onDeleteFile={async (fileId) => {
                  await studioApiClient.deleteFile(bundle.project.id, fileId);
                  setBundle((prev) => (prev ? { ...prev, files: prev.files.filter((f) => f.id !== fileId) } : prev));
                }}
                onRunResearch={async (query) => {
                  setBusyAction('research');
                  try {
                    const res = await studioApiClient.runResearch(bundle.project.id, {
                      query: query.trim() || undefined,
                    });
                    setResearchWarnings(res.warnings || []);
                    setBundle((prev) => (prev ? { ...prev, sources: res.sources } : prev));
                    showToast('success', `${res.sources.length} source(s) externe(s) vérifiée(s) disponible(s).`);
                  } catch (err: any) {
                    showToast('error', err?.message || 'Erreur de recherche documentaire.');
                  } finally {
                    setBusyAction(null);
                  }
                }}
                onDeleteSource={async (sourceId) => {
                  await studioApiClient.deleteSource(bundle.project.id, sourceId);
                  setBundle((prev) =>
                    prev ? { ...prev, sources: prev.sources.filter((s) => s.id !== sourceId) } : prev
                  );
                }}
                onChangeBibliographyStyle={async (style: StudioBibliographyStyle) => {
                  const res = await studioApiClient.updateProject(bundle.project.id, { bibliographyStyle: style });
                  setBundle((prev) => (prev ? { ...prev, project: res.project } : prev));
                }}
                onContinue={async () => {
                  const est = await studioApiClient.estimateGeneration(bundle.project.id).catch(() => null);
                  if (est) setEstimate(est.estimate);
                  setWizardStep('outline_launch');
                }}
              />
            )}

            {wizardStep === 'outline_launch' && (
              <OutlineAndLaunchStep
                project={bundle.project}
                outline={bundle.outline}
                status={status}
                estimate={estimate}
                supportsCalculations={Boolean(bundle.template?.supportsCalculations)}
                savingOutline={busyAction === 'save_outline'}
                regeneratingOutline={busyAction === 'regen_outline'}
                runningCalculations={busyAction === 'calc'}
                launching={busyAction === 'launch'}
                onSaveOutline={async (nodes: StudioOutlineNode[]) => {
                  setBusyAction('save_outline');
                  try {
                    const res = await studioApiClient.saveOutline(bundle.project.id, nodes);
                    setBundle((prev) => (prev ? { ...prev, outline: res.outline, sections: res.sections } : prev));
                    const est = await studioApiClient.estimateGeneration(bundle.project.id).catch(() => null);
                    if (est) setEstimate(est.estimate);
                    showToast('success', 'Plan sauvegardé et synchronisé.');
                  } catch (err: any) {
                    showToast('error', err?.message || 'Erreur lors de la sauvegarde du plan.');
                  } finally {
                    setBusyAction(null);
                  }
                }}
                onRegenerateOutline={async () => {
                  setBusyAction('regen_outline');
                  try {
                    const res = await studioApiClient.generateOutline(bundle.project.id, true);
                    setBundle((prev) => (prev ? { ...prev, outline: res.outline, sections: res.sections } : prev));
                    showToast(
                      'success',
                      res.generatedWithAi
                        ? `Plan régénéré via ${res.providerUsed}.`
                        : 'Plan structuré adapté au volume cible.'
                    );
                  } catch (err: any) {
                    showToast('error', err?.message || 'Erreur de planification.');
                  } finally {
                    setBusyAction(null);
                  }
                }}
                onRunCalculations={async () => {
                  setBusyAction('calc');
                  try {
                    const res = await studioApiClient.runCalculations(bundle.project.id);
                    setBundle((prev) =>
                      prev ? { ...prev, project: { ...prev.project, calculationsJson: res.calculations } } : prev
                    );
                    showToast('success', 'Calculs déterministes exécutés et enregistrés.');
                  } catch (err: any) {
                    showToast('error', err?.message || 'Erreur lors du calcul.');
                  } finally {
                    setBusyAction(null);
                  }
                }}
                onUpdateSettings={async (patch) => {
                  const res = await studioApiClient.updateProject(bundle.project.id, patch);
                  setBundle((prev) => (prev ? { ...prev, project: res.project } : prev));
                  const est = await studioApiClient.estimateGeneration(bundle.project.id, patch).catch(() => null);
                  if (est) setEstimate(est.estimate);
                }}
                onLaunchGeneration={async () => {
                  setBusyAction('launch');
                  try {
                    const res = await studioApiClient.startGeneration(bundle.project.id);
                    setBundle((prev) =>
                      prev ? { ...prev, activeJob: res.job, activeJobSteps: res.steps } : prev
                    );
                    setScreen('editor');
                    showToast('info', 'Production complète lancée ! Suivez l’avancement étape par étape en temps réel.');
                  } catch (err: any) {
                    showToast('error', err?.message || 'Impossible de lancer la génération.');
                  } finally {
                    setBusyAction(null);
                  }
                }}
                onOpenEditorDirect={() => setScreen('editor')}
              />
            )}
          </div>
        )}

        {/* VIEW 4: INDEPENDENT 3-PANEL STUDIO DOCUMENT EDITOR */}
        {screen === 'editor' && bundle && (
          <StudioDocumentEditor
            project={bundle.project}
            sections={bundle.sections}
            sources={bundle.sources}
            versions={bundle.versions}
            qualityReport={bundle.latestQuality}
            activeJob={bundle.activeJob}
            activeJobSteps={bundle.activeJobSteps}
            onBackToDashboard={() => {
              setScreen('dashboard');
              void loadDashboardData();
            }}
            onOpenWizard={() => {
              setWizardStep('form');
              setScreen('wizard');
            }}
            onSaveSection={async (sectionId, patch) => {
              const res = await studioApiClient.updateSection(bundle.project.id, sectionId, patch);
              if (!res?.section?.id) return;
              setBundle((prev) =>
                prev
                  ? {
                      ...prev,
                      sections: (prev.sections || [])
                        .filter((s): s is NonNullable<typeof s> => Boolean(s && s.id))
                        .map((s) => (s.id === sectionId ? res.section : s)),
                    }
                  : prev
              );
            }}
            onCreateSection={async (title) => {
              const res = await studioApiClient.createSection(bundle.project.id, { title });
              if (!res?.section?.id) return;
              setBundle((prev) =>
                prev
                  ? {
                      ...prev,
                      sections: [
                        ...(prev.sections || []).filter((s): s is NonNullable<typeof s> => Boolean(s && s.id)),
                        res.section,
                      ],
                    }
                  : prev
              );
              showToast('success', `Section « ${title} » ajoutée.`);
            }}
            onDeleteSection={async (sectionId) => {
              await studioApiClient.deleteSection(bundle.project.id, sectionId);
              setBundle((prev) =>
                prev
                  ? {
                      ...prev,
                      sections: (prev.sections || []).filter((s) => Boolean(s && s.id && s.id !== sectionId)),
                    }
                  : prev
              );
              showToast('info', 'Section supprimée.');
            }}
            onRunSectionAiAction={async (sectionId, action, instruction, selectedPassage) => {
              try {
                const res = await studioApiClient.runSectionAiAction(bundle.project.id, sectionId, {
                  action,
                  instruction,
                  selectedPassage,
                });
                const updatedSec = (res as any)?.section || (res as any)?.updatedSection;
                if (updatedSec?.id) {
                  setBundle((prev) =>
                    prev
                      ? {
                          ...prev,
                          sections: (prev.sections || [])
                            .filter((s): s is NonNullable<typeof s> => Boolean(s && s.id))
                            .map((s) => (s.id === sectionId ? updatedSec : s)),
                        }
                      : prev
                  );
                } else {
                  await loadProjectBundle(bundle.project.id, false);
                }
                showToast('success', `Section mise à jour via ${res.providerUsed}/${res.modelUsed}.`);
              } catch (err: any) {
                showToast('error', err?.message || 'Action IA impossible.');
              }
            }}
            onRunQualityAudit={async () => {
              try {
                const res = await studioApiClient.runQualityAudit(bundle.project.id);
                setBundle((prev) => (prev ? { ...prev, latestQuality: res.report } : prev));
                showToast('success', `Audit qualité exécuté : ${res.report.overallScore}/100.`);
              } catch (err: any) {
                showToast('error', err?.message || 'Erreur lors de l’audit qualité.');
              }
            }}
            onRunCalculations={async () => {
              try {
                const res = await studioApiClient.runCalculations(bundle.project.id);
                setBundle((prev) =>
                  prev ? { ...prev, project: { ...prev.project, calculationsJson: res.calculations } } : prev
                );
                showToast('success', 'Modèles chiffrés recalculés.');
              } catch (err: any) {
                showToast('error', err?.message || 'Erreur lors du calcul.');
              }
            }}
            onCreateVersion={async (label) => {
              const res = await studioApiClient.createVersion(bundle.project.id, label);
              setBundle((prev) => (prev ? { ...prev, versions: [res.version, ...prev.versions] } : prev));
              showToast('success', `Version v${res.version.versionNumber} créée.`);
            }}
            onRestoreVersion={async (versionId) => {
              const res = await studioApiClient.restoreVersion(bundle.project.id, versionId);
              setBundle((prev) =>
                prev ? { ...prev, sections: res.sections, versions: res.versions } : prev
              );
              showToast('success', 'Version restaurée avec sauvegarde de sécurité préalable.');
            }}
            onDownloadExport={async (format, style: StudioVisualStyle) => {
              try {
                await studioApiClient.downloadExport(bundle.project.id, format, style, bundle.project.title);
                showToast('success', `Export ${format.toUpperCase()} téléchargé et vérifié.`);
              } catch (err: any) {
                showToast('error', err?.message || `Erreur d’export ${format.toUpperCase()}.`);
              }
            }}
            onResumeJob={async (jobId) => {
              try {
                const res = await studioApiClient.resumeJob(jobId);
                setBundle((prev) => (prev ? { ...prev, activeJob: { ...res.job, status: 'running' } } : prev));
                showToast('info', 'Reprise de la génération à l’étape exacte.');
              } catch (err: any) {
                showToast('error', err?.message || 'Impossible de reprendre la génération.');
              }
            }}
            onCancelJob={async (jobId) => {
              await studioApiClient.cancelJob(jobId);
              setBundle((prev) =>
                prev && prev.activeJob ? { ...prev, activeJob: { ...prev.activeJob, status: 'cancelled' } } : prev
              );
              showToast('info', 'Demande d’annulation enregistrée.');
            }}
          />
        )}
      </div>
    </div>
  );
};
