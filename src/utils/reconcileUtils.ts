import type { TransactionRecord } from '../types/finance';
import { isoToSheetDate } from './csvParser';
import { isBudgetTransferRecord } from './cycleUtils';

export interface ReconcileCycleLedgerTotals {
  cycleIncome: number;
  incomeCount: number;
  cycleExpense: number;
  expenseCount: number;
  cycleCredit: number;
  creditCount: number;
}

export interface CumulativeReconcileLedgerTotals {
  cumulativeIncome: number;
  cumulativeExpense: number;
  transactionCount: number;
}

function normalizeCycleBounds(cycleStart: string, cycleEnd: string): {
  startBound: string;
  endBound: string;
} {
  return cycleStart <= cycleEnd
    ? { startBound: cycleStart, endBound: cycleEnd }
    : { startBound: cycleEnd, endBound: cycleStart };
}

export function calculateCumulativeReconcileLedgerTotals(
  allRecords: TransactionRecord[],
  throughMonth: string | 'ALL'
): CumulativeReconcileLedgerTotals {
  const isThroughSelectedMonth = (r: TransactionRecord) =>
    throughMonth === 'ALL' || (Boolean(r.monthKey) && r.monthKey <= throughMonth);
  const incomeRows = allRecords.filter(
    (r) => r.sheetType === 'Income' && isThroughSelectedMonth(r)
  );
  const expenseRows = allRecords.filter(
    (r) => r.sheetType === 'Expenses' && !isBudgetTransferRecord(r) && isThroughSelectedMonth(r)
  );
  return {
    cumulativeIncome: incomeRows.reduce((sum, r) => sum + r.amount, 0),
    cumulativeExpense: expenseRows.reduce((sum, r) => sum + r.amount, 0),
    transactionCount: incomeRows.length + expenseRows.length,
  };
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
