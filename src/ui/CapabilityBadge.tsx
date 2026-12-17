import { useSimStore, type SimMode } from '../store/simStore';
import { fmtPathCount } from './format';

export interface CapabilityBadgeProps {
  mode: SimMode;
  detail?: string;
}

export function CapabilityBadge({ mode, detail }: CapabilityBadgeProps) {
  const pathCount = useSimStore((s) => s.params.pathCount);
  const previewMode = useSimStore((s) => s.previewMode);
  const text =
    detail ??
    (mode === 'gpu'
      ? previewMode
        ? '10K preview'
        : `${fmtPathCount(pathCount)} paths`
      : '10K paths (CPU)');

  return (
    <div className={`capability-badge capability-badge--${mode}`} role="status">
      <span className="capability-badge__dot" aria-hidden="true" />
      <span className="capability-badge__label">
        {mode === 'gpu' ? 'WebGPU' : 'CPU'}
      </span>
      <span className="capability-badge__detail">{text}</span>
    </div>
  );
}
