import { useEffect, useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { X } from 'lucide-react';
import { backdropVariants, bottomSheetVariants, modalVariants } from '@/design/animations';
import { cn } from '@/domain/cn';

interface BottomSheetProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  footer?: ReactNode;
  maxWidthClass?: string;
  children: ReactNode;
}

function useIsDesktop(): boolean {
  const [isDesktop, setIsDesktop] = useState(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(min-width: 640px)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(min-width: 640px)');
    const onChange = (e: MediaQueryListEvent) => setIsDesktop(e.matches);
    setIsDesktop(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  return isDesktop;
}

export function BottomSheet({
  open,
  onClose,
  title,
  subtitle,
  footer,
  maxWidthClass = 'sm:max-w-lg',
  children,
}: BottomSheetProps) {
  const isDesktop = useIsDesktop();

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center"
          role="dialog"
          aria-modal="true"
        >
          <motion.div
            variants={backdropVariants}
            initial="hidden"
            animate="visible"
            exit="exit"
            onClick={onClose}
            className="fixed inset-0 bg-slate-950/55 backdrop-blur-[2px]"
          />

          {!isDesktop ? (
            <motion.div
              key="mobile-sheet"
              variants={bottomSheetVariants}
              initial="hidden"
              animate="visible"
              exit="exit"
              drag="y"
              dragConstraints={{ top: 0, bottom: 260 }}
              dragElastic={{ top: 0, bottom: 0.35 }}
              onDragEnd={(_, info) => {
                if (info.offset.y > 110 || info.velocity.y > 500) {
                  onClose();
                }
              }}
              className="relative z-10 w-full max-h-[92dvh] flex flex-col rounded-t-3xl border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-[var(--shadow-elevated)]"
            >
              <div className="flex justify-center pt-2.5 pb-1 cursor-grab active:cursor-grabbing">
                <div className="h-1.5 w-11 rounded-full bg-slate-300 dark:bg-slate-600" />
              </div>

              {(title || subtitle) && (
                <div className="flex items-start justify-between gap-3 px-5 pt-2 pb-3 border-b border-[var(--border-subtle)]">
                  <div>
                    {title && (
                      <h2 className="text-base font-bold text-[var(--text-primary)] tracking-tight">
                        {title}
                      </h2>
                    )}
                    {subtitle && (
                      <p className="text-xs text-[var(--text-muted)] mt-0.5">{subtitle}</p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={onClose}
                    aria-label="Close panel"
                    className="min-h-[40px] min-w-[40px] -mr-2 flex items-center justify-center rounded-xl text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>
              )}

              <div className="flex-1 overflow-y-auto px-5 py-4 overscroll-contain">{children}</div>

              {footer && (
                <div className="border-t border-[var(--border-subtle)] px-5 py-3.5 pb-[max(0.875rem,var(--safe-bottom))] bg-[var(--bg-surface)]">
                  {footer}
                </div>
              )}
            </motion.div>
          ) : (
            <motion.div
              key="desktop-modal"
              variants={modalVariants}
              initial="hidden"
              animate="visible"
              exit="exit"
              className={cn(
                'relative z-10 w-full max-h-[88dvh] flex flex-col rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-[var(--shadow-elevated)] mx-4 overflow-hidden',
                maxWidthClass,
              )}
            >
              {(title || subtitle) && (
                <div className="flex items-start justify-between gap-3 px-6 pt-5 pb-4 border-b border-[var(--border-subtle)]">
                  <div>
                    {title && (
                      <h2 className="text-lg font-bold text-[var(--text-primary)] tracking-tight">
                        {title}
                      </h2>
                    )}
                    {subtitle && (
                      <p className="text-xs text-[var(--text-muted)] mt-0.5">{subtitle}</p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={onClose}
                    aria-label="Close modal"
                    className="min-h-[40px] min-w-[40px] -mr-2 flex items-center justify-center rounded-xl text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>
              )}

              <div className="flex-1 overflow-y-auto px-6 py-4">{children}</div>

              {footer && (
                <div className="border-t border-[var(--border-subtle)] px-6 py-4 bg-[var(--bg-surface)]">
                  {footer}
                </div>
              )}
            </motion.div>
          )}
        </div>
      )}
    </AnimatePresence>
  );
}
