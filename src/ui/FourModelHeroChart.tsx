import * as React from 'react';
import type { FrontierModelKey } from '../sim/frontier/types';
import type { FourModelSnapshot } from '../sim/visuals/visualAnalytics';
import { FOUR_MODEL_META } from './fourModelMeta';

export interface FourModelHeroChartProps {
  snapshot: FourModelSnapshot | null;
  horizonYears: number;
  initialWealth: number;
  cap90Override?: Partial<Record<FrontierModelKey, number | null>>;
  computing?: boolean;
  calibrating?: boolean;
}

function fmtUsd(v: number): string {
  if (!Number.isFinite(v)) return '—';
  return '$' + Math.round(v).toLocaleString('en-US');
}

function fmtUsdShort(v: number): string {
  if (!Number.isFinite(v) || v <= 0) return '$0';
  if (v >= 1_000_000_000) return `$${(v / 1_000_000_000).toFixed(1)}B`;
  if (v >= 1_000_000) {
    const m = v / 1_000_000;
    return `$${m.toFixed(m >= 10 ? 1 : 2)}M`.replace(/\.00M$/, 'M');
  }
  if (v >= 1_000) return `$${Math.round(v / 1_000)}K`;
  return `$${Math.round(v)}`;
}

const CHART = { W: 1060, H: 365, pad: { t: 28, r: 192, b: 30, l: 58 } };

export function FourModelHeroChart({
  snapshot,
  horizonYears,
  initialWealth,
  cap90Override,
  computing = false,
  calibrating = false,
}: FourModelHeroChartProps) {
  const [hoverModel, setHoverModel] = React.useState<FrontierModelKey | null>(null);
  const [lockedModel, setLockedModel] = React.useState<FrontierModelKey | null>(null);
  const [showGhosts, setShowGhosts] = React.useState(true);
  const [hoverSnapIdx, setHoverSnapIdx] = React.useState<number | null>(null);
  const [hoverBin, setHoverBin] = React.useState<number | null>(null);
  const svgRef = React.useRef<SVGSVGElement | null>(null);
  const [svgClientWidth, setSvgClientWidth] = React.useState(960);

  React.useEffect(() => {
    const el = svgRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        if (entry.contentRect.width > 0) setSvgClientWidth(entry.contentRect.width);
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [snapshot]);

  const cap90For = (key: FrontierModelKey): number | null => {
    if (cap90Override && cap90Override[key] !== undefined) {
      return cap90Override[key] ?? null;
    }
    const row = snapshot?.quickMatrix.models.find((m) => m.model === key);
    return row?.cap90 ?? null;
  };

  if (!snapshot) {
    return (
      <div className="wave-hero-skeleton">
        <div className="wave-hero-skeleton__msg data-label">
          Updating 4-model comparison…
        </div>
      </div>
    );
  }

  const focusKey: FrontierModelKey | null = hoverModel ?? lockedModel;
  const bandKey: FrontierModelKey = focusKey ?? 'bootstrap';
  const bandModel = snapshot.models[bandKey];
  const bandColor = FOUR_MODEL_META.find((m) => m.key === bandKey)?.color ?? '#24578a';

  const pw = CHART.W - CHART.pad.l - CHART.pad.r;
  const ph = CHART.H - CHART.pad.t - CHART.pad.b;
  const stripLeft = CHART.W - CHART.pad.r + 14;
  const stripMaxW = CHART.pad.r - 66;

  const pivot = Math.max(80_000, snapshot.densityPivot || initialWealth * 0.18);
  const maxV = Math.max(initialWealth * 25, snapshot.densityMax || 25_000_000);
  const logDen = Math.log10(1 + maxV / pivot);
  const years = snapshot.years;
  const maxYr = Math.max(1, years[years.length - 1] ?? horizonYears);

  const xOf = (yr: number) => CHART.pad.l + (Math.max(0, Math.min(maxYr, yr)) / maxYr) * pw;
  const yOf = (val: number) => {
    const norm = Math.min(1, Math.max(0, Math.log10(1 + Math.max(0, val) / pivot) / logDen));
    return CHART.pad.t + ph - norm * ph;
  };

  const yTickValues = [
    0,
    Math.round(Math.max(50_000, initialWealth * 0.25)),
    initialWealth,
    initialWealth * 5,
    initialWealth * 25,
  ];
  const xTickStep = maxYr <= 15 ? 3 : 5;
  const xTicks: number[] = [];
  for (let yr = 0; yr <= maxYr; yr += xTickStep) xTicks.push(yr);
  if (xTicks[xTicks.length - 1] !== maxYr) xTicks.push(maxYr);

  const bandUpperPts = bandModel.p75.map((v, s) => `${xOf(years[s]).toFixed(1)},${yOf(v).toFixed(1)}`);
  const bandLowerPts = bandModel.p25
    .map((v, s) => `${xOf(years[s]).toFixed(1)},${yOf(v).toFixed(1)}`)
    .reverse();

  const rawEnds = FOUR_MODEL_META.map((m) => {
    const md = snapshot.models[m.key];
    const lastIdx = md.p50.length - 1;
    return {
      key: m.key,
      label: m.short,
      color: m.color,
      y: yOf(md.p50[lastIdx] ?? 0),
      active: focusKey === null || focusKey === m.key,
      pct: Math.round(md.successRate * 100),
    };
  }).sort((a, b) => a.y - b.y);

  const endLabels = rawEnds.reduce<Array<(typeof rawEnds)[number] & { yy: number }>>(
    (acc, item, idx) => {
      const prevY = idx === 0 ? -Infinity : acc[idx - 1].yy;
      const nudge = idx === 0 ? -7 : idx === rawEnds.length - 1 ? 8 : 0;
      const yy = Math.max(
        CHART.pad.t + 10,
        Math.min(CHART.pad.t + ph - 12, Math.max(item.y + nudge, prevY + 14)),
      );
      acc.push({ ...item, yy });
      return acc;
    },
    [],
  );

  const bins = bandModel.densityBins;
  const nSurvBins = Math.max(1, bins.length - 1);
  const maxSurvBin = Math.max(0.01, ...bins.slice(1));
  const binStepY = ph / Math.max(1, bins.length);
  const failFrac = bins[0] ?? 0;
  const binRange = (b: number): { lo: number; hi: number | null; label: string } => {
    if (b === 0) return { lo: 0, hi: 0, label: 'Depleted ($0)' };
    const loNorm = (b - 1) / nSurvBins;
    const hiNorm = b / nSurvBins;
    const lo = pivot * (Math.pow(10, loNorm * logDen) - 1);
    if (b === bins.length - 1) {
      return { lo, hi: null, label: `${fmtUsdShort(lo)}+` };
    }
    const hi = pivot * (Math.pow(10, hiNorm * logDen) - 1);
    return { lo, hi, label: `${fmtUsdShort(lo)}–${fmtUsdShort(hi)}` };
  };
  let peakBinIdx = 1;
  for (let b = 2; b < bins.length - 1; b++) {
    if ((bins[b] ?? 0) > (bins[peakBinIdx] ?? 0)) peakBinIdx = b;
  }
  const peakFrac = bins[peakBinIdx] ?? 0;
  const topBinIdx = bins.length - 1;
  const topFrac = bins[topBinIdx] ?? 0;
  const topLo = binRange(topBinIdx).lo;
  const failBarW = failFrac > 0.002 ? Math.max(4, Math.min(stripMaxW, failFrac * stripMaxW * 1.45)) : 0;
  const barWidthFor = (b: number, frac: number): number => {
    if (b === 0) return failBarW;
    return Math.max(2, (frac / maxSurvBin) * (stripMaxW * 0.88));
  };

  const handleSvgMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const svgX = ((e.clientX - rect.left) / rect.width) * CHART.W;
    if (svgX < CHART.pad.l || svgX > CHART.W - CHART.pad.r) {
      setHoverSnapIdx(null);
      return;
    }
    const t = (svgX - CHART.pad.l) / pw;
    const idx = Math.max(0, Math.min(years.length - 1, Math.round(t * (years.length - 1))));
    setHoverSnapIdx(idx);
  };

  const activeYear = hoverSnapIdx !== null ? years[hoverSnapIdx] : null;
  const scrubX = activeYear !== null ? xOf(activeYear) : 0;
  const pxX = (scrubX / CHART.W) * svgClientWidth;
  const flipLeft = activeYear !== null && activeYear > maxYr * 0.56;

  const tooltipRows =
    hoverSnapIdx !== null
      ? FOUR_MODEL_META.map((m) => {
          const md = snapshot.models[m.key];
          return {
            ...m,
            val: md.p50[hoverSnapIdx] ?? 0,
            rate: md.successRate,
          };
        }).sort((a, b) => b.val - a.val)
      : [];

  return (
    <div className={`wave-hero${computing ? ' is-computing' : ''}`}>
      <div className="model-strip" role="group" aria-label="Return model lenses">
        {FOUR_MODEL_META.map((m) => {
          const md = snapshot.models[m.key];
          const pct = Math.round(md.successRate * 100);
          const cap = cap90For(m.key);
          const isLocked = lockedModel === m.key;
          const isDimmed = focusKey !== null && focusKey !== m.key;
          return (
            <button
              key={m.key}
              type="button"
              className={`mcard${isLocked ? ' is-locked' : ''}${isDimmed ? ' is-dimmed' : ''}`}
              aria-pressed={isLocked}
              onMouseEnter={() => setHoverModel(m.key)}
              onMouseLeave={() => setHoverModel(null)}
              onClick={() => setLockedModel((cur) => (cur === m.key ? null : m.key))}
            >
              <div className="mcard__top">
                <span className="mcard__name">
                  <span className="mcard__dot" style={{ backgroundColor: m.color }} />
                  {m.label}
                </span>
                {isLocked ? (
                  <span className="data-label" style={{ fontSize: '10px', color: 'var(--navy)' }}>
                    LOCKED
                  </span>
                ) : null}
              </div>
              <div className={`mcard__rate data-label${pct >= 90 ? ' is-safe' : ''}`}>
                {pct}% <span className="mcard__funded">funded</span>
              </div>
              <div className="mcard__meta data-label">
                Yr-{Math.round(maxYr)} {fmtUsdShort(md.medianWealth)} · 90% {cap ? fmtUsd(cap) : '—'}
              </div>
            </button>
          );
        })}
      </div>

      <div className="wave-toolbar">
        <span className="wave-toolbar__hint">
          {computing ? (
            <span className="wave-status-pill" role="status">Recalculating 4 models…</span>
          ) : calibrating ? (
            <span className="wave-status-pill is-subtle" role="status">Refining 90% safe-spend floor…</span>
          ) : (
            'Hover curves to compare all 4 engines at any year · hover or click a model card above to isolate its range'
          )}
        </span>
        <label className="wave-ghost-toggle">
          <input
            type="checkbox"
            checked={showGhosts}
            onChange={(e) => setShowGhosts(e.currentTarget.checked)}
          />
          <span>Sample trajectories ({snapshot.ghostPaths.length})</span>
        </label>
      </div>

      <div className="wave-chart-stage">
        <svg
          ref={svgRef}
          className="wave-hero-svg"
          viewBox={`0 0 ${CHART.W} ${CHART.H}`}
          role="img"
          aria-label="Four-model Monte Carlo trajectory comparison"
          onMouseMove={handleSvgMouseMove}
          onMouseLeave={() => setHoverSnapIdx(null)}
        >
          {yTickValues.map((t) => {
            const yy = yOf(t);
            const isZero = t === 0;
            return (
              <g key={t}>
                <line
                  x1={CHART.pad.l}
                  x2={CHART.W - CHART.pad.r}
                  y1={yy}
                  y2={yy}
                  stroke={isZero ? 'rgba(19, 34, 48, 0.28)' : 'rgba(19, 34, 48, 0.055)'}
                  strokeWidth={isZero ? 1.1 : 1}
                />
                <text x={CHART.pad.l - 8} y={yy + 3.5} textAnchor="end" className="wave-axis-text">
                  {t === 0 ? '$0' : fmtUsdShort(t)}
                </text>
              </g>
            );
          })}

          {xTicks.map((yr) => (
            <text
              key={yr}
              x={xOf(yr)}
              y={CHART.H - 8}
              textAnchor="middle"
              className="wave-axis-text"
            >
              Yr {yr}
            </text>
          ))}

          {/* Ultra-quiet monochrome simulated sample paths */}
          {showGhosts ? (
            <g pointerEvents="none">
              {snapshot.ghostPaths.map((arr, idx) => {
                const pts: string[] = [];
                for (let s = 0; s < arr.length; s++) {
                  const w = arr[s] ?? 0;
                  pts.push(`${xOf(years[s]).toFixed(1)},${yOf(w).toFixed(1)}`);
                  if (w <= 1 && s > 0) break;
                }
                return (
                  <polyline
                    key={idx}
                    points={pts.join(' ')}
                    fill="none"
                    stroke="#64748b"
                    strokeWidth={0.65}
                    strokeOpacity={0.09}
                  />
                );
              })}
            </g>
          ) : null}

          {/* Focused model interquartile corridor */}
          <polygon
            className="plot-band"
            points={[...bandUpperPts, ...bandLowerPts].join(' ')}
            fill={bandColor}
            fillOpacity={0.085}
            pointerEvents="none"
          />

          {/* Four Observable-Plot median lines */}
          <g pointerEvents="none">
            {FOUR_MODEL_META.map((m) => {
              const md = snapshot.models[m.key];
              const pts = md.p50.map((v, s) => `${xOf(years[s]).toFixed(1)},${yOf(v).toFixed(1)}`).join(' ');
              const strokeOpacity = focusKey === null ? 0.92 : focusKey === m.key ? 1 : 0.16;
              const strokeWidth = focusKey === m.key ? 2.1 : 1.65;
              return (
                <polyline
                  key={m.key}
                  className="plot-line"
                  points={pts}
                  stroke={m.color}
                  strokeWidth={strokeWidth}
                  strokeOpacity={strokeOpacity}
                />
              );
            })}
          </g>

          {/* End labels with paper knockout halo */}
          <g pointerEvents="none">
            {endLabels.map((lbl) => (
              <text
                key={lbl.key}
                x={xOf(maxYr) - 6}
                y={lbl.yy + 3}
                textAnchor="end"
                fill={lbl.color}
                opacity={lbl.active ? 0.95 : 0.22}
                className="wave-end-label"
              >
                {lbl.label} {lbl.pct}%
              </text>
            ))}
          </g>

          {/* Right-margin Year-30 ending wealth histogram (separate scale for $0 vs surviving paths) */}
          <line
            x1={stripLeft}
            x2={stripLeft}
            y1={CHART.pad.t}
            y2={CHART.pad.t + ph}
            stroke="rgba(19, 34, 48, 0.14)"
            strokeWidth={1}
          />
          <text x={stripLeft} y={CHART.pad.t - 13} className="wave-density-caption">
            Yr-{Math.round(maxYr)} Ending Wealth
          </text>
          <text x={stripLeft} y={CHART.pad.t - 3} className="wave-axis-text" style={{ fontSize: '9px' }}>
            {FOUR_MODEL_META.find((m) => m.key === bandKey)?.short ?? 'Boot'} · hover bars
          </text>
          <g>
            {bins.map((frac, b) => {
              if (frac <= 0.002) return null;
              const bw = barWidthFor(b, frac);
              const yy = b === 0 ? yOf(0) - 5 : CHART.pad.t + ph - (b + 0.85) * binStepY;
              const isHover = hoverBin === b;
              const fill =
                b === 0
                  ? isHover
                    ? 'rgba(184, 66, 42, 0.82)'
                    : 'rgba(184, 66, 42, 0.56)'
                  : isHover
                    ? 'rgba(36, 87, 138, 0.72)'
                    : b === peakBinIdx
                      ? 'rgba(36, 87, 138, 0.48)'
                      : 'rgba(36, 87, 138, 0.28)';
              const rng = binRange(b);
              return (
                <rect
                  key={b}
                  x={stripLeft}
                  y={yy}
                  width={bw}
                  height={b === 0 ? 6 : 5.5}
                  rx={1.5}
                  fill={fill}
                  style={{ cursor: 'crosshair' }}
                  onMouseEnter={() => setHoverBin(b)}
                  onMouseLeave={() => setHoverBin(null)}
                >
                  <title>{`${rng.label}: ${(frac * 100).toFixed(1)}% of paths`}</title>
                </rect>
              );
            })}
            {topFrac > 0.005 ? (
              <text
                x={stripLeft + barWidthFor(topBinIdx, topFrac) + 5}
                y={CHART.pad.t + ph - (topBinIdx + 0.85) * binStepY + 5}
                className="wave-axis-text"
                style={{ fontSize: '9px' }}
              >
                {`${Math.round(topFrac * 100)}% ${fmtUsdShort(topLo)}+`}
              </text>
            ) : null}
            {peakFrac > 0.01 && peakBinIdx > 1 && peakBinIdx < topBinIdx - 1 ? (
              <text
                x={stripLeft + barWidthFor(peakBinIdx, peakFrac) + 5}
                y={CHART.pad.t + ph - (peakBinIdx + 0.85) * binStepY + 5}
                className="wave-axis-text"
                style={{ fontSize: '9px', fill: '#24578a', fontWeight: 600 }}
              >
                {`peak ${Math.round(peakFrac * 100)}%`}
              </text>
            ) : null}
            <text
              x={failFrac > 0.005 ? stripLeft + failBarW + 5 : stripLeft + 4}
              y={yOf(0) + 1}
              fill={failFrac > 0.005 ? '#b8422a' : '#1f6449'}
              className="wave-density-fail"
            >
              {Math.round(failFrac * 100)}% ran out ($0)
            </text>
          </g>

          {/* Observable pointerX vertical hairline & 4 hollow ring markers */}
          {hoverSnapIdx !== null ? (
            <g pointerEvents="none">
              <line
                x1={scrubX}
                x2={scrubX}
                y1={CHART.pad.t}
                y2={CHART.pad.t + ph}
                stroke="rgba(19, 34, 48, 0.24)"
                strokeWidth={1}
              />
              {FOUR_MODEL_META.map((m) => {
                const v = snapshot.models[m.key].p50[hoverSnapIdx] ?? 0;
                return (
                  <circle
                    key={m.key}
                    cx={scrubX}
                    cy={yOf(v)}
                    r={3.4}
                    fill="#ffffff"
                    stroke={m.color}
                    strokeWidth={1.6}
                  />
                );
              })}
            </g>
          ) : null}
        </svg>

        {hoverBin !== null && (bins[hoverBin] ?? 0) > 0 ? (
          <div
            className="wave-tooltip"
            style={{
              left: 'auto',
              right: '214px',
              top: '22px',
            }}
          >
            <div className="wave-tooltip__yr data-label">
              YR-{Math.round(maxYr)} OUTCOME · {FOUR_MODEL_META.find((m) => m.key === bandKey)?.short?.toUpperCase() ?? 'BOOT'}
            </div>
            <div className="wave-tooltip__row">
              <span className="wave-tooltip__label">{binRange(hoverBin).label}</span>
              <span className="wave-tooltip__val data-label">
                {((bins[hoverBin] ?? 0) * 100).toFixed(1)}% of paths
              </span>
            </div>
          </div>
        ) : hoverSnapIdx !== null && activeYear !== null ? (
          <div
            className="wave-tooltip"
            style={
              flipLeft
                ? { left: 'auto', right: `${Math.max(12, svgClientWidth - pxX + 16)}px` }
                : { right: 'auto', left: `${pxX + 16}px` }
            }
          >
            <div className="wave-tooltip__yr data-label">
              YEAR {Math.round(activeYear)} · MEDIAN PROJECTION
            </div>
            {tooltipRows.map((r) => (
              <div key={r.key} className="wave-tooltip__row">
                <span className="wave-tooltip__label">
                  <span className="wave-tooltip__swatch" style={{ backgroundColor: r.color }} />
                  {r.short} ({Math.round(r.rate * 100)}%)
                </span>
                <span className="wave-tooltip__val data-label">{fmtUsdShort(r.val)}</span>
              </div>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}
