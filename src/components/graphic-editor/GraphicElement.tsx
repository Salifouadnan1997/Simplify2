import React, { useState, useRef, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Rnd } from 'react-rnd';
import { DocumentElement } from '../../types';
import { getElementTypeLabel } from '../../i18n';
import { Edit3, RefreshCw, Trash2, Copy, Check, X } from 'lucide-react';
import { sanitizeSvgMarkup } from '../../lib/sanitizeHtml';

interface GraphicElementProps {
  element: DocumentElement;
  isSelected: boolean;
  onSelect: (id: string, e: React.MouseEvent | React.TouchEvent) => void;
  onChange: (id: string, changes: Partial<DocumentElement>) => void;
  onDelete?: (id: string) => void;
  onDuplicate?: (el: DocumentElement) => void;
  onOpenModifier?: (el: DocumentElement) => void;
  zoom: number;
}

export default function GraphicElement({
  element,
  isSelected,
  onSelect,
  onChange,
  onDelete,
  onDuplicate,
  onOpenModifier,
  zoom,
}: GraphicElementProps) {
  const { t, i18n } = useTranslation();
  const [isEditingText, setIsEditingText] = useState(false);
  const [tempText, setTempText] = useState(element.content || '');
  const textInputRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setTempText(element.content || '');
  }, [element.content]);

  useEffect(() => {
    if (isEditingText && textInputRef.current) {
      textInputRef.current.focus();
      textInputRef.current.select();
    }
  }, [isEditingText]);

  const handleDoubleClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (element.isLocked) return;
    if (element.type === 'text') {
      if (onOpenModifier) {
        onOpenModifier(element);
      } else {
        setIsEditingText(true);
      }
    } else if (element.type === 'image') {
      fileInputRef.current?.click();
    }
  };

  const handleSaveText = () => {
    onChange(element.id, { content: tempText });
    setIsEditingText(false);
  };

  const handleCancelText = () => {
    setTempText(element.content || '');
    setIsEditingText(false);
  };

  const handleImageFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      const dataUrl = event.target?.result as string;
      if (dataUrl) {
        onChange(element.id, { content: dataUrl });
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleDropImage = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (element.type !== 'image' || element.isLocked) return;
    const file = e.dataTransfer.files?.[0];
    if (file && file.type.startsWith('image/')) {
      const reader = new FileReader();
      reader.onload = (event) => {
        const dataUrl = event.target?.result as string;
        if (dataUrl) {
          onChange(element.id, { content: dataUrl });
        }
      };
      reader.readAsDataURL(file);
    }
  };

  const renderContent = () => {
    switch (element.type) {
      case 'text': {
        if (isEditingText) {
          return (
            <div className="relative w-full h-full">
              <textarea
                ref={textInputRef}
                value={tempText}
                onChange={(e) => setTempText(e.target.value)}
                onBlur={handleSaveText}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') handleCancelText();
                }}
                style={{
                  width: '100%',
                  height: '100%',
                  minHeight: '100%',
                  fontFamily: element.fontFamily || 'Inter, sans-serif',
                  fontSize: Math.max(10, (element.fontSize || 16) * zoom),
                  fontWeight: element.fontWeight || 'normal',
                  fontStyle: element.fontStyle || 'normal',
                  textDecoration: element.textDecoration || 'none',
                  color: element.color || '#000000',
                  textAlign: (element.textAlign as any) || 'left',
                  backgroundColor: 'rgba(255, 255, 255, 0.95)',
                  letterSpacing: element.letterSpacing ? `${element.letterSpacing}px` : undefined,
                  lineHeight: element.lineHeight || 1.3,
                  border: '2px solid #3b82f6',
                  outline: 'none',
                  resize: 'none',
                  padding: '4px',
                  borderRadius: `${Math.max(2, (element.borderRadius || 0) * zoom)}px`,
                  wordBreak: 'break-word',
                  whiteSpace: 'pre-wrap',
                  boxShadow: '0 4px 16px rgba(0,0,0,0.15)',
                  zIndex: 1000,
                }}
              />
              {/* Confirm / Cancel floating toolbar */}
              <div
                className="absolute -top-9 left-0 flex items-center space-x-1 bg-slate-900/90 backdrop-blur-md text-white px-2 py-1 rounded-md shadow-xl text-xs z-50 pointer-events-auto"
                onMouseDown={(e) => e.stopPropagation()}
              >
                <button
                  type="button"
                  onClick={handleSaveText}
                  className="flex items-center space-x-1 px-1.5 py-0.5 bg-emerald-600 hover:bg-emerald-700 rounded text-white font-medium"
                  title="Valider la modification"
                >
                  <Check size={12} />
                  <span>Valider</span>
                </button>
                <button
                  type="button"
                  onClick={handleCancelText}
                  className="p-1 hover:bg-slate-700 rounded text-slate-300 hover:text-white"
                  title="Annuler"
                >
                  <X size={12} />
                </button>
              </div>
            </div>
          );
        }

        return (
          <div
            onDoubleClick={handleDoubleClick}
            style={{
              width: '100%',
              height: '100%',
              fontFamily: element.fontFamily || 'Inter, sans-serif',
              fontSize: Math.max(6, (element.fontSize || 16) * zoom),
              fontWeight: element.fontWeight || 'normal',
              fontStyle: element.fontStyle || 'normal',
              textDecoration: element.textDecoration || 'none',
              color: element.color || '#000000',
              textAlign: (element.textAlign as any) || 'left',
              backgroundColor: element.backgroundColor || 'transparent',
              border: element.borderWidth ? `${(element.borderWidth || 0) * zoom}px solid ${element.borderColor || 'transparent'}` : undefined,
              borderRadius: `${(element.borderRadius || 0) * zoom}px`,
              opacity: element.opacity !== undefined ? element.opacity : 1,
              display: 'flex',
              alignItems: 'flex-start',
              justifyContent: element.textAlign === 'center' ? 'center' : element.textAlign === 'right' ? 'flex-end' : 'flex-start',
              wordBreak: 'break-word',
              whiteSpace: element.content?.includes('\n') ? 'pre-wrap' : 'nowrap',
              letterSpacing: element.letterSpacing ? `${element.letterSpacing}px` : undefined,
              lineHeight: element.lineHeight || 1.3,
              padding: '2px',
              userSelect: 'none',
              cursor: isSelected ? 'move' : 'pointer',
            }}
          >
            {element.content || 'Double-cliquez pour éditer'}
          </div>
        );
      }

      case 'image':
        return (
          <div
            onDoubleClick={handleDoubleClick}
            onDragOver={(e) => e.preventDefault()}
            onDrop={handleDropImage}
            style={{
              width: '100%',
              height: '100%',
              borderRadius: `${(element.borderRadius || 0) * zoom}px`,
              overflow: 'hidden',
              opacity: element.opacity !== undefined ? element.opacity : 1,
              border: element.borderWidth ? `${(element.borderWidth || 0) * zoom}px solid ${element.borderColor || 'transparent'}` : undefined,
              cursor: isSelected ? 'move' : 'pointer',
            }}
            title="Double-cliquez ou déposez une image pour remplacer"
          >
            <img
              src={element.content}
              alt="Document element"
              style={{
                width: '100%',
                height: '100%',
                objectFit: 'contain',
                pointerEvents: 'none',
              }}
              draggable={false}
            />
          </div>
        );

      case 'shape': {
        if (element.content && (element.content.startsWith('<svg') || element.content.includes('<svg'))) {
          return (
            <div
              style={{
                width: '100%',
                height: '100%',
                opacity: element.opacity !== undefined ? element.opacity : 1,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                overflow: 'hidden',
                pointerEvents: 'none',
              }}
              dangerouslySetInnerHTML={{ __html: sanitizeSvgMarkup(element.content) }}
            />
          );
        }

        let clipPath: string | undefined = undefined;
        if (element.tableTheme === 'triangle') {
          clipPath = 'polygon(50% 0%, 0% 100%, 100% 100%)';
        } else if (element.tableTheme === 'star') {
          clipPath = 'polygon(50% 0%, 61% 35%, 98% 35%, 68% 57%, 79% 91%, 50% 70%, 21% 91%, 32% 57%, 2% 35%, 39% 35%)';
        } else if (element.tableTheme === 'diamond') {
          clipPath = 'polygon(50% 0%, 100% 50%, 50% 100%, 0% 50%)';
        } else if (element.tableTheme === 'arrow-right') {
          clipPath = 'polygon(0% 20%, 60% 20%, 60% 0%, 100% 50%, 60% 100%, 60% 80%, 0% 80%)';
        } else if (element.tableTheme === 'speech-bubble') {
          clipPath = 'polygon(0% 0%, 100% 0%, 100% 75%, 60% 75%, 40% 100%, 45% 75%, 0% 75%)';
        }

        return (
          <div
            style={{
              width: '100%',
              height: '100%',
              backgroundColor: element.backgroundColor || '#3b82f6',
              border: element.borderWidth ? `${(element.borderWidth || 0) * zoom}px solid ${element.borderColor || 'transparent'}` : undefined,
              borderRadius: `${(element.borderRadius || 0) * zoom}px`,
              opacity: element.opacity !== undefined ? element.opacity : 1,
              clipPath,
              cursor: isSelected ? 'move' : 'pointer',
            }}
          />
        );
      }

      case 'table': {
        let tableData: { headers?: string[]; rows?: string[][] } = { headers: [], rows: [] };
        try {
          if (element.content && typeof element.content === 'string') {
            tableData = JSON.parse(element.content);
          }
        } catch (e) {
          // ignore
        }
        const headers = tableData.headers && tableData.headers.length > 0
          ? tableData.headers
          : ['Rubrique', 'Valeur'];
        const rows = tableData.rows && tableData.rows.length > 0
          ? tableData.rows
          : [['Exemple 1', 'Donnée 1'], ['Exemple 2', 'Donnée 2']];

        return (
          <div
            style={{
              width: '100%',
              height: '100%',
              backgroundColor: element.backgroundColor || '#ffffff',
              border: `${(element.borderWidth || 1) * zoom}px solid ${element.borderColor || '#cbd5e1'}`,
              borderRadius: `${(element.borderRadius || 4) * zoom}px`,
              overflow: 'auto',
              display: 'flex',
              flexDirection: 'column',
              fontSize: (element.fontSize || 12) * zoom,
              fontFamily: element.fontFamily || 'Inter, sans-serif',
              opacity: element.opacity !== undefined ? element.opacity : 1,
            }}
          >
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-100 dark:bg-slate-800 border-b border-slate-300">
                  {headers.map((h, hIdx) => (
                    <th key={hIdx} className="p-1.5 font-bold border-r border-slate-200 last:border-r-0 truncate text-slate-700 dark:text-slate-200">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row, rIdx) => (
                  <tr key={rIdx} className="border-b border-slate-200 last:border-b-0 hover:bg-slate-50 dark:hover:bg-slate-800/50">
                    {row.map((cell, cIdx) => (
                      <td key={cIdx} className="p-1.5 border-r border-slate-200 last:border-r-0 truncate text-slate-800 dark:text-slate-300">
                        {cell}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      }

      default:
        return <div>{getElementTypeLabel(element.type, t, i18n.language)}</div>;
    }
  };

  return (
    <Rnd
      position={{ x: element.x * zoom, y: element.y * zoom }}
      size={{ width: element.width * zoom, height: element.height * zoom }}
      onDragStart={(e) => {
        onSelect(element.id, e as any);
      }}
      onDragStop={(_e, d) => {
        onChange(element.id, { x: Math.round(d.x / zoom), y: Math.round(d.y / zoom) });
      }}
      onResizeStop={(_e, _direction, ref, _delta, position) => {
        onChange(element.id, {
          width: Math.round(parseInt(ref.style.width, 10) / zoom),
          height: Math.round(parseInt(ref.style.height, 10) / zoom),
          x: Math.round(position.x / zoom),
          y: Math.round(position.y / zoom),
        });
      }}
      bounds="parent"
      className={`${
        isSelected
          ? 'ring-2 ring-blue-500 shadow-lg ring-offset-1 z-30'
          : 'hover:ring-1 hover:ring-blue-400/60'
      } transition-shadow group`}
      style={{
        zIndex: isSelected ? 100 : (element.zIndex || 1),
        display: element.isVisible === false ? 'none' : 'flex',
        position: 'absolute',
      }}
      disableDragging={element.isLocked || isEditingText}
      enableResizing={!element.isLocked && !isEditingText}
      onClick={(e) => {
        e.stopPropagation();
        onSelect(element.id, e);
      }}
    >
      {/* Hidden file input for image replacement */}
      {element.type === 'image' && (
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={handleImageFileChange}
        />
      )}

      {/* FLOATING ACTION TOOLBAR when element is selected */}
      {isSelected && !isEditingText && !element.isLocked && (
        <div
          className="absolute -top-10 left-0 flex items-center space-x-1 bg-slate-900/95 backdrop-blur-sm text-white px-2 py-1 rounded-lg shadow-xl text-xs z-50 whitespace-nowrap pointer-events-auto"
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
        >
          {/* Text: Modify button */}
          {element.type === 'text' && (
            <button
              type="button"
              onMouseDown={(e) => e.stopPropagation()}
              onTouchStart={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                e.preventDefault();
                if (onOpenModifier) {
                  onOpenModifier(element);
                } else {
                  setIsEditingText(true);
                }
              }}
              className="flex items-center space-x-1 px-2.5 py-1 bg-blue-600 hover:bg-blue-700 active:bg-blue-800 rounded-md text-white font-semibold transition-colors cursor-pointer shadow-sm"
              title="Modifier le texte"
            >
              <Edit3 size={12} />
              <span>Modifier</span>
            </button>
          )}

          {/* Image: Replace button */}
          {element.type === 'image' && (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex items-center space-x-1 px-2 py-0.5 bg-indigo-600 hover:bg-indigo-700 rounded text-white font-medium transition-colors"
              title="Remplacer l'image"
            >
              <RefreshCw size={12} />
              <span>Remplacer</span>
            </button>
          )}

          {/* Duplicate button */}
          {onDuplicate && (
            <button
              type="button"
              onClick={() => onDuplicate(element)}
              className="p-1 hover:bg-slate-700 rounded text-slate-300 hover:text-white transition-colors"
              title="Dupliquer"
            >
              <Copy size={12} />
            </button>
          )}

          {/* Delete button */}
          {onDelete && (
            <button
              type="button"
              onClick={() => onDelete(element.id)}
              className="p-1 hover:bg-red-600 rounded text-red-300 hover:text-white transition-colors"
              title="Supprimer"
            >
              <Trash2 size={12} />
            </button>
          )}
        </div>
      )}

      {renderContent()}
    </Rnd>
  );
}
