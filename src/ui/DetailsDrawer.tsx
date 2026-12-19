import * as React from 'react';
import type { FrontierModelKey, RobustnessFrontier } from '../sim/frontier/types';
import { runGauntlet, type CohortGauntletResult } from '../sim/gauntlet/engine';
import type { CellDrilldownDetail, FourModelSnapshot } from '../sim/visuals/visualAnalytics';
import type { SimParams } from '../store/simStore';
import { AdvisorMathPanel } from './AdvisorMathPanel';
import { CenturyHorizonMatrix } from './CenturyHorizonMatrix';
import { ControlPanel } from './ControlPanel';
import { FOUR_MODEL_META } from './fourModelMeta';
import { RobustnessFrontierPanel } from './RobustnessFrontierPanel';

export type DetailsTab = 'history' | 'matrix' | 'math';

export interface DetailsDrawerProps {
  open: boolean;
  activeTab: DetailsTab;
  onChangeTab: (tab: DetailsTab) => void;
  onClose: () => void;
  params: SimParams;
  onApplySpend: (spend: number) => void;
  snapshot: FourModelSnapshot | null;
  frontierResult: RobustnessFrontier | null;
  selectedCohortId: string | null;
  onSelectCohort: (id: string) => void;
  cellDetail: CellDrilldownDetail | null;
  cellLoading: boolean;
  onInspectCell: (model: FrontierModelKey, spend: number) => void;
  onClearCell: () => void;
}

function fmtUsd(v: number): string {
  if (!Number.isFinite(v)) return '—';
  return '$' + Math.round(v).toLocaleString('en-US');
}

function fmtUsdShort(v: number): string {
  if (!Number.isFinite(v) || v <= 0) return '$0';
  if (v >= 1_000_000) {
    const m = v / 1_000_000;
    return `$${m.toFixed(m >= 10 ? 1 : 2)}M`.replace(/\.00M$/, 'M');
  }
  if (v >= 1_000) return `$${Math.round(v / 1_000)}K`;
  return `$${Math.round(v)}`;
}

function heatCellStyle(rate: number): { bg: string; fg: string } {
  if (rate >= 0.95) return { bg: '#1f6449', fg: '#ffffff' };
  if (rate >= 0.9) return { bg: '#3a8466', fg: '#ffffff' };
  if (rate >= 0.8) return { bg: '#6793b7', fg: '#ffffff' };
  if (rate >= 0.7) return { bg: '#b9c6d4', fg: '#132230' };
  if (rate >= 0.55) return { bg: '#e5ca9b', fg: '#132230' };
  if (rate >= 0.35) return { bg: '#d98a73', fg: '#132230' };
  return { bg: '#b8422a', fg: '#ffffff' };
}

function interpCurveRate(
  curve: ReadonlyArray<{ monthlySpending: number | null; successRate: number }>,
  spend: number,
): number {
  const valid = curve
    .filter((p): p is { monthlySpending: number; successRate: number } => p.monthlySpending !== null)
    .slice()
    .sort((a, b) => a.monthlySpending - b.monthlySpending);
  if (valid.length === 0) return 0;
  if (spend <= valid[0].monthlySpending) return valid[0].successRate;
  if (spend >= valid[valid.length - 1].monthlySpending) return valid[valid.length - 1].successRate;
  for (let i = 0; i < valid.length - 1; i++) {
    const a = valid[i];
    const b = valid[i + 1];
    if (spend >= a.monthlySpending && spend <= b.monthlySpending) {
      const span = b.monthlySpending - a.monthlySpending;
      return span <= 0
        ? a.successRate
        : a.successRate + ((spend - a.monthlySpending) / span) * (b.successRate - a.successRate);
    }
  }
  return 0;
}

const TIER_COLORS: Record<'depleted' | 'tight' | 'comfort' | 'surge', string> = {
  depleted: '#b8422a',
  tight: '#4f7da6',
  comfort: '#24578a',
  surge: '#1f6449',
};

function CohortDetailCard({
  cohort,
  horizonYears,
  initialWealth,
  onClose,
}: {
  cohort: CohortGauntletResult;
  horizonYears: number;
  initialWealth: number;
  onClose: () => void;
}) {
  const W = 680;
  const H = 160;
  const pad = { t: 12, r: 22, b: 22, l: 54 };
  const pw = W - pad.l - pad.r;
  const ph = H - pad.t - pad.b;

  const wp = cohort.wealthPath;
  const maxMonths = Math.max(12, horizonYears * 12);
  let peak = Math.max(initialWealth * 1.4, 200_000);
  for (let i = 0; i < wp.length; i++) {
    if (wp[i] > peak) peak = wp[i];
  }
  const x = (m: number) => pad.l + (Math.min(maxMonths, m) / maxMonths) * pw;
  const y = (w: number) => pad.t + ph - Math.min(1, Math.max(0, w / peak)) * ph;

  const pts: string[] = [];
  for (let m = 0; m < wp.length; m += 3) {
    pts.push(`${x(m).toFixed(1)},${y(wp[m]).toFixed(1)}`);
  }
  if (wp.length > 0) {
    const last = wp.length - 1;
    pts.push(`${x(last).toFixed(1)},${y(wp[last]).toFixed(1)}`);
  }
  const stroke = cohort.failed ? '#b8422a' : '#1f6449';

  return (
    <div className="cohort-drilldown" role="region" aria-label={`Historical cohort ${cohort.cohort.label} detail`}>
      <div className="drilldown__head">
        <div>
          <strong className="drilldown__title">{cohort.cohort.label}</strong>
          <span className="drilldown__meta data-label">
            {cohort.failed
              ? `Depleted Year ${cohort.failureYear?.toFixed(2) ?? '—'} · Max SWR ${(cohort.maxSWR.annualRate * 100).toFixed(2)}%`
              : cohort.exhaustedData
                ? `Still going at ${(cohort.monthsSimulated / 12).toFixed(1)}y (${fmtUsdShort(cohort.endingWealth)}) · Max SWR ${(cohort.maxSWR.annualRate * 100).toFixed(2)}%`
                : `Survived full ${horizonYears}y (${fmtUsdShort(cohort.endingWealth)}) · Max SWR ${(cohort.maxSWR.annualRate * 100).toFixed(2)}%`}
          </span>
        </div>
        <button type="button" className="btn-outline" onClick={onClose}>
          Close ×
        </button>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="drilldown-svg" role="img" aria-label={`Trajectory for ${cohort.cohort.label}`}>
        <line x1={pad.l} x2={W - pad.r} y1={y(0)} y2={y(0)} stroke="#162a3a" strokeWidth={1.1} />
        <line x1={pad.l} x2={W - pad.r} y1={y(initialWealth)} y2={y(initialWealth)} stroke="rgba(19,34,48,0.12)" strokeDasharray="3 3" />
        <text x={pad.l - 6} y={y(peak) + 6} textAnchor="end" className="wave-axis-text">{fmtUsdShort(peak)}</text>
        <text x={pad.l - 6} y={y(initialWealth) + 3} textAnchor="end" className="wave-axis-text">{fmtUsdShort(initialWealth)}</text>
        <text x={pad.l - 6} y={y(0) + 3} textAnchor="end" className="wave-axis-text">$0</text>
        <polyline points={pts.join(' ')} fill="none" stroke={stroke} strokeWidth={2} />
        <text x={pad.l} y={H - 5} className="wave-axis-text">{cohort.cohort.startDate}</text>
        <text x={W - pad.r} y={H - 5} textAnchor="end" className="wave-axis-text">
          {cohort.failed ? `Depleted yr ${cohort.failureYear?.toFixed(1)}` : `${(cohort.monthsSimulated / 12).toFixed(1)}y observed`}
        </text>
      </svg>
    </div>
  );
}

function CellDetailCard({
  detail,
  loading,
  horizonYears,
  initialWealth,
  onApplySpend,
  onClose,
}: {
  detail: CellDrilldownDetail | null;
  loading: boolean;
  horizonYears: number;
  initialWealth: number;
  onApplySpend: (spend: number) => void;
  onClose: () => void;
}) {
  if (loading && !detail) {
    return (
      <div className="cell-drilldown">
        <div className="data-label" style={{ padding: '12px 0', color: 'var(--ink-muted)' }}>
          COMPUTING CELL TRAJECTORY BREAKDOWN…
        </div>
      </div>
    );
  }
  if (!detail) return null;

  const meta = FOUR_MODEL_META.find((m) => m.key === detail.model);
  const { summary, years } = detail;
  const pct = Math.round(summary.successRate * 100);

  const W = 680;
  const H = 152;
  const pad = { t: 12, r: 84, b: 22, l: 54 };
  const pw = W - pad.l - pad.r;
  const ph = H - pad.t - pad.b;
  const maxYr = Math.max(1, years[years.length - 1] ?? horizonYears);
  const pivot = Math.max(80_000, initialWealth * 0.18);
  const maxV = Math.max(initialWealth * 25, summary.p90[summary.p90.length - 1] ?? 0);
  const logDen = Math.log10(1 + maxV / pivot);
  const x = (yr: number) => pad.l + (yr / maxYr) * pw;
  const y = (v: number) =>
    pad.t + ph - Math.min(1, Math.max(0, Math.log10(1 + Math.max(0, v) / pivot) / logDen)) * ph;

  const poly = (up: number[], lo: number[]) => {
    const tPts = up.map((v, s) => `${x(years[s]).toFixed(1)},${y(v).toFixed(1)}`);
    const bPts = lo.map((v, s) => `${x(years[s]).toFixed(1)},${y(v).toFixed(1)}`).reverse();
    return [...tPts, ...bPts].join(' ');
  };
  const linePts = summary.p50.map((v, s) => `${x(years[s]).toFixed(1)},${y(v).toFixed(1)}`).join(' ');

  const peerRates = FOUR_MODEL_META.map((m) => `${m.short} ${Math.round(detail.peerRates[m.key] * 100)}%`).join(' · ');

  return (
    <div className="cell-drilldown" role="region" aria-label={`${meta?.label ?? detail.model} at ${fmtUsd(detail.spend)} drilldown`}>
      <div className="drilldown__head">
        <div>
          <strong className="drilldown__title">
            {meta?.label ?? detail.model} · {fmtUsd(detail.spend)}/mo · {pct}% Funded
          </strong>
          <span className="drilldown__meta data-label">
            All 4 models at {fmtUsd(detail.spend)}/mo: {peerRates}
          </span>
        </div>
        <div style={{ display: 'flex', gap: '8px' }}>
          <button
            type="button"
            className="btn-navy"
            onClick={() => onApplySpend(detail.spend)}
          >
            Apply {fmtUsd(detail.spend)}/mo →
          </button>
          <button type="button" className="btn-outline" onClick={onClose}>
            Close ×
          </button>
        </div>
      </div>

      <div className="sheet-kpi-grid" style={{ margin: '10px 0' }}>
        <div className="sheet-kpi">
          <span>Yr-{Math.round(maxYr)} Median</span>
          <strong>{fmtUsdShort(summary.medianWealth)}</strong>
        </div>
        <div className="sheet-kpi">
          <span>Median Failure Yr</span>
          <strong>{summary.medianFailYear !== null ? `Yr ${summary.medianFailYear.toFixed(1)}` : 'None'}</strong>
        </div>
        <div className="sheet-kpi">
          <span>Unfunded Shortfall</span>
          <strong style={{ color: summary.medianUnfundedUsd > 0 ? 'var(--oxide)' : 'var(--sage)' }}>
            {summary.medianUnfundedUsd > 0 ? fmtUsdShort(summary.medianUnfundedUsd) : '$0'}
          </strong>
        </div>
        <div className="sheet-kpi">
          <span>Worst-Decile DD</span>
          <strong>-{(summary.worstDecileDD * 100).toFixed(1)}%</strong>
        </div>
      </div>

      <svg viewBox={`0 0 ${W} ${H}`} className="drilldown-svg" role="img" aria-label="P10 to P90 distribution cone for selected cell">
        <line x1={pad.l} x2={W - pad.r} y1={y(0)} y2={y(0)} stroke="#162a3a" strokeWidth={1.1} />
        <text x={pad.l - 6} y={y(initialWealth) + 3} textAnchor="end" className="wave-axis-text">{fmtUsdShort(initialWealth)}</text>
        <text x={pad.l - 6} y={y(0) + 3} textAnchor="end" className="wave-axis-text">$0</text>
        <polygon points={poly(summary.p90, summary.p10)} fill={meta?.color ?? '#24578a'} fillOpacity={0.11} />
        <polygon points={poly(summary.p75, summary.p25)} fill={meta?.color ?? '#24578a'} fillOpacity={0.22} />
        <polyline points={linePts} fill="none" stroke={meta?.color ?? '#24578a'} strokeWidth={2} />
        <text x={W - pad.r + 6} y={y(summary.p50[summary.p50.length - 1] ?? 0) + 3} fill={meta?.color ?? '#24578a'} className="wave-axis-text">
          P50 {fmtUsdShort(summary.p50[summary.p50.length - 1] ?? 0)}
        </text>
      </svg>

      <div className="cell-drilldown__tiles">
        <span className="data-label" style={{ fontSize: '10.5px', color: 'var(--ink-muted)' }}>
          20 REPRESENTATIVE OUTCOMES:
        </span>
        <div className="cell-tile-strip">
          {detail.survivalTiles.map((tier, i) => (
            <span
              key={i}
              className="cell-tile-pip"
              style={{ backgroundColor: TIER_COLORS[tier] }}
              title={tier}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

export function DetailsDrawer({
  open,
  activeTab,
  onChangeTab,
  onClose,
  params,
  onApplySpend,
  snapshot,
  frontierResult,
  selectedCohortId,
  onSelectCohort,
  cellDetail,
  cellLoading,
  onInspectCell,
  onClearCell,
}: DetailsDrawerProps) {
  const [selectedCell, setSelectedCell] = React.useState<{
    model: FrontierModelKey;
    spend: number;
  } | null>(null);
  const [openCohortId, setOpenCohortId] = React.useState<string | null>(null);
  const [historySpend, setHistorySpend] = React.useState<number>(params.withdrawal);
  const cohortCardRef = React.useRef<HTMLDivElement | null>(null);
  const cellCardRef = React.useRef<HTMLDivElement | null>(null);

  React.useEffect(() => {
    setHistorySpend(params.withdrawal);
  }, [params.withdrawal]);

  React.useEffect(() => {
    if (!openCohortId || !cohortCardRef.current) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    cohortCardRef.current.scrollIntoView({
      behavior: reduced ? 'auto' : 'smooth',
      block: 'nearest',
    });
  }, [openCohortId]);

  React.useEffect(() => {
    if (!cellDetail || cellLoading || !cellCardRef.current) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    cellCardRef.current.scrollIntoView({
      behavior: reduced ? 'auto' : 'smooth',
      block: 'nearest',
    });
  }, [cellDetail, cellLoading]);

  const historyParams = React.useMemo<SimParams>(
    () => (historySpend === params.withdrawal ? params : { ...params, withdrawal: historySpend }),
    [params, historySpend],
  );

  const gauntlet = React.useMemo(() => runGauntlet(historyParams), [historyParams]);

  const activeCohort =
    gauntlet.cohorts.find((c) => c.cohortId === (openCohortId ?? selectedCohortId)) ?? null;

  // Build matrix columns/rows from either completed full frontier or live quickMatrix
  const matrixData = React.useMemo(() => {
    if (frontierResult && frontierResult.models.length >= 4) {
      const cols = snapshot?.quickMatrix.spendCols ?? [2500, 3000, 3500, 4000, 4500, 5000, 5500, 6000, 6500];
      return {
        basisLabel: `${frontierResult.basis.analysisPathCount.toLocaleString('en-US')} paths per model (${frontierResult.basis.engine.toUpperCase()})`,
        spendCols: cols,
        models: FOUR_MODEL_META.map((meta) => {
          const m = frontierResult.models.find((x) => x.model === meta.key);
          return {
            model: meta.key,
            cap90: m?.capacity90.monthlySpending ?? null,
            cells: cols.map((spend) => ({
              spend,
              rate: m ? interpCurveRate(m.curve, spend) : 0,
            })),
          };
        }),
      };
    }
    if (snapshot) {
      return {
        basisLabel: 'Live 4-model quick matrix (run full 100K frontier in Engine & Math tab)',
        spendCols: snapshot.quickMatrix.spendCols,
        models: FOUR_MODEL_META.map((meta) => {
          const row = snapshot.quickMatrix.models.find((x) => x.model === meta.key);
          return (
            row ?? {
              model: meta.key,
              cap90: null,
              cells: snapshot.quickMatrix.spendCols.map((spend) => ({ spend, rate: 0 })),
            }
          );
        }),
      };
    }
    return null;
  }, [frontierResult, snapshot]);

  const spendChoices = React.useMemo(() => {
    const raw = [3000, 3281, 4500, params.withdrawal];
    return Array.from(new Set(raw)).sort((a, b) => a - b);
  }, [params.withdrawal]);

  return (
    <React.Fragment>
      <div
        className="drawer-overlay"
        data-state={open ? 'open' : 'closed'}
        hidden={!open}
        onClick={onClose}
      />
      <aside
        className="drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby="details-drawer-title"
        data-state={open ? 'open' : 'closed'}
        hidden={!open}
      >
        <div className="drawer__head">
          <div>
            <h2 id="details-drawer-title" className="drawer__title">
              Under the Hood · Full Quant Verification
            </h2>
            <p className="drawer__sub">
              Click any matrix cell or historical crash card to inspect full distributions &amp; trajectories
            </p>
          </div>
          <button type="button" className="btn-outline details-close-btn" onClick={onClose}>
            Close <kbd className="kbd">Esc</kbd>
          </button>
        </div>

        <div className="drawer__tabs" role="tablist" aria-label="Quant verification views">
          <button
            type="button"
            role="tab"
            className={`dtab${activeTab === 'history' ? ' is-active' : ''}`}
            aria-selected={activeTab === 'history'}
            onClick={() => onChangeTab('history')}
          >
            1926–2025 History
          </button>
          <button
            type="button"
            role="tab"
            className={`dtab${activeTab === 'matrix' ? ' is-active' : ''}`}
            aria-selected={activeTab === 'matrix'}
            onClick={() => onChangeTab('matrix')}
          >
            Spend × Model Matrix
          </button>
          <button
            type="button"
            role="tab"
            className={`dtab${activeTab === 'math' ? ' is-active' : ''}`}
            aria-selected={activeTab === 'math'}
            onClick={() => onChangeTab('math')}
          >
            Engine &amp; Math
          </button>
        </div>

        <div className="drawer__body">
          {activeTab === 'history' ? (
            <React.Fragment>
              <div className="details-controls">
                <div>
                  <strong style={{ fontSize: '13.5px', color: 'var(--ink-primary)' }}>
                    100-Year Sequence Replay ({fmtUsd(historySpend)}/mo)
                  </strong>
                  <div style={{ fontSize: '12px', color: 'var(--ink-muted)' }}>
                    Click any row in the heatmap or any of the 6 crash cards below to open its full trajectory
                  </div>
                </div>
                <div className="spend-seg" role="group" aria-label="Historical replay spend level">
                  {spendChoices.map((sp) => (
                    <button
                      key={sp}
                      type="button"
                      className={historySpend === sp ? 'is-active' : ''}
                      onClick={() => setHistorySpend(sp)}
                    >
                      {fmtUsd(sp)}
                    </button>
                  ))}
                </div>
              </div>

              <CenturyHorizonMatrix
                params={historyParams}
                selectedCohortId={openCohortId ?? selectedCohortId}
                onSelectCohort={(id) => {
                  setOpenCohortId(id);
                  onSelectCohort(id);
                }}
              />

              <div className="crash-mini-grid">
                {gauntlet.cohorts.map((c) => {
                  const isOpen = (openCohortId ?? selectedCohortId) === c.cohortId;
                  return (
                    <button
                      key={c.cohortId}
                      type="button"
                      className={`crash-mini${isOpen ? ' is-selected' : ''}`}
                      onClick={() => {
                        setOpenCohortId(c.cohortId);
                        onSelectCohort(c.cohortId);
                      }}
                    >
                      <div className="crash-mini__top">
                        <span>{c.cohort.startDate.slice(0, 4)}</span>
                        <span style={{ color: c.failed ? 'var(--oxide)' : 'var(--sage)' }}>
                          {c.failed
                            ? `× Yr ${c.failureYear?.toFixed(1) ?? '—'}`
                            : c.exhaustedData
                              ? '★ Going'
                              : `✓ ${fmtUsdShort(c.endingWealth)}`}
                        </span>
                      </div>
                      <div className="crash-mini__label">
                        {c.cohort.label.replace(/^\d+\s+—\s+/, '')}
                      </div>
                      <div className="crash-mini__swr data-label">
                        Max SWR {(c.maxSWR.annualRate * 100).toFixed(2)}%
                      </div>
                    </button>
                  );
                })}
              </div>

              {openCohortId && activeCohort ? (
                <div ref={cohortCardRef}>
                  <CohortDetailCard
                    cohort={activeCohort}
                    horizonYears={params.horizonYears}
                    initialWealth={params.initialWealth}
                    onClose={() => setOpenCohortId(null)}
                  />
                </div>
              ) : null}
            </React.Fragment>
          ) : activeTab === 'matrix' ? (
            matrixData ? (
              <React.Fragment>
                <p style={{ margin: '0 0 12px', fontSize: '12.5px', color: 'var(--ink-secondary)' }}>
                  {matrixData.basisLabel}. Outlined cells clear 90%.{' '}
                  <strong>Click any cell to open its detailed outcome cone &amp; shortfall breakdown.</strong>
                </p>

                <div className="details-matrix-grid">
                  <div className="details-matrix-row">
                    <div className="details-matrix-corner data-label">MODEL · 90% FLOOR</div>
                    {matrixData.spendCols.map((sp) => {
                      const lbl =
                        sp % 1000 === 0 ? `$${sp / 1000}K` : `$${(sp / 1000).toFixed(1)}K`;
                      return (
                        <div
                          key={sp}
                          className={`details-matrix-head data-label${sp === params.withdrawal ? ' is-plan' : ''}`}
                        >
                          {lbl}
                        </div>
                      );
                    })}
                  </div>

                  {matrixData.models.map((row) => {
                    const meta = FOUR_MODEL_META.find((x) => x.key === row.model);
                    return (
                      <div key={row.model} className="details-matrix-row">
                        <div className="details-matrix-label">
                          <span>{meta?.label ?? row.model}</span>
                          <small className="data-label">
                            90% {row.cap90 !== null ? fmtUsd(row.cap90) : '—'}
                          </small>
                        </div>
                        {row.cells.map((cell) => {
                          const st = heatCellStyle(cell.rate);
                          const isSelected =
                            selectedCell?.model === row.model &&
                            selectedCell?.spend === cell.spend;
                          return (
                            <button
                              key={cell.spend}
                              type="button"
                              data-model={row.model}
                              data-spend={cell.spend}
                              className={`details-matrix-cell data-label${cell.rate >= 0.9 ? ' is-robust' : ''}${isSelected ? ' is-selected' : ''}`}
                              style={{ backgroundColor: st.bg, color: st.fg }}
                              aria-pressed={isSelected}
                              onClick={() => {
                                setSelectedCell({ model: row.model, spend: cell.spend });
                                onInspectCell(row.model, cell.spend);
                              }}
                            >
                              {Math.round(cell.rate * 100)}%
                            </button>
                          );
                        })}
                      </div>
                    );
                  })}
                </div>

                {(selectedCell !== null || cellLoading) ? (
                  <div ref={cellCardRef}>
                    <CellDetailCard
                      detail={cellDetail}
                      loading={cellLoading}
                      horizonYears={params.horizonYears}
                      initialWealth={params.initialWealth}
                      onApplySpend={(sp) => {
                        onApplySpend(sp);
                        onClose();
                      }}
                      onClose={() => {
                        setSelectedCell(null);
                        onClearCell();
                      }}
                    />
                  </div>
                ) : null}
              </React.Fragment>
            ) : (
              <div className="data-label" style={{ color: 'var(--ink-muted)' }}>
                COMPUTING MATRIX…
              </div>
            )
          ) : (
            <div className="details-engine-stack">
              <RobustnessFrontierPanel />
              <AdvisorMathPanel />
              <div className="details-controls-embed">
                <h3 className="drawer__title" style={{ marginBottom: '8px' }}>
                  Full Engine &amp; Parameter Overrides
                </h3>
                <ControlPanel />
              </div>
            </div>
          )}
        </div>
      </aside>
    </React.Fragment>
  );
}
