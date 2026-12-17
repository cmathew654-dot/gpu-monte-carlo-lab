import * as React from 'react';
import { computeCenturyMatrix, type CenturyCohortRow } from '../sim/visuals/centuryMatrix';
import type { SimParams } from '../store/simStore';

export interface CenturyHorizonMatrixProps {
  params: SimParams;
  selectedCohortId: string | null;
  onSelectCohort: (id: string) => void;
}

const PINNED_YEARS = new Set([1929, 1937, 1966, 1973, 2000, 2008]);

function wealthHeatmapColor(val: number | null, initialWealth: number): string {
  if (val === null) return '#ebe6da';
  if (val <= 1) return '#b8422a';
  const base = Math.max(100_000, initialWealth);
  const ratio = val / base;
  if (ratio < 0.3) return '#d67863';
  if (ratio < 0.75) return '#e8be8e';
  if (ratio < 1.4) return '#d9d3be';
  if (ratio < 3.5) return '#7aa0c4';
  if (ratio < 8.0) return '#24578a';
  return '#162a3a';
}

function fmtUsdCompact(v: number): string {
  if (!Number.isFinite(v)) return '—';
  const a = Math.abs(v);
  const sign = v < 0 ? '-' : '';
  if (a >= 1_000_000) return `${sign}$${(a / 1_000_000).toFixed(a >= 10_000_000 ? 1 : 2)}M`.replace(/\.00M$/, 'M');
  if (a >= 1_000) return `${sign}$${Math.round(a / 1_000)}K`;
  return `${sign}$${Math.round(a)}`;
}

interface CenturyMatrixGridProps {
  rows: readonly CenturyCohortRow[];
  startYear: number;
  endYear: number;
  numCols: number;
  initialWealth: number;
  padLeft: number;
  padRight: number;
  padTop: number;
  svgWidth: number;
  plotW: number;
  rowH: number;
  colW: number;
  selectedCohortId: string | null;
  pinnedRowYear: number | null;
  onHoverCell: (info: { row: CenturyCohortRow; yearOffset: number; wealth: number | null }) => void;
  onSelectRow: (row: CenturyCohortRow) => void;
}

const CenturyMatrixGrid = React.memo(function CenturyMatrixGrid({
  rows,
  startYear,
  endYear,
  numCols,
  initialWealth,
  padLeft,
  padRight,
  padTop,
  svgWidth,
  plotW,
  rowH,
  colW,
  selectedCohortId,
  pinnedRowYear,
  onHoverCell,
  onSelectRow,
}: CenturyMatrixGridProps) {
  return (
    <React.Fragment>
      {rows.map((row, rIdx) => {
        const yy = padTop + rIdx * rowH;
        const isMatched =
          (selectedCohortId !== null && row.matchedCohortId === selectedCohortId) ||
          pinnedRowYear === row.year;
        const isPinYear = PINNED_YEARS.has(row.year);
        const showLabel = isPinYear || row.year === startYear || row.year === endYear;

        return (
          <g key={row.year} className="century-matrix__row">
            {showLabel ? (
              <text
                x={padLeft - 5}
                y={yy + rowH * 0.85}
                textAnchor="end"
                className={isPinYear ? 'century-matrix__year-pin' : 'century-matrix__year-axis'}
              >
                {row.year}
              </text>
            ) : null}

            {Array.from({ length: numCols }, (_, cIdx) => {
              const yr = cIdx + 1;
              const val = row.yearlyWealth[yr] ?? null;
              return (
                <rect
                  key={yr}
                  x={padLeft + cIdx * colW}
                  y={yy}
                  width={colW + 0.35}
                  height={Math.max(1.2, rowH - 0.35)}
                  fill={wealthHeatmapColor(val, initialWealth)}
                  className={row.matchedCohortId ? 'century-matrix__cell is-clickable' : 'century-matrix__cell'}
                  onMouseEnter={() => onHoverCell({ row, yearOffset: yr, wealth: val })}
                  onClick={() => onSelectRow(row)}
                />
              );
            })}

            {row.failed && (isPinYear || isMatched) ? (
              <text
                x={svgWidth - padRight + 5}
                y={yy + rowH * 0.85}
                className="century-matrix__fail-mark"
              >
                × {row.failureYear?.toFixed(0)}y
              </text>
            ) : row.failed ? (
              <rect
                x={svgWidth - padRight + 4}
                y={yy + rowH * 0.3}
                width={5}
                height={Math.max(1.2, rowH * 0.5)}
                fill="#b8422a"
                opacity={0.65}
              />
            ) : null}

            {isMatched ? (
              <rect
                x={padLeft - 1}
                y={yy - 0.5}
                width={plotW + 2}
                height={Math.max(2, rowH + 0.6)}
                fill="none"
                stroke="#162a3a"
                strokeWidth={1.3}
                pointerEvents="none"
              />
            ) : null}
          </g>
        );
      })}
    </React.Fragment>
  );
});

export function CenturyHorizonMatrix({
  params,
  selectedCohortId,
  onSelectCohort,
}: CenturyHorizonMatrixProps) {
  const matrix = React.useMemo(() => computeCenturyMatrix(params), [params]);

  const [hovered, setHovered] = React.useState<{
    row: CenturyCohortRow;
    yearOffset: number;
    wealth: number | null;
  } | null>(null);

  const [pinnedRowYear, setPinnedRowYear] = React.useState<number | null>(1966);

  const selectedRow =
    hovered?.row ??
    matrix.rows.find((r) => r.matchedCohortId && r.matchedCohortId === selectedCohortId) ??
    matrix.rows.find((r) => r.year === pinnedRowYear) ??
    matrix.rows.find((r) => r.failed) ??
    matrix.rows[0];

  const W = 760;
  const H = 324;
  const pad = { t: 18, r: 54, b: 26, l: 46 };
  const pw = W - pad.l - pad.r;
  const ph = H - pad.t - pad.b;

  const numRows = Math.max(1, matrix.rows.length);
  const numCols = Math.max(1, matrix.horizonYears);
  const rowH = ph / numRows;
  const colW = pw / numCols;

  const yearTicks: number[] = [];
  for (let yr = 1; yr <= numCols; yr++) {
    if (yr === 1 || yr % 5 === 0 || yr === numCols) {
      yearTicks.push(yr);
    }
  }

  const handleSelectRow = React.useCallback(
    (row: CenturyCohortRow) => {
      setPinnedRowYear(row.year);
      if (row.matchedCohortId) onSelectCohort(row.matchedCohortId);
    },
    [onSelectCohort],
  );

  return (
    <section
      className="century-matrix-card"
      aria-label="100-year historical horizon matrix from 1926 to 2025"
    >
      <div className="century-matrix-card__head">
        <div>
          <h3 className="chart-card__title">
            100-Year Horizon Matrix ({matrix.startYear}–{matrix.endYear})
          </h3>
          <p className="chart-card__subtitle">
            Every January start year across your {matrix.horizonYears}-yr plan · {matrix.survivedCount} survived ·{' '}
            {matrix.failedCount} depleted · {matrix.incompleteCount} in progress
          </p>
        </div>

        <div className="century-matrix-card__readout data-label">
          {hovered ? (
            <React.Fragment>
              <strong>Start {hovered.row.year}</strong> · Yr {hovered.yearOffset} ·{' '}
              {hovered.wealth === null
                ? 'Beyond 2025 data'
                : hovered.wealth <= 1
                  ? '$0 (Depleted)'
                  : fmtUsdCompact(hovered.wealth)}{' '}
              · Max SWR {(hovered.row.maxSwrPct * 100).toFixed(2)}%
            </React.Fragment>
          ) : selectedRow ? (
            <React.Fragment>
              <strong>
                Start {selectedRow.year}
                {selectedRow.matchedCohortLabel ? ` (${selectedRow.matchedCohortLabel})` : ''}
              </strong>{' '}
              ·{' '}
              {selectedRow.failed
                ? `Depleted Yr ${selectedRow.failureYear?.toFixed(1) ?? '—'}`
                : selectedRow.exhaustedData
                  ? `End of data ${fmtUsdCompact(selectedRow.endingWealth)}`
                  : `Ended ${fmtUsdCompact(selectedRow.endingWealth)}`}{' '}
              · Max SWR {(selectedRow.maxSwrPct * 100).toFixed(2)}%
            </React.Fragment>
          ) : null}
        </div>
      </div>

      <svg
        className="century-matrix"
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label="Heatmap showing portfolio wealth across every historical starting year from 1926 to 2025"
        onMouseLeave={() => setHovered(null)}
      >
        <CenturyMatrixGrid
          rows={matrix.rows}
          startYear={matrix.startYear}
          endYear={matrix.endYear}
          numCols={numCols}
          initialWealth={params.initialWealth}
          padLeft={pad.l}
          padRight={pad.r}
          padTop={pad.t}
          svgWidth={W}
          plotW={pw}
          rowH={rowH}
          colW={colW}
          selectedCohortId={selectedCohortId}
          pinnedRowYear={pinnedRowYear}
          onHoverCell={setHovered}
          onSelectRow={handleSelectRow}
        />

        {yearTicks.map((yr) => (
          <text
            key={yr}
            x={pad.l + (yr - 0.5) * colW}
            y={H - 8}
            textAnchor="middle"
            className="century-matrix__col-axis"
          >
            Y{yr}
          </text>
        ))}
      </svg>

      <div className="century-matrix__legend">
        <span className="century-matrix__legend-item">
          <i className="century-matrix__swatch" style={{ backgroundColor: '#b8422a' }} /> Depleted ($0)
        </span>
        <span className="century-matrix__legend-item">
          <i className="century-matrix__swatch" style={{ backgroundColor: '#d67863' }} /> Fragile (&lt;0.3×)
        </span>
        <span className="century-matrix__legend-item">
          <i className="century-matrix__swatch" style={{ backgroundColor: '#e8be8e' }} /> Drawn down (0.3–0.75×)
        </span>
        <span className="century-matrix__legend-item">
          <i className="century-matrix__swatch" style={{ backgroundColor: '#d9d3be' }} /> Steady (~1×)
        </span>
        <span className="century-matrix__legend-item">
          <i className="century-matrix__swatch" style={{ backgroundColor: '#7aa0c4' }} /> Compounded (1.4–3.5×)
        </span>
        <span className="century-matrix__legend-item">
          <i className="century-matrix__swatch" style={{ backgroundColor: '#162a3a' }} /> Surged (8×+)
        </span>
        <span className="century-matrix__legend-item">
          <i className="century-matrix__swatch" style={{ backgroundColor: '#ebe6da' }} /> Beyond 2025
        </span>
      </div>
    </section>
  );
}
