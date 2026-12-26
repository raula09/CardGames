import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import App from './App.jsx';
import { useBuraTableStore } from './features/table/store/useBuraTableStore.js';
import { useNavigationStore } from './features/navigation/useNavigationStore.js';
import { usePreferencesStore } from './features/preferences/usePreferencesStore.js';

/** Navigation state the tests start from: Home, no preview table, no pending room. */
const DEFAULT_NAVIGATION = {
  activePreviewGame: null,
  activeScreen: 'home',
  joinedRoomCode: null,
  shouldFocusCreateRoom: false,
};

const DEFAULT_PREFERENCES = {
  language: 'en',
  tableSkin: 'tbilisi',
  cardBack: 'classic',
  soundEnabled: true,
  animationSpeed: 'normal',
  playerName: 'You',
};

/**
 * Renders `App` inside a retry-free QueryClient so the lobby's health query cannot leak.
 *
 * @returns {void}
 */
function renderApp() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0, staleTime: 0 } },
  });

  render(
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>,
  );
}

describe('App', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve({
          ok: true,
          status: 200,
          json: () =>
            Promise.resolve({
              status: 'healthy',
              service: 'CardArena.Api',
              timestampUtc: '2026-01-01T00:00:00.000Z',
            }),
        }),
      ),
    );

    useBuraTableStore.setState({ tableId: null, view: null, error: null });
    useNavigationStore.setState(DEFAULT_NAVIGATION);
    usePreferencesStore.setState(DEFAULT_PREFERENCES);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    useBuraTableStore.setState({ tableId: null, view: null, error: null });
    useNavigationStore.setState(DEFAULT_NAVIGATION);
    usePreferencesStore.setState(DEFAULT_PREFERENCES);
  });

  it('renders the Home screen by default under the lounge navigation', () => {
    renderApp();

    expect(screen.getByTestId('lounge-nav')).toBeInTheDocument();
    expect(screen.getByTestId('home-screen')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'CardArena' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Bura' })).toBeInTheDocument();
    expect(screen.queryByTestId('joker-table')).not.toBeInTheDocument();
    expect(screen.queryByTestId('lobby-screen')).not.toBeInTheDocument();
  });

  it('navigates between Home, Lobby and Profile & Settings', async () => {
    renderApp();

    fireEvent.click(screen.getByTestId('nav-tab-lobby'));

    await waitFor(() => expect(screen.getByTestId('lobby-screen')).toBeInTheDocument());
    // The embedded lobby drops its duplicate brand header.
    expect(screen.queryByRole('heading', { name: 'CardArena' })).not.toBeInTheDocument();
    expect(screen.getByTestId('lobby-rooms')).toBeInTheDocument();
    expect(screen.getByTestId('nav-tab-lobby')).toHaveAttribute('aria-current', 'page');

    fireEvent.click(screen.getByTestId('nav-tab-profile'));

    expect(screen.getByTestId('profile-screen')).toBeInTheDocument();
    expect(screen.getByRole('switch')).toBeInTheDocument();
    expect(screen.getByTestId('nav-tab-profile')).toHaveAttribute('aria-current', 'page');

    fireEvent.click(screen.getByTestId('nav-tab-home'));

    expect(screen.getByTestId('home-screen')).toBeInTheDocument();
    expect(screen.getByTestId('nav-tab-home')).toHaveAttribute('aria-current', 'page');
  });

  it('lazy-loads the Joker preview table when a preview game is active', async () => {
    useNavigationStore.setState({ activePreviewGame: 'joker' });

    renderApp();

    await waitFor(() => expect(screen.getByTestId('joker-table')).toBeInTheDocument());

    expect(screen.queryByTestId('lounge-nav')).not.toBeInTheDocument();
    expect(screen.getByTestId('table-round-label')).toHaveTextContent('Round 5 / 24');
  });

  it('lazy-loads the Poker preview table when a poker preview game is active', async () => {
    useNavigationStore.setState({ activePreviewGame: 'poker' });

    renderApp();

    await waitFor(() => expect(screen.getByTestId('poker-table')).toBeInTheDocument());

    expect(screen.queryByTestId('lounge-nav')).not.toBeInTheDocument();
    expect(screen.getByTestId('table-round-label')).toHaveTextContent('Hand #1 · Turn');
  });

  it('lazy-loads the live Bura table when a table id is active', async () => {
    useBuraTableStore.setState({
      tableId: 'table-1',
      seatIndex: 0,
      view: {
        tableId: 'table-1',
        gameType: 'Bura',
        viewerSeatIndex: 0,
        version: 1,
        hand: [
          { suit: 'Spades', rank: 'Ace' },
          { suit: 'Hearts', rank: 'Ten' },
          { suit: 'Clubs', rank: 'Six' },
        ],
        legalActions: [],
        publicView: {
          tableId: 'table-1',
          gameType: 'Bura',
          activeSeatIndex: 0,
          phase: 'Lead',
          isTeamMode: false,
          seats: {
            seats: [
              { seatIndex: 0, displayName: 'You', isBot: false, team: null },
              { seatIndex: 1, displayName: 'Bot 1', isBot: true, team: null },
            ],
          },
          trumpSuit: 'Spades',
          visibleTrumpCard: { suit: 'Spades', rank: 'King' },
          deckRemainingCount: 30,
          handCountsBySeat: { 0: 3, 1: 3 },
          currentTrick: [],
          requiredCardCount: null,
          handPointsBySeat: { 0: 12, 1: 4 },
          handPointsByTeam: null,
          baseStake: 10,
          stakeMultiplier: 1,
          currentStake: 10,
          pendingDoubleMultiplier: null,
          handNumber: 1,
          targetMatchScore: 11,
          matchScoresBySeat: { 0: 0, 1: 0 },
          matchScoresByTeam: null,
          lastHandEndReason: null,
          lastHandAwardedRounds: 0,
          winningSeatIndex: null,
          winningTeam: null,
          isDraw: false,
        },
      },
    });

    renderApp();

    await waitFor(() => expect(screen.getByTestId('table-shell')).toBeInTheDocument());

    expect(screen.queryByTestId('lounge-nav')).not.toBeInTheDocument();
    expect(screen.getByTestId('bura-trump')).toHaveTextContent('♠ Spades');
  });
});
