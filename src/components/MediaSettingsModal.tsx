import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { 
  X, 
  Trash2, 
  UploadCloud, 
  Image as ImageIcon, 
  Video, 
  Music, 
  Check, 
  Lock, 
  Unlock, 
  Sliders,
  AlignLeft,
  AlignCenter,
  AlignRight,
  ArrowUp,
  ArrowDown
} from 'lucide-react';
import { PageMediaItem } from '../types';

interface MediaSettingsModalProps {
  item: PageMediaItem;
  totalPages: number;
  onSave: (updatedItem: PageMediaItem) => void;
  onDelete: (id: string) => void;
  onReplaceFile: (id: string, file: File) => void;
  onClose: () => void;
}

export const MediaSettingsModal: React.FC<MediaSettingsModalProps> = ({
  item,
  totalPages,
  onSave,
  onDelete,
  onReplaceFile,
  onClose
}) => {
  const { t } = useTranslation();
  const [pageIndex, setPageIndex] = useState<number>(item.pageIndex || 1);
  const [width, setWidth] = useState<number>(item.width !== undefined ? item.width : 80);
  const [height, setHeight] = useState<number>(item.height !== undefined ? item.height : 100);
  const [keepAspectRatio, setKeepAspectRatio] = useState<boolean>(item.keepAspectRatio !== false);
  const [align, setAlign] = useState<'top' | 'center' | 'bottom' | 'left' | 'center-h' | 'right'>(item.align || 'center');
  
  // Custom offsets
  const [xOffset, setXOffset] = useState<number>(item.x || 0);
  const [yOffset, setYOffset] = useState<number>(item.y || 0);

  // Image styling
  const [borderWidth, setBorderWidth] = useState<number>(item.borderWidth || 0);
  const [borderColor, setBorderColor] = useState<string>(item.borderColor || '#334155');
  const [borderRadius, setBorderRadius] = useState<number>(item.borderRadius !== undefined ? item.borderRadius : 12);
  const [shadow, setShadow] = useState<boolean>(item.shadow !== false);
  const [opacity, setOpacity] = useState<number>(item.opacity !== undefined ? item.opacity : 100);

  // Video & Audio settings
  const [autoplay, setAutoplay] = useState<boolean>(item.autoplay || false);
  const [loop, setLoop] = useState<boolean>(item.loop || false);
  const [muted, setMuted] = useState<boolean>(item.type === 'video' ? (item.muted !== false) : false);
  const [controls, setControls] = useState<boolean>(item.controls !== false);

  const handleSave = () => {
    onSave({
      ...item,
      pageIndex,
      width,
      height,
      keepAspectRatio,
      align,
      x: xOffset,
      y: yOffset,
      borderWidth,
      borderColor,
      borderRadius,
      shadow,
      opacity,
      autoplay,
      loop,
      muted,
      controls
    });
  };

  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center p-3 sm:p-6 bg-slate-950/80 backdrop-blur-md animate-fade-in overflow-y-auto">
      <div className="w-full max-w-2xl bg-slate-900 border border-slate-700/80 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-5 py-4 bg-slate-800/90 border-b border-slate-700 flex items-center justify-between shrink-0">
          <div className="flex items-center space-x-3">
            <div className="p-2 bg-blue-600/20 text-blue-400 rounded-xl border border-blue-500/30">
              {item.type === 'image' && <ImageIcon size={20} />}
              {item.type === 'video' && <Video size={20} />}
              {item.type === 'audio' && <Music size={20} />}
            </div>
            <div>
              <h3 className="text-sm font-bold text-white flex items-center space-x-2">
                <span>{t('mediaSettings.headerTitle')}</span>
                <span className="text-[10px] font-mono font-bold bg-blue-600/30 text-blue-300 px-2 py-0.5 rounded-md border border-blue-500/30">
                  {item.type.toUpperCase()}
                </span>
              </h3>
              <p className="text-xs text-slate-400 truncate max-w-xs">{item.name}</p>
            </div>
          </div>
          <button 
            onClick={onClose}
            className="p-1.5 rounded-xl hover:bg-slate-700 text-slate-400 hover:text-white transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-6">
          {/* Realtime Media Preview */}
          <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 flex flex-col items-center justify-center min-h-[160px] relative overflow-hidden">
            <div className="text-[10px] font-bold text-slate-500 uppercase tracking-widest mb-2">{t('mediaSettings.livePreview')}</div>
            <div 
              className="max-w-full overflow-hidden transition-all flex items-center justify-center"
              style={{
                width: `${width}%`,
                opacity: opacity / 100,
                borderRadius: `${borderRadius}px`,
                borderWidth: `${borderWidth}px`,
                borderColor: borderColor,
                borderStyle: borderWidth > 0 ? 'solid' : 'none',
                boxShadow: shadow ? '0 10px 25px -5px rgba(0,0,0,0.5)' : 'none',
              }}
            >
              {item.type === 'image' && (
                <img src={item.src} alt={t('mediaSettings.previewAlt')} className="max-h-48 object-contain rounded-inherit" />
              )}
              {item.type === 'video' && (
                <video 
                  src={item.src} 
                  controls={controls} 
                  autoPlay={autoplay} 
                  loop={loop} 
                  muted={muted} 
                  playsInline 
                  className="max-h-48 w-full object-contain rounded-inherit" 
                />
              )}
              {item.type === 'audio' && (
                <div className="p-3 bg-slate-900 border border-slate-700 rounded-xl w-full flex items-center space-x-3 text-white">
                  <Music size={20} className="text-teal-400 shrink-0" />
                  <audio src={item.src} controls={controls} autoPlay={autoplay} loop={loop} className="w-full h-8" />
                </div>
              )}
            </div>
          </div>

          {/* Section 1: Page Association */}
          <div className="space-y-2">
            <label className="block text-xs font-bold text-slate-300">
              {t('mediaSettings.locationLabel')}
            </label>
            <div className="flex items-center space-x-3">
              <span className="text-xs text-slate-400 font-medium">{t('mediaSettings.assignTo')}</span>
              <select 
                value={pageIndex}
                onChange={(e) => setPageIndex(Number(e.target.value))}
                className="bg-slate-800 text-slate-100 border border-slate-700 rounded-xl px-3 py-2 text-xs font-bold focus:outline-none focus:border-blue-500"
              >
                {Array.from({ length: Math.max(1, totalPages) }, (_, i) => i + 1).map((p) => (
                  <option key={p} value={p}>
                    {t('mediaSettings.pageOption', { n: p })} {p === 1 ? t('mediaSettings.pageCoverSuffix') : ''}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Section 2: Position Alignment Presets */}
          <div className="space-y-2">
            <label className="block text-xs font-bold text-slate-300">
              {t('mediaSettings.alignLabel')}
            </label>
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
              <button
                type="button"
                onClick={() => { setAlign('top'); setXOffset(0); setYOffset(0); }}
                className={`p-2.5 rounded-xl border text-xs font-bold flex flex-col items-center justify-center space-y-1 transition-all ${align === 'top' ? 'bg-blue-600 border-blue-400 text-white shadow-lg' : 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-750'}`}
              >
                <ArrowUp size={14} />
                <span>{t('mediaSettings.alignTop')}</span>
              </button>

              <button
                type="button"
                onClick={() => { setAlign('center'); setXOffset(0); setYOffset(0); }}
                className={`p-2.5 rounded-xl border text-xs font-bold flex flex-col items-center justify-center space-y-1 transition-all ${align === 'center' ? 'bg-blue-600 border-blue-400 text-white shadow-lg' : 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-750'}`}
              >
                <AlignCenter size={14} />
                <span>{t('mediaSettings.alignCenter')}</span>
              </button>

              <button
                type="button"
                onClick={() => { setAlign('bottom'); setXOffset(0); setYOffset(0); }}
                className={`p-2.5 rounded-xl border text-xs font-bold flex flex-col items-center justify-center space-y-1 transition-all ${align === 'bottom' ? 'bg-blue-600 border-blue-400 text-white shadow-lg' : 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-750'}`}
              >
                <ArrowDown size={14} />
                <span>{t('mediaSettings.alignBottom')}</span>
              </button>

              <button
                type="button"
                onClick={() => { setAlign('left'); setXOffset(0); setYOffset(0); }}
                className={`p-2.5 rounded-xl border text-xs font-bold flex flex-col items-center justify-center space-y-1 transition-all ${align === 'left' ? 'bg-blue-600 border-blue-400 text-white shadow-lg' : 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-750'}`}
              >
                <AlignLeft size={14} />
                <span>{t('mediaSettings.alignLeft')}</span>
              </button>

              <button
                type="button"
                onClick={() => { setAlign('center-h'); setXOffset(0); setYOffset(0); }}
                className={`p-2.5 rounded-xl border text-xs font-bold flex flex-col items-center justify-center space-y-1 transition-all ${align === 'center-h' ? 'bg-blue-600 border-blue-400 text-white shadow-lg' : 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-750'}`}
              >
                <Sliders size={14} />
                <span>{t('mediaSettings.alignCenterH')}</span>
              </button>

              <button
                type="button"
                onClick={() => { setAlign('right'); setXOffset(0); setYOffset(0); }}
                className={`p-2.5 rounded-xl border text-xs font-bold flex flex-col items-center justify-center space-y-1 transition-all ${align === 'right' ? 'bg-blue-600 border-blue-400 text-white shadow-lg' : 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-750'}`}
              >
                <AlignRight size={14} />
                <span>{t('mediaSettings.alignRight')}</span>
              </button>
            </div>
          </div>

          {/* Section 3: Dimensions & Proportions */}
          <div className="space-y-3 bg-slate-950/60 p-4 rounded-xl border border-slate-800">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-slate-300">
                {t('mediaSettings.sizeLabel', { width })}
              </label>
              <button
                type="button"
                onClick={() => setKeepAspectRatio(!keepAspectRatio)}
                className={`flex items-center space-x-1 px-2.5 py-1 rounded-lg text-xs font-bold transition-all ${keepAspectRatio ? 'bg-blue-600/20 text-blue-400 border border-blue-500/30' : 'bg-slate-800 text-slate-400 border border-slate-700'}`}
              >
                {keepAspectRatio ? <Lock size={12} /> : <Unlock size={12} />}
                <span>{keepAspectRatio ? t('mediaSettings.aspectLocked') : t('mediaSettings.aspectFree')}</span>
              </button>
            </div>

            <input
              type="range"
              min="15"
              max="100"
              value={width}
              onChange={(e) => setWidth(Number(e.target.value))}
              className="w-full h-2 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-blue-500"
            />
          </div>

          {/* Section 4: Image Specific Options */}
          {item.type === 'image' && (
            <div className="space-y-4 bg-slate-950/60 p-4 rounded-xl border border-slate-800">
              <div className="text-xs font-bold text-slate-300">{t('mediaSettings.imageStyleHeading')}</div>
              
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* Border width */}
                <div>
                  <label className="block text-[11px] font-bold text-slate-400 mb-1">{t('mediaSettings.borderWidthLabel', { width: borderWidth })}</label>
                  <input
                    type="range"
                    min="0"
                    max="12"
                    value={borderWidth}
                    onChange={(e) => setBorderWidth(Number(e.target.value))}
                    className="w-full h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-blue-500"
                  />
                </div>

                {/* Border color */}
                {borderWidth > 0 && (
                  <div>
                    <label className="block text-[11px] font-bold text-slate-400 mb-1">{t('mediaSettings.borderColorLabel')}</label>
                    <div className="flex items-center space-x-2 bg-slate-900 p-1.5 rounded-xl border border-slate-700">
                      <input
                        type="color"
                        value={borderColor}
                        onChange={(e) => setBorderColor(e.target.value)}
                        className="w-6 h-6 rounded cursor-pointer border-0 bg-transparent"
                      />
                      <span className="text-xs font-mono text-slate-300 uppercase">{borderColor}</span>
                    </div>
                  </div>
                )}

                {/* Corner Radius */}
                <div>
                  <label className="block text-[11px] font-bold text-slate-400 mb-1">{t('mediaSettings.cornerRadiusLabel', { radius: borderRadius })}</label>
                  <input
                    type="range"
                    min="0"
                    max="32"
                    value={borderRadius}
                    onChange={(e) => setBorderRadius(Number(e.target.value))}
                    className="w-full h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-blue-500"
                  />
                </div>

                {/* Opacity */}
                <div>
                  <label className="block text-[11px] font-bold text-slate-400 mb-1">{t('mediaSettings.opacityLabel', { opacity })}</label>
                  <input
                    type="range"
                    min="10"
                    max="100"
                    value={opacity}
                    onChange={(e) => setOpacity(Number(e.target.value))}
                    className="w-full h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-blue-500"
                  />
                </div>
              </div>

              {/* Shadow toggle */}
              <label className="flex items-center space-x-2 cursor-pointer pt-2">
                <input
                  type="checkbox"
                  checked={shadow}
                  onChange={(e) => setShadow(e.target.checked)}
                  className="w-4 h-4 rounded bg-slate-800 border-slate-700 text-blue-600 focus:ring-blue-500 cursor-pointer"
                />
                <span className="text-xs font-bold text-slate-300">{t('mediaSettings.dropShadowLabel')}</span>
              </label>
            </div>
          )}

          {/* Section 5: Video / Audio Playback Options */}
          {(item.type === 'video' || item.type === 'audio') && (
            <div className="space-y-3 bg-slate-950/60 p-4 rounded-xl border border-slate-800">
              <div className="text-xs font-bold text-slate-300">{t('mediaSettings.playbackHeading')}</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="flex items-center space-x-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoplay}
                    onChange={(e) => setAutoplay(e.target.checked)}
                    className="w-4 h-4 rounded bg-slate-800 border-slate-700 text-blue-600 focus:ring-blue-500 cursor-pointer"
                  />
                  <span className="text-xs font-bold text-slate-300">{t('mediaSettings.autoplayLabel')}</span>
                </label>

                <label className="flex items-center space-x-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={loop}
                    onChange={(e) => setLoop(e.target.checked)}
                    className="w-4 h-4 rounded bg-slate-800 border-slate-700 text-blue-600 focus:ring-blue-500 cursor-pointer"
                  />
                  <span className="text-xs font-bold text-slate-300">{t('mediaSettings.loopLabel')}</span>
                </label>

                {item.type === 'video' && (
                  <label className="flex items-center space-x-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={muted}
                      onChange={(e) => setMuted(e.target.checked)}
                      className="w-4 h-4 rounded bg-slate-800 border-slate-700 text-blue-600 focus:ring-blue-500 cursor-pointer"
                    />
                    <span className="text-xs font-bold text-slate-300">{t('mediaSettings.mutedLabel')}</span>
                  </label>
                )}

                <label className="flex items-center space-x-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={controls}
                    onChange={(e) => setControls(e.target.checked)}
                    className="w-4 h-4 rounded bg-slate-800 border-slate-700 text-blue-600 focus:ring-blue-500 cursor-pointer"
                  />
                  <span className="text-xs font-bold text-slate-300">{t('mediaSettings.showControlsLabel')}</span>
                </label>
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-4 bg-slate-800/90 border-t border-slate-700 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center space-x-2">
            <label className="px-3 py-2 bg-slate-700 hover:bg-slate-600 text-white rounded-xl text-xs font-bold flex items-center space-x-2 cursor-pointer transition-colors">
              <UploadCloud size={14} />
              <span>{t('mediaSettings.replaceFileBtn')}</span>
              <input 
                type="file" 
                accept={item.type === 'image' ? 'image/*' : item.type === 'video' ? 'video/*' : 'audio/*'} 
                className="hidden" 
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) onReplaceFile(item.id, f);
                }} 
              />
            </label>

            <button
              type="button"
              onClick={() => onDelete(item.id)}
              className="px-3 py-2 bg-rose-600/20 hover:bg-rose-600 text-rose-400 hover:text-white border border-rose-500/30 rounded-xl text-xs font-bold flex items-center space-x-1.5 transition-all"
            >
              <Trash2 size={14} />
              <span>{t('mediaSettings.deleteBtn')}</span>
            </button>
          </div>

          <div className="flex items-center space-x-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-slate-800 hover:bg-slate-750 text-slate-300 rounded-xl text-xs font-bold transition-colors"
            >
              {t('mediaSettings.cancelBtn')}
            </button>

            <button
              type="button"
              onClick={handleSave}
              className="px-5 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-bold shadow-lg shadow-blue-600/30 flex items-center space-x-1.5 transition-all active:scale-95"
            >
              <Check size={14} />
              <span>{t('mediaSettings.saveBtn')}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
