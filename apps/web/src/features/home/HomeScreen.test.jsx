import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import HomeScreen from './HomeScreen.jsx';
import { useBuraTableStore } from '../table/store/useBuraTableStore.js';
import { useNavigationStore } from '../navigation/useNavigationStore.js';
import { usePreferencesStore } from '../preferences/usePreferencesStore.js';
import { TRANSLATIONS } from '../i18n/translations.js';

const DEFAULT_NAVIGATION = {
  activePreviewGame: null,
  activeScreen: 'home',
  joinedRoomCode: null,
  shouldFocusCreateRoom: false,
};

const DEFAULT_PREFERENCES = {
  language: 'en',
  tableSkin: 'tbilisi',
  cardBack: 'classic',
  soundEnabled: true,
  animationSpeed: 'normal',
  playerName: 'You',
};

describe('HomeScreen', () => {
  beforeEach(() => {
    useNavigationStore.setState(DEFAULT_NAVIGATION);
    usePreferencesStore.setState(DEFAULT_PREFERENCES);
    useBuraTableStore.setState({
      tableId: null,
      seatIndex: null,
      view: null,
      selectedCards: [],
      isCreating: false,
      isSubmitting: false,
      error: null,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    useNavigationStore.setState(DEFAULT_NAVIGATION);
    usePreferencesStore.setState(DEFAULT_PREFERENCES);
  });

  it('renders the hero and one card per game', () => {
    render(<HomeScreen />);

    expect(screen.getByRole('heading', { name: TRANSLATIONS.en.appTitle })).toBeInTheDocument();
    expect(screen.getByText(TRANSLATIONS.en.appSubtitle)).toBeInTheDocument();
    expect(screen.getByTestId('ornament-divider')).toBeInTheDocument();

    expect(screen.getByRole('heading', { name: TRANSLATIONS.en.joker })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: TRANSLATIONS.en.bura })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: TRANSLATIONS.en.poker })).toBeInTheDocument();

    // Bura is the only live game, so it carries the live badge.
    expect(screen.getByText(TRANSLATIONS.en.liveLabel)).toBeInTheDocument();
  });

  it('launches a live Bura table from Quick Play', () => {
    const createTable = vi.fn(() => Promise.resolve());
    useBuraTableStore.setState({ createTable });
    usePreferencesStore.setState({ playerName: 'Nino' });

    render(<HomeScreen />);

    fireEvent.click(screen.getByRole('button', { name: TRANSLATIONS.en.quickPlay }));

    expect(createTable).toHaveBeenCalledWith({ playerName: 'Nino' });
  });

  it('creates a Bura table with the selected mode and difficulty', () => {
    const createTable = vi.fn(() => Promise.resolve());
    useBuraTableStore.setState({ createTable });

    render(<HomeScreen />);

    fireEvent.change(screen.getByLabelText('Bura mode'), { target: { value: '2v2' } });
    fireEvent.change(screen.getByLabelText('Bura bot difficulty'), { target: { value: 'Hard' } });
    fireEvent.click(screen.getByRole('button', { name: TRANSLATIONS.en.playNow }));

    expect(createTable).toHaveBeenCalledWith({
      mode: '2v2',
      handSize: 3,
      botDifficulty: 'Hard',
      playerName: 'You',
    });
  });

  it('creates a 5-card Bura table when 5 Cards is selected', () => {
    const createTable = vi.fn(() => Promise.resolve());
    useBuraTableStore.setState({ createTable });

    render(<HomeScreen />);

    fireEvent.change(screen.getByLabelText('Bura hand size'), { target: { value: '5' } });
    fireEvent.click(screen.getByRole('button', { name: TRANSLATIONS.en.playNow }));

    expect(createTable).toHaveBeenCalledWith({
      mode: '1v1',
      handSize: 5,
      botDifficulty: 'Medium',
      playerName: 'You',
    });
  });

  it('rejects an empty room code with an inline error', () => {
    render(<HomeScreen />);

    fireEvent.click(screen.getByRole('button', { name: TRANSLATIONS.en.join }));

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent(TRANSLATIONS.en.invalidRoomCode);
    expect(useNavigationStore.getState().activeScreen).toBe('home');
    expect(useNavigationStore.getState().joinedRoomCode).toBeNull();
  });

  it('joins a room by code and navigates to the lobby', async () => {
    render(<HomeScreen />);

    fireEvent.change(screen.getByLabelText('Room code'), { target: { value: '  tbl-777 ' } });
    fireEvent.click(screen.getByRole('button', { name: TRANSLATIONS.en.join }));

    await waitFor(() => expect(useNavigationStore.getState().activeScreen).toBe('lobby'));
    expect(useNavigationStore.getState().joinedRoomCode).toBe('TBL-777');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('hands off Create Room to the lobby', () => {
    render(<HomeScreen />);

    fireEvent.click(screen.getByRole('button', { name: TRANSLATIONS.en.createRoom }));

    expect(useNavigationStore.getState().shouldFocusCreateRoom).toBe(true);
    expect(useNavigationStore.getState().activeScreen).toBe('lobby');
  });

  it('opens the preview tables and the profile screen', () => {
    render(<HomeScreen />);

    fireEvent.click(screen.getAllByRole('button', { name: TRANSLATIONS.en.openPreview })[0]);
    expect(useNavigationStore.getState().activePreviewGame).toBe('joker');

    useNavigationStore.setState({ activePreviewGame: null });

    fireEvent.click(screen.getAllByRole('button', { name: TRANSLATIONS.en.openPreview })[1]);
    expect(useNavigationStore.getState().activePreviewGame).toBe('poker');

    useNavigationStore.setState({ activePreviewGame: null });

    fireEvent.click(screen.getByRole('button', { name: TRANSLATIONS.en.profileTitle }));
    expect(useNavigationStore.getState().activeScreen).toBe('profile');
  });
});
