import React from 'react';
import { motion, AnimatePresence } from 'motion/react';

export type ToastVariant = 'success' | 'info' | 'error';

export interface ToastItem {
  id: string;
  message: string;
  variant: ToastVariant;
}

interface StatusToastProps {
  toasts: ToastItem[];
  onClose: (id: string) => void;
}

export const StatusToast: React.FC<StatusToastProps> = ({ toasts, onClose }) => {
  return (
    <div
      className="fixed bottom-6 inset-x-4 sm:inset-x-auto sm:right-6 sm:w-auto z-50 flex flex-col items-center sm:items-end gap-2 pointer-events-none"
      aria-live="polite"
    >
      <AnimatePresence initial={false}>
        {toasts.map((toast) => {
          const isError = toast.variant === 'error';
          return (
            <motion.div
              key={toast.id}
              layout
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 12 }}
              transition={{ duration: 0.15 }}
              className="pointer-events-auto max-w-md w-full sm:w-auto"
            >
              <div
                id="status-toast"
                role={isError ? 'alert' : 'status'}
                className={`flex items-center gap-3 px-4 py-3 rounded-xl border shadow-lg backdrop-blur-md text-white font-inter text-[13px] ${
                  isError
                    ? 'bg-rose-950/90 border-rose-500/40'
                    : 'bg-[#062456]/90 border-white/[0.18]'
                }`}
              >
                <span
                  className={`inline-block w-2 h-2 rounded-full shrink-0 ${
                    isError ? 'bg-rose-400' : 'bg-[#108E99]'
                  }`}
                />
                <span className={isError ? 'text-rose-100' : 'text-[#C9CAB6]'}>
                  {toast.message}
                </span>
                <button
                  onClick={() => onClose(toast.id)}
                  type="button"
                  className="ml-2 text-white/60 hover:text-white transition-colors cursor-pointer text-xs shrink-0"
                  aria-label="Close notification"
                >
                  ✕
                </button>
              </div>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
};
