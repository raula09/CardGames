import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';

import BuraTable from './BuraTable.jsx';
import { useBuraTableStore } from '../../table/store/useBuraTableStore.js';

/**
 * Builds a minimal projected Bura player view for UI tests.
 *
 * @param {object} [overrides] View overrides.
 * @returns {object} Mock PlayerGameView payload.
 */
function buildMockView(overrides = {}) {
  const base = {
    tableId: 'table-1',
    gameType: 'Bura',
    viewerSeatIndex: 0,
    version: 1,
    hand: [
      { suit: 'Spades', rank: 'Ace' },
      { suit: 'Hearts', rank: 'Ten' },
      { suit: 'Clubs', rank: 'Six' },
    ],
    legalActions: [
      { kind: 'PlayCards', card1: { suit: 'Spades', rank: 'Ace' } },
      { kind: 'PlayCards', card1: { suit: 'Hearts', rank: 'Ten' } },
      { kind: 'PlayCards', card1: { suit: 'Clubs', rank: 'Six' } },
      { kind: 'OfferDouble' },
    ],
    publicView: {
      tableId: 'table-1',
      gameType: 'Bura',
      activeSeatIndex: 0,
      phase: 'Lead',
      isTeamMode: false,
      seats: {
        seats: [
          { seatIndex: 0, displayName: 'You', isBot: false, team: null },
          { seatIndex: 1, displayName: 'Bot 1', isBot: true, team: null },
        ],
      },
      trumpSuit: 'Spades',
      visibleTrumpCard: { suit: 'Spades', rank: 'King' },
      deckRemainingCount: 30,
      handCountsBySeat: { 0: 3, 1: 3 },
      currentTrick: [],
      requiredCardCount: null,
      handPointsBySeat: { 0: 12, 1: 4 },
      handPointsByTeam: null,
      baseStake: 10,
      stakeMultiplier: 1,
      currentStake: 10,
      pendingDoubleMultiplier: null,
      handNumber: 1,
      targetMatchScore: 11,
      matchScoresBySeat: { 0: 0, 1: 0 },
      matchScoresByTeam: null,
      lastHandEndReason: null,
      lastHandAwardedRounds: 0,
      winningSeatIndex: null,
      winningTeam: null,
      isDraw: false,
    },
  };

  return {
    ...base,
    ...overrides,
    publicView: {
      ...base.publicView,
      ...(overrides.publicView ?? {}),
    },
  };
}

describe('BuraTable', () => {
  beforeEach(() => {
    useBuraTableStore.setState({
      tableId: 'table-1',
      seatIndex: 0,
      view: buildMockView(),
      selectedCards: [],
      isCreating: false,
      isSubmitting: false,
      error: null,
    });
  });

  it('renders trump, deck count, points, opponent card backs, and viewer hand', () => {
    render(<BuraTable />);

    expect(screen.getByTestId('bura-trump')).toHaveTextContent('♠ Spades');
    expect(screen.getByTestId('bura-deck-count')).toHaveTextContent('30');
    expect(screen.getByTestId('bura-stake')).toHaveTextContent('10 (1x)');
    expect(screen.getByTestId('bura-viewer-points')).toHaveTextContent('12');
    expect(screen.getByLabelText('Ace of Spades (trump)')).toBeInTheDocument();
    expect(screen.getByLabelText('Ten of Hearts')).toBeInTheDocument();
    expect(screen.getAllByLabelText('Face-down card')).toHaveLength(3);

    const aceImg = screen.getByLabelText('Ace of Spades (trump)').querySelector('img');
    expect(aceImg).toHaveAttribute('src', '/cards/spades-ace.webp');

    const backImg = screen.getAllByLabelText('Face-down card')[0].querySelector('img');
    expect(backImg).toHaveAttribute('src', '/cards/back.webp');
  });

  it('enables Play Selected strictly when selection matches legalActions and submits play', () => {
    const submitSpy = vi.fn(() => Promise.resolve());
    useBuraTableStore.setState({ submitPlaySelected: submitSpy });

    render(<BuraTable />);

    const playButton = screen.getByRole('button', { name: 'Play Selected' });
    expect(playButton).toBeDisabled();

    // Selecting a single legal card enables Play Selected.
    fireEvent.click(screen.getByLabelText('Ace of Spades (trump)'));
    expect(playButton).toBeEnabled();

    // Adding an unmatched second card disables Play Selected (not in legalActions).
    fireEvent.click(screen.getByLabelText('Ten of Hearts'));
    expect(playButton).toBeDisabled();

    // Deselecting returns to the single legal play.
    fireEvent.click(screen.getByLabelText('Ten of Hearts'));
    expect(playButton).toBeEnabled();

    fireEvent.click(playButton);
    expect(submitSpy).toHaveBeenCalledTimes(1);
  });

  it('enables Bura, Stop, Offer Double, and Double response strictly from legalActions', () => {
    const specialSpy = vi.fn(() => Promise.resolve());
    useBuraTableStore.setState({
      submitSpecialAction: specialSpy,
      view: buildMockView({
        legalActions: [
          { kind: 'DeclareBura' },
          { kind: 'DeclareStop' },
          { kind: 'OfferDouble' },
        ],
      }),
    });

    const { rerender } = render(<BuraTable />);

    const buraBtn = screen.getByRole('button', { name: 'Declare Bura' });
    const stopBtn = screen.getByRole('button', { name: 'Stop (31+)' });
    const doubleBtn = screen.getByRole('button', { name: 'Offer Davi (2x)' });

    expect(buraBtn).toBeEnabled();
    expect(stopBtn).toBeEnabled();
    expect(doubleBtn).toBeEnabled();

    fireEvent.click(buraBtn);
    expect(specialSpy).toHaveBeenCalledWith('DeclareBura');

    // Switch to DoubleResponse phase.
    act(() => {
      useBuraTableStore.setState({
        view: buildMockView({
          legalActions: [{ kind: 'AcceptDouble' }, { kind: 'DeclineDouble' }],
          publicView: { phase: 'DoubleResponse', pendingDoubleMultiplier: 2 },
        }),
      });
    });
    rerender(<BuraTable />);

    expect(screen.getByText(/Davi offered — worth 2 rounds!/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Accept Double' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Decline Double' })).toBeEnabled();

    fireEvent.click(screen.getByRole('button', { name: 'Accept Double' }));
    expect(specialSpy).toHaveBeenCalledWith('AcceptDouble');
  });

  it('displays 11-round match scoreboard and Se raise label after Davi', () => {
    useBuraTableStore.setState({
      view: buildMockView({
        legalActions: [{ kind: 'OfferDouble' }],
        publicView: {
          handNumber: 3,
          targetMatchScore: 11,
          stakeMultiplier: 2,
          currentStake: 20,
          matchScoresBySeat: { 0: 4, 1: 2 },
          lastHandEndReason: 'DeclaredStopSuccess',
          lastHandAwardedRounds: 2,
          winningSeatIndex: 0,
        },
      }),
    });

    render(<BuraTable />);

    expect(screen.getByTestId('bura-match-score')).toHaveTextContent('Match (to 11):');
    expect(screen.getByTestId('bura-match-score')).toHaveTextContent('You 4 · Bot 1 2');
    expect(screen.getByTestId('bura-stake')).toHaveTextContent('20 (Davi · 2x)');
    expect(screen.getByRole('button', { name: 'Offer Se (3x)' })).toBeEnabled();
    expect(screen.getByTestId('bura-round-summary')).toHaveTextContent(
      'Round #2: You won +2 rounds',
    );
  });

  it('renders last completed trick when currentTrick is empty', () => {
    useBuraTableStore.setState({
      view: buildMockView({
        publicView: {
          currentTrick: [],
          completedTricks: [
            {
              trickNumber: 1,
              winnerSeatIndex: 1,
              winnerTeam: null,
              points: 11,
              cards: [
                { suit: 'Hearts', rank: 'Ace' },
                { suit: 'Spades', rank: 'Six' },
              ],
              plays: [
                {
                  seatIndex: 0,
                  cards: [{ suit: 'Hearts', rank: 'Ace' }],
                  isCurrentlyWinning: false,
                },
                {
                  seatIndex: 1,
                  cards: [{ suit: 'Spades', rank: 'Six' }],
                  isCurrentlyWinning: true,
                },
              ],
            },
          ],
        },
      }),
    });

    render(<BuraTable />);

    const lastTrick = screen.getByTestId('bura-last-trick');
    expect(lastTrick).toHaveTextContent('Last trick #1');
    expect(lastTrick).toHaveTextContent('Bot 1');
    expect(lastTrick).toHaveTextContent('+11 pts');
    expect(screen.getByLabelText('Ace of Hearts')).toBeInTheDocument();
    expect(screen.getByLabelText('Six of Spades (trump)')).toBeInTheDocument();
  });

  it('holds a just-completed trick on the felt with the winner, then clears it', async () => {
    vi.useFakeTimers();
    try {
      render(<BuraTable />);

      act(() => {
        useBuraTableStore.setState({
          view: buildMockView({
            version: 2,
            hand: [
              { suit: 'Hearts', rank: 'Ten' },
              { suit: 'Clubs', rank: 'Six' },
              { suit: 'Diamonds', rank: 'Nine' },
            ],
            publicView: {
              currentTrick: [],
              completedTricks: [
                {
                  trickNumber: 1,
                  winnerSeatIndex: 0,
                  winnerTeam: null,
                  points: 15,
                  cards: [
                    { suit: 'Spades', rank: 'Ace' },
                    { suit: 'Hearts', rank: 'Seven' },
                  ],
                  plays: [
                    { seatIndex: 0, cards: [{ suit: 'Spades', rank: 'Ace' }], isCurrentlyWinning: true },
                    { seatIndex: 1, cards: [{ suit: 'Hearts', rank: 'Seven' }], isCurrentlyWinning: false },
                  ],
                },
              ],
            },
          }),
        });
      });

      // While resolving, the trick stays on the felt and the history panel is hidden.
      expect(screen.getByText(/takes/)).toHaveTextContent('You takes +15');
      expect(screen.getByLabelText('Seven of Hearts')).toBeInTheDocument();
      expect(screen.queryByTestId('bura-last-trick')).not.toBeInTheDocument();

      await act(async () => {
        await vi.advanceTimersByTimeAsync(1500);
        await vi.runOnlyPendingTimersAsync();
      });

      expect(screen.queryByText(/takes/)).not.toBeInTheDocument();
      expect(screen.getByTestId('bura-last-trick')).toHaveTextContent('Last trick #1');
    } finally {
      vi.useRealTimers();
    }
  });

  it('dims cards that are not part of any legal play and quick-plays on double-click', () => {
    const submitSpy = vi.fn(() => Promise.resolve());
    useBuraTableStore.setState({
      submitPlaySelected: submitSpy,
      view: buildMockView({
        publicView: { phase: 'Follow', requiredCardCount: 1 },
        legalActions: [{ kind: 'PlayCards', card1: { suit: 'Spades', rank: 'Ace' } }],
      }),
    });

    render(<BuraTable />);

    expect(screen.getByLabelText('Ten of Hearts')).toHaveClass('is-dimmed');
    expect(screen.getByLabelText('Ace of Spades (trump)')).not.toHaveClass('is-dimmed');

    fireEvent.doubleClick(screen.getByLabelText('Ten of Hearts'));
    expect(submitSpy).not.toHaveBeenCalled();

    fireEvent.doubleClick(screen.getByLabelText('Ace of Spades (trump)'));
    expect(submitSpy).toHaveBeenCalledWith([{ suit: 'Spades', rank: 'Ace' }]);
  });

  it('renders game over summary with Play Again and Back to Lobby buttons', () => {
    const playAgainSpy = vi.fn(() => Promise.resolve());
    const leaveSpy = vi.fn(() => Promise.resolve());

    useBuraTableStore.setState({
      playAgain: playAgainSpy,
      leaveTable: leaveSpy,
      view: buildMockView({
        legalActions: [],
        publicView: {
          phase: 'GameOver',
          activeSeatIndex: null,
          lastHandEndReason: 'DeclaredStopSuccess',
          winningSeatIndex: 0,
        },
      }),
    });

    render(<BuraTable />);

    expect(screen.getByTestId('bura-game-over')).toHaveTextContent('You win the match!');
    expect(screen.getByText('Stop declared (31+ points)')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Play Again' }));
    expect(playAgainSpy).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getAllByRole('button', { name: 'Back to Lobby' })[1]);
    expect(leaveSpy).toHaveBeenCalledTimes(1);
  });

  it('requires selecting every card in a multi-card follow and never quick-plays one card', () => {
    const submitSpy = vi.fn(() => Promise.resolve());
    const ace = { suit: 'Spades', rank: 'Ace' };
    const ten = { suit: 'Hearts', rank: 'Ten' };

    useBuraTableStore.setState({
      submitPlaySelected: submitSpy,
      view: buildMockView({
        hand: [ace, ten, { suit: 'Clubs', rank: 'Six' }],
        publicView: { phase: 'Follow', requiredCardCount: 2 },
        legalActions: [{ kind: 'PlayCards', card1: ace, card2: ten }],
      }),
    });

    render(<BuraTable />);

    const playButton = screen.getByRole('button', { name: 'Play Selected' });
    expect(playButton).toBeDisabled();

    // Double-clicking a single card must not submit a partial (illegal) follow.
    fireEvent.doubleClick(screen.getByLabelText('Ace of Spades (trump)'));
    expect(submitSpy).not.toHaveBeenCalled();

    fireEvent.click(screen.getByLabelText('Ace of Spades (trump)'));
    expect(playButton).toBeDisabled();

    fireEvent.click(screen.getByLabelText('Ten of Hearts'));
    expect(playButton).toBeEnabled();

    fireEvent.click(playButton);
    expect(submitSpy).toHaveBeenCalledTimes(1);
  });

  it('marks team-mates as allies and opponents as opponents in 2v2', () => {
    useBuraTableStore.setState({
      view: buildMockView({
        legalActions: [],
        publicView: {
          isTeamMode: true,
          handPointsByTeam: { TeamA: 14, TeamB: 9 },
          matchScoresByTeam: { TeamA: 2, TeamB: 1 },
          seats: {
            seats: [
              { seatIndex: 0, displayName: 'You', isBot: false, team: 'TeamA' },
              { seatIndex: 1, displayName: 'Opponent Bot', isBot: true, team: 'TeamB' },
              { seatIndex: 2, displayName: 'Partner Bot', isBot: true, team: 'TeamA' },
              { seatIndex: 3, displayName: 'Opponent Two', isBot: true, team: 'TeamB' },
            ],
          },
          handCountsBySeat: { 0: 3, 1: 3, 2: 3, 3: 3 },
          handPointsBySeat: { 0: 14, 1: 9, 2: 14, 3: 9 },
        },
      }),
    });

    const { container } = render(<BuraTable />);

    const plateFor = (name) => screen.getByText(name).closest('.seat-plate');

    expect(plateFor('You')).toHaveClass('is-ally');
    expect(plateFor('Partner Bot')).toHaveClass('is-ally');
    expect(plateFor('Opponent Bot')).toHaveClass('is-opponent');
    expect(plateFor('Opponent Two')).toHaveClass('is-opponent');

    const teamScores = screen.getByTestId('bura-team-scores');
    const [teamA, teamB] = teamScores.querySelectorAll('span.font-semibold');

    expect(teamA).toHaveTextContent('TeamA 14');
    expect(teamA).toHaveClass('text-emerald-300');
    expect(teamB).toHaveTextContent('TeamB 9');
    expect(teamB).toHaveClass('text-amber-200/85');

    // Sanity: the viewer's own plate is inside the dock, not the felt.
    expect(container.querySelectorAll('.seat-plate.is-ally')).toHaveLength(2);
  });

  it('supports selecting and submitting a 5-card play in 5-card Bura', () => {
    const submitSpy = vi.fn(() => Promise.resolve());
    const fiveCards = [
      { suit: 'Spades', rank: 'Six' },
      { suit: 'Spades', rank: 'Seven' },
      { suit: 'Spades', rank: 'Eight' },
      { suit: 'Spades', rank: 'Nine' },
      { suit: 'Spades', rank: 'Jack' },
    ];

    useBuraTableStore.setState({
      submitPlaySelected: submitSpy,
      view: buildMockView({
        hand: fiveCards,
        legalActions: [
          {
            kind: 'PlayCards',
            card1: fiveCards[0],
            card2: fiveCards[1],
            card3: fiveCards[2],
            card4: fiveCards[3],
            card5: fiveCards[4],
          },
          { kind: 'DeclareBura' },
        ],
        publicView: {
          handSize: 5,
          deckRemainingCount: 26,
          handCountsBySeat: { 0: 5, 1: 5 },
        },
      }),
    });

    render(<BuraTable />);

    expect(screen.getByText('1v1 · 5-Card')).toBeInTheDocument();
    expect(screen.getByLabelText('Your hand')).toHaveAttribute('data-count', '5');
    expect(screen.getAllByLabelText('Face-down card')).toHaveLength(5);

    const playButton = screen.getByRole('button', { name: 'Play Selected' });
    expect(playButton).toBeDisabled();

    fireEvent.click(screen.getByLabelText('Six of Spades (trump)'));
    fireEvent.click(screen.getByLabelText('Seven of Spades (trump)'));
    fireEvent.click(screen.getByLabelText('Eight of Spades (trump)'));
    fireEvent.click(screen.getByLabelText('Nine of Spades (trump)'));
    expect(playButton).toBeDisabled();

    fireEvent.click(screen.getByLabelText('Jack of Spades (trump)'));
    expect(playButton).toBeEnabled();

    fireEvent.click(playButton);
    expect(submitSpy).toHaveBeenCalledTimes(1);
  });
});
