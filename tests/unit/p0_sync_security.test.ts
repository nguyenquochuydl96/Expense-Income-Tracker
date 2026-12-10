import test from 'node:test';
import assert from 'node:assert/strict';

import {
  replayPendingOperations,
  resetFailedOperationsToPending,
  rollbackDeletedRecord,
  type PendingOperation,
} from '../../src/utils/syncStateUtils';
import { isAppsScriptUrl } from '../../src/services/appsScriptService';
import type { TransactionRecord } from '../../src/types/finance';

test('offline retry resets transient failures but preserves a blocking conflict', async () => {
  const queue: PendingOperation[] = [
    { id: 'failed-create', kind: 'create', createdAt: 1, status: 'failed', payload: {} },
    { id: 'conflict-edit', kind: 'edit', createdAt: 2, status: 'conflict', payload: {} },
  ];
  const reset = resetFailedOperationsToPending(queue);
  assert.equal(reset[0].status, 'pending');
  assert.equal(reset[1].status, 'conflict');

  const replay = await replayPendingOperations(reset, async () => undefined);
  assert.deepEqual(replay.completedIds, ['failed-create']);
  assert.equal(replay.remaining[0].id, 'conflict-edit');
  assert.equal(replay.remaining[0].status, 'conflict');
});

test('Apps Script URL validation accepts only the canonical HTTPS exec endpoint', () => {
  assert.equal(isAppsScriptUrl('https://script.google.com/macros/s/deployment-id/exec'), true);
  assert.equal(isAppsScriptUrl('https://evil.example/script.google.com/macros/s/x/exec'), false);
  assert.equal(isAppsScriptUrl('https://script.google.com.evil.example/macros/s/x/exec'), false);
  assert.equal(isAppsScriptUrl('http://script.google.com/macros/s/x/exec'), false);
  assert.equal(isAppsScriptUrl('https://script.google.com/macros/s/x/dev'), false);
});

test('failed remote delete restores the removed row and same-tab rowIndex values exactly once', () => {
  const deleted: TransactionRecord = { id: 'expense-2', sheetType: 'Expenses', rowIndex: 2, purchaseDate: '10/01/2026', category: 'Ăn uống', purchaseItem: 'Cơm', amount: 50000, beCorp: 0, credit: 0, isoDate: '2026-10-01', monthKey: '2026-10', source: 'google_sheet' };
  // State after optimistic removal: Expense #3 shifted to #2; Income must stay unchanged.
  const optimistic: TransactionRecord[] = [
    { ...deleted, id: 'expense-3', rowIndex: 2, purchaseItem: 'Phở' },
    { ...deleted, id: 'income-2', sheetType: 'Income', rowIndex: 2, purchaseItem: 'Lương' },
  ];
  const restored = rollbackDeletedRecord(optimistic, deleted)!;
  assert.deepEqual(restored.find((record) => record.id === 'expense-2')?.rowIndex, 2);
  assert.deepEqual(restored.find((record) => record.id === 'expense-3')?.rowIndex, 3);
  assert.deepEqual(restored.find((record) => record.id === 'income-2')?.rowIndex, 2);
});
