import { Suspense, lazy } from 'react';

import HomeScreen from './features/home/HomeScreen.jsx';
import LobbyShell from './features/lobby/LobbyShell.jsx';
import LoungeNav from './features/shared/components/LoungeNav.jsx';
import ProfileSettingsScreen from './features/preferences/ProfileSettingsScreen.jsx';
import { useBuraTableStore } from './features/table/store/useBuraTableStore.js';
import { useNavigationStore } from './features/navigation/useNavigationStore.js';
import { useApplyThemePreferences } from './features/preferences/usePreferencesStore.js';
import { OrnamentEmblem } from './features/shared/components/GeorgianOrnament.jsx';

const BuraTable = lazy(() => import('./features/games/bura/BuraTable.jsx'));
const JokerTable = lazy(() => import('./features/games/joker/JokerTable.jsx'));
const PokerTable = lazy(() => import('./features/games/poker/PokerTable.jsx'));

/**
 * Minimal lounge loading state shown while a preview table chunk is fetched.
 *
 * @returns {import('react').JSX.Element} Loading fallback.
 */
function TableLoadingFallback() {
  return (
    <div
      className="flex h-dvh flex-col items-center justify-center gap-3"
      style={{ background: 'var(--bg-canvas)', color: 'var(--text-muted)' }}
      role="status"
      data-testid="table-loading"
    >
      <OrnamentEmblem size={40} />
      <span className="text-xs font-medium tracking-wide">Loading table…</span>
    </div>
  );
}

/**
 * Root application component. Renders the active Bura table when joined, otherwise an open
 * preview table, otherwise the lounge navigation bar plus the active screen (Home, Lobby or
 * Profile & Settings).
 *
 * @returns {import('react').JSX.Element} The application root.
 */
export default function App() {
  const tableId = useBuraTableStore((state) => state.tableId);
  const activePreviewGame = useNavigationStore((state) => state.activePreviewGame);
  const activeScreen = useNavigationStore((state) => state.activeScreen);
  const closePreviewGame = useNavigationStore((state) => state.closePreviewGame);

  // Mirrors the persisted preferences onto <html> as data-* hooks for the stylesheet.
  useApplyThemePreferences();

  if (tableId) {
    return (
      <Suspense fallback={<TableLoadingFallback />}>
        <BuraTable />
      </Suspense>
    );
  }

  if (activePreviewGame) {
    return (
      <Suspense fallback={<TableLoadingFallback />}>
        {activePreviewGame === 'joker' ? (
          <JokerTable onLeave={closePreviewGame} />
        ) : (
          <PokerTable onLeave={closePreviewGame} />
        )}
      </Suspense>
    );
  }

  return (
    <div className="flex min-h-dvh flex-col" style={{ background: 'var(--bg-canvas)' }}>
      <LoungeNav />

      <main className="flex-1">
        {activeScreen === 'lobby' ? (
          <LobbyShell embedded />
        ) : activeScreen === 'profile' ? (
          <ProfileSettingsScreen />
        ) : (
          <HomeScreen />
        )}
      </main>
    </div>
  );
}
