function searchable(text: string) {
  return text.trim().toLocaleLowerCase('vi').normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd');
}

export function categoryResults(categories: readonly string[], query: string) {
  const term = searchable(query);
  return categories.filter(name => !term || searchable(name).includes(term))
    .sort((a, b) => a.localeCompare(b, 'vi', { sensitivity: 'base' }));
}

// The app uses [] for "all". Inside the picker an empty Set really means none.
export function categoryDraft(categories: readonly string[], applied: readonly string[]) {
  const all = !applied.length || applied.includes('ALL');
  return new Set(categories.filter(name => all || applied.includes(name)));
}

export function categorySelection(draft: ReadonlySet<string>, visible: readonly string[]) {
  const n = visible.filter(name => draft.has(name)).length;
  return !n ? 'unchecked' : n === visible.length ? 'checked' : 'mixed';
}

export function toggleCategories(draft: ReadonlySet<string>, visible: readonly string[]) {
  const next = new Set(draft);
  const remove = categorySelection(draft, visible) === 'checked';
  for (const name of visible) {
    if (remove) next.delete(name);
    else next.add(name);
  }
  return next;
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
