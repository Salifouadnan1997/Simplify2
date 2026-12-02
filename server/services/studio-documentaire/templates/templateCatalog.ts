/**
 * Simplify Studio Documentaire — Data-Driven Template Catalog
 * Covers all 9 required categories with extensible field schemas and structured outlines.
 * New templates can be added purely as data without modifying the generation engine.
 */

import type { StudioTemplateDefinition } from '../studioTypes.ts';

export const STUDIO_TEMPLATE_CATEGORIES = [
  'Académique',
  'Entrepreneuriat',
  'Gestion de projet',
  'Finance',
  'Administration',
  'Recherche',
  'Technique',
  'Institutionnel',
  'Autres',
] as const;

export const STUDIO_TEMPLATE_CATALOG: StudioTemplateDefinition[] = [
  // =========================================================================
  // 1. ACADÉMIQUE — MÉMOIRE UNIVERSITAIRE / MÉMOIRE DE SOUTENANCE
  // =========================================================================
  {
    id: 'tpl_memoire_universitaire',
    slug: 'memoire-universitaire',
    name: 'Mémoire universitaire & soutenance',
    category: 'Académique',
    shortDescription:
      'Mémoire complet de Licence, Master, MBA ou Doctorat avec revue de littérature, méthodologie rigoureuse, outils d’enquête et bibliographie normée.',
    detailedDescription:
      'Conçu pour les soutenances universitaires exigeantes (30 à 120+ pages). Intègre la problématique, les hypothèses, le cadre théorique, la méthodologie scientifique, l’analyse critique, les recommandations et les annexes méthodologiques sans jamais inventer de données empiriques.',
    iconEmoji: '🎓',
    defaultPages: 50,
    minPages: 15,
    maxPages: 150,
    supportsCalculations: false,
    calculationTypes: [],
    defaultBibliographyStyle: 'APA',
    defaultVisualStyle: 'academique',
    recommendedWebResearch: true,
    defaultOutline: [
      { code: '0', title: 'Résumé & Abstract', level: 1, objective: 'Synthèse structurée de la problématique, de la méthodologie et des principaux apports.', targetWords: 500, sectionType: 'abstract', orderIndex: 0 },
      { code: '1', title: 'Introduction générale', level: 1, objective: 'Contextualisation, justification du choix du sujet, problématique, objectifs, hypothèses et annonce du plan.', targetWords: 1600, sectionType: 'introduction', orderIndex: 1 },
      { code: '2', title: 'Chapitre 1 : Cadre conceptuel et revue de littérature', level: 1, objective: 'Définition des concepts clés, état de l’art scientifique et synthèse critique des travaux antérieurs.', targetWords: 3200, sectionType: 'chapter', orderIndex: 2 },
      { code: '2.1', title: 'Clarification conceptuelle et cadre théorique', level: 2, objective: 'Définir rigoureusement les notions centrales et les courants théoriques de référence.', targetWords: 1600, sectionType: 'chapter', orderIndex: 3 },
      { code: '2.2', title: 'Revue critique des travaux empiriques existants', level: 2, objective: 'Comparer les résultats de recherches publiées et identifier les lacunes scientifiques.', targetWords: 1600, sectionType: 'chapter', orderIndex: 4 },
      { code: '3', title: 'Chapitre 2 : Cadre contextuel et méthodologie de recherche', level: 1, objective: 'Présentation du terrain/cadre d’étude, posture épistémologique, échantillonnage et outils de collecte.', targetWords: 2800, sectionType: 'methodology', orderIndex: 5 },
      { code: '3.1', title: 'Présentation du cadre d’étude et du contexte', level: 2, objective: 'Décrire l’environnement institutionnel, sectoriel ou géographique de l’étude.', targetWords: 1300, sectionType: 'methodology', orderIndex: 6 },
      { code: '3.2', title: 'Démarche méthodologique et protocole d’enquête', level: 2, objective: 'Justifier le type d’étude, la population cible, la taille d’échantillon, les instruments et limites éthiques.', targetWords: 1500, sectionType: 'methodology', orderIndex: 7 },
      { code: '4', title: 'Chapitre 3 : Analyse, résultats et discussion', level: 1, objective: 'Présentation analytique des données fournies ou du cadre d’analyse préparatoire, confrontation aux hypothèses.', targetWords: 3000, sectionType: 'analysis', orderIndex: 8 },
      { code: '4.1', title: 'Analyse des données disponibles et diagnostic', level: 2, objective: 'Exploiter strictement les données importées ou structurer la grille d’analyse sans fabriquer de chiffres.', targetWords: 1600, sectionType: 'analysis', orderIndex: 9 },
      { code: '4.2', title: 'Discussion scientifique et confrontation à la littérature', level: 2, objective: 'Mettre en perspective les constats avec les auteurs cités et évaluer la portée des hypothèses.', targetWords: 1400, sectionType: 'analysis', orderIndex: 10 },
      { code: '5', title: 'Recommandations stratégiques et opérationnelles', level: 1, objective: 'Formuler des recommandations concrètes, hiérarchisées, assorties d’acteurs, délais et indicateurs.', targetWords: 1500, sectionType: 'recommendations', orderIndex: 11 },
      { code: '6', title: 'Conclusion générale', level: 1, objective: 'Rappel de la problématique, synthèse des apports, limites de l’étude et pistes de recherches futures.', targetWords: 1100, sectionType: 'conclusion', orderIndex: 12 },
      { code: '7', title: 'Bibliographie', level: 1, objective: 'Références vérifiées et formatées selon la norme académique sélectionnée.', targetWords: 600, sectionType: 'bibliography', orderIndex: 13 },
      { code: '8', title: 'Annexes méthodologiques', level: 1, objective: 'Questionnaire d’enquête, guide d’entretien, grille d’observation et glossaire.', targetWords: 1000, sectionType: 'annexe', orderIndex: 14 },
    ],
    fields: [
      { fieldKey: 'sujet_memoire', label: 'Sujet ou thème exact du mémoire', fieldType: 'textarea', sectionGroup: 'Identité académique', placeholder: 'Ex. Impact de la digitalisation bancaire sur l’inclusion financière des PME au Bénin', required: true, allowStatusSelection: false, orderIndex: 1 },
      { fieldKey: 'niveau_academique', label: 'Niveau académique', fieldType: 'select', sectionGroup: 'Identité académique', options: ['Licence / Bachelor', 'Master 1', 'Master 2 / MBA', 'Doctorat / PhD', 'Ingénieur / Grande École'], required: true, allowStatusSelection: false, defaultValue: 'Master 2 / MBA', orderIndex: 2 },
      { fieldKey: 'filiere', label: 'Filière / Discipline', fieldType: 'text', sectionGroup: 'Identité académique', placeholder: 'Ex. Finance & Contrôle de gestion, Informatique, Droit des affaires', required: true, allowStatusSelection: false, orderIndex: 3 },
      { fieldKey: 'universite_pays', label: 'Université / Établissement et pays', fieldType: 'text', sectionGroup: 'Identité académique', placeholder: 'Ex. Université d’Abomey-Calavi (Bénin)', required: false, allowStatusSelection: true, orderIndex: 4 },
      { fieldKey: 'contexte_etude', label: 'Contexte général de l’étude', fieldType: 'textarea', sectionGroup: 'Cadre scientifique', placeholder: 'Décrivez le contexte économique, social, technique ou organisationnel...', required: true, allowStatusSelection: true, orderIndex: 5 },
      { fieldKey: 'problematique', label: 'Problématique centrale', fieldType: 'textarea', sectionGroup: 'Cadre scientifique', placeholder: 'Question centrale à laquelle le mémoire cherche à répondre', required: true, allowStatusSelection: true, orderIndex: 6 },
      { fieldKey: 'objectif_general', label: 'Objectif général', fieldType: 'textarea', sectionGroup: 'Cadre scientifique', placeholder: 'Ex. Analyser les déterminants de...', required: true, allowStatusSelection: true, orderIndex: 7 },
      { fieldKey: 'objectifs_specifiques', label: 'Objectifs spécifiques (un par ligne)', fieldType: 'textarea', sectionGroup: 'Cadre scientifique', placeholder: '1. Évaluer...\n2. Identifier...\n3. Proposer...', required: false, allowStatusSelection: true, orderIndex: 8 },
      { fieldKey: 'hypotheses', label: 'Hypothèses de recherche', fieldType: 'textarea', sectionGroup: 'Cadre scientifique', placeholder: 'H1 : ...\nH2 : ...', required: false, allowStatusSelection: true, orderIndex: 9 },
      { fieldKey: 'zone_etude', label: 'Zone géographique / Terrain d’étude', fieldType: 'text', sectionGroup: 'Méthodologie & Terrain', placeholder: 'Ex. Grand Nokoué / Cotonou, ou Entreprise X', required: false, allowStatusSelection: true, orderIndex: 10 },
      { fieldKey: 'population_cible', label: 'Population cible & échantillon envisagé', fieldType: 'text', sectionGroup: 'Méthodologie & Terrain', placeholder: 'Ex. 120 dirigeants de PME et 10 responsables bancaires', required: false, allowStatusSelection: true, orderIndex: 11 },
      { fieldKey: 'type_etude', label: 'Type d’étude', fieldType: 'select', sectionGroup: 'Méthodologie & Terrain', options: ['Mixte (qualitative + quantitative)', 'Quantitative', 'Qualitative', 'Documentaire / Théorique', 'Étude de cas'], required: false, allowStatusSelection: true, defaultValue: 'Mixte (qualitative + quantitative)', orderIndex: 12 },
      { fieldKey: 'methodologie_souhaitee', label: 'Méthodologie souhaitée et outils', fieldType: 'textarea', sectionGroup: 'Méthodologie & Terrain', placeholder: 'Ex. Enquête par questionnaire, entretiens semi-directifs, analyse statistique...', required: false, allowStatusSelection: true, orderIndex: 13 },
      { fieldKey: 'donnees_disponibles', label: 'Données empiriques déjà disponibles', fieldType: 'textarea', sectionGroup: 'Données & Normes', placeholder: 'Indiquez si vous disposez de résultats d’enquête ou si seuls les outils de collecte doivent être préparés.', required: false, allowStatusSelection: true, orderIndex: 14 },
      { fieldKey: 'norme_bibliographique', label: 'Norme bibliographique', fieldType: 'select', sectionGroup: 'Données & Normes', options: ['APA', 'MLA', 'Chicago', 'Harvard', 'IEEE', 'Vancouver'], required: false, allowStatusSelection: false, defaultValue: 'APA', orderIndex: 15 },
      { fieldKey: 'nombre_pages_cible', label: 'Nombre de pages cible', fieldType: 'number', sectionGroup: 'Données & Normes', placeholder: '50', required: false, allowStatusSelection: false, defaultValue: '50', orderIndex: 16 },
      { fieldKey: 'consignes_particulieres', label: 'Consignes particulières de l’encadreur / jury', fieldType: 'textarea', sectionGroup: 'Données & Normes', placeholder: 'Style, structure imposée, points sensibles à aborder...', required: false, allowStatusSelection: true, orderIndex: 17 },
    ],
  },

  // =========================================================================
  // 2. ENTREPRENEURIAT — ÉTUDE DE FAISABILITÉ
  // =========================================================================
  {
    id: 'tpl_etude_faisabilite',
    slug: 'etude-faisabilite',
    name: 'Étude de faisabilité complète',
    category: 'Entrepreneuriat',
    shortDescription:
      'Analyse technique, commerciale, juridique, organisationnelle et financière avec calculs déterministes multi-scénarios (Prudent, Central, Optimiste).',
    detailedDescription:
      'Évalue rigoureusement la viabilité d’un projet d’investissement ou de création d’activité. Intègre un moteur de calcul financier vérifié (seuil de rentabilité, BFR, trésorerie, ROI, délai de récupération) et une matrice complète des risques.',
    iconEmoji: '📊',
    defaultPages: 40,
    minPages: 12,
    maxPages: 120,
    supportsCalculations: true,
    calculationTypes: ['financial_plan', 'market_analysis', 'project_management'],
    defaultBibliographyStyle: 'APA',
    defaultVisualStyle: 'professionnel',
    recommendedWebResearch: true,
    defaultOutline: [
      { code: '0', title: 'Résumé exécutif (Executive Summary)', level: 1, objective: 'Synthèse décisionnelle du projet, des besoins d’investissement, de la rentabilité et du verdict de faisabilité.', targetWords: 900, sectionType: 'abstract', orderIndex: 0 },
      { code: '1', title: 'Présentation du projet et des promoteurs', level: 1, objective: 'Genèse, vision, objectifs stratégiques, localisation et profil de l’équipe porteuse.', targetWords: 1400, sectionType: 'introduction', orderIndex: 1 },
      { code: '2', title: 'Étude de marché et analyse concurrentielle', level: 1, objective: 'Analyse de la demande, segmentation, offre existante, concurrence, SWOT et PESTEL.', targetWords: 2600, sectionType: 'analysis', orderIndex: 2 },
      { code: '3', title: 'Faisabilité technique et opérationnelle', level: 1, objective: 'Processus de production/prestation, infrastructures, équipements, fournisseurs et capacités.', targetWords: 2200, sectionType: 'chapter', orderIndex: 3 },
      { code: '4', title: 'Faisabilité organisationnelle, juridique et réglementaire', level: 1, objective: 'Forme juridique, licences, fiscalité, gouvernance, organigramme et besoins en ressources humaines.', targetWords: 1800, sectionType: 'chapter', orderIndex: 4 },
      { code: '5', title: 'Étude financière et rentabilité multi-scénarios', level: 1, objective: 'Plan d’investissement, charges fixes/variables, comptes de résultat prévisionnels, BFR, trésorerie, seuil de rentabilité et scénarios Prudent/Central/Optimiste.', targetWords: 2400, sectionType: 'financials', orderIndex: 5 },
      { code: '6', title: 'Analyse des risques et plan de mitigation', level: 1, objective: 'Cartographie des risques techniques, commerciaux, financiers et réglementaires avec parades concrètes.', targetWords: 1400, sectionType: 'analysis', orderIndex: 6 },
      { code: '7', title: 'Feuille de route de mise en œuvre et recommandations', level: 1, objective: 'Calendrier de déploiement, jalons critiques, indicateurs de suivi et conditions de succès.', targetWords: 1400, sectionType: 'recommendations', orderIndex: 7 },
      { code: '8', title: 'Conclusion et décision de faisabilité', level: 1, objective: 'Verdict argumenté (faisable / faisable sous conditions) et prochaines étapes immédiates.', targetWords: 900, sectionType: 'conclusion', orderIndex: 8 },
      { code: '9', title: 'Sources et bibliographie', level: 1, objective: 'Références sectorielles, réglementaires et documentaires vérifiées.', targetWords: 400, sectionType: 'bibliography', orderIndex: 9 },
      { code: '10', title: 'Annexes financières et grilles de collecte terrain', level: 1, objective: 'Hypothèses détaillées, grilles de validation marché et checklist réglementaire.', targetWords: 800, sectionType: 'annexe', orderIndex: 10 },
    ],
    fields: [
      { fieldKey: 'nom_projet', label: 'Nom du projet', fieldType: 'text', sectionGroup: 'Identité du projet', placeholder: 'Ex. Unité moderne de transformation agroalimentaire BioSaveur', required: true, allowStatusSelection: false, orderIndex: 1 },
      { fieldKey: 'secteur_activite', label: 'Secteur d’activité', fieldType: 'text', sectionGroup: 'Identité du projet', placeholder: 'Ex. Agro-industrie, Énergie solaire, Santé, EdTech, Logistique', required: true, allowStatusSelection: false, orderIndex: 2 },
      { fieldKey: 'pays_zone', label: 'Pays et zone d’implantation', fieldType: 'text', sectionGroup: 'Identité du projet', placeholder: 'Ex. Côte d’Ivoire — Zone industrielle de Yopougon (Abidjan)', required: true, allowStatusSelection: true, orderIndex: 3 },
      { fieldKey: 'produit_service', label: 'Produit ou service proposé', fieldType: 'textarea', sectionGroup: 'Offre & Marché', placeholder: 'Décrivez l’offre, sa valeur ajoutée et les problèmes clients résolus', required: true, allowStatusSelection: true, orderIndex: 4 },
      { fieldKey: 'clientele_cible', label: 'Clientèle cible', fieldType: 'textarea', sectionGroup: 'Offre & Marché', placeholder: 'Segments B2C/B2B, pouvoir d’achat, canaux d’accès', required: true, allowStatusSelection: true, orderIndex: 5 },
      { fieldKey: 'concurrence', label: 'Concurrence connue', fieldType: 'textarea', sectionGroup: 'Offre & Marché', placeholder: 'Concurrents directs/indirects et avantages différenciants', required: false, allowStatusSelection: true, orderIndex: 6 },
      { fieldKey: 'modele_economique', label: 'Modèle économique et politique de prix', fieldType: 'textarea', sectionGroup: 'Offre & Marché', placeholder: 'Vente directe, abonnement, B2B, prix unitaire moyen...', required: false, allowStatusSelection: true, orderIndex: 7 },
      { fieldKey: 'devise', label: 'Devise de référence', fieldType: 'select', sectionGroup: 'Paramètres financiers', options: ['FCFA (XOF)', 'FCFA (XAF)', 'EUR (€)', 'USD ($)', 'MAD', 'CAD ($)'], required: true, allowStatusSelection: false, defaultValue: 'FCFA (XOF)', orderIndex: 8 },
      { fieldKey: 'investissement_initial', label: 'Investissement initial estimé (montant numérique)', fieldType: 'number', sectionGroup: 'Paramètres financiers', placeholder: 'Ex. 25000000', required: false, allowStatusSelection: true, orderIndex: 9 },
      { fieldKey: 'apport_personnel', label: 'Apport personnel disponible', fieldType: 'number', sectionGroup: 'Paramètres financiers', placeholder: 'Ex. 8000000', required: false, allowStatusSelection: true, orderIndex: 10 },
      { fieldKey: 'financement_recherche', label: 'Financement recherché (prêt, subvention, investisseur)', fieldType: 'textarea', sectionGroup: 'Paramètres financiers', placeholder: 'Ex. Crédit bancaire moyen terme 17 000 000 FCFA sur 4 ans', required: false, allowStatusSelection: true, orderIndex: 11 },
      { fieldKey: 'charges_fixes_mensuelles', label: 'Charges fixes mensuelles estimées (montant numérique)', fieldType: 'number', sectionGroup: 'Paramètres financiers', placeholder: 'Ex. 1500000', required: false, allowStatusSelection: true, orderIndex: 12 },
      { fieldKey: 'taux_couts_variables', label: 'Part des coûts variables sur le CA (%)', fieldType: 'number', sectionGroup: 'Paramètres financiers', placeholder: 'Ex. 35', required: false, allowStatusSelection: true, defaultValue: '35', orderIndex: 13 },
      { fieldKey: 'ca_annee_1', label: 'Chiffre d’affaires prévisionnel Année 1 (montant numérique)', fieldType: 'number', sectionGroup: 'Paramètres financiers', placeholder: 'Ex. 45000000', required: false, allowStatusSelection: true, orderIndex: 14 },
      { fieldKey: 'ressources_humaines', label: 'Ressources humaines et équipe prévue', fieldType: 'textarea', sectionGroup: 'Opérations & Risques', placeholder: 'Postes clés, effectifs initiaux, profil du promoteur', required: false, allowStatusSelection: true, orderIndex: 15 },
      { fieldKey: 'contraintes_techniques_reglementaires', label: 'Contraintes techniques et réglementaires', fieldType: 'textarea', sectionGroup: 'Opérations & Risques', placeholder: 'Agréments, normes sanitaires/environnementales, approvisionnement', required: false, allowStatusSelection: true, orderIndex: 16 },
      { fieldKey: 'horizon_previsionnel', label: 'Horizon prévisionnel (en années)', fieldType: 'select', sectionGroup: 'Opérations & Risques', options: ['3', '5'], required: false, allowStatusSelection: false, defaultValue: '3', orderIndex: 17 },
      { fieldKey: 'risques_identifies', label: 'Risques déjà identifiés', fieldType: 'textarea', sectionGroup: 'Opérations & Risques', placeholder: 'Fluctuation matières premières, saisonnalité, recouvrement...', required: false, allowStatusSelection: true, orderIndex: 18 },
    ],
  },

  // =========================================================================
  // 3. ENTREPRENEURIAT — BUSINESS PLAN / PLAN D'AFFAIRES
  // =========================================================================
  {
    id: 'tpl_business_plan',
    slug: 'business-plan',
    name: 'Business Plan / Plan d’affaires bancable',
    category: 'Entrepreneuriat',
    shortDescription:
      'Dossier complet pour banques, investisseurs et partenaires : proposition de valeur, stratégie commerciale, opérations et projections financières 3 à 5 ans.',
    detailedDescription:
      'Conçu selon les standards attendus par les comités de crédit et fonds d’investissement. Allie argumentation commerciale solide, analyse SWOT/PESTEL, plan d’action marketing et tableaux financiers vérifiés exportables en Excel.',
    iconEmoji: '💼',
    defaultPages: 35,
    minPages: 12,
    maxPages: 100,
    supportsCalculations: true,
    calculationTypes: ['financial_plan', 'market_analysis'],
    defaultBibliographyStyle: 'APA',
    defaultVisualStyle: 'professionnel',
    recommendedWebResearch: true,
    defaultOutline: [
      { code: '0', title: 'Executive Summary', level: 1, objective: 'Présentation percutante du projet, du marché, du modèle économique et des besoins de financement.', targetWords: 800, sectionType: 'abstract', orderIndex: 0 },
      { code: '1', title: 'Présentation de l’entreprise et de l’équipe fondatrice', level: 1, objective: 'Mission, vision, valeurs, statut juridique et légitimité des fondateurs.', targetWords: 1200, sectionType: 'introduction', orderIndex: 1 },
      { code: '2', title: 'Proposition de valeur, produits et services', level: 1, objective: 'Détail de l’offre, avantages concurrentiels, feuille de route produit et propriété intellectuelle.', targetWords: 1800, sectionType: 'chapter', orderIndex: 2 },
      { code: '3', title: 'Analyse du marché et positionnement concurrentiel', level: 1, objective: 'Tendances sectorielles, taille du marché, segments cibles, concurrence, SWOT et PESTEL.', targetWords: 2200, sectionType: 'analysis', orderIndex: 3 },
      { code: '4', title: 'Stratégie marketing, commerciale et de distribution', level: 1, objective: 'Mix marketing (4P), politique tarifaire, acquisition clients, partenariats et plan de lancement.', targetWords: 1900, sectionType: 'chapter', orderIndex: 4 },
      { code: '5', title: 'Plan opérationnel, organisation et ressources humaines', level: 1, objective: 'Chaîne de valeur, fournisseurs, outils technologiques, gouvernance et plan de recrutement.', targetWords: 1600, sectionType: 'chapter', orderIndex: 5 },
      { code: '6', title: 'Projections financières et plan de financement', level: 1, objective: 'Hypothèses chiffrées, compte de résultat 3-5 ans, trésorerie, BFR, seuil de rentabilité, ROI et scénarios.', targetWords: 2200, sectionType: 'financials', orderIndex: 6 },
      { code: '7', title: 'Maîtrise des risques et gouvernance', level: 1, objective: 'Risques opérationnels/financiers et plan de sécurisation pour les partenaires financiers.', targetWords: 1100, sectionType: 'recommendations', orderIndex: 7 },
      { code: '8', title: 'Conclusion et appel à partenariat', level: 1, objective: 'Synthèse de l’opportunité d’investissement et calendrier de clôture.', targetWords: 700, sectionType: 'conclusion', orderIndex: 8 },
      { code: '9', title: 'Sources et références', level: 1, objective: 'Références de marché et sources documentaires vérifiées.', targetWords: 350, sectionType: 'bibliography', orderIndex: 9 },
      { code: '10', title: 'Annexes', level: 1, objective: 'Détail des hypothèses financières et fiches opérationnelles.', targetWords: 600, sectionType: 'annexe', orderIndex: 10 },
    ],
    fields: [
      { fieldKey: 'nom_entreprise', label: 'Nom de l’entreprise / projet', fieldType: 'text', sectionGroup: 'Identité', placeholder: 'Ex. KoraPay Services SARL', required: true, allowStatusSelection: false, orderIndex: 1 },
      { fieldKey: 'vision_mission', label: 'Vision et mission', fieldType: 'textarea', sectionGroup: 'Identité', placeholder: 'Quelle transformation durable apportez-vous ?', required: true, allowStatusSelection: true, orderIndex: 2 },
      { fieldKey: 'offre_valeur', label: 'Offre et proposition de valeur', fieldType: 'textarea', sectionGroup: 'Offre & Marché', placeholder: 'Produits/services phares et bénéfice clé pour le client', required: true, allowStatusSelection: true, orderIndex: 3 },
      { fieldKey: 'marche_cible', label: 'Marché cible et zone géographique', fieldType: 'textarea', sectionGroup: 'Offre & Marché', placeholder: 'Pays, villes, segments clients prioritaires', required: true, allowStatusSelection: true, orderIndex: 4 },
      { fieldKey: 'strategie_commerciale', label: 'Stratégie commerciale et canaux d’acquisition', fieldType: 'textarea', sectionGroup: 'Offre & Marché', placeholder: 'Vente directe, digital, distributeurs, B2B...', required: false, allowStatusSelection: true, orderIndex: 5 },
      { fieldKey: 'plan_marketing', label: 'Plan marketing et positionnement', fieldType: 'textarea', sectionGroup: 'Offre & Marché', placeholder: 'Image de marque, tarification, communication', required: false, allowStatusSelection: true, orderIndex: 6 },
      { fieldKey: 'operations', label: 'Opérations, production et logistique', fieldType: 'textarea', sectionGroup: 'Opérations & Équipe', placeholder: 'Comment le produit/service est-il délivré au quotidien ?', required: false, allowStatusSelection: true, orderIndex: 7 },
      { fieldKey: 'equipe', label: 'Équipe fondatrice et gouvernance', fieldType: 'textarea', sectionGroup: 'Opérations & Équipe', placeholder: 'Compétences clés, rôles, expérience des fondateurs', required: false, allowStatusSelection: true, orderIndex: 8 },
      { fieldKey: 'devise', label: 'Devise', fieldType: 'select', sectionGroup: 'Finances', options: ['FCFA (XOF)', 'FCFA (XAF)', 'EUR (€)', 'USD ($)', 'MAD'], required: true, allowStatusSelection: false, defaultValue: 'FCFA (XOF)', orderIndex: 9 },
      { fieldKey: 'investissement_initial', label: 'Besoin d’investissement initial (numérique)', fieldType: 'number', sectionGroup: 'Finances', placeholder: 'Ex. 15000000', required: false, allowStatusSelection: true, orderIndex: 10 },
      { fieldKey: 'besoins_financement', label: 'Structure du financement recherché', fieldType: 'textarea', sectionGroup: 'Finances', placeholder: 'Capital, dette, subvention et affectation des fonds', required: false, allowStatusSelection: true, orderIndex: 11 },
      { fieldKey: 'ca_annee_1', label: 'Chiffre d’affaires cible Année 1 (numérique)', fieldType: 'number', sectionGroup: 'Finances', placeholder: 'Ex. 36000000', required: false, allowStatusSelection: true, orderIndex: 12 },
      { fieldKey: 'charges_fixes_mensuelles', label: 'Charges fixes mensuelles estimées (numérique)', fieldType: 'number', sectionGroup: 'Finances', placeholder: 'Ex. 1200000', required: false, allowStatusSelection: true, orderIndex: 13 },
      { fieldKey: 'horizon_previsionnel', label: 'Horizon financier (années)', fieldType: 'select', sectionGroup: 'Finances', options: ['3', '5'], required: false, allowStatusSelection: false, defaultValue: '3', orderIndex: 14 },
      { fieldKey: 'destinataire_bp', label: 'Destinataire principal (banque, investisseur, concours)', fieldType: 'select', sectionGroup: 'Cible', options: ['Banque / Microfinance', 'Investisseur privé / VC', 'Partenaire institutionnel / Bailleur', 'Usage interne / Direction'], required: false, allowStatusSelection: false, defaultValue: 'Banque / Microfinance', orderIndex: 15 },
    ],
  },

  // =========================================================================
  // 4. RECHERCHE — ÉTUDE DE MARCHÉ
  // =========================================================================
  {
    id: 'tpl_etude_marche',
    slug: 'etude-marche',
    name: 'Étude de marché sectorielle',
    category: 'Recherche',
    shortDescription:
      'Analyse approfondie de la demande, de l’offre, des tendances macro-environnementales (PESTEL), du paysage concurrentiel et des opportunités commerciales.',
    detailedDescription:
      'Structure une étude de marché exploitable avec recherche documentaire vérifiée, matrice SWOT/PESTEL, benchmark concurrentiel et guide d’enquête terrain si aucune donnée primaire n’est fournie.',
    iconEmoji: '🔎',
    defaultPages: 30,
    minPages: 10,
    maxPages: 100,
    supportsCalculations: true,
    calculationTypes: ['market_analysis'],
    defaultBibliographyStyle: 'APA',
    defaultVisualStyle: 'professionnel',
    recommendedWebResearch: true,
    defaultOutline: [
      { code: '0', title: 'Synthèse managériale', level: 1, objective: 'Principaux enseignements, opportunités majeures et recommandations clés.', targetWords: 700, sectionType: 'abstract', orderIndex: 0 },
      { code: '1', title: 'Contexte, périmètre et méthodologie de l’étude', level: 1, objective: 'Définition du marché étudié, zone géographique et approche méthodologique.', targetWords: 1200, sectionType: 'introduction', orderIndex: 1 },
      { code: '2', title: 'Analyse macro-environnementale (PESTEL)', level: 1, objective: 'Tendances politiques, économiques, socioculturelles, technologiques, écologiques et réglementaires.', targetWords: 2000, sectionType: 'analysis', orderIndex: 2 },
      { code: '3', title: 'Analyse de la demande et segmentation clients', level: 1, objective: 'Comportements d’achat, besoins non satisfaits, sensibilité prix et segments prioritaires.', targetWords: 2200, sectionType: 'analysis', orderIndex: 3 },
      { code: '4', title: 'Analyse de l’offre et benchmark concurrentiel', level: 1, objective: 'Cartographie des acteurs, positionnements, parts de valeur et barrières à l’entrée.', targetWords: 2000, sectionType: 'analysis', orderIndex: 4 },
      { code: '5', title: 'Diagnostic stratégique (SWOT) et recommandations', level: 1, objective: 'Synthèse SWOT, positionnement recommandé et plan d’entrée sur le marché.', targetWords: 1600, sectionType: 'recommendations', orderIndex: 5 },
      { code: '6', title: 'Conclusion', level: 1, objective: 'Attractivité globale du marché et facteurs clés de succès.', targetWords: 700, sectionType: 'conclusion', orderIndex: 6 },
      { code: '7', title: 'Sources et références', level: 1, objective: 'Bibliographie des rapports et articles consultés.', targetWords: 400, sectionType: 'bibliography', orderIndex: 7 },
      { code: '8', title: 'Annexes : Questionnaire & Guide d’entretien marché', level: 1, objective: 'Instruments prêts à déployer pour valider les hypothèses sur le terrain.', targetWords: 800, sectionType: 'annexe', orderIndex: 8 },
    ],
    fields: [
      { fieldKey: 'marche_etudie', label: 'Marché / secteur étudié', fieldType: 'text', sectionGroup: 'Périmètre', placeholder: 'Ex. Marché de la livraison urbaine express', required: true, allowStatusSelection: false, orderIndex: 1 },
      { fieldKey: 'zone_geographique', label: 'Pays / Région cible', fieldType: 'text', sectionGroup: 'Périmètre', placeholder: 'Ex. Sénégal (Dakar et régions)', required: true, allowStatusSelection: true, orderIndex: 2 },
      { fieldKey: 'offre_envisagee', label: 'Produit ou service à positionner', fieldType: 'textarea', sectionGroup: 'Périmètre', placeholder: 'Description concise de l’offre testée sur ce marché', required: true, allowStatusSelection: true, orderIndex: 3 },
      { fieldKey: 'cibles_prioritaires', label: 'Cibles clients pressenties', fieldType: 'textarea', sectionGroup: 'Demande & Offre', placeholder: 'Particuliers, PME, institutions...', required: false, allowStatusSelection: true, orderIndex: 4 },
      { fieldKey: 'concurrents_connus', label: 'Acteurs / concurrents déjà identifiés', fieldType: 'textarea', sectionGroup: 'Demande & Offre', placeholder: 'Noms des principaux acteurs locaux ou internationaux', required: false, allowStatusSelection: true, orderIndex: 5 },
      { fieldKey: 'questions_cles', label: 'Questions stratégiques prioritaires', fieldType: 'textarea', sectionGroup: 'Objectifs', placeholder: 'Ex. Quel niveau de prix acceptable ? Quels freins à l’adoption ?', required: false, allowStatusSelection: true, orderIndex: 6 },
    ],
  },

  // =========================================================================
  // 5. GESTION DE PROJET — PLAN DE PROJET & CAHIER DES CHARGES
  // =========================================================================
  {
    id: 'tpl_plan_projet',
    slug: 'plan-projet-cahier-charges',
    name: 'Plan de projet & Cahier des charges',
    category: 'Gestion de projet',
    shortDescription:
      'Cadrage complet, exigences fonctionnelles/techniques, WBS, planning Gantt, budget, matrice RACI, KPI et plan de gestion des risques.',
    detailedDescription:
      'Idéal pour les chefs de projet, ONG, entreprises et administrations. Produit des livrables structurés incluant des tableaux de gouvernance, un rétroplanning par jalons et un budget ventilé exportable en Excel/CSV.',
    iconEmoji: '🗂️',
    defaultPages: 30,
    minPages: 10,
    maxPages: 100,
    supportsCalculations: true,
    calculationTypes: ['project_management'],
    defaultBibliographyStyle: 'APA',
    defaultVisualStyle: 'professionnel',
    recommendedWebResearch: false,
    defaultOutline: [
      { code: '0', title: 'Fiche synthétique du projet', level: 1, objective: 'Objectifs, périmètre, budget, durée, gouvernance et livrables clés.', targetWords: 600, sectionType: 'abstract', orderIndex: 0 },
      { code: '1', title: 'Contexte, enjeux et objectifs SMART', level: 1, objective: 'Justification du projet, problèmes à résoudre et résultats attendus mesurables.', targetWords: 1400, sectionType: 'introduction', orderIndex: 1 },
      { code: '2', title: 'Périmètre et spécifications fonctionnelles & techniques', level: 1, objective: 'Exigences détaillées, livrables inclus/exclus et critères d’acceptation.', targetWords: 2200, sectionType: 'chapter', orderIndex: 2 },
      { code: '3', title: 'Découpage du projet (WBS) et planning prévisionnel', level: 1, objective: 'Phases, lots de travaux, jalons clés, dépendances et calendrier.', targetWords: 1800, sectionType: 'chapter', orderIndex: 3 },
      { code: '4', title: 'Gouvernance, matrice RACI et ressources', level: 1, objective: 'Parties prenantes, rôles et responsabilités, comité de pilotage et moyens mobilisés.', targetWords: 1500, sectionType: 'chapter', orderIndex: 4 },
      { code: '5', title: 'Budget prévisionnel et pilotage par KPI', level: 1, objective: 'Ventilation budgétaire, suivi des coûts et tableau de bord d’indicateurs de performance.', targetWords: 1500, sectionType: 'financials', orderIndex: 5 },
      { code: '6', title: 'Gestion des risques, qualité et conduite du changement', level: 1, objective: 'Matrice probabilité × impact, plan qualité et adoption par les utilisateurs.', targetWords: 1500, sectionType: 'recommendations', orderIndex: 6 },
      { code: '7', title: 'Conclusion et validation de lancement', level: 1, objective: 'Prérequis de démarrage et conditions de réussite.', targetWords: 600, sectionType: 'conclusion', orderIndex: 7 },
      { code: '8', title: 'Annexes opérationnelles', level: 1, objective: 'Checklists de recette et modèles de comptes rendus.', targetWords: 600, sectionType: 'annexe', orderIndex: 8 },
    ],
    fields: [
      { fieldKey: 'nom_projet', label: 'Intitulé du projet', fieldType: 'text', sectionGroup: 'Cadrage', placeholder: 'Ex. Déploiement d’un portail numérique de gestion des demandes citoyennes', required: true, allowStatusSelection: false, orderIndex: 1 },
      { fieldKey: 'commanditaire', label: 'Commanditaire / Maître d’ouvrage', fieldType: 'text', sectionGroup: 'Cadrage', placeholder: 'Ex. Direction Générale / Ministère / Entreprise', required: false, allowStatusSelection: true, orderIndex: 2 },
      { fieldKey: 'objectifs_projet', label: 'Objectifs principaux et résultats attendus', fieldType: 'textarea', sectionGroup: 'Cadrage', placeholder: 'Décrivez les livrables finaux et bénéfices mesurables', required: true, allowStatusSelection: true, orderIndex: 3 },
      { fieldKey: 'exigences_cles', label: 'Exigences fonctionnelles et techniques clés', fieldType: 'textarea', sectionGroup: 'Périmètre', placeholder: 'Fonctionnalités indispensables, normes, sécurité, intégrations...', required: true, allowStatusSelection: true, orderIndex: 4 },
      { fieldKey: 'duree_mois', label: 'Durée estimée (en mois)', fieldType: 'number', sectionGroup: 'Ressources & Budget', placeholder: '12', required: false, allowStatusSelection: true, defaultValue: '12', orderIndex: 5 },
      { fieldKey: 'devise', label: 'Devise', fieldType: 'select', sectionGroup: 'Ressources & Budget', options: ['FCFA (XOF)', 'FCFA (XAF)', 'EUR (€)', 'USD ($)'], required: false, allowStatusSelection: false, defaultValue: 'FCFA (XOF)', orderIndex: 6 },
      { fieldKey: 'budget_total', label: 'Budget global estimé (numérique)', fieldType: 'number', sectionGroup: 'Ressources & Budget', placeholder: 'Ex. 35000000', required: false, allowStatusSelection: true, orderIndex: 7 },
      { fieldKey: 'parties_prenantes', label: 'Parties prenantes et équipe projet', fieldType: 'textarea', sectionGroup: 'Ressources & Budget', placeholder: 'Sponsor, chef de projet, équipes métier, prestataires...', required: false, allowStatusSelection: true, orderIndex: 8 },
    ],
  },

  // =========================================================================
  // 6. FINANCE — DOSSIER DE FINANCEMENT
  // =========================================================================
  {
    id: 'tpl_dossier_financement',
    slug: 'dossier-financement',
    name: 'Dossier de financement & levée de fonds',
    category: 'Finance',
    shortDescription:
      'Mémorandum financier structuré pour banques, bailleurs ou investisseurs avec analyse de solvabilité, capacité de remboursement et scénarios.',
    detailedDescription:
      'Met l’accent sur la solidité financière, l’affectation précise des fonds, le plan de trésorerie, les ratios de couverture de dette, le retour sur investissement et les garanties.',
    iconEmoji: '🏦',
    defaultPages: 25,
    minPages: 10,
    maxPages: 80,
    supportsCalculations: true,
    calculationTypes: ['financial_plan'],
    defaultBibliographyStyle: 'APA',
    defaultVisualStyle: 'institutionnel',
    recommendedWebResearch: true,
    defaultOutline: [
      { code: '0', title: 'Note de synthèse financière', level: 1, objective: 'Montant sollicité, objet du financement, garanties et indicateurs clés de rentabilité.', targetWords: 700, sectionType: 'abstract', orderIndex: 0 },
      { code: '1', title: 'Présentation de l’entité et gouvernance', level: 1, objective: 'Historique, performances passées, actionnariat et qualité du management.', targetWords: 1200, sectionType: 'introduction', orderIndex: 1 },
      { code: '2', title: 'Objet du financement et programme d’investissement', level: 1, objective: 'Détail des emplois et ressources, calendrier de décaissement et impact attendu.', targetWords: 1500, sectionType: 'chapter', orderIndex: 2 },
      { code: '3', title: 'Analyse commerciale et avantage compétitif', level: 1, objective: 'Sécurisation des revenus futurs, portefeuille clients et barrières concurrentielles.', targetWords: 1500, sectionType: 'analysis', orderIndex: 3 },
      { code: '4', title: 'Modèle financier, trésorerie et scénarios de sensibilité', level: 1, objective: 'Comptes prévisionnels, BFR, seuil de rentabilité, ROI et tests de résistance (Prudent/Central/Optimiste).', targetWords: 2000, sectionType: 'financials', orderIndex: 4 },
      { code: '5', title: 'Analyse des risques de crédit et garanties', level: 1, objective: 'Identification des risques financiers, sûretés proposées et gouvernance du suivi.', targetWords: 1200, sectionType: 'recommendations', orderIndex: 5 },
      { code: '6', title: 'Conclusion et modalités souhaitées', level: 1, objective: 'Récapitulatif de la requête de financement et calendrier de mise en place.', targetWords: 600, sectionType: 'conclusion', orderIndex: 6 },
      { code: '7', title: 'Annexes et pièces justificatives à joindre', level: 1, objective: 'Liste des justificatifs légaux/comptables et détail des hypothèses.', targetWords: 500, sectionType: 'annexe', orderIndex: 7 },
    ],
    fields: [
      { fieldKey: 'nom_entreprise', label: 'Nom de l’organisation / entreprise', fieldType: 'text', sectionGroup: 'Demandeur', placeholder: 'Ex. AgroLogistique Atlantique SA', required: true, allowStatusSelection: false, orderIndex: 1 },
      { fieldKey: 'objet_financement', label: 'Objet précis du financement', fieldType: 'textarea', sectionGroup: 'Requête financière', placeholder: 'Acquisition d’équipements, extension d’usine, BFR, lancement produit...', required: true, allowStatusSelection: false, orderIndex: 2 },
      { fieldKey: 'devise', label: 'Devise', fieldType: 'select', sectionGroup: 'Requête financière', options: ['FCFA (XOF)', 'FCFA (XAF)', 'EUR (€)', 'USD ($)'], required: true, allowStatusSelection: false, defaultValue: 'FCFA (XOF)', orderIndex: 3 },
      { fieldKey: 'investissement_initial', label: 'Montant total du programme (numérique)', fieldType: 'number', sectionGroup: 'Requête financière', placeholder: 'Ex. 50000000', required: true, allowStatusSelection: true, orderIndex: 4 },
      { fieldKey: 'apport_personnel', label: 'Fonds propres mobilisés (numérique)', fieldType: 'number', sectionGroup: 'Requête financière', placeholder: 'Ex. 15000000', required: false, allowStatusSelection: true, orderIndex: 5 },
      { fieldKey: 'ca_annee_1', label: 'Chiffre d’affaires prévisionnel Année 1 (numérique)', fieldType: 'number', sectionGroup: 'Projections', placeholder: 'Ex. 80000000', required: false, allowStatusSelection: true, orderIndex: 6 },
      { fieldKey: 'charges_fixes_mensuelles', label: 'Charges fixes mensuelles (numérique)', fieldType: 'number', sectionGroup: 'Projections', placeholder: 'Ex. 2500000', required: false, allowStatusSelection: true, orderIndex: 7 },
      { fieldKey: 'garanties_suretes', label: 'Garanties, sûretés ou contreparties envisagées', fieldType: 'textarea', sectionGroup: 'Projections', placeholder: 'Nantissement, hypothèque, caution, fonds de garantie...', required: false, allowStatusSelection: true, orderIndex: 8 },
    ],
  },

  // =========================================================================
  // 7. ACADÉMIQUE — RAPPORT DE STAGE
  // =========================================================================
  {
    id: 'tpl_rapport_stage',
    slug: 'rapport-stage',
    name: 'Rapport de stage professionnel',
    category: 'Académique',
    shortDescription:
      'Rapport de fin de stage structuré : présentation de l’organisme d’accueil, missions réalisées, analyse critique, compétences acquises et propositions.',
    detailedDescription:
      'Format académique prêt à soutenir (15 à 50 pages) mettant en valeur le bilan d’activité, la démarche d’analyse d’une problématique vécue en entreprise et les recommandations opérationnelles.',
    iconEmoji: '📝',
    defaultPages: 25,
    minPages: 10,
    maxPages: 60,
    supportsCalculations: false,
    calculationTypes: [],
    defaultBibliographyStyle: 'APA',
    defaultVisualStyle: 'academique',
    recommendedWebResearch: false,
    defaultOutline: [
      { code: '0', title: 'Remerciements & Résumé', level: 1, objective: 'Cadre de remerciements sobres et synthèse du stage.', targetWords: 450, sectionType: 'abstract', orderIndex: 0 },
      { code: '1', title: 'Introduction', level: 1, objective: 'Contexte du stage, choix de l’entreprise, objectifs pédagogiques et annonce du plan.', targetWords: 900, sectionType: 'introduction', orderIndex: 1 },
      { code: '2', title: 'Présentation de la structure d’accueil', level: 1, objective: 'Historique, secteur, organisation interne, service d’affectation et enjeux.', targetWords: 1600, sectionType: 'chapter', orderIndex: 2 },
      { code: '3', title: 'Déroulement du stage et missions réalisées', level: 1, objective: 'Activités quotidiennes, projets confiés, outils mobilisés et livrables produits.', targetWords: 2000, sectionType: 'chapter', orderIndex: 3 },
      { code: '4', title: 'Étude d’une problématique métier et analyse critique', level: 1, objective: 'Diagnostic d’un point d’amélioration observé et pistes de solutions argumentées.', targetWords: 1800, sectionType: 'analysis', orderIndex: 4 },
      { code: '5', title: 'Bilan personnel, compétences acquises et recommandations', level: 1, objective: 'Apports professionnels/techniques et propositions concrètes à la structure d’accueil.', targetWords: 1100, sectionType: 'recommendations', orderIndex: 5 },
      { code: '6', title: 'Conclusion', level: 1, objective: 'Synthèse de l’expérience et perspectives d’orientation professionnelle.', targetWords: 600, sectionType: 'conclusion', orderIndex: 6 },
      { code: '7', title: 'Bibliographie & Webographie', level: 1, objective: 'Documents internes mentionnés et références méthodologiques.', targetWords: 300, sectionType: 'bibliography', orderIndex: 7 },
    ],
    fields: [
      { fieldKey: 'theme_stage', label: 'Thème ou intitulé du rapport de stage', fieldType: 'text', sectionGroup: 'Stage', placeholder: 'Ex. Optimisation du suivi des stocks au sein de la société X', required: true, allowStatusSelection: false, orderIndex: 1 },
      { fieldKey: 'entreprise_accueil', label: 'Entreprise ou organisme d’accueil', fieldType: 'text', sectionGroup: 'Stage', placeholder: 'Nom, secteur et ville', required: true, allowStatusSelection: false, orderIndex: 2 },
      { fieldKey: 'periode_duree', label: 'Période et durée du stage', fieldType: 'text', sectionGroup: 'Stage', placeholder: 'Ex. 3 mois (mars à mai 2026)', required: false, allowStatusSelection: true, orderIndex: 3 },
      { fieldKey: 'missions_realisees', label: 'Missions et tâches principales réalisées', fieldType: 'textarea', sectionGroup: 'Contenu', placeholder: 'Listez les activités concrètes effectuées pendant le stage', required: true, allowStatusSelection: true, orderIndex: 4 },
      { fieldKey: 'problematique_observee', label: 'Problématique ou point d’amélioration analysé', fieldType: 'textarea', sectionGroup: 'Contenu', placeholder: 'Ex. Délais de traitement manuel des commandes clients', required: false, allowStatusSelection: true, orderIndex: 5 },
      { fieldKey: 'outils_competences', label: 'Outils utilisés et compétences développées', fieldType: 'textarea', sectionGroup: 'Contenu', placeholder: 'Logiciels, méthodes, savoir-être...', required: false, allowStatusSelection: true, orderIndex: 6 },
    ],
  },

  // =========================================================================
  // 8. TECHNIQUE — RAPPORT TECHNIQUE / ARCHITECTURE
  // =========================================================================
  {
    id: 'tpl_rapport_technique',
    slug: 'rapport-technique',
    name: 'Rapport technique & dossier d’ingénierie',
    category: 'Technique',
    shortDescription:
      'Documentation technique rigoureuse : diagnostic, architecture système, spécifications, sécurité, benchmarks, maintenance et recommandations.',
    detailedDescription:
      'Adapté aux ingénieurs, équipes IT, BTP, énergie et industrie. Structure précise en normes IEEE/APA avec tableaux de spécifications, matrices de risques techniques et plans de test.',
    iconEmoji: '⚙️',
    defaultPages: 25,
    minPages: 10,
    maxPages: 100,
    supportsCalculations: true,
    calculationTypes: ['project_management'],
    defaultBibliographyStyle: 'IEEE',
    defaultVisualStyle: 'minimaliste',
    recommendedWebResearch: true,
    defaultOutline: [
      { code: '0', title: 'Résumé technique', level: 1, objective: 'Synthèse des enjeux, de la solution retenue et des performances clés.', targetWords: 600, sectionType: 'abstract', orderIndex: 0 },
      { code: '1', title: 'Introduction et périmètre technique', level: 1, objective: 'Contexte opérationnel, contraintes normatives et objectifs d’ingénierie.', targetWords: 1200, sectionType: 'introduction', orderIndex: 1 },
      { code: '2', title: 'État de l’existant et diagnostic technique', level: 1, objective: 'Audit des composants actuels, goulots d’étranglement et limites identifiées.', targetWords: 1800, sectionType: 'analysis', orderIndex: 2 },
      { code: '3', title: 'Architecture et spécifications détaillées', level: 1, objective: 'Choix d’architecture, composants, dimensionnement, interfaces et standards.', targetWords: 2400, sectionType: 'chapter', orderIndex: 3 },
      { code: '4', title: 'Sécurité, fiabilité et conformité', level: 1, objective: 'Exigences de sécurité, résilience, tolérance aux pannes et conformité réglementaire.', targetWords: 1600, sectionType: 'chapter', orderIndex: 4 },
      { code: '5', title: 'Plan de mise en œuvre, tests et exploitation', level: 1, objective: 'Déploiement, protocoles de validation, supervision et maintenance préventive.', targetWords: 1600, sectionType: 'recommendations', orderIndex: 5 },
      { code: '6', title: 'Conclusion technique', level: 1, objective: 'Bilan technique, évolutivité et prochaines étapes.', targetWords: 600, sectionType: 'conclusion', orderIndex: 6 },
      { code: '7', title: 'Références normatives et bibliographie', level: 1, objective: 'Normes, RFC et publications techniques vérifiées.', targetWords: 400, sectionType: 'bibliography', orderIndex: 7 },
    ],
    fields: [
      { fieldKey: 'sujet_technique', label: 'Système, ouvrage ou sujet technique', fieldType: 'text', sectionGroup: 'Périmètre', placeholder: 'Ex. Architecture Cloud hybride et sécurisation des données santé', required: true, allowStatusSelection: false, orderIndex: 1 },
      { fieldKey: 'domaine_ingenierie', label: 'Domaine technique', fieldType: 'select', sectionGroup: 'Périmètre', options: ['Informatique / Cloud / Data', 'Énergie & Électrotechnique', 'BTP & Génie civil', 'Télécommunications', 'Industrie & Automatisme', 'Environnement & Eau'], required: true, allowStatusSelection: false, defaultValue: 'Informatique / Cloud / Data', orderIndex: 2 },
      { fieldKey: 'contraintes_techniques', label: 'Contraintes techniques, normes et performances attendues', fieldType: 'textarea', sectionGroup: 'Spécifications', placeholder: 'SLA, normes ISO, budget énergétique, compatibilité...', required: true, allowStatusSelection: true, orderIndex: 3 },
      { fieldKey: 'existant_problemes', label: 'État de l’existant et problèmes à résoudre', fieldType: 'textarea', sectionGroup: 'Spécifications', placeholder: 'Décrivez l’architecture actuelle ou les dysfonctionnements observés', required: false, allowStatusSelection: true, orderIndex: 4 },
    ],
  },

  // =========================================================================
  // 9. INSTITUTIONNEL — RAPPORT INSTITUTIONNEL / DOCUMENT STRATÉGIQUE
  // =========================================================================
  {
    id: 'tpl_rapport_institutionnel',
    slug: 'rapport-institutionnel-strategique',
    name: 'Rapport institutionnel & Plan stratégique',
    category: 'Institutionnel',
    shortDescription:
      'Document officiel pour ONG, ministères, collectivités, associations ou directions générales : bilan d’impact, diagnostic et feuille de route pluriannuelle.',
    detailedDescription:
      'Ton institutionnel rigoureux, structuration claire orientée décision publique ou gouvernance, cadre logique, indicateurs d’impact et plan d’action pluriannuel.',
    iconEmoji: '🏛️',
    defaultPages: 30,
    minPages: 10,
    maxPages: 120,
    supportsCalculations: true,
    calculationTypes: ['project_management', 'market_analysis'],
    defaultBibliographyStyle: 'APA',
    defaultVisualStyle: 'institutionnel',
    recommendedWebResearch: true,
    defaultOutline: [
      { code: '0', title: 'Note de synthèse à l’attention des décideurs', level: 1, objective: 'Messages clés, résultats majeurs et orientations stratégiques prioritaires.', targetWords: 800, sectionType: 'abstract', orderIndex: 0 },
      { code: '1', title: 'Mandat, contexte institutionnel et enjeux', level: 1, objective: 'Cadre de référence, politiques publiques concernées et justification stratégique.', targetWords: 1500, sectionType: 'introduction', orderIndex: 1 },
      { code: '2', title: 'Diagnostic territorial ou organisationnel', level: 1, objective: 'Forces, faiblesses, défis structurels et analyse des parties prenantes.', targetWords: 2200, sectionType: 'analysis', orderIndex: 2 },
      { code: '3', title: 'Axes stratégiques et cadre d’intervention', level: 1, objective: 'Déclinaison des piliers stratégiques, programmes prioritaires et théorie du changement.', targetWords: 2400, sectionType: 'chapter', orderIndex: 3 },
      { code: '4', title: 'Gouvernance, financement et suivi-évaluation', level: 1, objective: 'Dispositif de pilotage, mobilisation de ressources et cadre d’indicateurs.', targetWords: 1800, sectionType: 'financials', orderIndex: 4 },
      { code: '5', title: 'Recommandations opérationnelles et feuille de route', level: 1, objective: 'Plan d’actions priorisées à court, moyen et long terme.', targetWords: 1400, sectionType: 'recommendations', orderIndex: 5 },
      { code: '6', title: 'Conclusion', level: 1, objective: 'Engagement institutionnel et conditions critiques d’impact.', targetWords: 700, sectionType: 'conclusion', orderIndex: 6 },
      { code: '7', title: 'Références documentaires', level: 1, objective: 'Textes officiels, rapports internationaux et sources vérifiées.', targetWords: 400, sectionType: 'bibliography', orderIndex: 7 },
    ],
    fields: [
      { fieldKey: 'institution', label: 'Nom de l’institution / organisation', fieldType: 'text', sectionGroup: 'Identité', placeholder: 'Ex. Agence Régionale de Développement Durable', required: true, allowStatusSelection: false, orderIndex: 1 },
      { fieldKey: 'objet_rapport', label: 'Objet du rapport ou plan stratégique', fieldType: 'textarea', sectionGroup: 'Identité', placeholder: 'Ex. Plan stratégique 2026-2030 pour la résilience climatique locale', required: true, allowStatusSelection: false, orderIndex: 2 },
      { fieldKey: 'territoire_cible', label: 'Territoire ou bénéficiaires cibles', fieldType: 'text', sectionGroup: 'Périmètre', placeholder: 'Ex. Communes rurales du Sud / Jeunes diplômés', required: false, allowStatusSelection: true, orderIndex: 3 },
      { fieldKey: 'axes_prioritaires', label: 'Axes stratégiques pressentis', fieldType: 'textarea', sectionGroup: 'Orientation', placeholder: 'Listez les grands piliers souhaités', required: false, allowStatusSelection: true, orderIndex: 4 },
      { fieldKey: 'budget_total', label: 'Enveloppe budgétaire indicative (numérique)', fieldType: 'number', sectionGroup: 'Orientation', placeholder: 'Ex. 120000000', required: false, allowStatusSelection: true, orderIndex: 5 },
    ],
  },

  // =========================================================================
  // 10. ADMINISTRATION & AUTRES — DOCUMENT ADMINISTRATIF / SUR MESURE
  // =========================================================================
  {
    id: 'tpl_document_administratif',
    slug: 'document-administratif-pro',
    name: 'Document administratif & dossier professionnel',
    category: 'Administration',
    shortDescription:
      'Procédures internes, manuels qualité, notes de cadrage, rapports d’activité ou dossiers d’appel d’offres structurés.',
    detailedDescription:
      'Conçu pour les directions administratives, RH, qualité et conformité. Garantit un style clair, normé, structuré et directement exploitable.',
    iconEmoji: '📋',
    defaultPages: 18,
    minPages: 6,
    maxPages: 80,
    supportsCalculations: false,
    calculationTypes: [],
    defaultBibliographyStyle: 'APA',
    defaultVisualStyle: 'institutionnel',
    recommendedWebResearch: false,
    defaultOutline: [
      { code: '0', title: 'Note de présentation', level: 1, objective: 'Objet du document, champ d’application et destinataires.', targetWords: 500, sectionType: 'abstract', orderIndex: 0 },
      { code: '1', title: 'Contexte et cadre de référence', level: 1, objective: 'Fondements réglementaires, politiques internes et objectifs.', targetWords: 1100, sectionType: 'introduction', orderIndex: 1 },
      { code: '2', title: 'Dispositif organisationnel et procédures détaillées', level: 1, objective: 'Processus étape par étape, rôles, contrôles et documents associés.', targetWords: 2200, sectionType: 'chapter', orderIndex: 2 },
      { code: '3', title: 'Contrôle interne, conformité et indicateurs', level: 1, objective: 'Mécanismes de vérification, traçabilité et suivi.', targetWords: 1300, sectionType: 'analysis', orderIndex: 3 },
      { code: '4', title: 'Plan de déploiement et recommandations', level: 1, objective: 'Mise en application, formation et calendrier de révision.', targetWords: 1000, sectionType: 'recommendations', orderIndex: 4 },
      { code: '5', title: 'Conclusion et validation', level: 1, objective: 'Synthèse et circuit d’approbation.', targetWords: 500, sectionType: 'conclusion', orderIndex: 5 },
    ],
    fields: [
      { fieldKey: 'titre_document', label: 'Nature et titre du document', fieldType: 'text', sectionGroup: 'Identification', placeholder: 'Ex. Manuel de procédures administratives et financières', required: true, allowStatusSelection: false, orderIndex: 1 },
      { fieldKey: 'organisation', label: 'Organisation concernée', fieldType: 'text', sectionGroup: 'Identification', placeholder: 'Entreprise, administration, association', required: true, allowStatusSelection: false, orderIndex: 2 },
      { fieldKey: 'destinataires', label: 'Public / services destinataires', fieldType: 'text', sectionGroup: 'Contenu', placeholder: 'Ex. Direction générale, comptabilité, chefs de service', required: false, allowStatusSelection: true, orderIndex: 3 },
      { fieldKey: 'points_obligatoires', label: 'Points et chapitres obligatoires à couvrir', fieldType: 'textarea', sectionGroup: 'Contenu', placeholder: 'Décrivez les exigences internes ou réglementaires', required: true, allowStatusSelection: true, orderIndex: 4 },
    ],
  },
  {
    id: 'tpl_document_libre_complexe',
    slug: 'document-complexe-sur-mesure',
    name: 'Document complexe sur mesure',
    category: 'Autres',
    shortDescription:
      'Créez n’importe quel ouvrage, livre blanc, guide méthodologique ou dossier spécialisé de 10 à 120+ pages à partir de votre idée.',
    detailedDescription:
      'Espace totalement adaptable pour tout document long qui ne rentre pas dans un format prédéfini. L’IA et le moteur de planification adaptent automatiquement la structure à votre sujet.',
    iconEmoji: '✨',
    defaultPages: 25,
    minPages: 5,
    maxPages: 150,
    supportsCalculations: true,
    calculationTypes: ['project_management', 'market_analysis'],
    defaultBibliographyStyle: 'APA',
    defaultVisualStyle: 'professionnel',
    recommendedWebResearch: true,
    defaultOutline: [
      { code: '0', title: 'Synthèse d’ouverture', level: 1, objective: 'Présentation des enjeux et de la promesse du document.', targetWords: 600, sectionType: 'abstract', orderIndex: 0 },
      { code: '1', title: 'Introduction générale', level: 1, objective: 'Contextualisation, objectifs et annonce de la structure.', targetWords: 1200, sectionType: 'introduction', orderIndex: 1 },
      { code: '2', title: 'Partie 1 : Fondements et état des lieux', level: 1, objective: 'Analyse approfondie du contexte et des concepts structurants.', targetWords: 2200, sectionType: 'chapter', orderIndex: 2 },
      { code: '3', title: 'Partie 2 : Analyse détaillée et développements clés', level: 1, objective: 'Exploration méthodique des dimensions centrales du sujet.', targetWords: 2600, sectionType: 'analysis', orderIndex: 3 },
      { code: '4', title: 'Partie 3 : Solutions, recommandations et mise en œuvre', level: 1, objective: 'Propositions concrètes, plans d’action et perspectives.', targetWords: 1800, sectionType: 'recommendations', orderIndex: 4 },
      { code: '5', title: 'Conclusion générale', level: 1, objective: 'Bilan de synthèse et ouvertures.', targetWords: 800, sectionType: 'conclusion', orderIndex: 5 },
      { code: '6', title: 'Sources et bibliographie', level: 1, objective: 'Références documentaires vérifiées.', targetWords: 400, sectionType: 'bibliography', orderIndex: 6 },
    ],
    fields: [
      { fieldKey: 'sujet_principal', label: 'Sujet ou idée centrale du document', fieldType: 'textarea', sectionGroup: 'Idée centrale', placeholder: 'Décrivez en détail ce que vous souhaitez produire...', required: true, allowStatusSelection: false, orderIndex: 1 },
      { fieldKey: 'public_cible', label: 'Public cible et niveau d’expertise', fieldType: 'text', sectionGroup: 'Cadrage', placeholder: 'Ex. Dirigeants PME, étudiants, grand public averti, experts', required: false, allowStatusSelection: true, orderIndex: 2 },
      { fieldKey: 'objectifs_attendus', label: 'Objectifs attendus du document', fieldType: 'textarea', sectionGroup: 'Cadrage', placeholder: 'Informer, convaincre, former, obtenir un financement, documenter...', required: true, allowStatusSelection: true, orderIndex: 3 },
      { fieldKey: 'ton_style', label: 'Ton et registre souhaités', fieldType: 'select', sectionGroup: 'Cadrage', options: ['Professionnel et analytique', 'Académique et rigoureux', 'Institutionnel et formel', 'Pédagogique et accessible', 'Stratégique et orienté décision'], required: false, allowStatusSelection: false, defaultValue: 'Professionnel et analytique', orderIndex: 4 },
      { fieldKey: 'consignes_specifiques', label: 'Instructions particulières', fieldType: 'textarea', sectionGroup: 'Cadrage', placeholder: 'Éléments à inclure absolument, points à éviter...', required: false, allowStatusSelection: true, orderIndex: 5 },
    ],
  },
];

export function findStudioTemplateById(templateId: string): StudioTemplateDefinition | undefined {
  return STUDIO_TEMPLATE_CATALOG.find(
    (t) => t.id === templateId || t.slug === templateId
  );
}
