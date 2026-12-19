import historicalReturnsJson from '../data/historicalReturns.json';
import type { FrontierModelKey } from '../sim/frontier/types';
import {
  parseBootstrapBlocksFile,
  type BootstrapBlocksData,
  type BootstrapBlocksFile,
} from '../sim/model/bootstrap';
import {
  computeCellDrilldown,
  computeFourModelHeroOnly,
  computeFourModelSnapshot,
  computeQuickMatrixOnly,
  computeVisualAnalytics,
  selectStratifiedFutures,
  type CellDrilldownDetail,
  type FourModelSnapshot,
  type SensitivityLever,
  type StratifiedFuture,
  type StratifiedPoolPath,
} from '../sim/visuals/visualAnalytics';
import type { SimParams } from '../store/simStore';

export type VisualAnalyticsWorkerReq =
  | {
      type: 'seed-cap90';
      params: SimParams;
      caps: Record<FrontierModelKey, number | null>;
    }
  | {
      type: 'compute-hero';
      token: number;
      paramsKey: string;
      params: SimParams;
    }
  | {
      type: 'compute-matrix';
      token: number;
      paramsKey: string;
      params: SimParams;
      targetSuccessRate: number | null;
    }
  | {
      type: 'compute';
      token: number;
      paramsKey: string;
      params: SimParams;
      targetSuccessRate: number | null;
    }
  | {
      type: 'recalibrate';
      token: number;
      paramsKey: string;
      targetSuccessRate: number | null;
    }
  | {
      type: 'inspect-cell';
      cellToken: number;
      params: SimParams;
      model: FrontierModelKey;
      spend: number;
    };

export type VisualAnalyticsWorkerRes =
  | {
      type: 'hero-partial';
      token: number;
      paramsKey: string;
      fourModel: FourModelSnapshot;
      hasCachedCaps: boolean;
      elapsedMs: number;
    }
  | {
      type: 'result';
      token: number;
      paramsKey: string;
      sampleSuccessRate: number;
      futures: StratifiedFuture[];
      levers: SensitivityLever[];
      fourModel: FourModelSnapshot;
      elapsedMs: number;
    }
  | {
      type: 'cell-result';
      cellToken: number;
      detail: CellDrilldownDetail;
    }
  | {
      type: 'error';
      token: number;
      message: string;
    };

let cachedBootstrap: BootstrapBlocksData | null | undefined;
function getBootstrap(): BootstrapBlocksData | null {
  if (cachedBootstrap === undefined) {
    cachedBootstrap = parseBootstrapBlocksFile(
      historicalReturnsJson as unknown as BootstrapBlocksFile,
    );
  }
  return cachedBootstrap;
}

let lastComputed: {
  paramsKey: string;
  sampleSuccessRate: number;
  years: number[];
  sortedPool: StratifiedPoolPath[];
  levers: SensitivityLever[];
  fourModel: FourModelSnapshot;
} | null = null;

let lastHero: {
  token: number;
  paramsKey: string;
  fourModel: FourModelSnapshot;
} | null = null;

let cachedCap90Entry: {
  key: string;
  caps: Record<FrontierModelKey, number | null>;
} | null = null;

function cap90CacheKey(p: SimParams): string {
  return JSON.stringify([
    p.horizonYears,
    p.retireYear,
    p.initialWealth,
    p.contribution,
    p.mu,
    p.sigma,
    p.glidepath?.start ?? null,
    p.glidepath?.end ?? null,
    p.seed,
  ]);
}

self.onmessage = (event: MessageEvent<VisualAnalyticsWorkerReq>) => {
  const msg = event.data;
  try {
    if (msg.type === 'seed-cap90') {
      cachedCap90Entry = { key: cap90CacheKey(msg.params), caps: msg.caps };
      return;
    }

    if (msg.type === 'recalibrate') {
      if (!lastComputed || lastComputed.paramsKey !== msg.paramsKey) return;
      const futures = selectStratifiedFutures(
        lastComputed.sortedPool,
        lastComputed.years,
        msg.targetSuccessRate ?? lastComputed.sampleSuccessRate,
      );
      const reply: VisualAnalyticsWorkerRes = {
        type: 'result',
        token: msg.token,
        paramsKey: msg.paramsKey,
        sampleSuccessRate: lastComputed.sampleSuccessRate,
        futures,
        levers: lastComputed.levers,
        fourModel: lastComputed.fourModel,
        elapsedMs: 1,
      };
      self.postMessage(reply);
      return;
    }

    const bootstrapData = getBootstrap();
    const bondBlocks = bootstrapData?.bondBlocks ?? null;

    if (msg.type === 'inspect-cell') {
      const detail = computeCellDrilldown(
        msg.params,
        msg.model,
        msg.spend,
        bootstrapData,
        bondBlocks,
      );
      const reply: VisualAnalyticsWorkerRes = {
        type: 'cell-result',
        cellToken: msg.cellToken,
        detail,
      };
      self.postMessage(reply);
      return;
    }

    if (msg.type === 'compute-hero') {
      const capKey = cap90CacheKey(msg.params);
      const cachedCaps = cachedCap90Entry?.key === capKey ? cachedCap90Entry.caps : undefined;
      const fourModel = computeFourModelHeroOnly(msg.params, bootstrapData, bondBlocks, cachedCaps);
      lastHero = { token: msg.token, paramsKey: msg.paramsKey, fourModel };
      const reply: VisualAnalyticsWorkerRes = {
        type: 'hero-partial',
        token: msg.token,
        paramsKey: msg.paramsKey,
        fourModel,
        hasCachedCaps: cachedCaps !== undefined,
        elapsedMs: fourModel.elapsedMs,
      };
      self.postMessage(reply);
      return;
    }

    if (msg.type === 'compute-matrix') {
      const t0 = performance.now();
      const capKey = cap90CacheKey(msg.params);
      const cachedCaps = cachedCap90Entry?.key === capKey ? cachedCap90Entry.caps : undefined;
      const quickMatrix = computeQuickMatrixOnly(msg.params, bootstrapData, bondBlocks, cachedCaps);
      if (!cachedCaps) {
        const nextCaps = {} as Record<FrontierModelKey, number | null>;
        for (const row of quickMatrix.models) nextCaps[row.model] = row.cap90;
        cachedCap90Entry = { key: capKey, caps: nextCaps };
      }
      const computed = computeVisualAnalytics(
        msg.params,
        bootstrapData,
        bondBlocks,
        msg.targetSuccessRate,
      );
      const baseHero =
        lastHero && lastHero.paramsKey === msg.paramsKey
          ? lastHero.fourModel
          : computeFourModelHeroOnly(msg.params, bootstrapData, bondBlocks, cachedCap90Entry?.caps);
      const fourModel: FourModelSnapshot = {
        ...baseHero,
        quickMatrix,
        elapsedMs: baseHero.elapsedMs + Math.round(performance.now() - t0),
      };
      lastComputed = {
        paramsKey: msg.paramsKey,
        sampleSuccessRate: computed.sampleSuccessRate,
        years: computed.years,
        sortedPool: computed.sortedPool,
        levers: computed.levers,
        fourModel,
      };
      const reply: VisualAnalyticsWorkerRes = {
        type: 'result',
        token: msg.token,
        paramsKey: msg.paramsKey,
        sampleSuccessRate: computed.sampleSuccessRate,
        futures: computed.futures,
        levers: computed.levers,
        fourModel,
        elapsedMs: computed.elapsedMs + Math.round(performance.now() - t0),
      };
      self.postMessage(reply);
      return;
    }

    const computed = computeVisualAnalytics(
      msg.params,
      bootstrapData,
      bondBlocks,
      msg.targetSuccessRate,
    );
    const capKey = cap90CacheKey(msg.params);
    const cachedCaps = cachedCap90Entry?.key === capKey ? cachedCap90Entry.caps : undefined;
    const fourModel = computeFourModelSnapshot(msg.params, bootstrapData, bondBlocks, cachedCaps);
    if (!cachedCaps) {
      const nextCaps = {} as Record<FrontierModelKey, number | null>;
      for (const row of fourModel.quickMatrix.models) {
        nextCaps[row.model] = row.cap90;
      }
      cachedCap90Entry = { key: capKey, caps: nextCaps };
    }

    lastComputed = {
      paramsKey: msg.paramsKey,
      sampleSuccessRate: computed.sampleSuccessRate,
      years: computed.years,
      sortedPool: computed.sortedPool,
      levers: computed.levers,
      fourModel,
    };
    const reply: VisualAnalyticsWorkerRes = {
      type: 'result',
      token: msg.token,
      paramsKey: msg.paramsKey,
      sampleSuccessRate: computed.sampleSuccessRate,
      futures: computed.futures,
      levers: computed.levers,
      fourModel,
      elapsedMs: computed.elapsedMs + fourModel.elapsedMs,
    };
    self.postMessage(reply);
  } catch (err) {
    const token = msg.type === 'inspect-cell' ? msg.cellToken : 'token' in msg ? msg.token : 0;
    const reply: VisualAnalyticsWorkerRes = {
      type: 'error',
      token,
      message: err instanceof Error ? err.message : String(err),
    };
    self.postMessage(reply);
  }
};
