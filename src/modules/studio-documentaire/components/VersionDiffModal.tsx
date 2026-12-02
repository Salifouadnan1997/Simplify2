/**
 * Simplify Studio Documentaire — Side-by-Side Version Diff Comparator Modal
 *
 * Allows comparing any archived version against the current document (or another version),
 * chapter by chapter, with line-level additions/deletions highlighting and one-click restore.
 */

import React, { useMemo, useState } from 'react';
import type { StudioSection, StudioVersion } from '../types/studioClientTypes';

interface VersionDiffModalProps {
  versions: StudioVersion[];
  currentSections: StudioSection[];
  initialVersionId?: string;
  onClose: () => void;
  onRestoreVersion: (versionId: string) => Promise<void>;
}

interface DiffLine {
  type: 'same' | 'added' | 'removed';
  text: string;
}

function computeLineDiff(leftText: string, rightText: string): DiffLine[] {
  const a = (leftText || '').split('\n');
  const b = (rightText || '').split('\n');
  const m = a.length;
  const n = b.length;

  // Guard LCS matrix size for very large chapters
  if (m * n > 250_000) {
    const out: DiffLine[] = [];
    const maxLen = Math.max(m, n);
    for (let i = 0; i < maxLen; i++) {
      if (a[i] === b[i]) {
        if (a[i] !== undefined) out.push({ type: 'same', text: a[i] });
      } else {
        if (a[i] !== undefined) out.push({ type: 'removed', text: a[i] });
        if (b[i] !== undefined) out.push({ type: 'added', text: b[i] });
      }
    }
    return out;
  }

  const dp: Uint16Array[] = Array.from({ length: m + 1 }, () => new Uint16Array(n + 1));
  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }

  const result: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (a[i] === b[j]) {
      result.push({ type: 'same', text: a[i] });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      result.push({ type: 'removed', text: a[i] });
      i++;
    } else {
      result.push({ type: 'added', text: b[j] });
      j++;
    }
  }
  while (i < m) result.push({ type: 'removed', text: a[i++] });
  while (j < n) result.push({ type: 'added', text: b[j++] });
  return result;
}

export const VersionDiffModal: React.FC<VersionDiffModalProps> = ({
  versions,
  currentSections,
  initialVersionId,
  onClose,
  onRestoreVersion,
}) => {
  const [leftVersionId, setLeftVersionId] = useState<string>(initialVersionId || versions[0]?.id || '');
  const [rightVersionId, setRightVersionId] = useState<string>('current');
  const [selectedCode, setSelectedCode] = useState<string>(currentSections[0]?.code || '1');
  const [restoring, setRestoring] = useState(false);

  const leftSections = useMemo(() => {
    const v = versions.find((item) => item.id === leftVersionId);
    return Array.isArray(v?.snapshotJson?.sections) ? v.snapshotJson.sections : [];
  }, [versions, leftVersionId]);

  const rightSections = useMemo(() => {
    if (rightVersionId === 'current') {
      return currentSections.map((s) => ({
        code: s.code,
        title: s.title,
        contentMarkdown: s.contentMarkdown,
      }));
    }
    const v = versions.find((item) => item.id === rightVersionId);
    return Array.isArray(v?.snapshotJson?.sections) ? v.snapshotJson.sections : [];
  }, [versions, rightVersionId, currentSections]);

  const chapterList = useMemo(() => {
    const map = new Map<string, { code: string; title: string; changed: boolean }>();
    for (const s of [...leftSections, ...rightSections]) {
      const key = s.code || s.title;
      if (!map.has(key)) {
        const l = leftSections.find((x: any) => (x.code || x.title) === key);
        const r = rightSections.find((x: any) => (x.code || x.title) === key);
        map.set(key, {
          code: s.code || '',
          title: s.title || key,
          changed: (l?.contentMarkdown || '').trim() !== (r?.contentMarkdown || '').trim(),
        });
      }
    }
    return Array.from(map.values());
  }, [leftSections, rightSections]);

  const activeKey = chapterList.some((c) => (c.code || c.title) === selectedCode)
    ? selectedCode
    : chapterList[0]?.code || chapterList[0]?.title || '';

  const leftChapter = leftSections.find((x: any) => (x.code || x.title) === activeKey);
  const rightChapter = rightSections.find((x: any) => (x.code || x.title) === activeKey);

  const diffLines = useMemo(
    () => computeLineDiff(leftChapter?.contentMarkdown || '', rightChapter?.contentMarkdown || ''),
    [leftChapter?.contentMarkdown, rightChapter?.contentMarkdown]
  );

  const stats = useMemo(() => {
    let added = 0;
    let removed = 0;
    for (const l of diffLines) {
      if (l.type === 'added') added++;
      else if (l.type === 'removed') removed++;
    }
    return { added, removed };
  }, [diffLines]);

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-3 sm:p-6">
      <div className="w-full max-w-6xl max-h-[90vh] rounded-2xl bg-white border border-slate-200 shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              🔍 Comparateur de versions côte à côte
            </h3>
            <p className="text-xs text-slate-500">
              Visualisez exactement les ajouts et suppressions chapitre par chapitre avant de restaurer.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {leftVersionId && (
              <button
                type="button"
                disabled={restoring}
                onClick={async () => {
                  setRestoring(true);
                  try {
                    await onRestoreVersion(leftVersionId);
                    onClose();
                  } finally {
                    setRestoring(false);
                  }
                }}
                className="px-3 py-1.5 rounded-lg bg-teal-700 text-white text-xs font-semibold hover:bg-teal-800 disabled:opacity-50"
              >
                {restoring ? '⏳ Restauration...' : '↩️ Restaurer la version de gauche'}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              ✕ Fermer
            </button>
          </div>
        </div>

        {/* Selectors */}
        <div className="px-5 py-3 border-b border-slate-200 bg-white grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          <div>
            <label className="block font-semibold text-slate-600 mb-1">Version de référence (gauche)</label>
            <select
              value={leftVersionId}
              onChange={(e) => setLeftVersionId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 bg-white text-slate-900"
            >
              {versions.map((v) => (
                <option key={v.id} value={v.id}>
                  v{v.versionNumber} — {v.label} ({v.wordCount} mots)
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block font-semibold text-slate-600 mb-1">Comparer avec (droite)</label>
            <select
              value={rightVersionId}
              onChange={(e) => setRightVersionId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 bg-white text-slate-900"
            >
              <option value="current">✏️ Version actuelle dans l’éditeur</option>
              {versions.map((v) => (
                <option key={v.id} value={v.id}>
                  v{v.versionNumber} — {v.label} ({v.wordCount} mots)
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-end justify-between gap-2 pb-1">
            <span className="text-emerald-700 font-semibold">➕ {stats.added} ligne(s) ajoutée(s)</span>
            <span className="text-rose-700 font-semibold">➖ {stats.removed} ligne(s) supprimée(s)</span>
          </div>
        </div>

        {/* Body: Chapters sidebar + Diff viewer */}
        <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-12 overflow-hidden">
          <div className="md:col-span-3 border-r border-slate-200 bg-slate-50/70 p-3 overflow-y-auto space-y-1">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 px-1 mb-2">
              Chapitres ({chapterList.length})
            </p>
            {chapterList.map((ch) => {
              const key = ch.code || ch.title;
              const isSelected = key === activeKey;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setSelectedCode(key)}
                  className={`w-full text-left rounded-lg px-2.5 py-2 text-xs transition flex items-center justify-between gap-2 ${
                    isSelected ? 'bg-slate-900 text-white' : 'hover:bg-slate-200/70 text-slate-800'
                  }`}
                >
                  <span className="truncate font-medium">
                    {ch.code ? `${ch.code}. ` : ''}{ch.title}
                  </span>
                  {ch.changed && (
                    <span className={`text-[10px] shrink-0 ${isSelected ? 'text-amber-300' : 'text-amber-600'}`}>
                      ●
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="md:col-span-9 p-4 overflow-y-auto bg-white">
            {diffLines.length === 0 ? (
              <p className="text-xs text-slate-500 italic">Aucun contenu dans ce chapitre.</p>
            ) : (
              <div className="rounded-xl border border-slate-200 overflow-hidden font-mono text-xs leading-relaxed">
                {diffLines.map((line, idx) => (
                  <div
                    key={idx}
                    className={`px-3 py-1 whitespace-pre-wrap break-words border-b border-slate-100 last:border-b-0 ${
                      line.type === 'added'
                        ? 'bg-emerald-50 text-emerald-950'
                        : line.type === 'removed'
                          ? 'bg-rose-50 text-rose-950 line-through'
                          : 'bg-white text-slate-700'
                    }`}
                  >
                    <span className="inline-block w-5 select-none font-bold opacity-60">
                      {line.type === 'added' ? '+' : line.type === 'removed' ? '-' : ' '}
                    </span>
                    {line.text || ' '}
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
