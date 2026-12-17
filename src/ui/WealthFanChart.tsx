import * as React from 'react';
import type { SimParams, SimStats, SnapshotStats } from '../store/simStore';
import { snapYearAt } from '../sim/stats/snapStats';
import { fmtPct, fmtUSD, fmtUSDCompact } from './format';
import { WealthLoomSvg } from './WealthLoomSvg';
import type { StratifiedFuture } from '../sim/visuals/visualAnalytics';

export interface WealthFanChartProps {
  snapshotStats: SnapshotStats | null;
  stats: SimStats | null;
  params: SimParams;
  selectedSnapIndex: number;
  onSelectSnapIndex: (index: number) => void;
  variant?: 'advisor' | 'client';
  sampleFutures?: readonly StratifiedFuture[] | null;
}

const NICE_DOLLAR_TICKS = [
  0,
  100_000,
  250_000,
  500_000,
  1_000_000,
  2_500_000,
  5_000_000,
  10_000_000,
  25_000_000,
  50_000_000,
  100_000_000,
  250_000_000,
] as const;

export function WealthFanChart({
  snapshotStats,
  stats,
  params,
  selectedSnapIndex,
  onSelectSnapIndex,
  variant = 'advisor',
  sampleFutures = null,
}: WealthFanChartProps) {
  const [advisorMode, setAdvisorMode] = React.useState<'loom' | 'fan'>('loom');
  const [playEpoch, setPlayEpoch] = React.useState(0);
  const [hoveredFuture, setHoveredFuture] = React.useState<StratifiedFuture | null>(null);
  const [pinnedRank, setPinnedRank] = React.useState<number | null>(null);
  const isClient = variant === 'client';
  const hasLoomData = !isClient && Boolean(sampleFutures && sampleFutures.length > 0);
  const showLoom = hasLoomData && advisorMode === 'loom';

  React.useEffect(() => {
    setPinnedRank(null);
    setHoveredFuture(null);
  }, [sampleFutures, advisorMode]);

  React.useEffect(() => {
    if (pinnedRank === null || typeof window === 'undefined') return undefined;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPinnedRank(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pinnedRank]);

  const activeFuture = React.useMemo(() => {
    if (!showLoom || !sampleFutures) return null;
    if (pinnedRank !== null) {
      return sampleFutures.find((f) => f.rank === pinnedRank) ?? null;
    }
    return hoveredFuture;
  }, [showLoom, sampleFutures, pinnedRank, hoveredFuture]);

  const stepPinnedFuture = (delta: number) => {
    if (!sampleFutures || sampleFutures.length === 0) return;
    const cur = pinnedRank ?? activeFuture?.rank ?? 1;
    const n = sampleFutures.length;
    const nextRank = ((cur - 1 + delta + n) % n) + 1;
    setPinnedRank(nextRank);
  };
  const width = 680;
  const height = isClient ? 155 : 235;
  const pad = { top: 18, right: 112, bottom: 28, left: 68 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  if (!snapshotStats || snapshotStats.snapCount < 2) {
    return (
      <section
        className={`chart-card chart-card--fan${isClient ? ' chart-card--client' : ''}`}
        aria-label="Simulated portfolio wealth percentiles"
      >
        <div className="chart-card__header">
          <div>
            <h2 className="chart-card__title">
              {isClient ? 'Projected portfolio trajectory' : 'Simulated wealth fan (real $)'}
            </h2>
            <p className="chart-card__subtitle">
              Computing percentile bands across {params.horizonYears}-year horizon…
            </p>
          </div>
        </div>
        <div className="chart-card__empty data-label">AWAITING SIMULATION SNAPSHOTS…</div>
      </section>
    );
  }

  const snapCount = snapshotStats.snapCount;
  const clampedIdx = Math.min(Math.max(0, selectedSnapIndex), snapCount - 1);
  const horizonYears = Math.max(1, params.horizonYears);

  const years: number[] = [];
  const p5: number[] = [];
  const p25: number[] = [];
  const p50: number[] = [];
  const p75: number[] = [];
  const p95: number[] = [];

  for (let s = 0; s < snapCount; s++) {
    const qBase = s * 5;
    years.push(snapYearAt(s, snapshotStats, horizonYears));
    p5.push(snapshotStats.quantiles[qBase]);
    p25.push(snapshotStats.quantiles[qBase + 1]);
    p50.push(snapshotStats.quantiles[qBase + 2]);
    p75.push(snapshotStats.quantiles[qBase + 3]);
    p95.push(snapshotStats.quantiles[qBase + 4]);
  }

  let maxWealth = Math.max(params.initialWealth * 1.5, 500_000);
  for (let s = 0; s < snapCount; s++) {
    if (p95[s] > maxWealth) maxWealth = p95[s];
  }
  if (stats && stats.percentiles.p95 > maxWealth) {
    maxWealth = stats.percentiles.p95;
  }

  const pivot = Math.max(50_000, Math.min(250_000, Math.max(params.initialWealth, 200_000) * 0.2));
  const mapVal = (v: number) => Math.log10(1 + Math.max(0, v) / pivot);
  const maxMapped = Math.max(mapVal(maxWealth), 1e-6);

  const xForYear = (yr: number) => pad.left + (yr / horizonYears) * plotW;
  const yForVal = (v: number) => pad.top + plotH - (mapVal(v) / maxMapped) * plotH;

  // Build SVG polygons/paths. When all paths have failed at a late snapshot, quantiles are 0
  // (drawn cleanly at the $0 baseline).
  const buildLinePath = (arr: number[]) =>
    arr
      .map((v, i) => `${i === 0 ? 'M' : 'L'}${xForYear(years[i]).toFixed(1)},${yForVal(v).toFixed(1)}`)
      .join(' ');

  const buildBandPath = (upper: number[], lower: number[]) => {
    const topPts = upper
      .map((v, i) => `${i === 0 ? 'M' : 'L'}${xForYear(years[i]).toFixed(1)},${yForVal(v).toFixed(1)}`)
      .join(' ');
    const botPts = [...lower]
      .reverse()
      .map((v, ri) => {
        const i = lower.length - 1 - ri;
        return `L${xForYear(years[i]).toFixed(1)},${yForVal(v).toFixed(1)}`;
      })
      .join(' ');
    return `${topPts} ${botPts} Z`;
  };

  const yTicks = NICE_DOLLAR_TICKS.filter((t) => t <= maxWealth * 1.05);
  // Keep ticks sparse enough to never overlap vertically
  const filteredYTicks: number[] = [];
  let lastTickY = Infinity;
  for (const t of yTicks) {
    const ty = yForVal(t);
    if (lastTickY - ty >= 26 || t === 0) {
      filteredYTicks.push(t);
      lastTickY = ty;
    }
  }

  const xStep = horizonYears <= 15 ? 3 : horizonYears <= 30 ? 5 : 10;
  const xTicks: number[] = [0];
  for (let yr = xStep; yr < horizonYears; yr += xStep) xTicks.push(yr);
  if (xTicks[xTicks.length - 1] !== horizonYears) xTicks.push(horizonYears);

  const curYear = years[clampedIdx];
  const curX = xForYear(curYear);
  const curFail = snapshotStats.cumFailure[clampedIdx] ?? 0;
  const curSolvent = Math.max(0, 1 - curFail);

  const handleSvgPointer = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const svgX = ((e.clientX - rect.left) / rect.width) * width;
    const targetYr = ((svgX - pad.left) / plotW) * horizonYears;
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let s = 0; s < snapCount; s++) {
      const d = Math.abs(years[s] - targetYr);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = s;
      }
    }
    onSelectSnapIndex(bestIdx);
  };

  const fmtAxisDollar = (v: number) => (v === 0 ? '$0' : fmtUSDCompact(v));

  return (
    <section
      className={`chart-card chart-card--fan${isClient ? ' chart-card--client' : ''}`}
      aria-label="Simulated portfolio wealth percentiles"
    >
      <div className="chart-card__header">
        <div>
          <h2 className="chart-card__title">
            {isClient
              ? 'Projected portfolio trajectory (real $)'
              : showLoom
                ? '100 simulated futures & ending wealth dotplot (real $)'
                : 'Simulated wealth fan (real $, survivor percentiles)'}
          </h2>
          <p className="chart-card__subtitle">
            {isClient
              ? 'Shaded bands show the middle 50% and 90% range of surviving paths; failed plans drop to $0.'
              : showLoom
                ? `100 lives calibrated to ${snapshotStats.totalPaths.toLocaleString('en-US')} ${params.model.toUpperCase()} paths · click any dot or line to lock · gold = P50`
                : `${snapshotStats.totalPaths.toLocaleString('en-US')} paths · ${params.model.toUpperCase()} · retire ${params.retireYear === 0 ? 'now' : `yr ${params.retireYear}`} · ${fmtUSD(params.withdrawal)}/mo spend`}
          </p>
        </div>
        <div className="chart-card__actions">
          {!isClient && sampleFutures && sampleFutures.length > 0 && (
            <div className="loom-toolbar" role="group" aria-label="Trajectory visualization mode">
              <button
                type="button"
                className={`loom-mode-btn${advisorMode === 'loom' ? ' is-active' : ''}`}
                aria-pressed={advisorMode === 'loom'}
                onClick={() => setAdvisorMode('loom')}
              >
                Loom + Dots
              </button>
              <button
                type="button"
                className={`loom-mode-btn${advisorMode === 'fan' ? ' is-active' : ''}`}
                aria-pressed={advisorMode === 'fan'}
                onClick={() => setAdvisorMode('fan')}
              >
                Percentile Fan
              </button>
              {showLoom && (
                <button
                  type="button"
                  className="loom-play-btn"
                  onClick={() => setPlayEpoch((e) => e + 1)}
                  title="Animate trajectories forward in time"
                >
                  ▶ Play Drop
                </button>
              )}
            </div>
          )}
          <div className="chart-legend" aria-label="Chart legend">
            <span className="chart-legend__item">
              <span className="chart-legend__swatch chart-legend__swatch--median" />
              {isClient ? 'Median outcome' : 'P50 median'}
            </span>
            {showLoom ? (
              <React.Fragment>
                <span className="chart-legend__item">
                  <span className="chart-legend__swatch chart-legend__swatch--surge" />
                  5×+ surge
                </span>
                <span className="chart-legend__item">
                  <span className="chart-legend__swatch chart-legend__swatch--fail" />
                  Depleted ($0)
                </span>
              </React.Fragment>
            ) : (
              <React.Fragment>
                <span className="chart-legend__item">
                  <span className="chart-legend__swatch chart-legend__swatch--iqr" />
                  {isClient ? 'Middle 50%' : 'P25–P75'}
                </span>
                <span className="chart-legend__item">
                  <span className="chart-legend__swatch chart-legend__swatch--outer" />
                  {isClient ? '90% range' : 'P5–P95'}
                </span>
              </React.Fragment>
            )}
          </div>
        </div>
      </div>

      <div className="chart-readout data-label" aria-live="polite">
        {showLoom && activeFuture ? (
          <React.Fragment>
            <span className="chart-readout__year">
              {pinnedRank !== null ? `LOCKED · FUTURE #${activeFuture.rank}` : `FUTURE #${activeFuture.rank}`}
            </span>
            {activeFuture.failed ? (
              <React.Fragment>
                <span className="chart-readout__danger">
                  DEPLETED YR {activeFuture.failureYear?.toFixed(1) ?? '—'}
                </span>
                <span>UNFUNDED {fmtUSDCompact(activeFuture.unfundedUsd)}</span>
              </React.Fragment>
            ) : (
              <React.Fragment>
                <span className="chart-readout__accent">
                  YR {horizonYears} ENDING {fmtUSDCompact(activeFuture.endingWealth)}
                </span>
                <span>PEAK {fmtUSDCompact(Math.max(...activeFuture.snapWealth))}</span>
              </React.Fragment>
            )}
            {pinnedRank !== null && (
              <span className="loom-readout-controls">
                <button
                  type="button"
                  className="loom-step-btn"
                  onClick={() => stepPinnedFuture(-1)}
                  title="Inspect next worse outcome"
                >
                  ‹ Prev
                </button>
                <button
                  type="button"
                  className="loom-step-btn"
                  onClick={() => stepPinnedFuture(1)}
                  title="Inspect next better outcome"
                >
                  Next ›
                </button>
                <button
                  type="button"
                  className="loom-unlock-btn"
                  onClick={() => setPinnedRank(null)}
                >
                  Unlock ×
                </button>
              </span>
            )}
          </React.Fragment>
        ) : (
          <React.Fragment>
            <span className="chart-readout__year">
              YR {Math.round(curYear)} / {horizonYears}
            </span>
            <span>SOLVENT {fmtPct(curSolvent, 1)}</span>
            <span className={curFail > 0 ? 'chart-readout__danger' : ''}>
              DEPLETED {fmtPct(curFail, 1)}
            </span>
            {!isClient && <span>P25 {fmtUSDCompact(p25[clampedIdx])}</span>}
            <span className="chart-readout__accent">P50 {fmtUSDCompact(p50[clampedIdx])}</span>
            {!isClient && <span>P75 {fmtUSDCompact(p75[clampedIdx])}</span>}
            {!isClient && <span>P95 {fmtUSDCompact(p95[clampedIdx])}</span>}
          </React.Fragment>
        )}
      </div>

      <div className="chart-svg-wrap">
        {showLoom && sampleFutures ? (
          <WealthLoomSvg
            futures={sampleFutures}
            snapshotStats={snapshotStats}
            horizonYears={horizonYears}
            initialWealth={params.initialWealth}
            selectedSnapIndex={clampedIdx}
            onSelectSnapIndex={onSelectSnapIndex}
            playEpoch={playEpoch}
            activeRank={activeFuture?.rank ?? null}
            pinnedRank={pinnedRank}
            onHoverFuture={setHoveredFuture}
            onTogglePinFuture={(f) => setPinnedRank(f ? f.rank : null)}
          />
        ) : (
        <svg
          className="chart-svg"
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label={`Wealth percentile fan chart over ${horizonYears} years`}
          onClick={handleSvgPointer}
          onMouseMove={(e) => {
            if (e.buttons === 1) handleSvgPointer(e);
          }}
        >
          {/* Horizontal dollar gridlines */}
          {filteredYTicks.map((tick) => {
            const y = yForVal(tick);
            return (
              <g key={tick}>
                <line
                  x1={pad.left}
                  y1={y}
                  x2={width - pad.right}
                  y2={y}
                  stroke={tick === 0 ? '#162a3a' : '#ebe6da'}
                  strokeWidth={tick === 0 ? 1.3 : 1}
                />
                <text
                  x={pad.left - 8}
                  y={y + 3.5}
                  textAnchor="end"
                  className="chart-axis-text"
                >
                  {fmtAxisDollar(tick)}
                </text>
              </g>
            );
          })}

          {/* Vertical year gridlines */}
          {xTicks.map((yr) => {
            const x = xForYear(yr);
            return (
              <g key={yr}>
                <line
                  x1={x}
                  y1={pad.top}
                  x2={x}
                  y2={pad.top + plotH}
                  stroke="#f1ede3"
                  strokeWidth={1}
                />
                <text
                  x={x}
                  y={height - 10}
                  textAnchor="middle"
                  className="chart-axis-text"
                >
                  {yr === 0 ? '0y' : `${yr}y`}
                </text>
              </g>
            );
          })}

          {/* Retirement marker */}
          {params.retireYear > 0 && params.retireYear < horizonYears && (
            <g>
              <line
                x1={xForYear(params.retireYear)}
                y1={pad.top}
                x2={xForYear(params.retireYear)}
                y2={pad.top + plotH}
                stroke="#9d9483"
                strokeDasharray="4 4"
                strokeWidth={1}
              />
              <text
                x={xForYear(params.retireYear) + 5}
                y={pad.top + 12}
                className="chart-axis-text"
                fill="#4c5864"
              >
                RETIRE YR {params.retireYear}
              </text>
            </g>
          )}

          {/* P5–P95 outer band */}
          <path d={buildBandPath(p95, p5)} fill="rgba(36, 87, 138, 0.12)" />
          {/* P25–P75 interquartile band */}
          <path d={buildBandPath(p75, p25)} fill="rgba(36, 87, 138, 0.24)" />

          {/* P5 & P95 guide strokes */}
          <path
            d={buildLinePath(p95)}
            fill="none"
            stroke="#4f7da6"
            strokeWidth={1.1}
            strokeDasharray="4 3"
          />
          <path
            d={buildLinePath(p5)}
            fill="none"
            stroke="#b8422a"
            strokeWidth={1.1}
            strokeDasharray="4 3"
          />

          {/* P50 median line */}
          <path
            d={buildLinePath(p50)}
            fill="none"
            stroke="#a67418"
            strokeWidth={2.5}
          />

          {/* Direct-labeled right-edge terminal callouts with vertical collision avoidance */}
          {(() => {
            const lastIdx = snapCount - 1;
            const rawCalls = [
              { label: `P95 ${fmtUSDCompact(p95[lastIdx])}`, y: yForVal(p95[lastIdx]), color: '#4f7da6', bold: false },
              { label: `P75 ${fmtUSDCompact(p75[lastIdx])}`, y: yForVal(p75[lastIdx]), color: '#24578a', bold: false },
              { label: `P50 ${fmtUSDCompact(p50[lastIdx])}`, y: yForVal(p50[lastIdx]), color: '#8f6210', bold: true },
              { label: `P25 ${fmtUSDCompact(p25[lastIdx])}`, y: yForVal(p25[lastIdx]), color: '#4c5864', bold: false },
              { label: `P5 ${fmtUSDCompact(p5[lastIdx])}`, y: yForVal(p5[lastIdx]), color: '#b8422a', bold: false },
            ];
            let prevY = -Infinity;
            return rawCalls.map((item) => {
              const clampedY = Math.max(pad.top + 8, Math.min(pad.top + plotH, Math.max(item.y, prevY + 15)));
              prevY = clampedY;
              return (
                <text
                  key={item.label}
                  x={width - pad.right + 7}
                  y={clampedY + 3.5}
                  className="chart-callout-text"
                  style={{ fill: item.color, fontWeight: item.bold ? 700 : 500 }}
                >
                  {item.label}
                </text>
              );
            });
          })()}

          {/* Interactive year crosshair */}
          <line
            x1={curX}
            y1={pad.top}
            x2={curX}
            y2={pad.top + plotH}
            stroke="#162a3a"
            strokeWidth={1}
            strokeDasharray="2 2"
          />
          <circle cx={curX} cy={yForVal(p95[clampedIdx])} r={3} fill="#4f7da6" />
          <circle cx={curX} cy={yForVal(p75[clampedIdx])} r={3} fill="#24578a" />
          <circle cx={curX} cy={yForVal(p50[clampedIdx])} r={4.5} fill="#a67418" stroke="#ffffff" strokeWidth={1.5} />
          <circle cx={curX} cy={yForVal(p25[clampedIdx])} r={3} fill="#4f7da6" />
          <circle cx={curX} cy={yForVal(p5[clampedIdx])} r={3} fill="#b8422a" />
        </svg>
        )}
      </div>

      <div className="chart-scrubber">
        <label className="chart-scrubber__label data-label" htmlFor={`fan-year-scrub-${variant}`}>
          INSPECT YEAR
        </label>
        <input
          id={`fan-year-scrub-${variant}`}
          className="chart-scrubber__input"
          type="range"
          min={0}
          max={snapCount - 1}
          step={1}
          value={clampedIdx}
          aria-label="Inspect projection year"
          onChange={(e) => onSelectSnapIndex(Number(e.currentTarget.value))}
        />
        <span className="chart-scrubber__val data-label">
          YR {Math.round(curYear)}
        </span>
      </div>
    </section>
  );
}
