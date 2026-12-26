import React from 'react';
import { TrendingUp, TrendingDown, Wallet, ArrowUpRight, CheckCircle2, AlertTriangle } from 'lucide-react';
import { AnimatedCurrency } from './AnimatedCurrency';
import { CashflowSegmentedBar, roundAllocationPercentages } from './CashflowSegmentedBar';

export interface KinloCashflowCardProps {
  income: number;
  totalExpense: number;
  netBalance: number;
  livingExpense: number;
  savingsExpense: number;
  beCorpCycleTotal: number;
  creditCycleTotal: number;
  incomeCount: number;
  expenseCount: number;
  periodLabel: string;
  onViewLedger?: () => void;
  className?: string;
}

export const KinloCashflowCard: React.FC<KinloCashflowCardProps> = React.memo(({
  income,
  totalExpense,
  netBalance,
  livingExpense,
  savingsExpense,
  beCorpCycleTotal,
  creditCycleTotal,
  incomeCount,
  expenseCount,
  periodLabel,
  onViewLedger,
  className = '',
}) => {
  const displayedAllocation = roundAllocationPercentages([livingExpense, savingsExpense, netBalance]);
  const hasIncome = income > 0;
  const displayedSurplusRatio = hasIncome
    ? netBalance >= 0
      ? displayedAllocation[2]
      : Math.round((netBalance / income) * 100)
    : 0;
  const isHealthy = netBalance >= 0;

  return (
    <div
      data-lift
      data-card-entrance
      className={`kinlo-card min-w-0 p-4 sm:p-5 flex flex-col gap-3 ${className}`}
    >
      <div className="min-w-0">
        {/* Card Header */}
        <div className="flex flex-wrap items-start justify-between gap-2.5 mb-3">
          <div className="min-w-0">
            <h3 className="text-base sm:text-lg font-bold text-[var(--ink)]">Dòng tiền &amp; Ngân sách</h3>
          </div>

          <div className="flex items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold ${
                !hasIncome && totalExpense > 0
                  ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-200/80 dark:border-amber-800'
                  : isHealthy
                  ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-800'
                  : 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200/80 dark:border-rose-800'
              }`}
            >
              {!hasIncome ? (
                <>
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                  <span>Chưa có thu nhập</span>
                </>
              ) : isHealthy ? (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  <span className="sm:hidden">An toàn · Dư {displayedSurplusRatio.toFixed(0)}%</span>
                  <span className="hidden sm:inline">An toàn · Dư {displayedSurplusRatio.toFixed(0)}%</span>
                </>
              ) : (
                <>
                  <AlertTriangle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
                  <span className="sm:hidden">Vượt thu · {displayedSurplusRatio.toFixed(0)}%</span>
                  <span className="hidden sm:inline">Vượt thu · {displayedSurplusRatio.toFixed(0)}%</span>
                </>
              )}
            </span>

            {onViewLedger && (
              <button
                type="button"
                onClick={onViewLedger}
                className="min-h-[36px] min-w-[36px] p-2 rounded-lg text-[var(--muted)] hover:text-[var(--ink)] hover:bg-[var(--card-2)] transition-colors cursor-pointer flex items-center justify-center"
                title="Xem chi tiết sổ giao dịch"
                aria-label="Xem chi tiết sổ giao dịch"
              >
                <ArrowUpRight className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* 3 Main KPI Metrics (Kinlo Horizontal Stat Row) */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3 rounded-xl bg-[var(--card-2)] border border-[var(--line)]">
          {/* Stat 1: Tổng thu nhập */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs font-bold text-emerald-700 dark:text-emerald-400">
              <span className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-500" />
                <span>Tổng thu nhập</span>
              </span>
              <TrendingUp className="w-3.5 h-3.5" />
            </div>
            <div className="text-xl sm:text-2xl font-extrabold text-[var(--ink)] font-mono-tabular tracking-tight">
              <AnimatedCurrency value={income} />
            </div>
            <div className="text-[11px] text-[var(--muted)] font-mono-tabular">
              {incomeCount} khoản thu nhận
            </div>
          </div>

          {/* Stat 2: Tổng chi tiêu */}
          <div className="space-y-1 sm:border-l sm:border-[var(--line)] sm:pl-4">
            <div className="flex items-center justify-between text-xs font-bold text-rose-700 dark:text-rose-400">
              <span className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-rose-500" />
                <span>Tổng chi tiêu</span>
              </span>
              <TrendingDown className="w-3.5 h-3.5" />
            </div>
            <div className="text-xl sm:text-2xl font-extrabold text-[var(--ink)] font-mono-tabular tracking-tight">
              <AnimatedCurrency value={totalExpense} />
            </div>
            <div className="text-[11px] text-[var(--muted)] font-mono-tabular">
              {expenseCount} giao dịch chi
            </div>
          </div>

          {/* Stat 3: Số dư khả dụng (Net) */}
          <div className="space-y-1 sm:border-l sm:border-[var(--line)] sm:pl-4">
            <div className="flex items-center justify-between text-xs font-bold text-[var(--accent-text)]">
              <span className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[var(--accent)]" />
                <span>Số dư khả dụng</span>
              </span>
              <Wallet className="w-3.5 h-3.5" />
            </div>
            <div
              className={`text-xl sm:text-2xl font-extrabold font-mono-tabular tracking-tight ${
                isHealthy ? 'text-[var(--ink)]' : 'text-rose-600 dark:text-rose-400'
              }`}
            >
              <AnimatedCurrency value={netBalance} />
            </div>
            <div className="text-[11px] text-[var(--muted)] font-mono-tabular">
              {isHealthy ? 'Thu nhập − Chi an toàn' : 'Cần cắt giảm chi tiêu'}
            </div>
          </div>
        </div>
      </div>

      {/* Allocation is already period-consistent; BE/Credit stay annotations, not extra spending. */}
      <CashflowSegmentedBar
        income={income}
        livingExpense={livingExpense}
        savings={savingsExpense}
        beCorp={beCorpCycleTotal}
        credit={creditCycleTotal}
        netBalance={netBalance}
        totalExpense={totalExpense}
      />
    </div>
  );
});
