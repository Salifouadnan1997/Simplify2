/**
 * Simplify Live — Shared Language Packs Synchronization Helper
 *
 * Bridges the verified language packs already installed in Simplify Translate
 * and Simplify Learn (`translationPackManager.ts`) directly into Simplify Live.
 */

import {
  AVAILABLE_TRANSLATION_PACKS,
  getInstalledTranslationPacks,
  syncInstalledPacksWithCache,
  type TranslationPackMeta,
} from '../../../utils/translationPackManager';

export { getInstalledTranslationPacks, syncInstalledPacksWithCache };
export type { TranslationPackMeta };

export function getInstalledPacksOnly(
  packs: TranslationPackMeta[] = getInstalledTranslationPacks()
): TranslationPackMeta[] {
  return packs.filter((p) => p.isInstalled);
}

export function getLanguageCodesWithInstalledPacks(
  packs: TranslationPackMeta[] = getInstalledTranslationPacks()
): Set<string> {
  const codes = new Set<string>();
  for (const pack of packs) {
    if (pack.isInstalled) {
      codes.add(pack.sourceLang.toLowerCase());
      codes.add(pack.targetLang.toLowerCase());
    }
  }
  return codes;
}

export function getPairPackCoverage(
  langA: string,
  langB: string,
  packs: TranslationPackMeta[] = getInstalledTranslationPacks()
): {
  forwardInstalled: boolean;
  reverseInstalled: boolean;
  bothDirectionsInstalled: boolean;
  anyDirectionInstalled: boolean;
  matchingPacks: TranslationPackMeta[];
} {
  const a = (langA || '').toLowerCase().trim();
  const b = (langB || '').toLowerCase().trim();

  if (!a || !b || a === b) {
    return {
      forwardInstalled: true,
      reverseInstalled: true,
      bothDirectionsInstalled: true,
      anyDirectionInstalled: true,
      matchingPacks: [],
    };
  }

  const forwardPack = packs.find(
    (p) => p.sourceLang.toLowerCase() === a && p.targetLang.toLowerCase() === b && p.isInstalled
  );
  const reversePack = packs.find(
    (p) => p.sourceLang.toLowerCase() === b && p.targetLang.toLowerCase() === a && p.isInstalled
  );

  const matchingPacks: TranslationPackMeta[] = [];
  if (forwardPack) matchingPacks.push(forwardPack);
  if (reversePack) matchingPacks.push(reversePack);

  return {
    forwardInstalled: Boolean(forwardPack),
    reverseInstalled: Boolean(reversePack),
    bothDirectionsInstalled: Boolean(forwardPack && reversePack),
    anyDirectionInstalled: Boolean(forwardPack || reversePack),
    matchingPacks,
  };
}

export function sortLanguagesWithInstalledPacksFirst<
  T extends { code: string }
>(languages: T[], packs: TranslationPackMeta[] = getInstalledTranslationPacks()): T[] {
  const installedCodes = getLanguageCodesWithInstalledPacks(packs);
  if (installedCodes.size === 0) return languages;

  return [...languages].sort((a, b) => {
    const aInstalled = installedCodes.has(a.code.toLowerCase()) ? 0 : 1;
    const bInstalled = installedCodes.has(b.code.toLowerCase()) ? 0 : 1;
    return aInstalled - bInstalled;
  });
}

export function getTotalAvailablePacksCount(): number {
  return AVAILABLE_TRANSLATION_PACKS.length;
}
