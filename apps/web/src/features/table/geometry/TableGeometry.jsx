import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
} from 'react';
import { useAnimate, usePresence, useReducedMotion } from 'motion/react';

import { usePreferencesStore } from '../../preferences/usePreferencesStore.js';
import {
  EASE_IN_OUT,
  EASE_OUT,
  PLAY_DURATION,
  SWEEP_DURATION,
  getScaledDuration,
} from '../motion/timing.js';

/**
 * @typedef {Object} TableGeometry
 * @property {(key: string, el: HTMLElement | null) => void} register Registers a named anchor element.
 * @property {(key: string | null | undefined) => DOMRect | null} getRect Reads an anchor's current rect.
 */

/** @type {import('react').Context<TableGeometry | null>} */
const TableGeometryContext = createContext(null);

/**
 * Provides named DOM anchors (deck, seats) so cards can fly between real on-screen positions
 * regardless of viewport size or layout.
 *
 * @param {{ children: import('react').ReactNode }} props
 * @returns {import('react').JSX.Element}
 */
export function TableGeometryProvider({ children }) {
  const anchorsRef = useRef(/** @type {Map<string, HTMLElement>} */ (new Map()));

  const value = useMemo(
    () => ({
      register: (key, el) => {
        if (el) {
          anchorsRef.current.set(key, el);
        } else {
          anchorsRef.current.delete(key);
        }
      },
      getRect: (key) => {
        if (!key) {
          return null;
        }
        const el = anchorsRef.current.get(key);
        return el ? el.getBoundingClientRect() : null;
      },
    }),
    [],
  );

  return <TableGeometryContext.Provider value={value}>{children}</TableGeometryContext.Provider>;
}

/**
 * Returns a callback ref that registers the element as a named anchor.
 *
 * @param {string} key Anchor name, e.g. `deck` or `seat-2`.
 * @returns {(el: HTMLElement | null) => void} Callback ref.
 */
export function useTableAnchor(key) {
  const geometry = useContext(TableGeometryContext);

  return useCallback(
    (el) => {
      geometry?.register(key, el);
    },
    [geometry, key],
  );
}

/**
 * Computes the centre-to-centre offset from an element to a named anchor.
 *
 * @param {TableGeometry | null} geometry Geometry registry.
 * @param {string | null | undefined} key Anchor key.
 * @param {HTMLElement | null} el Element to measure.
 * @returns {{ x: number, y: number } | null} Offset, or null when unmeasurable.
 */
function measureOffset(geometry, key, el) {
  if (!geometry || !key || !el) {
    return null;
  }

  const target = geometry.getRect(key);
  if (!target || (target.width === 0 && target.height === 0)) {
    return null;
  }

  const self = el.getBoundingClientRect();

  return {
    x: target.left + target.width / 2 - (self.left + self.width / 2),
    y: target.top + target.height / 2 - (self.top + self.height / 2),
  };
}

/**
 * Wrapper that flies its children in from a named anchor on mount and (inside
 * `AnimatePresence`) sweeps them out to another anchor on exit.
 *
 * Mount-time props (`from`, `delay`, ...) are read once; `exitTo` is read at exit time.
 *
 * @param {Object} props
 * @param {string | null} [props.from] Anchor to fly in from (null = gentle fade/scale in).
 * @param {string | null} [props.exitTo] Anchor to sweep to on exit (null = fade out).
 * @param {number} [props.delay=0] Seconds before the flight starts.
 * @param {number} [props.duration=PLAY_DURATION] Flight duration in seconds.
 * @param {number} [props.fromRotate=0] Starting rotation (deg) for a natural toss.
 * @param {number} [props.fromScale=1] Starting scale.
 * @param {string} [props.className] Classes for the wrapper.
 * @param {import('react').CSSProperties} [props.style] Inline styles for the wrapper.
 * @param {string} [props.testId] Optional data-testid.
 * @param {import('react').ReactNode} props.children
 * @returns {import('react').JSX.Element}
 */
export function FlyCard({
  from = null,
  exitTo = null,
  delay = 0,
  duration = PLAY_DURATION,
  fromRotate = 0,
  fromScale = 1,
  className = '',
  style,
  testId,
  children,
}) {
  const geometry = useContext(TableGeometryContext);
  const [scope, animate] = useAnimate();
  const [isPresent, safeToRemove] = usePresence();
  const reduceMotion = useReducedMotion();
  const animationSpeed = usePreferencesStore((state) => state.animationSpeed);
  // The OS preference and the app preference are independent: either one kills the flight.
  const effectivelyReduced = Boolean(reduceMotion) || animationSpeed === 'reduced';
  const flightDuration = getScaledDuration(duration, animationSpeed);
  const sweepDuration = getScaledDuration(SWEEP_DURATION, animationSpeed);
  const exitToRef = useRef(exitTo);

  useEffect(() => {
    exitToRef.current = exitTo;
  }, [exitTo]);

  useLayoutEffect(() => {
    const el = scope.current;
    if (!el) {
      return;
    }

    const offset = measureOffset(geometry, from, el);
    el.style.opacity = '0';

    if (effectivelyReduced) {
      animate(el, { opacity: [0, 1] }, { delay: 0, duration: 0.18, ease: EASE_OUT });
    } else if (offset) {
      // `motion` 12.43 animates full transform strings more reliably than shorthand props
      // (x/y/scale/rotate) when several of them are combined on the same element.
      animate(
        el,
        {
          transform: [
            `translate3d(${offset.x}px, ${offset.y}px, 0) scale(${fromScale}) rotate(${fromRotate}deg)`,
            'translate3d(0px, 0px, 0) scale(1) rotate(0deg)',
          ],
          opacity: [0, 1, 1],
        },
        {
          delay,
          duration: flightDuration,
          ease: EASE_OUT,
          opacity: { delay, duration: flightDuration * 0.28 },
        },
      );
    } else {
      animate(
        el,
        { opacity: [0, 1], transform: ['scale(0.94)', 'scale(1)'] },
        { delay, duration: 0.22, ease: EASE_OUT },
      );
    }
    // Mount-only: flight origin and delay are captured when the card first appears.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (isPresent) {
      return;
    }

    const el = scope.current;

    if (!el) {
      safeToRemove?.();
      return;
    }

    const offset = measureOffset(geometry, exitToRef.current, el);

    let controls;

    if (effectivelyReduced) {
      controls = animate(el, { opacity: 0 }, { duration: 0.15, ease: EASE_OUT });
    } else if (offset) {
      controls = animate(
        el,
        {
          transform: [
            'translate3d(0px, 0px, 0) scale(1) rotate(0deg)',
            `translate3d(${offset.x}px, ${offset.y}px, 0) scale(0.55) rotate(0deg)`,
          ],
          opacity: [1, 1, 0],
        },
        { duration: sweepDuration, ease: EASE_IN_OUT },
      );
    } else {
      controls = animate(
        el,
        { opacity: 0, transform: 'scale(0.94)' },
        { duration: 0.18, ease: EASE_OUT },
      );
    }

    controls.then(() => safeToRemove?.());
  }, [isPresent, animate, geometry, safeToRemove, scope, effectivelyReduced, sweepDuration]);

  return (
    <div ref={scope} className={className} style={style} data-testid={testId}>
      {children}
    </div>
  );
}
