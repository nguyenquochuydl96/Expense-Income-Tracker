import test from 'node:test';
import assert from 'node:assert/strict';
import { EXPENSE_CATEGORIES, INCOME_CATEGORIES } from '../../src/types/finance';
import {
  categoryDraft, categoryResults, categorySelection, toggleCategories, appliedCategories,
} from '../../src/utils/categoryFilter';

const categories = ['Điện thoại', 'Giải trí Mèo', 'Ăn uống', 'Du lịch', 'Giải trí Heo'];

test('ledger keeps a partial selection larger than the expense-only category list', () => {
  const ledger = [...new Set<string>([...EXPENSE_CATEGORIES, ...INCOME_CATEGORIES])];
  const draft = toggleCategories(categoryDraft(ledger, []), ['Ăn uống']);
  const applied = appliedCategories(ledger, draft)!;
  assert.ok(applied.length > EXPENSE_CATEGORIES.length);
  assert.equal(applied.length, ledger.length - 1);
  assert.ok(applied.includes('Lương Heo'));
  assert.ok(!applied.includes('Ăn uống'));
});

test('category draft is isolated until Apply; reopening discards edits', () => {
  const applied = Object.freeze(['Ăn uống']);
  const initial = categoryDraft(categories, applied);
  const edited = toggleCategories(initial, ['Du lịch']);
  assert.deepEqual([...initial], ['Ăn uống']);
  assert.deepEqual([...categoryDraft(categories, applied)], ['Ăn uống']);
  assert.deepEqual(appliedCategories(categories, edited), ['Ăn uống', 'Du lịch']);
  assert.deepEqual(applied, ['Ăn uống']);
});

test('select all toggles checked, unchecked and mixed; empty draft cannot apply', () => {
  const full = categoryDraft(categories, []);
  assert.deepEqual(full, categoryDraft(categories, ['ALL']));
  assert.equal(categorySelection(full, categories), 'checked');
  assert.deepEqual(appliedCategories(categories, full), []);
  const none = toggleCategories(full, categories);
  assert.equal(categorySelection(none, categories), 'unchecked');
  assert.equal(appliedCategories(categories, none), null);
  assert.deepEqual(toggleCategories(none, categories), full);
  const partial = toggleCategories(full, ['Du lịch']);
  assert.equal(categorySelection(partial, categories), 'mixed');
  assert.deepEqual(toggleCategories(partial, categories), full);
});

test('Vietnamese A–Z and search select-all preserve hidden selections', () => {
  const all = categoryResults(categories, '');
  assert.deepEqual(all, ['Ăn uống', 'Du lịch', 'Điện thoại', 'Giải trí Heo', 'Giải trí Mèo']);
  assert.equal(categories[0], 'Điện thoại');
  const matches = categoryResults(categories, '  GIAI TRI ');
  assert.deepEqual(matches, ['Giải trí Heo', 'Giải trí Mèo']);
  const draft = categoryDraft(categories, ['Du lịch', 'Giải trí Mèo']);
  assert.equal(categorySelection(draft, matches), 'mixed');
  const next = toggleCategories(draft, matches);
  assert.equal(categorySelection(next, matches), 'checked');
  assert.deepEqual(appliedCategories(categories, next), ['Du lịch', 'Giải trí Heo', 'Giải trí Mèo']);
  assert.deepEqual([...toggleCategories(next, matches)], ['Du lịch']);
  assert.equal(categorySelection(next, []), 'unchecked');
  assert.deepEqual(toggleCategories(next, []), next);
});
