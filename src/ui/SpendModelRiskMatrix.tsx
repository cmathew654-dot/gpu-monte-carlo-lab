import * as React from 'react';
import type { FrontierModelKey, FrontierModelResult, RobustnessFrontier, SpendingCurvePoint } from '../sim/frontier/types';
import { FRONTIER_MODEL_LABELS } from './frontierPresentation';

const MATRIX_ORDER: FrontierModelKey[] = ['gbm', 'bootstrap', 'fattail', 'regime'];

export interface SpendModelRiskMatrixProps {
  result: RobustnessFrontier;
  currentWithdrawal: number;
}

function interpSuccessRate(curve: readonly SpendingCurvePoint[], spend: number): number {
  const valid = curve
    .filter((p) => Number.isFinite(p.monthlySpending) && Number.isFinite(p.successRate))
    .slice()
    .sort((a, b) => a.monthlySpending - b.monthlySpending);
  if (valid.length === 0) return 0;
  if (spend <= valid[0].monthlySpending) return valid[0].successRate;
  if (spend >= valid[valid.length - 1].monthlySpending) {
    return valid[valid.length - 1].successRate;
  }
  for (let i = 0; i < valid.length - 1; i++) {
    const a = valid[i];
    const b = valid[i + 1];
    if (spend >= a.monthlySpending && spend <= b.monthlySpending) {
      const span = b.monthlySpending - a.monthlySpending;
      if (span <= 0) return a.successRate;
      const t = (spend - a.monthlySpending) / span;
      return Math.max(0, Math.min(1, a.successRate * (1 - t) + b.successRate * t));
    }
  }
  return 0;
}

function heatCellStyle(rate: number): { bg: string; fg: string } {
  if (rate >= 0.95) return { bg: '#1f6449', fg: '#ffffff' };
  if (rate >= 0.90) return { bg: '#3a8466', fg: '#ffffff' };
  if (rate >= 0.80) return { bg: '#6793b7', fg: '#ffffff' };
  if (rate >= 0.70) return { bg: '#b9c6d4', fg: '#16222c' };
  if (rate >= 0.55) return { bg: '#e5ca9b', fg: '#16222c' };
  if (rate >= 0.35) return { bg: '#d98a73', fg: '#16222c' };
  return { bg: '#b8422a', fg: '#ffffff' };
}

function fmtColSpend(dollars: number): string {
  if (dollars >= 1000) {
    const k = dollars / 1000;
    const dec = dollars % 1000 === 0 ? 0 : dollars % 100 === 0 ? 1 : 2;
    return `$${k.toFixed(dec)}K`;
  }
  return `$${Math.round(dollars)}`;
}

function buildSpendColumns(result: RobustnessFrontier, currentWithdrawal: number): number[] {
  const caps = result.models
    .map((m) => m.capacity90.monthlySpending)
    .filter((v): v is number => v !== null && Number.isFinite(v) && v > 0);
  const allCurveSpends = result.models.flatMap((m) =>
    m.curve
      .map((p) => p.monthlySpending)
      .filter((v): v is number => v !== null && Number.isFinite(v) && v >= 0),
  );
  const minCap = caps.length > 0 ? Math.min(...caps) : Math.max(1000, currentWithdrawal * 0.5);
  const maxCap = caps.length > 0 ? Math.max(...caps) : currentWithdrawal;
  const maxAvail = allCurveSpends.length > 0 ? Math.max(...allCurveSpends) : currentWithdrawal * 1.5;

  const rawLo = Math.max(500, Math.min(minCap * 0.62, currentWithdrawal * 0.42));
  const rawHi = Math.min(maxAvail, Math.max(maxCap * 1.25, currentWithdrawal * 1.1));
  const span = rawHi - rawLo;
  const stepUnit = span > 7000 ? 1000 : span > 2600 ? 500 : 250;

  // Anchor grid to currentWithdrawal rounded to stepUnit so Plan lands cleanly on its exact tick
  const anchor = Math.max(stepUnit * 2, Math.round(currentWithdrawal / stepUnit) * stepUnit);
  const stepsBelow = Math.min(6, Math.max(4, Math.floor((anchor - rawLo) / stepUnit)));
  let start = Math.max(stepUnit, anchor - stepsBelow * stepUnit);
  if (start + stepUnit * 7 > maxAvail) {
    start = Math.max(stepUnit, Math.floor((maxAvail - stepUnit * 7) / stepUnit) * stepUnit);
  }
  return Array.from({ length: 8 }, (_, i) => start + i * stepUnit);
}

export function SpendModelRiskMatrix({ result, currentWithdrawal }: SpendModelRiskMatrixProps) {
  const [hoveredCell, setHoveredCell] = React.useState<{
    modelLabel: string;
    spend: number;
    rate: number;
  } | null>(null);

  const orderedModels: FrontierModelResult[] = [];
  for (const key of MATRIX_ORDER) {
    const found = result.models.find((m) => m.model === key);
    if (found) orderedModels.push(found);
  }
  for (const m of result.models) {
    if (!orderedModels.includes(m)) orderedModels.push(m);
  }

  const columns = React.useMemo(
    () => buildSpendColumns(result, currentWithdrawal),
    [result, currentWithdrawal],
  );

  // Closest column to current plan withdrawal
  let closestColIdx = -1;
  let bestDist = Infinity;
  columns.forEach((c, idx) => {
    const d = Math.abs(c - currentWithdrawal);
    if (d < bestDist) {
      bestDist = d;
      closestColIdx = idx;
    }
  });

  const robustSpend =
    result.robustSpend !== null && Number.isFinite(result.robustSpend)
      ? Math.round(result.robustSpend)
      : null;

  return (
    <section
      className="risk-matrix-card"
      aria-label="Spending by model survival heatmap matrix"
    >
      <div className="risk-matrix-card__head">
        <div>
          <h3 className="chart-card__title">Spend × model survival matrix</h3>
          <p className="chart-card__subtitle">
            Prussian-outlined cells clear 90% survival · compare model optimism at the same monthly draw
          </p>
        </div>
        <div className="risk-matrix-card__readout data-label">
          {hoveredCell ? (
            <React.Fragment>
              <strong>{hoveredCell.modelLabel}</strong> · {fmtColSpend(hoveredCell.spend)}/mo →{' '}
              {(hoveredCell.rate * 100).toFixed(1)}% survival
            </React.Fragment>
          ) : (
            <React.Fragment>
              4-model consensus 90% floor:{' '}
              <strong>
                {robustSpend !== null
                  ? `$${robustSpend.toLocaleString('en-US')}/mo`
                  : 'unbounded / n/a'}
              </strong>
            </React.Fragment>
          )}
        </div>
      </div>

      <div className="risk-matrix" role="table" aria-label="Model survival probability across spending levels">
        <div className="risk-matrix__header-row" role="row">
          <div className="risk-matrix__corner" role="columnheader">
            Return lens
          </div>
          {columns.map((spend, cIdx) => {
            const isPlan = cIdx === closestColIdx && bestDist <= 300;
            return (
              <div
                key={spend}
                className={`risk-matrix__col-head data-label${isPlan ? ' is-plan' : ''}`}
                role="columnheader"
              >
                {fmtColSpend(spend)}
                {isPlan ? <span className="risk-matrix__plan-tag">Plan</span> : null}
              </div>
            );
          })}
        </div>

        {orderedModels.map((m) => {
          const label = FRONTIER_MODEL_LABELS[m.model] ?? m.model;
          return (
            <div key={m.model} className="risk-matrix__row" role="row">
              <div className="risk-matrix__row-head" role="rowheader">
                <span className="risk-matrix__model-name">{label}</span>
                <span className="risk-matrix__cap data-label">
                  {m.capacity90.monthlySpending !== null
                    ? `90% $${Math.round(m.capacity90.monthlySpending).toLocaleString('en-US')}`
                    : '90% —'}
                </span>
              </div>
              {columns.map((spend) => {
                const rate = interpSuccessRate(m.curve, spend);
                const { bg, fg } = heatCellStyle(rate);
                const isRobust = rate >= 0.9;
                return (
                  <button
                    key={spend}
                    type="button"
                    role="cell"
                    className={`risk-matrix__cell data-label${isRobust ? ' is-robust' : ''}`}
                    style={{ backgroundColor: bg, color: fg }}
                    onMouseEnter={() => setHoveredCell({ modelLabel: label, spend, rate })}
                    onFocus={() => setHoveredCell({ modelLabel: label, spend, rate })}
                    onMouseLeave={() => setHoveredCell(null)}
                    aria-label={`${label} at ${fmtColSpend(spend)} per month: ${(rate * 100).toFixed(1)} percent survival`}
                  >
                    {Math.round(rate * 100)}%
                  </button>
                );
              })}
            </div>
          );
        })}
      </div>
    </section>
  );
}
