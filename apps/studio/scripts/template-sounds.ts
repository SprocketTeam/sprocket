import { templatesDir } from "../../../scripts/templates/pack.ts";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Makes the templates' sound effects and two music loops: `vpx scripts/template-sounds.ts`.
// The loops need ffmpeg. It prints the sizes `templateAssets.ts` lists.

const RATE = 22050;
const OUT = join(templatesDir, "sounds");

type Wave = (phase: number) => number;
const sine: Wave = (p) => Math.sin(p * Math.PI * 2);
const square: Wave = (p) => (p % 1 < 0.5 ? 0.6 : -0.6);
const pulse: Wave = (p) => (p % 1 < 0.25 ? 0.6 : -0.6);
const triangle: Wave = (p) => 1 - 4 * Math.abs(((p + 0.25) % 1) - 0.5);
let seed = 7;
const noise = () => {
  seed = (seed * 16807) % 2147483647;
  return (seed / 2147483647) * 2 - 1;
};

class Track {
  data: Float32Array;
  constructor(seconds: number) {
    this.data = new Float32Array(Math.ceil(seconds * RATE));
  }
  /** One note, sliding from `from` to `to` hertz and fading out. */
  tone(at: number, length: number, from: number, to: number, volume: number, wave: Wave = sine) {
    let phase = 0;
    const count = Math.floor(length * RATE);
    for (let i = 0; i < count; i++) {
      const t = i / count;
      phase += (from * (to / from) ** t) / RATE;
      const fade = Math.min(1, i / 60) * (1 - t) ** 1.6;
      const place = Math.floor(at * RATE) + i;
      if (place < this.data.length) this.data[place]! += wave(phase) * volume * fade;
    }
    return this;
  }
  /** Filtered noise: `soft` near 1 is a dull thud, near 0 is a hiss. */
  hiss(at: number, length: number, volume: number, soft: number) {
    let last = 0;
    const count = Math.floor(length * RATE);
    for (let i = 0; i < count; i++) {
      last = last * soft + noise() * (1 - soft);
      const place = Math.floor(at * RATE) + i;
      if (place < this.data.length)
        this.data[place]! += last * volume * (1 - i / count) ** 2 * (1 + soft * 3);
    }
    return this;
  }
  wav() {
    const bytes = Buffer.alloc(44 + this.data.length * 2);
    bytes.write("RIFF", 0);
    bytes.writeUInt32LE(36 + this.data.length * 2, 4);
    bytes.write("WAVEfmt ", 8);
    bytes.writeUInt32LE(16, 16);
    bytes.writeUInt16LE(1, 20);
    bytes.writeUInt16LE(1, 22);
    bytes.writeUInt32LE(RATE, 24);
    bytes.writeUInt32LE(RATE * 2, 28);
    bytes.writeUInt16LE(2, 32);
    bytes.writeUInt16LE(16, 34);
    bytes.write("data", 36);
    bytes.writeUInt32LE(this.data.length * 2, 40);
    this.data.forEach((s, i) =>
      bytes.writeInt16LE(Math.round(Math.max(-1, Math.min(1, s)) * 32000), 44 + i * 2),
    );
    return bytes;
  }
}

const effects: Record<string, Track> = {
  bat: new Track(0.12).tone(0, 0.1, 220, 330, 0.5, triangle).hiss(0, 0.03, 0.3, 0.6),
  crunch: new Track(0.16).hiss(0, 0.05, 0.7, 0.3).hiss(0.05, 0.1, 0.5, 0.5),
  register: new Track(0.6)
    .hiss(0, 0.05, 0.4, 0.2)
    .tone(0.05, 0.5, 1568, 1568, 0.3)
    .tone(0.05, 0.4, 2093, 2093, 0.25),
  splat: new Track(0.35).hiss(0, 0.3, 0.6, 0.85).tone(0, 0.25, 260, 70, 0.4),
  ignite: new Track(0.6).hiss(0, 0.55, 0.6, 0.75).tone(0.04, 0.4, 180, 520, 0.18, triangle),
  pixelJump: new Track(0.18).tone(0, 0.17, 240, 620, 0.35, pulse),
  pixelHurt: new Track(0.4)
    .tone(0, 0.18, 330, 160, 0.4, square)
    .tone(0.16, 0.22, 200, 80, 0.4, square),
  doorOpen: new Track(0.9)
    .tone(0, 0.2, 262, 262, 0.3, pulse)
    .tone(0.14, 0.2, 330, 330, 0.3, pulse)
    .tone(0.28, 0.2, 392, 392, 0.3, pulse)
    .tone(0.42, 0.45, 523, 523, 0.35, pulse),
  zap: new Track(0.16).tone(0, 0.15, 1300, 280, 0.3, triangle).hiss(0, 0.03, 0.2, 0.1),
  clank: new Track(0.35)
    .hiss(0, 0.05, 0.6, 0.3)
    .tone(0, 0.3, 523, 510, 0.25, triangle)
    .tone(0, 0.2, 1387, 1370, 0.18),
  boom: new Track(0.7).hiss(0, 0.65, 0.9, 0.9).tone(0, 0.5, 120, 40, 0.5),
  collect: new Track(0.24)
    .tone(0, 0.1, 660, 660, 0.3, triangle)
    .tone(0.08, 0.15, 990, 990, 0.3, triangle),
  alarm: new Track(0.7)
    .tone(0, 0.3, 440, 330, 0.35, square)
    .tone(0.32, 0.35, 440, 330, 0.35, square),
  bell: new Track(1.8)
    .tone(0, 1.7, 880, 880, 0.35)
    .tone(0, 1.2, 1762, 1760, 0.16)
    .tone(0, 0.7, 2644, 2640, 0.08),
  correct: new Track(0.4)
    .tone(0, 0.2, 523, 523, 0.35, triangle)
    .tone(0.1, 0.28, 784, 784, 0.35, triangle),
  wrong: new Track(0.4).tone(0, 0.36, 196, 131, 0.4, triangle),
  glow: new Track(0.5).tone(0, 0.45, 1047, 1319, 0.22).tone(0.07, 0.4, 1568, 1976, 0.16),
};

const hertz = (note: number) => 440 * 2 ** ((note - 69) / 12);

// Eight bars of A minor pentatonic, slow and echoing.
function emberCave() {
  const beat = 60 / 72;
  const track = new Track(beat * 32);
  const bass = [45, 45, 41, 41, 43, 43, 40, 40];
  const tune = [69, 0, 72, 76, 0, 74, 72, 0, 69, 0, 67, 64, 0, 67, 69, 0];
  bass.forEach((n, bar) => {
    track.tone(bar * 4 * beat, beat * 3.6, hertz(n), hertz(n), 0.22, triangle);
    [0, 7, 12, 15].forEach((up, i) =>
      track.tone(
        (bar * 4 + i) * beat,
        beat * 1.5,
        hertz(n + 12 + up),
        hertz(n + 12 + up),
        0.07,
        triangle,
      ),
    );
  });
  for (let bar = 0; bar < 2; bar++)
    tune.forEach((n, i) => {
      if (!n) return;
      const at = (bar * 16 + i) * beat;
      track.tone(at, beat * 1.4, hertz(n), hertz(n), 0.12, pulse);
      track.tone(at + beat * 0.75, beat, hertz(n), hertz(n), 0.04, pulse);
    });
  return track;
}

// Eight bars of a walking bass, brushes and a vibraphone, for floating about at work.
function nightShift() {
  const beat = 60 / 104;
  const track = new Track(beat * 32);
  const chords = [
    [38, 53, 57, 60, 64],
    [43, 53, 59, 62, 64],
    [36, 52, 55, 59, 62],
    [45, 52, 55, 60, 64],
  ];
  for (let bar = 0; bar < 8; bar++) {
    const [root, ...tones] = chords[bar % 4]! as [number, ...number[]];
    [0, 7, 10, 12].forEach((up, i) =>
      track.tone(
        (bar * 4 + i) * beat,
        beat * 0.9,
        hertz(root + up - (i === 2 ? 1 : 0)),
        hertz(root + up - (i === 2 ? 1 : 0)),
        0.3,
        triangle,
      ),
    );
    for (let i = 0; i < 4; i++) {
      track.hiss((bar * 4 + i) * beat, 0.07, i % 2 ? 0.16 : 0.08, 0.15);
      if (i % 2) track.hiss((bar * 4 + i + 0.66) * beat, 0.05, 0.08, 0.1);
    }
    const hits = bar % 2 ? [0.66, 1.66, 3] : [1, 2.66];
    for (const at of hits)
      for (const n of tones)
        track.tone((bar * 4 + at) * beat, beat * 1.6, hertz(n), hertz(n), 0.06);
    const lead = [76, 79, 74, 72, 71, 74, 67, 69];
    track.tone(
      (bar * 4 + (bar % 2 ? 0 : 0.66)) * beat,
      beat * 2,
      hertz(lead[bar]!),
      hertz(lead[bar]!),
      0.12,
    );
  }
  return track;
}

/** Firefly Frenzy: a kalimba tune at 92 beats a minute, over crickets. */
function meadow() {
  const beat = 60 / 92;
  const track = new Track(beat * 32);
  const chords = [
    [41, 65, 69, 72, 76],
    [38, 62, 69, 72, 77],
    [46, 65, 70, 74, 77],
    [48, 64, 70, 72, 79],
  ];
  const plucks = [0, 0.5, 1, 1.75, 2.5, 3, 3.5];
  for (let bar = 0; bar < 8; bar++) {
    const [root, ...tones] = chords[bar % 4]! as [number, ...number[]];
    const start = bar * 4 * beat;
    track.tone(start, beat * 3.2, hertz(root), hertz(root), 0.26, triangle);
    track.tone(start + 2.5 * beat, beat * 1.4, hertz(root + 7), hertz(root + 7), 0.16, triangle);
    plucks.forEach((at, i) => {
      const note = hertz(tones[(i * 3 + bar) % 4]! + (i === 4 && bar % 2 ? 12 : 0));
      track.tone(start + at * beat, beat * 1.7, note, note, 0.2);
      track.tone(start + at * beat, 0.08, note * 3, note * 3, 0.06);
    });
    for (const at of [0.2, 1.7, 3.1])
      for (let chirp = 0; chirp < 4; chirp++)
        track.tone(start + at * beat + chirp * 0.045, 0.035, 4300, 4100, 0.035);
  }
  return track;
}

for (const [name, track] of Object.entries(effects)) {
  const wav = track.wav();
  writeFileSync(join(OUT, `${name}.wav`), wav);
  console.log(`  ${name}: ${wav.length},`);
}
const temp = mkdtempSync(join(tmpdir(), "sounds-"));
for (const [name, track] of Object.entries({
  emberCave: emberCave(),
  nightShift: nightShift(),
  meadow: meadow(),
})) {
  const raw = join(temp, `${name}.wav`);
  writeFileSync(raw, track.wav());
  execFileSync("ffmpeg", ["-v", "error", "-y", "-i", raw, "-b:a", "64k", join(OUT, `${name}.mp3`)]);
}
