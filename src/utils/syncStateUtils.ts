import { BudgetTransferRecord, TransactionRecord } from '../types/finance';

export interface RowSignature {
  purchaseDate: string;
  amount: number;
  purchaseItem: string;
  category?: string;
  beCorp?: number;
  credit?: number;
  note?: string;
  sheetType?: TransactionRecord['sheetType'];
}

export type PendingOperationKind = 'create' | 'transfer' | 'edit' | 'delete' | 'move' | 'wallet';
export type PendingOperationStatus = 'pending' | 'conflict' | 'failed';

/** Durable local mutation intent. Payload stays JSON-safe for localStorage. */
export interface PendingOperation {
  id: string;
  kind: PendingOperationKind;
  createdAt: number;
  status: PendingOperationStatus;
  payload: Record<string, unknown>;
  lastError?: string;
}

export interface PendingReplayResult {
  remaining: PendingOperation[];
  completedIds: string[];
}

/**
 * Keeps one latest intent per operation id without reordering the queue.
 * A conflict stays queued until the users explicitly resolve it.
 */
export function enqueuePendingOperation(
  queue: PendingOperation[],
  operation: PendingOperation
): PendingOperation[] {
  const existingIndex = queue.findIndex((item) => item.id === operation.id);
  if (existingIndex === -1) return [...queue, operation];
  const next = [...queue];
  next[existingIndex] = operation;
  return next;
}

/** Removes one explicitly discarded blocked operation without touching later work. */
export function discardPendingOperation(
  queue: PendingOperation[],
  operationId: string
): PendingOperation[] {
  return queue.filter((operation) => operation.id !== operationId);
}

/**
 * Makes transient network failures eligible for the next replay attempt without
 * weakening conflict safety. Conflicts require an explicit user decision.
 */
export function resetFailedOperationsToPending(queue: PendingOperation[]): PendingOperation[] {
  return queue.map((operation) =>
    operation.status === 'failed'
      ? { ...operation, status: 'pending', lastError: undefined }
      : operation
  );
}

/** Replays serially and only removes operations after a confirmed success. */
export async function replayPendingOperations(
  queue: PendingOperation[],
  execute: (operation: PendingOperation) => Promise<void>
): Promise<PendingReplayResult> {
  const remaining: PendingOperation[] = [];
  const completedIds: string[] = [];

  for (const operation of queue) {
    if (operation.status === 'conflict' || operation.status === 'failed') {
      // A normal user must explicitly retry or discard a blocked mutation. Preserve
      // strict order because later operations may depend on this one.
      remaining.push(...queue.slice(queue.indexOf(operation)));
      break;
    }
    try {
      await execute(operation);
      completedIds.push(operation.id);
    } catch (err: any) {
      const message = err?.message || 'Không thể đồng bộ thao tác đang chờ.';
      const isConflict = isSyncConflictError(err) || err?.code === 'STALE_WRITE';
      remaining.push({
        ...operation,
        status: isConflict ? 'conflict' : 'failed',
        lastError: message,
      });
      // Preserve order. A later mutation may depend on this failed one.
      remaining.push(...queue.slice(queue.indexOf(operation) + 1));
      break;
    }
  }

  return { remaining, completedIds };
}

/**
 * Generate a collision-resistant unique txId (UUID v4 when Web Crypto is available).
 */
export function generateTxId(prefix = 'tx'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Generate a deterministic legacy txId for remote Google Sheet rows that do not yet have a UUID txId.
 * Uses a djb2-like hash on tab + rowIndex + date + item + amount so repeated fetches produce identical IDs.
 */
export function generateLegacyTxId(
  tab: string,
  rowIndex: number,
  date: string,
  item: string,
  amount: number
): string {
  const str = `${(tab || '').trim().toLowerCase()}|${rowIndex}|${(date || '').trim()}|${(item || '').trim()}|${Number(amount) || 0}`;
  let hash = 5381;
  for (let i = 0; i < str.length; i++) {
    hash = ((hash << 5) + hash) + str.charCodeAt(i);
    hash |= 0;
  }
  const hex = Math.abs(hash).toString(16).padStart(8, '0');
  const safeTab = (tab || 'row').toLowerCase().slice(0, 3);
  return `legacy_${safeTab}_${rowIndex}_${hex}`;
}

/**
 * Build a minimal row signature used for safe legacy rowIndex verification on Google Sheets.
 */
export function buildRowSignature(
  rec?: Partial<TransactionRecord> | null
): RowSignature | undefined {
  if (!rec) return undefined;
  const signature: RowSignature = {
    purchaseDate: (rec.purchaseDate || '').trim(),
    amount: Number(rec.amount) || 0,
    purchaseItem: (rec.purchaseItem || '').trim(),
  };
  if (rec.category !== undefined) signature.category = (rec.category || '').trim();
  if (rec.beCorp !== undefined) signature.beCorp = Number(rec.beCorp) || 0;
  if (rec.credit !== undefined) signature.credit = Number(rec.credit) || 0;
  if (rec.note !== undefined && rec.sheetType !== 'Income') signature.note = (rec.note || '').trim();
  if (rec.sheetType !== undefined) signature.sheetType = rec.sheetType;
  return signature;
}

/**
 * Detect whether a sync error indicates a row conflict / missing txId on the remote sheet.
 */
export function isSyncConflictError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const anyErr = err as { conflict?: boolean; code?: string };
  return (
    anyErr.conflict === true ||
    anyErr.code === 'NOT_FOUND' ||
    anyErr.code === 'SIGNATURE_MISMATCH' ||
    anyErr.code === 'STALE_WRITE'
  );
}

function buildTransferFingerprint(t: BudgetTransferRecord): string {
  return `${(t.date || '').trim()}|${(t.fromCategory || '').trim()}|${(t.toCategory || '').trim()}|${Number(t.amount) || 0}|${(t.description || '').trim()}`;
}

/**
 * Merge remote Google Sheet budget transfers with local state without losing unsynced local transfers.
 */
export function mergeBudgetTransfersOnSync(
  prevTransfers: BudgetTransferRecord[],
  liveTransfers: BudgetTransferRecord[],
  pushedIds: ReadonlySet<string> = new Set()
): BudgetTransferRecord[] {
  const safePrev = Array.isArray(prevTransfers) ? prevTransfers : [];
  const safeLive = Array.isArray(liveTransfers) ? liveTransfers : [];

  const liveIdSet = new Set<string>();
  const liveFingerprints = new Set<string>();
  for (const t of safeLive) {
    if (t.id) liveIdSet.add(t.id);
    if (t.txId) liveIdSet.add(t.txId);
    liveFingerprints.add(buildTransferFingerprint(t));
  }

  const unsyncedLocal = safePrev.filter((t) => {
    if (t.source !== 'local_new' || t.syncedToSheet) return false;
    if (pushedIds.has(t.id) || (t.txId && pushedIds.has(t.txId))) return false;
    if (liveIdSet.has(t.id) || (t.txId && liveIdSet.has(t.txId))) return false;
    if (liveFingerprints.has(buildTransferFingerprint(t))) return false;
    return true;
  });

  if (safeLive.length > 0) {
    return [...unsyncedLocal, ...safeLive];
  }

  // If the remote sheet returned no transfers (e.g. tab not yet created), preserve local/seed state
  // while marking any successfully pushed items as synced.
  if (pushedIds.size > 0) {
    return safePrev.map((t) =>
      pushedIds.has(t.id) || (t.txId && pushedIds.has(t.txId))
        ? { ...t, syncedToSheet: true }
        : t
    );
  }

  return safePrev;
}

/**
 * Targeted functional rollback for a failed edit on a nullable record list (sheetRecords).
 * Restores ONLY the target record while preserving any concurrent additions, edits, or syncs.
 */
export function rollbackEditedRecord<T extends { id: string }>(
  prev: T[] | null,
  originalRecord: T | undefined,
  targetId: string
): T[] | null {
  if (!prev || !originalRecord) return prev;
  return prev.map((r) => (r.id === targetId ? originalRecord : r));
}

/**
 * Targeted functional rollback for a failed edit on a non-null record list (localNewRecords / attachedRecords).
 */
export function rollbackEditedListRecord<T extends { id: string }>(
  prev: T[],
  originalRecord: T | undefined,
  targetId: string
): T[] {
  if (!originalRecord) return prev;
  return prev.map((r) => (r.id === targetId ? originalRecord : r));
}

/**
 * Targeted functional rollback for a failed delete on sheetRecords.
 * Reverses the optimistic rowIndex shift on the same sheetType and re-inserts ONLY the deleted record,
 * preserving all other concurrent state mutations.
 */
export function rollbackDeletedRecord(
  prev: TransactionRecord[] | null,
  deletedRecord: TransactionRecord | undefined
): TransactionRecord[] | null {
  if (!prev || !deletedRecord) return prev;
  if (prev.some((r) => r.id === deletedRecord.id)) {
    return prev;
  }

  const restoredIndices =
    deletedRecord.rowIndex !== undefined
      ? prev.map((r) => {
          if (
            r.sheetType === deletedRecord.sheetType &&
            r.rowIndex !== undefined &&
            r.rowIndex >= deletedRecord.rowIndex!
          ) {
            return { ...r, rowIndex: r.rowIndex + 1 };
          }
          return r;
        })
      : prev;

  return [...restoredIndices, deletedRecord];
}

/**
 * Targeted functional rollback for a failed delete on localNewRecords / attachedRecords.
 */
export function rollbackDeletedListRecord<T extends { id: string }>(
  prev: T[],
  deletedRecord: T | undefined
): T[] {
  if (!deletedRecord) return prev;
  if (prev.some((r) => r.id === deletedRecord.id)) return prev;
  return [...prev, deletedRecord];
}
