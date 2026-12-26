import { useEffect, useState } from 'react';

import { TRICK_HOLD_MS } from '../../table/motion/timing.js';

/**
 * Purely presentational: when the server reports a newly completed trick, keep that trick on
 * the felt for {@link TRICK_HOLD_MS} (winner highlighted) before it is swept away. Without
 * this, the final card of a trick would never be visible because the server clears
 * `currentTrick` in the same transition.
 *
 * State is derived during render so children mounting in the same pass (e.g. freshly drawn
 * cards) already know a trick is resolving and can delay their entrance.
 *
 * @param {Array<object>} completedTricks Server `completedTricks` list.
 * @param {string} handKey Stable key of the current hand (`tableId:handNumber`).
 * @returns {object | null} The trick being presented, or null.
 */
export default function useTrickPresentation(completedTricks, handKey) {
  const count = completedTricks.length;
  const [tracked, setTracked] = useState({ handKey, count });
  const [resolving, setResolving] = useState(/** @type {object | null} */ (null));

  if (tracked.handKey !== handKey || tracked.count !== count) {
    const isNewTrick = tracked.handKey === handKey && count > tracked.count;
    setTracked({ handKey, count });
    setResolving(isNewTrick ? completedTricks[count - 1] : null);
  }

  useEffect(() => {
    if (!resolving) {
      return undefined;
    }

    const timer = setTimeout(() => setResolving(null), TRICK_HOLD_MS);
    return () => clearTimeout(timer);
  }, [resolving]);

  return resolving;
}
