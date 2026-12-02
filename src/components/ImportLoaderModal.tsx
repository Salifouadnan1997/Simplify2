import React from "react";
import SimplifyLogo from "./SimplifyLogo";
import { Loader2 } from "lucide-react";
import { useTranslation } from "react-i18next";

interface ImportLoaderModalProps {
  isOpen: boolean;
  title?: string;
  progressMessage?: string;
  subMessage?: string;
}

export const ImportLoaderModal: React.FC<ImportLoaderModalProps> = ({
  isOpen,
  title,
  progressMessage,
  subMessage
}) => {
  const { t } = useTranslation();
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[99999] flex items-center justify-center p-4 bg-slate-900/65 backdrop-blur-xs select-none animate-in fade-in duration-150">
      <div className="bg-white dark:bg-slate-900 rounded-3xl p-7 sm:p-9 max-w-sm w-full text-center shadow-2xl border border-slate-100/90 dark:border-slate-800 flex flex-col items-center animate-in zoom-in-95 duration-150">
        
        {/* Animated Central Logo with concentric rotating circle */}
        <div className="relative flex items-center justify-center w-28 h-28 mb-5">
          {/* Main dynamic rotating gradient ring */}
          <div 
            className="absolute inset-0 rounded-full border-[3.5px] border-slate-100 dark:border-slate-800 border-t-blue-600 border-r-teal-500 animate-spin" 
            style={{ animationDuration: '1.1s' }} 
          />
          {/* Subtle concentric outer dashed orbit */}
          <div 
            className="absolute -inset-2.5 rounded-full border border-blue-400/25 dark:border-blue-400/35 border-dashed animate-spin" 
            style={{ animationDuration: '7s', animationDirection: 'reverse' }} 
          />
          {/* Soft luminous glow */}
          <div className="absolute w-16 h-16 bg-blue-500/10 dark:bg-blue-500/20 rounded-full blur-md" />

          {/* Pulsing zoom logo */}
          <div className="relative z-10 flex items-center justify-center animate-logo-zoom drop-shadow-sm">
            <SimplifyLogo size={62} isLoader={false} />
          </div>
        </div>

        {/* Title */}
        <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white mb-1.5 tracking-tight">
          {title || t('importLoader.defaultTitle')}
        </h3>

        {/* Dynamic status/progress message */}
        <p className="text-xs text-slate-500 dark:text-slate-400 mb-4 max-w-xs font-mono break-all line-clamp-2 px-1">
          {progressMessage || t('importLoader.defaultProgress')}
        </p>

        {/* Rounded badge spinner */}
        <div className="flex items-center justify-center space-x-2 text-xs text-blue-600 dark:text-blue-400 font-semibold bg-blue-50/90 dark:bg-blue-950/60 border border-blue-100/80 dark:border-blue-900/60 px-4 py-2 rounded-full shadow-xs">
          <Loader2 size={15} className="animate-spin text-blue-600 dark:text-blue-400 shrink-0" />
          <span>{subMessage || t('importLoader.defaultSubMessage')}</span>
        </div>
      </div>
    </div>
  );
};

export default ImportLoaderModal;
