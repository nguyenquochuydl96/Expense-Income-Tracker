import test from 'node:test';
import assert from 'node:assert/strict';

import { computeEffectiveMoneyValue, evaluateMoneyExpression } from '../../src/utils/mathExpression';
import { isBudgetTransferRecord } from '../../src/utils/cycleUtils';
import { aggregateContiguousMonthRange, computeMultiMonthRollover, type RolloverMode } from '../../src/utils/budgetUtils';
import type { TransactionRecord } from '../../src/types/finance';
import { getCashflowSegments, roundAllocationPercentages } from '../../src/components/CashflowSegmentedBar';
import { syncAmountFromPaymentSource, type SyncedAmountSource } from '../../src/utils/amountSyncUtils';
import { calculateCumulativeReconcileLedgerTotals, calculateReconcileCycleLedgerTotals } from '../../src/utils/reconcileUtils';

function toggleFromAll(selected: string[], value: string): string[] {
  return selected.length === 0 ? [value] : selected[0] === value && selected.length === 1 ? [] : [...selected, value];
}

test('money parser preserves decimals and Vietnamese units under x1k input', () => {
  assert.equal(evaluateMoneyExpression('48.5', false), 48.5);
  assert.equal(computeEffectiveMoneyValue('48.5', true, false)?.num, 48500);
  assert.equal(computeEffectiveMoneyValue('50nghìn', true, false)?.num, 50000);
  assert.equal(computeEffectiveMoneyValue('1.5triệu', true, false)?.num, 1500000);
});

test('legacy transfer filter excludes only clear transfers, not real pet or housing spending', () => {
  assert.equal(isBudgetTransferRecord({ sheetType: 'Expenses', purchaseItem: '[Transfer] Budget', category: 'Ăn uống' }), true);
  assert.equal(isBudgetTransferRecord({ sheetType: 'Expenses', purchaseItem: 'Cho Mèo', category: 'Giải trí Mèo' }), true);
  assert.equal(isBudgetTransferRecord({ sheetType: 'Expenses', purchaseItem: 'Chuyển qua Du lịch', category: 'Khác' }), true);
  assert.equal(isBudgetTransferRecord({ sheetType: 'Expenses', purchaseItem: 'Cho mèo', category: 'Thú cưng' }), false);
  assert.equal(isBudgetTransferRecord({ sheetType: 'Expenses', purchaseItem: 'Chuyển qua nhà mới', category: 'Thuê nhà' }), false);
});

test('filter toggles narrow from all and return to all on the second tap', () => {
  assert.deepEqual(toggleFromAll([], 'Ăn uống'), ['Ăn uống']);
  assert.deepEqual(toggleFromAll(['Ăn uống'], 'Ăn uống'), []);
});

test('payment-source sync follows multi-digit input until user takes ownership of Amount', () => {
  let state: { amountText: string; source: SyncedAmountSource } = { amountText: '', source: 'none' };
  for (const text of ['3', '30', '300']) {
    state = syncAmountFromPaymentSource(state.amountText, state.source, text, 'credit');
    assert.equal(state.amountText, text);
    assert.equal(state.source, 'credit');
  }

  state = { amountText: '300', source: 'none' };
  state = syncAmountFromPaymentSource(state.amountText, state.source, '100', 'becorp');
  assert.equal(state.amountText, '300');
  state = syncAmountFromPaymentSource(state.amountText, state.source, '', 'becorp');
  assert.equal(state.amountText, '300');

  state = syncAmountFromPaymentSource('', 'none', '30', 'credit');
  assert.equal(state.amountText, '30');
  // Manual edit resets source ownership; later credit edits cannot overwrite 50.
  state = { amountText: '50', source: 'none' };
  state = syncAmountFromPaymentSource(state.amountText, state.source, '35', 'credit');
  assert.equal(state.amountText, '50');
});

test('reconcile theoretical balance uses cumulative ledger through month plus active credit cycle', () => {
  const records: TransactionRecord[] = [
    { id: 'income-nov', sheetType: 'Income', purchaseDate: '01/11/2026', isoDate: '2026-11-01', monthKey: '2026-11', category: 'Lương', purchaseItem: 'Lương', amount: 30000000, beCorp: 0, credit: 0, source: 'google_sheet' },
    { id: 'expense-nov', sheetType: 'Expenses', purchaseDate: '02/11/2026', isoDate: '2026-11-02', monthKey: '2026-11', category: 'Ăn uống', purchaseItem: 'Ăn', amount: 5000000, beCorp: 0, credit: 0, source: 'google_sheet' },
    { id: 'transfer-nov', sheetType: 'Expenses', purchaseDate: '03/11/2026', isoDate: '2026-11-03', monthKey: '2026-11', category: 'Khác', purchaseItem: '[Transfer] Budget', amount: 9000000, beCorp: 0, credit: 0, source: 'google_sheet' },
    { id: 'income-dec', sheetType: 'Income', purchaseDate: '01/12/2026', isoDate: '2026-12-01', monthKey: '2026-12', category: 'Lương', purchaseItem: 'Lương', amount: 10000000, beCorp: 0, credit: 0, source: 'google_sheet' },
    { id: 'credit-dec', sheetType: 'Expenses', purchaseDate: '05/12/2026', isoDate: '2026-12-05', monthKey: '2026-12', category: 'Ăn uống', purchaseItem: 'Quẹt thẻ', amount: 1000000, beCorp: 0, credit: 1000000, source: 'google_sheet' },
  ];
  const throughDecember = calculateCumulativeReconcileLedgerTotals(records, '2026-12');
  const creditCycle = calculateReconcileCycleLedgerTotals(records, '2026-11-20', '2026-12-19');
  assert.equal(throughDecember.cumulativeIncome - throughDecember.cumulativeExpense, 34000000);
  assert.equal(creditCycle.cycleCredit, 1000000);
  assert.equal(throughDecember.cumulativeIncome - throughDecember.cumulativeExpense + creditCycle.cycleCredit, 35000000);

  const throughNovember = calculateCumulativeReconcileLedgerTotals(records, '2026-11');
  assert.equal(throughNovember.cumulativeIncome, 30000000);
  assert.equal(throughNovember.cumulativeExpense, 5000000);
  assert.equal(throughNovember.transactionCount, 2);
});

test('cashflow percentage labels use largest remainder and always sum to 100', () => {
  assert.deepEqual(roundAllocationPercentages([40, 44, 17]), [40, 43, 17]);
  assert.equal(roundAllocationPercentages([101, 109, 42]).reduce((sum, value) => sum + value, 0), 100);
});

test('cashflow allocation conserves total expense with refunds and excludes transfers', () => {
  const records = [
    { sheetType: 'Expenses', category: 'Ăn uống', purchaseItem: 'Ăn trưa', amount: 500000 },
    { sheetType: 'Expenses', category: 'Tiết kiệm', purchaseItem: 'Gửi tiết kiệm', amount: 1000000 },
    { sheetType: 'Expenses', category: 'Ăn uống', purchaseItem: 'Hoàn tiền', amount: -100000 },
    { sheetType: 'Expenses', category: 'Giải trí Mèo', purchaseItem: '[Transfer] Budget', amount: 700000 },
  ];
  const externalExpenses = records.filter((record) => !isBudgetTransferRecord(record));
  const totalExpense = externalExpenses.reduce((sum, record) => sum + record.amount, 0);
  const savingsExpense = externalExpenses.filter((record) => record.category === 'Tiết kiệm').reduce((sum, record) => sum + record.amount, 0);
  const livingExpense = externalExpenses.filter((record) => record.category !== 'Tiết kiệm').reduce((sum, record) => sum + record.amount, 0);
  assert.equal(livingExpense + savingsExpense, totalExpense);
  const segments = getCashflowSegments(livingExpense, savingsExpense, 0);
  assert.equal(segments[0].amount + segments[1].amount, totalExpense);
});

test('contiguous aggregate is stable for full, deficit_only, and none rollover modes', () => {
  const records: TransactionRecord[] = [
    { id: 'income-1', sheetType: 'Income', purchaseDate: '01/01/2026', isoDate: '2026-01-01', monthKey: '2026-01', category: 'Lương Heo', purchaseItem: 'Lương', amount: 10000000, beCorp: 0, credit: 0, source: 'google_sheet' },
    { id: 'expense-1', sheetType: 'Expenses', purchaseDate: '02/01/2026', isoDate: '2026-01-02', monthKey: '2026-01', category: 'Ăn uống', purchaseItem: 'Ăn', amount: 500000, beCorp: 0, credit: 0, source: 'google_sheet' },
    { id: 'income-2', sheetType: 'Income', purchaseDate: '01/02/2026', isoDate: '2026-02-01', monthKey: '2026-02', category: 'Lương Heo', purchaseItem: 'Lương', amount: 10000000, beCorp: 0, credit: 0, source: 'google_sheet' },
  ];
  for (const mode of ['full', 'deficit_only', 'none'] as RolloverMode[]) {
    const rollover = computeMultiMonthRollover(records, [], {}, mode);
    const aggregate = aggregateContiguousMonthRange(rollover, ['2026-01', '2026-02'], 'Ăn uống');
    const terminal = rollover.chain['Ăn uống']['2026-02'];
    assert.equal(aggregate.isContiguous, true);
    assert.equal(aggregate.remaining, terminal.remaining);
  }
});
