import type { SimParams } from '../../store/simStore';
import { GAUNTLET_COHORTS } from '../gauntlet/cohorts';
import {
  computeMaxSWR,
  loadHistoricalSeries,
  replayCohort,
  type AllocationSchedule,
} from '../gauntlet/engine';
import { glidepathMix } from '../model/returnModels';

export interface CenturyCohortRow {
  year: number;
  annualEquityReturn: number;
  failed: boolean;
  failureYear: number | null;
  exhaustedData: boolean;
  monthsSimulated: number;
  endingWealth: number;
  maxSwrPct: number;
  /** Length = horizonYears + 1 (year 0 .. horizonYears). null = still censored beyond 2025 data. */
  yearlyWealth: Array<number | null>;
  matchedCohortId: string | null;
  matchedCohortLabel: string | null;
}

export interface CenturyMatrixResult {
  startYear: number;
  endYear: number;
  horizonYears: number;
  rows: CenturyCohortRow[];
  survivedCount: number;
  failedCount: number;
  incompleteCount: number;
}

export function computeCenturyMatrix(params: SimParams): CenturyMatrixResult {
  const series = loadHistoricalSeries();
  const horizonYears = Math.max(1, Math.round(params.horizonYears));
  const retireStep = Math.round(params.retireYear * 12);

  const allocationAt: AllocationSchedule | undefined = params.glidepath
    ? (step: number) =>
        glidepathMix(step, retireStep, params.glidepath!.start, params.glidepath!.end)
    : undefined;

  const cohortByYear = new Map<number, { id: string; label: string }>();
  for (const c of GAUNTLET_COHORTS) {
    const yr = Number(c.startDate.slice(0, 4));
    if (Number.isFinite(yr) && !cohortByYear.has(yr)) {
      cohortByYear.set(yr, { id: c.id, label: c.label });
    }
  }

  const startYear = Number(series.startDate.slice(0, 4)) || 1926;
  const rows: CenturyCohortRow[] = [];
  let survivedCount = 0;
  let failedCount = 0;
  let incompleteCount = 0;

  for (let i = 0; i < 100; i++) {
    const year = startYear + i;
    const startMonth = i * 12;
    if (startMonth >= series.monthCount) break;

    const rep = replayCohort(params, series, startMonth, allocationAt);
    const swr = computeMaxSWR(
      series,
      startMonth,
      params.initialWealth,
      horizonYears,
      allocationAt,
    );

    let annEq = 1;
    const eqMonths = Math.min(12, series.monthCount - startMonth);
    for (let m = 0; m < eqMonths; m++) {
      annEq *= 1 + series.equity[startMonth + m];
    }

    const yearlyWealth: Array<number | null> = [];
    for (let yr = 0; yr <= horizonYears; yr++) {
      const m = yr * 12;
      if (m < rep.wealthPath.length) {
        yearlyWealth.push(Math.round(rep.wealthPath[m]));
      } else if (rep.failed) {
        yearlyWealth.push(0);
      } else {
        yearlyWealth.push(null);
      }
    }

    if (rep.failed) failedCount += 1;
    else if (rep.exhaustedData) incompleteCount += 1;
    else survivedCount += 1;

    const match = cohortByYear.get(year) ?? null;
    rows.push({
      year,
      annualEquityReturn: Math.round((annEq - 1) * 10000) / 10000,
      failed: rep.failed,
      failureYear: rep.failureYear === null ? null : Math.round(rep.failureYear * 10) / 10,
      exhaustedData: rep.exhaustedData,
      monthsSimulated: rep.monthsSimulated,
      endingWealth: Math.round(rep.endingWealth),
      maxSwrPct: Math.round(swr.annualRate * 10000) / 10000,
      yearlyWealth,
      matchedCohortId: match?.id ?? null,
      matchedCohortLabel: match?.label ?? null,
    });
  }

  return {
    startYear,
    endYear: rows.length > 0 ? rows[rows.length - 1].year : startYear,
    horizonYears,
    rows,
    survivedCount,
    failedCount,
    incompleteCount,
  };
}
