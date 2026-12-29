import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Calculator, Check, X, Delete, CornerDownLeft } from 'lucide-react';
import {
  evaluateMoneyExpression,
  isExpression,
  formatMoneyString,
  parseMoneyNumber,
  hasExplicitUnit,
  hasThousandSeparator,
  computeEffectiveMoneyValue,
} from '../utils/mathExpression';

export interface MoneyCalculatorInputProps {
  value: string | number;
  onChange: (formattedStr: string, numericVal: number) => void;
  placeholder?: string;
  className?: string;
  inputClassName?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  theme?: 'slate' | 'rose' | 'sky' | 'teal' | 'emerald' | 'purple' | 'amber' | 'indigo';
  disabled?: boolean;
  required?: boolean;
  title?: string;
  autoFocus?: boolean;
  allowNegative?: boolean;
  autoThousands?: boolean;
  isPrivate?: boolean;
  id?: string;
  name?: string;
}

const THEME_STYLES = {
  slate: {
    border: 'border-slate-300 dark:border-slate-700 focus:border-slate-600 focus:ring-slate-500/20',
    btn: 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800',
    primary: 'bg-slate-800 hover:bg-slate-900 text-white',
    badge: 'bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 border-slate-200 dark:border-slate-700',
  },
  rose: {
    border: 'border-rose-300 dark:border-rose-800 focus:border-rose-500 focus:ring-rose-500/20',
    btn: 'text-rose-500 hover:text-rose-700 dark:hover:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/60',
    primary: 'bg-rose-600 hover:bg-rose-700 text-white',
    badge: 'bg-rose-50 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300 border-rose-200 dark:border-rose-800',
  },
  sky: {
    border: 'border-sky-300 dark:border-sky-800 focus:border-sky-500 focus:ring-sky-500/20',
    btn: 'text-sky-500 hover:text-sky-700 dark:hover:text-sky-300 hover:bg-sky-50 dark:hover:bg-sky-950/60',
    primary: 'bg-sky-600 hover:bg-sky-700 text-white',
    badge: 'bg-sky-50 dark:bg-sky-950/60 text-sky-800 dark:text-sky-300 border-sky-200 dark:border-sky-800',
  },
  teal: {
    border: 'border-teal-300 dark:border-teal-800 focus:border-teal-500 focus:ring-teal-500/20',
    btn: 'text-teal-600 hover:text-teal-800 dark:hover:text-teal-300 hover:bg-teal-50 dark:hover:bg-teal-950/60',
    primary: 'bg-teal-700 hover:bg-teal-800 text-white',
    badge: 'bg-teal-50 dark:bg-teal-950/60 text-teal-800 dark:text-teal-300 border-teal-200 dark:border-teal-800',
  },
  emerald: {
    border: 'border-emerald-300 dark:border-emerald-800 focus:border-emerald-500 focus:ring-emerald-500/20',
    btn: 'text-emerald-600 hover:text-emerald-800 dark:hover:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/60',
    primary: 'bg-emerald-600 hover:bg-emerald-700 text-white',
    badge: 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800',
  },
  purple: {
    border: 'border-purple-300 dark:border-purple-800 focus:border-purple-500 focus:ring-purple-500/20',
    btn: 'text-purple-600 hover:text-purple-800 dark:hover:text-purple-300 hover:bg-purple-50 dark:hover:bg-purple-950/60',
    primary: 'bg-purple-600 hover:bg-purple-700 text-white',
    badge: 'bg-purple-50 dark:bg-purple-950/60 text-purple-800 dark:text-purple-300 border-purple-200 dark:border-purple-800',
  },
  amber: {
    border: 'border-amber-300 dark:border-amber-800 focus:border-amber-500 focus:ring-amber-500/20',
    btn: 'text-amber-600 hover:text-amber-800 dark:hover:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/60',
    primary: 'bg-amber-600 hover:bg-amber-700 text-white',
    badge: 'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800',
  },
  indigo: {
    border: 'border-indigo-300 dark:border-indigo-800 focus:border-indigo-500 focus:ring-indigo-500/20',
    btn: 'text-indigo-600 hover:text-indigo-800 dark:hover:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/60',
    primary: 'bg-indigo-600 hover:bg-indigo-700 text-white',
    badge: 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-800 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800',
  },
};

export const MoneyCalculatorInput: React.FC<MoneyCalculatorInputProps> = ({
  value,
  onChange,
  placeholder = '0',
  className = '',
  inputClassName = '',
  size = 'md',
  theme = 'slate',
  disabled = false,
  required = false,
  title,
  autoFocus = false,
  allowNegative = false,
  autoThousands = true,
  isPrivate = false,
  id,
  name,
}) => {
  // Determine if x1k mode should be active
  const [isAutoThousands, setIsAutoThousands] = useState<boolean>(() => {
    if (!autoThousands) return false;
    const num = parseMoneyNumber(value);
    if (num === 0) return true;
    return Math.abs(num) % 100 === 0;
  });

  // Display text in the input
  const [text, setText] = useState<string>(() => {
    const num = parseMoneyNumber(value);
    if (num === 0) return typeof value === 'string' ? value : '';
    if (autoThousands && Math.abs(num) % 100 === 0) {
      return String(num / 1000);
    }
    return formatMoneyString(num);
  });

  const [isCalcOpen, setIsCalcOpen] = useState<boolean>(false);
  const [calcExpr, setCalcExpr] = useState<string>('');
  const [calcAutoThousands, setCalcAutoThousands] = useState<boolean>(autoThousands);
  const [isFocused, setIsFocused] = useState<boolean>(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const calcInputRef = useRef<HTMLInputElement>(null);
  const lastEmittedNumRef = useRef<number | null>(null);
  const lastExternalValueRef = useRef<string | number>(value);
  const manualToggleRef = useRef<boolean>(false);

  // Sync external value changes if not actively emitted by this component
  useEffect(() => {
    const valueChanged = lastExternalValueRef.current !== value;
    lastExternalValueRef.current = value;
    if (!valueChanged) return;

    const num = parseMoneyNumber(value);
    if (lastEmittedNumRef.current !== null && lastEmittedNumRef.current === num) {
      return;
    }
    lastEmittedNumRef.current = null;
    manualToggleRef.current = false;

    if (autoThousands) {
      if (num === 0) {
        setIsAutoThousands(true);
        setText(typeof value === 'string' ? value : '');
      } else if (Math.abs(num) % 100 === 0) {
        setIsAutoThousands(true);
        setText(String(num / 1000));
      } else {
        setIsAutoThousands(false);
        setText(formatMoneyString(num));
      }
    } else {
      setIsAutoThousands(false);
      setText(num === 0 ? (typeof value === 'string' ? value : '') : formatMoneyString(num));
    }
  }, [value, autoThousands]);

  const styleTheme = THEME_STYLES[theme] || THEME_STYLES.slate;

  // Toggle x1k mode
  const toggleAutoThousands = () => {
    manualToggleRef.current = true;
    const nextAuto = !isAutoThousands;
    setIsAutoThousands(nextAuto);
    const effective = computeEffectiveMoneyValue(text, nextAuto, allowNegative);
    if (effective !== null) {
      lastEmittedNumRef.current = effective.num;
      onChange(effective.formatted, effective.num);
    }
  };

  // Live evaluation of the current input text
  const liveEffective = useMemo(() => {
    if (!text.trim() || text.trim() === '-') return null;
    return computeEffectiveMoneyValue(text, isAutoThousands, allowNegative);
  }, [text, isAutoThousands, allowNegative]);

  // Handle typing inside input
  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    setText(raw);

    if (raw.trim() === '') {
      if (autoThousands && !manualToggleRef.current) {
        setIsAutoThousands(true);
      }
      lastEmittedNumRef.current = 0;
      onChange('', 0);
      return;
    }

    const effective = computeEffectiveMoneyValue(raw, isAutoThousands, allowNegative);
    if (effective !== null) {
      lastEmittedNumRef.current = effective.num;
      onChange(effective.formatted, effective.num);
    } else if (raw.trim() === '-') {
      lastEmittedNumRef.current = 0;
      onChange(raw, 0);
    }
  };

  // Commit on Enter, '=', or blur
  const handleCommit = () => {
    if (text.trim() === '' || text.trim() === '-') {
      setText('');
      if (autoThousands && !manualToggleRef.current) {
        setIsAutoThousands(true);
      }
      lastEmittedNumRef.current = 0;
      onChange('', 0);
      return;
    }

    const effective = computeEffectiveMoneyValue(text, isAutoThousands, allowNegative);
    if (effective !== null) {
      if (effective.num === 0) {
        setText('');
        lastEmittedNumRef.current = 0;
        onChange('', 0);
        return;
      }
      // Decimal input is committed as a formatted amount, so turn off x1k before
      // the next blur can interpret that formatted value as another shorthand entry.
      const isDecimalInput = !hasThousandSeparator(text) && /[.,]\d+/.test(text);
      if (isAutoThousands && isDecimalInput) {
        setIsAutoThousands(false);
        setText(effective.formatted);
      } else if (isAutoThousands && Math.abs(effective.num) % 100 === 0 && !hasExplicitUnit(text) && !hasThousandSeparator(text)) {
        setText(String(effective.num / 1000));
      } else if (
        isAutoThousands &&
        Math.abs(effective.num) % 100 === 0 &&
        Math.abs(effective.num) < 1000
      ) {
        setText(String(effective.num / 1000));
      } else {
        if (isAutoThousands && Math.abs(effective.num) < 1000) {
          setIsAutoThousands(false);
        }
        setText(effective.formatted);
      }
      lastEmittedNumRef.current = effective.num;
      onChange(effective.formatted, effective.num);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === '=') {
      e.preventDefault();
      handleCommit();
      return;
    }

    if (e.key === 'Enter') {
      if (isExpression(text)) {
        e.preventDefault();
      }
      handleCommit();
    }
  };

  const handleBlur = () => {
    setIsFocused(false);
    handleCommit();
  };

  const handleFocus = () => {
    setIsFocused(true);
  };

  // Format numeric value cleanly for Calculator display under given x1k mode
  const formatForCalcExpr = (num: number, useAutoThousands: boolean): { expr: string; keepAuto: boolean } => {
    if (num === 0) return { expr: '', keepAuto: useAutoThousands };
    if (useAutoThousands && Math.abs(num) % 100 === 0) {
      return { expr: String(num / 1000), keepAuto: true };
    }
    return { expr: formatMoneyString(num), keepAuto: false };
  };

  // Calculator Popover Methods
  const openCalculator = () => {
    if (disabled) return;
    // Privacy Mode guard: never prefill a hidden balance into the calculator modal
    if (isPrivate) {
      setCalcAutoThousands(autoThousands);
      setCalcExpr('');
      setIsCalcOpen(true);
      return;
    }
    const effective = computeEffectiveMoneyValue(text, isAutoThousands, allowNegative);
    const num = effective !== null ? effective.num : 0;
    const initialAuto = autoThousands
      ? num === 0 || Math.abs(num) % 100 === 0
        ? isAutoThousands
        : false
      : false;
    const { expr, keepAuto } = formatForCalcExpr(num, initialAuto);
    setCalcAutoThousands(keepAuto);
    setCalcExpr(expr);
    setIsCalcOpen(true);
  };

  const closeCalculator = () => {
    setIsCalcOpen(false);
  };

  // Calc live preview inside modal (respects calcAutoThousands x1k mode!)
  const calcResult = useMemo(() => {
    if (!calcExpr.trim() || calcExpr.trim() === '-') return 0;
    const effective = computeEffectiveMoneyValue(calcExpr, calcAutoThousands, allowNegative);
    if (effective !== null) return effective.num;
    const fallback = evaluateMoneyExpression(calcExpr);
    if (fallback !== null) {
      let n = fallback;
      if (calcAutoThousands && !hasExplicitUnit(calcExpr) && !hasThousandSeparator(calcExpr)) {
        n = Math.round(n * 1000);
      }
      return !allowNegative && n < 0 ? 0 : n;
    }
    return 0;
  }, [calcExpr, calcAutoThousands, allowNegative]);

  const toggleCalcAutoThousands = () => {
    setCalcAutoThousands((prev) => !prev);
  };

  const handleCalcAppend = (token: string) => {
    setCalcExpr((prev) => {
      if (token === 'C') return '';
      if (token === 'DEL') return prev.slice(0, -1);
      if (token === '=') {
        const evaluated = computeEffectiveMoneyValue(prev, calcAutoThousands, allowNegative);
        if (!evaluated) return prev;
        let n = evaluated.num;
        if (!allowNegative && n < 0) n = 0;
        if (calcAutoThousands) {
          if (Math.abs(n) % 100 === 0) {
            return n === 0 ? '0' : String(n / 1000);
          }
          setCalcAutoThousands(false);
        }
        return formatMoneyString(n);
      }
      if (['+', '-', '*', '/'].includes(token) && !prev.trim()) {
        if (token === '-' && allowNegative) {
          return '-';
        }
        if (isPrivate) {
          return '';
        }
        const currentVal = computeEffectiveMoneyValue(text, isAutoThousands, allowNegative)?.num || 0;
        const { expr } = formatForCalcExpr(currentVal, calcAutoThousands);
        return expr ? `${expr} ${token} ` : '';
      }
      if (['+', '-', '*', '/'].includes(token)) {
        return `${prev.trim()} ${token} `;
      }
      return prev + token;
    });
  };

  const handleQuickAdd = (amount: number) => {
    setCalcExpr((prev) => {
      const currentEffective = prev.trim()
        ? computeEffectiveMoneyValue(prev, calcAutoThousands, allowNegative)
        : null;
      const current = currentEffective ? currentEffective.num : 0;
      let next = current + amount;
      if (!allowNegative && next < 0) next = 0;
      if (calcAutoThousands) {
        if (Math.abs(next) % 100 === 0) {
          return next === 0 ? '' : String(next / 1000);
        }
        setCalcAutoThousands(false);
      }
      return next === 0 ? '' : formatMoneyString(next);
    });
  };

  const handleApplyCalc = () => {
    let finalNum = calcResult;
    if (!allowNegative && finalNum < 0) {
      finalNum = 0;
    }
    const formatted = finalNum === 0 ? '' : formatMoneyString(finalNum);
    if (finalNum === 0) {
      setIsAutoThousands(autoThousands);
      setText('');
    } else if (calcAutoThousands && Math.abs(finalNum) % 100 === 0) {
      setIsAutoThousands(true);
      setText(String(finalNum / 1000));
    } else {
      setIsAutoThousands(false);
      setText(formatted);
    }
    lastEmittedNumRef.current = finalNum;
    onChange(formatted, finalNum);
    setIsCalcOpen(false);
  };

  // Keyboard shortcut listener for popup calculator
  useEffect(() => {
    if (!isCalcOpen) return;

    const onWindowKeyDown = (e: KeyboardEvent) => {
      const activeIsCalcInput =
        calcInputRef.current !== null && document.activeElement === calcInputRef.current;

      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        setIsCalcOpen(false);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        handleApplyCalc();
      } else if (activeIsCalcInput) {
        // Let the editable calculator input handle normal typing directly
        return;
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        handleCalcAppend('DEL');
      } else if (e.key === 'Delete' || e.key.toLowerCase() === 'c') {
        e.preventDefault();
        handleCalcAppend('C');
      } else if (/^[0-9]$/.test(e.key)) {
        e.preventDefault();
        handleCalcAppend(e.key);
      } else if (['+', '-', '*', '/', '(', ')', '.', ','].includes(e.key)) {
        e.preventDefault();
        handleCalcAppend(e.key);
      } else if (['k', 'K', 'm', 'M', 't', 'T', 'r', 'R'].includes(e.key)) {
        e.preventDefault();
        handleCalcAppend(e.key);
      } else if (e.key === '=') {
        e.preventDefault();
        handleCalcAppend('=');
      }
    };

    window.addEventListener('keydown', onWindowKeyDown, true);
    return () => window.removeEventListener('keydown', onWindowKeyDown, true);
  }, [isCalcOpen, calcResult, calcExpr, calcAutoThousands]);

  // Size styling variants
  const sizeClasses = {
    xs: 'px-2 py-1.5 text-base sm:text-xs font-mono-tabular',
    sm: 'px-2.5 py-1.5 text-base sm:text-xs font-mono-tabular',
    md: 'px-3 py-2 text-base sm:text-sm font-mono-tabular',
    lg: 'px-3.5 py-2.5 text-base font-mono-tabular font-bold',
  }[size];

  const calcBtnSize = {
    xs: 'p-1.5 sm:p-1 min-w-[28px] min-h-[28px] flex items-center justify-center',
    sm: 'p-1.5 min-w-[28px] min-h-[28px] flex items-center justify-center',
    md: 'p-2 sm:p-1.5 min-w-[32px] min-h-[32px] flex items-center justify-center',
    lg: 'p-2 min-w-[34px] min-h-[34px] flex items-center justify-center',
  }[size];

  const calcIconSize = {
    xs: 'w-3.5 h-3.5 sm:w-3 sm:h-3',
    sm: 'w-3.5 h-3.5',
    md: 'w-4 h-4',
    lg: 'w-4 h-4',
  }[size];

  const prClass =
    size === 'xs' || size === 'sm'
      ? 'pr-[5rem] sm:pr-[4.75rem]'
      : 'pr-[5.5rem] sm:pr-[5rem]';
  const inputPlaceholder = isAutoThousands ? 'Nhập 50 = 50,000 ₫' : placeholder;
  const showLivePreview = !(isPrivate && !isFocused) && liveEffective !== null && isExpression(text);

  return (
    <div className={`relative inline-block w-full ${className}`}>
      {/* Input Box with x1k Toggle and Calculator Button */}
      <div className="relative flex items-center">
        <input
          ref={inputRef}
          id={id}
          name={name}
          type="text"
          inputMode="decimal"
          value={isPrivate && !isFocused && text.trim() !== '' ? '••••••' : text}
          onChange={handleInputChange}
          onKeyDown={handleKeyDown}
          onFocus={handleFocus}
          onBlur={handleBlur}
          placeholder={inputPlaceholder}
          disabled={disabled}
          required={required}
          title={title}
          autoFocus={autoFocus}
          className={`w-full ${prClass} rounded-lg border bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border-slate-300 dark:border-slate-700 transition-colors focus:outline-none focus:ring-1 ${styleTheme.border} ${sizeClasses} ${inputClassName}`}
        />

        {/* Right-aligned action buttons */}
        <div className="absolute right-1.5 flex items-center gap-1">
          {/* Quick toggle x1k button */}
          <button
            type="button"
            tabIndex={-1}
            disabled={disabled}
            onMouseDown={(e) => e.preventDefault()}
            onClick={toggleAutoThousands}
            title={
              isAutoThousands
                ? 'Đang bật nhân nghìn (×1k). Bấm để tắt.'
                : 'Đang tắt nhân nghìn (×1k). Bấm để bật.'
            }
            className={`px-2 py-1 sm:px-1.5 sm:py-0.5 text-xs sm:text-[10px] font-bold rounded-md transition-colors cursor-pointer select-none min-h-[28px] sm:min-h-0 flex items-center justify-center ${
              isAutoThousands
                ? 'bg-teal-100 dark:bg-teal-900/60 text-teal-700 dark:text-teal-300 border border-teal-300 dark:border-teal-700'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300 border border-slate-200 dark:border-slate-700'
            }`}
          >
            ×1k
          </button>

          {/* Small Calculator Icon Button */}
          <button
            type="button"
            tabIndex={-1}
            disabled={disabled}
            onMouseDown={(e) => e.preventDefault()}
            onClick={openCalculator}
            title="Mở máy tính cộng trừ tiền (Calculator)"
            className={`rounded-md transition-colors ${styleTheme.btn} ${calcBtnSize} cursor-pointer`}
          >
            <Calculator className={calcIconSize} />
          </button>
        </div>
      </div>

      {/* In-flow preview reserves its own space instead of overlapping the next label. */}
      {showLivePreview && (
        <div className="mt-1.5 min-h-5">
          <button
            type="button"
            onMouseDown={(event) => event.preventDefault()}
            onClick={handleCommit}
            className={`flex items-center gap-1.5 px-2 py-0.5 text-[10px] font-mono-tabular font-semibold rounded-md border shadow-xs cursor-pointer animate-in fade-in zoom-in-95 duration-100 ${styleTheme.badge}`}
            title="Bấm vào đây hoặc nhấn Enter để áp dụng kết quả"
          >
            <span>🧮 = {liveEffective.formatted} ₫</span>
            <CornerDownLeft className="w-2.5 h-2.5 opacity-60" />
          </button>
        </div>
      )}

      {/* INTERACTIVE CALCULATOR MODAL OVERLAY */}
      {isCalcOpen && (
        <div
          className="fixed inset-0 z-[9999] flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] animate-in fade-in duration-150"
          onClick={closeCalculator}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Máy tính cộng trừ tiền"
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-xs sm:max-w-sm max-h-[90dvh] overflow-y-auto shadow-2xl p-4 space-y-3.5 animate-in zoom-in-95 duration-150"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Calculator Header */}
            <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <div className={`p-1.5 rounded-lg ${styleTheme.badge}`}>
                  <Calculator className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="text-xs font-bold text-slate-900 dark:text-slate-100">Máy tính cộng trừ tiền</h4>
                  <p className="text-[10px] text-slate-400 dark:text-slate-500">Hỗ trợ phép tính &amp; phím tắt k, tr</p>
                </div>
              </div>
              <button
                type="button"
                onClick={closeCalculator}
                className="p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Display Screen with inline editable input + x1k toggle */}
            <div className="bg-slate-900 text-white p-3.5 rounded-xl space-y-1.5 text-right font-mono-tabular shadow-inner">
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={toggleCalcAutoThousands}
                  title={
                    calcAutoThousands
                      ? 'Đang bật tự động nhân 1,000 (×1k) cho số nhập vào. Bấm để tắt.'
                      : 'Đang tắt nhân 1,000 (nhập số đồng nguyên bản). Bấm để bật ×1k.'
                  }
                  className={`px-2 py-0.5 text-[10px] font-bold rounded-md transition-colors cursor-pointer select-none border shrink-0 ${
                    calcAutoThousands
                      ? 'bg-teal-500/20 text-teal-300 border-teal-400/50'
                      : 'bg-slate-800 text-slate-400 border-slate-700 hover:text-slate-200'
                  }`}
                >
                  ×1k {calcAutoThousands ? 'BẬT' : 'TẮT'}
                </button>
                <input
                  ref={calcInputRef}
                  type="text"
                  value={calcExpr}
                  onChange={(e) => setCalcExpr(e.target.value)}
                  placeholder="0"
                  aria-label="Biểu thức máy tính tiền"
                  className="w-full min-w-0 text-right text-xs sm:text-sm text-slate-200 bg-transparent border-0 outline-none focus:outline-none p-0 placeholder:text-slate-500 font-mono-tabular"
                />
              </div>
              <div className="text-xl sm:text-2xl font-bold text-teal-400 tracking-tight">
                = {formatMoneyString(calcResult)} ₫
              </div>
            </div>

            {/* Quick Add Chips */}
            <div className="space-y-1">
              <span className="text-[10px] font-medium text-slate-400 uppercase tracking-wider block">
                Cộng nhanh (+):
              </span>
              <div className="grid grid-cols-4 gap-1.5">
                {[
                  { label: '+10k', val: 10000 },
                  { label: '+20k', val: 20000 },
                  { label: '+50k', val: 50000 },
                  { label: '+100k', val: 100000 },
                  { label: '+200k', val: 200000 },
                  { label: '+500k', val: 500000 },
                  { label: '+1tr', val: 1000000 },
                  { label: '+2tr', val: 2000000 },
                ].map((chip) => (
                  <button
                    key={chip.label}
                    type="button"
                    onClick={() => handleQuickAdd(chip.val)}
                    className="py-1 px-1.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 active:bg-slate-300 dark:active:bg-slate-600 rounded-lg transition-colors cursor-pointer"
                  >
                    {chip.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Keypad Grid */}
            <div className="grid grid-cols-4 gap-1.5 text-xs font-semibold font-mono-tabular">
              {/* Row 1 */}
              <button
                type="button"
                onClick={() => handleCalcAppend('C')}
                className="py-2.5 rounded-xl bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 hover:bg-rose-200 dark:hover:bg-rose-900/60 active:bg-rose-300 transition-colors cursor-pointer"
              >
                C
              </button>
              <button
                type="button"
                onClick={() => handleCalcAppend('DEL')}
                className="py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 active:bg-slate-300 transition-colors flex items-center justify-center cursor-pointer"
              >
                <Delete className="w-4 h-4" />
              </button>
              <div className="grid grid-cols-2 gap-1">
                <button
                  type="button"
                  onClick={() => handleCalcAppend('(')}
                  className="py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 active:bg-slate-300 transition-colors cursor-pointer"
                >
                  (
                </button>
                <button
                  type="button"
                  onClick={() => handleCalcAppend(')')}
                  className="py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 active:bg-slate-300 transition-colors cursor-pointer"
                >
                  )
                </button>
              </div>
              <button
                type="button"
                onClick={() => handleCalcAppend('/')}
                className="py-2.5 rounded-xl bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 hover:bg-amber-200 dark:hover:bg-amber-900/60 active:bg-amber-300 transition-colors cursor-pointer text-sm"
              >
                ÷
              </button>

              {/* Row 2 */}
              <button
                type="button"
                onClick={() => handleCalcAppend('7')}
                className="py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 active:bg-slate-200 dark:active:bg-slate-600 border border-slate-200/80 dark:border-slate-700 transition-colors cursor-pointer"
              >
                7
              </button>
              <button
                type="button"
                onClick={() => handleCalcAppend('8')}
                className="py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 active:bg-slate-200 dark:active:bg-slate-600 border border-slate-200/80 dark:border-slate-700 transition-colors cursor-pointer"
              >
                8
              </button>
              <button
                type="button"
                onClick={() => handleCalcAppend('9')}
                className="py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 active:bg-slate-200 dark:active:bg-slate-600 border border-slate-200/80 dark:border-slate-700 transition-colors cursor-pointer"
              >
                9
              </button>
              <button
                type="button"
                onClick={() => handleCalcAppend('*')}
                className="py-2.5 rounded-xl bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 hover:bg-amber-200 dark:hover:bg-amber-900/60 active:bg-amber-300 transition-colors cursor-pointer text-sm"
              >
                ×
              </button>

              {/* Row 3 */}
              <button
                type="button"
                onClick={() => handleCalcAppend('4')}
                className="py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 active:bg-slate-200 dark:active:bg-slate-600 border border-slate-200/80 dark:border-slate-700 transition-colors cursor-pointer"
              >
                4
              </button>
              <button
                type="button"
                onClick={() => handleCalcAppend('5')}
                className="py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 active:bg-slate-200 dark:active:bg-slate-600 border border-slate-200/80 dark:border-slate-700 transition-colors cursor-pointer"
              >
                5
              </button>
              <button
                type="button"
                onClick={() => handleCalcAppend('6')}
                className="py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 active:bg-slate-200 dark:active:bg-slate-600 border border-slate-200/80 dark:border-slate-700 transition-colors cursor-pointer"
              >
                6
              </button>
              <button
                type="button"
                onClick={() => handleCalcAppend('-')}
                className="py-2.5 rounded-xl bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 hover:bg-amber-200 dark:hover:bg-amber-900/60 active:bg-amber-300 transition-colors cursor-pointer text-sm"
              >
                −
              </button>

              {/* Row 4 */}
              <button
                type="button"
                onClick={() => handleCalcAppend('1')}
                className="py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 active:bg-slate-200 dark:active:bg-slate-600 border border-slate-200/80 dark:border-slate-700 transition-colors cursor-pointer"
              >
                1
              </button>
              <button
                type="button"
                onClick={() => handleCalcAppend('2')}
                className="py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 active:bg-slate-200 dark:active:bg-slate-600 border border-slate-200/80 dark:border-slate-700 transition-colors cursor-pointer"
              >
                2
              </button>
              <button
                type="button"
                onClick={() => handleCalcAppend('3')}
                className="py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 active:bg-slate-200 dark:active:bg-slate-600 border border-slate-200/80 dark:border-slate-700 transition-colors cursor-pointer"
              >
                3
              </button>
              <button
                type="button"
                onClick={() => handleCalcAppend('+')}
                className="py-2.5 rounded-xl bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 hover:bg-amber-200 dark:hover:bg-amber-900/60 active:bg-amber-300 transition-colors cursor-pointer text-sm"
              >
                +
              </button>

              {/* Row 5 */}
              <button
                type="button"
                onClick={() => handleCalcAppend('0')}
                className="py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 active:bg-slate-200 dark:active:bg-slate-600 border border-slate-200/80 dark:border-slate-700 transition-colors cursor-pointer"
              >
                0
              </button>
              <button
                type="button"
                onClick={() => handleCalcAppend('000')}
                className="py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 active:bg-slate-200 dark:active:bg-slate-600 border border-slate-200/80 dark:border-slate-700 transition-colors cursor-pointer text-[11px]"
              >
                000
              </button>
              <button
                type="button"
                onClick={() => handleCalcAppend('.')}
                className="py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 active:bg-slate-200 dark:active:bg-slate-600 border border-slate-200/80 dark:border-slate-700 transition-colors cursor-pointer text-sm font-bold"
              >
                .
              </button>
              <button
                type="button"
                onClick={() => handleCalcAppend('=')}
                className="py-2.5 rounded-xl bg-teal-600 text-white hover:bg-teal-700 active:bg-teal-800 transition-colors cursor-pointer text-sm"
              >
                =
              </button>
            </div>

            {/* Bottom Actions */}
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={closeCalculator}
                className="px-3 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition-colors cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={handleApplyCalc}
                className={`px-4 py-2 text-xs font-semibold rounded-xl shadow-xs transition-colors flex items-center gap-1.5 cursor-pointer ${styleTheme.primary}`}
              >
                <Check className="w-3.5 h-3.5" />
                <span>Áp dụng ({formatMoneyString(calcResult)} ₫)</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
