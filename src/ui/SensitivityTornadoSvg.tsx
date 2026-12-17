import * as React from 'react';
import type { SensitivityLever } from '../sim/visuals/visualAnalytics';

export interface SensitivityTornadoSvgProps {
  levers: readonly SensitivityLever[];
  baseSuccessRate: number;
  hoveredLeverId: string | null;
  onHoverLever: (lever: SensitivityLever | null) => void;
}

function fmtUsdShort(dollars: number): string {
  if (!Number.isFinite(dollars)) return '—';
  if (dollars >= 1_000_000) return `$${(dollars / 1_000_000).toFixed(2)}M`.replace(/\.00M$/, 'M');
  if (dollars >= 1_000) return `$${Math.round(dollars / 1_000)}K`;
  return `$${Math.round(dollars)}`;
}

export function SensitivityTornadoSvg({
  levers,
  baseSuccessRate,
  hoveredLeverId,
  onHoverLever,
}: SensitivityTornadoSvgProps) {
  const width = 450;
  const height = 192;
  const pad = { top: 14, right: 48, bottom: 22, left: 144 };
  const plotH = height - pad.top - pad.bottom;

  const sorted = React.useMemo(
    () => [...levers].sort((a, b) => b.deltaPp - a.deltaPp),
    [levers],
  );

  const maxAbs = Math.max(
    18,
    ...sorted.map((l) => Math.abs(l.deltaPp) * 1.08),
  );
  // Reserve 48px inside left side of bar area so negative value labels (-24.4pp) never collide with row names
  const barAreaLeft = pad.left + 48;
  const barAreaRight = width - pad.right - 4;
  const halfSpan = (barAreaRight - barAreaLeft) * 0.5;
  const midX = barAreaLeft + halfSpan;
  const scaleX = (delta: number) => (delta / maxAbs) * halfSpan;
  const rowH = plotH / Math.max(1, sorted.length);

  return (
    <svg
      className="subchart-svg tornado-svg"
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={`Assumption sensitivity tornado around ${(baseSuccessRate * 100).toFixed(1)} percent baseline survival`}
      onMouseLeave={() => onHoverLever(null)}
    >
      {/* Central baseline line */}
      <line
        x1={midX}
        x2={midX}
        y1={pad.top - 2}
        y2={pad.top + plotH}
        stroke="#162a3a"
        strokeWidth={1.25}
      />
      <text
        x={midX}
        y={height - 6}
        textAnchor="middle"
        className="chart-axis-text"
      >
        {(baseSuccessRate * 100).toFixed(1)}% base
      </text>

      {sorted.map((lever, idx) => {
        const yy = pad.top + idx * rowH + 3;
        const bh = Math.max(9, rowH - 8);
        const dx = scaleX(lever.deltaPp);
        const isPos = lever.deltaPp >= 0;
        const barX = isPos ? midX : midX + dx;
        const barW = Math.max(3, Math.abs(dx));
        const isHovered = hoveredLeverId === lever.id;
        const fill = isPos ? '#1f6449' : '#b8422a';
        const tipText = `${isPos ? '+' : ''}${lever.deltaPp.toFixed(1)}pp`;

        return (
          <g
            key={lever.id}
            className="tornado-row"
            onMouseEnter={() => onHoverLever(lever)}
          >
            <text
              x={pad.left - 8}
              y={yy + bh * 0.72}
              textAnchor="end"
              className={`tornado-label${isHovered ? ' is-hovered' : ''}`}
            >
              {lever.label}
            </text>
            <rect
              x={barX}
              y={yy}
              width={barW}
              height={bh}
              rx={1.5}
              fill={fill}
              opacity={hoveredLeverId === null || isHovered ? 0.92 : 0.42}
              stroke={isHovered ? '#162a3a' : 'none'}
              strokeWidth={1}
              className="tornado-bar"
            />
            <text
              x={isPos ? midX + barW + 5 : midX - barW - 5}
              y={yy + bh * 0.73}
              textAnchor={isPos ? 'start' : 'end'}
              className="tornado-value"
              fill={fill}
            >
              {tipText}
            </text>
            <title>
              {lever.detail}: {(lever.successRate * 100).toFixed(1)}% survival ({tipText}), median{' '}
              {fmtUsdShort(lever.medianWealth)}
            </title>
          </g>
        );
      })}
    </svg>
  );
}
