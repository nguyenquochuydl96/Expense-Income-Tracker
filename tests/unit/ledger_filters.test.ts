import test from 'node:test';
import assert from 'node:assert/strict';
import { EXPENSE_CATEGORIES, INCOME_CATEGORIES, type SheetTabType } from '../../src/types/finance';
import { appliedCategories, categoryDraft, countCategories } from '../../src/utils/categoryFilter';
import {
  ledgerCategoryOptions, recordsForLedgerType, scopedCategories,
  clearTableFilters, hasActiveTableFilters, defaultLedgerControls, type LedgerControls,
} from '../../src/utils/ledgerFilters';

const categories = ['Ăn uống', 'Du lịch', 'Lương Heo'];

function row(sheetType: SheetTabType, category: string, beCorp = 0, credit = 0) {
  return { sheetType, category, beCorp, credit };
}

const month = [
  row('Expenses', 'Ăn uống', 10), row('Expenses', 'Ăn uống', 0, 20),
  row('Expenses', 'Khác'), row('Income', 'Khác'), row('Income', 'Khác'),
  row('Income', 'Bán hàng', 10, 20), // Even a malformed income row is never a card expense.
];
const options = ledgerCategoryOptions([...month, row('Expenses', 'Phí cũ', 5), row('Income', 'Thưởng cũ')]);

test('Chi, BE Corp and Credit offer only expense categories, including savings and historic names', () => {
  for (const type of ['expenses', 'becorp', 'credit'] as const) {
    assert.deepEqual(new Set(options[type]), new Set([...EXPENSE_CATEGORIES, 'Phí cũ']));
    assert.ok(options[type].includes('Tiết kiệm'));
    for (const name of ['Bán hàng', 'Chứng khoán', 'Công đoàn BE', 'Thưởng cũ']) {
      assert.ok(!options[type].includes(name));
    }
  }
});

test('Thu offers only income categories, even when some have no rows this month', () => {
  assert.deepEqual(new Set(options.income), new Set([...INCOME_CATEGORIES, 'Thưởng cũ']));
  for (const name of ['Ăn uống', 'Du lịch', 'Hóa/Mỹ phẩm', 'Phí cũ']) {
    assert.ok(!options.income.includes(name));
  }
});

test('all ledger options are unique and sorted in Vietnamese order', () => {
  const names = new Set([...EXPENSE_CATEGORIES, ...INCOME_CATEGORIES, 'Phí cũ', 'Thưởng cũ']);
  const compare = (a: string, b: string) => a.localeCompare(b, 'vi', { sensitivity: 'base' });
  assert.deepEqual(options.all, [...names].sort(compare));
  for (const list of Object.values(options)) assert.deepEqual(list, [...new Set(list)].sort(compare));
});

test('switching type drops incompatible categories, preserves shared names and normalizes select-all', () => {
  assert.deepEqual(scopedCategories(['Ăn uống'], options.income), []);
  for (const type of ['expenses', 'becorp', 'credit'] as const) {
    assert.deepEqual(scopedCategories(['Bán hàng'], options[type]), []);
  }
  assert.deepEqual(scopedCategories(['Ăn uống', 'Bán hàng', 'Khác'], options.income), ['Bán hàng', 'Khác']);
  for (const scope of [options.expenses, options.income]) {
    assert.deepEqual(scopedCategories([...scope, 'Ngoài nhóm'], scope), []);
    assert.deepEqual(appliedCategories(scope, categoryDraft(scope, [])), []);
  }
});

test('category counts match only the period and type, including shared names and negative payments', () => {
  const counts = (type: LedgerControls['quickFilter']) => ({ ...countCategories(recordsForLedgerType(month, type)) });
  assert.deepEqual(counts('all'), { 'Ăn uống': 2, 'Khác': 3, 'Bán hàng': 1 });
  assert.deepEqual(counts('expenses'), { 'Ăn uống': 2, 'Khác': 1 });
  assert.deepEqual(counts('income'), { 'Khác': 2, 'Bán hàng': 1 });
  assert.deepEqual(counts('becorp'), { 'Ăn uống': 1 });
  assert.deepEqual(counts('credit'), { 'Ăn uống': 1 });
  assert.equal(recordsForLedgerType([row('Expenses', 'Phí cũ', -5)], 'becorp').length, 1);
});

test('ledger hides reset for defaults, whitespace, all sentinels and a full selection', () => {
  for (const selected of [[], ['ALL'], [...categories].reverse()]) {
    assert.equal(hasActiveTableFilters(defaultLedgerControls, selected, categories), false);
  }
  assert.equal(hasActiveTableFilters({ ...defaultLedgerControls, searchQuery: '   ' }, [], categories), false);
});

test('ledger shows reset for each sort, type, search, category or smart filter alone', () => {
  const changes: Partial<LedgerControls>[] = [
    { sortOrder: 'oldest' }, { sortOrder: 'amount_desc' }, { searchQuery: '  vé  ' },
    { quickFilter: 'becorp' }, { quickFilter: 'credit' }, { quickFilter: 'expenses' },
    { quickFilter: 'income' },
    { filterBigExpense: true }, { filterWeekendOnly: true },
  ];
  for (const change of changes) {
    assert.equal(hasActiveTableFilters({ ...defaultLedgerControls, ...change }, [], categories), true, JSON.stringify(change));
  }
  assert.equal(hasActiveTableFilters(defaultLedgerControls, ['Ăn uống'], categories), true);
});

test('one ledger reset clears applied categories and both smart filters, search, type and sort', () => {
  let selected = ['Du lịch'];
  let controls: LedgerControls = {
    quickFilter: 'becorp', searchQuery: 'vé', filterBigExpense: true,
    filterWeekendOnly: true, sortOrder: 'amount_desc',
  };
  let calls = 0;
  clearTableFilters(next => { calls++; selected = next; }, next => { controls = next; });
  assert.equal(calls, 1);
  assert.deepEqual(selected, []);
  assert.deepEqual(controls, {
    quickFilter: 'all', searchQuery: '', filterBigExpense: false,
    filterWeekendOnly: false, sortOrder: 'newest',
  });
  assert.equal(hasActiveTableFilters(controls, selected, categories), false);
});
