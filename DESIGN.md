---
name: "GPU Monte Carlo Lab"
description: "An institutional investment yearbook workbench for retirement sequence risk, model triangulation, and failure magnitude."
colors:
  ivory-ground: "#f5f2ea"
  parchment-rail: "#ebe6da"
  plate-white: "#ffffff"
  ivory-raised: "#f9f7f1"
  prussian-navy: "#162a3a"
  prussian-deep: "#0e1c28"
  ink-primary: "#16222c"
  ink-muted: "#4c5864"
  hairline: "#d2cbbd"
  control-line: "#9d9483"
  steel-blue: "#24578a"
  slate-blue: "#4f7da6"
  ochre-gold: "#d4a84b"
  ochre-ink: "#8f6210"
  oxide-red: "#b8422a"
  forest-sage: "#1f6449"
typography:
  display:
    fontFamily: "Bitter, Georgia, serif"
    fontSize: "36px"
    fontWeight: 700
    lineHeight: 1.15
    letterSpacing: "-0.02em"
  headline:
    fontFamily: "Bitter, Georgia, serif"
    fontSize: "20px"
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: "-0.01em"
  body:
    fontFamily: "Work Sans, system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.45
  data:
    fontFamily: "Fira Code, SFMono-Regular, Menlo, Consolas, monospace"
    fontSize: "12px"
    fontWeight: 500
    lineHeight: 1.4
    letterSpacing: "0.01em"
rounded:
  instrument: "2px"
  panel: "3px"
  control: "4px"
spacing:
  xxs: "4px"
  xs: "6px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "24px"
  xxl: "32px"
components:
  button-primary:
    backgroundColor: "{colors.prussian-navy}"
    textColor: "{colors.ivory-ground}"
    typography: "{typography.body}"
    rounded: "{rounded.panel}"
    padding: "6px 12px"
  button-header-primary:
    backgroundColor: "{colors.ochre-gold}"
    textColor: "{colors.prussian-navy}"
    typography: "{typography.body}"
    rounded: "{rounded.panel}"
    padding: "6px 12px"
  button-secondary:
    backgroundColor: "{colors.plate-white}"
    textColor: "{colors.ink-primary}"
    typography: "{typography.body}"
    rounded: "{rounded.panel}"
    padding: "6px 12px"
  panel:
    backgroundColor: "{colors.parchment-rail}"
    textColor: "{colors.ink-primary}"
    rounded: "{rounded.panel}"
    padding: "14px"
  plate:
    backgroundColor: "{colors.plate-white}"
    textColor: "{colors.ink-primary}"
    rounded: "{rounded.panel}"
    padding: "16px"
---

# Design System: GPU Monte Carlo Lab

## Overview

**Creative North Star: "The Institutional Yearbook Desk"**

The interface follows classic institutional investment yearbooks and fiduciary committee workbooks: archival ivory stock, warm parchment plan rails, crisp white analytical plates, and a committed Prussian-navy top shell anchored by a burnished ochre active indicator. Across all five screens—Simulated Futures, Model Math, Robustness Frontier, Historical Gauntlet, and Client View—one calibrated **Model Spread Caliper** translates multi-model disagreement directly against the 90% solvency benchmark.

**Key Characteristics:**

- Daylight-native archival ivory canvas (`#f5f2ea`) paired with parchment side rails (`#ebe6da`) and pure white data plates (`#ffffff`).
- Deep Prussian-navy top bar (`#162a3a`) anchoring navigation and Client/Advisor mode switching.
- Editorial serif headings (`Bitter`), neutral sans-serif UI controls and prose (`Work Sans`), and true tabular figures (`Fira Code`).
- Flat structural hierarchy driven purely by 1px hairline borders (`#d2cbbd`), control borders (`#9d9483`), and tonal separation—zero drop shadows, gradients, or glassmorphism.
- Consistent mathematical parity between Advisor views and Client overview.

## Colors

The palette reads like printed fiduciary reference tables: archival paper neutrals supporting deep navy structure, burnished ochre medians, forest sage survival benchmarks, and oxide red reserved strictly for depletion and shortfall.

### Primary

- **Prussian Navy** (`#162a3a`): top navigation shell, primary analysis action buttons, selected segmented controls, and zero-wealth baselines.
- **Steel Blue** (`#24578a`): headline solvency figures, percentile confidence bands, active focus rings, and Historical Bootstrap series.
- **Ochre Gold** (`#d4a84b`) and **Ochre Ink** (`#8f6210`): active header lens rule, header primary Client View button, and median portfolio trajectory (`P50`).

### Secondary

- **Oxide Red** (`#b8422a`): depleted path histogram bar, cumulative depletion curve, worst-decile drawdown, shortfall severity, and failed historical cohorts only.
- **Forest Sage** (`#1f6449`): 90% robustness benchmark rule, survived cohorts, positive sensitivity swings, 5×+ surge outcomes, and Regime-t series.
- **Slate Blue** (`#4f7da6`): GBM comparison curve, tight surviving paths, and outer P5/P95 guide lines.
- **Heatmap & Survival Scale Stops** (Spend × Model Matrix & 100-Year Horizon Matrix): `#3a8466` (90–94%), `#6793b7` (80–89%), `#b9c6d4` (70–79%), `#e5ca9b` (55–69%), `#d98a73` (35–54%), `#d67863` / `#e8be8e` / `#d9d3be` / `#7aa0c4` (multi-decade wealth progression stops).

### Neutral

- **Ivory Ground** (`#f5f2ea`): main application canvas and client overview field.
- **Parchment Rail** (`#ebe6da`): left plan controls rail, right outcomes rail, caliper band strip, and client cohort chips.
- **Plate White** (`#ffffff`): analytical chart cards, Model Math plates, Robustness Frontier, Historical Gauntlet table, and Presentation card.
- **Ivory Raised** (`#f9f7f1`): inline readout strips, formula blocks, and interactive row hover state.
- **Primary Ink** (`#16222c`) and **Muted Ink** (`#4c5864`): primary and secondary text maintaining WCAG 2.2 AA contrast on ivory and parchment.
- **Hairline** (`#d2cbbd`) and **Control Line** (`#9d9483`): structural plate rules and crisp input/button edges.

**The Evidence Color Rule.** Saturated color encodes model family, survival vs. failure state, cohort identity, or interactive focus. Never use color purely for decorative fill.

**The Failure-Only Red Rule.** Oxide Red (`#b8422a`) is reserved exclusively for failure, depletion, drawdown, and errors so adverse severity never blurs with routine controls.

## Typography

- **Display & Headings:** `Bitter` (`500`–`700`) for shell brand, lens/chart titles, right-rail probability hero, and client plain-language headline.
- **UI & Prose:** `Work Sans` (`400`–`700`) for navigation tabs, sliders, segmented controls, tables, and advisor/client narrative.
- **Tabular Data & Formulas:** `Work Sans` (`400`–`700`) with `font-variant-numeric: tabular-nums` for percentages, dollar figures, axis ticks, equations, and simulation metadata.

## Layout

- **Advisor Flagship Stage (1440px+):** `54px` Prussian-navy top header (`GPU Monte Carlo Lab` · plan summary · `WebGPU 100K paths` / `CPU 10K paths` badge · `Model Details [M]` · `Client 1-Pager` · `Present [P]` · `Client view [A]`) above a single calm archival-ivory flagship column (`max-width: 1160px`):
  - **Verdict Header:** `"Everyone uses Monte Carlos. They aren't all the same."` paired with the 3 summary metrics (`4-Model Survival`, `Safe Spend Spread`, `Consensus 90% Floor`).
  - **Four-Model Hero Plate (`FourModelHeroChart`):** 4 interactive model cards (`Volatility Regimes`, `Historical 1926–2025`, `Bell Curve GBM`, `Fat-Tail Student-t`), `48` monochrome sample paths (`#0f172a` at low opacity), Observable-Plot-grade `1.65px` median curves, `24`-bin terminal wealth distribution margin strip + `Yr-N $0` depletion bar, and `pointerX` vertical scrubber with 4 hollow rings and smart-flip tooltip.
  - **Action Lever Bar:** `Work +3 yrs`, `Trim -$500/mo`, `4-Model 90% Floor`, `Bond-Panic (100%→40%)`, inline `Edit Plan` popover, `Reset`, and quick link to `1926–2025 crashes & engine math`.
- **Slide-Over Model Details Drawer (`[M]` / `DetailsDrawer`):** `340ms cubic-bezier(0.32, 0.72, 0, 1)` Vaul-style right sheet housing 3 deep-inspection tabs:
  - `1926–2025 History`: Spend switcher + `100-Year Horizon Matrix (1926–2025)` + 6 clickable crash cards opening inline `CohortDetailCard` trajectories.
  - `Spend × Model Matrix`: `4 × 9` interactive matrix (`QUICK_MATRIX_PATH_COUNT = 2,000` CRN paths) where every cell opens inline `CellDetailCard` (`Apply $X/mo →`, 4 KPIs, `P10–P90` cone SVG, 20-tile survival strip) with exact integer-percentage parity.
  - `Engine & Math`: Full `100K`-path `RobustnessFrontierPanel`, `AdvisorMathPanel`, and advanced `ControlPanel` sliders.
- **Mobile (`<= 900px` / `<= 720px`):** Wrapping compact header actions, 2×2 model selector card grid, scrollable drawer heatmap grid, and zero horizontal overflow (`overflow-x: clip`).

## Elevation & Depth

Zero drop shadows (`box-shadow: none`) and zero backdrop blur across the entire system. Visual separation comes strictly from surface-value stepping (`#ebe6da` rails vs `#f5f2ea` ground vs `#ffffff` chart plates) and crisp `1px` borders.

## Shapes

Restrained print geometry: `2px` (`instrument`) for readout strips and action pills, `3px` (`panel`) for cards, buttons, and segmented controls, and zero nested boxes or decorative side stripes.

## Components

### Buttons
- Compact controls (`3px` radius, `min-height: 31px`, `6px 12px` padding).
- Header Primary uses `#d4a84b` on `#162a3a` (`Client view [A]`); Light-surface Primary uses `#162a3a` on `#f5f2ea` (`Run robustness frontier`, `Calculate safe WR`).
- Secondary uses `#ffffff` fill with `1px solid #9d9483`.

### Navigation & Model Spread Caliper
- Top lens tabs sit directly inside the `#162a3a` header with a `3px` `#d4a84b` bottom bar on the active tab (`aria-selected="true"`), full arrow-key keyboard support, and zero horizontal overflow on desktop.
- Immediately below the header sits the calibrated `0%–100%` **Model Spread Caliper** showing every completed model's solvency tick mark against the dashed green `90%` benchmark alongside current vs. 90%-robust monthly spending.

### Interactive Data Visualizations (`4A` + `5B` + `3C` + `1D` + `1E`)
- **Simulated Futures (`4A` + `5B`):**
  - Primary chart defaults to **100-Path Trajectory Loom + Wilkinson Quantile Dotplot** (`Loom + Dots`) calibrated to active WebGPU/CPU headline survival rate (`1 dot = 1% outcome`) with interactive trajectory/dot hover highlight, a `▶ Play Drop` reveal animation, and instant toggle to `Percentile Fan`.
  - Lower-right secondary panel toggles between **Assumption Sensitivity Tornado** (6 paired CRN single-lever `±pp` swaps around baseline survival) and the **Yr-N Log Wealth Distribution Histogram**.
- **Model Math, Robustness Frontier & Historical Gauntlet (`3C` + `1D`):**
  - **Model Math:** Shared household equation `W(t+1) = W(t) × g(t+1) + C(t+1)`, 3-way live return-model radio (`Historical bootstrap`, `GBM`, `Student-t(5)`), comparison-only `Regime-t` toggle, four-model difference ledger, and three-model evidence table.
  - **Robustness Frontier (`3C`):** Compact **Spend × Model Survival Matrix** (8 spending steps × 4 models, Prussian outline on `≥90%` cells) paired directly above the daylight SVG spending-capacity frontier chart (`○ GBM`, `□ Bootstrap`, `△ Student-t(5)`, `◇ Regime-t`), 4-model summary table, and accessible keyboard tested-points ledger.
  - **Historical Gauntlet (`1D`):** Interactive **100-Year Horizon Matrix (`1926–2025`)** showing every historical starting year × plan horizon (`survived`, `depleted`, `beyond 2025`) synced directly to the 6-cohort Gauntlet table and observed cohort trajectory curve below.
- **Client View (`1E`):** Pair-mounts the plain-language percentile fan alongside a **100-Lives Fate Grid** (`10×10` waffle matrix across `Depleted $0`, `Tight`, `Comfort`, and `Surge 5×+` tiers) above the 6-cohort retirement cards, presets, and spending/retirement sliders.

## Do's and Don'ts

### Do:
- **Do** lead with identical committed numbers across Client View and all four Advisor lenses.
- **Do** preserve tabular monospace alignment (`Fira Code`) on every table column, axis label, and metric readout.
- **Do** pair every status/cohort color with explicit geometric symbols (`○`, `□`, `△`, `◇`, `✓`, `✕`, `*`).
- **Do** keep transitions crisp (`150–200ms`) and honor `prefers-reduced-motion`.

### Don't:
- **Don't** add ambient drop shadows, gradient backgrounds, glassmorphism, or dark trading-terminal cosplay.
- **Don't** place small uppercase eyebrows above section headings or colored accent stripes down one side of rounded boxes.
- **Don't** nest bordered cards inside other bordered cards; use `1px` hairline dividers and spacing.
- **Don't** imply interpolated frontier curves are simulated runs or soften adverse failure magnitude.
