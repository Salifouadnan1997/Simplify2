export type VoiceActionType =
  | "text"
  | "punctuation"
  | "line_break"
  | "paragraph_break"
  | "new_section"
  | "toggle_bold"
  | "toggle_italic"
  | "toggle_underline"
  | "toggle_strikethrough"
  | "toggle_superscript"
  | "toggle_subscript"
  | "heading"
  | "list_unordered"
  | "list_ordered"
  | "list_item"
  | "end_list"
  | "undo"
  | "redo"
  | "delete_last_word"
  | "delete_last_sentence"
  | "delete_paragraph"
  | "go_to_start"
  | "go_to_end"
  | "capitalize_next"
  | "caps_lock"
  | "lowercase_mode"
  | "show_symbols";

export interface VoiceAction {
  type: VoiceActionType;
  value?: string;
  level?: 1 | 2 | 3;
  enabled?: boolean;
}

interface CommandMapping {
  trigger: string;
  normalizedTrigger: string;
  action: VoiceAction;
}

function normalizeString(str: string): string {
  return str
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "") // Remove accents
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Builds normalized string along with exact index mapping to original string positions.
 */
function getNormalizedWithMap(str: string): { normalized: string; map: number[] } {
  let normalized = "";
  const map: number[] = [];

  for (let i = 0; i < str.length; i++) {
    const char = str[i];
    const normChar = char
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");

    for (let j = 0; j < normChar.length; j++) {
      normalized += normChar[j];
      map.push(i);
    }
  }

  return { normalized, map };
}

// Multilingual command definitions
const RAW_COMMAND_DICTIONARY: Record<string, { trigger: string; action: VoiceAction }[]> = {
  fr: [
        { trigger: "afficher les symboles", action: { type: "show_symbols" } },
    { trigger: "symbol", action: { type: "show_symbols" } },
    { trigger: "symbole", action: { type: "show_symbols" } },
    { trigger: "symboles", action: { type: "show_symbols" } },
    { trigger: "symbo", action: { type: "show_symbols" } },
    { trigger: "simbol", action: { type: "show_symbols" } },
    { trigger: "simbole", action: { type: "show_symbols" } },
    // Punctuation
    { trigger: "point-virgule", action: { type: "punctuation", value: ";" } },
    { trigger: "point virgule", action: { type: "punctuation", value: ";" } },
    { trigger: "deux-points", action: { type: "punctuation", value: ":" } },
    { trigger: "deux points", action: { type: "punctuation", value: ":" } },
    { trigger: "point d'interrogation", action: { type: "punctuation", value: "?" } },
    { trigger: "point interrogation", action: { type: "punctuation", value: "?" } },
    { trigger: "point d'exclamation", action: { type: "punctuation", value: "!" } },
    { trigger: "point exclamation", action: { type: "punctuation", value: "!" } },
    { trigger: "virgule", action: { type: "punctuation", value: "," } },
    { trigger: "point", action: { type: "punctuation", value: "." } },
    { trigger: "parenthèse ouvrante", action: { type: "punctuation", value: "(" } },
    { trigger: "paranthèse ouvrante", action: { type: "punctuation", value: "(" } },
    { trigger: "ouvrir la parenthèse", action: { type: "punctuation", value: "(" } },
    { trigger: "ouvrir la paranthèse", action: { type: "punctuation", value: "(" } },
    { trigger: "parenthèse fermante", action: { type: "punctuation", value: ")" } },
    { trigger: "paranthèse fermante", action: { type: "punctuation", value: ")" } },
    { trigger: "fermer la parenthèse", action: { type: "punctuation", value: ")" } },
    { trigger: "fermer la paranthèse", action: { type: "punctuation", value: ")" } },
    { trigger: "fermer la parent", action: { type: "punctuation", value: ")" } },
    { trigger: "fermer parenthèse", action: { type: "punctuation", value: ")" } },
    { trigger: "fermer parenthèses", action: { type: "punctuation", value: ")" } },
    { trigger: "fermer paranthèse", action: { type: "punctuation", value: ")" } },
    { trigger: "fermer paranthèses", action: { type: "punctuation", value: ")" } },
    { trigger: "parenthèse", action: { type: "punctuation", value: "(" } },
    { trigger: "parenthèses", action: { type: "punctuation", value: "(" } },
    { trigger: "paranthèse", action: { type: "punctuation", value: "(" } },
    { trigger: "paranthèses", action: { type: "punctuation", value: "(" } },
    { trigger: "paranthese", action: { type: "punctuation", value: "(" } },
    { trigger: "parantheses", action: { type: "punctuation", value: "(" } },
    { trigger: "ouvrez la parenthèse", action: { type: "punctuation", value: "(" } },
    { trigger: "ouvrez la paranthèse", action: { type: "punctuation", value: "(" } },
    { trigger: "ouvrez parenthèse", action: { type: "punctuation", value: "(" } },
    { trigger: "ouvrez paranthèse", action: { type: "punctuation", value: "(" } },
    { trigger: "ouvrez parenthèses", action: { type: "punctuation", value: "(" } },
    { trigger: "ouvrez paranthèses", action: { type: "punctuation", value: "(" } },
    { trigger: "ouvrir parenthèse", action: { type: "punctuation", value: "(" } },
    { trigger: "ouvrir paranthèse", action: { type: "punctuation", value: "(" } },
    { trigger: "ouvrir parenthèses", action: { type: "punctuation", value: "(" } },
    { trigger: "ouvrir paranthèses", action: { type: "punctuation", value: "(" } },
    { trigger: "guillemet ouvrant", action: { type: "punctuation", value: "« " } },
    { trigger: "guiémé ouvrant", action: { type: "punctuation", value: "« " } },
    { trigger: "ouvrir les guillemets", action: { type: "punctuation", value: "« " } },
    { trigger: "ouvrir les guiémés", action: { type: "punctuation", value: "« " } },
    { trigger: "ouvrir les guiemes", action: { type: "punctuation", value: "« " } },
    { trigger: "ouvrez les guillemets", action: { type: "punctuation", value: "« " } },
    { trigger: "ouvrez les guiémés", action: { type: "punctuation", value: "« " } },
    { trigger: "ouvrir guillemet", action: { type: "punctuation", value: "« " } },
    { trigger: "ouvrir guiémé", action: { type: "punctuation", value: "« " } },
    { trigger: "ouvrir guieme", action: { type: "punctuation", value: "« " } },
    { trigger: "ouvrez guillemet", action: { type: "punctuation", value: "« " } },
    { trigger: "ouvrez guiémé", action: { type: "punctuation", value: "« " } },
    { trigger: "guillemet fermant", action: { type: "punctuation", value: " »" } },
    { trigger: "guiémé fermant", action: { type: "punctuation", value: " »" } },
    { trigger: "fermer les guillemets", action: { type: "punctuation", value: " »" } },
    { trigger: "fermer les guiémés", action: { type: "punctuation", value: " »" } },
    { trigger: "fermer les guiemes", action: { type: "punctuation", value: " »" } },
    { trigger: "fermez les guillemets", action: { type: "punctuation", value: " »" } },
    { trigger: "fermez les guiémés", action: { type: "punctuation", value: " »" } },
    { trigger: "fermer guillemet", action: { type: "punctuation", value: " »" } },
    { trigger: "fermer guillemets", action: { type: "punctuation", value: " »" } },
    { trigger: "fermer guiémé", action: { type: "punctuation", value: " »" } },
    { trigger: "fermer guiémés", action: { type: "punctuation", value: " »" } },
    { trigger: "fermer guieme", action: { type: "punctuation", value: " »" } },
    { trigger: "fermer guiemes", action: { type: "punctuation", value: " »" } },
    { trigger: "fermez guillemet", action: { type: "punctuation", value: " »" } },
    { trigger: "fermez guiémé", action: { type: "punctuation", value: " »" } },
    { trigger: "fermer la guinée", action: { type: "punctuation", value: " »" } },
    { trigger: "fermer guinée", action: { type: "punctuation", value: " »" } },
    { trigger: "fermer guinées", action: { type: "punctuation", value: " »" } },
    { trigger: "guillemet", action: { type: "punctuation", value: "« " } },
    { trigger: "guillemets", action: { type: "punctuation", value: "« " } },
    { trigger: "guiémé", action: { type: "punctuation", value: "« " } },
    { trigger: "guiémés", action: { type: "punctuation", value: "« " } },
    { trigger: "guieme", action: { type: "punctuation", value: "« " } },
    { trigger: "guiemes", action: { type: "punctuation", value: "« " } },
    { trigger: "guinée", action: { type: "punctuation", value: "« " } },
    { trigger: "guinées", action: { type: "punctuation", value: "« " } },
    { trigger: "crochet ouvrant", action: { type: "punctuation", value: "[" } },
    { trigger: "ouvrir le crochet", action: { type: "punctuation", value: "[" } },
    { trigger: "crochet fermant", action: { type: "punctuation", value: "]" } },
    { trigger: "fermer le crochet", action: { type: "punctuation", value: "]" } },
    { trigger: "tiret long", action: { type: "punctuation", value: "—" } },
    { trigger: "tiret bas", action: { type: "punctuation", value: "_" } },
    { trigger: "underscore", action: { type: "punctuation", value: "_" } },
    { trigger: "tiret", action: { type: "punctuation", value: "-" } },
    { trigger: "slash", action: { type: "punctuation", value: "/" } },
    { trigger: "espace", action: { type: "punctuation", value: " " } },

    // Math & Symbols
    { trigger: "est égal à", action: { type: "punctuation", value: " = " } },
    { trigger: "est égale à", action: { type: "punctuation", value: " = " } },
    { trigger: "égal à", action: { type: "punctuation", value: " = " } },
    { trigger: "égale à", action: { type: "punctuation", value: " = " } },
    { trigger: "est egal a", action: { type: "punctuation", value: " = " } },
    { trigger: "est egale a", action: { type: "punctuation", value: " = " } },
    { trigger: "egal a", action: { type: "punctuation", value: " = " } },
    { trigger: "egale a", action: { type: "punctuation", value: " = " } },
    { trigger: "symbole égal", action: { type: "punctuation", value: " = " } },
    { trigger: "signe égal", action: { type: "punctuation", value: " = " } },
    { trigger: "égal", action: { type: "punctuation", value: " = " } },
    { trigger: "égale", action: { type: "punctuation", value: " = " } },
    { trigger: "egal", action: { type: "punctuation", value: " = " } },
    { trigger: "egale", action: { type: "punctuation", value: " = " } },
    { trigger: "signe plus", action: { type: "punctuation", value: " + " } },
    { trigger: "signe moins", action: { type: "punctuation", value: " - " } },
    { trigger: "multiplié par", action: { type: "punctuation", value: " × " } },
    { trigger: "multiplie par", action: { type: "punctuation", value: " × " } },
    { trigger: "divisé par", action: { type: "punctuation", value: " ÷ " } },
    { trigger: "divise par", action: { type: "punctuation", value: " ÷ " } },
    { trigger: "pour cent", action: { type: "punctuation", value: "%" } },
    { trigger: "pourcent", action: { type: "punctuation", value: "%" } },
    { trigger: "arobase", action: { type: "punctuation", value: "@" } },
    { trigger: "dièse", action: { type: "punctuation", value: "#" } },
    { trigger: "diese", action: { type: "punctuation", value: "#" } },
    { trigger: "euro", action: { type: "punctuation", value: " €" } },
    { trigger: "euros", action: { type: "punctuation", value: " €" } },
    { trigger: "dollar", action: { type: "punctuation", value: " $" } },
    { trigger: "dollars", action: { type: "punctuation", value: " $" } },

    // Advanced Math & Physics
    { trigger: "intégrale", action: { type: "punctuation", value: "∫" } },
    { trigger: "integrale", action: { type: "punctuation", value: "∫" } },
    { trigger: "dérivée", action: { type: "punctuation", value: "d/dx" } },
    { trigger: "derivee", action: { type: "punctuation", value: "d/dx" } },
    { trigger: "dérivée partielle", action: { type: "punctuation", value: "∂" } },
    { trigger: "derivee partielle", action: { type: "punctuation", value: "∂" } },
    { trigger: "racine carrée", action: { type: "punctuation", value: "√" } },
    { trigger: "racine carree", action: { type: "punctuation", value: "√" } },
    { trigger: "racine carré", action: { type: "punctuation", value: "√" } },
    { trigger: "racine carre", action: { type: "punctuation", value: "√" } },
    { trigger: "racine", action: { type: "punctuation", value: "√" } },
    { trigger: "racine cubique", action: { type: "punctuation", value: "∛" } },
    { trigger: "au carré", action: { type: "punctuation", value: "²" } },
    { trigger: "au carre", action: { type: "punctuation", value: "²" } },
    { trigger: "carré", action: { type: "punctuation", value: "²" } },
    { trigger: "au cube", action: { type: "punctuation", value: "³" } },
    { trigger: "cube", action: { type: "punctuation", value: "³" } },
    { trigger: "puissance", action: { type: "punctuation", value: "^" } },
    { trigger: "somme", action: { type: "punctuation", value: "∑" } },
    { trigger: "sigma", action: { type: "punctuation", value: "∑" } },
    { trigger: "produit", action: { type: "punctuation", value: "∏" } },
    { trigger: "pi", action: { type: "punctuation", value: "π" } },
    { trigger: "infini", action: { type: "punctuation", value: "∞" } },
    { trigger: "l'infini", action: { type: "punctuation", value: "∞" } },
    { trigger: "alpha", action: { type: "punctuation", value: "α" } },
    { trigger: "bêta", action: { type: "punctuation", value: "β" } },
    { trigger: "beta", action: { type: "punctuation", value: "β" } },
    { trigger: "gamma", action: { type: "punctuation", value: "γ" } },
    { trigger: "delta", action: { type: "punctuation", value: "δ" } },
    { trigger: "delta majuscule", action: { type: "punctuation", value: "Δ" } },
    { trigger: "epsilon", action: { type: "punctuation", value: "ε" } },
    { trigger: "téta", action: { type: "punctuation", value: "θ" } },
    { trigger: "thêta", action: { type: "punctuation", value: "θ" } },
    { trigger: "mu", action: { type: "punctuation", value: "μ" } },
    { trigger: "nu", action: { type: "punctuation", value: "ν" } },
    { trigger: "oméga", action: { type: "punctuation", value: "ω" } },
    { trigger: "omega", action: { type: "punctuation", value: "ω" } },
    { trigger: "oméga majuscule", action: { type: "punctuation", value: "Ω" } },
    { trigger: "omega majuscule", action: { type: "punctuation", value: "Ω" } },
    { trigger: "phi", action: { type: "punctuation", value: "φ" } },
    { trigger: "phi majuscule", action: { type: "punctuation", value: "Φ" } },
    { trigger: "rho", action: { type: "punctuation", value: "ρ" } },
    { trigger: "tau", action: { type: "punctuation", value: "τ" } },
    { trigger: "sigma minuscule", action: { type: "punctuation", value: "σ" } },
    { trigger: "environ", action: { type: "punctuation", value: "≈" } },
    { trigger: "presque égal", action: { type: "punctuation", value: "≈" } },
    { trigger: "presque egal", action: { type: "punctuation", value: "≈" } },
    { trigger: "différent de", action: { type: "punctuation", value: "≠" } },
    { trigger: "different de", action: { type: "punctuation", value: "≠" } },
    { trigger: "pas égal", action: { type: "punctuation", value: "≠" } },
    { trigger: "pas egal", action: { type: "punctuation", value: "≠" } },
    { trigger: "strictement supérieur", action: { type: "punctuation", value: ">" } },
    { trigger: "strictement superieur", action: { type: "punctuation", value: ">" } },
    { trigger: "strictement inférieur", action: { type: "punctuation", value: "<" } },
    { trigger: "strictement inferieur", action: { type: "punctuation", value: "<" } },
    { trigger: "supérieur ou égal", action: { type: "punctuation", value: "≥" } },
    { trigger: "superieur ou egal", action: { type: "punctuation", value: "≥" } },
    { trigger: "inférieur ou égal", action: { type: "punctuation", value: "≤" } },
    { trigger: "inferieur ou egal", action: { type: "punctuation", value: "≤" } },
    { trigger: "équivalent à", action: { type: "punctuation", value: "≡" } },
    { trigger: "equivalent a", action: { type: "punctuation", value: "≡" } },
    { trigger: "implique", action: { type: "punctuation", value: "⇒" } },
    { trigger: "flèche vers la droite", action: { type: "punctuation", value: "⇒" } },
    { trigger: "fleche vers la droite", action: { type: "punctuation", value: "⇒" } },
    { trigger: "équivaut à", action: { type: "punctuation", value: "⇔" } },
    { trigger: "equivaut a", action: { type: "punctuation", value: "⇔" } },
    { trigger: "si et seulement si", action: { type: "punctuation", value: "⇔" } },
    { trigger: "appartient à", action: { type: "punctuation", value: "∈" } },
    { trigger: "appartient a", action: { type: "punctuation", value: "∈" } },
    { trigger: "n'appartient pas à", action: { type: "punctuation", value: "∉" } },
    { trigger: "n appartient pas a", action: { type: "punctuation", value: "∉" } },
    { trigger: "inclus dans", action: { type: "punctuation", value: "⊂" } },
    { trigger: "union", action: { type: "punctuation", value: "∪" } },
    { trigger: "inter", action: { type: "punctuation", value: "∩" } },
    { trigger: "intersection", action: { type: "punctuation", value: "∩" } },
    { trigger: "pour tout", action: { type: "punctuation", value: "∀" } },
    { trigger: "quel que soit", action: { type: "punctuation", value: "∀" } },
    { trigger: "il existe", action: { type: "punctuation", value: "∃" } },
    { trigger: "ensemble vide", action: { type: "punctuation", value: "∅" } },
    { trigger: "degré", action: { type: "punctuation", value: "°" } },
    { trigger: "degre", action: { type: "punctuation", value: "°" } },
    { trigger: "degrés", action: { type: "punctuation", value: "°" } },
    { trigger: "degrés celsius", action: { type: "punctuation", value: "°C" } },
    { trigger: "degres celsius", action: { type: "punctuation", value: "°C" } },
    { trigger: "kelvin", action: { type: "punctuation", value: "K" } },
    { trigger: "mole", action: { type: "punctuation", value: " mol" } },
    { trigger: "moles", action: { type: "punctuation", value: " mol" } },
    { trigger: "joule", action: { type: "punctuation", value: " J" } },
    { trigger: "joules", action: { type: "punctuation", value: " J" } },
    { trigger: "newton", action: { type: "punctuation", value: " N" } },
    { trigger: "watt", action: { type: "punctuation", value: " W" } },
    { trigger: "watts", action: { type: "punctuation", value: " W" } },
    { trigger: "ampère", action: { type: "punctuation", value: " A" } },
    { trigger: "ampere", action: { type: "punctuation", value: " A" } },
    { trigger: "ampères", action: { type: "punctuation", value: " A" } },
    { trigger: "volt", action: { type: "punctuation", value: " V" } },
    { trigger: "volts", action: { type: "punctuation", value: " V" } },
    { trigger: "ohm", action: { type: "punctuation", value: " Ω" } },
    { trigger: "ohms", action: { type: "punctuation", value: " Ω" } },
    { trigger: "hertz", action: { type: "punctuation", value: " Hz" } },
    { trigger: "nanomètre", action: { type: "punctuation", value: " nm" } },
    { trigger: "nanometre", action: { type: "punctuation", value: " nm" } },
    { trigger: "micromètre", action: { type: "punctuation", value: " µm" } },
    { trigger: "micrometre", action: { type: "punctuation", value: " µm" } },
    { trigger: "millimètre", action: { type: "punctuation", value: " mm" } },
    { trigger: "millimetre", action: { type: "punctuation", value: " mm" } },
    { trigger: "centimètre", action: { type: "punctuation", value: " cm" } },
    { trigger: "centimetre", action: { type: "punctuation", value: " cm" } },
    { trigger: "kilogramme", action: { type: "punctuation", value: " kg" } },
    { trigger: "vecteur", action: { type: "punctuation", value: " ⃗" } },
    { trigger: "charge positive", action: { type: "punctuation", value: "⁺" } },
    { trigger: "charge negative", action: { type: "punctuation", value: "⁻" } },
    { trigger: "charge négative", action: { type: "punctuation", value: "⁻" } },
    { trigger: "degré celsius", action: { type: "punctuation", value: "°C" } },
    { trigger: "plus ou moins", action: { type: "punctuation", value: "±" } },
    { trigger: "pour mille", action: { type: "punctuation", value: "‰" } },
    { trigger: "pourmille", action: { type: "punctuation", value: "‰" } },
    { trigger: "angle", action: { type: "punctuation", value: "∠" } },
    { trigger: "perpendiculaire", action: { type: "punctuation", value: "⊥" } },
    { trigger: "parallèle", action: { type: "punctuation", value: "∥" } },
    { trigger: "nabla", action: { type: "punctuation", value: "∇" } },
    { trigger: "gradient", action: { type: "punctuation", value: "∇" } },
    { trigger: "divergence", action: { type: "punctuation", value: "∇·" } },
    { trigger: "rotationnel", action: { type: "punctuation", value: "∇×" } },
    { trigger: "flèche de réaction", action: { type: "punctuation", value: " ➔ " } },
    { trigger: "fleche de reaction", action: { type: "punctuation", value: " ➔ " } },
    { trigger: "réaction", action: { type: "punctuation", value: " ➔ " } },
    { trigger: "reaction", action: { type: "punctuation", value: " ➔ " } },
    { trigger: "équilibre chimique", action: { type: "punctuation", value: " ⇌ " } },
    { trigger: "equilibre chimique", action: { type: "punctuation", value: " ⇌ " } },
    { trigger: "précipité", action: { type: "punctuation", value: "↓" } },
    { trigger: "precipite", action: { type: "punctuation", value: "↓" } },
    { trigger: "dégagement gazeux", action: { type: "punctuation", value: "↑" } },
    { trigger: "degagement gazeux", action: { type: "punctuation", value: "↑" } },
    { trigger: "électron", action: { type: "punctuation", value: "e⁻" } },
    { trigger: "electron", action: { type: "punctuation", value: "e⁻" } },
    { trigger: "proton", action: { type: "punctuation", value: "p⁺" } },
    { trigger: "neutron", action: { type: "punctuation", value: "n⁰" } },
    { trigger: "fraction", action: { type: "punctuation", value: "/" } },
    { trigger: "un demi", action: { type: "punctuation", value: "½" } },
    { trigger: "un tiers", action: { type: "punctuation", value: "⅓" } },
    { trigger: "un quart", action: { type: "punctuation", value: "¼" } },
    { trigger: "trois quarts", action: { type: "punctuation", value: "¾" } },
    

    // Structure
    { trigger: "à la ligne", action: { type: "line_break" } },
    { trigger: "a la ligne", action: { type: "line_break" } },
    { trigger: "aller à la ligne", action: { type: "line_break" } },
    { trigger: "aller a la ligne", action: { type: "line_break" } },
    { trigger: "passer à la ligne", action: { type: "line_break" } },
    { trigger: "passer a la ligne", action: { type: "line_break" } },
    { trigger: "retour à la ligne", action: { type: "line_break" } },
    { trigger: "retour a la ligne", action: { type: "line_break" } },
    { trigger: "retour ligne", action: { type: "line_break" } },
    { trigger: "saut de ligne", action: { type: "line_break" } },
    { trigger: "nouvelle ligne", action: { type: "line_break" } },
    { trigger: "nouveau ligne", action: { type: "line_break" } },
    { trigger: "un nouveau ligne", action: { type: "line_break" } },
    { trigger: "une nouvelle ligne", action: { type: "line_break" } },
    { trigger: "ligne suivante", action: { type: "line_break" } },

    { trigger: "nouveau paragraphe", action: { type: "paragraph_break" } },
    { trigger: "un nouveau paragraphe", action: { type: "paragraph_break" } },
    { trigger: "paragraphe suivant", action: { type: "paragraph_break" } },
    { trigger: "saut de paragraphe", action: { type: "paragraph_break" } },
    { trigger: "passer au paragraphe", action: { type: "paragraph_break" } },
    { trigger: "aller au paragraphe", action: { type: "paragraph_break" } },
    { trigger: "paragraphe", action: { type: "paragraph_break" } },
    { trigger: "parangraphe", action: { type: "paragraph_break" } },

    { trigger: "nouvelle section", action: { type: "new_section" } },

    // Capitalization
    { trigger: "tout en majuscules", action: { type: "caps_lock", enabled: true } },
    { trigger: "tout en majuscule", action: { type: "caps_lock", enabled: true } },
    { trigger: "fin des majuscules", action: { type: "caps_lock", enabled: false } },
    { trigger: "fin du majuscule", action: { type: "caps_lock", enabled: false } },
    { trigger: "tout en minuscules", action: { type: "lowercase_mode", enabled: true } },
    { trigger: "tout en minuscule", action: { type: "lowercase_mode", enabled: true } },
    { trigger: "majuscule", action: { type: "capitalize_next" } },

    // Formatting
    { trigger: "fin du gras", action: { type: "toggle_bold", enabled: false } },
    { trigger: "fin gras", action: { type: "toggle_bold", enabled: false } },
    { trigger: "en gras", action: { type: "toggle_bold", enabled: true } },
    { trigger: "gras", action: { type: "toggle_bold", enabled: true } },
    { trigger: "fin de l'italique", action: { type: "toggle_italic", enabled: false } },
    { trigger: "fin italique", action: { type: "toggle_italic", enabled: false } },
    { trigger: "en italique", action: { type: "toggle_italic", enabled: true } },
    { trigger: "italique", action: { type: "toggle_italic", enabled: true } },
    { trigger: "fin du soulignement", action: { type: "toggle_underline", enabled: false } },
    { trigger: "fin souligné", action: { type: "toggle_underline", enabled: false } },
    { trigger: "en souligné", action: { type: "toggle_underline", enabled: true } },
    { trigger: "souligné", action: { type: "toggle_underline", enabled: true } },
    { trigger: "souligner", action: { type: "toggle_underline", enabled: true } },
    { trigger: "fin du barré", action: { type: "toggle_strikethrough", enabled: false } },
    { trigger: "fin barré", action: { type: "toggle_strikethrough", enabled: false } },
    { trigger: "barré", action: { type: "toggle_strikethrough", enabled: true } },
    { trigger: "exposant", action: { type: "toggle_superscript" } },
    { trigger: "en exposant", action: { type: "toggle_superscript" } },
    { trigger: "fin d'exposant", action: { type: "toggle_superscript" } },
    { trigger: "fin exposant", action: { type: "toggle_superscript" } },
    { trigger: "indice", action: { type: "toggle_subscript" } },
    { trigger: "en indice", action: { type: "toggle_subscript" } },
    { trigger: "fin d'indice", action: { type: "toggle_subscript" } },
    { trigger: "fin indice", action: { type: "toggle_subscript" } },

    // Headings
    { trigger: "nouveau titre", action: { type: "heading", level: 1 } },
    { trigger: "ajouter un titre", action: { type: "heading", level: 1 } },
    { trigger: "mettre un titre", action: { type: "heading", level: 1 } },
    { trigger: "met un titre", action: { type: "heading", level: 1 } },
    { trigger: "titre principal", action: { type: "heading", level: 1 } },
    { trigger: "titre un", action: { type: "heading", level: 1 } },
    { trigger: "titre 1", action: { type: "heading", level: 1 } },
    { trigger: "grand titre", action: { type: "heading", level: 1 } },
    { trigger: "titre deux", action: { type: "heading", level: 2 } },
    { trigger: "titre 2", action: { type: "heading", level: 2 } },
    { trigger: "sous titre", action: { type: "heading", level: 2 } },
    { trigger: "sous-titre", action: { type: "heading", level: 2 } },
    { trigger: "petit titre", action: { type: "heading", level: 2 } },
    { trigger: "titre trois", action: { type: "heading", level: 3 } },
    { trigger: "titre 3", action: { type: "heading", level: 3 } },
    { trigger: "titre", action: { type: "heading", level: 1 } },

    // Lists
    { trigger: "commencer une liste numérotée", action: { type: "list_ordered" } },
    { trigger: "commencer une liste numerotee", action: { type: "list_ordered" } },
    { trigger: "liste numérotée", action: { type: "list_ordered" } },
    { trigger: "liste numerotee", action: { type: "list_ordered" } },
    { trigger: "commencer une liste", action: { type: "list_unordered" } },
    { trigger: "liste à puces", action: { type: "list_unordered" } },
    { trigger: "liste a puces", action: { type: "list_unordered" } },
    { trigger: "premier élément", action: { type: "list_item" } },
    { trigger: "premier element", action: { type: "list_item" } },
    { trigger: "élément suivant", action: { type: "list_item" } },
    { trigger: "element suivant", action: { type: "list_item" } },
    { trigger: "deuxième élément", action: { type: "list_item" } },
    { trigger: "troisième élément", action: { type: "list_item" } },
    { trigger: "fin de la liste", action: { type: "end_list" } },
    { trigger: "fin de liste", action: { type: "end_list" } },

    // Editing
    { trigger: "annuler", action: { type: "undo" } },
    { trigger: "rétablir", action: { type: "redo" } },
    { trigger: "retablir", action: { type: "redo" } },
    { trigger: "supprimer le dernier mot", action: { type: "delete_last_word" } },
    { trigger: "effacer le dernier mot", action: { type: "delete_last_word" } },
    { trigger: "supprimer la dernière phrase", action: { type: "delete_last_sentence" } },
    { trigger: "effacer la dernière phrase", action: { type: "delete_last_sentence" } },
    { trigger: "supprimer le paragraphe", action: { type: "delete_paragraph" } },
    { trigger: "effacer le paragraphe", action: { type: "delete_paragraph" } },
    { trigger: "aller au début", action: { type: "go_to_start" } },
    { trigger: "aller au debut", action: { type: "go_to_start" } },
    { trigger: "aller à la fin", action: { type: "go_to_end" } },
    { trigger: "aller a la fin", action: { type: "go_to_end" } },
  ],
  en: [
    // Punctuation
    { trigger: "question mark", action: { type: "punctuation", value: "?" } },
    { trigger: "exclamation mark", action: { type: "punctuation", value: "!" } },
    { trigger: "exclamation point", action: { type: "punctuation", value: "!" } },
    { trigger: "full stop", action: { type: "punctuation", value: "." } },
    { trigger: "period", action: { type: "punctuation", value: "." } },
    { trigger: "comma", action: { type: "punctuation", value: "," } },
    { trigger: "colon", action: { type: "punctuation", value: ":" } },
    { trigger: "semicolon", action: { type: "punctuation", value: ";" } },
    { trigger: "open parenthesis", action: { type: "punctuation", value: "(" } },
    { trigger: "close parenthesis", action: { type: "punctuation", value: ")" } },
    { trigger: "open quote", action: { type: "punctuation", value: '"' } },
    { trigger: "close quote", action: { type: "punctuation", value: '"' } },
    { trigger: "em dash", action: { type: "punctuation", value: "—" } },
    { trigger: "hyphen", action: { type: "punctuation", value: "-" } },

    // Structure
    { trigger: "new line", action: { type: "line_break" } },
    { trigger: "line break", action: { type: "line_break" } },
    { trigger: "new paragraph", action: { type: "paragraph_break" } },
    { trigger: "next paragraph", action: { type: "paragraph_break" } },
    { trigger: "paragraph", action: { type: "paragraph_break" } },
    { trigger: "new section", action: { type: "new_section" } },

    // Capitalization
    { trigger: "all caps", action: { type: "caps_lock", enabled: true } },
    { trigger: "end caps", action: { type: "caps_lock", enabled: false } },
    { trigger: "capital", action: { type: "capitalize_next" } },

    // Formatting
    { trigger: "end bold", action: { type: "toggle_bold", enabled: false } },
    { trigger: "bold", action: { type: "toggle_bold", enabled: true } },
    { trigger: "end italic", action: { type: "toggle_italic", enabled: false } },
    { trigger: "italic", action: { type: "toggle_italic", enabled: true } },
    { trigger: "end underline", action: { type: "toggle_underline", enabled: false } },
    { trigger: "underline", action: { type: "toggle_underline", enabled: true } },

    // Headings
    { trigger: "heading one", action: { type: "heading", level: 1 } },
    { trigger: "heading 1", action: { type: "heading", level: 1 } },
    { trigger: "title", action: { type: "heading", level: 1 } },
    { trigger: "heading two", action: { type: "heading", level: 2 } },
    { trigger: "heading 2", action: { type: "heading", level: 2 } },
    { trigger: "subtitle", action: { type: "heading", level: 2 } },
    { trigger: "heading three", action: { type: "heading", level: 3 } },
    { trigger: "heading 3", action: { type: "heading", level: 3 } },

    // Lists
    { trigger: "start numbered list", action: { type: "list_ordered" } },
    { trigger: "numbered list", action: { type: "list_ordered" } },
    { trigger: "start bullet list", action: { type: "list_unordered" } },
    { trigger: "bullet list", action: { type: "list_unordered" } },
    { trigger: "start list", action: { type: "list_unordered" } },
    { trigger: "next item", action: { type: "list_item" } },
    { trigger: "end list", action: { type: "end_list" } },

    // Editing
    { trigger: "undo", action: { type: "undo" } },
    { trigger: "redo", action: { type: "redo" } },
    { trigger: "delete last word", action: { type: "delete_last_word" } },
    { trigger: "delete last sentence", action: { type: "delete_last_sentence" } },
  ],
  ar: [
    { trigger: "عرض الرموز", action: { type: "show_symbols" } },
    { trigger: "علامة استفهام", action: { type: "punctuation", value: "؟" } },
    { trigger: "استفهام", action: { type: "punctuation", value: "؟" } },
    { trigger: "علامة تعجب", action: { type: "punctuation", value: "!" } },
    { trigger: "تعجب", action: { type: "punctuation", value: "!" } },
    { trigger: "فاصلة", action: { type: "punctuation", value: "،" } },
    { trigger: "نقطة", action: { type: "punctuation", value: "." } },
    { trigger: "نقطتان", action: { type: "punctuation", value: ":" } },
    { trigger: "نقطتين", action: { type: "punctuation", value: ":" } },
    { trigger: "فاصلة منقوطة", action: { type: "punctuation", value: "؛" } },
    { trigger: "قوس مفتوح", action: { type: "punctuation", value: "(" } },
    { trigger: "قوس مغلق", action: { type: "punctuation", value: ")" } },
    { trigger: "سطر جديد", action: { type: "line_break" } },
    { trigger: "فقرة جديدة", action: { type: "paragraph_break" } },
    { trigger: "يساوي", action: { type: "punctuation", value: " = " } },
    { trigger: "زائد", action: { type: "punctuation", value: " + " } },
    { trigger: "ناقص", action: { type: "punctuation", value: " - " } },
    { trigger: "ضرب", action: { type: "punctuation", value: " × " } },
    { trigger: "قسمة", action: { type: "punctuation", value: " ÷ " } },
    { trigger: "بالمائة", action: { type: "punctuation", value: "%" } },
    { trigger: "في المائة", action: { type: "punctuation", value: "%" } },
    { trigger: "مربع", action: { type: "punctuation", value: "#" } },
    { trigger: "يورو", action: { type: "punctuation", value: " €" } },
    { trigger: "دولار", action: { type: "punctuation", value: " $" } },
    { trigger: "تراجع", action: { type: "undo" } },
    { trigger: "إلغاء التراجع", action: { type: "redo" } },
    { trigger: "حذف الكلمة الأخيرة", action: { type: "delete_last_word" } },
  ],
};

// Process dictionaries to add normalized triggers
const COMMAND_DICTIONARY: Record<string, CommandMapping[]> = {};
for (const lang of Object.keys(RAW_COMMAND_DICTIONARY)) {
  const mapped = RAW_COMMAND_DICTIONARY[lang].map((item) => ({
    ...item,
    normalizedTrigger: normalizeString(item.trigger),
  }));
  mapped.sort((a, b) => b.normalizedTrigger.length - a.normalizedTrigger.length);
  COMMAND_DICTIONARY[lang] = mapped;
}

const ESCAPE_PREFIXES = [
  "ecris le mot",
  "ecris la phrase",
  "ecris",
  "mot",
  "write the word",
  "write",
  "word",
  "escribe la palabra",
];

/**
 * Parses raw transcribed audio text into a sequence of structured VoiceActions.
 */
export function parseVoiceCommands(rawTranscript: string, langCode: string = "fr"): VoiceAction[] {
  if (!rawTranscript || !rawTranscript.trim()) return [];

  const langKey = langCode.slice(0, 2).toLowerCase();
  const commands = COMMAND_DICTIONARY[langKey] || COMMAND_DICTIONARY.fr;

  let textToParse = rawTranscript.trim();
  const actions: VoiceAction[] = [];

  while (textToParse.length > 0) {
    let matchedCommand: CommandMapping | null = null;
    let matchIndex = -1;
    let matchLength = 0;
    let isEscaped = false;

    const { normalized, map } = getNormalizedWithMap(textToParse);

    // Check for literal escaping prefixes like "écris le mot virgule"
    for (const prefix of ESCAPE_PREFIXES) {
      if (normalized.startsWith(prefix + " ")) {
        const words = textToParse.split(/\s+/);
        const prefixWordCount = prefix.split(/\s+/).length;
        if (words.length > prefixWordCount) {
          const literalWord = words[prefixWordCount];
          actions.push({ type: "text", value: literalWord });
          const consumedLength = words.slice(0, prefixWordCount + 1).join(" ").length;
          textToParse = textToParse.slice(consumedLength).trim();
          isEscaped = true;
          break;
        }
      }
    }

    if (isEscaped) continue;

    // Search for earliest/longest command trigger match in normalized stream
    for (const cmd of commands) {
      const triggerNorm = cmd.normalizedTrigger;
      if (!triggerNorm) continue;

      const isWord = /^[a-z0-9à-ÿ]+$/i.test(triggerNorm);
      const escaped = escapeRegExp(triggerNorm);
      const regex = isWord
        ? new RegExp(`(?:^|\\b)${escaped}(?:\\b|$)`, "i")
        : new RegExp(`(?:^|\\s|\\b)${escaped}(?:\\s|\\b|$)`, "i");
      const match = regex.exec(normalized);

      if (match) {
        const idx = match.index;
        if (
          matchIndex === -1 ||
          idx < matchIndex ||
          (idx === matchIndex && match[0].length > matchLength)
        ) {
          matchIndex = idx;
          matchLength = match[0].length;
          matchedCommand = cmd;
        }
      }
    }

    if (matchedCommand && matchIndex >= 0 && map.length > 0) {
      // Map normalized range back to exact character indices in textToParse
      const startOriginalIdx = map[matchIndex];
      const normEndIdx = matchIndex + matchLength - 1;
      const endOriginalIdx = normEndIdx < map.length ? map[normEndIdx] + 1 : textToParse.length;

      // Extract text prior to command
      if (startOriginalIdx > 0) {
        const preText = textToParse.slice(0, startOriginalIdx).trim();
        if (preText) {
          actions.push({ type: "text", value: cleanTextChunk(preText) });
        }
      }

      // Add parsed command action
      actions.push(matchedCommand.action);

      // Advance past matched command in textToParse
      textToParse = textToParse.slice(endOriginalIdx).trim();
      textToParse = textToParse.replace(/^[.,;:!?\s]+/, "");
    } else {
      // No remaining commands found; consume remaining text
      const cleaned = cleanTextChunk(textToParse);
      if (cleaned) {
        actions.push({ type: "text", value: cleaned });
      }
      break;
    }
  }

  return actions;
}

function cleanTextChunk(text: string): string {
  if (!text) return "";
  // Strip orphan leading/trailing punctuation artifacts if any
  return text.trim();
}

function escapeRegExp(string: string): string {
  return string.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

