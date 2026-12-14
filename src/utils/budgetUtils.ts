import { TransactionRecord, BudgetTransferRecord, EXPENSE_CATEGORIES } from '../types/finance';
import { isBudgetTransferRecord } from './cycleUtils';

export const SAVED_CATEGORY_PERCENTAGES_KEY = 'heomeo_category_percentages_v1';
export const SAVED_ROLLOVER_MODE_KEY = 'heomeo_rollover_mode_v1';

export type RolloverMode = 'full' | 'deficit_only' | 'none';

// T4-T7 base percentages matching Google Sheet (sum = 100%)
export const DEFAULT_CATEGORY_PERCENTAGES_T4_T7: Record<string, number> = {
  'Tiết kiệm': 42.1053,
  'Thuê nhà': 13.6842,
  'Ăn uống': 14.7368,
  'Quà tặng/Cưới hỏi': 7.3684,
  'Hóa/Mỹ phẩm': 6.3158,
  'Thú cưng': 4.2105,
  'Giải trí Heo': 2.1053,
  'Giải trí Mèo': 2.1053,
  'Shopping': 2.1053,
  'Điện thoại/Xăng xe': 2.1053,
  'Sức khỏe': 1.0526,
  'Du lịch': 1.0526,
  'Khác': 1.0526,
};

// Current phase (T8-T10) base percentages matching Google Sheet (sum = 100%)
export const DEFAULT_CATEGORY_PERCENTAGES: Record<string, number> = {
  'Tiết kiệm': 39.2157,
  'Thuê nhà': 16.6667,
  'Ăn uống': 13.7255,
  'Quà tặng/Cưới hỏi': 7.8431,
  'Hóa/Mỹ phẩm': 4.9020,
  'Thú cưng': 3.9216,
  'Shopping': 2.9412,
  'Điện thoại/Xăng xe': 1.9608,
  'Giải trí Heo': 1.9608,
  'Giải trí Mèo': 1.9608,
  'Du lịch': 1.9608,
  'Sức khỏe': 1.9608,
  'Khác': 0.9804,
};

// Exact ratios matching Google Sheet 'Source data validation'!C1:C14 (denominator 47,500,000) for April-July 2026
export const DEFAULT_CATEGORY_RATIOS_T4_T7: Record<string, number> = {
  'Thuê nhà': 6.5 / 47.5,
  'Thú cưng': 2.0 / 47.5,
  'Hóa/Mỹ phẩm': 3.0 / 47.5,
  'Ăn uống': 7.0 / 47.5,
  'Sức khỏe': 0.5 / 47.5,
  'Tiết kiệm': 20.0 / 47.5,
  'Điện thoại/Xăng xe': 1.0 / 47.5,
  'Shopping': 1.0 / 47.5,
  'Du lịch': 0.5 / 47.5,
  'Quà tặng/Cưới hỏi': 3.5 / 47.5,
  'Giải trí Heo': 1.0 / 47.5,
  'Giải trí Mèo': 1.0 / 47.5,
  'Khác': 0.5 / 47.5,
};

// Exact ratios matching Google Sheet 'Source data validation'!F1:F14 (denominator 51,000,000) for August-October 2026
export const DEFAULT_CATEGORY_RATIOS: Record<string, number> = {
  'Thuê nhà': 8.5 / 51.0,
  'Thú cưng': 2.0 / 51.0,
  'Hóa/Mỹ phẩm': 2.5 / 51.0,
  'Ăn uống': 7.0 / 51.0,
  'Sức khỏe': 1.0 / 51.0,
  'Tiết kiệm': 20.0 / 51.0,
  'Điện thoại/Xăng xe': 1.0 / 51.0,
  'Shopping': 1.5 / 51.0,
  'Du lịch': 1.0 / 51.0,
  'Quà tặng/Cưới hỏi': 4.0 / 51.0,
  'Giải trí Heo': 1.0 / 51.0,
  'Giải trí Mèo': 1.0 / 51.0,
  'Khác': 0.5 / 51.0,
};

export interface BudgetEraConfig {
  effectiveFrom: string; // ISO monthKey 'YYYY-MM'
  name: string;
  percentages: Record<string, number>;
  ratios: Record<string, number>;
}

export const BUDGET_ERAS: BudgetEraConfig[] = [
  {
    effectiveFrom: '2026-08',
    name: 'Current Era (T8/2026+)',
    percentages: DEFAULT_CATEGORY_PERCENTAGES,
    ratios: DEFAULT_CATEGORY_RATIOS,
  },
  {
    effectiveFrom: '2026-04',
    name: 'Historical Era (T4-T7/2026)',
    percentages: DEFAULT_CATEGORY_PERCENTAGES_T4_T7,
    ratios: DEFAULT_CATEGORY_RATIOS_T4_T7,
  },
];

export function getBudgetEraForMonth(mKey: string): BudgetEraConfig {
  for (const era of BUDGET_ERAS) {
    if (mKey >= era.effectiveFrom) {
      return era;
    }
  }
  return BUDGET_ERAS[BUDGET_ERAS.length - 1];
}

// General income categories (salary / shared household income split by %):
export const GENERAL_INCOME_CATEGORIES = new Set([
  'lương yes4all',
  'lương be',
  'công đoàn yes4all',
  'công đoàn be',
  'lương heo',
  'lương mèo',
  'chứng khoán',
  'bán hàng',
  'khác',
  'thu nhập chung',
]);

/**
 * Determines whether an income category is dedicated to a specific expense category.
 * Returns the matching expense category name if dedicated, or null if it's general shared income.
 */
export function getDedicatedExpenseCategory(
  rawCategory: string | undefined,
  allCategories: string[] = Array.from(EXPENSE_CATEGORIES)
): string | null {
  if (!rawCategory) return null;
  const clean = rawCategory.trim().toLowerCase();
  if (GENERAL_INCOME_CATEGORIES.has(clean)) return null;

  for (const cat of allCategories) {
    if (cat === 'Khác') continue;
    if (cat.toLowerCase() === clean || clean.startsWith(cat.toLowerCase())) {
      return cat;
    }
  }
  return null;
}

export interface CategoryMonthBudgetStats {
  category: string;
  monthKey: string;
  percentage: number;
  baseBudget: number;
  baseFromGeneral: number;
  dedicatedIncome: number;
  transferIn: number;
  transferOut: number;
  netTransfer: number;
  carryover: number;
  effectiveBudget: number;
  spent: number;
  remaining: number;
  txCount: number;
  pctUsed: number;
  isOver: boolean;
}

export interface MultiMonthRolloverResult {
  chain: Record<string, Record<string, CategoryMonthBudgetStats>>;
  allChronologicalMonths: string[];
  allCategories: string[];
  generalMonthlyIncomes: Record<string, number>;
  totalMonthlyIncomes: Record<string, number>;
  dedicatedMonthlyIncomes?: Record<string, Record<string, number>>;
  monthlyCategoryExpenses: Record<string, Record<string, { total: number; count: number }>>;
  monthlyTransfersIn: Record<string, Record<string, number>>;
  monthlyTransfersOut: Record<string, Record<string, number>>;
  rolloverMode?: RolloverMode;
}

export interface ContiguousMonthRangeAggregation {
  orderedMonths: string[];
  isContiguous: boolean;
  baseBudget: number;
  dedicatedIncome: number;
  transferIn: number;
  transferOut: number;
  netTransfer: number;
  carryover: number;
  effectiveBudget: number;
  spent: number;
  remaining: number;
  txCount: number;
  suppressedByRolloverMode: number;
}

/**
 * Normalizes picker order against the engine's complete month chain. Transfer-only months
 * are therefore preserved when determining whether a selection is actually adjacent.
 */
export function normalizeSelectedRolloverMonths(
  rollover: Pick<MultiMonthRolloverResult, 'allChronologicalMonths'>,
  selectedMonths: string[] | undefined
): { orderedMonths: string[]; isContiguous: boolean } {
  const monthIndex = new Map(rollover.allChronologicalMonths.map((month, index) => [month, index]));
  const orderedMonths = Array.from(new Set(selectedMonths || []))
    .filter((month) => monthIndex.has(month))
    .sort((a, b) => monthIndex.get(a)! - monthIndex.get(b)!);
  const isContiguous = orderedMonths.length > 0 && orderedMonths.every(
    (month, index) => index === 0 || monthIndex.get(month)! === monthIndex.get(orderedMonths[index - 1])! + 1
  );
  return { orderedMonths, isContiguous };
}

/**
 * Aggregates a contiguous range without double-counting carryover. For full rollover,
 * remaining exactly matches the final chain balance. Deficit-only/none intentionally
 * discard positive balances between months, so the terminal chain balance is authoritative.
 * Disjoint selections return isContiguous=false and zero financial totals: callers must not
 * display a misleading combined balance across skipped months.
 */
export interface CumulativeBudgetRemain {
  throughMonth: string | 'ALL';
  previousMonth: string | null;
  previousRemaining: number;
  currentMonthNetChange: number;
  totalRemaining: number;
}

/**
 * Single source of truth for the CategoryBudgetTable total remain: sum the
 * terminal rollover balance for every category through the requested month.
 * Months before the budget-era chain are deliberately excluded.
 */
export function calculateCumulativeBudgetRemain(
  rollover: MultiMonthRolloverResult,
  throughMonth: string | 'ALL'
): CumulativeBudgetRemain {
  const budgetStartMonth = BUDGET_ERAS[BUDGET_ERAS.length - 1].effectiveFrom;
  const eligibleMonths = rollover.allChronologicalMonths.filter(
    (month) => month >= budgetStartMonth && (throughMonth === 'ALL' || month <= throughMonth)
  );
  const firstBudgetMonth = eligibleMonths[0] || null;
  const targetMonth = eligibleMonths[eligibleMonths.length - 1] || null;
  const previousMonth = eligibleMonths.length > 1 ? eligibleMonths[eligibleMonths.length - 2] : null;
  // The generic rollover engine can include passbook rows before the first
  // configured budget era. Remove their inherited opening carryover once so
  // this total has the same T4/2026 scope as the budget table.
  const preBudgetCarryover = firstBudgetMonth
    ? rollover.allCategories.reduce(
      (sum, category) => sum + (rollover.chain[category]?.[firstBudgetMonth]?.carryover || 0),
      0
    )
    : 0;
  const sumRemaining = (month: string | null) => month
    ? rollover.allCategories.reduce((sum, category) => sum + (rollover.chain[category]?.[month]?.remaining || 0), 0) - preBudgetCarryover
    : 0;
  const previousRemaining = sumRemaining(previousMonth);
  const totalRemaining = sumRemaining(targetMonth);
  return {
    throughMonth,
    previousMonth,
    previousRemaining,
    currentMonthNetChange: totalRemaining - previousRemaining,
    totalRemaining,
  };
}

export function aggregateContiguousMonthRange(
  rollover: MultiMonthRolloverResult,
  selectedMonths: string[] | undefined,
  category: string
): ContiguousMonthRangeAggregation {
  const { orderedMonths, isContiguous } = normalizeSelectedRolloverMonths(rollover, selectedMonths);
  const empty: ContiguousMonthRangeAggregation = {
    orderedMonths,
    isContiguous,
    baseBudget: 0,
    dedicatedIncome: 0,
    transferIn: 0,
    transferOut: 0,
    netTransfer: 0,
    carryover: 0,
    effectiveBudget: 0,
    spent: 0,
    remaining: 0,
    txCount: 0,
    suppressedByRolloverMode: 0,
  };
  if (!isContiguous) return empty;

  const stats = orderedMonths
    .map((month) => rollover.chain[category]?.[month])
    .filter((item): item is CategoryMonthBudgetStats => Boolean(item));
  if (stats.length === 0) return empty;

  const baseBudget = stats.reduce((sum, item) => sum + item.baseBudget, 0);
  const dedicatedIncome = stats.reduce((sum, item) => sum + item.dedicatedIncome, 0);
  const transferIn = stats.reduce((sum, item) => sum + item.transferIn, 0);
  const transferOut = stats.reduce((sum, item) => sum + item.transferOut, 0);
  const netTransfer = transferIn - transferOut;
  const carryover = stats[0].carryover;
  const spent = stats.reduce((sum, item) => sum + item.spent, 0);
  const txCount = stats.reduce((sum, item) => sum + item.txCount, 0);
  // Carryover enters the selected range only once: at its first month. At each
  // later boundary, modes may intentionally suppress a prior balance (positive
  // surplus in deficit_only; either sign in none). Account for those resets so
  // the aggregate remaining equals the actual terminal chain balance.
  const suppressedByRolloverMode = stats.slice(0, -1).reduce(
    (sum, item, index) => sum + item.remaining - stats[index + 1].carryover,
    0
  );
  const effectiveBudget = baseBudget + carryover + netTransfer - suppressedByRolloverMode;
  const remaining = effectiveBudget - spent;

  return {
    orderedMonths,
    isContiguous,
    baseBudget,
    dedicatedIncome,
    transferIn,
    transferOut,
    netTransfer,
    carryover,
    effectiveBudget,
    spent,
    remaining,
    txCount,
    suppressedByRolloverMode,
  };
}

/**
 * Pre-indexes all records into an O(1) month lookup map: Map<string, TransactionRecord[]>.
 * Eliminates repeated O(M*N) array filter scans across months.
 */
export function computeNormalizedMonthMap(
  records: TransactionRecord[]
): Map<string, TransactionRecord[]> {
  const map = new Map<string, TransactionRecord[]>();
  for (const r of records) {
    const mKey = r.monthKey;
    if (!mKey) continue;
    let list = map.get(mKey);
    if (!list) {
      list = [];
      map.set(mKey, list);
    }
    list.push(r);
  }
  return map;
}

/**
 * Calculates complete multi-month rollover chain across all categories and months
 * Synchronized 100% with Google Sheet "Monthly Overview" logic
 */
export function computeMultiMonthRollover(
  allRecords: TransactionRecord[],
  budgetTransfers: BudgetTransferRecord[] = [],
  customPercentages: Record<string, number> = {},
  rolloverMode: RolloverMode = 'full',
  hasCustomPercentages: boolean = false
): MultiMonthRolloverResult {
  const monthMap = computeNormalizedMonthMap(allRecords);

  // 1. Determine all chronological months
  const mSet = new Set<string>();
  for (const mKey of monthMap.keys()) {
    if (mKey.includes('-')) {
      mSet.add(mKey);
    }
  }
  if (budgetTransfers && budgetTransfers.length > 0) {
    for (const bt of budgetTransfers) {
      if (bt.monthKey && bt.monthKey.includes('-')) {
        mSet.add(bt.monthKey);
      }
    }
  }
  const allChronologicalMonths = Array.from(mSet).sort((a, b) => a.localeCompare(b));

  // 2. Determine all categories
  const cSet = new Set<string>(EXPENSE_CATEGORIES);
  for (const r of allRecords) {
    if (r.sheetType === 'Expenses' && r.category) {
      cSet.add(r.category);
    }
  }
  const allCategories = Array.from(cSet);

  // 3. Monthly Incomes: Partition into General Income vs Dedicated Category Income
  const generalMonthlyIncomes: Record<string, number> = {};
  const totalMonthlyIncomes: Record<string, number> = {};
  const dedicatedMonthlyIncomes: Record<string, Record<string, number>> = {};

  for (const mKey of allChronologicalMonths) {
    let generalSum = 0;
    let totalSum = 0;
    dedicatedMonthlyIncomes[mKey] = {};

    const mRecords = monthMap.get(mKey) || [];
    for (const r of mRecords) {
      if (r.sheetType !== 'Income') continue;
      totalSum += r.amount;
      const rawCat = (r.category || '').trim();

      // Check if income is designated specifically for an expense category
      const matchedExpenseCat = getDedicatedExpenseCategory(rawCat, allCategories);

      if (matchedExpenseCat) {
        // Dedicated 100% directly to this category's budget
        dedicatedMonthlyIncomes[mKey][matchedExpenseCat] =
          (dedicatedMonthlyIncomes[mKey][matchedExpenseCat] || 0) + r.amount;
      } else {
        // General household salary/income to be split according to percentages
        generalSum += r.amount;
      }
    }
    generalMonthlyIncomes[mKey] = generalSum;
    totalMonthlyIncomes[mKey] = totalSum;
  }

  // 4. Monthly Transfers
  const monthlyTransfersIn: Record<string, Record<string, number>> = {};
  const monthlyTransfersOut: Record<string, Record<string, number>> = {};
  const monthlyCategoryExpenses: Record<string, Record<string, { total: number; count: number }>> = {};

  for (const mKey of allChronologicalMonths) {
    monthlyCategoryExpenses[mKey] = {};
    monthlyTransfersIn[mKey] = {};
    monthlyTransfersOut[mKey] = {};
  }

  if (budgetTransfers && budgetTransfers.length > 0) {
    for (const bt of budgetTransfers) {
      if (!bt.monthKey) continue;
      if (!monthlyTransfersIn[bt.monthKey]) monthlyTransfersIn[bt.monthKey] = {};
      if (!monthlyTransfersOut[bt.monthKey]) monthlyTransfersOut[bt.monthKey] = {};

      const toCat = (bt.toCategory || '').trim();
      const fromCat = (bt.fromCategory || '').trim();

      if (toCat && toCat !== 'Thu nhập riêng') {
        monthlyTransfersIn[bt.monthKey][toCat] = (monthlyTransfersIn[bt.monthKey][toCat] || 0) + bt.amount;
      }
      if (fromCat && fromCat !== 'Thu nhập riêng') {
        monthlyTransfersOut[bt.monthKey][fromCat] = (monthlyTransfersOut[bt.monthKey][fromCat] || 0) + bt.amount;
      }
    }
  }

  // Expenses & legacy transfers
  for (const r of allRecords) {
    if (r.sheetType === 'Expenses' && r.monthKey) {
      const cat = r.category || 'Khác';

      if (!monthlyCategoryExpenses[r.monthKey]) monthlyCategoryExpenses[r.monthKey] = {};
      if (!monthlyTransfersIn[r.monthKey]) monthlyTransfersIn[r.monthKey] = {};
      if (!monthlyTransfersOut[r.monthKey]) monthlyTransfersOut[r.monthKey] = {};

      if (isBudgetTransferRecord(r)) {
        if (r.amount > 0) {
          monthlyTransfersOut[r.monthKey][cat] = (monthlyTransfersOut[r.monthKey][cat] || 0) + r.amount;
        } else if (r.amount < 0) {
          monthlyTransfersIn[r.monthKey][cat] = (monthlyTransfersIn[r.monthKey][cat] || 0) + Math.abs(r.amount);
        }
      } else {
        if (!monthlyCategoryExpenses[r.monthKey][cat]) {
          monthlyCategoryExpenses[r.monthKey][cat] = { total: 0, count: 0 };
        }
        monthlyCategoryExpenses[r.monthKey][cat].total += r.amount;
        monthlyCategoryExpenses[r.monthKey][cat].count += 1;
      }
    }
  }

  // 5. Pre-allocate monthly base budgets across categories using Largest Remainder Method
  //    so the sum of baseFromGeneral matches 100% of generalMonthlyIncomes[mKey] with zero rounding drift.
  const monthlyRatioMap: Record<string, Record<string, { ratio: number; pct: number }>> = {};
  const monthlyBaseFromGeneral: Record<string, Record<string, number>> = {};

  for (const mKey of allChronologicalMonths) {
    const mGeneralIncome = generalMonthlyIncomes[mKey] || 0;
    const era = getBudgetEraForMonth(mKey);
    monthlyRatioMap[mKey] = {};
    monthlyBaseFromGeneral[mKey] = {};

    let totalRatio = 0;
    for (const cat of allCategories) {
      let ratio: number;
      let pct: number;

      // Historical months (T4-T7) are locked historical eras synchronized to Google Sheet Section 2 (R20:R23)
      // They MUST NEVER be retroactively modified by Phase 2 or custom percentages!
      if (mKey <= '2026-07') {
        ratio = era.ratios[cat] ?? 0;
        pct = era.percentages[cat] ?? (ratio * 100);
      } else if (hasCustomPercentages && customPercentages[cat] !== undefined) {
        pct = customPercentages[cat];
        ratio = pct / 100;
      } else {
        ratio = era.ratios[cat] ?? 0;
        pct = era.percentages[cat] ?? (ratio * 100);
      }

      monthlyRatioMap[mKey][cat] = { ratio, pct };
      if (ratio > 0) {
        totalRatio += ratio;
      }
    }

    if (mGeneralIncome === 0 || totalRatio <= 0) {
      for (const cat of allCategories) {
        monthlyBaseFromGeneral[mKey][cat] = 0;
      }
      continue;
    }

    const targetTotal =
      Math.abs(totalRatio - 1) < 1e-6
        ? Math.round(mGeneralIncome)
        : Math.round(mGeneralIncome * totalRatio);

    const sign = targetTotal < 0 ? -1 : 1;
    const absTarget = Math.abs(targetTotal);
    const absIncome = Math.abs(mGeneralIncome);

    const allocations = allCategories.map((cat, idx) => {
      const ratio = Math.max(0, monthlyRatioMap[mKey][cat].ratio);
      const rawExact = absIncome * ratio;
      // Snap IEEE-754 floating-point dust within 1e-9 of an integer
      const nearest = Math.round(rawExact);
      const exact = Math.abs(rawExact - nearest) < 1e-9 ? nearest : rawExact;
      const floored = Math.floor(exact);
      const remainder = exact - floored;
      return { cat, idx, ratio, floored, remainder };
    });

    const sumFloored = allocations.reduce((sum, item) => sum + item.floored, 0);
    let diff = absTarget - sumFloored;

    if (diff > 0) {
      const eligible = allocations
        .filter((item) => item.ratio > 0)
        .sort((a, b) => (b.remainder - a.remainder) || (b.ratio - a.ratio) || (a.idx - b.idx));
      for (let k = 0; k < eligible.length && diff > 0; k++) {
        eligible[k].floored += 1;
        diff -= 1;
      }
    } else if (diff < 0) {
      const eligible = allocations
        .filter((item) => item.floored > 0)
        .sort((a, b) => (a.remainder - b.remainder) || (a.idx - b.idx));
      for (let k = 0; k < eligible.length && diff < 0; k++) {
        eligible[k].floored -= 1;
        diff += 1;
      }
    }

    for (const item of allocations) {
      monthlyBaseFromGeneral[mKey][item.cat] = sign * item.floored;
    }
  }

  // 6. Chain rollover
  const chain: Record<string, Record<string, CategoryMonthBudgetStats>> = {};

  for (const cat of allCategories) {
    chain[cat] = {};
    let cumulativeBalance = 0;

    for (let i = 0; i < allChronologicalMonths.length; i++) {
      const mKey = allChronologicalMonths[i];
      const pct = monthlyRatioMap[mKey]?.[cat]?.pct ?? 0;

      // Base budget calculation:
      // Uses Largest Remainder Method allocation from general income,
      // PLUS 100% of any dedicated income designated specifically for this category!
      const baseFromGeneral = monthlyBaseFromGeneral[mKey]?.[cat] ?? 0;
      const dedicatedIncome = dedicatedMonthlyIncomes[mKey]?.[cat] || 0;
      const baseBudget = baseFromGeneral + dedicatedIncome;

      const transferIn = monthlyTransfersIn[mKey]?.[cat] || 0;
      const transferOut = monthlyTransfersOut[mKey]?.[cat] || 0;
      const netTransfer = transferIn - transferOut;

      let carryover = 0;
      if (rolloverMode === 'full') {
        carryover = cumulativeBalance;
      } else if (rolloverMode === 'deficit_only') {
        carryover = Math.min(0, cumulativeBalance);
      } else {
        carryover = 0;
      }

      const effectiveBudget = baseBudget + carryover + netTransfer;
      const spent = monthlyCategoryExpenses[mKey]?.[cat]?.total || 0;
      const count = monthlyCategoryExpenses[mKey]?.[cat]?.count || 0;
      const remaining = effectiveBudget - spent;
      const pctUsed = effectiveBudget > 0 ? (spent / effectiveBudget) * 100 : spent > 0 ? 999 : 0;
      const isOver = remaining < 0;

      chain[cat][mKey] = {
        category: cat,
        monthKey: mKey,
        percentage: pct,
        baseBudget,
        baseFromGeneral,
        dedicatedIncome,
        transferIn,
        transferOut,
        netTransfer,
        carryover,
        effectiveBudget,
        spent,
        remaining,
        txCount: count,
        pctUsed,
        isOver,
      };

      cumulativeBalance = remaining;
    }
  }

  return {
    chain,
    allChronologicalMonths,
    allCategories,
    generalMonthlyIncomes,
    totalMonthlyIncomes,
    dedicatedMonthlyIncomes,
    monthlyCategoryExpenses,
    monthlyTransfersIn,
    monthlyTransfersOut,
    rolloverMode,
  };
}
