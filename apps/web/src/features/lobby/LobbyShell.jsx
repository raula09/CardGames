import { useState } from 'react';
import { useConnectionStore } from '../table/store/useConnectionStore.js';
import { useBuraTableStore } from '../table/store/useBuraTableStore.js';
import { useHealthQuery } from './api/useHealthQuery.js';

/**
 * Visual metadata for each connection lifecycle state.
 *
 * @type {Record<string, { label: string, dot: string, text: string }>}
 */
const STATUS_STYLES = {
  disconnected: {
    label: 'Disconnected',
    dot: 'bg-slate-500',
    text: 'text-slate-300',
  },
  connecting: {
    label: 'Connecting…',
    dot: 'bg-amber-400 animate-pulse',
    text: 'text-amber-300',
  },
  connected: {
    label: 'Connected',
    dot: 'bg-emerald-400',
    text: 'text-emerald-300',
  },
  reconnecting: {
    label: 'Reconnecting…',
    dot: 'bg-amber-400 animate-pulse',
    text: 'text-amber-300',
  },
  error: {
    label: 'Connection error',
    dot: 'bg-rose-500',
    text: 'text-rose-300',
  },
};

const FALLBACK_STATUS = {
  label: 'Unknown',
  dot: 'bg-slate-500',
  text: 'text-slate-300',
};

/** Upcoming games that are not yet playable. */
const UPCOMING_GAMES = [
  { name: 'Georgian Joker', detail: 'Classic and 9-card rounds' },
  { name: "Texas Hold'em", detail: 'No-Limit with side pots' },
];

/**
 * Formats an ISO timestamp for display, falling back to the raw value when unparseable.
 *
 * @param {string | null | undefined} value ISO timestamp.
 * @returns {string} Locally formatted time, or an em dash when absent.
 */
function formatTimestamp(value) {
  if (!value) {
    return '—';
  }

  const parsed = new Date(value);

  return Number.isNaN(parsed.getTime()) ? value : parsed.toLocaleTimeString();
}

/**
 * Lobby shell: connection status, backend health, and the upcoming games list.
 *
 * @returns {import('react').JSX.Element} The lobby screen.
 */
export default function LobbyShell() {
  const status = useConnectionStore((state) => state.status);
  const connectionId = useConnectionStore((state) => state.connectionId);
  const lastPong = useConnectionStore((state) => state.lastPong);
  const connectionError = useConnectionStore((state) => state.error);
  const connect = useConnectionStore((state) => state.connect);
  const disconnect = useConnectionStore((state) => state.disconnect);
  const ping = useConnectionStore((state) => state.ping);

  const createBuraTable = useBuraTableStore((state) => state.createTable);
  const isCreatingBura = useBuraTableStore((state) => state.isCreating);
  const buraError = useBuraTableStore((state) => state.error);

  const [buraMode, setBuraMode] = useState(/** @type {'1v1' | '3p' | '2v2'} */ ('1v1'));
  const [buraDifficulty, setBuraDifficulty] = useState(/** @type {'Easy' | 'Medium' | 'Hard'} */ ('Medium'));

  const health = useHealthQuery();

  const statusStyle = STATUS_STYLES[status] ?? FALLBACK_STATUS;
  const isConnected = status === 'connected';
  const isBusy = status === 'connecting' || status === 'reconnecting';

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-8 sm:px-6 lg:px-8">
        <header className="flex flex-col gap-1">
          <h1 className="text-3xl font-bold tracking-tight text-emerald-300 sm:text-4xl">
            CardArena
          </h1>
          <p className="text-sm text-slate-400 sm:text-base">
            Real-Time Multiplayer Card Platform
          </p>
        </header>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <section
            aria-labelledby="connection-heading"
            className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5 shadow-lg"
          >
            <h2
              id="connection-heading"
              className="text-lg font-semibold text-slate-100"
            >
              SignalR Connection
            </h2>

            <dl className="mt-4 space-y-3 text-sm">
              <div className="flex items-center justify-between gap-4">
                <dt className="text-slate-400">Status</dt>
                <dd className="flex items-center gap-2">
                  <span
                    aria-hidden="true"
                    className={`h-2.5 w-2.5 rounded-full ${statusStyle.dot}`}
                  />
                  <span
                    data-testid="connection-status"
                    className={`font-medium ${statusStyle.text}`}
                  >
                    {statusStyle.label}
                  </span>
                </dd>
              </div>

              <div className="flex items-center justify-between gap-4">
                <dt className="text-slate-400">Connection ID</dt>
                <dd
                  data-testid="connection-id"
                  className="max-w-[60%] truncate font-mono text-xs text-slate-300"
                  title={connectionId ?? undefined}
                >
                  {connectionId ?? '—'}
                </dd>
              </div>

              <div className="flex items-center justify-between gap-4">
                <dt className="text-slate-400">Last ping</dt>
                <dd data-testid="last-pong" className="text-slate-300">
                  {lastPong
                    ? `${lastPong.status} @ ${formatTimestamp(lastPong.serverTimeUtc)}`
                    : '—'}
                </dd>
              </div>

              {connectionError ? (
                <div className="flex items-start justify-between gap-4">
                  <dt className="text-slate-400">Error</dt>
                  <dd
                    data-testid="connection-error"
                    className="max-w-[60%] text-right text-rose-300"
                  >
                    {connectionError}
                  </dd>
                </div>
              ) : null}
            </dl>

            <div className="mt-5 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={connect}
                disabled={isConnected || isBusy}
                className="rounded-lg bg-emerald-500 px-3 py-1.5 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Connect
              </button>
              <button
                type="button"
                onClick={disconnect}
                disabled={status === 'disconnected'}
                className="rounded-lg border border-slate-700 px-3 py-1.5 text-sm font-semibold text-slate-200 transition hover:border-slate-500 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
              >
                Disconnect
              </button>
              <button
                type="button"
                onClick={ping}
                disabled={!isConnected}
                className="rounded-lg border border-emerald-600/60 px-3 py-1.5 text-sm font-semibold text-emerald-300 transition hover:border-emerald-400 hover:text-emerald-200 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Ping Hub
              </button>
            </div>
          </section>

          <section
            aria-labelledby="health-heading"
            className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5 shadow-lg"
          >
            <h2 id="health-heading" className="text-lg font-semibold text-slate-100">
              Backend API Health
            </h2>

            <dl className="mt-4 space-y-3 text-sm">
              <div className="flex items-center justify-between gap-4">
                <dt className="text-slate-400">Status</dt>
                <dd className="flex items-center gap-2">
                  <span
                    aria-hidden="true"
                    className={`h-2.5 w-2.5 rounded-full ${
                      health.isPending
                        ? 'bg-amber-400 animate-pulse'
                        : health.isError
                          ? 'bg-rose-500'
                          : 'bg-emerald-400'
                    }`}
                  />
                  <span
                    data-testid="health-status"
                    className={`font-medium ${
                      health.isPending
                        ? 'text-amber-300'
                        : health.isError
                          ? 'text-rose-300'
                          : 'text-emerald-300'
                    }`}
                  >
                    {health.isPending
                      ? 'Checking…'
                      : health.isError
                        ? 'Unreachable'
                        : 'Healthy'}
                  </span>
                </dd>
              </div>

              <div className="flex items-center justify-between gap-4">
                <dt className="text-slate-400">Service</dt>
                <dd data-testid="health-service" className="text-slate-300">
                  {health.data?.service ?? '—'}
                </dd>
              </div>

              <div className="flex items-center justify-between gap-4">
                <dt className="text-slate-400">Server time</dt>
                <dd data-testid="health-timestamp" className="text-slate-300">
                  {health.isError
                    ? (health.error?.message ?? 'Request failed')
                    : formatTimestamp(health.data?.timestampUtc)}
                </dd>
              </div>
            </dl>

            <div className="mt-5 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => health.refetch()}
                disabled={health.isFetching}
                className="rounded-lg border border-slate-700 px-3 py-1.5 text-sm font-semibold text-slate-200 transition hover:border-slate-500 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
              >
                Refresh
              </button>
            </div>
          </section>
        </div>

        <section
          aria-labelledby="games-heading"
          className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5 shadow-lg"
        >
          <h2 id="games-heading" className="text-lg font-semibold text-slate-100">
            Games
          </h2>

          <ul className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <li className="flex flex-col gap-3 rounded-xl border border-emerald-500/40 bg-slate-950/80 p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="font-semibold text-slate-100">Bura</h3>
                  <p className="mt-1 text-sm text-slate-400">
                    1v1, 3-player, and 2v2 co-op
                  </p>
                </div>
                <span className="rounded-full border border-emerald-500/50 bg-emerald-500/15 px-2 py-0.5 text-xs font-medium uppercase tracking-wide text-emerald-300">
                  Playable
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs">
                <label className="flex flex-col gap-1 text-slate-400">
                  Mode
                  <select
                    aria-label="Bura mode"
                    value={buraMode}
                    onChange={(event) => setBuraMode(event.target.value)}
                    className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-slate-100 focus:border-emerald-500 focus:outline-none"
                  >
                    <option value="1v1">1v1</option>
                    <option value="3p">3-Player</option>
                    <option value="2v2">2v2 Co-op</option>
                  </select>
                </label>

                <label className="flex flex-col gap-1 text-slate-400">
                  Bot difficulty
                  <select
                    aria-label="Bura bot difficulty"
                    value={buraDifficulty}
                    onChange={(event) => setBuraDifficulty(event.target.value)}
                    className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-slate-100 focus:border-emerald-500 focus:outline-none"
                  >
                    <option value="Easy">Easy</option>
                    <option value="Medium">Medium</option>
                    <option value="Hard">Hard</option>
                  </select>
                </label>
              </div>

              {buraError ? (
                <p role="alert" className="text-xs text-rose-300">
                  {buraError}
                </p>
              ) : null}

              <button
                type="button"
                disabled={isCreatingBura}
                onClick={() =>
                  createBuraTable({
                    mode: buraMode,
                    botDifficulty: buraDifficulty,
                  })
                }
                className="mt-auto rounded-lg bg-emerald-500 px-3 py-2 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {isCreatingBura ? 'Starting…' : 'Play Bura'}
              </button>
            </li>

            {UPCOMING_GAMES.map((game) => (
              <li
                key={game.name}
                className="rounded-xl border border-slate-800 bg-slate-950/60 p-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <h3 className="font-semibold text-slate-100">{game.name}</h3>
                  <span className="rounded-full border border-slate-700 px-2 py-0.5 text-xs font-medium uppercase tracking-wide text-slate-400">
                    Coming soon
                  </span>
                </div>
                <p className="mt-1 text-sm text-slate-400">{game.detail}</p>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
