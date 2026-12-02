import Papa from "papaparse";
import JSZip from "jszip";
import { jsPDF } from "jspdf";
import QRCode from "qrcode";
import * as pdfjsLib from "pdfjs-dist";
import { safeHtml2Canvas } from "./pdfSanitizer";
import { cleanupCanvas } from "./exportEngine";
import {
  compressBlobSilently,
  compressAnyImportedAssetInBackground,
} from "./documentCompressionEngine";
import {
  buildXlsxBuffer,
  readExcelFirstSheetAsObjects,
  rowsFromObjects,
} from "../lib/excelWorkbook";
import { sanitizeRichHtml } from "../lib/sanitizeHtml";

export type RecipientGender = "M" | "F";

export interface MailMergeRecipient {
  id: string;
  firstName: string;
  lastName: string;
  gender: RecipientGender;
  mention: string;
  email?: string;
  phone?: string;
  extraFields: Record<string, string>;
}

export interface MailMergeSharedFields {
  formation: string;
  organisation: string;
  date: string;
  lieu: string;
  signataire: string;
  titreSignataire: string;
  responsable: string;
  prefixeNumero: string;
  formuleFemme: string;
  formuleHomme: string;
  recipientNameFont?: string;
}

export const RECIPIENT_NAME_FONT_OPTIONS: { label: string; value: string; sample: string }[] = [
  { label: "Playfair Display (Classique)", value: "'Playfair Display', Georgia, serif", sample: "Élégant & Académique" },
  { label: "Georgia (Traditionnel)", value: "Georgia, 'Times New Roman', serif", sample: "Officiel & Sobre" },
  { label: "Cinzel (Prestigieux)", value: "'Cinzel', Georgia, serif", sample: "Majuscules Nobles" },
  { label: "Cormorant Garamond (Raffiné)", value: "'Cormorant Garamond', Georgia, serif", sample: "Diplôme de Luxe" },
  { label: "Lora (Éditorial)", value: "'Lora', Georgia, serif", sample: "Doux & Moderne" },
  { label: "Great Vibes (Calligraphie)", value: "'Great Vibes', 'Brush Script MT', cursive", sample: "Manuscrit Prestige" },
  { label: "Montserrat (Moderne)", value: "'Montserrat', 'Segoe UI', sans-serif", sample: "Contemporain & Net" },
  { label: "Poppins (Géométrique)", value: "'Poppins', 'Segoe UI', sans-serif", sample: "Clair & Dynamique" },
  { label: "Times New Roman (Formel)", value: "'Times New Roman', Times, serif", sample: "Administratif" },
  { label: "Inter (Minimaliste)", value: "'Inter', 'Segoe UI', Arial, sans-serif", sample: "Épuré & Lisible" },
];

export interface MailMergeBrandingOverlay {
  logoDataUrl?: string;
  signatureDataUrl?: string;
  stampDataUrl?: string;
  enableQrCode?: boolean;
  qrPosition?: "bottom-right" | "bottom-left" | "top-right";
}

export interface SavedMailMergeCohort {
  id: string;
  name: string;
  savedAt: string;
  recipients: MailMergeRecipient[];
  customColumns: string[];
}

export interface PdfMergeField {
  id: string;
  label: string;
  template: string;
  xPercent: number;
  yPercent: number;
  fontSizePx: number;
  color: string;
  bold: boolean;
  italic?: boolean;
  align: "left" | "center" | "right";
  fontFamily?: string;
}

export interface MailMergeVariableChip {
  token: string;
  label: string;
  example: string;
}

export const DESIGNATION_PRESETS: { label: string; femme: string; homme: string }[] = [
  { label: "la nommée / le nommé", femme: "la nommée", homme: "le nommé" },
  { label: "Madame / Monsieur", femme: "Madame", homme: "Monsieur" },
  { label: "la lauréate / le lauréat", femme: "la lauréate", homme: "le lauréat" },
  { label: "la participante / le participant", femme: "la participante", homme: "le participant" },
  { label: "Mlle / M.", femme: "Mlle", homme: "M." },
  { label: "Sans formule", femme: "", homme: "" },
];

export const CORE_MAIL_MERGE_CHIPS: MailMergeVariableChip[] = [
  { token: "{{designation}}", label: "Formule (F/H)", example: "la nommée" },
  { token: "{{designation_maj}}", label: "Formule Maj.", example: "La nommée" },
  { token: "{{nom_complet}}", label: "Prénom NOM", example: "Aïcha KONÉ" },
  { token: "{{prenom}}", label: "Prénom", example: "Aïcha" },
  { token: "{{nom}}", label: "Nom", example: "KONÉ" },
  { token: "{{civilite}}", label: "Monsieur / Madame", example: "Madame" },
  { token: "{{civilite_courte}}", label: "M. / Mme", example: "Mme" },
  { token: "{{accord_e}}", label: "Accord (e)", example: "diplômé{{accord_e}}" },
  { token: "{{mention}}", label: "Mention / Rôle", example: "Très Bien" },
  { token: "{{numero}}", label: "Numéro auto", example: "CERT-2026-001" },
  { token: "{{formation}}", label: "Formation / Objet", example: "Marketing Digital" },
  { token: "{{organisation}}", label: "Organisation", example: "Académie Simplify" },
  { token: "{{date}}", label: "Date", example: "23/11/2026" },
  { token: "{{lieu}}", label: "Lieu / Ville", example: "Cotonou" },
];

const COHORTS_STORAGE_KEY = "simplify_mail_merge_cohorts_v1";

const FEMALE_NAMES_SET = new Set([
  // West & Central African / Arabic / Maghreb female names
  "aicha", "aissatou", "aissata", "aminata", "amina", "aminatou", "fatou", "fatoumata",
  "fatima", "fatimata", "mariam", "mariama", "mariame", "kadiatou", "khadija", "khadidja",
  "khadidjatou", "rokia", "rokiatou", "salimatou", "salimata", "rahmata", "rahmatou",
  "fanta", "bintou", "binta", "awa", "hawa", "oumou", "oumi", "hadja", "mame", "ndeye",
  "khady", "astou", "ramatoulaye", "maimouna", "balkissa", "balkis", "nafissatou", "nafissa",
  "salamata", "salamatou", "halima", "halimatou", "samira", "latifa", "malika", "farida",
  "karima", "loubna", "meriem", "salma", "hana", "imane", "ikram", "kenza", "sanaa", "sana",
  "souad", "wafa", "zohra", "amira", "nour", "djamila", "rachida", "farah", "asmaa", "asma",
  "chaima", "marwa", "habiba", "habibatou", "zainab", "zeynab", "zeynabou", "zenab",
  "sadiatou", "sadia", "faidatou", "faida", "faiza", "faouzia", "fawzia", "shakira",
  "chakiratou", "rafiatou", "rafia", "safiatou", "safia", "shafiatou", "nadia", "nadira",
  "nadiatou", "mouniratou", "mounira", "mounia", "soumaya", "soumeya", "hajar", "hajara",
  "assiatou", "assia", "abibatou", "abiba", "adizatou", "adiza", "alimatou", "alimata",
  "barakatou", "baraka", "cherifatou", "cherifa", "djamilatou", "djeneba", "djenabou",
  "fati", "fatihatou", "hadiza", "hadizatou", "hafsatou", "hafsa", "hassanatou", "hassana",
  "houssainatou", "ikimatou", "jamila", "jamilatou", "kadidja", "kadidjatou", "kalimatou",
  "karimatou", "kafilatou", "latifatou", "madina", "madinatou", "mariatou", "mariette",
  "meryem", "nabila", "nabilatou", "naima", "naimatou", "nasiratou", "niamatou", "nouratou",
  "oumaroune", "rabi", "rabiatou", "raihanatou", "raissa", "rakia", "rakiatou", "ramata",
  "ramatou", "rashida", "razakiyatou", "roukaya", "roukayatou", "sabiratou", "sakinatou",
  "sakina", "saliha", "samiratou", "sarata", "saratou", "sherifatou", "sidikatou", "sira",
  "taibatou", "wasilatou", "yamina", "yasmina", "yasmine", "yasminatou", "zahra", "zakia",
  "zakiatou", "zalia", "zaliatou", "zoulfa", "zouleyha", "adjoa", "akoua", "akossiwa",
  "amivi", "ayaba", "sena", "senami", "mahugnon", "fifame", "gbemisola", "folake", "yemi",
  "chidinma", "ngozi", "amaka", "funke", "tolu", "blessing", "precious", "joy", "peace",
  "charity", "mercy", "faith", "hope", "patience", "comfort", "gloria", "gladys", "eunice",
  // French & International female names
  "marie", "sophie", "claire", "julie", "sarah", "sara", "nadine", "mireille", "nathalie",
  "isabelle", "christine", "catherine", "beatrice", "caroline", "celine", "chloe", "elodie",
  "emilie", "eva", "fanny", "florence", "helen", "helene", "ines", "jeanne", "jessica",
  "josiane", "justine", "laura", "laure", "lea", "lisa", "louise", "lucie", "lydia",
  "manon", "margaux", "marine", "marion", "melanie", "monique", "myriam", "nina", "noemie",
  "oceane", "olivia", "patricia", "pauline", "rachel", "rebecca", "roseline", "sabine",
  "sandrine", "sylvie", "tatiana", "valerie", "vanessa", "veronique", "victoria", "virginie",
  "zoe", "esther", "grace", "ruth", "naomi", "abigail", "diana", "elena", "anna", "anne",
  "alice", "amandine", "audrey", "aurelie", "charlotte", "corinne", "delphine", "diane",
  "estelle", "evelyne", "fabiola", "francoise", "gabrielle", "genevieve", "ghislaine",
  "gisele", "hortense", "irene", "jacqueline", "jennifer", "judith", "juliette", "karine",
  "laetitia", "leila", "linda", "madeleine", "martine", "maud", "michele", "muriel",
  "nadege", "natacha", "nicole", "odette", "odile", "pascaline", "prisca", "regine",
  "rolande", "rose", "salome", "solange", "sonia", "stephanie", "suzanne", "therese",
  "viviane", "yolande", "yvette", "yvonne", "adeline", "agathe", "agnes", "alexandra",
  "aline", "anais", "angele", "angelique", "antoinette", "ariane", "armelle", "astrid",
  "axelle", "barbara", "bernadette", "berthe", "blandine", "brigitte", "carine", "carla",
  "carmen", "cecile", "chantal", "christelle", "christiane", "cindy", "clarisse", "claudine",
  "clemence", "colette", "constance", "coral", "coralie", "cynthia", "danielle", "deborah",
  "denise", "dorothee", "edith", "edwige", "eleonore", "eliane", "elisa", "elisabeth",
  "elise", "ella", "elsa", "emmanuelle", "eugenie", "eve", "fabienne", "felicie",
  "fernande", "fiona", "flora", "flore", "gaelle", "germaine", "gilberte", "gloria",
  "guylene", "gwenaelle", "heloise", "henriette", "honorine", "ingrid", "iris", "irmine",
  "jade", "janine", "jeannette", "jeannine", "joelle", "johanna", "josephe", "josephine",
  "judicaelle", "julia", "karen", "katia", "kelly", "larissa", "laurence", "laurene",
  "laurine", "lena", "leonie", "leslie", "liliane", "line", "lise", "lola", "lorette",
  "lorraine", "lou", "lucille", "lucrece", "lydie", "maelle", "maeva", "magali", "magalie",
  "manuela", "marcelle", "marguerite", "marianne", "marina", "marjolaine", "marlene",
  "marthe", "mathilde", "melissa", "melodie", "mercedes", "micheline", "mirabelle",
  "morgane", "mylena", "mylene", "nadia", "nancy", "naomie", "natasha", "nelly", "noelle",
  "nolwenn", "norah", "oceane", "octavie", "olga", "ophelie", "oriane", "pamela", "paola",
  "pascale", "paulette", "pelagie", "perrine", "philomene", "pierrette", "priscille",
  "pulcherie", "rachelle", "reine", "renee", "rita", "romane", "rosalie", "rosette",
  "roxane", "sabrina", "sandra", "severine", "sharon", "sibylle", "simone", "simonne",
  "solene", "stella", "stella", "sylviane", "tania", "tessa", "tiffany", "ursule",
  "valentine", "vanina", "victoire", "violaine", "violette", "wendy", "yveline",
]);

const MALE_NAMES_SET = new Set([
  // West & Central African / Arabic / Maghreb male names
  "adnan", "adnane", "salifou", "salif", "ibrahim", "ibrahima", "moussa", "mamadou",
  "abdoulaye", "abdoul", "abdou", "abdul", "youssouf", "youssef", "mohamed", "mohammed",
  "mouhamed", "mahamadou", "ahmed", "ahmad", "karim", "karimou", "rachid", "rachidou",
  "rashid", "issaka", "issa", "issouf", "issoufou", "oumar", "oumarou", "omar", "amadu",
  "amadou", "hamadou", "hamidou", "hamid", "boubacar", "bakary", "baba", "babatunde",
  "cheikh", "cheick", "daouda", "djibril", "drissa", "idrissa", "idris", "ismail", "ismaila",
  "kader", "lassana", "lassina", "mahmoud", "malik", "malick", "modibo", "moriba", "mory",
  "moustapha", "mustapha", "nasser", "nassirou", "nourou", "noureddine", "ousmane", "osman",
  "razak", "razack", "sadik", "sadiq", "said", "saidou", "saliou", "sambou", "seidou",
  "seydou", "sekou", "souleymane", "soumaila", "tidiane", "yacouba", "yahya", "yakubu",
  "zakaria", "zakari", "zakariyya", "zaki", "aziz", "farid", "fawaz", "fouad", "habib",
  "hakim", "hamza", "hassan", "hassane", "hicham", "housseini", "housseyn", "jalil", "jamal",
  "khalid", "khalil", "latif", "mehdi", "mourad", "nabil", "nadir", "naim", "omar",
  "rafik", "rafiou", "rami", "redouane", "riad", "sabir", "salah", "salim", "samir",
  "sofiane", "tarek", "tariq", "walid", "wassim", "yassine", "yassin", "younis", "younes",
  "koffi", "komi", "komlan", "yao", "kwame", "kwesi", "kofi", "mensah", "kodjo", "kokou",
  "dossou", "sossou", "tossa", "femi", "tunde", "chidi", "emeka", "adebayo", "segun",
  // French & International male names
  "jean", "pierre", "paul", "jacques", "michel", "alain", "bernard", "christian", "daniel",
  "david", "denis", "didier", "eric", "franck", "francois", "frederic", "gerard", "gilles",
  "guillaume", "henri", "herve", "hugues", "jacques", "jerome", "joel", "jonathan", "joseph",
  "julien", "kevin", "laurent", "lionel", "loic", "louis", "luc", "lucas", "marc", "marcel",
  "martin", "mathieu", "matthieu", "maxime", "nicolas", "noel", "olivier", "pascal",
  "patrice", "patrick", "philippe", "quentin", "raphael", "raymond", "remi", "remy",
  "renaud", "rene", "richard", "robert", "roger", "roland", "romain", "samuel", "sebastien",
  "serge", "simon", "stephane", "sylvain", "thierry", "thomas", "tristan", "valentin",
  "victor", "vincent", "xavier", "yann", "yannick", "yves", "alexandre", "alexis", "anthony",
  "antoine", "arnaud", "arthur", "augustin", "aurelien", "axel", "baptiste", "bastien",
  "benjamin", "benoit", "bertrand", "boris", "brice", "bruno", "cedric", "charles",
  "christophe", "clement", "corentin", "cyril", "damien", "dylan", "edouard", "emmanuel",
  "enzo", "etienne", "fabien", "fabrice", "felix", "florent", "florian", "gabriel", "gael",
  "gautier", "geoffrey", "georges", "ghislain", "gilbert", "gregoire", "gregory", "guy",
  "hadrien", "hermann", "hippolyte", "hubert", "hugo", "ignace", "innocent", "ismael",
  "jules", "justin", "landry", "leo", "leon", "leonard", "leopold", "ludovic", "manuel",
  "mario", "marius", "martial", "mathias", "maurice", "maxence", "mederic", "michael",
  "mickael", "modeste", "moise", "nathan", "nestor", "norbert", "octave", "oscar",
  "parfait", "placide", "prosper", "raoul", "regis", "rodolphe", "rodrigue", "romaric",
  "romuald", "ronald", "rudi", "rudy", "samson", "stanislas", "steve", "steven", "tanguy",
  "theo", "theodore", "theophile", "thibault", "thibaut", "timothee", "ulrich", "urbain",
  "wilfried", "william", "willy", "wilson", "yohan", "yohann", "yvan",
]);

function normalizeKey(raw: string): string {
  return String(raw || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

function escapeHtmlSafe(val: string): string {
  return String(val ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function capitalizeFirst(str: string): string {
  const s = (str || "").trim();
  if (!s) return "";
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/**
 * Detects recipient gender across explicit hints AND ALL name tokens (handles both
 * "Prénom NOM" and "NOM Prénom" orders — e.g. "Salifou Rachida" -> "F", "Salifou Adnan" -> "M").
 */
export function inferGenderFromText(
  genderHint?: string,
  firstName?: string,
  lastName?: string
): RecipientGender {
  const hint = normalizeKey(genderHint || "");
  if (
    hint === "f" ||
    hint === "femme" ||
    hint === "fille" ||
    hint === "feminin" ||
    hint === "female" ||
    hint === "mme" ||
    hint === "madame" ||
    hint === "mlle" ||
    hint === "mademoiselle" ||
    hint === "la_nommee" ||
    hint === "la_laureate"
  ) {
    return "F";
  }
  if (
    hint === "m" ||
    hint === "h" ||
    hint === "homme" ||
    hint === "garcon" ||
    hint === "masculin" ||
    hint === "male" ||
    hint === "mr" ||
    hint === "monsieur" ||
    hint === "le_nomme" ||
    hint === "le_laureat"
  ) {
    return "M";
  }

  // Extract every word token from both firstName and lastName (handles NOM Prénom & Prénom NOM)
  const rawTokens = `${firstName || ""} ${lastName || ""}`
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .split(/[^a-z]+/)
    .filter((tok) => tok.length >= 2);

  let hasFemale = false;
  let hasMale = false;

  for (const tok of rawTokens) {
    if (FEMALE_NAMES_SET.has(tok)) hasFemale = true;
    if (MALE_NAMES_SET.has(tok)) hasMale = true;
  }

  // Notice: in West Africa, family names like "Salifou", "Moussa", "Ibrahim" are also male given names,
  // so if ANY token is clearly a female given name (e.g. "Salifou Rachida" or "Ibrahim Fatou"), return "F"!
  if (hasFemale) return "F";
  if (hasMale) return "M";

  // Safe morphological fallback for unseen feminine given names
  for (const tok of rawTokens) {
    if (
      tok.length >= 5 &&
      /(?:atou|iatou|mata|matou|ette|elle|ienne|isse|ida|ina|ine|issa|iya|iyah)$/.test(tok) &&
      !/(?:moussa|issa|idris|idrissa|lassina|soumaila|bouba|daouda|yacouba)$/.test(tok)
    ) {
      return "F";
    }
  }

  return "M";
}

/**
 * Computes all gender-aware French variables for a given recipient, respecting
 * customizable feminine/masculine designation formulas (e.g. "la nommée" / "le nommé",
 * "Madame" / "Monsieur", "la lauréate" / "le lauréat", or empty).
 */
export function resolveRecipientVariables(
  recipient: MailMergeRecipient,
  shared: MailMergeSharedFields,
  index: number
): Record<string, string> {
  const isFemale = recipient.gender === "F";
  const firstName = (recipient.firstName || "").trim();
  const lastName = (recipient.lastName || "").trim();
  const lastNameUpper = lastName.toUpperCase();
  const fullName = [firstName, lastNameUpper].filter(Boolean).join(" ").trim() || "Candidat";
  const fullNameNormal = [firstName, lastName].filter(Boolean).join(" ").trim() || "Candidat";
  const seq = String(index + 1).padStart(3, "0");
  const prefix = (shared.prefixeNumero || "CERT-2026").trim();

  const rawFemaleFormula =
    typeof shared.formuleFemme === "string" ? shared.formuleFemme.trim() : "la nommée";
  const rawMaleFormula =
    typeof shared.formuleHomme === "string" ? shared.formuleHomme.trim() : "le nommé";
  const designation = isFemale ? rawFemaleFormula : rawMaleFormula;
  const designationMaj = capitalizeFirst(designation);
  const identiteComplete = designation ? `${designation} ${fullName}` : fullName;

  const vars: Record<string, string> = {
    designation,
    designation_maj: designationMaj,
    civilite: isFemale ? "Madame" : "Monsieur",
    civilite_courte: isFemale ? "Mme" : "M.",
    accord_e: isFemale ? "e" : "",
    pronom: isFemale ? "elle" : "il",
    possessif: isFemale ? "sa" : "son",
    sexe: isFemale ? "Féminin" : "Masculin",
    prenom: firstName,
    nom: lastNameUpper,
    nom_normal: lastName,
    nom_complet: fullName,
    nom_complet_normal: fullNameNormal,
    identite_complete: identiteComplete,
    mention: (recipient.mention || "").trim(),
    email: (recipient.email || "").trim(),
    telephone: (recipient.phone || "").trim(),
    phone: (recipient.phone || "").trim(),
    numero: `${prefix}-${seq}`,
    rang: String(index + 1),
    formation: (shared.formation || "").trim(),
    organisation: (shared.organisation || "").trim(),
    date: (shared.date || "").trim(),
    lieu: (shared.lieu || "").trim(),
    signataire: (shared.signataire || "").trim(),
    titre_signataire: (shared.titreSignataire || "").trim(),
    responsable: (shared.responsable || "").trim(),
  };

  if (recipient.extraFields) {
    Object.entries(recipient.extraFields).forEach(([k, v]) => {
      const normKey = normalizeKey(k);
      if (normKey && !(normKey in vars)) {
        vars[normKey] = String(v ?? "").trim();
      } else if (normKey) {
        vars[normKey] = String(v ?? "").trim() || vars[normKey];
      }
    });
  }

  return vars;
}

const KNOWN_SAMPLE_RECIPIENTS = [
  "le nommé Joseph James",
  "la nommée Joseph James",
  "Joseph James",
  "Salifou Adnana",
  "Aïssatou Hossou",
  "Mireille Agbodjan",
];

/**
 * Generates a crisp verification QR Code PNG Data URL encoding serial number & recipient info.
 */
export async function generateVerificationQrDataUrl(payloadText: string): Promise<string> {
  try {
    return await QRCode.toDataURL(payloadText, {
      width: 180,
      margin: 1,
      errorCorrectionLevel: "M",
      color: { dark: "#0F172A", light: "#FFFFFF" },
    });
  } catch {
    return "";
  }
}

/**
 * Builds the verification payload string encoded in each candidate's unique QR code.
 */
export function buildRecipientQrPayload(
  recipient: MailMergeRecipient,
  shared: MailMergeSharedFields,
  index: number
): string {
  const vars = resolveRecipientVariables(recipient, shared, index);
  const parts = [
    `CERT:${vars.numero}`,
    `NOM:${vars.nom_complet}`,
    vars.formation ? `PROG:${vars.formation}` : "",
    vars.organisation ? `ORG:${vars.organisation}` : "",
    vars.date ? `DATE:${vars.date}` : "",
    vars.mention ? `MENTION:${vars.mention}` : "",
  ].filter(Boolean);
  return parts.join(" | ");
}

/**
 * Injects optional official branding overlays (Logo, Simplify Sign Signature, Stamp/Cachet,
 * and unique candidate Authenticity QR Code) cleanly inside the rendered page container.
 */
export function injectBrandingAndQrIntoHtml(
  html: string,
  branding?: MailMergeBrandingOverlay | null,
  qrDataUrl?: string,
  serialNumber?: string
): string {
  if (!branding) return html;
  const overlays: string[] = [];

  if (branding.logoDataUrl) {
    overlays.push(
      `<img src="${branding.logoDataUrl}" alt="Logo" data-tpl-layer="branding-logo" data-tpl-label="Logo" draggable="false" style="position:absolute; top:38px; left:48px; width:128px; max-height:74px; object-fit:contain; z-index:25; pointer-events:auto; cursor:move;" />`
    );
  }

  if (branding.signatureDataUrl) {
    overlays.push(
      `<img src="${branding.signatureDataUrl}" alt="Signature" data-tpl-layer="branding-signature" data-tpl-label="Signature" draggable="false" style="position:absolute; bottom:86px; right:104px; width:170px; max-height:76px; object-fit:contain; z-index:26; pointer-events:auto; cursor:move;" />`
    );
  }

  if (branding.stampDataUrl) {
    overlays.push(
      `<img src="${branding.stampDataUrl}" alt="Cachet" data-tpl-layer="branding-stamp" data-tpl-label="Tampon / Cachet" draggable="false" style="position:absolute; bottom:68px; right:265px; width:108px; height:108px; object-fit:contain; opacity:0.92; z-index:26; pointer-events:auto; cursor:move;" />`
    );
  }

  if (branding.enableQrCode && qrDataUrl) {
    const posStyle =
      branding.qrPosition === "bottom-left"
        ? "bottom:26px; left:30px;"
        : branding.qrPosition === "top-right"
          ? "top:26px; right:30px;"
          : "bottom:26px; right:30px;";
    const serialTag = serialNumber
      ? `<div style="font-size:8px; font-weight:800; color:#334155; text-align:center; margin-top:2px; font-family:monospace; letter-spacing:0.04em;">${escapeHtmlSafe(serialNumber)}</div>`
      : "";
    overlays.push(
      `<div data-tpl-layer="branding-qrcode" data-tpl-label="QR Code" style="position:absolute; ${posStyle} z-index:28; background:#FFFFFF; padding:5px; border-radius:8px; border:1px solid #CBD5E1; box-shadow:0 3px 10px rgba(15,23,42,0.12); pointer-events:auto; cursor:move; display:flex; flex-direction:column; align-items:center;">` +
        `<img src="${qrDataUrl}" alt="QR Code" draggable="false" style="width:66px; height:66px; display:block; pointer-events:none;" />` +
        `${serialTag}` +
      `</div>`
    );
  }

  if (overlays.length === 0) return html;
  const overlayHtml = overlays.join("");

  // Inject inside the root container div so position:absolute anchors strictly to the certificate canvas
  const lastCloseDiv = html.lastIndexOf("</div>");
  if (lastCloseDiv !== -1) {
    return `${html.slice(0, lastCloseDiv)}${overlayHtml}${html.slice(lastCloseDiv)}`;
  }
  return `<div style="position:relative; width:100%; height:100%;">${html}${overlayHtml}</div>`;
}

/**
 * Applies recipient & shared variables cleanly to an HTML template page.
 * Handles explicit {{variable}} tokens, customizable designation formulas,
 * standard Simplify sample names, and optional branding + QR code overlays.
 */
export function applyMailMergeToHtml(
  templateHtml: string,
  recipient: MailMergeRecipient,
  shared: MailMergeSharedFields,
  index: number,
  options?: {
    branding?: MailMergeBrandingOverlay | null;
    qrDataUrl?: string;
  }
): string {
  const vars = resolveRecipientVariables(recipient, shared, index);
  const rawTemplate = String(templateHtml || "");
  let output = rawTemplate;

  const hasExplicitTokens = /\{\{\s*[a-zA-Z0-9_À-ÿ -]+\s*\}\}/.test(output);
  const templateHadMentionToken = /\{\{\s*mention\s*\}\}/i.test(rawTemplate);
  const templateHadMoyenneToken = /\{\{\s*(?:moyenne|note)\s*\}\}/i.test(rawTemplate);
  const templateHadFiliereToken = /\{\{\s*(?:filiere|option|specialite)\s*\}\}/i.test(rawTemplate);

  const buildDesignationHtml = (label: string): string => {
    const cleanLabel = (label || "").trim();
    if (!cleanLabel) return "";
    return `<span data-tpl-designation="true" style="font-family:'Inter','Segoe UI',Arial,sans-serif; font-weight:400; font-style:normal; font-size:0.46em; letter-spacing:0.015em; color:#475569; margin-right:0.32em; vertical-align:baseline; text-transform:none;">${escapeHtmlSafe(cleanLabel)}</span>`;
  };

  const buildCandidateNameHtml = (fullName: string): string => {
    const rawFont = (shared.recipientNameFont || "").trim();
    const safeFont = rawFont ? rawFont.replace(/["<>]/g, "") : "";
    const fontStyle = safeFont ? `font-family:${safeFont}; ` : "";
    return `<span data-tpl-candidate-name="true" style="${fontStyle}font-weight:800;">${escapeHtmlSafe(fullName)}</span>`;
  };

  const buildStyledIdentityHtml = (designationText: string, fullNameText: string): string => {
    const desHtml = buildDesignationHtml(designationText);
    const nameHtml = buildCandidateNameHtml(fullNameText);
    return desHtml ? `${desHtml}${nameHtml}` : nameHtml;
  };

  if (hasExplicitTokens) {
    // Handle "{{designation}} {{nom_complet}}" cleanly with plain smaller non-bold designation + customizable name font
    output = output.replace(
      /\{\{\s*designation\s*\}\}\s+\{\{\s*nom_complet\s*\}\}/gi,
      buildStyledIdentityHtml(vars.designation, vars.nom_complet)
    );
    output = output.replace(
      /\{\{\s*designation_maj\s*\}\}\s+\{\{\s*nom_complet\s*\}\}/gi,
      buildStyledIdentityHtml(vars.designation_maj, vars.nom_complet)
    );
    output = output.replace(/\{\{\s*([a-zA-Z0-9_À-ÿ -]+)\s*\}\}/g, (_match, rawKey) => {
      const key = normalizeKey(rawKey);
      if (key === "identite_complete") {
        return buildStyledIdentityHtml(vars.designation, vars.nom_complet);
      }
      if (key === "designation") {
        return buildDesignationHtml(vars.designation);
      }
      if (key === "designation_maj") {
        return buildDesignationHtml(vars.designation_maj);
      }
      if (key === "nom_complet" || key === "nom_complet_normal") {
        return buildCandidateNameHtml(vars[key]);
      }
      if (key in vars) {
        return escapeHtmlSafe(vars[key]);
      }
      return "";
    });
  } else {
    // Smart fallback for ready-made Simplify templates without explicit braces
    const replacementIdentityHtml = buildStyledIdentityHtml(vars.designation, vars.nom_complet);
    let replaced = false;
    for (const sampleName of KNOWN_SAMPLE_RECIPIENTS) {
      if (output.includes(sampleName)) {
        output = output.split(sampleName).join(replacementIdentityHtml);
        replaced = true;
        break;
      }
    }
    if (!replaced) {
      output = output.replace(
        /\b(M\.|Mme|Monsieur|Madame|le nommé|la nommée)\s+[A-ZÉÈÊÀÂÎÔÙ][a-zéèêàâîôù'-]+\s+[A-ZÉÈÊÀÂÎÔÙ][a-zA-Zéèêàâîôù'-]+/i,
        replacementIdentityHtml
      );
    }
  }

  // Automatically display Mention, Moyenne/Note, Filière (and any extra fields) on the certificate
  // when provided in the candidate list and not already rendered via explicit {{...}} tokens.
  const autoBadges: string[] = [];
  const cleanMention = (recipient.mention || "").trim();
  if (cleanMention && !templateHadMentionToken) {
    autoBadges.push(
      /^mention\b/i.test(cleanMention) ? cleanMention : `Mention : ${cleanMention}`
    );
  }
  const extra = recipient.extraFields || {};
  const rawMoyenne = (extra.moyenne || extra.moyen || extra.note || "").trim();
  if (rawMoyenne && !templateHadMoyenneToken) {
    autoBadges.push(
      /^(?:moyenne|moyen|note)\b/i.test(rawMoyenne) ? rawMoyenne : `Moyenne : ${rawMoyenne}`
    );
  }
  const rawFiliere = (extra.filiere || extra.specialite || extra.option || "").trim();
  if (rawFiliere && !templateHadFiliereToken) {
    autoBadges.push(
      /^(?:fili[eè]re|sp[eé]cialit[eé]|option)\b/i.test(rawFiliere) ? rawFiliere : `Filière : ${rawFiliere}`
    );
  }
  for (const [k, v] of Object.entries(extra)) {
    const cleanVal = String(v || "").trim();
    if (!cleanVal) continue;
    if (["moyenne", "moyen", "note", "filiere", "specialite", "option"].includes(k)) continue;
    const tokenRegex = new RegExp(`\\{\\{\\s*${k}\\s*\\}\\}`, "i");
    if (!tokenRegex.test(rawTemplate)) {
      const label = k.charAt(0).toUpperCase() + k.slice(1).replace(/_/g, " ");
      autoBadges.push(`${label} : ${cleanVal}`);
    }
  }

  if (autoBadges.length > 0 && !output.includes('data-mailmerge-distinctions="true"')) {
    const distinctionText = autoBadges.map((b) => escapeHtmlSafe(b)).join("  ·  ");
    const distinctionHtml = `<div data-mailmerge-distinctions="true" data-tpl-layer="recipient-distinctions" data-tpl-label="Mention & Résultats" style="margin-top:8px; margin-bottom:4px; font-size:14.5px; font-weight:800; color:#1E293B; letter-spacing:0.03em; line-height:1.35; text-align:center;">${distinctionText}</div>`;

    let inserted = false;

    // Tier 1: Explicit achievement-program layer
    if (output.includes('data-tpl-layer="achievement-program"')) {
      const next = output.replace(
        /(<div[^>]*data-tpl-layer="achievement-program"[^>]*>[\s\S]*?<\/div>)/i,
        `$1${distinctionHtml}`
      );
      if (next !== output) {
        output = next;
        inserted = true;
      }
    }

    // Tier 2: Shared formation text
    if (!inserted && shared.formation && output.includes(escapeHtmlSafe(shared.formation))) {
      const escapedFormation = escapeHtmlSafe(shared.formation);
      const pos = output.indexOf(escapedFormation);
      const closeDivPos = output.indexOf("</div>", pos);
      if (closeDivPos !== -1) {
        output = `${output.slice(0, closeDivPos + 6)}${distinctionHtml}${output.slice(closeDivPos + 6)}`;
        inserted = true;
      }
    }

    // Tier 3: Explicit recipient-name layer
    if (!inserted && output.includes('data-tpl-layer="recipient-name"')) {
      const next = output.replace(
        /(<div[^>]*data-tpl-layer="recipient-name"[^>]*>[\s\S]*?<\/div>)/i,
        `$1${distinctionHtml}`
      );
      if (next !== output) {
        output = next;
        inserted = true;
      }
    }

    // Tier 4: Directly after the block containing data-tpl-candidate-name (works on EVERY edited/custom certificate!)
    if (!inserted && output.includes('data-tpl-candidate-name="true"')) {
      const nameMarkerPos = output.indexOf('data-tpl-candidate-name="true"');
      const closeBlockPos = output.search(/<\/(?:div|h1|h2|h3|p)>/i) !== -1
        ? (() => {
            const after = output.slice(nameMarkerPos);
            const m = after.match(/<\/(?:div|h1|h2|h3|p)>/i);
            return m && m.index !== undefined ? nameMarkerPos + m.index + m[0].length : -1;
          })()
        : -1;
      if (closeBlockPos !== -1) {
        output = `${output.slice(0, closeBlockPos)}${distinctionHtml}${output.slice(closeBlockPos)}`;
        inserted = true;
      }
    }

    // Tier 5: Inside cert-body or cert-recipient block
    if (!inserted && /data-tpl-layer="(?:cert-body|cert-recipient)"/i.test(output)) {
      const next = output.replace(
        /(<div[^>]*data-tpl-layer="(?:cert-body|cert-recipient)"[^>]*>[\s\S]*?)(<\/div>)/i,
        `$1${distinctionHtml}$2`
      );
      if (next !== output) {
        output = next;
        inserted = true;
      }
    }

    // Tier 6: Guaranteed final fallback before the outer closing </div>
    if (!inserted) {
      const lastCloseDiv = output.lastIndexOf("</div>");
      if (lastCloseDiv !== -1) {
        output = `${output.slice(0, lastCloseDiv)}${distinctionHtml}${output.slice(lastCloseDiv)}`;
      } else {
        output = `${output}${distinctionHtml}`;
      }
    }
  }

  if (options?.branding) {
    output = injectBrandingAndQrIntoHtml(output, options.branding, options.qrDataUrl, vars.numero);
  }

  return output;
}

const GENDER_TOKEN_SET = new Set([
  "f", "m", "h", "femme", "homme", "fille", "garcon",
  "feminin", "masculin", "female", "male", "mme", "mr", "madame", "monsieur",
]);

function isEmailLike(val: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val.trim());
}

function isPhoneLike(val: string): boolean {
  const digits = val.replace(/\D/g, "");
  return digits.length >= 7 && digits.length <= 15 && /^[+\d\s().-]+$/.test(val.trim());
}

function isScoreOrAverageLike(val: string): boolean {
  const trimmed = val.trim();
  if (!trimmed) return false;
  return (
    /^\d{1,2}(?:[.,]\d{1,2})?\s*\/\s*\d{1,3}$/.test(trimmed) ||
    /^\d{1,3}(?:[.,]\d{1,2})?\s*%$/.test(trimmed) ||
    /^(?:moyenne|moyen|note|score)\s*[:=]?\s*\d{1,2}(?:[.,]\d{1,2})?(?:\s*\/\s*\d{1,3})?$/i.test(trimmed) ||
    /^\d{1,2}[.,]\d{1,2}$/.test(trimmed) ||
    /^(?:[0-9]|1[0-9]|20)$/.test(trimmed)
  );
}

function isMentionLike(val: string): boolean {
  const norm = normalizeKey(val);
  if (!norm) return false;
  return (
    norm === "tres_bien" ||
    norm === "bien" ||
    norm === "assez_bien" ||
    norm === "passable" ||
    norm === "excellent" ||
    norm === "excellente" ||
    norm === "honorable" ||
    norm === "tres_honorable" ||
    norm === "major" ||
    norm === "admis" ||
    norm === "admise" ||
    norm.startsWith("mention_") ||
    norm.includes("felicitation") ||
    norm.includes("distinction") ||
    norm.includes("laureat")
  );
}

/**
 * Parses a single space-separated candidate line such as:
 * "ADJOVI Marc M Très bien 16/20" or "HOUNKPATIN Grâce F Passable 10/20 Informatique"
 */
function parseSpaceSeparatedCandidateLine(line: string): {
  firstName: string;
  lastName: string;
  genderHint: string;
  mention: string;
  email: string;
  phone: string;
  extraFields: Record<string, string>;
} {
  let working = line.trim();
  let genderHint = "";
  let mention = "";
  let email = "";
  let phone = "";
  const extraFields: Record<string, string> = {};

  // Extract email if present
  const emailMatch = working.match(/\b[^\s@]+@[^\s@]+\.[^\s@]+\b/);
  if (emailMatch) {
    email = emailMatch[0];
    working = working.replace(emailMatch[0], " ").trim();
  }

  // Extract score / average like 16/20, 14,5/20, 85%, "Moyenne 15.5", or trailing decimal/integer out of 20
  const scoreMatch =
    working.match(/\b(?:moyenne|moyen|note)\s*[:=]?\s*(\d{1,2}(?:[.,]\d{1,2})?(?:\s*\/\s*\d{1,3})?)/i) ||
    working.match(/\b\d{1,2}(?:[.,]\d{1,2})?\s*\/\s*\d{1,3}\b|\b\d{1,3}(?:[.,]\d{1,2})?\s*%/) ||
    working.match(/\b(\d{1,2}[.,]\d{1,2})\b/) ||
    working.match(/\s((?:[0-9]|1[0-9]|20))(?:\s|$)/);
  if (scoreMatch) {
    const rawVal = (scoreMatch[1] || scoreMatch[0]).replace(/\s+/g, "").trim();
    extraFields.moyenne = rawVal;
    extraFields.note = rawVal;
    working = working.replace(scoreMatch[0], " ").trim();
  }

  // Extract leading civility if present
  const civMatch = working.match(
    /^(Mme|Madame|Mlle|Mademoiselle|M\.|Mr|Monsieur|La nommée|Le nommé)\s+/i
  );
  if (civMatch) {
    genderHint = civMatch[1];
    working = working.slice(civMatch[0].length).trim();
  }

  // Look for standalone M / F / H / Homme / Femme token after at least 1 name word
  const tokens = working.split(/\s+/).filter(Boolean);
  let genderIdx = -1;
  for (let i = 1; i < tokens.length; i++) {
    const tNorm = normalizeKey(tokens[i]);
    if (["m", "f", "h", "masculin", "feminin", "homme", "femme"].includes(tNorm)) {
      genderIdx = i;
      genderHint = genderHint || tokens[i];
      break;
    }
  }

  let nameTokens: string[] = [];
  let tailTokens: string[] = [];

  if (genderIdx !== -1) {
    nameTokens = tokens.slice(0, genderIdx);
    tailTokens = tokens.slice(genderIdx + 1);
  } else {
    // No explicit M/F token: check for known mention phrases at the end
    const tailMatch = working.match(
      /\b(Tr[eè]s\s+bien|Assez\s+bien|Tr[eè]s\s+honorable|Excellent(?:e)?|Passable|Bien|Honorable|Major|Admis(?:e)?)\b(.*)$/i
    );
    if (tailMatch && tailMatch.index && tailMatch.index > 0) {
      const namePart = working.slice(0, tailMatch.index).trim();
      nameTokens = namePart.split(/\s+/).filter(Boolean);
      mention = tailMatch[1].trim();
      const rest = (tailMatch[2] || "").trim();
      if (rest) {
        tailTokens = rest.split(/\s+/).filter(Boolean);
      }
    } else {
      nameTokens = tokens;
    }
  }

  if (tailTokens.length > 0) {
    const tailStr = tailTokens.join(" ");
    const mentionMatch = tailStr.match(
      /^(?:Mention\s*[:=]?\s*)?(Tr[eè]s\s+bien|Assez\s+bien|Tr[eè]s\s+honorable|Excellent(?:e)?|Passable|Bien|Honorable|Major|Admis(?:e)?)\b(.*)$/i
    );
    if (mentionMatch) {
      if (!mention) mention = mentionMatch[1].trim();
      const leftover = (mentionMatch[2] || "").trim();
      if (leftover) {
        extraFields.filiere = leftover;
      }
    } else if (!mention) {
      mention = tailStr;
    } else {
      extraFields.filiere = tailStr;
    }
  }

  const firstName = nameTokens[0] || "";
  const lastName = nameTokens.slice(1).join(" ");

  return {
    firstName,
    lastName,
    genderHint,
    mention,
    email,
    phone,
    extraFields,
  };
}

/**
 * Parses pasted candidate lists from WhatsApp, Word, Excel, or plain text.
 * Supports both delimiter-separated lines ("Nom Prénom ; M ; Très bien ; 16/20 ; Filière")
 * and space-separated lines ("ADJOVI Marc M Très bien 16/20").
 */
export function parseRecipientsFromPastedText(rawText: string): MailMergeRecipient[] {
  const lines = String(rawText || "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const results: MailMergeRecipient[] = [];

  lines.forEach((line, idx) => {
    const lowerLine = normalizeKey(line);
    if (
      idx === 0 &&
      (lowerLine.includes("prenom") || lowerLine.includes("nom_complet") || lowerLine === "nom") &&
      (lowerLine.includes("sexe") || lowerLine.includes("genre") || lowerLine.includes("mention") || lowerLine.includes("moyenne"))
    ) {
      return;
    }

    const cleanLine = line.replace(/^\s*(?:\d+[.)-]\s*|[-•*]\s+)/, "").trim();
    if (!cleanLine) return;

    let parts: string[] = [];
    if (cleanLine.includes("\t")) {
      parts = cleanLine.split("\t").map((p) => p.trim());
    } else if (cleanLine.includes(";")) {
      parts = cleanLine.split(";").map((p) => p.trim());
    } else if (cleanLine.includes(",")) {
      parts = cleanLine.split(",").map((p) => p.trim());
    } else if (cleanLine.includes("|")) {
      parts = cleanLine.split("|").map((p) => p.trim());
    } else {
      parts = [cleanLine];
    }
    parts = parts.filter((p) => p.length > 0);
    if (parts.length === 0) return;

    let firstName = "";
    let lastName = "";
    let genderHint = "";
    let mention = "";
    let email = "";
    let phone = "";
    const extraFields: Record<string, string> = {};

    const extractCivilityAndName = (rawName: string) => {
      let s = rawName.trim();
      const civMatch = s.match(
        /^(Mme|Madame|Mlle|Mademoiselle|M\.|Mr|Monsieur|La nommée|Le nommé)\s+/i
      );
      if (civMatch) {
        genderHint = genderHint || civMatch[1];
        s = s.slice(civMatch[0].length).trim();
      }
      const words = s.split(/\s+/).filter(Boolean);
      if (words.length >= 2) {
        return { first: words[0], last: words.slice(1).join(" "), wordCount: words.length };
      }
      return { first: words[0] || "", last: "", wordCount: words.length };
    };

    const assignAuxiliaryToken = (val: string) => {
      const trimmed = (val || "").trim();
      if (!trimmed) return;
      const norm = normalizeKey(trimmed);

      // Check explicit key:value prefix like "Note: 16/20" or "Filière: Informatique"
      const kvMatch = trimmed.match(/^([a-zA-ZÀ-ÿ_ -]{2,20})\s*[:=]\s*(.+)$/);
      if (kvMatch) {
        const kNorm = normalizeKey(kvMatch[1]);
        const vClean = kvMatch[2].trim();
        if (["moyenne", "moyen", "note", "score", "points"].includes(kNorm)) {
          extraFields.moyenne = vClean;
          extraFields.note = vClean;
          return;
        }
        if (["mention", "distinction", "appreciation"].includes(kNorm)) {
          mention = vClean;
          return;
        }
        if (["filiere", "specialite", "option", "departement", "parcours"].includes(kNorm)) {
          extraFields.filiere = vClean;
          return;
        }
        extraFields[kNorm] = vClean;
        return;
      }

      if (!genderHint && GENDER_TOKEN_SET.has(norm)) {
        genderHint = trimmed;
      } else if (!email && isEmailLike(trimmed)) {
        email = trimmed;
      } else if (!phone && isPhoneLike(trimmed)) {
        phone = trimmed;
      } else if (isScoreOrAverageLike(trimmed)) {
        const cleanScore = trimmed.replace(/^(?:moyenne|moyen|note|score)\s*[:=]?\s*/i, "").trim();
        extraFields.moyenne = cleanScore;
        extraFields.note = cleanScore;
      } else if (!mention && isMentionLike(trimmed)) {
        mention = trimmed.replace(/^mention\s*[:=]?\s*/i, "").trim();
      } else if (!mention) {
        mention = trimmed;
      } else if (!extraFields.filiere) {
        extraFields.filiere = trimmed;
      } else {
        let idxCol = 2;
        while (extraFields[`info_${idxCol}`]) idxCol++;
        extraFields[`info_${idxCol}`] = trimmed;
      }
    };

    if (parts.length === 1) {
      const spaceParsed = parseSpaceSeparatedCandidateLine(parts[0]);
      firstName = spaceParsed.firstName;
      lastName = spaceParsed.lastName;
      genderHint = spaceParsed.genderHint;
      mention = spaceParsed.mention;
      email = spaceParsed.email;
      phone = spaceParsed.phone;
      Object.assign(extraFields, spaceParsed.extraFields);
    } else {
      const parsed0 = extractCivilityAndName(parts[0]);
      const p1 = parts[1];
      const p1Norm = normalizeKey(p1);
      const p1IsAux =
        GENDER_TOKEN_SET.has(p1Norm) ||
        isMentionLike(p1) ||
        isScoreOrAverageLike(p1) ||
        isEmailLike(p1) ||
        isPhoneLike(p1);

      if (parsed0.wordCount >= 2 || p1IsAux) {
        // Column 0 already holds full name (e.g. "ADJOVI Marc ; M ; Très Bien ; 16/20")
        firstName = parsed0.first;
        lastName = parsed0.last;
        for (let k = 1; k < parts.length; k++) {
          assignAuxiliaryToken(parts[k]);
        }
      } else {
        // Column 0 is first/last name and Column 1 is the second name part (e.g. "Aïcha ; Koné ; F ; Très Bien")
        firstName = parsed0.first || parts[0];
        lastName = p1;
        for (let k = 2; k < parts.length; k++) {
          assignAuxiliaryToken(parts[k]);
        }
      }
    }

    if (!firstName && !lastName) return;

    results.push({
      id: `rcp_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
      firstName,
      lastName,
      gender: inferGenderFromText(genderHint, firstName, lastName),
      mention,
      email: email || undefined,
      phone: phone || undefined,
      extraFields,
    });
  });

  return results;
}

/**
 * Parses CSV or Excel (.xlsx, .xls, .csv) spreadsheets into MailMergeRecipients + detected custom column names.
 * Also handles single-column spreadsheets where each row contains a full line like "ADJOVI Marc M Très bien 16/20".
 */
export async function parseRecipientsFromSpreadsheet(file: File): Promise<{
  recipients: MailMergeRecipient[];
  customColumns: string[];
}> {
  const filename = (file.name || "").toLowerCase();
  let rows: Record<string, any>[] = [];

  if (filename.endsWith(".csv") || filename.endsWith(".txt")) {
    const text = await file.text();
    const parsed = Papa.parse<Record<string, any>>(text, {
      header: true,
      skipEmptyLines: true,
    });
    rows = parsed.data || [];
  } else {
    const buffer = await file.arrayBuffer();
    const parsedSheet = await readExcelFirstSheetAsObjects(buffer);
    if (parsedSheet.rawMatrix.length > 0) {
      const nonEmptyMatrix = parsedSheet.rawMatrix.filter(
        (r) => Array.isArray(r) && r.some((cell) => String(cell ?? "").trim().length > 0)
      );
      const isSingleColLines =
        nonEmptyMatrix.length > 0 &&
        nonEmptyMatrix.every(
          (r) => r.filter((cell) => String(cell ?? "").trim().length > 0).length === 1
        );
      if (isSingleColLines) {
        const joinedLines = nonEmptyMatrix
          .map((r) => String(r.find((cell) => String(cell ?? "").trim().length > 0) ?? "").trim())
          .join("\n");
        const parsedFromLines = parseRecipientsFromPastedText(joinedLines);
        const cols = new Set<string>();
        parsedFromLines.forEach((rcp) => {
          Object.keys(rcp.extraFields || {}).forEach((k) => cols.add(k));
        });
        return {
          recipients: parsedFromLines,
          customColumns: Array.from(cols),
        };
      }
      rows = parsedSheet.rows;
    }
  }

  const customColSet = new Set<string>();
  const recipients: MailMergeRecipient[] = [];

  rows.forEach((row, idx) => {
    const normalizedEntries = Object.entries(row).map(([k, v]) => ({
      rawKey: k,
      normKey: normalizeKey(k),
      val: String(v ?? "").trim(),
    }));

    const nonEmptyEntries = normalizedEntries.filter((e) => e.val.length > 0);
    if (nonEmptyEntries.length === 1 && !["prenom", "nom", "nom_complet"].includes(nonEmptyEntries[0].normKey)) {
      const singleParsed = parseRecipientsFromPastedText(nonEmptyEntries[0].val);
      if (singleParsed.length > 0) {
        singleParsed.forEach((r) => {
          Object.keys(r.extraFields || {}).forEach((k) => customColSet.add(k));
          recipients.push(r);
        });
        return;
      }
    }

    let firstName = "";
    let lastName = "";
    let fullNameCol = "";
    let genderRaw = "";
    let mention = "";
    let email = "";
    let phone = "";
    const extraFields: Record<string, string> = {};

    normalizedEntries.forEach(({ normKey, val }) => {
      if (!normKey || !val) return;
      if (["prenom", "prenoms", "firstname", "first_name"].includes(normKey)) {
        firstName = val;
      } else if (["nom", "noms", "lastname", "last_name", "surname", "nom_de_famille"].includes(normKey)) {
        lastName = val;
      } else if (["nom_complet", "fullname", "full_name", "candidat", "beneficiaire", "nom_et_prenom", "nom_prenom", "name"].includes(normKey)) {
        fullNameCol = val;
      } else if (["sexe", "genre", "gender", "civilite", "sex", "f_m", "m_f"].includes(normKey)) {
        genderRaw = val;
      } else if (["mention", "appreciation", "distinction", "grade"].includes(normKey)) {
        mention = val;
      } else if (["moyenne", "moyen", "note", "score", "points", "moyenne_generale"].includes(normKey)) {
        extraFields.moyenne = val;
        extraFields.note = val;
        customColSet.add("moyenne");
      } else if (["filiere", "specialite", "option", "parcours", "departement"].includes(normKey)) {
        extraFields.filiere = val;
        customColSet.add("filiere");
      } else if (["email", "e_mail", "mail", "courriel", "adresse_email"].includes(normKey)) {
        email = val;
      } else if (["telephone", "tel", "phone", "whatsapp", "mobile", "numero_tel", "contact"].includes(normKey)) {
        phone = val;
      } else {
        extraFields[normKey] = val;
        customColSet.add(normKey);
      }
    });

    if (!firstName && !lastName && fullNameCol) {
      const spaceParsed = parseSpaceSeparatedCandidateLine(fullNameCol);
      firstName = spaceParsed.firstName;
      lastName = spaceParsed.lastName;
      if (!genderRaw && spaceParsed.genderHint) genderRaw = spaceParsed.genderHint;
      if (!mention && spaceParsed.mention) mention = spaceParsed.mention;
      Object.assign(extraFields, spaceParsed.extraFields);
      Object.keys(spaceParsed.extraFields).forEach((k) => customColSet.add(k));
    }

    if (!firstName && !lastName) return;

    recipients.push({
      id: `rcp_imp_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
      firstName,
      lastName,
      gender: inferGenderFromText(genderRaw, firstName, lastName),
      mention,
      email: email || undefined,
      phone: phone || undefined,
      extraFields,
    });
  });

  return {
    recipients,
    customColumns: Array.from(customColSet),
  };
}

/**
 * Exports the current recipients list to a multi-column Excel (.xlsx) workbook where each field
 * is cleanly separated into its own dedicated column:
 * - Nom & Prénom | Nom | Prénom | Sexe | Moyenne | Mention | Filière | Email | Téléphone
 */
export async function exportRecipientsToExcel(
  recipients: MailMergeRecipient[],
  customColumns: string[] = [],
  filename = "liste_candidats_publipostage.xlsx"
): Promise<void> {
  const hasFiliere =
    customColumns.includes("filiere") ||
    recipients.some((r) => Boolean(r.extraFields?.filiere));
  const hasEmail = recipients.some((r) => Boolean(r.email));
  const hasPhone = recipients.some((r) => Boolean(r.phone));

  const extraColKeys = customColumns.filter(
    (c) => !["moyenne", "note", "filiere"].includes(c)
  );

  const rows = recipients.map((r, index) => {
    const fullName = [r.firstName, r.lastName].filter(Boolean).join(" ").trim();
    const moyenneVal = r.extraFields?.moyenne || r.extraFields?.note || "";
    const rowObj: Record<string, string | number> = {
      "N°": index + 1,
      "Nom & Prénom": fullName,
      "Sexe": r.gender === "F" ? "F" : "M",
      "Moyenne": moyenneVal,
      "Mention": r.mention || "",
    };
    if (hasFiliere) {
      rowObj["Filière"] = r.extraFields?.filiere || "";
    }
    extraColKeys.forEach((colKey) => {
      const header = colKey.charAt(0).toUpperCase() + colKey.slice(1).replace(/_/g, " ");
      rowObj[header] = r.extraFields?.[colKey] || "";
    });
    if (hasEmail) {
      rowObj["Email"] = r.email || "";
    }
    if (hasPhone) {
      rowObj["Téléphone"] = r.phone || "";
    }
    return rowObj;
  });

  const { headers, rows: matrixRows } = rowsFromObjects(rows);
  const colWidths = [
    6,
    28,
    8,
    14,
    18,
    ...(hasFiliere ? [22] : []),
    ...extraColKeys.map(() => 18),
    ...(hasEmail ? [26] : []),
    ...(hasPhone ? [18] : []),
  ];

  const excelBuffer = await buildXlsxBuffer([
    {
      name: "Candidats",
      rows: headers.length > 0 ? [headers, ...matrixRows] : [["N°", "Nom & Prénom", "Sexe", "Moyenne", "Mention"]],
      colWidths,
    },
  ]);
  const blob = new Blob([excelBuffer as BlobPart], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename.endsWith(".xlsx") ? filename : `${filename}.xlsx`;
  a.target = "_blank";
  a.rel = "noopener noreferrer";
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    if (document.body.contains(a)) document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, 8000);
}

/**
 * Saved Promotions / Cohorts persistence in localStorage
 */
export function loadSavedCohorts(): SavedMailMergeCohort[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(COHORTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveCohort(
  name: string,
  recipients: MailMergeRecipient[],
  customColumns: string[]
): SavedMailMergeCohort[] {
  const cleanName = name.trim();
  if (!cleanName || recipients.length === 0) return loadSavedCohorts();
  const existing = loadSavedCohorts();
  const entry: SavedMailMergeCohort = {
    id: `cohort_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    name: cleanName,
    savedAt: new Date().toISOString(),
    recipients: recipients.map((r) => ({ ...r, extraFields: { ...(r.extraFields || {}) } })),
    customColumns: [...customColumns],
  };
  const next = [entry, ...existing.filter((c) => c.name.toLowerCase() !== cleanName.toLowerCase())].slice(0, 30);
  try {
    localStorage.setItem(COHORTS_STORAGE_KEY, JSON.stringify(next));
  } catch {}
  return next;
}

export function deleteCohort(cohortId: string): SavedMailMergeCohort[] {
  const next = loadSavedCohorts().filter((c) => c.id !== cohortId);
  try {
    localStorage.setItem(COHORTS_STORAGE_KEY, JSON.stringify(next));
  } catch {}
  return next;
}

/**
 * Renders page 1 of a user-imported PDF template to a crisp JPEG data URL + exact dimensions
 * (also passes the file through the silent background compression engine).
 */
export async function renderPdfFirstPageToDataUrl(file: File): Promise<{
  bgDataUrl: string;
  widthPx: number;
  heightPx: number;
  pageCount: number;
}> {
  const compressed = await compressAnyImportedAssetInBackground(file, "mail_merge_pdf").catch(() => null);
  const optimizedFile = compressed?.optimizedFile || file;
  if (typeof window !== "undefined") {
    pdfjsLib.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
  }

  const buffer = await optimizedFile.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buffer) });
  const pdf = await loadingTask.promise;
  const page = await pdf.getPage(1);

  const baseViewport = page.getViewport({ scale: 1 });
  const targetMaxDim = 1122;
  const scale = targetMaxDim / Math.max(baseViewport.width, baseViewport.height);
  const widthPx = Math.round(baseViewport.width * scale);
  const heightPx = Math.round(baseViewport.height * scale);

  const renderScale = scale * 1.5;
  const renderViewport = page.getViewport({ scale: renderScale });

  const canvas = document.createElement("canvas");
  canvas.width = Math.round(renderViewport.width);
  canvas.height = Math.round(renderViewport.height);
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Impossible d'initialiser le rendu du PDF.");
  }

  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  await page.render({
    canvasContext: ctx,
    viewport: renderViewport,
    canvas,
  }).promise;

  const bgDataUrl = canvas.toDataURL("image/jpeg", 0.9);
  cleanupCanvas(canvas);
  try {
    await (pdf as unknown as { destroy?: () => Promise<void> }).destroy?.();
  } catch {}

  return {
    bgDataUrl,
    widthPx,
    heightPx,
    pageCount: pdf.numPages,
  };
}

export function createDefaultPdfMergeFields(): PdfMergeField[] {
  return [
    {
      id: "pdf_f_name",
      label: "Nom & Formule",
      template: "{{designation}} {{nom_complet}}",
      xPercent: 50,
      yPercent: 48,
      fontSizePx: 34,
      color: "#0F172A",
      bold: true,
      italic: false,
      align: "center",
      fontFamily: "Georgia, 'Times New Roman', serif",
    },
    {
      id: "pdf_f_formation",
      label: "Formation / Objet",
      template: "{{formation}}",
      xPercent: 50,
      yPercent: 62,
      fontSizePx: 20,
      color: "#1E3A8A",
      bold: true,
      italic: false,
      align: "center",
      fontFamily: "'Plus Jakarta Sans', sans-serif",
    },
    {
      id: "pdf_f_mention",
      label: "Mention",
      template: "{{mention}}",
      xPercent: 50,
      yPercent: 70,
      fontSizePx: 16,
      color: "#334155",
      bold: true,
      italic: false,
      align: "center",
      fontFamily: "'Plus Jakarta Sans', sans-serif",
    },
    {
      id: "pdf_f_date",
      label: "Date & Lieu",
      template: "{{lieu}}, le {{date}}",
      xPercent: 22,
      yPercent: 84,
      fontSizePx: 14,
      color: "#334155",
      bold: false,
      italic: false,
      align: "center",
      fontFamily: "'Plus Jakarta Sans', sans-serif",
    },
    {
      id: "pdf_f_num",
      label: "Numéro de série",
      template: "N° {{numero}}",
      xPercent: 78,
      yPercent: 84,
      fontSizePx: 12,
      color: "#475569",
      bold: true,
      italic: false,
      align: "center",
      fontFamily: "'Plus Jakarta Sans', sans-serif",
    },
  ];
}

/**
 * Generates clean, editor-compatible HTML from an imported PDF background + positioned merge fields.
 */
export function buildPdfTemplateHtml(
  bgDataUrl: string,
  widthPx: number,
  heightPx: number,
  fields: PdfMergeField[]
): string {
  const fieldsHtml = fields
    .map((f) => {
      const transformX =
        f.align === "center" ? "-50%" : f.align === "right" ? "-100%" : "0%";
      const fontFamily = f.fontFamily || "'Plus Jakarta Sans', sans-serif";
      const safeText = escapeHtmlSafe(f.template);
      return `<div data-pdf-field-id="${escapeHtmlSafe(f.id)}" style="position:absolute; left:${f.xPercent}%; top:${f.yPercent}%; transform:translate(${transformX}, -50%); font-size:${f.fontSizePx}px; color:${escapeHtmlSafe(f.color)}; font-weight:${f.bold ? "800" : "500"}; font-style:${f.italic ? "italic" : "normal"}; font-family:${fontFamily}; text-align:${f.align}; white-space:nowrap; z-index:10; line-height:1.25; padding:2px 6px;">${safeText}</div>`;
    })
    .join("");

  return `<div style="position:relative; width:${widthPx}px; height:${heightPx}px; background:#FFFFFF; overflow:hidden; box-sizing:border-box;"><img src="${bgDataUrl}" alt="Modèle PDF" draggable="false" style="position:absolute; top:0; left:0; right:0; bottom:0; width:100%; height:100%; object-fit:fill; z-index:1; pointer-events:none; display:block;" />${fieldsHtml}</div>`;
}

/**
 * Downloads a ready-to-use UTF-8 CSV template for Excel with sample male & female candidates.
 */
export function downloadSampleRecipientsCsv(): void {
  const csvContent =
    "\uFEFFNom & Prénom;Sexe;Moyenne;Mention;Filière;Email;Téléphone\n" +
    "ADJOVI Marc;M;16/20;Très bien;Informatique;marc@exemple.com;+22901000001\n" +
    "HOUNKPATIN Grâce;F;10/20;Passable;Marketing Digital;grace@exemple.com;+22901000002\n" +
    "DOSSOU Emmanuel;M;19/20;Excellent;Génie Logiciel;emmanuel@exemple.com;+22901000003\n" +
    "AHOYO Mireille;F;13/20;Assez bien;Gestion de Projet;mireille@exemple.com;+22901000004\n";

  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "modele_candidats_publipostage.csv";
  a.target = "_blank";
  a.rel = "noopener noreferrer";
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    if (document.body.contains(a)) document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, 8000);
}

async function waitForImageReady(img: HTMLImageElement, timeoutMs = 4000): Promise<void> {
  if (img.complete && img.naturalWidth > 0) {
    if (typeof img.decode === "function") {
      await img.decode().catch(() => {});
    }
    return;
  }
  await new Promise<void>((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      resolve();
    };
    const timer = window.setTimeout(finish, timeoutMs);
    img.addEventListener(
      "load",
      () => {
        window.clearTimeout(timer);
        finish();
      },
      { once: true }
    );
    img.addEventListener(
      "error",
      () => {
        window.clearTimeout(timer);
        finish();
      },
      { once: true }
    );
  });
  if (typeof img.decode === "function") {
    await img.decode().catch(() => {});
  }
}

/**
 * Prepares all <img> tags inside `container` for html2canvas.
 * Because html2canvas ignores CSS `object-fit: contain` and stretches bitmaps to the element's CSS box,
 * this pre-renders stamps, signatures, logos, and SVG data URLs onto a proportional letterboxed canvas
 * so circular stamps and signatures never appear deformed or stretched in exported PDFs.
 */
async function rasterizeSvgDataImagesForHtml2Canvas(
  container: HTMLElement,
  defaultWidth: number,
  defaultHeight: number
): Promise<void> {
  const imgs = Array.from(container.querySelectorAll("img"));
  await Promise.all(
    imgs.map(async (img) => {
      const src = img.getAttribute("src") || "";
      await waitForImageReady(img);
      try {
        const rect = img.getBoundingClientRect();
        const attrW = Number(img.getAttribute("width")) || 0;
        const attrH = Number(img.getAttribute("height")) || 0;
        const targetW = Math.max(
          1,
          Math.round(rect.width || attrW || img.naturalWidth || defaultWidth)
        );
        const targetH = Math.max(
          1,
          Math.round(rect.height || attrH || img.naturalHeight || defaultHeight)
        );
        const natW = img.naturalWidth || targetW;
        const natH = img.naturalHeight || targetH;
        const rawStyle = (img.getAttribute("style") || "").toLowerCase();
        const isExplicitFill =
          rawStyle.includes("object-fit:fill") ||
          rawStyle.includes("object-fit: fill") ||
          rawStyle.includes("preserveaspectratio=\"none\"");
        const isSvgData = src.startsWith("data:image/svg+xml");
        const boxRatio = targetW / Math.max(1, targetH);
        const natRatio = natW / Math.max(1, natH);
        const needsAspectContainFix =
          !isExplicitFill && natW > 0 && natH > 0 && Math.abs(boxRatio - natRatio) > 0.03;

        if (!isSvgData && !needsAspectContainFix) return;

        const pixelRatio = 2;
        const off = document.createElement("canvas");
        off.width = Math.min(2600, Math.round(targetW * pixelRatio));
        off.height = Math.min(2600, Math.round(targetH * pixelRatio));
        const ctx = off.getContext("2d");
        if (!ctx) return;
        ctx.clearRect(0, 0, off.width, off.height);

        if (needsAspectContainFix) {
          const scale = Math.min(off.width / natW, off.height / natH);
          const drawW = Math.round(natW * scale);
          const drawH = Math.round(natH * scale);
          const offsetX = Math.round((off.width - drawW) / 2);
          const offsetY = Math.round((off.height - drawH) / 2);
          ctx.drawImage(img, offsetX, offsetY, drawW, drawH);
        } else {
          ctx.drawImage(img, 0, 0, off.width, off.height);
        }

        const pngDataUrl = off.toDataURL("image/png");
        off.width = 0;
        off.height = 0;
        if (pngDataUrl && pngDataUrl.startsWith("data:image/png")) {
          img.src = pngDataUrl;
          await waitForImageReady(img, 2000);
        }
      } catch {
        // Keep original src if rasterization fails
      }
    })
  );
}

async function renderHtmlPageToCanvas(
  html: string,
  widthPx: number,
  heightPx: number,
  scale: number
): Promise<HTMLCanvasElement> {
  const host = document.createElement("div");
  host.style.position = "absolute";
  host.style.top = "0px";
  host.style.left = "-14000px";
  host.style.width = `${widthPx}px`;
  host.style.height = `${heightPx}px`;
  host.style.overflow = "hidden";
  host.style.background = "#FFFFFF";
  host.style.pointerEvents = "none";
  host.style.zIndex = "-9999";

  const wrapper = document.createElement("div");
  wrapper.style.position = "relative";
  wrapper.style.width = `${widthPx}px`;
  wrapper.style.height = `${heightPx}px`;
  wrapper.style.overflow = "hidden";
  wrapper.style.background = "#FFFFFF";
  wrapper.style.boxSizing = "border-box";
  wrapper.innerHTML = sanitizeRichHtml(html);

  // Normalize any legacy CSS `inset: 0` inside the cloned template for html2canvas compatibility
  wrapper.querySelectorAll<HTMLElement>("*").forEach((el) => {
    const rawStyle = el.getAttribute("style") || "";
    if (/(?:^|;)\s*inset\s*:\s*0\b/i.test(rawStyle)) {
      el.style.top = "0px";
      el.style.left = "0px";
      el.style.right = "0px";
      el.style.bottom = "0px";
    }
  });

  host.appendChild(wrapper);
  document.body.appendChild(host);

  try {
    await Promise.race([
      document.fonts.ready,
      new Promise((r) => setTimeout(r, 1200)),
    ]);
    await rasterizeSvgDataImagesForHtml2Canvas(wrapper, widthPx, heightPx);
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    return await safeHtml2Canvas(wrapper, {
      scale,
      useCORS: true,
      allowTaint: false,
      logging: false,
      x: 0,
      y: 0,
      scrollX: 0,
      scrollY: 0,
      width: widthPx,
      height: heightPx,
      windowWidth: widthPx,
      windowHeight: heightPx,
      backgroundColor: "#FFFFFF",
    });
  } finally {
    if (document.body.contains(host)) {
      document.body.removeChild(host);
    }
  }
}

/**
 * Renders 1 single candidate PDF (silently compressed) for direct individual delivery / sharing.
 */
export async function buildSingleRecipientPdfBlob(params: {
  html: string;
  widthPx: number;
  heightPx: number;
  filename: string;
  signal?: AbortSignal;
}): Promise<{ blob: Blob; filename: string }> {
  const { html, widthPx, heightPx, filename, signal } = params;
  const orientation = widthPx > heightPx ? "l" : "p";
  const canvas = await renderHtmlPageToCanvas(html, widthPx, heightPx, 1.8);
  const imgData = canvas.toDataURL("image/jpeg", 0.88);
  const pdf = new jsPDF({
    orientation,
    unit: "px",
    format: [widthPx, heightPx],
    compress: true,
  });
  pdf.addImage(imgData, "JPEG", 0, 0, widthPx, heightPx, undefined, "FAST");
  cleanupCanvas(canvas);
  const rawBlob = pdf.output("blob");
  const compressed = await compressBlobSilently(rawBlob, filename, { signal }).catch(() => ({
    blob: rawBlob,
    filename,
  }));
  return { blob: compressed.blob, filename: compressed.filename };
}

/**
 * Renders all merged documents into a single compressed PDF (all pages silently optimized).
 */
export async function buildMailMergeCombinedPdfBlob(params: {
  pagesHtml: string[];
  widthPx: number;
  heightPx: number;
  filename: string;
  onProgress?: (current: number, total: number, label: string) => void;
  signal?: AbortSignal;
}): Promise<{ blob: Blob; filename: string }> {
  const { pagesHtml, widthPx, heightPx, filename, onProgress, signal } = params;
  const orientation = widthPx > heightPx ? "l" : "p";
  const pdf = new jsPDF({
    orientation,
    unit: "px",
    format: [widthPx, heightPx],
    compress: true,
  });

  const scale = pagesHtml.length >= 15 ? 1.45 : 1.75;

  for (let i = 0; i < pagesHtml.length; i++) {
    if (signal?.aborted) {
      throw new DOMException("Opération annulée", "AbortError");
    }
    onProgress?.(i + 1, pagesHtml.length, `Génération ${i + 1} / ${pagesHtml.length}...`);
    const canvas = await renderHtmlPageToCanvas(pagesHtml[i], widthPx, heightPx, scale);
    const imgData = canvas.toDataURL("image/jpeg", 0.85);
    if (i > 0) pdf.addPage([widthPx, heightPx], orientation);
    pdf.addImage(imgData, "JPEG", 0, 0, widthPx, heightPx, undefined, "FAST");
    cleanupCanvas(canvas);
  }

  onProgress?.(pagesHtml.length, pagesHtml.length, "Finalisation du PDF...");
  const rawBlob = pdf.output("blob");
  const compressed = await compressBlobSilently(rawBlob, filename, { signal }).catch(() => ({
    blob: rawBlob,
    filename,
  }));
  return { blob: compressed.blob, filename: compressed.filename };
}

/**
 * Renders 1 individually named compressed PDF per candidate inside a downloadable ZIP archive.
 */
export async function buildMailMergeIndividualZipBlob(params: {
  items: { recipientLabel: string; html: string }[];
  widthPx: number;
  heightPx: number;
  zipFilename: string;
  onProgress?: (current: number, total: number, label: string) => void;
  signal?: AbortSignal;
}): Promise<{ blob: Blob; filename: string }> {
  const { items, widthPx, heightPx, zipFilename, onProgress, signal } = params;
  const orientation = widthPx > heightPx ? "l" : "p";
  const zip = new JSZip();
  const scale = items.length >= 15 ? 1.5 : 1.75;

  for (let i = 0; i < items.length; i++) {
    if (signal?.aborted) {
      throw new DOMException("Opération annulée", "AbortError");
    }
    const item = items[i];
    onProgress?.(i + 1, items.length, `Document ${i + 1} / ${items.length} (${item.recipientLabel})...`);
    const canvas = await renderHtmlPageToCanvas(item.html, widthPx, heightPx, scale);
    const imgData = canvas.toDataURL("image/jpeg", 0.85);
    const pdf = new jsPDF({
      orientation,
      unit: "px",
      format: [widthPx, heightPx],
      compress: true,
    });
    pdf.addImage(imgData, "JPEG", 0, 0, widthPx, heightPx, undefined, "FAST");
    cleanupCanvas(canvas);

    const rawPdfBlob = pdf.output("blob");
    const safeSlug =
      item.recipientLabel
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-zA-Z0-9_-]+/g, "_")
        .replace(/^_+|_+$/g, "")
        .slice(0, 60) || `document_${i + 1}`;
    const singleName = `${String(i + 1).padStart(3, "0")}_${safeSlug}.pdf`;
    const compressedPdf = await compressBlobSilently(rawPdfBlob, singleName, { signal }).catch(() => ({
      blob: rawPdfBlob,
      filename: singleName,
    }));
    const bytes = await compressedPdf.blob.arrayBuffer();
    zip.file(singleName, bytes);
  }

  onProgress?.(items.length, items.length, "Création de l'archive ZIP...");
  const zipBlob = await zip.generateAsync({
    type: "blob",
    compression: "DEFLATE",
    compressionOptions: { level: 6 },
  });
  return { blob: zipBlob, filename: zipFilename };
}
