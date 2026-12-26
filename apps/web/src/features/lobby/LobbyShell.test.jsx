import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import LobbyShell from './LobbyShell.jsx';
import {
  resetActiveConnection,
  useConnectionStore,
} from '../table/store/useConnectionStore.js';
import { useBuraTableStore } from '../table/store/useBuraTableStore.js';
import { useNavigationStore } from '../navigation/useNavigationStore.js';

/**
 * Builds a fresh QueryClient per test so cached health data never leaks between tests.
 *
 * @returns {QueryClient} Isolated client with retries disabled for fast, deterministic runs.
 */
function createTestQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0, staleTime: 0 },
    },
  });
}

/**
 * Renders the lobby shell inside an isolated QueryClientProvider.
 *
 * @returns {{ queryClient: QueryClient }} The client used for this render.
 */
function renderLobby() {
  const queryClient = createTestQueryClient();

  render(
    <QueryClientProvider client={queryClient}>
      <LobbyShell />
    </QueryClientProvider>,
  );

  return { queryClient };
}

/**
 * Creates a minimal `fetch` Response stub.
 *
 * @param {object} body JSON body to return.
 * @param {{ ok?: boolean, status?: number }} [options] Response options.
 * @returns {{ ok: boolean, status: number, json: () => Promise<object> }} Response stub.
 */
function jsonResponse(body, { ok = true, status = 200 } = {}) {
  return {
    ok,
    status,
    json: () => Promise.resolve(body),
  };
}

const HEALTHY_BODY = {
  status: 'healthy',
  service: 'CardArena.Api',
  timestampUtc: '2026-01-01T00:00:00.000Z',
};

describe('LobbyShell', () => {
  beforeEach(() => {
    resetActiveConnection();
    useConnectionStore.setState({
      status: 'disconnected',
      connectionId: null,
      lastPong: null,
      error: null,
    });
    useBuraTableStore.setState({
      tableId: null,
      seatIndex: null,
      view: null,
      selectedCards: [],
      isCreating: false,
      isSubmitting: false,
      error: null,
    });
    useNavigationStore.setState({
      activePreviewGame: null,
      activeScreen: 'lobby',
      joinedRoomCode: null,
      shouldFocusCreateRoom: false,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    resetActiveConnection();
    useNavigationStore.setState({
      activePreviewGame: null,
      activeScreen: 'home',
      joinedRoomCode: null,
      shouldFocusCreateRoom: false,
    });
  });

  it('renders the header, games list, and default disconnected state', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(jsonResponse(HEALTHY_BODY))));

    renderLobby();

    expect(screen.getByRole('heading', { name: 'CardArena' })).toBeInTheDocument();
    expect(
      screen.getByText('Real-Time Multiplayer Card Platform'),
    ).toBeInTheDocument();

    expect(screen.getByTestId('connection-status')).toHaveTextContent('Disconnected');
    expect(screen.getByTestId('connection-id')).toHaveTextContent('—');
    expect(screen.getByTestId('last-pong')).toHaveTextContent('—');

    expect(screen.getByRole('button', { name: 'Connect' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Disconnect' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Ping Hub' })).toBeDisabled();

    expect(screen.getByText('Bura')).toBeInTheDocument();
    expect(screen.getByText('Playable')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Play Bura' })).toBeEnabled();
    expect(screen.getByText('Georgian Joker')).toBeInTheDocument();
    expect(screen.getByText("Texas Hold'em")).toBeInTheDocument();
    expect(screen.getAllByText('Coming soon')).toHaveLength(2);

    await waitFor(() =>
      expect(screen.getByTestId('health-status')).toHaveTextContent('Healthy'),
    );
  });

  it('shows connected status, connection id, pong, and enables Ping Hub when connected', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(jsonResponse(HEALTHY_BODY))));

    useConnectionStore.setState({
      status: 'connected',
      connectionId: 'conn-123',
      lastPong: {
        status: 'pong',
        serverTimeUtc: '2026-01-01T00:00:00.000Z',
        connectionId: 'conn-123',
      },
      error: null,
    });

    renderLobby();

    expect(screen.getByTestId('connection-status')).toHaveTextContent('Connected');
    expect(screen.getByTestId('connection-id')).toHaveTextContent('conn-123');
    expect(screen.getByTestId('last-pong')).toHaveTextContent('pong');

    expect(screen.getByRole('button', { name: 'Ping Hub' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Connect' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Disconnect' })).toBeEnabled();
  });

  it('surfaces the connection error message', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(jsonResponse(HEALTHY_BODY))));

    useConnectionStore.setState({
      status: 'error',
      connectionId: null,
      lastPong: null,
      error: 'Failed to complete negotiation with the server',
    });

    renderLobby();

    expect(screen.getByTestId('connection-status')).toHaveTextContent(
      'Connection error',
    );
    expect(screen.getByTestId('connection-error')).toHaveTextContent(
      /Failed to complete negotiation/,
    );
  });

  it('renders backend health details fetched from /health', async () => {
    const fetchMock = vi.fn(() => Promise.resolve(jsonResponse(HEALTHY_BODY)));
    vi.stubGlobal('fetch', fetchMock);

    renderLobby();

    await waitFor(() =>
      expect(screen.getByTestId('health-status')).toHaveTextContent('Healthy'),
    );

    expect(fetchMock).toHaveBeenCalled();
    expect(String(fetchMock.mock.calls[0][0])).toContain('/health');
    expect(screen.getByTestId('health-service')).toHaveTextContent('CardArena.Api');
    expect(screen.getByTestId('health-timestamp')).not.toHaveTextContent('—');
  });

  it('reports the backend as unreachable and recovers when Refresh succeeds', async () => {
    let failing = true;
    const fetchMock = vi.fn(() =>
      failing
        ? Promise.reject(new Error('Network request failed'))
        : Promise.resolve(jsonResponse(HEALTHY_BODY)),
    );
    vi.stubGlobal('fetch', fetchMock);

    renderLobby();

    await waitFor(
      () =>
        expect(screen.getByTestId('health-status')).toHaveTextContent('Unreachable'),
      { timeout: 3000 },
    );

    failing = false;
    fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));

    await waitFor(() =>
      expect(screen.getByTestId('health-status')).toHaveTextContent('Healthy'),
    );
  });

  it('opens the Georgian Joker preview table from the Joker card', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(jsonResponse(HEALTHY_BODY))));

    renderLobby();

    // The Joker card keeps its Coming soon badge and gains a secondary preview action.
    expect(screen.getByText('Georgian Joker')).toBeInTheDocument();
    expect(screen.getAllByText('Coming soon')).toHaveLength(2);

    fireEvent.click(screen.getByRole('button', { name: 'Preview Table' }));

    expect(useNavigationStore.getState().activePreviewGame).toBe('joker');

    useNavigationStore.getState().closePreviewGame();
    expect(useNavigationStore.getState().activePreviewGame).toBeNull();
  });

  it('treats a non-OK /health response as unreachable', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(jsonResponse({}, { ok: false, status: 503 }))),
    );

    renderLobby();

    await waitFor(
      () =>
        expect(screen.getByTestId('health-status')).toHaveTextContent('Unreachable'),
      { timeout: 3000 },
    );
    expect(screen.getByTestId('health-timestamp')).toHaveTextContent(/503/);
  });

  it('filters the room list by game and by open seats', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(jsonResponse(HEALTHY_BODY))));

    renderLobby();

    const rooms = screen.getByTestId('lobby-rooms');
    expect(rooms).toBeInTheDocument();

    // All four sample rooms are listed.
    for (const code of ['TBL-402', 'TBL-118', 'TBL-705', 'TBL-909']) {
      expect(screen.getByTestId(`room-${code}`)).toBeInTheDocument();
    }

    fireEvent.click(screen.getByTestId('filter-game-bura'));

    expect(screen.getByTestId('room-TBL-118')).toBeInTheDocument();
    expect(screen.getByTestId('room-TBL-909')).toBeInTheDocument();
    expect(screen.queryByTestId('room-TBL-402')).not.toBeInTheDocument();
    expect(screen.queryByTestId('room-TBL-705')).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId('filter-game-all'));
    fireEvent.click(screen.getByTestId('filter-status-open'));

    // TBL-909 is full (2/2), so only the three open rooms survive the status filter.
    expect(screen.queryByTestId('room-TBL-909')).not.toBeInTheDocument();
    expect(screen.getByTestId('room-TBL-402')).toBeInTheDocument();
    expect(screen.getByTestId('filter-status-open')).toHaveAttribute('aria-pressed', 'true');
  });

  it('toggles the viewer ready state and copies the invite link', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(jsonResponse(HEALTHY_BODY))));

    renderLobby();

    const ready = screen.getByTestId('room-ready-toggle');
    expect(ready).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByTestId('room-seat-0-ready')).toHaveTextContent('Not Ready');

    fireEvent.click(ready);

    expect(screen.getByTestId('room-ready-toggle')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('room-seat-0-ready')).toHaveTextContent('Ready');

    fireEvent.click(screen.getByTestId('room-ready-toggle'));
    expect(screen.getByTestId('room-ready-toggle')).toHaveAttribute('aria-pressed', 'false');

    const invite = screen.getByLabelText('Invite link');
    expect(invite).toHaveValue('https://cardarena.local/join/TBL-402');

    // No clipboard in jsdom: the button must still flip to Copied without throwing.
    fireEvent.click(screen.getByTestId('room-copy-link'));
    await waitFor(() =>
      expect(screen.getByTestId('room-copy-link')).toHaveTextContent('Copied'),
    );
  });

  it('creates a local room, selects it, and honours a joined room code', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(jsonResponse(HEALTHY_BODY))));

    useNavigationStore.setState({ joinedRoomCode: 'TBL-321' });

    renderLobby();

    const detail = screen.getByTestId('room-detail');
    expect(detail).toHaveTextContent('TBL-321');
    expect(screen.getByTestId('room-TBL-321')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('room-open-seat-0')).toHaveTextContent('Open seat');

    fireEvent.click(screen.getByTestId('create-room'));

    const created = screen
      .getAllByRole('button', { name: /TBL-\d{3}/ })
      .find((button) => button.getAttribute('aria-pressed') === 'true');

    expect(created).toBeDefined();
    expect(created).not.toHaveAttribute('data-testid', 'room-TBL-321');
  });

  it('starts a preview table from a non-Bura room', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(jsonResponse(HEALTHY_BODY))));

    renderLobby();

    fireEvent.click(screen.getByTestId('room-TBL-402'));
    fireEvent.click(screen.getByTestId('room-start-match'));

    expect(useNavigationStore.getState().activePreviewGame).toBe('joker');
  });

  it('creates a 5-card Bura table when 5 Cards is selected', () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(jsonResponse(HEALTHY_BODY))));
    const createTable = vi.fn(() => Promise.resolve());
    useBuraTableStore.setState({ createTable });

    renderLobby();

    fireEvent.change(screen.getByLabelText('Bura hand size'), { target: { value: '5' } });
    fireEvent.click(screen.getByRole('button', { name: 'Play Bura' }));

    expect(createTable).toHaveBeenCalledWith({
      mode: '1v1',
      handSize: 5,
      botDifficulty: 'Medium',
      playerName: 'You',
    });
  });
});

describe('LobbyShell embedded', () => {
  beforeEach(() => {
    resetActiveConnection();
    useConnectionStore.setState({
      status: 'disconnected',
      connectionId: null,
      lastPong: null,
      error: null,
    });
    useNavigationStore.setState({
      activePreviewGame: null,
      activeScreen: 'lobby',
      joinedRoomCode: null,
      shouldFocusCreateRoom: false,
    });
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(jsonResponse(HEALTHY_BODY))));
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    resetActiveConnection();
  });

  it('omits the duplicate brand header when embedded under the lounge nav', () => {
    const queryClient = createTestQueryClient();

    render(
      <QueryClientProvider client={queryClient}>
        <LobbyShell embedded />
      </QueryClientProvider>,
    );

    expect(screen.queryByRole('heading', { name: 'CardArena' })).not.toBeInTheDocument();
    expect(screen.queryByText('Real-Time Multiplayer Card Platform')).not.toBeInTheDocument();

    // The room list and the rest of the lobby still render.
    expect(screen.getByTestId('lobby-rooms')).toBeInTheDocument();
    expect(screen.getByTestId('connection-status')).toHaveTextContent('Disconnected');
  });
});
