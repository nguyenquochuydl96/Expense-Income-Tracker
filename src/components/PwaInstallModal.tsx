import React, { useEffect } from 'react';
import { X, Smartphone, Download, Share, PlusSquare, CheckCircle2, Sparkles } from 'lucide-react';
import { PigIcon, SiameseCatIcon } from '../utils/categoryIcons';
import { motion, AnimatePresence } from 'motion/react';

interface PwaInstallModalProps {
  isOpen: boolean;
  onClose: () => void;
  deferredPrompt: any;
  onInstallSuccess: () => void;
}

export const PwaInstallModal: React.FC<PwaInstallModalProps> = ({
  isOpen,
  onClose,
  deferredPrompt,
  onInstallSuccess,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  // Detect iOS
  const isIos =
    typeof navigator !== 'undefined' &&
    (/iPad|iPhone|iPod/.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));

  const handleInstallClick = async () => {
    if (!deferredPrompt) return;
    try {
      deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === 'accepted') {
        onInstallSuccess();
        onClose();
      }
    } catch {
      // ignore
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key="pwa-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          className="fixed inset-0 z-[9999] bg-slate-950/70 backdrop-blur-xs flex items-start sm:items-center justify-center p-3 sm:p-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] sm:py-8 overflow-y-auto cursor-pointer"
          onClick={onClose}
        >
          <motion.div
            key="pwa-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="pwa-install-title"
            initial={{ opacity: 0, scale: 0.95, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 16 }}
            transition={{ type: 'spring', damping: 26, stiffness: 360 }}
            className="bg-white dark:bg-slate-900 rounded-2xl max-w-sm w-full p-5 sm:p-6 shadow-2xl border border-slate-200 dark:border-slate-800 relative cursor-default my-auto"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Close Button */}
        <button
          type="button"
          onClick={onClose}
          className="absolute top-3 right-3 min-h-[44px] min-w-[44px] p-2 rounded-full text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer flex items-center justify-center"
          aria-label="Đóng cửa sổ cài đặt"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Brand Icon */}
        <div className="flex flex-col items-center text-center mb-4">
          <div className="flex items-center -space-x-3 p-1.5 rounded-2xl bg-indigo-950 dark:bg-[#1a2229] shadow-md mb-3 border border-indigo-900 dark:border-slate-700/80">
            <div className="w-12 h-12 rounded-full bg-rose-100 dark:bg-[#311d26] border border-transparent dark:border-rose-400/50 ring-2 ring-white/90 dark:ring-[#1a2229] flex items-center justify-center shadow-xs z-10">
              <PigIcon className="w-7 h-7" />
            </div>
            <div className="w-12 h-12 rounded-full bg-[#FAF4EE] dark:bg-[#2d2418] border border-transparent dark:border-amber-400/50 ring-2 ring-white/90 dark:ring-[#1a2229] flex items-center justify-center shadow-xs z-0">
              <SiameseCatIcon className="w-7 h-7" />
            </div>
          </div>
          <h3 id="pwa-install-title" className="text-base font-bold text-slate-900 dark:text-slate-100 tracking-tight">
            Cài đặt Heo &amp; Mèo vào điện thoại
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Mở nhanh từ màn hình chính · Trải nghiệm toàn màn hình như ứng dụng native
          </p>
        </div>

        {/* Native Prompt Available (Android / Chrome / Edge) */}
        {deferredPrompt ? (
          <div className="space-y-3">
            <div className="p-3 bg-emerald-50 dark:bg-emerald-950/40 rounded-xl border border-emerald-200/80 dark:border-emerald-800 text-xs text-emerald-900 dark:text-emerald-200 flex items-center gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span>Thiết bị của bạn đã sẵn sàng cài đặt chỉ với 1 cú chạm!</span>
            </div>
            <button
              type="button"
              onClick={handleInstallClick}
              className="w-full py-2.5 px-4 rounded-xl font-bold text-xs text-white bg-indigo-950 hover:bg-indigo-900 dark:bg-indigo-600 dark:hover:bg-indigo-700 active:scale-98 transition-all flex items-center justify-center gap-2 shadow-md cursor-pointer"
            >
              <Download className="w-4 h-4 text-amber-300" />
              <span>Cài đặt ngay vào màn hình chính</span>
            </button>
          </div>
        ) : isIos ? (
          /* iOS Safari Guide */
          <div className="space-y-3 text-xs text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/60 p-3.5 rounded-xl border border-slate-200/80 dark:border-slate-700">
            <div className="font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5 text-xs">
              <Smartphone className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
              <span>Hướng dẫn cho iPhone / iPad (Safari):</span>
            </div>
            <ol className="list-decimal pl-4 space-y-2 text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
              <li>
                Ở thanh dưới cùng của Safari, bấm nút <strong>Chia sẻ (Share)</strong>{' '}
                <Share className="w-3.5 h-3.5 inline text-sky-600 dark:text-sky-400" />.
              </li>
              <li>
                Cuộn xuống và chọn <strong>Thêm vào MH chính (Add to Home Screen)</strong>{' '}
                <PlusSquare className="w-3.5 h-3.5 inline text-slate-700 dark:text-slate-300" />.
              </li>
              <li>
                Bấm <strong>Thêm (Add)</strong> ở góc trên bên phải. App sẽ xuất hiện ngay trên màn hình điện thoại với biểu tượng Heo &amp; Mèo!
              </li>
            </ol>
          </div>
        ) : (
          /* General Desktop / Other browsers */
          <div className="space-y-3 text-xs text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/60 p-3.5 rounded-xl border border-slate-200/80 dark:border-slate-700">
            <div className="font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5 text-xs">
              <Sparkles className="w-4 h-4 text-amber-500" />
              <span>Cách thêm vào màn hình chính:</span>
            </div>
            <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
              Trên trình duyệt điện thoại (Chrome/Cốc Cốc/Samsung Internet), mở menu <strong>⋮</strong> ở góc trên ➔ chọn <strong>"Cài đặt ứng dụng"</strong> hoặc <strong>"Thêm vào màn hình chính"</strong>.
            </p>
          </div>
        )}

        <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex justify-center">
          <button
            type="button"
            onClick={onClose}
            className="text-xs font-semibold text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 transition-colors cursor-pointer"
          >
            Đóng
          </button>
        </div>
      </motion.div>
    </motion.div>
  )}
</AnimatePresence>
  );
};
