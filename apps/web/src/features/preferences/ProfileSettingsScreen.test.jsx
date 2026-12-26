import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';

import ProfileSettingsScreen from './ProfileSettingsScreen.jsx';
import { usePreferencesStore } from './usePreferencesStore.js';
import { TRANSLATIONS } from '../i18n/translations.js';

const DEFAULT_PREFERENCES = {
  language: 'en',
  tableSkin: 'tbilisi',
  cardBack: 'classic',
  soundEnabled: true,
  animationSpeed: 'normal',
  playerName: 'You',
};

describe('ProfileSettingsScreen', () => {
  beforeEach(() => {
    usePreferencesStore.setState(DEFAULT_PREFERENCES);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    usePreferencesStore.setState(DEFAULT_PREFERENCES);
  });

  it('renders the profile card and every settings control', () => {
    const { container } = render(<ProfileSettingsScreen />);

    expect(
      screen.getByRole('heading', { name: TRANSLATIONS.en.profileTitle }),
    ).toBeInTheDocument();
    expect(screen.getByText(TRANSLATIONS.en.matchesPlayed)).toBeInTheDocument();
    expect(screen.getByText(TRANSLATIONS.en.winRate)).toBeInTheDocument();

    expect(screen.getByRole('switch', { name: TRANSLATIONS.en.sound })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: TRANSLATIONS.en.speedFast })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: TRANSLATIONS.en.backWine })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: TRANSLATIONS.en.skinBatumi })).toBeInTheDocument();

    // Card back previews reuse the shared card-back asset (decorative, so aria-hidden).
    const previews = Array.from(container.querySelectorAll('.lounge-cardback-img'));
    expect(previews).toHaveLength(3);
    expect(previews.every((img) => img.getAttribute('src') === '/cards/back.webp')).toBe(true);
  });

  it('writes the display name to the preferences store', () => {
    render(<ProfileSettingsScreen />);

    const input = screen.getByRole('textbox');
    fireEvent.change(input, { target: { value: '  Nino  ' } });

    expect(usePreferencesStore.getState().playerName).toBe('Nino');

    // Blank names fall back to the default rather than persisting an empty label.
    fireEvent.change(input, { target: { value: '   ' } });
    expect(usePreferencesStore.getState().playerName).toBe('You');
  });

  it('toggles sound through an accessible switch', () => {
    render(<ProfileSettingsScreen />);

    const toggle = screen.getByRole('switch', { name: TRANSLATIONS.en.sound });
    expect(toggle).toHaveAttribute('aria-checked', 'true');

    fireEvent.click(toggle);

    expect(toggle).toHaveAttribute('aria-checked', 'false');
    expect(usePreferencesStore.getState().soundEnabled).toBe(false);

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-checked', 'true');
  });

  it('updates animation speed, card back and table skin', () => {
    render(<ProfileSettingsScreen />);

    fireEvent.click(screen.getByRole('button', { name: TRANSLATIONS.en.speedReduced }));
    expect(usePreferencesStore.getState().animationSpeed).toBe('reduced');
    expect(screen.getByRole('button', { name: TRANSLATIONS.en.speedReduced })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    fireEvent.click(screen.getByRole('button', { name: TRANSLATIONS.en.backBrass }));
    expect(usePreferencesStore.getState().cardBack).toBe('brass');

    fireEvent.click(screen.getByRole('button', { name: TRANSLATIONS.en.skinKakheti }));
    expect(usePreferencesStore.getState().tableSkin).toBe('kakheti');
    expect(screen.getByRole('button', { name: TRANSLATIONS.en.skinKakheti })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('switches the whole screen to Georgian', () => {
    render(<ProfileSettingsScreen />);

    fireEvent.click(screen.getByRole('button', { name: 'ქართული' }));

    expect(usePreferencesStore.getState().language).toBe('ka');
    expect(screen.getByRole('button', { name: 'ქართული' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    expect(
      screen.getByRole('heading', { name: TRANSLATIONS.ka.profileTitle }),
    ).toBeInTheDocument();
    expect(screen.getByText(TRANSLATIONS.ka.matchesPlayed)).toBeInTheDocument();
    expect(screen.queryByText(TRANSLATIONS.en.matchesPlayed)).not.toBeInTheDocument();
  });
});
