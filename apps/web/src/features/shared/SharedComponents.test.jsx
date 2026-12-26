import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import {
  PREFERENCES_STORAGE_KEY,
  useApplyThemePreferences,
  usePreferencesStore,
} from '../preferences/usePreferencesStore.js';
import { TRANSLATIONS, translate, useT } from '../i18n/translations.js';
import { OrnamentDivider, OrnamentEmblem } from './components/GeorgianOrnament.jsx';
import TurnTimerRing from './components/TurnTimerRing.jsx';
import ConnectionStatusBanner from './components/ConnectionStatusBanner.jsx';
import SuitBadge from './components/SuitBadge.jsx';
import ChatEmotesDrawer, { QUICK_EMOTES } from './components/ChatEmotesDrawer.jsx';
import JokerCardFace from './components/JokerCardFace.jsx';

const DEFAULT_STATE = {
  language: 'en',
  tableSkin: 'tbilisi',
  cardBack: 'classic',
  soundEnabled: true,
  animationSpeed: 'normal',
};

/**
 * This jsdom build ships without `localStorage`, so the tests install a small in-memory
 * implementation. The store probes for storage on every read/write, so it picks this up.
 *
 * @returns {Storage} The installed mock.
 */
function installLocalStorage() {
  const data = new Map();

  const mock = {
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => {
      data.set(key, String(value));
    },
    removeItem: (key) => {
      data.delete(key);
    },
    clear: () => data.clear(),
    key: (index) => Array.from(data.keys())[index] ?? null,
    get length() {
      return data.size;
    },
  };

  Object.defineProperty(window, 'localStorage', {
    value: mock,
    configurable: true,
    writable: true,
  });

  return mock;
}

/** @returns {object | null} Parsed persisted preferences, if any. */
function readPersisted() {
  const raw = window.localStorage.getItem(PREFERENCES_STORAGE_KEY);

  return raw ? JSON.parse(raw) : null;
}

beforeEach(() => {
  installLocalStorage();
  usePreferencesStore.setState(DEFAULT_STATE);
});

afterEach(() => {
  vi.restoreAllMocks();
  usePreferencesStore.setState(DEFAULT_STATE);
});

describe('usePreferencesStore', () => {
  it('starts from the documented defaults', () => {
    expect(usePreferencesStore.getState()).toMatchObject(DEFAULT_STATE);
  });

  it('updates each preference and persists the document', () => {
    const store = usePreferencesStore.getState();

    store.setLanguage('ka');
    store.setTableSkin('batumi');
    store.setCardBack('wine');
    store.setSoundEnabled(false);
    store.setAnimationSpeed('fast');

    expect(usePreferencesStore.getState()).toMatchObject({
      language: 'ka',
      tableSkin: 'batumi',
      cardBack: 'wine',
      soundEnabled: false,
      animationSpeed: 'fast',
    });

    expect(readPersisted()).toMatchObject({
      state: {
        language: 'ka',
        tableSkin: 'batumi',
        cardBack: 'wine',
        soundEnabled: false,
        animationSpeed: 'fast',
      },
    });
  });

  it('toggles sound and resets back to defaults', () => {
    usePreferencesStore.getState().toggleSound();
    expect(usePreferencesStore.getState().soundEnabled).toBe(false);

    usePreferencesStore.getState().toggleSound();
    expect(usePreferencesStore.getState().soundEnabled).toBe(true);

    usePreferencesStore.getState().setLanguage('ru');
    usePreferencesStore.getState().setTableSkin('kakheti');
    usePreferencesStore.getState().resetPreferences();

    expect(usePreferencesStore.getState()).toMatchObject(DEFAULT_STATE);
    expect(readPersisted()).toMatchObject({ state: DEFAULT_STATE });
  });

  it('ignores invalid values instead of corrupting state', () => {
    usePreferencesStore.getState().setLanguage('de');
    usePreferencesStore.getState().setTableSkin('paris');
    usePreferencesStore.getState().setAnimationSpeed('turbo');

    expect(usePreferencesStore.getState()).toMatchObject(DEFAULT_STATE);
  });

  it('keeps working when localStorage throws', () => {
    Object.defineProperty(window, 'localStorage', {
      value: {
        getItem: () => {
          throw new Error('denied');
        },
        setItem: () => {
          throw new Error('denied');
        },
        removeItem: () => {
          throw new Error('denied');
        },
      },
      configurable: true,
      writable: true,
    });

    expect(() => usePreferencesStore.getState().setLanguage('ka')).not.toThrow();
    expect(usePreferencesStore.getState().language).toBe('ka');
  });

  it('applies preferences to the document root via the theme hook', () => {
    usePreferencesStore.setState({
      language: 'ka',
      tableSkin: 'kakheti',
      cardBack: 'brass',
      animationSpeed: 'reduced',
    });

    function Harness() {
      useApplyThemePreferences();
      return null;
    }

    render(<Harness />);

    const root = document.documentElement;
    expect(root.dataset.tableSkin).toBe('kakheti');
    expect(root.dataset.cardBack).toBe('brass');
    expect(root.dataset.animSpeed).toBe('reduced');
    expect(root.lang).toBe('ka');
  });
});

describe('translate', () => {
  it('returns distinct non-empty strings for en, ka and ru', () => {
    const keys = ['appTitle', 'myTurn', 'suitSpades', 'noMessages'];

    for (const key of keys) {
      const en = translate('en', key);
      const ka = translate('ka', key);
      const ru = translate('ru', key);

      expect(en).not.toBe('');
      expect(ka).not.toBe('');
      expect(ru).not.toBe('');

      expect(ka).not.toBe(en);
      expect(ru).not.toBe(en);
    }
  });

  it('falls back to English and then to the key itself', () => {
    expect(translate('ka', 'appTitle')).toBe(TRANSLATIONS.ka.appTitle);
    expect(translate('de', 'appTitle')).toBe(TRANSLATIONS.en.appTitle);
    expect(translate('en', 'missing.key')).toBe('missing.key');
  });

  it('exposes a translator bound to the active language', () => {
    usePreferencesStore.setState({ language: 'ru' });

    function Harness() {
      const t = useT();
      return <span data-testid="translated">{t('lobby')}</span>;
    }

    render(<Harness />);

    expect(screen.getByTestId('translated')).toHaveTextContent(TRANSLATIONS.ru.lobby);
  });
});

describe('GeorgianOrnament', () => {
  it('renders the divider knot as decorative SVG', () => {
    const { container } = render(<OrnamentDivider />);

    const svg = container.querySelector('svg');
    expect(svg).not.toBeNull();
    expect(svg).toHaveAttribute('aria-hidden', 'true');
    expect(svg).toHaveAttribute('stroke', 'currentColor');
    expect(screen.getByTestId('ornament-divider')).toHaveAttribute('aria-hidden', 'true');
  });

  it('renders the emblem at the requested size and hides it from assistive tech', () => {
    render(<OrnamentEmblem size={48} />);

    const emblem = screen.getByTestId('ornament-emblem');
    expect(emblem).toHaveAttribute('aria-hidden', 'true');
    expect(emblem).toHaveAttribute('width', '48');
    expect(emblem).toHaveAttribute('height', '48');
  });
});

describe('TurnTimerRing', () => {
  it('exposes progressbar semantics only while active', () => {
    const { rerender } = render(<TurnTimerRing progress={0.5} />);

    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();

    rerender(<TurnTimerRing progress={0.5} active />);

    const ring = screen.getByRole('progressbar');
    expect(ring).toHaveAttribute('aria-valuemin', '0');
    expect(ring).toHaveAttribute('aria-valuemax', '100');
    expect(ring).toHaveAttribute('aria-valuenow', '50');
  });

  it('clamps out-of-range progress', () => {
    const { rerender } = render(<TurnTimerRing progress={4} active />);
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '100');

    rerender(<TurnTimerRing progress={-2} active />);
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '0');

    rerender(<TurnTimerRing progress={Number.NaN} active />);
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '0');
  });

  it('switches the arc to wine at or below the urgent threshold', () => {
    const { rerender } = render(<TurnTimerRing progress={0.6} active />);
    expect(screen.getByTestId('turn-timer-arc')).toHaveAttribute('stroke', 'var(--accent-brass)');

    rerender(<TurnTimerRing progress={0.25} active />);
    expect(screen.getByTestId('turn-timer-arc')).toHaveAttribute('stroke', 'var(--accent-wine)');

    rerender(<TurnTimerRing progress={0.9} active urgentThreshold={0.95} />);
    expect(screen.getByTestId('turn-timer-arc')).toHaveAttribute('stroke', 'var(--accent-wine)');
  });

  it('renders its children inside the ring', () => {
    render(
      <TurnTimerRing active progress={1}>
        <span data-testid="ring-content">12</span>
      </TurnTimerRing>,
    );

    expect(screen.getByTestId('ring-content')).toHaveTextContent('12');
  });
});

describe('SuitBadge', () => {
  it('renders all four suits with distinct accessible labels and paths', () => {
    const suits = ['Spades', 'Hearts', 'Diamonds', 'Clubs'];

    render(
      <div>
        {suits.map((suit) => (
          <SuitBadge key={suit} suit={suit} />
        ))}
      </div>,
    );

    const labels = suits.map((suit) =>
      screen.getByTestId(`suit-badge-suit${suit}`).getAttribute('aria-label'),
    );
    expect(new Set(labels).size).toBe(4);

    const paths = suits.map((suit) =>
      screen.getByTestId(`suit-glyph-suit${suit}`).querySelector('path').getAttribute('d'),
    );
    expect(new Set(paths).size).toBe(4);
  });

  it('uses the refined crimson for red suits and ivory for dark suits', () => {
    render(
      <div>
        <SuitBadge suit="Hearts" />
        <SuitBadge suit="Spades" />
      </div>,
    );

    expect(screen.getByTestId('suit-glyph-suitHearts')).toHaveAttribute('fill', '#d9626c');
    expect(screen.getByTestId('suit-glyph-suitSpades')).toHaveAttribute('fill', '#F2EDE2');
  });

  it('hides the text label when showLabel is false but keeps the accessible name', () => {
    render(<SuitBadge suit="Clubs" showLabel={false} />);

    const badge = screen.getByTestId('suit-badge-suitClubs');
    expect(badge).toHaveAttribute('aria-label', TRANSLATIONS.en.suitClubs);
    expect(badge.querySelector('.suit-badge-label')).toBeNull();
  });
});

describe('ConnectionStatusBanner', () => {
  it('renders all four states with distinct text labels and icons', () => {
    const states = ['my_turn', 'waiting', 'disconnected', 'reconnecting'];

    render(
      <div>
        {states.map((state) => (
          <ConnectionStatusBanner key={state} state={state} />
        ))}
      </div>,
    );

    const labels = states.map((state) => {
      const banner = screen
        .getByTestId(`connection-status-icon-${state}`)
        .closest('[role="status"]');
      expect(banner).toHaveAttribute('data-state', state);
      return banner.textContent;
    });

    expect(new Set(labels).size).toBe(4);
    expect(labels[0]).toBe(TRANSLATIONS.en.myTurn);
    expect(labels[3]).toBe(TRANSLATIONS.en.reconnecting);
  });

  it('honours an explicit label override', () => {
    render(<ConnectionStatusBanner state="waiting" label="Waiting on Bot 2" />);

    expect(screen.getByRole('status')).toHaveTextContent('Waiting on Bot 2');
  });
});

describe('ChatEmotesDrawer', () => {
  it('shows the ornamented empty state when there are no messages', () => {
    render(<ChatEmotesDrawer isOpen onClose={() => {}} />);

    expect(screen.getByTestId('chat-empty')).toBeInTheDocument();
    expect(screen.getByText(TRANSLATIONS.en.noMessages)).toBeInTheDocument();
    expect(screen.getByTestId('ornament-emblem')).toBeInTheDocument();
  });

  it('renders messages when present', () => {
    render(
      <ChatEmotesDrawer
        isOpen
        onClose={() => {}}
        messages={[{ id: '1', author: 'Nino', text: 'Good luck!' }]}
      />,
    );

    expect(screen.queryByTestId('chat-empty')).not.toBeInTheDocument();
    expect(screen.getByText('Good luck!')).toBeInTheDocument();
    expect(screen.getByText('Nino')).toBeInTheDocument();
  });

  it('submits trimmed messages and clears the input', () => {
    const onSendMessage = vi.fn();
    render(<ChatEmotesDrawer isOpen onClose={() => {}} onSendMessage={onSendMessage} />);

    const input = screen.getByPlaceholderText(TRANSLATIONS.en.typeMessage);
    fireEvent.change(input, { target: { value: '  Bura!  ' } });
    fireEvent.submit(input.closest('form'));

    expect(onSendMessage).toHaveBeenCalledWith('Bura!');
    expect(input).toHaveValue('');
  });

  it('ignores blank submissions', () => {
    const onSendMessage = vi.fn();
    render(<ChatEmotesDrawer isOpen onClose={() => {}} onSendMessage={onSendMessage} />);

    const input = screen.getByPlaceholderText(TRANSLATIONS.en.typeMessage);
    fireEvent.change(input, { target: { value: '   ' } });
    fireEvent.submit(input.closest('form'));

    expect(onSendMessage).not.toHaveBeenCalled();
  });

  it('sends emotes from the quick bar', () => {
    const onSendEmote = vi.fn();
    render(<ChatEmotesDrawer isOpen onClose={() => {}} onSendEmote={onSendEmote} />);

    fireEvent.click(screen.getByRole('button', { name: /👏/ }));

    expect(onSendEmote).toHaveBeenCalledWith(QUICK_EMOTES[0]);
  });

  it('closes on Escape', () => {
    const onClose = vi.fn();
    render(<ChatEmotesDrawer isOpen onClose={onClose} />);

    fireEvent.keyDown(document, { key: 'Escape' });

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('closes on backdrop click and renders nothing while closed', async () => {
    const onClose = vi.fn();
    const { rerender } = render(<ChatEmotesDrawer isOpen onClose={onClose} />);

    fireEvent.click(screen.getByTestId('chat-drawer-backdrop'));
    expect(onClose).toHaveBeenCalledTimes(1);

    rerender(<ChatEmotesDrawer isOpen={false} onClose={onClose} />);

    await waitFor(() => expect(screen.queryByTestId('chat-drawer')).not.toBeInTheDocument());
  });
});

describe('JokerCardFace', () => {
  it('renders Red and Black variants with distinct accessible labels', () => {
    render(
      <div>
        <JokerCardFace color="Red" />
        <JokerCardFace color="Black" />
      </div>,
    );

    expect(screen.getByLabelText('Red Joker')).toBeInTheDocument();
    expect(screen.getByLabelText('Black Joker')).toBeInTheDocument();
    expect(screen.getByTestId('joker-card-red')).toHaveClass('pc-joker', 'is-red');
    expect(screen.getByTestId('joker-card-black')).toHaveClass('pc-joker', 'is-black');
  });

  it('renders a button with aria-pressed when clickable', () => {
    const onClick = vi.fn();
    render(<JokerCardFace color="Red" onClick={onClick} selected />);

    const button = screen.getByRole('button', { name: 'Red Joker' });
    expect(button).toHaveAttribute('aria-pressed', 'true');
    expect(button).toHaveClass('is-selected');

    fireEvent.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('respects the disabled state', () => {
    const onClick = vi.fn();
    render(<JokerCardFace color="Black" onClick={onClick} disabled />);

    const button = screen.getByRole('button', { name: 'Black Joker' });
    expect(button).toBeDisabled();
    expect(button).toHaveClass('is-disabled');

    fireEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });

  it('keeps the shared card frame and size presets', () => {
    render(<JokerCardFace color="Red" size="sm" />);

    expect(screen.getByTestId('joker-card-red')).toHaveClass('pc', 'pc-sm');
  });
});
