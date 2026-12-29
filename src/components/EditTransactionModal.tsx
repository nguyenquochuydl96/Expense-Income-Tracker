import React, { useState, useEffect, useRef } from 'react';
import {
  TransactionRecord,
  SheetTabType,
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
} from '../types/finance';
import {
  formatNumberForSheet,
  parseSheetNumber,
  isoToSheetDate,
  parseDateString,
} from '../utils/csvParser';
import { nextSyncedAmountSource, shouldAutoSyncAmount, type SyncedAmountSource } from '../utils/amountSyncUtils';
import { validateTransactionAmount } from './AddTransactionModal';
import { X, Calendar, Tag, FileText, DollarSign, CreditCard, Trash2, Check, AlertCircle } from 'lucide-react';
import { MoneyCalculatorInput } from './MoneyCalculatorInput';
import { motion, AnimatePresence } from 'motion/react';

export interface EditTransactionModalProps {
  isOpen: boolean;
  onClose: () => void;
  record: TransactionRecord | null;
  onSave: (updatedRecord: TransactionRecord) => Promise<void>;
  onDeleteRequest: (record: TransactionRecord) => void;
}

export const EditTransactionModal: React.FC<EditTransactionModalProps> = ({
  isOpen,
  onClose,
  record,
  onSave,
  onDeleteRequest,
}) => {
  const [sheetType, setSheetType] = useState<SheetTabType>('Expenses');
  const [isoDate, setIsoDate] = useState<string>('');
  const [category, setCategory] = useState<string>('Ăn uống');
  const [customCategory, setCustomCategory] = useState<string>('');
  const [purchaseItem, setPurchaseItem] = useState<string>('');
  const [amountStr, setAmountStr] = useState<string>('');
  const [beCorpStr, setBeCorpStr] = useState<string>('');
  const [creditStr, setCreditStr] = useState<string>('');
  const [note, setNote] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const syncedAmountSourceRef = useRef<SyncedAmountSource>('none');

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (isOpen && record) {
      syncedAmountSourceRef.current = 'none';
      setErrorMsg(null);
      setSheetType(record.sheetType || 'Expenses');
      const safeIso = record.isoDate || parseDateString(record.purchaseDate || '').isoDate || '';
      setIsoDate(safeIso);
      
      const isKnown =
        record.sheetType === 'Expenses'
          ? EXPENSE_CATEGORIES.includes(record.category as any)
          : INCOME_CATEGORIES.includes(record.category as any) || EXPENSE_CATEGORIES.includes(record.category as any);

      if (!isKnown && record.category) {
        setCategory('__CUSTOM__');
        setCustomCategory(record.category);
      } else {
        setCategory(record.category || (record.sheetType === 'Expenses' ? 'Ăn uống' : 'Lương Yes4All'));
        setCustomCategory('');
      }

      setPurchaseItem(record.purchaseItem || '');
      setAmountStr(record.amount ? formatNumberForSheet(record.amount, false, true) : '0');
      setBeCorpStr(record.beCorp ? formatNumberForSheet(record.beCorp, false, true) : '');
      setCreditStr(record.credit ? formatNumberForSheet(record.credit, false, true) : '');
      setNote(record.note || '');
    }
  }, [isOpen, record]);

  if (!record) return null;

  const parsedAmount = parseSheetNumber(amountStr);
  const parsedBeCorp = parseSheetNumber(beCorpStr);
  const parsedCredit = parseSheetNumber(creditStr);
  const sheetDatePreview = isoToSheetDate(isoDate);
  const finalCategory = category === '__CUSTOM__' ? customCategory.trim() || 'Khác' : category;

  const handleAmountChange = (val: string) => {
    syncedAmountSourceRef.current = 'none';
    setAmountStr(val);
  };

  const handleBeCorpChange = (val: string) => {
    setBeCorpStr(val);
    if (shouldAutoSyncAmount(amountStr, syncedAmountSourceRef.current, 'becorp')) {
      setAmountStr(val);
      syncedAmountSourceRef.current = nextSyncedAmountSource(val, 'becorp');
    }
  };

  const handleCreditChange = (val: string) => {
    setCreditStr(val);
    if (shouldAutoSyncAmount(amountStr, syncedAmountSourceRef.current, 'credit')) {
      setAmountStr(val);
      syncedAmountSourceRef.current = nextSyncedAmountSource(val, 'credit');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const amountError = validateTransactionAmount(parsedAmount);
    if (amountError) {
      setErrorMsg(amountError);
      return;
    }

    const parsedDate = parseDateString(sheetDatePreview);
    if (parsedDate.invalidExplicitDate) {
      setErrorMsg('Ngày giao dịch không tồn tại. Vui lòng chọn lại ngày hợp lệ.');
      return;
    }

    const updatedRecord: TransactionRecord = {
      ...record,
      sheetType,
      purchaseDate: sheetDatePreview,
      isoDate,
      monthKey: parsedDate.monthKey,
      category: finalCategory,
      purchaseItem: purchaseItem.trim() || finalCategory || 'Giao dịch',
      amount: parsedAmount,
      beCorp: sheetType === 'Expenses' ? parsedBeCorp : 0,
      credit: sheetType === 'Expenses' ? parsedCredit : 0,
      note: note.trim() || undefined,
    };

    setIsSubmitting(true);
    try {
      await onSave(updatedRecord);
      onClose();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Có lỗi xảy ra khi lưu thay đổi.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <AnimatePresence>
      {isOpen && record && (
        <motion.div
          key="edit-tx-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          className="fixed inset-0 z-[60] flex items-start sm:items-center justify-center bg-slate-900/50 backdrop-blur-xs p-3 sm:p-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] sm:py-8 overflow-y-auto cursor-pointer"
          onClick={onClose}
        >
          <motion.div
            key="edit-tx-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-tx-modal-title"
            initial={{ opacity: 0, scale: 0.95, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 16 }}
            transition={{ type: 'spring', damping: 26, stiffness: 360 }}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-lg max-h-[90dvh] flex flex-col shadow-2xl overflow-hidden my-auto transition-all cursor-default text-slate-900 dark:text-slate-100"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
        <div className="shrink-0 flex items-center justify-between gap-2 px-4 sm:px-6 py-3 sm:py-4 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50">
          <div className="min-w-0">
            <h2 id="edit-tx-modal-title" className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <span className="truncate">Chỉnh sửa giao dịch</span>
              {record.rowIndex && (
                <span className="shrink-0 text-[11px] font-mono font-medium px-2 py-0.5 rounded-full bg-slate-200/80 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                  #{record.rowIndex}
                </span>
              )}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
              Cập nhật thông tin chi tiết của giao dịch
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="shrink-0 min-h-[44px] min-w-[44px] p-2 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors flex items-center justify-center cursor-pointer"
            aria-label="Đóng cửa sổ chỉnh sửa giao dịch"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
          <div className="flex-1 overflow-y-auto overscroll-contain p-4 sm:p-6 space-y-3.5 sm:space-y-4">
          {errorMsg && (
            <div className="p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 rounded-xl text-xs text-rose-700 dark:text-rose-300 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Row 1: Sheet type selector */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Loại giao dịch</label>
            <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
              <button
                type="button"
                onClick={() => {
                  syncedAmountSourceRef.current = 'none';
                  setSheetType('Expenses');
                  if (!EXPENSE_CATEGORIES.includes(category as any)) setCategory('Ăn uống');
                }}
                className={`py-1.5 text-xs font-semibold rounded-lg transition-all ${
                  sheetType === 'Expenses'
                    ? 'bg-white dark:bg-rose-950/70 text-rose-700 dark:text-rose-300 shadow-xs border border-transparent dark:border-rose-800/60'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                Chi tiêu (Expenses)
              </button>
              <button
                type="button"
                onClick={() => {
                  syncedAmountSourceRef.current = 'none';
                  setSheetType('Income');
                  if (!INCOME_CATEGORIES.includes(category as any)) setCategory('Lương Yes4All');
                }}
                className={`py-1.5 text-xs font-semibold rounded-lg transition-all ${
                  sheetType === 'Income'
                    ? 'bg-white dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 shadow-xs border border-transparent dark:border-emerald-800/60'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                Thu nhập (Income)
              </button>
            </div>
          </div>

          {/* Row 2: Date & Category */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1 flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-slate-400" />
                <span>Ngày giao dịch</span>
              </label>
              <input
                type="date"
                required
                value={isoDate}
                onChange={(e) => setIsoDate(e.target.value)}
                className="w-full text-base sm:text-xs px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-xl focus:bg-white dark:focus:bg-slate-700 focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500 font-mono-tabular"
              />
              <span className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 block">
                Định dạng: {sheetDatePreview}
              </span>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1 flex items-center gap-1.5">
                <Tag className="w-3.5 h-3.5 text-slate-400" />
                <span>Danh mục</span>
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full text-base sm:text-xs px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-xl focus:bg-white dark:focus:bg-slate-700 focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500"
              >
                {sheetType === 'Expenses' ? (
                  <>
                    {EXPENSE_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                    <option value="__CUSTOM__">+ Danh mục tùy biến...</option>
                  </>
                ) : (
                  <>
                    <optgroup label="💼 Thu nhập chung (Chia theo % ngân sách)">
                      {INCOME_CATEGORIES.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label="🎯 Dành riêng cho 1 mục (Cộng thẳng 100% vào mục đó)">
                      {EXPENSE_CATEGORIES.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </optgroup>
                    <option value="__CUSTOM__">+ Danh mục tùy biến...</option>
                  </>
                )}
              </select>
            </div>
          </div>

          {category === '__CUSTOM__' && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Tên danh mục tùy biến
              </label>
              <input
                type="text"
                placeholder="Nhập tên danh mục mới..."
                value={customCategory}
                onChange={(e) => setCustomCategory(e.target.value)}
                className="w-full text-base sm:text-xs px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-xl focus:bg-white dark:focus:bg-slate-700 focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500"
              />
            </div>
          )}

          {/* Row 3: Item description */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1 flex items-center gap-1.5">
              <FileText className="w-3.5 h-3.5 text-slate-400" />
              <span>Nội dung giao dịch</span>
            </label>
            <input
              type="text"
              required
              placeholder="VD: Grab car, Cơm trưa, Siêu thị..."
              value={purchaseItem}
              onChange={(e) => setPurchaseItem(e.target.value)}
              className="w-full text-base sm:text-xs px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-xl focus:bg-white dark:focus:bg-slate-700 focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500"
            />
          </div>

          {/* Row 4: Amount, BE Corp, Credit */}
          <div className="space-y-3">
            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1">
                  <DollarSign className="w-3.5 h-3.5 text-slate-400" />
                  <span>Số tiền (₫) *</span>
                </label>
                {parsedAmount !== 0 && (
                  <span className="text-[11px] font-mono-tabular font-semibold text-slate-600 dark:text-slate-300">
                    = {formatNumberForSheet(parsedAmount, false, true)} ₫
                  </span>
                )}
              </div>
              <MoneyCalculatorInput
                value={amountStr}
                onChange={handleAmountChange}
                placeholder="50,000"
                theme={sheetType === 'Expenses' ? 'rose' : 'emerald'}
                size="sm"
                allowNegative={sheetType === 'Expenses'}
                required
                inputClassName="font-semibold text-slate-900 bg-slate-50 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>

            {sheetType === 'Expenses' ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <label className="text-xs font-semibold text-amber-800 dark:text-amber-400 flex items-center gap-1 min-w-0">
                      <span className="shrink-0">BE Corp</span>
                      <span className="text-[10px] text-amber-600/80 dark:text-amber-400/70 font-normal truncate">
                        (→ tự điền chi)
                      </span>
                    </label>
                    {parsedAmount !== 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          setBeCorpStr(
                            parsedBeCorp === parsedAmount
                              ? ''
                              : formatNumberForSheet(parsedAmount, false, true)
                          )
                        }
                        className="text-[11px] text-amber-700 dark:text-amber-400 hover:underline font-medium shrink-0"
                      >
                        {parsedBeCorp === parsedAmount ? 'Xóa' : '= Số tiền'}
                      </button>
                    )}
                  </div>
                  <MoneyCalculatorInput
                    value={beCorpStr}
                    onChange={handleBeCorpChange}
                    placeholder="Để trống nếu 0"
                    theme="amber"
                    size="sm"
                    allowNegative={true}
                    inputClassName="text-amber-900 bg-amber-50/40 dark:bg-amber-950/30 dark:text-amber-200"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <label className="text-xs font-semibold text-indigo-800 dark:text-indigo-400 flex items-center gap-1 min-w-0">
                      <CreditCard className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                      <span className="shrink-0">Quẹt thẻ Credit</span>
                      <span className="text-[10px] text-indigo-600/80 dark:text-indigo-400/70 font-normal truncate">
                        (→ tự điền chi)
                      </span>
                    </label>
                    {parsedAmount !== 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          setCreditStr(
                            parsedCredit === parsedAmount
                              ? ''
                              : formatNumberForSheet(parsedAmount, false, true)
                          )
                        }
                        className="text-[11px] text-indigo-700 dark:text-indigo-400 hover:underline font-medium shrink-0"
                      >
                        {parsedCredit === parsedAmount ? 'Xóa' : '= Số tiền'}
                      </button>
                    )}
                  </div>
                  <MoneyCalculatorInput
                    value={creditStr}
                    onChange={handleCreditChange}
                    placeholder="Để trống nếu 0"
                    theme="indigo"
                    size="sm"
                    allowNegative={true}
                    inputClassName="text-indigo-900 bg-indigo-50/40 dark:bg-indigo-950/30 dark:text-indigo-200"
                  />
                </div>
              </div>
            ) : (
              <div>
                <span className="text-[11px] text-slate-400 block">
                  Thu nhập sẽ tự động cộng vào tổng Income của tháng tương ứng.
                </span>
              </div>
            )}
          </div>

          {/* Row 5: Note */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Ghi chú thêm (không bắt buộc)
            </label>
            <input
              type="text"
              placeholder="VD: Mua chung, hoàn tiền..."
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="w-full text-base sm:text-xs px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-xl focus:bg-white dark:focus:bg-slate-700 focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500"
            />
          </div>

          </div>

          {/* Action buttons (always pinned inside viewport) */}
          <div className="shrink-0 flex items-center justify-between gap-2 px-4 sm:px-6 py-3 border-t border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900">
            <button
              type="button"
              onClick={() => onDeleteRequest(record)}
              aria-label="Xóa giao dịch này"
              className="min-h-[44px] px-2.5 sm:px-3 py-2 text-xs font-medium text-rose-600 dark:text-rose-400 hover:text-rose-700 dark:hover:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-xl transition-colors cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap focus-visible:ring-2 focus-visible:ring-teal-500/60"
            >
              <Trash2 className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">Xóa giao dịch này</span>
              <span className="sm:hidden">Xóa</span>
            </button>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onClose}
                disabled={isSubmitting}
                className="min-h-[44px] px-3 sm:px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition-colors cursor-pointer flex items-center justify-center whitespace-nowrap focus-visible:ring-2 focus-visible:ring-teal-500/60"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className="min-h-[44px] px-4 sm:px-5 py-2 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 active:bg-sky-800 rounded-xl shadow-xs transition-colors cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap focus-visible:ring-2 focus-visible:ring-teal-500/60"
              >
                <Check className="w-3.5 h-3.5 shrink-0" />
                <span>{isSubmitting ? 'Đang lưu...' : 'Lưu thay đổi'}</span>
              </button>
            </div>
          </div>
        </form>
      </motion.div>
    </motion.div>
  )}
</AnimatePresence>
  );
};
