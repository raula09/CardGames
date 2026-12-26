import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { useConnectionStore } from '../table/store/useConnectionStore.js';
import { useBuraTableStore } from '../table/store/useBuraTableStore.js';
import { useNavigationStore } from '../navigation/useNavigationStore.js';
import { usePreferencesStore } from '../preferences/usePreferencesStore.js';
import { useT } from '../i18n/translations.js';
import { OrnamentDivider } from '../shared/components/GeorgianOrnament.jsx';
import { useHealthQuery } from './api/useHealthQuery.js';

/**
 * Visual metadata for each connection lifecycle state.
 *
 * @type {Record<string, { label: string, dot: string, text: string }>}
 */
const STATUS_STYLES = {
  disconnected: {
    label: 'Disconnected',
    dot: 'bg-zinc-500',
    text: 'text-zinc-300',
  },
  connecting: {
    label: 'Connecting…',
    dot: 'bg-amber-400',
    text: 'text-amber-300',
  },
  connected: {
    label: 'Connected',
    dot: 'bg-emerald-400',
    text: 'text-emerald-300',
  },
  reconnecting: {
    label: 'Reconnecting…',
    dot: 'bg-amber-400',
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
  dot: 'bg-zinc-500',
  text: 'text-zinc-300',
};

/** Upcoming games that are not yet playable. */
const UPCOMING_GAMES = [
  { name: 'Georgian Joker', detail: 'Classic and 9-card rounds', previewGame: 'joker' },
  { name: "Texas Hold'em", detail: 'No-Limit with side pots', previewGame: 'poker' },
];

/** Game filter pills for the room list. */
const GAME_FILTERS =
  /** @type {ReadonlyArray<{ value: 'all' | 'joker' | 'bura' | 'poker', labelKey: string }>} */ ([
    { value: 'all', labelKey: 'filterAll' },
    { value: 'joker', labelKey: 'joker' },
    { value: 'bura', labelKey: 'bura' },
    { value: 'poker', labelKey: 'poker' },
  ]);

/**
 * @typedef {Object} LobbyRoomPlayer
 * @property {string | null} name Display name, or `null` for the viewer's own seat.
 * @property {boolean} ready Whether the player has readied up.
 * @property {boolean} [isViewer] Marks the viewer's own seat.
 */

/**
 * @typedef {Object} LobbyRoom
 * @property {string} code Room code, e.g. `TBL-402`.
 * @property {'joker' | 'bura' | 'poker'} game Game family.
 * @property {string} variant Table variant label.
 * @property {number} capacity Seat capacity.
 * @property {LobbyRoomPlayer[]} players Seated players.
 */

/** Local sample rooms so the lobby is explorable without a backend room service. */
const SAMPLE_ROOMS = /** @type {LobbyRoom[]} */ ([
  {
    code: 'TBL-402',
    game: 'joker',
    variant: 'Classic',
    capacity: 4,
    players: [
      { name: null, ready: false, isViewer: true },
      { name: 'Nino', ready: true },
      { name: 'Giorgi', ready: true },
    ],
  },
  {
    code: 'TBL-118',
    game: 'bura',
    variant: '2v2',
    capacity: 4,
    players: [{ name: null, ready: false, isViewer: true }, { name: 'Levan', ready: true }],
  },
  {
    code: 'TBL-705',
    game: 'poker',
    variant: 'No-Limit',
    capacity: 6,
    players: [
      { name: null, ready: false, isViewer: true },
      { name: 'Maka', ready: true },
      { name: 'Dato', ready: true },
      { name: 'Sandro', ready: false },
    ],
  },
  {
    code: 'TBL-909',
    game: 'bura',
    variant: '1v1',
    capacity: 2,
    players: [
      { name: null, ready: true, isViewer: true },
      { name: 'Nino', ready: true },
    ],
  },
]);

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
 * Builds a room with the viewer already seated (and not yet ready).
 *
 * @param {string} code Room code.
 * @returns {LobbyRoom} A fresh, half-empty room.
 */
function buildLocalRoom(code) {
  return {
    code,
    game: 'bura',
    variant: '1v1',
    capacity: 2,
    players: [{ name: null, ready: false, isViewer: true }],
  };
}

/**
 * Generates a fresh, unused `TBL-XXX` code for a locally created room.
 *
 * @param {LobbyRoom[]} rooms Existing rooms.
 * @returns {string} A code that is not already taken.
 */
function generateRoomCode(rooms) {
  const taken = new Set(rooms.map((room) => room.code));

  for (let attempt = 0; attempt < 50; attempt += 1) {
    const code = `TBL-${Math.floor(100 + Math.random() * 900)}`;

    if (!taken.has(code)) {
      return code;
    }
  }

  return `TBL-${String(Date.now()).slice(-3)}`;
}

/**
 * @param {LobbyRoom} room Room to inspect.
 * @returns {boolean} True when every seat is taken.
 */
function isRoomFull(room) {
  return room.players.length >= room.capacity;
}

/**
 * Lobby screen: rooms (create, filter, ready up, invite, start), the games list, the live
 * SignalR connection and the backend health check.
 *
 * @param {Object} props
 * @param {boolean} [props.embedded] Hides the standalone `CardArena` header when the lounge
 *   navigation bar already brands the screen.
 * @returns {import('react').JSX.Element} The lobby screen.
 */
export default function LobbyShell({ embedded = false }) {
  const t = useT();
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
  const playerName = usePreferencesStore((state) => state.playerName);

  const openPreviewGame = useNavigationStore((state) => state.openPreviewGame);
  const joinedRoomCode = useNavigationStore((state) => state.joinedRoomCode);
  const shouldFocusCreateRoom = useNavigationStore((state) => state.shouldFocusCreateRoom);
  const setShouldFocusCreateRoom = useNavigationStore((state) => state.setShouldFocusCreateRoom);
  const setJoinedRoomCode = useNavigationStore((state) => state.setJoinedRoomCode);

  const [buraMode, setBuraMode] = useState(/** @type {'1v1' | '3p' | '2v2'} */ ('1v1'));
  const [buraHandSize, setBuraHandSize] = useState(/** @type {3 | 5} */ (3));
  const [buraDifficulty, setBuraDifficulty] =
    useState(/** @type {'Easy' | 'Medium' | 'Hard'} */ ('Medium'));

  const [rooms, setRooms] = useState(() => SAMPLE_ROOMS.map((room) => ({ ...room })));
  const [selectedCode, setSelectedCode] = useState(/** @type {string | null} */ ('TBL-402'));
  const [gameFilter, setGameFilter] =
    useState(/** @type {'all' | 'joker' | 'bura' | 'poker'} */ ('all'));
  const [statusFilter, setStatusFilter] = useState(/** @type {'all' | 'open'} */ ('all'));
  const [copiedCode, setCopiedCode] = useState(/** @type {string | null} */ (null));

  const copyTimer = useRef(/** @type {ReturnType<typeof setTimeout> | null} */ (null));

  const health = useHealthQuery();

  const statusStyle = STATUS_STYLES[status] ?? FALLBACK_STATUS;
  const isConnected = status === 'connected';
  const isBusy = status === 'connecting' || status === 'reconnecting';

  useEffect(
    () => () => {
      if (copyTimer.current) {
        clearTimeout(copyTimer.current);
      }
    },
    [],
  );

  /** Adds a fresh local room and selects it, superseding any pending join request. */
  const createRoom = useCallback(() => {
    const code = generateRoomCode(rooms);

    setRooms((current) => [buildLocalRoom(code), ...current]);
    setSelectedCode(code);
    setJoinedRoomCode(null);
  }, [rooms, setJoinedRoomCode]);

  // `Create Room` on the Home screen hands off here so the new room is already selected.
  useEffect(() => {
    if (!shouldFocusCreateRoom) {
      return;
    }

    createRoom();
    setShouldFocusCreateRoom(false);
  }, [shouldFocusCreateRoom, createRoom, setShouldFocusCreateRoom]);

  // `Join by Code` on the Home screen: select the room, or materialise it as a placeholder.
  useEffect(() => {
    if (!joinedRoomCode) {
      return;
    }

    setRooms((current) =>
      current.some((room) => room.code === joinedRoomCode)
        ? current
        : [buildLocalRoom(joinedRoomCode), ...current],
    );
    setSelectedCode(joinedRoomCode);
  }, [joinedRoomCode]);

  const visibleRooms = useMemo(
    () =>
      rooms.filter((room) => {
        if (gameFilter !== 'all' && room.game !== gameFilter) {
          return false;
        }

        return !(statusFilter === 'open' && isRoomFull(room));
      }),
    [rooms, gameFilter, statusFilter],
  );

  const selectedRoom = rooms.find((room) => room.code === selectedCode) ?? visibleRooms[0] ?? null;

  /** @param {LobbyRoom} room Room to label. @returns {string} e.g. `Bura · 2v2`. */
  const roomLabel = (room) => `${t(room.game)} · ${room.variant}`;

  /** @param {LobbyRoom} room Room to measure. @returns {number} Remaining open seats. */
  const openSeatCount = (room) => Math.max(room.capacity - room.players.length, 0);

  /** @param {'all' | 'joker' | 'bura' | 'poker'} game Game family. @returns {number} Room count. */
  const countForGame = (game) =>
    game === 'all' ? rooms.length : rooms.filter((room) => room.game === game).length;

  /** Toggles the viewer's ready flag in the selected room. */
  const toggleViewerReady = () => {
    if (!selectedRoom) {
      return;
    }

    setRooms((current) =>
      current.map((room) =>
        room.code === selectedRoom.code
          ? {
              ...room,
              players: room.players.map((player) =>
                player.isViewer ? { ...player, ready: !player.ready } : player,
              ),
            }
          : room,
      ),
    );
  };

  /**
   * Copies the selected room's invite link, guarded so a missing or throwing clipboard API
   * (JSDOM, insecure origins) can never break the UI.
   *
   * @param {string} code Room code.
   * @returns {void}
   */
  const copyInviteLink = (code) => {
    const link = `https://cardarena.local/join/${code}`;

    // Optimistic: the label flips immediately, the clipboard write stays best-effort.
    setCopiedCode(code);

    if (copyTimer.current) {
      clearTimeout(copyTimer.current);
    }

    copyTimer.current = setTimeout(() => setCopiedCode(null), 2000);

    try {
      navigator.clipboard?.writeText?.(link)?.catch?.(() => {});
    } catch {
      // Clipboard denied or unavailable — the link stays selectable in the field.
    }
  };

  /** Starts the selected room: live Bura for Bura rooms, a preview table otherwise. */
  const startSelectedRoom = () => {
    if (!selectedRoom) {
      return;
    }

    if (selectedRoom.game === 'bura') {
      createBuraTable({
        mode: /** @type {'1v1' | '2v2'} */ (selectedRoom.variant === '2v2' ? '2v2' : '1v1'),
        botDifficulty: 'Medium',
        playerName,
      });
      return;
    }

    openPreviewGame(selectedRoom.game);
  };

  const viewerReady = Boolean(selectedRoom?.players.find((player) => player.isViewer)?.ready);

  return (
    <div className="lounge-screen" data-testid="lobby-screen">
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-8 sm:px-6">
        {embedded ? null : (
          <header className="lounge-hero lounge-hero-compact">
            <h1 className="lounge-hero-title font-serif-georgian">CardArena</h1>
            <p className="lounge-hero-subtitle">Real-Time Multiplayer Card Platform</p>
            <OrnamentDivider className="lounge-hero-divider" />
          </header>
        )}

        <section aria-labelledby="rooms-heading" className="lounge-panel" data-testid="lobby-rooms">
          <div className="lounge-panel-head">
            <h2 id="rooms-heading" className="lounge-panel-title">
              {t('rooms')}
            </h2>
            <button
              type="button"
              className="btn-secondary"
              onClick={createRoom}
              data-testid="create-room"
            >
              {t('createRoom')}
            </button>
          </div>

          <div className="lounge-filter-row">
            <div className="lounge-pill-group" role="group" aria-label={t('rooms')}>
              {GAME_FILTERS.map((filter) => {
                const isActive = gameFilter === filter.value;

                return (
                  <button
                    key={filter.value}
                    type="button"
                    className={`lounge-pill ${isActive ? 'is-active' : ''}`}
                    aria-pressed={isActive}
                    data-testid={`filter-game-${filter.value}`}
                    onClick={() => setGameFilter(filter.value)}
                  >
                    {`${t(filter.labelKey)} · ${countForGame(filter.value)}`}
                  </button>
                );
              })}
            </div>

            <div className="lounge-pill-group" role="group" aria-label={t('filterOpen')}>
              <button
                type="button"
                className={`lounge-pill ${statusFilter === 'all' ? 'is-active' : ''}`}
                aria-pressed={statusFilter === 'all'}
                data-testid="filter-status-all"
                onClick={() => setStatusFilter('all')}
              >
                {t('filterAll')}
              </button>
              <button
                type="button"
                className={`lounge-pill ${statusFilter === 'open' ? 'is-active' : ''}`}
                aria-pressed={statusFilter === 'open'}
                data-testid="filter-status-open"
                onClick={() => setStatusFilter('open')}
              >
                {t('filterOpen')}
              </button>
            </div>
          </div>

          <div className="lounge-rooms-layout">
            <ul className="lounge-room-list" aria-label={t('rooms')}>
              {visibleRooms.length === 0 ? (
                <li className="lounge-room-empty" data-testid="lobby-rooms-empty">
                  —
                </li>
              ) : null}

              {visibleRooms.map((room) => {
                const isSelected = selectedRoom?.code === room.code;
                const full = isRoomFull(room);

                return (
                  <li key={room.code}>
                    <button
                      type="button"
                      className={`lounge-room ${isSelected ? 'is-selected' : ''}`}
                      aria-pressed={isSelected}
                      data-testid={`room-${room.code}`}
                      onClick={() => setSelectedCode(room.code)}
                    >
                      <span className="lounge-room-code font-mono">{room.code}</span>
                      <span className="lounge-room-meta">{roomLabel(room)}</span>
                      <span className="lounge-room-seats tabular-nums">
                        {`${room.players.length}/${room.capacity} ${t('seats')}`}
                      </span>
                      <span className={`lounge-room-status ${full ? 'is-full' : 'is-open'}`}>
                        {full ? t('roomFull') : t('filterOpen')}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>

            {selectedRoom ? (
              <div className="lounge-room-detail" data-testid="room-detail">
                <div className="lounge-room-detail-head">
                  <h3 className="lounge-room-detail-title font-serif-georgian">
                    {selectedRoom.code}
                  </h3>
                  <span className="lounge-room-meta">{roomLabel(selectedRoom)}</span>
                  {joinedRoomCode === selectedRoom.code ? (
                    <span className="lounge-room-joined" data-testid="room-joined">
                      {t('roomJoined').replace('{code}', selectedRoom.code)}
                    </span>
                  ) : null}
                </div>

                <ul className="lounge-seat-list" aria-label={t('seats')}>
                  {selectedRoom.players.map((player, index) => (
                    <li
                      key={`${selectedRoom.code}-seat-${index}`}
                      className="lounge-seat-row"
                      data-testid={`room-seat-${index}`}
                    >
                      <span className="lounge-seat-name">
                        {player.isViewer ? playerName : player.name}
                      </span>
                      <span
                        className={`lounge-seat-badge ${player.ready ? 'is-ready' : ''}`}
                        data-testid={`room-seat-${index}-ready`}
                      >
                        {player.ready ? t('ready') : t('notReady')}
                      </span>
                    </li>
                  ))}

                  {Array.from({ length: openSeatCount(selectedRoom) }).map((_, index) => (
                    <li
                      key={`${selectedRoom.code}-open-${index}`}
                      className="lounge-seat-row is-open"
                      data-testid={`room-open-seat-${index}`}
                    >
                      <span className="lounge-seat-name">{t('openSeat')}</span>
                    </li>
                  ))}
                </ul>

                <button
                  type="button"
                  className={`btn-secondary lounge-ready-btn ${viewerReady ? 'is-ready' : ''}`}
                  aria-pressed={viewerReady}
                  data-testid="room-ready-toggle"
                  onClick={toggleViewerReady}
                >
                  {viewerReady ? t('ready') : t('notReady')}
                </button>

                <div className="lounge-invite">
                  <span className="lounge-invite-label">{t('inviteLink')}</span>
                  <div className="lounge-invite-row">
                    <input
                      readOnly
                      aria-label={t('inviteLink')}
                      className="lounge-invite-input font-mono"
                      value={`https://cardarena.local/join/${selectedRoom.code}`}
                      onFocus={(event) => event.target.select()}
                    />
                    <button
                      type="button"
                      className="btn-ghost lounge-copy-btn"
                      data-testid="room-copy-link"
                      onClick={() => copyInviteLink(selectedRoom.code)}
                    >
                      {copiedCode === selectedRoom.code ? t('copied') : t('copyLink')}
                    </button>
                  </div>
                </div>

                <button
                  type="button"
                  className="btn-primary lounge-start-btn"
                  data-testid="room-start-match"
                  disabled={selectedRoom.game === 'bura' && isCreatingBura}
                  onClick={startSelectedRoom}
                >
                  {t('startMatch')}
                </button>
              </div>
            ) : null}
          </div>
        </section>

        <section aria-labelledby="games-heading" className="lounge-panel">
          <h2 id="games-heading" className="lounge-panel-title">
            Games
          </h2>

          <ul className="lounge-games-grid">
            <li className="lounge-game-tile is-playable">
              <div className="lounge-card-head">
                <div>
                  <h3 className="lounge-card-title font-serif-georgian">Bura</h3>
                  <p className="lounge-card-desc">1v1, 3-player, and 2v2 co-op</p>
                </div>
                <span className="lounge-live-badge">Playable</span>
              </div>

              <div className="lounge-card-selectors">
                <label className="lounge-field">
                  Mode
                  <select
                    aria-label="Bura mode"
                    value={buraMode}
                    onChange={(event) =>
                      setBuraMode(/** @type {typeof buraMode} */ (event.target.value))
                    }
                    className="lounge-select"
                  >
                    <option value="1v1">1v1</option>
                    <option value="3p">3-Player</option>
                    <option value="2v2">2v2 Co-op</option>
                  </select>
                </label>

                <label className="lounge-field">
                  {t('cards')}
                  <select
                    aria-label="Bura hand size"
                    value={buraHandSize}
                    onChange={(event) =>
                      setBuraHandSize(/** @type {3 | 5} */ (Number(event.target.value)))
                    }
                    className="lounge-select"
                  >
                    <option value={3}>{t('cards3')}</option>
                    <option value={5}>{t('cards5')}</option>
                  </select>
                </label>

                <label className="lounge-field">
                  Bot difficulty
                  <select
                    aria-label="Bura bot difficulty"
                    value={buraDifficulty}
                    onChange={(event) =>
                      setBuraDifficulty(/** @type {typeof buraDifficulty} */ (event.target.value))
                    }
                    className="lounge-select"
                  >
                    <option value="Easy">Easy</option>
                    <option value="Medium">Medium</option>
                    <option value="Hard">Hard</option>
                  </select>
                </label>
              </div>

              {buraError ? (
                <p role="alert" className="lounge-inline-error">
                  {buraError}
                </p>
              ) : null}

              <button
                type="button"
                disabled={isCreatingBura}
                onClick={() =>
                  createBuraTable({
                    mode: buraMode,
                    handSize: buraHandSize,
                    botDifficulty: buraDifficulty,
                    playerName,
                  })
                }
                className="btn-primary lounge-card-cta"
              >
                {isCreatingBura ? 'Starting…' : 'Play Bura'}
              </button>
            </li>

            {UPCOMING_GAMES.map((game) => (
              <li key={game.name} className="lounge-game-tile">
                <div className="lounge-card-head">
                  <h3 className="lounge-card-title font-serif-georgian">{game.name}</h3>
                  <span className="lounge-card-tag">Coming soon</span>
                </div>
                <p className="lounge-card-desc">{game.detail}</p>

                {game.previewGame ? (
                  <button
                    type="button"
                    onClick={() => openPreviewGame(game.previewGame)}
                    aria-label={
                      game.previewGame === 'poker'
                        ? `${t('openPreview')} ${game.name}`
                        : undefined
                    }
                    data-testid={`preview-${game.previewGame}`}
                    className="btn-secondary lounge-card-cta"
                  >
                    {t('openPreview')}
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        </section>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <section aria-labelledby="connection-heading" className="lounge-panel">
            <h2 id="connection-heading" className="lounge-panel-title">
              SignalR Connection
            </h2>

            <dl className="lounge-detail-list">
              <div className="lounge-detail-row">
                <dt>Status</dt>
                <dd className="flex items-center gap-2">
                  <span aria-hidden="true" className={`h-2 w-2 rounded-full ${statusStyle.dot}`} />
                  <span
                    data-testid="connection-status"
                    className={`font-medium ${statusStyle.text}`}
                  >
                    {statusStyle.label}
                  </span>
                </dd>
              </div>

              <div className="lounge-detail-row">
                <dt>Connection ID</dt>
                <dd
                  data-testid="connection-id"
                  className="max-w-[60%] truncate font-mono text-xs"
                  title={connectionId ?? undefined}
                >
                  {connectionId ?? '—'}
                </dd>
              </div>

              <div className="lounge-detail-row">
                <dt>Last ping</dt>
                <dd data-testid="last-pong" className="tabular-nums">
                  {lastPong
                    ? `${lastPong.status} @ ${formatTimestamp(lastPong.serverTimeUtc)}`
                    : '—'}
                </dd>
              </div>

              {connectionError ? (
                <div className="lounge-detail-row">
                  <dt>Error</dt>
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
                className="btn-primary"
              >
                Connect
              </button>
              <button
                type="button"
                onClick={disconnect}
                disabled={status === 'disconnected'}
                className="btn-secondary"
              >
                Disconnect
              </button>
              <button type="button" onClick={ping} disabled={!isConnected} className="btn-secondary">
                Ping Hub
              </button>
            </div>
          </section>

          <section aria-labelledby="health-heading" className="lounge-panel">
            <h2 id="health-heading" className="lounge-panel-title">
              Backend API Health
            </h2>

            <dl className="lounge-detail-list">
              <div className="lounge-detail-row">
                <dt>Status</dt>
                <dd className="flex items-center gap-2">
                  <span
                    aria-hidden="true"
                    className={`h-2 w-2 rounded-full ${
                      health.isPending
                        ? 'bg-amber-400'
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
                    {health.isPending ? 'Checking…' : health.isError ? 'Unreachable' : 'Healthy'}
                  </span>
                </dd>
              </div>

              <div className="lounge-detail-row">
                <dt>Service</dt>
                <dd data-testid="health-service">{health.data?.service ?? '—'}</dd>
              </div>

              <div className="lounge-detail-row">
                <dt>Server time</dt>
                <dd data-testid="health-timestamp" className="tabular-nums">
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
                className="btn-secondary"
              >
                Refresh
              </button>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
