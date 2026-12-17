/**
 * SimDriver.tsx — GPU-mode simulation driver.
 *
 * Driven by committedParams (150 ms debounced from sliders, immediate on
 * discrete actions) using the initialized WebGPURenderer passed from
 * GpuComputeHost.
 */
import { useEffect, useMemo } from 'react';
import type { WebGPURenderer } from 'three/webgpu';
import historicalReturnsJson from '../data/historicalReturns.json';
import {
  parseBootstrapBlocksFile,
  type BootstrapBlocksData,
  type BootstrapBlocksFile,
} from '../sim/model/bootstrap';
import { runSimulation } from '../sim/runSimulation';
import { recomputeStats } from '../sim/stats/recomputeStats';
import {
  computeStats,
  type ComputedStats,
} from '../sim/stats/computeStats';
import { secondaryModels } from '../sim/model/triangulation';
import {
  modelOutcome,
  orderedModelComparison,
  type ModelOutcome,
  type ShippedModelKey,
} from '../sim/frontier/modelComparison';
import {
  frontierEvaluationBudget,
} from '../sim/frontier/computeFrontier';
import { runGpuRobustnessFrontier } from '../sim/frontier/gpuFrontier';
import { runSnapHistPassesAndRead } from '../sim/stats/snapReadback';
import {
  PREVIEW_PATH_COUNT,
  useSimStore,
  type SimParams,
  type TriStats,
} from '../store/simStore';
import { useFrontierStore } from '../store/frontierStore';
import { createGpuWorkCoordinator } from './gpuWorkCoordinator';
import { simRuntime } from './simRuntime';

const PREVIEW_DEBOUNCE_MS = 200;

export function SimDriver({ renderer }: { renderer: WebGPURenderer }) {
  const mode = useSimStore((s) => s.mode);

  const bootstrapData = useMemo<BootstrapBlocksData | null>(() => {
    try {
      return parseBootstrapBlocksFile(
        historicalReturnsJson as unknown as BootstrapBlocksFile,
      );
    } catch (err) {
      console.error('[SimDriver] failed to parse historicalReturns.json:', err);
      return null;
    }
  }, []);

  useEffect(() => {
    if (mode !== 'gpu') {
      return;
    }

    let disposed = false;
    const coordinator = createGpuWorkCoordinator();

    const runPipeline = async (
      params: SimParams,
      withSafeWithdrawal: boolean,
      preview = false,
    ): Promise<void> => {
      if (disposed) return;
      // Full runs, previews, and SWR all own the shared buffers. Abort and
      // invalidate a frontier before this pipeline can dispatch to the GPU.
      const work = coordinator.beginNormal();
      // Abort any in-flight run — one fresh AbortController per change
      // (CONTRACTS_STATS.md §4/§6). Also covers preview runs: the commit's
      // full-count sim (or a newer preview) aborts a stale preview.
      const { signal } = work;
      if (
        work.supersededFrontier
        && useFrontierStore.getState().status === 'running'
      ) {
        useFrontierStore.getState().clear();
      }

      const {
        markRecomputing,
        setStats,
        setSnapshotStats,
        setPreviewMode,
        setMagnitudeStats,
        setTriStats,
        setModelComparison,
      } = useSimStore.getState();
      markRecomputing(true);
      try {
        await work.waitForPriorOwners;
        if (!work.isCurrent()) return;
        await runSimulation({ renderer, params, bootstrapData, signal });
        if (!work.isCurrent()) return;
        let primaryComputed: ComputedStats | null = null;
        let stats;
        if (withSafeWithdrawal) {
          stats = await recomputeStats(renderer, {
              params,
              bootstrapData,
              signal,
              withSafeWithdrawal: true,
              onMagnitudeStats: setMagnitudeStats,
            });
        } else {
          primaryComputed = await computeStats(renderer, { params, signal });
          setMagnitudeStats(primaryComputed.magnitude);
          stats = primaryComputed.stats;
        }
        if (!work.isCurrent()) return;
        setStats(stats);
        const snap = await runSnapHistPassesAndRead(renderer, params);
        if (!work.isCurrent()) return;
        setSnapshotStats(snap);
        setPreviewMode(preview);

        if (!preview && !withSafeWithdrawal) {
          if (!primaryComputed) {
            throw new Error('SimDriver: primary statistics missing');
          }
          const successRates: TriStats['successRates'] = {
            gbm: 0,
            bootstrap: 0,
            fattail: 0,
          };
          const outcomes = new Map<ShippedModelKey, ModelOutcome>();
          successRates[params.model] = stats.successRate;
          outcomes.set(
            params.model,
            modelOutcome(params.model, primaryComputed),
          );
          for (const model of secondaryModels(params.model)) {
            const secondaryParams = { ...params, model };
            await runSimulation({
              renderer,
              params: secondaryParams,
              bootstrapData,
              signal,
            });
            const secondary = await computeStats(renderer, {
              params: secondaryParams,
              signal,
            });
            if (!work.isCurrent()) return;
            successRates[model] = secondary.stats.successRate;
            outcomes.set(model, modelOutcome(model, secondary));
          }

          // Secondary runs overwrite shared GPU buffers. Restore the selected
          // model before publishing the range so the scene remains primary.
          await runSimulation({
            renderer,
            params,
            bootstrapData,
            signal,
          });
          if (!work.isCurrent()) return;
          const comparison = orderedModelComparison(outcomes, params);
          setTriStats({ successRates, computedAt: 0 });
          setModelComparison(comparison);
        }
      } catch (err) {
        // Superseded work is not an error — the newer run owns the store.
        // Swallow ONLY rejections caused by our own AbortController: a
        // failing WebGPU device also rejects with an 'AbortError'-named
        // DOMException (e.g. mapAsync on a destroyed device), and that one
        // is real and must surface in the console.
        if (signal.aborted) return;
        console.error('[SimDriver] GPU simulation failed:', err);
      } finally {
        if (work.isCurrent()) markRecomputing(false);
        work.settle();
      }
    };

    // On-demand SWR entry point for SwrButton: re-enters this pipeline for
    // the CURRENT committed params (aborts whatever is in flight first).
    const requestSafeWithdrawal = () => {
      void runPipeline(useSimStore.getState().committedParams, true);
    };
    simRuntime.requestSafeWithdrawal = requestSafeWithdrawal;

    const requestRobustnessFrontier = () => {
      // Keep the reference: a later committed object identity makes this
      // request stale even when its values happen to compare equal.
      if (disposed) return;
      const captured = useSimStore.getState().committedParams;
      const work = coordinator.beginFrontier();
      const { signal } = work;
      const frontierStore = useFrontierStore.getState();
      frontierStore.begin(
        frontierEvaluationBudget(captured.withdrawal),
      );
      void (async () => {
        const isCurrentFrontier = () => {
          const current = useSimStore.getState();
          return work.isCurrent()
            && !signal.aborted
            && current.mode === 'gpu'
            && current.committedParams === captured;
        };

        try {
          // Abort is cooperative. Await the normal finally and any prior
          // frontier terminal work so only one shared-buffer owner runs.
          await work.waitForPriorOwners;
          if (!isCurrentFrontier()) return;
          if (work.supersededNormal) {
            useSimStore.getState().markRecomputing(false);
          }

          const result = await runGpuRobustnessFrontier(
            {
              renderer,
              runSimulation: async (params, runSignal) => {
                await runSimulation({
                  renderer,
                  params,
                  bootstrapData,
                  signal: runSignal,
                });
              },
              readOutcome: async (params, readSignal) => modelOutcome(
                params.model,
                await computeStats(renderer, { params, signal: readSignal }),
              ),
            },
            {
              params: captured,
              signal,
              onProgress: (progress) => {
                if (isCurrentFrontier()) {
                  useFrontierStore.getState().setProgress(progress);
                }
              },
            },
          );
          if (!isCurrentFrontier()) return;
          useFrontierStore.getState().complete(result);
        } catch (error: unknown) {
          if (!isCurrentFrontier()) return;
          useFrontierStore
            .getState()
            .fail(error instanceof Error ? error.message : String(error));
        } finally {
          work.settle();
        }
      })();
    };
    simRuntime.requestRobustnessFrontier = requestRobustnessFrontier;

    // Seed the first run so the scene isn't empty, then re-sim on each
    // debounced commit. Full sims subscribe to committedParams, NEVER
    // params (the UI layer's wiring contract) — with ONE viz2 exception below:
    // the capped 10k live-drag preview watches `params` directly.
    let lastCommitted = useSimStore.getState().committedParams;
    let lastPreviewParams = useSimStore.getState().params;
    let previewTimer: ReturnType<typeof setTimeout> | null = null;
    const clearPreviewTimer = () => {
      if (previewTimer !== null) {
        clearTimeout(previewTimer);
        previewTimer = null;
      }
    };
    void runPipeline(lastCommitted, false);
    const unsubscribe = useSimStore.subscribe((state) => {
      if (state.committedParams !== lastCommitted) {
        lastCommitted = state.committedParams;
        lastPreviewParams = state.committedParams;
        // A commit supersedes any pending preview — otherwise a stale
        // preview timer could fire after the full sim started and abort it.
        clearPreviewTimer();
        void runPipeline(state.committedParams, false);
        return;
      }
      // viz2 live-drag morph: params moved while uncommitted → schedule a
      // capped preview (abortable through the same pipeline). The 200 ms
      // debounce deliberately trails the UI layer's 150 ms commit debounce; the
      // timer is re-armed on every params change, so a settled drag commits
      // first and cancels the preview above.
      if (
        state.params !== lastPreviewParams &&
        state.params !== state.committedParams
      ) {
        lastPreviewParams = state.params;
        clearPreviewTimer();
        const previewParams = state.params;
        previewTimer = setTimeout(() => {
          previewTimer = null;
          const s = useSimStore.getState();
          if (disposed || s.committedParams === previewParams) return;
          void runPipeline(
            { ...previewParams, pathCount: PREVIEW_PATH_COUNT },
            false,
            true,
          );
        }, PREVIEW_DEBOUNCE_MS);
      }
    });

    return () => {
      disposed = true;
      clearPreviewTimer();
      const frontierWasRunning = useFrontierStore.getState().status === 'running';
      coordinator.dispose();
      if (frontierWasRunning) useFrontierStore.getState().clear();
      useSimStore.getState().setPreviewMode(false);
      unsubscribe();
      if (simRuntime.requestSafeWithdrawal === requestSafeWithdrawal) {
        simRuntime.requestSafeWithdrawal = null;
      }
      if (simRuntime.requestRobustnessFrontier === requestRobustnessFrontier) {
        simRuntime.requestRobustnessFrontier = null;
      }
    };
  }, [mode, renderer, bootstrapData]);

  return null;
}
