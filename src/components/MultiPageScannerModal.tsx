import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { compressAnyImportedAssetInBackground } from '../utils/documentCompressionEngine';

export interface ScannedPageItem {
  id: string;
  file: File;
  previewUrl: string;
  name: string;
}

interface MultiPageScannerModalProps {
  isOpen: boolean;
  initialMode: 'camera' | 'photos';
  initialFiles?: File[];
  onClose: () => void;
  onConfirmPages: (pages: File[], documentTitle: string) => Promise<void> | void;
}

export const MultiPageScannerModal: React.FC<MultiPageScannerModalProps> = ({
  isOpen,
  initialMode,
  initialFiles = [],
  onClose,
  onConfirmPages,
}) => {
  const { t, i18n } = useTranslation();
  const dateLocale =
    i18n.language === 'en'
      ? 'en-US'
      : i18n.language === 'es'
        ? 'es-ES'
        : i18n.language === 'pt'
          ? 'pt-BR'
          : i18n.language === 'ar'
            ? 'ar-SA'
            : 'fr-FR';
  const [mode, setMode] = useState<'camera' | 'photos'>(initialMode);
  const [pages, setPages] = useState<ScannedPageItem[]>([]);
  const [docTitle, setDocTitle] = useState<string>(
    t('multiPageScanner.defaultTitle', { date: new Date().toLocaleDateString(dateLocale) })
  );
  const [cameraActive, setCameraActive] = useState<boolean>(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [isPreparingFiles, setIsPreparingFiles] = useState<boolean>(false);
  const [rotatingPageId, setRotatingPageId] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const nativeCameraInputRef = useRef<HTMLInputElement | null>(null);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  };

  const addFilesAsPages = async (files: File[]) => {
    if (!files.length) return;
    setIsPreparingFiles(true);
    try {
      const created: ScannedPageItem[] = [];
      for (const rawFile of files) {
        if (!rawFile.type.startsWith('image/') && !/\.(png|jpe?g|webp|bmp|gif|heic|heif)$/i.test(rawFile.name)) {
          continue;
        }
        const compressed = await compressAnyImportedAssetInBackground(
          rawFile,
          'translator_multipage_scan'
        ).catch(() => null);
        const finalFile = compressed?.processedFile || rawFile;
        created.push({
          id: `pg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          file: finalFile,
          previewUrl: URL.createObjectURL(finalFile),
          name: finalFile.name,
        });
      }
      if (created.length > 0) {
        setPages((prev) => [...prev, ...created]);
      }
    } finally {
      setIsPreparingFiles(false);
    }
  };

  const startLiveCamera = async () => {
    stopCamera();
    setCameraError(null);
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setCameraError(t('multiPageScanner.cameraUnavailable'));
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
      window.setTimeout(() => {
        if (videoRef.current && streamRef.current) {
          videoRef.current.srcObject = streamRef.current;
          videoRef.current.play().catch(() => {});
        }
      }, 60);
    } catch (err: any) {
      const isDenied = err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError';
      setCameraError(
        isDenied
          ? t('multiPageScanner.cameraDenied')
          : t('multiPageScanner.cameraOpenError')
      );
    }
  };

  // Sync open / initial files / camera lifecycle
  useEffect(() => {
    if (!isOpen) {
      stopCamera();
      return;
    }

    setMode(initialMode);
    setDocTitle(t('multiPageScanner.defaultTitle', { date: new Date().toLocaleDateString(dateLocale) }));

    if (initialFiles.length > 0) {
      addFilesAsPages(initialFiles);
    }

    if (initialMode === 'camera') {
      startLiveCamera();
    }

    return () => {
      stopCamera();
    };
  }, [isOpen, initialMode]);

  // Revoke object URLs on unmount/close
  useEffect(() => {
    if (!isOpen && pages.length > 0) {
      pages.forEach((p) => URL.revokeObjectURL(p.previewUrl));
      setPages([]);
    }
  }, [isOpen]);

  const handleCaptureFrame = async () => {
    if (!videoRef.current || !cameraActive) return;
    const video = videoRef.current;
    const width = video.videoWidth || 1280;
    const height = video.videoHeight || 720;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.drawImage(video, 0, 0, width, height);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.9)
    );
    if (!blob) return;

    const capturedFile = new File(
      [blob],
      `page-scannee-${pages.length + 1}.jpg`,
      { type: 'image/jpeg' }
    );
    await addFilesAsPages([capturedFile]);
  };

  const handleMovePage = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= pages.length) return;
    setPages((prev) => {
      const next = [...prev];
      const temp = next[index];
      next[index] = next[target];
      next[target] = temp;
      return next;
    });
  };

  const handleRemovePage = (id: string) => {
    setPages((prev) => {
      const found = prev.find((p) => p.id === id);
      if (found) URL.revokeObjectURL(found.previewUrl);
      return prev.filter((p) => p.id !== id);
    });
  };

  const rotateImageFile90Deg = async (file: File): Promise<File> => {
    const objectUrl = URL.createObjectURL(file);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = () => reject(new Error(t('multiPageScanner.rotateLoadError')));
        image.src = objectUrl;
      });

      const srcWidth = img.naturalWidth || img.width;
      const srcHeight = img.naturalHeight || img.height;
      if (!srcWidth || !srcHeight) {
        throw new Error(t('multiPageScanner.rotateInvalidDim'));
      }

      const canvas = document.createElement('canvas');
      canvas.width = srcHeight;
      canvas.height = srcWidth;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        throw new Error(t('multiPageScanner.rotateNoCtx'));
      }

      ctx.translate(canvas.width / 2, canvas.height / 2);
      ctx.rotate(Math.PI / 2);
      ctx.drawImage(img, -srcWidth / 2, -srcHeight / 2);

      const outputMime = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), outputMime, 0.92)
      );
      if (!blob) {
        throw new Error(t('multiPageScanner.rotateGenError'));
      }

      return new File([blob], file.name, {
        type: outputMime,
        lastModified: Date.now(),
      });
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  };

  const handleRotatePage = async (id: string) => {
    if (rotatingPageId || isSubmitting) return;
    const targetPage = pages.find((p) => p.id === id);
    if (!targetPage) return;

    setRotatingPageId(id);
    try {
      const rotatedFile = await rotateImageFile90Deg(targetPage.file);
      const nextPreviewUrl = URL.createObjectURL(rotatedFile);
      setPages((prev) =>
        prev.map((p) => {
          if (p.id !== id) return p;
          URL.revokeObjectURL(p.previewUrl);
          return {
            ...p,
            file: rotatedFile,
            previewUrl: nextPreviewUrl,
          };
        })
      );
    } catch {
      // Keep original page unchanged if image decoding fails
    } finally {
      setRotatingPageId(null);
    }
  };

  const handleSubmit = async () => {
    if (pages.length === 0 || isSubmitting) return;
    setIsSubmitting(true);
    stopCamera();
    try {
      const orderedFiles = pages.map((p) => p.file);
      await onConfirmPages(
        orderedFiles,
        docTitle.trim() || t('multiPageScanner.defaultTitleCount', { count: orderedFiles.length })
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-5">
      <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-100 flex items-center justify-between gap-3 bg-slate-50">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="text-xl shrink-0">{mode === 'camera' ? '📷' : '🖼️'}</span>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-extrabold text-slate-900 truncate">
                {mode === 'camera'
                  ? t('multiPageScanner.titleCamera')
                  : t('multiPageScanner.titlePhotos')}
              </h3>
              <p className="text-[11px] text-slate-500 truncate">
                {t('multiPageScanner.subtitle')}
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={isSubmitting}
            onClick={() => {
              stopCamera();
              onClose();
            }}
            className="px-3 py-1.5 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-xs font-bold cursor-pointer shrink-0"
          >
            {t('multiPageScanner.closeBtn')}
          </button>
        </div>

        {/* Hidden Multi-Photo & Native Camera Inputs */}
        <input
          ref={galleryInputRef}
          type="file"
          accept="image/*"
          multiple
          onChange={(e) => {
            const selected = Array.from(e.target.files || []);
            if (selected.length > 0) addFilesAsPages(selected);
            e.target.value = '';
          }}
          className="hidden"
        />
        <input
          ref={nativeCameraInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          onChange={(e) => {
            const selected = Array.from(e.target.files || []);
            if (selected.length > 0) addFilesAsPages(selected);
            e.target.value = '';
          }}
          className="hidden"
        />

        {/* Body */}
        <div className="p-4 sm:p-5 overflow-y-auto space-y-4 flex-1">
          {/* Document Title & Mode Switch */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <input
              type="text"
              value={docTitle}
              onChange={(e) => setDocTitle(e.target.value)}
              placeholder={t('multiPageScanner.docTitlePlaceholder')}
              className="flex-1 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-900 focus:outline-none focus:border-blue-500 focus:bg-white"
            />
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setMode('camera');
                  startLiveCamera();
                }}
                className={`px-3 py-2 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                  mode === 'camera'
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {t('multiPageScanner.cameraTab')}
              </button>
              <button
                type="button"
                onClick={() => {
                  stopCamera();
                  setMode('photos');
                  galleryInputRef.current?.click();
                }}
                className={`px-3 py-2 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                  mode === 'photos'
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {t('multiPageScanner.galleryTab', { count: pages.length })}
              </button>
            </div>
          </div>

          {/* Camera Viewfinder */}
          {mode === 'camera' && (
            <div className="rounded-2xl border border-slate-200 bg-slate-900 overflow-hidden space-y-2 p-2.5">
              {cameraActive && !cameraError ? (
                <div className="relative rounded-xl overflow-hidden bg-black aspect-[4/3] sm:aspect-video flex items-center justify-center">
                  <video
                    ref={videoRef}
                    playsInline
                    muted
                    autoPlay
                    className="w-full h-full object-contain"
                  />
                  <div className="absolute bottom-3 inset-x-0 flex items-center justify-center gap-2 px-3">
                    <button
                      type="button"
                      onClick={handleCaptureFrame}
                      className="px-4 py-2.5 rounded-2xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold shadow-lg cursor-pointer flex items-center gap-1.5"
                    >
                      <span>📸</span>
                      <span>{t('multiPageScanner.capturePageBtn', { num: pages.length + 1 })}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => nativeCameraInputRef.current?.click()}
                      className="px-3 py-2.5 rounded-2xl bg-white/90 hover:bg-white text-slate-900 text-xs font-bold shadow cursor-pointer"
                      title={t('multiPageScanner.nativeCameraTitle')}
                    >
                      {t('multiPageScanner.nativeCameraBtn')}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="py-8 px-4 text-center text-white space-y-3">
                  <p className="text-xs text-slate-200">
                    {cameraError || t('multiPageScanner.initializingCamera')}
                  </p>
                  <div className="flex items-center justify-center gap-2 flex-wrap">
                    <button
                      type="button"
                      onClick={() => nativeCameraInputRef.current?.click()}
                      className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold cursor-pointer"
                    >
                      {t('multiPageScanner.takePhotoBtn')}
                    </button>
                    <button
                      type="button"
                      onClick={() => galleryInputRef.current?.click()}
                      className="px-4 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-bold cursor-pointer"
                    >
                      {t('multiPageScanner.choosePhotosBtn')}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Selected / Captured Pages List */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <h4 className="text-xs font-extrabold text-slate-800 uppercase tracking-wide">
                {t('multiPageScanner.selectedPagesTitle', { count: pages.length })}
              </h4>
              <button
                type="button"
                onClick={() => galleryInputRef.current?.click()}
                className="px-3 py-1.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-900 border border-blue-200 text-xs font-bold cursor-pointer"
              >
                {t('multiPageScanner.addPhotosBtn')}
              </button>
            </div>

            {isPreparingFiles && (
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold text-slate-700 flex items-center gap-2">
                <span className="animate-spin inline-block">⏳</span>
                <span>{t('multiPageScanner.preparingPages')}</span>
              </div>
            )}

            {pages.length === 0 ? (
              <div className="py-10 px-4 text-center rounded-2xl bg-slate-50 border border-dashed border-slate-300 text-slate-500 space-y-2">
                <div className="text-3xl">📄</div>
                <p className="text-xs font-bold text-slate-700">
                  {t('multiPageScanner.emptyTitle')}
                </p>
                <p className="text-[11px]">
                  {t('multiPageScanner.emptyDesc')}
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {pages.map((pg, idx) => (
                  <div
                    key={pg.id}
                    className="rounded-2xl border border-slate-200 bg-slate-50 overflow-hidden flex flex-col"
                  >
                    <div className="relative aspect-[3/4] bg-slate-200 overflow-hidden">
                      <img
                        src={pg.previewUrl}
                        alt={t('multiPageScanner.pageLabel', { num: idx + 1 })}
                        className="w-full h-full object-cover"
                      />
                      <span className="absolute top-2 left-2 px-2 py-0.5 rounded-lg bg-slate-900/80 text-white text-[10px] font-black">
                        {t('multiPageScanner.pageLabel', { num: idx + 1 })}
                      </span>
                    </div>
                    <div className="p-2 flex items-center justify-between gap-1 bg-white border-t border-slate-100">
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={idx === 0 || Boolean(rotatingPageId)}
                          onClick={() => handleMovePage(idx, -1)}
                          className="px-1.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 disabled:opacity-30 text-[11px] font-bold cursor-pointer"
                          title={t('multiPageScanner.moveUpTitle')}
                        >
                          ⬆️
                        </button>
                        <button
                          type="button"
                          disabled={idx === pages.length - 1 || Boolean(rotatingPageId)}
                          onClick={() => handleMovePage(idx, 1)}
                          className="px-1.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 disabled:opacity-30 text-[11px] font-bold cursor-pointer"
                          title={t('multiPageScanner.moveDownTitle')}
                        >
                          ⬇️
                        </button>
                        <button
                          type="button"
                          disabled={Boolean(rotatingPageId)}
                          onClick={() => handleRotatePage(pg.id)}
                          className="px-1.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-800 disabled:opacity-40 text-[11px] font-bold cursor-pointer"
                          title={t('multiPageScanner.rotateTitle')}
                        >
                          {rotatingPageId === pg.id ? '⏳' : '↻ 90°'}
                        </button>
                      </div>
                      <button
                        type="button"
                        disabled={rotatingPageId === pg.id}
                        onClick={() => handleRemovePage(pg.id)}
                        className="px-2 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 disabled:opacity-40 text-rose-700 text-[11px] font-bold cursor-pointer"
                        title={t('multiPageScanner.removeTitle')}
                      >
                        🗑️
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Footer Confirm */}
        <div className="px-4 sm:px-5 py-3.5 border-t border-slate-100 bg-slate-50 flex items-center justify-between gap-3 flex-wrap">
          <span className="text-[11px] font-semibold text-slate-600">
            {pages.length > 0
              ? t('multiPageScanner.readyCount', { count: pages.length })
              : t('multiPageScanner.addAtLeastOne')}
          </span>
          <button
            type="button"
            disabled={pages.length === 0 || isSubmitting || isPreparingFiles || Boolean(rotatingPageId)}
            onClick={handleSubmit}
            className="px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white text-xs font-extrabold cursor-pointer shadow-xs flex items-center gap-1.5"
          >
            <span>{isSubmitting ? '⏳' : '✨'}</span>
            <span>
              {isSubmitting
                ? t('multiPageScanner.extractingBtn')
                : t('multiPageScanner.extractSubmitBtn')}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
