import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { 
  Download, 
  X, 
  Layers, 
  FileText, 
  Image as ImageIcon, 
  Sparkles, 
  Eye, 
  Check, 
  Layout, 
  Crop, 
  Maximize2,
  Box,
  Palette
} from 'lucide-react';

export type ExportScope = 'card-only' | 'full-format';
export type ExportBackgroundMode = 'with-bg' | 'without-bg';
export type ExportFileFormat = 'png' | 'jpg' | 'pdf' | 'svg';

export interface ExportModalOptions {
  scope: ExportScope;
  backgroundMode: ExportBackgroundMode;
  fileFormat: ExportFileFormat;
  jpgQuality?: number;
  selectedElementId?: string | null;
}

interface ExportCardModalProps {
  isOpen: boolean;
  onClose: () => void;
  onExport: (options: ExportModalOptions) => Promise<void>;
  documentName: string;
  isExporting: boolean;
  progressText?: string | null;
  hasSelectedElement?: boolean;
  selectedElementName?: string;
  selectedElementId?: string | null;
  formatDimensions?: { width: number; height: number; name?: string };
}

export function ExportCardModal({
  isOpen,
  onClose,
  onExport,
  documentName,
  isExporting,
  progressText,
  hasSelectedElement = false,
  selectedElementName,
  selectedElementId = null,
  formatDimensions
}: ExportCardModalProps) {
  const { t } = useTranslation();
  const resolvedElementName = selectedElementName || t('exportCardModal.defaultElementName');
  const resolvedDimensions = formatDimensions || { width: 800, height: 1122, name: t('exportCardModal.defaultFormatName') };

  const [scope, setScope] = useState<ExportScope>('full-format');
  const [backgroundMode, setBackgroundMode] = useState<ExportBackgroundMode>('with-bg');
  const [fileFormat, setFileFormat] = useState<ExportFileFormat>('png');
  const [jpgQuality, setJpgQuality] = useState<number>(0.95);

  if (!isOpen) return null;

  const handleStartExport = async () => {
    await onExport({
      scope,
      backgroundMode,
      fileFormat,
      jpgQuality,
      selectedElementId: scope === 'card-only' ? selectedElementId : null
    });
  };

  return (
    <div className="fixed inset-0 z-[99999] flex items-center justify-center p-4 bg-slate-900/70 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-xl w-full overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-blue-600/30 border border-blue-400/40 flex items-center justify-center text-blue-400">
              <Download size={20} />
            </div>
            <div>
              <h3 className="text-base font-bold">{t('exportCardModal.title')}</h3>
              <p className="text-xs text-slate-400 font-medium">
                {documentName}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            disabled={isExporting}
            className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-6 overflow-y-auto space-y-6 flex-1 custom-scrollbar">
          {/* SECTION 1: Périmètre de téléchargement */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-xs font-extrabold uppercase tracking-wider text-slate-700 flex items-center gap-2">
                <span className="w-5 h-5 rounded-full bg-blue-100 text-blue-700 flex items-center justify-center text-[11px] font-bold">1</span>
                {t('exportCardModal.scopeHeading')}
              </label>
              <span className="text-[11px] text-slate-500 font-medium">{t('exportCardModal.scopeQuestion')}</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* Option: Carte / Bannière Uniquement */}
              <button
                type="button"
                onClick={() => setScope('card-only')}
                className={`p-3.5 rounded-xl border-2 text-left transition-all cursor-pointer relative flex flex-col justify-between ${
                  scope === 'card-only'
                    ? 'border-blue-600 bg-blue-50/50 shadow-sm'
                    : 'border-slate-200 hover:border-slate-300 bg-white'
                }`}
              >
                {scope === 'card-only' && (
                  <span className="absolute top-3 right-3 w-5 h-5 rounded-full bg-blue-600 text-white flex items-center justify-center text-[10px]">
                    <Check size={12} />
                  </span>
                )}
                <div>
                  <div className="flex items-center gap-2 mb-1.5 text-blue-700 font-bold text-sm">
                    <Crop size={18} />
                    <span>{t('exportCardModal.cardOnlyTitle')}</span>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    {hasSelectedElement
                      ? t('exportCardModal.cardOnlyDescSelected', { name: resolvedElementName })
                      : t('exportCardModal.cardOnlyDescDefault')}
                  </p>
                </div>
                <div className="mt-3 pt-2 border-t border-slate-200/60 flex items-center gap-1.5 text-[10px] font-bold text-blue-600">
                  <Sparkles size={12} />
                  <span>{t('exportCardModal.cardOnlyHint')}</span>
                </div>
              </button>

              {/* Option: Format / Page Complète */}
              <button
                type="button"
                onClick={() => setScope('full-format')}
                className={`p-3.5 rounded-xl border-2 text-left transition-all cursor-pointer relative flex flex-col justify-between ${
                  scope === 'full-format'
                    ? 'border-blue-600 bg-blue-50/50 shadow-sm'
                    : 'border-slate-200 hover:border-slate-300 bg-white'
                }`}
              >
                {scope === 'full-format' && (
                  <span className="absolute top-3 right-3 w-5 h-5 rounded-full bg-blue-600 text-white flex items-center justify-center text-[10px]">
                    <Check size={12} />
                  </span>
                )}
                <div>
                  <div className="flex items-center gap-2 mb-1.5 text-slate-900 font-bold text-sm">
                    <Maximize2 size={18} />
                    <span>{t('exportCardModal.fullFormatTitle')}</span>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    {t('exportCardModal.fullFormatDesc', { width: resolvedDimensions.width, height: resolvedDimensions.height })}
                  </p>
                </div>
                <div className="mt-3 pt-2 border-t border-slate-200/60 flex items-center gap-1.5 text-[10px] font-bold text-slate-500">
                  <Layout size={12} />
                  <span>{t('exportCardModal.fullFormatHint')}</span>
                </div>
              </button>
            </div>
          </div>

          {/* SECTION 2: Arrière-plan */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-xs font-extrabold uppercase tracking-wider text-slate-700 flex items-center gap-2">
                <span className="w-5 h-5 rounded-full bg-blue-100 text-blue-700 flex items-center justify-center text-[11px] font-bold">2</span>
                {t('exportCardModal.bgHeading')}
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* Avec Arrière-plan */}
              <button
                type="button"
                onClick={() => setBackgroundMode('with-bg')}
                className={`p-3 rounded-xl border text-left transition-all cursor-pointer flex items-center gap-3 ${
                  backgroundMode === 'with-bg'
                    ? 'border-blue-600 bg-blue-50/40 text-blue-900 font-bold ring-1 ring-blue-500'
                    : 'border-slate-200 hover:border-slate-300 bg-white text-slate-700'
                }`}
              >
                <div className="w-9 h-9 rounded-lg bg-slate-100 border border-slate-300 flex items-center justify-center text-slate-700 shrink-0">
                  <Palette size={18} />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="text-xs font-bold">{t('exportCardModal.withBgTitle')}</div>
                  <div className="text-[10px] text-slate-500 font-normal truncate">{t('exportCardModal.withBgDesc')}</div>
                </div>
                {backgroundMode === 'with-bg' && <Check size={16} className="text-blue-600 shrink-0" />}
              </button>

              {/* Sans Arrière-plan (Transparent) */}
              <button
                type="button"
                onClick={() => {
                  setBackgroundMode('without-bg');
                  if (fileFormat === 'jpg') setFileFormat('png');
                }}
                className={`p-3 rounded-xl border text-left transition-all cursor-pointer flex items-center gap-3 ${
                  backgroundMode === 'without-bg'
                    ? 'border-blue-600 bg-blue-50/40 text-blue-900 font-bold ring-1 ring-blue-500'
                    : 'border-slate-200 hover:border-slate-300 bg-white text-slate-700'
                }`}
              >
                <div 
                  className="w-9 h-9 rounded-lg border border-slate-300 flex items-center justify-center text-slate-700 shrink-0"
                  style={{ background: 'radial-gradient(#94a3b8 1px, transparent 1px) 0 0/6px 6px, #ffffff' }}
                >
                  <Layers size={18} className="text-slate-600" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="text-xs font-bold">{t('exportCardModal.withoutBgTitle')}</div>
                  <div className="text-[10px] text-slate-500 font-normal truncate">{t('exportCardModal.withoutBgDesc')}</div>
                </div>
                {backgroundMode === 'without-bg' && <Check size={16} className="text-blue-600 shrink-0" />}
              </button>
            </div>
          </div>

          {/* SECTION 3: Format de Fichier */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-xs font-extrabold uppercase tracking-wider text-slate-700 flex items-center gap-2">
                <span className="w-5 h-5 rounded-full bg-blue-100 text-blue-700 flex items-center justify-center text-[11px] font-bold">3</span>
                {t('exportCardModal.fileFormatHeading')}
              </label>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {/* PNG */}
              <button
                type="button"
                onClick={() => setFileFormat('png')}
                className={`p-3 rounded-xl border text-center transition-all cursor-pointer flex flex-col items-center justify-center gap-1.5 ${
                  fileFormat === 'png'
                    ? 'border-blue-600 bg-blue-50/50 text-blue-900 font-bold ring-1 ring-blue-500'
                    : 'border-slate-200 hover:border-slate-300 bg-white text-slate-700'
                }`}
              >
                <ImageIcon size={20} className={fileFormat === 'png' ? 'text-blue-600' : 'text-slate-500'} />
                <div className="text-xs font-bold">{t('exportCardModal.pngLabel')}</div>
                <div className="text-[9px] text-slate-500 font-medium">{t('exportCardModal.pngDesc')}</div>
              </button>

              {/* JPG */}
              <button
                type="button"
                disabled={backgroundMode === 'without-bg'}
                onClick={() => setFileFormat('jpg')}
                className={`p-3 rounded-xl border text-center transition-all flex flex-col items-center justify-center gap-1.5 ${
                  backgroundMode === 'without-bg'
                    ? 'opacity-40 cursor-not-allowed bg-slate-50 border-slate-200'
                    : fileFormat === 'jpg'
                    ? 'border-blue-600 bg-blue-50/50 text-blue-900 font-bold ring-1 ring-blue-500 cursor-pointer'
                    : 'border-slate-200 hover:border-slate-300 bg-white text-slate-700 cursor-pointer'
                }`}
                title={backgroundMode === 'without-bg' ? t('exportCardModal.jpgNoTransparency') : ''}
              >
                <ImageIcon size={20} className={fileFormat === 'jpg' ? 'text-orange-500' : 'text-slate-500'} />
                <div className="text-xs font-bold">{t('exportCardModal.jpgLabel')}</div>
                <div className="text-[9px] text-slate-500 font-medium">{t('exportCardModal.jpgDesc')}</div>
              </button>

              {/* PDF */}
              <button
                type="button"
                onClick={() => setFileFormat('pdf')}
                className={`p-3 rounded-xl border text-center transition-all cursor-pointer flex flex-col items-center justify-center gap-1.5 ${
                  fileFormat === 'pdf'
                    ? 'border-blue-600 bg-blue-50/50 text-blue-900 font-bold ring-1 ring-blue-500'
                    : 'border-slate-200 hover:border-slate-300 bg-white text-slate-700'
                }`}
              >
                <FileText size={20} className={fileFormat === 'pdf' ? 'text-rose-600' : 'text-slate-500'} />
                <div className="text-xs font-bold">{t('exportCardModal.pdfLabel')}</div>
                <div className="text-[9px] text-slate-500 font-medium">{t('exportCardModal.pdfDesc')}</div>
              </button>

              {/* SVG */}
              <button
                type="button"
                onClick={() => setFileFormat('svg')}
                className={`p-3 rounded-xl border text-center transition-all cursor-pointer flex flex-col items-center justify-center gap-1.5 ${
                  fileFormat === 'svg'
                    ? 'border-blue-600 bg-blue-50/50 text-blue-900 font-bold ring-1 ring-blue-500'
                    : 'border-slate-200 hover:border-slate-300 bg-white text-slate-700'
                }`}
              >
                <Sparkles size={20} className={fileFormat === 'svg' ? 'text-violet-600' : 'text-slate-500'} />
                <div className="text-xs font-bold">{t('exportCardModal.svgLabel')}</div>
                <div className="text-[9px] text-slate-500 font-medium">{t('exportCardModal.svgDesc')}</div>
              </button>
            </div>

            {/* JPG Quality Slider */}
            {fileFormat === 'jpg' && (
              <div className="mt-3 p-3 bg-slate-50 rounded-xl border border-slate-200/80 flex items-center justify-between gap-4">
                <div className="text-xs text-slate-600 font-semibold">{t('exportCardModal.jpgQualityLabel')}</div>
                <div className="flex items-center gap-3 flex-1 max-w-xs">
                  <input
                    type="range"
                    min="0.6"
                    max="1.0"
                    step="0.05"
                    value={jpgQuality}
                    onChange={(e) => setJpgQuality(parseFloat(e.target.value))}
                    className="w-full accent-blue-600"
                  />
                  <span className="text-xs font-mono font-bold text-slate-800 w-10 text-right">
                    {Math.round(jpgQuality * 100)}%
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Footer Actions */}
        <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex items-center justify-between shrink-0">
          <button
            type="button"
            onClick={onClose}
            disabled={isExporting}
            className="px-4 py-2.5 rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-100 font-semibold text-xs transition-colors cursor-pointer"
          >
            {t('exportCardModal.cancel')}
          </button>

          <button
            type="button"
            onClick={handleStartExport}
            disabled={isExporting}
            className="px-6 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs shadow-md shadow-blue-600/20 flex items-center gap-2 transition-all cursor-pointer"
          >
            {isExporting ? (
              <>
                <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                <span>{progressText || t('exportCardModal.generating')}</span>
              </>
            ) : (
              <>
                <Download size={16} />
                <span>
                  {scope === 'card-only'
                    ? t('exportCardModal.downloadCard', { format: fileFormat.toUpperCase() })
                    : t('exportCardModal.downloadFormat', { format: fileFormat.toUpperCase() })}
                </span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
