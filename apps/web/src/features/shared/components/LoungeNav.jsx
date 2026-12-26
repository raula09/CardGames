import { motion, useReducedMotion } from 'motion/react';

import { useNavigationStore } from '../../navigation/useNavigationStore.js';
import { usePreferencesStore } from '../../preferences/usePreferencesStore.js';
import { useT } from '../../i18n/translations.js';

/**
 * @typedef {Object} NavTab
 * @property {'home' | 'lobby' | 'profile'} screen Screen the tab activates.
 * @property {string} labelKey Translation key for the tab label.
 */

/** Lounge tabs, in reading order. */
const NAV_TABS = /** @type {NavTab[]} */ ([
  { screen: 'home', labelKey: 'home' },
  { screen: 'lobby', labelKey: 'lobby' },
  { screen: 'profile', labelKey: 'profile' },
]);

/** Compact language pills: the three supported languages, in preference order. */
const LANGUAGE_PILLS = [
  { code: /** @type {const} */ ('en'), label: 'EN' },
  { code: /** @type {const} */ ('ka'), label: 'ქარ' },
  { code: /** @type {const} */ ('ru'), label: 'RU' },
];

/**
 * Flat lounge top bar shared by Home, Lobby and Profile & Settings: brand on the left,
 * screen tabs in the centre with a brass active indicator, and language + sound controls
 * on the right. Restrained by design — no gradients, no neon, one accent.
 *
 * @returns {import('react').JSX.Element} The lounge navigation bar.
 */
export default function LoungeNav() {
  const t = useT();
  const activeScreen = useNavigationStore((state) => state.activeScreen);
  const setActiveScreen = useNavigationStore((state) => state.setActiveScreen);
  const language = usePreferencesStore((state) => state.language);
  const setLanguage = usePreferencesStore((state) => state.setLanguage);
  const soundEnabled = usePreferencesStore((state) => state.soundEnabled);
  const toggleSound = usePreferencesStore((state) => state.toggleSound);
  const reduceMotion = useReducedMotion();

  return (
    <header className="lounge-nav" data-testid="lounge-nav">
      <div className="lounge-nav-inner">
        <button
          type="button"
          className="lounge-nav-brand font-serif-georgian"
          onClick={() => setActiveScreen('home')}
        >
          {t('appTitle')}
        </button>

        <nav className="lounge-nav-tabs" aria-label={t('lobby')}>
          {NAV_TABS.map((tab) => {
            const isActive = activeScreen === tab.screen;

            return (
              <button
                key={tab.screen}
                type="button"
                className={`lounge-nav-tab ${isActive ? 'is-active' : ''}`}
                aria-current={isActive ? 'page' : undefined}
                data-testid={`nav-tab-${tab.screen}`}
                onClick={() => setActiveScreen(tab.screen)}
              >
                {t(tab.labelKey)}
                {isActive ? (
                  <motion.span
                    layoutId="lounge-nav-indicator"
                    className="lounge-nav-indicator"
                    aria-hidden="true"
                    transition={
                      reduceMotion
                        ? { duration: 0.12 }
                        : { type: 'spring', bounce: 0, duration: 0.3 }
                    }
                  />
                ) : null}
              </button>
            );
          })}
        </nav>

        <div className="lounge-nav-controls">
          <div className="lounge-lang-group" role="group" aria-label={t('language')}>
            {LANGUAGE_PILLS.map((pill) => (
              <button
                key={pill.code}
                type="button"
                className={`lounge-lang-pill ${language === pill.code ? 'is-active' : ''}`}
                aria-pressed={language === pill.code}
                data-testid={`nav-lang-${pill.code}`}
                onClick={() => setLanguage(pill.code)}
              >
                {pill.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            className="lounge-icon-btn"
            aria-label={soundEnabled ? t('mute') : t('unmute')}
            aria-pressed={!soundEnabled}
            data-testid="lounge-sound-toggle"
            onClick={toggleSound}
          >
            <span aria-hidden="true">{soundEnabled ? '♪' : '×'}</span>
          </button>
        </div>
      </div>
    </header>
  );
}
