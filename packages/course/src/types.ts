import type { Feature } from "./plans.ts";
import type { ProjectWorkspace, TestStep, WorkspaceViews } from "@sprocket/lang";

/** What someone browsing for a course can pick. */
export const COURSE_TOPICS = {
  basics: "Basics",
  apps: "Apps",
  games: "Games",
  skills: "Engineering",
  ai: "AI and data",
  computers: "Computer science",
} as const;
export type CourseTopic = keyof typeof COURSE_TOPICS;

export interface Course {
  id: string;
  title: string;
  emoji: string;
  topic: CourseTopic;
  summary: string;
  /** Who it's for: it finishes a sentence that starts with "For". */
  audience: string;
  /** Courses to finish first. Nothing stops someone who skips them. */
  after?: string[];
  /** "soon" shows without lessons, and "hidden" doesn't show. */
  status: "open" | "soon" | "hidden";
  /** A plan feature its lessons need (ADR 0049); the server won't serve or grade them without it. */
  requires?: Feature;
  units: Unit[];
}

export interface Unit {
  id: string;
  title: string;
  summary: string;
  lessons: LessonOutline[];
}

export const LESSON_KINDS = {
  lesson: "Lesson",
  practice: "Practice",
  project: "Project",
  quiz: "Quiz",
} as const;
export type LessonKind = keyof typeof LESSON_KINDS;

export interface LessonOutline {
  id: string;
  title: string;
  summary: string;
  ready?: boolean;
  /** A lesson if left out. Practice is a short task without steps, a project leaves most of it to the learner, and a quiz mixes earlier units. */
  kind?: LessonKind;
  /** About how long it takes. */
  minutes?: number;
}

/** One numbered instruction in a lesson. `body` is Markdown; a step needs a body, a video or a question. */
export interface LessonStep {
  title: string;
  body?: string;
  /** An https:// link to a YouTube or Vimeo video, or an .mp4 or .webm file. */
  video?: string;
  question?: LessonQuestion;
  /** Names of the lesson's checks that this step finishes; the step shows them and can run just those. */
  checks?: string[];
}

/** A multiple-choice question. The lesson isn't done until it's answered right, or at all for a prediction. */
export interface LessonQuestion {
  prompt: string;
  choices: string[];
  /** The right choice, from 0. Served lessons leave it out: the server grades them. */
  answer?: number;
  /** Shown once it's answered: why the answer is right. */
  explain?: string;
  /** Asks what will happen. It takes one answer, and a wrong one counts and shows `explain` too. */
  predict?: boolean;
}

/** A behavioral test of the learner's project: it starts the app fresh, then runs its steps. */
export interface LessonCheck {
  name: string;
  description?: string;
  /** Markdown, behind Show Hint once the check fails. Point the way; don't give the answer. */
  hint?: string;
  /** Don't list the steps or the expected value, so a fixed answer can't be written to fit them. */
  hideSteps?: boolean;
  steps: TestStep[];
}

/** A lesson as written in the lessons repository. Learners get `servedLesson` of it. */
export interface Lesson {
  id: string;
  title: string;
  summary?: string;
  /** Where it sits in its course, like "First steps". Shown above the title. */
  group?: string;
  /** The course it belongs to, like "games". */
  course?: string;
  /** The project a learner starts from: what Save writes to a `.sprocket` file, or its `project`. */
  starter: unknown;
  /** A finished project, in the starter's format, that passes every check. */
  solution?: unknown;
  steps: LessonStep[];
  checks: LessonCheck[];
  /** What the learner can do now, shown once every check passes. */
  outcome?: string;
  /** Only these blocks show in the add-block menu (see `WorkspaceOptions.blocks`). Leave it out for every block. */
  blocks?: string[];
  /** Which studio views it shows. Everything shows unless it's set to false. */
  layout?: WorkspaceViews;
  /** Installed extensions that work in the lesson (see `WorkspaceOptions.extensions`). None if left out. */
  extensions?: string[];
  /** The rest of the lesson's workspace, which is named after it and can't be switched away from (ADR 0045). */
  workspace?: LessonWorkspace;
}

/** What a lesson's workspace adds to `layout`, `blocks` and `extensions`. */
export type LessonWorkspace = Pick<
  ProjectWorkspace,
  "panels" | "menus" | "hideCommands" | "settings" | "locked"
>;
