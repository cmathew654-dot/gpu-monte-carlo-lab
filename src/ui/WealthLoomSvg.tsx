import * as React from 'react';
import type { SnapshotStats } from '../store/simStore';
import type { StratifiedFuture } from '../sim/visuals/visualAnalytics';

export interface WealthLoomSvgProps {
  futures: readonly StratifiedFuture[];
  snapshotStats: SnapshotStats | null;
  horizonYears: number;
  initialWealth: number;
  selectedSnapIndex: number;
  onSelectSnapIndex: (index: number) => void;
  playEpoch: number;
  activeRank: number | null;
  pinnedRank: number | null;
  onHoverFuture: (future: StratifiedFuture | null) => void;
  onTogglePinFuture: (future: StratifiedFuture | null) => void;
}

interface CoordPt {
  yr: number;
  x: number;
  y: number;
}

interface PathGeom {
  future: StratifiedFuture;
  coords: CoordPt[];
  pointsStr: string;
  endX: number;
  endY: number;
  endYr: number;
  color: string;
}

interface DotItem {
  future: StratifiedFuture;
  cx: number;
  cy: number;
  r: number;
  color: string;
}

function fmtUsdShort(dollars: number): string {
  if (!Number.isFinite(dollars) || dollars <= 0) return '$0';
  if (dollars >= 1_000_000_000) return `$${(dollars / 1_000_000_000).toFixed(1)}B`;
  if (dollars >= 1_000_000) {
    const m = dollars / 1_000_000;
    return `$${m.toFixed(m >= 10 ? 1 : 2)}M`.replace(/\.00M$/, 'M');
  }
  if (dollars >= 1_000) return `$${Math.round(dollars / 1_000)}K`;
  return `$${Math.round(dollars)}`;
}

function colorForFuture(f: StratifiedFuture, initialWealth: number): string {
  if (f.failed || f.endingWealth <= 1) return '#b8422a';
  const base = Math.max(100_000, initialWealth);
  if (f.endingWealth >= base * 5) return '#1f6449';
  if (f.endingWealth >= base) return '#24578a';
  return '#4f7da6';
}

function yAtCursorYear(geom: PathGeom, yr: number): number | null {
  const { coords, future, endYr } = geom;
  if (coords.length === 0) return null;
  if (future.failed && yr > endYr + 0.4) return null;
  if (yr <= coords[0].yr) return coords[0].y;
  for (let i = 0; i < coords.length - 1; i++) {
    const a = coords[i];
    const b = coords[i + 1];
    if (yr >= a.yr && yr <= b.yr) {
      const span = b.yr - a.yr;
      if (span <= 0) return b.y;
      const t = (yr - a.yr) / span;
      return a.y + (b.y - a.y) * t;
    }
  }
  return coords[coords.length - 1].y;
}

export function WealthLoomSvg({
  futures,
  snapshotStats,
  horizonYears,
  initialWealth,
  selectedSnapIndex,
  onSelectSnapIndex,
  playEpoch,
  activeRank,
  pinnedRank,
  onHoverFuture,
  onTogglePinFuture,
}: WealthLoomSvgProps) {
  const width = 680;
  const height = 248;
  const pad = { top: 24, right: 148, bottom: 28, left: 68 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;
  const dotRegionStart = width - pad.right;

  const base = Math.max(100_000, initialWealth);
  const pivot = base * 0.18;
  let peakVal = base * 25;
  for (const f of futures) {
    for (const w of f.snapWealth) {
      if (w > peakVal) peakVal = w;
    }
  }
  const maxV = Math.max(base * 25, peakVal * 1.05);
  const logDen = Math.log10(1 + maxV / pivot);
  const yOf = (val: number) => {
    const norm = Math.min(1, Math.max(0, Math.log10(1 + Math.max(0, val) / pivot) / logDen));
    return pad.top + plotH - norm * plotH;
  };
  const xOf = (yr: number) =>
    pad.left + (Math.max(0, Math.min(horizonYears, yr)) / Math.max(1, horizonYears)) * plotW;

  const yTicks = React.useMemo(() => {
    const candidates = [0, Math.round(base * 0.25), base, base * 5, base * 25];
    if (maxV > base * 40) candidates.push(base * 50);
    return candidates.filter((v, i, arr) => i === 0 || v > arr[i - 1]);
  }, [base, maxV]);

  const snapCount = snapshotStats?.snapCount ?? (futures[0]?.years.length || 2);
  const stride =
    snapshotStats?.snapStrideMonths ??
    Math.max(1, Math.round((horizonYears * 12) / Math.max(1, snapCount - 1)));
  const selectedYear =
    futures[0]?.years[Math.min(futures[0].years.length - 1, selectedSnapIndex)] ??
    Math.min(horizonYears, (selectedSnapIndex * stride) / 12);

  // Precompute polyline geometry & coordinates for zero-flicker nearest-curve hit testing
  const pathGeoms = React.useMemo<PathGeom[]>(() => {
    return futures.map((f) => {
      const coords: CoordPt[] = [];
      for (let s = 0; s < f.years.length; s++) {
        const w = f.snapWealth[s] ?? 0;
        if (w <= 1 && s > 0) {
          const failYr = f.failureYear !== null ? Math.min(f.years[s], f.failureYear) : f.years[s];
          coords.push({ yr: failYr, x: xOf(failYr), y: yOf(0) });
          break;
        }
        coords.push({ yr: f.years[s], x: xOf(f.years[s]), y: yOf(w) });
      }
      const last = coords[coords.length - 1] ?? { yr: 0, x: pad.left, y: yOf(initialWealth) };
      return {
        future: f,
        coords,
        pointsStr: coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' '),
        endX: last.x,
        endY: last.y,
        endYr: last.yr,
        color: colorForFuture(f, initialWealth),
      };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [futures, horizonYears, initialWealth, maxV, pivot]);

  // Precompute non-overlapping Wilkinson dotplot positions + tier cluster percentages
  const { dotItems, dotByRank, tierStats } = React.useMemo(() => {
    const binStep = 8.5;
    const dotR = 2.3;
    const stepX = 5.4;
    const maxPerRow = 16;
    const bucketCounts = new Map<number, number>();
    const items: DotItem[] = [];
    const byRank = new Map<number, DotItem>();

    let surgeCount = 0;
    let surgeCySum = 0;
    let stayCount = 0;
    let stayCySum = 0;
    let failCount = 0;
    let failCySum = 0;

    for (const f of futures) {
      const yy = yOf(f.failed ? 0 : f.endingWealth);
      const bucketY = Math.round(yy / binStep) * binStep;
      const stackIdx = bucketCounts.get(bucketY) ?? 0;
      bucketCounts.set(bucketY, stackIdx + 1);
      const col = stackIdx % maxPerRow;
      const row = Math.floor(stackIdx / maxPerRow);
      const cx = dotRegionStart + 10 + col * stepX;
      const cyOffset = bucketY > pad.top + plotH * 0.5 ? -row * stepX : row * stepX;
      const cy = Math.max(pad.top + 8, Math.min(pad.top + plotH, bucketY + cyOffset));
      const color = colorForFuture(f, initialWealth);
      const item: DotItem = { future: f, cx, cy, r: dotR, color };
      items.push(item);
      byRank.set(f.rank, item);

      if (f.failed || f.endingWealth <= 1) {
        failCount += 1;
        failCySum += cy;
      } else if (f.endingWealth >= base * 5) {
        surgeCount += 1;
        surgeCySum += cy;
      } else {
        stayCount += 1;
        stayCySum += cy;
      }
    }

    const tiers = [
      surgeCount > 0
        ? { id: 'surge', count: surgeCount, cy: surgeCySum / surgeCount, color: '#1f6449' }
        : null,
      stayCount > 0
        ? { id: 'stay', count: stayCount, cy: stayCySum / stayCount, color: '#24578a' }
        : null,
      failCount > 0
        ? { id: 'fail', count: failCount, cy: failCySum / failCount, color: '#b8422a' }
        : null,
    ].filter((x): x is { id: string; count: number; cy: number; color: string } => x !== null);

    // Ensure at least 14px vertical separation between tier labels
    for (let i = 1; i < tiers.length; i++) {
      if (tiers[i].cy - tiers[i - 1].cy < 14) {
        tiers[i].cy = Math.min(pad.top + plotH, tiers[i - 1].cy + 14);
      }
    }

    return { dotItems: items, dotByRank: byRank, tierStats: tiers };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [futures, initialWealth, maxV, pivot, base]);

  // Soft Monte Carlo P25-P75 reference corridor polygon + crisp P50 gold spine
  const { iqrPolygonPoints, p50Points } = React.useMemo(() => {
    if (snapshotStats && snapshotStats.quantiles.length >= snapshotStats.snapCount * 5) {
      const upperPts: string[] = [];
      const lowerPts: string[] = [];
      const p50Arr: string[] = [];
      for (let s = 0; s < snapshotStats.snapCount; s++) {
        const yr =
          s === snapshotStats.snapCount - 1
            ? horizonYears
            : Math.min(horizonYears, (s * snapshotStats.snapStrideMonths) / 12);
        const xx = xOf(yr).toFixed(1);
        const p25v = snapshotStats.quantiles[s * 5 + 1] ?? 0;
        const p50v = snapshotStats.quantiles[s * 5 + 2] ?? 0;
        const p75v = snapshotStats.quantiles[s * 5 + 3] ?? 0;
        upperPts.push(`${xx},${yOf(p75v).toFixed(1)}`);
        lowerPts.unshift(`${xx},${yOf(p25v).toFixed(1)}`);
        p50Arr.push(`${xx},${yOf(p50v).toFixed(1)}`);
      }
      return {
        iqrPolygonPoints: [...upperPts, ...lowerPts].join(' '),
        p50Points: p50Arr.join(' '),
      };
    }

    const years = futures[0]?.years ?? [];
    const p50Arr = years.map((yr, s) => {
      const vals = futures.map((f) => f.snapWealth[s] ?? 0).sort((a, b) => a - b);
      const mid = vals[Math.floor(vals.length / 2)] ?? 0;
      return `${xOf(yr).toFixed(1)},${yOf(mid).toFixed(1)}`;
    });
    return { iqrPolygonPoints: '', p50Points: p50Arr.join(' ') };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snapshotStats, futures, horizonYears, maxV, pivot]);

  const geomByRank = React.useMemo(() => {
    const map = new Map<number, PathGeom>();
    for (const g of pathGeoms) map.set(g.future.rank, g);
    return map;
  }, [pathGeoms]);

  const toSvgCoords = (e: React.MouseEvent<SVGSVGElement>): { svgX: number; svgY: number } | null => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    return {
      svgX: ((e.clientX - rect.left) / rect.width) * width,
      svgY: ((e.clientY - rect.top) / rect.height) * height,
    };
  };

  const findNearestDot = (svgX: number, svgY: number, maxDist: number): DotItem | null => {
    let best: DotItem | null = null;
    let bestD = maxDist;
    for (const item of dotItems) {
      const d = Math.hypot(svgX - item.cx, svgY - item.cy);
      if (d <= bestD) {
        bestD = d;
        best = item;
      }
    }
    return best;
  };

  const findNearestPath = (svgX: number, svgY: number, maxVertDist: number): PathGeom | null => {
    const cursorYr = ((svgX - pad.left) / plotW) * horizonYears;

    // 16px sticky hysteresis bonus for the currently active path so crossing lines stay steady
    if (activeRank !== null) {
      const current = geomByRank.get(activeRank);
      if (current) {
        const cy = yAtCursorYear(current, cursorYr);
        if (cy !== null && Math.abs(svgY - cy) <= 16) {
          return current;
        }
      }
    }

    let best: PathGeom | null = null;
    let bestD = maxVertDist;
    for (const g of pathGeoms) {
      const cy = yAtCursorYear(g, cursorYr);
      if (cy === null) continue;
      const d = Math.abs(svgY - cy);
      if (d <= bestD) {
        bestD = d;
        best = g;
      }
    }
    return best;
  };

  const handleSvgMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    // When locked to a specific future, keep pointer calm so user can trace curve to dot effortlessly
    if (pinnedRank !== null) return;
    const pt = toSvgCoords(e);
    if (!pt) return;

    if (pt.svgX >= dotRegionStart - 2) {
      const dot = findNearestDot(pt.svgX, pt.svgY, 16);
      onHoverFuture(dot ? dot.future : null);
      return;
    }

    if (pt.svgX >= pad.left && pt.svgX < dotRegionStart - 2 && pt.svgY >= pad.top - 6 && pt.svgY <= pad.top + plotH + 8) {
      const hit = findNearestPath(pt.svgX, pt.svgY, 10);
      onHoverFuture(hit ? hit.future : null);
      return;
    }

    onHoverFuture(null);
  };

  const handleSvgClick = (e: React.MouseEvent<SVGSVGElement>) => {
    const pt = toSvgCoords(e);
    if (!pt) return;

    if (pt.svgX >= dotRegionStart - 2) {
      const dot = findNearestDot(pt.svgX, pt.svgY, 18);
      if (dot) {
        onTogglePinFuture(pinnedRank === dot.future.rank ? null : dot.future);
      } else if (pinnedRank !== null) {
        onTogglePinFuture(null);
      }
      return;
    }

    if (pt.svgX >= pad.left && pt.svgX < dotRegionStart - 2) {
      const hit = findNearestPath(pt.svgX, pt.svgY, 12);
      if (pinnedRank !== null) {
        if (!hit || hit.future.rank === pinnedRank) {
          onTogglePinFuture(null);
        } else {
          onTogglePinFuture(hit.future);
        }
        return;
      }

      if (hit) {
        onTogglePinFuture(hit.future);
        return;
      }

      // Clicked open canvas with no locked curve: scrub year cursor
      const t = (pt.svgX - pad.left) / plotW;
      const nextIdx = Math.max(0, Math.min(snapCount - 1, Math.round(t * (snapCount - 1))));
      onSelectSnapIndex(nextIdx);
    }
  };

  const xTicks = React.useMemo(() => {
    const out: number[] = [];
    const step = horizonYears <= 15 ? 3 : 5;
    for (let yr = 0; yr <= horizonYears; yr += step) out.push(yr);
    if (out[out.length - 1] !== horizonYears) out.push(horizonYears);
    return out;
  }, [horizonYears]);

  const activeGeom = activeRank !== null ? geomByRank.get(activeRank) ?? null : null;
  const activeDot = activeRank !== null ? dotByRank.get(activeRank) ?? null : null;

  return (
    <svg
      key={playEpoch}
      className="chart-svg loom-svg"
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label="100 stratified portfolio trajectories with right-margin outcome dotplot"
      onMouseMove={handleSvgMouseMove}
      onClick={handleSvgClick}
      onMouseLeave={() => {
        if (pinnedRank === null) onHoverFuture(null);
      }}
    >
      {/* Horizontal grid & zero baseline */}
      {yTicks.map((t) => {
        const yy = yOf(t);
        const isZero = t === 0;
        return (
          <g key={t}>
            <line
              x1={pad.left}
              x2={dotRegionStart}
              y1={yy}
              y2={yy}
              stroke={isZero ? '#162a3a' : '#e4ded2'}
              strokeWidth={isZero ? 1.25 : 0.9}
              strokeDasharray={isZero ? undefined : '2 3'}
            />
            <text
              x={pad.left - 8}
              y={yy + 3.5}
              textAnchor="end"
              className="chart-axis-text"
            >
              {fmtUsdShort(t)}
            </text>
          </g>
        );
      })}

      {/* Soft P25-P75 Monte Carlo middle-50% reference corridor */}
      {iqrPolygonPoints ? (
        <polygon
          points={iqrPolygonPoints}
          fill="rgba(36, 87, 138, 0.085)"
          pointerEvents="none"
        />
      ) : null}

      {/* 100 real stratified trajectories (pointerEvents=none for zero-flicker unified hit testing) */}
      <g className="loom-paths-layer" pointerEvents="none">
        {pathGeoms.map((g, idx) => {
          const isActive = activeRank === g.future.rank;
          const dimmed = activeRank !== null && !isActive;
          return (
            <polyline
              key={g.future.rank}
              points={g.pointsStr}
              fill="none"
              stroke={g.color}
              strokeWidth={g.future.failed ? 1.0 : 0.85}
              strokeOpacity={dimmed ? 0.14 : g.future.failed ? 0.44 : 0.32}
              className={`loom-path${playEpoch > 0 ? ' is-dropping' : ''}`}
              style={
                playEpoch > 0
                  ? { animationDelay: `${Math.min(480, idx * 4)}ms` }
                  : undefined
              }
            />
          );
        })}
      </g>

      {/* Selected year inspection cursor */}
      <line
        x1={xOf(selectedYear)}
        x2={xOf(selectedYear)}
        y1={pad.top}
        y2={pad.top + plotH}
        stroke="#162a3a"
        strokeWidth={1}
        strokeDasharray="3 3"
        opacity={0.45}
        pointerEvents="none"
      />

      {/* Crisp median P50 gold spine */}
      {p50Points ? (
        <polyline
          points={p50Points}
          fill="none"
          stroke="#d4a84b"
          strokeWidth={2.5}
          pointerEvents="none"
        />
      ) : null}

      {/* Right-margin Wilkinson Quantile Dotplot (1 dot = 1% outcome) */}
      <g className="loom-dots-layer" pointerEvents="none">
        <text
          x={dotRegionStart + 10}
          y={pad.top - 11}
          className="loom-dotplot-head"
        >
          Yr-{horizonYears} outcomes
        </text>
        <text
          x={dotRegionStart + 10}
          y={pad.top}
          className="loom-dotplot-caption"
        >
          1 dot = 1% · click to lock
        </text>

        {tierStats.map((t) => (
          <text
            key={t.id}
            x={width - 4}
            y={t.cy + 3}
            textAnchor="end"
            className="loom-tier-pct"
            fill={t.color}
          >
            {t.count}%
          </text>
        ))}

        {dotItems.map(({ future, cx, cy, r, color }) => {
          const isActive = activeRank === future.rank;
          const dimmed = activeRank !== null && !isActive;
          return (
            <circle
              key={future.rank}
              cx={cx}
              cy={cy}
              r={isActive ? 2.8 : r}
              fill={color}
              fillOpacity={dimmed ? 0.28 : 1}
              stroke="#ffffff"
              strokeWidth={0.45}
              className={`loom-dot${isActive ? ' is-hovered' : ''}`}
            />
          );
        })}
      </g>

      {/* Spotlight overlay: crisp halo curve + dashed endpoint->dot bridge + clean precision ring */}
      {activeGeom ? (
        <g className="loom-spotlight" pointerEvents="none">
          {activeDot ? (
            <line
              x1={activeGeom.endX}
              y1={activeGeom.endY}
              x2={activeDot.cx}
              y2={activeDot.cy}
              stroke={activeGeom.color}
              strokeWidth={1.2}
              strokeDasharray="3 2"
              opacity={0.78}
            />
          ) : null}
          <polyline
            points={activeGeom.pointsStr}
            fill="none"
            stroke="#ffffff"
            strokeWidth={4.4}
            strokeOpacity={0.9}
          />
          <polyline
            points={activeGeom.pointsStr}
            fill="none"
            stroke={activeGeom.color}
            strokeWidth={2.4}
          />
          <circle
            cx={activeGeom.endX}
            cy={activeGeom.endY}
            r={3.5}
            fill={activeGeom.color}
            stroke="#ffffff"
            strokeWidth={1.3}
          />
          {activeDot ? (
            <circle
              cx={activeDot.cx}
              cy={activeDot.cy}
              r={4.2}
              fill="none"
              stroke="#162a3a"
              strokeWidth={1.35}
            />
          ) : null}
        </g>
      ) : null}

      {/* X-axis horizon ticks */}
      {xTicks.map((yr) => (
        <text
          key={yr}
          x={xOf(yr)}
          y={height - 8}
          textAnchor="middle"
          className="chart-axis-text"
        >
          Yr {yr}
        </text>
      ))}
    </svg>
  );
}
