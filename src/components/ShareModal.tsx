import React, { useState } from 'react';
import { 
  X, Check, Copy, Share2, Send, MessageCircle, 
  ExternalLink, Mail, MessageSquare, Globe, Sparkles
} from 'lucide-react';
import { useTranslation } from 'react-i18next';

interface ShareModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  docId?: string;
  customUrl?: string;
  description?: string;
}

export const ShareModal: React.FC<ShareModalProps> = ({
  isOpen,
  onClose,
  title,
  docId,
  customUrl,
  description
}) => {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);

  if (!isOpen) return null;

  // Build the shareable URL
  const getShareUrl = () => {
    if (customUrl) return customUrl;
    try {
      const url = new URL(window.location.origin + window.location.pathname);
      if (docId) {
        url.searchParams.set("docId", docId);
      }
      return url.toString();
    } catch {
      return window.location.href;
    }
  };

  const resolvedTitle = title || t("share.defaultDocTitle");
  const resolvedDescription = description || t("share.defaultDescription");
  const shareUrl = getShareUrl();
  const shareText = `${resolvedTitle} - ${resolvedDescription}`;
  const encodedUrl = encodeURIComponent(shareUrl);
  const encodedText = encodeURIComponent(shareText);
  const encodedTitle = encodeURIComponent(resolvedTitle);

  // Handle Native Share Sheet (WhatsApp, Facebook, Gmail, etc. provided natively by Android/iOS/Mac/Windows)
  const handleNativeShare = async () => {
    if (navigator.share) {
      try {
        await navigator.share({
          title: resolvedTitle,
          text: shareText,
          url: shareUrl
        });
      } catch (err: any) {
        if (err.name !== "AbortError") {
          console.warn("Native share error:", err);
        }
      }
    } else {
      handleCopy();
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // Fallback
      const textArea = document.createElement("textarea");
      textArea.value = shareUrl;
      document.body.appendChild(textArea);
      textArea.select();
      document.execCommand("copy");
      document.body.removeChild(textArea);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    }
  };

  const shareTargets = [
    {
      id: "whatsapp",
      name: "WhatsApp",
      description: t("share.whatsappDesc"),
      color: "bg-[#25D366] hover:bg-[#20bd5a] text-white shadow-emerald-950/20",
      iconBg: "bg-white/20",
      url: `https://api.whatsapp.com/send?text=${encodedText}%20${encodedUrl}`,
      badge: t("pricing.popular")
    },
    {
      id: "facebook",
      name: "Facebook",
      description: t("share.facebookDesc"),
      color: "bg-[#1877F2] hover:bg-[#166fe5] text-white shadow-blue-950/20",
      iconBg: "bg-white/20",
      url: `https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}&quote=${encodedText}`
    },
    {
      id: "telegram",
      name: "Telegram",
      description: t("share.telegramDesc"),
      color: "bg-[#229ED9] hover:bg-[#1f8ec3] text-white shadow-sky-950/20",
      iconBg: "bg-white/20",
      url: `https://t.me/share/url?url=${encodedUrl}&text=${encodedText}`
    },
    {
      id: "twitter",
      name: "X (Twitter)",
      description: t("share.twitterDesc"),
      color: "bg-black hover:bg-slate-800 text-white shadow-slate-950/20",
      iconBg: "bg-white/20",
      url: `https://twitter.com/intent/tweet?text=${encodedText}&url=${encodedUrl}`
    },
    {
      id: "linkedin",
      name: "LinkedIn",
      description: t("share.linkedinDesc"),
      color: "bg-[#0A66C2] hover:bg-[#0855a3] text-white shadow-blue-950/20",
      iconBg: "bg-white/20",
      url: `https://www.linkedin.com/sharing/share-offsite/?url=${encodedUrl}`
    },
    {
      id: "email",
      name: t("share.emailName"),
      description: t("share.emailDesc"),
      color: "bg-slate-700 hover:bg-slate-800 text-white shadow-slate-950/20",
      iconBg: "bg-white/20",
      url: `mailto:?subject=${encodedTitle}&body=${encodedText}%0A%0A${encodedUrl}`
    }
  ];

  return (
    <div 
      className="fixed inset-0 z-[99999] bg-slate-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div 
        className="bg-white dark:bg-slate-900 w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden animate-in slide-in-from-bottom-6 sm:zoom-in-95 duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 sm:px-6 pt-5 pb-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-2xl bg-blue-50 dark:bg-blue-900/40 text-blue-600 dark:text-blue-400 flex items-center justify-center shadow-xs">
              <Share2 size={20} />
            </div>
            <div>
              <h3 className="text-base sm:text-lg font-black text-slate-800 dark:text-slate-100">
                {t("share.modalTitle")}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 font-medium truncate max-w-[240px] sm:max-w-xs">
                {title || t("documents.untitledDoc")}
              </p>
            </div>
          </div>
          <button 
            type="button"
            onClick={onClose}
            title={t("common.close")}
            aria-label={t("common.close")}
            className="p-2 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X size={20} />
          </button>
        </div>

        {/* Body Content */}
        <div className="p-5 sm:p-6 space-y-5 max-h-[80vh] overflow-y-auto custom-scrollbar">

          {/* Quick Native Share Button (On supported devices) */}
          {typeof navigator !== "undefined" && typeof navigator.share === "function" && (
            <button
              type="button"
              onClick={handleNativeShare}
              className="w-full py-3 px-4 rounded-2xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white font-bold text-sm shadow-md hover:shadow-lg flex items-center justify-between transition-all cursor-pointer group"
            >
              <div className="flex items-center space-x-3">
                <div className="w-8 h-8 rounded-xl bg-white/20 flex items-center justify-center">
                  <Share2 size={16} />
                </div>
                <div className="text-left">
                  <div className="text-sm font-black">{t("share.nativeShareTitle")}</div>
                  <div className="text-[11px] text-white/80 font-normal">{t("share.nativeShareSubtitle")}</div>
                </div>
              </div>
              <ExternalLink size={16} className="text-white/80 group-hover:translate-x-0.5 transition-transform" />
            </button>
          )}

          {/* Social / Messaging Apps Grid */}
          <div>
            <label className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400 dark:text-slate-400 block mb-3">
              {t("share.shareDirectlyOn")}
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {shareTargets.map((target) => (
                <a
                  key={target.id}
                  href={target.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => {
                    // Small delay to allow window to open before closing
                    setTimeout(onClose, 500);
                  }}
                  className={`flex flex-col p-3 rounded-2xl ${target.color} shadow-xs transition-all hover:scale-[1.02] active:scale-[0.98] cursor-pointer group relative overflow-hidden`}
                >
                  <div className="flex items-center justify-between mb-2">
                    <div className={`w-8 h-8 rounded-xl ${target.iconBg} flex items-center justify-center backdrop-blur-xs font-bold text-sm`}>
                      {target.id === "whatsapp" && <MessageCircle size={17} />}
                      {target.id === "facebook" && <Globe size={17} />}
                      {target.id === "telegram" && <Send size={16} />}
                      {target.id === "twitter" && <span className="font-black text-xs">𝕏</span>}
                      {target.id === "linkedin" && <span className="font-black text-xs">in</span>}
                      {target.id === "email" && <Mail size={16} />}
                    </div>
                    {target.badge && (
                      <span className="text-[9px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded-full bg-white text-emerald-700 shadow-2xs">
                        {target.badge}
                      </span>
                    )}
                  </div>
                  <div className="text-xs font-extrabold">{target.name}</div>
                  <div className="text-[10px] text-white/80 font-normal truncate">
                    {target.description}
                  </div>
                </a>
              ))}
            </div>
          </div>

          {/* Direct Link Copy Box */}
          <div>
            <label className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400 dark:text-slate-400 block mb-2">
              {t("share.directCollabLink")}
            </label>
            <div className="flex items-center p-1.5 bg-slate-50 dark:bg-slate-800/80 rounded-2xl border border-slate-200 dark:border-slate-700 focus-within:border-blue-500 transition-colors">
              <input
                type="text"
                readOnly
                value={shareUrl}
                className="flex-1 bg-transparent px-3 text-xs text-slate-700 dark:text-slate-200 outline-none truncate font-mono"
              />
              <button
                type="button"
                onClick={handleCopy}
                className="px-4 h-9 rounded-xs text-xs font-bold transition-all flex items-center space-x-1.5 shrink-0 cursor-pointer shadow-[0_1px_3px_rgba(0,0,0,0.12)] border border-black bg-white hover:bg-black text-black hover:text-white"
              >
                {copied ? (
                  <>
                    <Check size={14} />
                    <span>{t("common.copied")}</span>
                  </>
                ) : (
                  <>
                    <Copy size={14} />
                    <span>{t("share.copyLink")}</span>
                  </>
                )}
              </button>
            </div>
            {copied && (
              <p className="mt-1.5 text-[11px] text-emerald-600 dark:text-emerald-400 font-bold flex items-center space-x-1 animate-in fade-in">
                <Check size={12} />
                <span>{t("share.copiedSuccess")}</span>
              </p>
            )}
          </div>

        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 bg-[#f0f6ff] border-t border-blue-200/80 flex items-center justify-between text-xs text-slate-700 button-section">
          <span className="flex items-center space-x-1.5">
            <Sparkles size={13} className="text-black" />
            <span>{t("share.realtimeCollabFooter")}</span>
          </span>
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-4 rounded-xs border border-black bg-white hover:bg-black text-black hover:text-white text-xs font-bold transition-colors cursor-pointer shadow-[0_1px_3px_rgba(0,0,0,0.12)]"
          >
            {t("common.close")}
          </button>
        </div>
      </div>
    </div>
  );
};
