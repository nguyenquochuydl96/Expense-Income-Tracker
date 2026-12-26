import { EXPENSE_CATEGORIES, INCOME_CATEGORIES, type TransactionRecord } from '../types/finance';
import { appliedCategories, categoryResults } from './categoryFilter';

export type QuickLedgerFilter = 'all' | 'expenses' | 'income' | 'becorp' | 'credit';

// Build the catalogue from the complete ledger, not just the displayed months.
export function ledgerCategoryOptions(
  records: readonly Pick<TransactionRecord, 'sheetType' | 'category'>[],
): Record<QuickLedgerFilter, string[]> {
  const expenseNames = new Set<string>(EXPENSE_CATEGORIES);
  const incomeNames = new Set<string>(INCOME_CATEGORIES);
  for (const { sheetType, category } of records) {
    if (!category) continue;
    const names = sheetType === 'Income' ? incomeNames : expenseNames;
    names.add(category);
  }
  const expenses = categoryResults([...expenseNames], '');
  const income = categoryResults([...incomeNames], '');
  return {
    all: categoryResults([...new Set([...expenses, ...income])], ''),
    expenses, income, becorp: expenses, credit: expenses,
  };
}

// Counts and table rows start with exactly the same period + transaction type.
export function recordsForLedgerType<T extends Pick<TransactionRecord, 'sheetType' | 'beCorp' | 'credit'>>(
  records: readonly T[], type: QuickLedgerFilter,
) {
  if (type === 'all') return records;
  return records.filter(record => {
    if (type === 'income') return record.sheetType === 'Income';
    if (record.sheetType !== 'Expenses') return false;
    if (type === 'becorp') return Boolean(record.beCorp);
    if (type === 'credit') return Boolean(record.credit);
    return true;
  });
}

export function scopedCategories(selected: readonly string[], available: readonly string[]) {
  if (!selected.length || selected.includes('ALL')) return [];
  // No compatible names on a tab switch means all, not a blocked empty draft.
  return appliedCategories(available, new Set(selected)) ?? [];
}

export interface LedgerControls {
  quickFilter: QuickLedgerFilter;
  searchQuery: string;
  filterBigExpense: boolean;
  filterWeekendOnly: boolean;
  sortOrder: 'newest' | 'oldest' | 'amount_desc';
}

export const defaultLedgerControls: LedgerControls = {
  quickFilter: 'all',
  searchQuery: '',
  filterBigExpense: false,
  filterWeekendOnly: false,
  sortOrder: 'newest',
};

export function hasActiveTableFilters(
  controls: LedgerControls,
  selected: readonly string[],
  categories: readonly string[],
) {
  const partial = selected.length > 0 && !selected.includes('ALL') &&
    !categories.every(name => selected.includes(name));
  return partial || controls.quickFilter !== defaultLedgerControls.quickFilter ||
    controls.searchQuery.trim() !== '' || controls.filterBigExpense || controls.filterWeekendOnly ||
    controls.sortOrder !== defaultLedgerControls.sortOrder;
}

// Categories belong to App. Only table-local controls and categories reset, never the month.
export function clearTableFilters(
  selectCategories: (categories: string[]) => void,
  setControls: (controls: LedgerControls) => void,
) {
  selectCategories([]);
  setControls(defaultLedgerControls);
}

/**
 * Matches a ledger record against a search query.
 * When Privacy Mode (`isPrivate`) is ON, numeric money fields (`amount`, `beCorp`, `credit`)
 * are strictly excluded from search matching so hidden amounts cannot be probed via search.
 */
export function matchesLedgerSearch(
  rec: Pick<TransactionRecord, 'purchaseDate' | 'category' | 'purchaseItem' | 'note' | 'amount'>,
  query: string,
  isPrivate: boolean
): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const hay = isPrivate
    ? `${rec.purchaseDate} ${rec.category} ${rec.purchaseItem} ${rec.note || ''}`.toLowerCase()
    : `${rec.purchaseDate} ${rec.category} ${rec.purchaseItem} ${rec.note || ''} ${rec.amount}`.toLowerCase();
  return hay.includes(q);
}
