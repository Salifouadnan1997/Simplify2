import React, { useEffect, useState } from 'react';
import {
  addPersonalDictionaryEntry,
  clearPersonalDictionary,
  listPersonalDictionaryEntries,
  removePersonalDictionaryEntry,
  subscribePersonalDictionary,
  type PersonalDictionaryEntry,
} from '../services/personalDictionaryService';

interface PersonalDictionaryModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const LANG_OPTIONS = [
  { value: 'all', label: '🌍 Toutes les langues' },
  { value: 'fr', label: '🇫🇷 Français' },
  { value: 'en', label: '🇬🇧 Anglais' },
  { value: 'es', label: '🇪🇸 Espagnol' },
  { value: 'de', label: '🇩🇪 Allemand' },
  { value: 'ar', label: '🇸🇦 Arabe' },
  { value: 'pt', label: '🇵🇹 Portugais' },
];

const QUICK_EXAMPLES: Array<{
  heard: string;
  expected: string;
  targetTranslation?: string;
  sourceLang: string;
}> = [
  { heard: 'simplifi', expected: 'Simplify', targetTranslation: 'Simplify', sourceLang: 'all' },
  { heard: 'cotono', expected: 'Cotonou', targetTranslation: 'Cotonou', sourceLang: 'fr' },
  { heard: 'expliquer tu vas bien', expected: "j'espère que tu vas bien", sourceLang: 'fr' },
];

export const PersonalDictionaryModal: React.FC<PersonalDictionaryModalProps> = ({
  isOpen,
  onClose,
}) => {
  const [entries, setEntries] = useState<PersonalDictionaryEntry[]>(() =>
    listPersonalDictionaryEntries()
  );
  const [heard, setHeard] = useState('');
  const [expected, setExpected] = useState('');
  const [targetTranslation, setTargetTranslation] = useState('');
  const [sourceLang, setSourceLang] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );
  const [confirmClear, setConfirmClear] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setEntries(listPersonalDictionaryEntries());
    setFeedback(null);
    setConfirmClear(false);
    return subscribePersonalDictionary(setEntries);
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanExpected = expected.trim();
    const cleanHeard = heard.trim() || cleanExpected;
    const res = addPersonalDictionaryEntry({
      heard: cleanHeard,
      expected: cleanExpected,
      targetTranslation: targetTranslation.trim() || undefined,
      sourceLang,
    });
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error || "Impossible d'ajouter ce terme." });
      return;
    }
    setEntries(res.entries);
    setHeard('');
    setExpected('');
    setTargetTranslation('');
    setFeedback({
      type: 'success',
      text: `✅ « ${cleanExpected} » enregistré et actif immédiatement.`,
    });
  };

  const handleQuickAdd = (sample: (typeof QUICK_EXAMPLES)[number]) => {
    const res = addPersonalDictionaryEntry(sample);
    if (res.ok) {
      setEntries(res.entries);
      setFeedback({ type: 'success', text: `✅ Exemple « ${sample.expected} » ajouté.` });
    }
  };

  const handleDelete = (id: string) => {
    const next = removePersonalDictionaryEntry(id);
    setEntries(next);
    setFeedback({ type: 'success', text: '🗑️ Entrée supprimée du dictionnaire.' });
  };

  const handleClearAll = () => {
    if (!confirmClear) {
      setConfirmClear(true);
      return;
    }
    setEntries(clearPersonalDictionary());
    setConfirmClear(false);
    setFeedback({ type: 'success', text: '🧹 Dictionnaire personnel vidé.' });
  };

  const filteredEntries = entries.filter((entry) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      entry.heard.toLowerCase().includes(q) ||
      entry.expected.toLowerCase().includes(q) ||
      (entry.targetTranslation || '').toLowerCase().includes(q)
    );
  });

  return (
    <div
      className="fixed inset-0 z-[120] bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5"
      onClick={onClose}
    >
      <div
        className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-slate-200 bg-slate-50">
          <div>
            <h3 className="text-base sm:text-lg font-extrabold text-slate-900 flex items-center gap-2">
              <span>📖</span>
              <span>Dictionnaire personnel</span>
              <span className="px-2 py-0.5 rounded-lg bg-indigo-100 text-indigo-700 text-xs font-bold tabular-nums">
                {entries.length}
              </span>
            </h3>
            <p className="text-xs text-slate-600 mt-0.5">
              Ajoutez vos noms propres, sigles ou mots souvent mal entendus pour améliorer la
              transcription et l’interprétation en direct.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 text-slate-600 font-bold text-sm cursor-pointer shrink-0"
            aria-label="Fermer le dictionnaire personnel"
          >
            ✕
          </button>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 overflow-y-auto space-y-5 flex-1">
          {/* Add Form */}
          <form
            onSubmit={handleSubmit}
            className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-3"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Mot ou expression exact(e) *
                </label>
                <input
                  type="text"
                  value={expected}
                  onChange={(e) => setExpected(e.target.value)}
                  placeholder="Ex. Adjovi, Cotonou, j'espère que..."
                  maxLength={120}
                  required
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Ce que le micro entend parfois (optionnel)
                </label>
                <input
                  type="text"
                  value={heard}
                  onChange={(e) => setHeard(e.target.value)}
                  placeholder="Ex. à jovi, cotono, expliquer..."
                  maxLength={120}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Traduction imposée (optionnel)
                </label>
                <input
                  type="text"
                  value={targetTranslation}
                  onChange={(e) => setTargetTranslation(e.target.value)}
                  placeholder="Laisser vide pour traduction auto"
                  maxLength={120}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Langue parlée concernée
                </label>
                <select
                  value={sourceLang}
                  onChange={(e) => setSourceLang(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
                >
                  {LANG_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] text-slate-500 font-semibold">Exemples rapides :</span>
                {QUICK_EXAMPLES.map((ex) => (
                  <button
                    key={ex.expected}
                    type="button"
                    onClick={() => handleQuickAdd(ex)}
                    className="px-2 py-1 rounded-lg bg-white border border-slate-200 hover:border-indigo-300 hover:bg-indigo-50 text-[11px] font-semibold text-slate-700 cursor-pointer transition-colors"
                  >
                    ➕ {ex.expected}
                  </button>
                ))}
              </div>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold cursor-pointer shadow-xs transition-colors"
              >
                💾 Ajouter au dictionnaire
              </button>
            </div>
          </form>

          {feedback && (
            <div
              className={`px-3.5 py-2.5 rounded-xl text-xs font-semibold border ${
                feedback.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-rose-50 border-rose-200 text-rose-800'
              }`}
            >
              {feedback.text}
            </div>
          )}

          {/* Entries List */}
          <div className="space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="🔍 Filtrer vos termes enregistrés..."
                className="w-full sm:w-64 px-3 py-1.5 rounded-xl border border-slate-200 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
              {entries.length > 0 && (
                <button
                  type="button"
                  onClick={handleClearAll}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold border cursor-pointer transition-colors ${
                    confirmClear
                      ? 'bg-rose-600 text-white border-rose-600'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200'
                  }`}
                >
                  {confirmClear ? '⚠️ Confirmer tout vider' : '🧹 Tout vider'}
                </button>
              )}
            </div>

            {filteredEntries.length === 0 ? (
              <div className="text-center py-8 px-4 rounded-2xl border border-dashed border-slate-200 bg-slate-50/60">
                <div className="text-2xl mb-1.5">📚</div>
                <p className="text-sm font-bold text-slate-700">
                  {entries.length === 0
                    ? 'Aucun terme personnalisé pour le moment'
                    : 'Aucun résultat pour cette recherche'}
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  Ajoutez un prénom, une ville, une entreprise ou une correction phonétique
                  ci-dessus.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-2xl overflow-hidden bg-white">
                {filteredEntries.map((entry) => (
                  <div
                    key={entry.id}
                    className="px-3.5 py-2.5 flex items-center justify-between gap-3 hover:bg-slate-50 transition-colors"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5 text-xs">
                        {entry.heard.toLowerCase() !== entry.expected.toLowerCase() && (
                          <>
                            <span className="px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-900 font-medium">
                              🎤 {entry.heard}
                            </span>
                            <span className="text-slate-400 font-bold">→</span>
                          </>
                        )}
                        <span className="px-2 py-0.5 rounded-md bg-indigo-50 border border-indigo-200 text-indigo-900 font-bold">
                          ✨ {entry.expected}
                        </span>
                        {entry.targetTranslation && (
                          <>
                            <span className="text-slate-400 font-bold">⇒</span>
                            <span className="px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-900 font-semibold">
                              🌐 {entry.targetTranslation}
                            </span>
                          </>
                        )}
                        <span className="text-[10px] uppercase font-bold text-slate-400 ml-1">
                          {entry.sourceLang === 'all' ? 'TOUTES' : entry.sourceLang}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDelete(entry.id)}
                      className="px-2 py-1 rounded-lg text-xs text-slate-500 hover:text-rose-700 hover:bg-rose-50 cursor-pointer shrink-0"
                      title="Supprimer ce terme"
                    >
                      🗑️
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
