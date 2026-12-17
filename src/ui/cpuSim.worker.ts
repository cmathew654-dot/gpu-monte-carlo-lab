/**
 * cpuSim.worker.ts — Web Worker wrapper around runCpuSim.
 */
import { runCpuSim } from '../sim/fallback/cpuSim';
import { snapCountForSteps, snapStrideForSteps } from '../sim/model/history';
import { buildSnapHistCpu, extractSnapshotStats } from '../sim/stats/snapStats';
import type { MagnitudeStats, SimParams, SimStats, SnapshotStats } from '../store/simStore';

/** Main → Worker. */
export interface CpuSimRequest {
  type: 'run';
  jobId: number;
  params: SimParams;
  bootstrapBlocks?: ArrayBuffer | null;
  bondBlocks?: ArrayBuffer | null;
  includePaths?: boolean;
  includeHistory?: boolean;
}

/** Worker → Main, success. */
export interface CpuSimResultMessage {
  type: 'result';
  jobId: number;
  stats: SimStats;
  magnitude?: MagnitudeStats;
  snapshotStats?: SnapshotStats | null;
  elapsedMs: number;
  paths?: {
    terminalWealth: ArrayBuffer;
    maxDrawdown: ArrayBuffer;
    failureStep: ArrayBuffer;
  };
}

/** Worker → Main, failure. */
export interface CpuSimErrorMessage {
  type: 'error';
  jobId: number;
  message: string;
}

export type CpuSimResponse = CpuSimResultMessage | CpuSimErrorMessage;

interface WorkerScope {
  onmessage: ((ev: MessageEvent<CpuSimRequest>) => void) | null;
  postMessage(message: CpuSimResponse, transfer?: Transferable[]): void;
}

const scope = self as unknown as WorkerScope;

scope.onmessage = (ev) => {
  const req = ev.data;
  if (!req || req.type !== 'run') return;
  try {
    const bootstrapData = req.bootstrapBlocks ? new Float32Array(req.bootstrapBlocks) : null;
    const bondBlocks = req.bondBlocks ? new Float32Array(req.bondBlocks) : null;
    const result = runCpuSim(req.params, {
      bootstrapData,
      bondBlocks,
      includeHistory: Boolean(req.includeHistory),
    });

    let snapshotStats: SnapshotStats | null | undefined;
    if (req.includeHistory && result.history) {
      const steps = Math.round(req.params.horizonYears * 12);
      const snapStrideMonths = snapStrideForSteps(steps);
      const snapCount = snapCountForSteps(steps, snapStrideMonths);
      const raw = buildSnapHistCpu(result.history, req.params.pathCount, snapCount, snapCount);
      snapshotStats = extractSnapshotStats({
        raw,
        snapCount,
        snapStrideMonths,
        horizonMonths: steps,
      });
    }

    const res: CpuSimResultMessage = {
      type: 'result',
      jobId: req.jobId,
      stats: result.stats,
      magnitude: result.magnitude,
      ...(req.includeHistory ? { snapshotStats } : null),
      elapsedMs: result.elapsedMs,
    };
    const transfer: Transferable[] = [];
    if (req.includePaths) {
      res.paths = {
        terminalWealth: result.terminalWealth.buffer as ArrayBuffer,
        maxDrawdown: result.maxDrawdown.buffer as ArrayBuffer,
        failureStep: result.failureStep.buffer as ArrayBuffer,
      };
      transfer.push(res.paths.terminalWealth, res.paths.maxDrawdown, res.paths.failureStep);
    }
    scope.postMessage(res, transfer);
  } catch (err) {
    const res: CpuSimErrorMessage = {
      type: 'error',
      jobId: req.jobId,
      message: err instanceof Error ? err.message : String(err),
    };
    scope.postMessage(res);
  }
};
