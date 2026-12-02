import React, { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { Download, ChevronDown, FileText, Image as ImageIcon, FileCode, File, X, Sheet as ExcelIcon, Sparkles, Layers, Box } from 'lucide-react';

export type ExportFormat =
  | 'pdf'
  | 'png-current'
  | 'png-all'
  | 'png-transparent'
  | 'jpg-current'
  | 'jpg-all'
  | 'html-flipbook'
  | 'docx'
  | 'txt'
  | 'excel'
  | 'elements-pack'
  | 'element-selected'
  | 'custom-card-modal';

interface ExportMenuProps {
  onExport: (format: ExportFormat, options?: any) => Promise<void>;
  onOpenCustomExportModal?: () => void;
  onCancelExport?: () => void;
  isExporting: boolean;
  progressText: string | null;
  documentName: string;
  hasSelectedElement?: boolean;
  selectedElementName?: string;
  totalElementsCount?: number;
}

export function ExportMenu({
  onExport,
  onOpenCustomExportModal,
  onCancelExport,
  isExporting,
  progressText,
  documentName,
  hasSelectedElement = false,
  selectedElementName,
  totalElementsCount = 0
}: ExportMenuProps) {
  const { t } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [showOptions, setShowOptions] = useState<ExportFormat | null>(null);
  const [deliveryMode, setDeliveryMode] = useState<'download' | 'link'>('download');
  const [jpgQuality, setJpgQuality] = useState(0.9);
  const [previewBgMode, setPreviewBgMode] = useState<'with-bg' | 'transparent'>('with-bg');
  const [pagePreviewMeta, setPagePreviewMeta] = useState<{
    pageBg: string;
    shapeFill: string;
    shapeBorder: string;
    labelText: string;
  }>({
    pageBg: '#ffffff',
    shapeFill: '#22c55e',
    shapeBorder: '#0f172a',
    labelText: documentName || 'Design',
  });
  const menuRef = useRef<HTMLDivElement>(null);

  const effectiveSelectedName = selectedElementName || t('exportMenu.selectedElement');

  useEffect(() => {
    if (!showOptions) return;
    try {
      const pageEl = document.querySelector('.document-page') as HTMLElement | null;
      const computedPageBg = pageEl
        ? window.getComputedStyle(pageEl).backgroundColor || '#ffffff'
        : '#ffffff';
      const shapeEl = pageEl?.querySelector('[data-element-id]') as HTMLElement | null;
      let shapeFill = '#3b82f6';
      let shapeBorder = '#0f172a';
      let labelText = (documentName || 'Design').slice(0, 18);
      if (shapeEl) {
        const innerBox = shapeEl.querySelector('div') as HTMLElement | null;
        if (innerBox) {
          const cs = window.getComputedStyle(innerBox);
          if (cs.backgroundColor && cs.backgroundColor !== 'rgba(0, 0, 0, 0)' && cs.backgroundColor !== 'transparent') {
            shapeFill = cs.backgroundColor;
          }
          if (cs.borderColor && cs.borderColor !== 'rgba(0, 0, 0, 0)') {
            shapeBorder = cs.borderColor;
          }
        }
        const txt = (shapeEl.innerText || '').trim();
        if (txt) labelText = txt.slice(0, 18);
      }
      setPagePreviewMeta({
        pageBg: computedPageBg === 'rgba(0, 0, 0, 0)' ? '#ffffff' : computedPageBg,
        shapeFill,
        shapeBorder,
        labelText,
      });
    } catch {
      // Keep default preview metadata
    }
  }, [showOptions, documentName]);

  // Close on outside click
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      const target = event.target as Element;
      if (menuRef.current && !menuRef.current.contains(target) && (typeof target.closest !== "function" || !target.closest('.export-menu-dropdown'))) {
        setIsOpen(false);
        setShowOptions(null);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleSelect = (format: ExportFormat, skipOptions = false) => {
    if ((format.startsWith('jpg') || format.startsWith('png')) && !format.includes('-') && !skipOptions) {
      return;
    }
    setIsOpen(false);
    setShowOptions(null);

    const options: Record<string, any> = {};
    if (format.startsWith('jpg')) {
      options.quality = jpgQuality;
    }
    if (deliveryMode === 'link') {
      options.shareAsLink = true;
    }

    onExport(format, Object.keys(options).length > 0 ? options : undefined);
  };

  return (
    <>
      <div className="relative" ref={menuRef}>
        <button
          ref={buttonRef}
          onClick={() => {
            if (!isOpen && buttonRef.current) {
              setRect(buttonRef.current.getBoundingClientRect());
            }
            setIsOpen(!isOpen);
          }}
          disabled={isExporting}
          className={`flex items-center gap-1.5 px-3.5 h-9 bg-white text-black hover:bg-black hover:text-white border border-black cursor-pointer rounded-xs transition-colors text-xs font-bold shadow-[0_1px_3px_rgba(0,0,0,0.12)] ${isExporting ? 'opacity-50 cursor-not-allowed' : ''}`}
          title={t('exportMenu.buttonTitle')}
        >
          <Download size={15} />
          <span className="hidden sm:inline">{t('exportMenu.buttonFull')}</span>
          <span className="inline sm:hidden">{t('exportMenu.buttonShort')}</span>
          <ChevronDown size={14} className={`transition-transform ms-1 ${isOpen ? 'rotate-180' : ''}`} />
        </button>

        {isOpen && rect && createPortal(
          <div
            className="fixed z-[99999] export-menu-dropdown"
            style={{
              top: rect.bottom + 8,
              right: window.innerWidth - rect.right,
            }}
          >
            <div className="relative">
              {isOpen && !showOptions && (
                <div className="absolute right-0 top-0 mt-0 w-56 bg-white rounded-xl shadow-2xl border border-slate-200 py-1.5 z-[999] overflow-hidden flex flex-col max-h-[380px] animate-in slide-in-from-top-2 duration-200">
                  <div className="px-3 py-2 border-b border-slate-100 flex items-center justify-between shrink-0 bg-slate-50/70">
                    <h4 className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                      {t('exportMenu.header')}
                    </h4>
                    <button onClick={() => setIsOpen(false)} className="sm:hidden text-slate-400 p-1 bg-slate-100 rounded-full">
                      <X size={14} />
                    </button>
                  </div>

                  {/* Delivery mode: Local file vs Shareable direct download link */}
                  <div className="px-2 pt-1.5 pb-1 border-b border-slate-100 bg-white shrink-0">
                    <div className="grid grid-cols-2 gap-1 p-0.5 rounded-lg bg-slate-100">
                      <button
                        type="button"
                        onClick={() => setDeliveryMode('download')}
                        className={`py-1 px-1.5 rounded-md text-[10px] font-bold cursor-pointer transition-colors ${
                          deliveryMode === 'download'
                            ? 'bg-white text-slate-900 shadow-2xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        ⬇️ Fichier
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeliveryMode('link')}
                        className={`py-1 px-1.5 rounded-md text-[10px] font-bold cursor-pointer transition-colors ${
                          deliveryMode === 'link'
                            ? 'bg-blue-600 text-white shadow-2xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        🔗 Lien direct
                      </button>
                    </div>
                  </div>

                  <div className="overflow-y-auto flex-1 p-1.5 space-y-0.5 custom-scrollbar">
                    {/* Custom Card / Banner */}
                    <div className="p-1 space-y-1">
                      <button
                        type="button"
                        onClick={() => {
                          setIsOpen(false);
                          if (onOpenCustomExportModal) {
                            onOpenCustomExportModal();
                          } else {
                            handleSelect('custom-card-modal');
                          }
                        }}
                        className="w-full flex items-center px-2.5 py-2 bg-gradient-to-r from-blue-50 to-indigo-50 hover:from-blue-100 hover:to-indigo-100 rounded-lg text-start group transition-all border border-blue-200 cursor-pointer shadow-xs"
                      >
                        <div className="w-7 h-7 rounded-lg bg-blue-600 text-white flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform shadow-xs">
                          <Sparkles size={15} />
                        </div>
                        <div className="ms-2.5 flex-1 min-w-0">
                          <div className="text-[11px] font-extrabold text-blue-900 group-hover:text-blue-950 flex items-center gap-1">
                            <span>{t('exportMenu.customCard')}</span>
                          </div>
                          <div className="text-[9px] text-blue-600/80 font-medium truncate">
                            {t('exportMenu.customCardDesc')}
                          </div>
                        </div>
                      </button>

                      {/* Direct transparent PNG */}
                      <button
                        type="button"
                        onClick={() => {
                          handleSelect('png-transparent');
                        }}
                        className="w-full flex items-center px-2.5 py-1.5 bg-purple-50 hover:bg-purple-100 rounded-lg text-start group transition-all border border-purple-200 cursor-pointer"
                        title={t('exportMenu.pngTransparentTitle')}
                      >
                        <div
                          className="w-6 h-6 rounded-md border border-purple-300 flex items-center justify-center text-purple-700 shrink-0"
                          style={{ background: 'radial-gradient(#a855f7 1px, transparent 1px) 0 0/4px 4px, #faf5ff' }}
                        >
                          <Layers size={13} />
                        </div>
                        <div className="ms-2 flex-1 min-w-0">
                          <div className="text-[10px] font-bold text-purple-900 flex items-center gap-1 flex-wrap">
                            <span>{t('exportMenu.pngTransparent')}</span>
                            <span className="text-[8px] bg-purple-200 text-purple-800 px-1 py-0.2 rounded font-bold">
                              {t('exportMenu.transparentBadge')}
                            </span>
                          </div>
                        </div>
                      </button>
                    </div>

                    <div className="px-2 pt-1.5 pb-0.5">
                      <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">
                        {t('exportMenu.sectionDocument')}
                      </span>
                    </div>
                    <button onClick={() => handleSelect('pdf')} className="w-full flex items-center px-2 py-1.5 hover:bg-rose-50 rounded-lg text-start group transition-all border border-transparent hover:border-rose-100 cursor-pointer">
                      <div className="w-6 h-6 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center shrink-0 group-hover:scale-110 transition-transform">
                        <FileText size={14} />
                      </div>
                      <div className="ms-2.5 flex-1">
                        <div className="text-[11px] font-bold text-slate-800 group-hover:text-rose-700">
                          {t('exportMenu.pdf')}
                        </div>
                        <div className="text-[9px] text-slate-400">{t('exportMenu.pdfDesc')}</div>
                      </div>
                    </button>

                    <button onClick={() => handleSelect('html-flipbook')} className="w-full flex items-center px-2 py-1.5 hover:bg-indigo-50 rounded-lg text-start group transition-all border border-transparent hover:border-indigo-100 cursor-pointer">
                      <div className="w-6 h-6 rounded-full bg-indigo-100 text-indigo-600 flex items-center justify-center shrink-0 group-hover:scale-110 transition-transform">
                        <FileCode size={14} />
                      </div>
                      <div className="ms-2.5 flex-1">
                        <div className="text-[11px] font-bold text-slate-800 group-hover:text-indigo-700">
                          {t('exportMenu.flipbook')}
                        </div>
                        <div className="text-[9px] text-slate-400">{t('exportMenu.flipbookDesc')}</div>
                      </div>
                    </button>

                    <div className="px-2 pt-2 pb-0.5">
                      <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">
                        {t('exportMenu.sectionElements')}
                      </span>
                    </div>

                    <button onClick={() => handleSelect('elements-pack')} className="w-full flex items-center px-2 py-1.5 hover:bg-violet-50 rounded-lg text-start group transition-all border border-transparent hover:border-violet-100 cursor-pointer">
                      <div className="w-6 h-6 rounded-full bg-violet-100 text-violet-600 flex items-center justify-center shrink-0 group-hover:scale-110 transition-transform">
                        <Layers size={14} />
                      </div>
                      <div className="ms-2.5 flex-1">
                        <div className="text-[11px] font-bold text-slate-800 group-hover:text-violet-700 flex items-center justify-between">
                          <span>{t('exportMenu.elementsPack')}</span>
                          {totalElementsCount > 0 && (
                            <span className="text-[9px] font-mono font-bold bg-violet-100 text-violet-700 px-1.5 py-0.2 rounded-full">
                              {totalElementsCount}
                            </span>
                          )}
                        </div>
                        <div className="text-[9px] text-slate-400">{t('exportMenu.elementsPackDesc')}</div>
                      </div>
                    </button>

                    <button
                      onClick={() => handleSelect('element-selected')}
                      disabled={!hasSelectedElement}
                      className={`w-full flex items-center px-2 py-1.5 rounded-lg text-start group transition-all border border-transparent ${hasSelectedElement ? 'hover:bg-amber-50 hover:border-amber-100 cursor-pointer' : 'opacity-50 cursor-not-allowed bg-slate-50'}`}
                    >
                      <div className="w-6 h-6 rounded-full bg-amber-100 text-amber-600 flex items-center justify-center shrink-0 group-hover:scale-110 transition-transform">
                        <Box size={14} />
                      </div>
                      <div className="ms-2.5 flex-1">
                        <div className="text-[11px] font-bold text-slate-800 group-hover:text-amber-700">
                          {t('exportMenu.selectedElement')}
                        </div>
                        <div className="text-[9px] text-slate-400">
                          {hasSelectedElement ? `${effectiveSelectedName} (PNG/SVG)` : t('exportMenu.selectAnElement')}
                        </div>
                      </div>
                    </button>

                    <div className="px-2 pt-2 pb-0.5">
                      <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">
                        {t('exportMenu.sectionImages')}
                      </span>
                    </div>
                    <button onClick={() => setShowOptions('png-all')} className="w-full flex items-center px-2 py-1.5 hover:bg-blue-50 rounded-lg text-start group transition-all border border-transparent hover:border-blue-100 cursor-pointer">
                      <div className="w-6 h-6 rounded-full bg-blue-100 text-blue-600 flex items-center justify-center shrink-0 group-hover:scale-110 transition-transform">
                        <ImageIcon size={14} />
                      </div>
                      <div className="ms-2.5 flex-1">
                        <div className="text-[11px] font-bold text-slate-800 group-hover:text-blue-700">
                          {t('exportMenu.pngImages')}
                        </div>
                        <div className="text-[9px] text-slate-400">{t('exportMenu.pngImagesDesc')}</div>
                      </div>
                    </button>
                    <button onClick={() => setShowOptions('jpg-all')} className="w-full flex items-center px-2 py-1.5 hover:bg-orange-50 rounded-lg text-start group transition-all border border-transparent hover:border-orange-100 cursor-pointer">
                      <div className="w-6 h-6 rounded-full bg-orange-100 text-orange-600 flex items-center justify-center shrink-0 group-hover:scale-110 transition-transform">
                        <ImageIcon size={14} />
                      </div>
                      <div className="ms-2.5 flex-1">
                        <div className="text-[11px] font-bold text-slate-800 group-hover:text-orange-700">
                          {t('exportMenu.jpgImages')}
                        </div>
                        <div className="text-[9px] text-slate-400">{t('exportMenu.jpgImagesDesc')}</div>
                      </div>
                    </button>

                    <div className="px-2 pt-2 pb-0.5">
                      <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">
                        {t('exportMenu.sectionOffice')}
                      </span>
                    </div>

                    <button onClick={() => handleSelect('docx')} className="w-full flex items-center px-2 py-1.5 hover:bg-cyan-50 rounded-lg text-start group transition-all border border-transparent hover:border-cyan-100 cursor-pointer">
                      <div className="w-6 h-6 rounded-full bg-cyan-100 text-cyan-600 flex items-center justify-center shrink-0 group-hover:scale-110 transition-transform">
                        <File size={14} />
                      </div>
                      <div className="ms-2.5 flex-1">
                        <div className="text-[11px] font-bold text-slate-800 group-hover:text-cyan-700">
                          {t('exportMenu.word')}
                        </div>
                      </div>
                    </button>

                    <button onClick={() => handleSelect('excel')} className="w-full flex items-center px-2 py-1.5 hover:bg-emerald-50 rounded-lg text-start group transition-all border border-transparent hover:border-emerald-100 cursor-pointer">
                      <div className="w-6 h-6 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center shrink-0 group-hover:scale-110 transition-transform">
                        <ExcelIcon size={14} />
                      </div>
                      <div className="ms-2.5 flex-1">
                        <div className="text-[11px] font-bold text-slate-800 group-hover:text-emerald-700">
                          {t('exportMenu.excel')}
                        </div>
                      </div>
                    </button>

                    <button onClick={() => handleSelect('txt')} className="w-full flex items-center px-2 py-1.5 hover:bg-slate-100 rounded-lg text-start group transition-all border border-transparent hover:border-slate-200 cursor-pointer">
                      <div className="w-6 h-6 rounded-full bg-slate-200 text-slate-600 flex items-center justify-center shrink-0 group-hover:scale-110 transition-transform">
                        <FileText size={14} />
                      </div>
                      <div className="ms-2.5 flex-1">
                        <div className="text-[11px] font-bold text-slate-800 group-hover:text-slate-700">
                          {t('exportMenu.plainText')}
                        </div>
                      </div>
                    </button>
                  </div>
                </div>
              )}

              {isOpen && showOptions && showOptions.startsWith('png') && (
                <div className="absolute right-0 top-0 mt-0 w-64 bg-white rounded-xl shadow-2xl border border-slate-200 py-2 z-[999] flex flex-col animate-in slide-in-from-top-2 duration-200">
                  <div className="px-4 py-2.5 border-b border-slate-100 flex justify-between items-center bg-blue-50">
                    <h4 className="text-xs font-bold text-blue-800 uppercase tracking-wider">
                      {t('exportMenu.exportPngTitle')}
                    </h4>
                    <button onClick={() => setShowOptions(null)} className="text-blue-500 hover:bg-blue-200 p-1 rounded-full transition-colors cursor-pointer">
                      <X size={14} />
                    </button>
                  </div>
                  <div className="p-3 space-y-2.5">
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-2 space-y-1.5">
                      <div className="flex items-center justify-between text-[9px] font-bold uppercase tracking-wider text-slate-500">
                        <span>{t('exportMenu.previewLabel')}</span>
                        <span className={previewBgMode === 'transparent' ? 'text-purple-700' : 'text-blue-700'}>
                          {previewBgMode === 'transparent' ? t('exportMenu.transparentBg') : t('exportMenu.fullPage')}
                        </span>
                      </div>
                      <div
                        className="h-24 w-full rounded-md border border-slate-200 flex items-center justify-center relative overflow-hidden transition-all"
                        style={
                          previewBgMode === 'transparent'
                            ? {
                                backgroundImage:
                                  'linear-gradient(45deg, #e2e8f0 25%, transparent 25%), linear-gradient(-45deg, #e2e8f0 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #e2e8f0 75%), linear-gradient(-45deg, transparent 75%, #e2e8f0 75%)',
                                backgroundSize: '12px 12px',
                                backgroundPosition: '0 0, 0 6px, 6px -6px, -6px 0',
                                backgroundColor: '#ffffff',
                              }
                            : {
                                backgroundColor: '#f1f5f9',
                              }
                        }
                      >
                        {previewBgMode === 'with-bg' && (
                          <div
                            className="w-20 h-20 rounded-xs shadow-sm border border-slate-300 flex items-center justify-center"
                            style={{ backgroundColor: pagePreviewMeta.pageBg }}
                          >
                            <div
                              className="w-12 h-12 rounded-xs flex items-center justify-center px-1 text-center shadow-2xs"
                              style={{
                                backgroundColor: pagePreviewMeta.shapeFill,
                                border: `2px solid ${pagePreviewMeta.shapeBorder}`,
                              }}
                            >
                              <span className="text-[8px] font-extrabold text-slate-900 truncate leading-tight">
                                {pagePreviewMeta.labelText}
                              </span>
                            </div>
                          </div>
                        )}
                        {previewBgMode === 'transparent' && (
                          <div
                            className="w-14 h-14 rounded-xs flex items-center justify-center px-1 text-center shadow-md"
                            style={{
                              backgroundColor: pagePreviewMeta.shapeFill,
                              border: `2px solid ${pagePreviewMeta.shapeBorder}`,
                            }}
                          >
                            <span className="text-[8px] font-extrabold text-slate-900 truncate leading-tight">
                              {pagePreviewMeta.labelText}
                            </span>
                          </div>
                        )}
                      </div>
                      <div className="grid grid-cols-2 gap-1 pt-0.5">
                        <button
                          type="button"
                          onClick={() => setPreviewBgMode('with-bg')}
                          className={`py-1 px-1.5 rounded text-[9px] font-bold cursor-pointer transition-colors ${
                            previewBgMode === 'with-bg'
                              ? 'bg-blue-600 text-white'
                              : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          🖼️ {t('exportMenu.pageBgBtn')}
                        </button>
                        <button
                          type="button"
                          onClick={() => setPreviewBgMode('transparent')}
                          className={`py-1 px-1.5 rounded text-[9px] font-bold cursor-pointer transition-colors ${
                            previewBgMode === 'transparent'
                              ? 'bg-purple-600 text-white'
                              : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          ✨ {t('exportMenu.checkerBtn')}
                        </button>
                      </div>
                    </div>

                    <button
                      onMouseEnter={() => setPreviewBgMode('with-bg')}
                      onClick={() => handleSelect('png-current')}
                      className="w-full p-2.5 text-xs font-bold text-slate-700 bg-slate-50 hover:bg-blue-50 hover:text-blue-700 border border-slate-100 hover:border-blue-200 rounded-lg text-start transition-all cursor-pointer flex items-center justify-between"
                    >
                      <span>🖼️ {t('exportMenu.withBg')}</span>
                      <span className="text-[9px] font-semibold text-slate-400">{t('exportMenu.pageTag')}</span>
                    </button>
                    <button
                      onMouseEnter={() => setPreviewBgMode('transparent')}
                      onClick={() => handleSelect('png-transparent')}
                      className="w-full p-2.5 text-xs font-bold text-slate-700 bg-slate-50 hover:bg-purple-50 hover:text-purple-700 border border-slate-100 hover:border-purple-200 rounded-lg text-start transition-all cursor-pointer flex items-center justify-between"
                    >
                      <span>✨ {t('exportMenu.withoutBg')}</span>
                      <span className="text-[9px] font-semibold text-purple-600">{t('exportMenu.designOnlyTag')}</span>
                    </button>
                    <button onClick={() => handleSelect('png-all')} className="w-full p-2 text-[11px] font-semibold text-slate-500 bg-white hover:bg-slate-50 border border-slate-100 rounded-lg text-start transition-all cursor-pointer">
                      📦 {t('exportMenu.allPagesZip')}
                    </button>
                  </div>
                </div>
              )}

              {isOpen && showOptions && showOptions.startsWith('jpg') && (
                <div className="absolute right-0 top-0 mt-0 w-64 bg-white rounded-xl shadow-2xl border border-slate-200 py-2 z-[999] flex flex-col animate-in slide-in-from-top-2 duration-200">
                  <div className="px-4 py-2.5 border-b border-orange-100 flex justify-between items-center bg-orange-50">
                    <h4 className="text-xs font-bold text-orange-800 uppercase tracking-wider">
                      {t('exportMenu.exportJpgTitle')}
                    </h4>
                    <button onClick={() => setShowOptions(null)} className="text-orange-500 hover:bg-orange-200 p-1 rounded-full transition-colors cursor-pointer">
                      <X size={14} />
                    </button>
                  </div>
                  <div className="p-3 space-y-2.5">
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-2 space-y-1.5">
                      <div className="flex items-center justify-between text-[9px] font-bold uppercase tracking-wider text-slate-500">
                        <span>{t('exportMenu.previewLabel')}</span>
                        <span className={previewBgMode === 'transparent' ? 'text-purple-700' : 'text-orange-700'}>
                          {previewBgMode === 'transparent' ? t('exportMenu.transparentBg') : t('exportMenu.fullPage')}
                        </span>
                      </div>
                      <div
                        className="h-20 w-full rounded-md border border-slate-200 flex items-center justify-center relative overflow-hidden transition-all"
                        style={
                          previewBgMode === 'transparent'
                            ? {
                                backgroundImage:
                                  'linear-gradient(45deg, #e2e8f0 25%, transparent 25%), linear-gradient(-45deg, #e2e8f0 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #e2e8f0 75%), linear-gradient(-45deg, transparent 75%, #e2e8f0 75%)',
                                backgroundSize: '12px 12px',
                                backgroundPosition: '0 0, 0 6px, 6px -6px, -6px 0',
                                backgroundColor: '#ffffff',
                              }
                            : {
                                backgroundColor: '#f1f5f9',
                              }
                        }
                      >
                        {previewBgMode === 'with-bg' ? (
                          <div
                            className="w-16 h-16 rounded-xs shadow-sm border border-slate-300 flex items-center justify-center"
                            style={{ backgroundColor: pagePreviewMeta.pageBg }}
                          >
                            <div
                              className="w-10 h-10 rounded-xs flex items-center justify-center px-1 text-center"
                              style={{
                                backgroundColor: pagePreviewMeta.shapeFill,
                                border: `2px solid ${pagePreviewMeta.shapeBorder}`,
                              }}
                            >
                              <span className="text-[7px] font-extrabold text-slate-900 truncate">
                                {pagePreviewMeta.labelText}
                              </span>
                            </div>
                          </div>
                        ) : (
                          <div
                            className="w-12 h-12 rounded-xs flex items-center justify-center px-1 text-center shadow-md"
                            style={{
                              backgroundColor: pagePreviewMeta.shapeFill,
                              border: `2px solid ${pagePreviewMeta.shapeBorder}`,
                            }}
                          >
                            <span className="text-[7px] font-extrabold text-slate-900 truncate">
                              {pagePreviewMeta.labelText}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>

                    <div>
                      <div className="flex justify-between items-center mb-1">
                        <label className="text-[10px] font-bold text-slate-500 uppercase">
                          {t('exportMenu.qualityLabel')}
                        </label>
                        <span className="text-[10px] font-bold text-orange-600 bg-orange-100 px-2 py-0.5 rounded-full">
                          {Math.round(jpgQuality * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min="0.5"
                        max="1"
                        step="0.1"
                        value={jpgQuality}
                        onChange={(e) => setJpgQuality(parseFloat(e.target.value))}
                        className="w-full accent-orange-500"
                      />
                    </div>
                    <div className="space-y-2">
                      <button
                        onMouseEnter={() => setPreviewBgMode('with-bg')}
                        onClick={() => handleSelect('jpg-current', true)}
                        className="w-full p-2.5 text-xs font-bold text-slate-700 bg-slate-50 hover:bg-orange-50 hover:text-orange-700 border border-slate-100 hover:border-orange-200 rounded-lg text-start transition-all cursor-pointer flex items-center justify-between"
                      >
                        <span>🖼️ {t('exportMenu.withBg')}</span>
                        <span className="text-[9px] font-semibold text-slate-400">{t('exportMenu.pageTag')}</span>
                      </button>
                      <button
                        onMouseEnter={() => setPreviewBgMode('transparent')}
                        onClick={() => handleSelect('png-transparent')}
                        className="w-full p-2.5 text-xs font-bold text-slate-700 bg-slate-50 hover:bg-purple-50 hover:text-purple-700 border border-slate-100 hover:border-purple-200 rounded-lg text-start transition-all cursor-pointer flex items-center justify-between"
                      >
                        <span>✨ {t('exportMenu.withoutBg')}</span>
                        <span className="text-[9px] font-semibold text-purple-600">{t('exportMenu.designOnlyTag')}</span>
                      </button>
                      <button onClick={() => handleSelect('jpg-all', true)} className="w-full p-2 text-[11px] font-semibold text-slate-500 bg-white hover:bg-slate-50 border border-slate-100 rounded-lg text-start transition-all cursor-pointer">
                        📦 {t('exportMenu.allPagesZip')}
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>,
          document.body
        )}
      </div>

      {/* Global Exporting Overlay */}
      {isExporting && createPortal(
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[99999] flex flex-col items-center justify-center animate-in fade-in duration-200">
          <div className="bg-white p-8 rounded-2xl shadow-2xl flex flex-col items-center max-w-sm w-full mx-4 relative overflow-hidden">
            {onCancelExport && (
              <button
                type="button"
                onClick={onCancelExport}
                title={t('common.cancelDownload') || 'Annuler le téléchargement'}
                aria-label="Annuler le téléchargement"
                className="absolute top-3 right-3 z-20 w-8 h-8 rounded-full bg-slate-100 hover:bg-rose-100 text-slate-600 hover:text-rose-700 font-extrabold text-xs flex items-center justify-center cursor-pointer transition-colors"
              >
                ✖
              </button>
            )}
            <div className="absolute -top-24 -right-24 w-48 h-48 bg-blue-50 rounded-full blur-3xl opacity-50"></div>
            <div className="absolute -bottom-24 -left-24 w-48 h-48 bg-indigo-50 rounded-full blur-3xl opacity-50"></div>

            <div className="relative z-10 flex flex-col items-center">
              <div className="relative">
                <div className="w-16 h-16 border-4 border-slate-100 rounded-full"></div>
                <div className="w-16 h-16 border-4 border-blue-600 border-t-transparent rounded-full animate-spin absolute top-0 left-0"></div>
                <div className="absolute inset-0 flex items-center justify-center text-blue-600">
                  <Download size={24} className="animate-pulse" />
                </div>
              </div>

              <h3 className="mt-6 text-xl font-bold text-slate-800 text-center">
                {t('exportMenu.preparingFile')}
              </h3>
              <p className="mt-2 text-sm font-medium text-slate-500 text-center">
                {documentName}
              </p>

              <div className="mt-6 w-full bg-slate-100 rounded-full h-2 overflow-hidden">
                <div className="bg-blue-600 h-full rounded-full animate-[pulse_1s_ease-in-out_infinite]" style={{ width: '100%' }}></div>
              </div>

              <p className="mt-4 text-xs font-bold text-blue-600 bg-blue-50 px-4 py-2 rounded-full uppercase tracking-wider">
                {progressText || t('exportMenu.pleaseWait')}
              </p>
            </div>
          </div>
        </div>,
        document.body
      )}
    </>
  );
}
