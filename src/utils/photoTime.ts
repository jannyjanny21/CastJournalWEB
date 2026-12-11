import { addDaysToDate, daysBetween, lastTripDay, MAX_TRIP_DAYS, toTimeInput, type TripTiming } from './trip';

/**
 * "Photo taken during this trip" (R-12, pre-defense revision).
 *
 * Before a photo is made smaller (which drops everything saved inside it), the app reads only the
 * date the camera saved in it and sends that with the upload. A photo taken in the app is sent as
 * "camera" and the server uses its own clock. The badge shows when a catch photo's time falls inside
 * the trip, with an hour's slack. The saved date can be edited, so this is a sign, not proof.
 */

/** How a photo's time is sent with its upload. */
export interface PhotoTaken {
  /** Local time from the photo, "YYYY-MM-DDTHH:mm:ss". */
  takenAt?: string;
  /** "camera": taken in the app just now; the server uses the upload time. */
  takenWith?: 'camera';
}

// The time travels with the prepared File object from the picker to the upload.
const taken = new WeakMap<Blob, PhotoTaken>();

export function rememberPhotoTaken(file: Blob, info: PhotoTaken): void {
  if (info.takenAt || info.takenWith) taken.set(file, info);
}

export function photoTakenOf(file: Blob): PhotoTaken | undefined {
  return taken.get(file);
}

/** Minutes of slack either side of the trip, for a clock that's a little off or a photo just before setting out. */
export const PHOTO_SLACK_MINUTES = 60;

const EXIF_DATE = /^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})/;

/**
 * The date and time a JPEG says it was taken (EXIF DateTimeOriginal, else DateTimeDigitized, else
 * DateTime), as "YYYY-MM-DDTHH:mm:ss" local time. Null when the file has none (screenshots, photos
 * passed through chat apps, other formats). Reads only the start of the file.
 */
export async function readPhotoTakenAt(file: Blob): Promise<string | null> {
  try {
    const buf = await file.slice(0, 256 * 1024).arrayBuffer();
    return exifDate(new DataView(buf));
  } catch {
    return null;
  }
}

function exifDate(view: DataView): string | null {
  if (view.byteLength < 4 || view.getUint16(0) !== 0xffd8) return null; // not a JPEG
  let pos = 2;
  while (pos + 4 <= view.byteLength) {
    if (view.getUint8(pos) !== 0xff) return null;
    const marker = view.getUint8(pos + 1);
    const size = view.getUint16(pos + 2);
    if (marker === 0xda || marker === 0xd9) return null; // image data starts: no EXIF before it
    // APP1 "Exif\0\0"
    if (marker === 0xe1 && pos + 10 <= view.byteLength && view.getUint32(pos + 4) === 0x45786966 && view.getUint16(pos + 8) === 0) {
      return fromTiff(view, pos + 10, Math.min(pos + 2 + size, view.byteLength));
    }
    pos += 2 + size;
  }
  return null;
}

function fromTiff(view: DataView, tiff: number, end: number): string | null {
  if (tiff + 8 > end) return null;
  const order = view.getUint16(tiff);
  if (order !== 0x4949 && order !== 0x4d4d) return null;
  const le = order === 0x4949;
  const u16 = (at: number) => view.getUint16(at, le);
  const u32 = (at: number) => view.getUint32(at, le);

  // Every entry of one IFD: tag → where its value is.
  const readIfd = (offset: number) => {
    const entries = new Map<number, { count: number; at: number }>();
    const start = tiff + offset;
    if (offset <= 0 || start + 2 > end) return entries;
    const n = u16(start);
    for (let i = 0; i < n; i++) {
      const e = start + 2 + i * 12;
      if (e + 12 > end) break;
      const count = u32(e + 4);
      // ASCII (type 2) longer than 4 bytes lives at an offset; pointers (type 4) are inline.
      entries.set(u16(e), { count, at: count > 4 && u16(e + 2) === 2 ? tiff + u32(e + 8) : e + 8 });
    }
    return entries;
  };
  const text = (entry?: { count: number; at: number }) => {
    if (!entry || entry.at + entry.count > end) return null;
    let s = '';
    for (let i = 0; i < entry.count; i++) {
      const c = view.getUint8(entry.at + i);
      if (c === 0) break;
      s += String.fromCharCode(c);
    }
    const m = EXIF_DATE.exec(s);
    if (!m || m[1] === '0000') return null;
    return `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}`;
  };

  const ifd0 = readIfd(u32(tiff + 4));
  const exifPointer = ifd0.get(0x8769);
  const exif = exifPointer ? readIfd(u32(exifPointer.at)) : new Map();
  return text(exif.get(0x9003)) ?? text(exif.get(0x9004)) ?? text(ifd0.get(0x0132));
}

/** Minutes from 00:00 on the trip's first day to a local "YYYY-MM-DDTHH:mm(:ss)". */
function minutesFrom(tripDate: string, dateTime: string): number {
  const hm = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  return daysBetween(tripDate, dateTime.slice(0, 10)) * 1440 + hm(dateTime.slice(11, 16));
}

function localNow(now: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}T${p(now.getHours())}:${p(now.getMinutes())}`;
}

/**
 * True when a photo taken at takenAt falls within the trip (± an hour). A trip still in progress
 * runs until now; a trip with no times covers its whole days.
 */
export function takenDuringTrip(takenAt: string | null | undefined, trip: TripTiming, now = new Date()): boolean {
  if (!takenAt || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(takenAt)) return false;
  const start = toTimeInput(trip.startTime);
  const end = toTimeInput(trip.endTime);

  const from = start ? minutesFrom(trip.tripDate, `${trip.tripDate}T${start}`) : 0;
  let to: number;
  if (end) {
    const last = lastTripDay(trip.tripDate, trip.endDate ?? null, start, end);
    to = minutesFrom(trip.tripDate, `${last}T${end}`);
  } else if (start) {
    to = Math.min(minutesFrom(trip.tripDate, localNow(now)), MAX_TRIP_DAYS * 1440); // still fishing
  } else {
    to = minutesFrom(trip.tripDate, `${addDaysToDate(trip.endDate ?? trip.tripDate, 1)}T00:00`);
  }

  const at = minutesFrom(trip.tripDate, takenAt);
  return at >= from - PHOTO_SLACK_MINUTES && at <= to + PHOTO_SLACK_MINUTES;
}

/** True when any photo of the catch was taken during the trip. */
export function catchPhotoDuringTrip(media: { mediaType: string; takenAt?: string | null }[], trip: TripTiming, now = new Date()): boolean {
  return media.some((m) => m.mediaType !== 'Video' && takenDuringTrip(m.takenAt, trip, now));
}
