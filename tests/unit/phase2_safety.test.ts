import test from 'node:test';
import assert from 'node:assert/strict';

import {
  discardPendingOperation,
  enqueuePendingOperation,
  replayPendingOperations,
  type PendingOperation,
} from '../../src/utils/syncStateUtils';

test('offline queue: replays in order, removes only confirmed work, and retains conflicts', async () => {
  const first: PendingOperation = {
    id: 'op-create',
    kind: 'create',
    createdAt: 1,
    status: 'pending',
    payload: { txId: 'tx-create' },
  };
  const second: PendingOperation = {
    id: 'op-edit',
    kind: 'edit',
    createdAt: 2,
    status: 'pending',
    payload: { txId: 'tx-edit' },
  };
  const queue = enqueuePendingOperation([first], second);
  const calls: string[] = [];

  const replay = await replayPendingOperations(queue, async (operation) => {
    calls.push(operation.id);
    if (operation.id === 'op-edit') {
      const conflict = Object.assign(new Error('Dòng đã đổi trên thiết bị khác'), {
        conflict: true,
        code: 'STALE_WRITE',
      });
      throw conflict;
    }
  });

  assert.deepEqual(calls, ['op-create', 'op-edit']);
  assert.deepEqual(replay.completedIds, ['op-create']);
  assert.equal(replay.remaining.length, 1);
  assert.equal(replay.remaining[0].id, 'op-edit');
  assert.equal(replay.remaining[0].status, 'conflict');
  assert.equal(replay.remaining[0].lastError, 'Dòng đã đổi trên thiết bị khác');
});

test('offline queue: discard removes only the chosen blocked operation so later work can replay', async () => {
  const blocked: PendingOperation = {
    id: 'op-conflict',
    kind: 'edit',
    createdAt: 1,
    status: 'conflict',
    payload: {},
  };
  const later: PendingOperation = {
    id: 'op-later-create',
    kind: 'create',
    createdAt: 2,
    status: 'pending',
    payload: {},
  };
  const discarded = discardPendingOperation([blocked, later], blocked.id);
  const calls: string[] = [];
  const replay = await replayPendingOperations(discarded, async (operation) => {
    calls.push(operation.id);
  });

  assert.deepEqual(calls, ['op-later-create']);
  assert.deepEqual(replay.completedIds, ['op-later-create']);
  assert.equal(replay.remaining.length, 0);
});

test('offline queue: deduplicates the same operation id without changing order', () => {
  const operation: PendingOperation = {
    id: 'op-wallet',
    kind: 'wallet',
    createdAt: 1,
    status: 'pending',
    payload: {},
  };
  const queue = enqueuePendingOperation([operation], { ...operation, createdAt: 2 });
  assert.equal(queue.length, 1);
  assert.equal(queue[0].createdAt, 2);
});
