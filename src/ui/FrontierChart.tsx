import * as React from 'react';
import type {
  FrontierModelKey,
  FrontierModelResult,
  RobustnessFrontier,
  SpendingCurvePoint,
} from '../sim/frontier/types';
import { FRONTIER_MODEL_LABELS } from './frontierPresentation';
import { fmtPct, fmtUSD, fmtUSDCompact } from './format';

export interface FrontierChartProps {
  result: RobustnessFrontier;
}

interface TestedPoint {
  key: string;
  model: FrontierModelKey;
  point: SpendingCurvePoint;
}

interface ModelSeries {
  model: FrontierModelResult;
  points: TestedPoint[];
}

const CHART = {
  width: 960,
  height: 400,
  left: 68,
  right: 256,
  top: 34,
  bottom: 52,
} as const;

const MODEL_STYLE: Record<FrontierModelKey, {
  color: string;
  dash: string;
  symbol: 'circle' | 'square' | 'triangle' | 'diamond';
}> = {
  gbm: {
    color: 'var(--frontier-gbm, #4f7da6)',
    dash: '0',
    symbol: 'circle',
  },
  bootstrap: {
    color: 'var(--frontier-bootstrap, #24578a)',
    dash: '9 5',
    symbol: 'square',
  },
  fattail: {
    color: 'var(--frontier-fattail, #9a5b13)',
    dash: '2 4',
    symbol: 'triangle',
  },
  regime: {
    color: 'var(--frontier-regime, #1f6449)',
    dash: '12 4 2 4',
    symbol: 'diamond',
  },
};

function testedPoints(model: FrontierModelResult): TestedPoint[] {
  return model.curve
    .filter(
      (point) => Number.isFinite(point.monthlySpending)
        && point.monthlySpending >= 0
        && Number.isFinite(point.successRate),
    )
    .map((point) => ({
      key: model.model + '-' + point.monthlySpending + '-' + point.successRate,
      model: model.model,
      point,
    }))
    .sort((left, right) => left.point.monthlySpending - right.point.monthlySpending);
}

function pointStatus(point: SpendingCurvePoint): string {
  return point.successRate >= 0.9
    ? 'Tested; target met'
    : 'Tested; below target';
}

function PointSymbol({
  symbol,
  x,
  y,
  color,
  highlighted,
}: {
  symbol: 'circle' | 'square' | 'triangle' | 'diamond';
  x: number;
  y: number;
  color: string;
  highlighted: boolean;
}) {
  const radius = highlighted ? 7 : 4.5;
  const common = {
    fill: '#ffffff',
    stroke: color,
    strokeWidth: highlighted ? 3 : 2,
  };
  if (symbol === 'square') {
    return <rect x={x - radius} y={y - radius} width={radius * 2} height={radius * 2} {...common} />;
  }
  if (symbol === 'triangle') {
    return (
      <polygon
        points={x + ',' + (y - radius) + ' ' + (x + radius) + ',' + (y + radius) + ' ' + (x - radius) + ',' + (y + radius)}
        {...common}
      />
    );
  }
  if (symbol === 'diamond') {
    return (
      <polygon
        points={x + ',' + (y - radius) + ' ' + (x + radius) + ',' + y + ' ' + x + ',' + (y + radius) + ' ' + (x - radius) + ',' + y}
        {...common}
      />
    );
  }
  return <circle cx={x} cy={y} r={radius} {...common} />;
}

export function FrontierChart({ result }: FrontierChartProps) {
  const [focusedPoint, setFocusedPoint] = React.useState<string | null>(null);
  const series: ModelSeries[] = result.models.map((model) => ({
    model,
    points: testedPoints(model),
  }));
  const allPoints = series.flatMap((model) => model.points);
  const innerWidth = CHART.width - CHART.left - CHART.right;
  const innerHeight = CHART.height - CHART.top - CHART.bottom;
  const robustSpend = result.robustSpend;
  const hasRobustSpend = robustSpend !== null && Number.isFinite(robustSpend);
  const xMax = Math.max(
    1000,
    ...allPoints.map(({ point }) => point.monthlySpending),
    Math.max(0, result.basis.params.withdrawal),
    ...(hasRobustSpend ? [Math.max(0, robustSpend)] : []),
  );
  const x = (value: number) => CHART.left + (value / xMax) * innerWidth;
  const y = (rate: number) => CHART.top + (1 - Math.min(1, Math.max(0, rate))) * innerHeight;
  const modelNames = series
    .map(({ model }) => FRONTIER_MODEL_LABELS[model.model])
    .join(', ');

  // Position right-edge labels near their curve endpoints with collision avoidance.
  const endpointItems = series
    .filter((s) => s.points.length > 0)
    .map((s) => ({
      model: s.model.model,
      targetY: y(s.points[s.points.length - 1].point.successRate),
    }))
    .sort((a, b) => a.targetY - b.targetY);
  const labelYByModel = new Map<string, number>();
  if (endpointItems.length > 0) {
    const topBound = CHART.top + 14;
    const bottomBound = CHART.height - CHART.bottom - 4;
    const minGap = 20;
    const ys = endpointItems.map((item) => item.targetY);
    for (let i = 0; i < ys.length; i++) {
      const floor = i === 0 ? topBound : ys[i - 1] + minGap;
      if (ys[i] < floor) ys[i] = floor;
    }
    if (ys[ys.length - 1] > bottomBound) ys[ys.length - 1] = bottomBound;
    for (let i = ys.length - 2; i >= 0; i--) {
      if (ys[i] > ys[i + 1] - minGap) ys[i] = ys[i + 1] - minGap;
    }
    endpointItems.forEach((item, idx) => {
      labelYByModel.set(item.model, ys[idx]);
    });
  }

  const xTickStep = xMax <= 6500 ? 1000 : xMax <= 14000 ? 2000 : 5000;
  const xTicks: number[] = [];
  for (let spend = 0; spend <= xMax; spend += xTickStep) {
    xTicks.push(spend);
  }
  const currentSpend = Math.max(0, result.basis.params.withdrawal);
  const currentLabelY = hasRobustSpend && Math.abs(x(currentSpend) - x(Math.max(0, robustSpend))) < 95
    ? CHART.top + 32
    : CHART.top + 16;

  return (
    <section className="frontier-chart" aria-labelledby="frontier-chart-heading">
      <h3 id="frontier-chart-heading">Tested robustness frontier</h3>
      <svg
        viewBox={`0 0 ${CHART.width} ${CHART.height}`}
        role="img"
        aria-labelledby="frontier-chart-title frontier-chart-description"
        className="frontier-chart__svg"
      >
        <title id="frontier-chart-title">Robustness frontier from tested spending points</title>
        <desc id="frontier-chart-description">
          {modelNames + ' at a 90% target, using '
            + result.basis.analysisPathCount
            + ' paths per model on the '
            + result.basis.engine
            + ' engine. Lines connect evaluated spending points and do not simulate intervening values.'}
        </desc>
        {[0, 0.25, 0.5, 0.75, 0.9, 1].map((rate) => (
          <g key={rate}>
            <line
              x1={CHART.left}
              x2={CHART.width - CHART.right}
              y1={y(rate)}
              y2={y(rate)}
              className={rate === 0.9 ? 'frontier-chart__threshold' : 'frontier-chart__contour'}
            />
            <text x={CHART.left - 10} y={y(rate) + 4} textAnchor="end" className="frontier-chart__axis-label">
              {fmtPct(rate, 0)}
            </text>
          </g>
        ))}
        {xTicks.map((spend) => (
          <g key={spend}>
            <line
              x1={x(spend)}
              x2={x(spend)}
              y1={CHART.height - CHART.bottom}
              y2={CHART.height - CHART.bottom + 5}
              className="frontier-chart__contour"
            />
            <text
              x={x(spend)}
              y={CHART.height - CHART.bottom + 18}
              textAnchor="middle"
              className="frontier-chart__axis-label"
            >
              {spend === 0 ? '$0' : fmtUSDCompact(spend)}
            </text>
          </g>
        ))}
        <text
          x={CHART.left + innerWidth / 2}
          y={CHART.height - 6}
          textAnchor="middle"
          className="frontier-chart__axis-label"
        >
          Real monthly spending
        </text>
        <text x={CHART.left} y={y(0.9) - 8} className="frontier-chart__threshold-label">
          90% target
        </text>
        <line
          x1={x(currentSpend)}
          x2={x(currentSpend)}
          y1={CHART.top}
          y2={CHART.height - CHART.bottom}
          className="frontier-chart__current-line"
        />
        <text
          x={x(currentSpend) + 6}
          y={currentLabelY}
          className="frontier-chart__annotation"
        >
          Current {fmtUSD(result.basis.params.withdrawal)}
        </text>
        {hasRobustSpend && (
          <React.Fragment>
            <line
              x1={x(Math.max(0, robustSpend))}
              x2={x(Math.max(0, robustSpend))}
              y1={CHART.top}
              y2={CHART.height - CHART.bottom}
              className="frontier-chart__robust-line"
            />
            <text
              x={x(Math.max(0, robustSpend)) + 6}
              y={CHART.top + 16}
              className="frontier-chart__robust-label"
            >
              Robust {fmtUSD(robustSpend)}
            </text>
          </React.Fragment>
        )}
        {series.map(({ model, points }) => {
          const style = MODEL_STYLE[model.model];
          const path = points
            .map(({ point }, index) => (index === 0 ? 'M ' : 'L ')
              + x(point.monthlySpending)
              + ' '
              + y(point.successRate))
            .join(' ');
          const endpoint = points[points.length - 1];
          const labelY = endpoint
            ? (labelYByModel.get(model.model) ?? y(endpoint.point.successRate))
            : null;
          return (
            <g key={model.model} className={'frontier-chart__series frontier-chart__series--' + model.model}>
              {points.length > 0 && (
                <path
                  d={path}
                  fill="none"
                  stroke={style.color}
                  strokeDasharray={style.dash}
                  strokeWidth="2.5"
                />
              )}
              {points.map(({ key, point }) => (
                <PointSymbol
                  key={key}
                  symbol={style.symbol}
                  x={x(point.monthlySpending)}
                  y={y(point.successRate)}
                  color={style.color}
                  highlighted={focusedPoint === key}
                />
              ))}
              {endpoint && labelY !== null && (
                <React.Fragment>
                  <line
                    x1={x(endpoint.point.monthlySpending) + 5}
                    y1={y(endpoint.point.successRate)}
                    x2={CHART.width - CHART.right + 16}
                    y2={labelY}
                    stroke={style.color}
                    className="frontier-chart__label-leader"
                  />
                  <text
                    x={CHART.width - CHART.right + 22}
                    y={labelY + 4}
                    fill={style.color}
                    className="frontier-chart__direct-label"
                  >
                    {FRONTIER_MODEL_LABELS[model.model]
                      + (model.capacity90.monthlySpending !== null && Number.isFinite(model.capacity90.monthlySpending)
                        ? ' · ' + fmtUSD(model.capacity90.monthlySpending)
                        : '')}
                  </text>
                </React.Fragment>
              )}
            </g>
          );
        })}
      </svg>
      {series.some(({ points }) => points.length === 0) && (
        <p className="frontier-chart__empty">
          No finite tested points are available for {series
            .filter(({ points }) => points.length === 0)
            .map(({ model }) => FRONTIER_MODEL_LABELS[model.model])
            .join(', ')}.
        </p>
      )}
      <div className="frontier-chart__point-list" aria-label="Keyboard-accessible tested points">
        {series.flatMap(({ points }) => points).map(({ key, model, point }) => (
          <button
            key={key}
            type="button"
            className="frontier-point-button"
            onFocus={() => setFocusedPoint(key)}
            onBlur={() => setFocusedPoint(null)}
            aria-label={
              FRONTIER_MODEL_LABELS[model]
              + ', '
              + fmtUSD(point.monthlySpending)
              + ' real monthly spending, '
              + fmtPct(point.successRate)
              + ' success, '
              + pointStatus(point)
            }
          >
            {FRONTIER_MODEL_LABELS[model] + ' ' + fmtUSD(point.monthlySpending) + ' ' + fmtPct(point.successRate)}
          </button>
        ))}
      </div>
      <section className="frontier-chart__tested-points" aria-labelledby="frontier-tested-points-heading">
        <h4 id="frontier-tested-points-heading">Tested spending points</h4>
        <table>
          <thead>
            <tr>
              <th scope="col">Model</th>
              <th scope="col">Real monthly spending</th>
              <th scope="col">Success</th>
              <th scope="col">Measured status</th>
            </tr>
          </thead>
          <tbody>
            {series.flatMap(({ points }) => points).map(({ key, model, point }) => (
              <tr key={key}>
                <th scope="row">{FRONTIER_MODEL_LABELS[model]}</th>
                <td>{fmtUSD(point.monthlySpending)}</td>
                <td>{fmtPct(point.successRate)}</td>
                <td>{pointStatus(point)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </section>
  );
}
