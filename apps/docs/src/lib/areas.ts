export interface Area {
  title: string;
  description: string;
  href: string;
  icon: AreaIcon;
  links: { title: string; href: string }[];
}

export type AreaIcon =
  | "support"
  | "studio"
  | "language"
  | "build"
  | "extensions"
  | "academy"
  | "development";

/** The home page's areas, in the sidebar's order (`content/docs/meta.json`). */
export const AREAS: Area[] = [
  {
    title: "Support",
    description: "Your account, saving, and sharing.",
    href: "/support",
    icon: "support",
    links: [
      { title: "Signing in", href: "/support/sign-in" },
      { title: "Saving and Sprocket Cloud", href: "/support/cloud" },
      { title: "Sharing", href: "/support/sharing" },
      { title: "Plans", href: "/support/plans" },
      { title: "Organizations", href: "/support/organizations" },
    ],
  },
  {
    title: "Studio",
    description: "The editor, running and debugging, and publishing.",
    href: "/get-started",
    icon: "studio",
    links: [
      { title: "Quick start", href: "/get-started/quick-start" },
      { title: "Editing", href: "/studio" },
      { title: "Running and debugging", href: "/studio-tools" },
      { title: "Source Control", href: "/studio-tools/source-control" },
      { title: "Desktop app", href: "/desktop" },
    ],
  },
  {
    title: "Language",
    description: "The same program as blocks and as TypeScript.",
    href: "/language",
    icon: "language",
    links: [
      { title: "Values and types", href: "/language/values-and-types" },
      { title: "Control flow", href: "/language/control-flow" },
      { title: "Functions", href: "/language/functions" },
      { title: "Signals", href: "/language/signals" },
      { title: "Built-in blocks", href: "/language/builtins" },
    ],
  },
  {
    title: "Games and apps",
    description: "Scenes, nodes, and what you build with them.",
    href: "/scenes",
    icon: "build",
    links: [
      { title: "Making games", href: "/games" },
      { title: "Building apps", href: "/apps" },
      { title: "Prefabs and components", href: "/scenes/prefabs" },
      { title: "Styles", href: "/apps/styles" },
      { title: "Networking", href: "/games/networking" },
    ],
  },
  {
    title: "Extensions and API",
    description: "Add blocks, panels, and themes to the studio.",
    href: "/extensions",
    icon: "extensions",
    links: [
      { title: "Your first extension", href: "/extensions/first-extension" },
      { title: "Permissions and the sandbox", href: "/extensions/permissions" },
      { title: "Publishing", href: "/extensions/publishing" },
      { title: "API reference", href: "/api" },
    ],
  },
  {
    title: "Academy and lessons",
    description: "Sprocket's courses, and lessons for a class.",
    href: "/academy",
    icon: "academy",
    links: [
      { title: "How a lesson works", href: "/academy/lessons" },
      { title: "Courses", href: "/academy/courses" },
      { title: "Lessons for a class", href: "/lessons" },
      { title: "Lesson format", href: "/lessons/format" },
    ],
  },
];

export const QUESTIONS = [
  { title: "Why don't I have a feature?", href: "/support/missing-features" },
  { title: "Where are my projects saved?", href: "/support/cloud#where-your-projects-are" },
  { title: "Who can open a project I share?", href: "/support/sharing#choose-who-can-open-it" },
  { title: "I forgot my password", href: "/support/security#forgot-your-password" },
  { title: "How do I report something?", href: "/support/comments#report-a-project" },
  { title: "How do I work on Sprocket itself?", href: "/development" },
  { title: "How do I delete my account?", href: "/support/account#delete-your-account" },
];
