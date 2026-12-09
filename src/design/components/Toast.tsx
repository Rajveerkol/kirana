import { AnimatePresence, motion } from 'motion/react';
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { useUIStore, type ToastType } from '@/store/useUIStore';
import { cn } from '@/domain/cn';

const toastIcons: Record<ToastType, typeof CheckCircle2> = {
  success: CheckCircle2,
  error: XCircle,
  warning: AlertTriangle,
  info: Info,
};

const toastTone: Record<ToastType, string> = {
  success: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300',
  error: 'border-red-500/35 bg-red-500/10 text-red-600 dark:text-red-300 animate-shake',
  warning: 'border-amber-500/35 bg-amber-500/10 text-amber-600 dark:text-amber-300',
  info: 'border-indigo-500/30 bg-indigo-500/10 text-indigo-600 dark:text-indigo-300',
};

export function ToastViewport() {
  const { toasts, dismissToast } = useUIStore();

  return (
    <div
      aria-live="polite"
      className="fixed top-[max(0.75rem,var(--safe-top))] right-3 left-3 sm:left-auto sm:w-96 z-[70] flex flex-col gap-2 pointer-events-none"
    >
      <AnimatePresence mode="popLayout">
        {toasts.map((item) => {
          const Icon = toastIcons[item.type];
          return (
            <motion.div
              key={item.id}
              layout
              initial={{ opacity: 0, y: -16, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -10, scale: 0.96 }}
              transition={{ type: 'spring', stiffness: 450, damping: 32 }}
              className="pointer-events-auto flex items-start gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 backdrop-blur-md p-3.5 shadow-[var(--shadow-elevated)]"
            >
              <div
                className={cn(
                  'h-8 w-8 rounded-xl border flex items-center justify-center shrink-0',
                  toastTone[item.type],
                )}
              >
                <Icon className="h-4.5 w-4.5" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold text-[var(--text-primary)] leading-tight">
                  {item.title}
                </p>
                {item.description && (
                  <p className="text-xs text-[var(--text-muted)] mt-0.5 leading-snug">
                    {item.description}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => dismissToast(item.id)}
                aria-label="Dismiss notification"
                className="h-7 w-7 rounded-lg flex items-center justify-center text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] cursor-pointer shrink-0"
              >
                <X className="h-4 w-4" />
              </button>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
