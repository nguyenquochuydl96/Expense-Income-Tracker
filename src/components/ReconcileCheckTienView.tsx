import React, { useMemo, useState, useEffect, useRef } from 'react';
import {
  Calculator,
  CheckCircle2,
  AlertTriangle,
  ArrowUpRight,
  CreditCard,
  Wallet,
  Car,
  Users,
  Coins,
  Building2,
  Smartphone,
  HandCoins,
  ChevronRight,
  TrendingDown,
  TrendingUp,
  RotateCcw,
  RefreshCw,
} from 'lucide-react';
import { CheckTienSheetData, TransactionRecord } from '../types/finance';
import {
  formatCurrency,
  formatNumberForSheet,
  parseSheetNumber,
} from '../utils/csvParser';
import {
  filterExternalExpenseRecordsByDateRange,
  getBillingCycleRange,
} from '../utils/cycleUtils';
import {
  calculateReconcileCycleLedgerTotals,
  createReconcileDiscrepancyDraft,
  getReconcileCycleKey,
} from '../utils/reconcileUtils';
import { NewTransactionPayload } from './AddTransactionModal';
import { MoneyCalculatorInput } from './MoneyCalculatorInput';
import { evaluateMoneyExpression } from '../utils/mathExpression';
import { usePrivacyMode } from '../utils/privacyService';

export interface WalletCategory {
  cash: number;       // Tiền mặt
  bank: number;       // Thẻ / Ngân hàng
  momo: number;       // MoMo (Cột E)
  zalopay: number;    // ZaloPay (Cột F)
  receivable: number; // Đang cho vay
}

function migrateWalletCategory(value: Partial<WalletCategory & { ewallet?: number }> | undefined): WalletCategory {
  const legacyEwallet = Number(value?.ewallet) || 0;
  return {
    cash: Number(value?.cash) || 0,
    bank: Number(value?.bank) || 0,
    momo: value?.momo === undefined ? legacyEwallet : Number(value.momo) || 0,
    zalopay: Number(value?.zalopay) || 0,
    receivable: Number(value?.receivable) || 0,
  };
}

function migrateWallets(value: Partial<HeoMeoWallets & { heo?: any; meo?: any }> | undefined): HeoMeoWallets {
  return { heo: migrateWalletCategory(value?.heo), meo: migrateWalletCategory(value?.meo) };
}

export interface HeoMeoWallets {
  heo: WalletCategory;
  meo: WalletCategory;
}

interface ReconcileCheckTienViewProps {
  allRecords: TransactionRecord[];
  selectedMonth: string;
  onOpenAddWithPreset: (preset: Partial<NewTransactionPayload>) => void;
  checkTienData?: CheckTienSheetData | null;
  onEditTransaction?: (tx: TransactionRecord) => void;
  onSyncWalletsToSheet?: (
    wallets: HeoMeoWallets,
    walletPatch?: Partial<{ heo: Partial<WalletCategory>; meo: Partial<WalletCategory> }>
  ) => Promise<void> | void;
  onShowToast?: (type: 'success' | 'warning' | 'error', message: string) => void;
}

type ReconcileSubTab = 'reconcile' | 'accounts' | 'becorp' | 'credit';
type WalletPatch = Partial<{ heo: Partial<WalletCategory>; meo: Partial<WalletCategory> }>;
type WalletSyncRequest = { wallets: HeoMeoWallets; walletPatch?: WalletPatch };

const SAVED_WALLETS_KEY = 'heomeo_wallets_v3';
const SAVED_WALLETS_LOCAL_EDITED_KEY = 'heomeo_wallets_local_edited_v1';
const SAVED_CHECK_TIEN_SHEET_SIG_KEY = 'heomeo_check_tien_sheet_sig_v1';
const SAVED_BE_SUBSIDY_KEY = 'heomeo_be_subsidy_quota_v1';
const SAVED_OPENING_BALANCE_KEY = 'heomeo_reconcile_opening_balance_v1';
const SAVED_OPENING_BALANCES_BY_CYCLE_KEY = 'heomeo_reconcile_opening_balances_by_cycle_v1';
const SAVED_RECONCILE_UI_STATE_KEY = 'heomeo_reconcile_ui_state_v1';
const DEFAULT_BE_SUBSIDY = 2500000;

function extractWalletsFromCheckTienData(data?: CheckTienSheetData | null): {
  parsed: HeoMeoWallets;
  sig: string;
} | null {
  if (!data || !data.formattedRows || data.formattedRows.length < 3) return null;
  const rows = data.formattedRows;
  const heoRow = rows.find((r: string[]) => (r[1] || '').trim().toLowerCase() === 'heo');
  const meoRow = rows.find(
    (r: string[]) =>
      (r[1] || '').trim().toLowerCase() === 'mèo' ||
      (r[1] || '').trim().toLowerCase() === 'meo'
  );
  if (!heoRow && !meoRow) return null;
  const parsed: HeoMeoWallets = {
    heo: heoRow
      ? {
          cash: parseSheetNumber(heoRow[2]),
          bank: parseSheetNumber(heoRow[3]),
          momo: parseSheetNumber(heoRow[4]),
          zalopay: parseSheetNumber(heoRow[5]),
          receivable: parseSheetNumber(heoRow[6]),
        }
      : { cash: 0, bank: 0, momo: 0, zalopay: 0, receivable: 0 },
    meo: meoRow
      ? {
          cash: parseSheetNumber(meoRow[2]),
          bank: parseSheetNumber(meoRow[3]),
          momo: parseSheetNumber(meoRow[4]),
          zalopay: parseSheetNumber(meoRow[5]),
          receivable: parseSheetNumber(meoRow[6]),
        }
      : { cash: 0, bank: 0, momo: 0, zalopay: 0, receivable: 0 },
  };
  const sig = JSON.stringify(parsed);
  return { parsed, sig };
}

const DEFAULT_WALLETS: HeoMeoWallets = {
  heo: {
    cash: 0,
    bank: 0,
    momo: 0,
    zalopay: 0,
    receivable: 0,
  },
  meo: {
    cash: 0,
    bank: 0,
    momo: 0,
    zalopay: 0,
    receivable: 0,
  },
};

export const ReconcileCheckTienView: React.FC<ReconcileCheckTienViewProps> = React.memo(({
  allRecords,
  selectedMonth,
  onOpenAddWithPreset,
  checkTienData,
  onEditTransaction,
  onSyncWalletsToSheet,
  onShowToast,
}) => {
  const savedUiState = useMemo(() => {
    try {
      const raw = localStorage.getItem(SAVED_RECONCILE_UI_STATE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }, []);

  const [activeSubTab, setActiveSubTab] = useState<ReconcileSubTab>(
    () =>
      savedUiState?.activeSubTab &&
      ['reconcile', 'accounts', 'becorp', 'credit'].includes(savedUiState.activeSubTab)
        ? savedUiState.activeSubTab
        : 'reconcile'
  );
  const { isPrivate } = usePrivacyMode();
  const [pendingWalletDangerAction, setPendingWalletDangerAction] = useState<'reset' | 'load' | null>(null);

  const renderMoney = (amount: number, forceSign = false, customSuffix = ' ₫') => {
    if (isPrivate) {
      if (forceSign && amount > 0) return `+••••••${customSuffix}`;
      if (forceSign && amount < 0) return `-••••••${customSuffix}`;
      return `••••••${customSuffix}`;
    }
    return formatCurrency(amount, forceSign);
  };
  const walletSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingWalletSyncRef = useRef<WalletSyncRequest | null>(null);
  const onSyncWalletsToSheetRef = useRef(onSyncWalletsToSheet);
  onSyncWalletsToSheetRef.current = onSyncWalletsToSheet;
  const onShowToastRef = useRef(onShowToast);
  onShowToastRef.current = onShowToast;

  // Flush any pending wallet sync when navigating away so edits right before switching tabs are never dropped
  useEffect(() => {
    return () => {
      if (walletSyncTimerRef.current) {
        clearTimeout(walletSyncTimerRef.current);
        walletSyncTimerRef.current = null;
      }
      const pending = pendingWalletSyncRef.current;
      const syncFn = onSyncWalletsToSheetRef.current;
      if (pending && syncFn) {
        pendingWalletSyncRef.current = null;
        Promise.resolve(syncFn(pending.wallets, pending.walletPatch)).catch((err: any) => {
          console.warn('Could not flush Check tiền wallets on unmount:', err);
        });
      }
    };
  }, []);

  // ═══════ WALLET FUNDS: 4 FIXED FIELDS FOR HEO & 4 FOR MÈO ═══════
  const [wallets, setWallets] = useState<HeoMeoWallets>(() => {
    try {
      const saved = localStorage.getItem(SAVED_WALLETS_KEY);
      if (saved) return migrateWallets(JSON.parse(saved));

      // Clean migration: recover cash if user previously had it, but discard phantom 'Chung' accounts
      const oldAccountsRaw = localStorage.getItem('heomeo_real_accounts_v1');
      if (oldAccountsRaw) {
        const oldAccounts = JSON.parse(oldAccountsRaw);
        const heoCash = oldAccounts.find((a: any) => a.id === 'acc-heo-cash')?.balance ?? 0;
        const meoCash = oldAccounts.find((a: any) => a.id === 'acc-meo-cash')?.balance ?? 0;
        const heoBank = oldAccounts.find((a: any) => a.id === 'acc-heo-bank')?.balance ?? 0;
        const meoBank = oldAccounts.find((a: any) => a.id === 'acc-meo-bank')?.balance ?? 0;
        const heoEwallet = oldAccounts.find((a: any) => a.id === 'acc-heo-ewallet')?.balance ?? 0;
        const meoEwallet = oldAccounts.find((a: any) => a.id === 'acc-meo-ewallet')?.balance ?? 0;
        const heoRec = oldAccounts.find((a: any) => a.id === 'acc-heo-receivable')?.balance ?? 0;
        const meoRec = oldAccounts.find((a: any) => a.id === 'acc-meo-receivable')?.balance ?? 0;

        const migrated: HeoMeoWallets = {
          heo: { cash: heoCash, bank: heoBank, momo: heoEwallet, zalopay: 0, receivable: heoRec },
          meo: { cash: meoCash, bank: meoBank, momo: meoEwallet, zalopay: 0, receivable: meoRec },
        };
        localStorage.setItem(SAVED_WALLETS_KEY, JSON.stringify(migrated));
        localStorage.removeItem('heomeo_real_accounts_v1');
        return migrated;
      }
    } catch {
      // fallback
    }
    return DEFAULT_WALLETS;
  });

  const latestWalletsRef = useRef<HeoMeoWallets>(wallets);
  latestWalletsRef.current = wallets;

  // Save wallets on update
  useEffect(() => {
    try {
      localStorage.setItem(SAVED_WALLETS_KEY, JSON.stringify(wallets));
    } catch {
      // ignore
    }
  }, [wallets]);

  const sheetWalletsInfo = useMemo(
    () => extractWalletsFromCheckTienData(checkTienData),
    [checkTienData]
  );

  // Sync wallets from live Google Sheet ONLY on initial unedited state (never clobber user edits on tab switch)
  useEffect(() => {
    if (!sheetWalletsInfo) return;
    try {
      const isLocalEdited = localStorage.getItem(SAVED_WALLETS_LOCAL_EDITED_KEY) === '1';
      if (isLocalEdited) return;

      const lastAppliedSig = localStorage.getItem(SAVED_CHECK_TIEN_SHEET_SIG_KEY);
      if (lastAppliedSig === sheetWalletsInfo.sig) return;

      const cur = latestWalletsRef.current;
      const isCurrentAllZero =
        cur.heo.cash === 0 &&
        cur.heo.bank === 0 &&
        cur.heo.momo === 0 &&
        cur.heo.zalopay === 0 &&
        cur.heo.receivable === 0 &&
        cur.meo.cash === 0 &&
        cur.meo.bank === 0 &&
        cur.meo.momo === 0 &&
        cur.meo.zalopay === 0 &&
        cur.meo.receivable === 0;

      if (isCurrentAllZero && !lastAppliedSig) {
        setWallets(sheetWalletsInfo.parsed);
        localStorage.setItem(SAVED_WALLETS_KEY, JSON.stringify(sheetWalletsInfo.parsed));
        localStorage.setItem(SAVED_CHECK_TIEN_SHEET_SIG_KEY, sheetWalletsInfo.sig);
      }
    } catch {
      // ignore storage errors
    }
  }, [sheetWalletsInfo]);

  const persistAndQueueSync = (
    next: HeoMeoWallets,
    walletPatch: WalletPatch,
    immediateSync = false
  ) => {
    try {
      localStorage.setItem(SAVED_WALLETS_KEY, JSON.stringify(next));
      localStorage.setItem(SAVED_WALLETS_LOCAL_EDITED_KEY, '1');
      if (sheetWalletsInfo) {
        localStorage.setItem(SAVED_CHECK_TIEN_SHEET_SIG_KEY, sheetWalletsInfo.sig);
      }
    } catch {
      // ignore
    }

    const priorPatch = pendingWalletSyncRef.current?.walletPatch;
    const mergedPatch: WalletPatch = {
      heo: { ...(priorPatch?.heo || {}), ...(walletPatch.heo || {}) },
      meo: { ...(priorPatch?.meo || {}), ...(walletPatch.meo || {}) },
    };
    const request: WalletSyncRequest = { wallets: next, walletPatch: mergedPatch };
    if (!onSyncWalletsToSheetRef.current) return;
    if (walletSyncTimerRef.current) {
      clearTimeout(walletSyncTimerRef.current);
      walletSyncTimerRef.current = null;
    }
    if (immediateSync) {
      pendingWalletSyncRef.current = null;
      Promise.resolve(onSyncWalletsToSheetRef.current(next, walletPatch)).catch((err: any) => {
        console.warn('Could not sync Check tiền wallets to Google Sheet:', err);
        const errMsg = err?.message || 'Không thể kết nối Google Sheet';
        onShowToastRef.current?.(
          'error',
          `❌ Lưu ví Check tiền thất bại: ${errMsg}. Vui lòng kiểm tra mạng hoặc mở tab "Đồng bộ" để kiểm tra kết nối.`
        );
      });
      return;
    }

    pendingWalletSyncRef.current = request;
    walletSyncTimerRef.current = setTimeout(async () => {
      const pending = pendingWalletSyncRef.current;
      pendingWalletSyncRef.current = null;
      walletSyncTimerRef.current = null;
      if (!pending) return;
      try {
        await onSyncWalletsToSheetRef.current?.(pending.wallets, pending.walletPatch);
      } catch (err: any) {
        console.warn('Could not sync Check tiền wallets to Google Sheet:', err);
        const errMsg = err?.message || 'Không thể kết nối Google Sheet';
        onShowToastRef.current?.(
          'error',
          `❌ Lưu ví Check tiền thất bại: ${errMsg}. Vui lòng kiểm tra mạng hoặc mở tab "Đồng bộ" để kiểm tra kết nối.`
        );
      }
    }, 1200);
  };

  const handleWalletChange = (
    person: 'heo' | 'meo',
    field: keyof WalletCategory,
    rawVal: string | number
  ) => {
    let num = 0;
    if (typeof rawVal === 'number') {
      num = Number.isFinite(rawVal) ? rawVal : 0;
    } else {
      const evaluated = evaluateMoneyExpression(rawVal);
      if (evaluated !== null) {
        num = evaluated;
      } else {
        const cleanDigits = rawVal.trim().replace(/(?!^-)[^\d]/g, '').replace(/(?!^)-/g, '');
        num = cleanDigits === '' || cleanDigits === '-' ? 0 : parseInt(cleanDigits, 10);
      }
    }
    setWallets((prev) => {
      const next: HeoMeoWallets = {
        ...prev,
        [person]: {
          ...prev[person],
          [field]: num,
        },
      };
      persistAndQueueSync(next, { [person]: { [field]: num } }, false);
      return next;
    });
  };

  const handleResetAllWallets = () => {
    if (pendingWalletDangerAction !== 'reset') {
      setPendingWalletDangerAction('reset');
      onShowToast?.('warning', 'Bấm lại “Xóa về 0” để xác nhận.');
      return;
    }
    setPendingWalletDangerAction(null);
    const emptyWallets: HeoMeoWallets = {
      heo: { cash: 0, bank: 0, momo: 0, zalopay: 0, receivable: 0 },
      meo: { cash: 0, bank: 0, momo: 0, zalopay: 0, receivable: 0 },
    };
    setWallets(emptyWallets);
    persistAndQueueSync(
      emptyWallets,
      { heo: { ...emptyWallets.heo }, meo: { ...emptyWallets.meo } },
      true
    );
    onShowToast?.('success', 'Đã xóa trắng tất cả ô số dư ví về 0.');
  };

  const handleLoadWalletsFromSheet = () => {
    if (pendingWalletDangerAction !== 'load') {
      setPendingWalletDangerAction('load');
      onShowToast?.('warning', 'Bấm lại “Nạp Sheet” để xác nhận ghi đè số dư trên máy.');
      return;
    }
    setPendingWalletDangerAction(null);
    if (!sheetWalletsInfo) return;
    setWallets(sheetWalletsInfo.parsed);
    try {
      localStorage.setItem(SAVED_WALLETS_KEY, JSON.stringify(sheetWalletsInfo.parsed));
      localStorage.setItem(SAVED_WALLETS_LOCAL_EDITED_KEY, '1');
      localStorage.setItem(SAVED_CHECK_TIEN_SHEET_SIG_KEY, sheetWalletsInfo.sig);
    } catch {
      // ignore
    }
    pendingWalletSyncRef.current = null;
    onShowToast?.('success', 'Đã nạp lại số dư ví từ tab "Check tiền" trên Google Sheet.');
  };

  // Real Money Totals (Heo, Mèo, Combined)
  const heoTotal = useMemo(() => {
    return wallets.heo.cash + wallets.heo.bank + wallets.heo.momo + wallets.heo.zalopay + wallets.heo.receivable;
  }, [wallets.heo]);

  const meoTotal = useMemo(() => {
    return wallets.meo.cash + wallets.meo.bank + wallets.meo.momo + wallets.meo.zalopay + wallets.meo.receivable;
  }, [wallets.meo]);

  const totalRealMoney = useMemo(() => {
    return heoTotal + meoTotal;
  }, [heoTotal, meoTotal]);

  // ═══════ CHU KỲ CHECK TIỀN (THEO CHU KỲ SAO KÊ 20-19) ═══════
  const activeMonthFallback = useMemo(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  }, []);
  const activeReconcileMonth = selectedMonth !== 'ALL' ? selectedMonth : activeMonthFallback;

  const defaultCycle = useMemo(() => {
    return getBillingCycleRange(activeReconcileMonth, 20, 19);
  }, [activeReconcileMonth]);

  const [cyclePreset, setCyclePreset] = useState<'standard_20_19' | 'becorp_26_25' | 'custom'>(() =>
    savedUiState?.cyclePreset && ['standard_20_19', 'becorp_26_25', 'custom'].includes(savedUiState.cyclePreset)
      ? savedUiState.cyclePreset
      : 'standard_20_19'
  );
  const [cycleStart, setCycleStart] = useState<string>(() =>
    savedUiState?.cyclePreset === 'custom' && savedUiState?.cycleStart
      ? savedUiState.cycleStart
      : defaultCycle.startDate
  );
  const [cycleEnd, setCycleEnd] = useState<string>(() =>
    savedUiState?.cyclePreset === 'custom' && savedUiState?.cycleEnd
      ? savedUiState.cycleEnd
      : defaultCycle.endDate
  );

  // Sync cycle start/end when selectedMonth or preset changes (preserve custom range)
  useEffect(() => {
    if (cyclePreset === 'standard_20_19') {
      const c = getBillingCycleRange(activeReconcileMonth, 20, 19);
      setCycleStart(c.startDate);
      setCycleEnd(c.endDate);
    } else if (cyclePreset === 'becorp_26_25') {
      const c = getBillingCycleRange(activeReconcileMonth, 26, 25);
      setCycleStart(c.startDate);
      setCycleEnd(c.endDate);
    }
  }, [activeReconcileMonth, cyclePreset]);

  // Persist sub-tab & cycle selection across tab switches
  useEffect(() => {
    try {
      localStorage.setItem(
        SAVED_RECONCILE_UI_STATE_KEY,
        JSON.stringify({
          activeSubTab,
          cyclePreset,
          cycleStart,
          cycleEnd,
        })
      );
    } catch {
      // ignore
    }
  }, [activeSubTab, cyclePreset, cycleStart, cycleEnd]);

  // ═══════ SỐ DƯ ĐẦU KỲ (OPENING BALANCE) THEO TỪNG CHU KỲ ═══════
  const reconcileCycleKey = useMemo(
    () => getReconcileCycleKey(cycleStart, cycleEnd),
    [cycleStart, cycleEnd]
  );
  const [openingBalancesByCycle, setOpeningBalancesByCycle] = useState<Record<string, number>>(() => {
    try {
      const saved = localStorage.getItem(SAVED_OPENING_BALANCES_BY_CYCLE_KEY);
      if (!saved) return {};
      const parsed = JSON.parse(saved);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
      return Object.fromEntries(
        Object.entries(parsed).filter(([, value]) => Number.isFinite(Number(value)))
      ) as Record<string, number>;
    } catch {
      return {};
    }
  });
  const [legacyOpeningBalance] = useState<number | null>(() => {
    try {
      const saved = localStorage.getItem(SAVED_OPENING_BALANCE_KEY);
      const parsed = saved === null ? NaN : Number(saved);
      return Number.isFinite(parsed) ? parsed : null;
    } catch {
      return null;
    }
  });
  const legacyOpeningBalanceConsumedRef = useRef(false);
  const [openingBalance, setOpeningBalance] = useState<number>(0);

  useEffect(() => {
    if (Object.prototype.hasOwnProperty.call(openingBalancesByCycle, reconcileCycleKey)) {
      setOpeningBalance(openingBalancesByCycle[reconcileCycleKey]);
      return;
    }

    // One-time migration: retain the legacy value and assign it only to the first cycle opened.
    if (
      !legacyOpeningBalanceConsumedRef.current &&
      legacyOpeningBalance !== null &&
      Object.keys(openingBalancesByCycle).length === 0
    ) {
      legacyOpeningBalanceConsumedRef.current = true;
      setOpeningBalancesByCycle((prev) => ({ ...prev, [reconcileCycleKey]: legacyOpeningBalance }));
      setOpeningBalance(legacyOpeningBalance);
      return;
    }

    setOpeningBalance(0);
  }, [reconcileCycleKey, openingBalancesByCycle, legacyOpeningBalance]);

  useEffect(() => {
    try {
      localStorage.setItem(SAVED_OPENING_BALANCES_BY_CYCLE_KEY, JSON.stringify(openingBalancesByCycle));
    } catch {
      // ignore
    }
  }, [openingBalancesByCycle]);

  const handleOpeningBalanceChange = (nextValue: number) => {
    const safeValue = Number.isFinite(nextValue) ? nextValue : 0;
    setOpeningBalance(safeValue);
    setOpeningBalancesByCycle((prev) => ({ ...prev, [reconcileCycleKey]: safeValue }));
  };

  // ═══════ TÍNH TOÁN THEO CHU KỲ (INCOME − EXPENSE + CREDIT) ═══════
  const cycleReconcileStats = useMemo(() => {
    const ledgerTotals = calculateReconcileCycleLedgerTotals(allRecords, cycleStart, cycleEnd);

    // Theoretical remaining = Opening Balance + Income - Expense + Credit
    const theoreticalRemaining =
      openingBalance +
      ledgerTotals.cycleIncome -
      ledgerTotals.cycleExpense +
      ledgerTotals.cycleCredit;

    // Discrepancy = Actual money - Theoretical book money
    const discrepancy = totalRealMoney - theoreticalRemaining;

    return {
      ...ledgerTotals,
      theoreticalRemaining,
      discrepancy,
    };
  }, [allRecords, cycleStart, cycleEnd, totalRealMoney, openingBalance]);

  // ═══════ BE CORP SUBSIDY TRACKER (2.5M / THÁNG) ═══════
  const [beSubsidyQuota, setBeSubsidyQuota] = useState<number>(() => {
    try {
      const saved = localStorage.getItem(SAVED_BE_SUBSIDY_KEY);
      return saved ? Number(saved) : DEFAULT_BE_SUBSIDY;
    } catch {
      return DEFAULT_BE_SUBSIDY;
    }
  });

  const [isEditingSubsidy, setIsEditingSubsidy] = useState<boolean>(false);
  const [tempSubsidy, setTempSubsidy] = useState<number>(beSubsidyQuota);

  const handleSaveSubsidy = () => {
    setBeSubsidyQuota(tempSubsidy);
    try {
      localStorage.setItem(SAVED_BE_SUBSIDY_KEY, String(tempSubsidy));
    } catch {
      // ignore
    }
    setIsEditingSubsidy(false);
  };

  // BE Corp cycle range (26th last month to 25th this month)
  const beCycle = useMemo(() => {
    return getBillingCycleRange(activeReconcileMonth, 26, 25);
  }, [activeReconcileMonth]);

  const [beStartDate, setBeStartDate] = useState<string>(beCycle.startDate);
  const [beEndDate, setBeEndDate] = useState<string>(beCycle.endDate);

  useEffect(() => {
    const c = getBillingCycleRange(activeReconcileMonth, 26, 25);
    setBeStartDate(c.startDate);
    setBeEndDate(c.endDate);
  }, [activeReconcileMonth]);

  // BE Corp Cycle Analysis - SORTED NEWEST TO OLDEST
  const beCorpCycleStats = useMemo(() => {
    const items = filterExternalExpenseRecordsByDateRange(allRecords, beStartDate, beEndDate)
      .filter((record) => record.beCorp !== 0)
      .sort((a, b) => (b.isoDate || '').localeCompare(a.isoDate || '') || ((b.rowIndex || 0) - (a.rowIndex || 0)));

    const totalBeCorp = items.reduce((sum, r) => sum + r.beCorp, 0);
    const totalPersonalAmount = items.reduce((sum, r) => sum + r.amount, 0);
    const diffPaidForOthers = totalBeCorp - totalPersonalAmount;
    const remainingQuota = beSubsidyQuota - totalBeCorp;
    const pctUsed = beSubsidyQuota > 0 ? (totalBeCorp / beSubsidyQuota) * 100 : 0;

    return {
      items,
      totalBeCorp,
      totalPersonalAmount,
      diffPaidForOthers,
      remainingQuota,
      pctUsed,
    };
  }, [allRecords, beStartDate, beEndDate, beSubsidyQuota]);

  // Credit statement cycle range (20th last month to 19th this month)
  const creditCycle = useMemo(() => {
    return getBillingCycleRange(activeReconcileMonth, 20, 19);
  }, [activeReconcileMonth]);

  const [creditStartDate, setCreditStartDate] = useState<string>(creditCycle.startDate);
  const [creditEndDate, setCreditEndDate] = useState<string>(creditCycle.endDate);

  useEffect(() => {
    const c = getBillingCycleRange(activeReconcileMonth, 20, 19);
    setCreditStartDate(c.startDate);
    setCreditEndDate(c.endDate);
  }, [activeReconcileMonth]);

  // Credit Cycle Analysis - SORTED NEWEST TO OLDEST
  const creditCycleStats = useMemo(() => {
    const items = filterExternalExpenseRecordsByDateRange(allRecords, creditStartDate, creditEndDate)
      .filter((record) => record.credit !== 0)
      .sort((a, b) => (b.isoDate || '').localeCompare(a.isoDate || '') || ((b.rowIndex || 0) - (a.rowIndex || 0)));

    const totalCredit = items.reduce((sum, r) => sum + r.credit, 0);
    const avgPerTransaction = items.length > 0 ? Math.round(totalCredit / items.length) : 0;
    return { items, totalCredit, avgPerTransaction };
  }, [allRecords, creditStartDate, creditEndDate]);

  // Opens an editable adjustment draft dated within the selected reconciliation cycle.
  const handleRecordDiscrepancy = () => {
    const draft = createReconcileDiscrepancyDraft(cycleReconcileStats.discrepancy, cycleEnd);
    if (!draft) return;
    onOpenAddWithPreset({ sheetType: 'Expenses', ...draft });
  };

  const WALLET_FIELDS: { key: keyof WalletCategory; label: string; icon: any; color: string; desc: string }[] = [
    { key: 'cash', label: 'Tiền mặt', icon: Coins, color: 'text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800/60', desc: 'Tiền mặt trong ví, túi' },
    { key: 'bank', label: 'Thẻ / Ngân hàng', icon: Building2, color: 'text-sky-700 dark:text-sky-300 bg-sky-50 dark:bg-sky-950/40 border-sky-200 dark:border-sky-800/60', desc: 'Tài khoản Techcombank, Vietin, VCB...' },
    { key: 'momo', label: 'MoMo', icon: Smartphone, color: 'text-pink-700 dark:text-pink-300 bg-pink-50 dark:bg-pink-950/40 border-pink-200 dark:border-pink-800/60', desc: 'Số dư MoMo (cột E)' },
    { key: 'zalopay', label: 'ZaloPay', icon: Smartphone, color: 'text-purple-700 dark:text-purple-300 bg-purple-50 dark:bg-purple-950/40 border-purple-200 dark:border-purple-800/60', desc: 'Số dư ZaloPay (cột F)' },
    { key: 'receivable', label: 'Đang cho vay', icon: HandCoins, color: 'text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800/60', desc: 'Đồng nghiệp, bạn bè nợ chờ trả' },
  ];

  return (
    <div className="space-y-6">
      {/* ═══════ SUB-TAB NAVIGATION ═══════ */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 p-2 sm:p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 shadow-2xs">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar max-w-full pb-1 sm:pb-0">
          <button
            type="button"
            onClick={() => setActiveSubTab('reconcile')}
            className={`px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap shrink-0 ${
              activeSubTab === 'reconcile'
                ? 'bg-teal-700 text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Calculator className="w-4 h-4" />
            <span><span className="hidden sm:inline">01. </span>Đối Soát Check Tiền</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveSubTab('accounts')}
            className={`px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap shrink-0 ${
              activeSubTab === 'accounts'
                ? 'bg-teal-700 text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Users className="w-4 h-4" />
            <span><span className="hidden sm:inline">02. </span>Ví &amp; Quỹ</span>
            <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-bold ${
              activeSubTab === 'accounts' ? 'bg-teal-800 text-white' : 'bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-slate-200'
            }`}>
              {renderMoney(totalRealMoney)}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveSubTab('becorp')}
            className={`px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap shrink-0 ${
              activeSubTab === 'becorp'
                ? 'bg-amber-600 text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Car className="w-4 h-4" />
            <span><span className="hidden sm:inline">03. </span>BE Corp</span>
            <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-bold ${
              activeSubTab === 'becorp' ? 'bg-amber-700 text-white' : 'bg-amber-100 dark:bg-amber-950/80 text-amber-900 dark:text-amber-200 border border-transparent dark:border-amber-800/60'
            }`}>
              {renderMoney(beCorpCycleStats.totalBeCorp)}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveSubTab('credit')}
            className={`px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap shrink-0 ${
              activeSubTab === 'credit'
                ? 'bg-indigo-700 text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <CreditCard className="w-4 h-4" />
            <span><span className="hidden sm:inline">04. </span>Thẻ Credit</span>
            <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-bold ${
              activeSubTab === 'credit' ? 'bg-indigo-800 text-white' : 'bg-indigo-100 dark:bg-indigo-950/80 text-indigo-900 dark:text-indigo-200 border border-transparent dark:border-indigo-800/60'
            }`}>
              {renderMoney(creditCycleStats.totalCredit)}
            </span>
          </button>
        </div>

        {/* Real-time discrepancy tag */}
        <div className="flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-400 font-mono-tabular px-2">
          <span>Lệch sổ:</span>
          <strong className={`text-sm font-bold ${
            cycleReconcileStats.discrepancy === 0
              ? 'text-emerald-700 dark:text-emerald-400'
              : cycleReconcileStats.discrepancy < 0
              ? 'text-rose-700 dark:text-rose-400'
              : 'text-amber-700 dark:text-amber-400'
          }`}>
            {renderMoney(cycleReconcileStats.discrepancy, true)}
          </strong>
        </div>
      </div>

      {/* ═══════════════════════════════════════════════════════════════════
          TAB 1: ĐỐI SOÁT CHECK TIỀN (INCOME − EXPENSE + CREDIT THEO CHU KỲ)
          ═══════════════════════════════════════════════════════════════════ */}
      {activeSubTab === 'reconcile' && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 shadow-2xs space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
            <div>
              <div className="flex items-center gap-2">
                <Calculator className="w-5 h-5 text-teal-700 dark:text-teal-400" />
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  Đối Soát Check Tiền — Công Thức Chu Kỳ (Income − Expense + Credit)
                </h2>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Tự động tính số dư lý thuyết theo đúng chu kỳ sao kê (20 tháng trước đến 19 tháng này) và đối soát với tổng tiền thực tế của Heo &amp; Mèo.
              </p>
            </div>

            {/* Cycle Preset Selector */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-lg border border-slate-200/80 dark:border-slate-700 overflow-x-auto max-w-full">
                <button
                  type="button"
                  onClick={() => {
                    setCyclePreset('standard_20_19');
                    const c = getBillingCycleRange(activeReconcileMonth, 20, 19);
                    setCycleStart(c.startDate);
                    setCycleEnd(c.endDate);
                  }}
                  className={`px-3 py-1.5 text-xs font-bold rounded-md transition-colors cursor-pointer ${
                    cyclePreset === 'standard_20_19'
                      ? 'bg-white dark:bg-slate-700 text-teal-900 dark:text-teal-200 shadow-2xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  Chu kỳ 20–19 ({defaultCycle.displayLabel})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCyclePreset('becorp_26_25');
                    const c = getBillingCycleRange(activeReconcileMonth, 26, 25);
                    setCycleStart(c.startDate);
                    setCycleEnd(c.endDate);
                  }}
                  className={`px-3 py-1.5 text-xs font-bold rounded-md transition-colors cursor-pointer ${
                    cyclePreset === 'becorp_26_25'
                      ? 'bg-white dark:bg-slate-700 text-teal-900 dark:text-teal-200 shadow-2xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  Chu kỳ 26–25
                </button>
                <button
                  type="button"
                  onClick={() => setCyclePreset('custom')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                    cyclePreset === 'custom'
                      ? 'bg-white dark:bg-slate-700 text-teal-900 dark:text-teal-200 shadow-2xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  Tùy chỉnh ngày
                </button>
              </div>

              {cyclePreset === 'custom' && (
                <div className="flex items-center gap-1.5 text-xs font-mono-tabular">
                  <input
                    type="date"
                    value={cycleStart}
                    onChange={(e) => setCycleStart(e.target.value)}
                    className="px-2 py-1 border border-slate-300 dark:border-slate-700 rounded-md bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 font-semibold"
                  />
                  <span>→</span>
                  <input
                    type="date"
                    value={cycleEnd}
                    onChange={(e) => setCycleEnd(e.target.value)}
                    className="px-2 py-1 border border-slate-300 dark:border-slate-700 rounded-md bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 font-semibold"
                  />
                </div>
              )}
            </div>
          </div>

          {/* Sticky Compact Discrepancy Bar on Mobile (< lg) */}
          <div className="block lg:hidden sticky top-2 z-20 mb-4 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-slate-200 dark:border-slate-800 rounded-xl p-3 shadow-md">
            <div className="flex items-center justify-between gap-2 text-xs">
              <div className="min-w-0">
                <span className="text-[10px] text-slate-400 uppercase font-semibold block">Độ lệch Check tiền:</span>
                <div className="flex items-center gap-1.5 font-mono-tabular">
                  <span className={`text-sm font-black ${
                    Math.abs(cycleReconcileStats.discrepancy) < 1000
                      ? 'text-teal-700 dark:text-teal-300'
                      : cycleReconcileStats.discrepancy > 0
                      ? 'text-emerald-700 dark:text-emerald-300'
                      : 'text-rose-700 dark:text-rose-300'
                  }`}>
                    {renderMoney(cycleReconcileStats.discrepancy, true)}
                  </span>
                  <span className={`text-[10px] font-bold px-1.5 py-0.2 rounded-full ${
                    Math.abs(cycleReconcileStats.discrepancy) < 1000
                      ? 'bg-teal-100 dark:bg-teal-950 text-teal-800 dark:text-teal-300'
                      : cycleReconcileStats.discrepancy > 0
                      ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300'
                      : 'bg-rose-100 dark:bg-rose-950 text-rose-800 dark:text-rose-300'
                  }`}>
                    {Math.abs(cycleReconcileStats.discrepancy) < 1000
                      ? 'Khớp'
                      : cycleReconcileStats.discrepancy > 0
                      ? 'Thừa'
                      : 'Thiếu'}
                  </span>
                </div>
              </div>
              <div className="text-right text-[11px] font-mono-tabular text-slate-500 dark:text-slate-400">
                <div>Thực tế: <strong className="text-slate-800 dark:text-slate-200">{renderMoney(totalRealMoney)}</strong></div>
                <div>Lý thuyết: <strong className="text-slate-800 dark:text-slate-200">{renderMoney(cycleReconcileStats.theoreticalRemaining)}</strong></div>
              </div>
            </div>
          </div>

          {/* 3-Column Reconciliation Workbench */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Column 1: Automated Book Balance Calculation (Income - Expense + Credit) */}
            <div className="lg:col-span-4 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5 flex flex-col justify-between bg-slate-50/70 dark:bg-slate-800/40 shadow-2xs">
              <div>
                <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-700">
                  <h3 className="text-xs font-bold text-slate-900 dark:text-slate-100 uppercase tracking-wider">
                    01. Sổ Sách Lý Thuyết (Trong Chu Kỳ)
                  </h3>
                  <span className="text-[11px] font-bold text-teal-700 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/60 px-2 py-0.5 rounded border border-teal-200 dark:border-teal-800 font-mono-tabular">
                    {cycleStart.slice(5).replace('-', '/')} – {cycleEnd.slice(5).replace('-', '/')}
                  </span>
                </div>

                <div className="mt-4 space-y-3 text-xs">
                  {/* Opening Balance */}
                  <div className="p-3 bg-white dark:bg-slate-800/80 border border-teal-200/80 dark:border-teal-800/60 rounded-xl space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <div className="text-slate-700 dark:text-slate-300 font-semibold flex items-center gap-1">
                          <Wallet className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400 shrink-0" />
                          <span>Số dư đầu kỳ</span>
                        </div>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">
                          Tiền kết chuyển từ kỳ trước
                        </span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {openingBalance !== 0 && (
                          <button
                            type="button"
                            onClick={() => handleOpeningBalanceChange(0)}
                            className="text-[10px] font-semibold text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer"
                            title="Đặt số dư đầu kỳ về 0"
                          >
                            Về 0
                          </button>
                        )}
                        <span className="font-mono-tabular font-extrabold text-teal-700 dark:text-teal-400 text-sm">
                          {renderMoney(openingBalance, openingBalance !== 0)}
                        </span>
                      </div>
                    </div>
                    <MoneyCalculatorInput
                      value={openingBalance === 0 ? '' : formatNumberForSheet(openingBalance, false, true)}
                      onChange={(_str, num) => handleOpeningBalanceChange(num)}
                      placeholder="0 ₫"
                      size="sm"
                      theme="teal"
                      allowNegative={true}
                      isPrivate={isPrivate}
                      className="w-full"
                      inputClassName={`text-right font-mono-tabular font-bold text-teal-900 dark:text-teal-200 ${isPrivate ? 'select-none blur-[4px] focus:blur-none transition-all' : ''}`}
                    />
                  </div>

                  {/* Income */}
                  <div className="p-3 bg-white dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl flex items-center justify-between">
                    <div>
                      <div className="text-slate-700 dark:text-slate-300 font-semibold flex items-center gap-1">
                        <TrendingUp className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                        <span>Thu nhập chu kỳ</span>
                      </div>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">Khoản thu nhập ({cycleReconcileStats.incomeCount} khoản)</span>
                    </div>
                    <span className="font-mono-tabular font-extrabold text-emerald-700 dark:text-emerald-400 text-sm">
                      {renderMoney(cycleReconcileStats.cycleIncome, true)}
                    </span>
                  </div>

                  {/* Expense */}
                  <div className="p-3 bg-white dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl flex items-center justify-between">
                    <div>
                      <div className="text-slate-700 dark:text-slate-300 font-semibold flex items-center gap-1">
                        <TrendingDown className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
                        <span>Tổng chi tiêu chu kỳ</span>
                      </div>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">Khoản chi tiêu ({cycleReconcileStats.expenseCount} giao dịch)</span>
                    </div>
                    <span className="font-mono-tabular font-extrabold text-rose-700 dark:text-rose-400 text-sm">
                      {renderMoney(-cycleReconcileStats.cycleExpense)}
                    </span>
                  </div>

                  {/* Credit */}
                  <div className="p-3 bg-white dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl flex items-center justify-between">
                    <div>
                      <div className="text-slate-700 dark:text-slate-300 font-semibold flex items-center gap-1">
                        <CreditCard className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                        <span>Quẹt thẻ Credit</span>
                      </div>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">Chưa trừ tiền mặt ({cycleReconcileStats.creditCount} dòng)</span>
                    </div>
                    <span className="font-mono-tabular font-extrabold text-indigo-700 dark:text-indigo-400 text-sm">
                      {renderMoney(cycleReconcileStats.cycleCredit, true)}
                    </span>
                  </div>
                </div>
              </div>

              {/* Theoretical Total */}
              <div className="mt-6 pt-4 border-t-2 border-slate-300 dark:border-slate-700 flex items-center justify-between">
                <div>
                  <span className="text-xs font-bold text-slate-800 dark:text-slate-200 block">
                    = Tiền lý thuyết phải còn:
                  </span>
                  <span className="text-[10px] text-slate-500 dark:text-slate-400 font-mono-tabular">
                    (Đầu kỳ + Income − Expense + Credit)
                  </span>
                </div>
                <span className="text-base font-extrabold font-mono-tabular text-slate-900 dark:text-slate-100">
                  {renderMoney(cycleReconcileStats.theoreticalRemaining)}
                </span>
              </div>
            </div>

            {/* Column 2: Actual Real-World Money of Heo & Mèo */}
            <div className="lg:col-span-5 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5 flex flex-col justify-between bg-white dark:bg-slate-800/40 shadow-2xs">
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-700">
                  <h3 className="text-xs font-bold text-slate-900 dark:text-slate-100 uppercase tracking-wider">
                    02. Tiền Thực Tế Ngoài Đời (Heo &amp; Mèo)
                  </h3>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {sheetWalletsInfo && (
                      <button
                        type="button"
                        onClick={handleLoadWalletsFromSheet}
                        className="px-2 py-1 text-[11px] font-semibold text-teal-700 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/50 hover:bg-teal-100 dark:hover:bg-teal-900/60 border border-teal-200 dark:border-teal-800 rounded-md flex items-center gap-1 cursor-pointer transition-colors"
                        title="Nạp số dư ví hiện tại từ tab Check tiền trên Google Sheet"
                      >
                        <RefreshCw className="w-3 h-3" />
                        <span>Nạp Sheet</span>
                      </button>
                    )}
                    {totalRealMoney !== 0 && (
                      <button
                        type="button"
                        onClick={handleResetAllWallets}
                        className="px-2 py-1 text-[11px] font-semibold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/60 border border-rose-200 dark:border-rose-800 rounded-md flex items-center gap-1 cursor-pointer transition-colors"
                        title="Xóa tất cả số dư ví về 0 để nhập mới"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Xóa về 0</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setActiveSubTab('accounts')}
                      className="text-xs font-bold text-teal-700 dark:text-teal-400 hover:text-teal-900 dark:hover:text-teal-300 flex items-center gap-0.5 cursor-pointer pl-1"
                    >
                      <span>Toàn màn hình</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Stacked wide sub-cards for Heo & Mèo so MoneyCalculatorInput never clips or overlaps */}
                <div className="space-y-3 mt-4">
                  {/* Heo card */}
                  <div className="p-3 sm:p-3.5 bg-rose-50/50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/60 rounded-xl space-y-2.5">
                    <div className="flex items-center justify-between border-b border-rose-200 dark:border-rose-900/60 pb-1.5">
                      <span className="text-xs font-bold text-rose-950 dark:text-rose-200 flex items-center gap-1.5">
                        <span>🐷</span> Heo
                      </span>
                      <strong className="text-xs font-extrabold font-mono-tabular text-rose-950 dark:text-rose-200">
                        {renderMoney(heoTotal)}
                      </strong>
                    </div>

                    <div className="space-y-2 text-xs">
                      {WALLET_FIELDS.map((f) => (
                        <div key={f.key} className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 sm:gap-2.5">
                          <span className="text-slate-700 dark:text-slate-300 font-semibold text-[11px] shrink-0">{f.label}:</span>
                          <MoneyCalculatorInput
                            value={wallets.heo[f.key] === 0 ? '' : formatNumberForSheet(wallets.heo[f.key], false, true)}
                            onChange={(_str, num) => handleWalletChange('heo', f.key, num)}
                            placeholder="0 ₫"
                            size="sm"
                            theme="rose"
                            allowNegative={true}
                            isPrivate={isPrivate}
                            className="w-full sm:w-52 shrink-0"
                            inputClassName={`text-right font-mono-tabular font-bold text-rose-950 dark:text-rose-200 ${isPrivate ? 'select-none blur-[4px] focus:blur-none transition-all' : ''}`}
                          />
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Mèo card */}
                  <div className="p-3 sm:p-3.5 bg-sky-50/50 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-900/60 rounded-xl space-y-2.5">
                    <div className="flex items-center justify-between border-b border-sky-200 dark:border-sky-900/60 pb-1.5">
                      <span className="text-xs font-bold text-sky-950 dark:text-sky-200 flex items-center gap-1.5">
                        <span>🐱</span> Mèo
                      </span>
                      <strong className="text-xs font-extrabold font-mono-tabular text-sky-950 dark:text-sky-200">
                        {renderMoney(meoTotal)}
                      </strong>
                    </div>

                    <div className="space-y-2 text-xs">
                      {WALLET_FIELDS.map((f) => (
                        <div key={f.key} className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 sm:gap-2.5">
                          <span className="text-slate-700 dark:text-slate-300 font-semibold text-[11px] shrink-0">{f.label}:</span>
                          <MoneyCalculatorInput
                            value={wallets.meo[f.key] === 0 ? '' : formatNumberForSheet(wallets.meo[f.key], false, true)}
                            onChange={(_str, num) => handleWalletChange('meo', f.key, num)}
                            placeholder="0 ₫"
                            size="sm"
                            theme="sky"
                            allowNegative={true}
                            isPrivate={isPrivate}
                            className="w-full sm:w-52 shrink-0"
                            inputClassName={`text-right font-mono-tabular font-bold text-sky-950 dark:text-sky-200 ${isPrivate ? 'select-none blur-[4px] focus:blur-none transition-all' : ''}`}
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              {/* Real Money Total */}
              <div className="mt-6 pt-4 border-t-2 border-slate-300 dark:border-slate-700 flex items-center justify-between">
                <div>
                  <span className="text-xs font-bold text-slate-800 dark:text-slate-200 block">
                    = Tổng tiền thực tế (Heo + Mèo):
                  </span>
                  <span className="text-[10px] text-slate-500 dark:text-slate-400 font-mono-tabular">
                    (Tiền mặt + Thẻ + Ví + Cho vay)
                  </span>
                </div>
                <span className="text-base font-extrabold font-mono-tabular text-teal-800 dark:text-teal-300">
                  {renderMoney(totalRealMoney)}
                </span>
              </div>
            </div>

            {/* Column 3: Discrepancy Verdict & 1-Click Adjustment */}
            <div className="lg:col-span-3 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5 flex flex-col justify-between bg-slate-50/60 dark:bg-slate-800/40 shadow-2xs">
              <div>
                <h3 className="text-xs font-bold text-slate-900 dark:text-slate-100 uppercase tracking-wider pb-3 border-b border-slate-200 dark:border-slate-700">
                  03. Kết Quả Check Tiền
                </h3>

                <div className="mt-5">
                  <div className="text-xs text-slate-600 dark:text-slate-400 font-medium">
                    Độ lệch (Thực tế − Lý thuyết):
                  </div>
                  <div
                    className={`text-2xl font-extrabold font-mono-tabular mt-1.5 ${
                      cycleReconcileStats.discrepancy === 0
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : cycleReconcileStats.discrepancy < 0
                        ? 'text-rose-700 dark:text-rose-400'
                        : 'text-amber-700 dark:text-amber-400'
                    }`}
                  >
                    {renderMoney(cycleReconcileStats.discrepancy, true)}
                  </div>

                  <div className="mt-4 p-3.5 rounded-xl border bg-white dark:bg-slate-800/90 border-slate-200 dark:border-slate-700 text-xs space-y-2">
                    {cycleReconcileStats.discrepancy === 0 ? (
                      <div className="flex items-start gap-2 text-emerald-800 dark:text-emerald-300">
                        <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
                        <div>
                          <strong className="block font-bold">Khớp sổ 100%!</strong>
                          <span className="text-slate-600 dark:text-slate-400">Số tiền ngoài đời thực khớp hoàn toàn với số dư lý thuyết theo chu kỳ.</span>
                        </div>
                      </div>
                    ) : cycleReconcileStats.discrepancy < 0 ? (
                      <div className="flex items-start gap-2 text-rose-800 dark:text-rose-300">
                        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
                        <div>
                          <strong className="block font-bold">Hụt {isPrivate ? '•••••• ₫' : formatCurrency(Math.abs(cycleReconcileStats.discrepancy))}!</strong>
                          <span className="text-slate-600 dark:text-slate-400">Có khoản chi tiêu thực tế đã phát sinh nhưng chưa ghi vào sổ.</span>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-start gap-2 text-amber-800 dark:text-amber-300">
                        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                        <div>
                          <strong className="block font-bold">Dư {renderMoney(cycleReconcileStats.discrepancy)}!</strong>
                          <span className="text-slate-600 dark:text-slate-400">Có khoản tiền hoàn/thu vào hoặc trả hộ chưa được trừ ra.</span>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {cycleReconcileStats.discrepancy !== 0 && (
                <div className="mt-6 pt-4 border-t border-slate-200 dark:border-slate-700">
                  <button
                    type="button"
                    onClick={handleRecordDiscrepancy}
                    className="w-full py-2.5 px-3 text-xs font-bold text-white bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white dark:text-slate-900 rounded-lg transition-colors flex items-center justify-center gap-1.5 cursor-pointer shadow-xs"
                  >
                    <span>
                      Ghi nhận lệch ({isPrivate ? '•••••• ₫' : formatCurrency(Math.abs(cycleReconcileStats.discrepancy))})
                    </span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1.5 text-center">
                    Tạo nhanh khoản chi tiêu bù lệch để cân đối sổ sách
                  </p>
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* ═══════════════════════════════════════════════════════════════════
          TAB 2: VÍ & TÀI KHOẢN (4 NGUỒN TIỀN CÓ SẴN CHO HEO & MÈO)
          ═══════════════════════════════════════════════════════════════════ */}
      {activeSubTab === 'accounts' && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 shadow-2xs space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
            <div>
              <div className="flex items-center gap-2">
                <Wallet className="w-5 h-5 text-teal-700 dark:text-teal-400" />
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  Quản Lý Ví &amp; Tài Khoản — Tách Riêng Heo 🐷 &amp; Mèo 🐱
                </h2>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                4 nguồn tiền có sẵn cho mỗi người: <strong>Tiền mặt</strong>, <strong>Thẻ</strong>, <strong>Ví điện tử</strong>, và <strong>Đang cho vay</strong>. Chỉ cần nhập số dư khi đối soát, không cần tạo thêm.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {sheetWalletsInfo && (
                <button
                  type="button"
                  onClick={handleLoadWalletsFromSheet}
                  className="px-3 py-2 text-xs font-semibold text-teal-700 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/50 hover:bg-teal-100 dark:hover:bg-teal-900/60 border border-teal-200 dark:border-teal-800 rounded-xl flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Nạp từ Sheet</span>
                </button>
              )}
              {totalRealMoney !== 0 && (
                <button
                  type="button"
                  onClick={handleResetAllWallets}
                  className="px-3 py-2 text-xs font-semibold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/60 border border-rose-200 dark:border-rose-800 rounded-xl flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Xóa về 0</span>
                </button>
              )}
              <div className="flex items-center gap-3 bg-teal-50 dark:bg-teal-950/50 border border-teal-200 dark:border-teal-800/60 px-4 py-2.5 rounded-xl text-xs">
                <span className="text-teal-800 dark:text-teal-300 font-medium">Tổng tài sản 2 người:</span>
                <strong className="text-lg font-extrabold font-mono-tabular text-teal-950 dark:text-teal-100">
                  {renderMoney(totalRealMoney)}
                </strong>
              </div>
            </div>
          </div>

          {/* Dual Columns: Heo vs Mèo (Each has exactly 4 ready-to-input fields) */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* ═══════ COLUMN HEO ═══════ */}
            <div className="border border-rose-200 dark:border-rose-900/60 rounded-2xl p-4 sm:p-6 bg-rose-50/30 dark:bg-rose-950/20 space-y-5">
              <div className="flex items-center justify-between pb-3.5 border-b border-rose-200 dark:border-rose-900/60">
                <div className="flex items-center gap-2.5">
                  <span className="text-2xl">🐷</span>
                  <div>
                    <h3 className="text-base font-extrabold text-rose-950 dark:text-rose-200">Ví &amp; Tài Khoản của Heo</h3>
                    <span className="text-xs text-rose-700 dark:text-rose-400">4 tài khoản tiền mặt &amp; ngân hàng</span>
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-xs text-rose-700 dark:text-rose-400 font-medium">Tổng tiền Heo</div>
                  <div className="text-xl font-extrabold font-mono-tabular text-rose-950 dark:text-rose-200">
                    {renderMoney(heoTotal)}
                  </div>
                </div>
              </div>

              {/* 4 Ready Inputs for Heo */}
              <div className="space-y-3.5">
                {WALLET_FIELDS.map((f) => {
                  const IconComp = f.icon;
                  return (
                    <div
                      key={f.key}
                      className="p-3 sm:p-3.5 bg-white dark:bg-slate-800/90 border border-rose-100 dark:border-rose-900/40 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3 shadow-2xs hover:border-rose-300 dark:hover:border-rose-700 transition-colors"
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <div className={`p-2 rounded-xl border shrink-0 ${f.color}`}>
                          <IconComp className="w-5 h-5" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-slate-900 dark:text-slate-100">{f.label}</div>
                          <span className="text-[11px] text-slate-500 dark:text-slate-400 font-medium block truncate">{f.desc}</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 w-full sm:w-auto shrink-0">
                        <MoneyCalculatorInput
                          value={wallets.heo[f.key] === 0 ? '' : formatNumberForSheet(wallets.heo[f.key], false, true)}
                          onChange={(_str, num) => handleWalletChange('heo', f.key, num)}
                          placeholder="0 ₫"
                          size="md"
                          theme="rose"
                          allowNegative={true}
                          isPrivate={isPrivate}
                          className="w-full sm:w-44 shrink-0"
                          inputClassName={`text-right text-sm font-extrabold text-slate-900 dark:text-slate-100 bg-slate-50/50 dark:bg-slate-800/60 ${isPrivate ? 'select-none blur-[4px] focus:blur-none transition-all' : ''}`}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* ═══════ COLUMN MÈO ═══════ */}
            <div className="border border-sky-200 dark:border-sky-900/60 rounded-2xl p-4 sm:p-6 bg-sky-50/30 dark:bg-sky-950/20 space-y-5">
              <div className="flex items-center justify-between pb-3.5 border-b border-sky-200 dark:border-sky-900/60">
                <div className="flex items-center gap-2.5">
                  <span className="text-2xl">🐱</span>
                  <div>
                    <h3 className="text-base font-extrabold text-sky-950 dark:text-sky-200">Ví &amp; Tài Khoản của Mèo</h3>
                    <span className="text-xs text-sky-700 dark:text-sky-400">4 tài khoản tiền mặt &amp; ngân hàng</span>
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-xs text-sky-700 dark:text-sky-400 font-medium">Tổng tiền Mèo</div>
                  <div className="text-xl font-extrabold font-mono-tabular text-sky-950 dark:text-sky-200">
                    {renderMoney(meoTotal)}
                  </div>
                </div>
              </div>

              {/* 4 Ready Inputs for Mèo */}
              <div className="space-y-3.5">
                {WALLET_FIELDS.map((f) => {
                  const IconComp = f.icon;
                  return (
                    <div
                      key={f.key}
                      className="p-3 sm:p-3.5 bg-white dark:bg-slate-800/90 border border-sky-100 dark:border-sky-900/40 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3 shadow-2xs hover:border-sky-300 dark:hover:border-sky-700 transition-colors"
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <div className={`p-2 rounded-xl border shrink-0 ${f.color}`}>
                          <IconComp className="w-5 h-5" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-slate-900 dark:text-slate-100">{f.label}</div>
                          <span className="text-[11px] text-slate-500 dark:text-slate-400 font-medium block truncate">{f.desc}</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 w-full sm:w-auto shrink-0">
                        <MoneyCalculatorInput
                          value={wallets.meo[f.key] === 0 ? '' : formatNumberForSheet(wallets.meo[f.key], false, true)}
                          onChange={(_str, num) => handleWalletChange('meo', f.key, num)}
                          placeholder="0 ₫"
                          size="md"
                          theme="sky"
                          allowNegative={true}
                          isPrivate={isPrivate}
                          className="w-full sm:w-44 shrink-0"
                          inputClassName={`text-right text-sm font-extrabold text-slate-900 dark:text-slate-100 bg-slate-50/50 dark:bg-slate-800/60 ${isPrivate ? 'select-none blur-[4px] focus:blur-none transition-all' : ''}`}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* ═══════════════════════════════════════════════════════════════════
          TAB 3: CHU TRÌNH BE CORP (TRỢ CẤP 2.5TR/THÁNG & SORT NGÀY GẦN NHẤT)
          ═══════════════════════════════════════════════════════════════════ */}
      {activeSubTab === 'becorp' && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 shadow-2xs space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
            <div>
              <div className="flex items-center gap-2">
                <Car className="w-5 h-5 text-amber-600 dark:text-amber-400" />
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  Chu Trình Tính BE Corp — Định Mức Trợ Cấp 2.500.000 ₫/tháng
                </h2>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Theo dõi số tiền trợ cấp BE Corp công ty cấp mỗi tháng, kiểm soát đã dùng bao nhiêu và còn lại bao nhiêu trong chu kỳ.
              </p>
            </div>

            {/* Presets */}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  const c = getBillingCycleRange(activeReconcileMonth, 26, 25);
                  setBeStartDate(c.startDate);
                  setBeEndDate(c.endDate);
                }}
                className="px-2.5 py-1.5 text-xs font-bold bg-amber-100 dark:bg-amber-950/60 text-amber-900 dark:text-amber-200 rounded-lg border border-amber-300 dark:border-amber-800 hover:bg-amber-200 dark:hover:bg-amber-900/60 transition-colors cursor-pointer"
              >
                Chu kỳ ({beCycle.displayLabel})
              </button>
            </div>
          </div>

          {/* Date range inputs */}
          <div className="flex flex-wrap items-center justify-between gap-3 bg-amber-50/50 dark:bg-amber-950/30 p-3.5 rounded-xl border border-amber-200 dark:border-amber-900/60 text-xs">
            <span className="font-bold text-amber-950 dark:text-amber-200">Khoảng ngày chu kỳ BE Corp:</span>
            <div className="flex items-center gap-2 font-mono-tabular">
              <input
                type="date"
                value={beStartDate}
                onChange={(e) => setBeStartDate(e.target.value)}
                className="px-2.5 py-1.5 bg-white dark:bg-slate-800 border border-amber-300 dark:border-amber-700 rounded-lg font-semibold text-slate-800 dark:text-slate-100"
              />
              <span className="text-amber-800 dark:text-amber-300 font-bold">đến</span>
              <input
                type="date"
                value={beEndDate}
                onChange={(e) => setBeEndDate(e.target.value)}
                className="px-2.5 py-1.5 bg-white dark:bg-slate-800 border border-amber-300 dark:border-amber-700 rounded-lg font-semibold text-slate-800 dark:text-slate-100"
              />
            </div>
          </div>

          {/* 3 KPI Cards: Trợ cấp 2.5tr, Đã dùng, Còn lại */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {/* Card 1: Định mức trợ cấp */}
            <div className="p-4 bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-xl flex flex-col justify-between">
              <div>
                <div className="text-xs text-slate-600 dark:text-slate-400 font-medium flex items-center justify-between">
                  <span>Trợ cấp BE Corp / tháng</span>
                  <button
                    type="button"
                    onClick={() => setIsEditingSubsidy((prev) => !prev)}
                    className="text-[11px] text-amber-700 dark:text-amber-400 hover:underline font-bold"
                  >
                    {isEditingSubsidy ? 'Hủy' : 'Đổi mức'}
                  </button>
                </div>
                {isEditingSubsidy ? (
                  <div className="flex items-center gap-1.5 mt-2">
                    <input
                      type="number"
                      step="100000"
                      value={tempSubsidy}
                      onChange={(e) => setTempSubsidy(Number(e.target.value))}
                      className="w-full px-2 py-1 text-sm font-bold border border-amber-400 dark:border-amber-600 rounded bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                    />
                    <button
                      type="button"
                      onClick={handleSaveSubsidy}
                      className="px-2 py-1 bg-amber-600 text-white text-xs font-bold rounded"
                    >
                      Lưu
                    </button>
                  </div>
                ) : (
                  <div className="text-xl font-extrabold font-mono-tabular text-slate-900 dark:text-slate-100 mt-2">
                    {renderMoney(beSubsidyQuota)}
                  </div>
                )}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-2">
                Hạn mức công ty cấp định kỳ
              </div>
            </div>

            {/* Card 2: Đã dùng trong chu kỳ */}
            <div className="p-4 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/50 rounded-xl flex flex-col justify-between">
              <div>
                <div className="text-xs text-amber-800 dark:text-amber-300 font-medium">Đã dùng trong chu kỳ</div>
                <div className="text-xl font-extrabold font-mono-tabular text-amber-950 dark:text-amber-100 mt-2">
                  {renderMoney(beCorpCycleStats.totalBeCorp)}
                </div>
              </div>
              <div className="text-[11px] text-amber-800 dark:text-amber-400 mt-2 font-medium">
                {beCorpCycleStats.items.length} giao dịch phát sinh
              </div>
            </div>

            {/* Card 3: Còn lại trong chu kỳ */}
            <div className={`p-4 border rounded-xl flex flex-col justify-between ${
              beCorpCycleStats.remainingQuota >= 0
                ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800/50'
                : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800/50'
            }`}>
              <div>
                <div className={`text-xs font-medium ${
                  beCorpCycleStats.remainingQuota >= 0 ? 'text-emerald-800 dark:text-emerald-300' : 'text-rose-800 dark:text-rose-300'
                }`}>
                  {beCorpCycleStats.remainingQuota >= 0 ? 'Còn lại trong chu kỳ' : 'Vượt hạn mức trợ cấp!'}
                </div>
                <div className={`text-xl font-extrabold font-mono-tabular mt-2 ${
                  beCorpCycleStats.remainingQuota >= 0 ? 'text-emerald-950 dark:text-emerald-100' : 'text-rose-950 dark:text-rose-100'
                }`}>
                  {renderMoney(beCorpCycleStats.remainingQuota)}
                </div>
              </div>
              <div className={`text-[11px] font-bold mt-2 ${
                beCorpCycleStats.remainingQuota >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'
              }`}>
                {beCorpCycleStats.remainingQuota >= 0
                  ? `Đã dùng ${beCorpCycleStats.pctUsed.toFixed(0)}% định mức`
                  : `Vượt quá ${isPrivate ? '•••••• ₫' : formatCurrency(Math.abs(beCorpCycleStats.remainingQuota))}`}
              </div>
            </div>
          </div>

          {/* Progress Bar */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs font-medium text-slate-700 dark:text-slate-300">
              <span>Tiến độ sử dụng định mức BE Corp:</span>
              <span className="font-bold font-mono-tabular">{beCorpCycleStats.pctUsed.toFixed(1)}%</span>
            </div>
            <div className="w-full bg-slate-200 dark:bg-slate-700 rounded-full h-3 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  beCorpCycleStats.pctUsed > 100
                    ? 'bg-rose-600'
                    : beCorpCycleStats.pctUsed > 80
                    ? 'bg-amber-500'
                    : 'bg-emerald-500'
                }`}
                style={{ width: `${Math.min(100, beCorpCycleStats.pctUsed)}%` }}
              />
            </div>
          </div>

          {/* Detailed Transaction List - SORTED NEWEST TO OLDEST */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold text-slate-900 dark:text-slate-100 uppercase tracking-wider">
                Bảng chi tiết giao dịch BE Corp (Xếp từ ngày gần nhất tới xa nhất):
              </h3>
              <span className="text-xs text-slate-500 dark:text-slate-400 font-mono-tabular">
                {beCorpCycleStats.items.length} giao dịch
              </span>
            </div>

            <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xs max-h-96">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-slate-100/90 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-bold sticky top-0">
                  <tr>
                    <th className="py-2.5 px-3">Ngày</th>
                    <th className="py-2.5 px-3">Nội dung chi tiêu</th>
                    <th className="py-2.5 px-3">Danh mục</th>
                    <th className="py-2.5 px-3 text-right">Chi cá nhân (Amount)</th>
                    <th className="py-2.5 px-3 text-right text-amber-900 dark:text-amber-200 bg-amber-100/70 dark:bg-amber-950/60">Tiền ví BE Corp</th>
                    <th className="py-2.5 px-3">Ghi chú</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono-tabular">
                  {beCorpCycleStats.items.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-slate-400 dark:text-slate-500">
                        Không có giao dịch BE Corp trong chu kỳ ngày này.
                      </td>
                    </tr>
                  ) : (
                    beCorpCycleStats.items.map((item, idx) => (
                      <tr
                        key={item.id || idx}
                        onClick={() => onEditTransaction?.(item)}
                        className={`hover:bg-amber-50/60 dark:hover:bg-amber-950/40 transition-colors ${onEditTransaction ? 'cursor-pointer' : ''}`}
                        title={onEditTransaction ? 'Nhấp để chỉnh sửa giao dịch này' : undefined}
                      >
                        <td className="py-2.5 px-3 font-semibold text-slate-600 dark:text-slate-400 whitespace-nowrap">
                          {item.purchaseDate}
                        </td>
                        <td className="py-2.5 px-3 font-sans font-bold text-slate-900 dark:text-slate-100">
                          {item.purchaseItem}
                        </td>
                        <td className="py-2.5 px-3 font-sans text-slate-600 dark:text-slate-400">
                          {item.category}
                        </td>
                        <td className="py-2.5 px-3 text-right text-slate-700 dark:text-slate-300 font-semibold">
                          {renderMoney(item.amount)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-extrabold text-amber-800 dark:text-amber-300 bg-amber-50/40 dark:bg-amber-950/40">
                          {renderMoney(item.beCorp)}
                        </td>
                        <td className="py-2.5 px-3 font-sans text-[11px] text-slate-500 dark:text-slate-400">
                          {item.note || '—'}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      )}

      {/* ═══════════════════════════════════════════════════════════════════
          TAB 4: CHU KỲ SAO KÊ THẺ CREDIT (SORT NGÀY GẦN NHẤT TỚI XA NHẤT)
          ═══════════════════════════════════════════════════════════════════ */}
      {activeSubTab === 'credit' && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 shadow-2xs space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
            <div>
              <div className="flex items-center gap-2">
                <CreditCard className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  Chu Kỳ Sao Kê Thẻ Credit — 20 Tháng Trước Đến 19 Tháng Này
                </h2>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Theo dõi tổng số tiền đã cà thẻ tín dụng trong kỳ sao kê để chuẩn bị thanh toán khi ngân hàng gửi sao kê.
              </p>
            </div>

            {/* Presets */}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  const c = getBillingCycleRange(activeReconcileMonth, 20, 19);
                  setCreditStartDate(c.startDate);
                  setCreditEndDate(c.endDate);
                }}
                className="px-2.5 py-1.5 text-xs font-bold bg-indigo-100 dark:bg-indigo-950/60 text-indigo-900 dark:text-indigo-200 rounded-lg border border-indigo-300 dark:border-indigo-800 hover:bg-indigo-200 dark:hover:bg-indigo-900/60 transition-colors cursor-pointer"
              >
                Sao kê ({creditCycle.displayLabel})
              </button>
            </div>
          </div>

          {/* Date range inputs */}
          <div className="flex flex-wrap items-center justify-between gap-3 bg-indigo-50/50 dark:bg-indigo-950/30 p-3.5 rounded-xl border border-indigo-200 dark:border-indigo-900/60 text-xs">
            <span className="font-bold text-indigo-950 dark:text-indigo-200">Khoảng ngày chu kỳ sao kê Credit:</span>
            <div className="flex items-center gap-2 font-mono-tabular">
              <input
                type="date"
                value={creditStartDate}
                onChange={(e) => setCreditStartDate(e.target.value)}
                className="px-2.5 py-1.5 bg-white dark:bg-slate-800 border border-indigo-300 dark:border-indigo-700 rounded-lg font-semibold text-slate-800 dark:text-slate-100"
              />
              <span className="text-indigo-800 dark:text-indigo-300 font-bold">đến</span>
              <input
                type="date"
                value={creditEndDate}
                onChange={(e) => setCreditEndDate(e.target.value)}
                className="px-2.5 py-1.5 bg-white dark:bg-slate-800 border border-indigo-300 dark:border-indigo-700 rounded-lg font-semibold text-slate-800 dark:text-slate-100"
              />
            </div>
          </div>

          {/* KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="p-4 bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800/50 rounded-xl">
              <div className="text-xs text-indigo-800 dark:text-indigo-300 font-medium">Tổng tiền cần thanh toán sao kê Credit</div>
              <div className="text-2xl font-extrabold font-mono-tabular text-indigo-950 dark:text-indigo-100 mt-2">
                {renderMoney(creditCycleStats.totalCredit)}
              </div>
              <div className="text-[11px] text-indigo-700 dark:text-indigo-400 mt-2 font-medium">
                Tổng phát sinh quẹt thẻ tín dụng cần thanh toán trong chu kỳ ({creditStartDate} → {creditEndDate})
              </div>
            </div>

            <div className="p-4 bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-xl">
              <div className="text-xs text-slate-600 dark:text-slate-400 font-medium">Số lượng giao dịch quẹt thẻ</div>
              <div className="text-2xl font-extrabold font-mono-tabular text-slate-900 dark:text-slate-100 mt-2">
                {creditCycleStats.items.length} <span className="text-sm font-normal text-slate-500 dark:text-slate-400">giao dịch</span>
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-2">
                Trung bình ~{renderMoney(creditCycleStats.avgPerTransaction)} / giao dịch
              </div>
            </div>
          </div>

          {/* Detailed Transaction List - SORTED NEWEST TO OLDEST */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold text-slate-900 dark:text-slate-100 uppercase tracking-wider">
                Bảng chi tiết giao dịch quẹt thẻ Credit (Xếp từ ngày gần nhất tới xa nhất):
              </h3>
              <span className="text-xs text-slate-500 dark:text-slate-400 font-mono-tabular">
                {creditCycleStats.items.length} giao dịch
              </span>
            </div>

            <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xs max-h-96">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-slate-100/90 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-bold sticky top-0">
                  <tr>
                    <th className="py-2.5 px-3">Ngày</th>
                    <th className="py-2.5 px-3">Nội dung chi tiêu</th>
                    <th className="py-2.5 px-3">Danh mục</th>
                    <th className="py-2.5 px-3 text-right">Chi cá nhân (Amount)</th>
                    <th className="py-2.5 px-3 text-right text-indigo-900 dark:text-indigo-200 bg-indigo-100/70 dark:bg-indigo-950/60">Tiền quẹt thẻ Credit</th>
                    <th className="py-2.5 px-3">Ghi chú</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono-tabular">
                  {creditCycleStats.items.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-slate-400 dark:text-slate-500">
                        Không có giao dịch quẹt Credit trong khoảng ngày này.
                      </td>
                    </tr>
                  ) : (
                    creditCycleStats.items.map((item, idx) => (
                      <tr
                        key={item.id || idx}
                        onClick={() => onEditTransaction?.(item)}
                        className={`hover:bg-indigo-50/60 dark:hover:bg-indigo-950/40 transition-colors ${onEditTransaction ? 'cursor-pointer' : ''}`}
                        title={onEditTransaction ? 'Nhấp để chỉnh sửa giao dịch này' : undefined}
                      >
                        <td className="py-2.5 px-3 font-semibold text-slate-600 dark:text-slate-400 whitespace-nowrap">
                          {item.purchaseDate}
                        </td>
                        <td className="py-2.5 px-3 font-sans font-bold text-slate-900 dark:text-slate-100">
                          {item.purchaseItem}
                        </td>
                        <td className="py-2.5 px-3 font-sans text-slate-600 dark:text-slate-400">
                          {item.category}
                        </td>
                        <td className="py-2.5 px-3 text-right text-slate-700 dark:text-slate-300 font-semibold">
                          {renderMoney(item.amount)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-extrabold text-indigo-800 dark:text-indigo-300 bg-indigo-50/40 dark:bg-indigo-950/40">
                          {renderMoney(item.credit)}
                        </td>
                        <td className="py-2.5 px-3 font-sans text-[11px] text-slate-500 dark:text-slate-400">
                          {item.note || '—'}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      )}
    </div>
  );
});

ReconcileCheckTienView.displayName = 'ReconcileCheckTienView';
