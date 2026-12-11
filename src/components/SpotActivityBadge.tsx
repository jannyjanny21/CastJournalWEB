import { Users } from 'lucide-react';
import type { SpotActivityLevel } from '../types/location';
import { cn } from '@/lib/utils';

const TEXT: Record<SpotActivityLevel, string> = {
  none: 'No one fishing here now',
  few: 'A few anglers fishing nearby',
  many: '3+ anglers fishing nearby',
};

/**
 * How busy a spot is right now (FR-50, pre-defense revision): other anglers with a trip in progress
 * within about 300 m, shown only as none / a few / 3+ — never who, and never an exact small number.
 */
export function SpotActivityBadge({ level, className }: { level?: SpotActivityLevel; className?: string }) {
  if (!level) return null;
  const busy = level !== 'none';
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 text-xs',
        busy ? 'font-medium text-[color:var(--color-brass)]' : 'text-muted-foreground',
        className,
      )}
      title="Anglers with a trip in progress within about 300 m. Names are never shown."
    >
      <Users className="size-3.5 shrink-0" aria-hidden="true" />
      {TEXT[level]}
    </span>
  );
}
