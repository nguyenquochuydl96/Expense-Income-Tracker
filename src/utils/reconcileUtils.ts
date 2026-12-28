import type { BudgetTransferRecord, TransactionRecord } from '../types/finance';
import { BUDGET_ERAS, type CumulativeBudgetRemain } from './budgetUtils';
import { isoToSheetDate } from './csvParser';
import { isBudgetTransferRecord } from './cycleUtils';

export const EXTERNAL_TRANSFER_SOURCE = 'Thu nhập riêng';

/**
 * Returns the net household cash impact of a BudgetTransferRecord, mirroring `computeMultiMonthRollover`:
 * - `Thu nhập riêng -> <Category>`: +amount (external cash entering household budget)
 * - `<Category> -> Thu nhập riêng`: -amount (cash leaving household budget)
 * - `<Category A> -> <Category B>`: 0 (internal reallocation between expense categories)
 */
export function getBudgetTransferCashDelta(
  bt: Pick<BudgetTransferRecord, 'fromCategory' | 'toCategory' | 'amount'>
): number {
  const amount = Number(bt.amount) || 0;
  if (amount === 0) return 0;
  const fromCat = (bt.fromCategory || '').trim();
  const toCat = (bt.toCategory || '').trim();
  const addsToBudget = Boolean(toCat && toCat !== EXTERNAL_TRANSFER_SOURCE);
  const subtractsFromBudget = Boolean(fromCat && fromCat !== EXTERNAL_TRANSFER_SOURCE);
  if (addsToBudget && !subtractsFromBudget) return amount;
  if (!addsToBudget && subtractsFromBudget) return -amount;
  return 0;
}

export interface ReconcileCycleLedgerTotals {
  cycleIncome: number;
  incomeCount: number;
  cycleExpense: number;
  expenseCount: number;
  cycleCredit: number;
  creditCount: number;
}

/**
 * Computes Check tiền cumulative theoretical ledger cash
 * (Total Income − Total External Expenses + External Budget Transfers such as "Thu nhập riêng")
 * from the start of configured budget eras through `throughMonth`, strictly independent of
 * UI budget rolloverMode ('full' | 'deficit_only' | 'none') and custom category percentages.
 */
export function calculateCumulativeLedgerCashBalance(
  allRecords: TransactionRecord[],
  throughMonth: string | 'ALL',
  budgetTransfers: BudgetTransferRecord[] = []
): CumulativeBudgetRemain {
  const budgetStartMonth = BUDGET_ERAS[BUDGET_ERAS.length - 1].effectiveFrom;
  const monthNetMap = new Map<string, number>();

  for (const r of allRecords) {
    const mKey = r.monthKey;
    if (!mKey || !mKey.includes('-') || mKey < budgetStartMonth) continue;
    if (throughMonth !== 'ALL' && mKey > throughMonth) continue;

    if (r.sheetType === 'Income') {
      monthNetMap.set(mKey, (monthNetMap.get(mKey) || 0) + (Number(r.amount) || 0));
    } else if (r.sheetType === 'Expenses' && !isBudgetTransferRecord(r)) {
      monthNetMap.set(mKey, (monthNetMap.get(mKey) || 0) - (Number(r.amount) || 0));
    }
  }

  for (const bt of budgetTransfers) {
    const mKey =
      bt.monthKey && bt.monthKey.includes('-')
        ? bt.monthKey
        : bt.isoDate && bt.isoDate.length >= 7
          ? bt.isoDate.slice(0, 7)
          : '';
    if (!mKey || !mKey.includes('-') || mKey < budgetStartMonth) continue;
    if (throughMonth !== 'ALL' && mKey > throughMonth) continue;

    const delta = getBudgetTransferCashDelta(bt);
    if (delta !== 0) {
      monthNetMap.set(mKey, (monthNetMap.get(mKey) || 0) + delta);
    }
  }

  const eligibleMonths = Array.from(monthNetMap.keys()).sort((a, b) => a.localeCompare(b));
  const previousMonth = eligibleMonths.length > 1 ? eligibleMonths[eligibleMonths.length - 2] : null;

  let previousRemaining = 0;
  let totalRemaining = 0;
  for (const mKey of eligibleMonths) {
    const delta = monthNetMap.get(mKey) || 0;
    totalRemaining += delta;
    if (previousMonth && mKey <= previousMonth) {
      previousRemaining += delta;
    }
  }

  return {
    throughMonth,
    previousMonth,
    previousRemaining,
    currentMonthNetChange: totalRemaining - previousRemaining,
    totalRemaining,
  };
}

function normalizeCycleBounds(cycleStart: string, cycleEnd: string): {
  startBound: string;
  endBound: string;
} {
  return cycleStart <= cycleEnd
    ? { startBound: cycleStart, endBound: cycleEnd }
    : { startBound: cycleEnd, endBound: cycleStart };
}

export function calculateReconcileCycleLedgerTotals(
  allRecords: TransactionRecord[],
  cycleStart: string,
  cycleEnd: string
): ReconcileCycleLedgerTotals {
  const { startBound, endBound } = normalizeCycleBounds(cycleStart, cycleEnd);
  const isInCycle = (r: TransactionRecord) =>
    Boolean(r.isoDate) && r.isoDate >= startBound && r.isoDate <= endBound;

  const incomeRows = allRecords.filter(
    (r) => r.sheetType === 'Income' && isInCycle(r)
  );
  const expenseRows = allRecords.filter(
    (r) => r.sheetType === 'Expenses' && !isBudgetTransferRecord(r) && isInCycle(r)
  );
  const creditRows = expenseRows.filter((r) => r.credit !== 0);

  return {
    cycleIncome: incomeRows.reduce((sum, r) => sum + r.amount, 0),
    incomeCount: incomeRows.length,
    cycleExpense: expenseRows.reduce((sum, r) => sum + r.amount, 0),
    expenseCount: expenseRows.length,
    cycleCredit: creditRows.reduce((sum, r) => sum + r.credit, 0),
    creditCount: creditRows.length,
  };
}

export interface ReconcileDiscrepancyDraft {
  isoDate: string;
  purchaseDate: string;
  category: 'Khác';
  purchaseItem: string;
  amount: number;
}

export function createReconcileDiscrepancyDraft(
  discrepancy: number,
  cycleEnd: string
): ReconcileDiscrepancyDraft | null {
  const roundedAmount = Math.abs(Math.round(discrepancy));
  if (roundedAmount === 0 || !cycleEnd) return null;

  const isShortage = discrepancy < 0;
  return {
    isoDate: cycleEnd,
    purchaseDate: isoToSheetDate(cycleEnd),
    category: 'Khác',
    purchaseItem: isShortage
      ? 'Thất lạc chưa nhớ / Lệch tiền (Check tiền)'
      : 'Bù lệch tiền dư (Check tiền)',
    amount: isShortage ? roundedAmount : -roundedAmount,
  };
}
