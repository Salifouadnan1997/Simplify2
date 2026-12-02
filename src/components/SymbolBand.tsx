import React, { useState, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { X, ChevronLeft, ChevronRight } from "lucide-react";

const SYMBOLS = [
  // Ponctuation usuelle
  ".", ",", "?", "!", ":", ";", "'", '"', "(", ")", "[", "]", "{", "}", "-", "_", "/", "\\", "|", "@", "#", "%", "&", "*", "+", "=", "<", ">", "~", "^",
  // Maths, Physique, Chimie
  "°", "•", "±", "×", "÷", "≈", "≠", "≤", "≥", "∞", "√", "∛", "∜", "µ", "π", "Ω", "Σ", "Δ", "∫", "∬", "∮", "∇", "∂", "∝", "∠", "∥", "∧", "∨", "∩", "∪", "∴", "∵", "≡", "⊕", "⊗", "⊥", "λ", "θ", "φ", "α", "β", "γ", "ρ", "σ", "τ", "ω", "ε",
  "½", "¼", "¾", "‰", "Å", "℃", "℉", "ħ", "ℓ", "ℕ", "ℤ", "ℚ", "ℝ", "ℂ", "∅", "∈", "∉", "⊂", "⊃", "⊆", "⊇", "∃", "∄", "∀", "⇒", "⇔", "↦", "≝", "≅", "∼", "≃", "≪", "≫", "⊢", "⊨",
  // Monnaies
  "€", "$", "£", "¥", "₩", "₽",
  // Autres symboles
  "©", "®", "™", "✓", "✗", "★", "☆", "♥", "♦", "♣", "♠", "→", "←", "↑", "↓",
  // Accents et caractères spéciaux
  "œ", "ô", "ö", "ò", "ù", "ú", "ü", "û", "ï", "ì", "à", "á", "â", "æ", "Ç", "è", "é", "ê", "À", "Á", "Â", "Ã", "Ä", "Å", "Æ", "È", "É", "Ê", "Ë", "Ì", "Í", "Î", "Ï", "Ñ", "Ò", "Ó", "Ô", "Õ", "Ö", "Ø", "Ù", "Ú", "Û", "Ü", "Ý", "Ÿ", "ã", "ä", "å", "ç", "ë", "í", "î", "ñ", "ó", "õ", "ø", "ý", "ÿ", "Œ", "Š", "š", "Ž", "ž", "٠", "١", "٢", "٣", "٤", "٥", "٦", "٧", "٨", "٩", "ا", "ب", "ت", "ث", "ج", "ح", "خ", "د", "ذ", "ر", "ز", "س", "ش", "ص", "ض", "ط", "ظ", "ع", "غ", "ف", "ق", "ك", "ل", "م", "ن", "هـ", "و", "ي", "ء", "آ", "أ", "إ", "ؤ", "ئ", "ة", "ى", "َ", "ً", "ُ", "ٌ", "ِ", "ٍ", "ْ", "ّ", "ٰ", "ۖ", "ۗ", "ۚ", "ۛ", "ɑ", "ɐ", "ɒ", "ɓ", "ɔ", "ɕ", "ç", "ɗ", "ð", "ə", "ɘ", "ɛ", "ɜ", "ɞ", "ɟ", "ɡ", "ɢ", "ɣ", "ɤ", "ɥ", "ɦ", "ɧ", "ɨ", "ɪ", "ɫ", "ɬ", "ɭ", "ɮ", "ɯ", "ɰ", "ɱ", "ɲ", "ɳ", "ŋ", "ɵ", "ø", "ɶ", "ɸ", "ɹ", "ɺ", "ɻ", "ɽ", "ɾ", "ʀ", "ʁ", "ʂ", "ʃ", "ʈ", "ʉ", "ʊ", "ʋ", "ʌ", "ʍ", "χ", "ʎ", "ʏ", "ʐ", "ʑ", "ʒ", "ʔ", "ʕ", "ʡ", "ʢ", "ʘ", "ǀ", "ǁ", "ǂ", "ǃ", "ˈ", "ˌ", "ː", "ˑ", "̆", "̃"
];

export default React.memo(function SymbolBand() {
  const { t } = useTranslation();
  const [visible, setVisible] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleShow = () => {
      setVisible(true);
    };
    window.addEventListener("voice-punctuation", handleShow);
    return () => window.removeEventListener("voice-punctuation", handleShow);
  }, []);

  if (!visible) return null;

  const insertSymbol = (sym: string) => {
    document.execCommand("insertText", false, sym);
  };

  const scroll = (direction: 'left' | 'right') => {
    if (scrollRef.current) {
      const scrollAmount = 250;
      scrollRef.current.scrollBy({
        left: direction === 'left' ? -scrollAmount : scrollAmount,
        behavior: 'smooth'
      });
    }
  };

  return (
    <div className="fixed bottom-20 left-1/2 -translate-x-1/2 w-[98%] sm:w-[600px] bg-white border border-slate-200 shadow-2xl rounded-xl p-2 z-[10000] flex flex-col transform-gpu animate-fade-in">
      <div className="flex justify-between items-center mb-1 px-1 pb-1 border-b border-slate-100">
        <span className="text-[10px] sm:text-xs font-bold text-slate-600 uppercase tracking-wider flex items-center">
          <span className="w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full bg-blue-500 mr-2 animate-pulse"></span>
          {t("common.symbolsAndPunctuation")}
        </span>
        <button onMouseDown={(e) => e.preventDefault()} onClick={() => setVisible(false)} className="text-slate-400 hover:text-red-500 bg-slate-100 hover:bg-slate-200 p-1 sm:p-1.5 rounded-full transition-colors" title={t("common.close")}>
          <X size={14} className="sm:w-4 sm:h-4" />
        </button>
      </div>
      
      <div className="relative flex items-center group mt-1">
        <button 
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => scroll('left')}
          className="absolute left-0 z-10 p-1 sm:p-1.5 bg-white/90 backdrop-blur border border-slate-200 rounded-full shadow-sm text-slate-600 hover:text-blue-600 hover:bg-blue-50 transition-all -translate-x-1 sm:-translate-x-2 flex"
        >
          <ChevronLeft className="w-4 h-4 sm:w-5 sm:h-5" />
        </button>
        
        <div 
          ref={scrollRef}
          className="flex overflow-x-auto p-1 scrollbar-hide snap-x mx-4 sm:mx-0 touch-pan-x"
          style={{ scrollbarWidth: 'none', msOverflowStyle: 'none', WebkitOverflowScrolling: 'touch' }}
          onWheel={(e) => {
            if (e.deltaY !== 0 && !e.shiftKey) {
              e.currentTarget.scrollLeft += e.deltaY;
            }
          }}
        >
          <div className="grid grid-rows-4 sm:grid-rows-3 gap-1 sm:gap-1.5 grid-flow-col">
            {SYMBOLS.map((sym, i) => (
              <button
                key={i}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => insertSymbol(sym)}
                className="flex items-center justify-center w-7 h-7 sm:w-10 sm:h-10 bg-slate-50 border border-slate-200 hover:border-blue-400 hover:bg-blue-50 focus:bg-blue-100 focus:border-blue-500 hover:text-blue-600 rounded text-xs sm:text-lg font-medium transition-colors text-slate-800 shadow-sm snap-center shrink-0"
              >
                {sym}
              </button>
            ))}
          </div>
        </div>

        <button 
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => scroll('right')}
          className="absolute right-0 z-10 p-1 sm:p-1.5 bg-white/90 backdrop-blur border border-slate-200 rounded-full shadow-sm text-slate-600 hover:text-blue-600 hover:bg-blue-50 transition-all translate-x-1 sm:translate-x-2 flex"
        >
          <ChevronRight className="w-4 h-4 sm:w-5 sm:h-5" />
        </button>
      </div>
      <style dangerouslySetInnerHTML={{__html: `
        .scrollbar-hide::-webkit-scrollbar {
          display: none;
        }
      `}} />
    </div>
  );
});
