import type { ReactNode } from 'react';
import { motion } from 'motion/react';
import { cn } from '@/domain/cn';
import { SPRING_SNAPPY } from '@/design/animations';

export interface TabOption<T extends string = string> {
  id: T;
  label: string;
  icon?: ReactNode;
  badge?: string | number;
}

interface SegmentedTabsProps<T extends string> {
  options: TabOption<T>[];
  value: T;
  onChange: (value: T) => void;
  layoutId: string;
  className?: string;
}

export function SegmentedTabs<T extends string>({
  options,
  value,
  onChange,
  layoutId,
  className,
}: SegmentedTabsProps<T>) {
  return (
    <div
      className={cn(
        'inline-flex items-center gap-1 rounded-2xl bg-[var(--bg-subtle)] p-1.5 border border-[var(--border-subtle)] overflow-x-auto max-w-full',
        className,
      )}
      role="tablist"
    >
      {options.map((tab) => {
        const active = tab.id === value;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(tab.id)}
            className={cn(
              'relative z-10 min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-semibold flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer select-none',
              active ? 'text-[var(--text-primary)]' : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]',
            )}
          >
            {active && (
              <motion.span
                layoutId={layoutId}
                transition={SPRING_SNAPPY}
                className="absolute inset-0 -z-10 rounded-xl bg-[var(--bg-surface)] shadow-sm border border-[var(--border-subtle)]"
              />
            )}
            {tab.icon && <span className="shrink-0">{tab.icon}</span>}
            <span>{tab.label}</span>
            {tab.badge !== undefined && (
              <span className="ml-0.5 rounded-full bg-indigo-500/15 px-1.5 py-0.2 text-[10px] font-bold text-indigo-600 dark:text-indigo-300 tabular-nums">
                {tab.badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
