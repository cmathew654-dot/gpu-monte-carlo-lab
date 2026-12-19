import { writeFileSync } from 'node:fs';
import historicalReturnsJson from '../src/data/historicalReturns.json';
import { parseBootstrapBlocksFile } from '../src/sim/model/bootstrap';
import { computeFourModelSnapshot, computeVisualAnalytics } from '../src/sim/visuals/visualAnalytics';
import { DEFAULT_SIM_PARAMS } from '../src/store/simStore';

const t0 = performance.now();
const bootstrap = parseBootstrapBlocksFile(historicalReturnsJson);
const bondBlocks = bootstrap?.bondBlocks ?? null;
const t1 = performance.now();
const fourModel = computeFourModelSnapshot(DEFAULT_SIM_PARAMS, bootstrap, bondBlocks);
const t2 = performance.now();
const visual = computeVisualAnalytics(DEFAULT_SIM_PARAMS, bootstrap, bondBlocks, null);
const t3 = performance.now();

const paramsKey = JSON.stringify([
  DEFAULT_SIM_PARAMS.model,
  DEFAULT_SIM_PARAMS.pathCount,
  DEFAULT_SIM_PARAMS.horizonYears,
  DEFAULT_SIM_PARAMS.retireYear,
  DEFAULT_SIM_PARAMS.initialWealth,
  DEFAULT_SIM_PARAMS.contribution,
  DEFAULT_SIM_PARAMS.withdrawal,
  DEFAULT_SIM_PARAMS.mu,
  DEFAULT_SIM_PARAMS.sigma,
  DEFAULT_SIM_PARAMS.glidepath?.start ?? null,
  DEFAULT_SIM_PARAMS.glidepath?.end ?? null,
  DEFAULT_SIM_PARAMS.seed,
]);

const out = {
  paramsKey,
  fourModel,
  sampleSuccessRate: visual.sampleSuccessRate,
  levers: visual.levers,
  futures: visual.futures,
};
const json = JSON.stringify(out);
writeFileSync('src/data/defaultSnapshot.json', json);
console.log(
  `parse=${(t1 - t0).toFixed(0)}ms fourModel=${(t2 - t1).toFixed(0)}ms visual=${(t3 - t2).toFixed(0)}ms size=${(json.length / 1024).toFixed(1)}KB`
);
