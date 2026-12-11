import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Trophy } from 'lucide-react';
import { dashboardApi } from '../../api/dashboard';
import type { Leaderboard, LeaderboardEntry, LeaderboardMetric } from '../../types/dashboard';
import { resolveMediaUrl } from '../../utils/mediaUrl';
import { useAuth } from '../../context/useAuth';
import { Card, CardContent } from '@/components/ui/card';
import { cn } from '@/lib/utils';

const METRICS: { value: LeaderboardMetric; label: string; about: string }[] = [
  { value: 'catches', label: 'Most Catches', about: 'Catches this month with a photo taken during the trip.' },
  { value: 'active', label: 'Most Active Angler', about: 'Days fished this month with at least one catch with a photo taken during the trip; more catches breaks a tie.' },
];

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

const medal = (rank: number) => (rank === 1 ? '🥇' : rank === 2 ? '🥈' : rank === 3 ? '🥉' : null);

/** "December 2026" from the board's last day (YYYY-MM-DD). */
function monthName(to: string | undefined): string {
  const d = to ? new Date(`${to}T00:00:00`) : new Date();
  return d.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
}

/**
 * Leaderboards (F-14, FR-49, pre-defense revision): Most Catches and Most Active Angler for the
 * current month, counting only catches with a photo taken during the trip, on published trips. Weight and length are
 * never ranked, since anglers enter them and they can't be checked.
 */
export function Leaderboards() {
  const { user } = useAuth();
  const [metric, setMetric] = useState<LeaderboardMetric>('catches');
  const [state, setState] = useState<{ key: string; data?: Leaderboard; error?: boolean } | null>(null);

  useEffect(() => {
    let cancelled = false;
    dashboardApi
      .getLeaderboard(metric)
      .then((data) => { if (!cancelled) setState({ key: metric, data }); })
      .catch(() => { if (!cancelled) setState({ key: metric, error: true }); });
    return () => { cancelled = true; };
  }, [metric]);

  const current = state?.key === metric ? state : null;
  const board = current?.data;
  const meInList = !!board?.entries.some((e) => e.userId === user?.id);
  const about = METRICS.find((m) => m.value === metric)!.about;

  const value = (e: LeaderboardEntry) =>
    metric === 'active' ? (
      <>
        {plural(e.value, 'day', 'days')}
        <span className="block text-xs text-muted-foreground">{plural(e.catchCount, 'catch', 'catches')}</span>
      </>
    ) : (
      plural(e.value, 'catch', 'catches')
    );

  const row = (e: LeaderboardEntry, highlight: boolean) => (
    <li
      key={e.userId}
      className={cn('flex min-h-11 items-center gap-3 rounded-md px-2 py-1.5', highlight && 'bg-primary/10')}
    >
      <span className="w-7 shrink-0 text-center font-mono text-sm">{medal(e.rank) ?? `#${e.rank}`}</span>
      {e.avatarUrl ? (
        <img src={resolveMediaUrl(e.avatarUrl)} alt="" className="size-7 shrink-0 rounded-full object-cover" />
      ) : (
        <div className="size-7 shrink-0 rounded-full bg-muted" />
      )}
      <Link to={`/anglers/${e.userId}`} className="min-w-0 flex-1 truncate text-sm no-underline hover:underline">
        {e.fullName || e.userName}
        {highlight && <span className="text-muted-foreground"> (you)</span>}
      </Link>
      <span className="shrink-0 text-right font-mono text-sm">{value(e)}</span>
    </li>
  );

  return (
    <Card>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="m-0 flex items-center gap-2 font-heading text-lg"><Trophy className="size-5 text-[color:var(--color-brass)]" /> Leaderboards</h2>
          <span className="text-xs text-muted-foreground">{monthName(board?.to)} · resets each month</span>
        </div>

        <div className="flex gap-1 rounded-lg border border-border p-1" role="tablist">
          {METRICS.map((m) => (
            <button
              key={m.value}
              type="button"
              role="tab"
              aria-selected={metric === m.value}
              onClick={() => setMetric(m.value)}
              className={cn(
                'min-h-10 flex-1 rounded-md px-2 py-1 text-sm',
                metric === m.value ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'
              )}
            >
              {m.label}
            </button>
          ))}
        </div>
        <p className="-mt-1 text-xs text-muted-foreground">{about}</p>

        {!current && <p className="m-0 text-sm text-muted-foreground">Loading…</p>}
        {current?.error && <p className="m-0 text-sm text-destructive">Couldn't load the leaderboard.</p>}
        {board && board.entries.length === 0 && (
          <p className="m-0 text-sm text-muted-foreground">
            No catches with a photo taken during the trip on published trips this month yet. Publish a finished trip to get on the board.
          </p>
        )}

        {board && board.entries.length > 0 && (
          <>
            <ol className="m-0 list-none space-y-0.5 p-0">
              {board.entries.map((e) => row(e, e.userId === user?.id))}
            </ol>
            {board.me && !meInList && (
              <ol className="m-0 list-none border-t border-dashed border-border p-0 pt-1">{row(board.me, true)}</ol>
            )}
            <p className="m-0 text-xs text-muted-foreground">
              {board.me
                ? `You're #${board.me.rank} of ${board.totalAnglers} ${board.totalAnglers === 1 ? 'angler' : 'anglers'}.`
                : 'Only catches marked "Photo taken during this trip" on published trips count. Publish a finished trip to appear here.'}
            </p>
          </>
        )}
      </CardContent>
    </Card>
  );
}
