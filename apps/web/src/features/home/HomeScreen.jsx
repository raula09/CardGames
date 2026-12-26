import { useMemo, useState } from 'react';

import { useBuraTableStore } from '../table/store/useBuraTableStore.js';
import { useNavigationStore } from '../navigation/useNavigationStore.js';
import { usePreferencesStore } from '../preferences/usePreferencesStore.js';
import { useT } from '../i18n/translations.js';
import { OrnamentDivider } from '../shared/components/GeorgianOrnament.jsx';

/** Bura table modes offered from the Home card. */
const BURA_MODES = /** @type {ReadonlyArray<{ value: '1v1' | '3p' | '2v2', label: string }>} */ ([
  { value: '1v1', label: '1v1' },
  { value: '3p', label: '3P' },
  { value: '2v2', label: '2v2' },
]);

/** Bura hand sizes offered from the Home card. */
const BURA_HAND_SIZES = /** @type {ReadonlyArray<3 | 5>} */ ([3, 5]);

/** Bot difficulties offered from the Home card. */
const BOT_DIFFICULTIES = /** @type {ReadonlyArray<'Easy' | 'Medium' | 'Hard'>} */ ([
  'Easy',
  'Medium',
  'Hard',
]);

/**
 * Normalizes a typed room code for comparison with the local room list: trimmed and upper
 * case, matching `useNavigationStore.setJoinedRoomCode`.
 *
 * @param {string} value Raw input value.
 * @returns {string} Normalized code (possibly empty).
 */
function normalizeCodeInput(value) {
  return value.trim().toUpperCase();
}

/**
 * Home screen for the Tbilisi night lounge: a quiet hero with the three primary entry
 * points (Quick Play, Create Room, Join by Code) and one large card per game. All state
 * changes go through the existing table and navigation stores.
 *
 * @returns {import('react').JSX.Element} The home screen.
 */
export default function HomeScreen() {
  const t = useT();

  const playerName = usePreferencesStore((state) => state.playerName);
  const createBuraTable = useBuraTableStore((state) => state.createTable);
  const isCreatingBura = useBuraTableStore((state) => state.isCreating);
  const buraError = useBuraTableStore((state) => state.error);

  const setActiveScreen = useNavigationStore((state) => state.setActiveScreen);
  const setJoinedRoomCode = useNavigationStore((state) => state.setJoinedRoomCode);
  const setShouldFocusCreateRoom = useNavigationStore((state) => state.setShouldFocusCreateRoom);
  const openPreviewGame = useNavigationStore((state) => state.openPreviewGame);

  const [roomCode, setRoomCode] = useState('');
  const [roomCodeError, setRoomCodeError] = useState(/** @type {string | null} */ (null));
  const [buraMode, setBuraMode] = useState(/** @type {'1v1' | '3p' | '2v2'} */ ('1v1'));
  const [buraHandSize, setBuraHandSize] = useState(/** @type {3 | 5} */ (3));
  const [buraDifficulty, setBuraDifficulty] =
    useState(/** @type {'Easy' | 'Medium' | 'Hard'} */ ('Medium'));

  const normalizedCode = useMemo(() => normalizeCodeInput(roomCode), [roomCode]);

  /** Starts a live Bura table straight from the hero. */
  const startQuickPlay = () => {
    createBuraTable({ playerName });
  };

  /** Opens the lobby with the room-creation form primed. */
  const startCreateRoom = () => {
    setShouldFocusCreateRoom(true);
    setActiveScreen('lobby');
  };

  /** @param {import('react').FormEvent<HTMLFormElement>} event Submit event. */
  const submitJoinByCode = (event) => {
    event.preventDefault();

    if (!normalizedCode) {
      setRoomCodeError(t('invalidRoomCode'));
      return;
    }

    setRoomCodeError(null);
    setJoinedRoomCode(normalizedCode);
    setActiveScreen('lobby');
  };

  return (
    <div className="lounge-screen" data-testid="home-screen">
      <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">
        <header className="lounge-hero">
          <h1 className="lounge-hero-title font-serif-georgian">{t('appTitle')}</h1>
          <p className="lounge-hero-subtitle">{t('appSubtitle')}</p>
          <OrnamentDivider className="lounge-hero-divider" />

          <div className="lounge-action-bar">
            <button
              type="button"
              className="btn-primary lounge-cta"
              disabled={isCreatingBura}
              onClick={startQuickPlay}
            >
              {isCreatingBura ? '…' : t('quickPlay')}
            </button>
            <button
              type="button"
              className="btn-secondary lounge-cta"
              title={t('createRoomTitle')}
              onClick={startCreateRoom}
            >
              {t('createRoom')}
            </button>

            <form className="lounge-join-form" onSubmit={submitJoinByCode} noValidate>
              <input
                aria-label="Room code"
                aria-invalid={roomCodeError ? 'true' : undefined}
                className="lounge-code-input"
                placeholder={t('roomCodePlaceholder')}
                value={roomCode}
                onChange={(event) => {
                  setRoomCode(event.target.value);
                  if (roomCodeError) {
                    setRoomCodeError(null);
                  }
                }}
              />
              <button type="submit" className="btn-secondary lounge-join-btn">
                {t('join')}
              </button>
            </form>
          </div>

          <p className="lounge-hero-hint">{t('quickPlayDesc')}</p>

          {roomCodeError ? (
            <p role="alert" className="lounge-inline-error" data-testid="home-room-code-error">
              {roomCodeError}
            </p>
          ) : null}

          {buraError ? (
            <p role="alert" className="lounge-inline-error">
              {buraError}
            </p>
          ) : null}
        </header>

        <section aria-label={t('rooms')} className="lounge-game-grid">
          <article className="lounge-game-card">
            <div className="lounge-card-head">
              <h2 className="lounge-card-title font-serif-georgian">{t('joker')}</h2>
              <span className="lounge-card-tag">{t('previewLabel')}</span>
            </div>
            <p className="lounge-card-desc">Classic &amp; 9-card rounds · 4 players</p>
            <button
              type="button"
              className="btn-secondary lounge-card-cta"
              onClick={() => openPreviewGame('joker')}
            >
              {t('openPreview')}
            </button>
          </article>

          <article className="lounge-game-card is-live">
            <div className="lounge-card-head">
              <h2 className="lounge-card-title font-serif-georgian">{t('bura')}</h2>
              <span className="lounge-live-badge">
                <span className="lounge-live-dot" aria-hidden="true" />
                {t('liveLabel')}
              </span>
            </div>
            <p className="lounge-card-desc">1v1 · 3-player · 2v2 co-op</p>

            <div className="lounge-card-selectors">
              <label className="lounge-field">
                Mode
                <select
                  aria-label="Bura mode"
                  className="lounge-select"
                  value={buraMode}
                  onChange={(event) => setBuraMode(/** @type {typeof buraMode} */ (event.target.value))}
                >
                  {BURA_MODES.map((mode) => (
                    <option key={mode.value} value={mode.value}>
                      {mode.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="lounge-field">
                {t('cards')}
                <select
                  aria-label="Bura hand size"
                  className="lounge-select"
                  value={buraHandSize}
                  onChange={(event) =>
                    setBuraHandSize(/** @type {3 | 5} */ (Number(event.target.value)))
                  }
                >
                  {BURA_HAND_SIZES.map((size) => (
                    <option key={size} value={size}>
                      {t(size === 5 ? 'cards5' : 'cards3')}
                    </option>
                  ))}
                </select>
              </label>

              <label className="lounge-field">
                Bots
                <select
                  aria-label="Bura bot difficulty"
                  className="lounge-select"
                  value={buraDifficulty}
                  onChange={(event) =>
                    setBuraDifficulty(/** @type {typeof buraDifficulty} */ (event.target.value))
                  }
                >
                  {BOT_DIFFICULTIES.map((difficulty) => (
                    <option key={difficulty} value={difficulty}>
                      {difficulty}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <button
              type="button"
              className="btn-primary lounge-card-cta"
              disabled={isCreatingBura}
              onClick={() =>
                createBuraTable({
                  mode: buraMode,
                  handSize: buraHandSize,
                  botDifficulty: buraDifficulty,
                  playerName,
                })
              }
            >
              {t('playNow')}
            </button>
          </article>

          <article className="lounge-game-card">
            <div className="lounge-card-head">
              <h2 className="lounge-card-title font-serif-georgian">{t('poker')}</h2>
              <span className="lounge-card-tag">{t('previewLabel')}</span>
            </div>
            <p className="lounge-card-desc">No-Limit blinds &amp; side pots</p>
            <button
              type="button"
              className="btn-secondary lounge-card-cta"
              onClick={() => openPreviewGame('poker')}
            >
              {t('openPreview')}
            </button>
          </article>
        </section>

        <footer className="lounge-footer">
          <button
            type="button"
            className="lounge-footer-link"
            onClick={() => setActiveScreen('profile')}
          >
            {t('profileTitle')}
          </button>
        </footer>
      </div>
    </div>
  );
}
