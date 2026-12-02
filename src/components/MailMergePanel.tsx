import React, { useState, useMemo, useRef, useEffect } from "react";
import { saveAs } from "file-saver";
import type { SmartDocument } from "../types";
import { sanitizeRichHtml } from "../lib/sanitizeHtml";
import type { UserProfile, SavedSignature } from "../lib/authService";
import type { GeneratedTemplateDocumentPayload } from "./TemplatesPanel";
import MailMergePdfDesigner from "./MailMergePdfDesigner";
import {
  PROFESSIONAL_TEMPLATES_CATALOG,
  TEMPLATE_PALETTES,
  TEMPLATE_FORMATS,
  createDefaultCustomData,
  renderProfessionalTemplatePages,
  type ProfessionalTemplateItem,
} from "../data/professionalTemplatesEngine";
import {
  CORE_MAIL_MERGE_CHIPS,
  DESIGNATION_PRESETS,
  RECIPIENT_NAME_FONT_OPTIONS,
  type MailMergeBrandingOverlay,
  type MailMergeRecipient,
  type MailMergeSharedFields,
  type PdfMergeField,
  type RecipientGender,
  type SavedMailMergeCohort,
  applyMailMergeToHtml,
  buildMailMergeCombinedPdfBlob,
  buildMailMergeIndividualZipBlob,
  buildPdfTemplateHtml,
  buildRecipientQrPayload,
  buildSingleRecipientPdfBlob,
  createDefaultPdfMergeFields,
  deleteCohort,
  downloadSampleRecipientsCsv,
  exportRecipientsToExcel,
  generateVerificationQrDataUrl,
  inferGenderFromText,
  loadSavedCohorts,
  parseRecipientsFromPastedText,
  parseRecipientsFromSpreadsheet,
  resolveRecipientVariables,
  saveCohort,
} from "../utils/mailMergeEngine";
import { createShareableDownloadLink, formatReadableFileSize } from "../utils/shareDownloadLink";

export interface MailMergeInitialTemplate {
  payload: GeneratedTemplateDocumentPayload;
  templateId?: string;
  templateName?: string;
  preservePayload?: boolean;
}

interface MailMergePanelProps {
  documents: SmartDocument[];
  activeDoc?: SmartDocument | null;
  currentUser?: UserProfile | null;
  initialTemplate?: MailMergeInitialTemplate | null;
  onClearInitialTemplate?: () => void;
  onOpenMergedInEditor: (payload: GeneratedTemplateDocumentPayload) => void;
  onOpenSimplifySign?: () => void;
}

type SourceMode = "templates" | "pdf_import" | "existing_doc" | "scratch";
type WizardStep = 1 | 2 | 3;

const SCRATCH_PRESETS: { id: string; label: string; title: string; isLandscape: boolean; html: string }[] = [
  {
    id: "scratch-cert",
    label: "🏆 Certificat de formation",
    title: "Certificat de Formation",
    isLandscape: true,
    html: `<div style="position:relative;width:1122px;height:794px;background:#FFFFFF;border:14px solid #1E3A8A;box-sizing:border-box;padding:56px 76px;font-family:'Plus Jakarta Sans',sans-serif;display:flex;flex-direction:column;justify-content:space-between;text-align:center;color:#0F172A;">
  <div>
    <div style="font-size:13px;font-weight:800;letter-spacing:0.24em;text-transform:uppercase;color:#B45309;">{{organisation}}</div>
    <h1 style="font-size:48px;font-weight:900;color:#1E3A8A;margin:14px 0 6px;letter-spacing:0.06em;">CERTIFICAT DE FORMATION</h1>
    <div style="width:220px;height:3px;background:#D97706;margin:12px auto;"></div>
  </div>
  <div>
    <p style="font-size:18px;color:#334155;margin:0 0 12px;">Nous avons l'honneur de décerner le présent certificat à :</p>
    <div style="font-size:40px;font-weight:900;font-family:Georgia,serif;color:#0F172A;margin:8px 0 16px;">{{designation}} {{nom_complet}}</div>
    <p style="font-size:17px;color:#334155;line-height:1.65;max-width:760px;margin:0 auto;">Pour avoir suivi et validé avec succès la formation en <strong>{{formation}}</strong> — Mention : <strong>{{mention}}</strong>.</p>
  </div>
  <div style="display:flex;justify-content:space-between;align-items:flex-end;padding:0 48px;">
    <div style="text-align:center;width:240px;">
      <div style="font-size:14px;color:#475569;margin-bottom:10px;">Fait à {{lieu}}, le {{date}}</div>
      <div style="border-top:2px solid #0F172A;padding-top:8px;font-weight:800;">{{responsable}}</div>
      <div style="font-size:11px;color:#64748B;margin-top:2px;">N° {{numero}}</div>
    </div>
    <div style="text-align:center;width:240px;">
      <div style="font-size:15px;font-style:italic;font-family:Georgia,serif;color:#1E3A8A;margin-bottom:10px;">{{signataire}}</div>
      <div style="border-top:2px solid #0F172A;padding-top:8px;font-weight:800;">{{titre_signataire}}</div>
    </div>
  </div>
</div>`,
  },
  {
    id: "scratch-attestation",
    label: "📄 Attestation officielle (A4 Portrait)",
    title: "Attestation Officielle",
    isLandscape: false,
    html: `<div style="position:relative;width:800px;height:1122px;background:#FFFFFF;box-sizing:border-box;padding:72px 68px;font-family:'Plus Jakarta Sans',sans-serif;color:#0F172A;display:flex;flex-direction:column;justify-content:space-between;">
  <div>
    <div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:3px solid #1E3A8A;padding-bottom:18px;margin-bottom:34px;">
      <div>
        <div style="font-size:18px;font-weight:900;color:#1E3A8A;text-transform:uppercase;">{{organisation}}</div>
        <div style="font-size:12px;color:#64748B;margin-top:4px;">Référence : {{numero}}</div>
      </div>
      <div style="text-align:right;font-size:13px;color:#475569;">{{lieu}}, le {{date}}</div>
    </div>
    <h1 style="text-align:center;font-size:28px;font-weight:900;color:#1E3A8A;letter-spacing:0.08em;text-transform:uppercase;margin:0 0 34px;">ATTESTATION DE FORMATION</h1>
    <p style="font-size:15.5px;line-height:1.85;color:#1E293B;text-align:justify;margin:0 0 18px;">
      Nous soussignés, <strong>{{organisation}}</strong>, attestons par la présente que <strong>{{designation}} {{nom_complet}}</strong> a régulièrement suivi et achevé avec succès le programme de formation intitulé : <strong>{{formation}}</strong>.
    </p>
    <p style="font-size:15.5px;line-height:1.85;color:#1E293B;text-align:justify;margin:0 0 18px;">
      À l'issue des évaluations pratiques et théoriques, {{civilite}} {{nom}} est déclaré{{accord_e}} admis{{accord_e}} avec la mention : <strong>{{mention}}</strong>.
    </p>
    <p style="font-size:15.5px;line-height:1.85;color:#1E293B;text-align:justify;margin:0;">
      La présente attestation lui est délivrée pour servir et valoir ce que de droit.
    </p>
  </div>
  <div style="display:flex;justify-content:flex-end;margin-top:48px;">
    <div style="width:270px;text-align:center;">
      <div style="font-size:13px;color:#475569;margin-bottom:44px;">Pour {{organisation}},</div>
      <div style="border-top:2px solid #0F172A;padding-top:8px;font-size:15px;font-weight:800;">{{signataire}}</div>
      <div style="font-size:12px;color:#64748B;">{{titre_signataire}}</div>
    </div>
  </div>
</div>`,
  },
  {
    id: "scratch-letter",
    label: "✉️ Courrier / Convocation individuelle",
    title: "Courrier Individuel",
    isLandscape: false,
    html: `<div style="position:relative;width:800px;height:1122px;background:#FFFFFF;box-sizing:border-box;padding:68px 64px;font-family:'Plus Jakarta Sans',sans-serif;color:#0F172A;display:flex;flex-direction:column;justify-content:space-between;">
  <div>
    <div style="border-left:5px solid #2563EB;padding-left:16px;margin-bottom:32px;">
      <div style="font-size:18px;font-weight:900;color:#0F172A;">{{organisation}}</div>
      <div style="font-size:12px;color:#64748B;margin-top:2px;">{{lieu}}, le {{date}} · Réf. {{numero}}</div>
    </div>
    <div style="background:#F8FAFC;border:1px solid #E2E8F0;border-radius:12px;padding:16px 20px;margin-bottom:28px;">
      <div style="font-size:12px;font-weight:700;color:#64748B;text-transform:uppercase;">Destinataire</div>
      <div style="font-size:17px;font-weight:800;color:#0F172A;margin-top:4px;">{{civilite}} {{nom_complet}}</div>
    </div>
    <div style="font-size:15px;font-weight:800;color:#1E3A8A;margin-bottom:22px;">Objet : {{formation}}</div>
    <p style="font-size:15px;line-height:1.8;color:#334155;margin:0 0 16px;">{{civilite}} {{nom}},</p>
    <p style="font-size:15px;line-height:1.8;color:#334155;text-align:justify;margin:0 0 16px;">
      Nous avons le plaisir d'informer <strong>{{designation}} {{nom_complet}}</strong> que votre dossier a été retenu dans le cadre du programme <strong>{{formation}}</strong> ({{mention}}).
    </p>
    <p style="font-size:15px;line-height:1.8;color:#334155;text-align:justify;margin:0;">
      Nous vous prions d'agréer, {{civilite}}, l'expression de nos salutations distinguées.
    </p>
  </div>
  <div style="text-align:right;margin-top:40px;">
    <div style="font-weight:800;font-size:15px;">{{signataire}}</div>
    <div style="font-size:13px;color:#64748B;">{{titre_signataire}}</div>
  </div>
</div>`,
  },
];

/**
 * Extracts Page 1 HTML from a SmartDocument while also preserving any Simplify Sign
 * signatures/stamps placed on page 0 so customized documents remain 100% intact in Publipostage.
 */
export function extractFirstPageFromDoc(doc: SmartDocument): {
  html: string;
  widthPx: number;
  heightPx: number;
} {
  let html = "";
  try {
    const parsed = JSON.parse(doc.content || "[]");
    if (Array.isArray(parsed) && parsed.length > 0) {
      html = String(parsed[0] || "");
    } else {
      html = String(doc.content || "");
    }
  } catch {
    html = String(doc.content || "");
  }

  const dim = doc.pageDimensions?.[0];
  const isVisual = Boolean(doc.styleSettings?.isVisualMode) || html.includes("data-tpl-root=");
  const widthPx = dim?.width || (isVisual ? doc.styleSettings?.visualWidth || 1122 : 800);
  const heightPx = dim?.height || (isVisual ? doc.styleSettings?.visualHeight || 794 : 1122);

  const overlays: string[] = [];

  // Preserve floating elements placed on Page 1 in DocumentEditor
  const pageZeroElements = (doc.elements || []).filter(
    (el) => Number(el.pageIndex ?? 0) === 0 && !el.isLinkHotspot
  );
  pageZeroElements.forEach((el) => {
    const rot = el.rotation || 0;
    if (el.type === "image" && el.content) {
      overlays.push(
        `<div style="position:absolute; left:${el.x}%; top:${el.y}%; width:${el.width || 140}px; height:${el.height || 140}px; z-index:28; display:flex; align-items:center; justify-content:center; pointer-events:none; transform:rotate(${rot}deg);">` +
          `<img src="${el.content}" alt="" draggable="false" style="max-width:100%; max-height:100%; width:auto; height:auto; object-fit:contain; display:block;" />` +
        `</div>`
      );
    } else if (el.type === "text" && el.content) {
      overlays.push(
        `<div style="position:absolute; left:${el.x}%; top:${el.y}%; width:${el.width || 220}px; min-height:${el.height || 40}px; z-index:29; pointer-events:none; transform:rotate(${rot}deg); font-size:${el.fontSize || 16}px; color:${el.color || "#0F172A"}; font-weight:${el.fontWeight || "normal"}; text-align:${el.textAlign || "left"};">${el.content}</div>`
      );
    }
  });

  // Preserve Simplify Sign signatures & stamps placed on Page 1 with natural aspect ratio
  const pageZeroSigs = (doc.signatures || []).filter((s) => Number(s.pageIndex ?? 0) === 0 && s.image);
  pageZeroSigs.forEach((s) => {
    const rot = s.rotation || 0;
    const ownerTag = s.ownerName
      ? `<div style="margin-top:-2px; font-family:'Caveat',cursive; font-size:${s.ownerNameFontSize || 22}px; font-weight:${s.ownerNameFontWeight || 700}; color:#1e3a8a; text-align:center; line-height:1;">${s.ownerName}</div>`
      : "";
    overlays.push(
      `<div class="signature-stamp" style="position:absolute; left:${s.x}%; top:${s.y}%; width:${s.width || 150}px; height:${s.height || 75}px; z-index:30; display:flex; flex-direction:column; align-items:center; justify-content:center; pointer-events:none;">` +
        `<img src="${s.image}" alt="Signature" draggable="false" style="max-width:100%; max-height:100%; width:auto; height:auto; object-fit:contain; display:block; transform:rotate(${rot}deg);" />` +
        `${ownerTag}` +
      `</div>`
    );
  });

  if (overlays.length > 0) {
    const overlayHtml = overlays.join("");
    const closeIdx = html.lastIndexOf("</div>");
    if (closeIdx !== -1) {
      html = `${html.slice(0, closeIdx)}${overlayHtml}${html.slice(closeIdx)}`;
    } else {
      html = `<div style="position:relative;width:${widthPx}px;height:${heightPx}px;background:#FFFFFF;overflow:hidden;">${html}${overlayHtml}</div>`;
    }
  }

  return { html, widthPx, heightPx };
}

function loadSimplifySignPalette(currentUser?: UserProfile | null): SavedSignature[] {
  const combined: SavedSignature[] = [];
  const seen = new Set<string>();
  const addItems = (list?: SavedSignature[] | null) => {
    if (!Array.isArray(list)) return;
    list.forEach((item) => {
      const img = item?.image || (item as unknown as { dataUrl?: string })?.dataUrl;
      if (img && !seen.has(img)) {
        seen.add(img);
        combined.push({ id: item.id, name: item.name, image: img });
      }
    });
  };
  addItems(currentUser?.savedSignatures);
  if (typeof window !== "undefined") {
    try {
      const localRaw = localStorage.getItem("saisie_intelligente_signatures");
      if (localRaw) addItems(JSON.parse(localRaw));
    } catch {}
  }
  return combined;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Lecture du fichier impossible."));
    reader.readAsDataURL(file);
  });
}

export default function MailMergePanel({
  documents,
  activeDoc,
  currentUser,
  initialTemplate,
  onClearInitialTemplate,
  onOpenMergedInEditor,
  onOpenSimplifySign,
}: MailMergePanelProps) {
  const [step, setStep] = useState<WizardStep>(1);
  const [sourceMode, setSourceMode] = useState<SourceMode>("templates");
  const [templateFilter, setTemplateFilter] = useState<"certs" | "all">("certs");
  const [templateSearch, setTemplateSearch] = useState("");

  const certificateTemplates = useMemo(
    () => PROFESSIONAL_TEMPLATES_CATALOG.filter((t) => t.family === "D_CERTS"),
    []
  );

  const [selectedTemplateId, setSelectedTemplateId] = useState<string>(
    () => certificateTemplates[0]?.id || PROFESSIONAL_TEMPLATES_CATALOG[0]?.id || ""
  );
  const [selectedPaletteId, setSelectedPaletteId] = useState<string>(
    () => certificateTemplates[0]?.defaultPaletteId || "emerald-corporate"
  );
  const [customTitleOverride, setCustomTitleOverride] = useState<string>("CERTIFICAT DE FORMATION");
  const [customSubtitleOverride, setCustomSubtitleOverride] = useState<string>("DÉCERNÉ AVEC HONNEUR À");
  const [customDescOverride, setCustomDescOverride] = useState<string>(
    "Pour son professionnalisme, son engagement exemplaire et la validation réussie du programme :"
  );

  // External PDF template state
  const [pdfBgDataUrl, setPdfBgDataUrl] = useState<string | null>(null);
  const [pdfFileName, setPdfFileName] = useState<string>("");
  const [pdfWidthPx, setPdfWidthPx] = useState<number>(1122);
  const [pdfHeightPx, setPdfHeightPx] = useState<number>(794);
  const [pdfFields, setPdfFields] = useState<PdfMergeField[]>(() => createDefaultPdfMergeFields());

  // Existing Simplify doc or imported from TemplatesPanel / DocumentEditor
  const [selectedDocId, setSelectedDocId] = useState<string>(() => activeDoc?.id || documents[0]?.id || "");
  const [externalTemplatePayload, setExternalTemplatePayload] = useState<MailMergeInitialTemplate | null>(null);

  // From scratch HTML
  const [scratchPresetId, setScratchPresetId] = useState<string>(SCRATCH_PRESETS[0].id);
  const [scratchHtml, setScratchHtml] = useState<string>(SCRATCH_PRESETS[0].html);
  const [scratchIsLandscape, setScratchIsLandscape] = useState<boolean>(true);
  const scratchTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  // Shared fields + customizable feminine/masculine designation formulas
  const [sharedFields, setSharedFields] = useState<MailMergeSharedFields>({
    formation: "Marketing Digital & Stratégie",
    organisation: "Académie Simplify",
    date: new Date().toLocaleDateString("fr-FR"),
    lieu: "Cotonou",
    signataire: "Direction Générale",
    titreSignataire: "Directeur",
    responsable: "Responsable Pédagogique",
    prefixeNumero: `CERT-${new Date().getFullYear()}`,
    formuleFemme: "la nommée",
    formuleHomme: "le nommé",
    recipientNameFont: "'Playfair Display', Georgia, serif",
  });

  // Official branding overlay (Logo + Simplify Sign Signature/Cachet + Unique QR Code)
  const [branding, setBranding] = useState<MailMergeBrandingOverlay>({
    enableQrCode: false,
    qrPosition: "bottom-right",
  });
  const [showBrandingPanel, setShowBrandingPanel] = useState<boolean>(false);
  const savedSignItems = useMemo(() => loadSimplifySignPalette(currentUser), [currentUser, showBrandingPanel]);

  // Saved Promotions / Cohorts
  const [savedCohorts, setSavedCohorts] = useState<SavedMailMergeCohort[]>(() => loadSavedCohorts());
  const [cohortNameInput, setCohortNameInput] = useState<string>("");

  // Recipients list (starts with crisp female & male examples)
  const [recipients, setRecipients] = useState<MailMergeRecipient[]>([
    {
      id: "demo_1",
      firstName: "Aïcha",
      lastName: "Koné",
      gender: "F",
      mention: "Très Bien",
      email: "",
      phone: "",
      extraFields: {},
    },
    {
      id: "demo_2",
      firstName: "Jean",
      lastName: "Dupont",
      gender: "M",
      mention: "Bien",
      email: "",
      phone: "",
      extraFields: {},
    },
  ]);

  const [customColumns, setCustomColumns] = useState<string[]>([]);
  const [newColumnName, setNewColumnName] = useState("");

  // Quick manual add form with live auto-gender detection
  const [newFirstName, setNewFirstName] = useState("");
  const [newLastName, setNewLastName] = useState("");
  const [newGender, setNewGender] = useState<RecipientGender>("F");
  const [genderManuallyPinned, setGenderManuallyPinned] = useState<boolean>(false);
  const [newMention, setNewMention] = useState("Très Bien");
  const [newEmail, setNewEmail] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [recipientSearch, setRecipientSearch] = useState("");

  // Quick paste modal
  const [showPasteModal, setShowPasteModal] = useState(false);
  const [pasteText, setPasteText] = useState("");
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Live preview & batch export state
  const [previewIdx, setPreviewIdx] = useState(0);
  const [previewQrDataUrl, setPreviewQrDataUrl] = useState<string>("");
  const [isGenerating, setIsGenerating] = useState(false);
  const [progressLabel, setProgressLabel] = useState("");
  const [progressPct, setProgressPct] = useState(0);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; message: string } | null>(null);
  const [shareLinkResult, setShareLinkResult] = useState<{
    url: string;
    filename: string;
    sizeBytes: number;
  } | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  // Auto-detect gender live as user types Prénom or Nom (e.g. "Salifou" + "Rachida" -> F, "Salifou" + "Adnan" -> M)
  useEffect(() => {
    if (genderManuallyPinned) return;
    if (!newFirstName.trim() && !newLastName.trim()) return;
    const inferred = inferGenderFromText("", newFirstName, newLastName);
    setNewGender(inferred);
  }, [newFirstName, newLastName, genderManuallyPinned]);

  // Sync if launched from TemplatesPanel OR returned from DocumentEditor (with Simplify Sign edits)
  useEffect(() => {
    if (!initialTemplate) return;
    if (initialTemplate.preservePayload || !initialTemplate.templateId) {
      // Preserve exact customized HTML, color palette, texts, and Simplify Sign signatures
      setExternalTemplatePayload(initialTemplate);
    } else {
      const found = PROFESSIONAL_TEMPLATES_CATALOG.find((t) => t.id === initialTemplate.templateId);
      if (found) {
        setSourceMode("templates");
        setSelectedTemplateId(found.id);
        setSelectedPaletteId(found.defaultPaletteId);
        setCustomTitleOverride(found.seedData.certificateTitle || "CERTIFICAT DE FORMATION");
        setCustomSubtitleOverride(found.seedData.certificateSubtitle || "DÉCERNÉ AVEC HONNEUR À");
        setCustomDescOverride(
          found.seedData.achievementDescription ||
            "Pour son professionnalisme, son engagement exemplaire et la validation réussie du programme :"
        );
        setSharedFields((prev) => ({
          ...prev,
          formation: found.seedData.achievementProgram || prev.formation,
          organisation: found.seedData.organizationName || prev.organisation,
          signataire: found.seedData.signatoryName || prev.signataire,
          titreSignataire: found.seedData.signatoryRole || prev.titreSignataire,
          responsable: found.seedData.recipientRole || prev.responsable,
        }));
        setExternalTemplatePayload(null);
      } else {
        setExternalTemplatePayload(initialTemplate);
      }
    }
    setStep(2);
    onClearInitialTemplate?.();
  }, [initialTemplate, onClearInitialTemplate]);

  const showNotice = (type: "success" | "error", message: string) => {
    setFeedback({ type, message });
    window.setTimeout(() => {
      setFeedback((curr) => (curr?.message === message ? null : curr));
    }, 5500);
  };

  const selectedTemplateObj: ProfessionalTemplateItem | undefined = useMemo(
    () => PROFESSIONAL_TEMPLATES_CATALOG.find((t) => t.id === selectedTemplateId) || certificateTemplates[0],
    [selectedTemplateId, certificateTemplates]
  );

  const handleSelectCatalogTemplate = (tpl: ProfessionalTemplateItem) => {
    setSelectedTemplateId(tpl.id);
    setSelectedPaletteId(tpl.defaultPaletteId);
    setExternalTemplatePayload(null);
    setCustomTitleOverride(tpl.seedData.certificateTitle || "CERTIFICAT DE FORMATION");
    setCustomSubtitleOverride(tpl.seedData.certificateSubtitle || "DÉCERNÉ AVEC HONNEUR À");
    setCustomDescOverride(
      tpl.seedData.achievementDescription ||
        "Pour son professionnalisme, son engagement exemplaire et la validation réussie du programme :"
    );
    setSharedFields((prev) => ({
      ...prev,
      formation: tpl.seedData.achievementProgram || prev.formation,
      organisation: tpl.seedData.organizationName || prev.organisation,
      signataire: tpl.seedData.signatoryName || prev.signataire,
      titreSignataire: tpl.seedData.signatoryRole || prev.titreSignataire,
      responsable: tpl.seedData.recipientRole || prev.responsable,
    }));
  };

  // Master template HTML + dimensions
  const masterTemplate = useMemo(() => {
    if (externalTemplatePayload) {
      let html = "";
      try {
        const pages = JSON.parse(externalTemplatePayload.payload.content || "[]");
        html = Array.isArray(pages) ? String(pages[0] || "") : String(externalTemplatePayload.payload.content || "");
      } catch {
        html = String(externalTemplatePayload.payload.content || "");
      }
      const dim = externalTemplatePayload.payload.pageDimensions?.[0];
      return {
        title: externalTemplatePayload.templateName || externalTemplatePayload.payload.title || "Modèle personnalisé",
        html,
        widthPx: dim?.width || externalTemplatePayload.payload.visualWidth || 1122,
        heightPx: dim?.height || externalTemplatePayload.payload.visualHeight || 794,
      };
    }

    if (sourceMode === "pdf_import") {
      if (pdfBgDataUrl) {
        return {
          title: pdfFileName.replace(/\.pdf$/i, "") || "Modèle PDF",
          html: buildPdfTemplateHtml(pdfBgDataUrl, pdfWidthPx, pdfHeightPx, pdfFields),
          widthPx: pdfWidthPx,
          heightPx: pdfHeightPx,
        };
      }
      return {
        title: "Modèle PDF",
        html: SCRATCH_PRESETS[0].html,
        widthPx: 1122,
        heightPx: 794,
      };
    }

    if (sourceMode === "existing_doc") {
      const targetDoc = documents.find((d) => d.id === selectedDocId) || activeDoc || documents[0];
      if (!targetDoc) {
        return {
          title: "Document",
          html: SCRATCH_PRESETS[0].html,
          widthPx: 1122,
          heightPx: 794,
        };
      }
      const extracted = extractFirstPageFromDoc(targetDoc);
      return {
        title: targetDoc.title || "Document",
        html: extracted.html,
        widthPx: extracted.widthPx,
        heightPx: extracted.heightPx,
      };
    }

    if (sourceMode === "scratch") {
      return {
        title: SCRATCH_PRESETS.find((p) => p.id === scratchPresetId)?.title || "Document Personnalisé",
        html: scratchHtml,
        widthPx: scratchIsLandscape ? 1122 : 800,
        heightPx: scratchIsLandscape ? 794 : 1122,
      };
    }

    // Standard / 30+ Certificate catalog mode
    const tpl = selectedTemplateObj || PROFESSIONAL_TEMPLATES_CATALOG[0];
    const palette = TEMPLATE_PALETTES.find((p) => p.id === selectedPaletteId) || TEMPLATE_PALETTES[0];
    const format = TEMPLATE_FORMATS.find((f) => f.id === tpl.defaultFormatId) || TEMPLATE_FORMATS[1];
    const data = createDefaultCustomData({
      ...tpl.seedData,
      certificateTitle: customTitleOverride || tpl.seedData.certificateTitle,
      certificateSubtitle: customSubtitleOverride || tpl.seedData.certificateSubtitle,
      achievementDescription: customDescOverride || tpl.seedData.achievementDescription,
      recipientAwardName: "{{designation}} {{nom_complet}}",
      recipientName: "{{designation}} {{nom_complet}}",
      fullName: "{{designation}} {{nom_complet}}",
      achievementProgram: sharedFields.formation || tpl.seedData.achievementProgram,
      organizationName: sharedFields.organisation || tpl.seedData.organizationName,
      documentDate: sharedFields.date,
      documentCity: sharedFields.lieu,
      signatoryName: sharedFields.signataire,
      signatoryRole: sharedFields.titreSignataire,
      recipientRole: sharedFields.responsable,
      referenceNumber: "{{numero}}",
    });

    const pages = renderProfessionalTemplatePages(tpl, data, {
      lang: "fr",
      palette,
      format,
    });

    return {
      title: tpl.name,
      html: pages[0] || "",
      widthPx: format.widthPx,
      heightPx: format.heightPx,
    };
  }, [
    externalTemplatePayload,
    sourceMode,
    pdfBgDataUrl,
    pdfFileName,
    pdfWidthPx,
    pdfHeightPx,
    pdfFields,
    documents,
    selectedDocId,
    activeDoc,
    scratchPresetId,
    scratchHtml,
    scratchIsLandscape,
    selectedTemplateObj,
    selectedPaletteId,
    customTitleOverride,
    customSubtitleOverride,
    customDescOverride,
    sharedFields,
  ]);

  const filteredTemplates = useMemo(() => {
    const base =
      templateFilter === "certs"
        ? PROFESSIONAL_TEMPLATES_CATALOG.filter((t) => t.family === "D_CERTS")
        : PROFESSIONAL_TEMPLATES_CATALOG;
    const q = templateSearch.trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      (t) =>
        t.name.toLowerCase().includes(q) ||
        t.subcategory.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q)
    );
  }, [templateFilter, templateSearch]);

  const safePreviewIdx = recipients.length > 0 ? Math.min(previewIdx, recipients.length - 1) : 0;
  const activePreviewRecipient = recipients[safePreviewIdx] || null;

  // Generate live preview QR code when enabled
  useEffect(() => {
    let active = true;
    if (!branding.enableQrCode || !activePreviewRecipient) {
      setPreviewQrDataUrl("");
      return;
    }
    const payload = buildRecipientQrPayload(activePreviewRecipient, sharedFields, safePreviewIdx);
    generateVerificationQrDataUrl(payload).then((url) => {
      if (active) setPreviewQrDataUrl(url);
    });
    return () => {
      active = false;
    };
  }, [branding.enableQrCode, activePreviewRecipient, sharedFields, safePreviewIdx]);

  const previewRenderedHtml = useMemo(() => {
    if (!activePreviewRecipient) return masterTemplate.html;
    return applyMailMergeToHtml(masterTemplate.html, activePreviewRecipient, sharedFields, safePreviewIdx, {
      branding,
      qrDataUrl: previewQrDataUrl,
    });
  }, [masterTemplate.html, activePreviewRecipient, sharedFields, safePreviewIdx, branding, previewQrDataUrl]);

  const femaleCount = useMemo(() => recipients.filter((r) => r.gender === "F").length, [recipients]);
  const maleCount = recipients.length - femaleCount;

  const filteredRecipients = useMemo(() => {
    const q = recipientSearch.trim().toLowerCase();
    if (!q) return recipients;
    return recipients.filter(
      (r) =>
        r.firstName.toLowerCase().includes(q) ||
        r.lastName.toLowerCase().includes(q) ||
        r.mention.toLowerCase().includes(q) ||
        (r.email || "").toLowerCase().includes(q) ||
        (r.phone || "").toLowerCase().includes(q)
    );
  }, [recipients, recipientSearch]);

  const activeFormulaLabel = (gender: RecipientGender) => {
    const f = gender === "F" ? sharedFields.formuleFemme.trim() : sharedFields.formuleHomme.trim();
    return f || (gender === "F" ? "Femme" : "Homme");
  };

  // Recipient CRUD handlers
  const handleAddRecipient = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFirstName.trim() && !newLastName.trim()) {
      showNotice("error", "Veuillez saisir au moins un prénom ou un nom.");
      return;
    }
    const created: MailMergeRecipient = {
      id: `rcp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      firstName: newFirstName.trim(),
      lastName: newLastName.trim(),
      gender: newGender,
      mention: newMention.trim(),
      email: newEmail.trim() || undefined,
      phone: newPhone.trim() || undefined,
      extraFields: {},
    };
    setRecipients((prev) => [...prev, created]);
    setNewFirstName("");
    setNewLastName("");
    setNewEmail("");
    setNewPhone("");
    setGenderManuallyPinned(false);
    const previewIdentity = resolveRecipientVariables(created, sharedFields, recipients.length).identite_complete;
    showNotice("success", `Ajouté : ${previewIdentity}.`);
  };

  const handleUpdateRecipient = (id: string, patch: Partial<MailMergeRecipient>) => {
    setRecipients((prev) =>
      prev.map((r) => {
        if (r.id !== id) return r;
        const next = { ...r, ...patch };
        if (patch.gender === undefined && (patch.firstName !== undefined || patch.lastName !== undefined)) {
          next.gender = inferGenderFromText("", next.firstName, next.lastName);
        }
        return next;
      })
    );
  };

  const handleUpdateRecipientExtra = (id: string, col: string, value: string) => {
    setRecipients((prev) =>
      prev.map((r) =>
        r.id === id ? { ...r, extraFields: { ...(r.extraFields || {}), [col]: value } } : r
      )
    );
  };

  const handleRemoveRecipient = (id: string) => {
    setRecipients((prev) => prev.filter((r) => r.id !== id));
  };

  const handleImportPastedList = () => {
    const parsed = parseRecipientsFromPastedText(pasteText);
    if (parsed.length === 0) {
      showNotice("error", "Aucun candidat détecté dans le texte collé.");
      return;
    }
    const detectedCols = new Set<string>();
    parsed.forEach((rcp) => {
      Object.keys(rcp.extraFields || {}).forEach((k) => {
        if (k !== "note") detectedCols.add(k);
      });
    });
    if (detectedCols.size > 0) {
      setCustomColumns((prev) => Array.from(new Set([...prev, ...Array.from(detectedCols)])));
    }
    setRecipients((prev) => [...prev, ...parsed]);
    setPasteText("");
    setShowPasteModal(false);
    showNotice("success", `${parsed.length} candidat(s) importé(s) avec séparation automatique des colonnes (Nom, Sexe, Mention, Moyenne/Filière).`);
  };

  const handleImportSpreadsheetFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const { recipients: imported, customColumns: detectedCols } = await parseRecipientsFromSpreadsheet(file);
      if (imported.length === 0) {
        showNotice("error", "Aucune ligne valide trouvée dans le fichier. Vérifiez les colonnes Prénom, Nom, Sexe.");
        return;
      }
      setRecipients((prev) => [...prev, ...imported]);
      if (detectedCols.length > 0) {
        setCustomColumns((prev) => Array.from(new Set([...prev, ...detectedCols])));
      }
      showNotice("success", `${imported.length} candidat(s) importé(s) depuis ${file.name}.`);
    } catch {
      showNotice("error", "Impossible de lire ce fichier Excel ou CSV.");
    }
  };

  const handleSaveCurrentCohort = () => {
    const name = cohortNameInput.trim() || `Promotion ${sharedFields.formation.slice(0, 28)} (${recipients.length})`;
    if (recipients.length === 0) {
      showNotice("error", "Ajoutez au moins un candidat avant d'enregistrer la promotion.");
      return;
    }
    const updated = saveCohort(name, recipients, customColumns);
    setSavedCohorts(updated);
    setCohortNameInput("");
    showNotice("success", `Promotion « ${name} » enregistrée (${recipients.length} candidats).`);
  };

  const handleLoadCohort = (cohort: SavedMailMergeCohort) => {
    setRecipients(cohort.recipients.map((r) => ({ ...r, extraFields: { ...(r.extraFields || {}) } })));
    setCustomColumns([...(cohort.customColumns || [])]);
    setPreviewIdx(0);
    showNotice("success", `Promotion « ${cohort.name} » chargée (${cohort.recipients.length} candidats).`);
  };

  const handleDeleteCohort = (cohortId: string) => {
    setSavedCohorts(deleteCohort(cohortId));
    showNotice("success", "Promotion supprimée.");
  };

  const handleAddCustomColumn = () => {
    const clean = newColumnName
      .trim()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "");
    if (!clean) return;
    if (!customColumns.includes(clean)) {
      setCustomColumns((prev) => [...prev, clean]);
    }
    setNewColumnName("");
  };

  const handleUploadBrandingImage = async (
    field: "logoDataUrl" | "signatureDataUrl" | "stampDataUrl",
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const dataUrl = await readFileAsDataUrl(file);
      setBranding((prev) => ({ ...prev, [field]: dataUrl }));
      showNotice("success", "Élément visuel ajouté au modèle.");
    } catch {
      showNotice("error", "Impossible de charger cette image.");
    }
  };

  const insertTokenIntoScratch = (token: string) => {
    const el = scratchTextareaRef.current;
    if (!el) {
      setScratchHtml((prev) => `${prev} ${token}`);
      return;
    }
    const start = el.selectionStart || 0;
    const end = el.selectionEnd || 0;
    const next = scratchHtml.slice(0, start) + token + scratchHtml.slice(end);
    setScratchHtml(next);
    window.setTimeout(() => {
      el.focus();
      el.setSelectionRange(start + token.length, start + token.length);
    }, 10);
  };

  const buildAllMergedPagesAsync = async (): Promise<{ html: string; label: string }[]> => {
    const output: { html: string; label: string }[] = [];
    for (let idx = 0; idx < recipients.length; idx++) {
      const rcp = recipients[idx];
      let qrDataUrl = "";
      if (branding.enableQrCode) {
        const payload = buildRecipientQrPayload(rcp, sharedFields, idx);
        qrDataUrl = await generateVerificationQrDataUrl(payload);
      }
      output.push({
        html: applyMailMergeToHtml(masterTemplate.html, rcp, sharedFields, idx, {
          branding,
          qrDataUrl,
        }),
        label: `${rcp.firstName}_${rcp.lastName}`.trim() || `candidat_${idx + 1}`,
      });
    }
    return output;
  };

  const handleCancelGeneration = () => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    setIsGenerating(false);
    setProgressLabel("");
    setProgressPct(0);
  };

  const handleDownloadSingleCandidatePdf = async () => {
    if (!activePreviewRecipient || isGenerating) return;
    setIsGenerating(true);
    setProgressPct(35);
    setProgressLabel(`Création du PDF de ${activePreviewRecipient.firstName}...`);
    try {
      const slug = `${activePreviewRecipient.firstName}_${activePreviewRecipient.lastName}`
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-zA-Z0-9_-]+/g, "_")
        .slice(0, 60);
      const { blob, filename } = await buildSingleRecipientPdfBlob({
        html: previewRenderedHtml,
        widthPx: masterTemplate.widthPx,
        heightPx: masterTemplate.heightPx,
        filename: `${slug || "certificat"}.pdf`,
      });
      saveAs(blob, filename);
      showNotice("success", `PDF individuel prêt (${formatReadableFileSize(blob.size)}).`);
    } catch {
      showNotice("error", "Erreur lors de la génération du PDF individuel.");
    } finally {
      setIsGenerating(false);
      setProgressLabel("");
      setProgressPct(0);
    }
  };

  const buildCandidateShareMessage = (rcp: MailMergeRecipient, idx: number, downloadUrl?: string) => {
    const vars = resolveRecipientVariables(rcp, sharedFields, idx);
    const linkSection = downloadUrl
      ? `\n\n📄 Télécharger votre certificat PDF :\n${downloadUrl}`
      : "";
    return `Bonjour ${vars.civilite} ${vars.nom_complet},\n\nFélicitations ! Voici votre document officiel pour « ${vars.formation || masterTemplate.title} » délivré par ${vars.organisation || "notre organisation"} (Réf. ${vars.numero}).${linkSection}\n\nBien cordialement,\n${vars.signataire || vars.organisation}`;
  };

  const handleShareSingleCandidateViaChannel = async (channel: "whatsapp" | "email") => {
    if (!activePreviewRecipient || isGenerating) return;
    setIsGenerating(true);
    setProgressPct(25);
    setProgressLabel(`Génération du lien PDF pour ${activePreviewRecipient.firstName}...`);
    try {
      const slug = `${activePreviewRecipient.firstName}_${activePreviewRecipient.lastName}`
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-zA-Z0-9_-]+/g, "_")
        .slice(0, 60);
      const { blob, filename } = await buildSingleRecipientPdfBlob({
        html: previewRenderedHtml,
        widthPx: masterTemplate.widthPx,
        heightPx: masterTemplate.heightPx,
        filename: `${slug || "certificat"}.pdf`,
      });
      setProgressPct(75);
      setProgressLabel("Création du lien de téléchargement sécurisé...");
      const link = await createShareableDownloadLink(blob, filename);
      if (!link.success || !link.downloadUrl) {
        throw new Error(link.error || "Impossible de générer le lien de téléchargement PDF.");
      }
      const shareUrl = link.downloadUrl;
      setShareLinkResult({
        url: shareUrl,
        filename: link.filename || filename,
        sizeBytes: link.sizeBytes || blob.size,
      });
      try {
        await navigator.clipboard?.writeText(shareUrl);
      } catch {}

      const msg = buildCandidateShareMessage(activePreviewRecipient, safePreviewIdx, shareUrl);
      if (channel === "whatsapp") {
        const cleanPhone = (activePreviewRecipient.phone || "").replace(/\D/g, "");
        const waUrl = `https://wa.me/${cleanPhone}?text=${encodeURIComponent(msg)}`;
        const a = document.createElement("a");
        a.href = waUrl;
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        showNotice("success", "Lien PDF généré et ajouté au message WhatsApp !");
      } else {
        const subject = `Votre certificat — ${sharedFields.formation || masterTemplate.title}`;
        const mailtoUrl = `mailto:${encodeURIComponent(activePreviewRecipient.email || "")}?subject=${encodeURIComponent(
          subject
        )}&body=${encodeURIComponent(msg)}`;
        const a = document.createElement("a");
        a.href = mailtoUrl;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        showNotice("success", "Lien PDF généré et inséré dans l'e-mail !");
      }
    } catch {
      showNotice("error", "Impossible de générer le lien PDF pour ce candidat.");
    } finally {
      setIsGenerating(false);
      setProgressLabel("");
      setProgressPct(0);
    }
  };

  const handleDownloadCombinedPdf = async () => {
    if (recipients.length === 0 || isGenerating) return;
    const controller = new AbortController();
    abortRef.current = controller;
    setIsGenerating(true);
    setProgressPct(5);
    setProgressLabel("Préparation des documents...");
    try {
      const merged = await buildAllMergedPagesAsync();
      const safeTitle = (sharedFields.formation || masterTemplate.title || "Publipostage")
        .replace(/[^a-zA-Z0-9_-]+/g, "_")
        .slice(0, 60);
      const { blob, filename } = await buildMailMergeCombinedPdfBlob({
        pagesHtml: merged.map((m) => m.html),
        widthPx: masterTemplate.widthPx,
        heightPx: masterTemplate.heightPx,
        filename: `${safeTitle}_${recipients.length}_candidats.pdf`,
        signal: controller.signal,
        onProgress: (cur, tot, label) => {
          setProgressPct(Math.round((cur / Math.max(1, tot)) * 95));
          setProgressLabel(label);
        },
      });
      saveAs(blob, filename);
      showNotice("success", `PDF groupé généré (${recipients.length} documents · ${formatReadableFileSize(blob.size)}).`);
    } catch (err: any) {
      if (err?.name === "AbortError") {
        showNotice("success", "Génération annulée.");
      } else {
        showNotice("error", "Erreur lors de la génération du PDF groupé.");
      }
    } finally {
      abortRef.current = null;
      setIsGenerating(false);
      setProgressLabel("");
      setProgressPct(0);
    }
  };

  const handleDownloadIndividualZip = async () => {
    if (recipients.length === 0 || isGenerating) return;
    const controller = new AbortController();
    abortRef.current = controller;
    setIsGenerating(true);
    setProgressPct(5);
    setProgressLabel("Préparation des fichiers individuels...");
    try {
      const merged = await buildAllMergedPagesAsync();
      const safeTitle = (sharedFields.formation || masterTemplate.title || "Publipostage")
        .replace(/[^a-zA-Z0-9_-]+/g, "_")
        .slice(0, 60);
      const { blob, filename } = await buildMailMergeIndividualZipBlob({
        items: merged.map((m) => ({ recipientLabel: m.label, html: m.html })),
        widthPx: masterTemplate.widthPx,
        heightPx: masterTemplate.heightPx,
        zipFilename: `${safeTitle}_${recipients.length}_PDF_individuels.zip`,
        signal: controller.signal,
        onProgress: (cur, tot, label) => {
          setProgressPct(Math.round((cur / Math.max(1, tot)) * 95));
          setProgressLabel(label);
        },
      });
      saveAs(blob, filename);
      showNotice("success", `Archive ZIP prête : ${recipients.length} PDF individuels nommés (${formatReadableFileSize(blob.size)}).`);
    } catch (err: any) {
      if (err?.name === "AbortError") {
        showNotice("success", "Création ZIP annulée.");
      } else {
        showNotice("error", "Erreur lors de la génération de l'archive ZIP.");
      }
    } finally {
      abortRef.current = null;
      setIsGenerating(false);
      setProgressLabel("");
      setProgressPct(0);
    }
  };

  // Opens master template (keeping {{designation}} {{nom_complet}}) in Editor so user can edit + apply Simplify Sign and click "📮 Publipostage" to return!
  const handleCustomizeMasterInEditor = () => {
    onOpenMergedInEditor({
      title: `Modèle Publipostage — ${sharedFields.formation || masterTemplate.title}`,
      content: JSON.stringify([masterTemplate.html]),
      pageDimensions: [{ width: masterTemplate.widthPx, height: masterTemplate.heightPx }],
      isVisual: masterTemplate.widthPx > masterTemplate.heightPx,
      visualWidth: masterTemplate.widthPx,
      visualHeight: masterTemplate.heightPx,
    });
  };

  const handleOpenAllInSimplifyEditor = async () => {
    if (recipients.length === 0 || isGenerating) return;
    setIsGenerating(true);
    setProgressLabel("Ouverture dans l'éditeur...");
    setProgressPct(50);
    try {
      const merged = await buildAllMergedPagesAsync();
      const pagesHtml = merged.map((m) => m.html);
      const dims = pagesHtml.map(() => ({
        width: masterTemplate.widthPx,
        height: masterTemplate.heightPx,
      }));
      onOpenMergedInEditor({
        title: `Publipostage — ${sharedFields.formation || masterTemplate.title} (${recipients.length})`,
        content: JSON.stringify(pagesHtml),
        pageDimensions: dims,
        isVisual: masterTemplate.widthPx > masterTemplate.heightPx,
        visualWidth: masterTemplate.widthPx,
        visualHeight: masterTemplate.heightPx,
      });
    } finally {
      setIsGenerating(false);
      setProgressLabel("");
      setProgressPct(0);
    }
  };

  const handleGenerateShareLink = async () => {
    if (recipients.length === 0 || isGenerating) return;
    const controller = new AbortController();
    abortRef.current = controller;
    setIsGenerating(true);
    setProgressPct(5);
    setProgressLabel("Génération du PDF pour partage...");
    try {
      const merged = await buildAllMergedPagesAsync();
      const safeTitle = (sharedFields.formation || masterTemplate.title || "Publipostage")
        .replace(/[^a-zA-Z0-9_-]+/g, "_")
        .slice(0, 60);
      const { blob, filename } = await buildMailMergeCombinedPdfBlob({
        pagesHtml: merged.map((m) => m.html),
        widthPx: masterTemplate.widthPx,
        heightPx: masterTemplate.heightPx,
        filename: `${safeTitle}_${recipients.length}_candidats.pdf`,
        signal: controller.signal,
        onProgress: (cur, tot, label) => {
          setProgressPct(Math.round((cur / Math.max(1, tot)) * 75));
          setProgressLabel(label);
        },
      });
      setProgressLabel("Création du lien de téléchargement...");
      const linkRes = await createShareableDownloadLink(blob, filename, {
        signal: controller.signal,
        skipCompression: true,
        onProgress: (pct) => setProgressPct(75 + Math.round(pct * 0.25)),
      });
      if (linkRes.aborted) {
        showNotice("success", "Création du lien annulée.");
      } else if (linkRes.success && linkRes.downloadUrl) {
        setShareLinkResult({
          url: linkRes.downloadUrl,
          filename: linkRes.filename || filename,
          sizeBytes: linkRes.sizeBytes || blob.size,
        });
      } else {
        showNotice("error", linkRes.error || "Impossible de créer le lien de téléchargement.");
      }
    } catch (err: any) {
      if (err?.name !== "AbortError") {
        showNotice("error", "Erreur lors de la génération du lien.");
      }
    } finally {
      abortRef.current = null;
      setIsGenerating(false);
      setProgressLabel("");
      setProgressPct(0);
    }
  };

  return (
    <div className="w-full max-w-6xl mx-auto px-3 sm:px-6 py-4 sm:py-6 space-y-5">
      {/* Header */}
      <header className="rounded-3xl bg-slate-900 text-white p-5 sm:p-7 shadow-lg border border-slate-800">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div className="space-y-1.5">
            <div className="text-xs font-extrabold uppercase tracking-widest text-amber-300">
              📮 Automatisation par lot
            </div>
            <h1 className="text-2xl sm:text-3xl font-black tracking-tight">
              Publipostage Intelligent
            </h1>
            <p className="text-xs sm:text-sm text-slate-300 max-w-2xl leading-relaxed">
              Générez automatiquement certificats, diplômes, attestations ou modèles PDF personnalisés pour tous vos candidats, avec détection du sexe et formules personnalisables.
            </p>
          </div>

          <div className="flex items-center gap-3 shrink-0 bg-slate-800/80 border border-slate-700 rounded-2xl px-4 py-3">
            <div className="text-center">
              <div className="text-xl font-black text-white tabular-nums">{recipients.length}</div>
              <div className="text-[11px] font-semibold text-slate-300">Candidats</div>
            </div>
            <div className="h-8 w-px bg-slate-700" />
            <div className="text-xs space-y-0.5 text-slate-200 font-semibold">
              <div>👩 {femaleCount} femme{femaleCount > 1 ? "s" : ""}</div>
              <div>👨 {maleCount} homme{maleCount > 1 ? "s" : ""}</div>
            </div>
          </div>
        </div>

        {/* 3-Step Switcher */}
        <nav className="mt-5 pt-4 border-t border-slate-800 grid grid-cols-3 gap-2">
          {[
            { id: 1 as WizardStep, emoji: "🎨", label: "1. Modèle" },
            { id: 2 as WizardStep, emoji: "👥", label: `2. Liste (${recipients.length})` },
            { id: 3 as WizardStep, emoji: "🚀", label: "3. Aperçu & Générer" },
          ].map((item) => {
            const active = step === item.id;
            return (
              <button
                key={item.id}
                type="button"
                data-mailmerge-step={item.id}
                onClick={() => setStep(item.id)}
                className={`py-2.5 px-3 rounded-xl text-xs sm:text-sm font-extrabold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                  active
                    ? "bg-white text-slate-900 shadow-md"
                    : "bg-slate-800/70 text-slate-300 hover:bg-slate-800 hover:text-white"
                }`}
              >
                <span>{item.emoji}</span>
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>
      </header>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`rounded-2xl px-4 py-3 text-xs sm:text-sm font-bold flex items-center justify-between gap-3 border ${
            feedback.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-900"
              : "bg-rose-50 border-rose-200 text-rose-900"
          }`}
        >
          <span>
            {feedback.type === "success" ? "✅ " : "⚠️ "}
            {feedback.message}
          </span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-xs font-black opacity-70 hover:opacity-100 cursor-pointer"
          >
            ✖
          </button>
        </div>
      )}

      {/* ====================================================================
          ÉTAPE 1 : CHOIX & PERSONNALISATION DU MODÈLE MAÎTRE
         ==================================================================== */}
      {step === 1 && (
        <section className="space-y-5">
          {/* Active customized document banner (returned from Editor / Simplify Sign) */}
          {externalTemplatePayload && (
            <div className="rounded-2xl bg-indigo-50 border border-indigo-200 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs sm:text-sm font-bold text-indigo-950">
                ✅ Modèle personnalisé actif : <span className="underline">{masterTemplate.title}</span> (signatures et modifications conservées).
              </div>
              <button
                type="button"
                onClick={() => setExternalTemplatePayload(null)}
                className="px-3 py-1.5 rounded-xl bg-white border border-indigo-200 text-indigo-800 text-xs font-extrabold cursor-pointer"
              >
                🔄 Changer de modèle
              </button>
            </div>
          )}

          {/* Source Selector & Common Fields */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4 shadow-2xs">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white">
                  Choisissez la source de votre document
                </h2>
                <p className="text-xs text-slate-500">
                  Modèle Simplify, votre propre PDF, document existant (avec Simplify Sign) ou création libre.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {[
                  { id: "templates" as SourceMode, label: "🏆 Modèles Simplify" },
                  { id: "pdf_import" as SourceMode, label: "📕 Importer mon PDF" },
                  { id: "existing_doc" as SourceMode, label: `📂 Mes documents (${documents.length})` },
                  { id: "scratch" as SourceMode, label: "✏️ Créer de zéro" },
                ].map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    data-mailmerge-source={m.id}
                    onClick={() => {
                      setSourceMode(m.id);
                      setExternalTemplatePayload(null);
                    }}
                    className={`px-3.5 py-2 rounded-xl text-xs font-extrabold transition-all cursor-pointer border ${
                      sourceMode === m.id && !externalTemplatePayload
                        ? "bg-blue-600 text-white border-blue-600 shadow-sm"
                        : "bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-100"
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Common Fields Form */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
              <div>
                <label className="block text-[11px] font-extrabold text-slate-600 dark:text-slate-300 mb-1">
                  🎓 Formation / Intitulé / Objet
                </label>
                <input
                  type="text"
                  value={sharedFields.formation}
                  onChange={(e) => setSharedFields({ ...sharedFields, formation: e.target.value })}
                  className="w-full px-3 py-2 text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-extrabold text-slate-600 dark:text-slate-300 mb-1">
                  🏢 Organisation / Centre
                </label>
                <input
                  type="text"
                  value={sharedFields.organisation}
                  onChange={(e) => setSharedFields({ ...sharedFields, organisation: e.target.value })}
                  className="w-full px-3 py-2 text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-extrabold text-slate-600 dark:text-slate-300 mb-1">
                  📅 Date & Lieu
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  <input
                    type="text"
                    value={sharedFields.date}
                    onChange={(e) => setSharedFields({ ...sharedFields, date: e.target.value })}
                    placeholder="Date"
                    className="w-full px-2.5 py-2 text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                  <input
                    type="text"
                    value={sharedFields.lieu}
                    onChange={(e) => setSharedFields({ ...sharedFields, lieu: e.target.value })}
                    placeholder="Ville"
                    className="w-full px-2.5 py-2 text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-extrabold text-slate-600 dark:text-slate-300 mb-1">
                  ✍️ Signataire & Titre
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  <input
                    type="text"
                    value={sharedFields.signataire}
                    onChange={(e) => setSharedFields({ ...sharedFields, signataire: e.target.value })}
                    placeholder="Nom"
                    className="w-full px-2.5 py-2 text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                  <input
                    type="text"
                    value={sharedFields.titreSignataire}
                    onChange={(e) => setSharedFields({ ...sharedFields, titreSignataire: e.target.value })}
                    placeholder="Directeur"
                    className="w-full px-2.5 py-2 text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
              </div>
            </div>

            {/* Customizable Gender Designation Formulas ("la nommée" / "le nommé" or custom) */}
            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-slate-800 dark:text-slate-100">
                  🏷️ Formule d'appel personnalisable (selon le sexe)
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {DESIGNATION_PRESETS.map((preset) => {
                    const isActive =
                      sharedFields.formuleFemme === preset.femme &&
                      sharedFields.formuleHomme === preset.homme;
                    return (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() =>
                          setSharedFields((prev) => ({
                            ...prev,
                            formuleFemme: preset.femme,
                            formuleHomme: preset.homme,
                          }))
                        }
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer transition-all ${
                          isActive
                            ? "bg-slate-900 text-white border-slate-900"
                            : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-pink-700 mb-1">
                    👩 Formule Féminin (ex : la nommée, Madame, la lauréate...)
                  </label>
                  <input
                    type="text"
                    data-testid="formula-femme-input"
                    value={sharedFields.formuleFemme}
                    onChange={(e) => setSharedFields({ ...sharedFields, formuleFemme: e.target.value })}
                    placeholder="Laisser vide pour aucun préfixe"
                    className="w-full px-3 py-2 text-xs font-semibold rounded-xl border border-pink-200 bg-pink-50/40 text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-blue-700 mb-1">
                    👨 Formule Masculin (ex : le nommé, Monsieur, le lauréat...)
                  </label>
                  <input
                    type="text"
                    data-testid="formula-homme-input"
                    value={sharedFields.formuleHomme}
                    onChange={(e) => setSharedFields({ ...sharedFields, formuleHomme: e.target.value })}
                    placeholder="Laisser vide pour aucun préfixe"
                    className="w-full px-3 py-2 text-xs font-semibold rounded-xl border border-blue-200 bg-blue-50/40 text-slate-900"
                  />
                </div>
              </div>

              {/* Candidate Name Font Selector */}
              <div className="pt-2.5 mt-1 border-t border-slate-100 dark:border-slate-800 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label
                    htmlFor="mailmerge-recipient-font-select"
                    className="text-xs font-extrabold text-slate-800 dark:text-slate-100"
                  >
                    🔤 Police du Nom & Prénom sur le certificat
                  </label>
                  <div className="px-3 py-1 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white flex items-baseline gap-1.5">
                    {sharedFields.formuleFemme.trim() && (
                      <span
                        style={{
                          fontFamily: "'Inter', 'Segoe UI', Arial, sans-serif",
                          fontWeight: 400,
                          fontSize: "12px",
                          color: "#475569",
                        }}
                      >
                        {sharedFields.formuleFemme.trim()}
                      </span>
                    )}
                    <span
                      style={{
                        fontFamily: sharedFields.recipientNameFont || "'Playfair Display', Georgia, serif",
                        fontWeight: 800,
                        fontSize: "18px",
                      }}
                    >
                      Aïcha KONÉ
                    </span>
                  </div>
                </div>
                <select
                  id="mailmerge-recipient-font-select"
                  data-testid="recipient-name-font-select"
                  value={sharedFields.recipientNameFont || "'Playfair Display', Georgia, serif"}
                  onChange={(e) =>
                    setSharedFields({ ...sharedFields, recipientNameFont: e.target.value })
                  }
                  className="w-full px-3 py-2 text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white cursor-pointer"
                >
                  {RECIPIENT_NAME_FONT_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label} — {opt.sample}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Official Branding: Logo, Simplify Sign Signature/Cachet & Authenticity QR Code */}
            <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setShowBrandingPanel((v) => !v)}
                className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-xs font-extrabold text-slate-800 cursor-pointer"
              >
                <span>
                  🛡️ Habillage officiel : Logo, Signature / Cachet (Simplify Sign) & QR Code d'authenticité
                  {(branding.logoDataUrl || branding.signatureDataUrl || branding.stampDataUrl || branding.enableQrCode) && (
                    <span className="ml-2 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px]">
                      Actif
                    </span>
                  )}
                </span>
                <span>{showBrandingPanel ? "▲" : "▼"}</span>
              </button>

              {showBrandingPanel && (
                <div className="mt-3 p-4 rounded-2xl bg-slate-50/80 border border-slate-200 space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    {/* Logo */}
                    <div className="p-3 rounded-xl bg-white border border-slate-200 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-extrabold text-slate-800">🏢 Logo</span>
                        {branding.logoDataUrl && (
                          <button
                            type="button"
                            onClick={() => setBranding((b) => ({ ...b, logoDataUrl: undefined }))}
                            className="text-[11px] font-bold text-rose-600 cursor-pointer"
                          >
                            ✖ Retirer
                          </button>
                        )}
                      </div>
                      {branding.logoDataUrl && (
                        <img
                          src={branding.logoDataUrl}
                          alt="Logo"
                          className="h-12 object-contain mx-auto bg-slate-50 rounded p-1"
                        />
                      )}
                      <label className="block w-full text-center py-1.5 px-2.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-[11px] font-bold cursor-pointer">
                        📤 Importer un logo
                        <input
                          type="file"
                          accept="image/*"
                          onChange={(e) => handleUploadBrandingImage("logoDataUrl", e)}
                          className="hidden"
                        />
                      </label>
                    </div>

                    {/* Signature from Simplify Sign or Upload */}
                    <div className="p-3 rounded-xl bg-white border border-slate-200 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-extrabold text-slate-800">✍️ Signature</span>
                        {branding.signatureDataUrl && (
                          <button
                            type="button"
                            onClick={() => setBranding((b) => ({ ...b, signatureDataUrl: undefined }))}
                            className="text-[11px] font-bold text-rose-600 cursor-pointer"
                          >
                            ✖ Retirer
                          </button>
                        )}
                      </div>
                      {branding.signatureDataUrl && (
                        <img
                          src={branding.signatureDataUrl}
                          alt="Signature"
                          className="h-12 object-contain mx-auto bg-slate-50 rounded p-1"
                        />
                      )}
                      {savedSignItems.length > 0 && (
                        <div className="flex gap-1.5 overflow-x-auto pb-1">
                          {savedSignItems.slice(0, 6).map((sig) => (
                            <button
                              key={`sig-${sig.id}`}
                              type="button"
                              onClick={() => setBranding((b) => ({ ...b, signatureDataUrl: sig.image }))}
                              title={`Utiliser ${sig.name || "Signature"}`}
                              className={`p-1 rounded-lg border shrink-0 cursor-pointer bg-white ${
                                branding.signatureDataUrl === sig.image
                                  ? "border-blue-600 ring-2 ring-blue-200"
                                  : "border-slate-200"
                              }`}
                            >
                              <img src={sig.image} alt={sig.name} className="h-8 w-14 object-contain" />
                            </button>
                          ))}
                        </div>
                      )}
                      <div className="flex gap-1.5">
                        <label className="flex-1 text-center py-1.5 px-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-[11px] font-bold cursor-pointer">
                          📤 Image
                          <input
                            type="file"
                            accept="image/*"
                            onChange={(e) => handleUploadBrandingImage("signatureDataUrl", e)}
                            className="hidden"
                          />
                        </label>
                        {onOpenSimplifySign && (
                          <button
                            type="button"
                            onClick={onOpenSimplifySign}
                            className="flex-1 py-1.5 px-2 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-800 text-[11px] font-extrabold cursor-pointer"
                          >
                            ✍️ Simplify Sign
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Stamp / Cachet */}
                    <div className="p-3 rounded-xl bg-white border border-slate-200 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-extrabold text-slate-800">🔖 Cachet / Tampon</span>
                        {branding.stampDataUrl && (
                          <button
                            type="button"
                            onClick={() => setBranding((b) => ({ ...b, stampDataUrl: undefined }))}
                            className="text-[11px] font-bold text-rose-600 cursor-pointer"
                          >
                            ✖ Retirer
                          </button>
                        )}
                      </div>
                      {branding.stampDataUrl && (
                        <img
                          src={branding.stampDataUrl}
                          alt="Cachet"
                          className="h-12 object-contain mx-auto bg-slate-50 rounded p-1"
                        />
                      )}
                      {savedSignItems.length > 0 && (
                        <div className="flex gap-1.5 overflow-x-auto pb-1">
                          {savedSignItems.slice(0, 6).map((sig) => (
                            <button
                              key={`stamp-${sig.id}`}
                              type="button"
                              onClick={() => setBranding((b) => ({ ...b, stampDataUrl: sig.image }))}
                              title={`Utiliser ${sig.name || "Cachet"}`}
                              className={`p-1 rounded-lg border shrink-0 cursor-pointer bg-white ${
                                branding.stampDataUrl === sig.image
                                  ? "border-blue-600 ring-2 ring-blue-200"
                                  : "border-slate-200"
                              }`}
                            >
                              <img src={sig.image} alt={sig.name} className="h-8 w-10 object-contain" />
                            </button>
                          ))}
                        </div>
                      )}
                      <label className="block w-full text-center py-1.5 px-2.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-[11px] font-bold cursor-pointer">
                        📤 Importer un cachet
                        <input
                          type="file"
                          accept="image/*"
                          onChange={(e) => handleUploadBrandingImage("stampDataUrl", e)}
                          className="hidden"
                        />
                      </label>
                    </div>
                  </div>

                  {/* Unique Authenticity QR Code Toggle */}
                  <div className="p-3 rounded-xl bg-white border border-slate-200 flex flex-wrap items-center justify-between gap-3">
                    <label className="flex items-center gap-2.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(branding.enableQrCode)}
                        onChange={(e) =>
                          setBranding((b) => ({ ...b, enableQrCode: e.target.checked }))
                        }
                        className="w-4 h-4 accent-blue-600 rounded"
                      />
                      <div>
                        <div className="text-xs font-extrabold text-slate-900">
                          📱 QR Code d'authenticité unique par candidat
                        </div>
                        <div className="text-[11px] text-slate-500">
                          Encode automatiquement le n° de série, nom complet, formation et organisation sur chaque certificat.
                        </div>
                      </div>
                    </label>
                    {branding.enableQrCode && (
                      <select
                        value={branding.qrPosition || "bottom-right"}
                        onChange={(e) =>
                          setBranding((b) => ({
                            ...b,
                            qrPosition: e.target.value as "bottom-right" | "bottom-left" | "top-right",
                          }))
                        }
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-bold bg-slate-50 text-slate-800"
                      >
                        <option value="bottom-right">↘️ Bas droite</option>
                        <option value="bottom-left">↙️ Bas gauche</option>
                        <option value="top-right">↗️ Haut droite</option>
                      </select>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* MODE A: Catalog Templates Picker */}
          {sourceMode === "templates" && !externalTemplatePayload && (
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4 shadow-2xs">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setTemplateFilter("certs")}
                    className={`px-3 py-1.5 rounded-xl text-xs font-extrabold cursor-pointer ${
                      templateFilter === "certs"
                        ? "bg-slate-900 text-white"
                        : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                    }`}
                  >
                    🏆 Certificats & Diplômes ({certificateTemplates.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setTemplateFilter("all")}
                    className={`px-3 py-1.5 rounded-xl text-xs font-extrabold cursor-pointer ${
                      templateFilter === "all"
                        ? "bg-slate-900 text-white"
                        : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                    }`}
                  >
                    📚 Tous les modèles ({PROFESSIONAL_TEMPLATES_CATALOG.length})
                  </button>
                </div>

                <input
                  type="text"
                  value={templateSearch}
                  onChange={(e) => setTemplateSearch(e.target.value)}
                  placeholder="🔍 Rechercher un domaine (Marketing, Informatique, Diplôme...)"
                  className="sm:w-72 px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
              </div>

              {/* Palette & Certificate Title quick customize */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    Titre principal
                  </label>
                  <input
                    type="text"
                    value={customTitleOverride}
                    onChange={(e) => setCustomTitleOverride(e.target.value)}
                    className="w-full px-3 py-1.5 text-xs font-bold rounded-lg border border-slate-200 bg-white text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    Sous-titre
                  </label>
                  <input
                    type="text"
                    value={customSubtitleOverride}
                    onChange={(e) => setCustomSubtitleOverride(e.target.value)}
                    className="w-full px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 bg-white text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    🎨 Palette de couleurs
                  </label>
                  <div className="flex flex-wrap gap-1.5 pt-0.5">
                    {TEMPLATE_PALETTES.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        title={p.name}
                        onClick={() => setSelectedPaletteId(p.id)}
                        style={{ backgroundColor: p.primary }}
                        className={`w-6 h-6 rounded-full cursor-pointer transition-transform ${
                          selectedPaletteId === p.id ? "ring-2 ring-offset-2 ring-slate-900 scale-110" : "opacity-80 hover:opacity-100"
                        }`}
                      />
                    ))}
                  </div>
                </div>
              </div>

              {/* 2-col Mobile / 3-4-col Desktop Pinterest Picker */}
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 max-h-[460px] overflow-y-auto pr-1">
                {filteredTemplates.map((tpl) => {
                  const isSelected = tpl.id === selectedTemplateId;
                  const pal = TEMPLATE_PALETTES.find((p) => p.id === tpl.defaultPaletteId) || TEMPLATE_PALETTES[0];
                  const fmt = TEMPLATE_FORMATS.find((f) => f.id === tpl.defaultFormatId) || TEMPLATE_FORMATS[1];
                  const isLand = fmt.widthPx > fmt.heightPx;
                  const scale = Math.min(200 / fmt.widthPx, 145 / fmt.heightPx);
                  const html =
                    renderProfessionalTemplatePages(tpl, createDefaultCustomData(tpl.seedData), {
                      lang: "fr",
                      palette: pal,
                      format: fmt,
                    })[0] || "";

                  return (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => handleSelectCatalogTemplate(tpl)}
                      className={`text-left rounded-2xl p-2 border-2 transition-all cursor-pointer flex flex-col ${
                        isSelected
                          ? "border-blue-600 bg-blue-50/50 shadow-md"
                          : "border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-blue-300"
                      }`}
                    >
                      <div
                        className={`w-full ${isLand ? "aspect-[1.41/1]" : "aspect-[0.78/1]"} rounded-xl bg-slate-100 flex items-center justify-center overflow-hidden p-1`}
                      >
                        <div
                          style={{
                            width: `${Math.round(fmt.widthPx * scale)}px`,
                            height: `${Math.round(fmt.heightPx * scale)}px`,
                          }}
                          className="relative bg-white shadow-xs rounded overflow-hidden pointer-events-none shrink-0"
                        >
                          <div
                            style={{
                              width: `${fmt.widthPx}px`,
                              height: `${fmt.heightPx}px`,
                              transform: `scale(${scale})`,
                              transformOrigin: "top left",
                            }}
                            className="absolute top-0 left-0 bg-white"
                            dangerouslySetInnerHTML={{ __html: sanitizeRichHtml(html) }}
                          />
                        </div>
                      </div>
                      <div className="pt-2 px-0.5 flex items-center justify-between gap-1">
                        <span className="text-[11px] sm:text-xs font-extrabold text-slate-800 dark:text-slate-100 truncate">
                          {tpl.name}
                        </span>
                        {isSelected && <span className="text-xs shrink-0">✅</span>}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* MODE B: Import External User PDF Template */}
          {sourceMode === "pdf_import" && !externalTemplatePayload && (
            <MailMergePdfDesigner
              pdfBgDataUrl={pdfBgDataUrl}
              pdfFileName={pdfFileName}
              pdfWidthPx={pdfWidthPx}
              pdfHeightPx={pdfHeightPx}
              fields={pdfFields}
              customColumns={customColumns}
              sampleRecipient={activePreviewRecipient}
              sharedFields={sharedFields}
              onPdfLoaded={(loaded) => {
                setPdfBgDataUrl(loaded.bgDataUrl);
                setPdfFileName(loaded.fileName);
                setPdfWidthPx(loaded.widthPx);
                setPdfHeightPx(loaded.heightPx);
              }}
              onChangeFields={setPdfFields}
              onNotify={showNotice}
            />
          )}

          {/* MODE C: Existing Simplify Documents */}
          {sourceMode === "existing_doc" && !externalTemplatePayload && (
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4">
              <div className="text-xs text-slate-600 dark:text-slate-300 bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900 rounded-xl p-3">
                💡 Astuce : Vos signatures et tampons apposés avec <strong>Simplify Sign</strong> dans vos documents sont automatiquement conservés sur chaque certificat généré.
              </div>
              {documents.length === 0 ? (
                <div className="text-center py-10 text-xs text-slate-500">
                  Aucun document trouvé dans votre bibliothèque. Choisissez un modèle, importez un PDF ou créez de zéro.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {documents.map((d) => {
                    const active = d.id === selectedDocId;
                    const sigCount = (d.signatures || []).length;
                    return (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() => setSelectedDocId(d.id)}
                        className={`p-3.5 rounded-2xl border-2 text-left transition-all cursor-pointer ${
                          active
                            ? "border-blue-600 bg-blue-50/50"
                            : "border-slate-200 dark:border-slate-800 hover:border-blue-300"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-extrabold text-slate-900 dark:text-white truncate">
                            📄 {d.title || "Sans titre"}
                          </span>
                          {active && <span>✅</span>}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-1 flex items-center justify-between">
                          <span>Modifié le {new Date(d.updatedAt || Date.now()).toLocaleDateString("fr-FR")}</span>
                          {sigCount > 0 && (
                            <span className="text-indigo-700 font-bold">✍️ {sigCount} sign.</span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* MODE D: Build from Scratch */}
          {sourceMode === "scratch" && !externalTemplatePayload && (
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-2">
                  {SCRATCH_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        setScratchPresetId(preset.id);
                        setScratchHtml(preset.html);
                        setScratchIsLandscape(preset.isLandscape);
                      }}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer border ${
                        scratchPresetId === preset.id
                          ? "bg-slate-900 text-white border-slate-900"
                          : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                      }`}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setScratchIsLandscape((v) => !v)}
                  className="px-3 py-1.5 rounded-xl text-xs font-bold bg-slate-100 text-slate-800 cursor-pointer"
                >
                  📐 Format : {scratchIsLandscape ? "A4 Paysage" : "A4 Portrait"}
                </button>
              </div>

              <div className="space-y-1.5">
                <div className="text-[11px] font-extrabold text-slate-500 uppercase tracking-wider">
                  Cliquez sur une variable pour l'insérer dans votre document :
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {CORE_MAIL_MERGE_CHIPS.map((chip) => (
                    <button
                      key={chip.token}
                      type="button"
                      onClick={() => insertTokenIntoScratch(chip.token)}
                      className="px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 text-[11px] font-bold cursor-pointer"
                      title={`Exemple : ${chip.example}`}
                    >
                      + {chip.label} <span className="font-mono opacity-75">{chip.token}</span>
                    </button>
                  ))}
                  {customColumns.map((col) => (
                    <button
                      key={col}
                      type="button"
                      onClick={() => insertTokenIntoScratch(`{{${col}}}`)}
                      className="px-2.5 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 text-[11px] font-bold cursor-pointer"
                    >
                      + {col} <span className="font-mono opacity-75">{`{{${col}}}`}</span>
                    </button>
                  ))}
                </div>
              </div>

              <textarea
                ref={scratchTextareaRef}
                rows={10}
                value={scratchHtml}
                onChange={(e) => setScratchHtml(e.target.value)}
                className="w-full p-3 text-xs font-mono rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 leading-relaxed"
              />
            </div>
          )}

          {/* Step 1 Footer Actions */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={handleCustomizeMasterInEditor}
              className="px-4 py-2.5 rounded-2xl bg-indigo-50 hover:bg-indigo-100 text-indigo-900 border border-indigo-200 text-xs sm:text-sm font-extrabold cursor-pointer transition-all"
            >
              ✍️ Personnaliser & Signer dans l'éditeur (Simplify Sign)
            </button>
            <button
              type="button"
              onClick={() => setStep(2)}
              className="px-6 py-3 rounded-2xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-extrabold shadow-md cursor-pointer transition-all"
            >
              Continuer vers la liste des candidats →
            </button>
          </div>
        </section>
      )}

      {/* ====================================================================
          ÉTAPE 2 : LISTE DES CANDIDATS / PROMOTIONS (AVEC SEXE & CONTACT)
         ==================================================================== */}
      {step === 2 && (
        <section className="space-y-4">
          {/* Saved Promotions / Cohorts Bar */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-2xs space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white">
                🗂️ Promotions enregistrées ({savedCohorts.length})
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={cohortNameInput}
                  onChange={(e) => setCohortNameInput(e.target.value)}
                  placeholder="Nom (ex: Promo Marketing 2026)"
                  className="px-3 py-1.5 text-xs rounded-xl border border-slate-200 bg-slate-50 text-slate-900 w-52"
                />
                <button
                  type="button"
                  onClick={handleSaveCurrentCohort}
                  className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-extrabold cursor-pointer"
                >
                  💾 Sauvegarder la liste
                </button>
              </div>
            </div>
            {savedCohorts.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {savedCohorts.map((c) => (
                  <div
                    key={c.id}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200 text-xs"
                  >
                    <button
                      type="button"
                      onClick={() => handleLoadCohort(c)}
                      className="font-extrabold text-slate-800 hover:text-blue-700 cursor-pointer"
                      title={`Charger ${c.recipients.length} candidat(s)`}
                    >
                      📂 {c.name} ({c.recipients.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteCohort(c.id)}
                      className="text-rose-500 hover:text-rose-700 font-bold cursor-pointer ml-1"
                      title="Supprimer"
                    >
                      ✖
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Quick Add Form */}
          <form
            onSubmit={handleAddRecipient}
            className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 shadow-2xs space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
                ➕ Ajouter un candidat / bénéficiaire
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx,.xls,.csv,.txt"
                  onChange={handleImportSpreadsheetFile}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-extrabold cursor-pointer"
                >
                  📥 Importer Excel / CSV
                </button>
                <button
                  type="button"
                  disabled={recipients.length === 0}
                  onClick={() => { void exportRecipientsToExcel(recipients, customColumns); }}
                  className="px-3 py-1.5 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-40 text-white text-xs font-extrabold cursor-pointer"
                  title="Exporter la liste en Excel (.xlsx) avec chaque donnée dans sa propre colonne (Nom & Prénom, Sexe, Moyenne, Mention...)"
                >
                  📊 Exporter Excel (.xlsx)
                </button>
                <button
                  type="button"
                  onClick={downloadSampleRecipientsCsv}
                  className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
                >
                  📄 Exemple CSV
                </button>
                <button
                  type="button"
                  onClick={() => setShowPasteModal(true)}
                  className="px-3 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 text-xs font-extrabold cursor-pointer"
                >
                  📋 Coller une liste
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5 items-end">
              <div className="lg:col-span-2">
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Prénom</label>
                <input
                  type="text"
                  value={newFirstName}
                  onChange={(e) => setNewFirstName(e.target.value)}
                  placeholder="Ex: Rachida"
                  className="w-full px-3 py-2 text-xs font-semibold rounded-xl border border-slate-300 bg-slate-50 text-slate-900"
                />
              </div>
              <div className="lg:col-span-2">
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Nom</label>
                <input
                  type="text"
                  value={newLastName}
                  onChange={(e) => setNewLastName(e.target.value)}
                  placeholder="Ex: Salifou"
                  className="w-full px-3 py-2 text-xs font-semibold rounded-xl border border-slate-300 bg-slate-50 text-slate-900"
                />
              </div>
              <div className="lg:col-span-3">
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Sexe (détection auto)</label>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setNewGender("F");
                      setGenderManuallyPinned(true);
                    }}
                    className={`py-2 px-2 rounded-xl text-xs font-extrabold border cursor-pointer transition-all truncate ${
                      newGender === "F"
                        ? "bg-pink-600 text-white border-pink-600 shadow-xs"
                        : "bg-slate-50 text-slate-700 border-slate-200"
                    }`}
                  >
                    👩 {activeFormulaLabel("F")}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setNewGender("M");
                      setGenderManuallyPinned(true);
                    }}
                    className={`py-2 px-2 rounded-xl text-xs font-extrabold border cursor-pointer transition-all truncate ${
                      newGender === "M"
                        ? "bg-blue-600 text-white border-blue-600 shadow-xs"
                        : "bg-slate-50 text-slate-700 border-slate-200"
                    }`}
                  >
                    👨 {activeFormulaLabel("M")}
                  </button>
                </div>
              </div>
              <div className="lg:col-span-2">
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Mention / Info</label>
                <input
                  type="text"
                  value={newMention}
                  onChange={(e) => setNewMention(e.target.value)}
                  placeholder="Très Bien"
                  className="w-full px-3 py-2 text-xs font-semibold rounded-xl border border-slate-300 bg-slate-50 text-slate-900"
                />
              </div>
              <div className="lg:col-span-2">
                <label className="block text-[11px] font-bold text-slate-600 mb-1">WhatsApp / Email</label>
                <div className="grid grid-cols-2 gap-1">
                  <input
                    type="tel"
                    value={newPhone}
                    onChange={(e) => setNewPhone(e.target.value)}
                    placeholder="Tél."
                    className="w-full px-2 py-2 text-xs rounded-xl border border-slate-300 bg-slate-50 text-slate-900"
                  />
                  <input
                    type="email"
                    value={newEmail}
                    onChange={(e) => setNewEmail(e.target.value)}
                    placeholder="Email"
                    className="w-full px-2 py-2 text-xs rounded-xl border border-slate-300 bg-slate-50 text-slate-900"
                  />
                </div>
              </div>
              <div className="lg:col-span-1">
                <button
                  type="submit"
                  className="w-full py-2 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-extrabold cursor-pointer"
                >
                  ➕ Ajouter
                </button>
              </div>
            </div>

            {/* Optional custom variable column creator */}
            <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-bold text-slate-500">Colonne personnalisée :</span>
              <input
                type="text"
                value={newColumnName}
                onChange={(e) => setNewColumnName(e.target.value)}
                placeholder="Ex: matricule, note, filiere..."
                className="px-2.5 py-1 text-xs rounded-lg border border-slate-200 bg-slate-50 w-44"
              />
              <button
                type="button"
                onClick={handleAddCustomColumn}
                className="px-2.5 py-1 rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-800 text-xs font-bold cursor-pointer"
              >
                + Ajouter colonne
              </button>
              {customColumns.map((col) => (
                <span
                  key={col}
                  className="px-2 py-0.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-[11px] font-mono font-bold"
                >
                  {`{{${col}}}`}
                </span>
              ))}
            </div>
          </form>

          {/* Recipients List */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 shadow-2xs space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
                📋 Liste enregistrée ({recipients.length})
              </h3>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={recipientSearch}
                  onChange={(e) => setRecipientSearch(e.target.value)}
                  placeholder="🔍 Filtrer un candidat..."
                  className="px-3 py-1.5 text-xs rounded-xl border border-slate-200 bg-slate-50 w-44 sm:w-56"
                />
                {recipients.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setRecipients([]);
                      setPreviewIdx(0);
                    }}
                    className="px-2.5 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold cursor-pointer"
                  >
                    🗑️ Tout vider
                  </button>
                )}
              </div>
            </div>

            {filteredRecipients.length === 0 ? (
              <div className="py-10 text-center space-y-2 border-2 border-dashed border-slate-200 rounded-2xl">
                <div className="text-3xl">👥</div>
                <div className="text-sm font-extrabold text-slate-700">Aucun candidat dans la liste</div>
                <p className="text-xs text-slate-500">
                  Ajoutez des candidats ci-dessus, importez un fichier Excel/CSV, chargez une promotion ou collez votre liste.
                </p>
              </div>
            ) : (
              <div className="space-y-2 max-h-[440px] overflow-y-auto pr-1">
                {filteredRecipients.map((rcp, idx) => {
                  const isFemale = rcp.gender === "F";
                  const accordPreview = resolveRecipientVariables(rcp, sharedFields, idx).identite_complete;
                  return (
                    <div
                      key={rcp.id}
                      className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700 flex flex-col gap-2"
                    >
                      <div className="flex flex-col lg:flex-row lg:items-center gap-2.5">
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="w-7 h-7 rounded-lg bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-black flex items-center justify-center tabular-nums">
                            {idx + 1}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              handleUpdateRecipient(rcp.id, { gender: isFemale ? "M" : "F" })
                            }
                            className={`px-2.5 py-1.5 rounded-lg text-xs font-extrabold cursor-pointer transition-colors ${
                              isFemale
                                ? "bg-pink-100 text-pink-800 hover:bg-pink-200"
                                : "bg-blue-100 text-blue-800 hover:bg-blue-200"
                            }`}
                            title="Cliquer pour basculer Homme / Femme"
                          >
                            {isFemale ? `👩 ${activeFormulaLabel("F")}` : `👨 ${activeFormulaLabel("M")}`}
                          </button>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-5 gap-2 flex-1">
                          <input
                            type="text"
                            value={rcp.firstName}
                            onChange={(e) => handleUpdateRecipient(rcp.id, { firstName: e.target.value })}
                            placeholder="Prénom"
                            className="px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 bg-white text-slate-900"
                          />
                          <input
                            type="text"
                            value={rcp.lastName}
                            onChange={(e) => handleUpdateRecipient(rcp.id, { lastName: e.target.value })}
                            placeholder="Nom"
                            className="px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 bg-white text-slate-900"
                          />
                          <input
                            type="text"
                            value={rcp.mention}
                            onChange={(e) => handleUpdateRecipient(rcp.id, { mention: e.target.value })}
                            placeholder="Mention"
                            className="px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 bg-white text-slate-900"
                          />
                          <input
                            type="tel"
                            value={rcp.phone || ""}
                            onChange={(e) => handleUpdateRecipient(rcp.id, { phone: e.target.value })}
                            placeholder="📱 WhatsApp"
                            className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 bg-white text-slate-900"
                          />
                          <input
                            type="email"
                            value={rcp.email || ""}
                            onChange={(e) => handleUpdateRecipient(rcp.id, { email: e.target.value })}
                            placeholder="✉️ Email"
                            className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 bg-white text-slate-900"
                          />
                        </div>

                        <div className="flex items-center justify-between lg:justify-end gap-2 shrink-0">
                          <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-900 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 truncate max-w-[200px]">
                            → {accordPreview}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleRemoveRecipient(rcp.id)}
                            className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-100 text-xs font-bold cursor-pointer"
                            title="Supprimer"
                          >
                            🗑️
                          </button>
                        </div>
                      </div>

                      {customColumns.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pl-9">
                          {customColumns.map((col) => (
                            <input
                              key={col}
                              type="text"
                              value={rcp.extraFields?.[col] || ""}
                              onChange={(e) => handleUpdateRecipientExtra(rcp.id, col, e.target.value)}
                              placeholder={col}
                              className="px-2 py-1 text-xs rounded-lg border border-amber-200 bg-amber-50/50 w-28"
                            />
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setStep(1)}
              className="px-5 py-2.5 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs sm:text-sm font-extrabold cursor-pointer"
            >
              ← Retour au modèle
            </button>
            <button
              type="button"
              disabled={recipients.length === 0}
              onClick={() => {
                setPreviewIdx(0);
                setStep(3);
              }}
              className="px-6 py-3 rounded-2xl bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white text-xs sm:text-sm font-extrabold shadow-md cursor-pointer"
            >
              Aperçu & Génération automatique ({recipients.length}) →
            </button>
          </div>
        </section>
      )}

      {/* ====================================================================
          ÉTAPE 3 : APERÇU EN DIRECT, PARTAGE INDIVIDUEL & GÉNÉRATION EN MASSE
         ==================================================================== */}
      {step === 3 && (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* LEFT: Live Rendered Preview */}
          <div className="lg:col-span-8 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 shadow-2xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
              <div>
                <h2 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
                  👀 Aperçu individuel en direct
                </h2>
                {activePreviewRecipient && (
                  <p className="text-xs font-semibold text-blue-700 dark:text-blue-400 mt-0.5">
                    {activePreviewRecipient.gender === "F" ? "👩 " : "👨 "}
                    {resolveRecipientVariables(activePreviewRecipient, sharedFields, safePreviewIdx).identite_complete}
                  </p>
                )}
              </div>

              {recipients.length > 0 && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={safePreviewIdx <= 0}
                    onClick={() => setPreviewIdx((p) => Math.max(0, p - 1))}
                    className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 disabled:opacity-40 text-xs font-extrabold cursor-pointer"
                  >
                    ◀
                  </button>
                  <select
                    value={safePreviewIdx}
                    onChange={(e) => setPreviewIdx(Number(e.target.value))}
                    className="px-2.5 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold max-w-[190px]"
                  >
                    {recipients.map((r, i) => (
                      <option key={r.id} value={i}>
                        {i + 1}/{recipients.length} — {r.gender === "F" ? "Mme" : "M."} {r.firstName} {r.lastName}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={safePreviewIdx >= recipients.length - 1}
                    onClick={() => setPreviewIdx((p) => Math.min(recipients.length - 1, p + 1))}
                    className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 disabled:opacity-40 text-xs font-extrabold cursor-pointer"
                  >
                    ▶
                  </button>
                </div>
              )}
            </div>

            {/* Responsive scaled canvas */}
            <div className="w-full bg-slate-100 dark:bg-slate-950 rounded-2xl p-3 sm:p-5 flex items-center justify-center overflow-hidden">
              {(() => {
                const maxW = 640;
                const maxH = 520;
                const scale = Math.min(maxW / masterTemplate.widthPx, maxH / masterTemplate.heightPx, 0.58);
                return (
                  <div
                    data-mailmerge-preview="true"
                    style={{
                      width: `${Math.round(masterTemplate.widthPx * scale)}px`,
                      height: `${Math.round(masterTemplate.heightPx * scale)}px`,
                      maxWidth: "100%",
                    }}
                    className="relative bg-white shadow-xl rounded-lg overflow-hidden border border-slate-300 shrink-0"
                  >
                    <div
                      style={{
                        width: `${masterTemplate.widthPx}px`,
                        height: `${masterTemplate.heightPx}px`,
                        transform: `scale(${scale})`,
                        transformOrigin: "top left",
                      }}
                      className="absolute top-0 left-0 bg-white overflow-hidden"
                      dangerouslySetInnerHTML={{ __html: sanitizeRichHtml(previewRenderedHtml) }}
                    />
                  </div>
                );
              })()}
            </div>

            {/* Individual Candidate Quick Delivery Bar */}
            {activePreviewRecipient && (
              <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-bold text-slate-700">
                  📤 Remise individuelle ({activePreviewRecipient.firstName} {activePreviewRecipient.lastName})
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={isGenerating}
                    onClick={handleDownloadSingleCandidatePdf}
                    className="px-3 py-1.5 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 text-slate-800 text-xs font-extrabold cursor-pointer"
                  >
                    ⬇️ PDF de ce candidat
                  </button>
                  <button
                    type="button"
                    disabled={isGenerating}
                    onClick={() => handleShareSingleCandidateViaChannel("whatsapp")}
                    className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white text-xs font-extrabold cursor-pointer inline-flex items-center gap-1"
                  >
                    💬 WhatsApp (avec lien PDF)
                  </button>
                  <button
                    type="button"
                    disabled={isGenerating}
                    onClick={() => handleShareSingleCandidateViaChannel("email")}
                    className="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white text-xs font-extrabold cursor-pointer inline-flex items-center gap-1"
                  >
                    ✉️ Email (avec lien PDF)
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* RIGHT: Batch Export & Actions */}
          <div className="lg:col-span-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 shadow-2xs space-y-4">
            <div>
              <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                🚀 Générer les {recipients.length} documents
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                Chaque document est rempli automatiquement avec la formule du sexe, les champs personnalisés et le QR Code si activé.
              </p>
            </div>

            {isGenerating && (
              <div className="p-3.5 rounded-xl bg-blue-50 border border-blue-200 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-blue-900 truncate">{progressLabel}</span>
                  <button
                    type="button"
                    onClick={handleCancelGeneration}
                    className="px-2 py-0.5 rounded-lg bg-white border border-blue-200 text-xs font-black text-rose-600 cursor-pointer"
                    title="Annuler"
                  >
                    ✖
                  </button>
                </div>
                <div className="w-full h-2 bg-blue-200 rounded-full overflow-hidden">
                  <div
                    style={{ width: `${Math.max(4, progressPct)}%` }}
                    className="h-full bg-blue-600 transition-all duration-200"
                  />
                </div>
              </div>
            )}

            <div className="space-y-2.5">
              <button
                type="button"
                disabled={recipients.length === 0 || isGenerating}
                onClick={handleDownloadCombinedPdf}
                className="w-full py-3 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white text-xs sm:text-sm font-extrabold shadow-sm cursor-pointer flex items-center justify-center gap-2"
              >
                <span>📄</span>
                <span>Télécharger PDF groupé ({recipients.length} pages)</span>
              </button>

              <button
                type="button"
                disabled={recipients.length === 0 || isGenerating}
                onClick={handleDownloadIndividualZip}
                className="w-full py-3 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white text-xs sm:text-sm font-extrabold shadow-sm cursor-pointer flex items-center justify-center gap-2"
              >
                <span>📦</span>
                <span>Télécharger ZIP (1 PDF par candidat)</span>
              </button>

              <button
                type="button"
                disabled={recipients.length === 0 || isGenerating}
                onClick={handleOpenAllInSimplifyEditor}
                className="w-full py-2.5 px-4 rounded-xl bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 disabled:opacity-40 text-indigo-900 text-xs sm:text-sm font-extrabold cursor-pointer flex items-center justify-center gap-2"
              >
                <span>✍️</span>
                <span>Ouvrir dans l'éditeur (Simplify Sign)</span>
              </button>

              <button
                type="button"
                disabled={recipients.length === 0 || isGenerating}
                onClick={handleGenerateShareLink}
                className="w-full py-2.5 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 disabled:opacity-40 text-slate-800 text-xs sm:text-sm font-bold cursor-pointer flex items-center justify-center gap-2"
              >
                <span>🔗</span>
                <span>Créer un lien de téléchargement</span>
              </button>
            </div>

            {shareLinkResult && (
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold text-emerald-900">🔗 Lien prêt !</span>
                  <button
                    type="button"
                    onClick={() => setShareLinkResult(null)}
                    className="text-xs font-bold text-slate-500 cursor-pointer"
                  >
                    ✖
                  </button>
                </div>
                <input
                  type="text"
                  readOnly
                  value={shareLinkResult.url}
                  className="w-full px-2.5 py-1.5 text-[11px] font-mono bg-white border border-emerald-200 rounded-lg text-slate-800"
                />
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(shareLinkResult.url);
                    showNotice("success", "Lien copié dans le presse-papiers !");
                  }}
                  className="w-full py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold cursor-pointer"
                >
                  📋 Copier le lien ({formatReadableFileSize(shareLinkResult.sizeBytes)})
                </button>
              </div>
            )}

            <div className="pt-3 border-t border-slate-100 flex justify-between">
              <button
                type="button"
                onClick={() => setStep(2)}
                className="text-xs font-bold text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                ← Modifier la liste
              </button>
              <button
                type="button"
                onClick={() => setStep(1)}
                className="text-xs font-bold text-blue-600 hover:underline cursor-pointer"
              >
                Changer de modèle
              </button>
            </div>
          </div>
        </section>
      )}

      {/* ====================================================================
          MODAL : COLLER UNE LISTE RAPIDE (WHATSAPP / WORD / EXCEL)
         ==================================================================== */}
      {showPasteModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-3xl max-w-lg w-full p-5 sm:p-6 border border-slate-200 dark:border-slate-800 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                📋 Coller une liste de candidats
              </h3>
              <button
                type="button"
                onClick={() => setShowPasteModal(false)}
                className="w-8 h-8 rounded-full bg-slate-100 text-slate-600 font-black cursor-pointer"
              >
                ✖
              </button>
            </div>

            <p className="text-xs text-slate-500 leading-relaxed">
              Une personne par ligne. Formats acceptés : <code className="font-mono">ADJOVI Marc M Très bien 16/20</code> ou <code className="font-mono">Nom Prénom ; M/F ; Mention ; Moyenne ; Filière</code>. La mention, la note/moyenne et la filière s&apos;affichent automatiquement sur le certificat.
            </p>

            <textarea
              rows={8}
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              placeholder={"ADJOVI Marc M Très bien 16/20\nHOUNKPATIN Grâce F Passable 10/20\nDOSSOU Emmanuel ; M ; Excellent ; 19/20 ; Génie Logiciel\nAHOYO Mireille ; F ; Assez bien ; 13/20 ; Marketing Digital"}
              className="w-full p-3 text-xs font-mono rounded-xl border border-slate-300 bg-slate-50 text-slate-900"
            />

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowPasteModal(false)}
                className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={handleImportPastedList}
                disabled={!pasteText.trim()}
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white text-xs font-extrabold cursor-pointer"
              >
                ✅ Importer la liste
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
