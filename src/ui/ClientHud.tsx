import * as React from 'react';
import {
  useSimStore,
  type MagnitudeStats,
  type SimMode,
  type SimParams,
  type SimStats,
} from '../store/simStore';
import { type FrontierStatus, useFrontierStore } from '../store/frontierStore';
import type { ModelComparison, RobustnessFrontier } from '../sim/frontier/types';
import { ParamSlider } from './controls';
import { fmtPct, fmtUSD, fmtUSDCompact } from './format';
import { GauntletPanel } from './GauntletPanel';
import {
  clientRobustSpendSentence,
  clientSaturationSentence,
  comparisonRange,
  isFrontierCurrent,
} from './frontierPresentation';
import type { ScenarioPreset } from './presets';
import type { StratifiedFuture } from '../sim/visuals/visualAnalytics';
import { ClientFateGrid } from './ClientFateGrid';
import { WealthFanChart } from './WealthFanChart';

function isPresetActive(preset: ScenarioPreset, params: SimParams): boolean {
  const entries = Object.entries(preset.params) as Array<[keyof SimParams, SimParams[keyof SimParams]]>;
  if (entries.length === 0) return false;
  return entries.every(([key, value]) => {
    if (key === 'glidepath') {
      if (value === null) return params.glidepath === null;
      if (params.glidepath === null || typeof value !== 'object') return false;
      return params.glidepath.start === value.start && params.glidepath.end === value.end;
    }
    return params[key] === value;
  });
}

export interface ClientNarrativeProps {
  stats: SimStats | null;
  modelComparison: ModelComparison | null;
  magnitudeStats: MagnitudeStats | null;
  frontierStatus: FrontierStatus;
  frontierResult: RobustnessFrontier | null;
  committedParams: SimParams;
  mode: SimMode;
}

export function ClientNarrative({
  stats,
  modelComparison,
  magnitudeStats,
  frontierStatus,
  frontierResult,
  committedParams,
  mode,
}: ClientNarrativeProps) {
  const successCount = stats === null ? null : Math.round(stats.successRate * 100);
  const comparison = modelComparison ? comparisonRange(modelComparison) : null;
  const currentFrontier = frontierStatus === 'complete'
    && isFrontierCurrent(frontierResult, committedParams, mode)
    ? frontierResult
    : null;
  const hasFourModelFrontier = currentFrontier !== null
    && ['gbm', 'bootstrap', 'fattail', 'regime'].every((model) =>
      currentFrontier.models.some((result) => result.model === model));
  const frontierSuccessRates = hasFourModelFrontier
    ? currentFrontier.models.map(({ outcome }) => outcome.stats.successRate)
    : null;
  const successLow = frontierSuccessRates
    ? Math.round(Math.min(...frontierSuccessRates) * 100)
    : comparison
      ? Math.round(comparison.success.min * 100)
      : successCount;
  const successHigh = frontierSuccessRates
    ? Math.round(Math.max(...frontierSuccessRates) * 100)
    : comparison
      ? Math.round(comparison.success.max * 100)
      : successCount;
  const failureYear = stats?.medianFailureYear === null || stats === null
    ? null
    : Math.round(stats.medianFailureYear);
  const saturation = hasFourModelFrontier
    ? frontierSuccessRates?.every((rate) => rate === 1)
      ? 'All four market lenses reached 100.0% success: the ceiling of this measure, not a guarantee.'
      : null
    : modelComparison
      ? clientSaturationSentence(modelComparison)
      : null;
  const robustSpend = currentFrontier
    ? clientRobustSpendSentence(currentFrontier)
    : null;
  const modelBasis = hasFourModelFrontier
    ? {
        visible: 'Your plan, tested through four statistical market models',
        detail: 'GBM, historical bootstrap, Student-t(5), and Regime-t',
      }
    : modelComparison
      ? {
          visible: 'Your plan, tested through three statistical market models',
          detail: 'GBM, historical bootstrap, and Student-t(5)',
        }
      : {
          visible: 'Building your multi-model plan stress test',
          detail: 'The comparison range appears when the background analyses finish',
        };
  const allocation = committedParams.glidepath === null
    ? '100% equities'
    : Math.round(committedParams.glidepath.start * 100)
      + '→'
      + Math.round(committedParams.glidepath.end * 100)
      + '% equities';
  const retirementTiming = committedParams.retireYear === 0
    ? 'retire now'
    : 'retire in ' + committedParams.retireYear + ' years';

  return (
    <div className="client-hud__narrative">
      <p className="client-hud__model-basis">
        {modelBasis.visible}
        <span className="sr-only">. {modelBasis.detail}.</span>
      </p>
      <p className="client-hud__plan-basis">
        Plan: {fmtUSDCompact(committedParams.initialWealth)} invested
        {' · '}{fmtUSD(committedParams.contribution)}/mo saved
        {' · '}{fmtUSD(committedParams.withdrawal)}/mo spending
        {' · '}{retirementTiming}
        {' · '}{committedParams.horizonYears}-year horizon
        {' · '}{allocation}
      </p>
      <details className={'client-hud__method'}>
        <summary>
          <span>How we tested this</span>
          <span className={'client-hud__method-state'}>
            {hasFourModelFrontier
              ? '4 models complete'
              : '3 now · 1 full stress test'}
          </span>
        </summary>
        <div className={'client-hud__method-panel'}>
          <p>No model predicts the future. Each keeps a different risk visible.</p>
          <ul className={'client-hud__method-list'}>
            <li>
              <strong>Baseline compounding</strong>
              <span>GBM · A clean reference case for month-to-month growth.</span>
            </li>
            <li>
              <strong>History in one-year pieces</strong>
              <span>
                Historical bootstrap · Replays real stock and bond sequences
                instead of inventing them.
              </span>
            </li>
            <li>
              <strong>More extreme months</strong>
              <span>Student-t(5) · Makes rare market shocks more common.</span>
            </li>
            <li>
              <strong>Stress that persists</strong>
              <span>
                Regime-t · Keeps turbulent conditions clustered while
                simulating stocks and bonds jointly.
              </span>
            </li>
          </ul>
          <p className={'client-hud__method-status'}>
            {hasFourModelFrontier
              ? 'All four ran on this plan.'
              : 'Three run automatically. Regime-t joins the full robustness test.'}
          </p>
          <p>
            Why it helps: agreement is more reassuring; disagreement shows
            which assumption matters.
          </p>
        </div>
      </details>
      <p className="client-hud__sentence" aria-live="polite">
        {successCount === null ? (
          'Listening to a hundred thousand possible futures…'
        ) : (
          <React.Fragment>
            In <span className="client-hud__number">
              {successLow}
              {successHigh !== successLow ? '–' + successHigh : ''}
            </span> of 100 futures, your money outlives you.
          </React.Fragment>
        )}
      </p>
      {saturation && (
        <p className="client-hud__subline client-hud__subline--saturation">
          {saturation}
        </p>
      )}
      {failureYear !== null && (
        <p className="client-hud__subline client-hud__subline--failure">
          When it fails, it fails around year {failureYear}
          {magnitudeStats?.medianShortfallYears !== null
          && magnitudeStats?.medianShortfallYears !== undefined
          && magnitudeStats.medianUnfundedObligation !== null
            ? ' — typically short '
              + magnitudeStats.medianShortfallYears.toFixed(1)
              + ' years and '
              + fmtUSDCompact(magnitudeStats.medianUnfundedObligation)
              + '.'
            : '.'}
        </p>
      )}
      {stats && (
        <p className="client-hud__subline client-hud__subline--drawdown">
          Across the roughest 1 in 10 futures, the deepest peak-to-trough drop
          averaged {fmtPct(stats.worstDecileMaxDD, 1)}.
        </p>
      )}
      {robustSpend && (
        <p className="client-hud__subline client-hud__subline--frontier">
          {robustSpend}
        </p>
      )}
    </div>
  );
}

export interface ClientHudProps {
  selectedSnapIndex?: number;
  onSelectSnapIndex?: (index: number) => void;
  sampleFutures?: readonly StratifiedFuture[] | null;
}

export function ClientHud({
  selectedSnapIndex,
  onSelectSnapIndex,
  sampleFutures = null,
}: ClientHudProps = {}) {
  const stats = useSimStore((s) => s.stats);
  const snapshotStats = useSimStore((s) => s.snapshotStats);
  const params = useSimStore((s) => s.params);
  const mode = useSimStore((s) => s.mode);
  const setParams = useSimStore((s) => s.setParams);
  const applyPreset = useSimStore((s) => s.applyPreset);
  const modelComparison = useSimStore((s) => s.modelComparison);
  const magnitudeStats = useSimStore((s) => s.magnitudeStats);
  const committedParams = useSimStore((s) => s.committedParams);
  const frontierStatus = useFrontierStore((s) => s.status);
  const frontierResult = useFrontierStore((s) => s.result);

  const [localSnap, setLocalSnap] = React.useState(0);
  const effectiveSnap = selectedSnapIndex ?? (snapshotStats ? Math.min(localSnap, snapshotStats.snapCount - 1) : 0);
  const handleSelectSnap = onSelectSnapIndex ?? setLocalSnap;

  const [presets, setPresets] = React.useState<ScenarioPreset[] | null>(null);
  React.useEffect(() => {
    let cancelled = false;
    void import('./presets').then(({ loadScenarioPresets }) =>
      loadScenarioPresets().then((loaded) => {
        if (!cancelled) setPresets(loaded);
      }));
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="client-hud">
      <div className="client-hud__top">
        <ClientNarrative
          stats={stats}
          modelComparison={modelComparison}
          magnitudeStats={magnitudeStats}
          frontierStatus={frontierStatus}
          frontierResult={frontierResult}
          committedParams={committedParams}
          mode={mode}
        />
      </div>

      <div className="client-hud__visuals">
        <div className="client-hud__chart">
          <WealthFanChart
            snapshotStats={snapshotStats}
            stats={stats}
            params={committedParams}
            selectedSnapIndex={effectiveSnap}
            onSelectSnapIndex={handleSelectSnap}
            variant="client"
          />
        </div>
        <ClientFateGrid futures={sampleFutures} stats={stats} params={committedParams} />
      </div>

      <div className="client-hud__bottom">
        <GauntletPanel />

        {presets !== null && presets.length > 0 && (
          <nav className="client-hud__presets" aria-label="Scenario presets">
            {presets.map((p) => {
              const active = isPresetActive(p, params);
              return (
                <button
                  key={p.name}
                  type="button"
                  className={`client-hud__preset${active ? ' client-hud__preset--active' : ''}`}
                  aria-pressed={active}
                  title={p.description}
                  onClick={() => applyPreset(p)}
                >
                  {p.name}
                </button>
              );
            })}
          </nav>
        )}

        <div className="client-hud__sliders">
          <ParamSlider
            label="Monthly spending"
            value={params.withdrawal}
            min={0}
            max={10_000}
            step={100}
            format={(v) => `${fmtUSD(v)}`}
            onChange={(v) => setParams({ withdrawal: v })}
          />
          <ParamSlider
            label="Retire at year"
            value={params.retireYear}
            min={0}
            max={params.horizonYears}
            step={1}
            format={(v) => (v === 0 ? 'NOW' : `YEAR ${v}`)}
            onChange={(v) => setParams({ retireYear: v })}
          />
        </div>
      </div>
    </div>
  );
}


