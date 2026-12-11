/**
 * Must match the server's limits (FileStorageSettings, CatchService.MaxPhotosPerCatch and
 * MaxVideosPerCatch). Pre-defense revision (FR-10): up to 3 photos and 1 video of up to 60 seconds.
 */
export const MAX_IMAGE_MB = 10;
export const MAX_VIDEO_MB = 50;
export const MAX_PHOTOS_PER_CATCH = 3;
export const MAX_VIDEOS_PER_CATCH = 1;
export const MAX_VIDEO_SECONDS = 60;

/** How many more photos and videos a catch can take. */
export interface MediaRoom {
  photos: number;
  videos: number;
}

export const FULL_ROOM: MediaRoom = { photos: MAX_PHOTOS_PER_CATCH, videos: MAX_VIDEOS_PER_CATCH };

export const isVideoFile = (file: { type: string }) => file.type.startsWith('video/');

/** A catch needs at least one photo as its record (FR-8, pre-defense revision); a video alone isn't enough. */
export const hasPhoto = (files: { type: string }[]) => files.some((f) => !isVideoFile(f));

/** Room left on a catch that already has these media (mediaType "Image" or "Video", as the API sends). */
export function roomAfter(existing: { mediaType: string }[]): MediaRoom {
  const videos = existing.filter((m) => m.mediaType === 'Video').length;
  return {
    photos: Math.max(0, MAX_PHOTOS_PER_CATCH - (existing.length - videos)),
    videos: Math.max(0, MAX_VIDEOS_PER_CATCH - videos),
  };
}

/**
 * Splits newly picked files into those that fit the room left (photos and videos counted
 * separately) and messages for the ones that don't. Order is kept.
 */
export function fitToRoom(current: File[], picked: File[], room: MediaRoom): { accepted: File[]; refused: string[] } {
  let photosLeft = room.photos - current.filter((f) => !isVideoFile(f)).length;
  let videosLeft = room.videos - current.filter(isVideoFile).length;
  const accepted: File[] = [];
  let photosOver = 0;
  let videosOver = 0;
  for (const f of picked) {
    if (isVideoFile(f)) {
      if (videosLeft > 0) { accepted.push(f); videosLeft--; } else videosOver++;
    } else if (photosLeft > 0) { accepted.push(f); photosLeft--; } else photosOver++;
  }
  const refused: string[] = [];
  if (photosOver > 0)
    refused.push(`A catch can have up to ${MAX_PHOTOS_PER_CATCH} photos — ${photosOver} not added.`);
  if (videosOver > 0)
    refused.push(`A catch can have ${MAX_VIDEOS_PER_CATCH} video — ${videosOver} not added. Remove the current one to use another.`);
  return { accepted, refused };
}

/** A reason this kind of file can't be added at all (before any compression), or null. */
export function mediaTypeProblem(file: File): string | null {
  const isVideo = isVideoFile(file);
  const isImage = file.type.startsWith('image/');
  if (!isVideo && !isImage) return `${file.name}: only photos and videos can be added.`;
  if (/heic|heif/i.test(file.type) || /\.(heic|heif)$/i.test(file.name))
    return `${file.name}: HEIC photos aren't supported. Set your camera to "Most Compatible" (JPEG) or take the photo here.`;
  return null;
}

/** A reason the file can't be uploaded, or null when it's fine. The server checks again. */
export function mediaFileProblem(file: File): string | null {
  const typeProblem = mediaTypeProblem(file);
  if (typeProblem) return typeProblem;
  const isVideo = isVideoFile(file);
  const maxMb = isVideo ? MAX_VIDEO_MB : MAX_IMAGE_MB;
  if (file.size > maxMb * 1024 * 1024)
    return `${file.name}: ${isVideo ? 'videos' : 'photos'} can be at most ${maxMb} MB${isVideo ? ' after compression' : ''}.`;
  return null;
}

/** True when this browser can open a webcam (needs HTTPS or localhost). */
export function canUseWebcam(): boolean {
  return typeof window !== 'undefined' && window.isSecureContext && !!navigator.mediaDevices?.getUserMedia;
}
