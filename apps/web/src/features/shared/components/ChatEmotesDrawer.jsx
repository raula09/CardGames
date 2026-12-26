import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';

import { useT } from '../../i18n/translations.js';
import { OrnamentEmblem } from './GeorgianOrnament.jsx';

/** Quick emote palette: sport, heat, laughter, respect, cards, wine. */
export const QUICK_EMOTES = ['👏', '🔥', '😅', '🤝', '♠', '🍷'];

/**
 * @typedef {Object} ChatMessage
 * @property {string} [id] Stable id.
 * @property {string} [author] Display name of the sender.
 * @property {string} text Message body.
 */

/**
 * Accessible slide-over chat drawer with a quick-emote bar.
 * Escape and backdrop clicks close it; the message form ignores blank input.
 *
 * @param {Object} props
 * @param {boolean} props.isOpen Whether the drawer is visible.
 * @param {() => void} props.onClose Close handler.
 * @param {Array<ChatMessage>} [props.messages=[]] Messages to render.
 * @param {(text: string) => void} [props.onSendMessage] Message submit handler.
 * @param {(emote: string) => void} [props.onSendEmote] Emote click handler.
 * @returns {import('react').JSX.Element} Drawer element.
 */
export default function ChatEmotesDrawer({
  isOpen,
  onClose,
  messages = [],
  onSendMessage,
  onSendEmote,
}) {
  const t = useT();
  const reduceMotion = useReducedMotion();
  const [draft, setDraft] = useState('');
  const inputRef = useRef(/** @type {HTMLInputElement | null} */ (null));

  // Escape closes the drawer. Only bound while open so it never steals keys from the table.
  useEffect(() => {
    if (!isOpen) {
      return undefined;
    }

    /** @param {KeyboardEvent} event */
    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose?.();
      }
    };

    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  // Focus the input when the drawer opens so the keyboard path is immediate.
  useEffect(() => {
    if (isOpen) {
      inputRef.current?.focus();
    }
  }, [isOpen]);

  /** @param {import('react').FormEvent<HTMLFormElement>} event */
  const handleSubmit = (event) => {
    event.preventDefault();
    const text = draft.trim();

    if (!text) {
      return;
    }

    onSendMessage?.(text);
    setDraft('');
  };

  // The panel slides on Apple's critically damped drawer spring; the scrim just fades.
  const transition = reduceMotion
    ? { duration: 0.15 }
    : { type: 'spring', bounce: 0, duration: 0.32 };
  const scrimTransition = { duration: reduceMotion ? 0.15 : 0.2 };

  const panelMotion = reduceMotion
    ? { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 } }
    : { initial: { x: '100%' }, animate: { x: 0 }, exit: { x: '100%' } };

  return (
    <AnimatePresence>
      {isOpen ? (
        <motion.div
          key="chat-drawer"
          className="chat-drawer-root"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={scrimTransition}
        >
          <button
            type="button"
            className="chat-drawer-backdrop"
            aria-label={t('close')}
            data-testid="chat-drawer-backdrop"
            onClick={onClose}
            tabIndex={-1}
          />

          <motion.aside
            role="dialog"
            aria-label={t('chat')}
            aria-modal="false"
            data-testid="chat-drawer"
            className="chat-drawer"
            {...panelMotion}
            transition={transition}
          >
            <header className="chat-drawer-header">
              <h2 className="chat-drawer-title">{t('chat')}</h2>
              <button
                type="button"
                onClick={onClose}
                className="btn-ghost chat-drawer-close"
                aria-label={t('close')}
              >
                <span aria-hidden="true">✕</span>
              </button>
            </header>

            <div className="chat-drawer-emotes" role="group" aria-label={t('quickEmotes')}>
              {QUICK_EMOTES.map((emote) => (
                <button
                  key={emote}
                  type="button"
                  className="chat-emote"
                  onClick={() => onSendEmote?.(emote)}
                  aria-label={`${t('quickEmotes')}: ${emote}`}
                >
                  <span aria-hidden="true">{emote}</span>
                </button>
              ))}
            </div>

            <div className="chat-drawer-messages" data-testid="chat-messages">
              {messages.length === 0 ? (
                <div className="chat-drawer-empty" data-testid="chat-empty">
                  <OrnamentEmblem size={30} className="chat-drawer-empty-emblem" />
                  <p>{t('noMessages')}</p>
                </div>
              ) : (
                <ul className="chat-message-list">
                  {messages.map((message, index) => (
                    <li
                      key={message.id ?? `${index}-${message.text}`}
                      className="chat-message"
                    >
                      {message.author ? (
                        <span className="chat-message-author">{message.author}</span>
                      ) : null}
                      <span className="chat-message-text">{message.text}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <form className="chat-drawer-form" onSubmit={handleSubmit}>
              <input
                ref={inputRef}
                type="text"
                className="chat-drawer-input"
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                placeholder={t('typeMessage')}
                aria-label={t('typeMessage')}
              />
              <button type="submit" className="btn-primary" disabled={draft.trim().length === 0}>
                {t('send')}
              </button>
            </form>
          </motion.aside>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
