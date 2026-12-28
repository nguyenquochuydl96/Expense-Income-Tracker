import test from 'node:test';
import assert from 'node:assert/strict';

import type { BudgetTransferRecord, TransactionRecord } from '../../src/types/finance';
import {
  computeDashboardBillingCycles,
  getActiveBillingCycleRange,
  getDashboardBillingCycleRange,
  getRealtimeBillingCycleRange,
} from '../../src/utils/cycleUtils';
import { creditStatementStatus } from '../../src/components/KinloBankAccountsCard';
import {
  calculateCumulativeLedgerCashBalance,
  calculateReconcileCycleLedgerTotals,
} from '../../src/utils/reconcileUtils';
import {
  calculateCumulativeBudgetRemain,
  computeMultiMonthRollover,
} from '../../src/utils/budgetUtils';
import { SEED_BUDGET_TRANSFERS } from '../../src/utils/seedData';
import {
  applyPendingOverlaysToSheetRecords,
  enqueuePendingOperation,
  enqueueWalletPendingOperation,
  mergeBudgetTransfersOnSync,
  type PendingOperation,
} from '../../src/utils/syncStateUtils';
import { buildTransactionsCsvExport, parseDateString } from '../../src/utils/csvParser';

const mkTx = (overrides: Partial<TransactionRecord>): TransactionRecord => ({
  id: 'tx-default',
  txId: 'tx-default',
  rowIndex: 2,
  sheetType: 'Expenses',
  purchaseDate: '12/10/2026',
  isoDate: '2026-12-10',
  monthKey: '2026-12',
  category: 'Ăn uống',
  purchaseItem: 'Cơm trưa',
  amount: 100000,
  beCorp: 0,
  credit: 0,
  source: 'google_sheet',
  syncedToSheet: true,
  ...overrides,
});

test('P0.1: Active Credit (20–19) and BE Corp (26–25) cycles advance across Dec→Jan on Dec 27 and stay in current month on Dec 10', () => {
  const dec27 = new Date(2026, 11, 27); // 2026-12-27
  const dec10 = new Date(2026, 11, 10); // 2026-12-10

  // Dec 27: Credit 20–19 crosses into Jan 2027
  const creditDec27 = getActiveBillingCycleRange(20, 19, dec27);
  assert.equal(creditDec27.startDate, '2026-12-20');
  assert.equal(creditDec27.endDate, '2027-01-19');
  assert.equal(creditDec27.displayLabel, '20/12 – 19/01');

  // Dec 27: BE Corp 26–25 crosses into Jan 2027
  const beDec27 = getActiveBillingCycleRange(26, 25, dec27);
  assert.equal(beDec27.startDate, '2026-12-26');
  assert.equal(beDec27.endDate, '2027-01-25');
  assert.equal(beDec27.displayLabel, '26/12 – 25/01');

  // Dec 10: Credit stays in 20/11 – 19/12; BE Corp stays in 26/11 – 25/12
  const creditDec10 = getActiveBillingCycleRange(20, 19, dec10);
  assert.equal(creditDec10.startDate, '2026-11-20');
  assert.equal(creditDec10.endDate, '2026-12-19');
  assert.equal(creditDec10.displayLabel, '20/11 – 19/12');

  const beDec10 = getActiveBillingCycleRange(26, 25, dec10);
  assert.equal(beDec10.startDate, '2026-11-26');
  assert.equal(beDec10.endDate, '2026-12-25');
  assert.equal(beDec10.displayLabel, '26/11 – 25/12');

  // getRealtimeBillingCycleRange respects Dec 27 open cycle when realtimeMonth === '2026-12'
  assert.equal(getRealtimeBillingCycleRange('2026-12', 20, 19, dec27).endDate, '2027-01-19');
  assert.equal(getRealtimeBillingCycleRange('2026-12', 26, 25, dec27).endDate, '2027-01-25');

  // KinloBankAccountsCard creditStatementStatus computes exact days across Dec→Jan (23 days from Dec 27 to Jan 19)
  assert.equal(creditStatementStatus('20/12 – 19/01', '2027-01-19', dec27), 'Còn 23 ngày chốt');
  assert.equal(creditStatementStatus('20/12 – 19/01', undefined, dec27), 'Còn 23 ngày chốt');
  // Must not false-positive for a past year statement
  assert.equal(creditStatementStatus('20/11 – 19/12', '2025-12-19', dec10), null);
});

test('P0.2: Check tiền cumulative theoretical cash is invariant to UI rolloverMode and non-100% custom percentages', () => {
  const records: TransactionRecord[] = [
    mkTx({ id: 'old-inc', sheetType: 'Income', monthKey: '2026-03', isoDate: '2026-03-15', amount: 9000000 }),
    mkTx({ id: 'inc-11', sheetType: 'Income', monthKey: '2026-11', isoDate: '2026-11-01', category: 'Lương Yes4All', amount: 30000000 }),
    mkTx({ id: 'exp-11', sheetType: 'Expenses', monthKey: '2026-11', isoDate: '2026-11-05', amount: 10000000 }),
    mkTx({ id: 'tr-11', sheetType: 'Expenses', monthKey: '2026-11', isoDate: '2026-11-06', purchaseItem: '[Transfer] Chuyển quỹ Du lịch', amount: 2000000 }),
    mkTx({ id: 'inc-12', sheetType: 'Income', monthKey: '2026-12', isoDate: '2026-12-01', category: 'Lương Yes4All', amount: 25000000 }),
    mkTx({ id: 'exp-12', sheetType: 'Expenses', monthKey: '2026-12', isoDate: '2026-12-10', amount: 5000000 }),
  ];

  // Even when budget UI is switched to 'none' or 'deficit_only' or custom percentages sum != 100%,
  // computeMultiMonthRollover diverges from real cash, whereas calculateCumulativeLedgerCashBalance stays exact.
  const noneRollover = computeMultiMonthRollover(records, [], { 'Ăn uống': 50 }, 'none', true);
  assert.notEqual(noneRollover.rolloverMode, 'full');

  const cashBalance = calculateCumulativeLedgerCashBalance(records, '2026-12');
  // Expected: (30M - 10M) in Nov + (25M - 5M) in Dec = 40,000,000 (excludes Mar pre-era and excludes [Transfer])
  assert.equal(cashBalance.previousMonth, '2026-11');
  assert.equal(cashBalance.previousRemaining, 20000000);
  assert.equal(cashBalance.currentMonthNetChange, 20000000);
  assert.equal(cashBalance.totalRemaining, 40000000);
});

test('P0.3: mergeBudgetTransfersOnSync purges SEED_BUDGET_TRANSFERS and stale remote rows when remote sheet has 0 transfers', () => {
  const unsyncedLocal: BudgetTransferRecord = {
    id: 'local-bt-1',
    txId: 'local-bt-1',
    date: '12/27/2026',
    isoDate: '2026-12-27',
    monthKey: '2026-12',
    fromCategory: 'Ăn uống',
    toCategory: 'Du lịch',
    amount: 200000,
    description: 'Chưa đồng bộ',
    source: 'local_new',
    syncedToSheet: false,
  };
  const staleRemote: BudgetTransferRecord = {
    id: 'remote-deleted-1',
    txId: 'remote-deleted-1',
    date: '11/10/2026',
    isoDate: '2026-11-10',
    monthKey: '2026-11',
    fromCategory: 'Shopping',
    toCategory: 'Du lịch',
    amount: 300000,
    description: 'Đã xóa trên Sheet',
    source: 'google_sheet',
    syncedToSheet: true,
  };

  // Remote synced empty [] -> seed (+500k) and deleted remote row MUST vanish!
  const mergedEmpty = mergeBudgetTransfersOnSync([...SEED_BUDGET_TRANSFERS, staleRemote], []);
  assert.equal(mergedEmpty.length, 0);

  // Unsynced local transfer is still preserved while seed is purged
  const mergedWithLocal = mergeBudgetTransfersOnSync([...SEED_BUDGET_TRANSFERS, unsyncedLocal], []);
  assert.equal(mergedWithLocal.length, 1);
  assert.equal(mergedWithLocal[0].id, 'local-bt-1');
});

test('P0.4 & P0.5: Offline Mèo wallet patches deep-merge cleanly and double offline edit preserves original remote baseline', () => {
  // 1. Offline Mèo edits must not collide on wallet-heo-all or drop earlier fields
  let queue: PendingOperation[] = [];
  queue = enqueueWalletPendingOperation(
    queue,
    { heo: { cash: 0 }, meo: { cash: 500000, bank: 0 } },
    { heo: {}, meo: { cash: 500000 } }
  );
  assert.equal(queue.length, 1);
  assert.equal(queue[0].id, 'wallet-meo');
  assert.deepEqual((queue[0].payload as any).walletPatch, { meo: { cash: 500000 } });

  queue = enqueueWalletPendingOperation(
    queue,
    { heo: { cash: 0 }, meo: { cash: 500000, bank: 2000000 } },
    { heo: {}, meo: { bank: 2000000 } }
  );
  assert.equal(queue.length, 1);
  assert.deepEqual((queue[0].payload as any).walletPatch, {
    meo: { cash: 500000, bank: 2000000 },
  });

  // Subsequent Heo edit merges alongside Mèo without clobbering Mèo
  queue = enqueueWalletPendingOperation(
    queue,
    { heo: { momo: 350000 }, meo: { cash: 500000, bank: 2000000 } },
    { heo: { momo: 350000 } }
  );
  assert.equal(queue.length, 1);
  assert.deepEqual((queue[0].payload as any).walletPatch, {
    heo: { momo: 350000 },
    meo: { cash: 500000, bank: 2000000 },
  });

  // 2. Editing the same synced transaction twice offline must keep original remote baseline (R0 = 50k)
  const r0 = mkTx({ id: 'tx-sync-1', txId: 'tx-sync-1', amount: 50000, purchaseItem: 'Phở' });
  const r1 = { ...r0, amount: 60000, purchaseItem: 'Phở bò' };
  const r2 = { ...r0, amount: 75000, purchaseItem: 'Phở đặc biệt' };

  let editQueue: PendingOperation[] = [];
  editQueue = enqueuePendingOperation(editQueue, {
    id: 'edit-tx-sync-1',
    kind: 'edit',
    createdAt: 1000,
    status: 'pending',
    payload: { updated: r1, original: r0 },
  });
  // Second edit arrives with optimistic r1 as its local "original"
  editQueue = enqueuePendingOperation(editQueue, {
    id: 'edit-tx-sync-1',
    kind: 'edit',
    createdAt: 2000,
    status: 'pending',
    payload: { updated: r2, original: r1 },
  });
  assert.equal(editQueue.length, 1);
  assert.equal((editQueue[0].payload as any).original.amount, 50000);
  assert.equal((editQueue[0].payload as any).updated.amount, 75000);

  // 3. Pending edit/delete overlays keep UI consistent with armed queue on remote fetch
  const rDel = mkTx({ id: 'tx-del-2', txId: 'tx-del-2', rowIndex: 3, amount: 90000 });
  const withDelete = enqueuePendingOperation(editQueue, {
    id: 'delete-tx-del-2',
    kind: 'delete',
    createdAt: 3000,
    status: 'failed',
    payload: { target: rDel },
  });
  const overlaid = applyPendingOverlaysToSheetRecords([r0, rDel], withDelete);
  assert.equal(overlaid.length, 1);
  assert.equal(overlaid[0].id, 'tx-sync-1');
  assert.equal(overlaid[0].amount, 75000);
});

test('P1: CSV export includes UTF-8 BOM, both Income & Expenses, Note header, numeric negative refunds, and formula safety; parseDateString flags summary rows', () => {
  const csv = buildTransactionsCsvExport([
    mkTx({ id: 'e1', sheetType: 'Expenses', purchaseDate: '12/20/2026', category: 'Ăn uống', purchaseItem: 'Hoàn tiền Grab', amount: -250000, beCorp: -50000, credit: 0, note: ' =SUM(A1:A2)' }),
    mkTx({ id: 'i1', sheetType: 'Income', purchaseDate: '12/01/2026', category: 'Lương Yes4All', purchaseItem: 'Lương T12', amount: 30000000, note: '' }),
  ]);

  assert.equal(csv.startsWith('\uFEFFType,Purchase Date,Category,Purchase Item,Amount,BE Corp,Credit,Note\r\n'), true);
  assert.equal(csv.includes('Expenses,12/20/2026,Ăn uống,Hoàn tiền Grab,-250000,-50000,,\' =SUM(A1:A2)'), true);
  assert.equal(csv.includes('Income,12/01/2026,Lương Yes4All,Lương T12,30000000,,,'), true);
  assert.equal(csv.includes("'-250000"), false);

  assert.equal(parseDateString('Tổng cộng').invalidDate, true);
  assert.equal(parseDateString('').invalidDate, true);
  assert.equal(parseDateString('12/27/2026').invalidDate, undefined);
});

test('Dashboard billing cycles: sync with active open period on current month, keep fixed past month, and match Check tiền 100%', () => {
  const dec27 = new Date(2026, 11, 27); // 2026-12-27
  const dec15 = new Date(2026, 11, 15); // 2026-12-15

  // 1) Dec 27 viewing current month 2026-12 -> BE Corp 26/12/2026–25/01/2027, Credit 20/12/2026–19/01/2027
  const beCurrentDec27 = getDashboardBillingCycleRange('2026-12', 26, 25, dec27);
  assert.equal(beCurrentDec27.startDate, '2026-12-26');
  assert.equal(beCurrentDec27.endDate, '2027-01-25');
  assert.equal(beCurrentDec27.displayLabel, '26/12 – 25/01');

  const creditCurrentDec27 = getDashboardBillingCycleRange('2026-12', 20, 19, dec27);
  assert.equal(creditCurrentDec27.startDate, '2026-12-20');
  assert.equal(creditCurrentDec27.endDate, '2027-01-19');
  assert.equal(creditCurrentDec27.displayLabel, '20/12 – 19/01');
  assert.equal(
    creditStatementStatus(creditCurrentDec27.displayLabel, creditCurrentDec27.endDate, dec27),
    'Còn 23 ngày chốt'
  );

  // Dec 15 viewing current month 2026-12 -> stays in 26/11–25/12 & 20/11–19/12
  const beCurrentDec15 = getDashboardBillingCycleRange('2026-12', 26, 25, dec15);
  assert.equal(beCurrentDec15.startDate, '2026-11-26');
  assert.equal(beCurrentDec15.endDate, '2026-12-25');
  assert.equal(beCurrentDec15.displayLabel, '26/11 – 25/12');

  const creditCurrentDec15 = getDashboardBillingCycleRange('2026-12', 20, 19, dec15);
  assert.equal(creditCurrentDec15.startDate, '2026-11-20');
  assert.equal(creditCurrentDec15.endDate, '2026-12-19');
  assert.equal(creditCurrentDec15.displayLabel, '20/11 – 19/12');

  // 2) Dec 27 viewing past month 2026-11 -> stays fixed to 26/10–25/11 & 20/10–19/11
  const bePastNov = getDashboardBillingCycleRange('2026-11', 26, 25, dec27);
  assert.equal(bePastNov.startDate, '2026-10-26');
  assert.equal(bePastNov.endDate, '2026-11-25');
  assert.equal(bePastNov.displayLabel, '26/10 – 25/11');

  const creditPastNov = getDashboardBillingCycleRange('2026-11', 20, 19, dec27);
  assert.equal(creditPastNov.startDate, '2026-10-20');
  assert.equal(creditPastNov.endDate, '2026-11-19');
  assert.equal(creditPastNov.displayLabel, '20/10 – 19/11');
  assert.equal(
    creditStatementStatus(creditPastNov.displayLabel, creditPastNov.endDate, dec27),
    null
  );

  // 3) Full records scan across calendar months & year boundary, excluding transfers, matches Check tiền 100%
  const allRecords: TransactionRecord[] = [
    // Closed cycles (must NOT be counted when viewing active Dec 27 cycle)
    mkTx({ id: 'cr-nov', isoDate: '2026-11-10', monthKey: '2026-11', amount: 400000, credit: 400000 }),
    mkTx({ id: 'be-nov', isoDate: '2026-11-02', monthKey: '2026-11', amount: 180000, beCorp: 180000 }),
    mkTx({ id: 'cr-dec-early', isoDate: '2026-12-18', monthKey: '2026-12', amount: 600000, credit: 600000 }),
    mkTx({ id: 'be-dec-early', isoDate: '2026-12-25', monthKey: '2026-12', amount: 220000, beCorp: 220000 }),
    // Active open Credit (20/12/2026–19/01/2027) & BE Corp (26/12/2026–25/01/2027), spanning Dec 2026 + Jan 2027
    mkTx({ id: 'cr-dec-22', isoDate: '2026-12-22', monthKey: '2026-12', amount: 850000, credit: 850000 }),
    mkTx({ id: 'cr-jan-04', isoDate: '2027-01-04', monthKey: '2027-01', amount: 350000, credit: 350000 }),
    mkTx({ id: 'be-dec-26', isoDate: '2026-12-26', monthKey: '2026-12', amount: 150000, beCorp: 150000 }),
    mkTx({ id: 'be-jan-05', isoDate: '2027-01-05', monthKey: '2027-01', amount: 250000, beCorp: 250000 }),
    // Budget transfer inside active cycle (must be excluded from both Credit & BE Corp)
    mkTx({
      id: 'tr-dec-27',
      isoDate: '2026-12-27',
      monthKey: '2026-12',
      purchaseItem: '[Transfer] Chuyển quỹ Du lịch',
      amount: 500000,
      credit: 500000,
      beCorp: 500000,
    }),
  ];

  const dashboardCurrent = computeDashboardBillingCycles(allRecords, {
    selectedMonths: ['2026-12'],
    isAllMonthsSelected: false,
    fallbackMonth: '2026-12',
    beCorpStartDay: 26,
    beCorpEndDay: 25,
    creditStartDay: 20,
    creditEndDay: 19,
    referenceDate: dec27,
  });

  // Check tiền active realtime Credit cycle on Dec 27 (both with realtimeMonth 2026-12 and 2027-01)
  const checkTienCreditRange = getRealtimeBillingCycleRange('2026-12', 20, 19, dec27);
  const checkTienTotals = calculateReconcileCycleLedgerTotals(
    allRecords,
    checkTienCreditRange.startDate,
    checkTienCreditRange.endDate
  );

  assert.equal(dashboardCurrent.beRange.startDate, '2026-12-26');
  assert.equal(dashboardCurrent.beRange.endDate, '2027-01-25');
  assert.equal(dashboardCurrent.beRange.displayLabel, '26/12 – 25/01');
  assert.equal(dashboardCurrent.beCorpCycleTotal, 400000);
  assert.equal(dashboardCurrent.beCorpCount, 2);

  assert.equal(dashboardCurrent.creditRange.startDate, checkTienCreditRange.startDate);
  assert.equal(dashboardCurrent.creditRange.endDate, checkTienCreditRange.endDate);
  assert.equal(dashboardCurrent.creditRange.displayLabel, '20/12 – 19/01');
  assert.equal(dashboardCurrent.creditCycleTotal, 1200000);
  assert.equal(dashboardCurrent.creditCount, 2);
  assert.equal(dashboardCurrent.creditCycleTotal, checkTienTotals.cycleCredit);
  assert.equal(dashboardCurrent.creditCount, checkTienTotals.creditCount);

  // Past month selection (2026-11) on Dec 27 stays locked to 2026-10-26..2026-11-25 & 2026-10-20..2026-11-19
  const dashboardPast = computeDashboardBillingCycles(allRecords, {
    selectedMonths: ['2026-11'],
    isAllMonthsSelected: false,
    fallbackMonth: '2026-12',
    beCorpStartDay: 26,
    beCorpEndDay: 25,
    creditStartDay: 20,
    creditEndDay: 19,
    referenceDate: dec27,
  });
  assert.equal(dashboardPast.beRange.displayLabel, '26/10 – 25/11');
  assert.equal(dashboardPast.beCorpCycleTotal, 180000);
  assert.equal(dashboardPast.beCorpCount, 1);
  assert.equal(dashboardPast.creditRange.displayLabel, '20/10 – 19/11');
  assert.equal(dashboardPast.creditCycleTotal, 400000);
  assert.equal(dashboardPast.creditCount, 1);
});

test('Check tiền theoretical cash includes external "Thu nhập riêng" budgetTransfers <= throughMonth, ignores internal/future transfers, matches full rollover 100%, and stays invariant across rollover modes', () => {
  const records: TransactionRecord[] = [
    mkTx({ id: 'inc-10', sheetType: 'Income', monthKey: '2026-10', isoDate: '2026-10-01', category: 'Lương Yes4All', amount: 30000000 }),
    mkTx({ id: 'exp-10', sheetType: 'Expenses', monthKey: '2026-10', isoDate: '2026-10-12', category: 'Ăn uống', amount: 18000000 }),
    mkTx({ id: 'inc-11', sheetType: 'Income', monthKey: '2026-11', isoDate: '2026-11-01', category: 'Lương Yes4All', amount: 25000000 }),
    mkTx({ id: 'exp-11', sheetType: 'Expenses', monthKey: '2026-11', isoDate: '2026-11-15', category: 'Thuê nhà', amount: 28000000 }),
    mkTx({ id: 'inc-12', sheetType: 'Income', monthKey: '2026-12', isoDate: '2026-12-01', category: 'Lương Yes4All', amount: 20000000 }),
    mkTx({ id: 'exp-12', sheetType: 'Expenses', monthKey: '2026-12', isoDate: '2026-12-22', category: 'Ăn uống', amount: 15000000, credit: 1525000 }),
    // Legacy expense-tab transfer pair (net 0, must be excluded from external expenses)
    mkTx({ id: 'leg-tr-1', sheetType: 'Expenses', monthKey: '2026-10', isoDate: '2026-10-08', category: 'Giải trí Heo', purchaseItem: 'Cho Mèo', amount: 100000 }),
    mkTx({ id: 'leg-tr-2', sheetType: 'Expenses', monthKey: '2026-10', isoDate: '2026-10-08', category: 'Giải trí Mèo', purchaseItem: 'Heo cho', amount: -100000 }),
  ];

  const transfers: BudgetTransferRecord[] = [
    // Pre-era transfer (< 2026-04) -> excluded
    {
      id: 'bt-pre-era',
      date: '3/15/2026',
      isoDate: '2026-03-15',
      monthKey: '2026-03',
      fromCategory: 'Thu nhập riêng',
      toCategory: 'Du lịch',
      amount: 999000,
      description: 'Trước mốc budget era',
      source: 'google_sheet',
    },
    // External cash injection in Oct -> MUST be included (+4,000,000)
    {
      id: 'bt-ext-oct',
      date: '10/21/2026',
      isoDate: '2026-10-21',
      monthKey: '2026-10',
      fromCategory: 'Thu nhập riêng',
      toCategory: 'Giải trí Heo',
      amount: 4000000,
      description: 'Bán boardgame',
      source: 'google_sheet',
    },
    // External cash injection in Dec -> MUST be included (+500,000)
    {
      id: 'bt-ext-dec',
      date: '12/10/2026',
      isoDate: '2026-12-10',
      monthKey: '2026-12',
      fromCategory: 'Thu nhập riêng',
      toCategory: 'Ăn uống',
      amount: 500000,
      description: 'Công đoàn thưởng',
      source: 'google_sheet',
    },
    // Internal envelope transfer between 2 expense categories -> net 0 (MUST NOT inflate cash)
    {
      id: 'bt-internal-dec',
      date: '12/15/2026',
      isoDate: '2026-12-15',
      monthKey: '2026-12',
      fromCategory: 'Ăn uống',
      toCategory: 'Du lịch',
      amount: 1200000,
      description: 'Chuyển nội bộ',
      source: 'google_sheet',
    },
    // Future transfer (> throughMonth 2026-12) -> excluded
    {
      id: 'bt-future-jan',
      date: '1/05/2027',
      isoDate: '2027-01-05',
      monthKey: '2027-01',
      fromCategory: 'Thu nhập riêng',
      toCategory: 'Du lịch',
      amount: 3000000,
      description: 'Tháng sau',
      source: 'google_sheet',
    },
  ];

  const ledgerCash = calculateCumulativeLedgerCashBalance(records, '2026-12', transfers);
  // Hand-calc:
  // Oct: (30M - 18M) + 4M = +16M
  // Nov: (25M - 28M) = -3M  => previousRemaining through Nov = 13,000,000
  // Dec: (20M - 15M) + 0.5M = +5.5M => totalRemaining through Dec = 18,500,000
  assert.equal(ledgerCash.previousMonth, '2026-11');
  assert.equal(ledgerCash.previousRemaining, 13000000);
  assert.equal(ledgerCash.currentMonthNetChange, 5500000);
  assert.equal(ledgerCash.totalRemaining, 18500000);

  // Matches computeMultiMonthRollover('full') 100%
  const fullRollover = computeMultiMonthRollover(records, transfers, {}, 'full', false);
  const fullBudgetRemain = calculateCumulativeBudgetRemain(fullRollover, '2026-12');
  assert.equal(ledgerCash.totalRemaining, fullBudgetRemain.totalRemaining);
  assert.equal(ledgerCash.previousRemaining, fullBudgetRemain.previousRemaining);

  // Stays completely invariant even when UI switches rolloverMode to deficit_only / none or custom %
  const deficitRollover = computeMultiMonthRollover(records, transfers, { 'Ăn uống': 50 }, 'deficit_only', true);
  const noneRollover = computeMultiMonthRollover(records, transfers, { 'Ăn uống': 50 }, 'none', true);
  assert.notEqual(calculateCumulativeBudgetRemain(deficitRollover, '2026-12').totalRemaining, ledgerCash.totalRemaining);
  assert.notEqual(calculateCumulativeBudgetRemain(noneRollover, '2026-12').totalRemaining, ledgerCash.totalRemaining);

  // Re-calling Check tiền cash balance produces exact same theoretical cash (+ Credit 1,525,000 = 20,025,000)
  const creditTotals = calculateReconcileCycleLedgerTotals(records, '2026-12-20', '2027-01-19');
  assert.equal(creditTotals.cycleCredit, 1525000);
  assert.equal(ledgerCash.totalRemaining + creditTotals.cycleCredit, 20025000);
});
