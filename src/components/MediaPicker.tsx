import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Camera, ImagePlus, Loader2, Video, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  MAX_PHOTOS_PER_CATCH, MAX_VIDEO_MB, MAX_VIDEO_SECONDS, MAX_VIDEOS_PER_CATCH, type MediaRoom,
  canUseWebcam, fitToRoom, isVideoFile, mediaFileProblem, mediaTypeProblem,
} from '../utils/media';
import { compressPhoto, prepareVideo } from '../utils/compress';
import { readPhotoTakenAt, rememberPhotoTaken } from '../utils/photoTime';
import { WebcamCaptureDialog } from './WebcamCaptureDialog';
import { noRoomFor } from '../utils/storage';

/** Phones and tablets: the file input's `capture` opens the built-in camera app. */
function hasNativeCameraCapture(): boolean {
  return typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches;
}

/**
 * Pick photos and videos for a catch before they're uploaded (FR-10): from the gallery, or
 * straight from the camera on phones. Up to 3 photos and 1 video of up to 60 seconds; each is
 * made smaller on the device first (FR-44). The order shown is the upload order; the first is the cover.
 */
export function MediaPicker({
  files,
  onChange,
  room,
  idPrefix,
}: {
  files: File[];
  onChange: (files: File[]) => void;
  /** How many more photos and videos this catch can take (before the ones picked here). */
  room: MediaRoom;
  idPrefix: string;
}) {
  const [problems, setProblems] = useState<string[]>([]);
  const [webcam, setWebcam] = useState<'photo' | 'video' | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const galleryRef = useRef<HTMLInputElement>(null);
  const photoRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLInputElement>(null);
  // Preparing takes a moment; always add to the latest list, not the one from when it started.
  const latest = useRef(files);
  useEffect(() => { latest.current = files; }, [files]);

  const previews = useMemo(() => files.map((f) => URL.createObjectURL(f)), [files]);
  useEffect(() => () => previews.forEach((u) => URL.revokeObjectURL(u)), [previews]);

  /** fromCamera: just taken with the camera (in-app webcam, or the phone's camera app). */
  const add = async (picked: File[], fromCamera = false) => {
    const errors: string[] = [];
    const valid: File[] = [];
    for (const f of picked) {
      // Size is checked after the file is made smaller.
      const problem = mediaTypeProblem(f);
      if (problem) errors.push(problem);
      else valid.push(f);
    }
    const { accepted, refused } = fitToRoom(latest.current, valid, room);
    errors.push(...refused);
    setProblems(errors);
    if (accepted.length === 0) return;

    const ready: File[] = [];
    try {
      for (const f of accepted) {
        if (isVideoFile(f)) {
          setBusy('Making the video smaller…');
          const result = await prepareVideo(f, (p) => setBusy(`Making the video smaller… ${Math.round(p * 100)}%`));
          if ('problem' in result) errors.push(result.problem);
          else ready.push(result.file);
        } else {
          setBusy(accepted.length > 1 ? 'Preparing photos…' : 'Preparing photo…');
          // Read when it was taken before compressing, which drops the date saved in it (R-12).
          const takenAt = await readPhotoTakenAt(f);
          const photo = await compressPhoto(f);
          rememberPhotoTaken(photo, takenAt ? { takenAt } : fromCamera ? { takenWith: 'camera' } : {});
          const problem = mediaFileProblem(photo);
          if (problem) errors.push(problem);
          else ready.push(photo);
        }
      }
    } finally {
      setBusy(null);
    }
    setProblems([...errors]);
    if (ready.length === 0) return;

    // Check the room again: something else may have been added while these were prepared.
    const { accepted: fits, refused: late } = fitToRoom(latest.current, ready, room);
    if (late.length) setProblems((prev) => [...prev, ...late]);
    if (fits.length === 0) return;
    const next = [...latest.current, ...fits];
    latest.current = next;
    onChange(next);
    // Warn now, not when Save fails: everything is kept on the device until it uploads.
    void noRoomFor(next).then((msg) => {
      if (msg) setProblems((prev) => [...prev, msg]);
    });
  };

  const move = (i: number, dir: -1 | 1) => {
    const next = [...files];
    [next[i], next[i + dir]] = [next[i + dir], next[i]];
    onChange(next);
  };

  const photosFull = files.filter((f) => !isVideoFile(f)).length >= room.photos;
  const videosFull = files.filter(isVideoFile).length >= room.videos;
  const full = photosFull && videosFull;

  // Phones: native camera. Computers: the webcam dialog. Neither: plain file picker.
  const openCamera = (kind: 'photo' | 'video') => {
    if (!hasNativeCameraCapture() && canUseWebcam()) setWebcam(kind);
    else (kind === 'photo' ? photoRef : videoRef).current?.click();
  };

  const hiddenInput = (ref: React.RefObject<HTMLInputElement | null>, accept: string, capture?: 'environment', fromCamera = false) => (
    <input
      ref={ref}
      type="file"
      accept={accept}
      multiple={!capture}
      capture={capture}
      className="hidden"
      onChange={(e) => {
        void add(Array.from(e.target.files ?? []), fromCamera);
        e.target.value = ''; // allow picking the same file again
      }}
    />
  );

  return (
    <div className="space-y-2" id={`${idPrefix}-media`}>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" size="sm" disabled={full || !!busy} onClick={() => galleryRef.current?.click()}>
          <ImagePlus className="size-4" /> Add photos/videos
        </Button>
        {/* Phones open the camera app; computers open the webcam dialog. */}
        <Button type="button" variant="outline" size="sm" disabled={photosFull || !!busy} onClick={() => openCamera('photo')}>
          <Camera className="size-4" /> Take photo
        </Button>
        <Button type="button" variant="outline" size="sm" disabled={videosFull || !!busy} onClick={() => openCamera('video')}>
          <Video className="size-4" /> Record video
        </Button>
        {hiddenInput(galleryRef, 'image/*,video/*')}
        {hiddenInput(photoRef, 'image/*', 'environment', hasNativeCameraCapture())}
        {hiddenInput(videoRef, 'video/*', 'environment')}
      </div>
      <p className="m-0 text-xs text-muted-foreground">
        Up to {MAX_PHOTOS_PER_CATCH} photos and {MAX_VIDEOS_PER_CATCH} video of up to {MAX_VIDEO_SECONDS} seconds. They're made smaller on
        your phone to save space. The first one is the cover — use the arrows to reorder.
      </p>
      {busy && (
        <p className="m-0 flex items-center gap-1.5 text-xs text-muted-foreground" role="status">
          <Loader2 className="size-3.5 animate-spin" /> {busy}
        </p>
      )}

      {webcam && (
        <WebcamCaptureDialog
          mode={webcam}
          maxVideoBytes={MAX_VIDEO_MB * 1024 * 1024}
          onCaptured={(file) => void add([file], true)}
          onClose={() => setWebcam(null)}
        />
      )}

      {problems.map((p) => (
        <p key={p} className="m-0 text-xs text-destructive">{p}</p>
      ))}

      {files.length > 0 && (
        <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
          {files.map((f, i) => (
            <li key={`${f.name}-${f.size}-${f.lastModified}-${i}`} className="relative w-28 overflow-hidden rounded-md border border-border">
              {f.type.startsWith('video/') ? (
                <video src={previews[i]} className="h-20 w-full bg-black object-cover" muted />
              ) : (
                <img src={previews[i]} alt="" className="h-20 w-full object-cover" />
              )}
              {i === 0 && (
                <span className="absolute left-1 top-1 rounded bg-black/60 px-1 text-[10px] text-white">Cover</span>
              )}
              <div className="flex items-center justify-between bg-muted px-1">
                <button type="button" aria-label="Move earlier" disabled={i === 0} onClick={() => move(i, -1)} className="p-0.5 disabled:opacity-30">
                  <ArrowUp className="size-3.5 -rotate-90" />
                </button>
                <button type="button" aria-label="Remove" onClick={() => onChange(files.filter((_, j) => j !== i))} className="p-0.5 hover:text-destructive">
                  <X className="size-3.5" />
                </button>
                <button type="button" aria-label="Move later" disabled={i === files.length - 1} onClick={() => move(i, 1)} className="p-0.5 disabled:opacity-30">
                  <ArrowDown className="size-3.5 -rotate-90" />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
