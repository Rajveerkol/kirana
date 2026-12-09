import { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'motion/react';
import { formatINR } from '@/domain/money';
import { cn } from '@/domain/cn';

interface AnimatedNumberProps {
  value: number;
  format?: 'inr' | 'integer' | 'decimal';
  compact?: boolean;
  durationMs?: number;
  className?: string;
}

export function AnimatedNumber({
  value,
  format = 'integer',
  compact = false,
  durationMs = 450,
  className,
}: AnimatedNumberProps) {
  const shouldReduce = useReducedMotion();
  const [displayValue, setDisplayValue] = useState(value);
  const previousRef = useRef(value);

  useEffect(() => {
    if (shouldReduce) {
      setDisplayValue(value);
      previousRef.current = value;
      return;
    }

    const startVal = previousRef.current;
    const diff = value - startVal;
    if (diff === 0) return;

    const startTime = performance.now();
    let frameId = 0;

    const tick = (now: number) => {
      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / durationMs);
      // easeOutExpo
      const eased = progress === 1 ? 1 : 1 - Math.pow(2, -10 * progress);
      const current = startVal + diff * eased;
      setDisplayValue(current);
      if (progress < 1) {
        frameId = requestAnimationFrame(tick);
      } else {
        previousRef.current = value;
      }
    };

    frameId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frameId);
      previousRef.current = value;
    };
  }, [value, durationMs, shouldReduce]);

  let formatted: string;
  if (format === 'inr') {
    formatted = formatINR(Math.round(displayValue), { compact });
  } else if (format === 'decimal') {
    formatted = displayValue.toFixed(1);
  } else {
    formatted = new Intl.NumberFormat('en-IN').format(Math.round(displayValue));
  }

  return <span className={cn('tabular-nums', className)}>{formatted}</span>;
}
