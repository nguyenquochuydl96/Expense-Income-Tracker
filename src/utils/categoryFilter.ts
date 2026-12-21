import { searchable } from './filterSelection';
export {
  filterDraft as categoryDraft, selectionState as categorySelection, toggleOptions as toggleCategories,
} from './filterSelection';

export function categoryResults(categories: readonly string[], query: string) {
  const term = searchable(query);
  return categories.filter(name => !term || searchable(name).includes(term))
    .sort((a, b) => a.localeCompare(b, 'vi', { sensitivity: 'base' }));
}

export function appliedCategories(categories: readonly string[], draft: ReadonlySet<string>) {
  const selected = categories.filter(name => draft.has(name));
  if (!selected.length) return null;
  return selected.length === categories.length ? [] : categoryResults(selected, '');
}

export function countCategories(records: readonly { category: string }[]) {
  const counts: Record<string, number> = Object.create(null);
  for (const { category } of records) {
    if (category) counts[category] = (counts[category] ?? 0) + 1;
  }
  return counts;
}