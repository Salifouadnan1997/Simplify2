import React, { useRef } from 'react';
import { DocumentElement } from '../../types';
import {
  Bold, Italic, Underline, AlignLeft, AlignCenter, AlignRight,
  Download, Copy, Trash2, Lock, Unlock, ArrowUp, ArrowDown,
  RefreshCw, Type, Image as ImageIcon, Edit3
} from 'lucide-react';
import { PREMIUM_FONTS } from '../CanvaProPanel';

interface GraphicPropertiesProps {
  element: DocumentElement;
  onChange: (id: string, changes: Partial<DocumentElement>) => void;
  onExportElement: () => void;
  onDuplicateElement?: (el: DocumentElement) => void;
  onDeleteElement?: (id: string) => void;
  onOpenModifier?: (el: DocumentElement) => void;
}

export default function GraphicProperties({
  element,
  onChange,
  onExportElement,
  onDuplicateElement,
  onDeleteElement,
  onOpenModifier,
}: GraphicPropertiesProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleChange = (name: string, value: any) => {
    onChange(element.id, { [name]: value });
  };

  const handleImageReplace = (e: React.ChangeEvent<HTMLInputElement>) => {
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

  const isText = element.type === 'text';
  const isShape = element.type === 'shape';
  const isImage = element.type === 'image';

  return (
    <div className="min-h-12 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex items-center px-4 py-1.5 z-20 text-xs space-x-3 shrink-0 overflow-x-auto shadow-sm">
      {/* Element Type Indicator */}
      <div className="flex items-center space-x-1.5 bg-slate-100 dark:bg-slate-800 px-2.5 py-1 rounded-lg shrink-0 font-bold text-slate-700 dark:text-slate-300">
        {isText && <Type size={14} className="text-blue-600" />}
        {isImage && <ImageIcon size={14} className="text-indigo-600" />}
        <span className="capitalize">{element.type === 'shape' ? 'Forme' : element.type === 'text' ? 'Texte' : element.type === 'image' ? 'Image' : 'Élément'}</span>
      </div>

      {/* TEXT SPECIFIC CONTROLS */}
      {isText && (
        <>
          {/* Direct Text Editor Field */}
          <div className="flex items-center space-x-1.5 shrink-0 bg-slate-50 dark:bg-slate-800/80 p-1 rounded-lg border border-slate-200 dark:border-slate-700">
            <span className="text-slate-500 font-medium pl-1">Texte :</span>
            <input
              type="text"
              value={element.content || ''}
              onChange={(e) => handleChange('content', e.target.value)}
              placeholder="Modifier le texte ici..."
              className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 rounded px-2 py-1 text-slate-800 dark:text-slate-200 w-36 sm:w-52 focus:w-64 transition-all font-medium focus:ring-1 focus:ring-blue-500 focus:outline-none"
              title="Modifier le contenu du texte"
            />
            {onOpenModifier && (
              <button
                type="button"
                onClick={() => onOpenModifier(element)}
                className="flex items-center space-x-1 px-2.5 py-1 bg-blue-600 hover:bg-blue-700 active:bg-blue-800 rounded text-white font-semibold transition-colors shadow-sm cursor-pointer"
                title="Ouvrir l'éditeur de texte complet"
              >
                <Edit3 size={12} />
                <span>Modifier</span>
              </button>
            )}
          </div>

          {/* Font Family Selector */}
          <select
            value={element.fontFamily || 'Inter, sans-serif'}
            onChange={(e) => handleChange('fontFamily', e.target.value)}
            className="border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-lg px-2 py-1 text-slate-800 dark:text-slate-200 max-w-[130px] truncate"
          >
            {PREMIUM_FONTS.map((font, idx) => (
              <option key={idx} value={`${font.value}, sans-serif`}>
                {font.name}
              </option>
            ))}
          </select>

          {/* Font Size with minus and plus */}
          <div className="flex items-center space-x-1 border border-slate-200 dark:border-slate-700 rounded-lg p-0.5 bg-slate-50 dark:bg-slate-800 shrink-0">
            <button
              onClick={() => handleChange('fontSize', Math.max(8, (element.fontSize || 16) - 2))}
              className="w-6 h-6 flex items-center justify-center hover:bg-slate-200 dark:hover:bg-slate-700 rounded text-slate-600 dark:text-slate-300 font-bold"
            >
              -
            </button>
            <input
              type="number"
              value={element.fontSize || 16}
              onChange={(e) => handleChange('fontSize', Math.max(6, parseInt(e.target.value, 10) || 16))}
              className="w-10 text-center bg-transparent border-0 font-semibold text-slate-800 dark:text-slate-200 focus:outline-none"
            />
            <button
              onClick={() => handleChange('fontSize', (element.fontSize || 16) + 2)}
              className="w-6 h-6 flex items-center justify-center hover:bg-slate-200 dark:hover:bg-slate-700 rounded text-slate-600 dark:text-slate-300 font-bold"
            >
              +
            </button>
          </div>

          {/* Text Color Picker */}
          <div className="flex items-center space-x-1 shrink-0" title="Couleur du texte">
            <label className="flex items-center space-x-1 cursor-pointer p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700">
              <span className="font-extrabold text-xs px-1 border-b-2" style={{ borderColor: element.color || '#000000', color: element.color || '#000000' }}>A</span>
              <input
                type="color"
                value={element.color || '#000000'}
                onChange={(e) => handleChange('color', e.target.value)}
                className="sr-only"
              />
            </label>
          </div>

          {/* Background Color Picker */}
          <div className="flex items-center space-x-1 shrink-0" title="Couleur de fond du texte">
            <label className="flex items-center space-x-1 cursor-pointer p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700">
              <div className="w-4 h-4 rounded border border-slate-300" style={{ backgroundColor: element.backgroundColor || 'transparent' }} />
              <input
                type="color"
                value={element.backgroundColor && element.backgroundColor !== 'transparent' ? element.backgroundColor : '#ffffff'}
                onChange={(e) => handleChange('backgroundColor', e.target.value)}
                className="sr-only"
              />
            </label>
          </div>

          {/* Bold, Italic, Underline */}
          <div className="flex items-center space-x-0.5 border border-slate-200 dark:border-slate-700 rounded-lg p-0.5 bg-slate-50 dark:bg-slate-800 shrink-0">
            <button
              onClick={() => handleChange('fontWeight', element.fontWeight === 'bold' || element.fontWeight === '900' ? 'normal' : 'bold')}
              className={`p-1.5 rounded transition-colors ${
                element.fontWeight === 'bold' || element.fontWeight === '900'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
              title="Gras"
            >
              <Bold size={13} />
            </button>
            <button
              onClick={() => handleChange('fontStyle', element.fontStyle === 'italic' ? 'normal' : 'italic')}
              className={`p-1.5 rounded transition-colors ${
                element.fontStyle === 'italic'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
              title="Italique"
            >
              <Italic size={13} />
            </button>
            <button
              onClick={() => handleChange('textDecoration', element.textDecoration === 'underline' ? 'none' : 'underline')}
              className={`p-1.5 rounded transition-colors ${
                element.textDecoration === 'underline'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
              title="Souligné"
            >
              <Underline size={13} />
            </button>
          </div>

          {/* Alignment */}
          <div className="flex items-center space-x-0.5 border border-slate-200 dark:border-slate-700 rounded-lg p-0.5 bg-slate-50 dark:bg-slate-800 shrink-0">
            <button
              onClick={() => handleChange('textAlign', 'left')}
              className={`p-1.5 rounded transition-colors ${
                element.textAlign === 'left' || !element.textAlign
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
              title="Aligner à gauche"
            >
              <AlignLeft size={13} />
            </button>
            <button
              onClick={() => handleChange('textAlign', 'center')}
              className={`p-1.5 rounded transition-colors ${
                element.textAlign === 'center'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
              title="Centrer"
            >
              <AlignCenter size={13} />
            </button>
            <button
              onClick={() => handleChange('textAlign', 'right')}
              className={`p-1.5 rounded transition-colors ${
                element.textAlign === 'right'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
              title="Aligner à droite"
            >
              <AlignRight size={13} />
            </button>
          </div>
        </>
      )}

      {/* IMAGE CONTROLS */}
      {isImage && (
        <>
          {/* Replace Image Button */}
          <label className="flex items-center space-x-1.5 px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg cursor-pointer font-medium shadow-sm transition-all shrink-0">
            <RefreshCw size={13} />
            <span>Remplacer l'image</span>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={handleImageReplace}
            />
          </label>

          <div className="flex items-center space-x-1 shrink-0">
            <span className="text-slate-500">Arrondi :</span>
            <input
              type="number"
              min="0"
              max="200"
              value={element.borderRadius || 0}
              onChange={(e) => handleChange('borderRadius', Math.max(0, parseInt(e.target.value, 10) || 0))}
              className="w-12 border border-slate-200 dark:border-slate-700 rounded px-1.5 py-1 bg-white dark:bg-slate-800 text-center"
            />
          </div>
        </>
      )}

      {/* SHAPE CONTROLS */}
      {isShape && !element.content?.startsWith('<svg') && (
        <>
          {/* Fill color */}
          <div className="flex items-center space-x-1 shrink-0">
            <span className="text-slate-500">Remplissage :</span>
            <label className="cursor-pointer flex items-center space-x-1 p-1 rounded border border-slate-200 dark:border-slate-700">
              <div className="w-5 h-5 rounded shadow-sm border border-slate-300" style={{ backgroundColor: element.backgroundColor || '#3b82f6' }} />
              <input
                type="color"
                value={element.backgroundColor || '#3b82f6'}
                onChange={(e) => handleChange('backgroundColor', e.target.value)}
                className="sr-only"
              />
            </label>
          </div>

          {/* Border color & width */}
          <div className="flex items-center space-x-1 shrink-0">
            <span className="text-slate-500">Contour :</span>
            <label className="cursor-pointer flex items-center space-x-1 p-1 rounded border border-slate-200 dark:border-slate-700">
              <div className="w-5 h-5 rounded shadow-sm border border-slate-300" style={{ backgroundColor: element.borderColor || '#000000' }} />
              <input
                type="color"
                value={element.borderColor || '#000000'}
                onChange={(e) => handleChange('borderColor', e.target.value)}
                className="sr-only"
              />
            </label>
            <input
              type="number"
              min="0"
              max="30"
              value={element.borderWidth || 0}
              onChange={(e) => handleChange('borderWidth', Math.max(0, parseInt(e.target.value, 10) || 0))}
              className="w-12 border border-slate-200 dark:border-slate-700 rounded px-1.5 py-1 bg-white dark:bg-slate-800 text-center"
              title="Épaisseur du contour (px)"
            />
          </div>

          {/* Corner radius */}
          <div className="flex items-center space-x-1 shrink-0">
            <span className="text-slate-500">Arrondi :</span>
            <input
              type="number"
              min="0"
              max="200"
              value={element.borderRadius || 0}
              onChange={(e) => handleChange('borderRadius', Math.max(0, parseInt(e.target.value, 10) || 0))}
              className="w-12 border border-slate-200 dark:border-slate-700 rounded px-1.5 py-1 bg-white dark:bg-slate-800 text-center"
              title="Rayon des coins (px)"
            />
          </div>
        </>
      )}

      {/* COMMON CONTROLS: Opacity slider */}
      <div className="flex items-center space-x-1.5 shrink-0 ml-auto">
        <span className="text-slate-500">Opacité :</span>
        <input
          type="range"
          min="0.1"
          max="1"
          step="0.05"
          value={element.opacity !== undefined ? element.opacity : 1}
          onChange={(e) => handleChange('opacity', parseFloat(e.target.value))}
          className="w-16 accent-blue-600"
        />
        <span className="w-8 text-[11px] text-slate-500 font-mono">
          {Math.round((element.opacity !== undefined ? element.opacity : 1) * 100)}%
        </span>
      </div>

      <div className="w-px h-5 bg-slate-200 dark:bg-slate-700 shrink-0" />

      {/* Action buttons: Lock, Duplicate, Export, and Prominent Delete */}
      <div className="flex items-center space-x-1.5 shrink-0">
        {/* Layer Move Up */}
        <button
          onClick={() => handleChange('zIndex', (element.zIndex || 1) + 1)}
          className="p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded"
          title="Monter au premier plan"
        >
          <ArrowUp size={14} />
        </button>

        {/* Layer Move Down */}
        <button
          onClick={() => handleChange('zIndex', Math.max(1, (element.zIndex || 1) - 1))}
          className="p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded"
          title="Reculer vers l'arrière plan"
        >
          <ArrowDown size={14} />
        </button>

        {/* Lock */}
        <button
          onClick={() => handleChange('isLocked', !element.isLocked)}
          className={`p-1.5 rounded transition-colors ${
            element.isLocked
              ? 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300'
              : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
          title={element.isLocked ? 'Déverrouiller la position' : 'Verrouiller la position'}
        >
          {element.isLocked ? <Lock size={14} /> : <Unlock size={14} />}
        </button>

        {/* Duplicate */}
        {onDuplicateElement && (
          <button
            onClick={() => onDuplicateElement(element)}
            className="flex items-center space-x-1 px-2 py-1 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded font-medium border border-slate-200 dark:border-slate-700"
            title="Dupliquer cet élément"
          >
            <Copy size={13} />
            <span className="hidden sm:inline">Dupliquer</span>
          </button>
        )}

        {/* Export single element */}
        <button
          onClick={onExportElement}
          className="p-1.5 text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-900/30 rounded"
          title="Exporter cet élément en PNG transparent"
        >
          <Download size={14} />
        </button>

        {/* PROMINENT DELETE BUTTON */}
        {onDeleteElement && (
          <button
            onClick={() => onDeleteElement(element.id)}
            className="flex items-center space-x-1 px-2.5 py-1 text-red-600 hover:text-white hover:bg-red-600 border border-red-200 dark:border-red-900/60 rounded-lg font-medium transition-colors"
            title="Supprimer cet élément (Suppr)"
          >
            <Trash2 size={13} />
            <span className="font-semibold">Supprimer</span>
          </button>
        )}
      </div>
    </div>
  );
}
