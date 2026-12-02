/**
 * Simplify Live — Main Module Shell
 *
 * Clean, uncluttered shell with aligned side-by-side "Dialogue" and "Réunion" tabs.
 * Packs, Personal Dictionary, and "Mes réunions" live inside the Settings modal.
 */

import React, { useEffect, useState } from 'react';
import type { LiveConversationMode } from '../types/liveTypes';
import { PersonalInterpreterView } from './PersonalInterpreterView';
import { BilingualConversationView } from './BilingualConversationView';
import { OrganizerMeetingsDashboard } from './OrganizerMeetingsDashboard';
import { TranslationPacksModal } from '../../../components/TranslationPacksModal';
import { PersonalDictionaryModal } from './PersonalDictionaryModal';
import {
  listPersonalDictionaryEntries,
  subscribePersonalDictionary,
} from '../services/personalDictionaryService';
import {
  getInstalledPacksOnly,
  getInstalledTranslationPacks,
  syncInstalledPacksWithCache,
  type TranslationPackMeta,
} from '../services/liveLanguagePacksHelper';

type SimplifyLiveTab = LiveConversationMode | 'my_meetings';

interface SimplifyLivePanelProps {
  onClose?: () => void;
  onRequestLogin?: () => void;
}

export const SimplifyLivePanel: React.FC<SimplifyLivePanelProps> = ({
  onRequestLogin,
}) => {
  const [mode, setMode] = useState<SimplifyLiveTab>('personal_interpreter');
  const [previousLiveMode, setPreviousLiveMode] =
    useState<LiveConversationMode>('personal_interpreter');
  const [selectedMeeting, setSelectedMeeting] = useState<{
    sessionId: string;
    guestToken: string;
    hostKey?: string;
  } | null>(null);
  const [installedPacks, setInstalledPacks] = useState<TranslationPackMeta[]>(() =>
    getInstalledTranslationPacks()
  );
  const [showPacksModal, setShowPacksModal] = useState<boolean>(false);
  const [showDictionaryModal, setShowDictionaryModal] = useState<boolean>(false);
  const [dictionaryCount, setDictionaryCount] = useState<number>(
    () => listPersonalDictionaryEntries().length
  );

  useEffect(() => {
    syncInstalledPacksWithCache()
      .then((synced) => setInstalledPacks(synced))
      .catch(() => {});

    const handleStorageSync = () => {
      setInstalledPacks(getInstalledTranslationPacks());
    };
    window.addEventListener('storage', handleStorageSync);
    const unsubDictionary = subscribePersonalDictionary((entries) => {
      setDictionaryCount(entries.length);
    });
    return () => {
      window.removeEventListener('storage', handleStorageSync);
      unsubDictionary();
    };
  }, []);

  const installedCount = getInstalledPacksOnly(installedPacks).length;

  const openMyMeetings = () => {
    if (mode !== 'my_meetings') {
      setPreviousLiveMode(mode);
    }
    setMode('my_meetings');
  };

  return (
    <section className="bg-white border border-slate-200 rounded-3xl p-3 sm:p-5 shadow-sm space-y-3.5">
      {/* Clean Side-by-Side Mode Switcher: Dialogue | Réunion */}
      {mode === 'my_meetings' ? (
        <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
          <button
            type="button"
            onClick={() => setMode(previousLiveMode)}
            className="px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-800 text-xs font-extrabold cursor-pointer inline-flex items-center gap-1.5"
          >
            <span>←</span>
            <span>Retour</span>
          </button>
          <div className="grid grid-cols-2 gap-1 bg-slate-100 p-1 rounded-xl">
            <button
              type="button"
              onClick={() => setMode('personal_interpreter')}
              className="px-3 py-1 rounded-lg text-xs font-bold text-slate-600 hover:text-slate-900 cursor-pointer whitespace-nowrap"
            >
              💬 Dialogue
            </button>
            <button
              type="button"
              onClick={() => setMode('bilingual_conversation')}
              className="px-3 py-1 rounded-lg text-xs font-bold text-slate-600 hover:text-slate-900 cursor-pointer whitespace-nowrap"
            >
              👥 Réunion
            </button>
          </div>
        </div>
      ) : (
        <div
          data-testid="simplify-live-mode-tabs"
          className="grid grid-cols-2 gap-1.5 bg-slate-100 p-1 rounded-xl"
        >
          <button
            type="button"
            data-testid="tab-dialogue"
            onClick={() => setMode('personal_interpreter')}
            className={`px-3 py-2 rounded-lg text-xs sm:text-sm font-extrabold transition-colors cursor-pointer whitespace-nowrap flex items-center justify-center gap-1.5 ${
              mode === 'personal_interpreter'
                ? 'bg-white text-slate-900 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <span>💬</span>
            <span>Dialogue</span>
          </button>
          <button
            type="button"
            data-testid="tab-reunion"
            onClick={() => setMode('bilingual_conversation')}
            className={`px-3 py-2 rounded-lg text-xs sm:text-sm font-extrabold transition-colors cursor-pointer whitespace-nowrap flex items-center justify-center gap-1.5 ${
              mode === 'bilingual_conversation'
                ? 'bg-white text-slate-900 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <span>👥</span>
            <span>Réunion</span>
          </button>
        </div>
      )}

      {mode === 'personal_interpreter' ? (
        <PersonalInterpreterView
          installedPacks={installedPacks}
          onOpenPacksModal={() => setShowPacksModal(true)}
          onOpenDictionaryModal={() => setShowDictionaryModal(true)}
          dictionaryCount={dictionaryCount}
          onOpenMyMeetings={openMyMeetings}
        />
      ) : mode === 'my_meetings' ? (
        <OrganizerMeetingsDashboard
          onOpenMeeting={(meeting) => {
            setSelectedMeeting(meeting);
            setMode('bilingual_conversation');
          }}
          onCreateNewMeeting={() => {
            setSelectedMeeting(null);
            setMode('bilingual_conversation');
          }}
          onRequestLogin={onRequestLogin}
        />
      ) : (
        <BilingualConversationView
          installedPacks={installedPacks}
          onOpenPacksModal={() => setShowPacksModal(true)}
          onOpenDictionaryModal={() => setShowDictionaryModal(true)}
          dictionaryCount={dictionaryCount}
          initialMeeting={selectedMeeting}
          onRequestLogin={onRequestLogin}
          onOpenMyMeetings={openMyMeetings}
        />
      )}

      <TranslationPacksModal
        isOpen={showPacksModal}
        onClose={() => setShowPacksModal(false)}
        onPacksUpdated={(updated) => setInstalledPacks(updated)}
      />

      <PersonalDictionaryModal
        isOpen={showDictionaryModal}
        onClose={() => setShowDictionaryModal(false)}
      />
    </section>
  );
};
