// A zip with nothing compressed: `.sprocket` files already are. The site has no zip library, and
// the parts stay Blobs, so a browser can keep a big one on disk.

const TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = TABLE[(crc ^ byte) & 0xff]! ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

/** Little-endian numbers, each with its size in bytes. */
function pack(...fields: [value: number, size: 2 | 4][]): Uint8Array<ArrayBuffer> {
  const view = new DataView(new ArrayBuffer(fields.reduce((sum, [, size]) => sum + size, 0)));
  let at = 0;
  for (const [value, size] of fields) {
    if (size === 2) view.setUint16(at, value, true);
    else view.setUint32(at, value, true);
    at += size;
  }
  return new Uint8Array(view.buffer);
}

const UTF8_NAMES = 0x0800;
const LIMIT = 0xffffffff;

export class Zip {
  #parts: BlobPart[] = [];
  #directory: BlobPart[] = [];
  #directorySize = 0;
  #size = 0;
  #names = new Set<string>();

  constructor(private readonly made = new Date()) {}

  /** Adds a file in `folder`, renamed when that name is taken or has characters a disk refuses. */
  async add(folder: string, name: string, ending: string, content: Blob | string) {
    // oxlint-disable-next-line no-control-regex
    const safe = name.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, "").replace(/^\.+|[. ]+$/g, "");
    const base = `${folder}${safe.trim() || "Untitled"}`;
    let path = `${base}${ending}`;
    // Windows and macOS don't tell capitals apart.
    for (let n = 2; this.#names.has(path.toLowerCase()); n++) path = `${base} ${n}${ending}`;
    this.#names.add(path.toLowerCase());

    const blob = new Blob([content]);
    const title = new TextEncoder().encode(path);
    const { made } = this;
    const time = (made.getHours() << 11) | (made.getMinutes() << 5) | (made.getSeconds() >> 1);
    const day = ((made.getFullYear() - 1980) << 9) | ((made.getMonth() + 1) << 5) | made.getDate();
    const shared: [number, 2 | 4][] = [
      [20, 2],
      [UTF8_NAMES, 2],
      [0, 2],
      [time, 2],
      [day, 2],
      [crc32(new Uint8Array(await blob.arrayBuffer())), 4],
      [blob.size, 4],
      [blob.size, 4],
      [title.length, 2],
      [0, 2],
    ];
    const start = this.#size;
    const header = pack([0x04034b50, 4], ...shared);
    this.#parts.push(header, title, blob);
    this.#size += header.length + title.length + blob.size;
    const entry = pack(
      [0x02014b50, 4],
      [20, 2],
      ...shared,
      [0, 2],
      [0, 2],
      [0, 2],
      [0, 4],
      [start, 4],
    );
    this.#directory.push(entry, title);
    this.#directorySize += entry.length + title.length;
    if (this.#size + this.#directorySize > LIMIT || this.#names.size > 0xffff)
      throw new Error("There's too much for one zip file.");
  }

  blob(): Blob {
    const count = this.#names.size;
    const end = pack(
      [0x06054b50, 4],
      [0, 2],
      [0, 2],
      [count, 2],
      [count, 2],
      [this.#directorySize, 4],
      [this.#size, 4],
      [0, 2],
    );
    return new Blob([...this.#parts, ...this.#directory, end], { type: "application/zip" });
  }
}
