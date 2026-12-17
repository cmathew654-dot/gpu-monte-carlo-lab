/**
 * snapStats.ts — per-snapshot distribution extraction for timeline quantiles,
 * distribution histograms, and cumulative shortfall curves.
 * Pure TypeScript (no DOM or three imports) sharing layout constants with
 * snapHistogram.tsl.ts as the single source of truth.
 */
import type { SnapshotStats } from '../../store/simStore';
import { SNAP_MAX } from '../model/history';

// ---------------------------------------------------------------------------
// Layout constants — MUST match snapHistogram.tsl.ts (single source of truth).
// ---------------------------------------------------------------------------

/** Per-snapshot wealth histogram resolution. */
export const SNAP_BINS = 96;
/** Fixed log10($) range: $1,000 → ~$316M (covers every plausible run). */
export const SNAP_LOG_LO = 3.0;
export const SNAP_LOG_SPAN = 5.5;
/** Wealth strictly above this counts as alive ($1 — dead paths read 0). */
export const SNAP_ALIVE_FLOOR = 1.0;
/** Packed buffer size in uints: SNAP_MAX rows × SNAP_BINS. */
export const SNAP_HIST_UINTS = SNAP_MAX * SNAP_BINS; // 3072 (12,288 B)

/** The five guide-line/cross-section quantile levels (frozen order). */
export const SNAP_QUANTILE_LEVELS = [0.05, 0.25, 0.5, 0.75, 0.95] as const;

/** Bin b's log10($) lower edge; bin width is uniform in log space. */
export function snapBinLogEdge(b: number): number {
  return SNAP_LOG_LO + (b / SNAP_BINS) * SNAP_LOG_SPAN;
}

/** Bin b's geometric-mean center in absolute $ (cross-section bar Y). */
export function snapBinCenterDollars(b: number): number {
  return Math.pow(10, snapBinLogEdge(b) + SNAP_LOG_SPAN / SNAP_BINS / 2);
}

/** Map a snapshot index to its display year along [0, horizonYears]. */
export function snapYearAt(
  snapIndex: number,
  snapshotStats: Pick<SnapshotStats, 'snapCount' | 'snapStrideMonths'>,
  horizonYears: number,
): number {
  if (snapIndex === snapshotStats.snapCount - 1) {
    return horizonYears;
  }
  return Math.min(horizonYears, (snapIndex * snapshotStats.snapStrideMonths) / 12);
}

// ---------------------------------------------------------------------------
// Decode + extract
// ---------------------------------------------------------------------------

export interface SnapExtractInput {
  /** Raw uint32 readback of snapHistBuffer (≥ SNAP_HIST_UINTS). */
  raw: Uint32Array;
  /** uSnapCount for the run these histograms were built from. */
  snapCount: number;
  /** uSnapStride for the run (months between snapshots). */
  snapStrideMonths: number;
  /** horizonYears × 12 for the run. */
  horizonMonths: number;
  /** Clock override for deterministic computedAt in tests. */
  now?: () => number;
}

/**
 * Extract survivor quantiles + cumulative failure from the raw per-snapshot
 * histogram readback. Returns null for a pristine/empty buffer (no active
 * paths — callers treat as "snapshot stats unavailable").
 *
 * Quantile convention: log-space in-bin interpolation (same as the stats module's
 * wealth histogram; locally linear CDF in log wealth). A bin's quantile
 * position is linearly interpolated across the bin's log width.
 */
export function extractSnapshotStats(input: SnapExtractInput): SnapshotStats | null {
  const { raw, snapCount, snapStrideMonths, horizonMonths } = input;
  if (raw.length < SNAP_HIST_UINTS) {
    throw new Error(
      `extractSnapshotStats: expected ≥${SNAP_HIST_UINTS} uints, got ${raw.length}`,
    );
  }
  const snaps = Math.min(Math.max(1, snapCount), SNAP_MAX);
  const hist = raw.slice(0, snaps * SNAP_BINS);

  const quantiles = new Float32Array(snaps * SNAP_QUANTILE_LEVELS.length);
  const cumFailure = new Float32Array(snaps);

  const rowSum = (s: number): number => {
    let n = 0;
    const base = s * SNAP_BINS;
    for (let b = 0; b < SNAP_BINS; b++) n += hist[base + b];
    return n;
  };

  const totalPaths = rowSum(0);
  if (totalPaths <= 0) return null; // pristine — reduce never ran

  const binWidth = SNAP_LOG_SPAN / SNAP_BINS;
  for (let s = 0; s < snaps; s++) {
    const base = s * SNAP_BINS;
    const n = rowSum(s);
    cumFailure[s] = 1 - n / totalPaths;
    if (n <= 0) continue; // quantiles stay 0 — renderers skip the snapshot

    for (let q = 0; q < SNAP_QUANTILE_LEVELS.length; q++) {
      const target = SNAP_QUANTILE_LEVELS[q] * n;
      let acc = 0;
      let logPos = SNAP_LOG_LO; // fallback: range floor
      for (let b = 0; b < SNAP_BINS; b++) {
        const c = hist[base + b];
        if (acc + c > target) {
          const frac = c > 0 ? (target - acc) / c : 0;
          logPos = snapBinLogEdge(b) + frac * binWidth;
          break;
        }
        acc += c;
        if (b === SNAP_BINS - 1) logPos = SNAP_LOG_LO + SNAP_LOG_SPAN;
      }
      quantiles[s * SNAP_QUANTILE_LEVELS.length + q] = Math.pow(10, logPos);
    }
  }

  return {
    snapCount: snaps,
    snapStrideMonths,
    horizonMonths,
    totalPaths,
    hist,
    quantiles,
    cumFailure,
    computedAt: input.now ? input.now() : Date.now(),
  };
}

// ---------------------------------------------------------------------------
// CPU-side builder (Node tests + standing reference; mirrors the GPU pass —
// same contract §9 history semantics: dead paths read 0 and are excluded).
// ---------------------------------------------------------------------------

/**
 * Build the packed per-snapshot histogram on the CPU from a pathHistory array.
 * `rowStride` defaults to SNAP_MAX (GPU padded layout) and can be set to
 * `snapCount` for compact CPU simulation history arrays.
 */
export function buildSnapHistCpu(
  history: Float32Array,
  pathCount: number,
  snapCount: number,
  rowStride: number = SNAP_MAX,
): Uint32Array {
  const out = new Uint32Array(SNAP_HIST_UINTS);
  const snaps = Math.min(snapCount, SNAP_MAX);
  for (let i = 0; i < pathCount; i++) {
    const rowBase = i * rowStride;
    for (let s = 0; s < snaps; s++) {
      const w = history[rowBase + s];
      if (!(w > SNAP_ALIVE_FLOOR)) continue; // dead / empty slot
      const t = (Math.log10(w) - SNAP_LOG_LO) / SNAP_LOG_SPAN;
      const b = Math.min(SNAP_BINS - 1, Math.max(0, Math.floor(t * SNAP_BINS)));
      out[s * SNAP_BINS + b]++;
    }
  }
  return out;
}
