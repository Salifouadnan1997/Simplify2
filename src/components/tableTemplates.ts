export interface TableTemplate {
  id: string;
  name: string;
  description: string;
  icon: string;
  headers: string[];
  rows: string[][];
  colWidths: number[];
  styles: {
    themeColor: string;
    headerBg: string;
    textColor: string;
    borderColor: string;
  };
}

export const TABLE_TEMPLATES: TableTemplate[] = [
  {
    id: "simple",
    name: "Grille Simple (3x3)",
    description: "Vide pour données manuelles",
    icon: "Grid",
    headers: ["Colonne A", "Colonne B", "Colonne C"],
    rows: [
      ["", "", ""],
      ["", "", ""],
      ["", "", ""]
    ],
    colWidths: [150, 150, 150],
    styles: { themeColor: "#4f46e5", headerBg: "#f1f5f9", textColor: "#1e293b", borderColor: "#e2e8f0" }
  },
  {
    id: "facture",
    name: "Facture & Devis Pro",
    description: "Formule Produit (Qté * P.U.) + Total",
    icon: "FileSpreadsheet",
    headers: ["Désignation", "Qté", "P.U. (€)", "Total (€)"],
    rows: [
      ["Prestation Web", "10", "150", "=B2*C2"],
      ["Design UI/UX", "5", "120", "=B3*C3"],
      ["Total Général", "", "", "=SUM(D2:D3)"]
    ],
    colWidths: [180, 60, 90, 110],
    styles: { themeColor: "#059669", headerBg: "#ecfdf5", textColor: "#065f46", borderColor: "#a7f3d0" }
  },
  {
    id: "budget",
    name: "Suivi Budget & Écarts",
    description: "Auto-calcul Prévu vs Réel",
    icon: "Sliders",
    headers: ["Catégorie", "Prévu (€)", "Réel (€)", "Écart (€)"],
    rows: [
      ["Hébergement", "500", "450", "=B2-C2"],
      ["Marketing", "1200", "1350", "=B3-C3"],
      ["Total", "=SUM(B2:B3)", "=SUM(C2:C3)", "=B4-C4"]
    ],
    colWidths: [150, 90, 90, 110],
    styles: { themeColor: "#3b82f6", headerBg: "#eff6ff", textColor: "#1e3a8a", borderColor: "#bfdbfe" }
  },
  {
    id: "presence",
    name: "Feuille de Présence",
    description: "Registre journalier de présence",
    icon: "Users",
    headers: ["Nom", "Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi"],
    rows: [
      ["Jean Dupont", "P", "P", "A", "P", "P"],
      ["Marie Curie", "P", "P", "P", "P", "A"],
      ["Total Présents", "=COUNTIF(B2:B3, \"P\")", "=COUNTIF(C2:C3, \"P\")", "=COUNTIF(D2:D3, \"P\")", "=COUNTIF(E2:E3, \"P\")", "=COUNTIF(F2:F3, \"P\")"]
    ],
    colWidths: [120, 70, 70, 70, 70, 70],
    styles: { themeColor: "#8b5cf6", headerBg: "#f5f3ff", textColor: "#4c1d95", borderColor: "#ddd6fe" }
  },
  {
    id: "planning",
    name: "Planning Hebdomadaire",
    description: "Organisation des tâches par jour",
    icon: "Calendar",
    headers: ["Heure", "Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi"],
    rows: [
      ["09:00", "Réunion Equipe", "Développement", "Client A", "Support", "Marketing"],
      ["12:00", "Déjeuner", "Déjeuner", "Déjeuner", "Déjeuner", "Déjeuner"],
      ["14:00", "Développement", "Design", "Réunion B", "Tests", "Review"]
    ],
    colWidths: [80, 120, 120, 120, 120, 120],
    styles: { themeColor: "#f59e0b", headerBg: "#fffbeb", textColor: "#b45309", borderColor: "#fde68a" }
  },
  {
    id: "inventaire",
    name: "Inventaire Stock",
    description: "Suivi des quantités et valeurs",
    icon: "Archive",
    headers: ["Article", "Stock Initial", "Entrées", "Sorties", "Stock Final", "Valeur Totale"],
    rows: [
      ["PC Portable", "50", "20", "15", "=B2+C2-D2", "=E2*1200"],
      ["Écran 27\"", "120", "0", "40", "=B3+C3-D3", "=E3*350"],
      ["Clavier", "300", "100", "150", "=B4+C4-D4", "=E4*45"]
    ],
    colWidths: [140, 90, 80, 80, 90, 110],
    styles: { themeColor: "#10b981", headerBg: "#ecfdf5", textColor: "#047857", borderColor: "#a7f3d0" }
  },
  {
    id: "evaluation",
    name: "Grille d'Évaluation",
    description: "Notation et moyenne (avec poids)",
    icon: "GraduationCap",
    headers: ["Critère", "Note /10", "Coefficient", "Note Pondérée"],
    rows: [
      ["Qualité technique", "8", "3", "=B2*C2"],
      ["Respect délais", "9", "2", "=B3*C3"],
      ["Communication", "7", "1", "=B4*C4"],
      ["Moyenne", "", "=SUM(C2:C4)", "=SUM(D2:D4)/C5"]
    ],
    colWidths: [160, 80, 100, 120],
    styles: { themeColor: "#6366f1", headerBg: "#eef2ff", textColor: "#4338ca", borderColor: "#c7d2fe" }
  },
  {
    id: "cahier_charges",
    name: "Exigences Projet",
    description: "Suivi des exigences et statuts",
    icon: "ClipboardList",
    headers: ["ID", "Description de l'exigence", "Priorité", "Statut", "Assigné à"],
    rows: [
      ["REQ-01", "Connexion utilisateur", "Haute", "En cours", "Alice"],
      ["REQ-02", "Export PDF", "Moyenne", "À faire", "Bob"],
      ["REQ-03", "Design responsive", "Haute", "Terminé", "Charlie"]
    ],
    colWidths: [70, 220, 80, 90, 100],
    styles: { themeColor: "#14b8a6", headerBg: "#f0fdfa", textColor: "#0f766e", borderColor: "#99f6e4" }
  },
  {
    id: "crm",
    name: "Suivi Clients (CRM)",
    description: "Contacts et prospection",
    icon: "Briefcase",
    headers: ["Client", "Contact", "Email", "Phase", "Probabilité (%)"],
    rows: [
      ["TechCorp", "M. Dupont", "dupont@techcorp.fr", "Négociation", "75"],
      ["GlobalNet", "Mme Martin", "martin@globalnet.com", "Devis envoyé", "40"],
      ["InnovApp", "L. Bernard", "lbernard@innovapp.co", "Premier contact", "15"]
    ],
    colWidths: [120, 120, 160, 110, 110],
    styles: { themeColor: "#f43f5e", headerBg: "#fff1f2", textColor: "#be123c", borderColor: "#fecdd3" }
  },
  {
    id: "todo",
    name: "Liste de Tâches Avancée",
    description: "Tâches, dates et progression",
    icon: "CheckSquare",
    headers: ["Tâche", "Début", "Échéance", "Progression (%)", "Statut"],
    rows: [
      ["Maquette UI", "01/08", "10/08", "100", "Terminé"],
      ["Développement", "11/08", "25/08", "45", "En cours"],
      ["Tests", "26/08", "30/08", "0", "À faire"]
    ],
    colWidths: [180, 80, 80, 120, 100],
    styles: { themeColor: "#0ea5e9", headerBg: "#f0f9ff", textColor: "#0369a1", borderColor: "#bae6fd" }
  },
  {
    id: "marketing",
    name: "Campagne Marketing",
    description: "Suivi ROI et budget ads",
    icon: "TrendingUp",
    headers: ["Canal", "Dépenses (€)", "Clics", "Conversions", "Coût/Conv (€)"],
    rows: [
      ["Google Ads", "500", "1200", "45", "=B2/D2"],
      ["Facebook", "300", "850", "20", "=B3/D3"],
      ["LinkedIn", "400", "300", "15", "=B4/D4"],
      ["Total", "=SUM(B2:B4)", "=SUM(C2:C4)", "=SUM(D2:D4)", "=B5/D5"]
    ],
    colWidths: [110, 100, 80, 100, 110],
    styles: { themeColor: "#eab308", headerBg: "#fefce8", textColor: "#a16207", borderColor: "#fef08a" }
  },
  {
    id: "recette",
    name: "Fiche Recette de Cuisine",
    description: "Ingrédients et quantités",
    icon: "Coffee",
    headers: ["Ingrédient", "Quantité", "Unité", "Prix unitaire (€)", "Coût (€)"],
    rows: [
      ["Farine", "500", "g", "0.002", "=B2*D2"],
      ["Oeufs", "4", "p", "0.3", "=B3*D3"],
      ["Beurre", "200", "g", "0.01", "=B4*D4"],
      ["Total", "", "", "", "=SUM(E2:E4)"]
    ],
    colWidths: [160, 80, 70, 130, 90],
    styles: { themeColor: "#d946ef", headerBg: "#fdf4ff", textColor: "#a21caf", borderColor: "#f5d0fe" }
  },
  {
    id: "horaires",
    name: "Relevé d'Heures",
    description: "Heures travaillées et taux horaire",
    icon: "Clock",
    headers: ["Date", "Heure Début", "Heure Fin", "Total Heures", "Montant (€)"],
    rows: [
      ["12/08/26", "09:00", "17:00", "8", "=D2*25"],
      ["13/08/26", "09:30", "18:30", "8", "=D3*25"],
      ["Total", "", "", "=SUM(D2:D3)", "=SUM(E2:E3)"]
    ],
    colWidths: [90, 100, 100, 100, 100],
    styles: { themeColor: "#64748b", headerBg: "#f8fafc", textColor: "#334155", borderColor: "#e2e8f0" }
  },
  {
    id: "comparatif",
    name: "Tableau Comparatif",
    description: "Comparaison de produits ou offres",
    icon: "GitCompare",
    headers: ["Critère", "Produit A", "Produit B", "Produit C"],
    rows: [
      ["Prix", "199 €", "149 €", "299 €"],
      ["Qualité", "⭐⭐⭐⭐", "⭐⭐⭐", "⭐⭐⭐⭐⭐"],
      ["Garantie", "1 an", "1 an", "3 ans"],
      ["Recommandation", "Bon compromis", "Budget", "Premium"]
    ],
    colWidths: [140, 120, 120, 120],
    styles: { themeColor: "#0284c7", headerBg: "#f0f9ff", textColor: "#075985", borderColor: "#bae6fd" }
  },
  {
    id: "risques",
    name: "Matrice des Risques",
    description: "Gestion de projet",
    icon: "AlertTriangle",
    headers: ["Risque", "Probabilité (1-5)", "Impact (1-5)", "Criticité", "Action"],
    rows: [
      ["Retard livraison", "3", "4", "=B2*C2", "Renfort équipe"],
      ["Dépassement budget", "2", "5", "=B3*C3", "Suivi hebdo"],
      ["Bug critique prod", "1", "5", "=B4*C4", "Tests poussés"]
    ],
    colWidths: [160, 130, 110, 90, 140],
    styles: { themeColor: "#dc2626", headerBg: "#fef2f2", textColor: "#991b1b", borderColor: "#fecaca" }
  },
  {
    id: "nutrition",
    name: "Suivi Nutritionnel",
    description: "Macros et calories",
    icon: "Apple",
    headers: ["Repas", "Calories (kcal)", "Protéines (g)", "Glucides (g)", "Lipides (g)"],
    rows: [
      ["Petit-déjeuner", "350", "15", "45", "12"],
      ["Déjeuner", "650", "35", "70", "20"],
      ["Dîner", "400", "30", "30", "15"],
      ["Total", "=SUM(B2:B4)", "=SUM(C2:C4)", "=SUM(D2:D4)", "=SUM(E2:E4)"]
    ],
    colWidths: [130, 110, 110, 110, 100],
    styles: { themeColor: "#84cc16", headerBg: "#f7fee7", textColor: "#4d7c0f", borderColor: "#d9f99d" }
  },
  {
    id: "logistique",
    name: "Suivi de Livraison",
    description: "Expéditions et transport",
    icon: "Truck",
    headers: ["N° Commande", "Destinataire", "Transporteur", "Statut", "Date prévue"],
    rows: [
      ["CMD-1029", "Entreprise X", "Chronopost", "En transit", "15/09"],
      ["CMD-1030", "Client Y", "Colissimo", "Livré", "13/09"],
      ["CMD-1031", "Boutique Z", "DHL", "Préparation", "17/09"]
    ],
    colWidths: [110, 130, 120, 110, 100],
    styles: { themeColor: "#0f766e", headerBg: "#f0fdfa", textColor: "#115e59", borderColor: "#ccfbf1" }
  },
  {
    id: "event",
    name: "Organisation Événement",
    description: "Logistique et prestataires",
    icon: "PartyPopper",
    headers: ["Poste", "Prestataire", "Contact", "Coût Prévu", "Acompte Payé"],
    rows: [
      ["Salle", "Domaine des Chênes", "0123456789", "1500", "500"],
      ["Traiteur", "Délices & Co", "9876543210", "2500", "1000"],
      ["DJ / Musique", "Animation Plus", "0654321987", "800", "200"],
      ["Total", "", "", "=SUM(D2:D4)", "=SUM(E2:E4)"]
    ],
    colWidths: [130, 160, 110, 100, 110],
    styles: { themeColor: "#c026d3", headerBg: "#fdf4ff", textColor: "#86198f", borderColor: "#fae8ff" }
  },
  {
    id: "formation",
    name: "Plan de Formation",
    description: "Suivi des compétences",
    icon: "BookOpen",
    headers: ["Module", "Formateur", "Durée (h)", "Dates", "Participants"],
    rows: [
      ["Sécurité Informatique", "L. Dubois", "4", "10/10", "15"],
      ["Gestion du stress", "M. Leroy", "7", "15/10", "8"],
      ["Nouveau CRM", "S. Martin", "3", "20/10", "25"]
    ],
    colWidths: [160, 120, 80, 80, 100],
    styles: { themeColor: "#0284c7", headerBg: "#f0f9ff", textColor: "#075985", borderColor: "#bae6fd" }
  },
  {
    id: "notes",
    name: "Notes de Frais",
    description: "Remboursements collaborateurs",
    icon: "Receipt",
    headers: ["Date", "Description", "Catégorie", "Montant HT", "TVA", "Montant TTC"],
    rows: [
      ["02/11", "Taxi Aéroport", "Transport", "45", "4.5", "=D2+E2"],
      ["03/11", "Repas Client", "Restauration", "80", "16", "=D3+E3"],
      ["Total", "", "", "=SUM(D2:D3)", "=SUM(E2:E3)", "=SUM(F2:F3)"]
    ],
    colWidths: [70, 140, 110, 90, 80, 90],
    styles: { themeColor: "#475569", headerBg: "#f8fafc", textColor: "#1e293b", borderColor: "#cbd5e1" }
  }
];
