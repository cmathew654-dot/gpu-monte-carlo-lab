import * as React from 'react';
import type { FrontierModelKey } from '../sim/frontier/types';
import type {
  CellDrilldownDetail,
  FourModelSnapshot,
  SensitivityLever,
  StratifiedFuture,
} from '../sim/visuals/visualAnalytics';
import type { SimParams } from '../store/simStore';
import type {
  VisualAnalyticsWorkerReq,
  VisualAnalyticsWorkerRes,
} from './visualAnalytics.worker';

export interface VisualAnalyticsState {
  futures: StratifiedFuture[] | null;
  levers: SensitivityLever[] | null;
  fourModel: FourModelSnapshot | null;
  computing: boolean;
  cellDetail: CellDrilldownDetail | null;
  cellLoading: boolean;
  inspectCell: (model: FrontierModelKey, spend: number) => void;
  clearCell: () => void;
}

export function useVisualAnalytics(
  params: SimParams,
  targetSuccessRate: number | null | undefined,
): VisualAnalyticsState {
  const [futures, setFutures] = React.useState<StratifiedFuture[] | null>(null);
  const [levers, setLevers] = React.useState<SensitivityLever[] | null>(null);
  const [fourModel, setFourModel] = React.useState<FourModelSnapshot | null>(null);
  const [computing, setComputing] = React.useState(false);

  const [cellDetail, setCellDetail] = React.useState<CellDrilldownDetail | null>(null);
  const [cellLoading, setCellLoading] = React.useState(false);

  const workerRef = React.useRef<Worker | null>(null);
  const tokenRef = React.useRef(0);
  const cellTokenRef = React.useRef(0);
  const completedParamsKeyRef = React.useRef<string | null>(null);
  const targetRateRef = React.useRef<number | null>(targetSuccessRate ?? null);
  targetRateRef.current = targetSuccessRate ?? null;

  const paramsKey = React.useMemo(
    () =>
      JSON.stringify([
        params.model,
        params.pathCount,
        params.horizonYears,
        params.retireYear,
        params.initialWealth,
        params.contribution,
        params.withdrawal,
        params.mu,
        params.sigma,
        params.glidepath?.start ?? null,
        params.glidepath?.end ?? null,
        params.seed,
      ]),
    [params],
  );

  React.useEffect(() => {
    if (typeof Worker === 'undefined') return undefined;
    const worker = new Worker(new URL('./visualAnalytics.worker.ts', import.meta.url), {
      type: 'module',
    });
    workerRef.current = worker;
    worker.onmessage = (event: MessageEvent<VisualAnalyticsWorkerRes>) => {
      const msg = event.data;
      if (msg.type === 'cell-result') {
        if (msg.cellToken !== cellTokenRef.current) return;
        setCellDetail(msg.detail);
        setCellLoading(false);
        return;
      }
      if (msg.type === 'result') {
        if (msg.token !== tokenRef.current) return;
        completedParamsKeyRef.current = msg.paramsKey;
        setFutures(msg.futures);
        setLevers(msg.levers);
        setFourModel(msg.fourModel);
        setComputing(false);
        return;
      }
      setComputing(false);
      setCellLoading(false);
    };
    return () => {
      worker.terminate();
      workerRef.current = null;
    };
  }, []);

  React.useEffect(() => {
    const worker = workerRef.current;
    if (!worker) return undefined;
    tokenRef.current += 1;
    const token = tokenRef.current;
    setComputing(true);
    setCellDetail(null);
    const req: VisualAnalyticsWorkerReq = {
      type: 'compute',
      token,
      paramsKey,
      params,
      targetSuccessRate: targetRateRef.current,
    };
    worker.postMessage(req);
    return undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paramsKey]);

  React.useEffect(() => {
    const worker = workerRef.current;
    if (!worker || completedParamsKeyRef.current !== paramsKey) return undefined;
    tokenRef.current += 1;
    const token = tokenRef.current;
    const req: VisualAnalyticsWorkerReq = {
      type: 'recalibrate',
      token,
      paramsKey,
      targetSuccessRate: targetSuccessRate ?? null,
    };
    worker.postMessage(req);
    return undefined;
  }, [paramsKey, targetSuccessRate]);

  const inspectCell = React.useCallback(
    (model: FrontierModelKey, spend: number) => {
      const worker = workerRef.current;
      if (!worker) return;
      cellTokenRef.current += 1;
      const cellToken = cellTokenRef.current;
      setCellLoading(true);
      const req: VisualAnalyticsWorkerReq = {
        type: 'inspect-cell',
        cellToken,
        params,
        model,
        spend,
      };
      worker.postMessage(req);
    },
    [params],
  );

  const clearCell = React.useCallback(() => {
    cellTokenRef.current += 1;
    setCellDetail(null);
    setCellLoading(false);
  }, []);

  return {
    futures,
    levers,
    fourModel,
    computing,
    cellDetail,
    cellLoading,
    inspectCell,
    clearCell,
  };
}
