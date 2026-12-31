import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import type { TransactionRecord } from '../../src/types/finance';
import {
  calculateReconcileCycleLedgerTotals,
  createReconcileDiscrepancyDraft,
} from '../../src/utils/reconcileUtils';
import { formatMaskedCurrency } from '../../src/utils/privacyService';
import { calculateCumulativeBudgetRemain, computeMultiMonthRollover } from '../../src/utils/budgetUtils';

const expense = (overrides: Partial<TransactionRecord>): TransactionRecord => ({
  id: 'exp-1',
  sheetType: 'Expenses',
  purchaseDate: '10/10/2026',
  isoDate: '2026-10-10',
  monthKey: '2026-10',
  category: 'Ăn uống',
  purchaseItem: 'Cơm trưa',
  amount: 100000,
  beCorp: 0,
  credit: 0,
  source: 'google_sheet',
  ...overrides,
});

const income = (overrides: Partial<TransactionRecord>): TransactionRecord => ({
  id: 'inc-1',
  sheetType: 'Income',
  purchaseDate: '10/10/2026',
  isoDate: '2026-10-10',
  monthKey: '2026-10',
  category: 'Lương Heo',
  purchaseItem: 'Lương',
  amount: 1000000,
  beCorp: 0,
  credit: 0,
  source: 'google_sheet',
  ...overrides,
});

test('Check tiền: reconciliation income stays strictly inside the selected cycle', () => {
  const result = calculateReconcileCycleLedgerTotals(
    [
      income({ id: 'in-cycle', isoDate: '2026-10-10', amount: 1000000 }),
      income({ id: 'after-cycle', isoDate: '2026-10-25', amount: 51000000 }),
      expense({ id: 'expense', isoDate: '2026-10-12', amount: 200000, credit: 50000 }),
      expense({
        id: 'transfer',
        isoDate: '2026-10-13',
        amount: 900000,
        purchaseItem: '[Transfer] Chuyển quỹ',
      }),
    ],
    '2026-09-20',
    '2026-10-19'
  );

  assert.equal(result.cycleIncome, 1000000);
  assert.equal(result.incomeCount, 1);
  assert.equal(result.cycleExpense, 200000);
  assert.equal(result.expenseCount, 1);
  assert.equal(result.cycleCredit, 50000);
});

test('Check tiền: budget Total Remain excludes transfers and pre-era history', () => {
  const result = calculateCumulativeBudgetRemain(
    computeMultiMonthRollover([
      income({ id: 'old-income', monthKey: '2026-03', amount: 9000000 }),
      income({ id: 'nov-income', monthKey: '2026-11', amount: 1000000 }),
      expense({ id: 'nov-expense', monthKey: '2026-11', amount: 200000 }),
      income({ id: 'dec-income', monthKey: '2026-12', amount: 51000000 }),
    ]),
    '2026-11'
  );
  assert.equal(result.totalRemaining, 800000);
  assert.equal(result.currentMonthNetChange, 800000);
});

test('Check tiền: discrepancy draft defaults to the selected cycle end date', () => {
  const shortage = createReconcileDiscrepancyDraft(-123456, '2026-10-19');
  assert.deepEqual(shortage, {
    isoDate: '2026-10-19',
    purchaseDate: '10/19/2026',
    category: 'Khác',
    purchaseItem: 'Thất lạc chưa nhớ / Lệch tiền (Check tiền)',
    amount: 123456,
  });

  const surplus = createReconcileDiscrepancyDraft(123456, '2026-10-19');
  assert.ok(surplus);
  assert.equal(surplus.isoDate, '2026-10-19');
  assert.equal(surplus.amount, -123456);
  assert.equal(surplus.purchaseItem, 'Bù lệch tiền dư (Check tiền)');
});

test('Privacy Mode: masked formatter preserves sign but never reveals VND amounts', () => {
  assert.equal(formatMaskedCurrency(500000), '•••••• ₫');
  assert.equal(formatMaskedCurrency(500000, true), '+•••••• ₫');
  assert.equal(formatMaskedCurrency(-500000), '-•••••• ₫');
});

test('Privacy Mode: removed runway is not rendered and Monthly Report keeps shared masking', () => {
  const root = process.cwd();
  const budgetTable = fs.readFileSync(
    path.join(root, 'src/components/CategoryBudgetTable.tsx'),
    'utf8'
  );
  const report = fs.readFileSync(
    path.join(root, 'src/components/MonthlyReportCardModal.tsx'),
    'utf8'
  );

  assert.equal(fs.existsSync(path.join(root, 'src/components/DailyLivingRunwayWidget.tsx')), false);
  assert.doesNotMatch(budgetTable, /DailyLivingRunwayWidget/);
  assert.match(report, /formatMaskedCurrency/);
  assert.match(report, /const renderMoney/);
  assert.match(report, /handleCopySummary/);
  assert.match(report, /handleDownloadImage/);
});

test('PWA: cache namespace advances to v38 after consolidating salary categories to Lương Heo and Lương Mèo', () => {
  const serviceWorker = fs.readFileSync(
    path.join(process.cwd(), 'public/sw.js'),
    'utf8'
  );
  assert.match(serviceWorker, /CACHE_NAME = 'heomeo-pwa-v38'/);
});
