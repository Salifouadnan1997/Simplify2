export interface SimplifyToolKnowledge {
  id: string;
  name: string;
  emoji: string;
  category:
    | 'Creation & Edition'
    | 'Langues & Audio'
    | 'Education & Evaluation'
    | 'Automatisation & Formulaires'
    | 'Import, Analyse & Tableurs'
    | 'Ecosystème & Sécurité';
  shortRole: string;
  detailedRole: string;
  keyFeatures: string[];
  howItWorks: string[];
  useCases: string[];
  keywords: string[];
}

export interface ChatbotConversationMemory {
  lastSelectedToolId: string | null;
  lastCategoryFilter: string | null;
  visitedToolIds: string[];
  turnCount: number;
  lastIntent:
    | 'greeting'
    | 'list_tools'
    | 'tool_detail'
    | 'tool_features'
    | 'tool_steps'
    | 'tool_usecases'
    | 'pricing'
    | 'security'
    | 'contact'
    | 'about'
    | 'general';
}

export const SIMPLIFY_TOOLS_KNOWLEDGE: SimplifyToolKnowledge[] = [
  {
    id: 'studio_documentaire',
    name: 'Studio Documentaire',
    emoji: '📚',
    category: 'Creation & Edition',
    shortRole: 'Production autonome et structurée de documents longs professionnels (10 à 150 pages).',
    detailedRole:
      'Le Studio Documentaire est l’atelier de rédaction longue durée de Simplify. Il orchestre la conception, la structuration par chapitres, l’intégration de sources documentaires et la mise en forme complète de mémoires, études de faisabilité, business plans, rapports techniques et cahiers des charges.',
    keyFeatures: [
      'Génération de plans détaillés multi-chapitres (de 10 jusqu’à 150 pages)',
      'Import et analyse de fichiers sources (PDF, DOCX, XLSX, images) pour alimenter le dossier',
      'Rédaction section par section avec contrôle de cohérence et suivi de progression',
      'Table des matières automatique, pagination normalisée et couverture personnalisable',
      'Export direct vers l’éditeur Simplify ou en PDF haute définition prêt à imprimer',
    ],
    howItWorks: [
      'Ouvrez le module Studio Documentaire depuis le catalogue des outils.',
      'Définissez le sujet, le type de livrable (mémoire, business plan, rapport) et le volume cible.',
      'Ajoutez vos pièces jointes ou données de référence si vous souhaitez ancrer le document sur vos fichiers.',
      'Validez ou ajustez le plan directeur proposé, puis lancez la production supervisée chapitre par chapitre.',
    ],
    useCases: [
      'Rédaction de mémoires universitaires et rapports de stage',
      'Montage de business plans, études de marché et dossiers de financement',
      'Cahiers des charges techniques et manuels opérationnels d’entreprise',
    ],
    keywords: [
      'studio documentaire',
      'studio',
      'document long',
      'documents longs',
      'memoire',
      'mémoire',
      'business plan',
      'etude de faisabilite',
      'étude de faisabilité',
      '150 pages',
      'rapport long',
      'these',
      'thèse',
    ],
  },
  {
    id: 'document_editor',
    name: 'Éditeur Documentaire & Graphique (Mode Texte & Visuel)',
    emoji: '📝',
    category: 'Creation & Edition',
    shortRole: 'Éditeur hybride combinant traitement de texte paginé A4 et studio graphique par calques de style Canva.',
    detailedRole:
      'Cœur de Simplify, l’Éditeur Documentaire permet à la fois la saisie de texte riche multi-pages (polices professionnelles, marges, interlignes, thèmes) et la manipulation visuelle libre d’éléments graphiques (zones de texte, images, formes, tableaux, cadres, liens internes/externes et table des matières interactive).',
    keyFeatures: [
      'Double mode : Mode Texte paginé automatique et Mode Visuel / Graphique libre au pixel près',
      'Plus de 35 polices professionnelles et calligraphiques, styles de titres, effets de texte et thèmes couleurs',
      'Dictée vocale temps réel et synthèse vocale (voix-off) avec surlignage synchronisé phrase par phrase',
      'Insertion d’images, vidéos, audio, formes vectorielles, tableaux stylisés et liens cliquables entre pages',
      'Reconstruction native des PDF importés pour modifier directement les textes et images existants',
    ],
    howItWorks: [
      'Créez un document vierge, choisissez un modèle ou importez un fichier existant.',
      'Rédigez au clavier ou activez le microphone de dictée vocale dans la barre supérieure.',
      'Basculez en Mode Visuel pour déplacer librement blocs, logos, formes, signatures et tableaux.',
      'Exportez le document final en PDF vectoriel fidèle ou partagez-le en ligne.',
    ],
    useCases: [
      'Rédaction de contrats, courriers officiels, procès-verbaux et conventions',
      'Création d’affiches, flyers, attestations et présentations visuelles',
      'Retouche directe d’un PDF existant sans perdre sa mise en page d’origine',
    ],
    keywords: [
      'editeur',
      'éditeur',
      'edition',
      'édition',
      'formatage',
      'mise en page',
      'visuel',
      'graphique',
      'canva',
      'dictee',
      'dictée',
      'voix-off',
      'synthese vocale',
      'synthèse vocale',
      'texte',
      'calque',
    ],
  },
  {
    id: 'translator',
    name: 'Simplify Translate (Traducteur Documentaire)',
    emoji: '🌍',
    category: 'Langues & Audio',
    shortRole: 'Traduction intégrale de documents en conservant strictement la mise en page, les tableaux et les styles.',
    detailedRole:
      'Simplify Translate traduit vos documents complets (contrats, rapports, PDF importés, courriers) vers des dizaines de langues internationales tout en préservant la structure visuelle, les paragraphes, les tableaux et la typographie page par page.',
    keyFeatures: [
      'Traduction multi-pages avec conservation fidèle de la structure HTML et des blocs visuels',
      'Prise en charge des principales langues internationales (Français, Anglais, Espagnol, Arabe, Portugais, Allemand, Chinois, etc.)',
      'Historique des traductions permettant de comparer ou restaurer une version linguistique',
      'Création automatique d’un nouveau document traduit prêt à être signé ou exporté en PDF',
    ],
    howItWorks: [
      'Sélectionnez Simplify Translate dans le catalogue des outils.',
      'Choisissez le document à traduire parmi vos documents enregistrés ou importez-en un nouveau.',
      'Sélectionnez la langue cible souhaitée et lancez la traduction.',
      'Consultez le document traduit page par page et exportez-le en PDF.',
    ],
    useCases: [
      'Traduction de contrats commerciaux transfrontaliers et statuts juridiques',
      'Adaptation multilingue de brochures, rapports d’activité et supports de formation',
      'Traduction rapide de documents PDF administratifs ou techniques',
    ],
    keywords: [
      'translate',
      'traducteur',
      'traduction',
      'traduire',
      'langue',
      'langues',
      'multilingue',
      'anglais',
      'espagnol',
      'arabe',
    ],
  },
  {
    id: 'simplify_live',
    name: 'Simplify Live (Interprète & Réunion Vocale Multilingue)',
    emoji: '🎙️',
    category: 'Langues & Audio',
    shortRole: 'Interprétation vocale bidirectionnelle en temps réel et salles de réunion multilingues avec lien invité.',
    detailedRole:
      'Simplify Live transforme votre appareil en interprète vocal instantané. Il permet de tenir une conversation fluide entre deux ou plusieurs personnes parlant des langues différentes, en présentiel ou à distance via un lien d’invitation ou un code QR, avec transcription et restitution vocale en direct.',
    keyFeatures: [
      'Mode Face-à-Face et Mode Salle de réunion à distance avec partage par lien ou QR Code',
      'Reconnaissance vocale continue, traduction instantanée et synthèse vocale naturelle dans la langue de chaque participant',
      'Transcription écrite bilingue horodatée de toute la session',
      'Export du compte-rendu intégral de l’échange sous forme de document Simplify',
    ],
    howItWorks: [
      'Ouvrez Simplify Live et choisissez votre langue ainsi que la langue de votre interlocuteur.',
      'En réunion à distance, partagez le lien invité ou le QR Code pour que votre interlocuteur rejoigne depuis son téléphone ou ordinateur.',
      'Parlez normalement : la traduction s’affiche et est lue à voix haute instantanément chez votre correspondant.',
      'En fin de séance, sauvegardez la transcription complète dans vos documents.',
    ],
    useCases: [
      'Négociations commerciales internationales et accueil de partenaires étrangers',
      'Réunions d’équipes multilingues et entretiens à distance sans barrière linguistique',
      'Assistance lors de déplacements professionnels, conférences ou consultations',
    ],
    keywords: [
      'simplify live',
      'live',
      'interprete',
      'interprète',
      'interpretation',
      'interprétation',
      'vocal',
      'reunion',
      'réunion',
      'conversation',
      'temps reel',
      'temps réel',
    ],
  },
  {
    id: 'quiz',
    name: 'Simplify Learn (Quiz & Apprentissage Interactif)',
    emoji: '🎓',
    category: 'Education & Evaluation',
    shortRole: 'Transformation de cours et documents en quiz interactifs, fiches de révision et parcours d’apprentissage.',
    detailedRole:
      'Simplify Learn analyse vos supports de cours, PDF ou notes pour générer des quiz d’entraînement interactifs (QCM, Vrai/Faux, questions ouvertes), accompagner la révision avec explications pédagogiques détaillées et permettre le partage public de quiz via un lien.',
    keyFeatures: [
      'Création automatique de quiz à partir de n’importe quel document Simplify ou fichier importé',
      'Correction immédiate avec explications pédagogiques pour chaque réponse',
      'Partage public par lien ou QR Code avec classement et suivi des scores des participants',
      'Suivi de maîtrise par thématique pour réviser efficacement avant un examen',
    ],
    howItWorks: [
      'Ouvrez Simplify Learn et sélectionnez un document de cours ou saisissez un thème.',
      'Choisissez le nombre de questions et le niveau de difficulté.',
      'Répondez au quiz en mode entraînement ou partagez le lien public avec vos étudiants ou collègues.',
      'Consultez les statistiques de réussite et les explications détaillées.',
    ],
    useCases: [
      'Révision accélérée de cours universitaires, concours et certifications professionnelles',
      'Animation pédagogique en classe ou en formation continue',
      'Auto-évaluation rapide après la lecture d’un rapport ou d’un règlement technique',
    ],
    keywords: [
      'simplify learn',
      'learn',
      'quiz',
      'qcm',
      'apprentissage',
      'revision',
      'révision',
      'cours',
      'etudiant',
      'étudiant',
      'formation',
    ],
  },
  {
    id: 'simplify_evaluation',
    name: 'Simplify Évaluation (Examens & Concours Surveillés)',
    emoji: '📋',
    category: 'Education & Evaluation',
    shortRole: 'Plateforme d’examens chronométrés, tests de recrutement et évaluations certifiées avec surveillance anti-triche.',
    detailedRole:
      'Simplify Évaluation permet aux enseignants, écoles, cabinets RH et entreprises d’organiser des épreuves officielles en ligne. Le module gère le chronométrage strict, la détection des sorties d’écran (anti-triche), la notation automatique et la génération des relevés de notes.',
    keyFeatures: [
      'Paramétrage complet d’épreuves : durée limite, barème, pondération, ordre aléatoire des questions',
      'Système anti-fraude intégré : détection des changements d’onglet, plein écran supervisé et journal d’intégrité',
      'Portail candidat accessible via code d’accès ou lien dédié avec identification préalable',
      'Correction automatisée, statistiques par candidat et export des bordereaux de résultats',
    ],
    howItWorks: [
      'Accédez à Simplify Évaluation et créez une nouvelle session d’examen.',
      'Importez ou rédigez vos questions, définissez le barème et la durée du chronomètre.',
      'Activez les options de sécurité anti-triche et publiez le lien d’accès aux candidats.',
      'Suivez les copies soumises en temps réel et exportez le procès-verbal des notes.',
    ],
    useCases: [
      'Examens académiques, partiels universitaires et contrôles continus',
      'Tests techniques de présélection lors d’un recrutement en entreprise',
      'Certifications internes et évaluations de conformité des collaborateurs',
    ],
    keywords: [
      'evaluation',
      'évaluation',
      'examen',
      'examens',
      'concours',
      'test',
      'anti-triche',
      'notation',
      'notes',
      'epreuve',
      'épreuve',
    ],
  },
  {
    id: 'templates',
    name: 'Bibliothèque de Modèles & Smart Templates',
    emoji: '🗂️',
    category: 'Creation & Edition',
    shortRole: 'Catalogue de modèles professionnels prêts à l’emploi (CV, contrats, certificats, factures, lettres).',
    detailedRole:
      'La Bibliothèque de Modèles propose des dizaines de gabarits juridiques, administratifs, commerciaux et graphiques conçus par des experts. Chaque modèle est immédiatement personnalisable dans l’éditeur avec vos propres textes, logos, variables et signatures.',
    keyFeatures: [
      'Modèles classés par catégories : Contrats, Ressources Humaines, Facturation, Certificats & Diplômes, Courriers officiels, CV',
      'Mise en page professionnelle pré-calibrée (typographie, bordures, sceaux, en-têtes)',
      'Variables intelligentes pré-intégrées pour remplir un contrat en quelques secondes',
      'Possibilité de sauvegarder vos propres documents comme modèles réutilisables',
    ],
    howItWorks: [
      'Ouvrez l’outil Modèles depuis le menu des outils.',
      'Filtrez par catégorie ou recherchez le type de document souhaité (ex. Contrat de bail, Attestation, Facture).',
      'Cliquez sur un modèle pour l’ouvrir instantanément dans l’éditeur.',
      'Remplacez les champs personnalisables, signez et exportez en PDF.',
    ],
    useCases: [
      'Création rapide d’un contrat de travail, contrat de prestation ou NDA',
      'Conception de certificats de formation, diplômes et attestations de réussite',
      'Émission de devis, factures proforma et lettres administratives normalisées',
    ],
    keywords: [
      'modele',
      'modèle',
      'modeles',
      'modèles',
      'template',
      'templates',
      'gabarit',
      'contrat',
      'cv',
      'facture',
      'attestation',
    ],
  },
  {
    id: 'mail_merge',
    name: 'Publipostage & Génération en Lot',
    emoji: '📨',
    category: 'Automatisation & Formulaires',
    shortRole: 'Génération massive de certificats, diplômes, contrats et courriers personnalisés à partir d’une liste.',
    detailedRole:
      'L’outil de Publipostage automatise la création de dizaines ou centaines de documents individuels à partir d’un modèle unique et d’une liste de destinataires (Excel, CSV ou saisie directe). Il gère même les accords grammaticaux automatiques (ex. « le nommé / la nommée », « né / née » selon le genre).',
    keyFeatures: [
      'Import de listes de bénéficiaires depuis Excel (.xlsx), CSV ou tableau intégré',
      'Détection et remplacement automatique des balises dynamiques (Nom, Prénom, Date, Fonction, Matricule, etc.)',
      'Gestion intelligente des accords de genre (« le nommé / la nommée », « Monsieur / Madame »)',
      'Prévisualisation individuelle de chaque exemplaire et export groupé en PDF multi-pages ou fichiers séparés',
    ],
    howItWorks: [
      'Sélectionnez un modèle de certificat, diplôme ou courrier contenant votre mise en page.',
      'Ouvrez l’outil Publipostage et importez votre tableau de destinataires (ou remplissez la grille).',
      'Associez chaque colonne du tableau aux champs du document et vérifiez l’aperçu.',
      'Lancez la génération en lot pour obtenir tous vos documents personnalisés en un clic.',
    ],
    useCases: [
      'Délivrance de 200 certificats de fin de formation ou diplômes en une seule opération',
      'Envoi de convocations, lettres d’invitation ou avenants RH à tout le personnel',
      'Édition de badges, cartes de membre ou attestations nominatives en série',
    ],
    keywords: [
      'publipostage',
      'lot',
      'masse',
      'serie',
      'série',
      'certificat',
      'certificats',
      'diplome',
      'diplômes',
      'nomme',
      'nommée',
      'mail merge',
    ],
  },
  {
    id: 'variables',
    name: 'Variables Contractuelles & Champs Dynamiques',
    emoji: '🏷️',
    category: 'Automatisation & Formulaires',
    shortRole: 'Détection et remplissage centralisé des champs variables d’un contrat ([Nom_Client], [Montant], [Date]).',
    detailedRole:
      'Le gestionnaire de Variables Contractuelles repère automatiquement toutes les zones variables d’un document (entre crochets ou accolades) et offre un formulaire unique pour les mettre à jour partout dans le document simultanément, sans risque d’oubli.',
    keyFeatures: [
      'Extraction automatique des variables d’identité, d’entreprise, de dates et de montants financiers',
      'Remplacement simultané de toutes les occurrences d’une variable sur l’ensemble des pages',
      'Catégorisation claire (Identité, Entreprise, Date, Financier, Autre)',
      'Personnalisation du ton et du style rédactionnel lors de la fusion',
    ],
    howItWorks: [
      'Insérez des balises comme [NOM_CLIENT] ou [MONTANT_FCFA] dans votre document, ou ouvrez un modèle.',
      'Ouvrez le panneau Variables Contractuelles : Simplify liste tous les champs détectés.',
      'Saisissez les nouvelles valeurs dans les champs dédiés.',
      'Cliquez sur Appliquer pour mettre à jour instantanément tout le contrat.',
    ],
    useCases: [
      'Adaptation rapide d’un contrat-type pour un nouveau client sans relire 20 pages',
      'Mise à jour des montants, dates d’échéance et coordonnées dans un bail ou un devis',
      'Standardisation des modèles juridiques d’un cabinet ou d’une direction',
    ],
    keywords: [
      'variable',
      'variables',
      'champ dynamique',
      'champs',
      'balise',
      'crochet',
      'remplissage',
      'automatisation contrat',
    ],
  },
  {
    id: 'signature',
    name: 'Signature Électronique & Cachets Certifiés',
    emoji: '✒️',
    category: 'Creation & Edition',
    shortRole: 'Création et apposition de signatures manuscrites transparentes et de tampons officiels sur vos documents.',
    detailedRole:
      'Le module Signature & Cachets permet de dessiner votre signature au doigt, au stylet ou à la souris, d’importer une signature papier avec détourage automatique du fond blanc, ou de concevoir un cachet d’entreprise sur mesure (circulaire, rectangulaire, daté) à positionner librement sur n’importe quelle page.',
    keyFeatures: [
      'Pavé de signature manuscrite fluide (encre bleue, noire ou rouge) avec fond 100 % transparent',
      'Import photo de signature ou tampon papier avec suppression automatique de l’arrière-plan',
      'Générateur de cachets professionnels personnalisables (nom de société, RCCM/IFU, devise, date, mention « Signé & Approuvé »)',
      'Positionnement, redimensionnement et rotation précis directement sur la page avec sauvegarde pour réutilisation',
    ],
    howItWorks: [
      'Ouvrez l’outil Signature & Cachets.',
      'Dessinez votre signature, générez un cachet officiel ou importez une image de tampon.',
      'Cliquez sur Ajouter au document : la signature ou le cachet apparaît sur votre page.',
      'Déplacez-le à l’endroit exact souhaité, ajustez sa taille et exportez votre PDF signé.',
    ],
    useCases: [
      'Signature immédiate d’un contrat, bon de commande ou décharge depuis mobile ou PC',
      'Apposition du cachet officiel de l’entreprise et du nom du signataire sur une facture ou attestation',
      'Validation administrative de courriers et procès-verbaux sans impression papier',
    ],
    keywords: [
      'signature',
      'signer',
      'cachet',
      'tampon',
      'sceau',
      'manuscrite',
      'electronique',
      'électronique',
      'approuver',
    ],
  },
  {
    id: 'flybook',
    name: 'Flybook 3D (Livre Interactif Feuilletable)',
    emoji: '📖',
    category: 'Creation & Edition',
    shortRole: 'Conversion de vos documents et PDF en magazines numériques 3D feuilletables avec partage par lien.',
    detailedRole:
      'Flybook transforme n’importe quel document Simplify ou catalogue PDF en un livre numérique interactif doté d’un effet réaliste de tourne-page 3D, d’un bruitage de feuilletage, d’un sommaire cliquable, d’un zoom haute définition et d’un lien de partage public avec réactions des lecteurs.',
    keyFeatures: [
      'Effet de feuilletage 3D réaliste page par page sur ordinateur, tablette et smartphone',
      'Génération d’un lien public sécurisé et d’un QR Code pour diffuser le livre sans téléchargement lourd',
      'Interactions lecteurs intégrées (mentions J’aime, compteur de lectures, mode plein écran)',
      'Conservation des liens cliquables internes et externes du document',
    ],
    howItWorks: [
      'Ouvrez l’outil Flybook et sélectionnez le document ou PDF à convertir.',
      'Prévisualisez votre livre interactif en tournant les pages en 3D.',
      'Cliquez sur Partager pour générer un lien public unique ou un QR Code.',
      'Envoyez le lien à vos clients, lecteurs ou partenaires.',
    ],
    useCases: [
      'Diffusion de catalogues produits, brochures commerciales et magazines d’entreprise',
      'Présentation élégante de rapports annuels, portfolios et livrets d’accueil',
      'Consultation mobile fluide de longs documents sans obliger le lecteur à télécharger un gros PDF',
    ],
    keywords: [
      'flybook',
      'flipbook',
      'livre',
      'livre 3d',
      'feuilleter',
      'feuilletable',
      'magazine',
      'catalogue',
      'brochure',
    ],
  },
  {
    id: 'forms',
    name: 'Formulaires, Inscriptions & Enquêtes en Ligne',
    emoji: '📝',
    category: 'Automatisation & Formulaires',
    shortRole: 'Création de formulaires publics personnalisés, collecte de réponses en temps réel et export Excel/PDF.',
    detailedRole:
      'Le module Formulaires & Inscriptions permet de concevoir des formulaires web professionnels (inscriptions à un événement, enquêtes clients, candidatures, collectes de données terrain), de les diffuser via un lien public ou QR Code et d’analyser toutes les soumissions dans un tableau de bord dédié.',
    keyFeatures: [
      'Constructeur visuel de champs : texte, e-mail, téléphone, choix multiples, cases à cocher, dates, téléversement de fichiers',
      'Lien public partageable instantanément (accessible même aux répondants sans compte Simplify)',
      'Tableau de bord de suivi des réponses en temps réel avec statistiques et filtrage',
      'Export des réponses vers Excel/CSV ou génération automatique de fiches PDF à partir des soumissions',
    ],
    howItWorks: [
      'Ouvrez Formulaires & Inscriptions et cliquez sur Nouveau Formulaire.',
      'Ajoutez votre titre, votre description et configurez les questions souhaitées.',
      'Publiez le formulaire et copiez le lien public pour le partager par WhatsApp, e-mail ou réseaux sociaux.',
      'Consultez et exportez les réponses reçues depuis votre espace de gestion.',
    ],
    useCases: [
      'Formulaires d’inscription à des séminaires, formations ou événements',
      'Enquêtes de satisfaction client et questionnaires d’études de marché',
      'Collecte structurée de dossiers administratifs ou de fiches de renseignement',
    ],
    keywords: [
      'formulaire',
      'formulaires',
      'inscription',
      'inscriptions',
      'sondage',
      'enquete',
      'enquête',
      'questionnaire',
      'collecte',
    ],
  },
  {
    id: 'marketplace',
    name: 'Emplois, Appels d’Offres & Opportunités (Marketplace)',
    emoji: '💼',
    category: 'Ecosystème & Sécurité',
    shortRole: 'Espace public et professionnel de publication et de candidature aux offres d’emploi, stages et marchés.',
    detailedRole:
      'Le portail Emplois & Opportunités connecte les entreprises, recruteurs et institutions avec les talents et prestataires. Il permet de publier des offres d’emploi, de stage, de prestation ou d’appels d’offres, de recevoir les candidatures (CV, lettres de motivation) et de gérer le pipeline de recrutement.',
    keyFeatures: [
      'Catalogue public d’offres d’emploi, stages, missions freelances et appels d’offres consultable dès la page d’accueil',
      'Publication d’annonces détaillées (poste, lieu, salaire, date limite, pièces requises, questions de présélection)',
      'Dépôt de candidature simplifié avec pièces jointes et suivi pour le recruteur',
      'Filtrage par secteur, type de contrat, localisation et recherche par mots-clés',
    ],
    howItWorks: [
      'En tant que candidat : cliquez sur « Emplois & Opportunités », filtrez les annonces et postulez avec votre dossier.',
      'En tant que recruteur : ouvrez l’outil Emplois dans votre espace, créez une offre et publiez-la.',
      'Consultez les candidatures reçues, téléchargez les CV et sélectionnez les meilleurs profils.',
    ],
    useCases: [
      'Publication d’offres d’emploi et gestion des candidatures pour PME, ONG et cabinets RH',
      'Recherche d’opportunités professionnelles, stages et appels d’offres',
      'Collecte centralisée des dossiers de candidature sans disperser les e-mails',
    ],
    keywords: [
      'emploi',
      'emplois',
      'opportunite',
      'opportunités',
      'marketplace',
      'recrutement',
      'candidature',
      'travail',
      'stage',
      'appel d offre',
      'carriere',
    ],
  },
  {
    id: 'importer',
    name: 'Importateur Intelligent & Reconstruction PDF / Word / Images',
    emoji: '📂',
    category: 'Import, Analyse & Tableurs',
    shortRole: 'Importation haute fidélité de fichiers PDF, Word (.docx), images et dossiers avec édition directe.',
    detailedRole:
      'L’Importateur Intelligent analyse la structure interne de vos fichiers PDF (natifs, scannés ou hybrides), documents Word et images pour les convertir en documents Simplify entièrement modifiables. Il sépare le fond graphique, les images et les blocs de texte afin que vous puissiez corriger un PDF comme s’il avait été créé dans Simplify.',
    keyFeatures: [
      'Moteur d’analyse PDF multi-catégories (PDF natif vectoriel, PDF scanné, mise en page multi-colonnes, formulaires)',
      'Import multiple et fusion de plusieurs fichiers PDF au sein d’un même document',
      'Compression automatique en arrière-plan pour garantir la fluidité même sur les gros fichiers',
      'Classeur Administratif pour assembler plusieurs pièces justificatives en un dossier unique paginé',
    ],
    howItWorks: [
      'Ouvrez l’outil Importateur ou cliquez sur Importer un PDF dans la liste de vos documents.',
      'Glissez-déposez un ou plusieurs fichiers (PDF, DOCX, PNG, JPG).',
      'Choisissez le mode Visuel haute fidélité (préserve le design exact) ou le mode Texte éditable.',
      'Cliquez sur n’importe quel texte ou image du PDF importé pour le modifier directement.',
    ],
    useCases: [
      'Modification d’une date, d’un montant ou d’un paragraphe dans un PDF dont on n’a plus le fichier Word source',
      'Fusion de plusieurs pièces administratives (CNI, diplôme, attestation) en un seul dossier PDF propre',
      'Numérisation et transformation d’une photo de document papier en document numérique',
    ],
    keywords: [
      'import',
      'importer',
      'importateur',
      'pdf',
      'modifier pdf',
      'retouche pdf',
      'word',
      'docx',
      'fusionner pdf',
      'classeur administratif',
    ],
  },
  {
    id: 'handwriting',
    name: 'OCR & Reconnaissance d’Écriture Manuscrite / Tableaux',
    emoji: '🔍',
    category: 'Import, Analyse & Tableurs',
    shortRole: 'Extraction du texte imprimé, des notes manuscrites et des tableaux à partir de photos ou scans.',
    detailedRole:
      'Ce module regroupe la reconnaissance optique de caractères (OCR), le déchiffrage d’écriture manuscrite sur papier (cahiers, notes de réunion, formulaires remplis à la main) et l’extracteur de tableaux structurés pour convertir toute image ou page scannée en texte et données exploitables.',
    keyFeatures: [
      'OCR haute précision sur documents scannés, photos prises au smartphone et captures d’écran',
      'Reconnaissance spécialisée de l’écriture cursive et manuscrite',
      'Extracteur de tableaux : transforme la photo d’un tableau imprimé en lignes et colonnes éditables',
      'Insertion directe du texte extrait dans le document actif ou création d’un nouveau document',
    ],
    howItWorks: [
      'Ouvrez l’outil Écriture Manuscrite / OCR ou Extracteur de Tableaux.',
      'Prenez une photo avec votre appareil ou importez l’image du document.',
      'Lancez l’extraction : le texte ou le tableau reconnu s’affiche à l’écran.',
      'Vérifiez, corrigez si besoin et insérez le résultat en un clic dans votre éditeur.',
    ],
    useCases: [
      'Numérisation de notes manuscrites prises en réunion ou en cours',
      'Récupération du texte d’un vieux contrat papier ou d’un arrêté scanné',
      'Extraction de grilles tarifaires ou relevés bancaires photographiés vers un tableau modifiable',
    ],
    keywords: [
      'ocr',
      'manuscrit',
      'manuscrite',
      'ecriture',
      'écriture',
      'scan',
      'photo en texte',
      'extraction tableau',
      'reconnaissance',
    ],
  },
  {
    id: 'assistant',
    name: 'Assistant de Rédaction, Résumé & Optimisation',
    emoji: '✨',
    category: 'Creation & Edition',
    shortRole: 'Aide à la rédaction, correction orthographique, reformulation, synthèse automatique et optimisation SEO.',
    detailedRole:
      'L’espace Assistant & Résumé accompagne la rédaction quotidienne au sein de l’éditeur. Il permet de générer un brouillon structuré, de corriger la grammaire et l’orthographe tout en conservant la mise en forme HTML, de résumer un document volumineux en points clés et d’optimiser la lisibilité ou le référencement (SEO).',
    keyFeatures: [
      'Rédaction assistée contextuelle organisée par projets de discussion',
      'Correcteur orthographique et grammatical respectant la mise en page du document',
      'Générateur de résumés exécutifs (synthèse rapide, points clés, plan d’action) à partir d’un texte ou PDF',
      'Optimiseur de style et analyseur SEO (score sur 100, mots-clés, méta-titres) ainsi que nettoyage d’espace de stockage',
    ],
    howItWorks: [
      'Ouvrez un document dans l’éditeur puis accédez à l’outil Assistant, Résumé ou Optimiseur.',
      'Demandez une rédaction, une reformulation professionnelle ou lancez la synthèse du document actif.',
      'Prévisualisez le résultat proposé.',
      'Insérez le texte au curseur, remplacez la sélection ou créez un nouveau document à partir du résultat.',
    ],
    useCases: [
      'Synthèse rapide d’un rapport de 40 pages en une fiche de lecture d’une page',
      'Reformulation juridique ou commerciale d’un courrier important',
      'Correction finale d’un document avant signature et envoi officiel',
    ],
    keywords: [
      'assistant',
      'redaction',
      'rédaction',
      'resume',
      'résumé',
      'synthese',
      'synthèse',
      'correction',
      'orthographe',
      'reformuler',
      'seo',
      'optimiseur',
    ],
  },
  {
    id: 'excel',
    name: 'Assistant Excel & Tableurs Intelligents',
    emoji: '📊',
    category: 'Import, Analyse & Tableurs',
    shortRole: 'Création, nettoyage, analyse de fichiers Excel/CSV, génération de formules et tableaux de bord.',
    detailedRole:
      'L’Assistant Excel permet d’importer, visualiser, modifier et analyser des feuilles de calcul (.xlsx, .xls, .csv) directement dans Simplify. Il aide à construire des formules complexes, nettoyer des colonnes, croiser des données, générer des tableaux synthétiques et exporter des classeurs Excel propres.',
    keyFeatures: [
      'Grille tableur interactive multi-feuilles avec édition directe des cellules',
      'Générateur et explicateur de formules Excel (RECHERCHEV/XLOOKUP, SOMME.SI, tableaux croisés, conditions)',
      'Nettoyage automatique des doublons, formatage des colonnes et calculs statistiques instantanés',
      'Export en fichier .xlsx standard ou insertion du tableau formaté dans un document Simplify',
    ],
    howItWorks: [
      'Ouvrez l’outil Assistant Excel depuis le catalogue des outils.',
      'Importez votre fichier Excel/CSV ou démarrez une feuille vierge.',
      'Utilisez les outils d’analyse ou demandez une formule / transformation sur vos colonnes.',
      'Téléchargez le classeur Excel finalisé ou intégrez le tableau dans votre rapport.',
    ],
    useCases: [
      'Préparation et nettoyage de fichiers clients ou listes de paie avant publipostage',
      'Création de budgets prévisionnels, tableaux d’amortissement et suivis de facturation',
      'Analyse rapide de données issues d’un formulaire ou d’une exportation comptable',
    ],
    keywords: [
      'excel',
      'tableur',
      'tableurs',
      'xlsx',
      'csv',
      'formule',
      'feuille de calcul',
      'tableau',
      'donnees',
      'données',
    ],
  },
  {
    id: 'layers_visuals',
    name: 'Gestionnaire de Calques, Visuels & Couvertures',
    emoji: '🎨',
    category: 'Creation & Edition',
    shortRole: 'Contrôle précis de l’ordre des calques, pages de garde, arrière-plans et éléments multimédias.',
    detailedRole:
      'Les panneaux Calques et Visuels offrent un contrôle digne des logiciels de PAO sur chaque page de votre document : ordonnancement avant/arrière-plan, verrouillage, masquage, création de pages de couverture professionnelles avec sous-titre et logo d’entreprise, et habillage graphique.',
    keyFeatures: [
      'Arborescence complète des calques par page (textes, images, formes, tableaux, signatures)',
      'Verrouillage, duplication, alignement et gestion de l’opacité ou des bordures de chaque élément',
      'Générateur et éditeur de pages de garde (couverture, titre, entreprise, date)',
      'Personnalisation de la couleur ou de l’image d’arrière-plan de chaque page',
    ],
    howItWorks: [
      'En mode Éditeur, ouvrez le panneau Calques ou Visuels.',
      'Sélectionnez un élément pour modifier son ordre d’empilement (premier plan / arrière-plan) ou le verrouiller.',
      'Activez une page de couverture pour habiller la première page de votre rapport.',
    ],
    useCases: [
      'Mise en page complexe de rapports illustrés, magazines et certificats',
      'Protection d’un fond de page ou d’un filigrane pendant la saisie du texte',
      'Création d’une couverture professionnelle pour un mémoire ou une offre technique',
    ],
    keywords: [
      'calque',
      'calques',
      'couverture',
      'page de garde',
      'arriere-plan',
      'arrière-plan',
      'design',
      'pao',
      'alignement',
    ],
  },
  {
    id: 'cloud_security',
    name: 'Cloud, Mode Hors-Ligne (PWA) & Sécurité Avancée',
    emoji: '🛡️',
    category: 'Ecosystème & Sécurité',
    shortRole: 'Synchronisation multi-appareils, fonctionnement hors-ligne, historique des versions et chiffrement.',
    detailedRole:
      'Simplify sauvegarde automatiquement vos documents dans le cloud tout en conservant un cache local chiffré pour vous permettre de travailler même sans connexion Internet (application installable PWA sur mobile et PC). L’historique des versions permet de restaurer un document à tout moment.',
    keyFeatures: [
      'Synchronisation temps réel entre smartphone (Android / iPhone), tablette et ordinateur',
      'Mode Hors-Ligne (PWA) : continuez à éditer sans Internet, la synchronisation reprend dès le retour du réseau',
      'Historique des versions horodaté pour comparer et restaurer un état antérieur du document',
      'Sécurité renforcée : contrôle d’accès strict par propriétaire, double authentification 2FA et isolation des données',
    ],
    howItWorks: [
      'Connectez-vous à votre compte Simplify pour activer la synchronisation Cloud automatique.',
      'Installez l’application sur votre écran d’accueil ou bureau via le bouton d’installation PWA.',
      'En cas d’erreur de manipulation, ouvrez l’Historique des versions pour restaurer une sauvegarde précédente.',
    ],
    useCases: [
      'Rédaction commencée au bureau sur ordinateur et signée en déplacement sur téléphone',
      'Travail continu dans les zones à connexion Internet instable',
      'Archivage sécurisé et traçabilité des documents sensibles d’entreprise',
    ],
    keywords: [
      'cloud',
      'securite',
      'sécurité',
      'hors-ligne',
      'offline',
      'pwa',
      'installer',
      'synchronisation',
      'historique',
      'sauvegarde',
      'confidentialite',
      '2fa',
    ],
  },
];

export const SIMPLIFY_GENERAL_KNOWLEDGE = {
  company: {
    name: 'Simplify Technologies Benin',
    appName: 'Simplify',
    location: 'Cotonou, Bénin',
    email: 'support@simplify-app.com',
    whatsapp: '+229 01 91 90 35 66',
    whatsappUrl: 'https://wa.me/2290191903566',
    mission:
      'Offrir une suite tout-en-un de création documentaire, d’édition PDF, de signature électronique, de traduction, d’apprentissage et d’automatisation accessible sur mobile, tablette et ordinateur.',
  },
  plans: [
    {
      name: 'Gratuit (Découverte)',
      summary: 'Idéal pour découvrir Simplify : création et édition de documents, modèles de base, signature et export PDF.',
    },
    {
      name: 'Essentiel',
      summary: 'Pour les particuliers et étudiants : quotas étendus, import PDF avancé, traduction, Simplify Learn et synchronisation Cloud.',
    },
    {
      name: 'Pro',
      summary: 'Pour les professionnels indépendants : Studio Documentaire, Publipostage en lot, Simplify Live, Assistant Excel et crédits mensuels étendus.',
    },
    {
      name: 'Business & Éducation',
      summary: 'Pour les entreprises, cabinets, écoles et universités : Simplify Évaluation (examens surveillés), volumes élevés, collaboration et support prioritaire.',
    },
  ],
};

function normalizeText(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s_-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function findMatchingTool(query: string): SimplifyToolKnowledge | null {
  const norm = normalizeText(query);
  if (!norm) return null;

  // Direct ID or exact name match first
  for (const tool of SIMPLIFY_TOOLS_KNOWLEDGE) {
    if (norm === normalizeText(tool.id) || norm === normalizeText(tool.name)) {
      return tool;
    }
  }

  let bestTool: SimplifyToolKnowledge | null = null;
  let bestScore = 0;

  for (const tool of SIMPLIFY_TOOLS_KNOWLEDGE) {
    let score = 0;
    const normName = normalizeText(tool.name);
    if (norm.includes(normName)) {
      score += 12;
    }

    for (const kw of tool.keywords) {
      const normKw = normalizeText(kw);
      if (!normKw) continue;
      if (norm === normKw) {
        score += 15;
      } else if (normKw.includes(' ') && norm.includes(normKw)) {
        score += 9;
      } else {
        const words = norm.split(' ');
        if (words.includes(normKw)) {
          score += 6;
        } else if (normKw.length >= 4 && norm.includes(normKw)) {
          score += 4;
        }
      }
    }

    if (score > bestScore) {
      bestScore = score;
      bestTool = tool;
    }
  }

  return bestScore >= 4 ? bestTool : null;
}

export function formatToolFullPresentation(tool: SimplifyToolKnowledge): string {
  const featuresList = tool.keyFeatures.map((f) => `- ${f}`).join('\n');
  const stepsList = tool.howItWorks.map((s, i) => `${i + 1}. ${s}`).join('\n');
  const useCasesList = tool.useCases.map((u) => `- ${u}`).join('\n');

  return [
    `### ${tool.emoji} ${tool.name}`,
    `**Catégorie :** ${tool.category}`,
    '',
    `**🎯 Rôle principal :**`,
    `${tool.detailedRole}`,
    '',
    `**⚙️ Fonctionnalités clés :**`,
    featuresList,
    '',
    `**🚀 Comment l'utiliser étape par étape :**`,
    stepsList,
    '',
    `**💡 Cas d'usage courants :**`,
    useCasesList,
    '',
    `---`,
    `*Souhaitez-vous explorer un autre outil de Simplify ou approfondir un point précis sur **${tool.name}** ?*`,
  ].join('\n');
}

export function formatSimplifyFeaturesExplanation(): string {
  return [
    `### ✨ Les Fonctionnalités de la Plateforme Simplify`,
    '',
    `**Simplify** est un écosystème tout-en-un de création, d’édition, d’automatisation et de gouvernance documentaire conçu pour les professionnels, entreprises, administrations, enseignants et étudiants. Plutôt que de disperser votre travail entre plusieurs logiciels, Simplify réunit **six grands piliers fonctionnels** au sein d’une même interface :`,
    '',
    `#### 1. Rédaction, Édition Hybride & Conception Visuelle`,
    `Vous pouvez rédiger vos documents en **Mode Texte paginé A4** (contrats, courriers, rapports) ou basculer en **Mode Visuel / Graphique par calques** pour positionner vos textes, images, tableaux, formes et pages de couverture au pixel près. Pour les dossiers volumineux, le **Studio Documentaire** orchestre la production complète de mémoires, études de faisabilité et business plans de **10 à 150 pages** avec sommaire automatique. Vous pouvez également convertir vos documents en **livres numériques 3D feuilletables (Flybook)** partageables par simple lien.`,
    '',
    `#### 2. Retouche Directe de PDF, OCR & Tableurs Intelligents`,
    `L’importateur haute fidélité de Simplify décompose vos fichiers **PDF natifs ou scannés, fichiers Word (.docx) et images** pour vous permettre de modifier directement un texte, un montant ou une image dans un PDF existant sans perdre sa mise en page d’origine. La reconnaissance optique (**OCR et écriture manuscrite**) extrait instantanément le texte et les tableaux depuis une simple photo. De plus, l’**Assistant Excel** intégré permet de nettoyer, analyser, formuler et éditer vos feuilles de calcul (\`.xlsx\`, \`.csv\`).`,
    '',
    `#### 3. Signature Électronique, Cachets & Automatisation en Lot`,
    `Apposez votre **signature manuscrite transparente** (dessinée à l’écran ou importée) et concevez vos **cachets officiels d’entreprise** directement sur vos pages avant export PDF. Pour les besoins répétitifs, la gestion des **Variables Contractuelles** met à jour tous les champs d’un contrat en une seule saisie, tandis que le **Publipostage** génère automatiquement des centaines de certificats, diplômes ou courriers nominatifs à partir d’une liste Excel (avec accord grammatical automatique *le nommé / la nommée*).`,
    '',
    `#### 4. Traduction Documentaire & Interprétation Vocale Temps Réel`,
    `Grâce à **Simplify Translate**, vos documents complets sont traduits dans des dizaines de langues internationales en conservant fidèlement la mise en page, les tableaux et les styles. Pour vos échanges oraux, **Simplify Live** agit comme un interprète vocal bidirectionnel en direct (en face-à-face ou en salle de réunion à distance via lien invité / QR Code) avec transcription bilingue et voix-off instantanée.`,
    '',
    `#### 5. Éducation, Quiz Interactifs & Examens Surveillés`,
    `Le volet académique et RH comprend **Simplify Learn**, qui transforme n’importe quel cours ou PDF en quiz d’entraînement interactif avec explications pédagogiques, ainsi que **Simplify Évaluation**, une plateforme complète d’examens chronométrés et de tests de recrutement dotée d’une surveillance **anti-triche** (détection de sortie d’écran, barème et notation automatisée).`,
    '',
    `#### 6. Formulaires en Ligne, Portail Emplois & Synchronisation Cloud / Hors-Ligne`,
    `Concevez des **formulaires d’inscription et enquêtes publiques** avec collecte des réponses en temps réel, publiez ou postulez à des offres sur le portail **Emplois & Opportunités**, et profitez d’une **synchronisation Cloud chiffrée** doublée d’un **mode hors-ligne (PWA)** qui vous permet de continuer à travailler sur mobile, tablette ou ordinateur même sans connexion Internet.`,
    '',
    `---`,
    `💡 *Si vous souhaitez plutôt voir la liste de tous les outils individuels de l'application, demandez-moi : **« Quels sont les outils de Simplify ? »** ou cliquez sur un outil précis pour que je vous détaille son rôle.*`,
  ].join('\n');
}

export function formatAllToolsCatalog(): string {
  const categories = Array.from(new Set(SIMPLIFY_TOOLS_KNOWLEDGE.map((t) => t.category)));
  const sections: string[] = [
    `### 🧰 Catalogue complet des ${SIMPLIFY_TOOLS_KNOWLEDGE.length} outils de Simplify`,
    `Voici l'ensemble des modules et outils disponibles dans l'application, classés par domaine :`,
    '',
  ];

  for (const cat of categories) {
    sections.push(`**📌 ${cat}**`);
    const toolsInCat = SIMPLIFY_TOOLS_KNOWLEDGE.filter((t) => t.category === cat);
    for (const t of toolsInCat) {
      sections.push(`- ${t.emoji} **${t.name}** : ${t.shortRole}`);
    }
    sections.push('');
  }

  sections.push(
    `👉 **Sélectionnez un outil ci-dessous** ou tapez son nom pour découvrir en détail son rôle, ses fonctionnalités et son guide d'utilisation étape par étape.`
  );

  return sections.join('\n');
}

export interface LocalAssistantReply {
  text: string;
  updatedMemory: ChatbotConversationMemory;
  matchedTool: SimplifyToolKnowledge | null;
  showToolDirectory: boolean;
}

export function generateLocalSimplifyReply(
  rawUserMessage: string,
  memory: ChatbotConversationMemory
): LocalAssistantReply {
  const norm = normalizeText(rawUserMessage);
  const nextMemory: ChatbotConversationMemory = {
    ...memory,
    turnCount: (memory.turnCount || 0) + 1,
    visitedToolIds: Array.isArray(memory.visitedToolIds) ? [...memory.visitedToolIds] : [],
  };

  // 1A. Distinguish when user asks for an explanation of Simplify's FUNCTIONALITIES ("quelles sont les fonctionnalités")
  // -> Respond with a rich, detailed narrative text without auto-opening the tools list drawer!
  const asksFeaturesExplanation =
    (norm.includes('fonctionnalite') ||
      norm.includes('que peut faire simplify') ||
      norm.includes('comment fonctionne simplify') ||
      norm.includes('explique moi simplify') ||
      norm.includes('a quoi sert simplify') ||
      norm.includes('capacites de simplify')) &&
    !norm.includes('liste des outils') &&
    !norm.includes('quels sont les outils') &&
    !norm.includes('tous les outils');

  // 1B. Check if user explicitly asks for the LIST of TOOLS ("quels sont les outils de Simplify")
  const asksAllToolsList =
    norm.includes('quels sont les outils') ||
    norm.includes('quels sont tous les outils') ||
    norm.includes('liste des outils') ||
    norm.includes('tous les outils') ||
    norm.includes('catalogue des outils') ||
    norm.includes('afficher les outils') ||
    norm.includes('montre les outils') ||
    norm.includes('presenter les outils') ||
    norm === 'outils' ||
    norm === 'catalogue';

  if (asksAllToolsList) {
    nextMemory.lastIntent = 'list_tools';
    return {
      text: formatAllToolsCatalog(),
      updatedMemory: nextMemory,
      matchedTool: null,
      showToolDirectory: true,
    };
  }

  // 2. Check if user mentions or selects a specific tool
  const matchedTool = findMatchingTool(rawUserMessage);

  // If the user asked generally about functionalities (and didn't ask about one specific tool), return the detailed narrative text
  if (asksFeaturesExplanation && !matchedTool) {
    nextMemory.lastIntent = 'about';
    return {
      text: formatSimplifyFeaturesExplanation(),
      updatedMemory: nextMemory,
      matchedTool: null,
      showToolDirectory: false,
    };
  }

  // Follow-up intent detection using contextual memory ("et comment ça marche ?", "quels sont ses cas d'usage ?", "quel est son rôle ?")
  const activeContextTool =
    matchedTool ||
    (nextMemory.lastSelectedToolId
      ? SIMPLIFY_TOOLS_KNOWLEDGE.find((t) => t.id === nextMemory.lastSelectedToolId) || null
      : null);

  const isFollowUpSteps =
    !matchedTool &&
    activeContextTool &&
    (norm.includes('comment ca marche') ||
      norm.includes('comment l utiliser') ||
      norm.includes('etape') ||
      norm.includes('tutoriel') ||
      norm.includes('guide'));

  const isFollowUpUseCases =
    !matchedTool &&
    activeContextTool &&
    (norm.includes('cas d usage') ||
      norm.includes('exemple') ||
      norm.includes('pour qui') ||
      norm.includes('dans quel cas') ||
      norm.includes('utilite'));

  const isFollowUpRole =
    !matchedTool &&
    activeContextTool &&
    (norm.includes('quel est son role') ||
      norm.includes('a quoi il sert') ||
      norm.includes('a quoi ca sert') ||
      norm.includes('plus de details') ||
      norm.includes('explique encore'));

  if (isFollowUpSteps && activeContextTool) {
    nextMemory.lastIntent = 'tool_steps';
    const stepsList = activeContextTool.howItWorks.map((s, i) => `${i + 1}. ${s}`).join('\n');
    return {
      text: [
        `### 🚀 Guide étape par étape : ${activeContextTool.emoji} ${activeContextTool.name}`,
        stepsList,
        '',
        `**💡 Astuce :** ${activeContextTool.shortRole}`,
      ].join('\n'),
      updatedMemory: nextMemory,
      matchedTool: activeContextTool,
      showToolDirectory: false,
    };
  }

  if (isFollowUpUseCases && activeContextTool) {
    nextMemory.lastIntent = 'tool_usecases';
    const useCasesList = activeContextTool.useCases.map((u) => `- ${u}`).join('\n');
    return {
      text: [
        `### 💡 Cas d'usage de ${activeContextTool.emoji} ${activeContextTool.name}`,
        `**Rôle :** ${activeContextTool.shortRole}`,
        '',
        useCasesList,
      ].join('\n'),
      updatedMemory: nextMemory,
      matchedTool: activeContextTool,
      showToolDirectory: false,
    };
  }

  if ((matchedTool || isFollowUpRole) && activeContextTool) {
    nextMemory.lastSelectedToolId = activeContextTool.id;
    nextMemory.lastIntent = 'tool_detail';
    if (!nextMemory.visitedToolIds.includes(activeContextTool.id)) {
      nextMemory.visitedToolIds.push(activeContextTool.id);
    }
    return {
      text: formatToolFullPresentation(activeContextTool),
      updatedMemory: nextMemory,
      matchedTool: activeContextTool,
      showToolDirectory: false,
    };
  }

  // 3. Check contact / support request
  if (
    norm.includes('contact') ||
    norm.includes('support') ||
    norm.includes('whatsapp') ||
    norm.includes('telephone') ||
    norm.includes('numero') ||
    norm.includes('email') ||
    norm.includes('proprietaire') ||
    norm.includes('service client') ||
    norm.includes('aide humaine')
  ) {
    nextMemory.lastIntent = 'contact';
    const { company } = SIMPLIFY_GENERAL_KNOWLEDGE;
    return {
      text: [
        `### 📞 Contacter l'équipe ${company.name}`,
        `Notre équipe basée à **${company.location}** est à votre écoute :`,
        '',
        `- 💬 **WhatsApp Direct :** [${company.whatsapp}](${company.whatsappUrl})`,
        `- ✉️ **E-mail officiel :** [${company.email}](mailto:${company.email})`,
        `- ⏱️ **Délai de réponse :** Réponse rapide sous 24h ouvrées.`,
        '',
        `*Vous pouvez également consulter la liste complète des outils Simplify ci-dessous.*`,
      ].join('\n'),
      updatedMemory: nextMemory,
      matchedTool: null,
      showToolDirectory: false,
    };
  }

  // 4. Check pricing / subscriptions / Moneroo
  if (
    norm.includes('prix') ||
    norm.includes('tarif') ||
    norm.includes('abonnement') ||
    norm.includes('forfait') ||
    norm.includes('gratuit') ||
    norm.includes('payer') ||
    norm.includes('paiement') ||
    norm.includes('moneroo') ||
    norm.includes('credit')
  ) {
    nextMemory.lastIntent = 'pricing';
    const plansList = SIMPLIFY_GENERAL_KNOWLEDGE.plans
      .map((p) => `- **${p.name}** : ${p.summary}`)
      .join('\n');
    return {
      text: [
        `### 💳 Forfaits & Tarification Simplify`,
        `Simplify propose une formule adaptée à chaque profil, avec paiement sécurisé (Mobile Money & Cartes via Moneroo) :`,
        '',
        plansList,
        '',
        `Vous pouvez aussi recharger des **packs de crédits** à la demande depuis votre espace utilisateur sans changer d'abonnement.`,
      ].join('\n'),
      updatedMemory: nextMemory,
      matchedTool: null,
      showToolDirectory: false,
    };
  }

  // 5. Check about Simplify / what is Simplify / greetings
  if (
    norm.includes('bonjour') ||
    norm.includes('salut') ||
    norm.includes('bonsoir') ||
    norm.includes('c est quoi simplify') ||
    norm.includes('qu est ce que simplify') ||
    norm.includes('qui etes vous') ||
    norm.includes('presentation')
  ) {
    nextMemory.lastIntent = 'about';
    const { company } = SIMPLIFY_GENERAL_KNOWLEDGE;
    const historyNote =
      nextMemory.visitedToolIds.length > 0
        ? `\n\n🧠 *Mémoire de session : Nous avons déjà exploré **${nextMemory.visitedToolIds.length} outil(s)** ensemble (${nextMemory.visitedToolIds
            .map((id) => SIMPLIFY_TOOLS_KNOWLEDGE.find((t) => t.id === id)?.name)
            .filter(Boolean)
            .join(', ')}).*`
        : '';

    return {
      text: [
        `### 👋 Bienvenue sur **${company.appName}** !`,
        `Éditée par **${company.name}** (${company.location}), **Simplify** est une plateforme complète qui réunit **${SIMPLIFY_TOOLS_KNOWLEDGE.length} outils professionnels** pour créer, éditer, signer, traduire, automatiser et partager tous vos documents.`,
        '',
        `**Que souhaitez-vous découvrir ?**`,
        `- Demandez **« Quels sont les outils de Simplify ? »** pour afficher tous les modules.`,
        `- Cliquez directement sur **un outil dans le sélecteur interactif** ci-dessous pour connaître son rôle exact et son fonctionnement.`,
        historyNote,
      ]
        .filter(Boolean)
        .join('\n'),
      updatedMemory: nextMemory,
      matchedTool: null,
      showToolDirectory: true,
    };
  }

  // 6. Default helpful response with full memory awareness & tool directory
  nextMemory.lastIntent = 'general';
  const lastTool = nextMemory.lastSelectedToolId
    ? SIMPLIFY_TOOLS_KNOWLEDGE.find((t) => t.id === nextMemory.lastSelectedToolId)
    : null;

  return {
    text: [
      `### 🧭 Guide Interactif Simplify`,
      `Je suis entraîné sur l'intégralité des **${SIMPLIFY_TOOLS_KNOWLEDGE.length} outils et fonctionnalités** de Simplify.`,
      lastTool
        ? `\n📌 *Dernier outil consulté dans votre mémoire : **${lastTool.emoji} ${lastTool.name}**.*`
        : '',
      '',
      `Voici ce que vous pouvez me demander ou sélectionner immédiatement :`,
      `- **« Quels sont les outils de Simplify ? »** pour obtenir l'inventaire complet.`,
      `- **Sélectionner un outil ci-dessous** (ex. *Studio Documentaire*, *Simplify Live*, *Signature & Cachets*, *Publipostage*, *Simplify Évaluation*, *Assistant Excel*...) pour afficher son rôle détaillé et ses fonctionnalités.`,
      `- **« Tarifs »** ou **« Contact »** pour les abonnements et l'assistance.`,
    ]
      .filter(Boolean)
      .join('\n'),
    updatedMemory: nextMemory,
    matchedTool: null,
    showToolDirectory: true,
  };
}
