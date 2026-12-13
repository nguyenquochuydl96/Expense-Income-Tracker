export type SyncedAmountSource = 'none' | 'becorp' | 'credit';

/**
 * Decide whether a payment-source field may continue owning the Amount field.
 * Once the user edits Amount directly, ownership is reset to `none`.
 */
export function shouldAutoSyncAmount(
  amountText: string,
  currentSource: SyncedAmountSource,
  incomingSource: Exclude<SyncedAmountSource, 'none'>
): boolean {
  const trimmed = amountText.trim();
  return currentSource === incomingSource || trimmed === '' || trimmed === '0';
}

export function nextSyncedAmountSource(
  incomingText: string,
  incomingSource: Exclude<SyncedAmountSource, 'none'>
): SyncedAmountSource {
  return incomingText.trim() ? incomingSource : 'none';
}

/** Pure transition used by BE Corp/Credit inputs and unit tests. */
export function syncAmountFromPaymentSource(
  amountText: string,
  currentSource: SyncedAmountSource,
  incomingText: string,
  incomingSource: Exclude<SyncedAmountSource, 'none'>
): { amountText: string; source: SyncedAmountSource } {
  if (!shouldAutoSyncAmount(amountText, currentSource, incomingSource)) {
    return { amountText, source: currentSource };
  }
  return {
    amountText: incomingText,
    source: nextSyncedAmountSource(incomingText, incomingSource),
  };
}
