import { handleMonetizationError } from '../../utils/errorHandler';
import React, { useState, useEffect, useRef } from 'react';
import { 
  Share2, 
  ExternalLink, 
  Copy, 
  Check, 
  Globe, 
  Download, 
  BookOpen, 
  Send, 
  Mail, 
  MessageCircle, 
  Smartphone, 
  X, 
  FileCode,
  Sparkles,
  Laptop
} from 'lucide-react';
import { SmartDocument } from '../../types';
import { authService } from '../../lib/authService';
import { requestExportAuthorization } from '../../utils/exportEngine';
import { safeDownloadBlob } from '../../utils/pdfSanitizer';
import { prepareStandaloneFlipbookWithAudio } from '../../utils/standaloneFlipbookBuilder';
import { type ProfessionalReadingStyleId } from '../../services/voiceLibraryClient';
import { createShareableDownloadLink } from '../../utils/shareDownloadLink';
import { ShareDownloadLinkModal } from '../ShareDownloadLinkModal';

interface FlipbookActionModalProps {
  isOpen: boolean;
  onClose: () => void;
  mode: 'share' | 'open-flipbook';
  document: SmartDocument;
  parsedPages: string[];
  shareUrl?: string;
  selectedVoiceId?: string;
  selectedReadingStyle?: ProfessionalReadingStyleId;
  readingSpeed?: number;
}

export const FlipbookActionModal: React.FC<FlipbookActionModalProps> = ({
  isOpen,
  onClose,
  mode,
  document: doc,
  parsedPages,
  shareUrl: externalShareUrl,
  selectedVoiceId,
  selectedReadingStyle,
  readingSpeed,
}) => {
  const [copied, setCopied] = useState(false);
  const [isSharingNative, setIsSharingNative] = useState(false);
  const [shareUrl, setShareUrl] = useState(window.location.href);
  const [isGeneratingUrl, setIsGeneratingUrl] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [exportStatusLabel, setExportStatusLabel] = useState('');
  const [linkProgress, setLinkProgress] = useState(0);
  const linkAbortRef = useRef<AbortController | null>(null);
  const [downloadLinkModal, setDownloadLinkModal] = useState<{
    url: string;
    filename: string;
    sizeBytes?: number;
  } | null>(null);

  useEffect(() => {
    if (isOpen && mode === 'share' && externalShareUrl) {
      setShareUrl(externalShareUrl);
      setIsGeneratingUrl(false);
    }
  }, [isOpen, mode, externalShareUrl]);

  if (!isOpen) return null;

  const docTitle = doc.title || 'Mon Flipbook';
  const shareText = `Découvrez et lisez le document interactif : ${docTitle}`;

  // Generate standalone HTML Flipbook with embedded audio in the exact chosen voice & language
  const generateStandaloneHtml = async (
    hasWatermark: boolean = true,
    signal?: AbortSignal,
    progressScale?: { offset: number; span: number }
  ) => {
    const shareMatch = shareUrl.match(/\/flipbook\/([^/?#]+)/);
    const shareFlipbookId = shareMatch ? decodeURIComponent(shareMatch[1]) : undefined;
    return prepareStandaloneFlipbookWithAudio({
      doc,
      parsedPages,
      hasWatermark,
      shareFlipbookId,
      selectedVoiceId,
      selectedReadingStyle,
      readingSpeed,
      signal,
      onAudioProgress: (done, total) => {
        if (total > 0) {
          setExportStatusLabel(`Préparation de la voix audio (${done}/${total})...`);
          const pct = Math.round((done / total) * 100);
          if (progressScale) {
            setLinkProgress(Math.round(progressScale.offset + (pct / 100) * progressScale.span));
          } else {
            setLinkProgress(Math.max(5, pct));
          }
        }
      },
    });
  };

  // 1. Native share of link (WhatsApp, Gmail, Messages, Telegram, etc.)
  const handleNativeShareLink = async () => {
    setIsSharingNative(true);
    if (navigator.share) {
      try {
        await navigator.share({
          title: docTitle,
          text: shareText,
          url: shareUrl
        });
        onClose();
      } catch (err: any) {
        if (err?.name !== 'AbortError') {
          console.warn('Native share error, link copied fallback:', err);
          handleCopyLink();
        }
      } finally {
        setIsSharingNative(false);
      }
    } else {
      setIsSharingNative(false);
      handleCopyLink();
    }
  };


  const isCurrentUserAdmin = (): boolean => {
    const cached = authService.getCachedUser();
    return cached?.role === 'admin';
  };

  const authorizeExport = async (exportType: string = 'html'): Promise<{ allowed: boolean; hasWatermark: boolean; error?: string; rawRes?: any }> => {
    const res = await requestExportAuthorization(doc.id, exportType);
    if (!res.success && isCurrentUserAdmin()) {
      return { allowed: true, hasWatermark: false, rawRes: res };
    }
    return {
      allowed: res.success,
      hasWatermark: isCurrentUserAdmin() ? false : res.hasWatermark,
      error: res.error,
      rawRes: res
    };
  };


  // 2. Native share of standalone HTML file to open in Chrome, Firefox, Edge, WPS Office, Files, etc.
  const handleNativeOpenWithApps = async () => {
    if (isExporting || isSharingNative) return;
    const controller = new AbortController();
    linkAbortRef.current = controller;
    setIsSharingNative(true);
    setIsExporting(true);
    setExportStatusLabel('Préparation de la voix audio...');
    setLinkProgress(5);
    try {
      const auth = await authorizeExport('html');
      if (controller.signal.aborted) return;
      if (!auth.allowed) {
        handleMonetizationError(auth.rawRes || auth.error || "Erreur de quota");
        return;
      }
      const hasWatermark = auth.hasWatermark;
      const htmlContent = await generateStandaloneHtml(hasWatermark, controller.signal);
      if (controller.signal.aborted) return;
      const blob = new Blob([htmlContent], { type: "text/html;charset=utf-8" });
      const file = new File([blob], `${docTitle}.html`, { type: "text/html" });

      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        try {
          await navigator.share({
            title: docTitle,
            text: `Ouvrir le Flipbook avec vos applications : ${docTitle}`,
            files: [file]
          });
          onClose();
          return;
        } catch (err: any) {
          if (err?.name === 'AbortError') return;
        }
      }
      // Fallback: download the HTML file directly so user can open with any browser/WPS
      safeDownloadBlob(blob, `${docTitle}.html`);
      onClose();
    } catch (e) {
      if (!controller.signal.aborted) {
        console.error('Error sharing HTML file:', e);
        handleMonetizationError("Erreur lors de la préparation du fichier HTML.");
      }
    } finally {
      linkAbortRef.current = null;
      setIsSharingNative(false);
      setIsExporting(false);
      setExportStatusLabel('');
      setLinkProgress(0);
    }
  };

  // 3. Direct open in browser new tab
  const handleOpenDirectlyInTab = async () => {
    if (isExporting) return;
    const controller = new AbortController();
    linkAbortRef.current = controller;
    setIsExporting(true);
    setExportStatusLabel('Préparation de la voix audio...');
    setLinkProgress(5);
    try {
      const auth = await authorizeExport('html');
      if (controller.signal.aborted) return;
      if (!auth.allowed) {
        handleMonetizationError(auth.rawRes || auth.error || "Erreur de quota");
        return;
      }
      const htmlContent = await generateStandaloneHtml(auth.hasWatermark, controller.signal);
      if (controller.signal.aborted) return;
      const blob = new Blob([htmlContent], { type: "text/html;charset=utf-8" });
      safeDownloadBlob(blob, `${docTitle}.html`);
      onClose();
    } catch (error) {
      if (!controller.signal.aborted) {
        console.error(error);
        handleMonetizationError("Erreur lors de l'ouverture du fichier.");
      }
    } finally {
      linkAbortRef.current = null;
      setIsExporting(false);
      setExportStatusLabel('');
      setLinkProgress(0);
    }
  };

  // 4. Download standalone HTML
  const handleDownloadHtmlFile = async () => {
    if (isExporting) return;
    const controller = new AbortController();
    linkAbortRef.current = controller;
    setIsExporting(true);
    setExportStatusLabel('Préparation de la voix audio...');
    setLinkProgress(5);
    try {
      const auth = await authorizeExport('html');
      if (controller.signal.aborted) return;
      if (!auth.allowed) {
        handleMonetizationError(auth.rawRes || auth.error || "Erreur de quota");
        return;
      }
      const htmlContent = await generateStandaloneHtml(auth.hasWatermark, controller.signal);
      if (controller.signal.aborted) return;
      const blob = new Blob([htmlContent], { type: "text/html;charset=utf-8" });
      safeDownloadBlob(blob, `${docTitle}.html`);
      onClose();
    } catch (error) {
      if (!controller.signal.aborted) {
        console.error(error);
        handleMonetizationError("Erreur lors de la génération du fichier HTML.");
      }
    } finally {
      linkAbortRef.current = null;
      setIsExporting(false);
      setExportStatusLabel('');
      setLinkProgress(0);
    }
  };

  // 5. Generate shareable direct download link for standalone HTML Flipbook
  const handleCreateHtmlDownloadLink = async () => {
    if (isExporting || isGeneratingUrl) return;
    const controller = new AbortController();
    linkAbortRef.current = controller;
    setLinkProgress(5);
    setExportStatusLabel('Préparation de la voix audio...');
    setIsGeneratingUrl(true);
    try {
      const auth = await authorizeExport('html');
      if (controller.signal.aborted) return;
      if (!auth.allowed) {
        handleMonetizationError(auth.rawRes || auth.error || "Erreur de quota");
        return;
      }
      const htmlContent = await generateStandaloneHtml(auth.hasWatermark, controller.signal, {
        offset: 5,
        span: 55,
      });
      if (controller.signal.aborted) return;
      setExportStatusLabel('Création du lien de partage...');
      const blob = new Blob([htmlContent], { type: "text/html;charset=utf-8" });
      const filename = `${docTitle}-Flipbook.html`;
      const linkRes = await createShareableDownloadLink(blob, filename, {
        signal: controller.signal,
        timeoutMs: 45000,
        onProgress: (pct) => setLinkProgress(Math.round(60 + (pct / 100) * 40)),
      });
      if (linkRes.aborted) return;
      if (linkRes.success && linkRes.downloadUrl) {
        setDownloadLinkModal({
          url: linkRes.downloadUrl,
          filename: linkRes.filename || filename,
          sizeBytes: linkRes.sizeBytes,
        });
      } else {
        handleMonetizationError(linkRes.error || "Impossible de créer le lien de téléchargement.");
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        console.error(error);
        handleMonetizationError("Erreur lors de la création du lien de téléchargement.");
      }
    } finally {
      linkAbortRef.current = null;
      setIsGeneratingUrl(false);
      setExportStatusLabel('');
      setLinkProgress(0);
    }
  };

  const handleCancelOverlay = () => {
    if (linkAbortRef.current) {
      linkAbortRef.current.abort();
      linkAbortRef.current = null;
    }
    setIsGeneratingUrl(false);
    setIsExporting(false);
    setIsSharingNative(false);
    setExportStatusLabel('');
    setLinkProgress(0);
  };

  // Copy link
  const handleCopyLink = () => {
    navigator.clipboard.writeText(shareUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  return (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm animate-in fade-in duration-200">
      {(isGeneratingUrl || isExporting) && (
        <div className="absolute inset-0 z-[10000] flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
          <div className="relative bg-white rounded-2xl shadow-2xl p-7 pt-8 w-full max-w-xs flex flex-col items-center text-center">
            <button
              type="button"
              onClick={handleCancelOverlay}
              title="Annuler"
              aria-label="Annuler"
              className="absolute top-3 right-3 w-8 h-8 rounded-full bg-slate-100 hover:bg-rose-100 text-slate-600 hover:text-rose-700 font-extrabold text-sm flex items-center justify-center cursor-pointer transition-colors"
            >
              ✖
            </button>
            <div className="w-10 h-10 border-4 border-blue-500 border-t-transparent rounded-full animate-spin mb-4"></div>
            <p className="text-slate-800 font-bold text-base">
              {exportStatusLabel || (isGeneratingUrl ? "Création du lien de partage..." : "Préparation du fichier...")}
            </p>
            {(isGeneratingUrl || isExporting) && linkProgress > 0 && (
              <div className="w-full mt-3 space-y-1">
                <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className="h-full bg-blue-600 transition-all duration-200"
                    style={{ width: `${linkProgress}%` }}
                  />
                </div>
                <p className="text-[11px] font-bold text-blue-700">{linkProgress}%</p>
              </div>
            )}
            <p className="text-slate-500 text-xs mt-2">Veuillez patienter quelques instants.</p>
          </div>
        </div>
      )}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-lg w-full p-6 shadow-2xl relative text-white overflow-hidden">
        
        {/* Header */}
        <div className="flex items-center justify-between pb-4 border-b border-slate-800">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-500/10 border border-blue-500/20 text-blue-400 flex items-center justify-center">
              {mode === 'share' ? <Share2 size={20} /> : <BookOpen size={20} />}
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-100">
                {mode === 'share' ? "Partager le Flipbook" : "Ouvrir & Consulter le Flipbook"}
              </h2>
              <p className="text-xs text-slate-400">
                {mode === 'share' 
                  ? "Envoyez le document vers vos applications installées" 
                  : "Affichez le livre interactif dans vos navigateurs ou applications"}
              </p>
            </div>
          </div>
          <button 
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        {/* Modal Body */}
        <div className="py-4 space-y-4">
          
          {mode === 'share' ? (
            <>
              {/* Native System Share Trigger */}
              <button
                onClick={handleNativeShareLink}
                className="w-full flex items-center justify-between p-3.5 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 rounded-xl font-semibold text-sm shadow-lg shadow-blue-500/20 transition-all cursor-pointer active:scale-[0.98]"
              >
                <div className="flex items-center gap-3">
                  <Smartphone size={20} className="text-blue-200" />
                  <div className="text-left">
                    <div>Partager avec mes applications installées</div>
                    <div className="text-[11px] font-normal text-blue-100/80">WhatsApp, Gmail, Messages, Telegram, Drive...</div>
                  </div>
                </div>
                <Share2 size={18} className="text-blue-200" />
              </button>

              {/* Direct Quick Apps Grid */}
              <div className="grid grid-cols-3 gap-2">
                {/* WhatsApp */}
                <a
                  href={`https://api.whatsapp.com/send?text=${encodeURIComponent(shareText + ' ' + shareUrl)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex flex-col items-center justify-center p-3 bg-slate-800/80 hover:bg-emerald-950/40 border border-slate-700/60 hover:border-emerald-500/50 rounded-xl text-center transition-all group"
                >
                  <div className="w-8 h-8 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center mb-1.5 group-hover:scale-110 transition-transform">
                    <MessageCircle size={18} />
                  </div>
                  <span className="text-xs font-medium text-slate-200 group-hover:text-emerald-300">WhatsApp</span>
                </a>

                {/* Telegram */}
                <a
                  href={`https://t.me/share/url?url=${encodeURIComponent(shareUrl)}&text=${encodeURIComponent(shareText)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex flex-col items-center justify-center p-3 bg-slate-800/80 hover:bg-sky-950/40 border border-slate-700/60 hover:border-sky-500/50 rounded-xl text-center transition-all group"
                >
                  <div className="w-8 h-8 rounded-full bg-sky-500/20 text-sky-400 flex items-center justify-center mb-1.5 group-hover:scale-110 transition-transform">
                    <Send size={18} />
                  </div>
                  <span className="text-xs font-medium text-slate-200 group-hover:text-sky-300">Telegram</span>
                </a>

                {/* Email / Gmail */}
                <a
                  href={`mailto:?subject=${encodeURIComponent(docTitle)}&body=${encodeURIComponent(shareText + '\n\n' + shareUrl)}`}
                  className="flex flex-col items-center justify-center p-3 bg-slate-800/80 hover:bg-rose-950/40 border border-slate-700/60 hover:border-rose-500/50 rounded-xl text-center transition-all group"
                >
                  <div className="w-8 h-8 rounded-full bg-rose-500/20 text-rose-400 flex items-center justify-center mb-1.5 group-hover:scale-110 transition-transform">
                    <Mail size={18} />
                  </div>
                  <span className="text-xs font-medium text-slate-200 group-hover:text-rose-300">Gmail / Email</span>
                </a>

                {/* Facebook */}
                <a
                  href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex flex-col items-center justify-center p-3 bg-slate-800/80 hover:bg-blue-950/40 border border-slate-700/60 hover:border-blue-500/50 rounded-xl text-center transition-all group"
                >
                  <div className="w-8 h-8 rounded-full bg-blue-500/20 text-blue-400 flex items-center justify-center mb-1.5 group-hover:scale-110 transition-transform">
                    <Globe size={18} />
                  </div>
                  <span className="text-xs font-medium text-slate-200 group-hover:text-blue-300">Facebook</span>
                </a>

                {/* Twitter / X */}
                <a
                  href={`https://twitter.com/intent/tweet?url=${encodeURIComponent(shareUrl)}&text=${encodeURIComponent(shareText)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex flex-col items-center justify-center p-3 bg-slate-800/80 hover:bg-slate-700/80 border border-slate-700/60 hover:border-slate-500 rounded-xl text-center transition-all group"
                >
                  <div className="w-8 h-8 rounded-full bg-slate-700 text-slate-200 flex items-center justify-center mb-1.5 group-hover:scale-110 transition-transform font-bold text-xs">
                    𝕏
                  </div>
                  <span className="text-xs font-medium text-slate-200">X (Twitter)</span>
                </a>

                {/* Direct Link */}
                <button
                  onClick={handleCopyLink}
                  className="flex flex-col items-center justify-center p-3 bg-slate-800/80 hover:bg-purple-950/40 border border-slate-700/60 hover:border-purple-500/50 rounded-xl text-center transition-all group cursor-pointer"
                >
                  <div className="w-8 h-8 rounded-full bg-purple-500/20 text-purple-400 flex items-center justify-center mb-1.5 group-hover:scale-110 transition-transform">
                    {copied ? <Check size={18} className="text-emerald-400" /> : <Copy size={18} />}
                  </div>
                  <span className="text-xs font-medium text-slate-200 group-hover:text-purple-300">
                    {copied ? "Copié !" : "Copier le lien"}
                  </span>
                </button>
              </div>

              {/* Direct Link Input Box */}
              <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-2.5 flex items-center justify-between gap-2">
                <input 
                  type="text" 
                  readOnly 
                  value={shareUrl} 
                  className="bg-transparent text-xs text-slate-300 flex-1 outline-none truncate font-mono select-all" 
                />
                <button 
                  onClick={handleCopyLink}
                  className="px-3 py-1.5 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
                >
                  {copied ? <Check size={14} /> : <Copy size={14} />}
                  {copied ? "Lien copié !" : "Copier"}
                </button>
              </div>
            </>
          ) : (
            <>
              {/* Open With Apps / Native Chooser */}
              <button
                onClick={handleNativeOpenWithApps}
                className="w-full flex items-center justify-between p-3.5 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 rounded-xl font-semibold text-sm shadow-lg shadow-blue-500/20 transition-all cursor-pointer active:scale-[0.98]"
              >
                <div className="flex items-center gap-3">
                  <Sparkles size={20} className="text-blue-200" />
                  <div className="text-left">
                    <div>Ouvrir avec vos applications installées</div>
                    <div className="text-[11px] font-normal text-blue-100/80">Chrome, WPS Office, Fichiers, Firefox, Edge, Safari...</div>
                  </div>
                </div>
                <ExternalLink size={18} className="text-blue-200" />
              </button>

              {/* Action Buttons */}
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  onClick={handleOpenDirectlyInTab}
                  className="flex items-center justify-center gap-2 p-3 bg-slate-800 hover:bg-slate-750 border border-slate-700/80 hover:border-slate-600 rounded-xl text-left transition-colors cursor-pointer"
                >
                  <Laptop size={18} className="text-sky-400 shrink-0" />
                  <div>
                    <div className="text-xs font-semibold text-slate-200">Ouvrir dans le navigateur</div>
                    <div className="text-[10px] text-slate-400">Nouvel onglet plein écran</div>
                  </div>
                </button>

                <button
                  onClick={handleDownloadHtmlFile}
                  className="flex items-center justify-center gap-2 p-3 bg-slate-800 hover:bg-slate-750 border border-slate-700/80 hover:border-slate-600 rounded-xl text-left transition-colors cursor-pointer"
                >
                  <Download size={18} className="text-emerald-400 shrink-0" />
                  <div>
                    <div className="text-xs font-semibold text-slate-200">Télécharger le fichier</div>
                    <div className="text-[10px] text-slate-400">Format .html autonome</div>
                  </div>
                </button>
              </div>

              <button
                type="button"
                onClick={handleCreateHtmlDownloadLink}
                className="w-full flex items-center justify-between p-3 bg-emerald-950/50 hover:bg-emerald-900/60 border border-emerald-500/40 rounded-xl text-left transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-2.5">
                  <span className="text-lg">🔗</span>
                  <div>
                    <div className="text-xs font-bold text-emerald-200">Lien de téléchargement direct (.html)</div>
                    <div className="text-[10px] text-emerald-300/80">Partageable sur WhatsApp, Email ou Telegram</div>
                  </div>
                </div>
                <span className="text-xs font-bold text-emerald-300">Créer →</span>
              </button>

              {/* Supported apps info badges */}
              <div className="bg-slate-950/60 border border-slate-800/80 rounded-xl p-3">
                <div className="text-[11px] font-semibold text-slate-400 mb-2 uppercase tracking-wider">
                  Logiciels & Applications compatibles
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <span className="px-2 py-0.5 bg-blue-500/10 border border-blue-500/20 text-blue-300 text-[11px] rounded-md">Google Chrome</span>
                  <span className="px-2 py-0.5 bg-orange-500/10 border border-orange-500/20 text-orange-300 text-[11px] rounded-md">Firefox</span>
                  <span className="px-2 py-0.5 bg-cyan-500/10 border border-cyan-500/20 text-cyan-300 text-[11px] rounded-md">Microsoft Edge</span>
                  <span className="px-2 py-0.5 bg-sky-500/10 border border-sky-500/20 text-sky-300 text-[11px] rounded-md">Safari</span>
                  <span className="px-2 py-0.5 bg-rose-500/10 border border-rose-500/20 text-rose-300 text-[11px] rounded-md">WPS Office</span>
                  <span className="px-2 py-0.5 bg-indigo-500/10 border border-indigo-500/20 text-indigo-300 text-[11px] rounded-md">Gestionnaire de fichiers</span>
                </div>
              </div>
            </>
          )}

        </div>

      </div>
      {downloadLinkModal && (
        <ShareDownloadLinkModal
          isOpen={true}
          onClose={() => setDownloadLinkModal(null)}
          downloadUrl={downloadLinkModal.url}
          filename={downloadLinkModal.filename}
          sizeBytes={downloadLinkModal.sizeBytes}
        />
      )}
    </div>
  );
};
