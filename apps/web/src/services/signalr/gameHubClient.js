import { HubConnectionBuilder } from '@microsoft/signalr';

/** Fallback hub URL used when `VITE_SIGNALR_URL` is not configured. */
const DEFAULT_HUB_URL = 'http://localhost:5000/hubs/game';

/**
 * Resolves the SignalR hub URL for the game hub.
 *
 * @returns {string} The absolute hub URL, e.g. `http://localhost:5000/hubs/game`.
 */
export function getHubUrl() {
  return import.meta.env.VITE_SIGNALR_URL || DEFAULT_HUB_URL;
}

/**
 * Builds a (not yet started) SignalR connection to the game hub.
 *
 * The connection is server-authoritative: the client only sends intents and renders the
 * per-player views the server broadcasts. Call `connection.start()` to open it.
 *
 * @param {string} [url=getHubUrl()] Absolute hub URL.
 * @returns {import('@microsoft/signalr').HubConnection} Configured, unstarted hub connection.
 */
export function createGameHubConnection(url = getHubUrl()) {
  return new HubConnectionBuilder()
    .withUrl(url)
    .withAutomaticReconnect()
    .build();
}
