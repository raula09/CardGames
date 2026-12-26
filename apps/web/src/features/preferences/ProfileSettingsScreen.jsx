import { useState } from 'react';

import { usePreferencesStore } from './usePreferencesStore.js';
import { useNavigationStore } from '../navigation/useNavigationStore.js';
import { useT } from '../i18n/translations.js';
import { OrnamentDivider } from '../shared/components/GeorgianOrnament.jsx';

/**
 * @typedef {Object} OptionDescriptor
 * @property {string} value Option value stored in preferences.
 * @property {string} labelKey Translation key for the option label.
 */

/** Animation speed segmented options. */
const SPEED_OPTIONS = /** @type {OptionDescriptor[]} */ ([
  { value: 'normal', labelKey: 'speedNormal' },
  { value: 'fast', labelKey: 'speedFast' },
  { value: 'reduced', labelKey: 'speedReduced' },
]);

/** Card back preview options. */
const CARD_BACK_OPTIONS = /** @type {OptionDescriptor[]} */ ([
  { value: 'classic', labelKey: 'backClassic' },
  { value: 'brass', labelKey: 'backBrass' },
  { value: 'wine', labelKey: 'backWine' },
]);

/** Table felt swatch options. */
const SKIN_OPTIONS = /** @type {OptionDescriptor[]} */ ([
  { value: 'tbilisi', labelKey: 'skinTbilisi' },
  { value: 'batumi', labelKey: 'skinBatumi' },
  { value: 'kakheti', labelKey: 'skinKakheti' },
]);

/** Language buttons, each labelled in its own script. */
const LANGUAGE_OPTIONS = /** @type {ReadonlyArray<{ value: 'en' | 'ka' | 'ru', label: string }>} */ ([
  { value: 'ka', label: 'ქართული' },
  { value: 'en', label: 'English' },
  { value: 'ru', label: 'Русский' },
]);

/**
 * Profile & Settings screen: the player's identity on the left, and the lounge preferences
 * (sound, motion, card back, felt, language) on the right. Every control writes straight to
 * the persisted preferences store.
 *
 * @returns {import('react').JSX.Element} The profile and settings screen.
 */
export default function ProfileSettingsScreen() {
  const t = useT();
  const setActiveScreen = useNavigationStore((state) => state.setActiveScreen);

  const playerName = usePreferencesStore((state) => state.playerName);
  const setPlayerName = usePreferencesStore((state) => state.setPlayerName);
  const soundEnabled = usePreferencesStore((state) => state.soundEnabled);
  const setSoundEnabled = usePreferencesStore((state) => state.setSoundEnabled);
  const animationSpeed = usePreferencesStore((state) => state.animationSpeed);
  const setAnimationSpeed = usePreferencesStore((state) => state.setAnimationSpeed);
  const cardBack = usePreferencesStore((state) => state.cardBack);
  const setCardBack = usePreferencesStore((state) => state.setCardBack);
  const tableSkin = usePreferencesStore((state) => state.tableSkin);
  const setTableSkin = usePreferencesStore((state) => state.setTableSkin);
  const language = usePreferencesStore((state) => state.language);
  const setLanguage = usePreferencesStore((state) => state.setLanguage);

  // The store keeps the name normalized; the draft keeps exactly what the player typed so
  // the field never rewrites itself mid-keystroke.
  const [nameDraft, setNameDraft] = useState(playerName);

  const monogram = (playerName.trim()[0] ?? 'Y').toUpperCase();

  return (
    <div className="lounge-screen" data-testid="profile-screen">
      <div className="mx-auto w-full max-w-4xl px-4 py-8 sm:px-6">
        <header className="lounge-hero lounge-hero-compact">
          <h1 className="lounge-hero-title font-serif-georgian">{t('profileTitle')}</h1>
          <OrnamentDivider className="lounge-hero-divider" />
        </header>

        <div className="lounge-profile-grid">
          <section aria-labelledby="profile-card-heading" className="lounge-panel">
            <h2 id="profile-card-heading" className="lounge-panel-title">
              {t('profile')}
            </h2>

            <div className="lounge-identity">
              <span className="lounge-monogram font-serif-georgian" aria-hidden="true">
                {monogram}
              </span>
              <div className="lounge-identity-text">
                <span className="lounge-identity-name">{playerName}</span>
                <span className="lounge-identity-meta">{t('player')}</span>
              </div>
            </div>

            <label className="lounge-field lounge-field-wide">
              {t('displayName')}
              <input
                className="lounge-text-input"
                maxLength={24}
                value={nameDraft}
                onChange={(event) => {
                  setNameDraft(event.target.value);
                  setPlayerName(event.target.value);
                }}
                onBlur={() => setNameDraft(usePreferencesStore.getState().playerName)}
              />
            </label>

            <dl className="lounge-stats">
              <div className="lounge-stat">
                <dt>{t('matchesPlayed')}</dt>
                <dd className="tabular-nums">128</dd>
              </div>
              <div className="lounge-stat">
                <dt>{t('winRate')}</dt>
                <dd className="tabular-nums">54%</dd>
              </div>
            </dl>
          </section>

          <section aria-labelledby="settings-heading" className="lounge-panel">
            <h2 id="settings-heading" className="lounge-panel-title">
              {t('preferencesTitle')}
            </h2>

            <div className="lounge-setting">
              <div className="lounge-setting-head">
                <span className="lounge-setting-label">{t('sound')}</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={soundEnabled}
                  aria-label={t('sound')}
                  className={`lounge-switch ${soundEnabled ? 'is-on' : ''}`}
                  data-testid="settings-sound"
                  onClick={() => setSoundEnabled(!soundEnabled)}
                >
                  <span className="lounge-switch-knob" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="lounge-setting">
              <span className="lounge-setting-label">{t('animationSpeed')}</span>
              <div className="lounge-segmented" role="group" aria-label={t('animationSpeed')}>
                {SPEED_OPTIONS.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    className={`lounge-segment ${animationSpeed === option.value ? 'is-active' : ''}`}
                    aria-pressed={animationSpeed === option.value}
                    data-testid={`settings-speed-${option.value}`}
                    onClick={() => setAnimationSpeed(/** @type {typeof animationSpeed} */ (option.value))}
                  >
                    {t(option.labelKey)}
                  </button>
                ))}
              </div>
            </div>

            <div className="lounge-setting">
              <span className="lounge-setting-label">{t('cardBack')}</span>
              <div className="lounge-swatch-row" role="group" aria-label={t('cardBack')}>
                {CARD_BACK_OPTIONS.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    className={`lounge-cardback ${cardBack === option.value ? 'is-active' : ''}`}
                    aria-pressed={cardBack === option.value}
                    aria-label={t(option.labelKey)}
                    data-testid={`settings-cardback-${option.value}`}
                    onClick={() => setCardBack(/** @type {typeof cardBack} */ (option.value))}
                  >
                    <img
                      src="/cards/back.webp"
                      alt=""
                      aria-hidden="true"
                      className={`lounge-cardback-img is-${option.value}`}
                    />
                    <span className="lounge-swatch-label">{t(option.labelKey)}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="lounge-setting">
              <span className="lounge-setting-label">{t('tableSkin')}</span>
              <div className="lounge-swatch-row" role="group" aria-label={t('tableSkin')}>
                {SKIN_OPTIONS.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    className={`lounge-skin ${tableSkin === option.value ? 'is-active' : ''}`}
                    aria-pressed={tableSkin === option.value}
                    aria-label={t(option.labelKey)}
                    data-testid={`settings-skin-${option.value}`}
                    onClick={() => setTableSkin(/** @type {typeof tableSkin} */ (option.value))}
                  >
                    <span className={`lounge-skin-swatch is-${option.value}`} aria-hidden="true" />
                    <span className="lounge-swatch-label">{t(option.labelKey)}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="lounge-setting">
              <span className="lounge-setting-label">{t('language')}</span>
              <div className="lounge-segmented" role="group" aria-label={t('language')}>
                {LANGUAGE_OPTIONS.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    className={`lounge-segment ${language === option.value ? 'is-active' : ''}`}
                    aria-pressed={language === option.value}
                    data-testid={`settings-language-${option.value}`}
                    onClick={() => setLanguage(option.value)}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </div>
          </section>
        </div>

        <footer className="lounge-footer">
          <button
            type="button"
            className="lounge-footer-link"
            onClick={() => setActiveScreen('lobby')}
          >
            {t('openLobby')}
          </button>
        </footer>
      </div>
    </div>
  );
}
