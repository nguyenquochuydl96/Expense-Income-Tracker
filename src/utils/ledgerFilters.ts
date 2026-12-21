export type QuickLedgerFilter = 'all' | 'expenses' | 'income' | 'becorp' | 'credit' | 'savings';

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
