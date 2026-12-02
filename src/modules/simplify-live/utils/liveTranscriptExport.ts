/**
 * Simplify Live — Multilingual Timestamped Transcript Exporter (.md, .pdf, .txt)
 *
 * Builds structured, chronological meeting minutes with speaker attribution and
 * all active language translations (including full UTF-8 & Arabic RTL support in PDF).
 */

import i18n, {
  formatDateTime,
  formatNumber,
  formatTime,
  getLanguageDisplayName,
} from '../../../i18n';
import { safeDownloadBlob, safeSavePdf } from '../../../utils/pdfSanitizer';
import type {
  LiveSubtitleEntry,
  MeetingModerationMode,
  MeetingParticipant,
} from '../types/liveTypes';

export interface MeetingTranscriptExportMeta {
  sessionId?: string | null;
  userLang: string;
  interlocutorLang: string;
  moderationMode?: MeetingModerationMode;
  participants?: MeetingParticipant[];
  title?: string;
}

function getCompletedEntries(subtitles: LiveSubtitleEntry[]): LiveSubtitleEntry[] {
  return (subtitles || [])
    .filter((t) => !t.isPartial && Boolean(t.sourceText?.trim()))
    .slice()
    .sort((a, b) => {
      const sa = typeof a.sequenceNumber === 'number' ? a.sequenceNumber : 0;
      const sb = typeof b.sequenceNumber === 'number' ? b.sequenceNumber : 0;
      if (sa > 0 && sb > 0 && sa !== sb) return sa - sb;
      return a.createdAt - b.createdAt;
    });
}

function getEntryTranslations(entry: LiveSubtitleEntry): Array<[string, string]> {
  const byLang = entry.translationsByLang || {};
  const srcLower = (entry.sourceLang || '').toLowerCase();
  const pairs = Object.entries(byLang).filter(
    ([lang, txt]) => lang.toLowerCase() !== srcLower && Boolean(txt && txt.trim())
  );
  if (pairs.length > 0) {
    return pairs.map(([lang, txt]) => [lang.toUpperCase(), txt.trim()]);
  }
  if (entry.translatedText && entry.translatedText.trim() && entry.targetLang) {
    return [[entry.targetLang.toUpperCase(), entry.translatedText.trim()]];
  }
  return [];
}

function getSpeakerLabel(entry: LiveSubtitleEntry): string {
  if (entry.speakerName && entry.speakerName.trim()) {
    return entry.speakerName.trim();
  }
  return entry.speakerRole === 'user'
    ? i18n.t('simplifyLive.speaker.host')
    : i18n.t('simplifyLive.speaker.participant');
}

export interface SpeakerInterventionStat {
  speakerName: string;
  speakerStatus: string;
  speakerBio: string;
  speakerPhoto: string;
  spokenLang: string;
  interventionsCount: number;
  wordCount: number;
}

export interface MeetingReportSummary {
  title: string;
  generatedAt: string;
  sessionId: string | null;
  durationLabel: string;
  totalInterventions: number;
  totalWords: number;
  languagesUsed: string[];
  executiveSummary: string;
  keyPoints: string[];
  speakerStats: SpeakerInterventionStat[];
  entries: LiveSubtitleEntry[];
}

export function generateMeetingSummary(
  subtitles: LiveSubtitleEntry[],
  meta: MeetingTranscriptExportMeta
): MeetingReportSummary {
  const uiLang = i18n.language;
  const entries = getCompletedEntries(subtitles);
  const generatedAt = formatDateTime(new Date(), uiLang);
  const title = meta.title || i18n.t('simplifyLive.report.reportTitle');

  const firstTs = entries.length > 0 ? entries[0].createdAt : Date.now();
  const lastTs = entries.length > 0 ? entries[entries.length - 1].createdAt : Date.now();
  const diffSec = Math.max(0, Math.round((lastTs - firstTs) / 1000));
  const mins = Math.floor(diffSec / 60);
  const hours = Math.floor(mins / 60);
  const remMins = mins % 60;
  const durationLabel =
    entries.length <= 1 || diffSec < 60
      ? i18n.t('simplifyLive.report.durationLessThanMin')
      : hours > 0
        ? i18n.t('simplifyLive.report.durationHoursMinutes', { hours, minutes: remMins })
        : i18n.t('simplifyLive.report.durationMinutes', { minutes: mins });

  const langSet = new Set<string>();
  const addLangDisplay = (code?: string) => {
    if (!code) return;
    const display = getLanguageDisplayName(code, uiLang);
    if (display) langSet.add(display);
  };
  addLangDisplay(meta.userLang);
  addLangDisplay(meta.interlocutorLang);

  const statsMap = new Map<string, SpeakerInterventionStat>();
  for (const p of meta.participants || []) {
    addLangDisplay(p.spokenLang);
    addLangDisplay(p.targetLang);
    const key = p.id || p.name;
    statsMap.set(key, {
      speakerName: p.name,
      speakerStatus:
        p.statusTitle ||
        (p.role === 'moderator'
          ? i18n.t('simplifyLive.speaker.moderator')
          : i18n.t('simplifyLive.speaker.participant')),
      speakerBio: p.shortBio || '',
      speakerPhoto: p.photoDataUrl || '',
      spokenLang: getLanguageDisplayName(p.spokenLang || 'fr', uiLang),
      interventionsCount: 0,
      wordCount: 0,
    });
  }

  let totalWords = 0;
  const keyPoints: string[] = [];

  for (const entry of entries) {
    addLangDisplay(entry.sourceLang);
    addLangDisplay(entry.targetLang);

    const words = entry.sourceText.trim().split(/\s+/).filter(Boolean).length;
    totalWords += words;

    const key = entry.speakerId || getSpeakerLabel(entry);
    const existing = statsMap.get(key);
    if (existing) {
      existing.interventionsCount += 1;
      existing.wordCount += words;
      if (!existing.speakerStatus && entry.speakerStatus) existing.speakerStatus = entry.speakerStatus;
      if (!existing.speakerBio && entry.speakerBio) existing.speakerBio = entry.speakerBio;
      if (!existing.speakerPhoto && entry.speakerPhoto) existing.speakerPhoto = entry.speakerPhoto;
    } else {
      statsMap.set(key, {
        speakerName: getSpeakerLabel(entry),
        speakerStatus:
          entry.speakerStatus ||
          (entry.speakerRole === 'user'
            ? i18n.t('simplifyLive.speaker.host')
            : i18n.t('simplifyLive.speaker.participant')),
        speakerBio: entry.speakerBio || '',
        speakerPhoto: entry.speakerPhoto || '',
        spokenLang: getLanguageDisplayName(entry.sourceLang || 'fr', uiLang),
        interventionsCount: 1,
        wordCount: words,
      });
    }

    const cleanSentence = (entry.translatedText || entry.sourceText || '').trim();
    if (cleanSentence.length >= 18 && keyPoints.length < 6) {
      const timeTag = formatTime(entry.createdAt, uiLang, {
        hour: '2-digit',
        minute: '2-digit',
      });
      keyPoints.push(
        `[${timeTag}] ${getSpeakerLabel(entry)}: ${
          cleanSentence.length > 160 ? `${cleanSentence.slice(0, 157)}...` : cleanSentence
        }`
      );
    }
  }

  if (keyPoints.length === 0 && entries.length > 0) {
    for (const entry of entries.slice(0, 5)) {
      keyPoints.push(`${getSpeakerLabel(entry)}: ${entry.sourceText.trim()}`);
    }
  }

  const speakerStats = Array.from(statsMap.values()).filter(
    (s) => s.interventionsCount > 0 || (meta.participants || []).length > 0
  );
  const languagesUsed = Array.from(langSet);

  const executiveSummary =
    entries.length === 0
      ? i18n.t('simplifyLive.report.noActivityYet')
      : i18n.t('simplifyLive.report.summaryIntro', {
          languages: languagesUsed.join(' ↔ '),
          speakers: formatNumber(Math.max(1, speakerStats.length), uiLang),
          turns: formatNumber(entries.length, uiLang),
          words: formatNumber(totalWords, uiLang),
          duration: durationLabel,
        });

  return {
    title,
    generatedAt,
    sessionId: meta.sessionId || null,
    durationLabel,
    totalInterventions: entries.length,
    totalWords,
    languagesUsed,
    executiveSummary,
    keyPoints,
    speakerStats,
    entries,
  };
}

export function formatTranscriptMarkdown(
  subtitles: LiveSubtitleEntry[],
  meta: MeetingTranscriptExportMeta
): string {
  const uiLang = i18n.language;
  const summary = generateMeetingSummary(subtitles, meta);
  const modeLabel =
    meta.moderationMode === 'moderated'
      ? i18n.t('simplifyLive.infoStrip.moderatedMode')
      : i18n.t('simplifyLive.infoStrip.freeMode');

  const lines: string[] = [
    `# ${summary.title}`,
    '',
    `- **${i18n.t('simplifyLive.report.txtExportedAt')}** ${summary.generatedAt}`,
    summary.sessionId ? `- **${i18n.t('simplifyLive.report.mdSession')}**: \`${summary.sessionId}\`` : '',
    `- **${i18n.t('simplifyLive.report.mdLanguages')}**: ${summary.languagesUsed.join(' ↔ ')}`,
    `- **${i18n.t('simplifyLive.report.mdDuration')}**: ${summary.durationLabel}`,
    `- **${i18n.t('simplifyLive.report.mdMode')}**: ${modeLabel}`,
    `- **${i18n.t('simplifyLive.report.mdInterventions')}**: ${formatNumber(summary.totalInterventions, uiLang)} (${formatNumber(summary.totalWords, uiLang)} ${i18n.t('simplifyLive.report.mdWordsUnit')})`,
    '',
    `## ${i18n.t('simplifyLive.report.mdExecutiveSummary')}`,
    '',
    summary.executiveSummary,
  ].filter(Boolean);

  if (summary.keyPoints.length > 0) {
    lines.push('', `## ${i18n.t('simplifyLive.report.mdKeyPoints')}`, '');
    for (const pt of summary.keyPoints) {
      lines.push(`- ${pt}`);
    }
  }

  if (summary.speakerStats.length > 0) {
    lines.push('', `## ${i18n.t('simplifyLive.report.mdParticipants')}`, '');
    for (const s of summary.speakerStats) {
      const bioPart = s.speakerBio ? ` — _${s.speakerBio}_` : '';
      lines.push(
        `- **${s.speakerName}** (${s.speakerStatus} · ${s.spokenLang}): ${i18n.t(
          'simplifyLive.report.speakerTurnsStats',
          {
            turns: formatNumber(s.interventionsCount, uiLang),
            words: formatNumber(s.wordCount, uiLang),
          }
        )}${bioPart}`
      );
    }
  }

  lines.push('', `## ${i18n.t('simplifyLive.report.mdFullTranscript')}`, '');

  if (summary.entries.length === 0) {
    lines.push(`_${i18n.t('simplifyLive.report.mdNoFinalized')}_`, '');
    return lines.join('\n');
  }

  for (let idx = 0; idx < summary.entries.length; idx += 1) {
    const entry = summary.entries[idx];
    const who = getSpeakerLabel(entry);
    const statusBadge = entry.speakerStatus ? ` — ${entry.speakerStatus}` : '';
    const timeStr = formatTime(entry.createdAt, uiLang, {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    const srcLangName = getLanguageDisplayName(entry.sourceLang || 'fr', uiLang);
    lines.push(`### ${idx + 1}. [${timeStr}] ${who}${statusBadge} (${srcLangName})`);
    lines.push('', `> ${entry.sourceText.trim()}`, '');

    const translations = getEntryTranslations(entry);
    for (const [lang, text] of translations) {
      lines.push(`- **${getLanguageDisplayName(lang, uiLang)}**: ${text}`);
    }
    lines.push('');
  }

  return lines.join('\n');
}

export function exportTranscriptMarkdown(
  subtitles: LiveSubtitleEntry[],
  meta: MeetingTranscriptExportMeta
): void {
  const markdown = formatTranscriptMarkdown(subtitles, meta);
  const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' });
  const dateStamp = new Date().toISOString().slice(0, 10);
  safeDownloadBlob(blob, `simplify-live-rapport-reunion-${dateStamp}.md`);
}

function buildOffscreenTranscriptDom(
  entries: LiveSubtitleEntry[],
  meta: MeetingTranscriptExportMeta
): HTMLDivElement {
  const uiLang = i18n.language;
  const isRtlUi = (uiLang || '').split(/[-_]/)[0].toLowerCase() === 'ar';
  const summary = generateMeetingSummary(entries, meta);

  const container = document.createElement('div');
  container.dir = isRtlUi ? 'rtl' : 'ltr';
  container.style.position = 'fixed';
  container.style.left = '-100000px';
  container.style.top = '0';
  container.style.width = '794px';
  container.style.backgroundColor = '#ffffff';
  container.style.color = '#0f172a';
  container.style.padding = '36px 40px';
  container.style.fontFamily =
    'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  container.style.boxSizing = 'border-box';

  const header = document.createElement('div');
  header.style.borderBottom = '2px solid #4f46e5';
  header.style.paddingBottom = '14px';
  header.style.marginBottom = '18px';

  const h1 = document.createElement('h1');
  h1.textContent = summary.title;
  h1.style.fontSize = '20px';
  h1.style.fontWeight = '800';
  h1.style.margin = '0 0 8px 0';
  h1.style.color = '#1e1b4b';
  header.appendChild(h1);

  const metaLine = document.createElement('div');
  metaLine.style.fontSize = '12px';
  metaLine.style.color = '#475569';
  metaLine.style.lineHeight = '1.6';
  const modeText =
    meta.moderationMode === 'moderated'
      ? i18n.t('simplifyLive.infoStrip.moderatedMode')
      : i18n.t('simplifyLive.infoStrip.freeMode');
  metaLine.textContent = [
    i18n.t('simplifyLive.report.pdfDate', { date: summary.generatedAt }),
    summary.sessionId ? i18n.t('simplifyLive.report.pdfSession', { id: summary.sessionId }) : null,
    `${i18n.t('simplifyLive.report.txtLanguages')} ${summary.languagesUsed.join(' ↔ ')}`,
    i18n.t('simplifyLive.report.pdfDuration', { duration: summary.durationLabel }),
    i18n.t('simplifyLive.report.pdfMode', { mode: modeText }),
    i18n.t('simplifyLive.report.pdfTurnsWords', {
      turns: formatNumber(summary.totalInterventions, uiLang),
      words: formatNumber(summary.totalWords, uiLang),
    }),
  ]
    .filter(Boolean)
    .join('  •  ');
  header.appendChild(metaLine);
  container.appendChild(header);

  // Executive Summary Box
  const summaryBox = document.createElement('div');
  summaryBox.style.backgroundColor = '#eef2ff';
  summaryBox.style.border = '1px solid #c7d2fe';
  summaryBox.style.borderRadius = '10px';
  summaryBox.style.padding = '12px 16px';
  summaryBox.style.marginBottom = '18px';

  const summaryTitle = document.createElement('div');
  summaryTitle.textContent = i18n.t('simplifyLive.report.pdfHeaderSubtitle');
  summaryTitle.style.fontSize = '12px';
  summaryTitle.style.fontWeight = '800';
  summaryTitle.style.textTransform = 'uppercase';
  summaryTitle.style.color = '#3730a3';
  summaryTitle.style.marginBottom = '6px';
  summaryBox.appendChild(summaryTitle);

  const summaryText = document.createElement('div');
  summaryText.textContent = summary.executiveSummary;
  summaryText.style.fontSize = '12.5px';
  summaryText.style.color = '#1e1b4b';
  summaryText.style.lineHeight = '1.55';
  summaryBox.appendChild(summaryText);

  if (summary.keyPoints.length > 0) {
    const kpList = document.createElement('ul');
    kpList.style.margin = isRtlUi ? '8px 18px 0 0' : '8px 0 0 18px';
    kpList.style.padding = '0';
    kpList.style.fontSize = '12px';
    kpList.style.color = '#312e81';
    kpList.style.lineHeight = '1.5';
    for (const kp of summary.keyPoints) {
      const li = document.createElement('li');
      li.style.marginBottom = '3px';
      li.textContent = kp;
      kpList.appendChild(li);
    }
    summaryBox.appendChild(kpList);
  }
  container.appendChild(summaryBox);

  // Participants & Bios Directory
  if (summary.speakerStats.length > 0) {
    const partBox = document.createElement('div');
    partBox.style.backgroundColor = '#f8fafc';
    partBox.style.border = '1px solid #e2e8f0';
    partBox.style.borderRadius = '10px';
    partBox.style.padding = '12px 14px';
    partBox.style.marginBottom = '18px';

    const partTitle = document.createElement('div');
    partTitle.textContent = i18n.t('simplifyLive.report.pdfParticipantsHeader', {
      count: formatNumber(summary.speakerStats.length, uiLang),
    });
    partTitle.style.fontSize = '11px';
    partTitle.style.fontWeight = '800';
    partTitle.style.textTransform = 'uppercase';
    partTitle.style.color = '#475569';
    partTitle.style.marginBottom = '8px';
    partBox.appendChild(partTitle);

    for (const sp of summary.speakerStats) {
      const row = document.createElement('div');
      row.style.display = 'flex';
      row.style.alignItems = 'flex-start';
      row.style.gap = '10px';
      row.style.padding = '6px 0';
      row.style.borderTop = '1px solid #e2e8f0';

      if (sp.speakerPhoto) {
        const img = document.createElement('img');
        img.src = sp.speakerPhoto;
        img.style.width = '36px';
        img.style.height = '36px';
        img.style.borderRadius = '9999px';
        img.style.objectFit = 'cover';
        img.style.flexShrink = '0';
        row.appendChild(img);
      }

      const info = document.createElement('div');
      info.style.flex = '1';
      info.style.fontSize = '12px';

      const nameLine = document.createElement('div');
      nameLine.style.fontWeight = '700';
      nameLine.style.color = '#0f172a';
      nameLine.textContent = `${sp.speakerName} — ${sp.speakerStatus} (${sp.spokenLang}) • ${i18n.t(
        'simplifyLive.report.turnsCountShort',
        { turns: formatNumber(sp.interventionsCount, uiLang) }
      )}`;
      info.appendChild(nameLine);

      if (sp.speakerBio) {
        const bioLine = document.createElement('div');
        bioLine.style.fontSize = '11px';
        bioLine.style.color = '#475569';
        bioLine.style.marginTop = '2px';
        bioLine.textContent = sp.speakerBio;
        info.appendChild(bioLine);
      }

      row.appendChild(info);
      partBox.appendChild(row);
    }
    container.appendChild(partBox);
  }

  for (let idx = 0; idx < entries.length; idx += 1) {
    const entry = entries[idx];
    const card = document.createElement('div');
    card.style.border = '1px solid #e2e8f0';
    card.style.borderRadius = '10px';
    card.style.padding = '12px 14px';
    card.style.marginBottom = '10px';
    card.style.backgroundColor = idx % 2 === 0 ? '#ffffff' : '#f8fafc';

    const topRow = document.createElement('div');
    topRow.style.display = 'flex';
    topRow.style.justifyContent = 'space-between';
    topRow.style.fontSize = '11px';
    topRow.style.fontWeight = '700';
    topRow.style.color = '#4f46e5';
    topRow.style.marginBottom = '6px';

    const whoSpan = document.createElement('span');
    const statusSuffix = entry.speakerStatus ? ` · ${entry.speakerStatus}` : '';
    whoSpan.textContent = `${getSpeakerLabel(entry)}${statusSuffix} (${getLanguageDisplayName(
      entry.sourceLang || 'fr',
      uiLang
    )})`;
    const timeSpan = document.createElement('span');
    timeSpan.style.color = '#64748b';
    timeSpan.textContent = formatTime(entry.createdAt, uiLang, {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    topRow.appendChild(whoSpan);
    topRow.appendChild(timeSpan);
    card.appendChild(topRow);

    const srcP = document.createElement('p');
    srcP.textContent = entry.sourceText.trim();
    srcP.dir = entry.sourceLang.toLowerCase() === 'ar' ? 'rtl' : 'ltr';
    srcP.style.margin = '0 0 8px 0';
    srcP.style.fontSize = '13px';
    srcP.style.lineHeight = '1.5';
    srcP.style.color = '#334155';
    card.appendChild(srcP);

    const translations = getEntryTranslations(entry);
    if (translations.length > 0) {
      const trWrap = document.createElement('div');
      trWrap.style.borderTop = '1px solid #e2e8f0';
      trWrap.style.paddingTop = '6px';

      for (const [lang, text] of translations) {
        const trRow = document.createElement('div');
        trRow.style.marginTop = '4px';
        trRow.style.fontSize = '13px';
        trRow.style.lineHeight = '1.5';

        const badge = document.createElement('strong');
        badge.textContent = `[${getLanguageDisplayName(lang, uiLang)}] `;
        badge.style.color = '#1e1b4b';
        badge.style.fontSize = '11px';

        const txtSpan = document.createElement('span');
        txtSpan.textContent = text;
        txtSpan.dir = lang.toLowerCase() === 'ar' ? 'rtl' : 'ltr';
        txtSpan.style.fontWeight = '600';
        txtSpan.style.color = '#0f172a';

        trRow.appendChild(badge);
        trRow.appendChild(txtSpan);
        trWrap.appendChild(trRow);
      }
      card.appendChild(trWrap);
    }

    container.appendChild(card);
  }

  return container;
}

export async function exportTranscriptPdf(
  subtitles: LiveSubtitleEntry[],
  meta: MeetingTranscriptExportMeta
): Promise<void> {
  const entries = getCompletedEntries(subtitles);

  const [{ jsPDF }, { default: html2canvas }] = await Promise.all([
    import('jspdf'),
    import('html2canvas'),
  ]);

  const offscreen = buildOffscreenTranscriptDom(entries, meta);
  document.body.appendChild(offscreen);

  try {
    const canvas = await html2canvas(offscreen, {
      scale: 2,
      backgroundColor: '#ffffff',
      useCORS: true,
      logging: false,
    });

    const pdf = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4',
      compress: true,
    });

    const pageWidthMm = pdf.internal.pageSize.getWidth();
    const pageHeightMm = pdf.internal.pageSize.getHeight();
    const imgWidthMm = pageWidthMm;
    const imgHeightMm = (canvas.height * imgWidthMm) / canvas.width;
    const imgData = canvas.toDataURL('image/png');

    let heightLeft = imgHeightMm;
    let positionY = 0;

    pdf.addImage(imgData, 'PNG', 0, positionY, imgWidthMm, imgHeightMm, undefined, 'FAST');
    heightLeft -= pageHeightMm;

    while (heightLeft > 2) {
      positionY -= pageHeightMm;
      pdf.addPage();
      pdf.addImage(imgData, 'PNG', 0, positionY, imgWidthMm, imgHeightMm, undefined, 'FAST');
      heightLeft -= pageHeightMm;
    }

    const dateStamp = new Date().toISOString().slice(0, 10);
    await safeSavePdf(pdf, `simplify-live-rapport-interventions-${dateStamp}.pdf`);
  } finally {
    if (offscreen.parentNode) {
      offscreen.parentNode.removeChild(offscreen);
    }
  }
}
