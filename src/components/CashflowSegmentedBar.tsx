import React, { useState } from 'react';
import { motion } from 'motion/react';
import { AnimatedCurrency } from './AnimatedCurrency';

export interface CashflowSegmentedBarProps {
  income: number;
  livingExpense: number;
  savings: number;
  /** Retained for existing callers; included in the living allocation. */
  beCorp: number;
  /** Retained for existing callers; included in the living allocation. */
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
}

const nonNegative = (value: number) => Math.max(0, Number.isFinite(value) ? value : 0);

export const CashflowSegmentedBar: React.FC<CashflowSegmentedBarProps> = ({
  livingExpense,
  savings,
  beCorp,
  credit,
  netBalance,
  onFilterCategory,
  className = '',
}) => {
  const [hoveredKey, setHoveredKey] = useState<CashflowSegment['key'] | null>(null);

  // BE Corp and credit remain part of spending, but are grouped into one living segment.
  const living = nonNegative(livingExpense) + nonNegative(beCorp) + nonNegative(credit);
  const remaining = nonNegative(netBalance);
  const rawSegments = [
    {
      key: 'living' as const,
      label: 'Chi tiêu sinh hoạt',
      shortLabel: 'Sinh hoạt',
      amount: living,
      bgHex: '#F43F5E',
    },
    {
      key: 'savings' as const,
      label: 'Tiết kiệm & dự phòng',
      shortLabel: 'Tiết kiệm',
      amount: nonNegative(savings),
      bgHex: '#10B981',
    },
    {
      key: 'remaining' as const,
      label: 'Dư khả dụng còn lại',
      shortLabel: 'Còn lại',
      amount: remaining,
      bgHex: '#0EA5E9',
    },
  ];
  const total = rawSegments.reduce((sum, segment) => sum + segment.amount, 0);
  const segments: CashflowSegment[] = rawSegments.map((segment) => ({
    ...segment,
    // Normalize the three allocations so the bar always has one complete,
    // non-overlapping 100% track, including when the period is in deficit.
    percentage: total > 0 ? (segment.amount / total) * 100 : 0,
  }));

  const setHover = (key: CashflowSegment['key'] | null) => setHoveredKey(key);

  return (
    <div className={`space-y-3 ${className}`}>
      <div
        className="h-3 sm:h-3.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800 flex"
        aria-label="Phân bổ dòng tiền: sinh hoạt, tiết kiệm và còn lại"
        role="img"
      >
        {total > 0 ? (
          segments.map((segment) => {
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
                title={`${segment.label}: ${segment.percentage.toFixed(0)}%`}
              />
            ) : null;
          })
        ) : (
          <div className="h-full w-full bg-slate-200 dark:bg-slate-700" />
        )}
      </div>

      <div className="grid grid-cols-3 gap-2">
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
              className={`min-w-0 rounded-lg text-left transition-opacity ${
                isDimmed ? 'opacity-40' : ''
              } ${isInteractive ? 'cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500' : 'cursor-default'}`}
              aria-label={`${segment.label}: ${segment.percentage.toFixed(0)}%, ${segment.amount.toLocaleString('vi-VN')} đồng`}
            >
              <div className="flex min-w-0 items-center gap-1.5">
                <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: segment.bgHex }} />
                <span className="truncate text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                  {segment.shortLabel}
                </span>
                <span className="ml-auto text-[10px] font-bold font-mono text-slate-500 dark:text-slate-400">
                  {segment.percentage.toFixed(0)}%
                </span>
              </div>
              <div className="mt-1 truncate text-xs sm:text-sm font-bold font-mono-tabular text-slate-900 dark:text-white">
                <AnimatedCurrency value={segment.amount} />
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};
