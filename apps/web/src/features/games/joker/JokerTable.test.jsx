import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';

import JokerTable from './JokerTable.jsx';
import { projectMomentum } from '../../table/components/PlayerHandFan.jsx';
import { TRANSLATIONS } from '../../i18n/translations.js';

/**
 * Renders the Joker preview table with a no-op leave handler.
 *
 * @returns {ReturnType<typeof render>} Render result.
 */
function renderJokerTable() {
  return render(<JokerTable onLeave={() => {}} />);
}

/**
 * Bids one trick as the viewer so the table enters the `Playing` phase with the viewer leading.
 *
 * @returns {void}
 */
function bidOne() {
  fireEvent.click(screen.getByTestId('joker-bid-1'));
}

describe('JokerTable', () => {
  it('renders the trump badge, round indicator, four seats with bid/taken badges and the Joker', () => {
    renderJokerTable();

    const trump = screen.getByTestId('table-trump');
    expect(trump).toHaveTextContent(TRANSLATIONS.en.trump);
    expect(within(trump).getByTestId('suit-badge-suitHearts')).toBeInTheDocument();

    expect(screen.getByTestId('table-round-label')).toHaveTextContent('Round 5 / 24');

    // All four players are seated, each with a Bid / Taken badge.
    for (const name of ['You', 'Nino', 'Giorgi', 'Levan']) {
      expect(screen.getByText(name)).toBeInTheDocument();
    }

    const badges = ['top', 'left', 'right'].map((position) =>
      screen.getByTestId(`table-seat-badge-${position}`),
    );

    for (const badge of badges) {
      expect(badge).toHaveTextContent(/Bid 1/);
      expect(badge).toHaveTextContent(/Taken 0/);
    }

    // The viewer has not bid yet, so their badge shows an em dash instead of a number.
    const viewerBadge = screen.getByTestId('table-seat-badge-bottom');
    expect(viewerBadge).toHaveTextContent('Bid —');

    // The fanned hand holds five cards including the Red Joker.
    const fan = screen.getByTestId('player-hand-fan');
    expect(fan.querySelectorAll('.pc').length).toBe(5);
    expect(screen.getAllByTestId('joker-card-red')).toHaveLength(1);
    expect(screen.getByLabelText('Ace of Hearts (trump)')).toBeInTheDocument();
  });

  it('blocks the dealer bid that would total the cards dealt and accepts a legal bid', () => {
    renderJokerTable();

    const panel = screen.getByTestId('joker-bidding-panel');
    expect(panel).toBeInTheDocument();

    // Nino + Giorgi + Levan bid 1 each, so a dealer bid of 2 is forbidden.
    expect(screen.getByTestId('joker-bid-2')).toBeDisabled();
    expect(screen.getByTestId('joker-dealer-restriction')).toHaveTextContent('2');

    expect(screen.getByTestId('joker-bid-1')).toBeEnabled();
    expect(screen.getByTestId('joker-bid-0')).toBeEnabled();

    bidOne();

    expect(screen.queryByTestId('joker-bidding-panel')).not.toBeInTheDocument();
    expect(screen.getByTestId('table-seat-badge-bottom')).toHaveTextContent('Bid 1');

    // The viewer leads trick 1, so their hand is immediately interactive.
    expect(screen.getByLabelText('Ace of Hearts (trump)')).toBeEnabled();
    expect(screen.getByRole('button', { name: TRANSLATIONS.en.playSelected })).toBeDisabled();
  });

  it('opens the Joker declaration popup and plays the Joker into the trick with its tag', async () => {
    renderJokerTable();
    bidOne();

    const joker = screen.getByRole('button', { name: 'Red Joker' });

    // First tap selects, second tap asks for the declaration.
    fireEvent.click(joker);
    expect(joker).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByTestId('joker-declare-dialog')).not.toBeInTheDocument();

    fireEvent.click(joker);

    const dialog = screen.getByRole('dialog', { name: TRANSLATIONS.en.jokerDeclareTitle });
    expect(dialog).toBeInTheDocument();
    expect(screen.getByRole('button', { name: TRANSLATIONS.en.jokerHigh })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: TRANSLATIONS.en.jokerLow })).toBeInTheDocument();

    // Leading the trick exposes the suit selector.
    expect(screen.getByTestId('joker-declare-suit-spades')).toBeInTheDocument();
    expect(screen.getByTestId('joker-declare-suit-clubs')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('joker-declare-suit-spades'));
    fireEvent.click(screen.getByTestId('joker-declare-confirm'));

    await waitFor(() =>
      expect(screen.queryByTestId('joker-declare-dialog')).not.toBeInTheDocument(),
    );

    const viewerPlay = screen.getByTestId('joker-trick-play-0');
    expect(viewerPlay).toHaveTextContent(TRANSLATIONS.en.jokerHigh);
    expect(within(viewerPlay).getByTestId('suit-badge-suitSpades')).toBeInTheDocument();

    // The bots answered deterministically, so the trick resolved and the next action is offered.
    expect(screen.getByTestId('joker-next-trick')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Red Joker' })).not.toBeInTheDocument();
  });

  it('shows past rounds, Khishti, Premia and totals in the score sheet and closes on Escape', async () => {
    renderJokerTable();

    expect(screen.queryByTestId('joker-scoresheet')).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId('joker-scoresheet-toggle'));

    const sheet = screen.getByRole('dialog', { name: TRANSLATIONS.en.scoreSheet });
    expect(sheet).toBeInTheDocument();

    // Rounds 1–4 are history, round 5 is the live row.
    for (const round of [1, 2, 3, 4, 5]) {
      expect(screen.getByTestId(`joker-score-row-${round}`)).toBeInTheDocument();
    }

    expect(screen.getByTestId('joker-score-row-5')).toHaveClass('is-active');

    // Giorgi's missed bid is a Khishti, Nino's all-tricks round is a Premia.
    expect(screen.getAllByText(TRANSLATIONS.en.khishti).length).toBeGreaterThan(0);
    expect(screen.getAllByText(TRANSLATIONS.en.premia).length).toBeGreaterThan(0);
    expect(screen.getByTestId('joker-score-row-2')).toHaveTextContent('-200');

    const totals = screen.getByTestId('joker-score-totals');
    expect(totals).toHaveTextContent(TRANSLATIONS.en.total);
    expect(totals).toHaveTextContent('110');

    fireEvent.keyDown(document, { key: 'Escape' });

    await waitFor(() =>
      expect(screen.queryByTestId('joker-scoresheet')).not.toBeInTheDocument(),
    );
  });

  it('returns to the lobby from the top bar and toggles sound from the dock', () => {
    const onLeave = vi.fn();
    render(<JokerTable onLeave={onLeave} />);

    fireEvent.click(screen.getByRole('button', { name: /Back to Lobby/ }));
    expect(onLeave).toHaveBeenCalledTimes(1);

    const soundToggle = screen.getByTestId('table-sound-toggle');
    const pressedBefore = soundToggle.getAttribute('aria-pressed');
    fireEvent.click(soundToggle);
    expect(soundToggle.getAttribute('aria-pressed')).not.toBe(pressedBefore);
    fireEvent.click(soundToggle);
    expect(soundToggle.getAttribute('aria-pressed')).toBe(pressedBefore);
  });

  it('projects flick momentum so a fast upward release plays the card', () => {
    // Apple's exponential-decay projection: displacement scales linearly with velocity.
    expect(projectMomentum(0)).toBe(0);

    // A downward flick projects negatively, an upward flick positively.
    expect(projectMomentum(-600)).toBeLessThan(0);
    expect(projectMomentum(600)).toBeGreaterThan(0);

    // Doubling the velocity doubles the projected distance.
    expect(projectMomentum(-1200)).toBeCloseTo(projectMomentum(-600) * 2, 10);

    // A 700 px/s upward flick alone clears the -75px play threshold.
    expect(projectMomentum(700)).toBeGreaterThan(75);
  });

  it('moves card focus with the arrow keys inside the hand fan', () => {
    renderJokerTable();
    bidOne();

    const ace = screen.getByLabelText('Ace of Hearts (trump)');
    const king = screen.getByLabelText('King of Hearts (trump)');

    ace.focus();
    expect(ace).toHaveFocus();

    fireEvent.keyDown(ace, { key: 'ArrowRight' });
    expect(king).toHaveFocus();

    fireEvent.keyDown(king, { key: 'ArrowLeft' });
    expect(ace).toHaveFocus();

    // Wrapping backwards from the first card lands on the last one (the Joker).
    fireEvent.keyDown(ace, { key: 'ArrowLeft' });
    expect(screen.getByRole('button', { name: 'Red Joker' })).toHaveFocus();
  });

  it('opens the chat drawer from the top bar, sends a message and closes cleanly', async () => {
    renderJokerTable();

    expect(screen.queryByTestId('chat-drawer')).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId('table-chat-toggle'));

    const drawer = screen.getByTestId('chat-drawer');
    expect(drawer).toBeInTheDocument();
    expect(screen.getByTestId('chat-empty')).toBeInTheDocument();

    const input = screen.getByPlaceholderText(TRANSLATIONS.en.typeMessage);
    fireEvent.change(input, { target: { value: 'Gamarjoba!' } });
    fireEvent.submit(input.closest('form'));

    expect(screen.getByText('Gamarjoba!')).toBeInTheDocument();
    expect(screen.queryByTestId('chat-empty')).not.toBeInTheDocument();

    fireEvent.keyDown(document, { key: 'Escape' });

    await waitFor(() => expect(screen.queryByTestId('chat-drawer')).not.toBeInTheDocument());
  });
  it('shows the round results panel once the round completes and offers a rematch', async () => {
    const onLeave = vi.fn();
    render(<JokerTable onLeave={onLeave} />);

    bidOne();

    // Play out the five-card round: answer each trick, declare the Joker when asked, and
    // play the only legal card in hand until the reducer reaches RoundComplete.
    for (let step = 0; step < 40; step += 1) {
      if (screen.queryByTestId('joker-round-results')) {
        break;
      }

      const nextTrick = screen.queryByTestId('joker-next-trick');
      if (nextTrick) {
        fireEvent.click(nextTrick);
        continue;
      }

      if (screen.queryByTestId('joker-declare-dialog')) {
        fireEvent.click(screen.getByTestId('joker-declare-confirm'));
        await waitFor(() =>
          expect(screen.queryByTestId('joker-declare-dialog')).not.toBeInTheDocument(),
        );
        continue;
      }

      const fan = screen.getByTestId('player-hand-fan');
      const target = within(fan)
        .getAllByRole('button')
        .find((button) => !button.className.includes('is-dimmed'));

      if (!target) {
        break;
      }

      fireEvent.click(target);
      fireEvent.click(target);
    }

    const results = screen.getByTestId('joker-round-results');
    expect(results).toHaveAttribute('role', 'status');
    expect(within(results).getByText(TRANSLATIONS.en.player)).toBeInTheDocument();
    expect(within(results).getByText(TRANSLATIONS.en.points)).toBeInTheDocument();

    // Every seat has a row, including the viewer.
    for (const name of ['You', 'Nino', 'Giorgi', 'Levan']) {
      expect(within(results).getByRole('rowheader', { name: new RegExp(name) })).toBeInTheDocument();
    }

    fireEvent.click(within(results).getByRole('button', { name: TRANSLATIONS.en.nextRound }));

    await waitFor(() =>
      expect(screen.queryByTestId('joker-round-results')).not.toBeInTheDocument(),
    );
    // The rematch resets the preview back to the bidding phase.
    expect(screen.getByTestId('joker-bidding-panel')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Back to Lobby/ }));
    expect(onLeave).toHaveBeenCalled();
  });
});
