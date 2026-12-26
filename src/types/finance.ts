export type SheetTabType = 'Expenses' | 'Income';

export interface TransactionRecord {
  id: string;
  txId?: string;
  rowIndex?: number;
  sheetType: SheetTabType;
  purchaseDate: string; // M/D/YYYY format as in Google Sheet, e.g. "10/25/2026"
  isoDate: string; // YYYY-MM-DD for sorting and cycle filtering
  monthKey: string; // YYYY-MM, e.g. "2026-10"
  category: string;
  purchaseItem: string;
  amount: number;
  beCorp: number;
  credit: number;
  note?: string;
  source: 'attached_csv' | 'google_sheet' | 'local_new';
  syncedToSheet?: boolean;
  syncing?: boolean; // true while background sync is in progress
}


export interface BudgetTransferRecord {
  id: string;
  txId?: string;
  rowIndex?: number;
  date: string; // M/D/YYYY format
  isoDate: string; // YYYY-MM-DD
  monthKey: string; // YYYY-MM
  fromCategory: string; // e.g. "Thu nhập riêng" or an Expense category
  toCategory: string; // Target category e.g. "Giải trí Heo"
  amount: number;
  description: string;
  source: 'google_sheet' | 'seed' | 'local_new';
  syncedToSheet?: boolean;
}

export interface CheckTienSheetData {
  sheetName: string;
  formattedRows: string[][];
  formulaRows: string[][];
  detectedSummary?: {
    label: string;
    value: string;
    formula?: string;
  }[];
}

export interface RealWorldAccount {
  id: string;
  name: string;
  owner: 'Heo' | 'Mèo' | 'Chung';
  type: 'bank' | 'cash' | 'ewallet' | 'receivable';
  balance: number;
  includedInReconcile: boolean;
  note?: string;
}

export interface ItemSuggestion {
  item: string;
  category: string;
  lastAmount: number;
  count: number;
  typicalBeCorp: boolean;
  typicalCredit: boolean;
  sheetType?: SheetTabType;
}

export const EXPENSE_CATEGORIES = [
  'Ăn uống',
  'Thuê nhà',
  'Hóa/Mỹ phẩm',
  'Thú cưng',
  'Giải trí Heo',
  'Giải trí Mèo',
  'Điện thoại/Xăng xe',
  'Tiết kiệm',
  'Quà tặng/Cưới hỏi',
  'Shopping',
  'Sức khỏe',
  'Du lịch',
  'Khác',
] as const;

export const INCOME_CATEGORIES = [
  'Lương Yes4All',
  'Lương BE',
  'Công đoàn Yes4All',
  'Công đoàn BE',
  'Chứng khoán',
  'Bán hàng',
  'Lương Heo',
  'Lương Mèo',
  'Khác',
] as const;
