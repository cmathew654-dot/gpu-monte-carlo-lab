import type { FrontierModelKey } from '../frontier/types';
import type { SimParams } from '../../store/simStore';
import { quantile, runCpuSim, type CpuSimResult } from '../fallback/cpuSim';
import { runCpuRegimeSim } from '../fallback/cpuRegimeSim';
import type { BootstrapBlocksData } from '../model/bootstrap';
import { snapCountForSteps, snapStrideForSteps } from '../model/history';
import { REGIME_CALIBRATION_F32 } from '../regime/artifact';
import { snapYearAt } from '../stats/snapStats';

export type FutureTier = 'depleted' | 'tight' | 'comfort' | 'surge';

export interface StratifiedFuture {
  /** Rank 1 (earliest failure / lowest wealth) .. 100 (highest wealth). */
  rank: number;
  /** Snapshot year coordinates aligned with SnapshotStats axis. */
  years: number[];
  /** Portfolio real wealth (USD) at each snapshot slot. */
  snapWealth: number[];
  failed: boolean;
  failureYear: number | null;
  endingWealth: number;
  unfundedUsd: number;
  tier: FutureTier;
}

export interface SensitivityLever {
  id: string;
  label: string;
  detail: string;
  successRate: number;
  deltaPp: number;
  medianWealth: number;
}

export interface StratifiedPoolPath {
  failed: boolean;
  failureStep: number;
  failureYear: number | null;
  endingWealth: number;
  unfundedUsd: number;
  maxDrawdown: number;
  snapWealth: number[];
}

export interface VisualAnalyticsComputed {
  sampleSuccessRate: number;
  years: number[];
  sortedPool: StratifiedPoolPath[];
  futures: StratifiedFuture[];
  levers: SensitivityLever[];
  elapsedMs: number;
}

export type AnySimModel = SimParams['model'] | 'regime';

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

export function classifyFutureTier(failed: boolean, endingWealth: number): FutureTier {
  if (failed || endingWealth <= 1) return 'depleted';
  if (endingWealth >= 5_000_000) return 'surge';
  if (endingWealth >= 1_000_000) return 'comfort';
  return 'tight';
}

function fmtUsdShort(dollars: number): string {
  if (dollars >= 1_000_000) return `$${(dollars / 1_000_000).toFixed(1)}M`;
  if (dollars >= 1_000) return `$${(dollars / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
  return `$${Math.round(dollars)}`;
}

function runModelCpu(
  params: SimParams,
  modelOverride: AnySimModel,
  bootstrapData: BootstrapBlocksData | null,
  bondBlocks: Float32Array | null,
  includeHistory: boolean,
): CpuSimResult {
  if (modelOverride === 'regime') {
    return runCpuRegimeSim(params, REGIME_CALIBRATION_F32, { includeHistory });
  }
  const p: SimParams = { ...params, model: modelOverride };
  return runCpuSim(p, {
    bootstrapData: modelOverride === 'bootstrap' ? bootstrapData : null,
    bondBlocks: modelOverride === 'bootstrap' ? bondBlocks : null,
    includeHistory,
  });
}

export function selectStratifiedFutures(
  sortedPool: readonly StratifiedPoolPath[],
  years: readonly number[],
  targetSuccessRate: number | null | undefined,
): StratifiedFuture[] {
  if (sortedPool.length === 0) return [];
  const failedPool = sortedPool.filter((p) => p.failed);
  const survPool = sortedPool.filter((p) => !p.failed);

  const fallbackRate = survPool.length / sortedPool.length;
  const effRate =
    targetSuccessRate != null && Number.isFinite(targetSuccessRate)
      ? Math.max(0, Math.min(1, targetSuccessRate))
      : fallbackRate;

  const targetFail = Math.max(0, Math.min(100, Math.round((1 - effRate) * 100)));
  let failCount: number;
  if (failedPool.length === 0) failCount = 0;
  else if (survPool.length === 0) failCount = 100;
  else failCount = targetFail;

  const survCount = 100 - failCount;
  const picked: StratifiedPoolPath[] = [];

  for (let k = 0; k < failCount; k++) {
    const idx = Math.min(
      failedPool.length - 1,
      Math.floor(((k + 0.5) * failedPool.length) / failCount),
    );
    picked.push(failedPool[idx]);
  }
  for (let k = 0; k < survCount; k++) {
    const idx = Math.min(
      survPool.length - 1,
      Math.floor(((k + 0.5) * survPool.length) / survCount),
    );
    picked.push(survPool[idx]);
  }

  return picked.map((p, idx) => ({
    rank: idx + 1,
    years: years as number[],
    snapWealth: p.snapWealth,
    failed: p.failed,
    failureYear: p.failureYear,
    endingWealth: p.endingWealth,
    unfundedUsd: p.unfundedUsd,
    tier: classifyFutureTier(p.failed, p.endingWealth),
  }));
}

interface LeverSpec {
  id: string;
  label: string;
  detail: string;
  modelOverride?: AnySimModel;
  deltaParams: Partial<SimParams>;
}

function buildSensitivitySpecs(params: SimParams): LeverSpec[] {
  const specs: LeverSpec[] = [];

  const downSpend = Math.max(0, params.withdrawal - 500);
  if (downSpend < params.withdrawal) {
    specs.push({
      id: 'spend-down',
      label: `Spend -$500 (${fmtUsdShort(downSpend)})`,
      detail: `Cut monthly draw from ${fmtUsdShort(params.withdrawal)} to ${fmtUsdShort(downSpend)}`,
      deltaParams: { withdrawal: downSpend },
    });
  }

  const upSpend = params.withdrawal + 500;
  specs.push({
    id: 'spend-up',
    label: `Spend +$500 (${fmtUsdShort(upSpend)})`,
    detail: `Raise monthly draw from ${fmtUsdShort(params.withdrawal)} to ${fmtUsdShort(upSpend)}`,
    deltaParams: { withdrawal: upSpend },
  });

  if (params.retireYear + 3 <= params.horizonYears - 1) {
    const nextRetire = params.retireYear + 3;
    specs.push({
      id: 'retire-later',
      label: 'Retire 3 yrs later',
      detail: `Shift retirement from Year ${params.retireYear} to Year ${nextRetire}`,
      deltaParams: { retireYear: nextRetire },
    });
  } else if (params.retireYear >= 3) {
    const prevRetire = params.retireYear - 3;
    specs.push({
      id: 'retire-earlier',
      label: 'Retire 3 yrs earlier',
      detail: `Shift retirement from Year ${params.retireYear} to Year ${prevRetire}`,
      deltaParams: { retireYear: prevRetire },
    });
  }

  if (params.glidepath === null) {
    specs.push({
      id: 'glidepath-on',
      label: 'Glidepath 100→40%',
      detail: 'Taper equity mix from 100% to 40% vs 100% equity',
      deltaParams: { glidepath: { start: 1.0, end: 0.4 } },
    });
  } else {
    specs.push({
      id: 'glidepath-off',
      label: 'All-equity (no glide)',
      detail: 'Hold 100% equity instead of tapering down to bonds',
      deltaParams: { glidepath: null },
    });
  }

  if (params.horizonYears <= 35) {
    const nextHoriz = params.horizonYears + 5;
    specs.push({
      id: 'horizon-longer',
      label: `Extend horizon (${nextHoriz}y)`,
      detail: `Test longevity over ${nextHoriz} yrs instead of ${params.horizonYears} yrs`,
      deltaParams: { horizonYears: nextHoriz },
    });
  } else {
    const prevHoriz = Math.max(10, params.horizonYears - 5);
    specs.push({
      id: 'horizon-shorter',
      label: `Shorten horizon (${prevHoriz}y)`,
      detail: `Test shorter ${prevHoriz}-yr horizon vs ${params.horizonYears} yrs`,
      deltaParams: { horizonYears: prevHoriz },
    });
  }

  if (params.model !== 'gbm') {
    specs.push({
      id: 'model-gbm',
      label: 'Model: GBM vs cur',
      detail: `Normal log-return GBM (mu ${(params.mu * 100).toFixed(1)}%, sigma ${(params.sigma * 100).toFixed(1)}%) vs ${params.model}`,
      modelOverride: 'gbm',
      deltaParams: { model: 'gbm' },
    });
  } else {
    specs.push({
      id: 'model-bootstrap',
      label: 'Model: Boot vs GBM',
      detail: 'Historical 1926–2025 block bootstrap vs Gaussian GBM',
      modelOverride: 'bootstrap',
      deltaParams: { model: 'bootstrap' },
    });
  }

  return specs;
}

export function computeVisualAnalytics(
  params: SimParams,
  bootstrapData: BootstrapBlocksData | null,
  bondBlocks: Float32Array | null,
  targetSuccessRate?: number | null,
): VisualAnalyticsComputed {
  const t0 = performance.now();
  const sampleCount = Math.min(1_200, Math.max(100, params.pathCount));
  const sampleParams: SimParams = { ...params, pathCount: sampleCount as SimParams['pathCount'] };
  const sim = runModelCpu(sampleParams, sampleParams.model, bootstrapData, bondBlocks, true);

  const steps = Math.round(sampleParams.horizonYears * 12);
  const snapStride = snapStrideForSteps(steps);
  const snapCount = snapCountForSteps(steps, snapStride);
  const years = Array.from({ length: snapCount }, (_, s) =>
    snapYearAt(s, { snapCount, snapStrideMonths: snapStride }, sampleParams.horizonYears),
  );
  const hist = sim.history!;

  const sortedPool: StratifiedPoolPath[] = Array.from({ length: sampleCount }, (_, i) => {
    const failStep = sim.failureStep[i];
    const failed = failStep >= 0;
    const failureYear = failed ? round2((failStep + 1) / 12) : null;
    const endingWealth = Math.round(sim.terminalWealth[i]);
    const unfundedUsd =
      failureYear === null
        ? 0
        : Math.round(Math.max(0, sampleParams.horizonYears - failureYear) * 12 * sampleParams.withdrawal);
    const snapWealth: number[] = new Array<number>(snapCount);
    const baseOffset = i * snapCount;
    for (let s = 0; s < snapCount; s++) {
      snapWealth[s] = Math.round(hist[baseOffset + s]);
    }
    return {
      failed,
      failureStep: failStep,
      failureYear,
      endingWealth,
      unfundedUsd,
      maxDrawdown: sim.maxDrawdown[i],
      snapWealth,
    };
  }).sort((a, b) => {
    if (a.failed !== b.failed) return a.failed ? -1 : 1;
    if (a.failed && b.failed) {
      if (a.failureStep !== b.failureStep) return a.failureStep - b.failureStep;
      return b.maxDrawdown - a.maxDrawdown;
    }
    return a.endingWealth - b.endingWealth;
  });

  // Paired Common Random Numbers sensitivity baseline at 2,000 paths (speedy + low variance)
  const crnCount = Math.min(2_000, Math.max(500, params.pathCount));
  const crnBaseParams: SimParams = { ...params, pathCount: crnCount as SimParams['pathCount'] };
  const crnBaseSim = runModelCpu(crnBaseParams, crnBaseParams.model, bootstrapData, bondBlocks, false);
  const crnBaseRate = crnBaseSim.stats.successRate;

  const specs = buildSensitivitySpecs(crnBaseParams);
  const levers: SensitivityLever[] = specs
    .map((spec) => {
      const p: SimParams = { ...crnBaseParams, ...spec.deltaParams };
      const altSim = runModelCpu(
        p,
        spec.modelOverride ?? p.model,
        bootstrapData,
        bondBlocks,
        false,
      );
      return {
        id: spec.id,
        label: spec.label,
        detail: spec.detail,
        successRate: altSim.stats.successRate,
        deltaPp: Math.round((altSim.stats.successRate - crnBaseRate) * 1000) / 10,
        medianWealth: Math.round(altSim.stats.percentiles.p50),
      };
    })
    .sort((a, b) => Math.abs(b.deltaPp) - Math.abs(a.deltaPp));

  const futures = selectStratifiedFutures(
    sortedPool,
    years,
    targetSuccessRate ?? sim.stats.successRate,
  );

  return {
    sampleSuccessRate: sim.stats.successRate,
    years,
    sortedPool,
    futures,
    levers,
    elapsedMs: Math.round(performance.now() - t0),
  };
}

// ============================================================================
// 4-Model Restraint Hero & Click-to-Open Cell Drill-Down Analytics
// ============================================================================

export const FOUR_MODEL_KEYS: readonly FrontierModelKey[] = [
  'regime',
  'bootstrap',
  'gbm',
  'fattail',
];

export const DENSITY_BIN_COUNT = 24;
export const QUICK_MATRIX_PATH_COUNT = 2_000;

export interface FourModelCurveSummary {
  model: FrontierModelKey;
  successRate: number;
  medianWealth: number;
  worstDecileDD: number;
  medianFailYear: number | null;
  medianShortfallYrs: number | null;
  medianUnfundedUsd: number;
  p10: number[];
  p25: number[];
  p50: number[];
  p75: number[];
  p90: number[];
  densityBins: number[];
}

export interface QuickMatrixCell {
  spend: number;
  rate: number;
}

export interface QuickFrontierModelRow {
  model: FrontierModelKey;
  cap90: number | null;
  cells: QuickMatrixCell[];
}

export interface QuickFrontierMatrix {
  spendCols: number[];
  robustSpend: number | null;
  models: QuickFrontierModelRow[];
}

export interface FourModelSnapshot {
  years: number[];
  densityPivot: number;
  densityMax: number;
  models: Record<FrontierModelKey, FourModelCurveSummary>;
  ghostPaths: number[][];
  quickMatrix: QuickFrontierMatrix;
  elapsedMs: number;
}

export interface CellDrilldownDetail {
  model: FrontierModelKey;
  spend: number;
  years: number[];
  summary: FourModelCurveSummary;
  peerRates: Record<FrontierModelKey, number>;
  survivalTiles: FutureTier[];
  elapsedMs: number;
}

function summarizeFourModelRun(
  model: FrontierModelKey,
  sim: CpuSimResult,
  simN: number,
  snaps: number,
  densityPivot: number,
  densityMax: number,
): FourModelCurveSummary {
  const hist = sim.history!;
  const p10: number[] = [];
  const p25: number[] = [];
  const p50: number[] = [];
  const p75: number[] = [];
  const p90: number[] = [];
  const col = new Float64Array(simN);

  for (let s = 0; s < snaps; s++) {
    for (let i = 0; i < simN; i++) {
      col[i] = hist[i * snaps + s];
    }
    col.sort();
    p10.push(Math.round(quantile(col, 0.1)));
    p25.push(Math.round(quantile(col, 0.25)));
    p50.push(Math.round(quantile(col, 0.5)));
    p75.push(Math.round(quantile(col, 0.75)));
    p90.push(Math.round(quantile(col, 0.9)));
  }

  const den = Math.log10(1 + densityMax / densityPivot);
  const counts = new Array<number>(DENSITY_BIN_COUNT).fill(0);
  for (let i = 0; i < simN; i++) {
    const w = sim.terminalWealth[i];
    if (sim.failureStep[i] >= 0 || w <= 1) {
      counts[0] += 1;
    } else {
      const norm = Math.min(1, Math.max(0, Math.log10(1 + w / densityPivot) / den));
      const bin = 1 + Math.min(DENSITY_BIN_COUNT - 2, Math.floor(norm * (DENSITY_BIN_COUNT - 1)));
      counts[bin] += 1;
    }
  }
  const densityBins = counts.map((c) => Math.round((c / simN) * 10000) / 10000);

  return {
    model,
    successRate: sim.stats.successRate,
    medianWealth: Math.round(sim.stats.percentiles.p50),
    worstDecileDD: sim.stats.worstDecileMaxDD,
    medianFailYear:
      sim.stats.medianFailureYear === null ? null : round2(sim.stats.medianFailureYear),
    medianShortfallYrs:
      sim.magnitude.medianShortfallYears === null ? null : round2(sim.magnitude.medianShortfallYears),
    medianUnfundedUsd:
      sim.magnitude.medianUnfundedObligation === null
        ? 0
        : Math.round(sim.magnitude.medianUnfundedObligation),
    p10,
    p25,
    p50,
    p75,
    p90,
    densityBins,
  };
}

function estimateCap90Quick(
  params: SimParams,
  model: FrontierModelKey,
  bootstrapData: BootstrapBlocksData | null,
  bondBlocks: Float32Array | null,
): number | null {
  const probeParams: SimParams = {
    ...params,
    pathCount: 1_500 as SimParams['pathCount'],
  };
  let lo = 0;
  let hi = Math.max(8_000, Math.round(params.initialWealth * 0.015), Math.round(params.withdrawal * 2.5));
  const atZero = runModelCpu({ ...probeParams, withdrawal: 0 }, model, bootstrapData, bondBlocks, false);
  if (atZero.stats.successRate < 0.9) return null;
  const atHi = runModelCpu({ ...probeParams, withdrawal: hi }, model, bootstrapData, bondBlocks, false);
  if (atHi.stats.successRate >= 0.9) return hi;

  for (let iter = 0; iter < 8; iter++) {
    const mid = Math.round((lo + hi) / 2);
    const res = runModelCpu({ ...probeParams, withdrawal: mid }, model, bootstrapData, bondBlocks, false);
    if (res.stats.successRate >= 0.9) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  return Math.round((lo + hi) / 2);
}

function buildQuickSpendCols(params: SimParams): number[] {
  const baseW = Math.max(500, params.withdrawal);
  const stepUnit = params.initialWealth >= 3_000_000 ? 1_000 : params.initialWealth <= 400_000 ? 250 : 500;
  const center = Math.max(stepUnit * 4, Math.round(baseW / stepUnit) * stepUnit);
  const start = Math.max(stepUnit, center - stepUnit * 5);
  return Array.from({ length: 9 }, (_, i) => start + i * stepUnit);
}

function computeHeroCore(
  params: SimParams,
  bootstrapData: BootstrapBlocksData | null,
  bondBlocks: Float32Array | null,
) {
  const simN = Math.min(2_500, Math.max(500, params.pathCount));
  const sampleParams: SimParams = { ...params, pathCount: simN as SimParams['pathCount'] };

  const steps = Math.round(sampleParams.horizonYears * 12);
  const snapStride = snapStrideForSteps(steps);
  const snapCount = snapCountForSteps(steps, snapStride);
  const years = Array.from({ length: snapCount }, (_, s) =>
    snapYearAt(s, { snapCount, snapStrideMonths: snapStride }, sampleParams.horizonYears),
  );

  const runs: Record<FrontierModelKey, CpuSimResult> = {
    gbm: runModelCpu(sampleParams, 'gbm', bootstrapData, bondBlocks, true),
    bootstrap: runModelCpu(sampleParams, 'bootstrap', bootstrapData, bondBlocks, true),
    fattail: runModelCpu(sampleParams, 'fattail', bootstrapData, bondBlocks, true),
    regime: runModelCpu(sampleParams, 'regime', bootstrapData, bondBlocks, true),
  };

  let peakP75 = Math.max(params.initialWealth * 25, 25_000_000);
  const densityPivot = Math.max(80_000, params.initialWealth * 0.18);
  for (const k of FOUR_MODEL_KEYS) {
    const p = runs[k].stats.percentiles.p75;
    if (p > peakP75) peakP75 = p;
  }
  const densityMax = Math.max(params.initialWealth * 25, peakP75 * 1.15);

  const models: Record<FrontierModelKey, FourModelCurveSummary> = {
    gbm: summarizeFourModelRun('gbm', runs.gbm, simN, snapCount, densityPivot, densityMax),
    bootstrap: summarizeFourModelRun('bootstrap', runs.bootstrap, simN, snapCount, densityPivot, densityMax),
    fattail: summarizeFourModelRun('fattail', runs.fattail, simN, snapCount, densityPivot, densityMax),
    regime: summarizeFourModelRun('regime', runs.regime, simN, snapCount, densityPivot, densityMax),
  };

  // Extract 48 monochrome sample trajectories stratified across bootstrap outcomes
  const boot = runs.bootstrap;
  const bootHist = boot.history!;
  const sortedIdx = Array.from({ length: simN }, (_, i) => ({
    i,
    failed: boot.failureStep[i] >= 0,
    failStep: boot.failureStep[i],
    endW: boot.terminalWealth[i],
  })).sort((a, b) => {
    if (a.failed !== b.failed) return a.failed ? -1 : 1;
    if (a.failed && b.failed) return a.failStep - b.failStep;
    return a.endW - b.endW;
  });

  const ghostCount = 48;
  const ghostPaths = Array.from({ length: ghostCount }, (_, k) => {
    const pick = sortedIdx[Math.floor(((k + 0.5) * simN) / ghostCount)].i;
    const arr = new Array<number>(snapCount);
    const offset = pick * snapCount;
    for (let s = 0; s < snapCount; s++) arr[s] = Math.round(bootHist[offset + s]);
    return arr;
  });

  return { years, densityPivot, densityMax, models, ghostPaths };
}

export function computeFourModelHeroOnly(
  params: SimParams,
  bootstrapData: BootstrapBlocksData | null,
  bondBlocks: Float32Array | null,
  cachedCap90?: Partial<Record<FrontierModelKey, number | null>>,
): FourModelSnapshot {
  const t0 = performance.now();
  const core = computeHeroCore(params, bootstrapData, bondBlocks);
  const spendCols = buildQuickSpendCols(params);
  const rows: QuickFrontierModelRow[] = FOUR_MODEL_KEYS.map((model) => ({
    model,
    cap90: cachedCap90 && model in cachedCap90 ? (cachedCap90[model] ?? null) : null,
    cells: [],
  }));
  const validCaps = rows.map((r) => r.cap90).filter((v): v is number => v !== null);
  const robustSpend =
    cachedCap90 && validCaps.length === FOUR_MODEL_KEYS.length ? Math.min(...validCaps) : null;
  return {
    ...core,
    quickMatrix: {
      spendCols,
      robustSpend,
      models: rows,
    },
    elapsedMs: Math.round(performance.now() - t0),
  };
}

export function computeQuickMatrixOnly(
  params: SimParams,
  bootstrapData: BootstrapBlocksData | null,
  bondBlocks: Float32Array | null,
  cachedCap90?: Partial<Record<FrontierModelKey, number | null>>,
): QuickFrontierMatrix {
  const spendCols = buildQuickSpendCols(params);
  const qParams: SimParams = {
    ...params,
    pathCount: QUICK_MATRIX_PATH_COUNT as SimParams['pathCount'],
  };
  const quickRows: QuickFrontierModelRow[] = FOUR_MODEL_KEYS.map((model) => {
    const hasCachedCap = cachedCap90 !== undefined && model in cachedCap90;
    const cap90 = hasCachedCap
      ? (cachedCap90[model] ?? null)
      : estimateCap90Quick(params, model, bootstrapData, bondBlocks);
    const cells: QuickMatrixCell[] = spendCols.map((spend) => {
      const r = runModelCpu({ ...qParams, withdrawal: spend }, model, bootstrapData, bondBlocks, false);
      return { spend, rate: r.stats.successRate };
    });
    return { model, cap90, cells };
  });

  const caps = quickRows.map((r) => r.cap90).filter((v): v is number => v !== null);
  const robustSpend = caps.length === FOUR_MODEL_KEYS.length ? Math.min(...caps) : null;
  return { spendCols, robustSpend, models: quickRows };
}

export function computeFourModelSnapshot(
  params: SimParams,
  bootstrapData: BootstrapBlocksData | null,
  bondBlocks: Float32Array | null,
  cachedCap90?: Partial<Record<FrontierModelKey, number | null>>,
): FourModelSnapshot {
  const t0 = performance.now();
  const core = computeHeroCore(params, bootstrapData, bondBlocks);
  const quickMatrix = computeQuickMatrixOnly(params, bootstrapData, bondBlocks, cachedCap90);
  return {
    ...core,
    quickMatrix,
    elapsedMs: Math.round(performance.now() - t0),
  };
}

export function computeCellDrilldown(
  params: SimParams,
  model: FrontierModelKey,
  spend: number,
  bootstrapData: BootstrapBlocksData | null,
  bondBlocks: Float32Array | null,
): CellDrilldownDetail {
  const t0 = performance.now();
  const simN = QUICK_MATRIX_PATH_COUNT;
  const p: SimParams = {
    ...params,
    pathCount: simN as SimParams['pathCount'],
    withdrawal: spend,
  };
  const steps = Math.round(p.horizonYears * 12);
  const snapStride = snapStrideForSteps(steps);
  const snapCount = snapCountForSteps(steps, snapStride);
  const years = Array.from({ length: snapCount }, (_, s) =>
    snapYearAt(s, { snapCount, snapStrideMonths: snapStride }, p.horizonYears),
  );

  const sim = runModelCpu(p, model, bootstrapData, bondBlocks, true);
  const densityPivot = Math.max(80_000, params.initialWealth * 0.18);
  const densityMax = Math.max(params.initialWealth * 25, sim.stats.percentiles.p75 * 1.15);
  const summary = summarizeFourModelRun(model, sim, simN, snapCount, densityPivot, densityMax);

  const peerParams: SimParams = {
    ...p,
    pathCount: QUICK_MATRIX_PATH_COUNT as SimParams['pathCount'],
  };
  const peerRates: Record<FrontierModelKey, number> = {
    gbm: model === 'gbm' ? summary.successRate : runModelCpu(peerParams, 'gbm', bootstrapData, bondBlocks, false).stats.successRate,
    bootstrap: model === 'bootstrap' ? summary.successRate : runModelCpu(peerParams, 'bootstrap', bootstrapData, bondBlocks, false).stats.successRate,
    fattail: model === 'fattail' ? summary.successRate : runModelCpu(peerParams, 'fattail', bootstrapData, bondBlocks, false).stats.successRate,
    regime: model === 'regime' ? summary.successRate : runModelCpu(peerParams, 'regime', bootstrapData, bondBlocks, false).stats.successRate,
  };

  // 20 stratified outcome tiles showing tier proportion cleanly
  const sorted = Array.from({ length: simN }, (_, i) => ({
    failed: sim.failureStep[i] >= 0,
    endW: sim.terminalWealth[i],
  })).sort((a, b) => {
    if (a.failed !== b.failed) return a.failed ? -1 : 1;
    return a.endW - b.endW;
  });

  const base = Math.max(100_000, params.initialWealth);
  const survivalTiles: FutureTier[] = Array.from({ length: 20 }, (_, k) => {
    const pick = sorted[Math.floor(((k + 0.5) * simN) / 20)];
    if (pick.failed || pick.endW <= 1) return 'depleted';
    if (pick.endW >= base * 5) return 'surge';
    if (pick.endW >= base) return 'comfort';
    return 'tight';
  });

  return {
    model,
    spend,
    years,
    summary,
    peerRates,
    survivalTiles,
    elapsedMs: Math.round(performance.now() - t0),
  };
}
