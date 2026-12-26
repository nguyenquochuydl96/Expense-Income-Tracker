import { ItemSuggestion, SheetTabType, TransactionRecord } from '../types/finance';
import { isPrivacyActive } from './privacyService';

/**
 * Parses a number formatted like "6,548,000", "-4,100,000", "1.500.000", "193,600", or "79000"
 */
export function parseSheetNumber(raw: string | number | undefined | null): number {
  if (raw === undefined || raw === null || raw === '') return 0;
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : 0;

  const str = raw.toString().trim();
  if (!str) return 0;

  let isNegative = false;
  if (str.includes('-')) {
    isNegative = true;
  }
  if (/^\(?\s*[$₫đ]?\s*\([^)]+\)\s*\)?$/.test(str) || /^\([^)]+\)$/.test(str)) {
    isNegative = true;
  }

  let cleaned = str
    .replace(/\s+/g, '')
    .replace(/[$₫đ]/g, '')
    .replace(/VND/gi, '')
    .replace(/[()]/g, '')
    .replace(/-/g, '');

  if (!cleaned) return 0;

  // Support Vietnamese thousand-separator dots (e.g., "50.000", "1.500.000", "1.500.000,50")
  if (/(?<=\d)\.(?=\d{3}(?:\.|,|$))/.test(cleaned)) {
    cleaned = cleaned.replace(/(?<=\d)\.(?=\d{3}(?:\.|,|$))/g, '');
    if (cleaned.includes(',') && !cleaned.includes('.')) {
      cleaned = cleaned.replace(/,/g, '.');
    }
  } else {
    cleaned = cleaned.replace(/,/g, '');
  }

  const parsed = Number(cleaned);
  if (!Number.isFinite(parsed)) return 0;
  return isNegative ? -parsed : parsed;
}

/**
 * Formats a number with thousand commas to match the user's Google Sheet ("48,000")
 */
export function formatNumberForSheet(
  val: number,
  showZero = false,
  forceVisible = false,
  showSign = false
): string {
  if (!val && !showZero) return '';
  if (!forceVisible && isPrivacyActive()) {
    return '••••••';
  }
  const formatted = Math.round(Math.abs(val)).toLocaleString('en-US');
  if (val < 0) return `-${formatted}`;
  if (val > 0 && showSign) return `+${formatted}`;
  return formatted;
}

/**
 * Formats a VND currency value for UI display
 */
export function formatCurrency(val: number, showSign = false, forceVisible = false): string {
  if (!forceVisible && isPrivacyActive()) {
    return '•••••• ₫';
  }
  const absFormatted = Math.abs(Math.round(val)).toLocaleString('en-US');
  if (val < 0) return `-${absFormatted} ₫`;
  if (val > 0 && showSign) return `+${absFormatted} ₫`;
  return `${absFormatted} ₫`;
}

/**
 * Returns today's local date in YYYY-MM-DD format (prevents UTC day-shift between 00:00–06:59 VN time)
 */
export function getTodayIsoDate(referenceDate: Date = new Date()): string {
  const y = referenceDate.getFullYear();
  const m = String(referenceDate.getMonth() + 1).padStart(2, '0');
  const d = String(referenceDate.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Converts YYYY-MM-DD input value into M/D/YYYY string matching the Google Sheet ("10/25/2026" or "4/1/2026")
 */
export function isoToSheetDate(isoDate: string): string {
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  const year = parseInt(parts[0], 10);
  const month = parseInt(parts[1], 10);
  const day = parseInt(parts[2], 10);
  if (!year || !month || !day) return isoDate;
  return `${month}/${day}/${year}`;
}

/**
 * Parses M/D/YYYY (as used throughout the attached sheet: 4/1/2026 -> 4/30/2026 -> 10/25/2026)
 * into isoDate (YYYY-MM-DD), monthKey (YYYY-MM), and displayDate (M/D/YYYY).
 */
const ENGLISH_MONTHS: Record<string, number> = {
  january: 1, jan: 1,
  february: 2, feb: 2,
  march: 3, mar: 3,
  april: 4, apr: 4,
  may: 5,
  june: 6, jun: 6,
  july: 7, jul: 7,
  august: 8, aug: 8,
  september: 9, sep: 9, sept: 9,
  october: 10, oct: 10,
  november: 11, nov: 11,
  december: 12, dec: 12,
};

export interface ParsedDateResult {
  isoDate: string;
  monthKey: string;
  displayDate: string;
  year: number;
  month: number;
  day: number;
  /** Set only for a recognized numeric date that names no real calendar day. */
  invalidExplicitDate?: true;
  /** Set whenever input could not be parsed as a real date (including blank/summary rows). */
  invalidDate?: true;
}

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return false;
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() + 1 === month && date.getDate() === day;
}

function invalidExplicitDateFallback(): ParsedDateResult {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth() + 1;
  const day = now.getDate();
  const mm = String(month).padStart(2, '0');
  const dd = String(day).padStart(2, '0');
  return {
    isoDate: `${year}-${mm}-${dd}`,
    monthKey: `${year}-${mm}`,
    displayDate: `${month}/${day}/${year}`,
    year,
    month,
    day,
    invalidExplicitDate: true,
    invalidDate: true,
  };
}

export function parseDateString(rawDate: string): ParsedDateResult {
  const trimmed = (rawDate || '').trim();
  const currentYear = new Date().getFullYear();

  // 1. Match English Month Name (e.g. "April 2026", "October 2026", "October")
  const engMatch = trimmed.match(/^([a-zA-Z]+)(?:[\s,/-]+(\d{4}))?$/);
  if (engMatch && ENGLISH_MONTHS[engMatch[1].toLowerCase()]) {
    const m = ENGLISH_MONTHS[engMatch[1].toLowerCase()];
    const y = engMatch[2] ? parseInt(engMatch[2], 10) : currentYear;
    const mm = String(m).padStart(2, '0');
    return {
      isoDate: `${y}-${mm}-01`,
      monthKey: `${y}-${mm}`,
      displayDate: `${m}/1/${y}`,
      year: y,
      month: m,
      day: 1,
    };
  }

  // 2. Match Vietnamese Month (e.g. "Tháng 10/2026", "Tháng 4", "T10/2026", "T4")
  const vnMatch = trimmed.match(/^t(?:háng)?\s*(\d{1,2})(?:[\/\s-]+(\d{4}))?$/i);
  if (vnMatch) {
    const m = parseInt(vnMatch[1], 10);
    const y = vnMatch[2] ? parseInt(vnMatch[2], 10) : currentYear;
    const mm = String(Math.max(1, Math.min(12, m))).padStart(2, '0');
    return {
      isoDate: `${y}-${mm}-01`,
      monthKey: `${y}-${mm}`,
      displayDate: `${m}/1/${y}`,
      year: y,
      month: m,
      day: 1,
    };
  }

  // 3. Match DD.MM.YYYY (Vietnamese dot notation)
  const dotParts = trimmed.split('.');
  if (dotParts.length === 3) {
    let d = parseInt(dotParts[0], 10);
    let m = parseInt(dotParts[1], 10);
    let y = parseInt(dotParts[2], 10);
    if (y < 100) y += 2000;
    if (m > 12 && d <= 12) {
      const temp = m;
      m = d;
      d = temp;
    }
    const yyyy = y || currentYear;
    if (!isValidCalendarDate(yyyy, m, d)) return invalidExplicitDateFallback();
    const mm = String(m).padStart(2, '0');
    const dd = String(d).padStart(2, '0');
    return {
      isoDate: `${yyyy}-${mm}-${dd}`,
      monthKey: `${yyyy}-${mm}`,
      displayDate: `${m}/${d}/${yyyy}`,
      year: yyyy,
      month: m,
      day: d,
    };
  }

  if (dotParts.length === 2 && dotParts[0].length <= 2 && dotParts[1].length <= 2) {
    let d = parseInt(dotParts[0], 10);
    let m = parseInt(dotParts[1], 10);
    if (m > 12 && d <= 12) {
      const temp = m;
      m = d;
      d = temp;
    }
    if (!isValidCalendarDate(currentYear, m, d)) return invalidExplicitDateFallback();
    const mm = String(m).padStart(2, '0');
    const dd = String(d).padStart(2, '0');
    return {
      isoDate: `${currentYear}-${mm}-${dd}`,
      monthKey: `${currentYear}-${mm}`,
      displayDate: `${m}/${d}/${currentYear}`,
      year: currentYear,
      month: m,
      day: d,
    };
  }

  // 4. Match M/D/YYYY
  const slashParts = trimmed.split('/');
  if (slashParts.length === 3) {
    let m = parseInt(slashParts[0], 10);
    let d = parseInt(slashParts[1], 10);
    let y = parseInt(slashParts[2], 10);
    if (y < 100) y += 2000;
    if (m > 12 && d <= 12) {
      const temp = m;
      m = d;
      d = temp;
    }
    const yyyy = y || currentYear;
    if (!isValidCalendarDate(yyyy, m, d)) return invalidExplicitDateFallback();
    const mm = String(m).padStart(2, '0');
    const dd = String(d).padStart(2, '0');
    return {
      isoDate: `${yyyy}-${mm}-${dd}`,
      monthKey: `${yyyy}-${mm}`,
      displayDate: `${m}/${d}/${yyyy}`,
      year: yyyy,
      month: m,
      day: d,
    };
  }

  if (slashParts.length === 2) {
    let p0 = parseInt(slashParts[0], 10);
    let p1 = parseInt(slashParts[1], 10);

    // If one of the parts is clearly a year (> 31, e.g. "10/2026" or "2026/10")
    if (p0 > 31 || p1 > 31) {
      let m = p0;
      let y = p1;
      if (m > 31 && y <= 12) {
        m = p1;
        y = p0;
      }
      if (y < 100) y += 2000;
      const mm = String(Math.max(1, Math.min(12, m || 1))).padStart(2, '0');
      return {
        isoDate: `${y}-${mm}-01`,
        monthKey: `${y}-${mm}`,
        displayDate: `${m}/1/${y}`,
        year: y,
        month: m,
        day: 1,
      };
    }

    // Both parts are <= 31: this is Month/Day or Day/Month of currentYear (e.g. "11/23" or "23/11")
    let m = p0;
    let d = p1;
    if (m > 12 && d <= 12) {
      m = p1;
      d = p0;
    }
    if (!isValidCalendarDate(currentYear, m, d)) return invalidExplicitDateFallback();
    const mm = String(m).padStart(2, '0');
    const dd = String(d).padStart(2, '0');
    return {
      isoDate: `${currentYear}-${mm}-${dd}`,
      monthKey: `${currentYear}-${mm}`,
      displayDate: `${m}/${d}/${currentYear}`,
      year: currentYear,
      month: m,
      day: d,
    };
  }

  // 5. Match YYYY-MM-DD
  const dashParts = trimmed.split('-');
  if (dashParts.length === 3 && dashParts[0].length === 4) {
    const y = parseInt(dashParts[0], 10);
    const m = parseInt(dashParts[1], 10);
    const d = parseInt(dashParts[2], 10);
    if (!isValidCalendarDate(y, m, d)) return invalidExplicitDateFallback();
    const mm = String(m).padStart(2, '0');
    const dd = String(d).padStart(2, '0');
    return {
      isoDate: `${y}-${mm}-${dd}`,
      monthKey: `${y}-${mm}`,
      displayDate: `${m}/${d}/${y}`,
      year: y,
      month: m,
      day: d,
    };
  }

  if (dashParts.length === 2 && dashParts[0].length === 4) {
    const y = parseInt(dashParts[0], 10) || currentYear;
    const m = parseInt(dashParts[1], 10) || 10;
    const mm = String(m).padStart(2, '0');
    return {
      isoDate: `${y}-${mm}-01`,
      monthKey: `${y}-${mm}`,
      displayDate: `${m}/1/${y}`,
      year: y,
      month: m,
      day: 1,
    };
  }

  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth() + 1;
  const d = now.getDate();
  const mm = String(m).padStart(2, '0');
  const dd = String(d).padStart(2, '0');
  return {
    isoDate: `${y}-${mm}-${dd}`,
    monthKey: `${y}-${mm}`,
    displayDate: `${m}/${d}/${y}`,
    year: y,
    month: m,
    day: d,
    invalidDate: true,
  };
}

export function parseRawCsvToGrid(csvText: string): string[][] {
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentCell = '';
  let inQuotes = false;

  for (let i = 0; i < csvText.length; i++) {
    const char = csvText[i];
    const nextChar = csvText[i + 1];

    if (inQuotes) {
      if (char === '"' && nextChar === '"') {
        currentCell += '"';
        i++;
      } else if (char === '"') {
        inQuotes = false;
      } else {
        currentCell += char;
      }
    } else {
      if (char === '"') {
        inQuotes = true;
      } else if (char === ',') {
        currentRow.push(currentCell);
        currentCell = '';
      } else if (char === '\r' && nextChar === '\n') {
        currentRow.push(currentCell);
        rows.push(currentRow);
        currentRow = [];
        currentCell = '';
        i++;
      } else if (char === '\n' || char === '\r') {
        currentRow.push(currentCell);
        rows.push(currentRow);
        currentRow = [];
        currentCell = '';
      } else {
        currentCell += char;
      }
    }
  }

  if (currentCell.length > 0 || currentRow.length > 0) {
    currentRow.push(currentCell);
    rows.push(currentRow);
  }

  return rows;
}

export function parseAttachedExpenseCsv(csvText: string): TransactionRecord[] {
  const rows = parseRawCsvToGrid(csvText);
  const records: TransactionRecord[] = [];

  for (let i = 1; i < rows.length; i++) {
    const row = rows[i];
    if (!row || row.length === 0) continue;

    const rawDate = (row[0] || '').trim();
    const rawCategory = (row[1] || '').trim();
    const rawItem = (row[2] || '').trim().replace(/\s*\n\s*/g, ' — ');
    const rawAmount = (row[3] || '').trim();
    const rawBeCorp = (row[4] || '').trim();
    const rawCredit = (row[5] || '').trim();
    const rawNote = (row[6] || '').trim();

    if (!rawDate && !rawCategory && !rawItem && !rawAmount) continue;
    if (rawDate.toLowerCase() === 'purchase date') continue;

    const amount = parseSheetNumber(rawAmount);
    const beCorp = parseSheetNumber(rawBeCorp);
    const credit = parseSheetNumber(rawCredit);

    // Filter out trailing empty template rows at the end of the sheet (e.g. 10/25/2026 with no amount)
    if (amount === 0 && beCorp === 0 && credit === 0 && !rawNote) {
      continue;
    }

    const parsedDate = parseDateString(rawDate);
    if (parsedDate.invalidExplicitDate || parsedDate.invalidDate) continue;

    records.push({
      id: `csv-Expenses-${i + 1}`,
      rowIndex: i + 1,
      sheetType: 'Expenses',
      purchaseDate: rawDate || parsedDate.displayDate,
      isoDate: parsedDate.isoDate,
      monthKey: parsedDate.monthKey,
      category: rawCategory || 'Khác',
      purchaseItem: rawItem || rawCategory || 'Giao dịch',
      amount,
      beCorp,
      credit,
      note: rawNote || undefined,
      source: 'attached_csv',
      syncedToSheet: true,
    });
  }

  return records;
}

/**
 * Builds frequency-sorted item suggestions from historical transactions
 * grouped by sheetType & category so selecting a category only suggests
 * transactions that actually belong to that category.
 */
export function buildItemSuggestions(records: TransactionRecord[]): ItemSuggestion[] {
  const map = new Map<
    string,
    {
      item: string;
      category: string;
      sheetType: SheetTabType;
      lastAmount: number;
      count: number;
      beCorpCount: number;
      creditCount: number;
    }
  >();

  for (const rec of records) {
    if (!rec.purchaseItem || rec.purchaseItem.startsWith('(')) continue;
    const itemClean = rec.purchaseItem.trim();
    if (!itemClean) continue;
    const catClean = (rec.category || '').trim();
    const sheetType: SheetTabType = rec.sheetType === 'Income' ? 'Income' : 'Expenses';
    const key = `${sheetType}:::${catClean.toLowerCase()}:::${itemClean.toLowerCase()}`;

    const existing = map.get(key);
    if (existing) {
      existing.count += 1;
      if (rec.amount > 0) existing.lastAmount = rec.amount;
      if (rec.beCorp > 0) existing.beCorpCount += 1;
      if (rec.credit > 0) existing.creditCount += 1;
    } else {
      map.set(key, {
        item: itemClean,
        category: catClean,
        sheetType,
        lastAmount: rec.amount > 0 ? rec.amount : 0,
        count: 1,
        beCorpCount: rec.beCorp > 0 ? 1 : 0,
        creditCount: rec.credit > 0 ? 1 : 0,
      });
    }
  }

  return Array.from(map.values())
    .sort((a, b) => b.count - a.count)
    .map((entry) => ({
      item: entry.item,
      category: entry.category,
      sheetType: entry.sheetType,
      lastAmount: entry.lastAmount,
      count: entry.count,
      typicalBeCorp: entry.beCorpCount > entry.count / 2,
      typicalCredit: entry.creditCount > entry.count / 2,
    }));
}

export function formatMonthLabel(monthKey: string): string {
  if (monthKey === 'ALL') return 'Tất cả các tháng (T4 – T10/2026)';
  const [year, month] = monthKey.split('-');
  return `Tháng ${parseInt(month, 10)}/${year}`;
}

/**
 * Builds an Excel-compatible UTF-8 BOM CSV export containing both Income and Expenses rows.
 * Text columns neutralize spreadsheet formula injection (including leading whitespace/newlines),
 * while valid numeric amounts (including negative refunds like -250000) stay true numeric values.
 */
export function buildTransactionsCsvExport(records: TransactionRecord[]): string {
  const header = '\uFEFFType,Purchase Date,Category,Purchase Item,Amount,BE Corp,Credit,Note\r\n';

  const escapeTextCell = (val: string | undefined): string => {
    const text = String(val ?? '');
    const safe = /^[\s]*[=+\-@\t\r\n]/.test(text) ? `'${text}` : text;
    if (safe.includes(',') || safe.includes('"') || safe.includes('\n') || safe.includes('\r')) {
      return `"${safe.replace(/"/g, '""')}"`;
    }
    return safe;
  };

  const formatNumericCell = (val: number, showZero: boolean): string => {
    const num = Number(val);
    if (!Number.isFinite(num) || (!showZero && num === 0)) return '';
    return String(Math.round(num));
  };

  const body = records
    .map((r) => {
      const sheetLabel = r.sheetType === 'Income' ? 'Income' : 'Expenses';
      const amt = formatNumericCell(r.amount, true);
      const be = r.sheetType === 'Expenses' ? formatNumericCell(r.beCorp, false) : '';
      const cr = r.sheetType === 'Expenses' ? formatNumericCell(r.credit, false) : '';
      return [
        escapeTextCell(sheetLabel),
        escapeTextCell(r.purchaseDate),
        escapeTextCell(r.category),
        escapeTextCell(r.purchaseItem),
        amt,
        be,
        cr,
        escapeTextCell(r.note || ''),
      ].join(',');
    })
    .join('\r\n');

  return header + body;
}
