import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { EvaluationStatistics } from '../types/evaluationTypes';
import { evaluationApi } from '../services/evaluationApi';

interface EvaluationStatsPanelProps {
  evaluationId: string;
  evaluationTitle: string;
  maxScore: number;
  onBack: () => void;
}

export const EvaluationStatsPanel: React.FC<EvaluationStatsPanelProps> = ({
  evaluationId,
  evaluationTitle,
  maxScore,
  onBack,
}) => {
  const { t } = useTranslation();
  const [stats, setStats] = useState<EvaluationStatistics | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await evaluationApi.getStatistics(evaluationId);
        if (active) setStats(res.stats);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [evaluationId]);

  if (loading || !stats) {
    return (
      <div className="p-8 text-center text-sm text-slate-500">
        {t('simplifyEvaluation.stats.loading')}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-2xl bg-white border border-slate-200">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-bold cursor-pointer"
          >
            {t('simplifyEvaluation.stats.back')}
          </button>
          <div>
            <h3 className="text-base font-extrabold text-slate-900">
              {t('simplifyEvaluation.stats.titlePrefix', { title: evaluationTitle })}
            </h3>
            <p className="text-xs text-slate-500">
              {t('simplifyEvaluation.stats.subtitle')}
            </p>
          </div>
        </div>
      </div>

      {stats.totalSubmitted === 0 ? (
        <div className="p-8 rounded-2xl border border-dashed border-slate-300 bg-white text-center text-sm text-slate-500">
          {t('simplifyEvaluation.stats.empty')}
        </div>
      ) : (
        <>
          {/* KPI Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            {[
              { label: t('simplifyEvaluation.stats.kpiSubmitted'), val: `${stats.totalSubmitted}`, sub: t('simplifyEvaluation.stats.kpiValidatedSub', { count: stats.validatedCount }) },
              { label: t('simplifyEvaluation.stats.kpiAverage'), val: `${stats.averageScore} / ${maxScore}`, sub: t('simplifyEvaluation.stats.kpiMedianSub', { val: stats.medianScore }) },
              { label: t('simplifyEvaluation.stats.kpiPassRate'), val: `${stats.passRate}%`, sub: t('simplifyEvaluation.stats.kpiPassSub') },
              { label: t('simplifyEvaluation.stats.kpiHighest'), val: `${stats.highestScore} / ${maxScore}`, sub: t('simplifyEvaluation.stats.kpiHighestSub') },
              { label: t('simplifyEvaluation.stats.kpiLowest'), val: `${stats.lowestScore} / ${maxScore}`, sub: t('simplifyEvaluation.stats.kpiLowestSub') },
            ].map((k) => (
              <div
                key={k.label}
                className="p-4 rounded-2xl bg-white border border-slate-200 space-y-1"
              >
                <div className="text-xs font-semibold text-slate-500">{k.label}</div>
                <div className="text-xl font-extrabold text-slate-900 tabular-nums">{k.val}</div>
                <div className="text-[11px] text-slate-500">{k.sub}</div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Score Distribution */}
            <div className="p-5 rounded-2xl bg-white border border-slate-200 space-y-3">
              <h4 className="text-sm font-extrabold text-slate-900">
                {t('simplifyEvaluation.stats.scoreDistribution', { max: maxScore })}
              </h4>
              <div className="space-y-2.5">
                {stats.scoreDistribution.map((b) => (
                  <div key={b.bucketLabel} className="space-y-1">
                    <div className="flex justify-between text-xs font-semibold text-slate-700 tabular-nums">
                      <span>[{b.bucketLabel}]</span>
                      <span>
                        {t('simplifyEvaluation.stats.copiesCount', { count: b.count, pct: b.percentage })}
                      </span>
                    </div>
                    <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className="h-full bg-blue-600 rounded-full"
                        style={{ width: `${Math.max(3, b.percentage)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Mentions Breakdown */}
            <div className="p-5 rounded-2xl bg-white border border-slate-200 space-y-3">
              <h4 className="text-sm font-extrabold text-slate-900">{t('simplifyEvaluation.stats.mentionsTitle')}</h4>
              <div className="space-y-2.5">
                {stats.mentionBreakdown.map((m) => (
                  <div key={m.mention} className="space-y-1">
                    <div className="flex justify-between text-xs font-semibold text-slate-700 tabular-nums">
                      <span>{m.mention}</span>
                      <span>
                        {m.count} ({m.percentage}%)
                      </span>
                    </div>
                    <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className="h-full bg-emerald-600 rounded-full"
                        style={{ width: `${Math.max(3, m.percentage)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Hardest Questions */}
            <div className="p-5 rounded-2xl bg-white border border-slate-200 space-y-3">
              <h4 className="text-sm font-extrabold text-slate-900">
                {t('simplifyEvaluation.stats.hardestTitle')}
              </h4>
              <div className="space-y-2">
                {stats.hardestQuestions.map((hq) => (
                  <div
                    key={hq.questionId}
                    className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-slate-800 truncate">{hq.prompt}</div>
                      <div className="text-slate-500">{hq.chapter}</div>
                    </div>
                    <span className="px-2.5 py-1 rounded-lg bg-rose-100 text-rose-800 font-extrabold tabular-nums shrink-0">
                      {hq.correctRate}%
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Weakest Chapters & Class Groups */}
            <div className="p-5 rounded-2xl bg-white border border-slate-200 space-y-4">
              <div className="space-y-2">
                <h4 className="text-sm font-extrabold text-slate-900">
                  {t('simplifyEvaluation.stats.chaptersTitle')}
                </h4>
                <div className="space-y-1.5">
                  {stats.weakestChapters.map((wc) => (
                    <div
                      key={wc.chapter}
                      className="flex items-center justify-between text-xs p-2.5 rounded-xl bg-slate-50 border border-slate-200"
                    >
                      <span className="font-semibold text-slate-800">
                        {wc.chapter} ({wc.questionCount} {t('simplifyEvaluation.hub.questionsAbbr')})
                      </span>
                      <span className="font-extrabold text-blue-700 tabular-nums">
                        {wc.averageSuccessRate}%
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {stats.performanceByClass.length > 0 && (
                <div className="space-y-2 pt-2 border-t border-slate-100">
                  <h4 className="text-sm font-extrabold text-slate-900">
                    {t('simplifyEvaluation.stats.classPerfTitle')}
                  </h4>
                  <div className="space-y-1.5">
                    {stats.performanceByClass.map((pc) => (
                      <div
                        key={pc.classGroup}
                        className="flex items-center justify-between text-xs p-2.5 rounded-xl bg-slate-50 border border-slate-200 tabular-nums"
                      >
                        <span className="font-semibold text-slate-800">
                          {pc.classGroup} ({pc.candidateCount} {t('simplifyEvaluation.stats.candidatesAbbr')})
                        </span>
                        <span className="font-bold text-slate-900">
                          {t('simplifyEvaluation.stats.avgShort', { avg: pc.averageScore, rate: pc.passRate })}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
};
