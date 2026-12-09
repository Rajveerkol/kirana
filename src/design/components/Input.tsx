import { forwardRef, type InputHTMLAttributes, type ReactNode } from 'react';
import { cn } from '@/domain/cn';

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  hint?: string;
  leftIcon?: ReactNode;
  rightSlot?: ReactNode;
  containerClassName?: string;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { label, error, hint, leftIcon, rightSlot, containerClassName, className, id, ...props },
  ref,
) {
  const inputId = id ?? (label ? label.toLowerCase().replace(/\s+/g, '-') : undefined);

  return (
    <div className={cn('flex flex-col gap-1.5', containerClassName)}>
      {label && (
        <label
          htmlFor={inputId}
          className="text-xs font-semibold tracking-wide text-[var(--text-secondary)] uppercase"
        >
          {label}
        </label>
      )}
      <div
        className={cn(
          'relative flex items-center rounded-xl border bg-[var(--bg-surface)] transition-all focus-within:ring-2 focus-within:ring-indigo-500/40 focus-within:border-indigo-500',
          error
            ? 'border-red-500 animate-shake focus-within:ring-red-500/30'
            : 'border-[var(--border-strong)]',
        )}
      >
        {leftIcon && (
          <span className="pl-3.5 text-[var(--text-muted)] shrink-0 flex items-center">
            {leftIcon}
          </span>
        )}
        <input
          ref={ref}
          id={inputId}
          className={cn(
            'w-full min-h-[44px] bg-transparent px-3.5 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none disabled:opacity-50',
            leftIcon && 'pl-2.5',
            rightSlot && 'pr-2',
            className,
          )}
          {...props}
        />
        {rightSlot && <div className="pr-2 shrink-0 flex items-center">{rightSlot}</div>}
      </div>
      {error && <p className="text-xs font-medium text-red-500">{error}</p>}
      {!error && hint && <p className="text-xs text-[var(--text-muted)]">{hint}</p>}
    </div>
  );
});
