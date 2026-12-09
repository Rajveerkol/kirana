import type { ReactNode } from 'react';
import { cn } from '@/domain/cn';

export type BadgeTone = 'neutral' | 'indigo' | 'success' | 'warning' | 'danger' | 'blue';

const toneMap: Record<BadgeTone, string> = {
  neutral: 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-[var(--border-subtle)]',
  indigo: 'bg-indigo-500/12 text-indigo-600 dark:text-indigo-300 border-indigo-500/20',
  blue: 'bg-blue-500/12 text-blue-600 dark:text-blue-300 border-blue-500/20',
  success: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/20',
  warning: 'bg-amber-500/14 text-amber-700 dark:text-amber-300 border-amber-500/25',
  danger: 'bg-red-500/12 text-red-700 dark:text-red-300 border-red-500/25',
};

interface BadgeProps {
  tone?: BadgeTone;
  pulse?: boolean;
  icon?: ReactNode;
  children: ReactNode;
  className?: string;
}

export function Badge({ tone = 'neutral', pulse = false, icon, children, className }: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tracking-tight whitespace-nowrap',
        toneMap[tone],
        pulse && 'pulse-warning',
        className,
      )}
    >
      {icon && <span className="shrink-0 flex items-center">{icon}</span>}
      {children}
    </span>
  );
}
