import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clearTableFilters, hasActiveTableFilters, defaultLedgerControls, type LedgerControls,
} from '../../src/utils/ledgerFilters';

const categories = ['Ăn uống', 'Du lịch', 'Lương Heo'];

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
    { quickFilter: 'income' }, { quickFilter: 'savings' },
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
