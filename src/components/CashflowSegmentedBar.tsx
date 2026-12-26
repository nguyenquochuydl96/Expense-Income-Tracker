import React, { useState } from 'react';
import { motion } from 'motion/react';
import { AnimatedCurrency } from './AnimatedCurrency';
import { usePrivacyMode } from '../utils/privacyService';

export interface CashflowSegmentedBarProps {
  income: number;
  livingExpense: number;
  savings: number;
  /** Retained for existing callers; already included in livingExpense. */
  beCorp: number;
  /** Retained for existing callers; already included in livingExpense. */
  credit: number;
  netBalance: number;
  totalExpense: number;
  onFilterCategory?: (category: string) => void;
  className?: string;
}

export interface CashflowSegment {
  key: 'living' | 'savings' | 'remaining';
  label: string;
  shortLabel: string;
  amount: number;
  bgHex: string;
  percentage: number;
  displayedPercentage: number;
}

const nonNegative = (value: number) => Math.max(0, Number.isFinite(value) ? value : 0);

/** Largest-remainder display rounding: whole-number labels always total 100%. */
export function roundAllocationPercentages(values: number[]): number[] {
  const total = values.reduce((sum, value) => sum + nonNegative(value), 0);
  if (total <= 0) return values.map(() => 0);
  const raw = values.map((value) => (nonNegative(value) / total) * 100);
  const rounded = raw.map((value) => Math.floor(value));
  let remaining = 100 - rounded.reduce((sum, value) => sum + value, 0);
  const order = raw.map((value, index) => ({ index, remainder: value - Math.floor(value) }))
    .sort((a, b) => b.remainder - a.remainder || a.index - b.index);
  for (let i = 0; i < remaining; i++) rounded[order[i % order.length].index]++;
  return rounded;
}

/** BE/Credit are annotations within livingExpense, never extra allocations. */
export function getCashflowSegments(
  livingExpense: number,
  savings: number,
  netBalance: number
): CashflowSegment[] {
  const raw = [
    { key: 'living' as const, label: 'Chi tiêu sinh hoạt', shortLabel: 'Sinh hoạt', amount: nonNegative(livingExpense), bgHex: '#F43F5E' },
    { key: 'savings' as const, label: 'Tiết kiệm & dự phòng', shortLabel: 'Tiết kiệm', amount: nonNegative(savings), bgHex: '#10B981' },
    { key: 'remaining' as const, label: 'Dư khả dụng còn lại', shortLabel: 'Còn lại', amount: nonNegative(netBalance), bgHex: '#0EA5E9' },
  ];
  const total = raw.reduce((sum, segment) => sum + segment.amount, 0);
  const percentages = raw.map((segment) => total > 0 ? (segment.amount / total) * 100 : 0);
  const displayed = roundAllocationPercentages(raw.map((segment) => segment.amount));
  return raw.map((segment, index) => ({ ...segment, percentage: percentages[index], displayedPercentage: displayed[index] }));
}

export const CashflowSegmentedBar: React.FC<CashflowSegmentedBarProps> = ({
  livingExpense,
  savings,
  netBalance,
  onFilterCategory,
  className = '',
}) => {
  const [hoveredKey, setHoveredKey] = useState<CashflowSegment['key'] | null>(null);
  const { isPrivate } = usePrivacyMode();
  const segments = getCashflowSegments(livingExpense, savings, netBalance);
  const total = segments.reduce((sum, segment) => sum + segment.amount, 0);
  const setHover = (key: CashflowSegment['key'] | null) => setHoveredKey(key);

  return (
    <section className={`min-w-0 space-y-3 ${className}`} aria-label="Phân bổ dòng tiền">
      <div className="flex min-w-0 items-center justify-between gap-2">
        <span className="text-xs font-bold text-[var(--ink)]">Phân bổ dòng tiền</span>
        <span className="text-[11px] font-mono-tabular font-semibold text-[var(--muted)]">100% thu nhập</span>
      </div>
      <div
        className="h-3 sm:h-3.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800 flex"
        aria-label="Phân bổ dòng tiền: sinh hoạt, tiết kiệm và còn lại"
        role="img"
      >
        {total > 0 ? segments.map((segment) => {
          const isDimmed = hoveredKey !== null && hoveredKey !== segment.key;
          return segment.percentage > 0 ? (
            <motion.div
              key={segment.key}
              style={{ width: `${segment.percentage}%`, backgroundColor: segment.bgHex }}
              animate={{ opacity: isDimmed ? 0.4 : 1 }}
              transition={{ duration: 0.18 }}
              onMouseEnter={() => setHover(segment.key)}
              onMouseLeave={() => setHover(null)}
              className="h-full min-w-0 cursor-default border-r border-white/30 last:border-r-0"
              title={`${segment.label}: ${segment.displayedPercentage}%`}
            />
          ) : null;
        }) : <div className="h-full w-full bg-slate-200 dark:bg-slate-700" />}
      </div>

      <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
        {segments.map((segment) => {
          const isDimmed = hoveredKey !== null && hoveredKey !== segment.key;
          const isInteractive = Boolean(onFilterCategory);
          return (
            <button
              key={segment.key}
              type="button"
              onMouseEnter={() => setHover(segment.key)}
              onMouseLeave={() => setHover(null)}
              onFocus={() => setHover(segment.key)}
              onBlur={() => setHover(null)}
              onClick={() => onFilterCategory?.(segment.key)}
              disabled={!isInteractive}
              className={`min-w-0 rounded-xl border border-[var(--line)] bg-[var(--card-2)] px-2 py-2 sm:px-3 text-left transition-opacity ${isDimmed ? 'opacity-40' : ''} ${isInteractive ? 'cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500' : 'cursor-default'}`}
              aria-label={
                isPrivate
                  ? `${segment.label}: ${segment.displayedPercentage}%, đã ẩn số tiền`
                  : `${segment.label}: ${segment.displayedPercentage}%, ${segment.amount.toLocaleString('vi-VN')} đồng`
              }
            >
              <div className="flex min-w-0 items-center gap-1 sm:gap-1.5">
                <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: segment.bgHex }} />
                <span className="whitespace-nowrap text-[11px] font-semibold text-slate-700 dark:text-slate-300">{segment.shortLabel}</span>
                <span className="hidden sm:inline ml-auto text-[10px] font-bold font-mono text-slate-500 dark:text-slate-400">{segment.displayedPercentage}%</span>
              </div>
              <div className="mt-1 whitespace-nowrap overflow-hidden text-ellipsis text-[11px] sm:text-sm font-bold font-mono-tabular text-slate-900 dark:text-white">
                <AnimatedCurrency value={segment.amount} />
              </div>
              <div className="sm:hidden mt-0.5 text-[10px] font-bold font-mono text-slate-500 dark:text-slate-400">
                {segment.displayedPercentage}%
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
};
