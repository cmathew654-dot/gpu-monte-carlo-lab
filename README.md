# GPU Monte Carlo Lab

[![Live demo](https://img.shields.io/badge/live_demo-github_pages-0B7285?style=flat-square)](https://cmathew654-dot.github.io/gpu-monte-carlo-lab/)
[![WebGPU](https://img.shields.io/badge/WebGPU-three.js_TSL-1A5FB4?style=flat-square)](https://threejs.org/)
[![React](https://img.shields.io/badge/React_19-TypeScript-2D3748?style=flat-square&logo=react&logoColor=white)](https://react.dev/)
[![License: MIT](https://img.shields.io/badge/license-MIT-6C757D?style=flat-square)](LICENSE)

[![Walkthrough: four-model comparison hero, 90% consensus floor lever, 1926–2025 crash drilldowns, and clickable Spend × Model Matrix](docs/media/walkthrough.gif)](https://cmathew654-dot.github.io/gpu-monte-carlo-lab/)

*Open the [live demo](https://cmathew654-dot.github.io/gpu-monte-carlo-lab/) in a WebGPU browser for up to 1,000,000 simulated paths, or use the automatic 10,000-path CPU Web Worker fallback.*

GPU Monte Carlo Lab compares retirement plans across simulation assumptions. Advisors can compare model results, replay historical cohorts, and inspect when failed plans run out of money and the size of the shortfall. The client view reduces the same analysis to one plain-language result.

## The 60-second read

| Area | Result |
| --- | --- |
| Client and advisor views | Clients get a plain-language solvency result. The advisor view keeps distributions and drawdowns from the same calculation. |
| Primary models | Compare GBM, historical bootstrap, and Student-t with the same inputs and seed. |
| Regime-t | The Robustness Frontier tests persistent volatility as a separate assumption. |
| Spending capacity | The Frontier finds the highest tested monthly spend near 90% success for each model and reports the lowest result. |
| Historical cohorts | Replay six retirement dates from 1929 through 2008. |
| Failure severity | See when money runs out and how much real spending remains unfunded. |

### Fixed A6 validation fixture

These measured CPU results use: $1,000,000 initial
wealth, $5,000 monthly spending, 30 years, an 80%→60% equity glidepath, 10,000
paths, and seed 42.

| Lens | Current success | P50 terminal wealth | Tested 90% capacity |
| --- | ---: | ---: | ---: |
| GBM | 51.49% | $35,653.86 | $3,632.8125/mo |
| Historical bootstrap | 60.31% | $354,621.58 | $3,476.5625/mo |
| Student-t(5) | 51.58% | $38,734.97 | $3,632.8125/mo |
| Regime-t, latest-filtered | 64.91% | $413,119.59 | $3,984.3750/mo |

All four searches converged on evaluated curve points. Direct reruns reproduced
the same success counts, and the measured curves had zero upward reversal.
The current-plan success range is **51.49%–64.91%**. The historical bootstrap sets the robust spending floor at **$3,476.5625/month**.

Regime-t produces the highest result in this fixture. Persistence tests a different assumption from stress.

## What the product lets an advisor ask

1. **Does this plan work?** The selected primary model drives the interactive
   percentile fan chart, cumulative depletion curve, wealth distribution
   histogram, drawdown, failure statistics, and plain-language client summary.
2. **Does the answer survive different assumptions?** Triangulation runs all
   three primary models on identical financial inputs, seed, and path count.
3. **How much spending survives every lens?** An explicit Frontier action
   evaluates GBM → bootstrap → Student-t → Regime-t. It shows each 90% capacity,
   the evaluated spending curve, and the minimum robust floor.
4. **What happened to real retirees?** The Historical Gauntlet replays six named
   retirement months against the exact observed equity and bond sequence,
   including ending wealth and the maximum supported withdrawal rate.
5. **If it fails, how bad is it?** The advisor view shows the median failure year alongside shortfall severity, including the duration and value of unfunded withdrawals.

## What you're looking at

**Restrained 4-model landing stage.** Opens directly on *"Everyone uses Monte Carlos. They aren't all the same."*—showing the four-engine survival spread (`Volatility Regimes`, `Historical 1926–2025`, `Bell Curve GBM`, `Fat-Tail Student-t`), `48` sample trajectories, right-margin terminal wealth histogram, vertical `pointerX` scrubber tooltip, and single-row decision levers (`Work +3 yrs`, `Trim -$500/mo`, `4-Model 90% Floor`, `Bond-Panic (100%→40%)`, and inline `Edit Plan`).

**Inspect the Guts (`[G]`) & Client Deliverables.** Slide open the inspection drawer for **1926–2025 History** (interactive 100-year horizon heatmap and six clickable historical crash cards), clickable **Spend × Model Matrix** (`P10–P90` cone drilldowns with direct spend-apply buttons), and **Engine & Math** (full `100K`-path frontier search, model equations, and full parameter controls). Export a printable **Client 1-Pager** stress brief or press **A** for **Client view** with the `100`-tile Fate Grid.

The primary simulation supports up to 1,000,000 paths via headless WebGPU
compute shaders (`three.js` TSL). Non-WebGPU browsers use the 10,000-path CPU
Web Worker fallback with identical seed and model semantics. Frontier
candidates run sequentially at 100,000 paths on GPU or 10,000 paths on CPU so
results publish as one complete, internally consistent set.

## Architecture

```mermaid
flowchart LR
  Inputs["ControlPanel<br/>plan inputs, model, seed"] --> Store["src/store<br/>sim / gauntlet / frontier state"]
  Store --> Sim["src/sim<br/>runSimulation"]
  Sim --> GPU["WebGPU compute host<br/>up to 1M paths"]
  Sim --> CPU["cpuSim worker<br/>10k-path fallback"]
  GPU --> Stats["src/sim/stats<br/>success, percentiles, drawdown"]
  CPU --> Stats
  Stats --> Charts["src/ui<br/>fan chart, shortfall, distribution"]
  Stats --> Lenses["src/ui<br/>Client view, Gauntlet, Frontier"]
```

## Models: three primary, one frontier-only

| Model | Selectable primary model | Triangulation | Robustness Frontier | Question it asks |
| --- | :---: | :---: | :---: | --- |
| Historical bootstrap | Yes | Yes | Yes | What if whole years from observed US history recur? |
| GBM | Yes | Yes | Yes | What does the classic lognormal baseline imply? |
| Student-t(5) | Yes | Yes | Yes | What changes when extreme monthly returns are more common? |
| Regime-t | No | No | Yes | What changes when joint volatility persists in latent regimes? |


The first three remain the product's selectable return-model family. I calibrated Regime-t offline as a two-state bivariate Student-t scale HMM using paired equity and bond returns. The states share a conditional mean
and correlation structure; only covariance scale persists and switches.
Regime-t therefore does **not** model changing stock–bond correlation,
state-dependent expected returns, or named bull/bear regimes. Its
latest-filtered initialization is conditional on data through 2026-06, not a
market call.

## Data and methodology


I draw every simulated future from Robert Shiller's public *Irrational Exuberance* dataset or from a model I calibrated against it. The shipped series contains **1,206
monthly real total returns from 1926-01 through 2026-06** for equities and
10-year Treasuries. It spans the Depression, stagflation, the dot-com bust, and
the Global Financial Crisis.

Rebuild the data with:

```bash
python3 src/data/build_historical.py
node src/data/validate_data.mjs
```

The pipeline re-derives Shiller's Real Total Return column to a maximum
difference of 5.6e-16. [docs/calibration.md](docs/calibration.md) defends each
assumption against the source data and documents the Regime-t fit, acceptance
criteria, and limitations.

## Validation

Run the deterministic local and CI gate:

```bash
npm run check
```

`npm run check` deliberately excludes `npm run test:compute-probe`, a manual
hardware-dependent check.

- Same seed and parameters produce byte-identical results; the 10,000-path run
  is an exact subset of the 100,000-path run.
- `test:validate` passes its 56-check falsification matrix, including
  analytic GBM moments, path-count independence, bootstrap calibration,
  scenario presets, and 90% withdrawal searches.
- `test:frontier-validate` runs the production four-model CPU frontier twice
  from fresh copied buffers, requires exact deterministic equality, reruns each
  converged capacity directly, and then executes Regime-t calibration and
  initialization-sensitivity acceptance. The test reports elapsed time separately from deterministic evidence and does not present it as a product-performance claim.
- Tint compiles the production WebGPU shader graphs, and the repository keeps
  reviewable WGSL snapshots. A CPU reference engine provides an independent
  numerical path.

I have not measured Regime-t or Frontier timing on a physical GPU. The software-rendered CI
environment can compile the production graphs and exercise CPU fallback, but it
cannot support an honest real-device performance claim.

## Limitations

- **US exceptionalism.** The historical evidence is a single unusually
  successful national market. It cannot manufacture a Japan-1989 experience
  absent from the source data.
- **Model range is not a confidence interval.** The four lenses carry no model
  weights or probabilities. The robust floor is a tested simulation threshold,
  not individualized advice or a guarantee.
- **Persistence scope.** Twelve-month bootstrap blocks cannot
  force a multi-year Depression sequence. Regime-t adds persistent volatility
  scale, but not changing expected returns or stock–bond correlation.
- **Latest-filtered can be optimistic.** In the fixed fixture Regime-t produced
  the highest current success and capacity. Validation keeps stationary initialization only as a sensitivity check; the application publishes latest-filtered results.
- **Real-dollar reporting.** Failure means the portfolio exhausts its real purchasing power. The tool reports the remaining obligation in real, undiscounted dollars. Translating that into a nominal client plan remains the advisor's job.
- **Physical-GPU measurement.** The repository defines real-device timing and parity protocols and makes no physical-GPU timing claim.

## Status and roadmap

The analysis layers previously listed as roadmap items now ship in the product:
multi-stat model triangulation, the six-cohort Historical Gauntlet,
magnitude-of-failure presentation, the Robustness Frontier, and its
frontier-only Regime-t lens.

I still need to publish the demo evidence and run the physical-GPU protocol. I need data beyond the United States before making geographic claims.

## Development and verification

I used [docs/CONTRACTS.md](docs/CONTRACTS.md) to keep the simulation, data pipeline, statistics, visualization, and UI work on shared interfaces, while [validation/REPORT.md](validation/REPORT.md) records the release checks and evidence gaps. A reproducible command supports each quantitative claim in this README; the README labels anything else unmeasured.

## Tech stack

TypeScript · React · three.js WebGPU (TSL compute) · Zustand · Vite · CPU
fallback engine.

## Run it

Use Node.js 22.

```bash
npm ci
npm run dev
```

Open in a WebGPU-capable browser (Chrome/Edge or Safari 26+) for up to
1,000,000 simulated paths. Other browsers use the 10,000-path CPU Web Worker
fallback. Use `npm run check` as the deterministic local/CI gate; `npm run build`
creates a production bundle.

## Repo map

- [DEMO.md](DEMO.md): I use engine output in scripted client conversations.
- [docs/calibration.md](docs/calibration.md): source data, primary-model
  assumptions, Regime-t calibration, and limitations.
- [docs/AMENDMENT_A6.md](docs/AMENDMENT_A6.md): the four-model Frontier and
  Regime-t runtime/acceptance contract.
- [validation/REPORT.md](validation/REPORT.md): independent QA findings and
  ship gate.
- `src/sim/frontier/`: four-model capacity search and CPU/GPU adapters;
  `src/sim/regime/`: calibration artifact, HMM, runtime, and acceptance gates;
  `src/sim/gauntlet/`: deterministic historical-cohort replay.
- `src/sim/`: primary GPU/CPU simulation and statistics; `src/data/`: Shiller
  pipeline and scenario presets; `src/validation/`: fixed-fixture validators.
- `src/scene/`: headless WebGPU compute host (`GpuComputeHost`) and GPU work coordination;
  `src/ui/`: client/advisor charts and panels; `src/store/`: simulation, gauntlet, and
  frontier state.
- `probe/`: headless-Chromium harness for production shader compilation and
  reviewable WGSL snapshots.

## License

[MIT](LICENSE) © 2026 GPU Monte Carlo Lab contributors.
