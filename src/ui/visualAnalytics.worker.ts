import historicalReturnsJson from '../data/historicalReturns.json';
import type { FrontierModelKey } from '../sim/frontier/types';
import {
  parseBootstrapBlocksFile,
  type BootstrapBlocksData,
  type BootstrapBlocksFile,
} from '../sim/model/bootstrap';
import {
  computeCellDrilldown,
  computeFourModelSnapshot,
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
    const token = msg.type === 'inspect-cell' ? msg.cellToken : msg.token;
    const reply: VisualAnalyticsWorkerRes = {
      type: 'error',
      token,
      message: err instanceof Error ? err.message : String(err),
    };
    self.postMessage(reply);
  }
};
