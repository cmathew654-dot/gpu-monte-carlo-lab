import { GAUNTLET_CSS_COLORS } from '../sim/gauntlet/palette';
import { useGauntletStore } from '../store/gauntletStore';
import { useSimStore } from '../store/simStore';
import { fmtUSDCompact } from './format';

export function GauntletTrajectoryChart({
  selectedCohortId = null,
}: {
  selectedCohortId?: string | null;
} = {}) {
  const snapshot = useGauntletStore((s) => s.snapshot);
  const horizonYears = useSimStore((s) => s.committedParams.horizonYears);
  const initialWealth = useSimStore((s) => s.committedParams.initialWealth);

  if (!snapshot) return null;

  const cohorts = snapshot.result.cohorts;
  const width = 900;
  const height = 270;
  const pad = { top: 20, right: 24, bottom: 32, left: 68 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  let maxWealth = Math.max(initialWealth * 1.5, 500_000);
  for (const c of cohorts) {
    for (const w of c.wealthPath) {
      if (w > maxWealth) maxWealth = w;
    }
  }

  const pivot = Math.max(50_000, Math.min(250_000, Math.max(initialWealth, 200_000) * 0.2));
  const mapVal = (v: number) => Math.log10(1 + Math.max(0, v) / pivot);
  const maxMapped = Math.max(mapVal(maxWealth), 1e-6);

  const xForMonth = (m: number) => pad.left + (m / (horizonYears * 12)) * plotW;
  const yForVal = (v: number) => pad.top + plotH - (mapVal(v) / maxMapped) * plotH;

  const yTicks = [0, 250_000, 500_000, 1_000_000, 2_500_000, 5_000_000, 10_000_000, 25_000_000]
    .filter((t) => t <= maxWealth * 1.05);
  const filteredYTicks: number[] = [];
  let lastY = Infinity;
  for (const t of yTicks) {
    const ty = yForVal(t);
    if (lastY - ty >= 26 || t === 0) {
      filteredYTicks.push(t);
      lastY = ty;
    }
  }

  const xStep = horizonYears <= 15 ? 3 : horizonYears <= 30 ? 5 : 10;
  const xTicks: number[] = [0];
  for (let yr = xStep; yr < horizonYears; yr += xStep) xTicks.push(yr);
  if (xTicks[xTicks.length - 1] !== horizonYears) xTicks.push(horizonYears);

  return (
    <section className="chart-card gauntlet-trajectory-card" aria-label="Historical cohort wealth trajectories">
      <div className="chart-card__header">
        <div>
          <h3 className="chart-card__title">Historical cohort wealth paths (real $)</h3>
          <p className="chart-card__subtitle">
            Observed monthly real total return replay from retirement start through depletion or horizon
          </p>
        </div>
        <div className="chart-legend">
          {cohorts.map((c, idx) => (
            <span key={c.cohortId} className="chart-legend__item">
              <span
                className="chart-legend__dot"
                style={{ background: GAUNTLET_CSS_COLORS[idx] }}
              />
              {c.cohort.startDate.slice(0, 4)}
            </span>
          ))}
        </div>
      </div>

      <div className="chart-svg-wrap">
        <svg
          className="chart-svg"
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label="Six historical cohort wealth paths"
        >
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
                <text x={pad.left - 8} y={y + 3.5} textAnchor="end" className="chart-axis-text">
                  {tick === 0 ? '$0' : fmtUSDCompact(tick)}
                </text>
              </g>
            );
          })}

          {xTicks.map((yr) => {
            const x = xForMonth(yr * 12);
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
                <text x={x} y={height - 10} textAnchor="middle" className="chart-axis-text">
                  {yr === 0 ? '0y' : `${yr}y`}
                </text>
              </g>
            );
          })}

          {cohorts.map((cohort, idx) => {
            const color = GAUNTLET_CSS_COLORS[idx];
            const isSpotlight =
              selectedCohortId === null || selectedCohortId === cohort.cohortId;
            const pts: string[] = [];
            const last = cohort.wealthPath.length - 1;
            for (let m = 0; m <= last; m++) {
              if (m === 0 || m === last || m % 3 === 0) {
                pts.push(`${pts.length === 0 ? 'M' : 'L'}${xForMonth(m).toFixed(1)},${yForVal(cohort.wealthPath[m]).toFixed(1)}`);
              }
            }
            const endX = xForMonth(last);
            const endY = yForVal(cohort.wealthPath[last]);
            const yearShort = cohort.cohort.startDate.slice(0, 4);
            const showEndLabel =
              selectedCohortId === cohort.cohortId ||
              (selectedCohortId === null && !cohort.failed);
            return (
              <g key={cohort.cohortId} opacity={isSpotlight ? 1 : 0.22}>
                <path
                  d={pts.join(' ')}
                  fill="none"
                  stroke={color}
                  strokeWidth={selectedCohortId === cohort.cohortId ? 2.8 : 2}
                />
                <circle
                  cx={endX}
                  cy={endY}
                  r={3.8}
                  fill={cohort.failed ? '#b8422a' : color}
                  stroke="#ffffff"
                  strokeWidth={1.3}
                >
                  <title>{`${cohort.cohort.label}: ${fmtUSDCompact(cohort.endingWealth)}`}</title>
                </circle>
                {showEndLabel && (
                  <text
                    x={Math.min(width - pad.right - 6, endX + 7)}
                    y={Math.max(pad.top + 12, endY - (cohort.failed ? 8 : -4))}
                    textAnchor={endX > width - pad.right - 90 ? 'end' : 'start'}
                    className="chart-axis-text"
                    style={{ fill: color, fontWeight: 700 }}
                  >
                    {yearShort} · {fmtUSDCompact(cohort.endingWealth)}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>
    </section>
  );
}
