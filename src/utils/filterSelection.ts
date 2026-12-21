export function searchable(text: string) {
  return text.trim().toLocaleLowerCase('vi').normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd');
}

// The app uses [] for "all". Inside the picker an empty Set really means none.
export function filterDraft(options: readonly string[], applied: readonly string[]) {
  const all = !applied.length || applied.includes('ALL');
  return new Set(options.filter(name => all || applied.includes(name)));
}

export function selectionState(draft: ReadonlySet<string>, visible: readonly string[]) {
  const n = visible.filter(name => draft.has(name)).length;
  return !n ? 'unchecked' : n === visible.length ? 'checked' : 'mixed';
}

export function toggleOptions(draft: ReadonlySet<string>, visible: readonly string[]) {
  const next = new Set(draft);
  const remove = selectionState(draft, visible) === 'checked';
  for (const name of visible) {
    if (remove) next.delete(name);
    else next.add(name);
  }
  return next;
}
