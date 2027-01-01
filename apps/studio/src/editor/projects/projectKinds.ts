import {
  RiBrainLine,
  RiCodeBoxLine,
  RiCpuLine,
  RiCupLine,
  RiGamepadLine,
  RiGraduationCapLine,
  RiHtml5Line,
  RiImageAiLine,
  RiLayoutRowLine,
  RiNumbersLine,
  RiBarChartBoxLine,
  RiRobot2Line,
  RiTerminalBoxLine,
  type RemixiconComponentType,
} from "@remixicon/react";
import type { ProjectType } from "../../project/model.ts";

export interface ProjectKind {
  id: string;
  name: string;
  description: string;
  icon: RemixiconComponentType;
  /** The project type it makes; none means it isn't built yet. */
  type?: ProjectType;
}

const ALL_KINDS: { name: string; hidden?: boolean; kinds: ProjectKind[] }[] = [
  {
    name: "Make",
    kinds: [
      {
        id: "app",
        type: "app",
        name: "App",
        description: "Pages, buttons and forms that run as you edit.",
        icon: RiLayoutRowLine,
      },
      {
        id: "game",
        type: "game",
        name: "Game",
        description: "Scenes of sprites on a screen, with collisions and sound.",
        icon: RiGamepadLine,
      },
      {
        id: "workshop",
        name: "Workshop",
        description: "Real files, npm packages, React and Python, set up however you like.",
        icon: RiCodeBoxLine,
      },
      {
        id: "web",
        name: "Web Page",
        description: "HTML and CSS beside a live preview.",
        icon: RiHtml5Line,
      },
    ],
  },
  {
    name: "AI and Machine Learning",
    kinds: [
      {
        id: "train",
        name: "Train a Model",
        description: "Teach a model to tell pictures, sounds or poses apart. Little or no code.",
        icon: RiImageAiLine,
      },
      {
        id: "neural",
        name: "Neural Network",
        description: "Neurons, weights and training built from scratch, one step at a time.",
        icon: RiBrainLine,
      },
      {
        id: "agent",
        name: "AI Assistant",
        description: "Prompts, tools and a model that decides which to use.",
        icon: RiRobot2Line,
      },
      {
        id: "notebook",
        name: "Data Notebook",
        description: "Cells of code and notes with charts and tables.",
        icon: RiBarChartBoxLine,
      },
    ],
  },
  {
    name: "How Computers Work",
    // Until its lessons exist.
    hidden: true,
    kinds: [
      {
        id: "bits",
        name: "Bits and Bytes",
        description: "Binary, logic gates and circuits you wire by hand. No code.",
        icon: RiNumbersLine,
      },
      {
        id: "assembly",
        name: "Assembly",
        description: "A small CPU: registers, memory and one instruction at a time.",
        icon: RiCpuLine,
      },
      {
        id: "c",
        name: "C",
        description: "Pointers, arrays and memory you manage, with every byte in view.",
        icon: RiTerminalBoxLine,
      },
    ],
  },
  {
    name: "AP Computer Science",
    kinds: [
      {
        id: "csp",
        name: "AP CSP",
        description: "The exam's reference language in blocks and text, and the Create task.",
        icon: RiGraduationCapLine,
      },
      {
        id: "csa",
        name: "AP CSA",
        description: "Java classes, arrays and ArrayLists, practiced the way the exam asks.",
        icon: RiCupLine,
      },
    ],
  },
];

/** What New Project lists. Kinds that aren't built yet only show in development. */
export const PROJECT_KINDS = ALL_KINDS.filter((group) => !group.hidden)
  .map(({ name, kinds }) => ({
    name,
    kinds: kinds.filter((kind) => kind.type || import.meta.env.DEV),
  }))
  .filter((group) => group.kinds.length > 0);
