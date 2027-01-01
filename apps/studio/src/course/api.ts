import type { Feature, Lesson } from "@sprocket/course";
import type { RepoSnapshot, TestResult } from "@sprocket/lang";

// What Academy and the studio's `/api/academy` routes send each other (ADR 0036).

/** A published lesson in the course list, without its content. */
export interface LessonListing {
  id: string;
  title: string;
  summary?: string;
  group?: string;
  course?: string;
}

export interface AcademyIndex {
  lessons: LessonListing[];
  /** The signed-in learner's finished lessons. */
  done: string[];
  /** What the learner's plan includes, so the course list can say which ones need another. */
  features: Feature[];
}

/** `GET /api/academy`. */
export type AcademyIndexReply = AcademyIndex | { signedOut: true };

export interface GradedAnswer {
  choice: number;
  correct: boolean;
  /** Only once it's right, or once a prediction is made. */
  explain?: string;
}

export interface LessonReply {
  lesson: Lesson;
  version: string;
  /** Answers already given for this version, by step index. */
  answers: Record<number, GradedAnswer>;
  done: boolean;
}

export interface CheckRequest {
  lesson: string;
  version: string;
  project: unknown;
  repo?: RepoSnapshot;
  /** Only these checks, by name. A run of every check is the one that can finish the lesson. */
  checks?: string[];
}

export interface CheckReply {
  /** In the lesson's check order. A hidden check gives only its name and whether it passed. */
  results: TestResult[];
  done: boolean;
}

export interface AnswerRequest {
  lesson: string;
  version: string;
  step: number;
  choice: number;
}

export interface AnswerReply extends GradedAnswer {
  done: boolean;
}

/** The most that one lesson's project can be, as a file (ADR 0118). */
export const LESSON_BYTES = 1_000_000;

/** `GET /api/academy/projects/<lesson>`: someone's project in a lesson (ADR 0118). */
export interface LessonProjectReply {
  /** Whose it is. This device keeps what isn't sent yet under it. */
  user: string;
  /** Null when they have none, and `same` when it's still the version that the request has. */
  saved: { file: string; updatedAt: number } | "same" | null;
  /** The lesson's version now, for the next save. */
  version: string;
  /** The lesson's starter isn't the one that the saved project started from. */
  changed?: boolean;
  /** When they first opened the lesson. */
  startedAt: number | null;
}

export interface SaveLessonRequest {
  /** Whose project it is, so another account that signed in since doesn't get it. */
  user?: string;
  /** The `.sprocket` file in base64. */
  file: string;
  version: string;
  /** The version it was made from, or null for a first save. */
  base: number | null;
  /** Names this save until the server answers. */
  save: string;
}

export interface SaveLessonReply {
  /** The version now. With 409, the other device's, or null when someone started over. */
  updatedAt: number | null;
  error?: string;
}
