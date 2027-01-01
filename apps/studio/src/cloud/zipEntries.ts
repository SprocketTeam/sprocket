import { strFromU8 } from "fflate";

type Bytes = Uint8Array<ArrayBuffer>;

/** One file in a zip, still packed. */
export interface ZipEntry {
  name: string;
  rawName: Bytes;
  /** Its flags, method, time, check, and sizes, as both of its headers store them. */
  about: Bytes;
  data: Bytes;
}

const LOCAL = 0x04034b50;
const CENTRAL = 0x02014b50;
const END = 0x06054b50;
const UTF8_NAME = 0x800;
const ENCRYPTED = 0x1;
const ABOUT = 20;

const view = (bytes: Bytes) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

function endOf(bytes: DataView): number {
  const last = bytes.byteLength - 22;
  for (let at = last; at >= 0 && at > last - 0x10000; at--)
    if (bytes.getUint32(at, true) === END) return at;
  throw new Error("It isn't a zip file.");
}

/** The files in a zip, without unpacking or copying them. The last one with a name counts. */
export function zipEntries(zip: Bytes): ZipEntry[] {
  const bytes = view(zip);
  const end = endOf(bytes);
  const count = bytes.getUint16(end + 10, true);
  const entries = new Map<string, ZipEntry>();
  let at = bytes.getUint32(end + 16, true);
  for (let i = 0; i < count; i++) {
    if (bytes.getUint32(at, true) !== CENTRAL) throw new Error("Its list of files is damaged.");
    const flags = bytes.getUint16(at + 8, true);
    const method = bytes.getUint16(at + 10, true);
    const size = bytes.getUint32(at + 20, true);
    const nameSize = bytes.getUint16(at + 28, true);
    const local = bytes.getUint32(at + 42, true);
    if (flags & ENCRYPTED || (method !== 0 && method !== 8))
      throw new Error("It's packed in a way Sprocket can't read.");
    if (bytes.getUint32(local, true) !== LOCAL) throw new Error("One of its files is damaged.");
    const start =
      local + 30 + bytes.getUint16(local + 26, true) + bytes.getUint16(local + 28, true);
    if (start + size > zip.length) throw new Error("One of its files is cut off.");
    const rawName = zip.subarray(at + 46, at + 46 + nameSize);
    const about = zip.slice(at + 8, at + 8 + ABOUT);
    // The sizes come before the data here, and never after it.
    view(about).setUint16(0, flags & UTF8_NAME, true);
    const name = strFromU8(rawName, !(flags & UTF8_NAME));
    entries.set(name, { name, rawName, about, data: zip.subarray(start, start + size) });
    at += 46 + nameSize + bytes.getUint16(at + 30, true) + bytes.getUint16(at + 32, true);
  }
  return [...entries.values()];
}

const VERSION = 20;

/** A zip of these files, in parts that share the memory of the files' own bytes. */
export function writeZip(entries: ZipEntry[]): Bytes[] {
  const parts: Bytes[] = [];
  const list: Bytes[] = [];
  let at = 0;
  for (const { rawName, about, data } of entries) {
    const local = new Uint8Array(30);
    view(local).setUint32(0, LOCAL, true);
    view(local).setUint16(4, VERSION, true);
    local.set(about, 6);
    view(local).setUint16(26, rawName.length, true);

    const central = new Uint8Array(46);
    view(central).setUint32(0, CENTRAL, true);
    view(central).setUint16(4, VERSION, true);
    view(central).setUint16(6, VERSION, true);
    central.set(about, 8);
    view(central).setUint16(28, rawName.length, true);
    view(central).setUint32(42, at, true);

    parts.push(local, rawName, data);
    list.push(central, rawName);
    at += local.length + rawName.length + data.length;
  }
  const end = new Uint8Array(22);
  view(end).setUint32(0, END, true);
  view(end).setUint16(8, entries.length, true);
  view(end).setUint16(10, entries.length, true);
  view(end).setUint32(
    12,
    list.reduce((sum, part) => sum + part.length, 0),
    true,
  );
  view(end).setUint32(16, at, true);
  return [...parts, ...list, end];
}
