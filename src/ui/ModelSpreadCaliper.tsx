import { simRuntime } from '../scene/simRuntime';
import { useFrontierStore } from '../store/frontierStore';
import { useSimStore } from '../store/simStore';
import { fmtPct, fmtUSD } from './format';
import { FRONTIER_MODEL_LABELS, isFrontierCurrent } from './frontierPresentation';

interface CaliperMark {
  id: string;
  label: string;
  pct: number;
  color: string;
  bold?: boolean;
}

export function ModelSpreadCaliper() {
  const stats = useSimStore((s) => s.stats);
  const modelComparison = useSimStore((s) => s.modelComparison);
  const committedParams = useSimStore((s) => s.committedParams);
  const mode = useSimStore((s) => s.mode);
  const frontierStatus = useFrontierStore((s) => s.status);
  const frontierResult = useFrontierStore((s) => s.result);
  const setAdvisorLens = useFrontierStore((s) => s.setAdvisorLens);

  const hasCurrentFrontier =
    frontierStatus === 'complete' &&
    isFrontierCurrent(frontierResult, committedParams, mode);

  const rawMarks: CaliperMark[] = [];
  if (hasCurrentFrontier && frontierResult) {
    const colorFor: Record<string, string> = {
      gbm: '#4f7da6',
      bootstrap: '#24578a',
      fattail: '#9a5b13',
      regime: '#1f6449',
    };
    for (const entry of frontierResult.models) {
      rawMarks.push({
        id: entry.model,
        label: FRONTIER_MODEL_LABELS[entry.model],
        pct: Math.round(entry.outcome.stats.successRate * 1000) / 10,
        color: colorFor[entry.model] ?? '#24578a',
        bold: entry.model === committedParams.model,
      });
    }
  } else if (modelComparison) {
    const colorFor: Record<string, string> = {
      gbm: '#4f7da6',
      bootstrap: '#24578a',
      fattail: '#9a5b13',
    };
    for (const entry of modelComparison.models) {
      rawMarks.push({
        id: entry.model,
        label: FRONTIER_MODEL_LABELS[entry.model],
        pct: Math.round(entry.stats.successRate * 1000) / 10,
        color: colorFor[entry.model] ?? '#24578a',
        bold: entry.model === committedParams.model,
      });
    }
  } else if (stats) {
    rawMarks.push({
      id: committedParams.model,
      label: FRONTIER_MODEL_LABELS[committedParams.model],
      pct: Math.round(stats.successRate * 1000) / 10,
      color: '#24578a',
      bold: true,
    });
  }

  const sorted = [...rawMarks].sort((a, b) => a.pct - b.pct);
  const minPct = sorted.length > 0 ? sorted[0].pct : null;
  const maxPct = sorted.length > 0 ? sorted[sorted.length - 1].pct : null;
  const minMark = sorted.length > 0 ? sorted[0] : null;
  const maxMark = sorted.length > 1 ? sorted[sorted.length - 1] : null;
  const spread = minPct !== null && maxPct !== null ? maxPct - minPct : 0;

  const isClearOfRefs = (pct: number) =>
    pct >= 5 && Math.abs(pct - 50) >= 4.5 && Math.abs(pct - 90) >= 4.5;

  // Always show low & high spread bounds (staggered outward on narrow spreads so they never overlap).
  const visibleLabels: Array<{ id: string; pct: number; color: string; bold?: boolean; align: 'center' | 'start-left' | 'end-right' }> = [];
  if (minMark && isClearOfRefs(minMark.pct)) {
    visibleLabels.push({
      id: minMark.id,
      pct: minMark.pct,
      color: minMark.color,
      bold: minMark.bold,
      align: maxMark && spread < 10 ? 'start-left' : 'center',
    });
  }
  if (maxMark && isClearOfRefs(maxMark.pct)) {
    visibleLabels.push({
      id: maxMark.id,
      pct: maxMark.pct,
      color: maxMark.color,
      bold: maxMark.bold,
      align: spread < 10 ? 'end-right' : 'center',
    });
  }

  const robustSpend =
    hasCurrentFrontier &&
    frontierResult &&
    frontierResult.robustSpend !== null &&
    Number.isFinite(frontierResult.robustSpend)
      ? frontierResult.robustSpend
      : null;

  return (
    <div className="model-caliper" aria-label="Model disagreement caliper">
      <div className="model-caliper__left">
        <span className="model-caliper__title">Model Spread Caliper</span>
        <div
          className="model-caliper__ruler"
          role="img"
          aria-label={
            minPct !== null && maxPct !== null
              ? `Model survival range ${minPct.toFixed(1)}% to ${maxPct.toFixed(1)}% against 90% target`
              : 'Awaiting model comparison range'
          }
        >
          <div className="model-caliper__tick model-caliper__tick--ref model-caliper__tick--start" style={{ left: '0%' }}>
            <span className="model-caliper__label">0%</span>
          </div>
          <div className="model-caliper__tick model-caliper__tick--ref" style={{ left: '50%' }}>
            <span className="model-caliper__label">50%</span>
          </div>
          {minPct !== null && maxPct !== null && (
            <div
              className="model-caliper__band"
              style={{
                left: `${Math.max(0, Math.min(100, minPct))}%`,
                width: `${Math.max(0.8, Math.min(100, maxPct) - Math.max(0, minPct))}%`,
              }}
            />
          )}
          {sorted.map((m) => {
            const show = visibleLabels.find((v) => v.id === m.id);
            return (
              <div
                key={m.id}
                className="model-caliper__tick"
                style={{
                  left: `${Math.max(0, Math.min(100, m.pct))}%`,
                  background: m.color,
                }}
                title={`${m.label}: ${fmtPct(m.pct / 100, 1)}`}
              >
                {show ? (
                  <span
                    className={
                      'model-caliper__label'
                      + (show.align === 'start-left' ? ' model-caliper__label--left-out' : '')
                      + (show.align === 'end-right' ? ' model-caliper__label--right-out' : '')
                    }
                    style={{ fontWeight: show.bold ? 700 : 500, color: '#16222c' }}
                  >
                    {Math.round(show.pct)}%
                  </span>
                ) : null}
              </div>
            );
          })}
          <div className="model-caliper__tick model-caliper__tick--target" style={{ left: '90%' }}>
            <span className="model-caliper__label" style={{ color: '#1f6449', fontWeight: 700 }}>
              90%
            </span>
          </div>
        </div>
      </div>

      <div className="model-caliper__summary data-label">
        {robustSpend !== null ? (
          <span>
            Robust floor <strong>{fmtUSD(robustSpend)}/mo</strong> vs Current{' '}
            <strong>{fmtUSD(committedParams.withdrawal)}/mo</strong>
          </span>
        ) : minPct !== null && maxPct !== null ? (
          <span>
            {sorted.length}-model spread{' '}
            <strong>
              {minPct === maxPct
                ? `${minPct.toFixed(1)}%`
                : `${minPct.toFixed(1)}%–${maxPct.toFixed(1)}%`}
            </strong>{' '}
            · Spend <strong>{fmtUSD(committedParams.withdrawal)}/mo</strong>
          </span>
        ) : (
          <span>Calculating model spread…</span>
        )}
        {!hasCurrentFrontier && frontierStatus !== 'running' && (
          <button
            type="button"
            className="model-caliper__link"
            onClick={() => {
              setAdvisorLens('frontier');
              simRuntime.requestRobustnessFrontier?.();
            }}
          >
            Run 4-model frontier
          </button>
        )}
      </div>
    </div>
  );
}
