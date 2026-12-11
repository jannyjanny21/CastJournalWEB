import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Fish } from 'lucide-react';
import { toast } from 'sonner';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { tripsApi } from '../api/trips';
import type { Trip } from '../types/trip';
import { AUTO_END_IDLE_HOURS, STILL_FISHING_PROMPT_HOURS, needsStillFishingPrompt, tripHeading } from '../utils/trip';

const CHECK_EVERY_MS = 10 * 60_000;
const dismissKey = (t: Trip) => `cj-still-fishing-asked:${t.id}:${t.lastActivityAt ?? ''}`;

function wasDismissed(t: Trip): boolean {
  try { return sessionStorage.getItem(dismissKey(t)) === '1'; } catch { return false; }
}
function rememberDismissed(t: Trip) {
  try { sessionStorage.setItem(dismissKey(t), '1'); } catch { /* private mode: ask again next time */ }
}

/**
 * "Still fishing?" (FR-48): when the trip in progress has had no activity for 12 hours, ask once
 * per session whether the angler is still out. Yes keeps it going; otherwise they add the end time.
 * Left unanswered, the server ends the trip after 36 hours at the time of its last activity.
 */
export function StillFishingPrompt() {
  const navigate = useNavigate();
  const [trip, setTrip] = useState<Trip | null>(null);
  const [saving, setSaving] = useState(false);
  const lastCheck = useRef(0);

  const check = useCallback(async () => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    if (Date.now() - lastCheck.current < CHECK_EVERY_MS) return;
    lastCheck.current = Date.now();
    try {
      const active = await tripsApi.getActive();
      // Never on top of another dialog (e.g. Add Catch, which itself counts as activity).
      const busy = !!document.querySelector('[role="dialog"], [role="alertdialog"]');
      if (active && needsStillFishingPrompt(active) && !wasDismissed(active) && !busy) setTrip(active);
    } catch {
      // Offline or signed out: ask another time.
    }
  }, []);

  useEffect(() => {
    // A moment after the app opens, and again whenever it comes back to the screen: coming back
    // after hours away is exactly when to ask.
    const first = window.setTimeout(() => void check(), 1500);
    const onVisible = () => { if (document.visibilityState === 'visible') void check(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearTimeout(first);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [check]);

  if (!trip) return null;

  const close = () => {
    rememberDismissed(trip);
    setTrip(null);
  };

  const keepGoing = async () => {
    setSaving(true);
    try {
      await tripsApi.stillFishing(trip.id);
      toast.success('Tight lines! Your trip stays in progress.');
      setTrip(null);
    } catch (err) {
      toast.error(err && typeof err === 'object' && 'message' in err ? String(err.message) : "Couldn't update the trip. Try again.");
    } finally {
      setSaving(false);
    }
  };

  const finish = () => {
    close();
    navigate(`/trips/${trip.id}/edit`);
  };

  return (
    <Dialog open onOpenChange={(open) => { if (!open) close(); }}>
      <DialogContent className="min-w-0 sm:max-w-sm">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><Fish className="size-5" /> Still fishing?</DialogTitle>
          <DialogDescription>
            {tripHeading(trip)} has had no activity for over {STILL_FISHING_PROMPT_HOURS} hours. If you've finished, add the
            end time. Otherwise it ends by itself {AUTO_END_IDLE_HOURS} hours after your last activity.
          </DialogDescription>
        </DialogHeader>
        {/* Stacked on every screen size: the two labels don't fit side by side in this narrow box. */}
        <DialogFooter className="flex-col gap-2 sm:flex-col sm:justify-start">
          <Button className="w-full" onClick={() => void keepGoing()} disabled={saving}>{saving ? 'Saving…' : 'Yes, still fishing'}</Button>
          <Button className="w-full" variant="outline" onClick={finish} disabled={saving}>I'm done — add end time</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
