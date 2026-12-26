import AnimatedNumber from './AnimatedNumber.jsx';

const AVATAR_GRADIENTS = [
  'from-amber-300 to-orange-600',
  'from-sky-300 to-indigo-600',
  'from-fuchsia-300 to-purple-700',
  'from-emerald-300 to-teal-700',
];

/** Avatar gradients that communicate team alignment at a glance. */
const TEAM_ROLE_GRADIENTS = {
  ally: 'from-emerald-300 to-teal-600',
  opponent: 'from-amber-200/90 to-slate-500',
};

/** Team tag tint per role. */
const TEAM_TAG_CLASSES = {
  ally: 'border-emerald-400/30 bg-emerald-400/15 text-emerald-200',
  opponent: 'border-amber-300/25 bg-amber-400/10 text-amber-200/85',
  neutral: 'border-white/15 text-white/70',
};

/**
 * @param {string} name Display name.
 * @returns {string} Up to two initials.
 */
function getInitials(name) {
  const parts = (name || '?').trim().split(/\s+/);
  return parts
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');
}

/**
 * Player identity plate: avatar with an animated turn ring, name, tags and points.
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
  const gradient =
    TEAM_ROLE_GRADIENTS[teamRole] ??
    AVATAR_GRADIENTS[seat.seatIndex % AVATAR_GRADIENTS.length];
  const teamTagClasses = TEAM_TAG_CLASSES[teamRole] ?? TEAM_TAG_CLASSES.neutral;

  return (
    <div
      className={`seat-plate ${isActive ? 'is-active' : ''} ${
        compact ? 'is-compact' : ''
      } ${teamRole === 'ally' ? 'is-ally' : ''} ${teamRole === 'opponent' ? 'is-opponent' : ''}`}
    >
      <div className="seat-avatar-wrap">
        {isActive ? <span className="seat-turn-ring" aria-hidden="true" /> : null}
        <div className={`seat-avatar bg-gradient-to-br ${gradient}`} aria-hidden="true">
          {getInitials(seat.displayName)}
        </div>
        {seat.isBot ? <span className="seat-bot-tag">BOT</span> : null}
      </div>

      <div className="min-w-0">
        <div className="flex items-center gap-1.5">
          <span className="truncate text-sm font-semibold text-white">{seat.displayName}</span>
          {isPartner ? (
            <span className="rounded-full border border-emerald-400/30 bg-emerald-400/20 px-1.5 py-px text-[9px] font-bold uppercase tracking-wider text-emerald-200">
              Partner
            </span>
          ) : null}
          {showTeam && seat.team ? (
            <span
              className={`rounded-full border px-1.5 py-px text-[9px] font-semibold ${teamTagClasses}`}
            >
              {seat.team}
            </span>
          ) : null}
        </div>
        <div className="mt-0.5 flex items-center gap-2 text-[11px] tabular-nums text-white/60">
          <span>
            <AnimatedNumber
              value={points}
              testId={pointsTestId}
              className="font-bold text-amber-200"
            />{' '}
            {pointsLabel}
          </span>
          {tricksWon > 0 ? <span>· {tricksWon} trick{tricksWon > 1 ? 's' : ''}</span> : null}
          {isActive ? (
            <span className="thinking-dots" aria-label="Thinking">
              <i />
              <i />
              <i />
            </span>
          ) : null}
        </div>
      </div>
    </div>
  );
}
