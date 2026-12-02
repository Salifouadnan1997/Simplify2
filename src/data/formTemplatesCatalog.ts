export interface FormCategory {
  id: string;
  name: string;
  slug: string;
  description: string;
  icon: string;
  isActive: boolean;
  displayOrder: number;
}

export interface FormFieldConfig {
  id: string;
  label: string;
  type: 'text' | 'email' | 'tel' | 'date' | 'number' | 'select' | 'radio' | 'textarea';
  placeholder?: string;
  required: boolean;
  options?: string[];
  helpText?: string;
  excluded?: boolean;
  isCustom?: boolean;
}

export interface FormSectionConfig {
  id: string;
  title: string;
  description?: string;
  fields: FormFieldConfig[];
  isCustom?: boolean;
}

export interface FormDocumentRequirement {
  id: string;
  name: string;
  description: string;
  required: boolean;
  allowedFormats: string[]; // e.g. ['pdf', 'jpg', 'jpeg', 'png', 'doc', 'docx']
  maxSizeMb: number;
  maxFiles: number;
  excluded?: boolean;
  isCustom?: boolean;
}

export interface FormCustomizationField {
  key: string;
  label: string;
  type: 'text' | 'textarea' | 'date' | 'email' | 'tel' | 'number' | 'logo';
  placeholder?: string;
  required: boolean;
  defaultValue?: string;
}

export interface FormConfiguration {
  sections: FormSectionConfig[];
  documents: FormDocumentRequirement[];
  statuses: string[];
  defaultConfirmationMessage: string;
  bannerImage?: string;
}

export interface FormTemplate {
  id: string;
  categoryId: string;
  name: string;
  slug: string;
  description: string;
  thumbnail: string;
  bannerImage?: string;
  version: number;
  configuration: FormConfiguration;
  customizationSchema: FormCustomizationField[];
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export const INITIAL_FORM_CATEGORIES: FormCategory[] = [
  {
    id: 'cat_recrutement',
    name: 'Recrutement et emploi',
    slug: 'recrutement-et-emploi',
    description: 'Collectez des candidatures structurées avec CV, lettres de motivation et diplômes pour vos recrutements et stages.',
    icon: 'Briefcase',
    isActive: true,
    displayOrder: 1,
  },
  {
    id: 'cat_education',
    name: 'Éducation et formation',
    slug: 'education-et-formation',
    description: 'Gérez les dossiers d’inscription scolaire, universitaire, de formation professionnelle et de demande de bourse.',
    icon: 'GraduationCap',
    isActive: true,
    displayOrder: 2,
  },
  {
    id: 'cat_evenements',
    name: 'Événements',
    slug: 'evenements',
    description: 'Inscrivez facilement les participants à vos conférences, séminaires, ateliers pratiques et compétitions.',
    icon: 'Calendar',
    isActive: true,
    displayOrder: 3,
  },
  {
    id: 'cat_associations',
    name: 'Associations et organisations',
    slug: 'associations-et-organisations',
    description: 'Recueillez les demandes d’adhésion, fiches de membres et candidatures aux programmes associatifs ou ONG.',
    icon: 'Users',
    isActive: true,
    displayOrder: 4,
  },
  {
    id: 'cat_entreprises',
    name: 'Entreprises et services',
    slug: 'entreprises-et-services',
    description: 'Enregistrez vos nouveaux clients, ouvertures de dossiers administratifs, demandes de partenariat et fournisseurs.',
    icon: 'Building2',
    isActive: true,
    displayOrder: 5,
  },
];

const RECRUITMENT_STATUSES = [
  'Nouveau',
  "En cours d'examen",
  'Dossier incomplet',
  'Présélectionné',
  'Retenu',
  'Non retenu',
  'Archivé',
];

const EDUCATION_STATUSES = [
  'Nouveau',
  "En cours d'examen",
  'Dossier incomplet',
  'Admis / Retenu',
  'Liste d’attente',
  'Non retenu',
  'Archivé',
];

const EVENT_STATUSES = [
  'Nouveau',
  'Confirmé',
  'En attente',
  'Annulé',
  'Archivé',
];

const ASSOCIATION_STATUSES = [
  'Nouveau',
  "En cours d'examen",
  'Dossier incomplet',
  'Validé / Membre',
  'Refusé',
  'Archivé',
];

const BUSINESS_STATUSES = [
  'Nouveau',
  "En cours d'examen",
  'Dossier incomplet',
  'Approuvé / Actif',
  'Non retenu',
  'Archivé',
];

const nowIso = new Date().toISOString();

export const INITIAL_FORM_TEMPLATES: FormTemplate[] = [
  // ============================================================================
  // A. RECRUTEMENT ET EMPLOI (Modèles 1 à 4)
  // ============================================================================
  {
    id: 'tpl_candidature_emploi',
    categoryId: 'cat_recrutement',
    name: 'Candidature à un emploi',
    slug: 'candidature-emploi',
    description: 'Formulaire complet de recrutement permettant de recueillir l’identité, le parcours professionnel, les motivations et le dossier complet (CV, lettre, diplômes) des candidats.',
    thumbnail: 'Briefcase',
    version: 1,
    isActive: true,
    createdAt: nowIso,
    updatedAt: nowIso,
    customizationSchema: [
      { key: 'organizationName', label: "Nom de l'entreprise", type: 'text', placeholder: 'Ex: Groupe Atlantique SARL', required: true },
      { key: 'organizationLogo', label: "Logo de l'entreprise", type: 'logo', required: false },
      { key: 'jobTitle', label: 'Intitulé du poste ou de la campagne de recrutement', type: 'text', placeholder: 'Ex: Assistant(e) Administratif(ve) Bilingue', required: true },
      { key: 'availablePositions', label: 'Postes disponibles dans l’entreprise (séparés par des virgules)', type: 'text', placeholder: 'Ex: Assistant administratif, Comptable, Commercial, Responsable RH, Informaticien...', required: false },
      { key: 'description', label: 'Description du poste et missions', type: 'textarea', placeholder: 'Présentez brièvement le poste, les responsabilités et le profil recherché...', required: true },
      { key: 'location', label: 'Lieu de travail', type: 'text', placeholder: 'Ex: Cotonou / Abidjan / Télétravail hybride', required: true },
      { key: 'instructions', label: 'Instructions destinées aux candidats', type: 'textarea', placeholder: 'Ex: Veuillez joindre vos documents au format PDF lisible.', required: false },
      { key: 'closesAt', label: 'Date limite de candidature', type: 'date', required: false },
      { key: 'contactEmail', label: 'Adresse e-mail de contact RH', type: 'email', placeholder: 'recrutement@entreprise.com', required: true },
      { key: 'contactPhone', label: 'Téléphone de contact (facultatif)', type: 'tel', placeholder: '+229 ...', required: false },
      { key: 'confirmationMessage', label: 'Message de confirmation après soumission', type: 'textarea', defaultValue: 'Votre candidature a été transmise avec succès à notre service recrutement. Après étude de votre dossier, nous vous contacterons si votre profil est présélectionné.', required: false },
    ],
    configuration: {
      statuses: RECRUITMENT_STATUSES,
      defaultConfirmationMessage: 'Votre candidature a été transmise avec succès. Nous vous remercions pour l’intérêt porté à notre entreprise.',
      sections: [
        {
          id: 'sec_perso',
          title: 'Informations personnelles',
          description: 'Renseignez votre identité et votre lieu de résidence.',
          fields: [
            { id: 'nom', label: 'Nom', type: 'text', placeholder: 'Votre nom de famille', required: true },
            { id: 'prenoms', label: 'Prénom(s)', type: 'text', placeholder: 'Vos prénoms', required: true },
            { id: 'date_naissance', label: 'Date de naissance', type: 'date', required: true },
            { id: 'nationalite', label: 'Nationalité', type: 'text', placeholder: 'Ex: Béninoise, Ivoirienne, Française...', required: true },
            { id: 'adresse', label: 'Adresse complète', type: 'text', placeholder: 'Quartier, rue, lot...', required: true },
            { id: 'ville', label: 'Ville', type: 'text', placeholder: 'Votre ville de résidence', required: true },
            { id: 'pays', label: 'Pays', type: 'text', placeholder: 'Votre pays de résidence', required: true },
          ],
        },
        {
          id: 'sec_coord',
          title: 'Coordonnées',
          description: 'Moyens par lesquels notre équipe RH peut vous joindre.',
          fields: [
            { id: 'telephone', label: 'Téléphone principal', type: 'tel', placeholder: '+229 01 00 00 00 00', required: true },
            { id: 'whatsapp', label: 'Numéro WhatsApp (facultatif)', type: 'tel', placeholder: '+229 01 00 00 00 00', required: false },
            { id: 'email', label: 'Adresse e-mail', type: 'email', placeholder: 'prenom.nom@email.com', required: true },
          ],
        },
        {
          id: 'sec_pro',
          title: 'Poste souhaité & Informations professionnelles',
          description: 'Choisissez ou indiquez le poste que vous souhaitez occuper au sein de l’entreprise et détaillez votre parcours.',
          fields: [
            { id: 'poste_souhaite', label: 'Poste que vous souhaitez occuper au sein de l’entreprise', type: 'text', placeholder: 'Choisissez parmi les postes disponibles ou saisissez le poste souhaité', required: true },
            { id: 'niveau_etudes', label: "Niveau d'études", type: 'select', options: ['Baccalauréat', 'Bac +2 (BTS / DUT)', 'Bac +3 (Licence / Bachelor)', 'Bac +4 / Maîtrise', 'Bac +5 (Master / Ingénieur)', 'Doctorat', 'Autre qualification'], required: true },
            { id: 'dernier_diplome', label: 'Dernier diplôme obtenu', type: 'text', placeholder: 'Ex: Licence Professionnelle en Gestion', required: true },
            { id: 'domaine_formation', label: 'Domaine de formation', type: 'text', placeholder: 'Ex: Administration, Comptabilité, Informatique...', required: true },
            { id: 'annees_experience', label: "Années d'expérience professionnelle", type: 'select', options: ['Débutant (moins de 1 an)', '1 à 2 ans', '3 à 5 ans', '6 à 10 ans', 'Plus de 10 ans'], required: true },
            { id: 'situation_actuelle', label: 'Situation professionnelle actuelle', type: 'select', options: ['En poste', 'En recherche active', 'Freelance / Indépendant', 'En fin d’études', 'Autre'], required: true },
            { id: 'competences_principales', label: 'Compétences principales', type: 'textarea', placeholder: 'Listez vos compétences techniques, logiciels maîtrisés et langues parlées...', required: true },
          ],
        },
        {
          id: 'sec_questions',
          title: 'Questions complémentaires',
          description: 'Précisez vos motivations et vos conditions.',
          fields: [
            { id: 'motivation_entreprise', label: 'Pourquoi souhaitez-vous rejoindre notre entreprise ?', type: 'textarea', placeholder: 'Expliquez vos motivations pour ce poste...', required: true },
            { id: 'atouts_competences', label: 'Quelles sont vos principales compétences pour réussir à ce poste ?', type: 'textarea', placeholder: 'Décrivez vos points forts et réalisations clés...', required: true },
            { id: 'disponibilite', label: 'Quelle est votre disponibilité ?', type: 'select', options: ['Immédiate', 'Sous 2 semaines', 'Sous 1 mois', 'Sous 3 mois', 'À convenir'], required: true },
            { id: 'pretention_salariale', label: 'Quelle est votre prétention salariale (mensuelle nette) ?', type: 'text', placeholder: 'Ex: 250 000 FCFA / À négocier selon grille', required: false },
          ],
        },
      ],
      documents: [
        { id: 'doc_cv', name: 'Curriculum Vitae (CV)', description: 'Votre CV détaillé et à jour.', required: true, allowedFormats: ['pdf', 'doc', 'docx'], maxSizeMb: 10, maxFiles: 1 },
        { id: 'doc_lm', name: 'Lettre de motivation', description: 'Lettre de motivation adressée à l’entreprise.', required: true, allowedFormats: ['pdf', 'doc', 'docx'], maxSizeMb: 10, maxFiles: 1 },
        { id: 'doc_diplome', name: 'Copie du dernier diplôme', description: 'Scan ou photo lisible de votre diplôme ou attestation de réussite.', required: true, allowedFormats: ['pdf', 'jpg', 'jpeg', 'png'], maxSizeMb: 10, maxFiles: 2 },
        { id: 'doc_identite', name: "Pièce d'identité", description: 'Carte nationale d’identité, CIP ou passeport en cours de validité.', required: true, allowedFormats: ['pdf', 'jpg', 'jpeg', 'png'], maxSizeMb: 10, maxFiles: 1 },
        { id: 'doc_attestations', name: 'Attestations de travail (facultatif)', description: 'Certificats ou attestations d’expériences antérieures.', required: false, allowedFormats: ['pdf', 'jpg', 'jpeg', 'png'], maxSizeMb: 10, maxFiles: 3 },
        { id: 'doc_photo', name: "Photo d'identité (facultative)", description: 'Photo professionnelle récente.', required: false, allowedFormats: ['jpg', 'jpeg', 'png'], maxSizeMb: 5, maxFiles: 1 },
      ],
    },
  },

  {
    id: 'tpl_candidature_stage',
    categoryId: 'cat_recrutement',
    name: 'Candidature à un stage',
    slug: 'candidature-stage',
    description: 'Collectez les demandes de stage académique ou professionnel avec établissement, filière, période souhaitée et convention/attestation.',
    thumbnail: 'GraduationCap',
    version: 1,
    isActive: true,
    createdAt: nowIso,
    updatedAt: nowIso,
    customizationSchema: [
      { key: 'organizationName', label: "Nom de l'entreprise ou structure d'accueil", type: 'text', placeholder: 'Ex: Cabinet Conseil Nova', required: true },
      { key: 'organizationLogo', label: "Logo de l'entreprise", type: 'logo', required: false },
      { key: 'operationTitle', label: 'Titre de la campagne ou offre de stage', type: 'text', placeholder: 'Ex: Programme de Stages Académiques & Professionnels', required: true },
      { key: 'availablePositions', label: 'Postes ou départements de stage disponibles (séparés par des virgules)', type: 'text', placeholder: 'Ex: Stage Comptabilité, Stage Informatique, Stage Secrétariat, Stage Marketing...', required: false },
      { key: 'description', label: 'Départements ou domaines ouverts aux stagiaires', type: 'textarea', placeholder: 'Précisez les services accueillant des stagiaires et les missions proposées...', required: true },
      { key: 'location', label: 'Lieu du stage', type: 'text', placeholder: 'Ex: Siège social / Agence régionale', required: true },
      { key: 'closesAt', label: 'Date limite de dépôt', type: 'date', required: false },
      { key: 'contactEmail', label: 'E-mail de contact', type: 'email', placeholder: 'stages@entreprise.com', required: true },
      { key: 'confirmationMessage', label: 'Message de confirmation', type: 'textarea', defaultValue: 'Votre demande de stage a bien été enregistrée. Notre service RH étudiera votre dossier et reviendra vers vous.', required: false },
    ],
    configuration: {
      statuses: RECRUITMENT_STATUSES,
      defaultConfirmationMessage: 'Votre demande de stage a été enregistrée avec succès.',
      sections: [
        {
          id: 'sec_perso',
          title: 'Informations personnelles & Coordonnées',
          fields: [
            { id: 'nom', label: 'Nom', type: 'text', required: true },
            { id: 'prenoms', label: 'Prénom(s)', type: 'text', required: true },
            { id: 'date_naissance', label: 'Date de naissance', type: 'date', required: true },
            { id: 'telephone', label: 'Téléphone / WhatsApp', type: 'tel', required: true },
            { id: 'email', label: 'Adresse e-mail', type: 'email', required: true },
            { id: 'adresse', label: 'Ville et quartier de résidence', type: 'text', required: true },
          ],
        },
        {
          id: 'sec_etudes',
          title: 'Poste de stage souhaité & Formation',
          fields: [
            { id: 'poste_souhaite', label: 'Poste ou département de stage souhaité au sein de l’entreprise', type: 'text', placeholder: 'Choisissez parmi les postes disponibles ou saisissez le poste souhaité', required: true },
            { id: 'etablissement', label: 'Établissement de formation / Université', type: 'text', required: true },
            { id: 'filiere', label: 'Filière / Spécialité', type: 'text', required: true },
            { id: 'niveau_etudes', label: "Niveau d'études actuel", type: 'select', options: ['1ère année', '2ème année (BTS/DUT)', 'Licence 3', 'Master 1', 'Master 2 / Ingénieur', 'Jeune diplômé'], required: true },
            { id: 'duree_stage', label: 'Durée souhaitée du stage', type: 'select', options: ['1 mois', '2 mois', '3 mois', '6 mois', 'Autre durée'], required: true },
            { id: 'periode_disponibilite', label: 'Période de disponibilité (Date de début souhaitée)', type: 'text', placeholder: 'Ex: Du 1er Juin au 31 Août', required: true },
          ],
        },
        {
          id: 'sec_objectifs',
          title: 'Objectifs & Motivation',
          fields: [
            { id: 'objectifs_stage', label: 'Objectifs pédagogiques ou professionnels du stage', type: 'textarea', placeholder: 'Ex: Rédaction de mémoire de fin de cycle, mise en pratique...', required: true },
            { id: 'motivation', label: 'Votre motivation pour intégrer notre structure', type: 'textarea', required: true },
          ],
        },
      ],
      documents: [
        { id: 'doc_cv', name: 'Curriculum Vitae (CV)', description: 'Votre CV à jour.', required: true, allowedFormats: ['pdf', 'doc', 'docx'], maxSizeMb: 10, maxFiles: 1 },
        { id: 'doc_lettre_stage', name: 'Lettre de demande de stage', description: 'Lettre de motivation ou recommandation de stage.', required: true, allowedFormats: ['pdf', 'doc', 'docx'], maxSizeMb: 10, maxFiles: 1 },
        { id: 'doc_scolarite', name: 'Attestation de scolarité ou carte étudiant (facultatif)', description: 'Justificatif d’inscription dans votre établissement.', required: false, allowedFormats: ['pdf', 'jpg', 'jpeg', 'png'], maxSizeMb: 10, maxFiles: 1 },
      ],
    },
  },

  {
    id: 'tpl_recrutement_personnel',
    categoryId: 'cat_recrutement',
    name: 'Recrutement de personnel',
    slug: 'recrutement-personnel',
    description: 'Campagne de recrutement multi-postes permettant aux candidats de sélectionner le poste visé, détailler leurs références et fournir leurs attestations professionnelles.',
    thumbnail: 'UserCheck',
    version: 1,
    isActive: true,
    createdAt: nowIso,
    updatedAt: nowIso,
    customizationSchema: [
      { key: 'organizationName', label: "Nom de l'organisation ou entreprise", type: 'text', required: true },
      { key: 'organizationLogo', label: "Logo de l'organisation", type: 'logo', required: false },
      { key: 'operationTitle', label: "Titre de l'avis de recrutement", type: 'text', placeholder: 'Ex: Avis de recrutement de personnel technique et administratif', required: true },
      { key: 'availablePositions', label: 'Postes disponibles dans l’entreprise (séparés par des virgules)', type: 'text', placeholder: 'Ex: Technicien supérieur, Secrétaire, Comptable, Chauffeur, Agent commercial...', required: false },
      { key: 'description', label: 'Présentation des postes ouverts et conditions', type: 'textarea', required: true },
      { key: 'location', label: "Zone d'affectation", type: 'text', required: true },
      { key: 'closesAt', label: 'Date de clôture des candidatures', type: 'date', required: false },
      { key: 'contactEmail', label: 'E-mail de contact', type: 'email', required: true },
      { key: 'confirmationMessage', label: 'Message de confirmation', type: 'textarea', defaultValue: 'Votre dossier de candidature au recrutement du personnel a été enregistré.', required: false },
    ],
    configuration: {
      statuses: RECRUITMENT_STATUSES,
      defaultConfirmationMessage: 'Votre dossier de recrutement a bien été reçu.',
      sections: [
        {
          id: 'sec_identite',
          title: 'Informations personnelles & Coordonnées',
          fields: [
            { id: 'nom', label: 'Nom', type: 'text', required: true },
            { id: 'prenoms', label: 'Prénom(s)', type: 'text', required: true },
            { id: 'telephone', label: 'Téléphone', type: 'tel', required: true },
            { id: 'email', label: 'Adresse e-mail', type: 'email', required: true },
            { id: 'adresse', label: 'Adresse complète et ville', type: 'text', required: true },
          ],
        },
        {
          id: 'sec_qualification',
          title: 'Poste visé & Qualifications',
          fields: [
            { id: 'poste_concerne', label: 'Poste que vous souhaitez occuper au sein de l’entreprise', type: 'text', placeholder: 'Choisissez parmi les postes disponibles ou saisissez le poste souhaité', required: true },
            { id: 'diplomes', label: 'Diplômes et certifications obtenus', type: 'textarea', required: true },
            { id: 'experience_pro', label: 'Synthèse de votre expérience professionnelle', type: 'textarea', required: true },
            { id: 'competences', label: 'Compétences techniques et opérationnelles', type: 'textarea', required: true },
            { id: 'disponibilite', label: 'Disponibilité pour prise de service', type: 'select', options: ['Immédiate', 'Sous 15 jours', 'Sous 1 mois', 'Plus de 1 mois'], required: true },
            { id: 'references_pro', label: 'Références professionnelles (facultatif)', type: 'textarea', placeholder: 'Nom, fonction, entreprise et contact d’un ou deux référents...', required: false },
          ],
        },
      ],
      documents: [
        { id: 'doc_cv', name: 'CV détaillé', description: 'Curriculum Vitae actualisé.', required: true, allowedFormats: ['pdf', 'doc', 'docx'], maxSizeMb: 10, maxFiles: 1 },
        { id: 'doc_diplomes', name: 'Copies des diplômes', description: 'Diplômes académiques ou professionnels requis.', required: true, allowedFormats: ['pdf', 'jpg', 'jpeg', 'png'], maxSizeMb: 10, maxFiles: 3 },
        { id: 'doc_attestations', name: 'Attestations de travail ou de bonne fin d’exécution', description: 'Preuves de vos expériences antérieures.', required: false, allowedFormats: ['pdf', 'jpg', 'jpeg', 'png'], maxSizeMb: 10, maxFiles: 3 },
        { id: 'doc_identite', name: "Pièce d'identité (si nécessaire)", description: 'CNI, passeport ou CIP.', required: false, allowedFormats: ['pdf', 'jpg', 'jpeg', 'png'], maxSizeMb: 10, maxFiles: 1 },
      ],
    },
  },

  {
    id: 'tpl_candidature_spontanee',
    categoryId: 'cat_recrutement',
    name: 'Candidature spontanée',
    slug: 'candidature-spontanee',
    description: 'Constituez un vivier de talents en permettant aux candidats de soumettre spontanément leur profil, domaine recherché, CV et lettre de motivation.',
    thumbnail: 'Sparkles',
    version: 1,
    isActive: true,
    createdAt: nowIso,
    updatedAt: nowIso,
    customizationSchema: [
      { key: 'organizationName', label: "Nom de l'entreprise", type: 'text', required: true },
      { key: 'organizationLogo', label: "Logo de l'entreprise", type: 'logo', required: false },
      { key: 'operationTitle', label: 'Titre de la page de candidature spontanée', type: 'text', placeholder: 'Ex: Rejoignez nos équipes — Candidature Spontanée', required: true },
      { key: 'availablePositions', label: 'Postes ou départements disponibles (facultatif, séparés par des virgules)', type: 'text', placeholder: 'Ex: Comptabilité, Ressources Humaines, Informatique, Commercial, Logistique...', required: false },
      { key: 'description', label: "Présentation de l'entreprise et des métiers", type: 'textarea', required: true },
      { key: 'contactEmail', label: 'Adresse e-mail RH', type: 'email', required: true },
      { key: 'confirmationMessage', label: 'Message de confirmation', type: 'textarea', defaultValue: 'Votre candidature spontanée a été ajoutée à notre base de talents.', required: false },
    ],
    configuration: {
      statuses: RECRUITMENT_STATUSES,
      defaultConfirmationMessage: 'Merci ! Votre candidature spontanée a été enregistrée dans notre vivier de talents.',
      sections: [
        {
          id: 'sec_perso',
          title: 'Informations personnelles & Coordonnées',
          fields: [
            { id: 'nom', label: 'Nom', type: 'text', required: true },
            { id: 'prenoms', label: 'Prénom(s)', type: 'text', required: true },
            { id: 'telephone', label: 'Téléphone', type: 'tel', required: true },
            { id: 'email', label: 'Adresse e-mail', type: 'email', required: true },
            { id: 'ville_pays', label: 'Ville et Pays de résidence', type: 'text', required: true },
          ],
        },
        {
          id: 'sec_projet_pro',
          title: 'Poste souhaité & Projet professionnel',
          fields: [
            { id: 'poste_souhaite', label: 'Poste que vous souhaitez occuper au sein de l’entreprise', type: 'text', placeholder: 'Choisissez parmi les postes disponibles ou saisissez le poste souhaité', required: true },
            { id: 'domaine_recherche', label: "Domaine d'activité recherché", type: 'text', placeholder: 'Ex: Finance, Marketing, Ingénierie, Logistique...', required: true },
            { id: 'experience', label: "Niveau d'expérience", type: 'select', options: ['Moins de 1 an', '1 à 3 ans', '3 à 5 ans', 'Plus de 5 ans'], required: true },
            { id: 'competences', label: 'Compétences clés', type: 'textarea', required: true },
            { id: 'motivation', label: 'Présentation de votre motivation', type: 'textarea', required: true },
          ],
        },
      ],
      documents: [
        { id: 'doc_cv', name: 'Curriculum Vitae (CV)', description: 'Votre CV au format PDF ou Word.', required: true, allowedFormats: ['pdf', 'doc', 'docx'], maxSizeMb: 10, maxFiles: 1 },
        { id: 'doc_lm', name: 'Lettre de motivation', description: 'Votre lettre de motivation.', required: true, allowedFormats: ['pdf', 'doc', 'docx'], maxSizeMb: 10, maxFiles: 1 },
      ],
    },
  },

  // ============================================================================
  // B. ÉDUCATION ET FORMATION (Modèles 5 à 8)
  // ============================================================================
  {
    id: 'tpl_inscription_scolaire',
    categoryId: 'cat_education',
    name: 'Inscription scolaire',
    slug: 'inscription-scolaire',
    description: 'Formulaire d’inscription ou de réinscription d’élève avec informations sur l’élève, classe demandée, coordonnées du parent/tuteur et pièces justificatives scolaires.',
    thumbnail: 'BookOpen',
    version: 1,
    isActive: true,
    createdAt: nowIso,
    updatedAt: nowIso,
    customizationSchema: [
      { key: 'organizationName', label: "Nom de l'établissement scolaire", type: 'text', placeholder: 'Ex: Complexe Scolaire Excellence', required: true },
      { key: 'organizationLogo', label: "Logo de l'établissement", type: 'logo', required: false },
      { key: 'operationTitle', label: 'Titre de la campagne (Année scolaire)', type: 'text', placeholder: 'Ex: Inscriptions Année Scolaire 2026-2027', required: true },
      { key: 'description', label: "Conditions d'admission et niveaux ouverts", type: 'textarea', required: true },
      { key: 'instructions', label: 'Instructions aux parents / tuteurs', type: 'textarea', required: false },
      { key: 'closesAt', label: "Date limite d'inscription", type: 'date', required: false },
      { key: 'contactEmail', label: 'E-mail du secrétariat', type: 'email', required: true },
      { key: 'contactPhone', label: 'Téléphone du secrétariat', type: 'tel', required: false },
      { key: 'confirmationMessage', label: 'Message de confirmation', type: 'textarea', defaultValue: 'Le dossier de pré-inscription scolaire a bien été transmis au secrétariat.', required: false },
    ],
    configuration: {
      statuses: EDUCATION_STATUSES,
      defaultConfirmationMessage: 'Le dossier d’inscription scolaire a été enregistré avec succès.',
      sections: [
        {
          id: 'sec_eleve',
          title: "Informations de l'élève",
          fields: [
            { id: 'nom_eleve', label: "Nom de l'élève", type: 'text', required: true },
            { id: 'prenoms_eleve', label: "Prénom(s) de l'élève", type: 'text', required: true },
            { id: 'date_naissance', label: 'Date de naissance', type: 'date', required: true },
            { id: 'lieu_naissance', label: 'Lieu de naissance', type: 'text', required: true },
            { id: 'sexe', label: 'Sexe', type: 'select', options: ['Masculin', 'Féminin'], required: true },
            { id: 'etablissement_precedent', label: 'Établissement fréquenté précédemment', type: 'text', required: true },
            { id: 'classe_demandee', label: 'Classe demandée', type: 'text', placeholder: 'Ex: CM2, 6ème, Seconde C, Terminale D...', required: true },
          ],
        },
        {
          id: 'sec_parent',
          title: 'Informations du parent ou tuteur légal',
          fields: [
            { id: 'nom_parent', label: 'Nom et prénom(s) du parent / tuteur', type: 'text', required: true },
            { id: 'lien_parente', label: "Lien avec l'élève", type: 'select', options: ['Père', 'Mère', 'Tuteur légal', 'Autre'], required: true },
            { id: 'telephone_responsable', label: 'Téléphone du responsable', type: 'tel', required: true },
            { id: 'email_parent', label: 'Adresse e-mail du responsable', type: 'email', required: true },
            { id: 'adresse_domicile', label: 'Adresse complète du domicile', type: 'text', required: true },
          ],
        },
      ],
      documents: [
        { id: 'doc_acte_naissance', name: 'Acte de naissance', description: 'Copie lisible de l’acte de naissance de l’élève.', required: true, allowedFormats: ['pdf', 'jpg', 'jpeg', 'png'], maxSizeMb: 10, maxFiles: 1 },
        { id: 'doc_bulletin', name: 'Dernier bulletin scolaire', description: 'Relevé de notes ou bulletin de l’année précédente.', required: true, allowedFormats: ['pdf', 'jpg', 'jpeg', 'png'], maxSizeMb: 10, maxFiles: 2 },
        { id: 'doc_photo_eleve', name: "Photo d'identité de l'élève", description: 'Photo récente de l’élève.', required: false, allowedFormats: ['jpg', 'jpeg', 'png'], maxSizeMb: 5, maxFiles: 1 },
        { id: 'doc_autres_justificatifs', name: 'Autres justificatifs selon le niveau (facultatif)', description: 'Certificat de scolarité, carnet de vaccination, etc.', required: false, allowedFormats: ['pdf', 'jpg', 'jpeg', 'png'], maxSizeMb: 10, maxFiles: 3 },
      ],
    },
  },

  {
    id: 'tpl_inscription_universitaire',
    categoryId: 'cat_education',
    name: 'Inscription universitaire',
    slug: 'inscription-universitaire',
    description: 'Dossier d’admission dans l’enseignement supérieur : série et année du baccalauréat, filière choisie, diplômes et relevés de notes.',
    thumbnail: 'GraduationCap',
    version: 1,
    isActive: true,
    createdAt: nowIso,
    updatedAt: nowIso,
    customizationSchema: [
      { key: 'organizationName', label: "Nom de l'université ou grande école", type: 'text', required: true },
      { key: 'organizationLogo', label: "Logo de l'institution", type: 'logo', required: false },
      { key: 'operationTitle', label: "Titre de la campagne d'admission", type: 'text', placeholder: 'Ex: Admission Licence & Master — Rentrée Académique', required: true },
      { key: 'description', label: 'Filières ouvertes et prérequis académiques', type: 'textarea', required: true },
      { key: 'closesAt', label: 'Date limite de dépôt des dossiers', type: 'date', required: false },
      { key: 'contactEmail', label: 'E-mail du service des admissions', type: 'email', required: true },
      { key: 'confirmationMessage', label: 'Message de confirmation', type: 'textarea', defaultValue: 'Votre dossier d’admission universitaire a bien été reçu par la scolarité.', required: false },
    ],
    configuration: {
      statuses: EDUCATION_STATUSES,
      defaultConfirmationMessage: 'Votre demande d’inscription universitaire a été transmise avec succès.',
      sections: [
        {
          id: 'sec_etudiant',
          title: 'Informations personnelles & Coordonnées',
          fields: [
            { id: 'nom', label: 'Nom', type: 'text', required: true },
            { id: 'prenoms', label: 'Prénom(s)', type: 'text', required: true },
            { id: 'date_naissance', label: 'Date de naissance', type: 'date', required: true },
            { id: 'nationalite', label: 'Nationalité', type: 'text', required: true },
            { id: 'telephone', label: 'Téléphone', type: 'tel', required: true },
            { id: 'email', label: 'Adresse e-mail', type: 'email', required: true },
            { id: 'adresse', label: 'Adresse de résidence', type: 'text', required: true },
          ],
        },
        {
          id: 'sec_academique',
          title: 'Parcours académique & Filière souhaitée',
          fields: [
            { id: 'serie_bac', label: 'Série du baccalauréat', type: 'text', placeholder: 'Ex: Série C, D, G2, A, Scientifique...', required: true },
            { id: 'annee_bac', label: "Année d'obtention du baccalauréat", type: 'number', placeholder: 'Ex: 2025', required: true },
            { id: 'universite_precedente', label: 'Établissement ou université précédente', type: 'text', required: true },
            { id: 'filiere_souhaitee', label: 'Filière et niveau souhaités', type: 'text', placeholder: 'Ex: Licence 1 Génie Logiciel / Master 1 Finance', required: true },
          ],
        },
      ],
      documents: [
        { id: 'doc_diplomes', name: 'Attestation du Baccalauréat / Diplômes', description: 'Copie légalisée ou scan du diplôme.', required: true, allowedFormats: ['pdf', 'jpg', 'jpeg', 'png'], maxSizeMb: 10, maxFiles: 2 },
        { id: 'doc_releves', name: 'Relevés de notes', description: 'Relevés de notes du Bac et/ou des années précédentes.', required: true, allowedFormats: ['pdf', 'jpg', 'jpeg', 'png'], maxSizeMb: 10, maxFiles: 3 },
        { id: 'doc_identite', name: "Pièce d'identité ou Acte de naissance", description: 'Document officiel d’identité.', required: true, allowedFormats: ['pdf', 'jpg', 'jpeg', 'png'], maxSizeMb: 10, maxFiles: 1 },
        { id: 'doc_photo', name: "Photo d'identité", description: 'Photo format identité récente.', required: true, allowedFormats: ['jpg', 'jpeg', 'png'], maxSizeMb: 5, maxFiles: 1 },
      ],
    },
  },

  {
    id: 'tpl_inscription_formation',
    categoryId: 'cat_education',
    name: 'Inscription à une formation',
    slug: 'inscription-formation',
    description: 'Formulaire d’inscription à une formation professionnelle, certifiante ou continue avec niveau actuel, objectifs et disponibilités.',
    thumbnail: 'Award',
    version: 1,
    isActive: true,
    createdAt: nowIso,
    updatedAt: nowIso,
    customizationSchema: [
      { key: 'organizationName', label: 'Nom du centre ou organisme de formation', type: 'text', required: true },
      { key: 'organizationLogo', label: 'Logo du centre', type: 'logo', required: false },
      { key: 'operationTitle', label: 'Intitulé de la formation ou session', type: 'text', placeholder: 'Ex: Formation Certifiante en Gestion de Projet & IA', required: true },
      { key: 'description', label: 'Programme, durée et modalités de la formation', type: 'textarea', required: true },
      { key: 'startsAt', label: 'Date de début de la session', type: 'date', required: false },
      { key: 'closesAt', label: "Date limite d'inscription", type: 'date', required: false },
      { key: 'contactEmail', label: 'E-mail de contact', type: 'email', required: true },
      { key: 'confirmationMessage', label: 'Message de confirmation', type: 'textarea', defaultValue: 'Votre inscription à la formation a bien été prise en compte.', required: false },
    ],
    configuration: {
      statuses: EDUCATION_STATUSES,
      defaultConfirmationMessage: 'Votre demande d’inscription à la formation a été enregistrée.',
      sections: [
        {
          id: 'sec_participant',
          title: 'Informations personnelles & Coordonnées',
          fields: [
            { id: 'nom', label: 'Nom', type: 'text', required: true },
            { id: 'prenoms', label: 'Prénom(s)', type: 'text', required: true },
            { id: 'telephone', label: 'Téléphone / WhatsApp', type: 'tel', required: true },
            { id: 'email', label: 'Adresse e-mail', type: 'email', required: true },
            { id: 'ville', label: 'Ville de résidence', type: 'text', required: true },
          ],
        },
        {
          id: 'sec_formation',
          title: 'Choix de formation & Objectifs',
          fields: [
            { id: 'formation_souhaitee', label: 'Formation ou module souhaité', type: 'text', required: true },
            { id: 'niveau_actuel', label: 'Niveau d’études ou de qualification actuel', type: 'text', required: true },
            { id: 'experience', label: 'Expérience dans le domaine', type: 'select', options: ['Aucune (Débutant)', 'Notions de base', 'Intermédiaire', 'Avancé'], required: true },
            { id: 'objectifs', label: 'Vos objectifs à l’issue de cette formation', type: 'textarea', required: true },
            { id: 'disponibilite', label: 'Disponibilité (Créneau préféré)', type: 'select', options: ['Cours du jour (Semaine)', 'Cours du soir', 'Week-end', 'En ligne à mon rythme'], required: true },
          ],
        },
      ],
      documents: [
        { id: 'doc_cv', name: 'CV (si nécessaire)', description: 'Votre CV pour évaluer les prérequis.', required: false, allowedFormats: ['pdf', 'doc', 'docx'], maxSizeMb: 10, maxFiles: 1 },
        { id: 'doc_diplomes', name: 'Dernier diplôme ou attestation (facultatif)', description: 'Justificatif de niveau.', required: false, allowedFormats: ['pdf', 'jpg', 'jpeg', 'png'], maxSizeMb: 10, maxFiles: 2 },
      ],
    },
  },

  {
    id: 'tpl_demande_bourse',
    categoryId: 'cat_education',
    name: 'Demande de bourse',
    slug: 'demande-bourse',
    description: 'Dossier complet de candidature à une bourse d’études ou d’excellence avec résultats académiques, situation sociale/financière et pièces justificatives.',
    thumbnail: 'FileCheck',
    version: 1,
    isActive: true,
    createdAt: nowIso,
    updatedAt: nowIso,
    customizationSchema: [
      { key: 'organizationName', label: "Nom de l'organisme ou fondation", type: 'text', required: true },
      { key: 'organizationLogo', label: "Logo de l'organisme", type: 'logo', required: false },
      { key: 'operationTitle', label: 'Nom du programme de bourse', type: 'text', placeholder: 'Ex: Programme de Bourses d’Excellence Académique 2026', required: true },
      { key: 'description', label: "Critères d'éligibilité et avantages de la bourse", type: 'textarea', required: true },
      { key: 'closesAt', label: 'Date de clôture des candidatures', type: 'date', required: false },
      { key: 'contactEmail', label: 'E-mail de la commission des bourses', type: 'email', required: true },
      { key: 'confirmationMessage', label: 'Message de confirmation', type: 'textarea', defaultValue: 'Votre dossier de demande de bourse a été enregistré et transmis à la commission d’attribution.', required: false },
    ],
    configuration: {
      statuses: EDUCATION_STATUSES,
      defaultConfirmationMessage: 'Votre demande de bourse a été soumise avec succès.',
      sections: [
        {
          id: 'sec_identite',
          title: 'Informations personnelles',
          fields: [
            { id: 'nom', label: 'Nom', type: 'text', required: true },
            { id: 'prenoms', label: 'Prénom(s)', type: 'text', required: true },
            { id: 'date_naissance', label: 'Date de naissance', type: 'date', required: true },
            { id: 'nationalite', label: 'Nationalité', type: 'text', required: true },
            { id: 'telephone', label: 'Téléphone', type: 'tel', required: true },
            { id: 'email', label: 'Adresse e-mail', type: 'email', required: true },
          ],
        },
        {
          id: 'sec_academique',
          title: 'Informations académiques & Situation',
          fields: [
            { id: 'etablissement', label: 'Établissement actuel ou visé', type: 'text', required: true },
            { id: 'formation', label: 'Filière et cycle d’études', type: 'text', required: true },
            { id: 'resultats_scolaires', label: 'Moyenne générale / Mention obtenue', type: 'text', placeholder: 'Ex: 16.40 / 20 — Mention Très Bien', required: true },
            { id: 'situation_financiere', label: 'Situation familiale ou financière motivant la demande', type: 'textarea', required: true },
            { id: 'projet_etudes', label: 'Résumé de votre projet d’études et professionnel', type: 'textarea', required: true },
          ],
        },
      ],
      documents: [
        { id: 'doc_lm', name: 'Lettre de motivation', description: 'Lettre expliquant votre projet et votre demande de bourse.', required: true, allowedFormats: ['pdf', 'doc', 'docx'], maxSizeMb: 10, maxFiles: 1 },
        { id: 'doc_releves', name: 'Relevés de notes et attestations de réussite', description: 'Bulletins ou relevés officiels.', required: true, allowedFormats: ['pdf', 'jpg', 'jpeg', 'png'], maxSizeMb: 10, maxFiles: 3 },
        { id: 'doc_certificats', name: 'Certificats et pièces justificatives complémentaires', description: 'Pièce d’identité, justificatifs sociaux ou académiques.', required: true, allowedFormats: ['pdf', 'jpg', 'jpeg', 'png'], maxSizeMb: 10, maxFiles: 3 },
      ],
    },
  },

  // ============================================================================
  // C. ÉVÉNEMENTS (Modèles 9 à 12)
  // ============================================================================
  {
    id: 'tpl_inscription_conference',
    categoryId: 'cat_evenements',
    name: 'Inscription à une conférence',
    slug: 'inscription-conference',
    description: 'Enregistrement rapide et professionnel des participants à une conférence (en présentiel ou en ligne) avec organisation, fonction et besoins particuliers.',
    thumbnail: 'Mic',
    version: 1,
    isActive: true,
    createdAt: nowIso,
    updatedAt: nowIso,
    customizationSchema: [
      { key: 'organizationName', label: "Nom de l'organisation organisatrice", type: 'text', required: true },
      { key: 'organizationLogo', label: "Logo de l'organisation", type: 'logo', required: false },
      { key: 'operationTitle', label: 'Nom de la conférence', type: 'text', placeholder: 'Ex: Forum International du Numérique & de l’Innovation', required: true },
      { key: 'description', label: 'Programme et présentation de la conférence', type: 'textarea', required: true },
      { key: 'startsAt', label: 'Date de la conférence', type: 'date', required: true },
      { key: 'location', label: 'Lieu (ou lien en ligne)', type: 'text', placeholder: 'Ex: Palais des Congrès / Diffusion Zoom', required: true },
      { key: 'maxSubmissions', label: 'Nombre maximal de participants autorisés', type: 'number', placeholder: 'Ex: 300', required: false },
      { key: 'contactEmail', label: 'E-mail de contact organisation', type: 'email', required: true },
      { key: 'confirmationMessage', label: 'Message de confirmation', type: 'textarea', defaultValue: 'Votre inscription à la conférence est confirmée. Conservez votre numéro de référence pour l’accueil.', required: false },
    ],
    configuration: {
      statuses: EVENT_STATUSES,
      defaultConfirmationMessage: 'Votre participation à la conférence a bien été enregistrée.',
      sections: [
        {
          id: 'sec_participant',
          title: 'Identité & Organisation',
          fields: [
            { id: 'nom', label: 'Nom', type: 'text', required: true },
            { id: 'prenom', label: 'Prénom(s)', type: 'text', required: true },
            { id: 'organisation', label: 'Organisation / Entreprise / Institution', type: 'text', required: true },
            { id: 'fonction', label: 'Fonction / Titre', type: 'text', required: true },
            { id: 'telephone', label: 'Téléphone', type: 'tel', required: true },
            { id: 'email', label: 'Adresse e-mail', type: 'email', required: true },
            { id: 'pays', label: 'Pays', type: 'text', required: true },
            { id: 'ville', label: 'Ville', type: 'text', required: true },
          ],
        },
        {
          id: 'sec_modalites',
          title: 'Modalités de participation',
          fields: [
            { id: 'mode_participation', label: 'Mode de participation', type: 'radio', options: ['Présentiel', 'En ligne (Visioconférence)'], required: true },
            { id: 'besoins_particuliers', label: 'Besoins particuliers (facultatif)', type: 'textarea', placeholder: 'Accessibilité, régime alimentaire, interprétariat...', required: false },
          ],
        },
      ],
      documents: [],
    },
  },

  {
    id: 'tpl_inscription_seminaire',
    categoryId: 'cat_evenements',
    name: 'Inscription à un séminaire',
    slug: 'inscription-seminaire',
    description: 'Inscription aux séminaires professionnels et journées d’étude avec choix de thématique, profil métier et attentes spécifiques.',
    thumbnail: 'Presentation',
    version: 1,
    isActive: true,
    createdAt: nowIso,
    updatedAt: nowIso,
    customizationSchema: [
      { key: 'organizationName', label: "Nom de l'organisateur", type: 'text', required: true },
      { key: 'organizationLogo', label: "Logo de l'organisateur", type: 'logo', required: false },
      { key: 'operationTitle', label: 'Titre du séminaire', type: 'text', required: true },
      { key: 'description', label: 'Thématiques abordées et intervenants', type: 'textarea', required: true },
      { key: 'startsAt', label: 'Date du séminaire', type: 'date', required: true },
      { key: 'location', label: 'Lieu du séminaire', type: 'text', required: true },
      { key: 'maxSubmissions', label: 'Places disponibles', type: 'number', required: false },
      { key: 'contactEmail', label: 'E-mail de contact', type: 'email', required: true },
      { key: 'confirmationMessage', label: 'Message de confirmation', type: 'textarea', defaultValue: 'Votre inscription au séminaire a bien été enregistrée.', required: false },
    ],
    configuration: {
      statuses: EVENT_STATUSES,
      defaultConfirmationMessage: 'Votre inscription au séminaire est enregistrée avec succès.',
      sections: [
        {
          id: 'sec_participant',
          title: 'Informations personnelles & Coordonnées',
          fields: [
            { id: 'nom', label: 'Nom', type: 'text', required: true },
            { id: 'prenoms', label: 'Prénom(s)', type: 'text', required: true },
            { id: 'organisation', label: 'Organisation / Entreprise', type: 'text', required: true },
            { id: 'fonction', label: 'Fonction occupée', type: 'text', required: true },
            { id: 'telephone', label: 'Téléphone', type: 'tel', required: true },
            { id: 'email', label: 'Adresse e-mail', type: 'email', required: true },
          ],
        },
        {
          id: 'sec_thematique',
          title: 'Thématique & Expérience',
          fields: [
            { id: 'thematique_choisie', label: 'Thématique ou panel choisi', type: 'text', required: true },
            { id: 'experience_domaine', label: 'Expérience dans le domaine du séminaire', type: 'select', options: ['Débutant', '1 à 3 ans', '3 à 5 ans', 'Expert (+5 ans)'], required: true },
            { id: 'besoins_specifiques', label: 'Attentes ou besoins spécifiques (facultatif)', type: 'textarea', required: false },
          ],
        },
      ],
      documents: [],
    },
  },

  {
    id: 'tpl_inscription_atelier',
    categoryId: 'cat_evenements',
    name: 'Inscription à un atelier',
    slug: 'inscription-atelier',
    description: 'Collectez les inscriptions à vos ateliers pratiques, masterclass ou bootcamps avec niveau de connaissance, objectifs et disponibilités.',
    thumbnail: 'Wrench',
    version: 1,
    isActive: true,
    createdAt: nowIso,
    updatedAt: nowIso,
    customizationSchema: [
      { key: 'organizationName', label: "Nom de l'organisation", type: 'text', required: true },
      { key: 'organizationLogo', label: 'Logo', type: 'logo', required: false },
      { key: 'operationTitle', label: "Titre de l'atelier pratique", type: 'text', required: true },
      { key: 'description', label: "Contenu pratique et matériel requis pour l'atelier", type: 'textarea', required: true },
      { key: 'startsAt', label: "Date de l'atelier", type: 'date', required: false },
      { key: 'location', label: 'Lieu', type: 'text', required: true },
      { key: 'maxSubmissions', label: 'Nombre maximal de participants', type: 'number', required: false },
      { key: 'contactEmail', label: 'E-mail de contact', type: 'email', required: true },
      { key: 'confirmationMessage', label: 'Message de confirmation', type: 'textarea', defaultValue: 'Votre place à l’atelier a bien été réservée.', required: false },
    ],
    configuration: {
      statuses: EVENT_STATUSES,
      defaultConfirmationMessage: 'Votre inscription à l’atelier a été enregistrée.',
      sections: [
        {
          id: 'sec_infos',
          title: 'Informations personnelles & Coordonnées',
          fields: [
            { id: 'nom', label: 'Nom', type: 'text', required: true },
            { id: 'prenoms', label: 'Prénom(s)', type: 'text', required: true },
            { id: 'telephone', label: 'Téléphone / WhatsApp', type: 'tel', required: true },
            { id: 'email', label: 'Adresse e-mail', type: 'email', required: true },
          ],
        },
        {
          id: 'sec_atelier',
          title: 'Détails de participation',
          fields: [
            { id: 'atelier_souhaite', label: 'Session ou atelier souhaité', type: 'text', required: true },
            { id: 'niveau_connaissance', label: 'Niveau de connaissance actuel sur le sujet', type: 'select', options: ['Débutant', 'Intermédiaire', 'Avancé'], required: true },
            { id: 'objectifs', label: 'Que souhaitez-vous apprendre lors de cet atelier ?', type: 'textarea', required: true },
            { id: 'disponibilite', label: 'Confirmation de disponibilité sur toute la durée', type: 'select', options: ['Oui, totalement disponible', 'Partiellement disponible'], required: true },
          ],
        },
      ],
      documents: [],
    },
  },

  {
    id: 'tpl_inscription_competition',
    categoryId: 'cat_evenements',
    name: 'Inscription à une compétition',
    slug: 'inscription-competition',
    description: 'Formulaire d’engagement pour concours, hackathons, tournois sportifs ou appels à projets avec catégorie, équipe et pièces d’autorisation.',
    thumbnail: 'Trophy',
    version: 1,
    isActive: true,
    createdAt: nowIso,
    updatedAt: nowIso,
    customizationSchema: [
      { key: 'organizationName', label: "Nom de l'organisateur de la compétition", type: 'text', required: true },
      { key: 'organizationLogo', label: 'Logo', type: 'logo', required: false },
      { key: 'operationTitle', label: 'Nom officiel de la compétition / concours', type: 'text', required: true },
      { key: 'description', label: 'Règlement synthétique, catégories et prix', type: 'textarea', required: true },
      { key: 'closesAt', label: "Date limite d'inscription", type: 'date', required: false },
      { key: 'location', label: 'Lieu de déroulement', type: 'text', required: true },
      { key: 'contactEmail', label: 'E-mail du comité d’organisation', type: 'email', required: true },
      { key: 'confirmationMessage', label: 'Message de confirmation', type: 'textarea', defaultValue: 'Votre inscription à la compétition a bien été enregistrée par le comité.', required: false },
    ],
    configuration: {
      statuses: EVENT_STATUSES,
      defaultConfirmationMessage: 'Votre participation à la compétition a été enregistrée.',
      sections: [
        {
          id: 'sec_participant',
          title: 'Identité du participant & Coordonnées',
          fields: [
            { id: 'nom', label: 'Nom', type: 'text', required: true },
            { id: 'prenoms', label: 'Prénom(s)', type: 'text', required: true },
            { id: 'date_naissance', label: 'Date de naissance', type: 'date', required: true },
            { id: 'telephone', label: 'Téléphone', type: 'tel', required: true },
            { id: 'email', label: 'Adresse e-mail', type: 'email', required: true },
          ],
        },
        {
          id: 'sec_categorie',
          title: 'Catégorie & Équipe',
          fields: [
            { id: 'categorie_participation', label: 'Catégorie de participation', type: 'text', placeholder: 'Ex: Senior / Junior / Innovation Tech / Solo...', required: true },
            { id: 'equipe_organisation', label: "Nom de l'équipe, club ou organisation représentée", type: 'text', required: false },
            { id: 'infos_complementaires', label: 'Informations complémentaires ou présentation du projet', type: 'textarea', required: false },
          ],
        },
      ],
      documents: [
        { id: 'doc_identite_licence', name: 'Pièce d’identité ou Licence / Autorisation', description: 'Justificatif d’identité ou autorisation parentale/médicale selon la compétition.', required: false, allowedFormats: ['pdf', 'jpg', 'jpeg', 'png'], maxSizeMb: 10, maxFiles: 2 },
      ],
    },
  },

  // ============================================================================
  // D. ASSOCIATIONS ET ORGANISATIONS (Modèles 13 à 15)
  // ============================================================================
  {
    id: 'tpl_demande_adhesion',
    categoryId: 'cat_associations',
    name: "Demande d'adhésion",
    slug: 'demande-adhesion',
    description: 'Formulaire d’adhésion pour associations, ONG, ordres professionnels ou réseaux avec compétences, centre d’intérêt et motivations.',
    thumbnail: 'UserPlus',
    version: 1,
    isActive: true,
    createdAt: nowIso,
    updatedAt: nowIso,
    customizationSchema: [
      { key: 'organizationName', label: "Nom de l'association ou organisation", type: 'text', required: true },
      { key: 'organizationLogo', label: "Logo de l'association", type: 'logo', required: false },
      { key: 'operationTitle', label: "Titre du formulaire d'adhésion", type: 'text', placeholder: 'Ex: Campagne d’Adhésion des Nouveaux Membres', required: true },
      { key: 'description', label: "Objet de l'association et conditions d'adhésion", type: 'textarea', required: true },
      { key: 'contactEmail', label: 'E-mail du secrétariat général', type: 'email', required: true },
      { key: 'confirmationMessage', label: 'Message de confirmation', type: 'textarea', defaultValue: 'Votre demande d’adhésion a été transmise au bureau exécutif pour validation.', required: false },
    ],
    configuration: {
      statuses: ASSOCIATION_STATUSES,
      defaultConfirmationMessage: 'Votre demande d’adhésion a bien été enregistrée.',
      sections: [
        {
          id: 'sec_identite',
          title: 'Informations personnelles & Coordonnées',
          fields: [
            { id: 'nom', label: 'Nom', type: 'text', required: true },
            { id: 'prenoms', label: 'Prénom(s)', type: 'text', required: true },
            { id: 'telephone', label: 'Téléphone / WhatsApp', type: 'tel', required: true },
            { id: 'email', label: 'Adresse e-mail', type: 'email', required: true },
            { id: 'ville_pays', label: 'Ville et Pays', type: 'text', required: true },
          ],
        },
        {
          id: 'sec_engagement',
          title: 'Profil & Motivations',
          fields: [
            { id: 'profession', label: 'Profession ou activité actuelle', type: 'text', required: true },
            { id: 'competences', label: 'Compétences que vous souhaitez apporter', type: 'textarea', required: true },
            { id: 'domaine_interet', label: "Domaine d'intérêt ou commission souhaitée", type: 'text', required: true },
            { id: 'motivations', label: 'Vos motivations pour rejoindre notre organisation', type: 'textarea', required: true },
          ],
        },
      ],
      documents: [
        { id: 'doc_justificatif', name: 'Pièce justificative ou d’identité (si nécessaire)', description: 'Copie de pièce d’identité ou CV associatif.', required: false, allowedFormats: ['pdf', 'jpg', 'jpeg', 'png'], maxSizeMb: 10, maxFiles: 1 },
      ],
    },
  },

  {
    id: 'tpl_inscription_membres',
    categoryId: 'cat_associations',
    name: 'Inscription des membres',
    slug: 'inscription-membres',
    description: 'Recensement officiel et mise à jour du fichier des membres actifs d’une organisation, coopérative, mutuelle ou fédération.',
    thumbnail: 'Users',
    version: 1,
    isActive: true,
    createdAt: nowIso,
    updatedAt: nowIso,
    customizationSchema: [
      { key: 'organizationName', label: "Nom de l'organisation", type: 'text', required: true },
      { key: 'organizationLogo', label: "Logo de l'organisation", type: 'logo', required: false },
      { key: 'operationTitle', label: "Titre de l'opération d'enregistrement", type: 'text', placeholder: 'Ex: Enregistrement Officiel des Membres', required: true },
      { key: 'description', label: 'Instructions pour la mise à jour du répertoire des membres', type: 'textarea', required: true },
      { key: 'contactEmail', label: 'E-mail de contact', type: 'email', required: true },
      { key: 'confirmationMessage', label: 'Message de confirmation', type: 'textarea', defaultValue: 'Votre fiche de membre a été enregistrée avec succès.', required: false },
    ],
    configuration: {
      statuses: ASSOCIATION_STATUSES,
      defaultConfirmationMessage: 'Votre inscription au répertoire des membres est validée.',
      sections: [
        {
          id: 'sec_membre',
          title: 'Identité, Coordonnées & Adhésion',
          fields: [
            { id: 'nom', label: 'Nom', type: 'text', required: true },
            { id: 'prenoms', label: 'Prénom(s)', type: 'text', required: true },
            { id: 'telephone', label: 'Téléphone', type: 'tel', required: true },
            { id: 'email', label: 'Adresse e-mail', type: 'email', required: true },
            { id: 'adresse', label: 'Adresse complète', type: 'text', required: true },
            { id: 'profession', label: 'Profession', type: 'text', required: true },
            { id: 'infos_adhesion', label: "Catégorie de membre / Section locale / Année d'adhésion", type: 'text', placeholder: 'Ex: Membre actif — Section Littoral', required: true },
          ],
        },
      ],
      documents: [
        { id: 'doc_photo', name: 'Photo du membre (facultative)', description: 'Photo pour la carte de membre.', required: false, allowedFormats: ['jpg', 'jpeg', 'png'], maxSizeMb: 5, maxFiles: 1 },
      ],
    },
  },

  {
    id: 'tpl_inscription_programme',
    categoryId: 'cat_associations',
    name: 'Inscription à un programme',
    slug: 'inscription-programme',
    description: 'Appel à candidatures pour programmes d’incubation, d’accompagnement entrepreneurial, de mentorat ou d’appui communautaire.',
    thumbnail: 'Rocket',
    version: 1,
    isActive: true,
    createdAt: nowIso,
    updatedAt: nowIso,
    customizationSchema: [
      { key: 'organizationName', label: "Nom de l'organisation porteuse", type: 'text', required: true },
      { key: 'organizationLogo', label: 'Logo', type: 'logo', required: false },
      { key: 'operationTitle', label: 'Nom du programme', type: 'text', placeholder: 'Ex: Programme d’Incubation & Leadership Jeunes', required: true },
      { key: 'description', label: 'Présentation du programme et profil des bénéficiaires', type: 'textarea', required: true },
      { key: 'closesAt', label: 'Date limite de candidature', type: 'date', required: false },
      { key: 'contactEmail', label: 'E-mail de coordination', type: 'email', required: true },
      { key: 'confirmationMessage', label: 'Message de confirmation', type: 'textarea', defaultValue: 'Votre candidature au programme a bien été enregistrée.', required: false },
    ],
    configuration: {
      statuses: ASSOCIATION_STATUSES,
      defaultConfirmationMessage: 'Votre candidature au programme a été transmise avec succès.',
      sections: [
        {
          id: 'sec_candidat',
          title: 'Informations personnelles & Coordonnées',
          fields: [
            { id: 'nom', label: 'Nom', type: 'text', required: true },
            { id: 'prenoms', label: 'Prénom(s)', type: 'text', required: true },
            { id: 'telephone', label: 'Téléphone / WhatsApp', type: 'tel', required: true },
            { id: 'email', label: 'Adresse e-mail', type: 'email', required: true },
            { id: 'ville_pays', label: 'Ville et Pays', type: 'text', required: true },
          ],
        },
        {
          id: 'sec_dossier_programme',
          title: 'Profil, Objectifs & Motivations',
          fields: [
            { id: 'profil_candidat', label: 'Profil du candidat (Étudiant, Entrepreneur, Porteur de projet...)', type: 'text', required: true },
            { id: 'situation_actuelle', label: 'Situation actuelle ou stade de votre projet', type: 'textarea', required: true },
            { id: 'objectifs', label: 'Objectifs attendus en participant au programme', type: 'textarea', required: true },
            { id: 'motivations', label: 'Pourquoi votre candidature devrait-elle être retenue ?', type: 'textarea', required: true },
          ],
        },
      ],
      documents: [
        { id: 'doc_programme', name: 'Document de présentation / CV / Note conceptuelle', description: 'Pièces demandées dans le cadre du programme.', required: false, allowedFormats: ['pdf', 'doc', 'docx', 'jpg', 'jpeg', 'png'], maxSizeMb: 10, maxFiles: 3 },
      ],
    },
  },

  // ============================================================================
  // E. ENTREPRISES ET SERVICES (Modèles 16 à 19)
  // ============================================================================
  {
    id: 'tpl_inscription_clients',
    categoryId: 'cat_entreprises',
    name: 'Inscription de clients',
    slug: 'inscription-clients',
    description: 'Fiche d’ouverture de compte client (particulier ou entreprise) avec coordonnées complètes et expression du besoin ou service recherché.',
    thumbnail: 'Briefcase',
    version: 1,
    isActive: true,
    createdAt: nowIso,
    updatedAt: nowIso,
    customizationSchema: [
      { key: 'organizationName', label: "Nom de l'entreprise", type: 'text', required: true },
      { key: 'organizationLogo', label: "Logo de l'entreprise", type: 'logo', required: false },
      { key: 'operationTitle', label: 'Titre du formulaire client', type: 'text', placeholder: 'Ex: Fiche d’Enregistrement Nouveau Client & Demande de Service', required: true },
      { key: 'description', label: 'Présentation de vos services et délais de prise en charge', type: 'textarea', required: true },
      { key: 'contactEmail', label: 'E-mail du service commercial', type: 'email', required: true },
      { key: 'contactPhone', label: 'Téléphone service client', type: 'tel', required: false },
      { key: 'confirmationMessage', label: 'Message de confirmation', type: 'textarea', defaultValue: 'Merci ! Votre fiche client a bien été enregistrée. Un conseiller vous contactera dans les plus brefs délais.', required: false },
    ],
    configuration: {
      statuses: BUSINESS_STATUSES,
      defaultConfirmationMessage: 'Votre inscription client a bien été prise en compte.',
      sections: [
        {
          id: 'sec_client',
          title: 'Identification du client & Besoin',
          fields: [
            { id: 'nom_raison_sociale', label: 'Nom complet ou Raison sociale', type: 'text', required: true },
            { id: 'type_client', label: 'Type de client', type: 'radio', options: ['Particulier', 'Entreprise / Organisation'], required: true },
            { id: 'telephone', label: 'Téléphone', type: 'tel', required: true },
            { id: 'email', label: 'Adresse e-mail', type: 'email', required: true },
            { id: 'adresse', label: 'Adresse', type: 'text', required: true },
            { id: 'ville', label: 'Ville', type: 'text', required: true },
            { id: 'pays', label: 'Pays', type: 'text', required: true },
            { id: 'besoin_service', label: 'Besoin ou service recherché', type: 'textarea', placeholder: 'Décrivez votre besoin afin que nous préparions une proposition adaptée...', required: true },
          ],
        },
      ],
      documents: [],
    },
  },

  {
    id: 'tpl_ouverture_dossier',
    categoryId: 'cat_entreprises',
    name: 'Ouverture de dossier',
    slug: 'ouverture-dossier',
    description: 'Formulaire d’ouverture de dossier administratif, juridique, immobilier, financier ou médical avec collecte sécurisée des pièces justificatives.',
    thumbnail: 'FolderOpen',
    version: 1,
    isActive: true,
    createdAt: nowIso,
    updatedAt: nowIso,
    customizationSchema: [
      { key: 'organizationName', label: 'Nom du cabinet, étude ou structure', type: 'text', required: true },
      { key: 'organizationLogo', label: 'Logo', type: 'logo', required: false },
      { key: 'operationTitle', label: "Titre du formulaire d'ouverture de dossier", type: 'text', placeholder: 'Ex: Demande d’Ouverture de Dossier Administratif', required: true },
      { key: 'description', label: 'Instructions et liste des pièces à fournir', type: 'textarea', required: true },
      { key: 'contactEmail', label: 'E-mail de suivi des dossiers', type: 'email', required: true },
      { key: 'confirmationMessage', label: 'Message de confirmation', type: 'textarea', defaultValue: 'Votre demande d’ouverture de dossier a été enregistrée. Veuillez conserver votre numéro de référence.', required: false },
    ],
    configuration: {
      statuses: BUSINESS_STATUSES,
      defaultConfirmationMessage: 'Votre dossier a été ouvert et enregistré avec succès.',
      sections: [
        {
          id: 'sec_demandeur',
          title: 'Identité du demandeur & Coordonnées',
          fields: [
            { id: 'nom', label: 'Nom', type: 'text', required: true },
            { id: 'prenoms', label: 'Prénom(s)', type: 'text', required: true },
            { id: 'telephone', label: 'Téléphone', type: 'tel', required: true },
            { id: 'email', label: 'Adresse e-mail', type: 'email', required: true },
            { id: 'adresse', label: 'Adresse complète', type: 'text', required: true },
          ],
        },
        {
          id: 'sec_demande',
          title: 'Objet du dossier',
          fields: [
            { id: 'type_dossier', label: 'Type de dossier', type: 'text', placeholder: 'Ex: Dossier administratif, sinistre, contrat, contentieux...', required: true },
            { id: 'description_demande', label: 'Description détaillée de la demande', type: 'textarea', required: true },
            { id: 'references_eventuelles', label: 'Références éventuelles (N° client, police, contrat...)', type: 'text', required: false },
          ],
        },
      ],
      documents: [
        { id: 'doc_justificatifs', name: 'Pièces justificatives nécessaires à l’étude du dossier', description: 'Pièce d’identité, justificatifs, contrats ou documents de référence.', required: true, allowedFormats: ['pdf', 'jpg', 'jpeg', 'png', 'doc', 'docx'], maxSizeMb: 10, maxFiles: 5 },
      ],
    },
  },

  {
    id: 'tpl_demande_partenariat',
    categoryId: 'cat_entreprises',
    name: 'Demande de partenariat',
    slug: 'demande-partenariat',
    description: 'Réceptionnez des propositions de partenariat commercial, institutionnel ou technique avec présentation de l’organisation et plaquette.',
    thumbnail: 'Handshake',
    version: 1,
    isActive: true,
    createdAt: nowIso,
    updatedAt: nowIso,
    customizationSchema: [
      { key: 'organizationName', label: "Nom de votre organisation / entreprise", type: 'text', required: true },
      { key: 'organizationLogo', label: 'Logo', type: 'logo', required: false },
      { key: 'operationTitle', label: 'Titre de l’espace partenariat', type: 'text', placeholder: 'Ex: Devenir Partenaire Officiel — Proposition de Collaboration', required: true },
      { key: 'description', label: 'Axes de partenariat recherchés', type: 'textarea', required: true },
      { key: 'contactEmail', label: 'E-mail relations partenaires', type: 'email', required: true },
      { key: 'confirmationMessage', label: 'Message de confirmation', type: 'textarea', defaultValue: 'Votre proposition de partenariat a bien été transmise à notre direction.', required: false },
    ],
    configuration: {
      statuses: BUSINESS_STATUSES,
      defaultConfirmationMessage: 'Votre demande de partenariat a bien été enregistrée.',
      sections: [
        {
          id: 'sec_org',
          title: "Présentation de l'organisation partenaire",
          fields: [
            { id: 'nom_organisation', label: "Nom de l'organisation / Entreprise", type: 'text', required: true },
            { id: 'secteur_activite', label: "Secteur d'activité", type: 'text', required: true },
            { id: 'adresse', label: 'Siège social / Ville / Pays', type: 'text', required: true },
            { id: 'representant', label: 'Nom et fonction du représentant', type: 'text', required: true },
            { id: 'telephone', label: 'Téléphone direct', type: 'tel', required: true },
            { id: 'email', label: 'Adresse e-mail professionnelle', type: 'email', required: true },
          ],
        },
        {
          id: 'sec_partenariat',
          title: 'Détails de la proposition de partenariat',
          fields: [
            { id: 'nature_partenariat', label: 'Nature du partenariat proposé', type: 'select', options: ['Partenariat commercial', 'Partenariat technique / technologique', 'Sponsoring / Événementiel', 'Partenariat institutionnel / ONG', 'Distribution / Apport d’affaires', 'Autre'], required: true },
            { id: 'proposition', label: 'Présentation détaillée de votre proposition et des synergies', type: 'textarea', required: true },
          ],
        },
      ],
      documents: [
        { id: 'doc_presentation', name: 'Plaquette ou dossier de présentation (facultatif)', description: 'Présentation de votre structure ou offre de partenariat.', required: false, allowedFormats: ['pdf', 'doc', 'docx', 'jpg', 'png'], maxSizeMb: 10, maxFiles: 2 },
      ],
    },
  },

  {
    id: 'tpl_inscription_fournisseurs',
    categoryId: 'cat_entreprises',
    name: 'Inscription de fournisseurs',
    slug: 'inscription-fournisseurs',
    description: 'Homologation et référencement de fournisseurs et prestataires avec identifiant légal (IFU/RCCM), catalogue de services et pièces administratives.',
    thumbnail: 'Truck',
    version: 1,
    isActive: true,
    createdAt: nowIso,
    updatedAt: nowIso,
    customizationSchema: [
      { key: 'organizationName', label: "Nom de l'entreprise ou institution acheteuse", type: 'text', required: true },
      { key: 'organizationLogo', label: 'Logo', type: 'logo', required: false },
      { key: 'operationTitle', label: "Titre de l'appel à référencement fournisseurs", type: 'text', placeholder: 'Ex: Campagne d’Homologation des Fournisseurs & Prestataires Agréés', required: true },
      { key: 'description', label: "Domaines d'achats concernés et pièces administratives exigées", type: 'textarea', required: true },
      { key: 'closesAt', label: 'Date limite de dépôt des dossiers', type: 'date', required: false },
      { key: 'contactEmail', label: 'E-mail de la direction des achats', type: 'email', required: true },
      { key: 'confirmationMessage', label: 'Message de confirmation', type: 'textarea', defaultValue: 'Votre dossier d’homologation fournisseur a été enregistré par notre service des achats.', required: false },
    ],
    configuration: {
      statuses: BUSINESS_STATUSES,
      defaultConfirmationMessage: 'Votre dossier de référencement fournisseur a été transmis avec succès.',
      sections: [
        {
          id: 'sec_entreprise',
          title: 'Identification légale & Coordonnées',
          fields: [
            { id: 'raison_sociale', label: 'Raison sociale de l’entreprise', type: 'text', required: true },
            { id: 'identifiant_entreprise', label: "Identifiant légal (RCCM / IFU / SIRET) si applicable", type: 'text', required: false },
            { id: 'secteur_activite', label: "Secteur d'activité principal", type: 'text', required: true },
            { id: 'representant', label: 'Personne de contact et fonction', type: 'text', required: true },
            { id: 'telephone', label: 'Téléphone', type: 'tel', required: true },
            { id: 'email', label: 'Adresse e-mail officielle', type: 'email', required: true },
            { id: 'adresse', label: 'Adresse géographique complète', type: 'text', required: true },
          ],
        },
        {
          id: 'sec_offre',
          title: 'Produits, Services & Références',
          fields: [
            { id: 'produits_services', label: 'Produits ou services proposés', type: 'textarea', required: true },
            { id: 'references_clients', label: 'Principales références clients et marchés exécutés', type: 'textarea', required: true },
          ],
        },
      ],
      documents: [
        { id: 'doc_admin_fournisseur', name: 'Documents administratifs et commerciaux (RCCM, IFU, Catalogue, RIB...)', description: 'Joignez vos pièces légales et votre brochure commerciale.', required: true, allowedFormats: ['pdf', 'jpg', 'jpeg', 'png', 'doc', 'docx'], maxSizeMb: 10, maxFiles: 5 },
      ],
    },
  },
];

function escapeXml(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function createBannerSvgDataUri(
  title: string,
  badge: string,
  c1: string,
  c2: string,
  accent: string,
  slogan = 'Créez et gérez vos formulaires professionnels en quelques clics sur Simplify'
): string {
  const safeTitle = escapeXml(title);
  const safeBadge = escapeXml(badge.toUpperCase());
  const safeSlogan = escapeXml(slogan);
  const titleFontSize = title.length > 32 ? 23 : title.length > 24 ? 27 : 31;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 320" width="800" height="320" preserveAspectRatio="xMidYMid meet">
    <defs>
      <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="${c1}" />
        <stop offset="100%" stop-color="${c2}" />
      </linearGradient>
      <linearGradient id="glow" x1="0%" y1="0%" x2="100%" y2="0%">
        <stop offset="0%" stop-color="${accent}" stop-opacity="0.28" />
        <stop offset="100%" stop-color="#ffffff" stop-opacity="0.04" />
      </linearGradient>
    </defs>
    <rect width="800" height="320" fill="url(#bg)" />
    <circle cx="110" cy="60" r="150" fill="url(#glow)" />
    <circle cx="690" cy="260" r="160" fill="${accent}" fill-opacity="0.14" />
    <path d="M0,260 Q260,210 520,265 T800,235 L800,320 L0,320 Z" fill="#ffffff" fill-opacity="0.06" />

    <!-- Top Campaign Pill Centered: Formulaire réalisé par Simplify -->
    <rect x="205" y="28" rx="17" ry="17" width="390" height="34" fill="#ffffff" fill-opacity="0.16" stroke="${accent}" stroke-opacity="0.6" stroke-width="1.2" />
    <text x="400" y="50" text-anchor="middle" font-family="Inter, system-ui, sans-serif" font-size="13" font-weight="800" fill="#ffffff" letter-spacing="1.2">✨ FORMULAIRE RÉALISÉ PAR SIMPLIFY</text>

    <!-- Category Subtitle Centered -->
    <text x="400" y="96" text-anchor="middle" font-family="Inter, system-ui, sans-serif" font-size="13" font-weight="700" fill="${accent}" letter-spacing="1.8">${safeBadge}</text>

    <!-- Main Form/Template Title Centered -->
    <text x="400" y="152" text-anchor="middle" font-family="Inter, system-ui, sans-serif" font-size="${titleFontSize}" font-weight="800" fill="#ffffff">${safeTitle}</text>

    <!-- Accent Divider Centered -->
    <rect x="352" y="176" rx="3" ry="3" width="96" height="5" fill="${accent}" />

    <!-- Motivating Simplify Campaign Slogan Centered -->
    <text x="400" y="216" text-anchor="middle" font-family="Inter, system-ui, sans-serif" font-size="14" font-weight="600" fill="#f1f5f9">${safeSlogan}</text>
    <text x="400" y="246" text-anchor="middle" font-family="Inter, system-ui, sans-serif" font-size="12.5" font-weight="500" fill="#cbd5e1">Dépôt de dossier 100 % en ligne, rapide et sécurisé • Découvrez Simplify</text>
  </svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

const CATEGORY_BANNER_PALETTES: Record<
  string,
  { badge: string; c1: string; c2: string; accent: string; slogan: string }
> = {
  cat_recrutement: {
    badge: 'Recrutement & Carrières',
    c1: '#0f172a',
    c2: '#1e3a8a',
    accent: '#38bdf8',
    slogan: 'Recrutez les meilleurs talents et recevez vos dossiers en 1 clic avec Simplify',
  },
  cat_education: {
    badge: 'Éducation & Formation',
    c1: '#064e3b',
    c2: '#0f766e',
    accent: '#34d399',
    slogan: 'Digitalisez vos inscriptions scolaires, universitaires et formations avec Simplify',
  },
  cat_evenements: {
    badge: 'Événements & Rencontres',
    c1: '#311042',
    c2: '#6d28d9',
    accent: '#f472b6',
    slogan: 'Organisez et gérez toutes vos inscriptions d’événements facilement sur Simplify',
  },
  cat_associations: {
    badge: 'Associations & Programmes',
    c1: '#7c2d12',
    c2: '#b45309',
    accent: '#fbbf24',
    slogan: 'Simplifiez les adhésions et appels à candidatures de votre organisation avec Simplify',
  },
  cat_entreprises: {
    badge: 'Entreprises & Partenariats',
    c1: '#1e1b4b',
    c2: '#3730a3',
    accent: '#818cf8',
    slogan: 'Accélérez l’ouverture de dossiers clients et partenaires grâce à Simplify',
  },
};

export function getTemplateDefaultBanner(tpl?: Partial<FormTemplate> | null): string {
  if (
    tpl?.bannerImage &&
    !tpl.bannerImage.includes('&AMP;') &&
    !tpl.bannerImage.includes('viewBox%3D%220%200%201200%20320%22')
  ) {
    return tpl.bannerImage;
  }
  const pal =
    CATEGORY_BANNER_PALETTES[tpl?.categoryId || 'cat_recrutement'] ||
    CATEGORY_BANNER_PALETTES.cat_recrutement;
  return createBannerSvgDataUri(
    tpl?.name || 'Formulaire Officiel',
    pal.badge,
    pal.c1,
    pal.c2,
    pal.accent,
    pal.slogan
  );
}

export const PRESET_FORM_BANNERS: Array<{ id: string; label: string; url: string }> = [
  {
    id: 'preset_recrutement',
    label: 'Recrutement & Talents (Bleu Nuit)',
    url: createBannerSvgDataUri(
      'Recrutement & Candidatures',
      'Ressources Humaines',
      '#0f172a',
      '#1d4ed8',
      '#38bdf8',
      'Recrutez les meilleurs talents et recevez vos dossiers en 1 clic avec Simplify'
    ),
  },
  {
    id: 'preset_education',
    label: 'Académique & Formation (Émeraude)',
    url: createBannerSvgDataUri(
      'Inscriptions & Admissions',
      'Éducation & Formation',
      '#064e3b',
      '#047857',
      '#34d399',
      'Digitalisez vos inscriptions scolaires, universitaires et formations avec Simplify'
    ),
  },
  {
    id: 'preset_evenement',
    label: 'Conférence & Événement (Violet Royal)',
    url: createBannerSvgDataUri(
      'Inscription Officielle',
      'Événement & Séminaire',
      '#2e1065',
      '#6d28d9',
      '#f472b6',
      'Organisez et gérez toutes vos inscriptions d’événements facilement sur Simplify'
    ),
  },
  {
    id: 'preset_association',
    label: 'Association & Impact (Ambre)',
    url: createBannerSvgDataUri(
      'Adhésion & Engagement',
      'Organisation & ONG',
      '#78350f',
      '#d97706',
      '#fde047',
      'Simplifiez les adhésions et appels à candidatures de votre organisation avec Simplify'
    ),
  },
  {
    id: 'preset_entreprise',
    label: 'Corporate & Services (Indigo)',
    url: createBannerSvgDataUri(
      'Portail Partenaires & Clients',
      'Entreprises & Services',
      '#1e1b4b',
      '#4338ca',
      '#a5b4fc',
      'Accélérez l’ouverture de dossiers clients et partenaires grâce à Simplify'
    ),
  },
  {
    id: 'preset_moderne',
    label: 'Institutionnel Moderne (Ardoise & Or)',
    url: createBannerSvgDataUri(
      'Dépôt de Dossier en Ligne',
      'Portail Officiel',
      '#18181b',
      '#3f3f46',
      '#f59e0b',
      'Créez vos formulaires intelligents et collectez vos dossiers avec Simplify'
    ),
  },
];

// Attach default bannerImage to all 19 initial templates
for (const tpl of INITIAL_FORM_TEMPLATES) {
  tpl.bannerImage = getTemplateDefaultBanner(tpl);
  tpl.configuration.bannerImage = tpl.bannerImage;
}


