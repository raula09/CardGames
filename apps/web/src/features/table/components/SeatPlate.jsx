import AnimatedNumber from './AnimatedNumber.jsx';

/**
 * Player identity plate: a quiet status dot, name, tags and points.
 *
 * @param {Object} props
 * @param {{ seatIndex: number, displayName: string, isBot?: boolean, team?: string | null }} props.seat Seat.
 * @param {boolean} props.isActive Seat is currently acting.
 * @param {boolean} [props.isPartner=false] Seat is the viewer's teammate.
 * @param {'ally' | 'opponent' | 'neutral'} [props.teamRole='neutral'] Team alignment for colour coding.
 * @param {boolean} [props.showTeam=false] Show the team tag.
 * @param {number} props.points Points to display.
 * @param {string} [props.pointsLabel='pts'] Points suffix.
 * @param {number} [props.tricksWon=0] Tricks won this hand.
 * @param {string} [props.pointsTestId] data-testid for the points value.
 * @param {boolean} [props.compact=false] Smaller variant for tight layouts.
 * @returns {import('react').JSX.Element}
 */
export default function SeatPlate({
  seat,
  isActive,
  isPartner = false,
  teamRole = 'neutral',
  showTeam = false,
  points,
  pointsLabel = 'pts',
  tricksWon = 0,
  pointsTestId,
  compact = false,
}) {
  return (
    <div
      className={`seat-plate ${isActive ? 'is-active' : ''} ${
        compact ? 'is-compact' : ''
      } ${teamRole === 'ally' ? 'is-ally' : ''} ${teamRole === 'opponent' ? 'is-opponent' : ''}`}
    >
      <span
        className={`seat-dot ${teamRole === 'ally' ? 'bg-emerald-400' : 'bg-zinc-400'}`}
        aria-hidden="true"
      />

      <div className="min-w-0">
        <div className="flex items-center gap-1.5">
          <span className="truncate text-[13px] font-semibold text-zinc-100">
            {seat.displayName}
          </span>
          {isPartner ? (
            <span className="text-[10px] font-medium text-emerald-400">Partner</span>
          ) : null}
          {seat.isBot ? (
            <span className="text-[10px] font-medium uppercase tracking-wider text-zinc-500">
              Bot
            </span>
          ) : null}
          {showTeam && seat.team ? (
            <span className="text-[10px] font-medium text-zinc-400">{seat.team}</span>
          ) : null}
        </div>
        <div className="mt-0.5 flex items-center gap-1.5 text-[11px] tabular-nums text-zinc-400">
          <span>
            <AnimatedNumber
              value={points}
              testId={pointsTestId}
              className="font-semibold text-zinc-200"
            />{' '}
            {pointsLabel}
          </span>
          {tricksWon > 0 ? <span>· {tricksWon} trick{tricksWon > 1 ? 's' : ''}</span> : null}
        </div>
      </div>
    </div>
  );
}
