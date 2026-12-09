import type { Variants, Transition } from 'motion/react';

/**
 * Spring & easing presets calibrated for mid-range Android 60fps performance
 * (transform & opacity only, non-blocking fast route switches).
 */
export const SPRING_SNAPPY: Transition = {
  type: 'spring',
  stiffness: 480,
  damping: 36,
  mass: 0.75,
};

export const SPRING_GENTLE: Transition = {
  type: 'spring',
  stiffness: 340,
  damping: 30,
  mass: 0.8,
};

export const EASE_SMOOTH: Transition = {
  duration: 0.14,
  ease: [0.22, 1, 0.36, 1],
};

export const pageTransitionVariants: Variants = {
  initial: { opacity: 0.9, y: 5 },
  animate: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.14, ease: [0.22, 1, 0.36, 1] },
  },
  exit: {
    opacity: 0,
    transition: { duration: 0.08 },
  },
};

export const staggerContainerVariants: Variants = {
  hidden: { opacity: 0.92 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.015,
      delayChildren: 0,
    },
  },
};

export const staggerItemVariants: Variants = {
  hidden: { opacity: 0.88, y: 6 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.14, ease: [0.22, 1, 0.36, 1] },
  },
};

export const bottomSheetVariants: Variants = {
  hidden: { y: '100%', opacity: 0.85 },
  visible: {
    y: 0,
    opacity: 1,
    transition: SPRING_SNAPPY,
  },
  exit: {
    y: '100%',
    opacity: 0.6,
    transition: { duration: 0.14, ease: [0.4, 0, 1, 1] },
  },
};

export const modalVariants: Variants = {
  hidden: { opacity: 0, scale: 0.96, y: 6 },
  visible: {
    opacity: 1,
    scale: 1,
    y: 0,
    transition: SPRING_SNAPPY,
  },
  exit: {
    opacity: 0,
    scale: 0.97,
    transition: { duration: 0.12 },
  },
};

export const backdropVariants: Variants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: { duration: 0.12 } },
  exit: { opacity: 0, transition: { duration: 0.1 } },
};
