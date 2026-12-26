import { useState } from 'react';

import { useT } from '../../i18n/translations.js';
import { playSound } from '../../audio/soundEngine.js';
import { usePreferencesStore } from '../../preferences/usePreferencesStore.js';
import ChatEmotesDrawer from '../../shared/components/ChatEmotesDrawer.jsx';
import ConnectionStatusBanner from '../../shared/components/ConnectionStatusBanner.jsx';
import SuitBadge from '../../shared/components/SuitBadge.jsx';

/**
 * @typedef {Object} TableShellProps
 * @property {string} title Game title, rendered in the serif display face.
 * @property {string} [modeLabel] Secondary mode line, e.g. `Classic · 4 Players`.
 * @property {string} [roundLabel] Round indicator, e.g. `Round 5 / 24`.
 * @property {string | null} [trumpSuit] Trump suit, rendered as an always-visible badge.
 * @property {import('react').ReactNode} [hudRight] Extra HUD content for the top bar.
 * @property {'my_turn' | 'waiting' | 'disconnected' | 'reconnecting'} [statusState]
 * @property {string} [statusLabel] Label override for the connection banner.
 * @property {() => void} [onLeave] Back-to-lobby handler.
 * @property {import('react').ReactNode} [topSeat] Seat rendered at the top of the felt.
 * @property {import('react').ReactNode} [leftSeat] Seat rendered at the left of the felt.
 * @property {import('react').ReactNode} [rightSeat] Seat rendered at the right of the felt.
 * @property {import('react').ReactNode} [feltContent] Content centred on the felt.
 * @property {import('react').ReactNode} [viewerSeat] Viewer identity block in the bottom dock.
 * @property {import('react').ReactNode} [handContent] The viewer's hand fan.
 * @property {import('react').ReactNode} [actionControls] Action buttons, right-aligned on desktop.
 * @property {import('react').ReactNode} [overlays] Absolutely positioned overlays above the felt.
 * @property {import('react').ReactNode} [extraTopActions] Extra top-bar actions.
 */

/**
 * Shared, game-agnostic table shell: a flat top bar, a subtly tilted felt on desktop and a
 * flat bottom dock. It owns nothing but layout, the sound toggle and the built-in chat
 * drawer, so every game keeps the same lounge chrome.
 *
 * @param {TableShellProps} props Shell props.
 * @returns {import('react').JSX.Element} The table shell.
 */
export default function TableShell({
  title,
  modeLabel,
  roundLabel,
  trumpSuit = null,
  hudRight = null,
  statusState = 'waiting',
  statusLabel,
  onLeave,
  topSeat = null,
  leftSeat = null,
  rightSeat = null,
  feltContent = null,
  viewerSeat = null,
  handContent = null,
  actionControls = null,
  overlays = null,
  extraTopActions = null,
}) {
  const t = useT();
  const soundEnabled = usePreferencesStore((state) => state.soundEnabled);
  const toggleSound = usePreferencesStore((state) => state.toggleSound);

  const [isChatOpen, setChatOpen] = useState(false);
  const [messages, setMessages] = useState(
    /** @type {Array<{ id: string, author: string, text: string }>} */ ([]),
  );

  /**
   * Toggles sound, and gives an audible confirmation when turning sound back on so the
   * unmute click proves itself.
   *
   * @returns {void}
   */
  const handleToggleSound = () => {
    const wasMuted = !soundEnabled;
    toggleSound();

    if (wasMuted) {
      // The store write above is synchronous, so the engine already sees `soundEnabled: true`.
      playSound('select');
    }
  };

  /**
   * Appends a local chat line. Preview tables keep messages client-side only.
   *
   * @param {string} text Message body.
   * @returns {void}
   */
  const appendMessage = (text) => {
    setMessages((current) => [...current, { id: `${current.length}-${text}`, text }]);
  };

  return (
    <div
      className="flex h-dvh flex-col overflow-hidden"
      style={{ background: 'var(--bg-canvas)', color: 'var(--text-primary)' }}
      data-testid="table-shell"
    >
      <header className="table-shell-topbar">
        <div className="table-shell-topbar-inner">
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <button type="button" onClick={onLeave} className="btn-ghost">
              <span aria-hidden="true">← </span>
              {t('backToLobby')}
            </button>

            <span className="hud-divider hidden sm:block" aria-hidden="true" />

            <div className="flex min-w-0 flex-col">
              <div className="flex min-w-0 items-baseline gap-2">
                <h1 className="table-shell-title font-serif-georgian">{title}</h1>
                {modeLabel ? (
                  <span className="table-shell-subtitle hidden sm:inline">{modeLabel}</span>
                ) : null}
              </div>
              {roundLabel ? (
                <span className="table-shell-subtitle" data-testid="table-round-label">
                  {roundLabel}
                </span>
              ) : null}
            </div>
          </div>

          <div className="table-shell-hud">
            {trumpSuit ? (
              <span className="flex items-center gap-1.5" data-testid="table-trump">
                <span className="hidden sm:inline">{t('trump')}</span>
                <SuitBadge suit={trumpSuit} size="sm" />
              </span>
            ) : null}

            {hudRight}

            <ConnectionStatusBanner state={statusState} label={statusLabel} />

            {extraTopActions}

            <button
              type="button"
              className="table-shell-icon-btn"
              onClick={handleToggleSound}
              aria-label={soundEnabled ? t('mute') : t('unmute')}
              aria-pressed={!soundEnabled}
              data-testid="table-sound-toggle"
            >
              <span aria-hidden="true">{soundEnabled ? '♪' : '×'}</span>
            </button>

            <button
              type="button"
              className="table-shell-icon-btn"
              onClick={() => setChatOpen(true)}
              aria-label={t('chat')}
              data-testid="table-chat-toggle"
            >
              <span aria-hidden="true">✉</span>
            </button>
          </div>
        </div>
      </header>

      <main className="table-stage-tilted">
        <div className="table-felt table-felt-tilted mx-auto max-w-7xl">
          <span className="table-felt-corner table-felt-corner-tl" aria-hidden="true" />
          <span className="table-felt-corner table-felt-corner-tr" aria-hidden="true" />
          <span className="table-felt-corner table-felt-corner-bl" aria-hidden="true" />
          <span className="table-felt-corner table-felt-corner-br" aria-hidden="true" />

          {topSeat ? <div className="table-seat table-seat-top">{topSeat}</div> : null}
          {leftSeat ? <div className="table-seat table-seat-left">{leftSeat}</div> : null}
          {rightSeat ? <div className="table-seat table-seat-right">{rightSeat}</div> : null}

          {feltContent}
          {overlays}
        </div>
      </main>

      <section aria-label="Your hand and actions" className="table-shell-dock">
        <div className="mx-auto grid w-full max-w-7xl grid-cols-1 items-center gap-2 lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] lg:gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2 lg:flex-col lg:items-start lg:gap-1.5">
            {viewerSeat}
          </div>

          <div className="justify-self-center">{handContent}</div>

          <div className="flex flex-col items-center gap-1.5 lg:items-end">{actionControls}</div>
        </div>
      </section>

      <ChatEmotesDrawer
        isOpen={isChatOpen}
        onClose={() => setChatOpen(false)}
        messages={messages}
        onSendMessage={appendMessage}
        onSendEmote={appendMessage}
      />
    </div>
  );
}
