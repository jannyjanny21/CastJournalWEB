import { Link } from 'react-router-dom';
import { ChevronRight, Fish, History } from 'lucide-react';
import type { Trip } from '../types/trip';
import { tripHeading } from '../utils/trip';

export type TripType = 'now' | 'past';

/**
 * The first step of logging a trip (FR-6, pre-defense revision): like choosing Dine in or Take out,
 * the angler picks "I'm fishing now" or "Log a past trip", and the form that follows only asks
 * what that kind of trip needs. With a trip already in progress, "fishing now" leads to it (FR-48).
 */
export function TripTypeChooser({ activeTrip, onChoose }: {
  activeTrip: Trip | null;
  onChoose: (type: TripType) => void;
}) {
  const card =
    'flex w-full items-center gap-4 rounded-xl border-2 p-4 text-left transition-colors min-h-24 ' +
    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

  return (
    <div className="space-y-3">
      <p className="m-0 text-sm text-muted-foreground">What are you logging?</p>

      {activeTrip ? (
        <Link to={`/trips/${activeTrip.id}`} className={`${card} border-[color:var(--color-brass)]/60 bg-[color:var(--color-brass)]/5 no-underline hover:bg-muted`}>
          <Fish className="size-8 shrink-0 text-[color:var(--color-brass)]" />
          <span className="min-w-0 flex-1">
            <strong className="block text-base text-foreground">You're fishing now</strong>
            <span className="block truncate text-sm text-muted-foreground">
              Continue {tripHeading(activeTrip)} — one trip can be in progress at a time.
            </span>
          </span>
          <ChevronRight className="size-5 shrink-0 text-muted-foreground" />
        </Link>
      ) : (
        <button type="button" onClick={() => onChoose('now')} className={`${card} border-[color:var(--color-brass)]/60 hover:bg-muted`}>
          <Fish className="size-8 shrink-0 text-[color:var(--color-brass)]" />
          <span className="min-w-0 flex-1">
            <strong className="block text-base">I'm fishing now</strong>
            <span className="block text-sm text-muted-foreground">Starts now with today's weather. Add catches as they bite.</span>
          </span>
          <ChevronRight className="size-5 shrink-0 text-muted-foreground" />
        </button>
      )}

      <button type="button" onClick={() => onChoose('past')} className={`${card} border-border hover:bg-muted`}>
        <History className="size-8 shrink-0 text-muted-foreground" />
        <span className="min-w-0 flex-1">
          <strong className="block text-base">Log a past trip</strong>
          <span className="block text-sm text-muted-foreground">A trip that already ended. The weather for that day is filled in for you.</span>
        </span>
        <ChevronRight className="size-5 shrink-0 text-muted-foreground" />
      </button>
    </div>
  );
}
