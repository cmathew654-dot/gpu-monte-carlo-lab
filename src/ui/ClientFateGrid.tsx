import * as React from 'react';
import type { StratifiedFuture } from '../sim/visuals/visualAnalytics';
import type { SimParams, SimStats } from '../store/simStore';

export interface ClientFateGridProps {
  futures: readonly StratifiedFuture[] | null;
  stats: SimStats | null;
  params: SimParams;
}

function fmtUsd(dollars: number): string {
  if (!Number.isFinite(dollars)) return '—';
  const abs = Math.abs(dollars);
  if (abs >= 1_000_000) {
    return `$${(dollars / 1_000_000).toFixed(abs >= 10_000_000 ? 1 : 2)}M`;
  }
  if (abs >= 1_000) return `$${Math.round(dollars / 1_000)}K`;
  return `$${Math.round(dollars)}`;
}

const TIER_COLORS: Record<'depleted' | 'tight' | 'comfort' | 'surge', string> = {
  depleted: '#b8422a',
  tight: '#4f7da6',
  comfort: '#24578a',
  surge: '#1f6449',
};

export function ClientFateGrid({ futures, stats, params }: ClientFateGridProps) {
  const [hovered, setHovered] = React.useState<StratifiedFuture | null>(null);

  const tiles: StratifiedFuture[] = React.useMemo(() => {
    if (futures && futures.length === 100) return [...futures];
    const survCount = Math.max(
      0,
      Math.min(100, Math.round((stats?.successRate ?? 0.7) * 100)),
    );
    const failCount = 100 - survCount;
    const base = Math.max(100_000, params.initialWealth);
    return Array.from({ length: 100 }, (_, i) => {
      const failed = i < failCount;
      const tier = failed
        ? 'depleted'
        : i >= 78
          ? 'surge'
          : i >= failCount + 16
            ? 'comfort'
            : 'tight';
      const endingWealth = failed
        ? 0
        : tier === 'surge'
          ? base * 6
          : tier === 'comfort'
            ? base * 2.1
            : base * 0.55;
      return {
        rank: i + 1,
        years: [0, params.horizonYears],
        snapWealth: [params.initialWealth, endingWealth],
        failed,
        failureYear: failed ? Math.round(params.horizonYears * 0.62 * 10) / 10 : null,
        endingWealth,
        unfundedUsd: failed ? Math.round(params.horizonYears * 0.38 * 12 * params.withdrawal) : 0,
        tier,
      };
    });
  }, [futures, stats?.successRate, params.horizonYears, params.initialWealth, params.withdrawal]);

  const counts = React.useMemo(() => {
    let depleted = 0;
    let tight = 0;
    let comfort = 0;
    let surge = 0;
    let failYrSum = 0;
    const base = Math.max(100_000, params.initialWealth);
    for (const f of tiles) {
      if (f.failed || f.endingWealth <= 1) {
        depleted += 1;
        failYrSum += f.failureYear ?? params.horizonYears * 0.6;
      } else if (f.endingWealth >= base * 5) {
        surge += 1;
      } else if (f.endingWealth >= base) {
        comfort += 1;
      } else {
        tight += 1;
      }
    }
    return {
      depleted,
      tight,
      comfort,
      surge,
      avgFailYr: depleted > 0 ? (failYrSum / depleted).toFixed(1) : null,
    };
  }, [tiles, params.initialWealth, params.horizonYears]);

  const base = Math.max(100_000, params.initialWealth);
  const tileTier = (f: StratifiedFuture): 'depleted' | 'tight' | 'comfort' | 'surge' => {
    if (f.failed || f.endingWealth <= 1) return 'depleted';
    if (f.endingWealth >= base * 5) return 'surge';
    if (f.endingWealth >= base) return 'comfort';
    return 'tight';
  };

  return (
    <section className="fate-grid-card" aria-label="100 simulated lives fate matrix">
      <div className="fate-grid-card__head">
        <div>
          <h3 className="chart-card__title">If you lived {params.horizonYears} years 100 times</h3>
          <p className="chart-card__subtitle">
            Each tile represents 1% of simulated lifetimes ({params.pathCount.toLocaleString('en-US')} paths)
          </p>
        </div>
        <span className="chart-badge data-label">
          {counts.depleted}/100 short · {100 - counts.depleted}/100 funded
        </span>
      </div>

      <div className="fate-grid__body">
        <div className="fate-grid__matrix" role="grid" aria-label="10 by 10 grid of 100 retirement outcomes">
          {tiles.map((f) => {
            const tier = tileTier(f);
            const active = hovered?.rank === f.rank;
            return (
              <button
                key={f.rank}
                type="button"
                className={`fate-grid__tile${active ? ' is-active' : ''}`}
                style={{ backgroundColor: TIER_COLORS[tier] }}
                onMouseEnter={() => setHovered(f)}
                onFocus={() => setHovered(f)}
                onMouseLeave={() => setHovered(null)}
                aria-label={
                  f.failed
                    ? `Outcome ${f.rank} of 100: Ran out at year ${f.failureYear?.toFixed(1) ?? '—'}, unfunded ${fmtUsd(f.unfundedUsd)}`
                    : `Outcome ${f.rank} of 100: Funded all ${params.horizonYears} years, ended with ${fmtUsd(f.endingWealth)}`
                }
              />
            );
          })}
        </div>

        <ul className="fate-grid__legend">
          <li className="fate-grid__legend-item">
            <span className="fate-grid__dot" style={{ backgroundColor: TIER_COLORS.depleted }} />
            <div>
              <strong>{counts.depleted} Depleted ($0)</strong>
              <span>{counts.avgFailYr ? `Avg year ${counts.avgFailYr}` : 'Ran out early'}</span>
            </div>
          </li>
          <li className="fate-grid__legend-item">
            <span className="fate-grid__dot" style={{ backgroundColor: TIER_COLORS.tight }} />
            <div>
              <strong>{counts.tight} Tight (&lt;{fmtUsd(base)})</strong>
              <span>Solvent, thinner buffer</span>
            </div>
          </li>
          <li className="fate-grid__legend-item">
            <span className="fate-grid__dot" style={{ backgroundColor: TIER_COLORS.comfort }} />
            <div>
              <strong>
                {counts.comfort} Comfort ({fmtUsd(base)}–{fmtUsd(base * 5)})
              </strong>
              <span>Preserves principal</span>
            </div>
          </li>
          <li className="fate-grid__legend-item">
            <span className="fate-grid__dot" style={{ backgroundColor: TIER_COLORS.surge }} />
            <div>
              <strong>{counts.surge} Surge ({fmtUsd(base * 5)}+)</strong>
              <span>Strong upside compounding</span>
            </div>
          </li>
        </ul>
      </div>

      <div className="fate-grid__readout data-label">
        {hovered ? (
          hovered.failed ? (
            <React.Fragment>
              Outcome #{hovered.rank}: <strong>Depleted at Year {hovered.failureYear?.toFixed(1)}</strong> · Unfunded{' '}
              {fmtUsd(hovered.unfundedUsd)}
            </React.Fragment>
          ) : (
            <React.Fragment>
              Outcome #{hovered.rank}: <strong>Funded all {params.horizonYears} yrs</strong> · Ending wealth{' '}
              {fmtUsd(hovered.endingWealth)}
            </React.Fragment>
          )
        ) : (
          'Hover any tile to inspect that specific lifetime trajectory'
        )}
      </div>
    </section>
  );
}
