import type { Course, Lesson, LessonKind, LessonOutline } from "./types.ts";

/** Lengths are estimates until enough people have finished one. A lesson without a length isn't ready. */
const entry =
  (kind?: LessonKind) =>
  (id: string, title: string, summary: string, minutes?: number): LessonOutline => ({
    id,
    title,
    summary,
    ...(minutes && { ready: true, minutes }),
    ...(kind && { kind }),
  });

const lesson = entry();
const practice = entry("practice");
const project = entry("project");
const quiz = entry("quiz");

export const START: Course = {
  id: "start",
  title: "Start Coding",
  emoji: "🧭",
  topic: "basics",
  summary:
    "Make an app that reacts, remembers, and does the same thing twice without copying: events, variables, and functions.",
  audience: "people new to code, or only used to Scratch",
  status: "open",
  units: [
    {
      id: "first-steps",
      title: "First steps",
      summary: "Nodes, signals, and scripts: make an app that reacts.",
      lessons: [
        lesson(
          "make-it-respond",
          "Make it respond",
          "Listen for a button's signal and change what's on screen.",
          15,
        ),
        lesson(
          "handle-user-input",
          "Handle user input",
          "A signal can carry a value. Greet whoever typed their name.",
          15,
        ),
        lesson("count-presses", "Count the presses", "Remember something between presses.", 20),
        practice("open-or-closed", "Open or closed", "Two buttons change one sign.", 5),
        practice("guest-book", "Guest book", "Welcome each guest, and count them.", 10),
      ],
    },
    {
      id: "variables",
      title: "Variables",
      summary: "Names for values that change, and the types that keep them honest.",
      lessons: [
        lesson("score", "Keep score", "One variable that every event can use.", 25),
        lesson("types", "Numbers aren't text", "Why “3” + 1 is an error here, not 31.", 20),
        practice("two-teams", "Two teams", "Red and Blue share a score, and they shouldn't.", 10),
        practice("coin-jar", "Coin jar", "Add up the amounts that people type.", 10),
      ],
    },
    {
      id: "functions",
      title: "Functions",
      summary: "Stop copy-pasting: name a set of blocks, then run it from anywhere.",
      lessons: [
        lesson("first-function", "Your first function", "Turn repeated blocks into one.", 25),
        practice("thermostat", "Thermostat", "Three buttons, and one way to show the result.", 10),
        practice("snacks-left", "Snacks left", "One more thing to show, in a single edit.", 5),
      ],
    },
    {
      id: "on-your-own",
      title: "On your own",
      summary: "Find a block that no lesson showed you, then see what you remember.",
      lessons: [
        lesson(
          "look-it-up",
          "Look it up",
          "Use the documentation, and ask a question that gets an answer.",
          15,
        ),
        quiz(
          "start-quiz",
          "What you know now",
          "Six questions and two tasks about one small app.",
          20,
        ),
      ],
    },
  ],
};

export const SMALL_PROJECTS: Course = {
  id: "small-projects",
  title: "Small Projects",
  emoji: "🎨",
  topic: "basics",
  summary:
    "Make something small in one sitting, like a toy, a joke, or a tool for one friend, and keep it or throw it away.",
  audience: "anyone who wants to make things for fun",
  after: ["start"],
  status: "open",
  units: [
    {
      id: "toy",
      title: "A toy",
      summary: "It isn't useful, and it's fun to press.",
      lessons: [
        project("toy", "Something to press", "A toy with a secret for people who keep going.", 30),
      ],
    },
    {
      id: "joke",
      title: "A joke",
      summary: "Good timing, in one block.",
      lessons: [project("joke", "Wait for it", "A joke that knows when to pause.", 20)],
    },
    {
      id: "gift",
      title: "A gift",
      summary: "Made for one person.",
      lessons: [project("gift", "Three reasons", "A card that someone presses to read.", 30)],
    },
    {
      id: "tool",
      title: "A tool",
      summary: "For one friend, with one problem.",
      lessons: [
        project(
          "tool",
          "Pick for us",
          "It decides what your friends can't, and survives how they use it.",
          35,
        ),
      ],
    },
    {
      id: "tiny-game",
      title: "A tiny game",
      summary: "A start, an end, and another try.",
      lessons: [
        project("tiny-game", "Ten seconds", "Tap as fast as you can before the time runs out.", 45),
      ],
    },
    {
      id: "your-idea",
      title: "Your own idea",
      summary: "Anything, if it fits in one sentence.",
      lessons: [project("your-idea", "One sentence", "Pick something small, and finish it.", 45)],
    },
  ],
};

export const WEB: Course = {
  id: "web",
  title: "Build an App",
  emoji: "👨‍💻",
  topic: "apps",
  summary:
    "Build Crew, a goal tracker for your friends, from an empty list to data that stays saved. You use lists, records, and classes when Crew needs them.",
  audience: "people who want to make apps that others use",
  after: ["start"],
  status: "open",
  units: [
    {
      id: "data",
      title: "Data",
      summary: "Lists and records: many values, and values with parts.",
      lessons: [
        lesson("lists", "Lists", "A goal list for Crew.", 20),
        lesson("records", "Records", "A Goal with a name and a streak.", 25),
        practice("shopping-list", "Shopping list", "Nothing goes on it twice.", 10),
        practice("price-tags", "Price tags", "Change one record, and leave the others alone.", 10),
      ],
    },
    {
      id: "classes",
      title: "Classes",
      summary: "Objects that keep their own state and their own rules.",
      lessons: [
        lesson("instances", "Many of the same", "A Goal that keeps its own rules.", 30),
        practice("two-lamps", "Two lamps", "One class, and two of them in a room.", 10),
        practice("piggy-bank", "Piggy bank", "Nobody takes out money that isn't there.", 15),
      ],
    },
    {
      id: "crew",
      title: "Everyone's goals",
      summary: "Goals, streaks, and a list that updates.",
      lessons: [
        lesson("crew-list", "A list that keeps up", "Every goal's streak, on screen at once.", 15),
        lesson("once-a-day", "Once a day", "Streaks that count real days.", 20),
        lesson("crew-form", "Whose goal is it?", "A form for your crew, and no blank goals.", 15),
        practice("trip-costs", "Trip costs", "Everyone's costs, added up in one loop.", 10),
        practice(
          "sign-up-sheet",
          "Sign-up sheet",
          "Who's driving, and how many seats are free?",
          10,
        ),
      ],
    },
    {
      id: "storage",
      title: "Saving data",
      summary: "Remember goals after the tab closes.",
      lessons: [
        lesson(
          "crew-save",
          "Remember the crew",
          "Save goals as plain data, and load them when Crew starts.",
          25,
        ),
        practice("welcome-back", "Welcome back", "An app that knows who you are tomorrow.", 15),
      ],
    },
  ],
};

export const GAMES: Course = {
  id: "games",
  title: "Make Games",
  emoji: "🎮",
  topic: "games",
  summary:
    "Sprites that move, what happens when two things touch, and scripts that talk to each other.",
  audience: "people who want to make games",
  after: ["start"],
  status: "open",
  units: [
    {
      id: "collision",
      title: "Collision",
      summary: "Walls, floors, and pickups.",
      lessons: [
        lesson("catch", "Catch the coin", "Colliders, and a signal when two things touch.", 20),
        practice("spikes", "Mind the cactus", "Three lives, and something that takes them.", 10),
        practice("locked-door", "The locked door", "It opens for someone who has the key.", 15),
      ],
    },
    {
      id: "sprites",
      title: "Sprites",
      summary: "Things that move on a canvas.",
      lessons: [
        lesson(
          "script-classes",
          "Your scripts were classes all along",
          "One script on every Sprite, with a public speed each one sets.",
          25,
        ),
        lesson(
          "scripts-talk",
          "Scripts that talk",
          "One script reads another's variable, once it's made public.",
          15,
        ),
        practice("clouds", "Clouds", "Three clouds, one script, and three speeds.", 15),
        practice("fuel-gauge", "Fuel gauge", "Show what the rocket has left.", 10),
      ],
    },
  ],
};

export const READ_AND_FIX: Course = {
  id: "read-and-fix",
  title: "Read and Fix",
  emoji: "🔎",
  topic: "skills",
  summary:
    "An AI wrote it, and it broke. Read code you didn't write, find what's wrong, test it, and make it easier to change.",
  audience: "anyone who wants to trust the code they ship",
  after: ["start"],
  status: "open",
  units: [
    {
      id: "the-ai-broke-it",
      title: "The AI broke it",
      summary:
        "A working app “written by AI” breaks after one small change. Why can't you fix it yet?",
      lessons: [
        lesson(
          "opener",
          "A small change",
          "Watch an app fall apart, and see what you'd need to fix it.",
          15,
        ),
      ],
    },
    {
      id: "save-points",
      title: "Save points",
      summary: "Commits and branches: the git every engineer uses, on your own project.",
      lessons: [
        lesson(
          "commit-and-branch",
          "Commit and branch",
          "Save a version you can go back to, and try an idea without risking it.",
          15,
        ),
      ],
    },
    {
      id: "reading",
      title: "Reading",
      summary: "Find your way around a program that someone else wrote.",
      lessons: [
        lesson(
          "read-first",
          "Read it before you change it",
          "Events first, then the data, then the hard part.",
          25,
        ),
        practice(
          "mystery-words",
          "Mystery words",
          "It works, and nobody remembers what it's for.",
          10,
        ),
      ],
    },
    {
      id: "debugging",
      title: "Debugging",
      summary: "Pause, step, and look inside a running program.",
      lessons: [
        lesson("step", "One step at a time", "Find the line where things go wrong.", 20),
        practice("wrong-average", "The wrong average", "It's right once, and then it isn't.", 10),
        practice("missing-photo", "The missing photo", "Two reports about one list.", 10),
      ],
    },
    {
      id: "bug-reports",
      title: "Bug reports",
      summary: "From “it broke” to exact steps, a cause, and a fix.",
      lessons: [
        lesson(
          "from-a-report",
          "It broke when Cy left",
          "Make it happen, say why, fix it, and write back.",
          25,
        ),
        practice("wrong-code", "The right word", "Three reports, and it works for you.", 10),
      ],
    },
    {
      id: "refactoring",
      title: "Refactoring",
      summary: "Turn copies and numbered variables into something you can change.",
      lessons: [
        lesson("untangle", "Untangle it", "Same behavior, better structure.", 25),
        practice("delivery-fee", "Delivery fee", "Three copies, and three requests.", 15),
        practice("fourth-player", "A fourth player", "An app that was made for exactly three.", 15),
      ],
    },
    {
      id: "testing",
      title: "Testing",
      summary: "Write the checks yourself, like the ones this course runs on you.",
      lessons: [
        lesson("first-test", "Your first test", "Prove it works, and keep it working.", 25),
        practice("ticket-ages", "Ticket ages", "One age pays the wrong price.", 15),
        practice("password-rules", "Password rules", "Write the test first, and see it fail.", 15),
      ],
    },
    {
      id: "old-code",
      title: "Old code",
      summary: "Change something that nobody understands, without breaking it.",
      lessons: [
        lesson(
          "pin-it-down",
          "Write down what it does",
          "Test what a program does today, and then change it.",
          25,
        ),
        practice("one-more-grade", "One more grade", "A new rule, in code with hidden ones.", 15),
      ],
    },
    {
      id: "reviewing",
      title: "Reviewing a change",
      summary: "An AI says that it's done. Read every part before you agree.",
      lessons: [
        lesson(
          "review-a-change",
          "Keep it or undo it",
          "Four parts, and two of them are wrong.",
          25,
        ),
        practice("friend-search", "Friend search", "It works perfectly, once.", 10),
      ],
    },
    {
      id: "fix-it",
      title: "Back to the broken app",
      summary: "Return to the app from the start and fix it for good.",
      lessons: [
        lesson(
          "fix",
          "Fix it for good",
          "One show, one miss: make each new request a single edit.",
          20,
        ),
      ],
    },
    {
      id: "what-you-know",
      title: "What you know now",
      summary: "Everything in this course, on one small machine.",
      lessons: [
        quiz(
          "fix-quiz",
          "The snack machine",
          "Five questions and two tasks about an app you haven't seen.",
          25,
        ),
      ],
    },
  ],
};

export const UNDER_THE_HOOD: Course = {
  id: "under-the-hood",
  title: "Under the Hood",
  emoji: "🔩",
  topic: "computers",
  summary:
    "What a computer does with your code: bits, memory, a CPU you build yourself, and the assembly it runs.",
  audience: "anyone who finished First steps",
  // How Computers Work stays hidden until its lessons exist.
  status: "hidden",
  units: [
    {
      id: "bits",
      title: "Bits",
      summary: "Numbers are switches, on or off.",
      lessons: [
        lesson("binary", "Counting in binary", "Write any number with only 0 and 1."),
        lesson(
          "bit-ops",
          "Bit by bit",
          "Read, set, and clear one bit with bit and, bit or, and shifts.",
        ),
      ],
    },
    {
      id: "memory",
      title: "Memory",
      summary: "A long row of numbered bytes.",
      lessons: [lesson("bytes", "Bytes and addresses", "Store a value, then find it again.")],
    },
    {
      id: "cpu",
      title: "A tiny CPU",
      summary: "Fetch, decode, execute, again.",
      lessons: [lesson("fetch-execute", "Fetch and execute", "Build the loop every CPU runs.")],
    },
    {
      id: "assembly",
      title: "Assembly",
      summary: "Talk to your CPU in its own words.",
      lessons: [
        lesson(
          "first-program",
          "Your first program",
          "Add two numbers, one instruction at a time.",
        ),
      ],
    },
    {
      id: "inside-sprocket",
      title: "Inside Sprocket",
      summary: "How Sprocket runs your blocks.",
      lessons: [
        lesson("interpreter", "The interpreter", "Step through Sprocket running a script."),
      ],
    },
  ],
};

/** Shown as coming soon. They have no lessons yet. */
const SOON: Course[] = [
  {
    id: "ai",
    title: "Build with AI",
    emoji: "🤖",
    topic: "ai",
    summary:
      "Put a model inside your app, give it tools, step through its agent loop, and test what it says.",
    audience: "people who have built an app and want AI in the next one",
    after: ["web"],
    status: "soon",
    units: [],
  },
  {
    id: "data",
    title: "Data",
    emoji: "📊",
    topic: "ai",
    summary: "Collect, clean, and chart real data, and learn when a chart misleads.",
    audience: "anyone with a question that numbers could answer",
    after: ["start"],
    status: "soon",
    units: [],
  },
  {
    id: "security",
    title: "Security",
    emoji: "🔐",
    topic: "skills",
    summary: "See how apps get broken into, on apps made for it, and how to stop it.",
    audience: "people who build apps for others",
    after: ["web"],
    status: "soon",
    units: [],
  },
  {
    id: "cs-principles",
    title: "Computer Science Principles",
    emoji: "🏫",
    topic: "computers",
    summary:
      "A full-year course for a class: programming, data, networks, and what computing does to people.",
    audience: "high school classes and their teachers",
    status: "soon",
    units: [],
  },
];

export const COURSES: Course[] = [
  START,
  SMALL_PROJECTS,
  WEB,
  GAMES,
  READ_AND_FIX,
  ...SOON,
  UNDER_THE_HOOD,
];

export const OUTLINE = COURSES.flatMap((course) =>
  course.units.flatMap((unit) => unit.lessons.map((l) => ({ ...l, course, unit }))),
);

/** Every lesson that people can open, in order. */
export const READY_LESSONS = OUTLINE.filter((l) => l.ready && l.course.status === "open");

export const courseOf = (id: string | undefined) => COURSES.find((course) => course.id === id);

/** A lesson as written. Its title, summary, and place come from the outline. */
export type LessonContent = Omit<Lesson, "title" | "summary" | "group" | "course">;

/** Every ready lesson with its content, placed by the outline. */
export function placeLessons(content: readonly LessonContent[]): Lesson[] {
  const written = new Map(content.map((lesson) => [lesson.id, lesson]));
  return READY_LESSONS.filter((o) => written.has(o.id)).map((o) => ({
    ...written.get(o.id)!,
    title: o.title,
    summary: o.summary,
    group: `${o.course.title} / ${o.unit.title}`,
    course: o.course.id,
  }));
}
