import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { parseAttachedExpenseCsv, parseDateString } from '../../src/utils/csvParser';
import {
  aggregateContiguousMonthRange,
  computeMultiMonthRollover,
} from '../../src/utils/budgetUtils';
import { filterExternalExpenseRecordsByDateRange } from '../../src/utils/cycleUtils';
import type { TransactionRecord } from '../../src/types/finance';

const expense = (overrides: Partial<TransactionRecord>): TransactionRecord => ({
  id: 'expense',
  sheetType: 'Expenses',
  purchaseDate: '8/1/2026',
  isoDate: '2026-08-01',
  monthKey: '2026-08',
  category: 'Ăn uống',
  purchaseItem: 'Bữa ăn',
  amount: 0,
  beCorp: 0,
  credit: 0,
  source: 'google_sheet',
  ...overrides,
});

const income = (overrides: Partial<TransactionRecord>): TransactionRecord => ({
  id: 'income',
  sheetType: 'Income',
  purchaseDate: '8/1/2026',
  isoDate: '2026-08-01',
  monthKey: '2026-08',
  category: 'Lương Heo',
  purchaseItem: 'Lương',
  amount: 51000000,
  beCorp: 0,
  credit: 0,
  source: 'google_sheet',
  ...overrides,
});

test('multi-month rollover: adds the first selected opening carryover exactly once', () => {
  const rollover = computeMultiMonthRollover([
    income({ id: 'income-aug' }),
    income({ id: 'income-sep', purchaseDate: '9/1/2026', isoDate: '2026-09-01', monthKey: '2026-09' }),
    income({ id: 'income-oct', purchaseDate: '10/1/2026', isoDate: '2026-10-01', monthKey: '2026-10' }),
    expense({ id: 'spend-aug', amount: 6000000 }),
    expense({ id: 'spend-sep', purchaseDate: '9/1/2026', isoDate: '2026-09-01', monthKey: '2026-09', amount: 6000000 }),
    expense({ id: 'spend-oct', purchaseDate: '10/1/2026', isoDate: '2026-10-01', monthKey: '2026-10', amount: 6000000 }),
  ], [], {}, 'full');

  const summary = aggregateContiguousMonthRange(rollover, ['2026-09', '2026-10'], 'Ăn uống');
  assert.equal(summary.isContiguous, true);
  assert.equal(summary.carryover, rollover.chain['Ăn uống']['2026-09'].carryover);
  assert.equal(summary.remaining, rollover.chain['Ăn uống']['2026-10'].remaining);
  assert.equal(summary.effectiveBudget, summary.baseBudget + summary.carryover + summary.netTransfer);
});

test('multi-month rollover: all three modes preserve their terminal chain balance and reject disjoint selection', () => {
  const records = [
    income({ id: 'income-aug' }),
    income({ id: 'income-sep', purchaseDate: '9/1/2026', isoDate: '2026-09-01', monthKey: '2026-09' }),
    income({ id: 'income-oct', purchaseDate: '10/1/2026', isoDate: '2026-10-01', monthKey: '2026-10' }),
    expense({ id: 'spend-aug', amount: 6000000 }),
  ];
  for (const mode of ['full', 'deficit_only', 'none'] as const) {
    const rollover = computeMultiMonthRollover(records, [], {}, mode);
    const contiguous = aggregateContiguousMonthRange(rollover, ['2026-10', '2026-09', '2026-09'], 'Ăn uống');
    assert.equal(contiguous.isContiguous, true, mode);
    assert.equal(contiguous.carryover, rollover.chain['Ăn uống']['2026-09'].carryover, mode);
    assert.equal(contiguous.remaining, rollover.chain['Ăn uống']['2026-10'].remaining, mode);

    const disjoint = aggregateContiguousMonthRange(rollover, ['2026-08', '2026-10'], 'Ăn uống');
    assert.equal(disjoint.isContiguous, false, mode);
    assert.deepEqual(disjoint.orderedMonths, ['2026-08', '2026-10'], mode);
  }
});

test('csvParser: marks impossible explicit dates and preserves valid leap day', () => {
  for (const invalid of ['2026-02-31', '2026-04-31', '2026-02-29', '31.02.2026']) {
    const parsed = parseDateString(invalid);
    assert.equal(parsed.invalidExplicitDate, true, invalid);
    assert.notEqual(parsed.isoDate, invalid === '31.02.2026' ? '2026-02-31' : invalid);
  }
  const leap = parseDateString('2024-02-29');
  assert.equal(leap.invalidExplicitDate, undefined);
  assert.equal(leap.isoDate, '2024-02-29');

  const csv = [
    'Purchase Date,Category,Purchase Item,Amount,BE Corp,Credit,Note',
    '2/29/2024,Ăn uống,Hợp lệ,100,0,0,',
    '2/31/2026,Ăn uống,Không hợp lệ,200,0,0,',
  ].join('\n');
  assert.deepEqual(parseAttachedExpenseCsv(csv).map((record) => record.purchaseItem), ['Hợp lệ']);
});

test('cycle liabilities: legacy transfer records never enter BE Corp or Credit totals', () => {
  const records = [
    expense({ id: 'be', isoDate: '2026-10-10', beCorp: 100000, amount: 100000 }),
    expense({ id: 'credit', isoDate: '2026-10-11', credit: 200000, amount: 200000 }),
    expense({
      id: 'legacy-transfer',
      isoDate: '2026-10-12',
      purchaseItem: 'Chuyển qua Du lịch',
      beCorp: 999999,
      credit: 888888,
      amount: 999999,
    }),
  ];
  const external = filterExternalExpenseRecordsByDateRange(records, '2026-10-01', '2026-10-31');
  assert.deepEqual(external.map((record) => record.id), ['be', 'credit']);
  assert.equal(external.reduce((sum, record) => sum + record.beCorp, 0), 100000);
  assert.equal(external.reduce((sum, record) => sum + record.credit, 0), 200000);
});

test('PWA: Sync tab wires a touch-sized install-guide action to the modal state', () => {
  const appSource = fs.readFileSync(path.join(process.cwd(), 'src/App.tsx'), 'utf8');
  const syncSource = fs.readFileSync(path.join(process.cwd(), 'src/components/SheetSyncPanel.tsx'), 'utf8');
  assert.match(appSource, /onOpenInstallGuide=\{\(\) => setIsInstallModalOpen\(true\)\}/);
  assert.match(syncSource, /onOpenInstallGuide/);
  assert.match(syncSource, /Cài App/);
  assert.match(syncSource, /min-h-\[44px\]/);
});
