import * as React from 'react';
import { runGauntlet } from '../sim/gauntlet/engine';
import type { FourModelSnapshot } from '../sim/visuals/visualAnalytics';
import type { SimParams } from '../store/simStore';
import { FOUR_MODEL_META } from './fourModelMeta';

export interface ClientOnePagerModalProps {
  open: boolean;
  params: SimParams;
  snapshot: FourModelSnapshot | null;
  robustSpend: number | null;
  onClose: () => void;
}

function fmtUsd(v: number): string {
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

export function ClientOnePagerModal({
  open,
  params,
  snapshot,
  robustSpend,
  onClose,
}: ClientOnePagerModalProps) {
  const gauntlet = React.useMemo(() => runGauntlet(params), [params]);

  if (!open) return null;

  const rates = snapshot
    ? FOUR_MODEL_META.map((m) => snapshot.models[m.key].successRate)
    : [0.7];
  const lo = Math.round(Math.min(...rates) * 100);
  const hi = Math.round(Math.max(...rates) * 100);
  const boot = snapshot?.models.bootstrap;
  const survivedCrashes = gauntlet.cohorts.filter((c) => !c.failed).length;
  const effRobust = robustSpend ?? snapshot?.quickMatrix.robustSpend ?? null;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="client-onepager-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-card">
        <div className="modal-head modal-head--print-hide">
          <div>
            <h2 id="client-onepager-title" className="drawer__title">
              Client 1-Page Stress Brief
            </h2>
            <p className="drawer__sub">
              Model-agnostic retirement verdict — ready to print or export PDF
            </p>
          </div>
          <div style={{ display: 'flex', gap: '8px' }}>
            <button type="button" className="btn-navy" onClick={() => window.print()}>
              Print / Save PDF
            </button>
            <button type="button" className="btn-outline" onClick={onClose}>
              Close ×
            </button>
          </div>
        </div>

        <div className="sheet-body">
          <div className="sheet-header-rule">
            <div>
              <h3 className="sheet-h3">Retirement Plan Second-Opinion Brief</h3>
              <div className="sheet-meta">
                {fmtUsd(params.initialWealth)} Starting · {fmtUsd(params.withdrawal)}/mo Real Spend ·{' '}
                {params.retireYear === 0 ? 'Retire Now' : `Retire Yr ${params.retireYear}`} ·{' '}
                {params.horizonYears}y Horizon
                {params.glidepath ? ' · Glidepath' : ' · 100% Equity'}
              </div>
            </div>
            <span className="sheet-tag data-label">4-MODEL VERIFIED</span>
          </div>

          <div className="sheet-kpi-grid">
            <div className="sheet-kpi">
              <span>4-Model Range</span>
              <strong>
                {lo}%–{hi}%
              </strong>
            </div>
            <div className="sheet-kpi">
              <span>Historical (Boot)</span>
              <strong>{boot ? `${Math.round(boot.successRate * 100)}%` : '—'}</strong>
            </div>
            <div className="sheet-kpi">
              <span>Median Yr-{params.horizonYears}</span>
              <strong>{boot ? fmtUsdShort(boot.medianWealth) : '—'}</strong>
            </div>
            <div className="sheet-kpi">
              <span>90% Consensus</span>
              <strong>{effRobust !== null ? `${fmtUsd(effRobust)}/mo` : '—'}</strong>
            </div>
          </div>

          <p className="sheet-prose">
            <strong>Core Finding:</strong> On identical household dollars, four standard institutional
            Monte Carlo return engines span <strong>{hi - lo} percentage points</strong> in funded outcomes.
            Across six historic market crashes since 1929,{' '}
            <strong>{survivedCrashes} of {gauntlet.cohorts.length}</strong> cohorts stayed solvent or active
            at {fmtUsd(params.withdrawal)}/mo.
            {effRobust !== null ? (
              <React.Fragment>
                {' '}
                Keeping spending at or below <strong>{fmtUsd(effRobust)}/mo real</strong> clears 90%+
                across every tested market lens simultaneously.
              </React.Fragment>
            ) : null}
          </p>
        </div>
      </div>
    </div>
  );
}
