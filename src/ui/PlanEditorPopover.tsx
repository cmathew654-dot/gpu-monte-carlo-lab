import type { SimParams } from '../store/simStore';

export interface PlanEditorPopoverProps {
  open: boolean;
  params: SimParams;
  onChangeParams: (patch: Partial<SimParams>) => void;
  onClose: () => void;
}

function fmtUsd(v: number): string {
  return '$' + Math.round(v).toLocaleString('en-US');
}

export function PlanEditorPopover({
  open,
  params,
  onChangeParams,
  onClose,
}: PlanEditorPopoverProps) {
  if (!open) return null;

  return (
    <div className="plan-popover" role="dialog" aria-label="Edit household plan inputs">
      <div className="plan-popover__head">
        <strong>Plan Inputs</strong>
        <button type="button" className="btn-outline" onClick={onClose}>
          Done
        </button>
      </div>

      <div className="plan-popover__grid">
        <label className="plan-field">
          <span>
            Initial portfolio <strong className="data-label">{fmtUsd(params.initialWealth)}</strong>
          </span>
          <input
            type="range"
            min={250_000}
            max={5_000_000}
            step={50_000}
            value={params.initialWealth}
            onChange={(e) => onChangeParams({ initialWealth: Number(e.currentTarget.value) })}
          />
        </label>

        <label className="plan-field">
          <span>
            Monthly spend <strong className="data-label">{fmtUsd(params.withdrawal)}/mo</strong>
          </span>
          <input
            type="range"
            min={1_500}
            max={12_000}
            step={100}
            value={params.withdrawal}
            onChange={(e) => onChangeParams({ withdrawal: Number(e.currentTarget.value) })}
          />
        </label>

        <label className="plan-field">
          <span>
            Monthly saving <strong className="data-label">{fmtUsd(params.contribution)}/mo</strong>
          </span>
          <input
            type="range"
            min={0}
            max={8_000}
            step={250}
            value={params.contribution}
            onChange={(e) => onChangeParams({ contribution: Number(e.currentTarget.value) })}
          />
        </label>

        <label className="plan-field">
          <span>
            Retire at year{' '}
            <strong className="data-label">
              {params.retireYear === 0 ? 'Now' : `Yr ${params.retireYear}`}
            </strong>
          </span>
          <input
            type="range"
            min={0}
            max={Math.max(1, params.horizonYears - 1)}
            step={1}
            value={params.retireYear}
            onChange={(e) => onChangeParams({ retireYear: Number(e.currentTarget.value) })}
          />
        </label>

        <label className="plan-field">
          <span>
            Horizon <strong className="data-label">{params.horizonYears} yrs</strong>
          </span>
          <input
            type="range"
            min={10}
            max={40}
            step={1}
            value={params.horizonYears}
            onChange={(e) => onChangeParams({ horizonYears: Number(e.currentTarget.value) })}
          />
        </label>
      </div>
    </div>
  );
}
