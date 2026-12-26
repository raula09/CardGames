import { motion } from 'motion/react';

import { EASE_OUT } from '../motion/timing.js';

/**
 * Number that pops whenever its value changes (scores, stakes).
 *
 * @param {{ value: number | string, className?: string, testId?: string }} props
 * @returns {import('react').JSX.Element}
 */
export default function AnimatedNumber({ value, className = '', testId }) {
  return (
    <span className={`relative inline-block tabular-nums ${className}`} data-testid={testId}>
      <motion.span
        key={String(value)}
        className="inline-block"
        initial={{ scale: 1.14 }}
        animate={{ scale: 1 }}
        transition={{ duration: 0.2, ease: EASE_OUT }}
      >
        {value}
      </motion.span>
    </span>
  );
}
