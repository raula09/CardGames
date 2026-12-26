import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';

import PokerTable from './PokerTable.jsx';
import { evaluateBestHand, getCardKey } from './pokerPreviewState.js';

/**
 * Renders the Poker preview table with a no-op leave handler.
 *
 * @returns {ReturnType<typeof render>} Render result.
 */
function renderPokerTable() {
  return render(<PokerTable onLeave={() => {}} />);
}

describe('PokerTable', () => {
  it('renders pots, community cards, dealer/blind badges, chip stacks and viewer hole cards', () => {
    renderPokerTable();

    const potStrip = screen.getByTestId('poker-pot');
    expect(potStrip).toHaveTextContent('Main Pot');
    expect(potStrip).toHaveTextContent('360');
    expect(potStrip).toHaveTextContent('Side Pot 1');
    expect(potStrip).toHaveTextContent('120');

    const board = screen.getByTestId('poker-board');
    expect(board.querySelectorAll('.pc')).toHaveLength(4);
    expect(board.querySelectorAll('.poker-card-placeholder')).toHaveLength(1);
    expect(within(board).getByLabelText('Queen of Spades')).toBeInTheDocument();
    expect(within(board).getByLabelText('Ten of Spades')).toBeInTheDocument();
    expect(within(board).getByLabelText('Seven of Hearts')).toBeInTheDocument();
    expect(within(board).getByLabelText('Two of Spades')).toBeInTheDocument();

    // Dealer button on Nino (left), Small Blind on Giorgi (top), Big Blind on Levan (right).
    expect(screen.getAllByLabelText('Dealer')).toHaveLength(1);
    expect(screen.getByTestId('table-seat-left')).toHaveTextContent('D');
    expect(screen.getByTestId('table-seat-top')).toHaveTextContent('SB');
    expect(screen.getByTestId('table-seat-right')).toHaveTextContent('BB');

    // All four seats render with chip stacks and names.
    for (const name of ['You', 'Nino', 'Giorgi', 'Levan']) {
      expect(screen.getByText(name)).toBeInTheDocument();
    }
    expect(screen.getByTestId('table-seat-bottom')).toHaveTextContent('540');
    expect(screen.getByTestId('table-seat-left')).toHaveTextContent('420');
    expect(screen.getByTestId('table-seat-top')).toHaveTextContent('All-In');
    expect(screen.getByTestId('table-seat-right')).toHaveTextContent('380');

    // Viewer hole cards are face up.
    const viewerHand = screen.getByTestId('poker-viewer-hand');
    expect(within(viewerHand).getByLabelText('Ace of Spades')).toBeInTheDocument();
    expect(within(viewerHand).getByLabelText('King of Spades')).toBeInTheDocument();

    expect(screen.getByTestId('table-round-label')).toHaveTextContent('Hand #1 · Turn');
    expect(screen.getByTestId('poker-total-pot')).toHaveTextContent('480');
  });

  it('updates the Raise to button with presets and the range slider', () => {
    renderPokerTable();

    const raiseButton = () =>
      screen.getByRole('button', { name: /^Raise to \d+$/ });

    expect(raiseButton()).toHaveTextContent('Raise to 120');

    fireEvent.click(screen.getByRole('button', { name: '1/2 Pot' }));
    expect(raiseButton()).toHaveTextContent('Raise to 320');

    fireEvent.click(screen.getByRole('button', { name: 'Pot' }));
    expect(raiseButton()).toHaveTextContent('Raise to 560');

    fireEvent.click(screen.getByRole('button', { name: 'All-In' }));
    expect(raiseButton()).toHaveTextContent('Raise to 580');

    fireEvent.click(screen.getByRole('button', { name: 'Min' }));
    expect(raiseButton()).toHaveTextContent('Raise to 120');

    const slider = screen.getByLabelText('Raise amount');
    fireEvent.change(slider, { target: { value: '200' } });
    expect(raiseButton()).toHaveTextContent('Raise to 200');
  });

  it('calls on Turn to deal the River, then checks to Showdown with revealed cards and winning hand', () => {
    const { container } = renderPokerTable();

    fireEvent.click(screen.getByRole('button', { name: 'Call 40' }));

    expect(screen.getByTestId('table-round-label')).toHaveTextContent('Hand #1 · River');
    const board = screen.getByTestId('poker-board');
    expect(board.querySelectorAll('.pc')).toHaveLength(5);
    expect(within(board).getByLabelText('Four of Spades')).toBeInTheDocument();
    expect(board.querySelectorAll('.poker-card-placeholder')).toHaveLength(0);

    fireEvent.click(screen.getByRole('button', { name: 'Check' }));

    expect(screen.getByTestId('table-round-label')).toHaveTextContent('Hand #1 · Showdown');

    const banner = screen.getByTestId('poker-winning-hand');
    expect(banner).toHaveTextContent('Flush, Ace High');
    expect(banner).toHaveTextContent('You');
    expect(banner).toHaveTextContent('520');

    // Active opponents' hole cards are revealed at showdown.
    expect(within(screen.getByTestId('poker-revealed-1')).getByLabelText('Ace of Hearts')).toBeInTheDocument();
    expect(within(screen.getByTestId('poker-revealed-2')).getByLabelText('Jack of Clubs')).toBeInTheDocument();
    expect(within(screen.getByTestId('poker-revealed-3')).getByLabelText('Nine of Clubs')).toBeInTheDocument();

    // All five winning spades are highlighted.
    const winningCards = container.querySelectorAll('.pc.is-winning');
    expect(winningCards).toHaveLength(5);
    const winningLabels = Array.from(winningCards).map((el) => el.getAttribute('aria-label'));
    expect(winningLabels).toEqual(
      expect.arrayContaining([
        'Ace of Spades',
        'King of Spades',
        'Queen of Spades',
        'Ten of Spades',
        'Four of Spades',
      ]),
    );
  });

  it('folds cleanly and advances to Hand #2 via Next Hand', () => {
    renderPokerTable();

    fireEvent.click(screen.getByRole('button', { name: 'Fold' }));

    expect(screen.getByTestId('poker-winning-hand')).toBeInTheDocument();
    const nextHandButton = screen.getByRole('button', { name: 'Next Hand' });
    expect(nextHandButton).toBeInTheDocument();

    fireEvent.click(nextHandButton);

    expect(screen.getByTestId('table-round-label')).toHaveTextContent('Hand #2 · Turn');
    expect(screen.queryByTestId('poker-winning-hand')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Fold' })).toBeInTheDocument();
  });

  it('returns to the lobby via Back to Lobby', () => {
    const onLeave = vi.fn();
    render(<PokerTable onLeave={onLeave} />);

    fireEvent.click(screen.getByRole('button', { name: /Back to Lobby/ }));
    expect(onLeave).toHaveBeenCalledTimes(1);
  });
});

describe('evaluateBestHand', () => {
  it('evaluates a flush and other standard categories correctly', () => {
    const flush = evaluateBestHand(
      [
        { suit: 'Spades', rank: 'Ace' },
        { suit: 'Spades', rank: 'King' },
      ],
      [
        { suit: 'Spades', rank: 'Queen' },
        { suit: 'Spades', rank: 'Ten' },
        { suit: 'Hearts', rank: 'Seven' },
        { suit: 'Spades', rank: 'Two' },
        { suit: 'Spades', rank: 'Four' },
      ],
    );
    expect(flush.name).toBe('Flush, Ace High');
    expect(flush.winningCards.map(getCardKey)).toEqual([
      'Spades:Ace',
      'Spades:King',
      'Spades:Queen',
      'Spades:Ten',
      'Spades:Four',
    ]);

    const fullHouse = evaluateBestHand(
      [
        { suit: 'Hearts', rank: 'King' },
        { suit: 'Clubs', rank: 'King' },
      ],
      [
        { suit: 'Spades', rank: 'King' },
        { suit: 'Diamonds', rank: 'Seven' },
        { suit: 'Hearts', rank: 'Seven' },
      ],
    );
    expect(fullHouse.name).toBe('Full House, Kings full of Sevens');

    const straightFlush = evaluateBestHand(
      [
        { suit: 'Hearts', rank: 'Nine' },
        { suit: 'Hearts', rank: 'Eight' },
      ],
      [
        { suit: 'Hearts', rank: 'Seven' },
        { suit: 'Hearts', rank: 'Six' },
        { suit: 'Hearts', rank: 'Five' },
      ],
    );
    expect(straightFlush.name).toBe('Straight Flush, Nine High');
  });
});
