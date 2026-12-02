import React, { useState, useRef } from "react";
import { useTranslation } from "react-i18next";
import { showErrorToast } from "./ErrorToast";
import { 
  FolderArchive, 
  FileText, 
  Plus, 
  Trash2, 
  ArrowUp, 
  ArrowDown, 
  Check, 
  ShieldCheck, 
  Eye, 
  Sparkles, 
  X, 
  Upload, 
  Image as ImageIcon, 
  Layers, 
  Award, 
  Home, 
  User, 
  CreditCard, 
  BookOpen, 
  Loader2,
  FileCheck
} from "lucide-react";
import { SmartDocument } from "../types";
import { initPdfJs, isPdfFile, isImageFile } from "../utils/pdfVisualExtractor";
import { ImportLoaderModal } from "./ImportLoaderModal";
import { compressAnyImportedAssetInBackground } from "../utils/documentCompressionEngine";

export interface AdministrativeItem {
  id: string;
  category: string; // e.g. "Acte de naissance", "Carte d'identité"
  customLabel?: string;
  file?: File;
  previewUrl?: string;
  fileType?: "pdf" | "image" | "document";
  pageCount?: number;
  existingDocId?: string;
}

interface AdministrativeBinderModalProps {
  isOpen: boolean;
  onClose: () => void;
  onComplete: (dossierDoc: SmartDocument, openInFlipbook: boolean) => void;
  existingDocuments?: SmartDocument[];
}

const PRESET_CATEGORIES = [
  { id: "acte_naissance", label: "Acte de Naissance", icon: FileCheck, desc: "Copie intégrale ou extrait avec filiation" },
  { id: "cni_passeport", label: "Carte d'Identité / Passeport", icon: CreditCard, desc: "CNI recto-verso ou passeport en cours de validité" },
  { id: "justificatif_domicile", label: "Justificatif de Domicile", icon: Home, desc: "Facture électricité, eau, quittance (- de 3 mois)" },
  { id: "diplome_attestation", label: "Diplôme / Attestation", icon: Award, desc: "Certificat, baccalauréat, diplôme universitaire" },
  { id: "bulletin_paie", label: "Fiche de Paie / Revenus", icon: FileText, desc: "Bulletin de salaire, avis d'imposition" },
  { id: "contrat_officiel", label: "Contrat / Accord", icon: ShieldCheck, desc: "Contrat de travail, bail locatif, engagement" },
];

const BINDER_THEMES = [
  { id: "navy", name: "Bleu République", bg: "from-slate-900 via-blue-950 to-slate-900", border: "#3b82f6", accent: "#fbbf24", color: "#1e3a8a" },
  { id: "bordeaux", name: "Bordeaux Officiel", bg: "from-slate-950 via-rose-950 to-slate-950", border: "#e11d48", accent: "#f59e0b", color: "#881337" },
  { id: "emerald", name: "Vert Notarial", bg: "from-slate-950 via-emerald-950 to-slate-950", border: "#10b981", accent: "#fcd34d", color: "#064e3b" },
  { id: "slate", name: "Anthracite Exécutif", bg: "from-slate-900 via-zinc-900 to-black", border: "#94a3b8", accent: "#e2e8f0", color: "#0f172a" },
  { id: "gold", name: "Prestige Doré", bg: "from-amber-950 via-stone-900 to-stone-950", border: "#d97706", accent: "#fef08a", color: "#78350f" },
];

export default function AdministrativeBinderModal({
  isOpen,
  onClose,
  onComplete,
  existingDocuments = []
}: AdministrativeBinderModalProps) {
  const { t, i18n } = useTranslation();
  const dateLocale =
    i18n.language === "en"
      ? "en-US"
      : i18n.language === "es"
        ? "es-ES"
        : i18n.language === "pt"
          ? "pt-BR"
          : i18n.language === "ar"
            ? "ar-SA"
            : "fr-FR";

  const [dossierTitle, setDossierTitle] = useState(() => t("adminBinder.defaultTitle"));
  const [personName, setPersonName] = useState("");
  const [dossierRef, setDossierRef] = useState(`REF-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`);
  const [selectedTheme, setSelectedTheme] = useState("navy");
  const [includeTableOfContents, setIncludeTableOfContents] = useState(true);

  // Initialize with the standard pieces requested by user
  const [items, setItems] = useState<AdministrativeItem[]>(() => [
    { id: "item-1", category: t("adminBinder.cat_acte_naissance") },
    { id: "item-2", category: t("adminBinder.cat_cni_passeport") },
    { id: "item-3", category: t("adminBinder.cat_justificatif_domicile") },
  ]);

  const [isCompiling, setIsCompiling] = useState(false);
  const [compilingStep, setCompilingStep] = useState("");

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [activeUploadItemId, setActiveUploadItemId] = useState<string | null>(null);

  const handleAddItem = (categoryName: string) => {
    const newItem: AdministrativeItem = {
      id: `item-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
      category: categoryName
    };
    setItems(prev => [...prev, newItem]);
  };

  const handleRemoveItem = (id: string) => {
    setItems(prev => prev.filter(it => it.id !== id));
  };

  const handleMoveUp = (index: number) => {
    if (index === 0) return;
    setItems(prev => {
      const copy = [...prev];
      const temp = copy[index - 1];
      copy[index - 1] = copy[index];
      copy[index] = temp;
      return copy;
    });
  };

  const handleMoveDown = (index: number) => {
    if (index >= items.length - 1) return;
    setItems(prev => {
      const copy = [...prev];
      const temp = copy[index + 1];
      copy[index + 1] = copy[index];
      copy[index] = temp;
      return copy;
    });
  };

  const triggerFileUpload = (itemId: string) => {
    setActiveUploadItemId(itemId);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
      fileInputRef.current.click();
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const rawFile = e.target.files?.[0];
    if (!rawFile || !activeUploadItemId) return;

    const compressedAsset = await compressAnyImportedAssetInBackground(rawFile, "administrative_binder").catch(() => null);
    const file = compressedAsset?.processedFile || rawFile;

    const isPdf = isPdfFile(file);
    const isImg = isImageFile(file);

    let pageCount = 1;
    let previewUrl = "";

    if (isImg) {
      previewUrl = URL.createObjectURL(file);
    } else if (isPdf) {
      try {
        const pdfjs = await initPdfJs();
        const arrayBuf = await file.arrayBuffer();
        const loadingTask = pdfjs.getDocument({
          data: arrayBuf,
          cMapUrl: '/cmaps/',
          cMapPacked: true,
          standardFontDataUrl: '/standard_fonts/'
        });
        const pdf = await loadingTask.promise;
        pageCount = pdf.numPages;

        // Render first page as small thumbnail
        const firstPage = await pdf.getPage(1);
        const vp = firstPage.getViewport({ scale: 0.35 });
        const canvas = document.createElement("canvas");
        canvas.width = vp.width;
        canvas.height = vp.height;
        const ctx = canvas.getContext("2d");
        if (ctx) {
          await firstPage.render({ canvasContext: ctx, viewport: vp }).promise;
          previewUrl = canvas.toDataURL("image/jpeg", 0.7);
        }
      } catch (err) {
        console.warn("Could not generate PDF thumbnail:", err);
      }
    }

    setItems(prev => prev.map(it => {
      if (it.id === activeUploadItemId) {
        return {
          ...it,
          file,
          fileType: isPdf ? "pdf" : "image",
          previewUrl: previewUrl || it.previewUrl,
          pageCount,
          customLabel: it.customLabel || file.name.replace(/\.[^/.]+$/, "")
        };
      }
      return it;
    }));

    setActiveUploadItemId(null);
  };

  const handleSelectExistingDoc = (itemId: string, docId: string) => {
    const doc = existingDocuments.find(d => d.id === docId);
    if (!doc) return;

    let pCount = 1;
    try {
      const parsed = JSON.parse(doc.content || "[]");
      if (Array.isArray(parsed)) pCount = parsed.length;
    } catch {}

    setItems(prev => prev.map(it => {
      if (it.id === itemId) {
        return {
          ...it,
          fileType: "document",
          existingDocId: docId,
          customLabel: doc.title,
          pageCount: pCount
        };
      }
      return it;
    }));
  };

  /**
   * Builds the official binder and its pages
   */
  const handleCompileDossier = async (openInFlipbook: boolean) => {
    setIsCompiling(true);
    setCompilingStep(t("adminBinder.stepInit"));

    try {
      const pdfjs = await initPdfJs();
      const themeObj = BINDER_THEMES.find(th => th.id === selectedTheme) || BINDER_THEMES[0];
      const todayStr = new Date().toLocaleDateString(dateLocale, { day: "numeric", month: "long", year: "numeric" });

      const finalPagesHtml: string[] = [];
      const finalPageBackgrounds: string[] = [];

      // 1. GENERATE OFFICIAL COVER PAGE (Page 1)
      setCompilingStep(t("adminBinder.stepCover"));
      const coverPageHtml = `
        <div style="width: 800px; height: 1122px; position: relative; box-sizing: border-box; background: linear-gradient(135deg, ${themeObj.color}, #090d16); color: white; font-family: 'Cinzel', 'Playfair Display', Georgia, serif; padding: 60px 48px; display: flex; flex-direction: column; justify-content: space-between; overflow: hidden;">
          <!-- Ornamental Double Golden Border -->
          <div style="position: absolute; inset: 24px; border: 2px solid ${themeObj.accent}; opacity: 0.85; pointer-events: none;"></div>
          <div style="position: absolute; inset: 30px; border: 1px solid ${themeObj.accent}; opacity: 0.4; pointer-events: none;"></div>
          
          <!-- Top Header / Seal -->
          <div style="text-align: center; position: relative; z-index: 10;">
            <div style="display: inline-flex; align-items: center; justify-content: center; width: 68px; height: 68px; border-radius: 50%; border: 2px solid ${themeObj.accent}; background: rgba(255,255,255,0.06); margin-bottom: 16px;">
              <span style="font-size: 32px; color: ${themeObj.accent};">⚖</span>
            </div>
            <p style="font-size: 11px; letter-spacing: 4px; text-transform: uppercase; color: ${themeObj.accent}; margin: 0 0 6px 0; font-family: 'Inter', sans-serif; font-weight: 700;">
              ${t("adminBinder.coverSealTop")}
            </p>
            <p style="font-size: 13px; letter-spacing: 2px; text-transform: uppercase; color: #94a3b8; margin: 0; font-family: 'Inter', sans-serif;">
              ${t("adminBinder.coverSealSub")}
            </p>
          </div>

          <!-- Main Title Box -->
          <div style="text-align: center; padding: 32px 20px; background: rgba(0, 0, 0, 0.35); border-top: 1px solid rgba(251, 191, 36, 0.4); border-bottom: 1px solid rgba(251, 191, 36, 0.4); position: relative; z-index: 10;">
            <h1 style="font-size: 34px; font-weight: 800; line-height: 1.25; margin: 0 0 14px 0; color: #ffffff; letter-spacing: 1px; text-shadow: 0 2px 10px rgba(0,0,0,0.5);">
              ${dossierTitle.toUpperCase()}
            </h1>
            ${personName ? `
              <div style="display: inline-block; padding: 6px 20px; background: rgba(251, 191, 36, 0.15); border: 1px solid ${themeObj.accent}; border-radius: 9999px; margin-top: 6px;">
                <p style="font-size: 16px; font-weight: 700; color: ${themeObj.accent}; margin: 0; font-family: 'Inter', sans-serif;">
                  ${t("adminBinder.coverHolderPrefix", { name: personName })}
                </p>
              </div>
            ` : ''}
            <p style="font-size: 12px; color: #cbd5e1; margin: 16px 0 0 0; font-family: 'Inter', sans-serif; letter-spacing: 1px;">
              ${t("adminBinder.coverTagline")}
            </p>
          </div>

          <!-- Summary & Metadata Footer -->
          <div style="position: relative; z-index: 10; display: flex; justify-content: space-between; align-items: flex-end; padding-top: 20px; border-top: 1px solid rgba(255,255,255,0.15); font-family: 'Inter', sans-serif;">
            <div>
              <p style="font-size: 10px; color: #94a3b8; text-transform: uppercase; letter-spacing: 1.5px; margin: 0 0 4px 0;">${t("adminBinder.coverRefLabel")}</p>
              <p style="font-size: 13px; font-weight: 700; color: #ffffff; margin: 0 0 8px 0; font-family: monospace;">${dossierRef}</p>
              <p style="font-size: 10px; color: #94a3b8; text-transform: uppercase; letter-spacing: 1.5px; margin: 0 0 4px 0;">${t("adminBinder.coverDateLabel")}</p>
              <p style="font-size: 12px; color: #cbd5e1; margin: 0;">${todayStr}</p>
            </div>

            <div style="text-align: right;">
              <div style="display: inline-flex; flex-direction: column; align-items: flex-end;">
                <span style="font-size: 10px; color: ${themeObj.accent}; text-transform: uppercase; letter-spacing: 2px; font-weight: 700; margin-bottom: 4px;">${t("adminBinder.coverItemsCountLabel")}</span>
                <span style="font-size: 26px; font-weight: 800; color: #ffffff; line-height: 1;">${items.length} <span style="font-size: 14px; font-weight: 400; color: #94a3b8;">${t("adminBinder.coverDocsSuffix")}</span></span>
              </div>
            </div>
          </div>
        </div>
      `;

      finalPagesHtml.push(coverPageHtml);
      finalPageBackgrounds.push("#ffffff");

      // 2. GENERATE TABLE OF CONTENTS / SOMMAIRE (Page 2)
      let currentDocStartingPage = 3; // Cover is p1, TOC is p2, so first piece starts on p3
      const tocEntries: { title: string; category: string; pageStart: number; pageCount: number }[] = [];

      // Calculate starting page for each item first
      for (const it of items) {
        const pCount = it.pageCount || 1;
        tocEntries.push({
          title: it.customLabel || it.category,
          category: it.category,
          pageStart: currentDocStartingPage,
          pageCount: pCount
        });
        currentDocStartingPage += pCount;
      }

      if (includeTableOfContents) {
        setCompilingStep(t("adminBinder.stepToc"));
        const tocPageHtml = `
          <div style="width: 800px; height: 1122px; position: relative; box-sizing: border-box; background: #ffffff; color: #1e293b; font-family: 'Inter', system-ui, sans-serif; padding: 60px 52px; display: flex; flex-direction: column; justify-content: space-between;">
            <div>
              <!-- Header -->
              <div style="border-bottom: 2px solid #0f172a; padding-bottom: 18px; margin-bottom: 28px; display: flex; justify-content: space-between; align-items: flex-end;">
                <div>
                  <h2 style="font-size: 22px; font-weight: 800; color: #0f172a; margin: 0 0 6px 0; text-transform: uppercase; letter-spacing: 1px;">
                    ${t("adminBinder.tocTitle")}
                  </h2>
                  <p style="font-size: 12px; color: #64748b; margin: 0;">
                    ${t("adminBinder.tocSubtitle")}
                  </p>
                </div>
                <div style="text-align: right;">
                  <span style="display: inline-block; padding: 4px 10px; background: #f1f5f9; border: 1px solid #cbd5e1; border-radius: 6px; font-size: 11px; font-weight: 700; color: #334155;">
                    ${t("adminBinder.tocPageBadge")}
                  </span>
                </div>
              </div>

              <!-- Entries List -->
              <div style="display: flex; flex-direction: column; gap: 14px;">
                ${tocEntries.map((entry, idx) => `
                  <div style="display: flex; align-items: center; justify-content: space-between; padding: 12px 16px; background: ${idx % 2 === 0 ? '#f8fafc' : '#ffffff'}; border: 1px solid #e2e8f0; border-radius: 8px;">
                    <div style="display: flex; align-items: center; gap: 14px;">
                      <div style="width: 28px; height: 28px; border-radius: 50%; background: #0f172a; color: #ffffff; font-weight: 800; font-size: 12px; display: flex; align-items: center; justify-content: center; flex-shrink: 0;">
                        ${idx + 1}
                      </div>
                      <div>
                        <p style="font-size: 14px; font-weight: 700; color: #0f172a; margin: 0 0 3px 0;">
                          ${entry.title}
                        </p>
                        <p style="font-size: 11px; color: #64748b; margin: 0;">
                          ${t("adminBinder.tocCategoryPages", {
                            category: entry.category,
                            pages: entry.pageCount > 1
                              ? t("adminBinder.pagesPlural", { count: entry.pageCount })
                              : t("adminBinder.pagesSingular"),
                          })}
                        </p>
                      </div>
                    </div>
                    <div style="display: flex; align-items: center; gap: 8px;">
                      <span style="font-size: 12px; font-weight: 700; color: #2563eb; background: #eff6ff; padding: 4px 10px; border-radius: 6px; border: 1px solid #bfdbfe;">
                        ${t("adminBinder.pageLabel", {
                          range: `${entry.pageStart}${entry.pageCount > 1 ? ` - ${entry.pageStart + entry.pageCount - 1}` : ''}`,
                        })}
                      </span>
                    </div>
                  </div>
                `).join('')}
              </div>
            </div>

            <!-- Certified Notice Box -->
            <div style="padding: 16px 20px; background: #f8fafc; border-left: 4px solid #2563eb; border-radius: 4px; margin-top: 30px;">
              <p style="font-size: 11px; font-weight: 700; color: #1e293b; margin: 0 0 4px 0; text-transform: uppercase; letter-spacing: 0.5px;">
                ${t("adminBinder.tocComplianceTitle")}
              </p>
              <p style="font-size: 11px; color: #475569; margin: 0; line-height: 1.5;">
                ${t("adminBinder.tocComplianceBody")}
              </p>
            </div>
          </div>
        `;

        finalPagesHtml.push(tocPageHtml);
        finalPageBackgrounds.push("#ffffff");
      }

      // 3. PROCESS AND ATTACH EACH ADMINISTRATIVE DOCUMENT
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        const itemTitle = item.customLabel || item.category;
        setCompilingStep(t("adminBinder.stepProcessingItem", { current: i + 1, total: items.length, title: itemTitle }));

        if (item.file && item.fileType === "pdf") {
          // Process PDF via pdfjs
          const arrayBuf = await item.file.arrayBuffer();
          const loadingTask = pdfjs.getDocument({
            data: arrayBuf,
            cMapUrl: '/cmaps/',
            cMapPacked: true,
            standardFontDataUrl: '/standard_fonts/',
          });
          const pdf = await loadingTask.promise;
          const numPages = pdf.numPages;

          for (let p = 1; p <= numPages; p++) {
            const page = await pdf.getPage(p);
            const unscaledVp = page.getViewport({ scale: 1.0 });
            const pageScale = 1000 / (unscaledVp.width || 800); // Fast, sharp resolution with small memory footprint
            const viewport = page.getViewport({ scale: pageScale });

            const canvas = document.createElement("canvas");
            canvas.width = Math.round(viewport.width);
            canvas.height = Math.round(viewport.height);
            const ctx = canvas.getContext("2d");

            if (ctx) {
              ctx.fillStyle = "#ffffff";
              ctx.fillRect(0, 0, canvas.width, canvas.height);
              await page.render({ canvasContext: ctx, viewport }).promise;
              const pageDataUrl = canvas.toDataURL("image/jpeg", 0.85);

              finalPagesHtml.push(`<p><br/></p>`);
              finalPageBackgrounds.push(pageDataUrl);
            }
          }
        } else if (item.file && item.fileType === "image") {
          // Convert image to formatted high-res A4 page
          const reader = new FileReader();
          const imgDataUrl = await new Promise<string>((resolve) => {
            reader.onload = () => resolve(reader.result as string);
            reader.readAsDataURL(item.file!);
          });

          // Mount onto high-resolution canvas with official framing
          const img = new Image();
          await new Promise((resolve) => {
            img.onload = resolve;
            img.src = imgDataUrl;
          });

          const canvas = document.createElement("canvas");
          canvas.width = 1600;
          canvas.height = 2244;
          const ctx = canvas.getContext("2d");

          if (ctx) {
            // White crisp background
            ctx.fillStyle = "#f8fafc";
            ctx.fillRect(0, 0, 1600, 2244);

            // Subtle official header banner
            ctx.fillStyle = "#ffffff";
            ctx.fillRect(40, 40, 1520, 120);
            ctx.strokeStyle = "#e2e8f0";
            ctx.lineWidth = 2;
            ctx.strokeRect(40, 40, 1520, 120);

            ctx.fillStyle = "#0f172a";
            ctx.font = "bold 32px Inter, sans-serif";
            ctx.fillText(itemTitle.toUpperCase(), 70, 95);

            ctx.fillStyle = "#64748b";
            ctx.font = "20px Inter, sans-serif";
            ctx.fillText(t("adminBinder.imgBannerMeta", { category: item.category, ref: dossierRef }), 70, 132);

            // Calculate image positioning to maintain aspect ratio centered in the page area
            const maxW = 1440;
            const maxH = 1920;
            const imgRatio = img.width / img.height;
            let targetW = maxW;
            let targetH = maxW / imgRatio;

            if (targetH > maxH) {
              targetH = maxH;
              targetW = maxH * imgRatio;
            }

            const posX = 80 + (maxW - targetW) / 2;
            const posY = 200 + (maxH - targetH) / 2;

            // Draw clean subtle shadow and frame around image
            ctx.fillStyle = "#ffffff";
            ctx.shadowColor = "rgba(0, 0, 0, 0.08)";
            ctx.shadowBlur = 20;
            ctx.shadowOffsetX = 0;
            ctx.shadowOffsetY = 4;
            ctx.fillRect(posX - 4, posY - 4, targetW + 8, targetH + 8);
            ctx.shadowColor = "transparent";

            ctx.drawImage(img, posX, posY, targetW, targetH);
            ctx.strokeStyle = "#cbd5e1";
            ctx.lineWidth = 1;
            ctx.strokeRect(posX, posY, targetW, targetH);

            const pageDataUrl = canvas.toDataURL("image/jpeg", 0.92);
            finalPagesHtml.push(`<p><br/></p>`);
            finalPageBackgrounds.push(pageDataUrl);
          }
        } else if (item.existingDocId) {
          // Extract existing document
          const doc = existingDocuments.find(d => d.id === item.existingDocId);
          if (doc) {
            let docPages: string[] = [];
            try {
              const parsed = JSON.parse(doc.content || "[]");
              if (Array.isArray(parsed)) docPages = parsed;
              else docPages = [doc.content];
            } catch {
              docPages = [doc.content];
            }

            for (let pIdx = 0; pIdx < docPages.length; pIdx++) {
              finalPagesHtml.push(docPages[pIdx]);
              const bg = doc.pageBackgrounds?.[pIdx] || "#ffffff";
              finalPageBackgrounds.push(bg);
            }
          }
        } else {
          // Placeholder page if no file was uploaded yet
          const placeholderHtml = `
            <div style="width: 800px; height: 1122px; position: relative; box-sizing: border-box; background: #ffffff; color: #1e293b; font-family: 'Inter', sans-serif; padding: 80px 60px; display: flex; flex-direction: column; justify-content: center; align-items: center; text-align: center;">
              <div style="width: 72px; height: 72px; border-radius: 50%; background: #f1f5f9; display: flex; align-items: center; justify-content: center; margin-bottom: 20px;">
                <span style="font-size: 32px; color: #3b82f6;">📄</span>
              </div>
              <h3 style="font-size: 24px; font-weight: 800; color: #0f172a; margin: 0 0 10px 0;">${itemTitle}</h3>
              <p style="font-size: 14px; color: #64748b; max-width: 460px; margin: 0 0 24px 0;">
                ${t("adminBinder.placeholderDesc", { category: item.category })}
              </p>
              <div style="padding: 10px 20px; border: 2px dashed #cbd5e1; border-radius: 8px; font-size: 13px; color: #94a3b8; font-weight: 600;">
                ${t("adminBinder.placeholderBadge")}
              </div>
            </div>
          `;
          finalPagesHtml.push(placeholderHtml);
          finalPageBackgrounds.push("#ffffff");
        }
      }

      setCompilingStep(t("adminBinder.stepFinalize"));

      const newDossierDoc: SmartDocument = {
        id: `dossier_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
        title: dossierTitle,
        type: "Dossier Administratif",
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        content: JSON.stringify(finalPagesHtml),
        pageBackgrounds: finalPageBackgrounds,
        signatures: [],
        elements: [],
        styleSettings: {
          font: "Inter",
          fontSize: "14px",
          lineSpacing: "normal",
          margins: "standard",
          themeId: "modern-minimal",
          visualBackgroundColor: "#ffffff",
          alignment: "left",
          textColor: "#1e293b",
          marginTop: 0,
          marginBottom: 0,
          marginLeft: 0,
          marginRight: 0
        }
      };

      onComplete(newDossierDoc, openInFlipbook);
    } catch (err) {
      console.error("Erreur lors de la compilation du dossier administratif:", err);
      showErrorToast(t("adminBinder.compileError"));
    } finally {
      setIsCompiling(false);
      setCompilingStep("");
    }
  };

  if (!isOpen) return null;

  return (
    <>
      <ImportLoaderModal 
        isOpen={isCompiling}
        title={t("adminBinder.loaderTitle")}
        progressMessage={compilingStep || t("adminBinder.loaderDefaultProgress")}
        subMessage={t("adminBinder.loaderSub")}
      />

      <div className="fixed inset-0 z-[120] bg-slate-950/75 backdrop-blur-md flex items-center justify-center p-3 sm:p-6 animate-in fade-in duration-200">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden">
        
        {/* Hidden File Input */}
        <input 
          type="file" 
          ref={fileInputRef} 
          onChange={handleFileChange}
          accept="application/pdf,image/*" 
          className="hidden" 
        />

        {/* Modal Header */}
        <div className="p-5 sm:p-6 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between bg-gradient-to-r from-blue-900 via-indigo-950 to-slate-900 text-white shrink-0">
          <div className="flex items-center space-x-3.5">
            <div className="w-11 h-11 rounded-xl bg-blue-500/20 border border-blue-400/30 flex items-center justify-center text-blue-300 shadow-inner">
              <FolderArchive size={24} />
            </div>
            <div>
              <h2 className="text-xl font-extrabold flex items-center gap-2 tracking-tight">
                <span>{t("adminBinder.modalTitle")}</span>
                <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full bg-amber-400/20 text-amber-300 border border-amber-400/30">
                  {t("adminBinder.modalBadge")}
                </span>
              </h2>
              <p className="text-xs text-blue-200/80 mt-0.5">
                {t("adminBinder.modalSubtitle")}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/10 transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-6 text-slate-700 dark:text-slate-200">
          
          {/* Section 1: Informations Générales & Titulaire */}
          <div className="bg-slate-50 dark:bg-slate-800/60 p-4 sm:p-5 rounded-xl border border-slate-200/80 dark:border-slate-700/80 space-y-4">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
              <User size={14} className="text-blue-500" />
              <span>{t("adminBinder.section1Title")}</span>
            </h3>
            
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  {t("adminBinder.dossierTitleLabel")}
                </label>
                <input
                  type="text"
                  value={dossierTitle}
                  onChange={(e) => setDossierTitle(e.target.value)}
                  placeholder={t("adminBinder.defaultTitle")}
                  className="w-full text-xs font-medium px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 focus:ring-2 focus:ring-blue-500 outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  {t("adminBinder.holderLabel")}
                </label>
                <input
                  type="text"
                  value={personName}
                  onChange={(e) => setPersonName(e.target.value)}
                  placeholder={t("adminBinder.holderPlaceholder")}
                  className="w-full text-xs font-medium px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 focus:ring-2 focus:ring-blue-500 outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  {t("adminBinder.refLabel")}
                </label>
                <input
                  type="text"
                  value={dossierRef}
                  onChange={(e) => setDossierRef(e.target.value)}
                  className="w-full text-xs font-mono font-medium px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 focus:ring-2 focus:ring-blue-500 outline-none"
                />
              </div>
            </div>

            {/* Theme & Options */}
            <div className="pt-2 border-t border-slate-200/60 dark:border-slate-700/60 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center space-x-2">
                <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">{t("adminBinder.coverStyleLabel")}</span>
                <div className="flex items-center space-x-1.5">
                  {BINDER_THEMES.map(theme => (
                    <button
                      key={theme.id}
                      type="button"
                      onClick={() => setSelectedTheme(theme.id)}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-all ${
                        selectedTheme === theme.id 
                          ? "bg-blue-600 text-white shadow-sm ring-2 ring-blue-400/40" 
                          : "bg-white dark:bg-slate-700 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-600 hover:bg-slate-100"
                      }`}
                    >
                      {t(`adminBinder.theme_${theme.id}`, { defaultValue: theme.name })}
                    </button>
                  ))}
                </div>
              </div>

              <label className="flex items-center space-x-2 cursor-pointer text-xs font-semibold text-slate-700 dark:text-slate-300 select-none">
                <input
                  type="checkbox"
                  checked={includeTableOfContents}
                  onChange={(e) => setIncludeTableOfContents(e.target.checked)}
                  className="rounded text-blue-600 focus:ring-blue-500 h-4 w-4"
                />
                <span>{t("adminBinder.includeTocLabel")}</span>
              </label>
            </div>
          </div>

          {/* Section 2: Pièces Jointes & Documents Administratifs */}
          <div className="space-y-3.5">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                  <Layers size={14} className="text-blue-500" />
                  <span>{t("adminBinder.section2Title", { count: items.length })}</span>
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  {t("adminBinder.section2Subtitle")}
                </p>
              </div>

              {/* Quick Add Pills */}
              <div className="flex items-center space-x-1.5 flex-wrap">
                <span className="text-[11px] font-semibold text-slate-400 mr-1">{t("adminBinder.quickAddLabel")}</span>
                {PRESET_CATEGORIES.map(cat => {
                  const Icon = cat.icon;
                  const catLabel = t(`adminBinder.cat_${cat.id}`, { defaultValue: cat.label });
                  const catDesc = t(`adminBinder.cat_${cat.id}_desc`, { defaultValue: cat.desc });
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => handleAddItem(catLabel)}
                      className="inline-flex items-center space-x-1 px-2 py-1 rounded-md bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800/60 text-blue-700 dark:text-blue-300 text-[11px] font-semibold hover:bg-blue-100 dark:hover:bg-blue-900/60 transition-colors"
                      title={catDesc}
                    >
                      <Icon size={12} />
                      <span>{catLabel}</span>
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => handleAddItem(t("adminBinder.otherAdminDoc"))}
                  className="inline-flex items-center space-x-1 px-2 py-1 rounded-md bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 text-[11px] font-semibold hover:bg-slate-200 transition-colors"
                >
                  <Plus size={12} />
                  <span>{t("adminBinder.otherBtn")}</span>
                </button>
              </div>
            </div>

            {/* Items List */}
            <div className="space-y-2.5">
              {items.length === 0 ? (
                <div className="p-8 text-center border-2 border-dashed border-slate-200 dark:border-slate-700 rounded-xl text-slate-400">
                  <FolderArchive size={36} className="mx-auto mb-2 text-slate-300" />
                  <p className="text-sm font-semibold">{t("adminBinder.emptyTitle")}</p>
                  <p className="text-xs mt-1">{t("adminBinder.emptyDesc")}</p>
                </div>
              ) : (
                items.map((item, index) => (
                  <div
                    key={item.id}
                    className="p-3 sm:p-4 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-800/80 hover:border-blue-300 dark:hover:border-blue-700 transition-all shadow-xs flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3"
                  >
                    {/* Left: Reorder & Numbering */}
                    <div className="flex items-center space-x-3">
                      <div className="flex flex-col items-center space-y-0.5">
                        <button
                          type="button"
                          onClick={() => handleMoveUp(index)}
                          disabled={index === 0}
                          className="p-1 text-slate-400 hover:text-blue-600 disabled:opacity-20 cursor-pointer"
                          title={t("adminBinder.moveUpTitle")}
                        >
                          <ArrowUp size={13} />
                        </button>
                        <span className="w-6 h-6 rounded-full bg-slate-100 dark:bg-slate-700 flex items-center justify-center text-xs font-extrabold text-slate-700 dark:text-slate-200">
                          {index + 1}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleMoveDown(index)}
                          disabled={index === items.length - 1}
                          className="p-1 text-slate-400 hover:text-blue-600 disabled:opacity-20 cursor-pointer"
                          title={t("adminBinder.moveDownTitle")}
                        >
                          <ArrowDown size={13} />
                        </button>
                      </div>

                      {/* Thumbnail or Icon */}
                      <div className="w-14 h-16 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 flex items-center justify-center overflow-hidden shrink-0">
                        {item.previewUrl ? (
                          <img src={item.previewUrl} alt={item.category} className="w-full h-full object-cover" />
                        ) : (
                          <FileText size={22} className="text-slate-400" />
                        )}
                      </div>

                      {/* Title & Category Input */}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center space-x-2">
                          <input
                            type="text"
                            value={item.customLabel || item.category}
                            onChange={(e) => {
                              const val = e.target.value;
                              setItems(prev => prev.map(it => it.id === item.id ? { ...it, customLabel: val } : it));
                            }}
                            className="font-bold text-sm text-slate-800 dark:text-slate-100 bg-transparent border-b border-dashed border-slate-300 dark:border-slate-600 hover:border-blue-500 focus:border-blue-500 outline-none w-full max-w-xs"
                            placeholder={t("adminBinder.docNamePlaceholder")}
                          />
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 flex items-center gap-2">
                          <span>{t("adminBinder.categoryLabel")} <strong>{item.category}</strong></span>
                          {item.file && (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                              <Check size={10} className="mr-1" />
                              {item.fileType?.toUpperCase()} ({t("adminBinder.pagesShort", { count: item.pageCount || 1 })})
                            </span>
                          )}
                          {item.existingDocId && (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
                              {t("adminBinder.appDocBadge", { count: item.pageCount || 1 })}
                            </span>
                          )}
                        </p>
                      </div>
                    </div>

                    {/* Right: Actions */}
                    <div className="flex items-center space-x-2 self-end sm:self-center shrink-0">
                      <button
                        type="button"
                        onClick={() => triggerFileUpload(item.id)}
                        className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all shadow-xs ${
                          item.file
                            ? "bg-slate-100 hover:bg-slate-200 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-600"
                            : "bg-blue-600 hover:bg-blue-700 text-white"
                        }`}
                      >
                        <Upload size={13} />
                        <span>{item.file ? t("adminBinder.changeFileBtn") : t("adminBinder.importFileBtn")}</span>
                      </button>

                      {existingDocuments.length > 0 && !item.file && (
                        <select
                          className="text-xs font-medium py-1.5 px-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 outline-none max-w-[140px]"
                          onChange={(e) => {
                            if (e.target.value) handleSelectExistingDoc(item.id, e.target.value);
                          }}
                          defaultValue=""
                        >
                          <option value="" disabled>{t("adminBinder.selectAppDocPlaceholder")}</option>
                          {existingDocuments.map(doc => (
                            <option key={doc.id} value={doc.id}>{doc.title}</option>
                          ))}
                        </select>
                      )}

                      <button
                        type="button"
                        onClick={() => handleRemoveItem(item.id)}
                        className="p-1.5 text-slate-400 hover:text-red-500 rounded-lg transition-colors cursor-pointer"
                        title={t("adminBinder.deleteItemTitle")}
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {/* Modal Footer containing action buttons */}
        <div className="p-4 sm:p-5 border-t border-blue-200/80 bg-[#f0f6ff] flex flex-col sm:flex-row items-center justify-between gap-3 shrink-0 button-section">
          <div className="text-xs text-slate-700">
            {isCompiling ? (
              <span className="flex items-center text-black font-semibold animate-pulse">
                <Loader2 size={14} className="mr-1.5 animate-spin" />
                {compilingStep}
              </span>
            ) : (
              <span>
                {t("adminBinder.footerReadyPrefix")}
                <strong>{t("adminBinder.footerReadyCount", { count: items.length })}</strong>
                {t("adminBinder.footerReadySuffix")}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2.5 w-full sm:w-auto">
            <button
              type="button"
              onClick={onClose}
              disabled={isCompiling}
              className="flex-1 sm:flex-initial h-9 px-4 rounded-xs border border-black bg-white hover:bg-black text-black hover:text-white text-xs font-bold transition-colors cursor-pointer shadow-[0_1px_3px_rgba(0,0,0,0.12)]"
            >
              {t("adminBinder.cancelBtn")}
            </button>

            <button
              type="button"
              disabled={isCompiling || items.length === 0}
              onClick={() => handleCompileDossier(false)}
              className="flex-1 sm:flex-initial h-9 flex items-center justify-center space-x-2 px-4 rounded-xs border border-black bg-white hover:bg-black text-black hover:text-white text-xs font-bold transition-all shadow-[0_1px_3px_rgba(0,0,0,0.12)] disabled:opacity-50 cursor-pointer"
            >
              <FileText size={15} />
              <span>{t("adminBinder.openEditorBtn")}</span>
            </button>

            <button
              type="button"
              disabled={isCompiling || items.length === 0}
              onClick={() => handleCompileDossier(true)}
              className="flex-1 sm:flex-initial h-9 flex items-center justify-center space-x-2 px-5 rounded-xs border border-black bg-white hover:bg-black text-black hover:text-white text-xs font-extrabold transition-all shadow-[0_1px_3px_rgba(0,0,0,0.12)] disabled:opacity-50 active:scale-95 cursor-pointer"
            >
              <BookOpen size={16} />
              <span>{t("adminBinder.openFlipbookBtn")}</span>
            </button>
          </div>
        </div>

      </div>
    </div>
    </>
  );
}
