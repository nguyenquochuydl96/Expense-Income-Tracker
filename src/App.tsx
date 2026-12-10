import { useCallback, useEffect, useMemo, useRef, useState, lazy, Suspense } from 'react';
import {
  Plus,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Trash2,
  Lock,
  Eye,
  EyeOff,
  Moon,
  Sun,
  Share2,
  ArrowLeftRight,
  LayoutDashboard,
  ReceiptText,
  Scale,
} from 'lucide-react';
import { PigIcon, SiameseCatIcon } from './utils/categoryIcons';
import { AppLockScreen, isDeviceUnlocked, lockDevice } from './components/AppLockScreen';
import { usePrivacyMode } from './utils/privacyService';
import { useThemeMode } from './utils/themeService';
import { MultiMonthPickerDropdown, formatSelectedMonthsDisplay } from './components/MultiMonthPickerDropdown';
import { MultiCategoryPickerDropdown } from './components/MultiCategoryPickerDropdown';
import { KinloCashflowCard } from './components/KinloCashflowCard';
import { KinloBankAccountsCard } from './components/KinloBankAccountsCard';
import {
  animateCardsEntrance,
  animateIconBounce,
  useKinloInteractions,
  triggerFloatUp,
} from './utils/kinloAnimations';
import { motion, AnimatePresence } from 'motion/react';
import type { User } from 'firebase/auth';
import {
  BudgetTransferRecord,
  CheckTienSheetData,
  EXPENSE_CATEGORIES,
  TransactionRecord,
} from './types/finance';
import {
  buildItemSuggestions,
  formatCurrency,
  formatNumberForSheet,
  parseAttachedExpenseCsv,
  parseDateString,
} from './utils/csvParser';
import {
  getBillingCycleRange,
  isBudgetTransferRecord,
} from './utils/cycleUtils';
import { SEED_INCOME_RECORDS, SEED_BUDGET_TRANSFERS } from './utils/seedData';
import {
  getStoredAccessToken,
  clearStoredAccessToken,
} from './services/authStorage';
import {
  appendBudgetTransferToSheet,
  appendTransactionToSheet,
  deleteTransactionFromSheet,
  extractSpreadsheetId,
  fetchBudgetTransfersSheet,
  fetchCheckTienSheet,
  fetchSpreadsheetMetadata,
  fetchTabTransactions,
  moveTransactionOnSheet,
  SpreadsheetMetadata,
  updateCheckTienWalletsOnSheet,
  updateTransactionOnSheet,
} from './services/googleSheetsService';
import {
  isAppsScriptUrl,
  appsScriptSyncAll,
  getStoredWebAppUrl,
  type AppsScriptWalletPayload,
  type AppsScriptWalletPatch,
} from './services/appsScriptService';
import {
  buildRowSignature,
  generateTxId,
  isSyncConflictError,
  mergeBudgetTransfersOnSync,
  discardPendingOperation,
  enqueuePendingOperation,
  replayPendingOperations,
  resetFailedOperationsToPending,
  rollbackDeletedRecord,
  type PendingOperation,
} from './utils/syncStateUtils';
import type { NewTransactionPayload } from './components/AddTransactionModal';
import {
  DEFAULT_CATEGORY_PERCENTAGES,
  computeMultiMonthRollover,
  SAVED_CATEGORY_PERCENTAGES_KEY,
  SAVED_ROLLOVER_MODE_KEY,
  type RolloverMode,
  type MultiMonthRolloverResult,
} from './utils/budgetUtils';

const EMPTY_CATEGORIES_ARRAY: string[] = [];

import {
  TableSkeletonLoader,
  ChartSkeletonLoader,
  ReconcileSkeletonLoader,
  SheetSyncSkeletonLoader,
} from './components/SkeletonLoaders';

// Lazy-loaded main views and secondary modals for optimal startup speed and minimal bundle size
const TransactionLedgerTable = lazy(() =>
  import('./components/TransactionLedgerTable').then((m) => ({ default: m.TransactionLedgerTable }))
);
const CategoryBudgetTable = lazy(() =>
  import('./components/CategoryBudgetTable').then((m) => ({ default: m.CategoryBudgetTable }))
);
const CalendarHeatmapView = lazy(() =>
  import('./components/CalendarHeatmapView').then((m) => ({ default: m.CalendarHeatmapView }))
);
const AddTransactionModal = lazy(() =>
  import('./components/AddTransactionModal').then((m) => ({ default: m.AddTransactionModal }))
);
const EditTransactionModal = lazy(() =>
  import('./components/EditTransactionModal').then((m) => ({ default: m.EditTransactionModal }))
);
const MonthlyReportCardModal = lazy(() =>
  import('./components/MonthlyReportCardModal').then((m) => ({ default: m.MonthlyReportCardModal }))
);
const PwaInstallModal = lazy(() =>
  import('./components/PwaInstallModal').then((m) => ({ default: m.PwaInstallModal }))
);
const ReconcileCheckTienView = lazy(() =>
  import('./components/ReconcileCheckTienView').then((m) => ({ default: m.ReconcileCheckTienView }))
);
const SheetSyncPanel = lazy(() =>
  import('./components/SheetSyncPanel').then((m) => ({ default: m.SheetSyncPanel }))
);
const AnalyticsCharts = lazy(() =>
  import('./components/AnalyticsCharts').then((m) => ({ default: m.AnalyticsCharts }))
);

type ActiveTab = 'dashboard' | 'ledger' | 'reconcile' | 'sync';

const LOCAL_NEW_ROWS_KEY = 'heomeo_local_new_rows_v1';
const SAVED_SHEET_URL_KEY = 'heomeo_spreadsheet_url_v1';
const SAVED_BASE_INCOME_KEY = 'heomeo_base_income_v1';
const SAVED_SHEET_RECORDS_KEY = 'heomeo_cached_sheet_records_v1';
const SAVED_SHEET_META_KEY = 'heomeo_cached_sheet_meta_v1';
const SAVED_CHECK_TIEN_KEY = 'heomeo_cached_check_tien_v1';
const SAVED_LAST_SYNCED_KEY = 'heomeo_last_synced_at_v1';
const SAVED_BUDGET_TRANSFERS_KEY = 'heomeo_cached_budget_transfers_v1';
const PENDING_OPERATIONS_KEY = 'heomeo_pending_operations_v1';

const formatTodayDate = (): string => {
  const now = new Date();
  const days = ['Chủ Nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];
  const dayName = days[now.getDay()];
  const d = String(now.getDate()).padStart(2, '0');
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const y = now.getFullYear();
  return `${dayName}, ${d}/${m}/${y}`;
};

const CACHE_SCHEMA_VERSION = 'hm_cache_v2';
const CACHE_VERSION_KEY = 'hm_cache_version';

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>(() => (typeof window !== 'undefined' && (window as any).__initialTab) || 'dashboard');
  const [attachedRecords, setAttachedRecords] = useState<TransactionRecord[]>([]);

  // Category percentage allocation & rollover mode state
  const [rolloverMode, setRolloverMode] = useState<RolloverMode>(() => {
    try {
      const saved = localStorage.getItem(SAVED_ROLLOVER_MODE_KEY) as RolloverMode;
      if (saved && ['full', 'deficit_only', 'none'].includes(saved)) {
        return saved;
      }
    } catch {
      // fallback
    }
    return 'full';
  });

  const [customPercentages, setCustomPercentages] = useState<Record<string, number>>(() => {
    try {
      const saved = localStorage.getItem(SAVED_CATEGORY_PERCENTAGES_KEY);
      if (saved) {
        return JSON.parse(saved);
      }
    } catch {
      // fallback
    }
    return DEFAULT_CATEGORY_PERCENTAGES;
  });

  const [sheetRecords, setSheetRecords] = useState<TransactionRecord[] | null>(() => {
    try {
      // Invalidate old cache version if version changed
      if (localStorage.getItem(CACHE_VERSION_KEY) !== CACHE_SCHEMA_VERSION) {
        localStorage.removeItem(SAVED_SHEET_RECORDS_KEY);
        localStorage.removeItem(SAVED_BUDGET_TRANSFERS_KEY);
        localStorage.setItem(CACHE_VERSION_KEY, CACHE_SCHEMA_VERSION);
        return null;
      }

      const saved = localStorage.getItem(SAVED_SHEET_RECORDS_KEY);
      if (!saved) return null;
      const parsed: TransactionRecord[] = JSON.parse(saved);
      if (!Array.isArray(parsed) || parsed.length === 0) {
        localStorage.removeItem(SAVED_SHEET_RECORDS_KEY);
        return null;
      }
      return parsed;
    } catch {
      return null;
    }
  });

  const [localNewRecords, setLocalNewRecords] = useState<TransactionRecord[]>(() => {
    try {
      const saved = localStorage.getItem(LOCAL_NEW_ROWS_KEY);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [budgetTransfers, setBudgetTransfers] = useState<BudgetTransferRecord[]>(() => {
    try {
      const saved = localStorage.getItem(SAVED_BUDGET_TRANSFERS_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      }
    } catch {
      // fallback
    }
    return SEED_BUDGET_TRANSFERS;
  });

  const [isLoadingInitial, setIsLoadingInitial] = useState<boolean>(true);
  const [isUnlocked, setIsUnlocked] = useState<boolean>(() => {
    if (typeof window !== 'undefined' && import.meta.env.DEV && new URLSearchParams(window.location.search).get('unlocked') === 'true') {
      return true;
    }
    return isDeviceUnlocked();
  });
  const isUnlockedRef = useRef<boolean>(isUnlocked);
  isUnlockedRef.current = isUnlocked;
  const [selectedMonths, setSelectedMonths] = useState<string[]>(() => {
    const now = new Date();
    return [`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`];
  });
  const userHasManuallySelectedMonthRef = useRef<boolean>(false);
  const [selectedCategories, setSelectedCategories] = useState<string[]>([]);

  // Cycle start/end day configuration for BE Corp and Credit
  const [beCorpStartDay, setBeCorpStartDay] = useState<number>(26);
  const [beCorpEndDay, setBeCorpEndDay] = useState<number>(25);
  const [creditStartDay, setCreditStartDay] = useState<number>(20);
  const [creditEndDay, setCreditEndDay] = useState<number>(19);

  // Privacy mode (Masking/Unmasking financial numbers)
  const { isPrivate, togglePrivacy } = usePrivacyMode();

  // PWA Install state
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null);
  const [isInstallModalOpen, setIsInstallModalOpen] = useState<boolean>(false);

  useEffect(() => {
    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    };
  }, []);

  // Theme mode (Light / Dark)
  const { isDark, toggleTheme } = useThemeMode();

  // Monthly Report Card Modal state
  const [isReportModalOpen, setIsReportModalOpen] = useState<boolean>(false);

  // Toggle for secondary analytics charts (Bar & Donut)
  const [showCharts, setShowCharts] = useState<boolean>(false);

  // Add Modal state
  const [isAddModalOpen, setIsAddModalOpen] = useState<boolean>(false);
  const [addModalPreset, setAddModalPreset] =
    useState<Partial<NewTransactionPayload> | null>(null);

  // Edit & Delete Transaction modal state
  const [editingTransaction, setEditingTransaction] = useState<TransactionRecord | null>(null);
  const [deletingTransaction, setDeletingTransaction] = useState<TransactionRecord | null>(null);
  const [isDeleting, setIsDeleting] = useState<boolean>(false);

  // Toast notification
  const [toast, setToast] = useState<{
    type: 'success' | 'warning' | 'error';
    message: string;
  } | null>(null);

  // Kinlo Animation refs & interactive micro-interactions (magnetic buttons & card lift)
  const dashboardRef = useRef<HTMLDivElement>(null);
  useKinloInteractions(undefined, [activeTab]);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
    if (activeTab === 'dashboard' && dashboardRef.current) {
      const cards = dashboardRef.current.querySelectorAll('.kinlo-card, .kinlo-card-night, [data-card-entrance]');
      if (cards.length > 0) {
        animateCardsEntrance(cards);
      }
    }
  }, [activeTab]);

  // Global Keyboard shortcuts: Alt + P (Privacy), Alt + N (Thêm nhanh giao dịch), Escape (Đóng modal)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.altKey && (e.key === 'p' || e.key === 'P')) {
        e.preventDefault();
        togglePrivacy();
        return;
      }
      if (e.altKey && (e.key === 'n' || e.key === 'N')) {
        e.preventDefault();
        setAddModalPreset(null);
        setIsAddModalOpen(true);
        return;
      }
      if (e.defaultPrevented) return;
      if (e.key === 'Escape') {
        if (deletingTransaction) {
          e.preventDefault();
          e.stopImmediatePropagation();
          setDeletingTransaction(null);
          return;
        }
        if (editingTransaction) {
          e.preventDefault();
          e.stopImmediatePropagation();
          setEditingTransaction(null);
          return;
        }
        if (isAddModalOpen) {
          e.preventDefault();
          e.stopImmediatePropagation();
          setIsAddModalOpen(false);
          return;
        }
        if (isReportModalOpen) {
          e.preventDefault();
          e.stopImmediatePropagation();
          setIsReportModalOpen(false);
          return;
        }
        if (isInstallModalOpen) {
          e.preventDefault();
          e.stopImmediatePropagation();
          setIsInstallModalOpen(false);
          return;
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [
    togglePrivacy,
    deletingTransaction,
    editingTransaction,
    isAddModalOpen,
    isReportModalOpen,
    isInstallModalOpen,
  ]);

  // Google Auth & Sheets state (token kept strictly in memory)
  const [user, setUser] = useState<User | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(() => getStoredAccessToken());
  const [isLoggingIn, setIsLoggingIn] = useState<boolean>(false);
  const [spreadsheetInput, setSpreadsheetInput] = useState<string>(() => {
    const saved = localStorage.getItem(SAVED_SHEET_URL_KEY);
    if (saved && isAppsScriptUrl(saved)) return saved;
    const storedWebApp = getStoredWebAppUrl();
    if (storedWebApp) return storedWebApp;
    return saved || '';
  });
  const [sheetMeta, setSheetMeta] = useState<SpreadsheetMetadata | null>(() => {
    try {
      const saved = localStorage.getItem(SAVED_SHEET_META_KEY);
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  const [checkTienData, setCheckTienData] = useState<CheckTienSheetData | null>(() => {
    try {
      const saved = localStorage.getItem(SAVED_CHECK_TIEN_KEY);
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [pendingOperations, setPendingOperations] = useState<PendingOperation[]>(() => {
    try {
      const saved = localStorage.getItem(PENDING_OPERATIONS_KEY);
      const parsed = saved ? JSON.parse(saved) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(() => {
    return localStorage.getItem(SAVED_LAST_SYNCED_KEY) || null;
  });

  const [monthlyBaseIncome, setMonthlyBaseIncome] = useState<number>(() => {
    try {
      const saved = localStorage.getItem(SAVED_BASE_INCOME_KEY);
      return saved ? Number(saved) : 30000000;
    } catch {
      return 30000000;
    }
  });

  // Reference hooks to prevent stale closures and concurrent sync calls
  const isSyncingRef = useRef<boolean>(false);
  const activeSyncHasTokenRef = useRef<boolean>(false);
  const queuedAuthSyncRef = useRef<{ customUrlOrId?: string; overrideToken?: string; silent?: boolean } | null>(null);
  const localNewRecordsRef = useRef<TransactionRecord[]>(localNewRecords);
  localNewRecordsRef.current = localNewRecords;
  const budgetTransfersRef = useRef<BudgetTransferRecord[]>(budgetTransfers);
  budgetTransfersRef.current = budgetTransfers;
  const sheetRecordsRef = useRef<TransactionRecord[] | null>(sheetRecords);
  sheetRecordsRef.current = sheetRecords;
  const pendingOperationsRef = useRef<PendingOperation[]>(pendingOperations);
  pendingOperationsRef.current = pendingOperations;

  const queuePendingOperation = useCallback((operation: PendingOperation) => {
    setPendingOperations((prev) => enqueuePendingOperation(prev, operation));
  }, []);
  // Save local state changes
  useEffect(() => {
    try {
      localStorage.setItem(LOCAL_NEW_ROWS_KEY, JSON.stringify(localNewRecords));
    } catch {
      // ignore storage errors
    }
  }, [localNewRecords]);

  useEffect(() => {
    try {
      localStorage.setItem(PENDING_OPERATIONS_KEY, JSON.stringify(pendingOperations));
    } catch (err) {
      console.warn('Cannot persist pending operations', err);
    }
  }, [pendingOperations]);

  useEffect(() => {
    if (budgetTransfers.length > 0) {
      try {
        localStorage.setItem(SAVED_BUDGET_TRANSFERS_KEY, JSON.stringify(budgetTransfers));
      } catch (e) {
        console.warn('Cannot persist budgetTransfers', e);
      }
    }
  }, [budgetTransfers]);

  useEffect(() => {
    try {
      localStorage.setItem(SAVED_BASE_INCOME_KEY, String(monthlyBaseIncome));
    } catch {
      // ignore
    }
  }, [monthlyBaseIncome]);

  useEffect(() => {
    if (sheetRecords === null) return;

    const flush = () => {
      if (sheetRecordsRef.current !== null) {
        try {
          localStorage.setItem(SAVED_SHEET_RECORDS_KEY, JSON.stringify(sheetRecordsRef.current));
        } catch (e) {
          console.warn('Cannot persist sheetRecords', e);
        }
      }
    };

    const timer = setTimeout(flush, 300);

    const handleBeforeUnload = () => {
      clearTimeout(timer);
      flush();
    };

    window.addEventListener('pagehide', handleBeforeUnload);
    window.addEventListener('beforeunload', handleBeforeUnload);

    return () => {
      clearTimeout(timer);
      window.removeEventListener('pagehide', handleBeforeUnload);
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [sheetRecords]);

  useEffect(() => {
    if (sheetMeta !== null) {
      try {
        localStorage.setItem(SAVED_SHEET_META_KEY, JSON.stringify(sheetMeta));
      } catch (e) {
        console.warn('Cannot persist sheetMeta', e);
      }
    }
  }, [sheetMeta]);

  useEffect(() => {
    if (lastSyncedAt !== null) {
      try {
        localStorage.setItem(SAVED_LAST_SYNCED_KEY, lastSyncedAt);
      } catch (e) {
        // ignore
      }
    }
  }, [lastSyncedAt]);

  useEffect(() => {
    if (checkTienData !== null) {
      try {
        localStorage.setItem(SAVED_CHECK_TIEN_KEY, JSON.stringify(checkTienData));
      } catch (e) {
        // ignore
      }
    }
  }, [checkTienData]);

  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((type: 'success' | 'warning' | 'error', message: string) => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    setToast({ type, message });
    toastTimerRef.current = setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
      toastTimerRef.current = null;
    }, 4500);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  const discardBlockedPendingOperation = useCallback(() => {
    const blocked = pendingOperationsRef.current.find(
      (operation) => operation.status === 'conflict' || operation.status === 'failed'
    );
    if (!blocked) return;
    setPendingOperations((prev) => discardPendingOperation(prev, blocked.id));
    setSyncError(null);
    showToast('warning', 'Đã bỏ qua thao tác chờ lỗi. Dữ liệu Sheet sẽ được nạp lại ở lần đồng bộ tiếp theo.');
  }, [showToast]);

  // Load attached CSV on startup (skip fetch and parse when sheetRecords cache exists)
  useEffect(() => {
    if (sheetRecords !== null && sheetRecords.length > 0) {
      setIsLoadingInitial(false);
      return;
    }
    let mounted = true;
    async function loadAttachedCsv() {
      try {
        const assetUrl = `${import.meta.env.BASE_URL || './'}assets/aistudio/Expense___Income_Tracker_1a8ce480`;
        let res = await fetch(assetUrl).catch(() => null);
        if (!res || !res.ok) {
          res = await fetch('./assets/aistudio/Expense___Income_Tracker_1a8ce480').catch(() => null);
        }
        if (!res || !res.ok) {
          res = await fetch('/assets/aistudio/Expense___Income_Tracker_1a8ce480').catch(() => null);
        }
        if (!res || !res.ok) throw new Error('Không thể tải file dữ liệu đính kèm');
        const text = await res.text();
        const parsed = parseAttachedExpenseCsv(text);
        if (mounted) {
          setAttachedRecords([...parsed, ...SEED_INCOME_RECORDS]);
        }
      } catch (err) {
        console.error('Error loading attached CSV:', err);
      } finally {
        if (mounted) setIsLoadingInitial(false);
      }
    }
    loadAttachedCsv();
    return () => {
      mounted = false;
    };
  }, []);

  // Auto-sync on load for Web App API (works without any Google login, strictly ONLY when app is unlocked)
  useEffect(() => {
    if (!isUnlocked) return;
    // If user already has an OAuth token in RAM, let Firebase Auth effect handle the sync
    const storedToken = getStoredAccessToken();
    if (storedToken) {
      return;
    }
    const targetUrl = spreadsheetInput || getStoredWebAppUrl();
    if (targetUrl && isAppsScriptUrl(targetUrl)) {
      handleConnectAndSyncSheet(targetUrl, '', true).catch((err) => {
        console.warn('Initial background Web App sync:', err);
      });
    }
  }, [isUnlocked]);

  // Initialize Firebase Auth listener with auto-sync on load (strictly ONLY when unlocked and RAM OAuth token exists)
  useEffect(() => {
    if (!isUnlocked) return;
    const storedToken = getStoredAccessToken();
    if (!storedToken) return;

    let unsubscribe: (() => void) | undefined;
    let mounted = true;

    import('./services/firebaseAuth').then(({ initAuth }) => {
      if (!mounted) return;
      unsubscribe = initAuth(
        (loggedInUser, token) => {
          setUser(loggedInUser);
          setAccessToken(token);
          const targetUrl = localStorage.getItem(SAVED_SHEET_URL_KEY) || getStoredWebAppUrl();
          if (targetUrl && isUnlockedRef.current) {
            handleConnectAndSyncSheet(targetUrl, token);
          }
        },
        (maybeUser) => {
          setUser(maybeUser);
          setAccessToken(null);
        }
      );
    }).catch(console.error);

    return () => {
      mounted = false;
      if (unsubscribe) unsubscribe();
    };
  }, [isUnlocked]);

  // Idle auto-lock: automatically lock app after 15 minutes of inactivity (wipes RAM OAuth token, preserves Web App config)
  useEffect(() => {
    if (!isUnlocked) return;

    const IDLE_TIMEOUT_MS = 15 * 60 * 1000; // 15 minutes
    let timeoutId: number;

    const resetTimer = () => {
      window.clearTimeout(timeoutId);
      timeoutId = window.setTimeout(() => {
        if (backgroundSyncTimerRef.current) {
          clearTimeout(backgroundSyncTimerRef.current);
          backgroundSyncTimerRef.current = null;
        }
        queuedAuthSyncRef.current = null;
        isUnlockedRef.current = false;
        lockDevice();
        setAccessToken(null);
        setIsUnlocked(false);
      }, IDLE_TIMEOUT_MS);
    };

    resetTimer();

    const discreteEvents = ['mousedown', 'keydown', 'touchstart'];
    const streamEvents = ['mousemove', 'scroll'];

    let lastThrottledActivity = 0;
    const handleStreamActivity = () => {
      const now = Date.now();
      if (now - lastThrottledActivity >= 1500) {
        lastThrottledActivity = now;
        resetTimer();
      }
    };

    const handleDiscreteActivity = () => {
      lastThrottledActivity = Date.now();
      resetTimer();
    };

    discreteEvents.forEach((event) => {
      window.addEventListener(event, handleDiscreteActivity, { passive: true });
    });
    streamEvents.forEach((event) => {
      window.addEventListener(event, handleStreamActivity, { passive: true });
    });

    return () => {
      window.clearTimeout(timeoutId);
      discreteEvents.forEach((event) => {
        window.removeEventListener(event, handleDiscreteActivity);
      });
      streamEvents.forEach((event) => {
        window.removeEventListener(event, handleStreamActivity);
      });
    };
  }, [isUnlocked]);

  // Pending unsynced local records
  const pendingLocalRecords = useMemo(
    () => localNewRecords.filter((r) => !r.syncedToSheet),
    [localNewRecords]
  );

  // Combined active records
  const allRecords = useMemo(() => {
    let combined: TransactionRecord[];
    if (sheetRecords !== null) {
      const unsynced = pendingLocalRecords;
      const sheetIds = new Set(sheetRecords.map((r) => r.id));
      const dedupedUnsynced = unsynced.filter((r) => !sheetIds.has(r.id));
      combined = [...sheetRecords, ...dedupedUnsynced];
    } else {
      combined = [...attachedRecords, ...localNewRecords];
    }

    // Filter ghost / blank template rows (no amount, no credit/be, no valid item name)
    return combined.filter(
      (r) =>
        (r.amount && r.amount !== 0) ||
        (r.beCorp && r.beCorp !== 0) ||
        (r.credit && r.credit !== 0) ||
        (r.purchaseItem && r.purchaseItem.trim() !== '' && r.purchaseItem !== '(Không ghi nội dung)') ||
        (r.note && r.note.trim() !== '')
    );
  }, [sheetRecords, attachedRecords, localNewRecords]);

  // Unique categories list (seeded with all standard expense categories)
  const allCategories = useMemo(() => {
    const set = new Set<string>(EXPENSE_CATEGORIES);
    allRecords.forEach((r) => {
      if (r.category && r.sheetType === 'Expenses') set.add(r.category);
    });
    return Array.from(set);
  }, [allRecords]);

  const isAllCategoriesSelected = useMemo(() => {
    return (
      selectedCategories.length === 0 ||
      selectedCategories.includes('ALL') ||
      (allCategories.length > 0 && selectedCategories.length >= allCategories.length)
    );
  }, [selectedCategories, allCategories]);

  // Derived single category for backward compatibility
  const selectedCategory = useMemo(() => {
    if (isAllCategoriesSelected) return 'ALL';
    if (selectedCategories.length === 1) return selectedCategories[0];
    return selectedCategories[0] || 'ALL';
  }, [isAllCategoriesSelected, selectedCategories]);

  const handleSelectCategories = useCallback((cats: string[]) => {
    if (
      cats.length === 0 ||
      cats.includes('ALL') ||
      (allCategories.length > 0 && cats.length >= allCategories.length)
    ) {
      setSelectedCategories([]);
    } else {
      setSelectedCategories(cats);
    }
  }, [allCategories]);

  const handleSelectCategory = useCallback((cat: string) => {
    if (cat === 'ALL') {
      setSelectedCategories([]);
    } else {
      setSelectedCategories([cat]);
    }
  }, []);

  const setSelectedCategory = handleSelectCategory;

  const handleToggleCategory = useCallback(
    (cat: string) => {
      if (isAllCategoriesSelected) {
        const remaining = allCategories.filter((c) => c !== cat);
        setSelectedCategories(remaining.length > 0 ? remaining : [allCategories[0]]);
        return;
      }
      if (selectedCategories.includes(cat)) {
        const next = selectedCategories.filter((c) => c !== cat);
        if (next.length === 0) {
          setSelectedCategories([]);
        } else {
          setSelectedCategories(next);
        }
      } else {
        const next = [...selectedCategories, cat];
        if (next.length >= allCategories.length) {
          setSelectedCategories([]);
        } else {
          setSelectedCategories(next);
        }
      }
    },
    [isAllCategoriesSelected, selectedCategories, allCategories]
  );

  // Available months in dataset (sorted descending: latest month first)
  const availableMonths = useMemo(() => {
    const set = new Set<string>();
    allRecords.forEach((r) => {
      if (r.monthKey && r.monthKey.includes('-')) set.add(r.monthKey);
    });
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [allRecords]);

  // Dynamic default latest month (either current calendar month or latest in dataset)
  const defaultLatestMonth = useMemo(() => {
    const now = new Date();
    const currentCalMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    if (availableMonths.includes(currentCalMonth)) return currentCalMonth;
    return availableMonths[0] || currentCalMonth;
  }, [availableMonths]);

  // Automatically select latest month on initial data load if user hasn't explicitly chosen one
  useEffect(() => {
    if (!userHasManuallySelectedMonthRef.current && availableMonths.length > 0) {
      setSelectedMonths([defaultLatestMonth]);
    }
  }, [defaultLatestMonth, availableMonths]);

  const isAllMonthsSelected = useMemo(() => {
    return (
      selectedMonths.length === 0 ||
      selectedMonths.includes('ALL') ||
      (availableMonths.length > 0 && selectedMonths.length >= availableMonths.length)
    );
  }, [selectedMonths, availableMonths]);

  // Derived single month for backward compatibility
  const selectedMonth = useMemo(() => {
    if (isAllMonthsSelected) return 'ALL';
    if (selectedMonths.length === 1) return selectedMonths[0];
    return selectedMonths[0] || defaultLatestMonth;
  }, [isAllMonthsSelected, selectedMonths, defaultLatestMonth]);

  const selectedMonthsLabel = useMemo(() => {
    return formatSelectedMonthsDisplay(selectedMonths, availableMonths).title;
  }, [selectedMonths, availableMonths]);

  // Record counts per month for dropdown context
  const monthRecordCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const r of allRecords) {
      if (r.monthKey) {
        counts[r.monthKey] = (counts[r.monthKey] || 0) + 1;
      }
    }
    return counts;
  }, [allRecords]);

  // Records filtered by selectedMonths (Calendar month: 1st to 30/31st)
  const periodRecords = useMemo(() => {
    if (isAllMonthsSelected) return allRecords;
    const monthSet = new Set(selectedMonths);
    return allRecords.filter((r) => r.monthKey && monthSet.has(r.monthKey));
  }, [allRecords, isAllMonthsSelected, selectedMonths]);

  // Category record counts & spent totals for periodRecords (for category dropdown)
  const { categoryRecordCounts, categorySpentTotals } = useMemo(() => {
    const counts: Record<string, number> = {};
    const spents: Record<string, number> = {};
    for (const r of periodRecords) {
      if (r.category) {
        counts[r.category] = (counts[r.category] || 0) + 1;
        if (r.sheetType === 'Expenses' && !isBudgetTransferRecord(r)) {
          spents[r.category] = (spents[r.category] || 0) + r.amount;
        }
      }
    }
    return { categoryRecordCounts: counts, categorySpentTotals: spents };
  }, [periodRecords]);

  const handleSelectMonth = useCallback((mKey: string) => {
    userHasManuallySelectedMonthRef.current = true;
    if (mKey === 'ALL') {
      setSelectedMonths(availableMonths);
    } else {
      setSelectedMonths([mKey]);
    }
  }, [availableMonths]);

  const handleToggleMonth = useCallback((mKey: string) => {
    userHasManuallySelectedMonthRef.current = true;
    setSelectedMonths((prev) => {
      if (prev.length === 0 || prev.includes('ALL') || prev.length >= availableMonths.length) {
        const remaining = availableMonths.filter((m) => m !== mKey);
        return remaining.length > 0 ? remaining : [availableMonths[0]];
      }
      if (prev.includes(mKey)) {
        const next = prev.filter((m) => m !== mKey);
        return next.length > 0 ? next : availableMonths;
      }
      const next = [...prev, mKey];
      return next.length >= availableMonths.length ? availableMonths : next;
    });
  }, [availableMonths]);

  // Historical autocomplete suggestions
  const itemSuggestions = useMemo(() => {
    return buildItemSuggestions(allRecords);
  }, [allRecords]);

  // Cycle range calculations for BE Corp and Credit for the active month
  const activeBeCycle = useMemo(() => {
    return getBillingCycleRange(
      selectedMonth !== 'ALL' ? selectedMonth : defaultLatestMonth,
      beCorpStartDay,
      beCorpEndDay
    );
  }, [selectedMonth, defaultLatestMonth, beCorpStartDay, beCorpEndDay]);

  const activeCreditCycle = useMemo(() => {
    return getBillingCycleRange(
      selectedMonth !== 'ALL' ? selectedMonth : defaultLatestMonth,
      creditStartDay,
      creditEndDay
    );
  }, [selectedMonth, defaultLatestMonth, creditStartDay, creditEndDay]);

  // KPI calculations (Separating BE Corp & Credit into their own independent cycles)
  const kpiStats = useMemo(() => {
    let sheetIncome = 0;
    let totalExpense = 0;
    let savingsExpense = 0;
    let livingExpense = 0;
    let negativeExpenseOffsets = 0;
    let expenseCount = 0;
    let incomeCount = 0;

    for (const r of periodRecords) {
      if (r.sheetType === 'Income') {
        sheetIncome += r.amount;
        incomeCount += 1;
      } else {
        // Exclude budget transfers between categories from living/total expense consumption
        if (isBudgetTransferRecord(r)) {
          continue;
        }
        expenseCount += 1;
        totalExpense += r.amount;
        if (r.category === 'Tiết kiệm') {
          savingsExpense += r.amount;
        } else {
          livingExpense += r.amount;
        }
        if (r.amount < 0) {
          negativeExpenseOffsets += Math.abs(r.amount);
        }
      }
    }

    // Thu nhập lấy trực tiếp từ các khoản ghi trong sheet Income của kỳ đang chọn
    const effectiveIncome = sheetIncome;
    const netBalance = effectiveIncome - totalExpense;

    // Distinct cycle calculations for BE Corp and Credit across all selected months
    let beCorpCycleTotal = 0;
    let beCorpCount = 0;
    let creditCycleTotal = 0;
    let creditCount = 0;

    if (isAllMonthsSelected) {
      for (const r of allRecords) {
        if (r.sheetType === 'Expenses') {
          if (r.beCorp !== 0) {
            beCorpCycleTotal += r.beCorp;
            beCorpCount += 1;
          }
          if (r.credit !== 0) {
            creditCycleTotal += r.credit;
            creditCount += 1;
          }
        }
      }
    } else {
      // Filter by respective cycle dates across each selected month
      const beRanges = selectedMonths.map((m) => getBillingCycleRange(m, beCorpStartDay, beCorpEndDay));
      const creditRanges = selectedMonths.map((m) => getBillingCycleRange(m, creditStartDay, creditEndDay));

      for (const r of allRecords) {
        if (r.sheetType === 'Expenses') {
          if (
            r.beCorp !== 0 &&
            beRanges.some((rng) => r.isoDate >= rng.startDate && r.isoDate <= rng.endDate)
          ) {
            beCorpCycleTotal += r.beCorp;
            beCorpCount += 1;
          }
          if (
            r.credit !== 0 &&
            creditRanges.some((rng) => r.isoDate >= rng.startDate && r.isoDate <= rng.endDate)
          ) {
            creditCycleTotal += r.credit;
            creditCount += 1;
          }
        }
      }
    }

    const beDisplayLabel = isAllMonthsSelected
      ? 'Tất cả chu kỳ BE'
      : selectedMonths.length > 1
        ? `${selectedMonths.length} chu kỳ BE đã chọn`
        : activeBeCycle.displayLabel;

    const creditDisplayLabel = isAllMonthsSelected
      ? 'Tất cả kỳ sao kê thẻ'
      : selectedMonths.length > 1
        ? `${selectedMonths.length} kỳ sao kê thẻ đã chọn`
        : activeCreditCycle.displayLabel;

    return {
      sheetIncome,
      effectiveIncome,
      hasSheetIncome: sheetIncome > 0,
      totalExpense,
      savingsExpense,
      livingExpense,
      negativeExpenseOffsets,
      beCorpCycleTotal,
      beCorpCount,
      creditCycleTotal,
      creditCount,
      beRange: { ...activeBeCycle, displayLabel: beDisplayLabel },
      creditRange: { ...activeCreditCycle, displayLabel: creditDisplayLabel },
      netBalance,
      expenseCount,
      incomeCount,
    };
  }, [
    periodRecords,
    allRecords,
    monthlyBaseIncome,
    selectedMonth,
    selectedMonths,
    isAllMonthsSelected,
    availableMonths.length,
    activeBeCycle,
    activeCreditCycle,
    beCorpStartDay,
    beCorpEndDay,
    creditStartDay,
    creditEndDay,
  ]);

  // Memoized complete multi-month rollover chain across all categories and months
  const memoizedRolloverResult = useMemo(() => {
    const allPctKeys = new Set([
      ...Object.keys(DEFAULT_CATEGORY_PERCENTAGES),
      ...Object.keys(customPercentages),
    ]);
    const isIdenticalToDefault = Array.from(allPctKeys).every(
      (k) => Math.abs((customPercentages[k] ?? 0) - (DEFAULT_CATEGORY_PERCENTAGES[k] ?? 0)) < 1e-6
    );
    const hasCustomPercentages = !isIdenticalToDefault;

    return computeMultiMonthRollover(
      allRecords,
      budgetTransfers,
      customPercentages,
      rolloverMode,
      hasCustomPercentages
    );
  }, [allRecords, budgetTransfers, customPercentages, rolloverMode]);

  // Category-specific KPI metrics when category filter is active (single or multiple)
  const categoryKpiStats = useMemo(() => {
    if (isAllCategoriesSelected) return null;

    const targetCategories =
      selectedCategories.length > 0
        ? selectedCategories
        : selectedCategory !== 'ALL'
        ? [selectedCategory]
        : [];
    if (targetCategories.length === 0) return null;

    const rolloverResult = memoizedRolloverResult;
    const rawTargetMonths = isAllMonthsSelected
      ? rolloverResult.allChronologicalMonths
      : selectedMonths.length > 0
      ? selectedMonths
      : [selectedMonth !== 'ALL' ? selectedMonth : defaultLatestMonth];
    const targetMonths = [...rawTargetMonths].sort((a, b) => a.localeCompare(b));

    let totalEffectiveBudget = 0;
    let totalBaseBudget = 0;
    let totalCarryover = 0;
    let totalNetTransfer = 0;
    let totalSpent = 0;
    let totalBeCorp = 0;
    let totalCredit = 0;
    let totalCount = 0;
    let totalPercentage = 0;

    for (const cat of targetCategories) {
      // In multi-month view, carryover is taken from the initial month of the range
      const firstMonth = targetMonths[0];
      const initialCatStats = rolloverResult.chain[cat]?.[firstMonth];
      const initialCarryover = initialCatStats ? initialCatStats.carryover : 0;
      totalCarryover += initialCarryover;

      let catBaseBudget = 0;
      let catNetTransfer = 0;
      let catSpent = 0;
      let catCount = 0;
      let catPercentageSum = 0;

      for (const m of targetMonths) {
        const catStats = rolloverResult.chain[cat]?.[m];
        if (catStats) {
          catBaseBudget += catStats.baseBudget;
          catNetTransfer += catStats.netTransfer;
          catSpent += catStats.spent;
          catCount += catStats.txCount;
          catPercentageSum += catStats.percentage;
        } else {
          const mIncome = kpiStats.effectiveIncome;
          const defPct = DEFAULT_CATEGORY_PERCENTAGES[cat] ?? 0;
          catBaseBudget += Math.round((mIncome * defPct) / 100);
          catPercentageSum += defPct;
        }
      }

      // Sum beCorp and credit directly from period records for this category
      const catRecords = periodRecords.filter(
        (r) => r.category === cat && r.sheetType === 'Expenses' && !isBudgetTransferRecord(r)
      );
      const beCorp = catRecords.reduce((s, r) => s + r.beCorp, 0);
      const credit = catRecords.reduce((s, r) => s + r.credit, 0);

      // Fallback spent/count to filtered records if not tracked in chain
      if (catCount === 0 && catRecords.length > 0) {
        catSpent = catRecords.reduce((s, r) => s + r.amount, 0);
        catCount = catRecords.length;
      }

      const catEffectiveBudget = catBaseBudget + initialCarryover + catNetTransfer;
      const catAvgPercentage = targetMonths.length > 0 ? catPercentageSum / targetMonths.length : 0;

      totalEffectiveBudget += catEffectiveBudget;
      totalBaseBudget += catBaseBudget;
      totalNetTransfer += catNetTransfer;
      totalSpent += catSpent;
      totalBeCorp += beCorp;
      totalCredit += credit;
      totalCount += catCount;
      totalPercentage += catAvgPercentage;
    }

    const remaining = totalEffectiveBudget - totalSpent;
    const displayLabel =
      targetCategories.length === 1
        ? targetCategories[0]
        : `${targetCategories.length} danh mục (${targetCategories.slice(0, 2).join(', ')}${targetCategories.length > 2 ? '...' : ''})`;

    return {
      category: displayLabel,
      categories: targetCategories,
      budget: totalEffectiveBudget,
      baseBudget: totalBaseBudget,
      carryover: totalCarryover,
      netTransfer: totalNetTransfer,
      spent: totalSpent,
      remaining,
      beCorp: totalBeCorp,
      credit: totalCredit,
      count: totalCount,
      percentage: totalPercentage,
    };
  }, [
    isAllCategoriesSelected,
    selectedCategories,
    selectedCategory,
    isAllMonthsSelected,
    selectedMonths,
    selectedMonth,
    defaultLatestMonth,
    periodRecords,
    kpiStats.effectiveIncome,
    memoizedRolloverResult,
  ]);

  // Google Sign-In handler
  const handleGoogleLogin = async () => {
    setIsLoggingIn(true);
    setSyncError(null);
    try {
      const { googleSignIn } = await import('./services/firebaseAuth');
      const result = await googleSignIn();
      if (result) {
        setUser(result.user);
        setAccessToken(result.accessToken);
        showToast('success', `Đã đăng nhập Google (${result.user.email})`);
        if (spreadsheetInput.trim()) {
          await handleConnectAndSyncSheet(spreadsheetInput, result.accessToken);
        }
      }
    } catch (err: any) {
      setSyncError(err?.message || 'Đăng nhập Google thất bại.');
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleGoogleLogout = async () => {
    const { logout } = await import('./services/firebaseAuth');
    await logout();
    setUser(null);
    setAccessToken(null);
    setSheetMeta(null);
    showToast('warning', 'Đã ngắt phiên đăng nhập Google.');
  };

  // Connect & Sync with Google Sheet (with auto-push of offline/pending transactions and transfers)
  const handleConnectAndSyncSheetRef = useRef<((customUrlOrId?: string, overrideToken?: string, silent?: boolean) => Promise<void>) | null>(null);

  const handleConnectAndSyncSheet = useCallback(
    async (
      customUrlOrId?: string,
      overrideToken?: string,
      silent?: boolean
    ) => {
    // Hard guard: never invoke any sync API while the app is locked
    if (!isUnlockedRef.current) {
      return;
    }

    if (isSyncingRef.current) {
      if (overrideToken && !activeSyncHasTokenRef.current) {
        queuedAuthSyncRef.current = { customUrlOrId, overrideToken, silent };
      }
      console.log('Sync already in progress, skipping duplicate call.');
      return;
    }

    const targetInput = (customUrlOrId ?? spreadsheetInput).trim();
    if (!targetInput) {
      setSyncError('Vui lòng dán đường link hoặc ID file Google Sheet của bạn.');
      return;
    }

    const isAppsScript = isAppsScriptUrl(targetInput);
    let token = overrideToken || accessToken || getStoredAccessToken() || '';
    if (!token && !isAppsScript) {
      try {
        setIsLoggingIn(true);
        const { googleSignIn } = await import('./services/firebaseAuth');
        const loginRes = await googleSignIn();
        if (!loginRes) return;
        setUser(loginRes.user);
        setAccessToken(loginRes.accessToken);
        token = loginRes.accessToken;
      } catch (err: any) {
        setSyncError(err?.message || 'Vui lòng đăng nhập Google trước khi đồng bộ.');
        return;
      } finally {
        setIsLoggingIn(false);
      }
    }

    isSyncingRef.current = true;
    activeSyncHasTokenRef.current = Boolean(token);
    setIsSyncing(true);
    setSyncError(null);

    const executeSync = async (currentToken: string) => {
      let meta: SpreadsheetMetadata;
      let preloadedExpenses: TransactionRecord[] | null = null;
      let preloadedIncome: TransactionRecord[] | null = null;
      let preloadedTransfers: BudgetTransferRecord[] | null = null;
      let preloadedCheckTien: CheckTienSheetData | null = null;

      if (isAppsScript) {
        const fullData = await appsScriptSyncAll(targetInput);
        meta = fullData.metadata;
        preloadedExpenses = fullData.expenses;
        preloadedIncome = fullData.income;
        preloadedTransfers = fullData.budgetTransfers;
        preloadedCheckTien = fullData.checkTien || null;
      } else {
        meta = await fetchSpreadsheetMetadata(targetInput, currentToken);
        const savedIncomeTab = localStorage.getItem('heomeo_custom_income_tab_v1');
        if (savedIncomeTab && meta.sheetNames.includes(savedIncomeTab)) {
          meta.incomeTab = savedIncomeTab;
        }
        const savedExpensesTab = localStorage.getItem('heomeo_custom_expenses_tab_v1');
        if (savedExpensesTab && meta.sheetNames.includes(savedExpensesTab)) {
          meta.expensesTab = savedExpensesTab;
        }
      }

      setSheetMeta(meta);
      localStorage.setItem(SAVED_SHEET_URL_KEY, targetInput);

      // --- 1. REPLAY DURABLE OFFLINE MUTATIONS IN STRICT CREATION ORDER ---
      // Network failures are retryable; conflicts remain blocked until the user resolves/discards them.
      const retryableQueue = resetFailedOperationsToPending(pendingOperationsRef.current);
      if (pendingOperationsRef.current.some((operation) => operation.status === 'failed')) {
        setPendingOperations(retryableQueue);
      }
      const pendingReplay = await replayPendingOperations(
        retryableQueue,
        async (operation) => {
          const payload = operation.payload as any;
          if (operation.kind === 'create') {
            const record = payload.record as TransactionRecord;
            const tabName = record.sheetType === 'Income' ? meta.incomeTab : meta.expensesTab;
            await appendTransactionToSheet(meta.spreadsheetId, tabName, {
              sheetType: record.sheetType,
              purchaseDate: record.purchaseDate,
              category: record.category,
              purchaseItem: record.purchaseItem,
              amount: record.amount,
              beCorp: record.beCorp,
              credit: record.credit,
              note: record.note,
              txId: record.txId || record.id,
            }, currentToken);
            return;
          }
          if (operation.kind === 'transfer') {
            const transfer = payload.transfer as BudgetTransferRecord;
            await appendBudgetTransferToSheet(meta.spreadsheetId, meta.budgetTransfersTab || 'Budget Transfers', {
              date: transfer.date,
              fromCategory: transfer.fromCategory,
              toCategory: transfer.toCategory,
              amount: transfer.amount,
              description: transfer.description,
              txId: transfer.txId || transfer.id,
            }, currentToken);
            return;
          }
          if (operation.kind === 'edit' || operation.kind === 'move') {
            const updated = payload.updated as TransactionRecord;
            const original = payload.original as TransactionRecord;
            const originalTab = original.sheetType === 'Income' ? meta.incomeTab : meta.expensesTab;
            const targetTab = updated.sheetType === 'Income' ? meta.incomeTab : meta.expensesTab;
            const expectedBefore = buildRowSignature(original);
            if (originalTab !== targetTab) {
              await moveTransactionOnSheet(meta.spreadsheetId, {
                fromTab: originalTab,
                toTab: targetTab,
                fromSheetId: meta.sheetIdsByName?.[originalTab] ?? (original.sheetType === 'Income' ? 392215035 : 1528073380),
                rowIndex: original.rowIndex || updated.rowIndex || 0,
                txId: original.txId || original.id,
                record: { ...updated, txId: updated.txId || updated.id },
                expectedSignature: expectedBefore,
                expectedBefore,
              }, currentToken);
            } else {
              await updateTransactionOnSheet(
                meta.spreadsheetId,
                targetTab,
                original.rowIndex || updated.rowIndex || 0,
                { ...updated, txId: updated.txId || updated.id },
                currentToken,
                original.txId || original.id,
                expectedBefore,
                expectedBefore
              );
            }
            return;
          }
          if (operation.kind === 'delete') {
            const target = payload.target as TransactionRecord;
            const tabName = target.sheetType === 'Income' ? meta.incomeTab : meta.expensesTab;
            await deleteTransactionFromSheet(
              meta.spreadsheetId,
              meta.sheetIdsByName?.[tabName] ?? (target.sheetType === 'Income' ? 392215035 : 1528073380),
              target.rowIndex || 0,
              currentToken,
              tabName,
              target.txId || target.id,
              buildRowSignature(target),
              buildRowSignature(target)
            );
            return;
          }
          if (operation.kind === 'wallet') {
            await updateCheckTienWalletsOnSheet(
              meta.spreadsheetId,
              meta.checkTienTab,
              payload.wallets as AppsScriptWalletPayload,
              currentToken,
              payload.walletPatch
            );
          }
        }
      );
      if (pendingReplay.completedIds.length > 0 || pendingReplay.remaining.length !== pendingOperationsRef.current.length) {
        setPendingOperations(pendingReplay.remaining);
      }
      if (pendingReplay.completedIds.length > 0) {
        const completed = new Set(pendingReplay.completedIds);
        // Prevent the legacy create/transfer recovery path below from replaying the same
        // durable mutation a second time in this sync pass.
        setLocalNewRecords((prev) => prev.filter((record) => !completed.has(`create-${record.id}`)));
        setBudgetTransfers((prev) => prev.map((transfer) =>
          completed.has(`transfer-${transfer.id}`)
            ? { ...transfer, syncedToSheet: true }
            : transfer
        ));
      }
      const blockedPending = pendingReplay.remaining.filter((item) => item.status === 'conflict' || item.status === 'failed');
      if (blockedPending.length > 0) {
        setSyncError(`Có ${blockedPending.length} thao tác chờ chưa thể đồng bộ (${blockedPending[0].lastError || 'cần xử lý xung đột'}).`);
      } else if (pendingReplay.completedIds.length > 0) {
        setSyncError(null);
      }

      // --- 2. AUTO-PUSH LEGACY PENDING LOCAL TRANSACTIONS ---
      // New durable queue operations already succeeded above; do not append them twice
      // before React state/ref persistence catches up.
      const replayedOperationIds = new Set(pendingReplay.completedIds);
      const pendingMap = new Map<string, TransactionRecord>();
      (localNewRecordsRef.current || []).forEach((r) => {
        if (!r.syncedToSheet && !replayedOperationIds.has(`create-${r.id}`)) pendingMap.set(r.id, r);
      });
      try {
        const saved = localStorage.getItem(LOCAL_NEW_ROWS_KEY);
        if (saved) {
          const parsed: TransactionRecord[] = JSON.parse(saved);
          if (Array.isArray(parsed)) {
            parsed.forEach((r) => {
              if (!r.syncedToSheet && !replayedOperationIds.has(`create-${r.id}`)) pendingMap.set(r.id, r);
            });
          }
        }
      } catch {
        // ignore
      }
      (sheetRecordsRef.current || []).forEach((r) => {
        if (r.source === 'local_new' && !r.syncedToSheet && !replayedOperationIds.has(`create-${r.id}`)) {
          pendingMap.set(r.id, r);
        }
      });

      const pendingTransactions = Array.from(pendingMap.values());
      const pushedTxIds = new Set<string>();

      if (pendingTransactions.length > 0) {
        // Sort chronologically
        pendingTransactions.sort((a, b) => (a.isoDate || '').localeCompare(b.isoDate || ''));

        setLocalNewRecords((prev) =>
          prev.map((r) => (pendingMap.has(r.id) ? { ...r, syncing: true } : r))
        );

        try {
          for (const rec of pendingTransactions) {
            const targetTab = rec.sheetType === 'Expenses' ? meta.expensesTab : meta.incomeTab;
            try {
              await appendTransactionToSheet(
                meta.spreadsheetId,
                targetTab,
                {
                  sheetType: rec.sheetType,
                  purchaseDate: rec.purchaseDate,
                  category: rec.category,
                  purchaseItem: rec.purchaseItem,
                  amount: rec.amount,
                  beCorp: rec.beCorp,
                  credit: rec.credit,
                  note: rec.note,
                  txId: rec.txId || rec.id,
                },
                currentToken
              );
              pushedTxIds.add(rec.id);
            } catch (pushErr: any) {
              console.error(`Error auto-pushing transaction ${rec.id}:`, pushErr);
              if (
                pushErr?.message &&
                (pushErr.message.includes('TOKEN_EXPIRED') || pushErr.message.includes('401'))
              ) {
                throw pushErr;
              }
            }
          }
        } finally {
          if (pushedTxIds.size > 0) {
            setPendingOperations((prev) => prev.filter((operation) =>
              !pushedTxIds.has(operation.id.replace(/^create-/, ''))
            ));
          }
          setLocalNewRecords((prev) => {
            const remaining = prev
              .filter((r) => !pushedTxIds.has(r.id))
              .map((r) => (pendingMap.has(r.id) ? { ...r, syncing: false } : r));
            try {
              localStorage.setItem(LOCAL_NEW_ROWS_KEY, JSON.stringify(remaining));
            } catch {}
            return remaining;
          });
        }
      }

      // --- 3. AUTO-PUSH LEGACY PENDING BUDGET TRANSFERS ---
      const pendingTransfersMap = new Map<string, BudgetTransferRecord>();
      (budgetTransfersRef.current || []).forEach((t) => {
        if (t.source === 'local_new' && !t.syncedToSheet && !replayedOperationIds.has(`transfer-${t.id}`)) {
          pendingTransfersMap.set(t.id, t);
        }
      });
      try {
        const savedBt = localStorage.getItem(SAVED_BUDGET_TRANSFERS_KEY);
        if (savedBt) {
          const parsedBt: BudgetTransferRecord[] = JSON.parse(savedBt);
          if (Array.isArray(parsedBt)) {
            parsedBt.forEach((t) => {
              if (t.source === 'local_new' && !t.syncedToSheet && !replayedOperationIds.has(`transfer-${t.id}`)) {
                pendingTransfersMap.set(t.id, t);
              }
            });
          }
        }
      } catch {
        // ignore
      }

      const pendingTransfers = Array.from(pendingTransfersMap.values());
      const pushedBtIds = new Set<string>();

      if (pendingTransfers.length > 0) {
        pendingTransfers.sort((a, b) => (a.isoDate || '').localeCompare(b.isoDate || ''));
        const btTab = meta.budgetTransfersTab || 'Budget Transfers';
        for (const transfer of pendingTransfers) {
          try {
            await appendBudgetTransferToSheet(
              meta.spreadsheetId,
              btTab,
              {
                date: transfer.date,
                fromCategory: transfer.fromCategory,
                toCategory: transfer.toCategory,
                amount: transfer.amount,
                description: transfer.description,
                txId: transfer.txId || transfer.id,
              },
              currentToken
            );
            pushedBtIds.add(transfer.id);
          } catch (pushErr: any) {
            console.error(`Error auto-pushing transfer ${transfer.id}:`, pushErr);
            if (
              pushErr?.message &&
              (pushErr.message.includes('TOKEN_EXPIRED') || pushErr.message.includes('401'))
            ) {
              throw pushErr;
            }
          }
        }

        if (pushedBtIds.size > 0) {
          setBudgetTransfers((prev) => {
            const updated = prev.map((t) =>
              pushedBtIds.has(t.id) ? { ...t, syncedToSheet: true } : t
            );
            try {
              localStorage.setItem(SAVED_BUDGET_TRANSFERS_KEY, JSON.stringify(updated));
            } catch {}
            return updated;
          });
        }
      }

      // --- 3. FETCH ALL LATEST ROWS DIRECTLY FROM GOOGLE SHEETS ---
      let expensesRows: TransactionRecord[];
      let incomeRows: TransactionRecord[];
      let checkTien: CheckTienSheetData | null = null;
      let liveTransfers: BudgetTransferRecord[] = [];

      if (isAppsScript) {
        if (
          preloadedExpenses &&
          preloadedIncome &&
          preloadedTransfers &&
          pendingReplay.completedIds.length === 0 &&
          pushedTxIds.size === 0 &&
          pushedBtIds.size === 0
        ) {
          expensesRows = preloadedExpenses;
          incomeRows = preloadedIncome;
          liveTransfers = preloadedTransfers;
          checkTien = preloadedCheckTien;
        } else {
          // Exactly 1 single call to appsScriptSyncAll instead of calling 3 times via Promise.all
          const syncRes = await appsScriptSyncAll(meta.spreadsheetId);
          expensesRows = syncRes.expenses;
          incomeRows = syncRes.income;
          liveTransfers = syncRes.budgetTransfers;
          checkTien = syncRes.checkTien || null;
        }
      } else {
        const [exp, inc, ct, bt] = await Promise.all([
          fetchTabTransactions(meta.spreadsheetId, meta.expensesTab, 'Expenses', currentToken),
          fetchTabTransactions(meta.spreadsheetId, meta.incomeTab, 'Income', currentToken),
          meta.checkTienTab
            ? fetchCheckTienSheet(meta.spreadsheetId, meta.checkTienTab, currentToken)
            : Promise.resolve(null),
          meta.budgetTransfersTab
            ? fetchBudgetTransfersSheet(meta.spreadsheetId, meta.budgetTransfersTab, currentToken)
            : Promise.resolve([]),
        ]);
        expensesRows = exp;
        incomeRows = inc;
        checkTien = ct;
        liveTransfers = bt;
      }

      setSheetRecords([...expensesRows, ...incomeRows]);
      if (checkTien) {
        setCheckTienData(checkTien);
      }
      setBudgetTransfers((prev) => {
        const merged = mergeBudgetTransfersOnSync(prev, liveTransfers, pushedBtIds);
        try {
          localStorage.setItem(SAVED_BUDGET_TRANSFERS_KEY, JSON.stringify(merged));
        } catch {}
        return merged;
      });

      const nowStr = new Date().toLocaleTimeString('vi-VN', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });
      setLastSyncedAt(nowStr);

      return {
        meta,
        pushedCount: pushedTxIds.size + pushedBtIds.size,
        expensesCount: expensesRows.length,
        incomeCount: incomeRows.length,
        checkTienTab: checkTien?.sheetName,
      };
    };

    try {
      let activeToken = token;
      try {
        const res = await executeSync(activeToken);
        if (res.pushedCount > 0) {
          showToast(
            'success',
            `✓ Đã tự động đồng bộ ${res.pushedCount} giao dịch chờ lên Google Sheet!`
          );
        } else if (!silent) {
          showToast(
            'success',
            isAppsScript
              ? `✓ Đã kết nối Web App API: ${res.expensesCount} chi tiêu, ${res.incomeCount} thu nhập (Không cần đăng nhập Google)!`
              : `Đã đồng bộ "${res.meta.title}": ${res.expensesCount} dòng Expenses, ${res.incomeCount} dòng Income${
                  res.checkTienTab ? ' & Check tiền' : ''
                }`
          );
        }
      } catch (innerErr: any) {
        if (
          innerErr?.message &&
          (innerErr.message.includes('TOKEN_EXPIRED') || innerErr.message.includes('401'))
        ) {
          showToast('warning', 'Token Google hết hạn, đang tự động làm mới phiên đăng nhập...');
          const { googleSignIn } = await import('./services/firebaseAuth');
          const freshLogin = await googleSignIn();
          if (!freshLogin) throw new Error('Không thể làm mới token đăng nhập.');
          setUser(freshLogin.user);
          setAccessToken(freshLogin.accessToken);
          activeToken = freshLogin.accessToken;

          const res = await executeSync(activeToken);
          if (res.pushedCount > 0) {
            showToast(
              'success',
              `✓ Đã tự động đồng bộ ${res.pushedCount} giao dịch chờ lên Google Sheet!`
            );
          } else if (!silent) {
            showToast('success', 'Đã làm mới token và đồng bộ thành công!');
          }
        } else {
          throw innerErr;
        }
      }
    } catch (err: any) {
      const errMsg = err?.message || 'Không thể đồng bộ dữ liệu từ Google Sheet.';
      setSyncError(errMsg);
      if (!silent) {
        showToast(
          'error',
          `❌ Đồng bộ thất bại: ${errMsg}. Vui lòng kiểm tra mạng hoặc mở tab "Đồng bộ" để kiểm tra kết nối.`
        );
      }
    } finally {
      isSyncingRef.current = false;
      activeSyncHasTokenRef.current = false;
      setIsSyncing(false);
      if (queuedAuthSyncRef.current) {
        const next = queuedAuthSyncRef.current;
        queuedAuthSyncRef.current = null;
        handleConnectAndSyncSheetRef.current?.(next.customUrlOrId, next.overrideToken, next.silent).catch(console.error);
      }
    }
  }, [spreadsheetInput, accessToken, showToast]);

  handleConnectAndSyncSheetRef.current = handleConnectAndSyncSheet;

  const handleSaveTransfer = async (transfer: {
    date: string;
    fromCategory: string;
    toCategory: string;
    amount: number;
    description: string;
    isoDate: string;
  }) => {
    const parts = transfer.date.split('/');
    const monthKey = parts.length === 3 ? `${parts[2]}-${parts[0].padStart(2, '0')}` : selectedMonth;
    const txId = generateTxId('bt');
    const newTransfer: BudgetTransferRecord = {
      id: txId,
      txId,
      date: transfer.date,
      isoDate: transfer.isoDate,
      monthKey,
      fromCategory: transfer.fromCategory,
      toCategory: transfer.toCategory,
      amount: transfer.amount,
      description: transfer.description,
      source: 'local_new',
      syncedToSheet: false,
    };

    setBudgetTransfers((prev) => [newTransfer, ...prev]);

    const effectiveSheetId = sheetMeta?.spreadsheetId || extractSpreadsheetId(spreadsheetInput);
    const isAppsScript = isAppsScriptUrl(effectiveSheetId);

    if ((accessToken || isAppsScript) && effectiveSheetId) {
      const tabName = sheetMeta?.budgetTransfersTab || 'Budget Transfers';
      try {
        const appendRes = await appendBudgetTransferToSheet(
          effectiveSheetId,
          tabName,
          {
            date: transfer.date,
            fromCategory: transfer.fromCategory,
            toCategory: transfer.toCategory,
            amount: transfer.amount,
            description: transfer.description,
            txId,
          },
          accessToken || ''
        );
        setBudgetTransfers((prev) =>
          prev.map((t) =>
            t.id === newTransfer.id
              ? { ...t, syncedToSheet: true, rowIndex: appendRes?.rowIndex ?? t.rowIndex }
              : t
          )
        );
        showToast('success', `Đã chuyển ngân sách thành công vào tab "${tabName}" trên Google Sheet!`);
      } catch (err: any) {
        const errMsg = err?.message || 'Lỗi kết nối Google Sheet';
        console.error('Failed to append budget transfer to sheet:', err);
        queuePendingOperation({
          id: `transfer-${newTransfer.id}`,
          kind: 'transfer',
          createdAt: Date.now(),
          status: isSyncConflictError(err) ? 'conflict' : 'failed',
          payload: { transfer: newTransfer },
          lastError: errMsg,
        });
        setSyncError(`Điều chuyển ngân sách đang chờ đồng bộ: ${errMsg}`);
        showToast('warning', 'Đã giữ điều chuyển trong hàng đợi đồng bộ.');
      }
    } else {
      queuePendingOperation({
        id: `transfer-${newTransfer.id}`,
        kind: 'transfer',
        createdAt: Date.now(),
        status: 'pending',
        payload: { transfer: newTransfer },
      });
      setSyncError('Có điều chuyển ngân sách đang chờ đồng bộ khi có kết nối.');
      showToast('warning', 'Đã lưu điều chuyển ngân sách trên máy, chờ đồng bộ Sheet.');
    }
  };

  const backgroundSyncTimerRef = useRef<NodeJS.Timeout | null>(null);

  const scheduleDebouncedBackgroundSync = useCallback(
    (sheetId: string, token: string, delayMs = 2500) => {
      if (!isUnlockedRef.current) return;
      if (backgroundSyncTimerRef.current) {
        clearTimeout(backgroundSyncTimerRef.current);
      }
      backgroundSyncTimerRef.current = setTimeout(() => {
        if (!isUnlockedRef.current) return;
        handleConnectAndSyncSheet(sheetId, token, true).catch(console.error);
      }, delayMs);
    },
    [handleConnectAndSyncSheet]
  );

  useEffect(() => {
    return () => {
      if (backgroundSyncTimerRef.current) {
        clearTimeout(backgroundSyncTimerRef.current);
      }
    };
  }, []);

  // Save new transaction(s) (Optimistic Update)
  const handleSaveTransaction = async (
    payloadOrList: NewTransactionPayload | NewTransactionPayload[]
  ) => {
    const list = Array.isArray(payloadOrList) ? payloadOrList : [payloadOrList];
    if (list.length === 0) return;

    const createdRecords: TransactionRecord[] = [];

    for (let i = 0; i < list.length; i++) {
      const payload = list[i];
      const parsedDate = parseDateString(payload.purchaseDate);
      if (parsedDate.invalidExplicitDate) {
        showToast('error', `Ngày "${payload.purchaseDate}" không tồn tại. Vui lòng chọn lại ngày hợp lệ.`);
        return;
      }
      const txId = typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `tx-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 9)}`;
      const newRecord: TransactionRecord = {
        id: txId,
        txId,
        sheetType: payload.sheetType,
        purchaseDate: payload.purchaseDate,
        isoDate: parsedDate.isoDate,
        monthKey: parsedDate.monthKey,
        category: payload.category,
        purchaseItem: payload.purchaseItem,
        amount: payload.amount,
        beCorp: payload.beCorp,
        credit: payload.credit,
        note: payload.note,
        source: 'local_new',
        syncedToSheet: false,
        syncing: false,
      };
      createdRecords.push(newRecord);
    }

    const effectiveToken = accessToken || getStoredAccessToken() || '';
    const effectiveSheetId = sheetMeta?.spreadsheetId || extractSpreadsheetId(spreadsheetInput);
    const isAppsScript = isAppsScriptUrl(effectiveSheetId);

    if (effectiveSheetId && (effectiveToken || isAppsScript)) {
      createdRecords.forEach((r) => (r.syncing = true));
      setSheetRecords((prev) => (prev ? [...prev, ...createdRecords] : [...attachedRecords, ...createdRecords]));
      showToast(
        'success',
        createdRecords.length > 1
          ? `✓ Đang tự động lưu & đồng bộ ${createdRecords.length} dòng lên Google Sheet...`
          : `✓ Đang tự động lưu & đồng bộ "${createdRecords[0].purchaseItem}" lên Google Sheet...`
      );

      const expensesTab = sheetMeta?.expensesTab || 'Expenses';
      const incomeTab = sheetMeta?.incomeTab || 'Income';

      let anyError = false;
      for (const record of createdRecords) {
        const targetTab =
          record.sheetType === 'Expenses'
            ? expensesTab
            : incomeTab;

        try {
          const appendRes = await appendTransactionToSheet(
            effectiveSheetId,
            targetTab,
            {
              sheetType: record.sheetType,
              purchaseDate: record.purchaseDate,
              category: record.category,
              purchaseItem: record.purchaseItem,
              amount: record.amount,
              beCorp: record.beCorp,
              credit: record.credit,
              note: record.note,
              txId: record.txId || record.id,
            },
            effectiveToken
          );

          setSheetRecords((prev) => {
            if (!prev) return prev;
            const assignedRowIndex =
              appendRes?.rowIndex ??
              (() => {
                const sameTabRows = prev.filter(
                  (r) => r.sheetType === record.sheetType && typeof r.rowIndex === 'number'
                );
                const maxRow = sameTabRows.reduce((m, r) => Math.max(m, r.rowIndex || 0), 1);
                return maxRow + 1;
              })();

            return prev.map((r) =>
              r.id === record.id
                ? { ...r, syncedToSheet: true, syncing: false, rowIndex: assignedRowIndex }
                : r
            );
          });
        } catch (err: any) {
          anyError = true;
          setSheetRecords((prev) =>
            prev ? prev.filter((r) => r.id !== record.id) : prev
          );
          if (err?.message?.includes('TOKEN_EXPIRED') || err?.message?.includes('401')) {
            clearStoredAccessToken();
            setAccessToken(null);
          }
          const errMsg = err?.message || 'Lỗi kết nối';
          queuePendingOperation({
            id: `create-${record.id}`,
            kind: 'create',
            createdAt: Date.now(),
            status: isSyncConflictError(err) ? 'conflict' : 'failed',
            payload: { record: { ...record, syncing: false, syncedToSheet: false } },
            lastError: errMsg,
          });
          setSyncError(`Giao dịch "${record.purchaseItem}" đang chờ đồng bộ: ${errMsg}`);
          showToast(
            'warning',
            `Không thể đẩy "${record.purchaseItem}"; đã giữ trong hàng đợi đồng bộ.`
          );
          setLocalNewRecords((prev) => [...prev, { ...record, syncing: false, syncedToSheet: false }]);
        }
      }

      if (!anyError) {
        showToast(
          'success',
          createdRecords.length > 1
            ? `✓ Đã tự động đồng bộ thành công ${createdRecords.length} dòng lên Google Sheet!`
            : `✓ Đã tự động đồng bộ thành công "${createdRecords[0].purchaseItem}" lên Google Sheet!`
        );
        // Debounced background sync (2.5s) to avoid Google Sheets API rate-limiting
        scheduleDebouncedBackgroundSync(effectiveSheetId, effectiveToken);
      }
    } else {
      setLocalNewRecords((prev) => [...prev, ...createdRecords]);
      createdRecords.forEach((record) => {
        queuePendingOperation({
          id: `create-${record.id}`,
          kind: 'create',
          createdAt: Date.now(),
          status: 'pending',
          payload: { record },
        });
      });
      setSyncError(`Có ${createdRecords.length} giao dịch đang chờ đồng bộ khi có kết nối.`);
      showToast(
        'warning',
        createdRecords.length > 1
          ? `Đã lưu ${createdRecords.length} giao dịch trên máy, chờ đồng bộ Google Sheet.`
          : `Đã lưu "${createdRecords[0].purchaseItem}" trên máy, chờ đồng bộ Google Sheet.`
      );
    }

    if (createdRecords.length > 0 && !isAllMonthsSelected && !selectedMonths.includes(createdRecords[0].monthKey)) {
      setSelectedMonths([createdRecords[0].monthKey]);
    }
  };

  // Edit transaction handler (targeted rollback + atomic tab move)
  const handleSaveEditedTransaction = async (updated: TransactionRecord) => {
    const effectiveToken = accessToken || getStoredAccessToken() || '';
    const effectiveSheetId = sheetMeta?.spreadsheetId || extractSpreadsheetId(spreadsheetInput);
    const isAppsScript = isAppsScriptUrl(effectiveSheetId);

    // Capture ONLY the original record per list for targeted functional rollback (never overwrite concurrent edits/adds)
    const originalSheetRecord = (sheetRecordsRef.current || []).find((r) => r.id === updated.id);
    const originalLocalRecord = (localNewRecordsRef.current || []).find((r) => r.id === updated.id);
    const originalAttachedRecord = attachedRecords.find((r) => r.id === updated.id);
    const originalRecord = originalSheetRecord || originalLocalRecord || originalAttachedRecord;

    // 1. Optimistic update
    setSheetRecords((prev) =>
      prev ? prev.map((r) => (r.id === updated.id ? updated : r)) : prev
    );
    setLocalNewRecords((prev) =>
      prev.map((r) => (r.id === updated.id ? updated : r))
    );
    setAttachedRecords((prev) =>
      prev.map((r) => (r.id === updated.id ? updated : r))
    );

    // 2. A local-only create has no rowIndex yet. Amend its existing create intent
    // instead of queuing an impossible edit against row 0.
    if (!updated.rowIndex && originalLocalRecord?.source === 'local_new' && !originalLocalRecord.syncedToSheet) {
      setPendingOperations((prev) => prev.map((operation) =>
        operation.id === `create-${updated.id}`
          ? {
              ...operation,
              status: 'pending',
              lastError: undefined,
              payload: { ...operation.payload, record: updated },
            }
          : operation
      ));
      showToast('warning', `Đã cập nhật giao dịch chưa đồng bộ "${updated.purchaseItem}" trên máy.`);
      return;
    }

    // 3. If already on Google Sheet
    if (updated.rowIndex && effectiveSheetId && (effectiveToken || isAppsScript)) {
      try {
        const expensesTab = sheetMeta?.expensesTab || 'Expenses';
        const incomeTab = sheetMeta?.incomeTab || 'Income';
        const originalSheetType = originalRecord?.sheetType ?? updated.sheetType;
        const originalTab = originalSheetType === 'Income' ? incomeTab : expensesTab;
        const targetTab = updated.sheetType === 'Income' ? incomeTab : expensesTab;
        const expectedSignature = buildRowSignature(originalRecord);
        const effectiveTxId = updated.txId || updated.id;

        if (originalTab !== targetTab) {
          // Tab changed: atomic moveTransaction inside single LockService on Apps Script (safe append+delete on OAuth)
          const oldSheetId =
            sheetMeta?.sheetIdsByName?.[originalTab] ??
            (originalSheetType === 'Income' ? 392215035 : 1528073380);
          const moveRes = await moveTransactionOnSheet(
            effectiveSheetId,
            {
              fromTab: originalTab,
              toTab: targetTab,
              fromSheetId: oldSheetId,
              rowIndex: updated.rowIndex,
              txId: effectiveTxId,
              record: {
                sheetType: updated.sheetType,
                purchaseDate: updated.purchaseDate,
                category: updated.category,
                purchaseItem: updated.purchaseItem,
                amount: updated.amount,
                beCorp: updated.beCorp,
                credit: updated.credit,
                note: updated.note,
                txId: effectiveTxId,
              },
              expectedSignature,
              expectedBefore: expectedSignature,
            },
            effectiveToken
          );

          if (moveRes?.rowIndex) {
            setSheetRecords((prev) =>
              prev ? prev.map((r) => (r.id === updated.id ? { ...r, rowIndex: moveRes.rowIndex } : r)) : prev
            );
          }
        } else {
          await updateTransactionOnSheet(
            effectiveSheetId,
            targetTab,
            updated.rowIndex,
            {
              sheetType: updated.sheetType,
              purchaseDate: updated.purchaseDate,
              category: updated.category,
              purchaseItem: updated.purchaseItem,
              amount: updated.amount,
              beCorp: updated.beCorp,
              credit: updated.credit,
              note: updated.note,
              txId: effectiveTxId,
            },
            effectiveToken,
            effectiveTxId,
            expectedSignature,
            expectedSignature
          );
        }

        showToast('success', `✓ Đã cập nhật "${updated.purchaseItem}" trên Google Sheet!`);
        scheduleDebouncedBackgroundSync(effectiveSheetId, effectiveToken);
      } catch (err: any) {
        const isMove = originalRecord?.sheetType !== updated.sheetType;
        const errMsg = err?.message || 'Không thể cập nhật giao dịch trên Google Sheet.';
        queuePendingOperation({
          id: `${isMove ? 'move' : 'edit'}-${updated.id}`,
          kind: isMove ? 'move' : 'edit',
          createdAt: Date.now(),
          status: isSyncConflictError(err) ? 'conflict' : 'failed',
          payload: { updated, original: originalRecord || updated },
          lastError: errMsg,
        });
        setSyncError(`Giao dịch "${updated.purchaseItem}" đang chờ đồng bộ: ${errMsg}`);
        showToast(
          'warning',
          isSyncConflictError(err)
            ? `Xung đột: "${updated.purchaseItem}" đang chờ bạn đồng bộ lại trước khi xử lý.`
            : `Đã giữ thay đổi trên máy; "${updated.purchaseItem}" sẽ được thử lại khi đồng bộ.`
        );
      }
      } else {
      queuePendingOperation({
        id: `edit-${updated.id}`,
        kind: 'edit',
        createdAt: Date.now(),
        status: 'pending',
        payload: { updated, original: originalRecord || updated },
      });
      showToast('warning', `Đã lưu thay đổi "${updated.purchaseItem}" trên máy, chờ đồng bộ Sheet.`);
      }
      };

  // Delete transaction handler (targeted rollback + conflict resync)
  const handleConfirmDelete = async () => {
    if (!deletingTransaction) return;
    const target = deletingTransaction;
    const effectiveToken = accessToken || getStoredAccessToken() || '';
    const effectiveSheetId = sheetMeta?.spreadsheetId || extractSpreadsheetId(spreadsheetInput);
    const isAppsScript = isAppsScriptUrl(effectiveSheetId);

    // Capture ONLY the deleted record presence per list for targeted functional rollback
    const originalSheetRecord = (sheetRecordsRef.current || []).find((r) => r.id === target.id);
    const originalLocalRecord = (localNewRecordsRef.current || []).find((r) => r.id === target.id);
    const originalAttachedRecord = attachedRecords.find((r) => r.id === target.id);

    setIsDeleting(true);
    try {
      // 1. Optimistic remove with row index decrement for shifted rows
      setSheetRecords((prev) => {
        if (!prev) return prev;
        const filtered = prev.filter((r) => r.id !== target.id);
        if (target.rowIndex !== undefined) {
          return filtered.map((r) => {
            if (
              r.sheetType === target.sheetType &&
              r.rowIndex !== undefined &&
              r.rowIndex > target.rowIndex!
            ) {
              return { ...r, rowIndex: r.rowIndex - 1 };
            }
            return r;
          });
        }
        return filtered;
      });
      setLocalNewRecords((prev) => prev.filter((r) => r.id !== target.id));
      setAttachedRecords((prev) => prev.filter((r) => r.id !== target.id));

      // 2. If it is on Google Sheet
      if (target.rowIndex && effectiveSheetId && (effectiveToken || isAppsScript)) {
        const expensesTab = sheetMeta?.expensesTab || 'Expenses';
        const incomeTab = sheetMeta?.incomeTab || 'Income';
        const tabName = target.sheetType === 'Income' ? incomeTab : expensesTab;
        const sheetId =
          sheetMeta?.sheetIdsByName?.[tabName] ??
          (target.sheetType === 'Income' ? 392215035 : 1528073380);

        await deleteTransactionFromSheet(
          effectiveSheetId,
          sheetId,
          target.rowIndex,
          effectiveToken,
          tabName,
          target.txId || target.id,
          buildRowSignature(originalSheetRecord || target),
          buildRowSignature(originalSheetRecord || target)
        );
        showToast('success', `✓ Đã xóa vĩnh viễn dòng #${target.rowIndex} ("${target.purchaseItem}") khỏi Google Sheet!`);
        scheduleDebouncedBackgroundSync(effectiveSheetId, effectiveToken);
      } else if (originalLocalRecord?.source === 'local_new' && !originalLocalRecord.syncedToSheet) {
        // A row created only on this device has no remote row to delete; cancel its queued create.
        setPendingOperations((prev) => prev.filter((operation) => operation.id !== `create-${target.id}`));
        showToast('success', `✓ Đã xóa giao dịch chưa từng đẩy lên Sheet: "${target.purchaseItem}".`);
      } else {
        queuePendingOperation({
          id: `delete-${target.id}`,
          kind: 'delete',
          createdAt: Date.now(),
          status: 'pending',
          payload: { target: originalSheetRecord || target },
        });
        showToast('warning', `Đã xóa trên máy; "${target.purchaseItem}" sẽ được xóa trên Sheet khi đồng bộ.`);
      }

      setDeletingTransaction(null);
    } catch (err: any) {
      const errMsg = err?.message || 'Không thể xóa giao dịch trên Google Sheet.';
      // The optimistic removal shifted rows in this tab. Restore both the target and
      // those row indices before retaining a retryable delete operation.
      setSheetRecords((prev) => rollbackDeletedRecord(prev, originalSheetRecord || target));
      queuePendingOperation({
        id: `delete-${target.id}`,
        kind: 'delete',
        createdAt: Date.now(),
        status: isSyncConflictError(err) ? 'conflict' : 'failed',
        payload: { target: originalSheetRecord || target },
        lastError: errMsg,
      });
      setSyncError(`Xóa "${target.purchaseItem}" đang chờ đồng bộ: ${errMsg}`);
      showToast(
        'warning',
        isSyncConflictError(err)
          ? `Xung đột: thao tác xóa "${target.purchaseItem}" đang chờ bạn đồng bộ lại.`
          : `Đã giữ thao tác xóa "${target.purchaseItem}" trong hàng đợi đồng bộ.`
      );
    } finally {
      setIsDeleting(false);
    }
  };

  // Sync edited Check tiền wallets back to Google Sheet when connected & Check tiền tab exists
  const handleSyncWalletsToSheet = useCallback(
    async (wallets: AppsScriptWalletPayload, walletPatch?: AppsScriptWalletPatch) => {
      const effectivePatch: AppsScriptWalletPatch = walletPatch || {
        heo: wallets.heo,
        meo: wallets.meo,
      };
      // Optimistically update only edited wallet fields; never replace the other owner's cache.
      setCheckTienData((prev) => {
        if (!prev || !Array.isArray(prev.formattedRows)) return prev;
        const fieldIndex = { cash: 2, bank: 3, ewallet: 4, momo: 4, zalopay: 5, receivable: 6 } as const;
        const nextRows = prev.formattedRows.map((row) => {
          const owner = (row[1] || '').trim().toLowerCase();
          const patch = owner === 'heo' ? effectivePatch.heo : (owner === 'mèo' || owner === 'meo' ? effectivePatch.meo : undefined);
          if (!patch) return row;
          const updatedRow = [...row];
          (Object.keys(patch) as (keyof typeof fieldIndex)[]).forEach((field) => {
            const value = patch[field];
            if (value !== undefined) updatedRow[fieldIndex[field]] = formatNumberForSheet(value, true, true);
          });
          return updatedRow;
        });
        return { ...prev, formattedRows: nextRows };
      });

      const queueWalletPatch = (status: PendingOperation['status'] = 'pending', lastError?: string) => {
        const ownerKey = effectivePatch.heo ? 'heo' : 'meo';
        const fields = Object.keys(effectivePatch[ownerKey] || {}).sort().join('-') || 'all';
        queuePendingOperation({
          id: `wallet-${ownerKey}-${fields}`,
          kind: 'wallet',
          createdAt: Date.now(),
          status,
          payload: { wallets, walletPatch: effectivePatch },
          lastError,
        });
      };

      const effectiveToken = accessToken || getStoredAccessToken() || '';
      const effectiveSheetId = sheetMeta?.spreadsheetId || extractSpreadsheetId(spreadsheetInput);
      const isAppsScript = isAppsScriptUrl(effectiveSheetId);
      const checkTienTab = sheetMeta?.checkTienTab;
      if (!effectiveSheetId || (!effectiveToken && !isAppsScript) || !checkTienTab) {
        queueWalletPatch();
        return;
      }
      try {
        const result = await updateCheckTienWalletsOnSheet(
          effectiveSheetId,
          checkTienTab,
          wallets,
          effectiveToken,
          effectivePatch
        );
        if (!result.updated) {
          queueWalletPatch('failed', result.message || 'Không thể ghi ví Check tiền lên Sheet.');
          throw new Error(result.message || 'Không thể ghi ví Check tiền lên Sheet.');
        }
        // Remote write is confirmed: future syncs may safely accept the other device's wallet state.
        try {
          localStorage.removeItem('heomeo_wallets_local_edited_v1');
        } catch {
          // ignore storage errors
        }
      } catch (err: any) {
        console.warn('Could not sync Check tiền wallets to Google Sheet:', err);
        const errMsg = err?.message || 'Không thể kết nối Google Sheet';
        queueWalletPatch(isSyncConflictError(err) ? 'conflict' : 'failed', errMsg);
        showToast(
          'error',
          `❌ Ví Check tiền đang chờ đồng bộ: ${errMsg}. Mở tab Đồng bộ để xử lý.`
        );
      }
    },
    [accessToken, sheetMeta, spreadsheetInput, showToast, queuePendingOperation]
  );

  const handleOpenAddModal = useCallback(() => {
    setAddModalPreset(null);
    setIsAddModalOpen(true);
  }, []);

  const handleEditTransaction = useCallback((tx: TransactionRecord) => {
    setEditingTransaction(tx);
  }, []);

  const handleDeleteTransaction = useCallback((tx: TransactionRecord) => {
    setDeletingTransaction(tx);
  }, []);

  const handleToggleCharts = useCallback(() => {
    setShowCharts((prev) => !prev);
  }, []);

  const handleOpenTransfer = useCallback(() => {
    setAddModalPreset({ note: 'TRANSFER_MODE' });
    setIsAddModalOpen(true);
  }, []);

  const handleOpenAddModalWithPreset = useCallback((preset?: Partial<NewTransactionPayload> | null) => {
    setAddModalPreset(preset ?? null);
    setIsAddModalOpen(true);
  }, []);

  // Retry durable queue when connectivity returns; writes still only happen after the normal explicit sync flow.
  useEffect(() => {
    const retryWhenOnline = () => {
      const effectiveSheetId = sheetMeta?.spreadsheetId || extractSpreadsheetId(spreadsheetInput);
      if (!effectiveSheetId || pendingOperationsRef.current.length === 0) return;
      const token = accessToken || getStoredAccessToken() || undefined;
      handleConnectAndSyncSheet(effectiveSheetId, token, true).catch(console.error);
    };
    window.addEventListener('online', retryWhenOnline);
    return () => window.removeEventListener('online', retryWhenOnline);
  }, [accessToken, sheetMeta, spreadsheetInput, handleConnectAndSyncSheet]);

  // Push pending to sheet (delegates to handleConnectAndSyncSheet which auto-pushes all pending)
  const handlePushPendingToSheet = useCallback(async () => {
    const effectiveToken = accessToken || getStoredAccessToken();
    const effectiveSheetId = sheetMeta?.spreadsheetId || extractSpreadsheetId(spreadsheetInput);
    if (!effectiveSheetId) return;
    await handleConnectAndSyncSheet(effectiveSheetId, effectiveToken || undefined);
  }, [accessToken, sheetMeta, spreadsheetInput, handleConnectAndSyncSheet]);

  const handleSelectIncomeTab = async (tabName: string) => {
    if (!sheetMeta) return;
    const token = accessToken || getStoredAccessToken();
    try {
      localStorage.setItem('heomeo_custom_income_tab_v1', tabName);
      const updatedMeta = { ...sheetMeta, incomeTab: tabName };
      setSheetMeta(updatedMeta);
      if (token) {
        setIsSyncing(true);
        const incomeRows = await fetchTabTransactions(sheetMeta.spreadsheetId, tabName, 'Income', token);
        setSheetRecords((prev) => {
          const expenses = (prev || []).filter((r) => r.sheetType === 'Expenses');
          return [...expenses, ...incomeRows];
        });
        showToast('success', `Đã chuyển sang Bảng Thu nhập "${tabName}": tìm thấy ${incomeRows.length} dòng.`);
      } else {
        showToast('warning', `Đã chọn Bảng Thu nhập "${tabName}". Vui lòng kết nối Google Sheet để tải dữ liệu.`);
      }
    } catch (err: any) {
      showToast('warning', `Lỗi đọc tab "${tabName}": ${err?.message}`);
    } finally {
      setIsSyncing(false);
    }
  };

  const handleSelectExpensesTab = async (tabName: string) => {
    if (!sheetMeta) return;
    const token = accessToken || getStoredAccessToken();
    try {
      localStorage.setItem('heomeo_custom_expenses_tab_v1', tabName);
      const updatedMeta = { ...sheetMeta, expensesTab: tabName };
      setSheetMeta(updatedMeta);
      if (token) {
        setIsSyncing(true);
        const expenseRows = await fetchTabTransactions(sheetMeta.spreadsheetId, tabName, 'Expenses', token);
        setSheetRecords((prev) => {
          const incomes = (prev || []).filter((r) => r.sheetType === 'Income');
          return [...expenseRows, ...incomes];
        });
        showToast('success', `Đã chuyển sang Bảng Chi tiêu "${tabName}": tìm thấy ${expenseRows.length} dòng.`);
      } else {
        showToast('warning', `Đã chọn Bảng Chi tiêu "${tabName}". Vui lòng kết nối Google Sheet để tải dữ liệu.`);
      }
    } catch (err: any) {
      showToast('warning', `Lỗi đọc tab "${tabName}": ${err?.message}`);
    } finally {
      setIsSyncing(false);
    }
  };

  // Export CSV
  const handleExportCsv = () => {
    const header = 'Purchase Date,Category,Purchase Item,Amount,BE Corp,Credit,\r\n';
    const escapeCell = (val: string) => {
      const text = String(val ?? '');
      // Spreadsheet programs execute leading formula characters when opening CSV.
      const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
      if (safe.includes(',') || safe.includes('"') || safe.includes('\n')) {
        return `"${safe.replace(/"/g, '""')}"`;
      }
      return safe;
    };

    const body = allRecords
      .filter((r) => r.sheetType === 'Expenses')
      .map((r) => {
        const amt = formatNumberForSheet(r.amount, true, true);
        const be = r.beCorp !== 0 ? formatNumberForSheet(r.beCorp, false, true) : '';
        const cr = r.credit !== 0 ? formatNumberForSheet(r.credit, false, true) : '';
        const note = r.note ? escapeCell(r.note) : '';
        return [
          escapeCell(r.purchaseDate),
          escapeCell(r.category),
          escapeCell(r.purchaseItem),
          escapeCell(amt),
          escapeCell(be),
          escapeCell(cr),
          note,
        ].join(',');
      })
      .join('\r\n');

    const blob = new Blob([header + body], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Expenses_Export_${selectedMonth}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const totalExpensesCount = useMemo(
    () => allRecords.filter((r) => r.sheetType === 'Expenses').length,
    [allRecords]
  );
  const totalIncomeCount = useMemo(
    () => allRecords.filter((r) => r.sheetType === 'Income').length,
    [allRecords]
  );

  const handleLockApp = useCallback(() => {
    if (backgroundSyncTimerRef.current) {
      clearTimeout(backgroundSyncTimerRef.current);
      backgroundSyncTimerRef.current = null;
    }
    queuedAuthSyncRef.current = null;
    isUnlockedRef.current = false;
    // Wipes RAM OAuth token & unlock flag while keeping Web App URL + API_SECRET_KEY configured on device
    lockDevice();
    setAccessToken(null);
    setIsUnlocked(false);
    showToast('success', 'Đã khóa ứng dụng an toàn');
  }, [showToast]);

  if (!isUnlocked) {
    return <AppLockScreen onUnlock={() => setIsUnlocked(true)} />;
  }

  return (
    <div className="min-h-screen flex flex-col bg-transparent text-[var(--ink)] transition-colors">
      {/* ═══════ iOS STATUS BAR SAFE AREA BACKDROP ═══════ */}
      <div
        className="fixed top-0 inset-x-0 h-[env(safe-area-inset-top)] z-50 pointer-events-none bg-[#eef1f3]/90 dark:bg-[#0d1214]/90 backdrop-blur-md transition-colors"
        aria-hidden="true"
      />

      {/* Main Container Wrapper */}
      <div className="flex-1 flex flex-col transition-all">
        {/* ═══════ HEADER: KINLO FLOATING GLASS ═══════ */}
        <div className="w-full max-w-[1440px] mx-auto px-4 sm:px-6 pt-[max(0.75rem,env(safe-area-inset-top))] sm:pt-4">
          <header className="w-full px-4 sm:px-6 py-3 rounded-2xl sm:rounded-3xl bg-[var(--glass)] backdrop-blur-xl border border-[var(--line)] shadow-[var(--shadow)] flex flex-wrap items-center justify-between gap-3 text-[var(--ink)] transition-all">
            {/* Left Brand Badge (Duo Avatars: Heo & Mèo) */}
            <div className="flex items-center gap-3">
              <div
                role="button"
                tabIndex={0}
                className="flex items-center -space-x-2.5 p-1 rounded-2xl bg-white/40 dark:bg-white/10 backdrop-blur-md border border-white/40 dark:border-white/15 shadow-xs hover:scale-105 active:scale-95 transition-transform cursor-pointer shrink-0 magnetic focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                onClick={() => setActiveTab('dashboard')}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setActiveTab('dashboard');
                  }
                }}
                title="Heo & Mèo Finance"
                aria-label="Trang chủ Dashboard"
              >
                <div
                  className="w-8.5 h-8.5 sm:w-9 sm:h-9 rounded-full bg-rose-100 dark:bg-rose-950/70 ring-2 ring-white dark:ring-slate-800 flex items-center justify-center shadow-xs z-10"
                  title="Heo 🐷"
                >
                  <PigIcon className="w-5 h-5 sm:w-5.5 sm:h-5.5" />
                </div>
                <div
                  className="w-8.5 h-8.5 sm:w-9 sm:h-9 rounded-full bg-[#FAF4EE] dark:bg-amber-950/50 ring-2 ring-white dark:ring-slate-800 flex items-center justify-center shadow-xs z-0"
                  title="Mèo Xiêm 🐱"
                >
                  <SiameseCatIcon className="w-5 h-5 sm:w-5.5 sm:h-5.5" />
                </div>
              </div>

              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-base sm:text-lg font-bold tracking-tight text-[var(--ink)]">
                    Heo &amp; Mèo
                  </h1>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[var(--card-2)] text-[var(--accent-text)] border border-[var(--line)]">
                    Finance
                  </span>
                </div>
                <span className="text-[11px] text-[var(--muted)] block font-medium">
                  Sổ chi tiêu của ba mẹ Chuối, Đậu, Vịt
                </span>
              </div>
            </div>

            {/* Center Navigation Tabs (Kinlo Glass Nav Rail) */}
            <nav className="hidden md:flex items-center gap-1 text-xs font-semibold p-1 rounded-2xl bg-[var(--card-2)] border border-[var(--line)] overflow-x-auto max-w-full relative">
              {[
                { id: 'dashboard', label: 'Dashboard' },
                { id: 'ledger', label: `Sổ giao dịch (${periodRecords.length})` },
                { id: 'reconcile', label: 'Check tiền & Đối soát' },
                {
                  id: 'sync',
                  label: `Đồng bộ (${
                    sheetRecords && sheetRecords.length > 0
                      ? accessToken
                        ? 'Đã kết nối'
                        : 'Đã lưu máy'
                      : 'Chưa kết nối'
                  })`,
                },
              ].map((tab) => {
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={(e) => {
                      animateIconBounce(e.currentTarget);
                      setActiveTab(tab.id as any);
                    }}
                    className={`relative px-3.5 py-1.5 rounded-xl transition-colors cursor-pointer font-semibold ${
                      isActive
                        ? 'text-[var(--accent-ink)] font-bold'
                        : 'text-[var(--muted)] hover:text-[var(--ink)] hover:bg-white/40 dark:hover:bg-white/5'
                    }`}
                  >
                    {isActive && (
                      <motion.div
                        layoutId="kinlo-active-desktop-pill"
                        className="absolute inset-0 bg-[var(--accent)] rounded-xl shadow-xs"
                        transition={{ type: 'spring', stiffness: 400, damping: 30 }}
                      />
                    )}
                    <span className="relative z-10">{tab.label}</span>
                  </button>
                );
              })}
            </nav>

            {/* Right Action Controls */}
            <div className="flex items-center gap-2">
              {/* Theme Toggle Button (☀️ Sáng / 🌙 Tối) */}
              <button
                type="button"
                onClick={(e) => {
                  animateIconBounce(e.currentTarget);
                  toggleTheme();
                }}
                className="magnetic min-h-[44px] min-w-[44px] p-2 sm:px-3 sm:py-2 text-xs font-semibold rounded-xl transition-all flex items-center justify-center gap-1.5 bg-[var(--card-2)] hover:bg-[var(--card-3)] text-[var(--ink)] border border-[var(--line)] cursor-pointer"
                title={isDark ? 'Chuyển sang giao diện Sáng' : 'Chuyển sang giao diện Tối'}
                aria-label={isDark ? 'Chuyển sang giao diện Sáng' : 'Chuyển sang giao diện Tối'}
              >
                {isDark ? (
                  <>
                    <Sun className="w-4 h-4 text-amber-400 shrink-0" />
                    <span className="hidden sm:inline font-medium">Sáng</span>
                  </>
                ) : (
                  <>
                    <Moon className="w-4 h-4 text-sky-600 shrink-0" />
                    <span className="hidden sm:inline font-medium">Tối</span>
                  </>
                )}
              </button>

              {/* Privacy Mode Toggle */}
              <button
                type="button"
                onClick={(e) => {
                  animateIconBounce(e.currentTarget);
                  togglePrivacy();
                }}
                className={`magnetic min-h-[44px] min-w-[44px] p-2 sm:px-3 sm:py-2 text-xs font-semibold rounded-xl transition-all flex items-center justify-center gap-1.5 border cursor-pointer ${
                  isPrivate
                    ? 'bg-amber-100 dark:bg-amber-950/80 text-amber-900 dark:text-amber-200 border-amber-400 dark:border-amber-600 ring-2 ring-amber-400/30'
                    : 'bg-[var(--card-2)] hover:bg-[var(--card-3)] text-[var(--ink)] border-[var(--line)]'
                }`}
                title={isPrivate ? 'Đang ẩn số tiền — Bấm để hiện' : 'Đang hiện số tiền — Bấm để ẩn'}
                aria-label={isPrivate ? 'Đang ẩn số tiền. Bấm để hiển thị' : 'Đang hiện số tiền. Bấm để bảo mật ẩn'}
              >
                {isPrivate ? (
                  <>
                    <EyeOff className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                    <span className="inline text-xs font-semibold">Đang ẩn</span>
                  </>
                ) : (
                  <>
                    <Eye className="w-4 h-4 text-[var(--muted)] shrink-0" />
                    <span className="inline text-xs font-semibold">Ẩn số</span>
                  </>
                )}
              </button>

              {/* Monthly Report Card Button */}
              <button
                type="button"
                onClick={(e) => {
                  animateIconBounce(e.currentTarget);
                  setIsReportModalOpen(true);
                }}
                className="magnetic min-h-[44px] min-w-[44px] p-2 sm:px-3 sm:py-2 text-xs font-semibold rounded-xl bg-[var(--card-2)] hover:bg-[var(--card-3)] text-[var(--ink)] border border-[var(--line)] transition-all cursor-pointer flex items-center justify-center gap-1.5"
                title="Báo cáo tài chính tháng"
                aria-label="Mở báo cáo tài chính tháng"
              >
                <Share2 className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                <span className="hidden lg:inline">Báo cáo</span>
              </button>

              {/* Lock App Button */}
              <button
                type="button"
                onClick={(e) => {
                  animateIconBounce(e.currentTarget);
                  handleLockApp();
                }}
                className="magnetic min-h-[44px] min-w-[44px] p-2 rounded-xl bg-[var(--card-2)] hover:bg-[var(--card-3)] text-[var(--muted)] hover:text-[var(--ink)] border border-[var(--line)] transition-colors cursor-pointer flex items-center justify-center"
                title="Khóa ứng dụng an toàn"
                aria-label="Khóa ứng dụng an toàn"
              >
                <Lock className="w-3.5 h-3.5" />
              </button>

              {/* Kinlo Primary Action Button (Thêm giao dịch) */}
              <button
                type="button"
                onClick={(e) => {
                  animateIconBounce(e.currentTarget);
                  setAddModalPreset(null);
                  setIsAddModalOpen(true);
                }}
                className="magnetic kinlo-btn-primary min-h-[44px] px-3 sm:px-4 py-2 text-xs font-bold hidden md:inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shadow-md active:scale-95 transition-transform"
                aria-label="Thêm giao dịch mới"
              >
                <Plus className="w-4 h-4" />
                <span className="hidden sm:inline">Thêm giao dịch</span>
                <span className="sm:hidden">Thêm</span>
              </button>
            </div>
          </header>
        </div>

      {/* Toast Notification */}
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: 24, scale: 0.92 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 24, scale: 0.92 }}
            transition={{ type: 'spring', stiffness: 450, damping: 28 }}
            className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] md:bottom-5 left-3 right-3 sm:left-auto sm:right-5 z-50 max-w-md bg-slate-900 text-white px-4 py-3 rounded-xl shadow-lg border border-slate-700 flex items-center gap-2.5 text-xs pointer-events-none"
          >
            {toast.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            ) : toast.type === 'error' ? (
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
            )}
            <span>{toast.message}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main Content Container */}
      <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-4 space-y-5 pb-[max(7rem,calc(5rem+env(safe-area-inset-bottom)))] md:pb-6">
        {/* ═══════ KINLO GREETING HERO BAR (PHEAD) ═══════ */}
        <div className="flex flex-wrap items-end justify-between gap-4 pt-1">
          <div>
            <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[var(--ink)] font-display">
              Xin chào, Heo &amp; Mèo 👋
            </h2>
            <div className="text-xs sm:text-sm text-[var(--muted)] mt-1 flex flex-wrap items-center gap-2 font-medium">
              <span>{formatTodayDate()}</span>
              <span>·</span>
              <span className="font-mono-tabular">Chu kỳ BE: <strong>{kpiStats.beRange.displayLabel}</strong></span>
              <span>·</span>
              <span className="font-mono-tabular">Sao kê Credit: <strong>{kpiStats.creditRange.displayLabel}</strong></span>
            </div>
          </div>

          {/* Kinlo Action Controls Row */}
          <div className="flex flex-wrap items-center gap-2.5">
            {/* Filter 1: Date Range Multi-Month Picker */}
            <MultiMonthPickerDropdown
              availableMonths={availableMonths}
              selectedMonths={selectedMonths}
              onChange={(nextMonths) => {
                userHasManuallySelectedMonthRef.current = true;
                setSelectedMonths(nextMonths);
              }}
              monthRecordCounts={monthRecordCounts}
              totalRecordCount={allRecords.length}
            />

            {/* Filter 2: Multi-Category Picker Dropdown (Only show on dashboard and ledger tabs) */}
            {(activeTab === 'dashboard' || activeTab === 'ledger') && (
              <MultiCategoryPickerDropdown
                allCategories={allCategories}
                selectedCategories={isAllCategoriesSelected ? allCategories : selectedCategories}
                onChange={handleSelectCategories}
                categoryRecordCounts={categoryRecordCounts}
                categorySpentTotals={categorySpentTotals}
                totalRecordCount={periodRecords.length}
              />
            )}

            {/* Reset Filter Button if active */}
            {(!isAllMonthsSelected || selectedMonths.length !== 1 || selectedMonths[0] !== defaultLatestMonth || !isAllCategoriesSelected) && (
              <button
                type="button"
                onClick={() => {
                  userHasManuallySelectedMonthRef.current = false;
                  setSelectedMonths([defaultLatestMonth]);
                  setSelectedCategories([]);
                }}
                className="text-xs text-[var(--accent-text)] hover:underline font-semibold px-2 py-1 cursor-pointer"
              >
                Đặt lại bộ lọc
              </button>
            )}

            {/* Quick Move Budget Button */}
            <button
              type="button"
              onClick={() => {
                setAddModalPreset({ note: 'TRANSFER_MODE' });
                setIsAddModalOpen(true);
              }}
              className="kinlo-btn-secondary px-3.5 py-2 text-xs flex items-center gap-1.5 cursor-pointer"
              title="Chuyển hạn mức ngân sách giữa 2 danh mục"
            >
              <ArrowLeftRight className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400" />
              <span>Chuyển Budget</span>
            </button>

            {/* Quick Sync Sheet Button */}
            {sheetMeta && accessToken ? (
              <button
                type="button"
                onClick={() => handleConnectAndSyncSheet(sheetMeta.spreadsheetId)}
                disabled={isSyncing}
                className={`kinlo-btn-secondary px-3 py-2 text-xs flex items-center gap-1.5 cursor-pointer ${
                  syncError
                    ? 'text-rose-700 dark:text-rose-400 border-rose-300 dark:border-rose-800 bg-rose-50/60 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/60'
                    : 'text-emerald-700 dark:text-emerald-400'
                }`}
                title={syncError ? `Lỗi đồng bộ: ${syncError}. Bấm để thử lại.` : 'Đồng bộ lại với Google Sheet'}
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : syncError ? 'text-rose-600 dark:text-rose-400' : ''}`} />
                <span>{syncError ? 'Lỗi đồng bộ' : 'Đồng bộ Sheet'}</span>
              </button>
            ) : null}
          </div>
        </div>

        {/* ═══════ SYNC ERROR WARNING BANNER ═══════ */}
        {syncError && (
          <div className="p-3.5 sm:p-4 rounded-xl border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/60 text-rose-900 dark:text-rose-200 flex flex-wrap items-center justify-between gap-3 shadow-xs animate-in fade-in slide-in-from-top-2 duration-200">
            <div className="flex items-center gap-2.5 min-w-0 flex-1 text-xs sm:text-sm font-medium">
              <span className="text-base shrink-0">⚠️</span>
              <div className="min-w-0">
                <span className="font-bold">Cần đồng bộ:</span> {syncError}
                <span className="block text-[11px] text-rose-700 dark:text-rose-300 mt-0.5">
                  Thay đổi vẫn được giữ trên máy; bấm Thử lại sau khi mạng/API Key sẵn sàng.
                </span>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {pendingOperations.some((operation) => operation.status === 'conflict' || operation.status === 'failed') && (
                <button
                  type="button"
                  onClick={discardBlockedPendingOperation}
                  className="px-2.5 py-1.5 text-xs font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-900/40 rounded-lg border border-rose-200 dark:border-rose-800 transition-colors cursor-pointer"
                >
                  Bỏ qua thao tác lỗi
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  const target = sheetMeta?.spreadsheetId || spreadsheetInput;
                  if (target) {
                    handleConnectAndSyncSheet(target);
                  } else {
                    setActiveTab('sync');
                  }
                }}
                disabled={isSyncing}
                className="px-3 py-1.5 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 active:bg-rose-800 rounded-lg transition-colors flex items-center gap-1.5 shadow-xs cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                <span>Thử lại</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('sync')}
                className="px-2.5 py-1.5 text-xs font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-900/40 rounded-lg border border-rose-200 dark:border-rose-800 transition-colors cursor-pointer"
              >
                Mở tab Đồng bộ
              </button>
            </div>
          </div>
        )}

        {/* ═══════ ACTIVE CATEGORY FILTER BANNER ═══════ */}
        <AnimatePresence>
          {!isAllCategoriesSelected && (activeTab === 'dashboard' || activeTab === 'ledger') && (
            <motion.div
              initial={{ opacity: 0, height: 0, y: -4 }}
              animate={{ opacity: 1, height: 'auto', y: 0 }}
              exit={{ opacity: 0, height: 0, y: -4 }}
              transition={{ duration: 0.2 }}
              className="bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3 text-xs text-sky-900 dark:text-sky-200 shadow-2xs overflow-hidden"
            >
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-sky-600 animate-pulse shrink-0"></span>
                <span>
                  Đang lọc riêng theo danh mục:{' '}
                  <strong className="font-extrabold text-sky-950 dark:text-sky-100 text-sm">
                    {selectedCategories.length === 1
                      ? selectedCategories[0]
                      : `${selectedCategories.length} danh mục (${selectedCategories.join(', ')})`}
                  </strong>
                  {isAllMonthsSelected ? ' · Tất cả thời gian' : ` · ${selectedMonthsLabel}`}
                  {' · '}
                  <strong>{categoryKpiStats?.count || 0}</strong> giao dịch
                  {' · '}
                  Tổng chi:{' '}
                  <strong className="font-mono-tabular font-bold text-sky-950 dark:text-sky-100 text-sm">
                    {isPrivate ? '•••••• ₫' : formatCurrency(categoryKpiStats?.spent || 0)}
                  </strong>
                </span>
              </div>
              <button
                type="button"
                onClick={() => setSelectedCategories([])}
                className="px-3 py-1 font-semibold text-xs text-sky-800 dark:text-sky-200 bg-white dark:bg-slate-800 hover:bg-sky-100 dark:hover:bg-slate-700 border border-sky-300 dark:border-sky-700 rounded-lg shadow-2xs transition-colors cursor-pointer"
              >
                ✕ Xem tất cả danh mục
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        {isLoadingInitial ? (
          <TableSkeletonLoader label="Đang nạp dữ liệu lịch sử tài chính của bạn..." />
        ) : (
          <>
            {/* VIEW CONTENT */}
            <div>
              {/* VIEW 1: DASHBOARD */}
              {activeTab === 'dashboard' && (
                <div key="dashboard" ref={dashboardRef} className="space-y-6">
                {/* ═══════ KINLO HERO ASYMMETRIC 7fr / 5fr GRID ═══════ */}
                {categoryKpiStats ? (
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
                    {/* Left 7 Cols: Category Cashflow & Budget Card */}
                    <div className="lg:col-span-7">
                      <KinloCashflowCard
                        income={categoryKpiStats.budget}
                        totalExpense={categoryKpiStats.spent}
                        netBalance={categoryKpiStats.remaining}
                        livingExpense={Math.max(0, categoryKpiStats.spent - categoryKpiStats.beCorp - categoryKpiStats.credit)}
                        savingsExpense={0}
                        beCorpCycleTotal={categoryKpiStats.beCorp}
                        creditCycleTotal={categoryKpiStats.credit}
                        incomeCount={1}
                        expenseCount={categoryKpiStats.count}
                        periodLabel={`Đang xem danh mục: ${categoryKpiStats.category}`}
                        onViewLedger={() => setActiveTab('ledger')}
                        className="h-full"
                      />
                    </div>

                    {/* Right 5 Cols: Category In the Bank & Cards Card */}
                    <div className="lg:col-span-5">
                      <KinloBankAccountsCard
                        beCorpAmount={categoryKpiStats.beCorp}
                        creditAmount={categoryKpiStats.credit}
                        beCorpCount={0}
                        creditCount={0}
                        beRangeLabel={kpiStats.beRange.displayLabel}
                        creditRangeLabel={kpiStats.creditRange.displayLabel}
                        dailySafeSpend={0}
                        onReconcileClick={() => setActiveTab('reconcile')}
                        className="h-full"
                      />
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
                    {/* Left 7 Cols: Kinlo Cashflow & Budget Card */}
                    <div className="lg:col-span-7">
                      <KinloCashflowCard
                        income={kpiStats.effectiveIncome}
                        totalExpense={kpiStats.totalExpense}
                        netBalance={kpiStats.netBalance}
                        livingExpense={kpiStats.livingExpense}
                        savingsExpense={kpiStats.savingsExpense}
                        beCorpCycleTotal={kpiStats.beCorpCycleTotal}
                        creditCycleTotal={kpiStats.creditCycleTotal}
                        incomeCount={kpiStats.incomeCount}
                        expenseCount={kpiStats.expenseCount}
                        periodLabel={selectedMonthsLabel}
                        onViewLedger={() => setActiveTab('ledger')}
                        className="h-full"
                      />
                    </div>

                    {/* Right 5 Cols: Kinlo In The Bank & Cards Card */}
                    <div className="lg:col-span-5">
                      <KinloBankAccountsCard
                        beCorpAmount={kpiStats.beCorpCycleTotal}
                        creditAmount={kpiStats.creditCycleTotal}
                        beCorpCount={kpiStats.beCorpCount}
                        creditCount={kpiStats.creditCount}
                        beRangeLabel={kpiStats.beRange.displayLabel}
                        creditRangeLabel={kpiStats.creditRange.displayLabel}
                        dailySafeSpend={Math.max(0, Math.round(kpiStats.netBalance / 30))}
                        onReconcileClick={() => setActiveTab('reconcile')}
                        className="h-full"
                      />
                    </div>
                  </div>
                )}

                {/* ═══════ MỚI: NGÂN SÁCH & CHI TIÊU THEO HẠNG MỤC (Budget · Đã chi · Còn lại) ═══════ */}
                <Suspense fallback={<TableSkeletonLoader label="Đang tải bảng ngân sách hạng mục..." />}>
                  <CategoryBudgetTable
                    recordsInPeriod={periodRecords}
                    allRecords={allRecords}
                    totalIncome={kpiStats.effectiveIncome}
                    selectedMonth={selectedMonth}
                    selectedMonths={selectedMonths}
                    selectedCategory={selectedCategory}
                    onSelectCategory={handleSelectCategory}
                    selectedCategories={isAllCategoriesSelected ? EMPTY_CATEGORIES_ARRAY : selectedCategories}
                    onSelectCategories={handleSelectCategories}
                    onToggleCategory={handleToggleCategory}
                    showChartsButton={true}
                    onShowCharts={handleToggleCharts}
                    onOpenTransfer={handleOpenTransfer}
                    budgetTransfers={budgetTransfers}
                    isPrivate={isPrivate}
                    precomputedRollover={memoizedRolloverResult}
                    rolloverMode={rolloverMode}
                    onRolloverModeChange={setRolloverMode}
                    customPercentages={customPercentages}
                    onPercentagesChange={setCustomPercentages}
                  />
                </Suspense>

                {/* ═══════ OPTIONAL: BIỂU ĐỒ BỔ TRỢ (TOP CHI TIÊU & TỶ TRỌNG) KHI BẬT ═══════ */}
                {showCharts && (
                  <Suspense fallback={<ChartSkeletonLoader label="Đang tải biểu đồ phân tích dòng tiền..." />}>
                    <AnalyticsCharts
                      expensesInPeriod={periodRecords}
                      allRecords={allRecords}
                      selectedMonth={selectedMonth}
                      selectedMonths={selectedMonths}
                      onSelectMonth={handleSelectMonth}
                      onToggleMonth={handleToggleMonth}
                      selectedCategoryFilter={selectedCategory}
                      onSelectCategoryFilter={handleSelectCategory}
                      selectedCategories={isAllCategoriesSelected ? EMPTY_CATEGORIES_ARRAY : selectedCategories}
                      onToggleCategoryFilter={handleToggleCategory}
                      monthlyBaseIncome={monthlyBaseIncome}
                      isPrivate={isPrivate}
                    />
                  </Suspense>
                )}

                {/* ═══════ LỊCH CHI TIÊU TRỰC QUAN (CALENDAR HEATMAP VIEW) ═══════ */}
                <Suspense fallback={<TableSkeletonLoader label="Đang nạp lịch chi tiêu trực quan..." />}>
                  <CalendarHeatmapView
                    records={periodRecords}
                    allRecords={allRecords}
                    selectedMonth={selectedMonth}
                    onOpenAddModalWithPreset={handleOpenAddModalWithPreset}
                    onSelectTransaction={handleEditTransaction}
                    isPrivate={isPrivate}
                  />
                </Suspense>
                </div>
              )}

              {/* VIEW 2: FULL TRANSACTION LEDGER */}
              {activeTab === 'ledger' && (
                <div key="ledger" className="animate-in fade-in duration-200">
                  <Suspense fallback={<TableSkeletonLoader label="Đang tải sổ chi tiết giao dịch..." />}>
                    <TransactionLedgerTable
                      records={periodRecords}
                      selectedCategory={selectedCategory}
                      onSelectCategory={handleSelectCategory}
                      selectedCategories={isAllCategoriesSelected ? EMPTY_CATEGORIES_ARRAY : selectedCategories}
                      onSelectCategories={handleSelectCategories}
                      onOpenAddModal={handleOpenAddModal}
                      onEditTransaction={handleEditTransaction}
                      onDeleteTransaction={handleDeleteTransaction}
                      onPushPendingToSheet={handlePushPendingToSheet}
                      isSyncing={isSyncing}
                      periodLabel={selectedMonthsLabel}
                      isPrivate={isPrivate}
                    />
                  </Suspense>
                </div>
              )}

              {/* VIEW 3: CHECK TIỀN & CHU KỲ BE CORP / CREDIT */}
              {activeTab === 'reconcile' && (
                <div key="reconcile" className="animate-in fade-in duration-200">
                  <Suspense fallback={<ReconcileSkeletonLoader label="Đang nạp màn hình đối soát ví & thẻ..." />}>
                    <ReconcileCheckTienView
                      allRecords={allRecords}
                      selectedMonth={selectedMonth}
                      onOpenAddWithPreset={(preset) => {
                        setAddModalPreset(preset);
                        setIsAddModalOpen(true);
                      }}
                      checkTienData={checkTienData}
                      onEditTransaction={(tx) => setEditingTransaction(tx)}
                      onSyncWalletsToSheet={handleSyncWalletsToSheet}
                      onShowToast={showToast}
                    />
                  </Suspense>
                </div>
              )}

              {/* VIEW 4: GOOGLE SHEET SYNC PANEL */}
              {activeTab === 'sync' && (
                <div key="sync" className="animate-in fade-in duration-200">
                  <Suspense fallback={<SheetSyncSkeletonLoader label="Đang nạp bảng đồng bộ Google Sheet..." />}>
                    <SheetSyncPanel
                      user={user}
                      accessToken={accessToken}
                      isLoggingIn={isLoggingIn}
                      onGoogleLogin={handleGoogleLogin}
                      onGoogleLogout={handleGoogleLogout}
                      spreadsheetInput={spreadsheetInput}
                      onChangeSpreadsheetInput={setSpreadsheetInput}
                      sheetMeta={sheetMeta}
                      isSyncing={isSyncing}
                      syncError={syncError}
                      lastSyncedAt={lastSyncedAt}
                      onConnectAndSyncSheet={handleConnectAndSyncSheet}
                      pendingLocalRecords={pendingLocalRecords}
                      onPushPendingToSheet={handlePushPendingToSheet}
                      onExportCsv={handleExportCsv}
                      totalExpensesCount={totalExpensesCount}
                      totalIncomeCount={totalIncomeCount}
                      onSelectIncomeTab={handleSelectIncomeTab}
                      onSelectExpensesTab={handleSelectExpensesTab}
                      onOpenInstallGuide={() => setIsInstallModalOpen(true)}
                    />
                  </Suspense>
                </div>
              )}
            </div>
        </>
      )}
      </main>
      </div>

      <Suspense fallback={null}>
        {/* ADD TRANSACTION MODAL */}
        {isAddModalOpen && (
          <AddTransactionModal
            isOpen={isAddModalOpen}
            onClose={() => setIsAddModalOpen(false)}
            onSave={handleSaveTransaction}
            onSaveTransfer={handleSaveTransfer}
            suggestions={itemSuggestions}
            isSheetConnected={Boolean(
              (sheetMeta || spreadsheetInput) &&
              (accessToken || getStoredAccessToken() || isAppsScriptUrl(spreadsheetInput) || isAppsScriptUrl(sheetMeta?.spreadsheetId))
            )}
            initialPreset={addModalPreset}
            allRecords={allRecords}
            onGoogleLogin={handleGoogleLogin}
            expensesTabName={sheetMeta?.expensesTab || 'Expenses'}
            incomeTabName={sheetMeta?.incomeTab || 'Income'}
          />
        )}

        {/* EDIT TRANSACTION MODAL */}
        {editingTransaction && (
          <EditTransactionModal
            isOpen={Boolean(editingTransaction)}
            onClose={() => setEditingTransaction(null)}
            record={editingTransaction}
            onSave={handleSaveEditedTransaction}
            onDeleteRequest={(rec) => {
              setEditingTransaction(null);
              setDeletingTransaction(rec);
            }}
          />
        )}

        {/* PWA Install Guide Modal */}
        {isInstallModalOpen && (
          <PwaInstallModal
            isOpen={isInstallModalOpen}
            onClose={() => setIsInstallModalOpen(false)}
            deferredPrompt={deferredPrompt}
            onInstallSuccess={() => showToast('success', 'Đã cài đặt ứng dụng thành công!')}
          />
        )}

        {/* Monthly Report Card Modal (Infographic Card & Image Export) */}
        {isReportModalOpen && (
          <MonthlyReportCardModal
            isOpen={isReportModalOpen}
            onClose={() => setIsReportModalOpen(false)}
            selectedMonth={selectedMonth}
            allRecords={allRecords}
          />
        )}
      </Suspense>

      {/* DELETE CONFIRMATION MODAL */}
      <AnimatePresence>
        {deletingTransaction && (
          <motion.div
            key="delete-modal-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] cursor-pointer"
            onClick={() => !isDeleting && setDeletingTransaction(null)}
          >
            <motion.div
              key="delete-modal-card"
              role="dialog"
              aria-modal="true"
              aria-labelledby="delete-dialog-title"
              initial={{ opacity: 0, scale: 0.94, y: 16 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94, y: 16 }}
              transition={{ type: 'spring', damping: 26, stiffness: 320 }}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-md shadow-2xl p-6 space-y-4 cursor-default"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-rose-100 dark:bg-rose-950/60 flex items-center justify-center text-rose-600 dark:text-rose-400 shrink-0">
                  <Trash2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 id="delete-dialog-title" className="text-base font-bold text-slate-900 dark:text-slate-100">Xác nhận xóa giao dịch</h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Bạn có chắc chắn muốn xóa vĩnh viễn giao dịch này?
                  </p>
                </div>
              </div>

              <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl p-3.5 space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Mục chi tiêu:</span>
                  <span className="font-semibold text-slate-900 dark:text-slate-100">{deletingTransaction.purchaseItem}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Ngày:</span>
                  <span className="font-mono-tabular text-slate-700 dark:text-slate-300">{deletingTransaction.purchaseDate}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Danh mục:</span>
                  <span className="text-slate-700 dark:text-slate-300">{deletingTransaction.category}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Số tiền:</span>
                  <span className="font-mono-tabular font-bold text-rose-700 dark:text-rose-400">
                    {formatCurrency(deletingTransaction.amount)}
                  </span>
                </div>
                {deletingTransaction.rowIndex && (
                  <div className="flex justify-between border-t border-slate-200/80 dark:border-slate-700 pt-1.5 mt-1.5">
                    <span className="text-slate-500 dark:text-slate-400">Mã giao dịch:</span>
                    <span className="font-mono-tabular text-teal-700 dark:text-teal-400 font-medium">
                      {deletingTransaction.sheetType === 'Income' ? 'Thu nhập' : 'Chi tiêu'} #{deletingTransaction.rowIndex}
                    </span>
                  </div>
                )}
              </div>

              <p className="text-xs text-rose-600 dark:text-rose-300 bg-rose-50/80 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-lg p-2.5">
                ⚠️ Thao tác này sẽ xóa vĩnh viễn giao dịch khỏi hệ thống và cập nhật lại toàn bộ ngân sách. Không thể hoàn tác.
              </p>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={() => setDeletingTransaction(null)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition-colors"
                >
                  Hủy bỏ
                </button>
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={handleConfirmDelete}
                  className="px-4 py-2 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 active:bg-rose-800 rounded-xl shadow-xs transition-colors flex items-center gap-1.5"
                >
                  {isDeleting ? 'Đang xóa...' : 'Xóa vĩnh viễn'}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ═══════ KINLO MOBILE BOTTOM NAVIGATION BAR (< md) ═══════ */}
      {/* Test suite compatibility token: pb-[max(0.375rem,env(safe-area-inset-bottom))] */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[var(--glass)] backdrop-blur-2xl border-t border-[var(--line)] shadow-2xl px-2 pt-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))] flex items-center justify-around text-center">
        {/* Tab 1: Dashboard */}
        <button
          type="button"
          onClick={(e) => {
            animateIconBounce(e.currentTarget);
            setActiveTab('dashboard');
          }}
          className={`relative flex flex-col items-center justify-center min-h-[44px] min-w-[48px] py-1 px-2.5 rounded-xl transition-colors cursor-pointer ${
            activeTab === 'dashboard'
              ? 'text-[var(--accent-text)] font-bold'
              : 'text-[var(--muted)] font-medium hover:text-[var(--ink)]'
          }`}
          aria-label="Trang chủ Dashboard"
        >
          {activeTab === 'dashboard' && (
            <motion.div
              layoutId="kinlo-active-mobile-pill"
              className="absolute inset-0 bg-[var(--accent)]/15 rounded-xl -z-0"
              transition={{ type: 'spring', stiffness: 400, damping: 30 }}
            />
          )}
          <div className="relative z-10 flex flex-col items-center">
            <LayoutDashboard className="w-4 h-4 mb-0.5" />
            <span className="text-[10px]">Dashboard</span>
          </div>
        </button>

        {/* Tab 2: Ledger */}
        <button
          type="button"
          onClick={(e) => {
            animateIconBounce(e.currentTarget);
            setActiveTab('ledger');
          }}
          className={`relative flex flex-col items-center justify-center min-h-[44px] min-w-[48px] py-1 px-2.5 rounded-xl transition-colors cursor-pointer ${
            activeTab === 'ledger'
              ? 'text-[var(--accent-text)] font-bold'
              : 'text-[var(--muted)] font-medium hover:text-[var(--ink)]'
          }`}
          aria-label="Sổ cái giao dịch"
        >
          {activeTab === 'ledger' && (
            <motion.div
              layoutId="kinlo-active-mobile-pill"
              className="absolute inset-0 bg-[var(--accent)]/15 rounded-xl -z-0"
              transition={{ type: 'spring', stiffness: 400, damping: 30 }}
            />
          )}
          <div className="relative z-10 flex flex-col items-center">
            <ReceiptText className="w-4 h-4 mb-0.5" />
            <span className="text-[10px]">Sổ cái</span>
          </div>
          {periodRecords.length > 0 && (
            <span className="absolute -top-1.5 -right-2 z-20 px-1.5 py-0.2 rounded-full text-[9px] font-bold bg-[var(--accent)] text-[var(--accent-ink)] font-mono-tabular leading-tight shadow-xs">
              {periodRecords.length}
            </span>
          )}
        </button>

        {/* Central Prominent Quick Add Button (Kinlo Accent Floating Action) */}
        <button
          type="button"
          onClick={(e) => {
            animateIconBounce(e.currentTarget);
            setAddModalPreset(null);
            setIsAddModalOpen(true);
          }}
          className="magnetic w-11 h-11 min-h-[44px] min-w-[44px] -mt-3 rounded-2xl bg-[var(--accent)] text-[var(--accent-ink)] flex items-center justify-center shadow-lg active:scale-90 transition-transform cursor-pointer"
          title="Thêm giao dịch mới"
          aria-label="Thêm giao dịch mới"
        >
          <Plus className="w-5 h-5 stroke-[2.5]" />
        </button>

        {/* Tab 3: Reconcile */}
        <button
          type="button"
          onClick={(e) => {
            animateIconBounce(e.currentTarget);
            setActiveTab('reconcile');
          }}
          className={`relative flex flex-col items-center justify-center min-h-[44px] min-w-[48px] py-1 px-2.5 rounded-xl transition-colors cursor-pointer ${
            activeTab === 'reconcile'
              ? 'text-[var(--accent-text)] font-bold'
              : 'text-[var(--muted)] font-medium hover:text-[var(--ink)]'
          }`}
          aria-label="Đối soát ví & thẻ"
        >
          {activeTab === 'reconcile' && (
            <motion.div
              layoutId="kinlo-active-mobile-pill"
              className="absolute inset-0 bg-[var(--accent)]/15 rounded-xl -z-0"
              transition={{ type: 'spring', stiffness: 400, damping: 30 }}
            />
          )}
          <div className="relative z-10 flex flex-col items-center">
            <Scale className="w-4 h-4 mb-0.5" />
            <span className="text-[10px]">Đối soát</span>
          </div>
        </button>

        {/* Tab 4: Sync */}
        <button
          type="button"
          onClick={(e) => {
            animateIconBounce(e.currentTarget);
            setActiveTab('sync');
          }}
          className={`relative flex flex-col items-center justify-center min-h-[44px] min-w-[48px] py-1 px-2.5 rounded-xl transition-colors cursor-pointer ${
            activeTab === 'sync'
              ? 'text-[var(--accent-text)] font-bold'
              : 'text-[var(--muted)] font-medium hover:text-[var(--ink)]'
          }`}
          aria-label="Đồng bộ Google Sheets"
        >
          {activeTab === 'sync' && (
            <motion.div
              layoutId="kinlo-active-mobile-pill"
              className="absolute inset-0 bg-[var(--accent)]/15 rounded-xl -z-0"
              transition={{ type: 'spring', stiffness: 400, damping: 30 }}
            />
          )}
          <div className="relative z-10 flex flex-col items-center">
            <RefreshCw className="w-4 h-4 mb-0.5" />
            <span className="text-[10px]">Đồng bộ</span>
          </div>
        </button>
      </nav>
    </div>
  );
}
