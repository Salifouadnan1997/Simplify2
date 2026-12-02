import React from 'react';
import { useTranslation } from 'react-i18next';
import i18n from '../i18n';
import { SmartDocument } from '../types';
import { sanitizeRichHtml } from '../lib/sanitizeHtml';

interface CoverRendererProps {
  doc: SmartDocument;
}

export function getCoverPageHtml(doc: SmartDocument): string {
  const dateLocale = i18n.language === 'en' ? 'en-US' : i18n.language === 'es' ? 'es-ES' : i18n.language === 'pt' ? 'pt-BR' : i18n.language === 'ar' ? 'ar-SA' : 'fr-FR';
  const templateId = doc.coverImage;
  const title = doc.title || i18n.t('coverRenderer.untitledDoc');
  const subtitle = doc.coverSubtitle || i18n.t('coverRenderer.defaultSubtitle');
  const type = doc.type || i18n.t('coverRenderer.defaultType');
  const companyName = doc.coverCompanyName || "SIMPLIFY CREATIVE";
  const date = doc.coverDate || new Date(doc.createdAt || Date.now()).toLocaleDateString(dateLocale, {
    year: 'numeric',
    month: 'long',
    day: 'numeric'
  });

  if (templateId === "template-riche") {
    return `
      <div class="w-full h-full bg-[#080d1a] flex flex-col items-center justify-between p-12 relative overflow-hidden text-center select-none" style="width: 100%; height: 100%; min-height: 100%; box-sizing: border-box;">
        <div class="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[750px] h-[750px] bg-blue-900/20 rounded-full blur-[130px] pointer-events-none"></div>
        <div class="mt-12 w-full z-10 flex flex-col items-center px-4">
          <h2 class="text-[#d4af37] font-sans font-bold text-lg sm:text-xl uppercase tracking-[0.3em] mb-4 drop-shadow-sm">${subtitle}</h2>
          <h1 class="text-[#f4d068] font-sans font-extrabold text-5xl sm:text-6xl leading-[1.08] uppercase tracking-tight max-w-[90%] mx-auto" style="text-shadow: 0 4px 12px rgba(0,0,0,0.8); background: linear-gradient(180deg, #fff6d1 0%, #f4d068 50%, #c59b27 100%); -webkit-background-clip: text; -webkit-text-fill-color: transparent; word-break: break-word;">${title}</h1>
        </div>
        <div class="my-auto relative w-[82%] max-w-[480px] border-2 border-[#d4af37] p-8 text-center z-10 bg-[#080d1a]/85 shadow-[0_0_25px_rgba(212,175,55,0.2)]">
          <div class="absolute -top-5 left-1/2 -translate-x-1/2 bg-[#080d1a] px-3 flex items-center justify-center">
            <svg width="34" height="28" viewBox="0 0 24 24" fill="#f4d068" xmlns="http://www.w3.org/2000/svg" class="drop-shadow-[0_0_8px_rgba(244,208,104,0.5)]">
              <path d="M5 16L3 5L8.5 10L12 4L15.5 10L21 5L19 16H5ZM19 19C19 19.55 18.55 20 18 20H6C5.45 20 5 19.55 5 19V18H19V19Z" />
            </svg>
          </div>
          <p class="text-[#f4d068] font-serif text-2xl uppercase tracking-[0.25em] font-bold mt-2">${type}</p>
          <div class="flex justify-center my-4">
             <div class="w-28 h-[1px] bg-gradient-to-r from-transparent via-[#d4af37] to-transparent opacity-80"></div>
          </div>
          <p class="text-[#e2c779]/80 font-sans text-xs uppercase tracking-[0.3em]">${date}</p>
        </div>
        <div class="mb-8 w-full flex flex-col items-center z-10">
          <div class="px-8 py-3 border border-[#d4af37]/40 bg-[#0d162d]/90 rounded-sm shadow-[0_0_12px_rgba(212,175,55,0.15)]">
            <p class="text-white font-serif text-base tracking-[0.2em] uppercase font-medium">${companyName}</p>
          </div>
        </div>
      </div>
    `;
  }

  if (templateId === "template-foi") {
    return `
      <div class="w-full h-full bg-[#050505] flex flex-col items-center p-16 relative overflow-hidden text-center" style="width: 100%; height: 100%; min-height: 100%; box-sizing: border-box;">
        <div class="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[800px] h-[800px] bg-gradient-to-b from-transparent via-red-900/30 to-orange-600/40 rounded-full blur-[100px] pointer-events-none"></div>
        <div class="absolute bottom-0 left-1/2 -translate-x-1/2 w-[500px] h-[600px] bg-black rounded-t-[250px] blur-[10px] pointer-events-none opacity-90"></div>
        <div class="absolute bottom-[400px] left-1/2 -translate-x-1/2 w-[150px] h-[150px] bg-white rounded-full blur-[60px] pointer-events-none z-20 opacity-80"></div>
        <div class="relative z-30 mt-auto mb-10 w-full">
          <h2 class="text-white/60 font-sans text-xl uppercase tracking-[0.5em] mb-12">${subtitle}</h2>
          <h1 class="text-white font-serif font-bold text-[80px] leading-tight drop-shadow-[0_4px_10px_rgba(0,0,0,0.8)]" style="font-family: 'Playfair Display', serif;">${title}</h1>
          <p class="text-white/90 font-sans text-3xl font-light uppercase tracking-widest mt-12 px-12 leading-relaxed">${type}</p>
          <div class="mt-16 flex flex-col items-center">
            <div class="w-[1px] h-20 bg-white/30 mb-8"></div>
            <span class="text-white/60 text-lg uppercase tracking-widest">${date}</span>
            <span class="text-white/90 text-2xl font-bold uppercase tracking-widest mt-4">${companyName}</span>
          </div>
        </div>
      </div>
    `;
  }

  if (templateId === "template-law") {
    return `
      <div class="w-full h-full bg-[#381607] flex flex-col items-center p-16 relative overflow-hidden border-8 border-[#753414]" style="width: 100%; height: 100%; min-height: 100%; box-sizing: border-box;">
        <div class="absolute inset-0 bg-[#4a1d09] mix-blend-multiply opacity-50" style="background-image: radial-gradient(#753414 1px, transparent 1px); background-size: 20px 20px;"></div>
        <div class="relative z-10 w-full border border-[#9c4a22] h-full p-12 flex flex-col bg-[#2e1104]/80 backdrop-blur-sm">
          <div class="flex justify-between items-start w-full">
            <h2 class="text-[#d88755] font-sans text-lg uppercase tracking-[0.3em] font-bold">${subtitle}</h2>
            <span class="text-[#d88755]/70 font-sans text-sm tracking-widest">${date}</span>
          </div>
          <div class="flex flex-col justify-center flex-1 my-12">
            <div class="w-16 h-1 bg-[#d88755] mb-8"></div>
            <h1 class="text-white font-serif text-[85px] leading-tight uppercase tracking-wide">${title}</h1>
            <p class="text-[#e8a379] font-sans text-3xl mt-12 italic font-light tracking-wide">${type}</p>
          </div>
          <div class="w-full mt-auto flex items-end justify-between border-t border-[#9c4a22]/50 pt-8">
             <div class="w-24 h-24 rounded-full border-4 border-[#d88755]/30 flex items-center justify-center">
                <div class="w-16 h-16 rounded-full border-2 border-[#d88755]/60 flex items-center justify-center">
                   <div class="w-8 h-8 rounded-full bg-[#d88755]/90"></div>
                </div>
             </div>
             <h3 class="text-[#fff3eb] font-sans text-2xl font-bold uppercase tracking-[0.2em]">${companyName}</h3>
          </div>
        </div>
      </div>
    `;
  }

  if (templateId === "template-effective") {
    const titleWords = title.split(" ");
    const goldWord = titleWords[0] || "";
    const blackWords = titleWords.slice(1).join(" ");
    return `
      <div class="w-full h-full bg-[#f8f9fa] flex flex-col items-center p-16 relative overflow-hidden" style="width: 100%; height: 100%; min-height: 100%; box-sizing: border-box;">
        <div class="relative z-10 w-full mt-10">
          <div class="flex items-center justify-center space-x-4 mb-6">
            <div class="h-px bg-slate-800 w-16"></div>
            <h2 class="text-slate-900 font-sans text-xl uppercase tracking-[0.3em] font-bold">${subtitle}</h2>
            <div class="h-px bg-slate-800 w-16"></div>
          </div>
          <div class="text-center flex flex-col">
            <span class="text-[#b58c2a] font-sans font-extrabold text-[100px] leading-none uppercase tracking-tighter" style="transform: scaleY(1.2);">${goldWord}</span>
            <span class="text-slate-900 font-sans font-extrabold text-[110px] leading-none uppercase tracking-tighter" style="transform: scaleY(1.2);">${blackWords}</span>
          </div>
          <p class="text-slate-700 font-serif text-2xl text-center mt-12 px-10 leading-snug">${type}</p>
        </div>
        <div class="relative z-10 mt-auto w-full flex flex-col items-center">
          <svg width="200" height="200" viewBox="0 0 24 24" fill="none" stroke="#b58c2a" stroke-width="1" stroke-linecap="round" stroke-linejoin="round" class="mb-10 drop-shadow-xl"> 
            <path d="M7 20h10" /><path d="M10 20v-5h4v5" /><path d="M12 15V8" /><path d="M12 8l3 3" /><path d="M12 8l-3 3" /><path d="M12 3a2 2 0 1 0 0 4 2 2 0 0 0 0-4z" />
          </svg>
          <div class="w-full h-px bg-slate-300 mb-6"></div>
          <h3 class="text-slate-900 font-sans text-3xl font-bold uppercase tracking-widest">${companyName}</h3>
        </div>
      </div>
    `;
  }

  if (templateId === "template-beginner") {
    return `
      <div class="w-full h-full bg-[#fdfcfb] flex flex-col relative overflow-hidden" style="width: 100%; height: 100%; min-height: 100%; box-sizing: border-box;">
        <div class="bg-[#1b4332] w-full py-6 flex justify-center mt-12">
          <h2 class="text-white font-sans text-2xl uppercase tracking-[0.4em] font-bold">${subtitle}</h2>
        </div>
        <div class="px-16 mt-16 z-10">
          <h1 class="text-[#1b4332] font-sans font-extrabold text-[90px] leading-[0.9] uppercase tracking-tight">${title}</h1>
          <p class="text-slate-800 font-sans text-3xl font-medium mt-10 leading-snug max-w-[80%]">${type}</p>
        </div>
        <div class="mt-auto relative w-full h-[450px] flex items-end justify-center pb-0">
          <div class="w-full flex justify-between px-16 absolute bottom-10 z-10">
            <div class="w-16 h-32 bg-[#40916c] rounded-t-md opacity-20"></div>
            <div class="w-16 h-48 bg-[#40916c] rounded-t-md opacity-40"></div>
            <div class="w-16 h-64 bg-[#40916c] rounded-t-md opacity-60"></div>
            <div class="w-16 h-80 bg-[#40916c] rounded-t-md opacity-80"></div>
          </div>
          <div class="absolute bottom-8 right-32 z-20 w-32 h-32 bg-[#fbbf24] rounded-full flex items-center justify-center shadow-lg border-4 border-white">
            <span class="text-[#b45309] text-6xl font-bold font-serif">$</span>
          </div>
        </div>
      </div>
    `;
  }

  if (templateId === "template-designing") {
    const titleWords = title.split(" ");
    const goldWord = titleWords[0] || "";
    const otherWords = titleWords.slice(1).join(" ");
    return `
      <div class="w-full h-full bg-[#0a0a0b] flex flex-col items-center p-20 relative overflow-hidden text-center" style="width: 100%; height: 100%; min-height: 100%; box-sizing: border-box;">
        <div class="relative z-10 w-full mt-24">
          <h2 class="text-white font-sans text-2xl uppercase tracking-[0.4em] mb-12">${subtitle}</h2>
          <h1 class="text-[#e8c37a] font-serif text-[110px] leading-[0.9] uppercase drop-shadow-lg" style="font-family: 'Playfair Display', serif;">${goldWord}<br />${otherWords}</h1>
          <p class="text-white font-sans text-2xl mt-12 tracking-wide font-light">${type}</p>
        </div>
        <div class="relative z-10 mt-auto w-full">
          <div class="w-full h-[1px] bg-white/20 mb-8"></div>
          <h3 class="text-white font-sans text-2xl uppercase tracking-widest">${companyName}</h3>
        </div>
      </div>
    `;
  }

  if (templateId?.startsWith("template-minimal-")) {
    const colorMap: Record<string, string> = {
      "1": "bg-white text-slate-900 border-slate-200",
      "2": "bg-[#0a0a0b] text-white border-slate-800",
      "3": "bg-[#f5f5f4] text-stone-900 border-stone-300",
      "4": "bg-[#f0f9ff] text-sky-950 border-sky-200",
      "5": "bg-[#fff1f2] text-rose-950 border-rose-200",
      "6": "bg-[#f0fdf4] text-emerald-950 border-emerald-200",
    };
    const suffix = templateId.split("-").pop() || "1";
    const classes = colorMap[suffix] || colorMap["1"];
    return `
      <div class="w-full h-full flex flex-col p-20 relative overflow-hidden ${classes}" style="width: 100%; height: 100%; min-height: 100%; box-sizing: border-box;">
        <div class="absolute top-20 right-20 w-32 h-[1px] bg-current opacity-30"></div>
        <div class="absolute top-20 right-20 w-[1px] h-32 bg-current opacity-30"></div>
        <div class="mt-32 w-full z-10 flex flex-col">
          <h2 class="font-sans text-lg uppercase tracking-[0.4em] mb-16 opacity-60 font-light">${subtitle}</h2>
          <h1 class="font-sans text-[70px] leading-[1.1] tracking-tight font-extrabold max-w-[90%]">${title}</h1>
          <p class="font-serif text-3xl mt-12 opacity-80 italic">${type}</p>
        </div>
        <div class="mt-auto w-full flex justify-between items-end pb-8 border-b border-current border-opacity-20">
          <div>
            <p class="font-mono text-sm opacity-50 uppercase tracking-widest mb-2">${i18n.t('coverRenderer.dateLabel')}</p>
            <p class="font-sans text-lg">${date}</p>
          </div>
          <div class="text-right">
            <p class="font-mono text-sm opacity-50 uppercase tracking-widest mb-2">${i18n.t('coverRenderer.publisherLabel')}</p>
            <p class="font-sans font-bold text-xl uppercase tracking-widest">${companyName}</p>
          </div>
        </div>
      </div>
    `;
  }

  if (templateId?.startsWith("template-editorial-")) {
    const colorMap: Record<string, { bg: string; text: string; accent: string }> = {
      "1": { bg: "bg-[#FDFBF7]", text: "text-[#2C2C2C]", accent: "bg-[#2C2C2C]" },
      "2": { bg: "bg-[#1A1A1A]", text: "text-[#F5F5F5]", accent: "bg-[#D4AF37]" },
      "3": { bg: "bg-[#EEF2FF]", text: "text-[#312E81]", accent: "bg-[#4338CA]" },
      "4": { bg: "bg-[#022C22]", text: "text-[#D1FAE5]", accent: "bg-[#10B981]" },
      "5": { bg: "bg-[#4C0519]", text: "text-[#FFE4E6]", accent: "bg-[#F43F5E]" },
      "6": { bg: "bg-[#FEFCE8]", text: "text-[#713F12]", accent: "bg-[#EAB308]" },
    };
    const suffix = templateId.split("-").pop() || "1";
    const colors = colorMap[suffix] || colorMap["1"];
    return `
      <div class="w-full h-full flex flex-col items-center p-12 relative overflow-hidden border-[16px] border-white shadow-inner ${colors.bg} ${colors.text}" style="width: 100%; height: 100%; min-height: 100%; box-sizing: border-box;">
        <div class="w-full border-b-2 border-current pb-6 mb-16 flex justify-between items-center opacity-80">
          <span class="font-sans text-sm uppercase tracking-widest">${date}</span>
          <span class="font-serif text-sm uppercase tracking-[0.3em]">${subtitle}</span>
          <span class="font-sans text-sm uppercase tracking-widest">N° 01</span>
        </div>
        <div class="text-center w-full px-8">
          <h1 class="font-serif text-[100px] leading-[0.9] tracking-tighter uppercase">${title}</h1>
        </div>
        <div class="mt-16 w-full flex justify-center">
          <div class="w-24 h-1 ${colors.accent}"></div>
        </div>
        <div class="mt-12 text-center max-w-lg">
          <p class="font-serif text-2xl italic leading-relaxed opacity-90">${type}</p>
        </div>
        <div class="mt-auto w-full pt-12 text-center">
          <h3 class="font-sans text-3xl font-bold uppercase tracking-[0.2em]">${companyName}</h3>
        </div>
      </div>
    `;
  }

  if (templateId?.startsWith("template-corporate-")) {
    const colorMap: Record<string, { bg: string; text: string; primary: string }> = {
      "1": { bg: "bg-slate-900", text: "text-white", primary: "bg-blue-600" },
      "2": { bg: "bg-slate-100", text: "text-slate-900", primary: "bg-slate-800" },
      "3": { bg: "bg-blue-950", text: "text-blue-50", primary: "bg-cyan-500" },
      "4": { bg: "bg-zinc-950", text: "text-zinc-50", primary: "bg-zinc-700" },
      "5": { bg: "bg-blue-50", text: "text-sky-900", primary: "bg-sky-500" },
      "6": { bg: "bg-stone-900", text: "text-orange-50", primary: "bg-orange-600" },
    };
    const suffix = templateId.split("-").pop() || "1";
    const colors = colorMap[suffix] || colorMap["1"];
    return `
      <div class="w-full h-full flex flex-col relative overflow-hidden ${colors.bg} ${colors.text}" style="width: 100%; height: 100%; min-height: 100%; box-sizing: border-box;">
        <div class="p-20 relative z-10 flex flex-col h-full" style="height: 100%; flex: 1;">
          <div class="flex items-center space-x-4 mb-24">
            <div class="w-12 h-12 ${colors.primary} rounded-br-3xl"></div>
            <h3 class="font-sans font-bold text-2xl tracking-widest uppercase">${companyName}</h3>
          </div>
          <div class="mt-10">
            <h2 class="font-sans text-xl uppercase tracking-widest mb-6 font-semibold opacity-80">${subtitle}</h2>
            <h1 class="font-sans text-[75px] leading-[1.1] font-bold tracking-tight mb-12 max-w-[90%]">${title}</h1>
            <div class="w-20 h-2 ${colors.primary} mb-12"></div>
            <p class="font-sans text-3xl font-light opacity-90">${type}</p>
          </div>
          <div class="mt-auto">
            <p class="font-mono text-lg opacity-60 uppercase tracking-widest">${date}</p>
          </div>
        </div>
      </div>
    `;
  }

  if (templateId?.startsWith("template-modern-")) {
    const colorMap: Record<string, string> = {
      "1": "from-purple-900 via-[#0a0a0a] to-black",
      "2": "from-cyan-900 via-[#0a0a0a] to-black",
      "3": "from-rose-900 via-[#0a0a0a] to-black",
      "4": "from-emerald-900 via-[#0a0a0a] to-black",
      "5": "from-orange-900 via-[#0a0a0a] to-black",
      "6": "from-sky-900 via-[#0a0a0a] to-[#0f172a]",
    };
    const suffix = templateId.split("-").pop() || "1";
    const gradient = colorMap[suffix] || colorMap["1"];
    return `
      <div class="w-full h-full flex flex-col items-center justify-center p-20 relative overflow-hidden bg-gradient-to-br ${gradient} text-white text-center" style="width: 100%; height: 100%; min-height: 100%; box-sizing: border-box;">
        <div class="relative z-10 w-full flex flex-col items-center">
          <p class="font-mono text-sm tracking-[0.5em] opacity-60 uppercase mb-16 border-b border-white/20 pb-4 px-8">${subtitle}</p>
          <h1 class="font-sans text-[80px] leading-tight font-extrabold tracking-tighter mb-8 drop-shadow-2xl">${title}</h1>
          <p class="font-sans text-2xl font-light opacity-80 mb-20">${type}</p>
        </div>
        <div class="absolute bottom-20 left-20 right-20 flex justify-between items-center opacity-60 font-mono text-sm tracking-widest uppercase">
          <span>${date}</span>
          <span class="font-bold">${companyName}</span>
        </div>
      </div>
    `;
  }

  if (templateId?.startsWith("template-brutalist-")) {
    const colorMap: Record<string, { bg: string; text: string; accent: string }> = {
      "1": { bg: "bg-yellow-400", text: "text-black", accent: "bg-black" },
      "2": { bg: "bg-[#111111]", text: "text-white", accent: "bg-white" },
      "3": { bg: "bg-red-600", text: "text-white", accent: "bg-[#111111]" },
      "4": { bg: "bg-blue-600", text: "text-white", accent: "bg-black" },
      "5": { bg: "bg-[#f4f4f0]", text: "text-black", accent: "bg-blue-600" },
      "6": { bg: "bg-green-500", text: "text-black", accent: "bg-black" },
    };
    const suffix = templateId.split("-").pop() || "1";
    const colors = colorMap[suffix] || colorMap["1"];
    return `
      <div class="w-full h-full flex flex-col p-16 relative overflow-hidden ${colors.bg} ${colors.text}" style="width: 100%; height: 100%; min-height: 100%; box-sizing: border-box;">
        <div class="w-full h-full border-8 border-current relative p-12 flex flex-col justify-between" style="height: 100%; flex: 1;">
          <div class="flex justify-between items-start">
            <h2 class="font-mono text-xl uppercase font-bold py-2 px-4 ${colors.accent} text-white">${subtitle}</h2>
            <span class="font-mono text-2xl font-bold uppercase border-b-4 border-current pb-2">${date}</span>
          </div>
          <div class="my-16">
            <h1 class="font-sans text-[110px] leading-[0.85] font-black uppercase tracking-tighter mix-blend-difference" style="word-break: break-word;">${title}</h1>
          </div>
          <div class="flex justify-between items-end">
            <p class="font-sans text-4xl font-bold uppercase max-w-[50%]">${type}</p>
            <div class="text-right">
              <div class="w-32 h-4 bg-current mb-4 ml-auto"></div>
              <h3 class="font-mono text-3xl font-black uppercase">${companyName}</h3>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  const isTemplate = typeof templateId === 'string' && templateId.startsWith('template-');
  const hasCustomImage = Boolean(templateId && !isTemplate);

  if (hasCustomImage) {
    const isLight = doc.coverImage?.includes('light');
    return `
      <div class="relative w-full h-full overflow-hidden ${isLight ? 'bg-slate-100 text-slate-900' : 'bg-slate-900 text-white'}" style="width: 100%; height: 100%; min-height: 100%; box-sizing: border-box;">
        <img src="${doc.coverImage}" alt="${title}" class="absolute inset-0 w-full h-full object-cover z-0" />
        <div class="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-900/35 to-slate-900/15 z-1 pointer-events-none"></div>
        <div class="relative z-10 w-full h-full flex flex-col justify-between p-12 text-center select-none pointer-events-none">
          <div class="mt-8">
            <p class="text-sm font-bold uppercase tracking-[0.3em] text-amber-300 drop-shadow-sm">${subtitle}</p>
            <div class="w-16 h-[2px] bg-amber-400/80 mx-auto mt-4"></div>
          </div>
          <div class="my-auto px-6">
            <h1 class="font-serif font-bold text-5xl tracking-tight leading-tight text-white drop-shadow-md mb-4" style="text-shadow: 0 2px 10px rgba(0,0,0,0.8);">${title}</h1>
            <p class="text-lg font-light uppercase tracking-widest text-slate-200 opacity-90">${type}</p>
          </div>
          <div class="mb-8">
            <p class="font-bold tracking-widest uppercase text-base text-white drop-shadow-sm">${companyName}</p>
            <p class="opacity-75 font-mono text-xs text-slate-300 mt-1">${date}</p>
          </div>
        </div>
      </div>
    `;
  }

  const isLight = doc.coverImage?.includes('light-cover') || doc.coverImage?.includes('light');
  return `
    <div class="relative w-full h-full overflow-hidden ${isLight ? 'bg-slate-50 text-slate-900' : 'bg-slate-900 text-white'}" style="width: 100%; height: 100%; min-height: 100%; box-sizing: border-box;">
      <div class="absolute inset-0 flex flex-col justify-between p-[80px] text-center pointer-events-none select-none z-10">
        <div class="mt-12">
          <p class="text-sm font-semibold uppercase tracking-[0.25em] opacity-75">${subtitle}</p>
          <div class="w-16 h-[2px] mx-auto mt-6 opacity-40 ${isLight ? 'bg-slate-900' : 'bg-white'}"></div>
        </div>
        <div class="my-auto px-8">
          <h1 class="font-sans font-bold text-5xl tracking-tight leading-snug drop-shadow-sm mb-6">${title}</h1>
          <p class="text-xl font-light opacity-80 uppercase tracking-widest">${type}</p>
        </div>
        <div class="mb-12 text-sm">
          <p class="font-bold tracking-widest uppercase mb-2">${companyName}</p>
          <p class="opacity-70 font-mono text-sm">${date}</p>
        </div>
      </div>
    </div>
  `;
}

export default function CoverRenderer({ doc }: CoverRendererProps) {
  useTranslation();
  const html = getCoverPageHtml(doc);
  return (
    <div 
      className="w-full h-full"
      style={{ width: '100%', height: '100%', minHeight: '100%', boxSizing: 'border-box' }}
      dangerouslySetInnerHTML={{ __html: sanitizeRichHtml(html) }}
    />
  );
}
