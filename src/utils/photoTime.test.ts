import { describe, expect, it } from 'vitest';
import { catchPhotoDuringTrip, readPhotoTakenAt, takenDuringTrip } from './photoTime';

/** A tiny JPEG whose EXIF says it was taken at `date` ("YYYY:MM:DD HH:MM:SS"). */
function jpegWithExif(date: string, littleEndian: boolean): Blob {
  const tiff = new DataView(new ArrayBuffer(8 + 2 + 12 + 4 + 2 + 12 + 4 + 20));
  const le = littleEndian;
  tiff.setUint16(0, le ? 0x4949 : 0x4d4d);
  tiff.setUint16(2, 42, le);
  tiff.setUint32(4, 8, le); // IFD0 at 8
  // IFD0: one entry, the pointer to the Exif IFD.
  tiff.setUint16(8, 1, le);
  tiff.setUint16(10, 0x8769, le);
  tiff.setUint16(12, 4, le);
  tiff.setUint32(14, 1, le);
  tiff.setUint32(18, 26, le); // Exif IFD at 26
  tiff.setUint32(22, 0, le);
  // Exif IFD: DateTimeOriginal, ASCII, 20 bytes at 44.
  tiff.setUint16(26, 1, le);
  tiff.setUint16(28, 0x9003, le);
  tiff.setUint16(30, 2, le);
  tiff.setUint32(32, 20, le);
  tiff.setUint32(36, 44, le);
  tiff.setUint32(40, 0, le);
  for (let i = 0; i < 19; i++) tiff.setUint8(44 + i, date.charCodeAt(i));

  const app1Size = 2 + 6 + tiff.byteLength;
  const head = new Uint8Array([0xff, 0xd8, 0xff, 0xe1, app1Size >> 8, app1Size & 0xff, 0x45, 0x78, 0x69, 0x66, 0, 0]);
  const tail = new Uint8Array([0xff, 0xda, 0, 2, 0xff, 0xd9]);
  return new Blob([head, new Uint8Array(tiff.buffer), tail], { type: 'image/jpeg' });
}

describe('readPhotoTakenAt', () => {
  it('B-F1 reads the date a camera saved in a JPEG (both byte orders)', async () => {
    expect(await readPhotoTakenAt(jpegWithExif('2026:12:05 06:41:09', true))).toBe('2026-12-05T06:41:09');
    expect(await readPhotoTakenAt(jpegWithExif('2026:12:05 06:41:09', false))).toBe('2026-12-05T06:41:09');
  });

  it('B-F2 gives null for a photo without a date, or not a JPEG', async () => {
    expect(await readPhotoTakenAt(new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xda, 0, 2])]))).toBeNull();
    expect(await readPhotoTakenAt(new Blob(['not a photo']))).toBeNull();
    expect(await readPhotoTakenAt(jpegWithExif('0000:00:00 00:00:00', true))).toBeNull();
  });
});

describe('takenDuringTrip', () => {
  const morning = { tripDate: '2026-12-05', endDate: null, startTime: '05:30:00', endTime: '09:30:00' };

  it('B-F3 is true inside the trip, with an hour of slack either side', () => {
    expect(takenDuringTrip('2026-12-05T07:00:00', morning)).toBe(true);
    expect(takenDuringTrip('2026-12-05T04:45:00', morning)).toBe(true);
    expect(takenDuringTrip('2026-12-05T10:15:00', morning)).toBe(true);
    expect(takenDuringTrip('2026-12-05T11:00:00', morning)).toBe(false);
    expect(takenDuringTrip('2026-12-04T07:00:00', morning)).toBe(false);
    expect(takenDuringTrip(null, morning)).toBe(false);
  });

  it('B-F4 follows a night session into the next morning, and a multi-day trip to its last day', () => {
    const night = { tripDate: '2026-12-05', endDate: null, startTime: '22:00:00', endTime: '04:00:00' };
    expect(takenDuringTrip('2026-12-06T02:10:00', night)).toBe(true);
    const camping = { tripDate: '2026-12-05', endDate: '2026-12-07', startTime: '08:00:00', endTime: '15:00:00' };
    expect(takenDuringTrip('2026-12-06T23:00:00', camping)).toBe(true);
    expect(takenDuringTrip('2026-12-07T17:00:00', camping)).toBe(false);
  });

  it('B-F5 runs until now while still fishing', () => {
    const ongoing = { tripDate: '2026-12-05', endDate: null, startTime: '05:30:00', endTime: null };
    const now = new Date(2026, 11, 5, 9, 0);
    expect(takenDuringTrip('2026-12-05T08:50:00', ongoing, now)).toBe(true);
    expect(takenDuringTrip('2026-12-05T12:00:00', ongoing, now)).toBe(false);
  });

  it('B-F6 ignores videos and photos with no time', () => {
    const media = [
      { mediaType: 'Video', takenAt: '2026-12-05T07:00:00' },
      { mediaType: 'Image', takenAt: null },
    ];
    expect(catchPhotoDuringTrip(media, morning)).toBe(false);
    expect(catchPhotoDuringTrip([...media, { mediaType: 'Image', takenAt: '2026-12-05T06:00:00' }], morning)).toBe(true);
  });
});
