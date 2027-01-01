import { useRef, useState } from "react";
import { uploadImages } from "../../projects/images.ts";

const taken = new WeakSet<Event>();

/** Keeps files that a panel takes from the window, which opens what's dropped on it. */
export const takeFiles = (e: React.DragEvent) => void taken.add(e.nativeEvent);
export const filesTaken = (e: DragEvent) => taken.has(e);

export const hasFiles = (e: React.DragEvent) => e.dataTransfer.types.includes("Files");

/** Drops from the desktop onto the panel: the outline while a file is over it, and the upload. */
export function useFileDrop(current: string | undefined) {
  const [dropping, setDropping] = useState(false);
  const drags = useRef(0);

  const endFileDrop = () => {
    drags.current = 0;
    setDropping(false);
  };

  const onDragEnter = (e: React.DragEvent) => {
    if (!hasFiles(e)) return;
    drags.current++;
    setDropping(true);
  };

  const onDragLeave = (e: React.DragEvent) => {
    if (!hasFiles(e)) return;
    if (--drags.current <= 0) setDropping(false);
  };

  const onDrop = (e: React.DragEvent) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    takeFiles(e);
    endFileDrop();
    void uploadImages([...e.dataTransfer.files], current);
  };

  return { dropping, endFileDrop, onDragEnter, onDragLeave, onDrop };
}
