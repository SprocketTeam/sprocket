import type { Project, Scene, SceneNode } from "../model.ts";
import { button, column, label, row } from "../menus.ts";
import { files, fonts } from "../templateAssets.ts";
import {
  addStyles,
  autoload,
  node,
  organize,
  projectOf,
  scene,
  withCode,
  withSounds,
  withStyle,
} from "../templateKit.ts";
import { newId } from "../../id";

const INK = "#2b2430";
const MUTED = "#6d6472";
const PAGE = "#f4f1f5";
const ACCENT = "#6a4a72";
const SOFT = "#e4dbe6";
const RIGHT = "#2e7d52";
const WRONG = "#b0453a";

const art = files("quiz", {
  right: ["mp3", 4432],
  wrong: ["mp3", 10075],
  select: ["mp3", 1297],
});

const QUESTIONS: { text: string; answers: string[]; right: string; why: string }[] = [
  {
    text: "Which ocean is the largest?",
    answers: ["Atlantic", "Indian", "Pacific", "Arctic"],
    right: "Pacific",
    why: "It covers about a third of Earth's surface.",
  },
  {
    text: "Which planet is closest to the Sun?",
    answers: ["Venus", "Mercury", "Mars", "Earth"],
    right: "Mercury",
    why: "It goes around the Sun in 88 days.",
  },
  {
    text: "How many strings does a violin have?",
    answers: ["4", "5", "6"],
    right: "4",
    why: "They're tuned to G, D, A, and E.",
  },
  {
    text: "Which element has the symbol Fe?",
    answers: ["Fluorine", "Lead", "Tin", "Iron"],
    right: "Iron",
    why: "Fe is short for ferrum, the Latin word for iron.",
  },
  {
    text: "What is the capital of Australia?",
    answers: ["Sydney", "Melbourne", "Canberra", "Perth"],
    right: "Canberra",
    why: "It was chosen in 1908, between Sydney and Melbourne.",
  },
  {
    text: "Who painted the Mona Lisa?",
    answers: ["Leonardo da Vinci", "Michelangelo", "Raphael"],
    right: "Leonardo da Vinci",
    why: "It hangs in the Louvre in Paris.",
  },
  {
    text: "To a botanist, a tomato is a fruit.",
    answers: ["True", "False"],
    right: "True",
    why: "It grows from a flower and has seeds inside.",
  },
  {
    text: "How many bones does an adult have?",
    answers: ["186", "206", "226", "246"],
    right: "206",
    why: "Babies have more, and some join together as they grow.",
  },
  {
    text: "Which gas do plants take in to make food?",
    answers: ["Oxygen", "Nitrogen", "Carbon dioxide"],
    right: "Carbon dioxide",
    why: "They use sunlight to turn it and water into sugar.",
  },
  {
    text: "Which country has the most people?",
    answers: ["United States", "India", "China", "Indonesia"],
    right: "India",
    why: "It passed China in 2023.",
  },
];

const TOTAL = QUESTIONS.length;

/** Quiz: a title page, the questions, and the results, with the questions in a script of their own. */
export function quiz(): Project {
  const components = { id: newId(), name: "Components" };
  const sounds = { id: newId(), name: "Sounds" };
  const font = { id: newId(), name: "Fonts" };

  const answer: Scene = {
    ...scene(
      "Answer",
      withCode(
        withStyle(button("Answer", "Answer"), "Answer"),
        `export default class Answer extends Button {
  public answer: string = "Answer";
  public right: boolean = false;
  public picked: boolean = false;
  // Whether the question was answered: the right one turns green, and a wrong pick turns red.
  public answered: boolean = false;

  private start() {
    this.text = this.answer;
    if (this.answered && (this.right || this.picked)) {
      this.background = this.right ? "${RIGHT}" : "${WRONG}";
      this.borderColor = this.background;
      this.color = "#ffffff";
    }
  }
}`,
      ),
    ),
    folder: components.id,
  };

  const page = (root: SceneNode, code: string) =>
    scene(
      root.name,
      withCode(withSounds(root, ["select", art.ref("select"), { volume: 40 }]), code),
      { title: "Quiz", background: PAGE },
    );
  const layout = { maxWidth: 480, gap: 16, paddingX: 20, paddingY: 24 };
  const centered = { horizontalAlign: "center" };
  const heading = (name: string, text: string, level: string, fontSize: number, rest = {}) =>
    node("Heading", name, { text, level, fontSize, fontWeight: "bold", lineHeight: 1.2, ...rest });

  const start = page(
    column(
      "Start",
      [
        column(
          "Intro",
          [
            heading("Title", "Quiz", "1", 56, centered),
            withStyle(label("QuestionCount", `${TOTAL} questions`, centered), "Note"),
          ],
          { gap: 4 },
        ),
        button("StartButton", "Start"),
        withStyle(label("BestText", "", centered), "Note"),
      ],
      { ...layout, gap: 28, justify: "center" },
    ),
    `onStart(async () => {
  QuestionCount.text = String(Questions.all.length) + " questions";
  BestText.visible = Stats.best > 0;
  BestText.text = "Best: " + String(Stats.best) + " of " + String(Questions.all.length);
});

StartButton.pressed.listen(() => {
  self.audio.play("select");
  openPage("Quiz");
});`,
  );

  const quiz = scene(
    "Quiz",
    withCode(
      withSounds(
        column(
          "Quiz",
          [
            row(
              "Top",
              [
                node("ProgressBar", "Progress", {
                  value: 0,
                  max: TOTAL,
                  expand: true,
                  height: "10",
                  fillColor: ACCENT,
                  background: SOFT,
                }),
                withStyle(label("Count", `1 of ${TOTAL}`), "Note"),
              ],
              { gap: 14 },
            ),
            withStyle(
              column(
                "Card",
                [
                  heading("Question", "", "2", 24),
                  column("Answers", [], { gap: 10 }),
                  column(
                    "Explanation",
                    [
                      label("Verdict", "", { fontWeight: "bold" }),
                      withStyle(label("Why", ""), "Note"),
                    ],
                    { gap: 2, visible: false },
                  ),
                ],
                { gap: 20 },
              ),
              "Card",
            ),
            button("NextButton", "Next", { visible: false }),
          ],
          layout,
        ),
        ["right", art.ref("right"), { volume: 60 }],
        ["wrong", art.ref("wrong"), { volume: 50 }],
        ["select", art.ref("select"), { volume: 40 }],
      ),
      `let order: number[] = [];
let place: number = 0;
let answered: boolean = false;

/** Every question once, in a new order each time. */
function shuffle(): void {
  let waiting: number[] = [];
  for (const question of Questions.all) {
    waiting.push(waiting.length);
  }
  order = [];
  while (waiting.length > 0) {
    let pick: number = randomInt(0, waiting.length - 1);
    order.push(waiting[pick]);
    waiting.splice(pick, 1);
  }
}

/** One Answer for each of the question's answers, however many it has. */
function showAnswers(picked: string): void {
  let question: Question = Questions.all[order[place]];
  Answers.clear();
  for (const answer of question.answers) {
    spawn(Answer, Answers, {
      answer: answer,
      right: answer === question.right,
      picked: answer === picked,
      answered: answered,
    });
  }
}

function showQuestion(): void {
  let question: Question = Questions.all[order[place]];
  answered = false;
  Progress.max = order.length;
  Progress.value = place;
  Count.text = String(place + 1) + " of " + String(order.length);
  Question.text = question.text;
  showAnswers("");
  Explanation.visible = false;
  NextButton.visible = false;
}

onStart(async () => {
  Stats.score = 0;
  shuffle();
  showQuestion();
});

Answer.pressed.listen((answer: Answer) => {
  if (!answered) {
    let question: Question = Questions.all[order[place]];
    let right: boolean = answer.right;
    answered = true;
    if (right) {
      Stats.score = Stats.score + 1;
    }
    showAnswers(answer.answer);
    self.audio.play(right ? "right" : "wrong");
    Verdict.text = right ? "Correct" : "The answer is " + question.right;
    Verdict.color = right ? "${RIGHT}" : "${WRONG}";
    Why.text = question.why;
    Explanation.visible = true;
    Progress.value = place + 1;
    NextButton.text = place + 1 < order.length ? "Next" : "See Results";
    NextButton.visible = true;
    NextButton.grabFocus();
  }
});

NextButton.pressed.listen(() => {
  self.audio.play("select");
  place = place + 1;
  if (place < order.length) {
    showQuestion();
  } else {
    openPage("Results");
  }
});`,
    ),
    { title: "Quiz", background: PAGE },
  );

  const results = page(
    column(
      "Results",
      [
        withStyle(
          column(
            "ScoreCard",
            [
              withStyle(label("ResultsLabel", "Your score", centered), "Note"),
              heading("ScoreText", `0 of ${TOTAL}`, "1", 48, centered),
              node("ProgressBar", "ScoreBar", {
                value: 0,
                max: TOTAL,
                height: "10",
                fillColor: ACCENT,
                background: SOFT,
              }),
              withStyle(label("BestText", "", centered), "Note"),
            ],
            { gap: 14 },
          ),
          "Card",
        ),
        column(
          "Buttons",
          [button("AgainButton", "Play Again"), withStyle(button("HomeButton", "Home"), "Answer")],
          { gap: 10 },
        ),
      ],
      { ...layout, justify: "center" },
    ),
    `onStart(async () => {
  ScoreText.text = String(Stats.score) + " of " + String(Questions.all.length);
  ScoreBar.max = Questions.all.length;
  ScoreBar.value = Stats.score;
  if (Stats.score > Stats.best) {
    Stats.best = Stats.score;
    BestText.text = "New best";
  } else {
    BestText.text = "Best: " + String(Stats.best) + " of " + String(Questions.all.length);
  }
});

AgainButton.pressed.listen(() => {
  self.audio.play("select");
  openPage("Quiz");
});

HomeButton.pressed.listen(() => {
  self.audio.play("select");
  openPage("Start");
});`,
  );

  return organize(
    addStyles(
      projectOf(
        "app",
        { font: fonts.ref("nunito") },
        {
          main: start.id,
          scenes: [start, quiz, results, answer],
          folders: [components, sounds, font],
          assets: [...art.assets(sounds.id), ...fonts.assets(font.id, ["nunito"])],
          files: [
            autoload(
              "Questions",
              `type Question = {
  text: string;
  answers: string[];
  right: string;
  why: string;
};

// Give a question as many answers as you like. \`right\` is the one that's right.
let all: Question[] = [
${QUESTIONS.map(
  (question) =>
    `  ${JSON.stringify(question)
      .replaceAll(/"(\w+)":/g, " $1: ")
      .replace(/}$/, " }")},`,
).join("\n")}
];`,
            ),
            autoload("Stats", `let score: number = 0;\nlet best: number = 0;`, { best: "" }),
          ],
        },
      ),
      [
        {
          name: "Buttons",
          types: ["Button"],
          props: {
            width: "100%",
            background: ACCENT,
            color: "#ffffff",
            fontSize: 17,
            fontWeight: "bold",
            borderRadius: 12,
            borderWidth: 1,
            borderColor: ACCENT,
            paddingY: 12,
          },
        },
        {
          name: "Answer",
          props: {
            background: "#ffffff",
            color: INK,
            fontWeight: "semibold",
            borderColor: "#d5cad8",
          },
        },
        {
          name: "Card",
          props: { background: "#ffffff", borderRadius: 16, paddingX: 24, paddingY: 24 },
        },
        { name: "Text", types: ["Label", "Heading"], props: { color: INK, fontSize: 16 } },
        { name: "Note", props: { color: MUTED } },
      ],
    ),
  );
}
