import { useEffect, useState, useSyncExternalStore } from "react";
import { acquireAssetUrl, releaseAssetUrl } from "../project/assets.ts";
import { useStudio } from "../project/store.ts";

let current: { key: string; audio: HTMLAudioElement; workspace: string; id: string } | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

export function stopSound() {
  if (!current) return;
  const { audio, workspace, id } = current;
  current = null;
  audio.pause();
  releaseAssetUrl(workspace, id);
  emit();
}

/** Plays one sound; any other preview stops first. */
export async function playSound(workspace: string, id: string) {
  stopSound();
  const key = `${workspace}/${id}`;
  const url = await acquireAssetUrl(workspace, id);
  if (!url) {
    releaseAssetUrl(workspace, id);
    return;
  }
  stopSound();
  const audio = new Audio(url);
  current = { key, audio, workspace, id };
  audio.onended = () => {
    if (current?.audio === audio) stopSound();
  };
  emit();
  audio.play().catch(() => {
    if (current?.audio === audio) stopSound();
  });
}

export function useSoundPlaying(id: string | undefined) {
  const workspace = useStudio((s) => s.workspace);
  const key = id && `${workspace}/${id}`;
  const playing = useSyncExternalStore(
    subscribe,
    () => !!key && current?.key === key,
    () => false,
  );
  // Stops with the tile.
  useEffect(
    () => () => {
      if (key && current?.key === key) stopSound();
    },
    [key],
  );
  return playing;
}

export function formatDuration(seconds: number) {
  const s = Math.round(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

const durations = new Map<string, number | null>();

/** A sound's length in seconds once its metadata loads; undefined until then. */
export function useSoundDuration(id: string): number | undefined {
  const workspace = useStudio((s) => s.workspace);
  const key = `${workspace}/${id}`;
  const [loaded, setLoaded] = useState<{ key: string; seconds: number | null }>();
  useEffect(() => {
    const known = durations.get(key);
    if (known !== undefined) {
      setLoaded({ key, seconds: known });
      return;
    }
    let live = true;
    const audio = new Audio();
    audio.preload = "metadata";
    const done = (seconds: number | null) => {
      durations.set(key, seconds);
      if (live) setLoaded({ key, seconds });
      audio.src = "";
      releaseAssetUrl(workspace, id);
    };
    audio.onloadedmetadata = () => done(Number.isFinite(audio.duration) ? audio.duration : null);
    audio.onerror = () => done(null);
    void acquireAssetUrl(workspace, id).then((url) => {
      if (url) audio.src = url;
      else done(null);
    });
    return () => {
      live = false;
    };
  }, [workspace, id, key]);
  return loaded?.key === key ? (loaded.seconds ?? undefined) : undefined;
}
