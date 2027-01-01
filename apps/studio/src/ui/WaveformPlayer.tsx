import { RiPauseFill, RiPlayFill } from "@remixicon/react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@sprocket/ui/chrome/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@sprocket/ui/chrome/dialog";
import { acquireAssetUrl, releaseAssetUrl } from "../project/assets.ts";
import { findAsset } from "../project/assets.ts";
import { useStudio } from "../project/store.ts";
import { formatDuration, stopSound } from "./soundPreview.ts";
import { useKept } from "./useKept.ts";

const BUCKETS = 2048;
const HEIGHT = 96;

interface Peaks {
  min: Float32Array;
  max: Float32Array;
  seconds: number;
}

const peaksCache = new Map<string, Peaks>();
let decoder: AudioContext | undefined;

async function loadPeaks(workspace: string, id: string, url: string): Promise<Peaks> {
  const key = `${workspace}/${id}`;
  const known = peaksCache.get(key);
  if (known) return known;
  const bytes = await (await fetch(url)).arrayBuffer();
  const Ctx = window.AudioContext ?? (window as any).webkitAudioContext;
  decoder ??= new Ctx() as AudioContext;
  const buffer = await new Promise<AudioBuffer>((resolve, reject) =>
    decoder!.decodeAudioData(bytes, resolve, reject),
  );
  const min = new Float32Array(BUCKETS);
  const max = new Float32Array(BUCKETS);
  const size = buffer.length / BUCKETS;
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const data = buffer.getChannelData(c);
    for (let b = 0; b < BUCKETS; b++) {
      const from = Math.floor(b * size);
      const to = Math.max(from + 1, Math.floor((b + 1) * size));
      let lo = min[b]!;
      let hi = max[b]!;
      for (let i = from; i < to && i < data.length; i++) {
        const v = data[i]!;
        if (v < lo) lo = v;
        if (v > hi) hi = v;
      }
      min[b] = lo;
      max[b] = hi;
    }
  }
  const peaks = { min, max, seconds: buffer.duration };
  peaksCache.set(key, peaks);
  return peaks;
}

function draw(canvas: HTMLCanvasElement, peaks: Peaks | undefined, progress: number) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const { width, height } = canvas;
  ctx.clearRect(0, 0, width, height);
  const played = getComputedStyle(canvas.parentElement!).color;
  const rest = getComputedStyle(canvas).color;
  const mid = height / 2;
  if (!peaks) {
    ctx.fillStyle = rest;
    ctx.fillRect(0, mid - 0.5, width, 1);
    return;
  }
  const dpr = window.devicePixelRatio || 1;
  const bar = Math.max(1, Math.round(dpr));
  const step = bar * 2;
  const split = progress * width;
  for (let x = 0; x < width; x += step) {
    const from = Math.floor((x / width) * BUCKETS);
    const to = Math.max(from + 1, Math.floor(((x + step) / width) * BUCKETS));
    let lo = 0;
    let hi = 0;
    for (let i = from; i < to && i < BUCKETS; i++) {
      lo = Math.min(lo, peaks.min[i]!);
      hi = Math.max(hi, peaks.max[i]!);
    }
    const top = mid - hi * mid;
    const bottom = mid - lo * mid;
    ctx.fillStyle = x + bar / 2 <= split ? played : rest;
    ctx.fillRect(x, top, bar, Math.max(bar, bottom - top));
  }
}

export function WaveformPlayer({ id }: { id: string }) {
  const workspace = useStudio((s) => s.workspace);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const peaksRef = useRef<Peaks | undefined>(undefined);
  const progressRef = useRef(0);
  const frameRef = useRef(0);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [failed, setFailed] = useState(false);

  const paint = () => {
    const canvas = canvasRef.current;
    if (canvas) draw(canvas, peaksRef.current, progressRef.current);
  };
  const sync = () => {
    const audio = audioRef.current;
    const total = peaksRef.current?.seconds || audio?.duration || 0;
    if (!audio || !total) return;
    progressRef.current = Math.min(1, audio.currentTime / total);
    setTime(audio.currentTime);
    paint();
  };

  useEffect(() => {
    let live = true;
    stopSound();
    const canvas = canvasRef.current!;
    const fit = () => {
      const dpr = window.devicePixelRatio || 1;
      canvas.width = Math.max(1, Math.round(canvas.clientWidth * dpr));
      canvas.height = Math.round(HEIGHT * dpr);
      paint();
    };
    const observer = new ResizeObserver(fit);
    observer.observe(canvas);
    fit();
    const tick = () => {
      sync();
      frameRef.current = requestAnimationFrame(tick);
    };
    const stopTicking = () => cancelAnimationFrame(frameRef.current);
    void acquireAssetUrl(workspace, id).then(async (url) => {
      if (!url || !live) return;
      const audio = new Audio(url);
      audioRef.current = audio;
      audio.onplay = () => {
        setPlaying(true);
        stopTicking();
        frameRef.current = requestAnimationFrame(tick);
      };
      audio.onpause = () => {
        setPlaying(false);
        stopTicking();
        sync();
      };
      audio.onended = () => {
        audio.currentTime = 0;
        sync();
      };
      try {
        const peaks = await loadPeaks(workspace, id, url);
        if (!live) return;
        peaksRef.current = peaks;
        setDuration(peaks.seconds);
        paint();
      } catch {
        if (live) setFailed(true);
      }
    });
    return () => {
      live = false;
      stopTicking();
      observer.disconnect();
      const audio = audioRef.current;
      if (audio) {
        audio.onplay = audio.onpause = audio.onended = null;
        audio.pause();
        audio.src = "";
      }
      audioRef.current = null;
      releaseAssetUrl(workspace, id);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workspace, id]);

  const toggle = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) void audio.play().catch(() => {});
    else audio.pause();
  };
  const seek = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const audio = audioRef.current;
    const total = peaksRef.current?.seconds || audio?.duration || 0;
    if (!audio || !total) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const at = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    audio.currentTime = at * total;
    sync();
  };

  return (
    <div
      className="flex items-center gap-3 text-primary"
      onKeyDown={(e) => {
        if (e.key !== " ") return;
        e.preventDefault();
        toggle();
      }}
    >
      <Button
        type="button"
        size="icon"
        aria-label={playing ? "Pause" : "Play"}
        className="shrink-0 rounded-full"
        onClick={toggle}
        autoFocus
      >
        {playing ? <RiPauseFill /> : <RiPlayFill />}
      </Button>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <canvas
          ref={canvasRef}
          style={{ height: HEIGHT }}
          className="w-full cursor-pointer touch-none rounded-md bg-muted text-muted-fg"
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            seek(e);
          }}
          onPointerMove={(e) => e.buttons && seek(e)}
        />
        <div className="flex justify-between text-2xs text-muted-fg tabular-nums">
          <span>{failed ? "Can't read this sound" : formatClock(time)}</span>
          <span>{formatClock(duration)}</span>
        </div>
      </div>
    </div>
  );
}

function formatClock(seconds: number) {
  return seconds < 10 && seconds > 0
    ? `${Math.floor(seconds / 60)}:${seconds % 60 < 10 ? "0" : ""}${(seconds % 60).toFixed(1)}`
    : formatDuration(seconds);
}

/** The preview a double-click on a sound opens. */
export function SoundPreviewDialog({ id, onClose }: { id: string | null; onClose: () => void }) {
  const shown = useKept(id);
  const asset = useStudio((s) => (shown ? findAsset(s.project, shown) : undefined));
  return (
    <Dialog open={!!id} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="truncate pr-8">{asset?.name ?? "Sound"}</DialogTitle>
        </DialogHeader>
        {shown && <WaveformPlayer key={shown} id={shown} />}
      </DialogContent>
    </Dialog>
  );
}
