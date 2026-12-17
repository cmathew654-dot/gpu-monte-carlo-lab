import * as React from 'react';
import type { MagnitudeStats, SimParams, SnapshotStats } from '../store/simStore';
import type { SensitivityLever } from '../sim/visuals/visualAnalytics';
import {
  SNAP_BINS,
  SNAP_LOG_LO,
  SNAP_LOG_SPAN,
  snapBinCenterDollars,
  snapYearAt,
} from '../sim/stats/snapStats';
import { fmtPct, fmtUSDCompact } from './format';
import { SensitivityTornadoSvg } from './SensitivityTornadoSvg';

export interface ShortfallAndDistChartsProps {
  snapshotStats: SnapshotStats | null;
  magnitudeStats: MagnitudeStats | null;
  params: SimParams;
  selectedSnapIndex: number;
  sensitivityLevers?: readonly SensitivityLever[] | null;
  baseSuccessRate?: number | null;
}

const GROUP_SIZE = 4; // 96 bins / 4 = 24 crisp distribution buckets

export function ShortfallAndDistCharts({
  snapshotStats,
  magnitudeStats,
  params,
  selectedSnapIndex,
  sensitivityLevers = null,
  baseSuccessRate = null,
}: ShortfallAndDistChartsProps) {
  const [rightView, setRightView] = React.useState<'tornado' | 'hist'>('tornado');
  const [hoveredLever, setHoveredLever] = React.useState<SensitivityLever | null>(null);

  if (!snapshotStats || snapshotStats.snapCount < 2) {
    return null;
  }

  const hasLevers = Boolean(sensitivityLevers && sensitivityLevers.length > 0);
  const showTornado = hasLevers && rightView === 'tornado';
  const effBaseRate =
    baseSuccessRate ??
    Math.max(0, 1 - snapshotStats.cumFailure[snapshotStats.snapCount - 1]);

  const snapCount = snapshotStats.snapCount;
  const clampedIdx = Math.min(Math.max(0, selectedSnapIndex), snapCount - 1);
  const horizonYears = Math.max(1, params.horizonYears);
  const selectedYear = Math.round(snapYearAt(clampedIdx, snapshotStats, horizonYears));

  // --- 1. Cumulative Shortfall Curve ---
  const sfW = 440;
  const sfH = 210;
  const sfPad = { top: 18, right: 16, bottom: 30, left: 46 };
  const sfPlotW = sfW - sfPad.left - sfPad.right;
  const sfPlotH = sfH - sfPad.top - sfPad.bottom;

  let maxFail = 0.05;
  for (let s = 0; s < snapCount; s++) {
    if (snapshotStats.cumFailure[s] > maxFail) maxFail = snapshotStats.cumFailure[s];
  }
  const failCeiling = Math.min(1, Math.ceil(maxFail * 10) / 10 || 0.1);

  const sfX = (s: number) => {
    const yr = snapYearAt(s, snapshotStats, horizonYears);
    return sfPad.left + (yr / horizonYears) * sfPlotW;
  };
  const sfY = (f: number) => sfPad.top + sfPlotH - (Math.min(f, failCeiling) / failCeiling) * sfPlotH;

  const sfPoints = Array.from({ length: snapCount }, (_, s) => ({
    x: sfX(s),
    y: sfY(snapshotStats.cumFailure[s]),
  }));
  const sfLine = sfPoints
    .map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`)
    .join(' ');
  const sfArea = `${sfLine} L${sfPoints[sfPoints.length - 1].x.toFixed(1)},${(sfPad.top + sfPlotH).toFixed(1)} L${sfPoints[0].x.toFixed(1)},${(sfPad.top + sfPlotH).toFixed(1)} Z`;

  const sfTicks = [0, failCeiling / 2, failCeiling];

  // --- 2. Wealth Distribution at Selected Year ---
  const distW = 440;
  const distH = 210;
  const distPad = { top: 18, right: 16, bottom: 30, left: 46 };
  const distPlotW = distW - distPad.left - distPad.right;
  const distPlotH = distH - distPad.top - distPad.bottom;

  const totalPaths = Math.max(1, snapshotStats.totalPaths);
  const rowBase = clampedIdx * SNAP_BINS;
  const depletedFrac = snapshotStats.cumFailure[clampedIdx] ?? 0;

  const bucketCount = SNAP_BINS / GROUP_SIZE;
  const rawBuckets: Array<{ frac: number; loLog: number; hiLog: number; center: number }> = [];
  for (let g = 0; g < bucketCount; g++) {
    let count = 0;
    for (let k = 0; k < GROUP_SIZE; k++) {
      count += snapshotStats.hist[rowBase + g * GROUP_SIZE + k];
    }
    const bMid = g * GROUP_SIZE + GROUP_SIZE / 2;
    const loLog = SNAP_LOG_LO + (g * GROUP_SIZE / SNAP_BINS) * SNAP_LOG_SPAN;
    const hiLog = SNAP_LOG_LO + (((g + 1) * GROUP_SIZE) / SNAP_BINS) * SNAP_LOG_SPAN;
    rawBuckets.push({
      frac: count / totalPaths,
      loLog,
      hiLog,
      center: snapBinCenterDollars(bMid),
    });
  }

  // Trim empty outer tails so bars occupy the readable range cleanly
  let firstActive = rawBuckets.findIndex((b) => b.frac > 0.001);
  let lastActive = rawBuckets.length - 1 - [...rawBuckets].reverse().findIndex((b) => b.frac > 0.001);
  if (firstActive < 0) {
    firstActive = 6;
    lastActive = 18;
  } else {
    firstActive = Math.max(0, firstActive - 1);
    lastActive = Math.min(rawBuckets.length - 1, lastActive + 1);
  }
  const activeBuckets = rawBuckets.slice(firstActive, lastActive + 1);
  const barEntries = [
    { label: '$0', frac: depletedFrac, isDepleted: true, loLog: 0, hiLog: 0 },
    ...activeBuckets.map((b) => ({
      label: fmtUSDCompact(b.center),
      frac: b.frac,
      isDepleted: false,
      loLog: b.loLog,
      hiLog: b.hiLog,
    })),
  ];

  let maxBarFrac = 0.05;
  for (const b of barEntries) {
    if (b.frac > maxBarFrac) maxBarFrac = b.frac;
  }
  const distYMax = Math.min(1, Math.ceil(maxBarFrac * 20) / 20 || 0.1);
  const slotW = distPlotW / barEntries.length;
  const barW = Math.max(4, slotW - 2);

  const p50Val = snapshotStats.quantiles[clampedIdx * 5 + 2];
  const p50Log = p50Val > 1 ? Math.log10(p50Val) : -1;
  let p50BarX: number | null = null;
  if (p50Log > 0) {
    for (let idx = 1; idx < barEntries.length; idx++) {
      const b = barEntries[idx];
      if (p50Log >= b.loLog && p50Log <= b.hiLog) {
        const fracInBucket = (p50Log - b.loLog) / Math.max(1e-6, b.hiLog - b.loLog);
        p50BarX = distPad.left + idx * slotW + fracInBucket * slotW;
        break;
      }
    }
  }

  return (
    <div className="subcharts-grid">
      {/* Left sub-chart: Cumulative shortfall probability */}
      <section className="chart-card" aria-label="Cumulative portfolio depletion over time">
        <div className="chart-card__header">
          <div>
            <h3 className="chart-card__title">Cumulative depletion curve</h3>
            <p className="chart-card__subtitle">
              Share of paths exhausted by each year
            </p>
          </div>
          <span className="chart-badge data-label">
            YR {selectedYear}: {fmtPct(depletedFrac, 1)}
          </span>
        </div>

        <svg className="chart-svg" viewBox={`0 0 ${sfW} ${sfH}`} role="img" aria-label="Cumulative depletion rate chart">
          {sfTicks.map((t) => {
            const y = sfY(t);
            return (
              <g key={t}>
                <line
                  x1={sfPad.left}
                  y1={y}
                  x2={sfW - sfPad.right}
                  y2={y}
                  stroke={t === 0 ? '#162a3a' : '#ebe6da'}
                  strokeWidth={t === 0 ? 1.2 : 1}
                />
                <text x={sfPad.left - 6} y={y + 3.5} textAnchor="end" className="chart-axis-text">
                  {fmtPct(t, 0)}
                </text>
              </g>
            );
          })}
          <text x={sfPad.left} y={sfH - 8} textAnchor="start" className="chart-axis-text">0y</text>
          <text x={sfPad.left + sfPlotW / 2} y={sfH - 8} textAnchor="middle" className="chart-axis-text">
            {Math.round(horizonYears / 2)}y
          </text>
          <text x={sfW - sfPad.right} y={sfH - 8} textAnchor="end" className="chart-axis-text">
            {horizonYears}y
          </text>

          <path d={sfArea} fill="rgba(184, 66, 42, 0.16)" />
          <path d={sfLine} fill="none" stroke="#b8422a" strokeWidth={2.2} />
          <line
            x1={sfPoints[clampedIdx].x}
            y1={sfPad.top}
            x2={sfPoints[clampedIdx].x}
            y2={sfPad.top + sfPlotH}
            stroke="#162a3a"
            strokeDasharray="2 2"
            strokeWidth={1}
          />
          <circle
            cx={sfPoints[clampedIdx].x}
            cy={sfPoints[clampedIdx].y}
            r={4}
            fill="#b8422a"
            stroke="#ffffff"
            strokeWidth={1.5}
          />
        </svg>

        <div className="chart-footnote data-label">
          <span>
            MEDIAN FAILURE:{' '}
            {magnitudeStats && magnitudeStats.failedPaths > 0
              ? `SHORT ${magnitudeStats.medianShortfallYears?.toFixed(1) ?? '—'} YRS`
              : 'NONE'}
          </span>
          <span>
            UNFUNDED:{' '}
            {magnitudeStats?.medianUnfundedObligation != null
              ? fmtUSDCompact(magnitudeStats.medianUnfundedObligation)
              : '$0'}
          </span>
        </div>
      </section>

      {/* Right sub-chart: Assumption Sensitivity Tornado OR Wealth distribution */}
      <section
        className="chart-card"
        aria-label={showTornado ? 'Assumption sensitivity tornado chart' : 'Portfolio wealth distribution at selected year'}
      >
        <div className="chart-card__header">
          <div>
            <h3 className="chart-card__title">
              {showTornado ? 'Assumption sensitivity' : `Wealth distribution · Year ${selectedYear}`}
            </h3>
            <p className="chart-card__subtitle">
              {showTornado
                ? 'Survival rate change (±pp) from single-lever plan or model swaps'
                : 'Log-scale wealth buckets + depleted share ($0)'}
            </p>
          </div>
          <div className="subchart-head-right">
            {hasLevers && (
              <div className="loom-toolbar loom-toolbar--compact" role="group" aria-label="Right card chart view">
                <button
                  type="button"
                  className={`loom-mode-btn${rightView === 'tornado' ? ' is-active' : ''}`}
                  aria-pressed={rightView === 'tornado'}
                  onClick={() => setRightView('tornado')}
                >
                  Sensitivity
                </button>
                <button
                  type="button"
                  className={`loom-mode-btn${rightView === 'hist' ? ' is-active' : ''}`}
                  aria-pressed={rightView === 'hist'}
                  onClick={() => setRightView('hist')}
                >
                  Yr-{selectedYear} Hist
                </button>
              </div>
            )}
            {!showTornado && (
              <span className="chart-badge data-label">
                P50 {p50Val > 0 ? fmtUSDCompact(p50Val) : '$0'}
              </span>
            )}
          </div>
        </div>

        {showTornado && sensitivityLevers ? (
          <React.Fragment>
            <SensitivityTornadoSvg
              levers={sensitivityLevers}
              baseSuccessRate={effBaseRate}
              hoveredLeverId={hoveredLever?.id ?? null}
              onHoverLever={setHoveredLever}
            />
            <div className="chart-footnote data-label">
              {hoveredLever ? (
                <React.Fragment>
                  <span>{hoveredLever.detail}</span>
                  <span>
                    {(hoveredLever.successRate * 100).toFixed(1)}% ({hoveredLever.deltaPp >= 0 ? '+' : ''}
                    {hoveredLever.deltaPp.toFixed(1)}pp)
                  </span>
                </React.Fragment>
              ) : (
                <React.Fragment>
                  <span>BASE SURVIVAL: {fmtPct(effBaseRate, 1)}</span>
                  <span>LARGEST SWING: {sensitivityLevers[0]?.deltaPp >= 0 ? '+' : ''}{sensitivityLevers[0]?.deltaPp.toFixed(1)}pp</span>
                </React.Fragment>
              )}
            </div>
          </React.Fragment>
        ) : (
          <React.Fragment>
        <svg className="chart-svg" viewBox={`0 0 ${distW} ${distH}`} role="img" aria-label={`Wealth distribution histogram at year ${selectedYear}`}>
          {[0, distYMax / 2, distYMax].map((t) => {
            const y = distPad.top + distPlotH - (t / distYMax) * distPlotH;
            return (
              <g key={t}>
                <line
                  x1={distPad.left}
                  y1={y}
                  x2={distW - distPad.right}
                  y2={y}
                  stroke={t === 0 ? '#162a3a' : '#ebe6da'}
                  strokeWidth={t === 0 ? 1.2 : 1}
                />
                <text x={distPad.left - 6} y={y + 3.5} textAnchor="end" className="chart-axis-text">
                  {fmtPct(t, 0)}
                </text>
              </g>
            );
          })}

          {barEntries.map((b, i) => {
            const barH = Math.max(0, (b.frac / distYMax) * distPlotH);
            const x = distPad.left + i * slotW + 1;
            const y = distPad.top + distPlotH - barH;
            const showLabel = i === 0 || i === Math.floor(barEntries.length / 2) || i === barEntries.length - 1;
            return (
              <g key={i}>
                <rect
                  x={x}
                  y={y}
                  width={barW}
                  height={barH}
                  fill={b.isDepleted ? '#b8422a' : '#24578a'}
                  fillOpacity={b.isDepleted ? 0.9 : 0.78}
                >
                  <title>{`${b.label}: ${fmtPct(b.frac, 1)}`}</title>
                </rect>
                {showLabel && (
                  <text
                    x={x + barW / 2}
                    y={distH - 8}
                    textAnchor="middle"
                    className="chart-axis-text"
                  >
                    {b.label}
                  </text>
                )}
              </g>
            );
          })}

          {p50BarX !== null && (
            <g>
              <line
                x1={p50BarX}
                y1={distPad.top}
                x2={p50BarX}
                y2={distPad.top + distPlotH}
                stroke="#8f6210"
                strokeDasharray="3 2"
                strokeWidth={1.4}
              />
              <text
                x={Math.min(distW - distPad.right - 22, p50BarX + 4)}
                y={distPad.top + 10}
                className="chart-axis-text"
                style={{ fill: '#8f6210', fontWeight: 700 }}
              >
                P50
              </text>
            </g>
          )}
        </svg>

        <div className="chart-footnote data-label">
          <span>DEPLETED ($0): {fmtPct(depletedFrac, 1)}</span>
          <span>SURVIVING: {fmtPct(Math.max(0, 1 - depletedFrac), 1)}</span>
        </div>
          </React.Fragment>
        )}
      </section>
    </div>
  );
}
