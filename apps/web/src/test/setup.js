import '@testing-library/jest-dom';
import { MotionGlobalConfig } from 'motion/react';

/**
 * Global Vitest setup. Importing jest-dom registers the extra DOM matchers
 * (e.g. `toBeInTheDocument`) on `expect`.
 *
 * Animations are skipped so card flights/exits resolve instantly and deterministically in jsdom.
 *
 * Per-test cleanup of the Zustand store and QueryClient happens in each test file so that
 * module-level SignalR state cannot leak between tests.
 */
MotionGlobalConfig.skipAnimations = true;
