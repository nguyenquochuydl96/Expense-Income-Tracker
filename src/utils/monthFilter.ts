import { searchable } from './filterSelection';

export function monthLabel(key: string) {
  const [year, month] = key.split('-');
  return `Tháng ${Number(month)}, ${year}`;
}

export function monthTriggerLabel(selected: readonly string[], available: readonly string[]) {
  if (!selected.length || selected.includes('ALL') ||
      (available.length > 0 && available.every(key => selected.includes(key)))) {
    return 'Tất cả tháng';
  }
  return selected.length === 1 ? monthLabel(selected[0]) : `${selected.length} tháng`;
}

export function monthResults(months: readonly string[], query: string) {
  const term = searchable(query).replace(/,?\s+/g, ' ');
  const numeric = /^(?:thang |t)?(\d{1,2})(?:[ /-](\d{0,4}))?$/.exec(term);
  const parsedMonth = numeric ? Number(numeric[1]) : NaN;
  const isValidMonthQuery = Boolean(numeric && parsedMonth >= 1 && parsedMonth <= 12);
  return months.filter(key => {
    const [year, month] = key.split('-');
    if (isValidMonthQuery && numeric) {
      return Number(month) === parsedMonth && year.startsWith(numeric[2] ?? '');
    }
    return key.startsWith(term) || searchable(monthLabel(key)).replace(',', '').includes(term);
  }).sort((a, b) => b.localeCompare(a));
}

// Unlike category filters, App expects the explicit month keys even for select-all.
export function appliedMonths(months: readonly string[], draft: ReadonlySet<string>) {
  const selected = monthResults(months, '').filter(key => draft.has(key));
  return selected.length ? selected : null;
}
