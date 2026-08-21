import React, { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Download, ChevronDown, FileText, Image as ImageIcon, FileCode, File, Check, Share2, X, Loader2, Sheet as ExcelIcon, Sparkles, Layers, Box } from 'lucide-react';

export type ExportFormat = 
  | 'pdf' 
  | 'png-current' 
  | 'png-all' 
  | 'jpg-current' 
  | 'jpg-all' 
  | 'html-flipbook' 
  | 'docx' 
  | 'txt'
  | 'excel'
  | 'elements-pack'
  | 'element-selected';

interface ExportMenuProps {
  onExport: (format: ExportFormat, options?: any) => Promise<void>;
  isExporting: boolean;
  progressText: string | null;
  documentName: string;
  hasSelectedElement?: boolean;
  selectedElementName?: string;
  totalElementsCount?: number;
}

export function ExportMenu({ 
  onExport, 
  isExporting, 
  progressText, 
  documentName,
  hasSelectedElement = false,
  selectedElementName = "Élément",
  totalElementsCount = 0
}: ExportMenuProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [showOptions, setShowOptions] = useState<ExportFormat | null>(null);
  const [jpgQuality, setJpgQuality] = useState(0.9);
  const menuRef = useRef<HTMLDivElement>(null);

  // Close on outside click
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      const target = event.target as Element;
      if (menuRef.current && !menuRef.current.contains(target) && !target.closest('.export-menu-dropdown')) {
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
    
    let options = undefined;
    if (format.startsWith('jpg')) {
      options = { quality: jpgQuality };
    }
    
    onExport(format, options);
  };

  return (
    <>
      <div className="relative" ref={menuRef}>
        <button
          ref={buttonRef} onClick={(e) => {
          if (!isOpen && buttonRef.current) {
            setRect(buttonRef.current.getBoundingClientRect());
          }
          setIsOpen(!isOpen);
        }}
          disabled={isExporting}
          className={`flex items-center space-x-1.5 px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white cursor-pointer rounded-lg transition-colors text-sm font-bold shadow-sm ${isExporting ? 'opacity-50 cursor-not-allowed' : ''}`}
          title="Télécharger ou Exporter le document et les éléments"
        >
          <Download size={16} />
          <span className="hidden sm:inline">Télécharger / Exporter</span>
          <span className="inline sm:hidden">Exporter</span>
          <ChevronDown size={14} className={`transition-transform ml-1 ${isOpen ? 'rotate-180' : ''}`} />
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
              <h4 className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Format d'exportation</h4>
              <button onClick={() => setIsOpen(false)} className="sm:hidden text-slate-400 p-1 bg-slate-100 rounded-full"><X size={14}/></button>
            </div>
            
            <div className="overflow-y-auto flex-1 p-1.5 space-y-0.5 custom-scrollbar">
              
              <div className="px-2 pt-1.5 pb-0.5">
                <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">Document (Complet)</span>
              </div>
              <button onClick={() => handleSelect('pdf')} className="w-full flex items-center px-2 py-1.5 hover:bg-rose-50 rounded-lg text-left group transition-all border border-transparent hover:border-rose-100 cursor-pointer">
                <div className="w-6 h-6 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center shrink-0 group-hover:scale-110 transition-transform">
                  <FileText size={14} />
                </div>
                <div className="ml-2.5 flex-1">
                  <div className="text-[11px] font-bold text-slate-800 group-hover:text-rose-700">Document PDF</div>
                  <div className="text-[9px] text-slate-400">Pages + éléments inclus</div>
                </div>
              </button>

              <button onClick={() => handleSelect('html-flipbook')} className="w-full flex items-center px-2 py-1.5 hover:bg-indigo-50 rounded-lg text-left group transition-all border border-transparent hover:border-indigo-100 cursor-pointer">
                <div className="w-6 h-6 rounded-full bg-indigo-100 text-indigo-600 flex items-center justify-center shrink-0 group-hover:scale-110 transition-transform">
                  <FileCode size={14} />
                </div>
                <div className="ml-2.5 flex-1">
                  <div className="text-[11px] font-bold text-slate-800 group-hover:text-indigo-700">Flipbook HTML Interactif</div>
                  <div className="text-[9px] text-slate-400">Lecteur 3D + éléments</div>
                </div>
              </button>

              <div className="px-2 pt-2 pb-0.5">
                <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">Éléments Personnalisés</span>
              </div>
              
              {/* Pack Éléments personnalisés */}
              <button onClick={() => handleSelect('elements-pack')} className="w-full flex items-center px-2 py-1.5 hover:bg-violet-50 rounded-lg text-left group transition-all border border-transparent hover:border-violet-100 cursor-pointer">
                <div className="w-6 h-6 rounded-full bg-violet-100 text-violet-600 flex items-center justify-center shrink-0 group-hover:scale-110 transition-transform">
                  <Layers size={14} />
                </div>
                <div className="ml-2.5 flex-1">
                  <div className="text-[11px] font-bold text-slate-800 group-hover:text-violet-700 flex items-center justify-between">
                    <span>Pack Éléments (ZIP)</span>
                    {totalElementsCount > 0 && (
                      <span className="text-[9px] font-mono font-bold bg-violet-100 text-violet-700 px-1.5 py-0.2 rounded-full">{totalElementsCount}</span>
                    )}
                  </div>
                  <div className="text-[9px] text-slate-400">Images, stickers, formes, SVG</div>
                </div>
              </button>

              {/* Télécharger élément sélectionné */}
              <button 
                onClick={() => handleSelect('element-selected')} 
                disabled={!hasSelectedElement}
                className={`w-full flex items-center px-2 py-1.5 rounded-lg text-left group transition-all border border-transparent ${hasSelectedElement ? 'hover:bg-amber-50 hover:border-amber-100 cursor-pointer' : 'opacity-50 cursor-not-allowed bg-slate-50'}`}
              >
                <div className="w-6 h-6 rounded-full bg-amber-100 text-amber-600 flex items-center justify-center shrink-0 group-hover:scale-110 transition-transform">
                  <Box size={14} />
                </div>
                <div className="ml-2.5 flex-1">
                  <div className="text-[11px] font-bold text-slate-800 group-hover:text-amber-700">
                    Élément sélectionné
                  </div>
                  <div className="text-[9px] text-slate-400">
                    {hasSelectedElement ? `${selectedElementName} (PNG/SVG)` : "Sélectionner un élément"}
                  </div>
                </div>
              </button>

              <div className="px-2 pt-2 pb-0.5">
                <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">Images (Réseaux / Web)</span>
              </div>
              <button onClick={() => setShowOptions('png-all')} className="w-full flex items-center px-2 py-1.5 hover:bg-blue-50 rounded-lg text-left group transition-all border border-transparent hover:border-blue-100 cursor-pointer">
                <div className="w-6 h-6 rounded-full bg-blue-100 text-blue-600 flex items-center justify-center shrink-0 group-hover:scale-110 transition-transform">
                  <ImageIcon size={14} />
                </div>
                <div className="ml-2.5 flex-1">
                  <div className="text-[11px] font-bold text-slate-800 group-hover:text-blue-700">Images PNG</div>
                  <div className="text-[9px] text-slate-400">HD transparente / Page</div>
                </div>
              </button>
              <button onClick={() => setShowOptions('jpg-all')} className="w-full flex items-center px-2 py-1.5 hover:bg-orange-50 rounded-lg text-left group transition-all border border-transparent hover:border-orange-100 cursor-pointer">
                <div className="w-6 h-6 rounded-full bg-orange-100 text-orange-600 flex items-center justify-center shrink-0 group-hover:scale-110 transition-transform">
                  <ImageIcon size={14} />
                </div>
                <div className="ml-2.5 flex-1">
                  <div className="text-[11px] font-bold text-slate-800 group-hover:text-orange-700">Images JPG</div>
                  <div className="text-[9px] text-slate-400">Compressées / Réseaux</div>
                </div>
              </button>

              <div className="px-2 pt-2 pb-0.5">
                <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">Bureautique</span>
              </div>
              
              <button onClick={() => handleSelect('docx')} className="w-full flex items-center px-2 py-1.5 hover:bg-cyan-50 rounded-lg text-left group transition-all border border-transparent hover:border-cyan-100 cursor-pointer">
                <div className="w-6 h-6 rounded-full bg-cyan-100 text-cyan-600 flex items-center justify-center shrink-0 group-hover:scale-110 transition-transform">
                  <File size={14} />
                </div>
                <div className="ml-2.5 flex-1">
                  <div className="text-[11px] font-bold text-slate-800 group-hover:text-cyan-700">Word (.docx)</div>
                </div>
              </button>
              
              <button onClick={() => handleSelect('excel')} className="w-full flex items-center px-2 py-1.5 hover:bg-emerald-50 rounded-lg text-left group transition-all border border-transparent hover:border-emerald-100 cursor-pointer">
                <div className="w-6 h-6 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center shrink-0 group-hover:scale-110 transition-transform">
                  <ExcelIcon size={14} />
                </div>
                <div className="ml-2.5 flex-1">
                  <div className="text-[11px] font-bold text-slate-800 group-hover:text-emerald-700">Excel (.xlsx)</div>
                </div>
              </button>
              
              <button onClick={() => handleSelect('txt')} className="w-full flex items-center px-2 py-1.5 hover:bg-slate-100 rounded-lg text-left group transition-all border border-transparent hover:border-slate-200 cursor-pointer">
                <div className="w-6 h-6 rounded-full bg-slate-200 text-slate-600 flex items-center justify-center shrink-0 group-hover:scale-110 transition-transform">
                  <FileText size={14} />
                </div>
                <div className="ml-2.5 flex-1">
                  <div className="text-[11px] font-bold text-slate-800 group-hover:text-slate-700">Texte brut (.txt)</div>
                </div>
              </button>
            </div>
          </div>
        )}

        {isOpen && showOptions && showOptions.startsWith('png') && (
          <div className="absolute right-0 top-0 mt-0 w-52 bg-white rounded-xl shadow-2xl border border-slate-200 py-2 z-[999] flex flex-col animate-in slide-in-from-top-2 duration-200">
            <div className="px-4 py-3 border-b border-slate-100 flex justify-between items-center bg-blue-50">
              <h4 className="text-xs font-bold text-blue-800 uppercase tracking-wider">Export PNG</h4>
              <button onClick={() => setShowOptions(null)} className="text-blue-500 hover:bg-blue-200 p-1 rounded-full transition-colors cursor-pointer"><X size={14}/></button>
            </div>
            <div className="p-3 space-y-2">
              <button onClick={() => handleSelect('png-current')} className="w-full p-2.5 text-xs font-bold text-slate-700 bg-slate-50 hover:bg-blue-50 hover:text-blue-700 border border-slate-100 hover:border-blue-200 rounded-lg text-left transition-all cursor-pointer">
                Page actuelle uniquement
              </button>
              <button onClick={() => handleSelect('png-all')} className="w-full p-2.5 text-xs font-bold text-slate-700 bg-slate-50 hover:bg-blue-50 hover:text-blue-700 border border-slate-100 hover:border-blue-200 rounded-lg text-left transition-all cursor-pointer">
                Toutes les pages (ZIP)
              </button>
            </div>
          </div>
        )}

        {isOpen && showOptions && showOptions.startsWith('jpg') && (
          <div className="absolute right-0 top-0 mt-0 w-52 bg-white rounded-xl shadow-2xl border border-slate-200 py-2 z-[999] flex flex-col animate-in slide-in-from-top-2 duration-200">
            <div className="px-4 py-3 border-b border-orange-100 flex justify-between items-center bg-orange-50">
              <h4 className="text-xs font-bold text-orange-800 uppercase tracking-wider">Export JPG</h4>
              <button onClick={() => setShowOptions(null)} className="text-orange-500 hover:bg-orange-200 p-1 rounded-full transition-colors cursor-pointer"><X size={14}/></button>
            </div>
            <div className="p-3">
              <div className="mb-3">
                <div className="flex justify-between items-center mb-1">
                  <label className="text-[10px] font-bold text-slate-500 uppercase">Qualité</label>
                  <span className="text-[10px] font-bold text-orange-600 bg-orange-100 px-2 py-0.5 rounded-full">{Math.round(jpgQuality * 100)}%</span>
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
                <button onClick={() => handleSelect('jpg-current', true)} className="w-full p-2.5 text-xs font-bold text-slate-700 bg-slate-50 hover:bg-orange-50 hover:text-orange-700 border border-slate-100 hover:border-orange-200 rounded-lg text-left transition-all cursor-pointer">
                  Page actuelle uniquement
                </button>
                <button onClick={() => handleSelect('jpg-all', true)} className="w-full p-2.5 text-xs font-bold text-slate-700 bg-slate-50 hover:bg-orange-50 hover:text-orange-700 border border-slate-100 hover:border-orange-200 rounded-lg text-left transition-all cursor-pointer">
                  Toutes les pages (ZIP)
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
            {/* Background decoration */}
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
              
              <h3 className="mt-6 text-xl font-bold text-slate-800 text-center">Préparation du fichier</h3>
              <p className="mt-2 text-sm font-medium text-slate-500 text-center">
                {documentName}
              </p>
              
              <div className="mt-6 w-full bg-slate-100 rounded-full h-2 overflow-hidden">
                <div className="bg-blue-600 h-full rounded-full animate-[pulse_1s_ease-in-out_infinite]" style={{ width: '100%' }}></div>
              </div>
              
              <p className="mt-4 text-xs font-bold text-blue-600 bg-blue-50 px-4 py-2 rounded-full uppercase tracking-wider">
                {progressText || "Veuillez patienter..."}
              </p>
            </div>
          </div>
        </div>,
        document.body
      )}
    </>
  );
}
