import type { Project, PropValue, SceneNode } from "../model.ts";
import { button, column, label, over, row, playKeys } from "../menus.ts";
import { files, fonts } from "../templateAssets.ts";
import {
  addStyles,
  node,
  organize,
  place,
  projectOf,
  scene,
  withCode,
  withModifiers,
  withSounds,
  withStyle,
} from "../templateKit.ts";
import { newId } from "../../id";

const NAVY = "#1b2440";
const BLUE = "#1ea7e1";
const WIDTH = 640;
const HEIGHT = 480;
const BAR = 48;

const art = files("brick-breaker", {
  paddle: ["svg", 3384],
  ball: ["svg", 3118],
  redBrick: ["svg", 1888],
  yellowBrick: ["svg", 1886],
  greenBrick: ["svg", 1886],
  blueBrick: ["svg", 1892],
  purpleBrick: ["svg", 1843],
  arrowKeys: ["svg", 570],
  spaceKey: ["svg", 2146],
  bounce: ["mp3", 10075],
  break: ["mp3", 3492],
  lose: ["mp3", 10075],
  select: ["mp3", 1297],
  win: ["mp3", 21986],
});

const ROWS = (["red", "yellow", "green", "blue", "purple"] as const).map((color, i) => ({
  picture: art.ref(`${color}Brick`),
  points: 50 - i * 10,
}));

const words = (
  name: string,
  text: string,
  x: number,
  y: number,
  size: number,
  rest: Record<string, PropValue> = {},
) => node("Text2D", name, { text, x, y, size, fontWeight: "normal", ...rest });

const control = (name: string, picture: "arrowKeys" | "spaceKey", text: string) =>
  row(`${name}Row`, [
    node("Image", `${name}Key`, { url: art.ref(picture), alt: "", width: "48", height: "48" }),
    withStyle(label(`${name}Text`, text), "Text"),
  ]);

/** Brick Breaker: one scene. The rows of bricks are data, and each brick is a copy of one prefab. */
export function brickBreaker(): Project {
  const prefabs = { id: newId(), name: "Prefabs" };
  const pictures = { id: newId(), name: "Pictures" };
  const sounds = { id: newId(), name: "Sounds" };
  const font = { id: newId(), name: "Fonts" };
  const prefab = (root: SceneNode) => ({ ...scene(root.name, root), folder: prefabs.id });

  const brick = prefab(
    withCode(
      withModifiers(
        node("Sprite", "Brick", {
          size: 58,
          image: art.ref("redBrick"),
          "collider.width": 58,
          "collider.height": 29,
          "collider.solid": true,
        }),
        "Collider",
      ),
      `export default class Brick extends Sprite {
  public left: number = 0;
  public top: number = 0;
  public points: number = 10;
  public picture: ImageAsset = "${art.ref("redBrick")}";

  private start() {
    this.position.x = this.left;
    this.position.y = this.top;
    this.image = this.picture;
  }

  @on(Brick.bumped)
  private onBumped(other: string) {
    // Ball2 breaks bricks too, so there can be more than one ball.
    if (other.includes("Ball")) {
      this.remove();
    }
  }
}`,
    ),
  );

  const life = prefab(node("Sprite", "Life", { image: art.ref("ball"), size: 20 }));

  const ball = withCode(
    withSounds(
      withModifiers(
        node("Sprite", "Ball", {
          x: WIDTH / 2,
          y: 427,
          image: art.ref("ball"),
          size: 22,
          "collider.shape": "circle",
          "collider.width": 22,
          "collider.height": 22,
          "physics.edges": "bounce",
        }),
        "Collider",
        "Physics",
      ),
      ["bounce", art.ref("bounce"), { volume: 50 }],
      ["break", art.ref("break"), { volume: 60, overlap: true }],
      ["lose", art.ref("lose"), { volume: 60 }],
    ),
    `export default class Ball extends Sprite {
  public speed: number = 340;
  private moving: boolean = false;
  private resting: boolean = false;
  // Goes up with every brick, until the game ends.
  private extra: number = 0;

  private update(delta: number) {
    if (!Game.playing) {
      this.moving = false;
      this.resting = false;
      this.extra = 0;
      this.physics.velocity.x = 0;
      this.physics.velocity.y = 0;
      return;
    }
    if (!this.moving) {
      this.resting = true;
      this.position.x = Paddle.position.x;
      this.position.y = Paddle.position.y - 23;
      return;
    }
    // Keeps the ball from bouncing sideways forever.
    if (Math.abs(this.physics.velocity.y) < 70) {
      this.physics.velocity.y = this.physics.velocity.y < 0 ? -70 : 70;
    }
  }

  @onKey("Space")
  private onSpace() {
    // The press that starts the game doesn't launch it too.
    if (this.resting) {
      this.resting = false;
      this.moving = true;
      this.physics.velocity.x = randomInt(-140, 140);
      this.physics.velocity.y = -(this.speed + this.extra);
    }
  }

  @on(Ball.bumped)
  private onBumped(other: string) {
    if (!this.moving) {
      return;
    }
    if (other === "Paddle") {
      // Where it lands on the paddle picks the angle it leaves at.
      let side: number = (this.position.x - Paddle.position.x) / 62;
      side = Math.max(-0.85, Math.min(0.85, side));
      this.physics.velocity.x = side * (this.speed + this.extra);
      this.physics.velocity.y = -Math.sqrt(1 - side * side) * (this.speed + this.extra);
      this.audio.play("bounce");
    } else if (isPrefabOf(other, Brick)) {
      this.audio.play("break");
      this.extra = Math.min(this.extra + 3, 120);
    }
  }

  @on(Ball.hitEdge)
  private onHitEdge(edge: string) {
    if (edge === "bottom" && this.moving) {
      this.moving = false;
      this.audio.play("lose");
      Game.lives = Game.lives - 1;
    }
  }
}`,
  );

  const paddle = withCode(
    withModifiers(
      node("Sprite", "Paddle", {
        x: WIDTH / 2,
        y: 450,
        image: art.ref("paddle"),
        size: 104,
        "collider.width": 104,
        "collider.height": 24,
        "collider.solid": true,
      }),
      "Collider",
    ),
    `export default class Paddle extends Sprite {
  public speed: number = 520;

  private update(delta: number) {
    if (!Game.playing) {
      return;
    }
    if (isKeyDown("ArrowLeft") || isKeyDown("A")) {
      this.position.x = this.position.x - this.speed * delta;
    }
    if (isKeyDown("ArrowRight") || isKeyDown("D")) {
      this.position.x = this.position.x + this.speed * delta;
    }
    this.position.x = Math.max(52, Math.min(screenWidth() - 52, this.position.x));
  }
}`,
  );

  const bricks = withCode(
    node("Group2D", "Bricks", { x: 50, y: 92 }),
    `type Row = {
  picture: ImageAsset;
  points: number;
};

export default class Bricks extends Group2D {
  public columns: number = 10;
  // One row of bricks for each of these, from the top.
  private rows: Row[] = [
${ROWS.map((r) => `    { picture: "${r.picture}", points: ${r.points} },`).join("\n")}
  ];

  // Turned off to lay them all again.
  public laid: boolean = false;

  private update(delta: number) {
    if (!this.laid) {
      this.laid = true;
      this.lay();
    }
  }

  private lay(): void {
    Game.bricks = this.rows.length * this.columns;
    this.clear();
    let y: number = 0;
    for (const row of this.rows) {
      let x: number = 0;
      for (let i = 0; i < this.columns; i++) {
        spawn(Brick, this, { left: x, top: y, picture: row.picture, points: row.points });
        x = x + 60;
      }
      y = y + 31;
    }
  }
}`,
  );

  // Hidden in the editor, so it isn't in the way there.
  const message = withCode(
    withSounds(
      over(
        node("Center", "Message", { visible: false, background: "#0a0f1fb3" }, [
          withStyle(
            column(
              "MessageBox",
              [
                withStyle(
                  label("MessageTitle", "Brick Breaker", { horizontalAlign: "center" }),
                  "Title",
                ),
                column(
                  "Controls",
                  [
                    control("Move", "arrowKeys", "Move the paddle"),
                    control("Launch", "spaceKey", "Launch the ball"),
                  ],
                  { gap: 4 },
                ),
                withStyle(
                  label("FinalScore", "Score: 0", { visible: false, horizontalAlign: "center" }),
                  "Text",
                ),
                withStyle(button("PlayButton", "Play"), "Buttons"),
              ],
              { gap: 24 },
            ),
            "Box",
          ),
        ]),
        "fill",
      ),
      ["select", art.ref("select"), { volume: 60 }],
      ["win", art.ref("win"), { volume: 60 }],
    ),
    `export default class Message extends Center {
  private over: boolean = false;
${playKeys("PlayButton")}

  private async start() {
    this.visible = true;
    await this.waitForKeys();
  }

  private async update(delta: number) {
    if (Game.playing && (Game.lives === 0 || Game.bricks === 0)) {
      Game.playing = false;
      this.over = true;
      MessageTitle.text = Game.bricks === 0 ? "You Win" : "Game Over";
      Controls.visible = false;
      FinalScore.text = "Score: " + String(Game.score);
      FinalScore.visible = true;
      PlayButton.text = "Play Again";
      this.visible = true;
      if (Game.bricks === 0) {
        this.audio.play("win");
      }
      await this.waitForKeys();
    }
  }

  private play(): void {
    if (Game.playing) {
      return;
    }
    this.audio.play("select");
    this.visible = false;
    if (this.over) {
      this.over = false;
      Game.score = 0;
      Game.lives = 3;
      Bricks.laid = false;
    }
    Game.playing = true;
  }

  @on(PlayButton.pressed)
  private onPlay() {
    this.play();
  }
}`,
  );

  const game = scene(
    "Game",
    withCode(
      node("Group2D", "Game", {}, [
        message,
        withCode(
          node("Group2D", "HUD", {}, [
            words("Score", "Score: 0", 20, BAR / 2, 24, { anchor: "left" }),
            words("LivesLabel", "Lives", WIDTH - 96, BAR / 2, 24, { anchor: "right" }),
            node(
              "Group2D",
              "Lives",
              { x: WIDTH - 78, y: BAR / 2 },
              [1, 2, 3].map((spot) => place(life, `Life${spot}`, { x: (spot - 1) * 26 })),
            ),
            withModifiers(
              node("Shape2D", "TopBar", {
                width: WIDTH,
                height: BAR,
                anchor: "top-left",
                color: "#10172c",
                "collider.solid": true,
              }),
              "Collider",
            ),
          ]),
          `export default class HUD extends Group2D {
  private update(delta: number) {
    Score.text = "Score: " + String(Game.score);
    Life1.visible = Game.lives >= 1;
    Life2.visible = Game.lives >= 2;
    Life3.visible = Game.lives >= 3;
  }
}`,
        ),
        ball,
        paddle,
        bricks,
      ]),
      `export default class Game extends Group2D {
  public score: number = 0;
  public lives: number = 3;
  public bricks: number = 0;
  public playing: boolean = false;

  @on(Brick.bumped)
  private onBrickBumped(brick: Brick, other: string) {
    if (other.includes("Ball")) {
      this.score = this.score + brick.points;
      this.bricks = this.bricks - 1;
    }
  }
}`,
    ),
    { background: NAVY },
  );

  return organize(
    addStyles(
      projectOf(
        "game",
        { width: WIDTH, height: HEIGHT, font: fonts.ref("lilitaOne") },
        {
          scenes: [game, brick, life],
          folders: [prefabs, pictures, sounds, font],
          assets: [
            ...art.assets(pictures.id, [
              "paddle",
              "ball",
              "redBrick",
              "yellowBrick",
              "greenBrick",
              "blueBrick",
              "purpleBrick",
              "arrowKeys",
              "spaceKey",
            ]),
            ...art.assets(sounds.id, ["bounce", "break", "lose", "select", "win"]),
            ...fonts.assets(font.id, ["lilitaOne"]),
          ],
        },
      ),
      [
        {
          name: "Box",
          props: {
            width: "360",
            background: "#2c3b6b",
            borderRadius: 20,
            borderWidth: 3,
            borderColor: "#ffffff",
            paddingX: 32,
            paddingY: 30,
          },
        },
        {
          name: "Title",
          types: ["Label"],
          props: { color: "#ffffff", fontSize: 44, fontWeight: "normal" },
        },
        {
          name: "Text",
          types: ["Label"],
          props: { color: "#ffffff", fontSize: 22, fontWeight: "normal" },
        },
        {
          name: "Buttons",
          types: ["Button"],
          props: {
            width: "100%",
            background: BLUE,
            color: "#ffffff",
            fontSize: 24,
            fontWeight: "normal",
            borderRadius: 12,
            paddingX: 20,
            paddingY: 10,
          },
        },
      ],
    ),
  );
}
