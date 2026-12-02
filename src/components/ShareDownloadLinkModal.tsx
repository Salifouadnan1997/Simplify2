import React, { useState } from 'react';
import { formatReadableFileSize } from '../utils/shareDownloadLink';

export interface ShareDownloadLinkModalProps {
  isOpen: boolean;
  onClose: () => void;
  downloadUrl: string;
  filename: string;
  sizeBytes?: number;
  title?: string;
}

export const ShareDownloadLinkModal: React.FC<ShareDownloadLinkModalProps> = ({
  isOpen,
  onClose,
  downloadUrl,
  filename,
  sizeBytes = 0,
  title = 'Lien de téléchargement prêt',
}) => {
  const [copied, setCopied] = useState(false);

  if (!isOpen || !downloadUrl) return null;

  const shareText = `Téléchargez "${filename}" directement via ce lien :`;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(downloadUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      const input = document.getElementById('share-download-url-input') as HTMLInputElement | null;
      if (input) {
        input.select();
        document.execCommand('copy');
        setCopied(true);
        setTimeout(() => setCopied(false), 2500);
      }
    }
  };

  const handleNativeShare = async () => {
    if (navigator.share) {
      try {
        await navigator.share({
          title: filename,
          text: shareText,
          url: downloadUrl,
        });
        return;
      } catch (e: any) {
        if (e?.name === 'AbortError') return;
      }
    }
    handleCopy();
  };

  return (
    <div
      className="fixed inset-0 z-[10050] bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-3xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden text-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-3 bg-slate-50">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="text-xl shrink-0">🔗</span>
            <div className="min-w-0">
              <h3 className="text-sm font-extrabold text-slate-900 truncate">{title}</h3>
              <p className="text-[11px] text-slate-500 truncate">
                📄 {filename}{sizeBytes > 0 ? ` • ${formatReadableFileSize(sizeBytes)}` : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-2.5 py-1 rounded-xl bg-slate-200/70 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer shrink-0"
            aria-label="Fermer"
          >
            ✖
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="bg-slate-50 border border-slate-200 rounded-2xl p-2.5 flex items-center gap-2">
            <input
              id="share-download-url-input"
              type="text"
              readOnly
              value={downloadUrl}
              className="flex-1 bg-transparent text-xs font-mono text-slate-700 outline-none select-all truncate"
            />
            <button
              type="button"
              onClick={handleCopy}
              className="px-3 py-1.5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold cursor-pointer shrink-0"
            >
              {copied ? '✅ Copié' : '📋 Copier'}
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={handleNativeShare}
              className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-2xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
            >
              <span>📲</span>
              <span>Partager</span>
            </button>
            <a
              href={`https://api.whatsapp.com/send?text=${encodeURIComponent(`${shareText}\n${downloadUrl}`)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
            >
              <span>💬</span>
              <span>WhatsApp</span>
            </a>
          </div>

          <a
            href={downloadUrl}
            download={filename}
            className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-2xl bg-blue-50 hover:bg-blue-100 border border-blue-200 text-blue-800 text-xs font-extrabold"
          >
            <span>⬇️</span>
            <span>Tester le téléchargement direct</span>
          </a>
        </div>
      </div>
    </div>
  );
};
