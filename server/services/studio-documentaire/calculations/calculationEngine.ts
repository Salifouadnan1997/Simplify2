/**
 * Simplify Studio Documentaire — Deterministic Calculation & Analysis Engine
 *
 * ALL financial figures, break-even points, cash flows, BFR, ROI, payback periods,
 * multi-scenario sensitivity analyses (Prudent / Central / Optimiste), budgets,
 * schedules, RACI, and risk scores are computed deterministically in TypeScript
 * — NEVER guessed by an LLM.
 *
 * Every input carries explicit provenance: `confirmed` (user-provided) vs `hypothesis` (estimated).
 */

import type {
  StudioCalculationBundle,
  StudioFinancialScenario,
  StudioProjectInputRecord,
  StudioTemplateDefinition,
} from '../studioTypes.ts';

function parseNumericInput(val: string | undefined): number | null {
  if (!val) return null;
  const cleaned = String(val)
    .replace(/\s+/g, '')
    .replace(/,/g, '.')
    .replace(/[^0-9.-]/g, '');
  const n = Number(cleaned);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function formatMoney(amount: number, currency: string): string {
  const rounded = Math.round(amount);
  const formatted = rounded.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return `${formatted} ${currency}`;
}

export function computeStudioCalculations(params: {
  template: StudioTemplateDefinition;
  projectTitle: string;
  inputs: StudioProjectInputRecord[];
}): StudioCalculationBundle {
  const inputMap = new Map(params.inputs.map((i) => [i.fieldKey, i]));
  const getVal = (key: string) => inputMap.get(key)?.valueText?.trim() || '';
  const getStatus = (key: string) => inputMap.get(key)?.valueStatus || 'confirmed';

  const currency = getVal('devise') || 'FCFA (XOF)';
  const assumptions: StudioCalculationBundle['assumptions'] = [];

  const bundle: StudioCalculationBundle = {
    generatedAt: new Date().toISOString(),
    currency,
    assumptions,
  };

  // -------------------------------------------------------------------------
  // 1. Financial Model (Feasibility / Business Plan / Financing Dossier)
  // -------------------------------------------------------------------------
  if (params.template.calculationTypes.includes('financial_plan')) {
    const rawInvest = parseNumericInput(getVal('investissement_initial'));
    const investConfirmed = rawInvest !== null && getStatus('investissement_initial') === 'confirmed';
    const initialInvestment = rawInvest ?? 20_000_000;

    const rawFixedMonthly = parseNumericInput(getVal('charges_fixes_mensuelles'));
    const fixedConfirmed = rawFixedMonthly !== null && getStatus('charges_fixes_mensuelles') === 'confirmed';
    const monthlyFixedCosts = rawFixedMonthly ?? Math.round(initialInvestment * 0.055);

    const rawVarRatio = parseNumericInput(getVal('taux_couts_variables'));
    const varConfirmed = rawVarRatio !== null && getStatus('taux_couts_variables') === 'confirmed';
    const variableCostRatio = Math.min(0.85, Math.max(0.05, (rawVarRatio ?? 35) / 100));

    const rawCa1 = parseNumericInput(getVal('ca_annee_1'));
    const caConfirmed = rawCa1 !== null && getStatus('ca_annee_1') === 'confirmed';
    const year1Revenue = rawCa1 ?? Math.round(initialInvestment * 1.85);

    const horizonRaw = parseNumericInput(getVal('horizon_previsionnel'));
    const horizonYears = horizonRaw === 5 ? 5 : 3;
    const annualGrowthRate = 0.22; // 22% baseline growth hypothesis
    const workingCapitalBfr = Math.round((year1Revenue / 12) * 1.5); // 45 days turnover

    assumptions.push(
      {
        key: 'investissement_initial',
        label: 'Investissement initial',
        value: formatMoney(initialInvestment, currency),
        provenance: investConfirmed ? 'confirmed' : 'hypothesis',
      },
      {
        key: 'charges_fixes_mensuelles',
        label: 'Charges fixes mensuelles',
        value: formatMoney(monthlyFixedCosts, currency),
        provenance: fixedConfirmed ? 'confirmed' : 'hypothesis',
      },
      {
        key: 'taux_couts_variables',
        label: 'Ratio de coûts variables',
        value: `${Math.round(variableCostRatio * 100)} % du CA`,
        provenance: varConfirmed ? 'confirmed' : 'hypothesis',
      },
      {
        key: 'ca_annee_1',
        label: 'Chiffre d’affaires Année 1 (scénario central)',
        value: formatMoney(year1Revenue, currency),
        provenance: caConfirmed ? 'confirmed' : 'hypothesis',
      },
      {
        key: 'bfr',
        label: 'Besoin en Fonds de Roulement (BFR estimé — 45 jours de CA)',
        value: formatMoney(workingCapitalBfr, currency),
        provenance: 'hypothesis',
      },
      {
        key: 'croissance_annuelle',
        label: 'Taux de croissance annuelle retenu',
        value: `${Math.round(annualGrowthRate * 100)} % / an`,
        provenance: 'hypothesis',
      }
    );

    const scenarioDefs: Array<{ name: 'Prudent' | 'Central' | 'Optimiste'; multiplier: number; growthMod: number }> = [
      { name: 'Prudent', multiplier: 0.78, growthMod: 0.14 },
      { name: 'Central', multiplier: 1.0, growthMod: annualGrowthRate },
      { name: 'Optimiste', multiplier: 1.24, growthMod: 0.30 },
    ];

    const scenarios: StudioFinancialScenario[] = scenarioDefs.map((def) => {
      const yearlyRows: StudioFinancialScenario['yearlyRows'] = [];
      let cumulativeCashFlow = -(initialInvestment + workingCapitalBfr);
      let totalRevenue = 0;
      let totalNetResult = 0;
      let paybackMonths: number | null = null;

      const annualFixedBase = monthlyFixedCosts * 12;

      for (let y = 1; y <= horizonYears; y++) {
        const revenue = Math.round(year1Revenue * def.multiplier * Math.pow(1 + def.growthMod, y - 1));
        const variableCosts = Math.round(revenue * variableCostRatio);
        const fixedCosts = Math.round(annualFixedBase * Math.pow(1.05, y - 1));
        const grossMargin = revenue - variableCosts;
        const netResult = grossMargin - fixedCosts;
        const prevCash = cumulativeCashFlow;
        cumulativeCashFlow += netResult;

        if (paybackMonths === null && cumulativeCashFlow >= 0 && netResult > 0) {
          const fractionOfYear = Math.max(0, Math.min(1, Math.abs(prevCash) / netResult));
          paybackMonths = Math.round((y - 1) * 12 + fractionOfYear * 12);
        }

        totalRevenue += revenue;
        totalNetResult += netResult;

        yearlyRows.push({
          year: y,
          revenue,
          variableCosts,
          fixedCosts,
          grossMargin,
          netResult,
          cumulativeCashFlow,
        });
      }

      const contributionMarginRate = Math.max(0.05, 1 - variableCostRatio);
      const breakEvenRevenue = Math.round(annualFixedBase / contributionMarginRate);
      const totalCapitalCommitted = Math.max(1, initialInvestment + workingCapitalBfr);
      const roiPercent = Number(((totalNetResult / totalCapitalCommitted) * 100).toFixed(1));

      return {
        name: def.name,
        multiplier: def.multiplier,
        yearlyRows,
        totalRevenue,
        totalNetResult,
        breakEvenRevenue,
        roiPercent,
        paybackMonths,
      };
    });

    const central = scenarios.find((s) => s.name === 'Central')!;
    const mdLines: string[] = [
      `### Synthèse financière déterministe (${horizonYears} ans — Devise : ${currency})`,
      '',
      '> **Transparence des hypothèses** : Les paramètres non renseignés par l’utilisateur sont explicitement marqués comme *(Hypothèse estimative)* afin de garantir une lecture rigoureuse et bancable.',
      '',
      '#### 1. Hypothèses clés retenues',
      '| Paramètre | Valeur | Statut |',
      '| --- | --- | --- |',
      ...assumptions.map(
        (a) =>
          `| ${a.label} | ${a.value} | ${a.provenance === 'confirmed' ? 'Donnée confirmée' : 'Hypothèse estimative'} |`
      ),
      '',
      '#### 2. Compte de résultat et trésorerie cumulée — Scénario Central',
      `| Année | Chiffre d’affaires | Coûts variables | Charges fixes | Marge brute | Résultat net | Trésorerie cumulée |`,
      '| --- | ---: | ---: | ---: | ---: | ---: | ---: |',
      ...central.yearlyRows.map(
        (r) =>
          `| Année ${r.year} | ${formatMoney(r.revenue, currency)} | ${formatMoney(r.variableCosts, currency)} | ${formatMoney(r.fixedCosts, currency)} | ${formatMoney(r.grossMargin, currency)} | ${formatMoney(r.netResult, currency)} | ${formatMoney(r.cumulativeCashFlow, currency)} |`
      ),
      '',
      '#### 3. Analyse de sensibilité multi-scénarios',
      '| Scénario | CA cumulé | Résultat net cumulé | Seuil de rentabilité annuel | ROI global | Délai de récupération |',
      '| --- | ---: | ---: | ---: | ---: | ---: |',
      ...scenarios.map(
        (s) =>
          `| **${s.name}** | ${formatMoney(s.totalRevenue, currency)} | ${formatMoney(s.totalNetResult, currency)} | ${formatMoney(s.breakEvenRevenue, currency)} | ${s.roiPercent} % | ${s.paybackMonths !== null ? `${s.paybackMonths} mois` : `> ${horizonYears * 12} mois`} |`
      ),
    ];

    bundle.financialModel = {
      initialInvestment,
      monthlyFixedCosts,
      variableCostRatio,
      workingCapitalBfr,
      year1Revenue,
      annualGrowthRate,
      horizonYears,
      scenarios,
      markdownSummary: mdLines.join('\n'),
    };
  }

  // -------------------------------------------------------------------------
  // 2. Project Management Bundle (Budget, Gantt, RACI, Risks, KPIs)
  // -------------------------------------------------------------------------
  if (params.template.calculationTypes.includes('project_management')) {
    const rawBudget = parseNumericInput(getVal('budget_total')) ?? parseNumericInput(getVal('investissement_initial'));
    const budgetConfirmed = rawBudget !== null;
    const totalBudget = rawBudget ?? 30_000_000;
    const durationMonths = Math.min(60, Math.max(3, parseNumericInput(getVal('duree_mois')) ?? 12));

    const shares = [
      { category: 'Études, cadrage et conception', share: 0.15 },
      { category: 'Équipements, infrastructure / développement', share: 0.45 },
      { category: 'Ressources humaines et accompagnement', share: 0.22 },
      { category: 'Tests, qualité, formation et déploiement', share: 0.10 },
      { category: 'Provision pour imprévus (aléas)', share: 0.08 },
    ];
    const budgetBreakdown = shares.map((s) => ({
      category: s.category,
      amount: Math.round(totalBudget * s.share),
      sharePercent: Math.round(s.share * 100),
      provenance: (budgetConfirmed ? 'confirmed' : 'hypothesis') as 'confirmed' | 'hypothesis',
    }));

    const p1 = Math.max(1, Math.round(durationMonths * 0.18));
    const p2 = Math.max(p1 + 1, Math.round(durationMonths * 0.45));
    const p3 = Math.max(p2 + 1, Math.round(durationMonths * 0.80));

    const milestones = [
      { phase: 'Phase 1 : Cadrage & Spécifications', startMonth: 1, endMonth: p1, deliverable: 'Charte projet & Cahier des charges validé', owner: 'Chef de projet' },
      { phase: 'Phase 2 : Conception & Approvisionnement', startMonth: p1 + 1, endMonth: p2, deliverable: 'Architecture validée & marchés contractualisés', owner: 'Équipe technique' },
      { phase: 'Phase 3 : Réalisation & Intégration', startMonth: p2 + 1, endMonth: p3, deliverable: 'Solution opérationnelle en pré-production', owner: 'Prestataires / Ops' },
      { phase: 'Phase 4 : Recette, Formation & Mise en service', startMonth: p3 + 1, endMonth: durationMonths, deliverable: 'PV de recette finale & transfert de compétences', owner: 'Comité de pilotage' },
    ];

    const raciMatrix = [
      { activity: 'Validation du cadrage et du budget', R: 'Chef de projet', A: 'Commanditaire / DG', C: 'Direction Financière', I: 'Équipes métier' },
      { activity: 'Spécifications détaillées', R: 'Équipe technique', A: 'Chef de projet', C: 'Utilisateurs clés', I: 'Direction' },
      { activity: 'Exécution et suivi des jalons', R: 'Chef de projet', A: 'Comité de pilotage', C: 'Prestataires', I: 'Commanditaire' },
      { activity: 'Recette et mise en production', R: 'Équipe qualité', A: 'Commanditaire', C: 'Chef de projet', I: 'Toutes parties prenantes' },
    ];

    const riskMatrix = [
      { risk: 'Dérive des délais fournisseurs ou approvisionnement', probability: 'Moyenne' as const, impact: 'Élevé' as const, score: 6, mitigation: 'Contractualiser des pénalités de retard et identifier un fournisseur de secours.' },
      { risk: 'Dépassement budgétaire sur les postes techniques', probability: 'Moyenne' as const, impact: 'Élevé' as const, score: 6, mitigation: 'Revue mensuelle des engagements et réserve de 8 % dédiée aux aléas.' },
      { risk: 'Résistance au changement des équipes utilisatrices', probability: 'Moyenne' as const, impact: 'Moyen' as const, score: 4, mitigation: 'Impliquer des ambassadeurs métier dès le cadrage et planifier des sessions de formation.' },
      { risk: 'Non-conformité réglementaire ou sécurité', probability: 'Faible' as const, impact: 'Élevé' as const, score: 3, mitigation: 'Audit de conformité préalable et validation juridique avant lancement.' },
    ];

    const kpis = [
      { indicator: 'Respect du calendrier (SPI)', target: '≥ 95 % des jalons tenus à date', frequency: 'Mensuelle' },
      { indicator: 'Maîtrise budgétaire (CPI)', target: 'Écart ≤ ± 5 % du budget validé', frequency: 'Mensuelle' },
      { indicator: 'Taux de conformité qualité / recette', target: '≥ 98 % des exigences critiques validées', frequency: 'À chaque jalon' },
      { indicator: 'Taux d’adoption opérationnelle', target: '≥ 85 % à M+3 après lancement', frequency: 'Trimestrielle' },
    ];

    const mdLines = [
      `### Pilotage quantitatif et gouvernance du projet (${durationMonths} mois — Budget : ${formatMoney(totalBudget, currency)})`,
      '',
      '#### Ventilation budgétaire prévisionnelle',
      '| Poste budgétaire | Montant | Part | Statut |',
      '| --- | ---: | ---: | --- |',
      ...budgetBreakdown.map(
        (b) =>
          `| ${b.category} | ${formatMoney(b.amount, currency)} | ${b.sharePercent} % | ${b.provenance === 'confirmed' ? 'Basé sur budget saisi' : 'Hypothèse estimative'} |`
      ),
      '',
      '#### Calendrier directeur par phases (Gantt synthétique)',
      '| Phase | Période | Livrable clé | Responsable |',
      '| --- | --- | --- | --- |',
      ...milestones.map(
        (m) => `| ${m.phase} | M${m.startMonth} → M${m.endMonth} | ${m.deliverable} | ${m.owner} |`
      ),
      '',
      '#### Matrice des risques (Probabilité × Impact)',
      '| Risque identifié | Probabilité | Impact | Criticité (/9) | Plan de mitigation |',
      '| --- | --- | --- | ---: | --- |',
      ...riskMatrix.map(
        (r) => `| ${r.risk} | ${r.probability} | ${r.impact} | ${r.score}/9 | ${r.mitigation} |`
      ),
    ];

    bundle.projectManagement = {
      totalBudget,
      budgetBreakdown,
      milestones,
      raciMatrix,
      riskMatrix,
      kpis,
      markdownSummary: mdLines.join('\n'),
    };
  }

  // -------------------------------------------------------------------------
  // 3. Structured Market Analysis Matrix (SWOT + PESTEL)
  // -------------------------------------------------------------------------
  if (params.template.calculationTypes.includes('market_analysis')) {
    const sector = getVal('secteur_activite') || getVal('marche_etudie') || params.projectTitle;
    const zone = getVal('pays_zone') || getVal('zone_geographique') || getVal('marche_cible') || 'Zone cible définie';

    const swot = {
      strengths: [
        `Positionnement ciblé répondant à un besoin identifié sur ${sector}`,
        'Maîtrise opérationnelle et capacité d’adaptation au contexte local',
        'Structure de coûts modulable selon la montée en charge commerciale',
      ],
      weaknesses: [
        'Notoriété initiale à construire auprès des segments prioritaires',
        'Sensibilité au besoin en fonds de roulement lors de la phase de lancement',
      ],
      opportunities: [
        `Croissance structurelle de la demande sur ${zone}`,
        'Digitalisation progressive des canaux d’acquisition et de fidélisation',
        'Possibilité de partenariats stratégiques B2B et institutionnels',
      ],
      threats: [
        'Intensification concurrentielle et pression sur les marges',
        'Évolutions réglementaires, fiscales ou coûts d’approvisionnement',
      ],
    };

    const pestel: NonNullable<StudioCalculationBundle['marketAnalysis']>['pestel'] = [
      { dimension: 'Politique', factors: ['Stabilité institutionnelle et politiques sectorielles d’appui aux entreprises'] },
      { dimension: 'Économique', factors: ['Pouvoir d’achat local, inflation des intrants et accès au crédit bancaire'] },
      { dimension: 'Socioculturel', factors: ['Évolution des habitudes de consommation et attentes de qualité/proximité'] },
      { dimension: 'Technologique', factors: ['Adoption mobile, paiement électronique et automatisation opérationnelle'] },
      { dimension: 'Écologique', factors: ['Exigences croissantes de durabilité, gestion énergétique et empreinte environnementale'] },
      { dimension: 'Légal', factors: ['Conformité fiscale, droit du travail, licences sectorielles et protection des données'] },
    ];

    const mdLines = [
      `### Matrices stratégiques structurées — ${sector} (${zone})`,
      '',
      '#### Synthèse SWOT',
      '| Forces (Interne +) | Faiblesses (Interne -) |',
      '| --- | --- |',
      `| ${swot.strengths.map((s) => `• ${s}`).join('<br/>')} | ${swot.weaknesses.map((s) => `• ${s}`).join('<br/>')} |`,
      '| **Opportunités (Externe +)** | **Menaces (Externe -)** |',
      `| ${swot.opportunities.map((s) => `• ${s}`).join('<br/>')} | ${swot.threats.map((s) => `• ${s}`).join('<br/>')} |`,
      '',
      '#### Synthèse PESTEL',
      '| Dimension | Facteurs clés à surveiller |',
      '| --- | --- |',
      ...pestel.map((p) => `| **${p.dimension}** | ${p.factors.join(' ; ')} |`),
    ];

    bundle.marketAnalysis = {
      swot,
      pestel,
      markdownSummary: mdLines.join('\n'),
    };
  }

  return bundle;
}
