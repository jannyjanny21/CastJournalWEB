import { CalendarCheck } from 'lucide-react';
import { catchPhotoDuringTrip } from '../utils/photoTime';
import type { TripTiming } from '../utils/trip';
import { cn } from '@/lib/utils';

/**
 * "Photo taken during this trip" (R-12): a catch photo's saved time falls within the trip. Nothing is
 * shown otherwise, since many honest photos lose their date (chat apps, screenshots, older uploads).
 */
export function PhotoTakenBadge({ media, trip, className }: {
  media: { mediaType: string; takenAt?: string | null }[];
  trip: TripTiming;
  className?: string;
}) {
  if (!catchPhotoDuringTrip(media, trip)) return null;
  return (
    <span
      className={cn('inline-flex items-center gap-1 text-xs font-medium text-primary', className)}
      title="The time saved with the photo is during this trip. A sign the photo is genuine, not proof."
    >
      <CalendarCheck className="size-3.5 shrink-0" aria-hidden="true" />
      Photo taken during this trip
    </span>
  );
}
