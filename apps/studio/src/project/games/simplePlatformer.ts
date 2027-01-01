import type { Project, PropValue, SceneNode } from "../model.ts";
import { button, column, label, over, playKeys } from "../menus.ts";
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

const TILE = 18;
const WIDTH = 360;
const HEIGHT = 216;
const DARK = "#2f3a52";

const art = files("simple-platformer", {
  player1: ["png", 254],
  player2: ["png", 249],
  enemy1: ["png", 199],
  enemy2: ["png", 197],
  enemyFlat: ["png", 182],
  coin1: ["png", 161],
  coin2: ["png", 146],
  spikes: ["png", 176],
  flag1: ["png", 199],
  flag2: ["png", 198],
  flagPole: ["png", 129],
  platformLeft: ["png", 184],
  platformMiddle: ["png", 162],
  platformRight: ["png", 189],
  groundLeft: ["png", 345],
  groundMiddle: ["png", 364],
  groundRight: ["png", 392],
  tree: ["png", 196],
  bush: ["png", 169],
  mushroom: ["png", 202],
  background: ["png", 834],
  jump: ["mp3", 6313],
  coin: ["mp3", 4432],
  hurt: ["mp3", 10075],
  stomp: ["mp3", 5999],
  select: ["mp3", 1297],
  win: ["mp3", 21986],
  music: ["mp3", 594589],
});
const SOUNDS = ["jump", "coin", "hurt", "stomp", "select", "win", "music"] as const;

// # ground, down to the bottom, = platform, P player, F flag, E enemy, o coin, ^ spikes, t tree, b bush, m mushroom.
const LEVEL = [
  "..........................................................................................",
  "..........................................................................................",
  "..........................................................................................",
  "........................................oooo..............................................",
  "........................................====......................ooo.....................",
  "..........oooo....oo..............................................===.....................",
  "..........====..............oooo......E......b.....oooo.......ooo.........................",
  "....................................##########................===.........................",
  "t.P..b.......m.t.....b.E.....^^..m..............t...^^.E....b...........t.E....oooo..bF.t.",
  "##################..##############............###############.........####################",
  "..........................................................................................",
  "..........................................................................................",
];
/** How far each enemy walks, in tiles, from the left. */
const WALKS = [3, 5, 3, 4];

const LENGTH = LEVEL[0]!.length * TILE;

/** Where a letter is, with how many of them are in a row. */
const runs = (letter: string) =>
  LEVEL.flatMap((line, y) =>
    [...line.matchAll(new RegExp(`(?:${letter})+`, "g"))].map((m) => ({
      x: m.index * TILE,
      y: y * TILE,
      width: m[0].length * TILE,
    })),
  ).sort((a, b) => a.x - b.x);
const spots = (letter: string) =>
  runs(letter).flatMap((r) =>
    Array.from({ length: r.width / TILE }, (_, i) => ({ x: r.x + i * TILE + TILE / 2, y: r.y })),
  );

const words = (
  name: string,
  text: string,
  x: number,
  y: number,
  size: number,
  rest: Record<string, PropValue> = {},
) => node("Text2D", name, { text, x, y, size, fontWeight: "normal", ...rest });

const picture = (name: string, image: string, size: number, rest: Record<string, PropValue> = {}) =>
  node("Sprite", name, { image, size, smoothing: false, ...rest });

const frames = (name: string, images: string[], fps: number) =>
  node("Animation", name, { frames: images, fps });

const tiles = (
  name: string,
  image: string,
  width: number,
  height: number,
  rest: Record<string, PropValue> = {},
  children: SceneNode[] = [],
) =>
  node(
    "Shape2D",
    name,
    {
      width,
      height,
      image,
      anchor: "top-left",
      color: "#00000000",
      smoothing: false,
      ...rest,
    },
    children,
  );

/** Solid ground or a platform: a middle that repeats, and an edge at each side. */
const solid = (kind: "ground" | "platform", at: ReturnType<typeof runs>[number], i: number) => {
  const name = `${kind === "ground" ? "Ground" : "Platform"}${i + 1}`;
  const height = kind === "ground" ? TILE * 5 : TILE;
  return withModifiers(
    tiles(
      name,
      art.ref(`${kind}Middle`),
      at.width,
      height,
      { x: at.x, y: at.y, "collider.solid": true },
      [
        tiles(`${name}Left`, art.ref(`${kind}Left`), TILE, height),
        tiles(`${name}Right`, art.ref(`${kind}Right`), TILE, height, { x: at.width - TILE }),
      ],
    ),
    "Collider",
  );
};

/** Simple Platformer: one level, which the map above draws. */
export function simplePlatformer(): Project {
  const prefabs = { id: newId(), name: "Prefabs" };
  const pictures = { id: newId(), name: "Pictures" };
  const sounds = { id: newId(), name: "Sounds" };
  const font = { id: newId(), name: "Fonts" };
  const prefab = (root: SceneNode) => ({ ...scene(root.name, root), folder: prefabs.id });

  const player = prefab(
    withCode(
      withSounds(
        withModifiers(
          {
            ...picture("Player", art.ref("player1"), 24, {
              animation: "idle",
              flipX: true,
              "collider.width": 14,
              "collider.height": 20,
              "collider.y": 2,
              "physics.gravity": 900,
              "physics.bounciness": 0,
              "physics.edges": "none",
            }),
            children: [
              frames("idle", [art.ref("player1")], 1),
              frames("run", [art.ref("player1"), art.ref("player2")], 9),
              frames("jump", [art.ref("player2")], 1),
              node("Camera2D", "Camera", {
                smoothing: 8,
                limitLeft: 0,
                limitTop: 0,
                limitRight: LENGTH,
                limitBottom: HEIGHT,
              }),
            ],
          },
          "Collider",
          "Physics",
        ),
        ["jump", art.ref("jump"), { volume: 35 }],
        ["stomp", art.ref("stomp"), { volume: 70 }],
        ["hurt", art.ref("hurt"), { volume: 60 }],
      ),
      `export default class Player extends Sprite {
  public speed: number = 115;
  public jumpSpeed: number = 340;
  private startX: number = 0;
  private startY: number = 0;
  private sinceGround: number = 0;
  private sincePress: number = 1;
  private wasJumping: boolean = false;
  private hurt: boolean = false;
  // The level reads this to tell a stomp from a bump.
  public falling: boolean = false;
  // The level sets this when you win.
  public stopped: boolean = false;

  private start() {
    this.startX = this.position.x;
    this.startY = this.position.y;
  }

  private async update(delta: number) {
    if (this.hurt) {
      return;
    }
    if (this.stopped) {
      this.physics.velocity.x = 0;
      this.animation = "idle";
      return;
    }
    let direction: number = 0;
    if (isKeyDown("ArrowLeft") || isKeyDown("A")) {
      direction = direction - 1;
    }
    if (isKeyDown("ArrowRight") || isKeyDown("D")) {
      direction = direction + 1;
    }
    this.physics.velocity.x = direction * this.speed;
    if (direction !== 0) {
      this.flipX = direction > 0;
    }
    this.position.x = Math.max(8, Math.min(${LENGTH - 8}, this.position.x));

    // A jump still counts just after leaving a ledge, and just before landing.
    this.sinceGround = this.physics.onGround ? 0 : this.sinceGround + delta;
    let jumping: boolean = isKeyDown("Space") || isKeyDown("ArrowUp") || isKeyDown("W");
    this.sincePress = jumping && !this.wasJumping ? 0 : this.sincePress + delta;
    if (this.sincePress < 0.1 && this.sinceGround < 0.09) {
      this.physics.velocity.y = -this.jumpSpeed;
      this.sincePress = 1;
      this.sinceGround = 1;
      this.audio.play("jump");
    }
    // Letting go early makes a small jump.
    if (!jumping && this.wasJumping && this.physics.velocity.y < -120) {
      this.physics.velocity.y = -120;
    }
    this.wasJumping = jumping;
    this.falling = !this.physics.onGround && this.physics.velocity.y > 0;

    if (!this.physics.onGround) {
      this.animation = "jump";
    } else {
      this.animation = direction === 0 ? "idle" : "run";
    }
    if (this.position.y > screenHeight() + 24) {
      await this.goBack();
    }
  }

  /** Back to the start of the level. */
  private async goBack(): Promise<void> {
    this.hurt = true;
    this.audio.play("hurt");
    this.physics.gravity = 0;
    this.physics.velocity.x = 0;
    this.physics.velocity.y = 0;
    await tween(this, { opacity: 0 }, 0.4, "easeIn");
    this.position.x = this.startX;
    this.position.y = this.startY;
    this.physics.gravity = 900;
    this.opacity = 1;
    this.hurt = false;
  }

  @on(Player.touched)
  private async onTouched(other: string) {
    if (this.hurt || this.stopped) {
      return;
    }
    if (isPrefabOf(other, Enemy) && this.falling) {
      this.audio.play("stomp");
      this.physics.velocity.y = -220;
    } else if (isPrefabOf(other, Enemy) || isPrefabOf(other, Spikes)) {
      await this.goBack();
    }
  }
}`,
    ),
  );

  const enemy = prefab(
    withCode(
      withModifiers(
        {
          ...picture("Enemy", art.ref("enemy1"), 24, {
            animation: "walk",
            "collider.width": 14,
            "collider.height": 11,
            "collider.y": 6,
          }),
          children: [
            frames("walk", [art.ref("enemy1"), art.ref("enemy2")], 6),
            frames("flat", [art.ref("enemyFlat")], 1),
          ],
        },
        "Collider",
      ),
      `export default class Enemy extends Sprite {
  public distance: number = 72;
  public speed: number = 30;
  // The level sets this when the player lands on it.
  public stomped: boolean = false;
  private startX: number = 0;
  private direction: number = 1;

  private start() {
    this.startX = this.position.x;
  }

  private async update(delta: number) {
    if (this.stomped) {
      this.animation = "flat";
      await wait(0.25);
      this.visible = false;
      return;
    }
    this.position.x = this.position.x + this.direction * this.speed * delta;
    if (this.position.x > this.startX + this.distance) {
      this.direction = -1;
    }
    if (this.position.x < this.startX) {
      this.direction = 1;
    }
    this.flipX = this.direction > 0;
  }
}`,
    ),
  );

  const coin = prefab(
    withCode(
      withSounds(
        withModifiers(
          {
            ...picture("Coin", art.ref("coin1"), TILE, {
              animation: "spin",
              "collider.width": 14,
              "collider.height": 14,
            }),
            children: [frames("spin", [art.ref("coin1"), art.ref("coin2")], 4)],
          },
          "Collider",
        ),
        ["coin", art.ref("coin"), { volume: 40 }],
      ),
      `export default class Coin extends Sprite {
  @on(Coin.touched)
  private onTouched(other: string) {
    if (isPrefabOf(other, Player)) {
      this.audio.play("coin");
      this.visible = false;
    }
  }
}`,
    ),
  );

  const spikes = prefab(
    withModifiers(
      tiles("Spikes", art.ref("spikes"), TILE * 2, TILE, {
        "collider.y": 5,
        "collider.height": 8,
      }),
      "Collider",
    ),
  );

  const flag = spots("F")[0]!;
  const start = spots("P")[0]!;
  const group = (name: string, children: SceneNode[]) => node("Group2D", name, {}, children);
  const scenery = (letter: string, name: "Tree" | "Bush" | "Mushroom") =>
    spots(letter).map((at, i) =>
      picture(`${name}${i + 1}`, art.ref(name.toLowerCase() as "tree"), TILE, {
        x: at.x,
        y: at.y + TILE / 2,
      }),
    );

  const level = scene(
    "Level",
    withCode(
      withSounds(
        node("Node", "Level", {}, [
          // Hidden in the editor, so it isn't in the way there.
          withCode(
            withSounds(
              over(
                node("Center", "WinMenu", { visible: false, background: "#1c2438b3" }, [
                  withStyle(
                    column(
                      "WinBox",
                      [
                        withStyle(
                          label("WinTitle", "You Win", { horizontalAlign: "center" }),
                          "Title",
                        ),
                        withStyle(
                          label("WinCoins", "Coins: 0", { horizontalAlign: "center" }),
                          "Text",
                        ),
                        withStyle(button("PlayAgainButton", "Play Again"), "Buttons"),
                      ],
                      { gap: 10 },
                    ),
                    "Box",
                  ),
                ]),
                "fill",
              ),
              ["win", art.ref("win"), { volume: 60 }],
              ["select", art.ref("select"), { volume: 60 }],
            ),
            `export default class WinMenu extends Center {
${playKeys("PlayAgainButton")}

  private async update(delta: number) {
    if (Level.won && !this.visible) {
      WinCoins.text = "Coins: " + String(Level.coins);
      this.visible = true;
      this.audio.play("win");
      await this.waitForKeys();
    }
  }

  private play(): void {
    if (Level.won) {
      this.audio.play("select");
      loadScene("Level");
    }
  }

  @on(PlayAgainButton.pressed)
  private onPlayAgain() {
    this.play();
  }
}`,
          ),
          withCode(
            node("Group2D", "HUD", { scroll: 0, layer: "Foreground" }, [
              picture("CoinIcon", art.ref("coin1"), TILE, { x: 16, y: 16 }),
              words("CoinCount", "0", 28, 16, 16, {
                anchor: "left",
                color: DARK,
              }),
            ]),
            `export default class HUD extends Group2D {
  private update(delta: number) {
    CoinCount.text = String(Level.coins);
  }
}`,
          ),
          place(player, "Player", { x: start.x, y: start.y + 6 }),
          group(
            "Enemies",
            spots("E").map((at, i) => ({
              ...place(enemy, `Enemy${i + 1}`, { x: at.x, y: at.y + 6 }),
              fields: { [enemy.root!.scripts![0]!]: { distance: WALKS[i]! * TILE } },
            })),
          ),
          group(
            "Coins",
            spots("o").map((at, i) => place(coin, `Coin${i + 1}`, { x: at.x, y: at.y + TILE / 2 })),
          ),
          withCode(
            withModifiers(
              {
                ...picture("Flag", art.ref("flag1"), TILE, {
                  x: flag.x,
                  y: flag.y - TILE / 2,
                  animation: "wave",
                  "collider.width": 10,
                  "collider.height": 34,
                  "collider.y": 9,
                }),
                children: [
                  frames("wave", [art.ref("flag1"), art.ref("flag2")], 4),
                  picture("FlagPole", art.ref("flagPole"), TILE, { y: TILE }),
                ],
              },
              "Collider",
            ),
            `export default class Flag extends Sprite {
  @on(Flag.touched)
  private onTouched(other: string) {
    if (isPrefabOf(other, Player)) {
      Level.won = true;
      Player.stopped = true;
    }
  }
}`,
          ),
          group(
            "SpikePits",
            runs("\\^").map((r, i) => place(spikes, `Spikes${i + 1}`, { x: r.x, y: r.y })),
          ),
          group("Help", [
            words("MoveHelp", "Arrow keys: move", 24, 76, 12, { anchor: "left", color: DARK }),
            words("JumpHelp", "Space: jump", 24, 92, 12, { anchor: "left", color: DARK }),
          ]),
          group(
            "Platforms",
            runs("=").map((r, i) => solid("platform", r, i)),
          ),
          group(
            "Grounds",
            runs("#").map((r, i) => solid("ground", r, i)),
          ),
          group("Scenery", [
            ...scenery("t", "Tree"),
            ...scenery("b", "Bush"),
            ...scenery("m", "Mushroom"),
          ]),
          tiles("Background", art.ref("background"), LENGTH, HEIGHT, {
            layer: "Background",
            scroll: 0.3,
          }),
        ]),
        ["music", art.ref("music"), { volume: 25, bus: "Music", loop: true, autoplay: true }],
      ),
      `export default class Level extends Node {
  public coins: number = 0;
  public won: boolean = false;

  @on(Coin.touched)
  private onCoinTouched(coin: Coin, other: string) {
    if (isPrefabOf(other, Player)) {
      this.coins = this.coins + 1;
    }
  }

  @on(Enemy.touched)
  private onEnemyTouched(enemy: Enemy, other: string) {
    if (isPrefabOf(other, Player) && Player.falling) {
      enemy.stomped = true;
    }
  }
}`,
    ),
    { background: "#dff6f5" },
  );

  return organize(
    addStyles(
      projectOf(
        "game",
        { width: WIDTH, height: HEIGHT, font: fonts.ref("lilitaOne") },
        {
          scenes: [level, player, enemy, coin, spikes],
          folders: [prefabs, pictures, sounds, font],
          assets: [
            ...art.assets(pictures.id).filter((a) => a.type.startsWith("image/")),
            ...art.assets(sounds.id, [...SOUNDS]),
            ...fonts.assets(font.id, ["lilitaOne"]),
          ],
        },
      ),
      [
        {
          name: "Box",
          props: {
            width: "200",
            background: "#ffffff",
            borderRadius: 6,
            borderWidth: 2,
            borderColor: DARK,
            paddingX: 20,
            paddingY: 16,
          },
        },
        {
          name: "Title",
          types: ["Label"],
          props: { color: DARK, fontSize: 30, fontWeight: "normal" },
        },
        {
          name: "Text",
          types: ["Label"],
          props: { color: DARK, fontSize: 16, fontWeight: "normal" },
        },
        {
          name: "Buttons",
          types: ["Button"],
          props: {
            width: "100%",
            background: "#2aa87a",
            color: "#ffffff",
            fontSize: 16,
            fontWeight: "normal",
            borderRadius: 4,
            paddingX: 12,
            paddingY: 5,
          },
        },
      ],
    ),
  );
}
