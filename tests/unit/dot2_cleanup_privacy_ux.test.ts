import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import ReactDOMServer from 'react-dom/server';

import { matchesLedgerSearch } from '../../src/utils/ledgerFilters';
import { CashflowSegmentedBar } from '../../src/components/CashflowSegmentedBar';
import { setPrivacyMode } from '../../src/utils/privacyService';
import { monthResults } from '../../src/utils/monthFilter';
import { computeEffectiveMoneyValue } from '../../src/utils/mathExpression';
import {
  appsScriptSyncAll,
  saveStoredWebAppUrl,
  STORAGE_KEY_WEB_APP_URL,
} from '../../src/services/appsScriptService';
import { validateTransactionAmount } from '../../src/components/AddTransactionModal';
import { INCOME_CATEGORIES } from '../../src/types/finance';
import { GENERAL_INCOME_CATEGORIES } from '../../src/utils/budgetUtils';

test('Dot 2 Privacy: matchesLedgerSearch hides numeric amount in Privacy Mode, and CashflowSegmentedBar hides amounts in aria-label', () => {
  const sample = {
    purchaseDate: '12/27/2026',
    category: 'Ăn uống',
    purchaseItem: 'Cơm tấm Sài Gòn',
    note: 'Ăn trưa',
    amount: 45000,
  };

  // Private mode ON: searching the amount must NOT match, while text search still matches
  assert.equal(matchesLedgerSearch(sample, '45000', true), false);
  assert.equal(matchesLedgerSearch(sample, 'Cơm tấm', true), true);
  assert.equal(matchesLedgerSearch(sample, '12/27', true), true);

  // Private mode OFF: amount search works normally
  assert.equal(matchesLedgerSearch(sample, '45000', false), true);

  // CashflowSegmentedBar aria-label must not leak VND digits when Privacy Mode is ON
  try {
    setPrivacyMode(true);
    const maskedHtml = ReactDOMServer.renderToStaticMarkup(
      React.createElement(CashflowSegmentedBar, {
        income: 50000000,
        livingExpense: 12500000,
        savings: 20000000,
        beCorp: 0,
        credit: 0,
        netBalance: 17500000,
        totalExpense: 32500000,
      })
    );
    assert.equal(maskedHtml.includes('đã ẩn số tiền'), true);
    assert.equal(maskedHtml.includes('12,500,000'), false);
    assert.equal(maskedHtml.includes('12.500.000'), false);
    assert.equal(maskedHtml.includes('20,000,000'), false);
    assert.equal(maskedHtml.includes('20.000.000'), false);

    setPrivacyMode(false);
    const visibleHtml = ReactDOMServer.renderToStaticMarkup(
      React.createElement(CashflowSegmentedBar, {
        income: 50000000,
        livingExpense: 12500000,
        savings: 20000000,
        beCorp: 0,
        credit: 0,
        netBalance: 17500000,
        totalExpense: 32500000,
      })
    );
    assert.equal(visibleHtml.includes('đã ẩn số tiền'), false);
    assert.match(visibleHtml, /12[.,]500[.,]000 đồng/);
  } finally {
    setPrivacyMode(false);
  }

  // Static verification of remaining 2 Privacy Mode fixes + AppGate isolation
  const root = process.cwd();
  const calcSrc = fs.readFileSync(path.join(root, 'src/components/MoneyCalculatorInput.tsx'), 'utf8');
  assert.match(calcSrc, /if \(isPrivate\)\s*\{\s*setCalcAutoThousands\(autoThousands\);\s*setCalcExpr\(''\);/);

  const addModalSrc = fs.readFileSync(path.join(root, 'src/components/AddTransactionModal.tsx'), 'utf8');
  assert.equal(addModalSrc.includes('usePrivacyMode()'), true);
  assert.equal(addModalSrc.includes("'~•••••• ₫'"), true);

  const appSrc = fs.readFileSync(path.join(root, 'src/App.tsx'), 'utf8');
  assert.equal(appSrc.includes('function AuthenticatedApp('), true);
  assert.equal(appSrc.includes('return <AuthenticatedApp'), true);
});

test('Dot 2 Utils: monthFilter supports short year queries ("26", "20") and mathExpression parses accented units with x1k OFF', () => {
  const months = ['2026-12', '2026-11', '2025-12', '2025-08'];

  // Short 2-digit year searches must not be eaten by 1-12 month regex
  assert.deepEqual(monthResults(months, '26'), ['2026-12', '2026-11']);
  assert.deepEqual(monthResults(months, '20'), ['2026-12', '2026-11', '2025-12', '2025-08']);
  assert.deepEqual(monthResults(months, '25'), ['2025-12', '2025-08']);
  // Valid month queries 1..12 still match month numbers accurately
  assert.deepEqual(monthResults(months, '12'), ['2026-12', '2025-12']);
  assert.deepEqual(monthResults(months, 't11'), ['2026-11']);

  // Accented Vietnamese money units with autoThousands (x1k) OFF
  assert.equal(computeEffectiveMoneyValue('1.5 triệu', false)?.num, 1500000);
  assert.equal(computeEffectiveMoneyValue('1,5 triệu', false)?.num, 1500000);
  assert.equal(computeEffectiveMoneyValue('2 triệu', false)?.num, 2000000);
  assert.equal(computeEffectiveMoneyValue('50 nghìn', false)?.num, 50000);
  assert.equal(computeEffectiveMoneyValue('50 ngàn', false)?.num, 50000);
  assert.equal(computeEffectiveMoneyValue('2,5 nghìn', false)?.num, 2500);
  assert.equal(computeEffectiveMoneyValue('50 nghìn + 1,5 triệu', false)?.num, 1550000);
});

test('Dot 2 Security: appsScriptService rejects untrusted URLs in saveStoredWebAppUrl and callAppsScriptApi without invoking fetch', async () => {
  const store = new Map<string, string>();
  const prevStorage = (globalThis as any).localStorage;
  const prevFetch = (globalThis as any).fetch;
  let fetchCalled = false;

  (globalThis as any).localStorage = {
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => store.set(k, String(v)),
    removeItem: (k: string) => store.delete(k),
  };
  (globalThis as any).fetch = async () => {
    fetchCalled = true;
    throw new Error('fetch should never be called for invalid Apps Script URL');
  };

  try {
    // Reject non-Apps-Script URLs and insecure HTTP URLs
    assert.equal(saveStoredWebAppUrl('https://evil.example.com/macros/s/abc/exec'), false);
    assert.equal(store.has(STORAGE_KEY_WEB_APP_URL), false);

    assert.equal(saveStoredWebAppUrl('http://script.google.com/macros/s/abc/exec'), false);
    assert.equal(store.has(STORAGE_KEY_WEB_APP_URL), false);

    // Valid HTTPS script.google.com Web App URL is accepted
    const validUrl = 'https://script.google.com/macros/s/AKfycbTestOnlyValidUrl123/exec';
    assert.equal(saveStoredWebAppUrl(validUrl), true);
    assert.equal(store.get(STORAGE_KEY_WEB_APP_URL), validUrl);

    // callAppsScriptApi must reject untrusted URL before fetch() is ever touched
    await assert.rejects(
      () => appsScriptSyncAll('https://evil.example.com/steal', 'secret-key-should-never-leave'),
      /URL Google Apps Script không hợp lệ/
    );
    assert.equal(fetchCalled, false);
  } finally {
    (globalThis as any).localStorage = prevStorage;
    (globalThis as any).fetch = prevFetch;
  }
});

test('Dot 2 Validation: zero-amount (0 ₫) transactions are rejected while positive and negative refund amounts pass', () => {
  assert.ok(validateTransactionAmount(0));
  assert.ok(validateTransactionAmount(Number.NaN));
  assert.equal(validateTransactionAmount(50000), null);
  assert.equal(validateTransactionAmount(-50000), null);
});

test('Mobile UI Overflow Guard: .magnetic never overrides Tailwind hidden, modals pin footers inside 90dvh, and reconcile date inputs fit 360px', () => {
  const root = process.cwd();
  const cssSrc = fs.readFileSync(path.join(root, 'src/index.css'), 'utf8');
  assert.doesNotMatch(cssSrc, /\.magnetic\s*\{[^}]*display\s*:/);

  const appSrc = fs.readFileSync(path.join(root, 'src/App.tsx'), 'utf8');
  assert.match(appSrc, /hidden md:inline-flex[^"]*["']\s*\r?\n\s*aria-label="Thêm giao dịch mới"/);

  for (const modalRel of [
    'src/components/AddTransactionModal.tsx',
    'src/components/EditTransactionModal.tsx',
    'src/components/PwaInstallModal.tsx',
  ]) {
    const src = fs.readFileSync(path.join(root, modalRel), 'utf8');
    assert.match(src, /max-h-\[90dvh\]\s+flex\s+flex-col/, `${modalRel} must cap height at 90dvh with flex-col`);
    assert.match(src, /flex-1\s+overflow-y-auto/, `${modalRel} must scroll body inside flex-1`);
    assert.match(src, /shrink-0/, `${modalRel} must pin header/footer with shrink-0`);
  }

  const reconcileSrc = fs.readFileSync(path.join(root, 'src/components/ReconcileCheckTienView.tsx'), 'utf8');
  const dateRangeMatches = reconcileSrc.match(/grid-cols-\[minmax\(0,1fr\)_auto_minmax\(0,1fr\)\]/g) || [];
  assert.equal(dateRangeMatches.length, 2, 'BE Corp and Credit date ranges must use shrinkable 360px-safe grid tracks');
});

test('Income Categories Consolidation: INCOME_CATEGORIES has Lương Heo & Lương Mèo (no duplicates), removes old salary names, keeps Công đoàn categories', () => {
  const list = Array.from(INCOME_CATEGORIES) as string[];
  assert.equal(new Set(list).size, list.length, 'INCOME_CATEGORIES must not contain duplicate entries');
  assert.equal(list.includes('Lương Heo'), true);
  assert.equal(list.includes('Lương Mèo'), true);
  assert.equal(list.includes('Lương Yes4All'), false);
  assert.equal(list.includes('Lương BE'), false);
  assert.equal(list.includes('Công đoàn Yes4All'), true);
  assert.equal(list.includes('Công đoàn BE'), true);

  // GENERAL_INCOME_CATEGORIES stays aligned
  assert.equal(GENERAL_INCOME_CATEGORIES.has('lương heo'), true);
  assert.equal(GENERAL_INCOME_CATEGORIES.has('lương mèo'), true);
  assert.equal(GENERAL_INCOME_CATEGORIES.has('lương yes4all'), false);
  assert.equal(GENERAL_INCOME_CATEGORIES.has('lương be'), false);
  assert.equal(GENERAL_INCOME_CATEGORIES.has('công đoàn yes4all'), true);
  assert.equal(GENERAL_INCOME_CATEGORIES.has('công đoàn be'), true);

  // apps-script/Code.gs reference list stays synchronized
  const codeGs = fs.readFileSync(path.join(process.cwd(), 'apps-script/Code.gs'), 'utf8');
  const match = codeGs.match(/const INCOME_CATEGORIES = \[([\s\S]*?)\];/);
  assert.ok(match, 'apps-script/Code.gs must define INCOME_CATEGORIES');
  const gsBlock = match[1];
  assert.equal(gsBlock.includes("'Lương Heo'"), true);
  assert.equal(gsBlock.includes("'Lương Mèo'"), true);
  assert.equal(gsBlock.includes("'Lương Yes4All'"), false);
  assert.equal(gsBlock.includes("'Lương BE'"), false);
  assert.equal(gsBlock.includes("'Công đoàn Yes4All'"), true);
  assert.equal(gsBlock.includes("'Công đoàn BE'"), true);
});
