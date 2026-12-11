import { describe, expect, it } from 'vitest';
import { FULL_ROOM, fitToRoom, hasPhoto, roomAfter } from './media';
import { fitWithin, videoTargetSize } from './compress';
import { needsStillFishingPrompt } from './trip';

const photo = (n: number) => new File(['x'], `p${n}.jpg`, { type: 'image/jpeg' });
const video = (n: number) => new File(['x'], `v${n}.mp4`, { type: 'video/mp4' });

describe('media limits per catch (FR-10: 3 photos, 1 video)', () => {
  it('M-F1 keeps the first 3 photos and 1 video, and says what was left out', () => {
    const { accepted, refused } = fitToRoom([], [photo(1), video(1), photo(2), photo(3), photo(4), video(2)], FULL_ROOM);
    expect(accepted.map((f) => f.name)).toEqual(['p1.jpg', 'v1.mp4', 'p2.jpg', 'p3.jpg']);
    expect(refused).toHaveLength(2);
  });

  it('M-F2 counts what is already picked and already uploaded', () => {
    const room = roomAfter([{ mediaType: 'Image' }, { mediaType: 'Image' }, { mediaType: 'Video' }]);
    expect(room).toEqual({ photos: 1, videos: 0 });
    const { accepted } = fitToRoom([], [video(1), photo(1), photo(2)], room);
    expect(accepted.map((f) => f.name)).toEqual(['p1.jpg']);
  });
});

describe('photo required for every catch (FR-8)', () => {
  it('P-F1 a catch needs a photo; a video alone is not enough', () => {
    expect(hasPhoto([])).toBe(false);
    expect(hasPhoto([video(1)])).toBe(false);
    expect(hasPhoto([video(1), photo(1)])).toBe(true);
  });
});

describe('compression sizes (FR-44)', () => {
  it('C-F1 photos are scaled to 1600 px on the long side, keeping their shape', () => {
    expect(fitWithin(4000, 3000)).toEqual({ width: 1600, height: 1200 });
    expect(fitWithin(1200, 900)).toEqual({ width: 1200, height: 900 });
  });

  it('C-F2 videos are made 720p with even sides, portrait or landscape; smaller ones are left alone', () => {
    expect(videoTargetSize(1920, 1080)).toEqual({ width: 1280, height: 720 });
    expect(videoTargetSize(1080, 1920)).toEqual({ width: 720, height: 1280 });
    expect(videoTargetSize(1280, 720)).toBeNull();
  });
});

describe('"Still fishing?" (FR-48)', () => {
  const now = new Date('2026-12-10T12:00:00Z');
  it('S-F1 asks after 12 hours without activity, only while the trip is in progress', () => {
    expect(needsStillFishingPrompt({ endTime: null, lastActivityAt: '2026-12-10T00:30:00Z' }, now)).toBe(false);
    expect(needsStillFishingPrompt({ endTime: null, lastActivityAt: '2026-12-10T00:00:00Z' }, now)).toBe(true);
    expect(needsStillFishingPrompt({ endTime: null, lastActivityAt: '2026-12-10T00:00:00' }, now)).toBe(true);
    expect(needsStillFishingPrompt({ endTime: '09:00:00', lastActivityAt: '2026-12-01T00:00:00Z' }, now)).toBe(false);
    expect(needsStillFishingPrompt({ endTime: null, lastActivityAt: null }, now)).toBe(false);
  });
});
