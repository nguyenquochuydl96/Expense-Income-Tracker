import test from 'node:test';
import assert from 'node:assert/strict';
import { filterDraft, selectionState, toggleOptions } from '../../src/utils/filterSelection';
import { appliedMonths, monthResults, monthTriggerLabel } from '../../src/utils/monthFilter';

const months = Object.freeze(['2026-02', '2025-12', '2027-01', '2026-12']);
const newestFirst = ['2027-01', '2026-12', '2026-02', '2025-12'];

test('month draft is independent until Apply; reopening after cancel uses the original selection', () => {
  const selected = Object.freeze(['2026-12']);
  const initial = filterDraft(months, selected);
  const edited = toggleOptions(initial, ['2027-01']);
  assert.deepEqual([...initial], ['2026-12']);
  assert.deepEqual(selected, ['2026-12']);
  assert.deepEqual(filterDraft(months, selected), initial);
  assert.deepEqual(appliedMonths(months, edited), ['2027-01', '2026-12']);
});

test('month select-all toggles all three states and never applies zero months', () => {
  const mixed = filterDraft(months, ['2026-02']);
  assert.equal(selectionState(mixed, months), 'mixed');
  const full = toggleOptions(mixed, months);
  assert.equal(selectionState(full, months), 'checked');
  assert.deepEqual(full, filterDraft(months, ['ALL']));
  assert.deepEqual(full, filterDraft(months, []));
  assert.deepEqual(appliedMonths(months, full), newestFirst);
  const none = toggleOptions(full, months);
  assert.equal(selectionState(none, months), 'unchecked');
  assert.equal(appliedMonths(months, none), null);
  assert.equal(appliedMonths([], full), null);
  assert.deepEqual(toggleOptions(none, months), full);
});

test('month search toggles only matching results and preserves hidden months', () => {
  const matches = monthResults(months, '  thang 12 ');
  assert.deepEqual(matches, ['2026-12', '2025-12']);
  const draft = filterDraft(months, ['2027-01', '2025-12']);
  assert.equal(selectionState(draft, matches), 'mixed');
  const checked = toggleOptions(draft, matches);
  assert.deepEqual(appliedMonths(months, checked), ['2027-01', '2026-12', '2025-12']);
  assert.deepEqual([...toggleOptions(checked, matches)], ['2027-01']);
  assert.deepEqual(toggleOptions(draft, monthResults(months, '2030')), draft);
});

test('months sort newest first across years, with Vietnamese, numeric and ISO search', () => {
  assert.deepEqual(monthResults(months, ''), newestFirst);
  assert.deepEqual(monthResults(months, '2026'), ['2026-12', '2026-02']);
  for (const term of ['2', '02', 'T2', '02/2026', '2/2026', '2026-02', 'Tháng 2, 2026']) {
    assert.deepEqual(monthResults(months, term), ['2026-02']);
  }
});

test('month trigger has compact single, multiple and full labels', () => {
  assert.equal(monthTriggerLabel(['2026-12'], months), 'Tháng 12, 2026');
  assert.equal(monthTriggerLabel(['2026-12', '2026-02'], months), '2 tháng');
  assert.equal(monthTriggerLabel(newestFirst, months), 'Tất cả tháng');
  assert.equal(monthTriggerLabel(['ALL'], months), 'Tất cả tháng');
});
