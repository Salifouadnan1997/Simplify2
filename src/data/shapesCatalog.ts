export interface ShapeItem {
  name: string;
  type: string;
  category?: string;
  svg: string;
}

// 1. Formes Géométriques de Base & Polygones (Fond blanc #ffffff, bordure nette #0f172a, épaisseur 1.5)
export const geometricShapes: ShapeItem[] = [
  {
    name: "Correcteur Blanc / Masquage",
    type: "geo-whiteout",
    category: "Correcteur",
    svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><rect x="2" y="2" width="96" height="96" rx="4" ry="4" fill="#ffffff" stroke="#94a3b8" stroke-width="1.5" stroke-dasharray="4 3" /></svg>`
  },
  {
    name: "Carré Parfait",
    type: "geo-square",
    category: "Géométrie",
    svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><rect x="2" y="2" width="96" height="96" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" stroke-linejoin="round" /></svg>`
  },
  {
    name: "Carré Arrondi",
    type: "geo-square-rounded",
    category: "Géométrie",
    svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><rect x="2" y="2" width="96" height="96" rx="14" ry="14" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" stroke-linejoin="round" /></svg>`
  },
  {
    name: "Rectangle Standard",
    type: "geo-rect",
    category: "Géométrie",
    svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><rect x="2" y="2" width="96" height="96" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" stroke-linejoin="round" /></svg>`
  },
  {
    name: "Rectangle Arrondi",
    type: "geo-rect-rounded",
    category: "Géométrie",
    svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><rect x="2" y="2" width="96" height="96" rx="12" ry="12" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" stroke-linejoin="round" /></svg>`
  },
  {
    name: "Rectangle Étroit",
    type: "geo-rect-narrow",
    category: "Géométrie",
    svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><rect x="2" y="2" width="96" height="96" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" stroke-linejoin="round" /></svg>`
  },
  {
    name: "Cercle Parfait",
    type: "geo-circle",
    category: "Géométrie",
    svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><circle cx="50" cy="50" r="48" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" /></svg>`
  },
  {
    name: "Ovale Horizontal",
    type: "geo-oval",
    category: "Géométrie",
    svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><ellipse cx="50" cy="50" rx="48" ry="32" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" /></svg>`
  },
  {
    name: "Anneau / Donut",
    type: "geo-ring",
    category: "Géométrie",
    svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><path d="M 50,2 A 48,48 0 1,0 50,98 A 48,48 0 1,0 50,2 M 50,26 A 24,24 0 1,1 50,74 A 24,24 0 1,1 50,26 Z" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" fill-rule="evenodd" /></svg>`
  },
  {
    name: "Demi-Cercle",
    type: "geo-semicircle",
    category: "Géométrie",
    svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><path d="M 2,80 A 48,48 0 0,1 98,80 Z" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" stroke-linejoin="round" /></svg>`
  },
  {
    name: "Quart de Cercle",
    type: "geo-quarter-circle",
    category: "Géométrie",
    svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><path d="M 5,95 L 5,5 A 90,90 0 0,1 95,95 Z" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" stroke-linejoin="round" /></svg>`
  },
  {
    name: "Triangle Équilatéral",
    type: "geo-triangle-equilateral",
    category: "Géométrie",
    svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><polygon points="50,4 96,94 4,94" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" stroke-linejoin="round" /></svg>`
  },
  {
    name: "Triangle Rectangle",
    type: "geo-triangle-right",
    category: "Géométrie",
    svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><polygon points="4,4 96,96 4,96" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" stroke-linejoin="round" /></svg>`
  },
  {
    name: "Triangle Inversé",
    type: "geo-triangle-inv",
    category: "Géométrie",
    svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><polygon points="50,96 96,6 4,6" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" stroke-linejoin="round" /></svg>`
  },
  {
    name: "Losange / Diamant",
    type: "geo-diamond",
    category: "Géométrie",
    svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><polygon points="50,2 98,50 50,98 2,50" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" stroke-linejoin="round" /></svg>`
  },
  {
    name: "Trapèze Isocèle",
    type: "geo-trapezoid",
    category: "Géométrie",
    svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><polygon points="20,6 80,6 98,94 2,94" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" stroke-linejoin="round" /></svg>`
  },
  {
    name: "Trapèze Inversé",
    type: "geo-trapezoid-inv",
    category: "Géométrie",
    svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><polygon points="2,6 98,6 80,94 20,94" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" stroke-linejoin="round" /></svg>`
  },
  {
    name: "Trapèze Rectangle",
    type: "geo-trapezoid-right",
    category: "Géométrie",
    svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><polygon points="2,6 70,6 98,94 2,94" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" stroke-linejoin="round" /></svg>`
  },
  {
    name: "Parallélogramme",
    type: "geo-parallelogram",
    category: "Géométrie",
    svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><polygon points="25,6 98,6 75,94 2,94" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" stroke-linejoin="round" /></svg>`
  },
  {
    name: "Pentagone Régulier",
    type: "geo-pentagon",
    category: "Géométrie",
    svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><polygon points="50,2 98,36 80,96 20,96 2,36" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" stroke-linejoin="round" /></svg>`
  },
  {
    name: "Hexagone Régulier (Pointe)",
    type: "geo-hexagon-reg",
    category: "Géométrie",
    svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><polygon points="50,2 96,25 96,75 50,98 4,75 4,25" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" stroke-linejoin="round" /></svg>`
  },
  {
    name: "Hexagone Plat (Côté)",
    type: "geo-hexagon-flat",
    category: "Géométrie",
    svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><polygon points="25,4 75,4 98,50 75,96 25,96 2,50" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" stroke-linejoin="round" /></svg>`
  },
  {
    name: "Heptagone (7 Côtés)",
    type: "geo-heptagon",
    category: "Géométrie",
    svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><polygon points="50,2 86,18 98,58 76,96 24,96 2,58 14,18" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" stroke-linejoin="round" /></svg>`
  },
  {
    name: "Octogone Régulier",
    type: "geo-octagon",
    category: "Géométrie",
    svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><polygon points="29,2 71,2 98,29 98,71 71,98 29,98 2,71 2,29" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" stroke-linejoin="round" /></svg>`
  },
  {
    name: "Décagone (10 Côtés)",
    type: "geo-decagon",
    category: "Géométrie",
    svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><polygon points="50,2 79,11 98,35 98,65 79,89 50,98 21,89 2,65 2,35 21,11" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" stroke-linejoin="round" /></svg>`
  },
  {
    name: "Dodécagone (12 Côtés)",
    type: "geo-dodecagon",
    category: "Géométrie",
    svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><polygon points="50,2 74,8 92,26 98,50 92,74 74,92 50,98 26,92 8,74 2,50 8,26 26,8" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" stroke-linejoin="round" /></svg>`
  },
  {
    name: "Croix / Signe Plus",
    type: "geo-cross",
    category: "Géométrie",
    svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><polygon points="35,2 65,2 65,35 98,35 98,65 65,65 65,98 35,98 35,65 2,65 2,35 35,35" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" stroke-linejoin="round" /></svg>`
  },
  {
    name: "Croix de Malte",
    type: "geo-maltese-cross",
    category: "Géométrie",
    svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><polygon points="50,35 20,2 2,20 35,50 2,80 20,98 50,65 80,98 98,80 65,50 98,20 80,2" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" stroke-linejoin="round" /></svg>`
  },
  {
    name: "Bouclier Héraldique",
    type: "geo-shield-crest",
    category: "Géométrie",
    svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><path d="M 2,4 L 98,4 L 98,50 C 98,78 50,98 50,98 C 50,98 2,78 2,50 Z" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" stroke-linejoin="round" /></svg>`
  },
  {
    name: "Bouclier Moderne",
    type: "geo-shield-modern",
    category: "Géométrie",
    svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><path d="M 50,2 L 96,20 L 96,55 C 96,80 50,98 50,98 C 50,98 4,80 4,55 L 4,20 Z" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" stroke-linejoin="round" /></svg>`
  },
  {
    name: "Secteur Angulaire (90°)",
    type: "geo-pie",
    category: "Géométrie",
    svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><path d="M 10,90 L 10,10 A 80,80 0 0,1 90,90 Z" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" stroke-linejoin="round" /></svg>`
  },
  {
    name: "Capsule / Pill",
    type: "geo-pill",
    category: "Géométrie",
    svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><rect x="2" y="2" width="96" height="96" rx="48" ry="48" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" stroke-linejoin="round" /></svg>`
  }
];

// 2. Logigrammes & Schémas (ISO/AFNOR - Fond blanc #ffffff, bordure nette #0f172a, épaisseur 1.5)
export const flowchartShapes: ShapeItem[] = [
  {
    name: "Processus / Étape",
    type: "flow-process",
    category: "Logigramme",
    svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><rect x="2" y="2" width="96" height="96" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" stroke-linejoin="round" /></svg>`
  },
  {
    name: "Décision / Condition",
    type: "flow-decision",
    category: "Logigramme",
    svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><polygon points="50,4 98,50 50,96 2,50" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" stroke-linejoin="round" /></svg>`
  },
  {
    name: "Données / Entrée-Sortie",
    type: "flow-io",
    category: "Logigramme",
    svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><polygon points="20,15 98,15 80,85 2,85" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" stroke-linejoin="round" /></svg>`
  },
  {
    name: "Document Imprimé",
    type: "flow-doc",
    category: "Logigramme",
    svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><path d="M 2,10 L 98,10 L 98,75 Q 74,95 50,75 Q 26,55 2,75 Z" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" stroke-linejoin="round" /></svg>`
  },
  {
    name: "Multi-Documents",
    type: "flow-multi-doc",
    category: "Logigramme",
    svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><path d="M 12,5 L 98,5 L 98,65 Q 78,80 55,65 Q 35,50 12,65 Z" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" stroke-linejoin="round" /><path d="M 2,15 L 88,15 L 88,75 Q 68,95 45,75 Q 25,55 2,75 Z" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" stroke-linejoin="round" /></svg>`
  },
  {
    name: "Terminal / Début-Fin",
    type: "flow-terminal",
    category: "Logigramme",
    svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><rect x="2" y="20" width="96" height="60" rx="30" ry="30" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" stroke-linejoin="round" /></svg>`
  },
  {
    name: "Préparation / Init",
    type: "flow-prep",
    category: "Logigramme",
    svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><polygon points="20,15 80,15 98,50 80,85 20,85 2,50" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" stroke-linejoin="round" /></svg>`
  },
  {
    name: "Opération Manuelle",
    type: "flow-manual",
    category: "Logigramme",
    svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><polygon points="2,15 98,5 80,95 20,95" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" stroke-linejoin="round" /></svg>`
  },
  {
    name: "Stockage Données / Disque",
    type: "flow-storage",
    category: "Logigramme",
    svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><path d="M 10,25 C 10,12 90,12 90,25 L 90,75 C 90,88 10,88 10,75 Z" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" stroke-linejoin="round" /><ellipse cx="50" cy="25" rx="40" ry="12" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" /></svg>`
  },
  {
    name: "Fusion / Jonction",
    type: "flow-merge",
    category: "Logigramme",
    svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><polygon points="50,96 98,10 2,10" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" stroke-linejoin="round" /></svg>`
  },
  {
    name: "Extraction / Tri",
    type: "flow-extract",
    category: "Logigramme",
    svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><polygon points="50,4 98,90 2,90" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" stroke-linejoin="round" /></svg>`
  },
  {
    name: "Délai / Attente",
    type: "flow-delay",
    category: "Logigramme",
    svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><path d="M 10,15 L 55,15 A 35,35 0 0,1 55,85 L 10,85 Z" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" stroke-linejoin="round" /></svg>`
  },
  {
    name: "Affichage / Écran",
    type: "flow-display",
    category: "Logigramme",
    svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><path d="M 25,15 L 85,15 C 98,50 98,50 85,85 L 25,85 L 2,50 Z" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" stroke-linejoin="round" /></svg>`
  },
  {
    name: "Boucle / Répétition",
    type: "flow-loop",
    category: "Logigramme",
    svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><polygon points="2,30 20,10 80,10 98,30 98,70 80,90 20,90 2,70" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" stroke-linejoin="round" /></svg>`
  },
  {
    name: "OU Logique (Croix)",
    type: "flow-or",
    category: "Logigramme",
    svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><circle cx="50" cy="50" r="46" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" /><line x1="18" y1="18" x2="82" y2="82" stroke="#0f172a" stroke-width="1.5" /><line x1="82" y1="18" x2="18" y2="82" stroke="#0f172a" stroke-width="1.5" /></svg>`
  },
  {
    name: "Connecteur de Page",
    type: "flow-connector",
    category: "Logigramme",
    svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><circle cx="50" cy="50" r="44" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" /></svg>`
  },
  {
    name: "Renvoi Hors Page",
    type: "flow-offpage",
    category: "Logigramme",
    svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><polygon points="10,10 90,10 90,55 50,90 10,55" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" stroke-linejoin="round" /></svg>`
  }
];

// 3. Flèches & Directions (Fond blanc #ffffff, bordure nette #0f172a, épaisseur 1.5)
export const arrowShapes: ShapeItem[] = [
  {
    name: "Flèche Droite Standard",
    type: "arrow-right",
    category: "Flèches",
    svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><polygon points="4,32 55,32 55,10 96,50 55,90 55,68 4,68" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" stroke-linejoin="round" /></svg>`
  },
  {
    name: "Flèche Gauche Standard",
    type: "arrow-left",
    category: "Flèches",
    svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><polygon points="96,32 45,32 45,10 4,50 45,90 45,68 96,68" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" stroke-linejoin="round" /></svg>`
  },
  {
    name: "Flèche Haut Standard",
    type: "arrow-up",
    category: "Flèches",
    svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><polygon points="32,96 32,45 10,45 50,4 90,45 68,45 68,96" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" stroke-linejoin="round" /></svg>`
  },
  {
    name: "Flèche Bas Standard",
    type: "arrow-down",
    category: "Flèches",
    svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><polygon points="32,4 32,55 10,55 50,96 90,55 68,55 68,4" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" stroke-linejoin="round" /></svg>`
  },
  {
    name: "Flèche Double Horizontale",
    type: "arrow-left-right",
    category: "Flèches",
    svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><polygon points="30,12 4,50 30,88 30,65 70,65 70,88 96,50 70,12 70,35 30,35" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" stroke-linejoin="round" /></svg>`
  },
  {
    name: "Flèche Double Verticale",
    type: "arrow-up-down",
    category: "Flèches",
    svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><polygon points="12,30 50,4 88,30 65,30 65,70 88,70 50,96 12,70 35,70 35,30" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" stroke-linejoin="round" /></svg>`
  },
  {
    name: "Flèche 4 Directions",
    type: "arrow-4-way",
    category: "Flèches",
    svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><polygon points="50,2 62,20 54,20 54,46 80,46 80,38 98,50 80,62 80,54 54,54 54,80 62,80 50,98 38,80 46,80 46,54 20,54 20,62 2,50 20,38 20,46 46,46 46,20 38,20" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" stroke-linejoin="round" /></svg>`
  },
  {
    name: "Chevron Droite",
    type: "arrow-chevron-right",
    category: "Flèches",
    svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><polygon points="4,4 58,50 4,96 42,96 96,50 42,4" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" stroke-linejoin="round" /></svg>`
  },
  {
    name: "Chevron Gauche",
    type: "arrow-chevron-left",
    category: "Flèches",
    svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><polygon points="96,4 42,50 96,96 58,96 4,50 58,4" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" stroke-linejoin="round" /></svg>`
  },
  {
    name: "Flèche Courbe Droite",
    type: "arrow-curved-right",
    category: "Flèches",
    svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><path d="M 10,88 C 10,32 38,25 60,25 L 60,6 L 96,48 L 60,90 L 60,68 C 38,68 30,76 25,88 Z" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" stroke-linejoin="round" /></svg>`
  },
  {
    name: "Flèche Coudée Angle Droit",
    type: "arrow-corner-down-right",
    category: "Flèches",
    svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><polygon points="10,4 36,4 36,44 65,44 65,22 96,58 65,94 65,70 10,70" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" stroke-linejoin="round" /></svg>`
  },
  {
    name: "Flèche Pointe Large",
    type: "arrow-double-head",
    category: "Flèches",
    svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><polygon points="4,24 50,24 50,4 96,50 50,96 50,76 4,76" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" stroke-linejoin="round" /></svg>`
  },
  {
    name: "Curseur / Pointeur",
    type: "arrow-pointer-fat",
    category: "Flèches",
    svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><polygon points="8,8 42,94 56,60 92,54" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" stroke-linejoin="round" /></svg>`
  }
];

// 4. Bulles de Dialogue & Callouts (Fond blanc #ffffff, bordure nette #0f172a, épaisseur 1.5)
export const speechBubbleShapes: ShapeItem[] = [
  {
    name: "Bulle Rectangulaire",
    type: "bubble-rect",
    category: "Bulles",
    svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><path d="M 4,4 L 96,4 L 96,68 L 40,68 L 15,96 L 22,68 L 4,68 Z" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" stroke-linejoin="round" /></svg>`
  },
  {
    name: "Bulle Arrondie Callout",
    type: "bubble-round",
    category: "Bulles",
    svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><path d="M 20,4 L 80,4 Q 96,4 96,20 L 96,55 Q 96,72 80,72 L 45,72 L 15,96 L 25,72 L 20,72 Q 4,72 4,55 L 4,20 Q 4,4 20,4 Z" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" stroke-linejoin="round" /></svg>`
  },
  {
    name: "Bulle Ovale / BD",
    type: "bubble-oval",
    category: "Bulles",
    svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><path d="M 50,6 C 24,6 4,22 4,44 C 4,58 14,70 28,77 L 16,95 L 38,82 C 42,83 46,83 50,83 C 76,83 96,66 96,44 C 96,22 76,6 50,6 Z" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" stroke-linejoin="round" /></svg>`
  },
  {
    name: "Bulle Pensée / Nuage",
    type: "bubble-thought",
    category: "Bulles",
    svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><path d="M 25,20 Q 10,20 10,35 Q 2,45 10,60 Q 10,75 25,75 Q 40,85 55,75 Q 70,85 85,75 Q 98,65 92,50 Q 98,35 85,25 Q 75,10 55,20 Q 40,10 25,20 Z" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" stroke-linejoin="round" /><circle cx="20" cy="85" r="5" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" /><circle cx="10" cy="95" r="3" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" /></svg>`
  },
  {
    name: "Bulle Exclamation / Éclair",
    type: "bubble-shout",
    category: "Bulles",
    svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><polygon points="20,12 40,4 55,18 80,8 85,32 98,46 85,60 95,85 70,80 55,98 40,80 15,95 20,70 4,55 16,35" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" stroke-linejoin="round" /></svg>`
  },
  {
    name: "Bulle Citation Moderne",
    type: "bubble-quote",
    category: "Bulles",
    svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><path d="M 4,4 L 96,4 L 96,72 L 60,72 L 45,95 L 45,72 L 4,72 Z" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" stroke-linejoin="round" /></svg>`
  },
  {
    name: "Bulle Callout Gauche",
    type: "bubble-left",
    category: "Bulles",
    svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><path d="M 28,10 L 96,10 L 96,90 L 28,90 L 28,65 L 4,50 L 28,35 Z" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" stroke-linejoin="round" /></svg>`
  },
  {
    name: "Bulle Callout Droite",
    type: "bubble-right",
    category: "Bulles",
    svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><path d="M 4,10 L 72,10 L 72,35 L 96,50 L 72,65 L 72,90 L 4,90 Z" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" stroke-linejoin="round" /></svg>`
  },
  {
    name: "Bulle Nuage Décoratif",
    type: "bubble-cloud",
    category: "Bulles",
    svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><path d="M 25,60 A 18,18 0 0,1 20,28 A 22,22 0 0,1 62,18 A 22,22 0 0,1 88,44 A 18,18 0 0,1 78,74 L 25,74 Z" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" stroke-linejoin="round" /></svg>`
  },
  {
    name: "Bulle Message Chat",
    type: "bubble-chat",
    category: "Bulles",
    svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><rect x="4" y="10" width="88" height="60" rx="16" ry="16" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" stroke-linejoin="round" /><path d="M 24,70 L 16,92 L 40,70 Z" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" stroke-linejoin="round" /></svg>`
  }
];

// 5. Étoiles & Symboles (Fond blanc #ffffff, bordure nette #0f172a, épaisseur 1.5)
export const starShapes: ShapeItem[] = [
  {
    name: "Étoile 4 Branches (Diamond)",
    type: "star-4",
    category: "Étoiles",
    svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><polygon points="50,2 62,38 98,50 62,62 50,98 38,62 2,50 38,38" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" stroke-linejoin="round" /></svg>`
  },
  {
    name: "Étoile 5 Branches Standard",
    type: "star-5",
    category: "Étoiles",
    svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><polygon points="50,2 65,33 98,36 74,60 82,96 50,77 18,96 26,60 2,36 35,33" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" stroke-linejoin="round" /></svg>`
  },
  {
    name: "Étoile 6 Branches (Sceau)",
    type: "star-6",
    category: "Étoiles",
    svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><polygon points="50,2 63,25 96,25 75,50 96,75 63,75 50,98 37,75 4,75 25,50 4,25 37,25" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" stroke-linejoin="round" /></svg>`
  },
  {
    name: "Étoile 8 Branches (Boussole)",
    type: "star-8",
    category: "Étoiles",
    svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><polygon points="50,2 62,26 86,14 74,38 98,50 74,62 86,86 62,74 50,98 38,74 14,86 26,62 2,50 26,38 14,14 38,26" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" stroke-linejoin="round" /></svg>`
  },
  {
    name: "Étoile 12 Branches (Badge)",
    type: "star-12",
    category: "Étoiles",
    svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><polygon points="50,2 59,16 75,7 79,25 97,25 93,43 98,60 86,72 84,90 67,89 57,98 43,98 33,89 16,90 14,72 2,60 7,43 3,25 21,25 25,7 41,16" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" stroke-linejoin="round" /></svg>`
  },
  {
    name: "Étoile Explosion Promo",
    type: "star-burst",
    category: "Étoiles",
    svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><polygon points="50,2 60,18 78,8 79,28 98,28 89,45 98,62 82,70 82,90 64,88 52,98 40,88 22,90 22,70 4,62 15,45 6,28 25,28 26,8 44,18" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" stroke-linejoin="round" /></svg>`
  }
];

// 6. Badges & Symboles Pratiques (Fond blanc #ffffff, bordure nette #0f172a, épaisseur 1.5)
export const symbolShapes: ShapeItem[] = [
  {
    name: "Badge Vérification (Coche)",
    type: "sym-check-badge",
    category: "Symboles",
    svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><path d="M 50,4 L 63,11 L 79,8 L 86,22 L 98,31 L 96,48 L 98,65 L 86,74 L 79,88 L 63,85 L 50,94 L 37,85 L 21,88 L 14,74 L 2,65 L 4,48 L 2,31 L 14,22 L 21,8 L 37,11 Z" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" stroke-linejoin="round" /><path d="M 32,50 L 44,62 L 68,36" fill="none" stroke="#0f172a" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" /></svg>`
  },
  {
    name: "Sceau / Cachet Dentelé",
    type: "sym-verified-seal",
    category: "Symboles",
    svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><polygon points="50,2 56,9 65,5 69,14 78,12 80,21 89,21 88,31 96,34 92,43 98,48 93,56 97,63 89,69 92,78 83,81 83,90 73,90 70,98 61,96 55,98 50,93 45,98 39,96 30,98 27,90 17,90 17,81 8,78 11,69 3,63 7,56 2,48 8,43 4,34 12,31 11,21 20,21 22,12 31,14 35,5 44,9" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" stroke-linejoin="round" /></svg>`
  },
  {
    name: "Étiquette Prix / Tag",
    type: "sym-tag-price",
    category: "Symboles",
    svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><path d="M 4,30 L 30,4 L 96,4 L 96,56 L 30,56 Z" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" stroke-linejoin="round" /><circle cx="20" cy="30" r="5" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" /></svg>`
  },
  {
    name: "Ruban Médaille / Cocarde",
    type: "sym-ribbon-badge",
    category: "Symboles",
    svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><polygon points="32,60 18,96 38,85 48,96 42,60" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" stroke-linejoin="round" /><polygon points="68,60 82,96 62,85 52,96 58,60" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" stroke-linejoin="round" /><circle cx="50" cy="38" r="32" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" /></svg>`
  },
  {
    name: "Rayons Solaires / Sunburst",
    type: "sym-sunburst",
    category: "Symboles",
    svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><circle cx="50" cy="50" r="22" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" /><polygon points="48,4 52,4 50,22" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" /><polygon points="48,96 52,96 50,78" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" /><polygon points="4,48 4,52 22,50" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" /><polygon points="96,48 96,52 78,50" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" /></svg>`
  },
  {
    name: "Engrenage / Roue Dentée",
    type: "sym-gear",
    category: "Symboles",
    svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><path d="M 42,4 L 58,4 L 60,18 A 35,35 0 0,1 72,25 L 83,16 L 94,27 L 85,38 A 35,35 0 0,1 92,50 L 98,52 L 98,68 L 85,70 A 35,35 0 0,1 78,82 L 87,93 L 76,100 L 65,91 A 35,35 0 0,1 53,98 L 51,100 L 37,100 L 35,87 A 35,35 0 0,1 23,80 L 12,89 L 1,78 L 10,67 A 35,35 0 0,1 3,55 L 2,53 L 2,37 L 15,35 A 35,35 0 0,1 22,23 L 13,12 L 24,1 L 35,10 A 35,35 0 0,1 47,3 Z M 50,32 A 18,18 0 1,0 50,68 A 18,18 0 1,0 50,32 Z" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" stroke-linejoin="round" fill-rule="evenodd" /></svg>`
  },
  {
    name: "Cœur Romantique",
    type: "sym-heart",
    category: "Symboles",
    svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><path d="M 50,88 C 12,60 4,36 4,22 C 4,10 14,4 26,4 C 38,4 46,12 50,20 C 54,12 62,4 74,4 C 86,4 96,10 96,22 C 96,36 88,60 50,88 Z" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" stroke-linejoin="round" /></svg>`
  },
  {
    name: "Drapeau / Fanion",
    type: "sym-flag",
    category: "Symboles",
    svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><polygon points="8,8 94,32 8,56 8,96 4,96 4,8" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" stroke-linejoin="round" /></svg>`
  },
  {
    name: "Éclair / Énergie",
    type: "sym-lightning",
    category: "Symboles",
    svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><polygon points="56,4 12,56 46,56 36,96 90,42 56,42" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" stroke-linejoin="round" /></svg>`
  },
  {
    name: "Feuille Naturelle",
    type: "sym-leaf",
    category: "Symboles",
    svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><path d="M 10,90 Q 10,30 90,10 Q 70,90 10,90 Z" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" stroke-linejoin="round" /><path d="M 10,90 Q 45,55 90,10" fill="none" stroke="#0f172a" stroke-width="1.5" /></svg>`
  },
  {
    name: "Signet / Marque-page",
    type: "sym-bookmark",
    category: "Symboles",
    svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><polygon points="12,4 88,4 88,96 50,72 12,96" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" stroke-linejoin="round" /></svg>`
  },
  {
    name: "Goutte d'Eau",
    type: "sym-waterdrop",
    category: "Symboles",
    svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><path d="M 50,4 C 50,4 12,52 12,70 A 38,38 0 0,0 88,70 C 88,52 50,4 50,4 Z" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" stroke-linejoin="round" /></svg>`
  },
  {
    name: "Cible / Focus",
    type: "sym-target",
    category: "Symboles",
    svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><circle cx="50" cy="50" r="46" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" /><circle cx="50" cy="50" r="30" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" /><circle cx="50" cy="50" r="14" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" /></svg>`
  }
];

// 7. Bannières, Rubans & Frontons (Grande collection - Fond blanc #ffffff, bordure fine nette #0f172a, épaisseur 1)
export const bannerShapes: ShapeItem[] = [
  {
    name: "Bannière Droite Échancrée",
    type: "banner-straight",
    category: "Bannières",
    svg: `<svg viewBox="0 0 160 60" width="100%" height="100%" style="overflow: visible;"><polygon points="4,12 24,30 4,48 156,48 136,30 156,12" fill="#ffffff" stroke="#0f172a" stroke-width="1" stroke-linejoin="round" vector-effect="non-scaling-stroke" /></svg>`
  },
  {
    name: "Bannière Plissée Classique",
    type: "banner-folded-ends",
    category: "Bannières",
    svg: `<svg viewBox="0 0 160 60" width="100%" height="100%" style="overflow: visible;"><path d="M 4,24 L 20,12 L 20,44 L 4,56 L 12,36 Z M 156,24 L 140,12 L 140,44 L 156,56 L 148,36 Z M 20,12 L 140,12 L 140,44 L 20,44 Z" fill="#ffffff" stroke="#0f172a" stroke-width="1" stroke-linejoin="round" vector-effect="non-scaling-stroke" /></svg>`
  },
  {
    name: "Bannière Incurvée Arc Haut",
    type: "banner-wave-up",
    category: "Bannières",
    svg: `<svg viewBox="0 0 160 60" width="100%" height="100%" style="overflow: visible;"><path d="M 6,32 Q 80,8 154,32 L 154,54 Q 80,30 6,54 Z" fill="#ffffff" stroke="#0f172a" stroke-width="1" stroke-linejoin="round" vector-effect="non-scaling-stroke" /></svg>`
  },
  {
    name: "Bannière Incurvée Arc Bas",
    type: "banner-wave-down",
    category: "Bannières",
    svg: `<svg viewBox="0 0 160 60" width="100%" height="100%" style="overflow: visible;"><path d="M 6,18 Q 80,42 154,18 L 154,40 Q 80,64 6,40 Z" fill="#ffffff" stroke="#0f172a" stroke-width="1" stroke-linejoin="round" vector-effect="non-scaling-stroke" /></svg>`
  },
  {
    name: "Bannière Double Vague (S-Curve)",
    type: "banner-s-curve",
    category: "Bannières",
    svg: `<svg viewBox="0 0 160 60" width="100%" height="100%" style="overflow: visible;"><path d="M 6,28 C 45,10 115,48 154,28 L 154,48 C 115,68 45,30 6,48 Z" fill="#ffffff" stroke="#0f172a" stroke-width="1" stroke-linejoin="round" vector-effect="non-scaling-stroke" /></svg>`
  },
  {
    name: "Parchemin / Rouleau Ancien",
    type: "banner-scroll",
    category: "Bannières",
    svg: `<svg viewBox="0 0 160 60" width="100%" height="100%" style="overflow: visible;"><path d="M 18,12 C 4,12 4,28 18,28 L 142,28 C 156,28 156,12 142,12 Z M 18,28 L 18,52 C 4,52 4,36 18,36 L 142,36 L 142,28 Z" fill="#ffffff" stroke="#0f172a" stroke-width="1" stroke-linejoin="round" vector-effect="non-scaling-stroke" /></svg>`
  },
  {
    name: "Parchemin Vertical",
    type: "banner-scroll-vertical",
    category: "Bannières",
    svg: `<svg viewBox="0 0 100 120" width="100%" height="100%" style="overflow: visible;"><path d="M 12,18 C 12,6 28,6 28,18 L 28,102 C 28,114 12,114 12,102 Z M 28,18 L 72,18 C 84,18 84,6 72,6 L 28,6 Z M 28,102 L 72,102 C 84,102 84,114 72,114 L 28,114 Z M 72,18 L 72,102" fill="#ffffff" stroke="#0f172a" stroke-width="1" stroke-linejoin="round" vector-effect="non-scaling-stroke" /></svg>`
  },
  {
    name: "Ruban 3D Volant",
    type: "banner-ribbon-3d",
    category: "Bannières",
    svg: `<svg viewBox="0 0 160 60" width="100%" height="100%" style="overflow: visible;"><path d="M 6,34 L 24,18 L 24,46 L 6,56 L 16,42 Z M 154,34 L 136,18 L 136,46 L 154,56 L 144,42 Z M 24,18 L 136,18 L 136,46 L 24,46 Z M 24,46 L 36,46 L 24,56 Z M 136,46 L 124,46 L 136,56 Z" fill="#ffffff" stroke="#0f172a" stroke-width="1" stroke-linejoin="round" vector-effect="non-scaling-stroke" /></svg>`
  },
  {
    name: "Fanion Suspendu",
    type: "banner-pennant",
    category: "Bannières",
    svg: `<svg viewBox="0 0 100 80" width="100%" height="100%" style="overflow: visible;"><polygon points="6,4 94,4 94,54 50,76 6,54" fill="#ffffff" stroke="#0f172a" stroke-width="1" stroke-linejoin="round" vector-effect="non-scaling-stroke" /></svg>`
  },
  {
    name: "Ruban de Coin (Corner)",
    type: "banner-corner",
    category: "Bannières",
    svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><polygon points="4,40 40,4 75,4 4,75" fill="#ffffff" stroke="#0f172a" stroke-width="1" stroke-linejoin="round" vector-effect="non-scaling-stroke" /><polygon points="25,95 95,25 100,50 50,100" fill="#ffffff" stroke="#0f172a" stroke-width="1" stroke-linejoin="round" vector-effect="non-scaling-stroke" /></svg>`
  },
  {
    name: "Bannière Fronton Baroque",
    type: "banner-crest-baroque",
    category: "Bannières",
    svg: `<svg viewBox="0 0 160 60" width="100%" height="100%" style="overflow: visible;"><path d="M 10,45 C 25,45 25,15 50,15 L 80,8 L 110,15 C 135,15 135,45 150,45 L 140,55 C 120,55 110,28 80,22 C 50,28 40,55 20,55 Z" fill="#ffffff" stroke="#0f172a" stroke-width="1" stroke-linejoin="round" vector-effect="non-scaling-stroke" /></svg>`
  },
  {
    name: "Ruban Plié Gauche-Droite",
    type: "banner-ribbon-zigzag",
    category: "Bannières",
    svg: `<svg viewBox="0 0 160 60" width="100%" height="100%" style="overflow: visible;"><polygon points="8,10 148,10 154,26 14,26" fill="#ffffff" stroke="#0f172a" stroke-width="1" stroke-linejoin="round" vector-effect="non-scaling-stroke" /><polygon points="14,26 154,26 148,44 8,44" fill="#ffffff" stroke="#0f172a" stroke-width="1" stroke-linejoin="round" vector-effect="non-scaling-stroke" /></svg>`
  },
  {
    name: "Bannière Moderne Épurée",
    type: "banner-modern-sharp",
    category: "Bannières",
    svg: `<svg viewBox="0 0 160 60" width="100%" height="100%" style="overflow: visible;"><polygon points="4,16 156,16 144,44 16,44" fill="#ffffff" stroke="#0f172a" stroke-width="1" stroke-linejoin="round" vector-effect="non-scaling-stroke" /></svg>`
  },
  {
    name: "Ruban Diagonale Promo",
    type: "banner-diagonal-promo",
    category: "Bannières",
    svg: `<svg viewBox="0 0 140 60" width="100%" height="100%" style="overflow: visible;"><polygon points="12,48 30,12 128,12 110,48" fill="#ffffff" stroke="#0f172a" stroke-width="1" stroke-linejoin="round" vector-effect="non-scaling-stroke" /></svg>`
  },
  {
    name: "Cadre Étiquette Vintage",
    type: "banner-vintage-frame",
    category: "Bannières",
    svg: `<svg viewBox="0 0 160 60" width="100%" height="100%" style="overflow: visible;"><path d="M 12,8 L 148,8 C 154,16 154,44 148,52 L 12,52 C 6,44 6,16 12,8 Z" fill="#ffffff" stroke="#0f172a" stroke-width="1" stroke-linejoin="round" vector-effect="non-scaling-stroke" /></svg>`
  },
  {
    name: "Fronton Triangulaire Déco",
    type: "banner-pediment",
    category: "Bannières",
    svg: `<svg viewBox="0 0 160 60" width="100%" height="100%" style="overflow: visible;"><polygon points="80,4 156,24 156,52 4,52 4,24" fill="#ffffff" stroke="#0f172a" stroke-width="1" stroke-linejoin="round" vector-effect="non-scaling-stroke" /></svg>`
  }
];

// 8. Lignes, Séparateurs & Filets (Bordure nette #0f172a, épaisseur 1.5)
export const lineShapes: ShapeItem[] = [
  {
    name: "Ligne Horizontale Continue",
    type: "line-solid",
    category: "Lignes",
    svg: `<svg viewBox="0 0 200 20" width="100%" height="100%" style="overflow: visible;"><line x1="0" y1="10" x2="200" y2="10" stroke="#0f172a" stroke-width="1.5" stroke-linecap="round" /></svg>`
  },
  {
    name: "Ligne Fine Discrète",
    type: "line-solid-thin",
    category: "Lignes",
    svg: `<svg viewBox="0 0 200 20" width="100%" height="100%" style="overflow: visible;"><line x1="0" y1="10" x2="200" y2="10" stroke="#0f172a" stroke-width="1" stroke-linecap="round" /></svg>`
  },
  {
    name: "Ligne Trait Épais",
    type: "line-solid-thick",
    category: "Lignes",
    svg: `<svg viewBox="0 0 200 20" width="100%" height="100%" style="overflow: visible;"><line x1="0" y1="10" x2="200" y2="10" stroke="#0f172a" stroke-width="3" stroke-linecap="round" /></svg>`
  },
  {
    name: "Ligne Double",
    type: "line-double",
    category: "Lignes",
    svg: `<svg viewBox="0 0 200 20" width="100%" height="100%" style="overflow: visible;"><line x1="0" y1="7" x2="200" y2="7" stroke="#0f172a" stroke-width="1.5" /><line x1="0" y1="13" x2="200" y2="13" stroke="#0f172a" stroke-width="1.5" /></svg>`
  },
  {
    name: "Ligne Tirets (Dashed)",
    type: "line-dashed",
    category: "Lignes",
    svg: `<svg viewBox="0 0 200 20" width="100%" height="100%" style="overflow: visible;"><line x1="0" y1="10" x2="200" y2="10" stroke="#0f172a" stroke-width="1.5" stroke-dasharray="8,5" /></svg>`
  },
  {
    name: "Ligne Pointillés (Dotted)",
    type: "line-dotted",
    category: "Lignes",
    svg: `<svg viewBox="0 0 200 20" width="100%" height="100%" style="overflow: visible;"><line x1="0" y1="10" x2="200" y2="10" stroke="#0f172a" stroke-width="2" stroke-linecap="round" stroke-dasharray="1,6" /></svg>`
  },
  {
    name: "Ligne Fléchée Droite",
    type: "line-arrow-end",
    category: "Lignes",
    svg: `<svg viewBox="0 0 200 20" width="100%" height="100%" style="overflow: visible;"><line x1="0" y1="10" x2="190" y2="10" stroke="#0f172a" stroke-width="1.5" /><polygon points="188,4 200,10 188,16" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" stroke-linejoin="round" /></svg>`
  },
  {
    name: "Ligne Double Flèche",
    type: "line-arrow-double",
    category: "Lignes",
    svg: `<svg viewBox="0 0 200 20" width="100%" height="100%" style="overflow: visible;"><line x1="12" y1="10" x2="188" y2="10" stroke="#0f172a" stroke-width="1.5" /><polygon points="12,4 0,10 12,16" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" stroke-linejoin="round" /><polygon points="188,4 200,10 188,16" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" stroke-linejoin="round" /></svg>`
  },
  {
    name: "Séparateur Point Central",
    type: "line-dot-center",
    category: "Lignes",
    svg: `<svg viewBox="0 0 200 20" width="100%" height="100%" style="overflow: visible;"><line x1="0" y1="10" x2="90" y2="10" stroke="#0f172a" stroke-width="1.5" /><circle cx="100" cy="10" r="4" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" /><line x1="110" y1="10" x2="200" y2="10" stroke="#0f172a" stroke-width="1.5" /></svg>`
  },
  {
    name: "Séparateur Losange Central",
    type: "line-diamond-center",
    category: "Lignes",
    svg: `<svg viewBox="0 0 200 20" width="100%" height="100%" style="overflow: visible;"><line x1="0" y1="10" x2="90" y2="10" stroke="#0f172a" stroke-width="1.5" /><polygon points="100,4 106,10 100,16 94,10" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" stroke-linejoin="round" /><line x1="110" y1="10" x2="200" y2="10" stroke="#0f172a" stroke-width="1.5" /></svg>`
  },
  {
    name: "Séparateur Étoile Centrale",
    type: "line-star-center",
    category: "Lignes",
    svg: `<svg viewBox="0 0 200 20" width="100%" height="100%" style="overflow: visible;"><line x1="0" y1="10" x2="88" y2="10" stroke="#0f172a" stroke-width="1.5" /><polygon points="100,2 102,7 107,8 103,11 104,16 100,13 96,16 97,11 93,8 98,7" fill="#ffffff" stroke="#0f172a" stroke-width="1" stroke-linejoin="round" /><line x1="112" y1="10" x2="200" y2="10" stroke="#0f172a" stroke-width="1.5" /></svg>`
  },
  {
    name: "Séparateur Vaguelette",
    type: "line-wave",
    category: "Lignes",
    svg: `<svg viewBox="0 0 200 20" width="100%" height="100%" style="overflow: visible;"><path d="M 0,10 Q 25,2 50,10 T 100,10 T 150,10 T 200,10" fill="none" stroke="#0f172a" stroke-width="1.5" stroke-linecap="round" /></svg>`
  }
];

// Exported Aliases for CanvaProPanel compatibility
export const flowchartShapesList = flowchartShapes;
export const speechBubblesList = speechBubbleShapes;
export const starsAndSymbolsList = [...starShapes, ...symbolShapes];
export const bannersAndRibbonsList = bannerShapes;
export const lineShapesList = lineShapes;
export const allCustomShapes = [
  ...geometricShapes,
  ...flowchartShapes,
  ...arrowShapes,
  ...speechBubbleShapes,
  ...starShapes,
  ...symbolShapes,
  ...bannerShapes,
  ...lineShapes
];

// Catalogue complet combiné (plus de 95 formes vectorielles professionnelles)
export const allShapesCatalog: ShapeItem[] = allCustomShapes;
