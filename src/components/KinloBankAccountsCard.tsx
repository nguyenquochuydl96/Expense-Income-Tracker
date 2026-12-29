import React, { useMemo } from 'react';
import { CreditCard, Wallet, ArrowUpRight } from 'lucide-react';
import { AnimatedCurrency } from './AnimatedCurrency';

const BE_CORP_ALLOWANCE = 2_500_000;

export interface KinloBankAccountsCardProps {
  beCorpAmount: number;
  creditAmount: number;
  beCorpCount: number;
  creditCount: number;
  beRangeLabel: string;
  creditRangeLabel: string;
  creditEndDate?: string;
  onReconcileClick?: () => void;
  className?: string;
}

export function creditStatementStatus(
  rangeLabel: string,
  creditEndDate?: string,
  now: Date = new Date()
): string | null {
  const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  let closeDate: Date | null = null;

  if (creditEndDate && /^\d{4}-\d{2}-\d{2}$/.test(creditEndDate)) {
    const [y, m, d] = creditEndDate.split('-').map(Number);
    closeDate = new Date(y, m - 1, d);
  } else {
    const fullMatch = rangeLabel.match(/(\d{1,2})\/(\d{1,2})\s*–\s*(\d{1,2})\/(\d{1,2})/);
    if (fullMatch) {
      const startMonth = Number(fullMatch[2]);
      const closeDay = Number(fullMatch[3]);
      const closeMonth = Number(fullMatch[4]);
      let closeYear = now.getFullYear();
      if (closeMonth < startMonth && now.getMonth() + 1 >= startMonth) {
        closeYear += 1;
      } else if (closeMonth > startMonth && now.getMonth() + 1 < startMonth) {
        closeYear -= 1;
      }
      closeDate = new Date(closeYear, closeMonth - 1, closeDay);
    } else {
      const match = rangeLabel.match(/–\s*(\d{1,2})\/(\d{1,2})/);
      if (!match) return null;
      const closeDay = Number(match[1]);
      const closeMonth = Number(match[2]);
      let closeYear = now.getFullYear();
      if (closeMonth === 1 && now.getMonth() === 11) {
        closeYear += 1;
      }
      closeDate = new Date(closeYear, closeMonth - 1, closeDay);
    }
  }

  const days = Math.round((closeDate.getTime() - todayMidnight.getTime()) / 86_400_000);
  if (days < -31 || days > 31) return null;
  if (days < 0) return 'Đã chốt kỳ';
  return days === 0 ? 'Chốt hôm nay' : `Còn ${days} ngày chốt`;
}

export const KinloBankAccountsCard: React.FC<KinloBankAccountsCardProps> = React.memo(({
  beCorpAmount,
  creditAmount,
  beCorpCount,
  creditCount,
  beRangeLabel,
  creditRangeLabel,
  creditEndDate,
  onReconcileClick,
  className = '',
}) => {
  const beUsed = Math.max(0, beCorpAmount);
  const beProgress = Math.min(100, (beUsed / BE_CORP_ALLOWANCE) * 100);
  const beRemaining = BE_CORP_ALLOWANCE - beCorpAmount;
  const creditStatus = useMemo(
    () => creditStatementStatus(creditRangeLabel, creditEndDate),
    [creditRangeLabel, creditEndDate]
  );

  const openReconcile = () => onReconcileClick?.();

  return (
    <div
      data-lift
      data-card-entrance
      className={`kinlo-card-night min-w-0 p-4 sm:p-5 flex flex-col gap-3 relative overflow-hidden group ${className}`}
    >
      <div className="absolute top-0 right-0 w-72 h-72 bg-teal-500/10 rounded-full blur-3xl pointer-events-none -mr-20 -mt-20" />
      <div className="absolute bottom-0 left-0 w-60 h-60 bg-amber-500/10 rounded-full blur-3xl pointer-events-none -ml-20 -mb-20" />

      <div className="relative z-10 flex min-w-0 items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-base sm:text-lg font-bold text-white">Thẻ &amp; Ví ngân hàng</h3>
        </div>
        {onReconcileClick && (
          <button
            type="button"
            onClick={openReconcile}
            className="min-h-[36px] min-w-[36px] p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white transition-all cursor-pointer border border-white/15 flex items-center justify-center"
            title="Đến màn hình Check tiền & Đối soát"
            aria-label="Đến màn hình Check tiền và Đối soát"
          >
            <ArrowUpRight className="w-4 h-4 text-teal-300" />
          </button>
        )}
      </div>

      <div className="relative z-10 grid grid-cols-1 gap-2.5">
        <div
          data-lift
          role="button"
          tabIndex={0}
          onClick={openReconcile}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              openReconcile();
            }
          }}
          aria-label="Chi tiết chu kỳ Ví BE Corp — Bấm để mở màn hình Đối soát"
          className="min-w-0 overflow-hidden p-3 sm:p-3.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 hover:border-amber-400/40 focus:outline-none focus:ring-2 focus:ring-amber-400/60 transition-all cursor-pointer"
        >
          <div className="flex min-w-0 items-start justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-amber-500/20 border border-amber-400/30 flex items-center justify-center text-amber-300 shrink-0"><Wallet className="w-4 h-4" /></div>
              <div className="min-w-0">
                <span className="block truncate text-xs sm:text-sm font-bold text-white">Ví BE Corp</span>
                <span className="block truncate text-[11px] text-teal-100/60 font-mono-tabular mt-0.5">{beRangeLabel} · {beCorpCount} giao dịch</span>
              </div>
            </div>
            <div className="shrink-0 text-right">
              <div className="text-sm sm:text-base font-bold text-white font-mono-tabular"><AnimatedCurrency value={beCorpAmount} /></div>
              <span className="text-[10px] text-amber-200/70">/ <AnimatedCurrency value={BE_CORP_ALLOWANCE} /></span>
            </div>
          </div>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-white/10" aria-label={`BE Corp đã dùng ${beProgress.toFixed(0)}%`}>
            <div className="h-full rounded-full bg-gradient-to-r from-amber-400 to-amber-500" style={{ width: `${beProgress}%` }} />
          </div>
          <div className="mt-1.5 flex min-w-0 items-center justify-between gap-2 text-[10px] font-mono-tabular">
            <span className="text-amber-200/80">Đã dùng {beProgress.toFixed(0)}%</span>
            <span className={beRemaining >= 0 ? 'truncate text-teal-200' : 'truncate text-rose-300'}>
              {beRemaining >= 0 ? 'Còn dư: ' : 'Vượt hạn mức: '}<AnimatedCurrency value={Math.abs(beRemaining)} />
            </span>
          </div>
        </div>

        <div
          data-lift
          role="button"
          tabIndex={0}
          onClick={openReconcile}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              openReconcile();
            }
          }}
          aria-label="Chi tiết sao kê Thẻ tín dụng — Bấm để mở màn hình Đối soát"
          className="min-w-0 overflow-hidden p-3 sm:p-3.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 hover:border-sky-400/40 focus:outline-none focus:ring-2 focus:ring-sky-400/60 transition-all cursor-pointer"
        >
          <div className="flex min-w-0 items-start justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-indigo-500/20 border border-indigo-400/30 flex items-center justify-center text-sky-300 shrink-0"><CreditCard className="w-4 h-4" /></div>
              <div className="min-w-0">
                <div className="flex min-w-0 items-center gap-1.5">
                  <span className="truncate text-xs sm:text-sm font-bold text-white">Thẻ tín dụng</span>
                  {creditStatus && (
                    <span
                      className={`shrink-0 max-w-[9rem] truncate rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                        creditStatus === 'Đã chốt kỳ'
                          ? 'border-white/20 bg-white/10 text-teal-100/80'
                          : 'border-sky-400/30 bg-sky-400/15 text-sky-100'
                      }`}
                    >
                      {creditStatus}
                    </span>
                  )}
                </div>
                <span className="block truncate text-[11px] text-teal-100/60 font-mono-tabular mt-0.5">{creditRangeLabel} · {creditCount} giao dịch</span>
              </div>
            </div>
            <div className="shrink-0 text-right">
              <div className="text-sm sm:text-base font-bold text-white font-mono-tabular"><AnimatedCurrency value={creditAmount} /></div>
              <span className="text-[10px] text-sky-200/70">Dư nợ sao kê</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
});
