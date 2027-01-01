import { kept } from "../../hot.ts";

interface ScriptFrame {
  ms: number;
  /** How many nodes ran it. */
  nodes: number;
  ran: boolean;
}

interface Frame {
  gap: number;
  step: number;
  scripts: Map<string, ScriptFrame>;
}

export interface ScriptTime {
  id: string;
  nodes: number;
  /** Whether any of its blocks ran in the frames kept. */
  ran: boolean;
  average: number;
  slowest: number;
}

export interface FrameSummary {
  fps: number;
  slowestGap: number;
  slowestStep: number;
  /** Each frame's game step in milliseconds, oldest first. */
  steps: number[];
  scripts: ScriptTime[];
}

export const FRAMES_KEPT = 120;

/** What the last frames took, kept only while something shows it. */
export class FrameTimes {
  private viewers = 0;
  private frames: Frame[] = [];
  private scripts = new Map<string, ScriptFrame>();

  get watched() {
    return this.viewers > 0;
  }

  watch() {
    this.viewers++;
    return () => {
      if (--this.viewers === 0) this.clear();
    };
  }

  clear() {
    this.frames = [];
    this.scripts = new Map();
  }

  script = (id: string, ms: number, ran: boolean, frame: boolean) => {
    const at = this.scripts.get(id) ?? { ms: 0, nodes: 0, ran: false };
    this.scripts.set(id, {
      ms: at.ms + ms,
      nodes: at.nodes + (frame ? 1 : 0),
      ran: at.ran || ran,
    });
  };

  end(gap: number, step: number) {
    if (!this.watched) return;
    this.frames.push({ gap, step, scripts: this.scripts });
    if (this.frames.length > FRAMES_KEPT) this.frames.shift();
    this.scripts = new Map();
  }

  summary(): FrameSummary {
    const { frames } = this;
    const scripts = new Map<string, ScriptTime>();
    for (const frame of frames)
      for (const [id, { ms, nodes, ran }] of frame.scripts) {
        const at = scripts.get(id) ?? { id, nodes: 0, ran: false, average: 0, slowest: 0 };
        scripts.set(id, {
          id,
          nodes: Math.max(at.nodes, nodes),
          ran: at.ran || ran,
          average: at.average + ms / frames.length,
          slowest: Math.max(at.slowest, ms),
        });
      }
    const time = frames.reduce((sum, { gap }) => sum + gap, 0);
    return {
      fps: time ? Math.round((frames.length * 1000) / time) : 0,
      slowestGap: Math.max(0, ...frames.map((f) => f.gap)),
      slowestStep: Math.max(0, ...frames.map((f) => f.step)),
      steps: frames.map((f) => f.step),
      scripts: [...scripts.values()].sort((a, b) => b.average - a.average),
    };
  }
}

export const frameTimes = kept(import.meta.hot, "frameTimes", () => new FrameTimes());
