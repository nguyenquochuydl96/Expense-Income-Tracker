import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, SlidersHorizontal } from 'lucide-react';
import { formatCurrency } from '../utils/csvParser';

export const STORAGE_KEY_LIVING_CATS = 'heomeo_daily_living_categories_v1';
export const DEFAULT_LIVING_CATEGORIES = ['Ăn uống', 'Giải trí Heo', 'Giải trí Mèo', 'Hóa/Mỹ phẩm'];

export interface DailyAllowanceCategory {
  category: string;
  remaining: number;
}

export function sortDailyAllowanceCategories<T extends { category: string }>(items: T[]): T[] {
  return [...items].sort((a, b) => a.category.localeCompare(b.category, 'vi', { sensitivity: 'base' }));
}

export function getDailyAllowance(remaining: number, remainingDays: number): number {
  return remaining > 0 && remainingDays > 0 ? Math.floor(remaining / remainingDays) : 0;
}

export function getAllowancePeriod(monthKey: string, now = new Date()): { remainingDays: number; label: string } | null {
  if (monthKey === 'ALL' || !/^\d{4}-\d{2}$/.test(monthKey)) return null;
  const [year, month] = monthKey.split('-').map(Number);
  const totalDays = new Date(year, month, 0).getDate();
  const currentKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  if (monthKey < currentKey) return null;
  const remainingDays = monthKey === currentKey
    ? Math.max(1, totalDays - now.getDate() + 1)
    : totalDays;
  return { remainingDays, label: monthKey === currentKey ? `Còn ${remainingDays} ngày` : `${remainingDays} ngày` };
}

interface CategoryDailyAllowanceStripProps {
  selectedMonth: string;
  categories: DailyAllowanceCategory[];
  isPrivate?: boolean;
  onSelectCategory?: (category: string) => void;
}

export const CategoryDailyAllowanceStrip: React.FC<CategoryDailyAllowanceStripProps> = React.memo(({
  selectedMonth,
  categories,
  isPrivate = false,
  onSelectCategory,
}) => {
  const period = useMemo(() => getAllowancePeriod(selectedMonth), [selectedMonth]);
  const allCategories = useMemo(() => sortDailyAllowanceCategories(categories), [categories]);
  const [selected, setSelected] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_LIVING_CATS);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed.filter((value): value is string => typeof value === 'string');
      }
    } catch {
      // Default below.
    }
    return DEFAULT_LIVING_CATEGORIES;
  });
  const [isPickerOpen, setIsPickerOpen] = useState(false);
  const pickerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_LIVING_CATS, JSON.stringify(selected));
    } catch {
      // Keep the UI functional when storage is unavailable.
    }
  }, [selected]);

  useEffect(() => {
    if (!isPickerOpen) return;
    const handlePointerDown = (e: MouseEvent | TouchEvent) => {
      if (pickerRef.current && !pickerRef.current.contains(e.target as Node)) {
        setIsPickerOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        setIsPickerOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown, { passive: true });
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isPickerOpen]);

  const tracked = useMemo(
    () => sortDailyAllowanceCategories(allCategories.filter((item) => selected.includes(item.category))),
    [allCategories, selected]
  );

  if (!period || allCategories.length === 0) return null;
  const money = (value: number) => isPrivate ? '•••••• ₫' : formatCurrency(value);
  const toggle = (category: string) => setSelected((previous) =>
    previous.includes(category) ? previous.filter((item) => item !== category) : [...previous, category]
  );

  return (
    <div className="mb-3 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/35 px-2.5 py-2.5">
      <div className="flex min-w-0 items-center justify-between gap-2 mb-2">
        <span className="min-w-0 truncate text-[11px] font-semibold text-slate-600 dark:text-slate-300">
          Định mức/ngày · {period.label}
        </span>
        <div ref={pickerRef} className="relative shrink-0">
          <button
            type="button"
            onClick={() => setIsPickerOpen((open) => !open)}
            aria-expanded={isPickerOpen}
            className="min-h-[40px] sm:min-h-[32px] px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 cursor-pointer"
            aria-label="Chọn danh mục định mức ngày"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" /> Chọn mục ({tracked.length}) <ChevronDown className={`w-3 h-3 transition-transform ${isPickerOpen ? 'rotate-180' : ''}`} />
          </button>
          {isPickerOpen && (
            <div className="absolute right-0 top-full z-20 mt-1 w-56 max-w-[calc(100vw-2rem)] max-h-64 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-1.5 shadow-lg">
              {allCategories.map((item) => {
                const checked = selected.includes(item.category);
                return <button key={item.category} type="button" onClick={() => toggle(item.category)} className="w-full min-h-[40px] sm:min-h-[32px] px-2 py-1 text-left text-xs rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 cursor-pointer">
                  <span className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${checked ? 'bg-teal-600 border-teal-600 text-white' : 'border-slate-300 dark:border-slate-600'}`}>{checked && <Check className="w-3 h-3" />}</span>
                  <span className="truncate">{item.category}</span>
                </button>;
              })}
            </div>
          )}
        </div>
      </div>
      {tracked.length === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-300 dark:border-slate-700 px-3 py-2 text-[11px] text-slate-500 dark:text-slate-400">
          Chưa chọn danh mục theo dõi. Bấm <strong>Chọn mục</strong> ở góc phải để bật lại định mức chi tiêu mỗi ngày.
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {tracked.map((item) => {
            const allowance = getDailyAllowance(item.remaining, period.remainingDays);
            const isOver = item.remaining <= 0;
            return <button key={item.category} type="button" onClick={() => onSelectCategory?.(item.category)} className="min-w-0 overflow-hidden rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2 text-left cursor-pointer hover:border-teal-400 dark:hover:border-teal-500">
              <span className="block truncate text-[11px] font-semibold text-slate-700 dark:text-slate-200">{item.category}</span>
              <span className={`block truncate whitespace-nowrap text-sm font-bold font-mono-tabular ${isOver ? 'text-rose-600 dark:text-rose-400' : 'text-teal-700 dark:text-teal-300'}`}>{isOver ? 'Vượt mức' : `${money(allowance)}/ngày`}</span>
              <span className={`block truncate whitespace-nowrap text-[10px] font-mono-tabular ${isOver ? 'text-rose-500 dark:text-rose-400' : 'text-slate-500 dark:text-slate-400'}`}>{isOver ? `Âm ${money(Math.abs(item.remaining))}` : `Còn ${money(item.remaining)}`}</span>
            </button>;
          })}
        </div>
      )}
    </div>
  );
});
