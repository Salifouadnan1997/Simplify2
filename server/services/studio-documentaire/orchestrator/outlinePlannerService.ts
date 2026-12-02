/**
 * Simplify Studio Documentaire — Adaptive Outline Planner Service
 * Builds or regenerates detailed hierarchical outlines tailored to target page counts (10 to 150 pages)
 * using AI when available or deterministic structural expansion otherwise.
 */

import type {
  StudioOutlineNode,
  StudioProjectInputRecord,
  StudioProjectRecord,
  StudioTemplateDefinition,
} from '../studioTypes.ts';
import { createStudioId, scaleOutlineToTargetPages } from '../studioDb.ts';
import { getStudioAiConfigurationStatus } from '../ai/aiProviderConfiguration.ts';
import { executeStudioAiTask } from '../ai/aiProviderGateway.ts';

function expandDeterministicOutlineForLargeDocs(
  base: Omit<StudioOutlineNode, 'id'>[],
  targetPages: number
): Omit<StudioOutlineNode, 'id'>[] {
  if (targetPages < 45) return base;

  const expanded: Omit<StudioOutlineNode, 'id'>[] = [];
  for (const node of base) {
    expanded.push(node);
    // For very long documents (45-150+ pages), split major level-1 chapters into rich sub-sections
    if (
      node.level === 1 &&
      (node.sectionType === 'chapter' || node.sectionType === 'analysis' || node.sectionType === 'methodology')
    ) {
      const hasChildren = base.some((other) => other.level === 2 && other.code.startsWith(`${node.code}.`));
      if (!hasChildren) {
        expanded.push(
          {
            code: `${node.code}.1`,
            title: `${node.title} — Fondements et diagnostic détaillé`,
            level: 2,
            objective: `Approfondir l’analyse factuelle et conceptuelle de : ${node.title}.`,
            targetWords: Math.round(node.targetWords * 0.55),
            sectionType: node.sectionType,
            orderIndex: 0,
          },
          {
            code: `${node.code}.2`,
            title: `${node.title} — Enjeux opérationnels et synthèses comparatives`,
            level: 2,
            objective: `Présenter des tableaux comparatifs, études de cas et implications pratiques pour : ${node.title}.`,
            targetWords: Math.round(node.targetWords * 0.55),
            sectionType: node.sectionType,
            orderIndex: 0,
          }
        );
      }
    }
  }
  return expanded;
}

export async function generateAdaptiveOutline(params: {
  project: StudioProjectRecord;
  template: StudioTemplateDefinition;
  inputs: StudioProjectInputRecord[];
  useAiIfAvailable?: boolean;
  idempotencyRef?: string;
}): Promise<{ nodes: StudioOutlineNode[]; generatedWithAi: boolean; providerUsed?: string }> {
  const { project, template, inputs } = params;
  const aiConfig = getStudioAiConfigurationStatus();

  const shouldUseAi = Boolean(params.useAiIfAvailable && aiConfig.anyConfigured);

  if (shouldUseAi) {
    try {
      const inputSummary = inputs
        .filter((i) => i.valueText.trim())
        .map((i) => `- ${i.label} (${i.valueStatus}): ${i.valueText.trim().slice(0, 300)}`)
        .join('\n');

      const desiredNodeCount =
        project.targetPages >= 80
          ? '18 à 24 sections (chapitres et sous-chapitres)'
          : project.targetPages >= 40
            ? '12 à 18 sections'
            : '8 à 13 sections';

      const systemPrompt = `Tu es un architecte documentaire senior. Tu produis exclusivement un JSON valide contenant la clé "nodes" (tableau d'objets) pour structurer un document professionnel complet de ${project.targetPages} pages en ${project.language}.
Chaque objet doit avoir: code (string, ex "1", "1.1"), title (string), level (1 ou 2), objective (string précis), targetWords (entier >= 300), sectionType (un parmi: "abstract", "introduction", "chapter", "methodology", "analysis", "financials", "recommendations", "conclusion", "bibliography", "annexe").`;

      const userPrompt = `Modèle : ${template.name} (${template.category})
Titre du projet : ${project.title}
Sous-titre : ${project.subtitle || 'Aucun'}
Volume cible : ${project.targetPages} pages (~${project.targetPages * 360} mots)
Nombre de sections souhaité : ${desiredNodeCount}
Réponses utilisateur :
${inputSummary || 'Aucune précision complémentaire, utiliser le sujet du projet.'}

Produis un plan rigoureux, progressif, sans redondance, adapté au sujet exact. Retourne UNIQUEMENT le JSON.`;

      const res = await executeStudioAiTask({
        ownerUserId: project.ownerUserId,
        ownerEmail: project.ownerEmail,
        projectId: project.id,
        providerChoice: project.aiProvider,
        productionMode: project.productionMode,
        taskType: 'planning',
        systemPrompt,
        userPrompt,
        jsonMode: true,
        creditsToCharge: 1,
        idempotencyRef: params.idempotencyRef,
      });

      const parsed = JSON.parse(res.text);
      const rawNodes = Array.isArray(parsed?.nodes) ? parsed.nodes : [];
      if (rawNodes.length >= 5) {
        const validTypes = new Set([
          'abstract',
          'introduction',
          'chapter',
          'methodology',
          'analysis',
          'financials',
          'recommendations',
          'conclusion',
          'bibliography',
          'annexe',
        ]);
        const normalized: StudioOutlineNode[] = rawNodes.slice(0, 30).map((n: any, idx: number) => ({
          id: createStudioId('node'),
          code: String(n.code || idx + 1).trim(),
          title: String(n.title || `Section ${idx + 1}`).trim(),
          level: n.level === 2 || n.level === 3 ? n.level : 1,
          objective: String(n.objective || '').trim(),
          targetWords: Math.max(300, Math.min(4000, Number(n.targetWords || 800))),
          sectionType: (validTypes.has(n.sectionType) ? n.sectionType : 'chapter') as StudioOutlineNode['sectionType'],
          orderIndex: idx,
          parentId: null,
        }));
        return { nodes: normalized, generatedWithAi: true, providerUsed: `${res.provider}/${res.model}` };
      }
    } catch (err: any) {
      if (
        err?.code === 'INSUFFICIENT_API_CREDITS' ||
        err?.code === 'OPERATION_IN_PROGRESS' ||
        err?.code === 'OPERATION_ALREADY_EXECUTED'
      ) {
        throw err;
      }
      console.warn('[OutlinePlanner] Falling back to deterministic template outline:', (err as any)?.message || err);
    }
  }

  const expanded = expandDeterministicOutlineForLargeDocs(template.defaultOutline, project.targetPages);
  const scaled = scaleOutlineToTargetPages(expanded, project.targetPages);
  return { nodes: scaled, generatedWithAi: false };
}
