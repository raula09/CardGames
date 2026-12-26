import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import LobbyShell from './LobbyShell.jsx';
import {
  resetActiveConnection,
  useConnectionStore,
} from '../table/store/useConnectionStore.js';
import { useBuraTableStore } from '../table/store/useBuraTableStore.js';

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
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    resetActiveConnection();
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
});
