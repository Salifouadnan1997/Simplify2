import React, { useState, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { 
  X, Upload, FileText, Image as ImageIcon, Sheet, Table, List, 
  Sparkles, Check, Copy, ArrowRight, Loader2, RefreshCw, Eye, Code,
  FileCheck, AlertCircle, ScanLine, Layers, ArrowDown
} from 'lucide-react';
import { 
  extractContentFromFile, 
  extractFromPdfFile, 
  extractFromImageFile, 
  autoFormatExtractedText,
  ExtractionResult, 
  DetectedContentType 
} from '../utils/contentExtractor';
import { SmartDocument } from '../types';
import { sanitizeRichHtml } from '../lib/sanitizeHtml';

interface ContentExtractionModalProps {
  isOpen: boolean;
  onClose: () => void;
  document: SmartDocument;
  activePageIndex: number;
  onInsertContent: (html: string, mode: 'insert' | 'newPage' | 'replace') => void;
}

export const ContentExtractionModal: React.FC<ContentExtractionModalProps> = ({
  isOpen,
  onClose,
  document: doc,
  activePageIndex,
  onInsertContent
}) => {
  const { t } = useTranslation();
  const [sourceType, setSourceType] = useState<'current_page' | 'upload'>('current_page');
  const [isProcessing, setIsProcessing] = useState(false);
  const [progressPercent, setProgressPercent] = useState(0);
  const [progressMessage, setProgressMessage] = useState('');
  const [extractionResult, setExtractionResult] = useState<ExtractionResult | null>(null);
  const [activeTab, setActiveTab] = useState<'preview' | 'code' | 'raw'>('preview');
  const [copied, setCopied] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  if (!isOpen) return null;

  // Extract from current page (PDF layer, background image, or existing HTML)
  const handleExtractFromCurrentPage = async () => {
    setIsProcessing(true);
    setErrorMsg(null);
    setProgressPercent(10);
    setProgressMessage(t('contentExtraction.msgAnalyzingPage'));

    try {
      const pageBg = doc.pageBackgrounds?.[activePageIndex];
      const isImageBg = pageBg && (pageBg.startsWith('data:') || pageBg.startsWith('http') || pageBg.startsWith('blob:'));
      
      // Check if page has text layer from PDF
      const textLayer = doc.pageTextLayers?.[activePageIndex];
      if (textLayer && textLayer.length > 0) {
        setProgressPercent(40);
        setProgressMessage(t('contentExtraction.msgExtractingBlocks'));
        
        const rawLines = textLayer.map(item => item.text || '').filter(Boolean);
        const rawText = rawLines.join('\n');
        
        setProgressPercent(80);
        setProgressMessage(t('contentExtraction.msgStructuring'));
        
        const structured = autoFormatExtractedText(rawText);
        setExtractionResult({
          rawText,
          formattedHtml: structured.formattedHtml,
          detectedType: structured.detectedType,
          summary: structured.summary
        });
        setProgressPercent(100);
        return;
      }

      // If page has an image background, run high-precision local OCR!
      if (isImageBg && pageBg) {
        setProgressPercent(25);
        setProgressMessage(t('contentExtraction.msgLaunchingOcr'));
        const result = await extractFromImageFile(pageBg, (pct, msg) => {
          setProgressPercent(pct);
          setProgressMessage(msg);
        });
        setExtractionResult(result);
        return;
      }

      // Otherwise extract from page HTML text content
      let pagesArray: string[] = [];
      try {
        pagesArray = JSON.parse(doc.content || '[]');
      } catch {
        pagesArray = [doc.content || ''];
      }
      const pageHtml = pagesArray[activePageIndex] || '';
      const tempDiv = window.document.createElement('div');
      tempDiv.innerHTML = sanitizeRichHtml(pageHtml);
      const text = tempDiv.innerText || tempDiv.textContent || '';

      if (!text.trim()) {
        throw new Error(t('contentExtraction.errNoUsableContent'));
      }

      setProgressPercent(70);
      setProgressMessage(t('contentExtraction.msgOrganizing'));
      const structured = autoFormatExtractedText(text);
      setExtractionResult({
        rawText: text,
        formattedHtml: structured.formattedHtml,
        detectedType: structured.detectedType,
        summary: structured.summary
      });
      setProgressPercent(100);
    } catch (err: any) {
      console.error(err);
      setErrorMsg(err?.message || t('contentExtraction.errExtraction'));
    } finally {
      setIsProcessing(false);
    }
  };

  // Extract from uploaded file
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsProcessing(true);
    setErrorMsg(null);
    setProgressPercent(10);
    setProgressMessage(t('contentExtraction.msgReadingFile', { name: file.name }));

    try {
      const result = await extractContentFromFile(file, (pct, msg) => {
        setProgressPercent(pct);
        setProgressMessage(msg);
      });
      setExtractionResult(result);
    } catch (err: any) {
      console.error(err);
      setErrorMsg(err?.message || t('contentExtraction.errFileExtraction'));
    } finally {
      setIsProcessing(false);
      if (e.target) e.target.value = '';
    }
  };

  const handleCopy = () => {
    if (!extractionResult) return;
    const textToCopy = activeTab === 'code' ? extractionResult.formattedHtml : extractionResult.rawText;
    navigator.clipboard.writeText(textToCopy);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleApply = (mode: 'insert' | 'newPage' | 'replace') => {
    if (!extractionResult) return;
    onInsertContent(extractionResult.formattedHtml, mode);
    onClose();
  };

  const renderBadgeType = (type: DetectedContentType) => {
    switch (type) {
      case 'table':
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-blue-100 text-blue-800 border border-blue-200">
            <Table size={13} /> {t('contentExtraction.badgeTable')}
          </span>
        );
      case 'list':
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-purple-100 text-purple-800 border border-purple-200">
            <List size={13} /> {t('contentExtraction.badgeList')}
          </span>
        );
      case 'pdf_layout':
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-amber-100 text-amber-800 border border-amber-200">
            <Layers size={13} /> {t('contentExtraction.badgePdfLayout')}
          </span>
        );
      case 'mixed':
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
            <Sparkles size={13} /> {t('contentExtraction.badgeMixed')}
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-slate-100 text-slate-800 border border-slate-200">
            <FileText size={13} /> {t('contentExtraction.badgeText')}
          </span>
        );
    }
  };

  return (
    <div className="fixed inset-0 z-[9999] bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 font-sans animate-fade-in">
      <div 
        className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden text-slate-800 dark:text-slate-100"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50/70 dark:bg-slate-800/40">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-100 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
              <ScanLine size={20} />
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <h3 className="font-extrabold text-base sm:text-lg text-slate-900 dark:text-white">
                  {t('contentExtraction.headerTitle')}
                </h3>
                <span className="text-[10px] font-bold uppercase tracking-wider bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full border border-emerald-200">
                  {t('contentExtraction.autonomousBadge')}
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {t('contentExtraction.headerDesc')}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-xl flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {!extractionResult && !isProcessing && (
            <div className="space-y-5">
              {/* Source Selector Tabs */}
              <div className="grid grid-cols-2 gap-3 p-1.5 bg-slate-100 dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700">
                <button
                  type="button"
                  onClick={() => setSourceType('current_page')}
                  className={`py-2.5 px-3 rounded-lg text-xs font-bold transition-all flex items-center justify-center space-x-2 cursor-pointer ${
                    sourceType === 'current_page'
                      ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-300 shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
                  }`}
                >
                  <Layers size={14} />
                  <span>{t('contentExtraction.tabCurrentPage', { page: activePageIndex + 1 })}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSourceType('upload')}
                  className={`py-2.5 px-3 rounded-lg text-xs font-bold transition-all flex items-center justify-center space-x-2 cursor-pointer ${
                    sourceType === 'upload'
                      ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-300 shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
                  }`}
                >
                  <Upload size={14} />
                  <span>{t('contentExtraction.tabUpload')}</span>
                </button>
              </div>

              {sourceType === 'current_page' ? (
                <div className="border border-slate-200 dark:border-slate-800 rounded-2xl p-6 bg-slate-50/50 dark:bg-slate-800/30 text-center space-y-4">
                  <div className="w-16 h-16 rounded-2xl bg-blue-100 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 text-blue-600 dark:text-blue-400 mx-auto flex items-center justify-center">
                    <FileText size={32} />
                  </div>
                  <div>
                    <h4 className="font-bold text-slate-900 dark:text-white text-base">
                      {t('contentExtraction.currentPageTitle', { page: activePageIndex + 1 })}
                    </h4>
                    <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto mt-1">
                      {t('contentExtraction.currentPageDesc')}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleExtractFromCurrentPage}
                    className="px-6 py-3 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm rounded-xl shadow-md hover:shadow-lg transition-all inline-flex items-center space-x-2 cursor-pointer active:scale-98"
                  >
                    <ScanLine size={16} />
                    <span>{t('contentExtraction.launchPageExtractionBtn')}</span>
                  </button>
                </div>
              ) : (
                <div>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".pdf,application/pdf,image/*,.xlsx,.xls,.csv,.docx,.txt"
                    onChange={handleFileUpload}
                    className="hidden"
                  />
                  <div
                    onClick={() => fileInputRef.current?.click()}
                    className="border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-emerald-500 dark:hover:border-emerald-400 rounded-2xl p-8 text-center cursor-pointer bg-slate-50/40 dark:bg-slate-800/20 hover:bg-emerald-50/20 transition-all group"
                  >
                    <div className="w-16 h-16 rounded-2xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800 mx-auto flex items-center justify-center group-hover:scale-105 transition-transform mb-3">
                      <Upload size={30} />
                    </div>
                    <h4 className="font-bold text-slate-900 dark:text-white text-base">
                      {t('contentExtraction.dropzoneTitle')}
                    </h4>
                    <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto mt-1">
                      {t('contentExtraction.dropzoneDesc')}
                    </p>
                    <div className="flex flex-wrap items-center justify-center gap-2 mt-4">
                      <span className="text-[11px] font-semibold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1 text-slate-600 dark:text-slate-300">
                        {t('contentExtraction.chipNativePdf')}
                      </span>
                      <span className="text-[11px] font-semibold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1 text-slate-600 dark:text-slate-300">
                        {t('contentExtraction.chipImagesOcr')}
                      </span>
                      <span className="text-[11px] font-semibold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1 text-slate-600 dark:text-slate-300">
                        {t('contentExtraction.chipExcelTables')}
                      </span>
                      <span className="text-[11px] font-semibold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1 text-slate-600 dark:text-slate-300">
                        {t('contentExtraction.chipWordDocx')}
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {errorMsg && (
                <div className="p-3.5 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 rounded-xl text-red-700 dark:text-red-300 text-xs flex items-center space-x-2">
                  <AlertCircle size={16} className="shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}
            </div>
          )}

          {/* Processing State */}
          {isProcessing && (
            <div className="py-12 px-4 text-center space-y-4">
              <div className="relative w-16 h-16 mx-auto">
                <Loader2 size={64} className="text-emerald-600 animate-spin" />
                <div className="absolute inset-0 flex items-center justify-center text-xs font-bold text-emerald-800 dark:text-emerald-300">
                  {progressPercent}%
                </div>
              </div>
              <div>
                <h4 className="font-bold text-slate-900 dark:text-white text-base">
                  {t('contentExtraction.processingTitle')}
                </h4>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  {progressMessage || t('contentExtraction.processingDefaultMsg')}
                </p>
              </div>
              <div className="w-full max-w-md mx-auto bg-slate-200 dark:bg-slate-700 rounded-full h-2 overflow-hidden">
                <div 
                  className="bg-emerald-600 h-full rounded-full transition-all duration-300 ease-out" 
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
            </div>
          )}

          {/* Results State */}
          {extractionResult && !isProcessing && (
            <div className="space-y-4">
              {/* Result Meta Bar */}
              <div className="p-3.5 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  {renderBadgeType(extractionResult.detectedType)}
                  {extractionResult.summary.tableCount > 0 && (
                    <span className="text-[11px] font-semibold bg-white dark:bg-slate-800 px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300">
                      {t('contentExtraction.countTables', { count: extractionResult.summary.tableCount })}
                    </span>
                  )}
                  {extractionResult.summary.listCount > 0 && (
                    <span className="text-[11px] font-semibold bg-white dark:bg-slate-800 px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300">
                      {t('contentExtraction.countLists', { count: extractionResult.summary.listCount })}
                    </span>
                  )}
                  {extractionResult.summary.headingCount > 0 && (
                    <span className="text-[11px] font-semibold bg-white dark:bg-slate-800 px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300">
                      {t('contentExtraction.countHeadings', { count: extractionResult.summary.headingCount })}
                    </span>
                  )}
                  {extractionResult.summary.paragraphCount > 0 && (
                    <span className="text-[11px] font-semibold bg-white dark:bg-slate-800 px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300">
                      {t('contentExtraction.countParagraphs', { count: extractionResult.summary.paragraphCount })}
                    </span>
                  )}
                </div>

                <div className="flex items-center space-x-1.5">
                  <div className="flex bg-slate-200 dark:bg-slate-700 p-0.5 rounded-lg text-xs font-semibold">
                    <button
                      type="button"
                      onClick={() => setActiveTab('preview')}
                      className={`px-2.5 py-1 rounded-md transition-all cursor-pointer ${
                        activeTab === 'preview' ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-2xs' : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {t('contentExtraction.viewPreview')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('raw')}
                      className={`px-2.5 py-1 rounded-md transition-all cursor-pointer ${
                        activeTab === 'raw' ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-2xs' : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {t('contentExtraction.viewRaw')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('code')}
                      className={`px-2.5 py-1 rounded-md transition-all cursor-pointer ${
                        activeTab === 'code' ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-2xs' : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {t('contentExtraction.viewHtml')}
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={handleCopy}
                    className="h-8 px-2.5 rounded-lg bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center space-x-1 cursor-pointer transition-all shadow-2xs"
                    title={t('contentExtraction.copyTitle')}
                  >
                    {copied ? <Check size={13} className="text-emerald-600" /> : <Copy size={13} />}
                    <span>{copied ? t('contentExtraction.copied') : t('contentExtraction.copy')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => { setExtractionResult(null); setErrorMsg(null); }}
                    className="h-8 px-2.5 rounded-lg bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center space-x-1 cursor-pointer transition-all shadow-2xs"
                    title={t('contentExtraction.newTitle')}
                  >
                    <RefreshCw size={13} />
                    <span>{t('contentExtraction.newBtn')}</span>
                  </button>
                </div>
              </div>

              {/* Viewer Content */}
              <div className="border border-slate-200 dark:border-slate-800 rounded-xl p-4 bg-white dark:bg-slate-900 max-h-[380px] overflow-y-auto">
                {activeTab === 'preview' && (
                  <div 
                    className="prose dark:prose-invert max-w-none text-slate-800 dark:text-slate-100 text-sm leading-relaxed"
                    dangerouslySetInnerHTML={{ __html: sanitizeRichHtml(extractionResult.formattedHtml) }}
                  />
                )}
                {activeTab === 'raw' && (
                  <pre className="font-mono text-xs text-slate-700 dark:text-slate-300 whitespace-pre-wrap select-all leading-relaxed">
                    {extractionResult.rawText}
                  </pre>
                )}
                {activeTab === 'code' && (
                  <pre className="font-mono text-xs text-emerald-700 dark:text-emerald-300 whitespace-pre-wrap select-all leading-relaxed bg-slate-50 dark:bg-slate-950 p-3 rounded-lg">
                    {extractionResult.formattedHtml}
                  </pre>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-600 rounded-xl text-xs font-bold transition-all cursor-pointer"
          >
            {t('contentExtraction.closeBtn')}
          </button>

          {extractionResult && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => handleApply('insert')}
                className="px-3.5 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 border border-slate-300 dark:border-slate-600 rounded-xl text-xs font-bold transition-all flex items-center space-x-1.5 cursor-pointer"
                title={t('contentExtraction.insertActiveTitle')}
              >
                <ArrowDown size={14} />
                <span>{t('contentExtraction.insertActiveBtn')}</span>
              </button>

              <button
                type="button"
                onClick={() => handleApply('newPage')}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-md hover:shadow-lg transition-all flex items-center space-x-1.5 cursor-pointer active:scale-98"
                title={t('contentExtraction.newPageTitle')}
              >
                <FileCheck size={14} />
                <span>{t('contentExtraction.newPageBtn')}</span>
              </button>

              <button
                type="button"
                onClick={() => handleApply('replace')}
                className="px-3 py-2 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-300 rounded-xl text-xs font-bold transition-all flex items-center space-x-1 cursor-pointer"
                title={t('contentExtraction.replacePageTitle')}
              >
                <span>{t('contentExtraction.replacePageBtn')}</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default ContentExtractionModal;
