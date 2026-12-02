import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PdfAnalysisReport, PdfDocumentCategory } from '../types';
import {
  CheckCircle2,
  FileText,
  Layers,
  Image as ImageIcon,
  Table as TableIcon,
  Link2,
  Columns,
  Sparkles,
  X,
  ShieldCheck,
  AlertTriangle,
  Play,
  Loader2
} from 'lucide-react';

interface PdfRecognitionReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  report: PdfAnalysisReport | null;
  onLoadReferenceCv?: () => Promise<void>;
  onLoadReferenceLinksPdf?: () => Promise<void>;
}

const CATEGORY_BADGES: Record<PdfDocumentCategory, { labelKey: string; color: string }> = {
  TYPE_A_NATIVE: {
    labelKey: 'pdfReport.catTypeA',
    color: 'bg-blue-100 text-blue-800 border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800'
  },
  TYPE_B_SCANNED: {
    labelKey: 'pdfReport.catTypeB',
    color: 'bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800'
  },
  TYPE_C_HYBRID: {
    labelKey: 'pdfReport.catTypeC',
    color: 'bg-teal-100 text-teal-800 border-teal-200 dark:bg-teal-950/60 dark:text-teal-300 dark:border-teal-800'
  },
  TYPE_D_COMPLEX_LAYOUT: {
    labelKey: 'pdfReport.catTypeD',
    color: 'bg-purple-100 text-purple-800 border-purple-200 dark:bg-purple-950/60 dark:text-purple-300 dark:border-purple-800'
  },
  TYPE_E_FORMS_ANNOTATIONS: {
    labelKey: 'pdfReport.catTypeE',
    color: 'bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800'
  }
};

export const PdfRecognitionReportModal: React.FC<PdfRecognitionReportModalProps> = ({
  isOpen,
  onClose,
  report,
  onLoadReferenceCv,
  onLoadReferenceLinksPdf
}) => {
  const { t } = useTranslation();
  const [selectedPageIdx, setSelectedPageIdx] = useState(0);
  const [loadingSample, setLoadingSample] = useState<'cv' | 'links' | null>(null);

  if (!isOpen) return null;

  const activePage = report?.pages?.[selectedPageIdx] || report?.pages?.[0];

  const handleLoadSample = async (kind: 'cv' | 'links') => {
    try {
      setLoadingSample(kind);
      if (kind === 'cv' && onLoadReferenceCv) {
        await onLoadReferenceCv();
      } else if (kind === 'links' && onLoadReferenceLinksPdf) {
        await onLoadReferenceLinksPdf();
      }
    } finally {
      setLoadingSample(null);
    }
  };

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center p-3 sm:p-4 bg-slate-900/65 backdrop-blur-xs select-none">
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between bg-gradient-to-r from-emerald-50/70 via-blue-50/40 to-white dark:from-slate-800 dark:to-slate-900">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shadow-md shadow-emerald-600/20 shrink-0">
              <ShieldCheck size={22} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider bg-emerald-600 text-white rounded-md">
                  {t('pdfReport.badgeAnalyzed')}
                </span>
                {report && (
                  <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                    {report.numPages} {report.numPages > 1 ? t('pdfReport.pagePlural') : t('pdfReport.pageSingular')}
                  </span>
                )}
              </div>
              <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white mt-0.5 truncate max-w-md sm:max-w-xl">
                {report ? report.documentTitle : t('pdfReport.defaultTitle')}
              </h2>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            title={t('pdfReport.close')}
          >
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto flex-1 space-y-4">
          {/* Reference Prototypes Launcher Bar */}
          {(onLoadReferenceCv || onLoadReferenceLinksPdf) && (
            <div className="p-3.5 rounded-xl bg-slate-900 text-white border border-slate-700 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-0.5">
                <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-blue-400">
                  <Sparkles size={14} />
                  <span>{t('pdfReport.benchmarkTitle')}</span>
                </div>
                <p className="text-xs text-slate-300">
                  {t('pdfReport.benchmarkDesc')}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {onLoadReferenceCv && (
                  <button
                    type="button"
                    disabled={loadingSample !== null}
                    onClick={() => handleLoadSample('cv')}
                    className="h-8 px-3 bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white text-xs font-bold rounded-lg flex items-center gap-1.5 cursor-pointer transition-colors shadow-xs"
                  >
                    {loadingSample === 'cv' ? <Loader2 size={13} className="animate-spin" /> : <Play size={13} />}
                    <span>{t('pdfReport.loadSampleCv')}</span>
                  </button>
                )}
                {onLoadReferenceLinksPdf && (
                  <button
                    type="button"
                    disabled={loadingSample !== null}
                    onClick={() => handleLoadSample('links')}
                    className="h-8 px-3 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-bold rounded-lg flex items-center gap-1.5 cursor-pointer transition-colors shadow-xs"
                  >
                    {loadingSample === 'links' ? <Loader2 size={13} className="animate-spin" /> : <Link2 size={13} />}
                    <span>{t('pdfReport.loadSampleLinks')}</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {report ? (
            <>
              {/* Document-Level Summary Card */}
              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/50 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {report.categories.map((cat) => (
                      <span
                        key={cat}
                        className={`text-[11px] font-bold px-2.5 py-0.5 rounded-md border ${CATEGORY_BADGES[cat]?.color || ''}`}
                      >
                        {CATEGORY_BADGES[cat] ? t(CATEGORY_BADGES[cat].labelKey) : cat}
                      </span>
                    ))}
                  </div>
                  <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 flex items-center gap-1 bg-emerald-50 dark:bg-emerald-950/50 px-2.5 py-0.5 rounded-md border border-emerald-200 dark:border-emerald-800">
                    <CheckCircle2 size={12} />
                    <span>{t('pdfReport.operatorSeparationLabel', { status: report.operatorTestSummary.status })}</span>
                  </span>
                </div>

                <p className="text-xs text-slate-700 dark:text-slate-300 font-medium leading-relaxed">
                  {report.summaryText}
                </p>

                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 pt-1">
                  <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700">
                    <div className="text-[10px] font-bold uppercase text-slate-400 flex items-center gap-1">
                      <FileText size={11} className="text-blue-600" />
                      <span>{t('pdfReport.textBlocksLabel')}</span>
                    </div>
                    <div className="text-base font-extrabold text-slate-900 dark:text-white mt-0.5">
                      {report.totalTextBlocks}
                    </div>
                    <div className="text-[10px] text-emerald-600 font-semibold">{t('pdfReport.zeroBgDup')}</div>
                  </div>

                  <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700">
                    <div className="text-[10px] font-bold uppercase text-slate-400 flex items-center gap-1">
                      <ImageIcon size={11} className="text-amber-600" />
                      <span>{t('pdfReport.imagesXObjectLabel')}</span>
                    </div>
                    <div className="text-base font-extrabold text-slate-900 dark:text-white mt-0.5">
                      {report.totalImages}
                    </div>
                    <div className="text-[10px] text-emerald-600 font-semibold">{t('pdfReport.isolatedFromBg')}</div>
                  </div>

                  <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700">
                    <div className="text-[10px] font-bold uppercase text-slate-400 flex items-center gap-1">
                      <Columns size={11} className="text-purple-600" />
                      <span>{t('pdfReport.layoutLabel')}</span>
                    </div>
                    <div className="text-sm font-extrabold text-slate-900 dark:text-white mt-0.5">
                      {report.hasMultiColumnLayout ? t('pdfReport.multiColumn') : t('pdfReport.singleColumn')}
                    </div>
                    <div className="text-[10px] text-slate-500 font-semibold">{t('pdfReport.columnsPreserved')}</div>
                  </div>

                  <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700">
                    <div className="text-[10px] font-bold uppercase text-slate-400 flex items-center gap-1">
                      <TableIcon size={11} className="text-indigo-600" />
                      <span>{t('pdfReport.tablesLabel')}</span>
                    </div>
                    <div className="text-base font-extrabold text-slate-900 dark:text-white mt-0.5">
                      {report.totalTables}
                    </div>
                    <div className="text-[10px] text-slate-500 font-semibold">{t('pdfReport.editableGrids')}</div>
                  </div>

                  <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700">
                    <div className="text-[10px] font-bold uppercase text-slate-400 flex items-center gap-1">
                      <Link2 size={11} className="text-emerald-600" />
                      <span>{t('pdfReport.activeLinksLabel')}</span>
                    </div>
                    <div className="text-base font-extrabold text-slate-900 dark:text-white mt-0.5">
                      {report.totalInternalLinks + report.totalExternalLinks}
                    </div>
                    <div className="text-[10px] text-emerald-600 font-semibold">
                      {t('pdfReport.linksBreakdown', { internal: report.totalInternalLinks, external: report.totalExternalLinks })}
                    </div>
                  </div>
                </div>

                {/* Recommended Strategy Banner */}
                <div className="p-2.5 rounded-lg bg-blue-50/80 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                  <div>
                    <span className="font-bold text-blue-900 dark:text-blue-200">
                      {t('pdfReport.appliedMethodLabel')}
                    </span>
                    <span className="text-blue-800 dark:text-blue-300 font-semibold">
                      {report.recommendedStrategyLabel}
                    </span>
                  </div>
                  <div className="text-[11px] text-blue-700 dark:text-blue-300 font-mono">
                    {t('pdfReport.operatorsSummary', {
                      total: report.operatorTestSummary.totalOperatorsInspected,
                      text: report.operatorTestSummary.textOperatorsFiltered,
                      vectors: report.operatorTestSummary.vectorPathsPreserved
                    })}
                  </div>
                </div>
              </div>

              {/* Page-by-Page & Zone Inspector */}
              {report.pages.length > 0 && activePage && (
                <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 space-y-3">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                      <Layers size={14} className="text-blue-600" />
                      <span>{t('pdfReport.pageAnalysisHeading')}</span>
                    </h3>
                    {report.pages.length > 1 && (
                      <div className="flex items-center gap-1">
                        {report.pages.map((p, idx) => (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => setSelectedPageIdx(idx)}
                            className={`px-2.5 py-1 rounded-md text-xs font-bold cursor-pointer transition-colors ${
                              selectedPageIdx === idx
                                ? 'bg-blue-600 text-white'
                                : 'bg-slate-100 hover:bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                            }`}
                          >
                            {t('pdfReport.pageN', { n: idx + 1 })}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700 space-y-1.5">
                      <div className="font-bold text-slate-800 dark:text-slate-200">
                        {t('pdfReport.geoPropsHeading', { n: activePage.pageIndex + 1 })}
                      </div>
                      <div className="text-slate-600 dark:text-slate-400">
                        • {t('pdfReport.pdfDimensionsLabel')}{' '}
                        <span className="font-semibold text-slate-800 dark:text-slate-200">
                          {activePage.widthPt} × {activePage.heightPt} pt ({activePage.orientation})
                        </span>
                      </div>
                      <div className="text-slate-600 dark:text-slate-400">
                        • {t('pdfReport.editorCanvasLabel')}{' '}
                        <span className="font-semibold text-slate-800 dark:text-slate-200">
                          {activePage.widthPx} × {activePage.heightPx} px ({t('pdfReport.ratioPreserved')})
                        </span>
                      </div>
                      <div className="text-slate-600 dark:text-slate-400">
                        • {t('pdfReport.detectedStructureLabel')}{' '}
                        <span className="font-semibold text-slate-800 dark:text-slate-200">
                          {t('pdfReport.structureSummary', {
                            cols: activePage.columnCount,
                            blocks: activePage.reconstructedBlockCount,
                            images: activePage.rasterImageCount
                          })}
                        </span>
                      </div>
                    </div>

                    <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700 space-y-1.5">
                      <div className="font-bold text-slate-800 dark:text-slate-200">
                        {t('pdfReport.fontsFidelityHeading')}
                      </div>
                      <div className="text-slate-600 dark:text-slate-400">
                        • {t('pdfReport.detectedFontsLabel')}{' '}
                        <span className="font-semibold text-slate-800 dark:text-slate-200">
                          {activePage.embeddedFonts.length > 0
                            ? activePage.embeddedFonts.slice(0, 4).join(', ')
                            : t('pdfReport.noFontsScan')}
                        </span>
                      </div>
                      {activePage.substitutedFonts.length > 0 ? (
                        <div className="text-amber-700 dark:text-amber-300 flex items-start gap-1">
                          <AlertTriangle size={13} className="shrink-0 mt-0.5" />
                          <span>
                            {t('pdfReport.fontMappingNotice', {
                              list: activePage.substitutedFonts
                                .slice(0, 3)
                                .map((s) => `${s.original} → ${s.mapped}`)
                                .join(', ')
                            })}
                          </span>
                        </div>
                      ) : (
                        <div className="text-emerald-700 dark:text-emerald-400 font-medium">
                          • {t('pdfReport.fontsCompatible')}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Zones List */}
                  {activePage.zones.length > 0 && (
                    <div className="space-y-1.5 pt-1">
                      <div className="text-[11px] font-bold text-slate-500 uppercase">
                        {t('pdfReport.independentZonesHeading', { n: activePage.pageIndex + 1 })}
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                        {activePage.zones.map((z) => (
                          <div
                            key={z.id}
                            className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800/40 flex items-center justify-between text-xs"
                          >
                            <span className="font-semibold text-slate-700 dark:text-slate-200 truncate">
                              {z.label}
                            </span>
                            <span className="text-[10px] font-mono text-slate-500 shrink-0 ml-2">
                              {z.width}×{z.height}px
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </>
          ) : (
            <div className="p-6 text-center text-sm text-slate-500">
              {t('pdfReport.emptyPrompt')}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 flex items-center justify-between">
          <span className="text-xs text-slate-500">
            {t('pdfReport.footerTip')}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 h-9 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-lg shadow-xs transition-colors cursor-pointer"
          >
            {t('pdfReport.editInEditorBtn')}
          </button>
        </div>
      </div>
    </div>
  );
};
