/**
 * Utilities for calculating billing cycles for BE Corp and Credit Card statements
 */

import { EXPENSE_CATEGORIES } from '../types/finance';

export interface CycleRange {
  startDate: string; // YYYY-MM-DD
  endDate: string;   // YYYY-MM-DD
  displayLabel: string; // e.g. "26/09 – 25/10"
}

/**
 * Calculates date range for a cycle given a monthKey (YYYY-MM) and start/end days
 * Example: for '2026-10', startDay=26, endDay=25:
 * Start: 2026-09-26, End: 2026-10-25
 */
export function getBillingCycleRange(
  monthKey: string,
  startDay: number = 26,
  endDay: number = 25
): CycleRange {
  if (!monthKey || !monthKey.includes('-')) {
    const now = new Date();
    const curYear = now.getFullYear();
    const curMonth = now.getMonth() + 1;
    const curMm = String(curMonth).padStart(2, '0');
    const maxDays = new Date(curYear, curMonth, 0).getDate();
    const maxDd = String(maxDays).padStart(2, '0');
    return {
      startDate: `${curYear}-${curMm}-01`,
      endDate: `${curYear}-${curMm}-${maxDd}`,
      displayLabel: `01/${curMm} – ${maxDd}/${curMm}`,
    };
  }

  const [yearStr, monthStr] = monthKey.split('-');
  const year = parseInt(yearStr, 10);
  const month = parseInt(monthStr, 10);

  // If startDay <= endDay, it's within the same month (e.g. 1st to end of month)
  if (startDay <= endDay) {
    const maxDaysInMonth = new Date(year, month, 0).getDate();
    const sD = String(Math.max(1, Math.min(maxDaysInMonth, startDay))).padStart(2, '0');
    const eD = String(Math.max(1, Math.min(maxDaysInMonth, endDay))).padStart(2, '0');
    const mm = String(month).padStart(2, '0');
    return {
      startDate: `${year}-${mm}-${sD}`,
      endDate: `${year}-${mm}-${eD}`,
      displayLabel: `${sD}/${mm} – ${eD}/${mm}`,
    };
  }

  // startDay > endDay: starts in previous month, ends in current month
  let prevYear = year;
  let prevMonth = month - 1;
  if (prevMonth < 1) {
    prevMonth = 12;
    prevYear -= 1;
  }

  const maxDaysInPrevMonth = new Date(prevYear, prevMonth, 0).getDate();
  const maxDaysInCurrentMonth = new Date(year, month, 0).getDate();

  const sD = String(Math.max(1, Math.min(maxDaysInPrevMonth, startDay))).padStart(2, '0');
  const eD = String(Math.max(1, Math.min(maxDaysInCurrentMonth, endDay))).padStart(2, '0');
  const pMm = String(prevMonth).padStart(2, '0');
  const cMm = String(month).padStart(2, '0');

  return {
    startDate: `${prevYear}-${pMm}-${sD}`,
    endDate: `${year}-${cMm}-${eD}`,
    displayLabel: `${sD}/${pMm} – ${eD}/${cMm}`,
  };
}

/**
 * Resolves the active open billing cycle range containing `referenceDate` (defaults to today).
 * For cross-month cycles (startDay > endDay, e.g. Credit 20–19 or BE Corp 26–25),
 * days >= startDay belong to the cycle closing in the following month (handling Dec → Jan year rollover).
 */
export function getActiveBillingCycleRange(
  startDay: number,
  endDay: number,
  referenceDate: Date = new Date()
): CycleRange {
  let year = referenceDate.getFullYear();
  let month = referenceDate.getMonth() + 1;

  if (startDay > endDay && referenceDate.getDate() >= startDay) {
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
  }

  const targetMonthKey = `${year}-${String(month).padStart(2, '0')}`;
  return getBillingCycleRange(targetMonthKey, startDay, endDay);
}

/**
 * Resolves the realtime reconciliation billing cycle: uses the active open cycle
 * containing `referenceDate` unless `realtimeMonth` explicitly extends into a future month.
 */
export function getRealtimeBillingCycleRange(
  realtimeMonth: string,
  startDay: number,
  endDay: number,
  referenceDate: Date = new Date()
): CycleRange {
  const currentMonth = `${referenceDate.getFullYear()}-${String(referenceDate.getMonth() + 1).padStart(2, '0')}`;
  if (!realtimeMonth || realtimeMonth <= currentMonth) {
    return getActiveBillingCycleRange(startDay, endDay, referenceDate);
  }
  return getBillingCycleRange(realtimeMonth, startDay, endDay);
}

/**
 * Resolves the Dashboard billing cycle range for a single selected month:
 * - When viewing the current calendar month (matching `referenceDate`), uses the active open cycle
 *   (`getActiveBillingCycleRange`) so BE Corp (26–25) and Credit (20–19) advance immediately on days 26–31 / 20–31
 *   and match Check tiền 100%.
 * - When viewing any past (or non-current) month, uses the fixed billing cycle for that month (`getBillingCycleRange`).
 */
export function getDashboardBillingCycleRange(
  monthKey: string,
  startDay: number,
  endDay: number,
  referenceDate: Date = new Date()
): CycleRange {
  const currentMonthKey = `${referenceDate.getFullYear()}-${String(referenceDate.getMonth() + 1).padStart(2, '0')}`;
  if (monthKey === currentMonthKey) {
    return getActiveBillingCycleRange(startDay, endDay, referenceDate);
  }
  return getBillingCycleRange(monthKey, startDay, endDay);
}

export interface DashboardCycleSummary {
  beRange: CycleRange;
  creditRange: CycleRange;
  beRanges: CycleRange[];
  creditRanges: CycleRange[];
  beCorpCycleTotal: number;
  beCorpCount: number;
  creditCycleTotal: number;
  creditCount: number;
}

/**
 * Computes Dashboard BE Corp & Credit cycle ranges and totals across `allRecords`
 * (never pre-sliced to a single calendar month) while excluding budget transfers.
 * - Single month matching today's YYYY-MM -> active open cycle (`getActiveBillingCycleRange`).
 * - Single past/other month -> fixed cycle for that month (`getBillingCycleRange`).
 * - Multiple selected months -> union of `getBillingCycleRange` across selected months.
 * - All months selected -> all external expense records across all time.
 */
export function computeDashboardBillingCycles<T extends {
  sheetType?: string;
  purchaseItem?: string;
  note?: string;
  category?: string;
  isoDate: string;
  beCorp: number;
  credit: number;
}>(
  allRecords: T[],
  options: {
    selectedMonths: string[];
    isAllMonthsSelected: boolean;
    fallbackMonth: string;
    beCorpStartDay: number;
    beCorpEndDay: number;
    creditStartDay: number;
    creditEndDay: number;
    referenceDate?: Date;
    categoriesFilter?: Set<string>;
  }
): DashboardCycleSummary {
  const referenceDate = options.referenceDate ?? new Date();
  const isSingleMonthSelection = !options.isAllMonthsSelected && options.selectedMonths.length === 1;
  const singleMonthKey = isSingleMonthSelection ? options.selectedMonths[0] : options.fallbackMonth;

  const activeBeCycle = isSingleMonthSelection
    ? getDashboardBillingCycleRange(singleMonthKey, options.beCorpStartDay, options.beCorpEndDay, referenceDate)
    : options.isAllMonthsSelected
      ? getDashboardBillingCycleRange(options.fallbackMonth, options.beCorpStartDay, options.beCorpEndDay, referenceDate)
      : getBillingCycleRange(options.selectedMonths[0] || options.fallbackMonth, options.beCorpStartDay, options.beCorpEndDay);

  const activeCreditCycle = isSingleMonthSelection
    ? getDashboardBillingCycleRange(singleMonthKey, options.creditStartDay, options.creditEndDay, referenceDate)
    : options.isAllMonthsSelected
      ? getDashboardBillingCycleRange(options.fallbackMonth, options.creditStartDay, options.creditEndDay, referenceDate)
      : getBillingCycleRange(options.selectedMonths[0] || options.fallbackMonth, options.creditStartDay, options.creditEndDay);

  const beRanges = options.isAllMonthsSelected
    ? []
    : isSingleMonthSelection
      ? [activeBeCycle]
      : options.selectedMonths.map((m) =>
          getBillingCycleRange(m, options.beCorpStartDay, options.beCorpEndDay)
        );

  const creditRanges = options.isAllMonthsSelected
    ? []
    : isSingleMonthSelection
      ? [activeCreditCycle]
      : options.selectedMonths.map((m) =>
          getBillingCycleRange(m, options.creditStartDay, options.creditEndDay)
        );

  let beCorpCycleTotal = 0;
  let beCorpCount = 0;
  let creditCycleTotal = 0;
  let creditCount = 0;

  for (const r of allRecords) {
    if (r.sheetType !== 'Expenses' || isBudgetTransferRecord(r)) {
      continue;
    }
    if (options.categoriesFilter && (!r.category || !options.categoriesFilter.has(r.category))) {
      continue;
    }

    if (r.beCorp !== 0) {
      const inBeCycle = options.isAllMonthsSelected
        ? true
        : Boolean(r.isoDate) && beRanges.some((rng) => r.isoDate >= rng.startDate && r.isoDate <= rng.endDate);
      if (inBeCycle) {
        beCorpCycleTotal += r.beCorp;
        beCorpCount += 1;
      }
    }

    if (r.credit !== 0) {
      const inCreditCycle = options.isAllMonthsSelected
        ? true
        : Boolean(r.isoDate) && creditRanges.some((rng) => r.isoDate >= rng.startDate && r.isoDate <= rng.endDate);
      if (inCreditCycle) {
        creditCycleTotal += r.credit;
        creditCount += 1;
      }
    }
  }

  const beDisplayLabel = options.isAllMonthsSelected
    ? 'Tất cả chu kỳ BE'
    : options.selectedMonths.length > 1
      ? `${options.selectedMonths.length} chu kỳ BE đã chọn`
      : activeBeCycle.displayLabel;

  const creditDisplayLabel = options.isAllMonthsSelected
    ? 'Tất cả kỳ sao kê thẻ'
    : options.selectedMonths.length > 1
      ? `${options.selectedMonths.length} kỳ sao kê thẻ đã chọn`
      : activeCreditCycle.displayLabel;

  return {
    beRange: { ...activeBeCycle, displayLabel: beDisplayLabel },
    creditRange: { ...activeCreditCycle, displayLabel: creditDisplayLabel },
    beRanges,
    creditRanges,
    beCorpCycleTotal,
    beCorpCount,
    creditCycleTotal,
    creditCount,
  };
}

/**
 * Filter records by ISO date range
 */
export function filterRecordsByDateRange<T extends { isoDate: string }>(
  records: T[],
  startDate: string,
  endDate: string
): T[] {
  return records.filter((r) => r.isoDate >= startDate && r.isoDate <= endDate);
}

/**
 * Returns only real external expenses in a date range. Shared by Check tiền,
 * BE Corp and Credit views so legacy envelope transfers never become liabilities.
 */
export function filterExternalExpenseRecordsByDateRange<T extends {
  sheetType?: string;
  purchaseItem?: string;
  note?: string;
  isoDate: string;
}>(records: T[], startDate: string, endDate: string): T[] {
  return records.filter(
    (record) =>
      record.sheetType === 'Expenses' &&
      !isBudgetTransferRecord(record) &&
      record.isoDate >= startDate &&
      record.isoDate <= endDate
  );
}

/**
 * Detects whether an expense record is a Budget Transfer record.
 * Standardized [Transfer] records are always transfers. Historical free-text
 * markers are deliberately narrower to avoid excluding genuine expenses.
 */
export function isBudgetTransferRecord(r: {
  sheetType?: string;
  category?: string;
  purchaseItem?: string;
  note?: string;
}): boolean {
  if (r.sheetType !== 'Expenses') return false;
  const item = (r.purchaseItem || '').toLowerCase().trim();
  const note = (r.note || '').toLowerCase().trim();
  const category = (r.category || '').trim().toLowerCase();
  const knownCategoryMention = EXPENSE_CATEGORIES.some((candidate) =>
    item.includes(candidate.toLowerCase())
  );

  if (item.startsWith('[transfer]')) return true;
  if (note.includes('transfer budget') || note.startsWith('transfer:')) return true;

  const hasHistoricalFundMarker = item.includes('chuyển qua') || item.includes('lấy từ');
  if (hasHistoricalFundMarker && (knownCategoryMention || item.includes('quỹ'))) return true;

  if (item === 'cho mèo' && category !== 'thú cưng') return true;
  if (item === 'heo cho') return true;

  return false;
}
