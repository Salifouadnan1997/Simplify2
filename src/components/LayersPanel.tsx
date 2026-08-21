import React from 'react';
import { Layers, ChevronUp, ChevronDown, Trash2 } from 'lucide-react';
import { SmartDocument, DocumentElement } from '../types';
import { useTranslation } from 'react-i18next';

interface LayersPanelProps {
  document: SmartDocument;
  onUpdateElements: (elements: DocumentElement[]) => void;
  selectedElementIds: string[];
  onSelectElement: (id: string) => void;
}

export default function LayersPanel({ document, onUpdateElements, selectedElementIds, onSelectElement }: LayersPanelProps) {
  const { t } = useTranslation();
  const elements = document.elements || [];

  // Sort elements by zIndex descending (top layer first)
  const sortedElements = [...elements].sort((a, b) => (b.zIndex || 0) - (a.zIndex || 0));

  const moveLayer = (id: string, direction: 'up' | 'down') => {
    const currentIndex = sortedElements.findIndex(el => el.id === id);
    if (currentIndex === -1) return;
    
    if (direction === 'up' && currentIndex > 0) {
      // Swap zIndex with the element above it in the list (which has a higher zIndex)
      const elToMove = sortedElements[currentIndex];
      const elAbove = sortedElements[currentIndex - 1];
      
      const newElements = elements.map(el => {
        if (el.id === elToMove.id) return { ...el, zIndex: elAbove.zIndex || currentIndex };
        if (el.id === elAbove.id) return { ...el, zIndex: elToMove.zIndex || (currentIndex + 1) };
        return el;
      });
      onUpdateElements(newElements);
    } else if (direction === 'down' && currentIndex < sortedElements.length - 1) {
      // Swap zIndex with the element below it
      const elToMove = sortedElements[currentIndex];
      const elBelow = sortedElements[currentIndex + 1];
      
      const newElements = elements.map(el => {
        if (el.id === elToMove.id) return { ...el, zIndex: elBelow.zIndex || currentIndex };
        if (el.id === elBelow.id) return { ...el, zIndex: elToMove.zIndex || (currentIndex - 1) };
        return el;
      });
      onUpdateElements(newElements);
    }
  };

  const handleDeleteLayer = (id: string) => {
    onUpdateElements(elements.filter(el => el.id !== id));
  };

  return (
    <div className="h-full flex flex-col bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 w-full md:w-[320px] lg:w-[350px]">
      <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-white dark:bg-slate-900 shrink-0">
        <div className="flex items-center space-x-2 text-slate-800 dark:text-white">
          <Layers size={20} className="text-indigo-600 dark:text-indigo-400" />
          <h2 className="text-sm font-bold">Calques</h2>
        </div>
      </div>
      
      <div className="flex-1 overflow-y-auto p-4 space-y-2">
        {sortedElements.length === 0 ? (
          <div className="text-center text-slate-500 text-xs py-10">
            Aucun calque n'est présent sur ce document.
          </div>
        ) : (
          sortedElements.map((el, idx) => (
            <div 
              key={el.id}
              onClick={() => onSelectElement(el.id)}
              className={`flex items-center justify-between p-2 rounded-lg border ${
                selectedElementIds.includes(el.id)
                  ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-900/20 dark:border-indigo-500/50'
                  : 'border-slate-200 bg-white hover:bg-slate-50 dark:bg-slate-800 dark:border-slate-700 dark:hover:bg-slate-700/50'
              } cursor-pointer transition-colors`}
            >
              <div className="flex items-center space-x-3 overflow-hidden">
                <div className="w-8 h-8 rounded bg-slate-100 dark:bg-slate-900 flex items-center justify-center shrink-0 border border-slate-200 dark:border-slate-700">
                  {el.type === 'text' && <span className="text-xs font-bold text-slate-500">T</span>}
                  {el.type === 'image' && <img src={el.content} className="w-full h-full object-cover rounded" alt="layer" />}
                  {el.type === 'shape' && <div className="w-4 h-4" style={{ backgroundColor: el.color, borderRadius: el.content === 'circle' ? '50%' : '0' }} />}
                  {el.type === 'table' && <span className="text-xs text-slate-500">TBL</span>}
                </div>
                <div className="truncate">
                  <div className="text-xs font-bold text-slate-700 dark:text-slate-200 truncate">
                    {el.type === 'text' ? el.content.replace(/<[^>]+>/g, '').substring(0, 20) || 'Texte' 
                     : el.type === 'image' ? 'Image'
                     : el.type === 'shape' ? 'Forme' : 'Tableau'}
                  </div>
                  <div className="text-[10px] text-slate-400">Page {el.pageIndex + 1}</div>
                </div>
              </div>
              
              <div className="flex items-center space-x-1">
                <div className="flex flex-col">
                  <button 
                    onClick={(e) => { e.stopPropagation(); moveLayer(el.id, 'up'); }}
                    disabled={idx === 0}
                    className="p-0.5 text-slate-400 hover:text-indigo-600 disabled:opacity-30 disabled:hover:text-slate-400"
                  >
                    <ChevronUp size={14} />
                  </button>
                  <button 
                    onClick={(e) => { e.stopPropagation(); moveLayer(el.id, 'down'); }}
                    disabled={idx === sortedElements.length - 1}
                    className="p-0.5 text-slate-400 hover:text-indigo-600 disabled:opacity-30 disabled:hover:text-slate-400"
                  >
                    <ChevronDown size={14} />
                  </button>
                </div>
                <button 
                  onClick={(e) => { e.stopPropagation(); handleDeleteLayer(el.id); }}
                  className="p-1.5 text-red-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20 rounded transition-colors"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
