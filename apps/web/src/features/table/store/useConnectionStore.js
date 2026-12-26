/**
 * @typedef {'disconnected' | 'connecting' | 'connected' | 'reconnecting' | 'error'} ConnectionStatus
 */

/**
 * @typedef {Object} PingResponse
 * @property {string} status Hub status ("pong" on success).
 * @property {string} serverTimeUtc ISO timestamp of the server clock at ping time.
 * @property {string} connectionId SignalR connection id that answered the ping.
 */

/**
 * @typedef {Object} ConnectionState
 * @property {ConnectionStatus} status Current connection lifecycle state.
 * @property {string | null} connectionId SignalR connection id, once connected.
 * @property {PingResponse | null} lastPong Last successful ping response.
 * @property {string | null} error Human-readable error message, if any.
 * @property {(status: ConnectionStatus) => void} setStatus Replaces the status field.
 * @property {() => Promise<void>} connect Opens the hub connection (no-op if already open).
 * @property {() => Promise<void>} disconnect Stops and clears the hub connection.
 * @property {() => Promise<void>} ping Round-trips a `Ping` invocation to the hub.
 */

import { create } from 'zustand';

import { createGameHubConnection } from '../../../services/signalr/gameHubClient.js';

/**
 * The live `HubConnection` is deliberately kept outside Zustand state: it is a mutable,
 * non-serializable object and must never end up in serialized/rendered state.
 *
 * @type {import('@microsoft/signalr').HubConnection | null}
 */
let activeConnection = null;

/**
 * Zustand store for the real-time SignalR connection to the game hub.
 *
 * @type {import('zustand').UseBoundStore<import('zustand').StoreApi<ConnectionState>>}
 */
export const useConnectionStore = create((set, get) => ({
  status: /** @type {ConnectionStatus} */ ('disconnected'),
  connectionId: null,
  lastPong: null,
  error: null,

  /** @param {ConnectionStatus} status */
  setStatus: (status) => set({ status }),

  /**
   * Opens the hub connection. Guarded so repeated clicks cannot start duplicate connections.
   *
   * @returns {Promise<void>}
   */
  connect: async () => {
    const { status } = get();

    if (activeConnection || status === 'connecting' || status === 'connected') {
      return;
    }

    set({ status: 'connecting', error: null });

    const connection = createGameHubConnection();
    activeConnection = connection;

    connection.onreconnecting((error) => {
      set({
        status: 'reconnecting',
        connectionId: null,
        error: error ? error.message : null,
      });
    });

    connection.onreconnected((connectionId) => {
      set({
        status: 'connected',
        connectionId: connectionId ?? null,
        error: null,
      });
    });

    connection.onclose((error) => {
      activeConnection = null;
      set({
        status: error ? 'error' : 'disconnected',
        connectionId: null,
        error: error ? error.message : null,
      });
    });

    try {
      await connection.start();
      set({
        status: 'connected',
        connectionId: connection.connectionId ?? null,
        error: null,
      });
    } catch (error) {
      activeConnection = null;
      set({
        status: 'error',
        connectionId: null,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  },

  /**
   * Stops the hub connection and resets the store to its initial values.
   *
   * @returns {Promise<void>}
   */
  disconnect: async () => {
    const connection = activeConnection;
    activeConnection = null;

    set({ status: 'disconnected', connectionId: null, error: null });

    if (!connection) {
      return;
    }

    try {
      await connection.stop();
    } catch (error) {
      set({ error: error instanceof Error ? error.message : String(error) });
    }
  },

  /**
   * Invokes the hub's `Ping` method and stores the response.
   *
   * @returns {Promise<void>}
   */
  ping: async () => {
    const connection = activeConnection;

    if (!connection) {
      set({ error: 'Cannot ping: hub is not connected.' });
      return;
    }

    try {
      const response = await connection.invoke('Ping', null, 'lobby');
      set({ lastPong: response, error: null });
    } catch (error) {
      set({ error: error instanceof Error ? error.message : String(error) });
    }
  },
}));

/**
 * Test/Tooling helper: exposes the active connection without putting it in state.
 *
 * @returns {import('@microsoft/signalr').HubConnection | null} The active hub connection.
 */
export function getActiveConnection() {
  return activeConnection;
}

/**
 * Test/Tooling helper: forces the module-level connection reference to `null`.
 * Used when resetting store state between tests.
 *
 * @returns {void}
 */
export function resetActiveConnection() {
  activeConnection = null;
}
