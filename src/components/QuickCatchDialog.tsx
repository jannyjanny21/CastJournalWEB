import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Fish } from 'lucide-react';
import type { Trip } from '../types/trip';
import type { Species } from '../types/species';
import { speciesApi } from '../api/species';
import { newId, outbox, syncAll, syncOne, type OutboxCatch, type OutboxEntry } from '../offline/outbox';
import { useAuth } from '../context/useAuth';
import { catchDateRange, formatShortDate, tripDays, tripHeading } from '../utils/trip';
import { FULL_ROOM, hasPhoto } from '../utils/media';
import { CategorySelect } from './CategorySelect';
import { useCatchCategories } from '../hooks/useCatchCategories';
import { MediaPicker } from './MediaPicker';
import { catchDrafts, catchDraftTarget, toFiles } from '../offline/drafts';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { photoTakenOf } from '../utils/photoTime';

/** A saved trip, or one logged offline that's still waiting on this device. */
export type QuickCatchTarget =
  | { kind: 'saved'; trip: Trip }
  | { kind: 'queued'; entry: OutboxEntry };

/** Where this target's unfinished catch is kept on the device. */
function draftTargetOf(target: QuickCatchTarget): string {
  return target.kind === 'saved' ? catchDraftTarget.saved(target.trip.id) : catchDraftTarget.queued(target.entry.id);
}

/** Name shown for the target trip. */
function targetName(target: QuickCatchTarget): string {
  return target.kind === 'saved' ? tripHeading(target.trip) : target.entry.trip.title || 'your trip (not uploaded yet)';
}

/**
 * "Add Catch" — the one card for recording a catch ("Fish On!", pre-defense revision): species and
 * photo first, then the optional details, with no separate full form. A photo is required as the
 * catch's record (FR-8). Goes through the device queue like a new trip, so it also works with no
 * signal: the catch waits on this device and uploads by itself when the connection is back.
 */
export function QuickCatchDialog({ target, open, onOpenChange, onSaved }: {
  target: QuickCatchTarget;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Uploaded right away (online): reload the trip to show it. */
  onSaved?: () => void;
}) {
  const { user } = useAuth();
  const [species, setSpecies] = useState<Species[]>([]);
  const [speciesId, setSpeciesId] = useState('');
  const [weight, setWeight] = useState('');
  const [length, setLength] = useState('');
  const [notes, setNotes] = useState('');
  const [gearUsed, setGearUsed] = useState('');
  const [baitUsed, setBaitUsed] = useState('');
  const [fishingMethod, setFishingMethod] = useState('');
  const [day, setDay] = useState('');
  const [photos, setPhotos] = useState<File[]>([]);
  const categories = useCatchCategories();
  const [error, setError] = useState<string | null>(null);
  const [draftFailed, setDraftFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const userId = user?.id;
  const draftTarget = draftTargetOf(target);
  // The draft is autosaved only once it has been loaded for this opening, so an empty form
  // never overwrites a saved one. null while closed or loading.
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const [restored, setRestored] = useState(false);

  useEffect(() => {
    if (!open) return;
    // Saved for offline use by OutboxSync, so the list is there with no signal too.
    speciesApi.getAll().then(setSpecies).catch(() => {});
  }, [open]);

  // Opening: bring back an unfinished catch for this trip, if there is one.
  useEffect(() => {
    if (!open || !userId) return;
    let cancelled = false;
    catchDrafts.load(userId, draftTarget).then((d) => {
      if (cancelled) return;
      if (d) {
        setSpeciesId(d.speciesId); setWeight(d.weight); setLength(d.length); setNotes(d.notes);
        setGearUsed(d.gearUsed ?? ''); setBaitUsed(d.baitUsed ?? ''); setFishingMethod(d.fishingMethod ?? ''); setDay(d.day ?? '');
        setPhotos(toFiles([d.photos])[0]);
        setRestored(true);
      }
      setLoadedFor(draftTarget);
    });
    return () => { cancelled = true; };
  }, [open, userId, draftTarget]);

  // Typing: keep the unfinished catch on the device (removed again once the form is empty).
  useEffect(() => {
    if (!open || !userId || loadedFor !== draftTarget) return;
    const timer = window.setTimeout(() => {
      const empty = !speciesId && !weight.trim() && !length.trim() && !notes.trim() && photos.length === 0
        && !gearUsed && !baitUsed && !fishingMethod;
      if (empty) void catchDrafts.remove(userId, draftTarget);
      else void catchDrafts.save(userId, draftTarget, { speciesId, weight, length, notes, gearUsed, baitUsed, fishingMethod, day }, photos).then((ok) => {
        setDraftFailed(!ok && !catchDrafts.isFinished(userId, draftTarget));
      });
    }, 500);
    return () => window.clearTimeout(timer);
  }, [open, userId, loadedFor, draftTarget, speciesId, weight, length, notes, gearUsed, baitUsed, fishingMethod, day, photos]);

  const reset = () => {
    setSpeciesId(''); setWeight(''); setLength(''); setNotes(''); setPhotos([]); setError(null); setRestored(false);
    setGearUsed(''); setBaitUsed(''); setFishingMethod(''); setDay('');
  };

  const close = (o: boolean) => {
    // The draft stays on the device; it comes back next time Add Catch opens for this trip.
    if (!o) {
      setLoadedFor(null);
      reset();
    }
    onOpenChange(o);
  };

  const clearDraft = () => {
    reset();
    if (userId) void catchDrafts.remove(userId, draftTarget);
  };

  const number = (v: string) => (v.trim() === '' ? null : Number(v));

  // Days the catch can be on: the trip's days up to today. One day: no question to ask.
  const range = catchDateRange(target.kind === 'saved' ? target.trip : target.entry.trip);
  const days = tripDays(range.min, range.max);
  const catchDay = day && days.includes(day) ? day : range.max;

  const save = async () => {
    setError(null);
    if (!speciesId) { setError('Pick a species.'); return; }
    if (!hasPhoto(photos)) { setError('Add a photo of the catch. It is the record of your catch.'); return; }
    const w = number(weight);
    const l = number(length);
    if ((w != null && !(w > 0)) || (l != null && !(l > 0))) { setError('Weight and length must be more than 0.'); return; }

    const item: OutboxCatch = {
      clientId: newId(),
      payload: {
        speciesId, locationId: null, catchDate: new Date(catchDay).toISOString(), weight: w, length: l,
        gearUsed: gearUsed || null, baitUsed: baitUsed || null, fishingMethod: fishingMethod || null,
        notes: notes.trim() || null,
      },
      media: photos.map((file) => ({ clientId: newId(), file, name: file.name, type: file.type, uploaded: false, ...photoTakenOf(file) })),
    };
    const name = species.find((s) => s.id === speciesId)?.commonName ?? 'Catch';

    setSaving(true);
    try {
      if (target.kind === 'queued') {
        // The trip itself hasn't uploaded yet: the catch joins it and goes up with it.
        let outcome: 'queued' | 'missing';
        try {
          outcome = await outbox.addCatchToQueued(target.entry, item);
        } catch {
          setError("Couldn't save on this device (storage full or blocked). Free some space or try online.");
          return;
        }
        if (outcome === 'missing') {
          setError('That trip has already uploaded. Open it from My Trips and add the catch there.');
          return;
        }
        toast.success(`${name} saved with ${targetName(target)}.`, { description: 'It uploads together with the trip.' });
        void syncAll();
      } else {
        const trip = target.trip;
        const entry: OutboxEntry = {
          id: newId(),
          kind: 'catch',
          userId: user!.id,
          createdAt: 0, // stamped by outbox.add
          serverTripId: trip.id,
          trip: {
            title: trip.title, tripDate: trip.tripDate, endDate: trip.endDate, startTime: trip.startTime,
            endTime: trip.endTime, locationId: trip.locationId, notes: trip.notes, weatherConditions: trip.weatherConditions,
          },
          locationName: trip.locationName,
          publishAfterSave: false,
          status: 'pending',
          catches: [item],
        };
        try {
          await outbox.add(entry);
        } catch {
          setError("Couldn't save on this device (storage full or blocked). Free some space or try online.");
          return;
        }
        const result = await syncOne(entry.id);
        if (result.state === 'offline') {
          toast.success(`${name} saved on this device.`, { description: "It will upload by itself when you're back online." });
        } else if (result.state === 'done') {
          toast.success(`${name} added to ${tripHeading(trip)}.`);
          onSaved?.();
        } else {
          toast.warning('The catch needs attention — see "Waiting to upload" in My Trips.', { description: result.error });
        }
      }
      if (userId) await catchDrafts.finish(userId, draftTarget);
      setLoadedFor(null);
      reset();
      onOpenChange(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!saving) close(o); }}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><Fish className="size-5" /> Fish On!</DialogTitle>
          <DialogDescription>
            Adds a catch to <strong>{targetName(target)}</strong>.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {restored && (
            <p className="m-0 flex items-center justify-between gap-2 rounded-md bg-muted px-3 py-2 text-xs text-muted-foreground" role="status">
              Restored your unfinished catch.
              <button type="button" onClick={clearDraft} className="underline hover:text-foreground">Clear</button>
            </p>
          )}
          <div className="space-y-1">
            <Label>Species *</Label>
            <Select items={species.map((s) => ({ value: s.id, label: s.commonName }))} value={speciesId} onValueChange={(v) => setSpeciesId(String(v ?? ''))}>
              <SelectTrigger className="w-full min-w-0"><SelectValue placeholder="Select a species..." className="min-w-0 truncate" /></SelectTrigger>
              <SelectContent>
                {species.map((s) => <SelectItem key={s.id} value={s.id}>{s.commonName}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label>Photo of the catch *</Label>
            <MediaPicker files={photos} onChange={setPhotos} room={FULL_ROOM} idPrefix="add-catch" />
          </div>

          <div className="space-y-3 border-t border-border pt-3">
            <p className="mt-0 text-xs font-medium uppercase tracking-wide text-muted-foreground">Details (optional)</p>
            {days.length > 1 && (
              <div className="space-y-1">
                <Label>Caught on</Label>
                <Select
                  items={days.map((d) => ({ value: d, label: formatShortDate(d) }))}
                  value={catchDay}
                  onValueChange={(v) => setDay(String(v ?? ''))}
                >
                  <SelectTrigger className="w-full min-w-0"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {days.map((d) => <SelectItem key={d} value={d}>{formatShortDate(d)}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            )}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="min-w-0 space-y-1">
                <Label>Gear</Label>
                <CategorySelect value={gearUsed} onChange={setGearUsed} options={categories.gear} />
              </div>
              <div className="min-w-0 space-y-1">
                <Label>Bait</Label>
                <CategorySelect value={baitUsed} onChange={setBaitUsed} options={categories.bait} />
              </div>
              <div className="min-w-0 space-y-1">
                <Label>Method</Label>
                <CategorySelect value={fishingMethod} onChange={setFishingMethod} options={categories.method} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="qc-weight">Weight (kg)</Label>
                <Input id="qc-weight" type="number" inputMode="decimal" step="0.01" min="0" value={weight} onChange={(e) => setWeight(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="qc-length">Length (cm)</Label>
                <Input id="qc-length" type="number" inputMode="decimal" step="0.1" min="0" value={length} onChange={(e) => setLength(e.target.value)} />
              </div>
            </div>
            <p className="-mt-1 text-xs text-muted-foreground">Only you can see weight and length.</p>
            <div className="space-y-1">
              <Label htmlFor="qc-notes">Notes</Label>
              <Input id="qc-notes" maxLength={1000} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Optional" />
            </div>
          </div>
          {draftFailed && !error && (
            <p className="m-0 text-xs text-destructive" role="status">
              Couldn't keep a draft: this device's storage is full. Save the catch before closing, or free up space.
            </p>
          )}
          {error && <p className="m-0 text-sm text-destructive" role="alert">{error}</p>}
        </div>

        <DialogFooter>
          <Button className="w-full sm:w-auto" onClick={save} disabled={saving}>{saving ? 'Saving…' : 'Save catch'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
