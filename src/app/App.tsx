import { Fragment, useEffect, useRef, useState } from 'react';
import { GpuComputeHost } from '../scene/GpuComputeHost';
import type { FrontierModelKey } from '../sim/frontier/types';
import { useFrontierStore } from '../store/frontierStore';
import { DEFAULT_SIM_PARAMS, useSimStore, type SimParams } from '../store/simStore';
import { CapabilityBadge } from '../ui/CapabilityBadge';
import { ClientHud } from '../ui/ClientHud';
import { ClientOnePagerModal } from '../ui/ClientOnePagerModal';
import { FourModelHeroChart } from '../ui/FourModelHeroChart';
import { FOUR_MODEL_META } from '../ui/fourModelMeta';
import { GauntletDriver } from '../ui/GauntletPanel';
import { DetailsDrawer, type DetailsTab } from '../ui/DetailsDrawer';
import { PlanEditorPopover } from '../ui/PlanEditorPopover';
import { PresentationOverlay } from '../ui/PresentationOverlay';
import { useVisualAnalytics } from '../ui/useVisualAnalytics';

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'SELECT' ||
    tag === 'TEXTAREA' ||
    target.isContentEditable
  );
}

function fmtUsd(v: number): string {
  return '$' + Math.round(v).toLocaleString('en-US');
}

function fmtUsdShort(v: number): string {
  if (!Number.isFinite(v) || v <= 0) return '$0';
  if (v >= 1_000_000) {
    const m = v / 1_000_000;
    return `$${m.toFixed(m >= 10 ? 1 : 2)}M`.replace(/\.00M$/, 'M');
  }
  if (v >= 1_000) return `$${Math.round(v / 1_000)}K`;
  return `$${Math.round(v)}`;
}

export default function App() {
  const mode = useSimStore((s) => s.mode);
  const stats = useSimStore((s) => s.stats);
  const snapshotStats = useSimStore((s) => s.snapshotStats);
  const params = useSimStore((s) => s.params);
  const committedParams = useSimStore((s) => s.committedParams);
  const setParams = useSimStore((s) => s.setParams);
  const presentation = useSimStore((s) => s.presentation);
  const togglePresentation = useSimStore((s) => s.togglePresentation);
  const setPresentation = useSimStore((s) => s.setPresentation);
  const viewMode = useSimStore((s) => s.viewMode);
  const toggleViewMode = useSimStore((s) => s.toggleViewMode);
  const frontierResult = useFrontierStore((s) => s.result);

  const [selectedSnapIndex, setSelectedSnapIndex] = useState<number | null>(null);
  const [selectedCohortId, setSelectedCohortId] = useState<string | null>(null);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [detailsTab, setDetailsTab] = useState<DetailsTab>('history');
  const [planPopoverOpen, setPlanPopoverOpen] = useState(false);
  const [onePagerOpen, setOnePagerOpen] = useState(false);
  const baseWithdrawRef = useRef<number>(DEFAULT_SIM_PARAMS.withdrawal);

  const visualAnalytics = useVisualAnalytics(committedParams, stats?.successRate ?? null);

  const effectiveSnapIndex = snapshotStats
    ? selectedSnapIndex === null
      ? snapshotStats.snapCount - 1
      : Math.min(Math.max(0, selectedSnapIndex), snapshotStats.snapCount - 1)
    : 0;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isEditableTarget(e.target)) return;
      if (e.key === 'p' || e.key === 'P') {
        e.preventDefault();
        togglePresentation();
      } else if (e.key === 'a' || e.key === 'A') {
        e.preventDefault();
        toggleViewMode();
      } else if ((e.key === 'm' || e.key === 'M') && viewMode === 'advisor' && !presentation) {
        e.preventDefault();
        setDetailsOpen((v) => !v);
      } else if (e.key === 'Escape') {
        if (useSimStore.getState().presentation) setPresentation(false);
        setDetailsOpen(false);
        setPlanPopoverOpen(false);
        setOnePagerOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [togglePresentation, setPresentation, toggleViewMode, viewMode, presentation]);

  const snap = visualAnalytics.fourModel;
  const rawRobustFloor = frontierResult?.robustSpend ?? snap?.quickMatrix.robustSpend ?? null;
  const activeRobustFloor = rawRobustFloor !== null ? Math.round(rawRobustFloor) : null;

  // Merge exact frontier cap90 if user ran the full frontier on same params
  const cap90Overrides: Partial<Record<FrontierModelKey, number | null>> | undefined =
    frontierResult
      ? {
          gbm: frontierResult.models.find((m) => m.model === 'gbm')?.capacity90.monthlySpending ?? null,
          bootstrap:
            frontierResult.models.find((m) => m.model === 'bootstrap')?.capacity90.monthlySpending ?? null,
          fattail:
            frontierResult.models.find((m) => m.model === 'fattail')?.capacity90.monthlySpending ?? null,
          regime: frontierResult.models.find((m) => m.model === 'regime')?.capacity90.monthlySpending ?? null,
        }
      : undefined;

  const modelRates = snap
    ? FOUR_MODEL_META.map((m) => snap.models[m.key].successRate)
    : stats
      ? [stats.successRate]
      : null;
  const loPct = modelRates ? Math.round(Math.min(...modelRates) * 100) : null;
  const hiPct = modelRates ? Math.round(Math.max(...modelRates) * 100) : null;

  const caps = snap
    ? FOUR_MODEL_META.map((m) => {
        if (cap90Overrides && cap90Overrides[m.key] !== undefined) return cap90Overrides[m.key];
        return snap.quickMatrix.models.find((r) => r.model === m.key)?.cap90 ?? null;
      }).filter((v): v is number => v !== null && Number.isFinite(v))
    : [];
  const minCap = caps.length > 0 ? Math.min(...caps) : null;
  const maxCap = caps.length > 0 ? Math.max(...caps) : null;
  const capSpread = minCap !== null && maxCap !== null ? maxCap - minCap : null;

  const isWorkLaterActive = params.retireYear >= 3;
  const isTrimmedActive =
    params.withdrawal < DEFAULT_SIM_PARAMS.withdrawal &&
    (activeRobustFloor === null || Math.abs(params.withdrawal - activeRobustFloor) > 150);
  const isFloorActive =
    activeRobustFloor !== null && Math.abs(params.withdrawal - activeRobustFloor) <= 75;
  const isGlideActive = params.glidepath !== null;
  const anyModified =
    params.initialWealth !== DEFAULT_SIM_PARAMS.initialWealth ||
    params.contribution !== DEFAULT_SIM_PARAMS.contribution ||
    params.withdrawal !== DEFAULT_SIM_PARAMS.withdrawal ||
    params.retireYear !== DEFAULT_SIM_PARAMS.retireYear ||
    params.horizonYears !== DEFAULT_SIM_PARAMS.horizonYears ||
    params.glidepath !== null ||
    params.model !== DEFAULT_SIM_PARAMS.model;

  const handlePatchParams = (patch: Partial<SimParams>, immediate = false) => {
    setParams(patch);
    if (immediate) useSimStore.getState().commitParams();
  };

  const planSummaryLine = `${fmtUsdShort(committedParams.initialWealth)} · ${fmtUsd(committedParams.withdrawal)}/mo · ${committedParams.retireYear === 0 ? 'Retire Now' : `Retire Yr ${committedParams.retireYear}`}${committedParams.glidepath ? ' · Glide 100→40%' : ''} · ${committedParams.horizonYears}y`;

  return (
    <div className="app-shell">
      <GpuComputeHost />
      <GauntletDriver />

      <header className="app-header wave-topbar">
        <div className="app-header__brand">
          <h1 className="app-title">GPU Monte Carlo Lab</h1>
          <span className="app-subtitle data-label">
            {viewMode === 'client' ? 'Client overview' : planSummaryLine}
          </span>
        </div>

        <div className="app-header__actions">
          <CapabilityBadge mode={mode} />
          {viewMode === 'advisor' && !presentation && (
            <button
              type="button"
              className="btn btn--secondary wave-details-btn"
              onClick={() => setDetailsOpen((o) => !o)}
              aria-expanded={detailsOpen}
              title="Inspect 1926-2025 history, survival matrix, and engine math (M)"
            >
              Model Details <kbd className="kbd" aria-hidden="true">M</kbd>
            </button>
          )}
          {viewMode === 'advisor' && !presentation && (
            <button
              type="button"
              className="btn btn--secondary wave-onepager-btn"
              onClick={() => setOnePagerOpen(true)}
            >
              Client 1-Pager
            </button>
          )}
          {viewMode === 'advisor' && (
            <button
              type="button"
              className="btn btn--secondary app-header__present"
              onClick={togglePresentation}
              aria-pressed={presentation}
              aria-label="Toggle presentation mode"
              title="Presentation mode (P)"
            >
              Present <kbd className="kbd" aria-hidden="true">P</kbd>
            </button>
          )}
          <button
            type="button"
            className="btn btn--primary app-header__client"
            onClick={toggleViewMode}
            aria-label={viewMode === 'client' ? 'Switch to advisor workbench' : 'Switch to client view'}
            title={viewMode === 'client' ? 'Switch to the advisor workbench (A)' : 'Client view (A)'}
          >
            {viewMode === 'client' ? 'Advisor mode' : 'Client view'}{' '}
            <kbd className="kbd" aria-hidden="true">A</kbd>
          </button>
        </div>
      </header>

      {presentation ? (
        <PresentationOverlay />
      ) : viewMode === 'client' ? (
        <ClientHud
          selectedSnapIndex={effectiveSnapIndex}
          onSelectSnapIndex={setSelectedSnapIndex}
          sampleFutures={visualAnalytics.futures}
        />
      ) : (
        <main className="wave-shell">
          <section className="wave-verdict" aria-label="Four-model disagreement summary">
            <div className="wave-verdict__copy">
              <h2 className="wave-verdict__title">
                Everyone uses Monte Carlos. They aren't all the same.
              </h2>
              <p className="wave-verdict__sub">
                {loPct !== null && hiPct !== null && capSpread !== null && minCap !== null && maxCap !== null ? (
                  <Fragment>
                    Same portfolio ({planSummaryLine}). Standard return models disagree by{' '}
                    <strong>
                      {hiPct - loPct} points ({loPct}%–{hiPct}%)
                    </strong>{' '}
                    and <strong>{fmtUsd(capSpread)}/mo</strong> (
                    {fmtUsdShort(capSpread * 12 * committedParams.horizonYears)} over {committedParams.horizonYears}y) in 90%-safe income.
                  </Fragment>
                ) : (
                  `Comparing four return engines on ${planSummaryLine}…`
                )}
              </p>
            </div>

            <div className="wave-verdict__metrics">
              <div className="vstat">
                <span>4-Model Survival</span>
                <strong className={loPct !== null && loPct >= 90 ? 'is-safe' : ''}>
                  {loPct !== null && hiPct !== null ? `${loPct}%–${hiPct}%` : '—'}
                </strong>
              </div>
              <div className="vstat">
                <span>Safe Spend Spread</span>
                <strong>
                  {minCap !== null && maxCap !== null
                    ? `${fmtUsd(minCap)}–${fmtUsd(maxCap)}`
                    : '—'}
                </strong>
              </div>
              <div className="vstat">
                <span>Consensus 90% Floor</span>
                <strong className={activeRobustFloor !== null ? 'is-safe' : ''}>
                  {activeRobustFloor !== null
                    ? `${fmtUsd(activeRobustFloor)}/mo`
                    : visualAnalytics.calibrating || visualAnalytics.computing
                      ? 'Updating…'
                      : '—'}
                </strong>
              </div>
            </div>
          </section>

          <section className="wave-hero-plate" aria-busy={visualAnalytics.computing}>
            <FourModelHeroChart
              snapshot={snap}
              horizonYears={committedParams.horizonYears}
              initialWealth={committedParams.initialWealth}
              cap90Override={cap90Overrides}
              computing={visualAnalytics.computing}
              calibrating={visualAnalytics.calibrating}
            />

            <div className="wave-action-bar">
              <div className="wave-action-pills" role="group" aria-label="Decision levers">
                <button
                  type="button"
                  className={`lever-pill${isWorkLaterActive ? ' is-active' : ''}`}
                  aria-pressed={isWorkLaterActive}
                  onClick={() =>
                    handlePatchParams(
                      {
                        retireYear: isWorkLaterActive
                          ? 0
                          : Math.min(committedParams.horizonYears - 1, 3),
                      },
                      true,
                    )
                  }
                >
                  Work +3 yrs
                </button>
                <button
                  type="button"
                  className={`lever-pill${isTrimmedActive ? ' is-active' : ''}`}
                  aria-pressed={isTrimmedActive}
                  onClick={() => {
                    const targetTrim = Math.max(500, baseWithdrawRef.current - 500);
                    handlePatchParams(
                      {
                        withdrawal: isTrimmedActive ? baseWithdrawRef.current : targetTrim,
                      },
                      true,
                    );
                  }}
                >
                  Trim -$500/mo
                </button>
                <button
                  type="button"
                  className={`lever-pill${isFloorActive ? ' is-active' : ''}`}
                  aria-pressed={isFloorActive}
                  disabled={activeRobustFloor === null}
                  onClick={() => {
                    if (activeRobustFloor === null) return;
                    handlePatchParams(
                      {
                        withdrawal: isFloorActive ? baseWithdrawRef.current : activeRobustFloor,
                      },
                      true,
                    );
                  }}
                >
                  {activeRobustFloor !== null
                    ? `4-Model 90% Floor (${fmtUsd(activeRobustFloor)}/mo)`
                    : '4-Model 90% Floor (Updating…)'}
                </button>
                <button
                  type="button"
                  className={`lever-pill is-caution${isGlideActive ? ' is-active' : ''}`}
                  aria-pressed={isGlideActive}
                  onClick={() =>
                    handlePatchParams(
                      {
                        glidepath: isGlideActive ? null : { start: 1.0, end: 0.4 },
                      },
                      true,
                    )
                  }
                >
                  Bond-Panic (100%→40%)
                </button>

                <div className="plan-edit-wrap">
                  <button
                    type="button"
                    className={`lever-pill${planPopoverOpen ? ' is-active' : ''}`}
                    aria-expanded={planPopoverOpen}
                    onClick={() => setPlanPopoverOpen((o) => !o)}
                  >
                    Edit Plan
                  </button>
                  <PlanEditorPopover
                    open={planPopoverOpen}
                    params={params}
                    onChangeParams={handlePatchParams}
                    onClose={() => setPlanPopoverOpen(false)}
                  />
                </div>

                {anyModified ? (
                  <button
                    type="button"
                    className="lever-reset"
                    onClick={() =>
                      handlePatchParams(
                        {
                          initialWealth: DEFAULT_SIM_PARAMS.initialWealth,
                          contribution: DEFAULT_SIM_PARAMS.contribution,
                          withdrawal: DEFAULT_SIM_PARAMS.withdrawal,
                          retireYear: DEFAULT_SIM_PARAMS.retireYear,
                          horizonYears: DEFAULT_SIM_PARAMS.horizonYears,
                          glidepath: null,
                          model: DEFAULT_SIM_PARAMS.model,
                        },
                        true,
                      )
                    }
                  >
                    Reset
                  </button>
                ) : null}
              </div>

              <button
                type="button"
                className="link-details"
                onClick={() => {
                  setDetailsTab('history');
                  setDetailsOpen(true);
                }}
              >
                Inspect 1926–2025 crashes &amp; engine math →
              </button>
            </div>
          </section>
        </main>
      )}

      <DetailsDrawer
        open={detailsOpen}
        activeTab={detailsTab}
        onChangeTab={setDetailsTab}
        onClose={() => setDetailsOpen(false)}
        params={committedParams}
        onApplySpend={(sp) => handlePatchParams({ withdrawal: sp })}
        snapshot={snap}
        frontierResult={frontierResult}
        selectedCohortId={selectedCohortId}
        onSelectCohort={setSelectedCohortId}
        cellDetail={visualAnalytics.cellDetail}
        cellLoading={visualAnalytics.cellLoading}
        onInspectCell={visualAnalytics.inspectCell}
        onClearCell={visualAnalytics.clearCell}
      />

      <ClientOnePagerModal
        open={onePagerOpen}
        params={committedParams}
        snapshot={snap}
        robustSpend={activeRobustFloor ?? 0}
        onClose={() => setOnePagerOpen(false)}
      />
    </div>
  );
}
