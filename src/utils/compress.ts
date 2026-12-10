import { MAX_VIDEO_MB, MAX_VIDEO_SECONDS } from './media';

/**
 * Shrinks photos and videos on the phone before they are saved to the device or uploaded
 * (FR-10, FR-44): resizing and re-encoding only, never AI enhancement. Whatever goes wrong,
 * the original file is kept, so compression can never lose a catch's evidence.
 */

/** Longest side of a saved photo, in pixels. Plenty for a phone screen and a printed page. */
export const PHOTO_MAX_SIDE = 1600;
const PHOTO_QUALITY = 0.8;
/** Photos already this small (and within PHOTO_MAX_SIDE) are left as they are. */
const PHOTO_KEEP_BELOW_BYTES = 400 * 1024;

/** Videos are made 720p: the shorter side at most this many pixels. */
export const VIDEO_SHORT_SIDE = 720;

/** Target size for a photo of width × height, keeping its shape. */
export function fitWithin(width: number, height: number, maxSide = PHOTO_MAX_SIDE): { width: number; height: number } {
  const longest = Math.max(width, height);
  if (longest <= maxSide) return { width, height };
  const scale = maxSide / longest;
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

/** Output size for a video: shorter side at most 720 px, even dimensions (encoders need them). */
export function videoTargetSize(width: number, height: number): { width: number; height: number } | null {
  const shorter = Math.min(width, height);
  if (shorter <= VIDEO_SHORT_SIDE) return null;
  const scale = VIDEO_SHORT_SIDE / shorter;
  const even = (n: number) => Math.max(2, Math.round((n * scale) / 2) * 2);
  return { width: even(width), height: even(height) };
}

const renamed = (name: string, ext: string) => (name.replace(/\.[^.]+$/, '') || 'catch') + ext;

/** A smaller JPEG copy of the photo, or the photo itself when it is already small or can't be read. */
export async function compressPhoto(file: File): Promise<File> {
  // GIFs may be animated; leave them alone.
  if (!file.type.startsWith('image/') || file.type === 'image/gif') return file;
  if (typeof createImageBitmap !== 'function') return file;

  let bitmap: ImageBitmap | null = null;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const size = fitWithin(bitmap.width, bitmap.height);
    if (size.width === bitmap.width && file.size <= PHOTO_KEEP_BELOW_BYTES) return file;

    const blob = await drawToJpeg(bitmap, size.width, size.height);
    if (!blob || blob.size >= file.size) return file;
    return new File([blob], renamed(file.name, '.jpg'), { type: 'image/jpeg', lastModified: file.lastModified });
  } catch {
    return file;
  } finally {
    bitmap?.close();
  }
}

async function drawToJpeg(bitmap: ImageBitmap, width: number, height: number): Promise<Blob | null> {
  if (typeof OffscreenCanvas !== 'undefined') {
    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(bitmap, 0, 0, width, height);
    return canvas.convertToBlob({ type: 'image/jpeg', quality: PHOTO_QUALITY });
  }
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.drawImage(bitmap, 0, 0, width, height);
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', PHOTO_QUALITY));
}

/** The video's length in seconds from the browser, or null when it can't tell. */
export function videoDuration(file: File): Promise<number | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement('video');
    const done = (value: number | null) => {
      URL.revokeObjectURL(url);
      video.removeAttribute('src');
      resolve(value);
    };
    const timer = window.setTimeout(() => done(null), 8000);
    video.preload = 'metadata';
    video.muted = true;
    video.onloadedmetadata = () => {
      window.clearTimeout(timer);
      done(Number.isFinite(video.duration) ? video.duration : null);
    };
    video.onerror = () => {
      window.clearTimeout(timer);
      done(null);
    };
    video.src = url;
  });
}

export type PreparedVideo = { file: File } | { problem: string };

/**
 * Checks the 60-second limit, then makes a 720p MP4 copy where the browser can (WebCodecs).
 * Falls back to the original when it can't, as long as that is within the size limit.
 */
export async function prepareVideo(file: File, onProgress?: (fraction: number) => void): Promise<PreparedVideo> {
  const tooLong = `${file.name}: videos can be at most ${MAX_VIDEO_SECONDS} seconds. Trim it in your phone's gallery and add it again.`;
  const seconds = await videoDuration(file);
  if (seconds != null && seconds > MAX_VIDEO_SECONDS + 0.5) return { problem: tooLong };

  let result = file;
  try {
    const compressed = await compressVideo(file, onProgress);
    if (compressed === 'too-long') return { problem: tooLong };
    if (compressed && compressed.size < file.size) result = compressed;
  } catch {
    // Keep the original.
  }

  if (result.size > MAX_VIDEO_MB * 1024 * 1024)
    return { problem: `${file.name}: this video is over ${MAX_VIDEO_MB} MB and this browser can't make it smaller. Record a shorter clip or use a lower quality setting.` };
  return { file: result };
}

async function compressVideo(file: File, onProgress?: (fraction: number) => void): Promise<File | 'too-long' | null> {
  if (typeof VideoEncoder === 'undefined' || typeof VideoDecoder === 'undefined') return null;

  // Loaded only when a video is added, so the library doesn't slow the app's first load.
  const mb = await import('mediabunny');
  const input = new mb.Input({ formats: mb.ALL_FORMATS, source: new mb.BlobSource(file) });
  try {
    const duration = await input.computeDuration();
    if (duration > MAX_VIDEO_SECONDS + 0.5) return 'too-long';

    const track = await input.getPrimaryVideoTrack();
    if (!track) return null;
    const size = videoTargetSize(track.displayWidth, track.displayHeight);
    // Already 720p or smaller and reasonably light: keep it.
    if (!size && file.size <= 15 * 1024 * 1024) return null;

    // H.264 plays everywhere, iPhones included; without an encoder for it, keep the original.
    if (!(await mb.canEncodeVideo('avc', size ?? undefined))) return null;

    const output = new mb.Output({
      format: new mb.Mp4OutputFormat({ fastStart: 'in-memory' }),
      target: new mb.BufferTarget(),
    });
    const conversion = await mb.Conversion.init({
      input,
      output,
      video: { ...(size ? { ...size, fit: 'contain' as const } : {}), codec: 'avc', bitrate: mb.QUALITY_MEDIUM, forceTranscode: true },
      audio: { bitrate: 96_000 },
    });
    // Never drop the sound, or the picture, to save space.
    if (!conversion.isValid || conversion.discardedTracks.some((d) => d.reason !== 'discarded_by_user')) return null;
    if (onProgress) conversion.onProgress = (p) => onProgress(p);
    await conversion.execute();

    const buffer = output.target.buffer;
    if (!buffer) return null;
    return new File([buffer], renamed(file.name, '.mp4'), { type: 'video/mp4', lastModified: file.lastModified });
  } finally {
    input.dispose();
  }
}
