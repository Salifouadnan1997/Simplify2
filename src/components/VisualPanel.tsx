import React, { useRef } from 'react';
import { Image as ImageIcon, Layout, Type, Palette, Maximize, Smartphone, Monitor, Upload, Trash2 } from 'lucide-react';
import { SmartDocument, DocumentStyleSettings } from '../types';

interface VisualPanelProps {
  document: SmartDocument;
  onUpdateStyle: (style: DocumentStyleSettings) => void;
}

const VISUAL_FORMATS = [
  { id: 'instagram-post', name: 'Post Instagram', width: 1080, height: 1080, icon: Smartphone },
  { id: 'instagram-story', name: 'Story Instagram', width: 1080, height: 1920, icon: Smartphone },
  { id: 'facebook-post', name: 'Post Facebook', width: 1200, height: 630, icon: Monitor },
  { id: 'twitter-post', name: 'Post Twitter (X)', width: 1200, height: 675, icon: Monitor },
  { id: 'linkedin-post', name: 'Post LinkedIn', width: 1200, height: 627, icon: Monitor },
  { id: 'a4', name: 'A4 Portrait', width: 794, height: 1123, icon: Layout },
  { id: 'a4-landscape', name: 'A4 Paysage', width: 1123, height: 794, icon: Layout },
  { id: 'custom', name: 'Personnalisé', width: null, height: null, icon: Maximize },
];

export default function VisualPanel({ document, onUpdateStyle }: VisualPanelProps) {
  const settings = document.styleSettings;
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFormatChange = (formatId: string) => {
    const format = VISUAL_FORMATS.find(f => f.id === formatId);
    if (!format) return;
    
    if (format.id === 'custom') {
      onUpdateStyle({
        ...settings,
        visualFormat: 'custom'
      });
    } else {
      onUpdateStyle({
        ...settings,
        visualFormat: format.id,
        visualWidth: format.width!,
        visualHeight: format.height!
      });
    }
  };

  const handleWidthChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const width = parseInt(e.target.value) || 1080;
    onUpdateStyle({
      ...settings,
      visualWidth: width,
      visualFormat: 'custom'
    });
  };

  const handleHeightChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const height = parseInt(e.target.value) || 1080;
    onUpdateStyle({
      ...settings,
      visualHeight: height,
      visualFormat: 'custom'
    });
  };

  const handleColorChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    onUpdateStyle({
      ...settings,
      visualBackgroundColor: e.target.value
    });
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      onUpdateStyle({
        ...settings,
        visualBackgroundImage: event.target?.result as string
      });
    };
    reader.readAsDataURL(file);
    
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const handleRemoveImage = () => {
    onUpdateStyle({
      ...settings,
      visualBackgroundImage: undefined
    });
  };

  return (
    <div className="h-full flex flex-col bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 w-full md:w-[320px] lg:w-[350px]">
      <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-white dark:bg-slate-900 shrink-0">
        <div className="flex items-center space-x-2 text-slate-800 dark:text-white">
          <ImageIcon size={20} className="text-indigo-600 dark:text-indigo-400" />
          <h2 className="text-sm font-bold">Paramètres du Visuel</h2>
        </div>
      </div>
      
      <div className="flex-1 overflow-y-auto p-4 space-y-6">
        
        {/* Format Selection */}
        <div className="space-y-3">
          <label className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center space-x-2">
            <Layout size={14} />
            <span>Format</span>
          </label>
          <div className="grid grid-cols-2 gap-2">
            {VISUAL_FORMATS.map(format => {
              const Icon = format.icon;
              const isSelected = settings.visualFormat === format.id || (!settings.visualFormat && format.id === 'instagram-post');
              return (
                <button
                  key={format.id}
                  onClick={() => handleFormatChange(format.id)}
                  className={`flex flex-col items-center justify-center p-3 rounded-xl border text-center transition-all ${
                    isSelected
                      ? 'bg-indigo-50 border-indigo-200 text-indigo-700 dark:bg-indigo-900/20 dark:border-indigo-800/50 dark:text-indigo-400'
                      : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-700/50'
                  }`}
                >
                  <Icon size={18} className="mb-1.5" />
                  <span className="text-[10px] font-bold">{format.name}</span>
                  {format.width && format.height && (
                    <span className="text-[9px] opacity-70 mt-0.5">{format.width} × {format.height}</span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Custom Dimensions (only visible if custom or always visible but updates to custom) */}
        <div className="space-y-3 p-3 bg-slate-50 dark:bg-slate-800/50 rounded-xl border border-slate-100 dark:border-slate-800">
          <label className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center space-x-2">
            <Maximize size={14} />
            <span>Dimensions Personnalisées (px)</span>
          </label>
          <div className="flex items-center space-x-3">
            <div className="flex-1">
              <label className="text-[10px] text-slate-500 mb-1 block">Largeur</label>
              <input
                type="number"
                value={settings.visualWidth || 1080}
                onChange={handleWidthChange}
                className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md px-2 py-1.5 text-xs text-slate-700 dark:text-slate-200"
              />
            </div>
            <div className="flex-1">
              <label className="text-[10px] text-slate-500 mb-1 block">Hauteur</label>
              <input
                type="number"
                value={settings.visualHeight || 1080}
                onChange={handleHeightChange}
                className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md px-2 py-1.5 text-xs text-slate-700 dark:text-slate-200"
              />
            </div>
          </div>
        </div>

        {/* Background Color */}
        <div className="space-y-3">
          <label className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center space-x-2">
            <Palette size={14} />
            <span>Couleur de fond</span>
          </label>
          <div className="flex items-center space-x-3">
            <input
              type="color"
              value={settings.visualBackgroundColor || '#ffffff'}
              onChange={handleColorChange}
              className="w-10 h-10 p-0 border-0 rounded cursor-pointer shrink-0"
            />
            <input
              type="text"
              value={settings.visualBackgroundColor || '#ffffff'}
              onChange={handleColorChange}
              className="flex-1 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md px-3 py-2 text-xs font-mono uppercase text-slate-700 dark:text-slate-200"
            />
          </div>
          
          <div className="grid grid-cols-6 gap-2 mt-2">
            {['#ffffff', '#000000', '#f8fafc', '#f1f5f9', '#2563eb', '#4f46e5', '#db2777', '#ea580c', '#16a34a', '#ca8a04', '#0f172a', 'transparent'].map(color => (
              <button
                key={color}
                onClick={() => onUpdateStyle({ ...settings, visualBackgroundColor: color })}
                className={`w-full aspect-square rounded-md border ${
                  (settings.visualBackgroundColor || '#ffffff') === color
                    ? 'border-blue-500 ring-2 ring-blue-500/20 shadow-sm'
                    : 'border-slate-200 dark:border-slate-700'
                } relative`}
                style={{ backgroundColor: color === 'transparent' ? '#fff' : color }}
              >
                {color === 'transparent' && (
                  <div className="absolute inset-0 bg-[url('data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAMUlEQVQ4T2NkYNgfQEhgZmD4z0AAMo5RMAxgGBlGMDCaEEYwMJoQRjAwGjEMjCYYwAAANkU0BRqfQ5cAAAAASUVORK5CYII=')] opacity-30 rounded-md mix-blend-multiply" />
                )}
              </button>
            ))}
          </div>
        </div>

        {/* Background Image */}
        <div className="space-y-3 pt-3 border-t border-slate-200 dark:border-slate-800">
          <label className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center space-x-2">
            <ImageIcon size={14} />
            <span>Image de fond</span>
          </label>

          <input
            type="file"
            accept="image/*"
            ref={fileInputRef}
            onChange={handleImageUpload}
            className="hidden"
          />

          {!settings.visualBackgroundImage ? (
            <button
              onClick={() => fileInputRef.current?.click()}
              className="w-full py-4 border-2 border-dashed border-slate-300 dark:border-slate-700 rounded-xl flex flex-col items-center justify-center text-slate-500 hover:text-indigo-600 hover:border-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-900/20 transition-all"
            >
              <Upload size={20} className="mb-2" />
              <span className="text-xs font-bold">Importer une image</span>
            </button>
          ) : (
            <div className="relative rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 group h-32">
              <img
                src={settings.visualBackgroundImage}
                alt="Background"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                <button
                  onClick={handleRemoveImage}
                  className="bg-red-500 text-white p-2 rounded-full hover:bg-red-600 transition-colors shadow-lg"
                >
                  <Trash2 size={16} />
                </button>
              </div>
            </div>
          )}
        </div>

      </div>
    </div>
  );
}
