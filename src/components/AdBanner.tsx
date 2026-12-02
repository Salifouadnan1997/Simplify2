import React, { useState, useEffect, useRef } from 'react';
import { Sparkles, ExternalLink, ChevronLeft, ChevronRight, Megaphone, ImageIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { AdConfiguration, AdvertisementItem, AdDisplayStyle } from '../types';
import { getAdConfig, subscribeToAdConfig } from '../lib/adConfigService';

interface AdBannerProps {
  initialConfig?: AdConfiguration | null;
  className?: string;
}

export default function AdBanner({ initialConfig, className = "" }: AdBannerProps) {
  const { t } = useTranslation();
  const [config, setConfig] = useState<AdConfiguration | null>(initialConfig || null);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [isDismissed, setIsDismissed] = useState(false);
  const [imgErrorMap, setImgErrorMap] = useState<Record<string, boolean>>({});
  const intervalRef = useRef<NodeJS.Timeout | null>(null);

  // Subscribe to real-time ad updates
  useEffect(() => {
    if (!initialConfig) {
      getAdConfig().then(setConfig);
    }
    const unsubscribe = subscribeToAdConfig((updated) => {
      setConfig(updated);
      setCurrentIndex(0); // Reset index on update
    });
    return () => unsubscribe();
  }, [initialConfig]);

  // Active items filter
  const activeItems: AdvertisementItem[] = React.useMemo(() => {
    if (!config) return [];
    if (Array.isArray(config.items) && config.items.length > 0) {
      const filtered = config.items.filter(item => item.isActive !== false);
      if (filtered.length > 0) return filtered;
    }
    // Fallback to legacy single text if available
    if (config.text) {
      return [{
        id: "legacy_ad",
        title: config.text,
        subtitle: "",
        link: config.link || "https://example.com",
        linkText: t("shell.adsLearnMore"),
        badgeText: t("shell.adsBadge"),
        backgroundColor: config.backgroundColor || "#0f172a",
        textColor: config.textColor || "#ffffff",
        accentColor: "#f43f5e",
        imageUrl: config.imageUrl || "",
        isActive: true
      }];
    }
    return [];
  }, [config, t]);

  // Automatic transition timer
  useEffect(() => {
    if (!config || !config.isActive || activeItems.length <= 1 || isPaused || isDismissed) {
      if (intervalRef.current) clearInterval(intervalRef.current);
      return;
    }

    const duration = Math.max(2, config.transitionSpeed || 5) * 1000;
    intervalRef.current = setInterval(() => {
      setCurrentIndex((prev) => (prev + 1) % activeItems.length);
    }, duration);

    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [config, activeItems.length, isPaused, isDismissed]);

  if (!config || !config.isActive || activeItems.length === 0 || isDismissed) {
    return null;
  }

  const currentAd = activeItems[currentIndex] || activeItems[0];
  const style: AdDisplayStyle = config.displayStyle || "slide";
  const bgColor = currentAd.backgroundColor || config.backgroundColor || "#0f172a";
  const textColor = currentAd.textColor || config.textColor || "#ffffff";
  const accentColor = currentAd.accentColor || "#f43f5e";
  const heightPreset = config.heightPreset || "compact";

  // Compact banner height while preserving prominent image display
  const pyClass = heightPreset === "compact" 
    ? "py-1.5 sm:py-2 min-h-[44px] sm:min-h-[48px]" 
    : heightPreset === "spacious" 
    ? "py-2.5 sm:py-3 min-h-[56px] sm:min-h-[60px]" 
    : "py-1.5 sm:py-2 min-h-[48px] sm:min-h-[52px]";

  const handlePrev = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setCurrentIndex((prev) => (prev - 1 + activeItems.length) % activeItems.length);
  };

  const handleNext = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setCurrentIndex((prev) => (prev + 1) % activeItems.length);
  };

  // 1. MARQUEE / TICKER CONTINUOUS SCROLL
  if (style === "marquee") {
    return (
      <div 
        className={`w-full overflow-hidden relative shadow-md z-40 border-t border-slate-700/30 select-none ${className}`}
        style={{ backgroundColor: bgColor, color: textColor }}
        onMouseEnter={() => config.pauseOnHover !== false && setIsPaused(true)}
        onMouseLeave={() => config.pauseOnHover !== false && setIsPaused(false)}
      >
        <div className="flex items-center h-11 sm:h-12 px-3">
          <div className="shrink-0 flex items-center space-x-1.5 px-2.5 py-1 rounded-sm text-[10px] font-black uppercase tracking-wider bg-black/40 mr-3 border border-white/15">
            <Megaphone size={13} className="animate-bounce" style={{ color: accentColor }} />
            <span>{t("shell.adsBadgePlural")}</span>
          </div>

          <div className="flex-1 overflow-hidden relative flex items-center">
            <div className="animate-marquee whitespace-nowrap flex items-center space-x-8 hover:[animation-play-state:paused]">
              {[...activeItems, ...activeItems].map((item, idx) => (
                <a
                  key={`${item.id}-${idx}`}
                  href={item.link || "#"}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center space-x-3.5 px-3 py-1.5 rounded-lg hover:bg-white/10 transition-colors group cursor-pointer"
                >
                  {item.imageUrl && !imgErrorMap[`${item.id}_${idx}`] && (
                    <div className="w-12 h-10 sm:w-16 sm:h-12 rounded-md border border-white/30 shrink-0 shadow-sm bg-black/30 flex items-center justify-center p-0.5 overflow-hidden">
                      <img 
                        src={item.imageUrl} 
                        alt="" 
                        referrerPolicy="no-referrer"
                        onError={() => setImgErrorMap(prev => ({ ...prev, [`${item.id}_${idx}`]: true }))}
                        className="max-h-full max-w-full w-auto h-auto object-contain rounded-xs" 
                      />
                    </div>
                  )}
                  {item.badgeText && (
                    <span 
                      className="text-[9.5px] font-black px-2 py-0.5 rounded-xs tracking-wider uppercase shadow-2xs"
                      style={{ backgroundColor: item.accentColor || accentColor, color: '#ffffff' }}
                    >
                      {item.badgeText}
                    </span>
                  )}
                  <span className="text-[13px] sm:text-sm font-bold tracking-wide group-hover:underline">{item.title}</span>
                  {item.subtitle && (
                    <span className="text-[12px] opacity-75 font-normal hidden lg:inline">— {item.subtitle}</span>
                  )}
                  <ExternalLink size={13} className="opacity-60 group-hover:opacity-100 group-hover:translate-x-0.5 transition-transform" />
                </a>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // 2. SLIDE / FADE / BADGE_CTA / NEON / COMPACT (Slim Sleek Single Line Bar)
  const isImageValid = currentAd.imageUrl && !imgErrorMap[currentAd.id];

  return (
    <div
      className={`w-full relative shadow-md z-40 transition-colors duration-300 border-t border-white/15 select-none ${
        style === 'neon' ? 'ring-1 ring-inset ring-rose-500/40 shadow-rose-950/20' : ''
      } ${className}`}
      style={{ backgroundColor: bgColor, color: textColor }}
      onMouseEnter={() => config.pauseOnHover !== false && setIsPaused(true)}
      onMouseLeave={() => config.pauseOnHover !== false && setIsPaused(false)}
    >
      <div className={`max-w-7xl mx-auto px-3 sm:px-5 ${pyClass} flex items-center justify-between gap-3 sm:gap-4`}>
        
        {/* Left Mini Arrow */}
        {config.showArrows !== false && activeItems.length > 1 && (
          <button
            type="button"
            onClick={handlePrev}
            className="shrink-0 p-1.5 sm:p-2 rounded-full bg-black/30 hover:bg-black/60 text-white/80 hover:text-white transition-all cursor-pointer shadow-xs border border-white/10"
            title={t("shell.adsPrev")}
          >
            <ChevronLeft size={16} />
          </button>
        )}

        {/* Clickable Content Link */}
        <a
          href={currentAd.link || "#"}
          target="_blank"
          rel="noopener noreferrer"
          className="flex-1 flex items-center justify-between gap-3 sm:gap-4 overflow-hidden group cursor-pointer min-w-0"
        >
          {/* Main Info (Large Image + Badge + Title + Subtitle) */}
          <div className="flex items-center space-x-3 sm:space-x-4 overflow-hidden min-w-0 flex-1">
            
            {/* Prominent Advertisement Image Display (Full Aspect Ratio Respected) */}
            {isImageValid ? (
              <div className="relative shrink-0 overflow-hidden rounded-lg border-2 border-white/40 shadow-md h-12 sm:h-14 md:h-16 w-16 sm:w-24 md:w-28 bg-black/50 flex items-center justify-center p-0.5">
                <img
                  src={currentAd.imageUrl}
                  alt={currentAd.title}
                  referrerPolicy="no-referrer"
                  onError={() => setImgErrorMap(prev => ({ ...prev, [currentAd.id]: true }))}
                  className="max-h-full max-w-full w-auto h-auto object-contain rounded-xs group-hover:scale-105 transition-transform duration-200"
                />
              </div>
            ) : (
              <div 
                className="shrink-0 w-12 h-10 sm:w-16 sm:h-12 rounded-lg flex items-center justify-center bg-black/30 border border-white/15 shadow-xs"
                style={{ color: accentColor }}
              >
                <Sparkles size={20} className="animate-pulse" />
              </div>
            )}

            {/* Content Text Block */}
            <div className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-2.5 overflow-hidden min-w-0">
              {/* Badge */}
              {currentAd.badgeText && (
                <span
                  className="text-[9.5px] sm:text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-xs shrink-0 shadow-2xs leading-none self-start sm:self-center"
                  style={{ backgroundColor: currentAd.accentColor || accentColor, color: '#ffffff' }}
                >
                  {currentAd.badgeText}
                </span>
              )}

              {/* Title & Subtitle */}
              <div className="overflow-hidden min-w-0 flex items-center space-x-2">
                <span className="text-[13px] sm:text-sm font-bold tracking-tight truncate group-hover:underline text-white">
                  {currentAd.title}
                </span>

                {currentAd.subtitle && (
                  <span className="text-[11px] sm:text-xs opacity-80 truncate font-normal hidden md:inline text-slate-200">
                    — {currentAd.subtitle}
                  </span>
                )}
              </div>
            </div>

          </div>

          {/* CTA Action Pill Button */}
          <div className="shrink-0 flex items-center space-x-2.5">
            {/* Optional Mini Indicator */}
            {activeItems.length > 1 && (
              <span className="text-[11px] font-mono opacity-60 hidden lg:inline">
                {currentIndex + 1}/{activeItems.length}
              </span>
            )}

            <span
              className="inline-flex items-center space-x-1.5 px-3.5 py-1.5 sm:py-2 rounded-md text-[11px] sm:text-xs font-black uppercase tracking-wider shadow-sm transition-all group-hover:brightness-110 group-hover:scale-102"
              style={{ backgroundColor: currentAd.accentColor || accentColor, color: '#ffffff' }}
            >
              <span>{currentAd.linkText || t("landing.discover")}</span>
              <ExternalLink size={12} className="group-hover:translate-x-0.5 transition-transform shrink-0" />
            </span>
          </div>
        </a>

        {/* Right Mini Arrow */}
        {config.showArrows !== false && activeItems.length > 1 && (
          <button
            type="button"
            onClick={handleNext}
            className="shrink-0 p-1.5 sm:p-2 rounded-full bg-black/30 hover:bg-black/60 text-white/80 hover:text-white transition-all cursor-pointer shadow-xs border border-white/10"
            title={t("shell.adsNext")}
          >
            <ChevronRight size={16} />
          </button>
        )}

      </div>
    </div>
  );
}
