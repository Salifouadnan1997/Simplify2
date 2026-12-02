/**
 * Simplify Studio Documentaire — Interactive Visual Charts Panel
 *
 * Renders clean data visualizations from deterministic calculations:
 * 1. Multi-year Revenue, Net Result & Cumulative Cashflow chart (Central scenario)
 * 2. 3-Scenario Comparison bars (Prudent / Central / Optimiste)
 * 3. Visual Project Gantt Timeline (Milestones by month)
 */

import React, { useState } from 'react';

interface StudioChartsPanelProps {
  calculations: any;
  compact?: boolean;
}

function formatCompactMoney(val: number): string {
  const abs = Math.abs(val);
  if (abs >= 1_000_000_000) return `${(val / 1_000_000_000).toFixed(1)} Md`;
  if (abs >= 1_000_000) return `${(val / 1_000_000).toFixed(1)} M`;
  if (abs >= 1_000) return `${Math.round(val / 1_000)} k`;
  return String(Math.round(val));
}

export const StudioChartsPanel: React.FC<StudioChartsPanelProps> = ({
  calculations,
  compact = false,
}) => {
  const [selectedScenarioIdx, setSelectedScenarioIdx] = useState(1);

  if (!calculations) return null;
  const fm = calculations.financialModel;
  const pm = calculations.projectManagement;

  if (!fm && !pm) return null;

  const scenarios: any[] = fm?.scenarios || [];
  const activeScenario = scenarios[selectedScenarioIdx] || scenarios[0] || null;
  const rows: any[] = activeScenario?.yearlyRows || [];

  return (
    <div className={`space-y-4 ${compact ? 'text-xs' : 'text-sm'}`}>
      {/* 1. Multi-year Financial Trajectory */}
      {activeScenario && rows.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="font-bold text-slate-900 text-xs sm:text-sm">
                📈 Trajectoire financière ({calculations.currency})
              </h4>
              <p className="text-[11px] text-slate-500">
                Chiffre d’affaires, résultat net et trésorerie cumulée
              </p>
            </div>
            {scenarios.length > 1 && (
              <div className="flex items-center gap-1">
                {scenarios.map((s, idx) => (
                  <button
                    key={s.name}
                    type="button"
                    onClick={() => setSelectedScenarioIdx(idx)}
                    className={`px-2 py-1 rounded-md text-[11px] font-semibold transition ${
                      idx === selectedScenarioIdx
                        ? 'bg-teal-700 text-white'
                        : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {s.name}
                  </button>
                ))}
              </div>
            )}
          </div>

          {(() => {
            const W = 520;
            const H = compact ? 185 : 220;
            const padL = 44;
            const padR = 16;
            const padT = 18;
            const padB = 30;
            const plotW = W - padL - padR;
            const plotH = H - padT - padB;
            const maxVal = Math.max(
              1,
              ...rows.map((r) => Math.max(r.revenue, Math.abs(r.netResult), Math.abs(r.cumulativeCashFlow)))
            );
            const groupW = plotW / rows.length;
            const barW = Math.min(28, groupW * 0.28);

            const cashPoints = rows.map((r, i) => {
              const x = padL + i * groupW + groupW / 2;
              const cfRatio = Math.max(0, Math.min(1, r.cumulativeCashFlow / maxVal));
              const y = padT + plotH - cfRatio * plotH;
              return { x, y, val: r.cumulativeCashFlow };
            });
            const polylineStr = cashPoints.map((p) => `${p.x},${p.y}`).join(' ');

            return (
              <div className="w-full overflow-x-auto">
                <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto min-w-[260px]">
                  {[0, 0.25, 0.5, 0.75, 1].map((t, idx) => {
                    const gy = padT + plotH * (1 - t);
                    return (
                      <g key={idx}>
                        <line x1={padL} y1={gy} x2={W - padR} y2={gy} stroke="#E2E8F0" strokeWidth="1" />
                        <text x={padL - 6} y={gy + 3} textAnchor="end" fontSize="9" fill="#64748B">
                          {formatCompactMoney(maxVal * t)}
                        </text>
                      </g>
                    );
                  })}

                  {rows.map((r, i) => {
                    const cx = padL + i * groupW + groupW / 2;
                    const revH = Math.max(2, (Math.max(0, r.revenue) / maxVal) * plotH);
                    const netH = Math.max(2, (Math.max(0, r.netResult) / maxVal) * plotH);
                    return (
                      <g key={r.year}>
                        <rect
                          x={cx - barW - 2}
                          y={padT + plotH - revH}
                          width={barW}
                          height={revH}
                          rx="3"
                          fill="#0F766E"
                        >
                          <title>{`An ${r.year} — CA : ${Math.round(r.revenue).toLocaleString('fr-FR')}`}</title>
                        </rect>
                        <rect
                          x={cx + 2}
                          y={padT + plotH - netH}
                          width={barW}
                          height={netH}
                          rx="3"
                          fill="#0284C7"
                        >
                          <title>{`An ${r.year} — Résultat net : ${Math.round(r.netResult).toLocaleString('fr-FR')}`}</title>
                        </rect>
                        <text
                          x={cx}
                          y={H - 10}
                          textAnchor="middle"
                          fontSize="10"
                          fontWeight="600"
                          fill="#334155"
                        >
                          An {r.year}
                        </text>
                      </g>
                    );
                  })}

                  <polyline
                    fill="none"
                    stroke="#D97706"
                    strokeWidth="2.5"
                    strokeLinejoin="round"
                    points={polylineStr}
                  />
                  {cashPoints.map((pt, i) => (
                    <circle key={i} cx={pt.x} cy={pt.y} r="4" fill="#D97706" stroke="#FFFFFF" strokeWidth="1.5">
                      <title>{`Trésorerie cumulée : ${Math.round(pt.val).toLocaleString('fr-FR')}`}</title>
                    </circle>
                  ))}
                </svg>
              </div>
            );
          })()}

          <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block w-2.5 h-2.5 rounded-xs bg-teal-700" /> Chiffre d’affaires
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block w-2.5 h-2.5 rounded-xs bg-sky-600" /> Résultat net
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block w-2.5 h-2.5 rounded-full bg-amber-600" /> Trésorerie cumulée
            </span>
          </div>
        </div>
      )}

      {/* 2. 3-Scenario Comparison */}
      {scenarios.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2.5">
          <h4 className="font-bold text-slate-900 text-xs sm:text-sm">
            ⚖️ Comparaison des 3 scénarios
          </h4>
          {(() => {
            const maxRev = Math.max(1, ...scenarios.map((s) => s.totalRevenue));
            const colors = ['bg-slate-500', 'bg-teal-700', 'bg-sky-600'];
            return (
              <div className="space-y-2.5">
                {scenarios.map((s, idx) => {
                  const pct = Math.max(8, Math.round((Math.max(0, s.totalRevenue) / maxRev) * 100));
                  return (
                    <div key={s.name} className="space-y-1 tabular-nums">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-semibold text-slate-800">{s.name}</span>
                        <span className="text-slate-600">
                          CA {formatCompactMoney(s.totalRevenue)} · ROI {s.roiPercent}%
                        </span>
                      </div>
                      <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${colors[idx % colors.length]} transition-all`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            );
          })()}
        </div>
      )}

      {/* 3. Visual Gantt Timeline */}
      {pm && Array.isArray(pm.milestones) && pm.milestones.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2.5">
          <div className="flex items-center justify-between">
            <h4 className="font-bold text-slate-900 text-xs sm:text-sm">
              🗓️ Diagramme de Gantt des jalons
            </h4>
            <span className="text-[11px] text-slate-500 tabular-nums">
              {pm.milestones.length} phases
            </span>
          </div>
          {(() => {
            const maxMonth = Math.max(12, ...pm.milestones.map((m: any) => Number(m.endMonth || 1)));
            return (
              <div className="space-y-2">
                {pm.milestones.map((m: any, idx: number) => {
                  const leftPct = ((Math.max(1, m.startMonth) - 1) / maxMonth) * 100;
                  const widthPct = Math.max(8, ((Math.max(1, m.endMonth - m.startMonth + 1)) / maxMonth) * 100);
                  return (
                    <div key={`${m.phase}-${idx}`} className="space-y-0.5">
                      <div className="flex items-center justify-between text-[11px] gap-2">
                        <span className="font-medium text-slate-800 truncate">{m.phase}</span>
                        <span className="text-slate-500 tabular-nums shrink-0">
                          M{m.startMonth}–M{m.endMonth}
                        </span>
                      </div>
                      <div className="relative h-3 w-full rounded-md bg-slate-100 overflow-hidden">
                        <div
                          className={`absolute top-0 bottom-0 rounded-md ${
                            idx % 2 === 0 ? 'bg-teal-700' : 'bg-sky-600'
                          }`}
                          style={{ left: `${leftPct}%`, width: `${Math.min(100 - leftPct, widthPct)}%` }}
                          title={`${m.phase} : ${m.deliverable} (${m.owner})`}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            );
          })()}
        </div>
      )}
    </div>
  );
};
