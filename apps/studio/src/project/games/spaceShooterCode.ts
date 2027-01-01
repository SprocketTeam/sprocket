import { playKeys } from "../menus.ts";
import { art } from "./spaceShooterArt.ts";

type Picture = Parameters<typeof art.ref>[0];

// The scripts of the Space Shooter template, as the TypeScript view shows them.

export const STATS = `export default class Stats extends Node {
  public static score: number = 0;
  public static best: number = 0;
  // How many enemies are left. An enemy is a prefab, which can't see the scene's nodes.
  public static enemies: number = 0;
}`;

/** `reload` is the seconds between an enemy's shots, or 0 if it doesn't shoot. */
const KINDS: {
  name: string;
  picture: Picture;
  size: number;
  health: number;
  points: number;
  speed: number;
  spin: number;
  sway: number;
  reload: number;
}[] = [
  {
    name: "Small Meteor",
    picture: "smallMeteor",
    size: 42,
    health: 1,
    points: 5,
    speed: 170,
    spin: 90,
    sway: 0,
    reload: 0,
  },
  {
    name: "Big Meteor",
    picture: "bigMeteor",
    size: 92,
    health: 4,
    points: 20,
    speed: 95,
    spin: 30,
    sway: 0,
    reload: 0,
  },
  {
    name: "Green Ship",
    picture: "greenShip",
    size: 64,
    health: 1,
    points: 10,
    speed: 130,
    spin: 0,
    sway: 0,
    reload: 0,
  },
  {
    name: "Blue Ship",
    picture: "blueShip",
    size: 64,
    health: 2,
    points: 20,
    speed: 110,
    spin: 0,
    sway: 130,
    reload: 0,
  },
  {
    name: "Orange Ship",
    picture: "orangeShip",
    size: 70,
    health: 2,
    points: 30,
    speed: 85,
    spin: 0,
    sway: 50,
    reload: 1.8,
  },
  {
    name: "UFO",
    picture: "ufo",
    size: 76,
    health: 6,
    points: 50,
    speed: 65,
    spin: 120,
    sway: 220,
    reload: 1.3,
  },
];

export const ENEMIES = `type Kind = {
  name: string;
  picture: ImageAsset;
  size: number;
  health: number;
  points: number;
  speed: number;
  spin: number;
  sway: number;
  reload: number;
};

export default class Enemies extends Node {
  // Sway is how far it moves from side to side. Reload is the seconds between shots, or 0 for none.
  public static all: Kind[] = [
${KINDS.map(
  (k) =>
    `    { ${Object.entries({ ...k, picture: art.ref(k.picture) })
      .map(([key, value]) => `${key}: ${JSON.stringify(value)}`)
      .join(", ")} },`,
).join("\n")}
  ];
}`;

/** Each wave's groups of enemies: which, how many, and the seconds between them. */
const WAVES: [enemy: string, count: number, gap: number][][] = [
  [
    ["Small Meteor", 5, 0.9],
    ["Green Ship", 5, 0.9],
  ],
  [
    ["Big Meteor", 3, 1.2],
    ["Green Ship", 8, 0.7],
  ],
  [
    ["Blue Ship", 6, 0.9],
    ["Small Meteor", 8, 0.5],
  ],
  [
    ["Green Ship", 6, 0.5],
    ["Orange Ship", 4, 1.4],
    ["Big Meteor", 3, 1],
  ],
  [
    ["Small Meteor", 14, 0.35],
    ["Blue Ship", 8, 0.7],
  ],
  [
    ["Orange Ship", 6, 1.1],
    ["Green Ship", 10, 0.45],
  ],
  [
    ["Big Meteor", 6, 0.7],
    ["UFO", 2, 2.5],
    ["Blue Ship", 8, 0.6],
  ],
  [
    ["Orange Ship", 6, 0.9],
    ["Small Meteor", 12, 0.35],
    ["UFO", 4, 2],
  ],
];

export const WAVE_LIST = `type Group = {
  enemy: string;
  count: number;
  gap: number;
};

type Wave = {
  groups: Group[];
};

export default class Waves extends Node {
  // Gap is the seconds between one enemy and the next.
  public static all: Wave[] = [
${WAVES.map(
  (groups) => `    {
      groups: [
${groups
  .map(([enemy, count, gap]) => `        { enemy: "${enemy}", count: ${count}, gap: ${gap} },`)
  .join("\n")}
      ],
    },`,
).join("\n")}
  ];
}`;

export const BACKGROUND = `export default class Background extends Shape2D {
  public speed: number = 40;

  private update(delta: number) {
    // The picture repeats, so going back up by one screen can't be seen.
    this.position.y = this.position.y + this.speed * delta;
    if (this.position.y >= 0) {
      this.position.y = this.position.y - 540;
    }
  }
}`;

export const PLAYER = `export default class Player extends Sprite {
  public speed: number = 400;
  public reload: number = 0.2;
  public lives: number = 3;
  public shield: boolean = false;
  // Seconds of double shots left.
  private doubleTime: number = 0;
  private reloadLeft: number = 0;
  private safeLeft: number = 0;

  private update(delta: number) {
    if (!Game.playing) {
      return;
    }
    let x: number = 0;
    let y: number = 0;
    if (isKeyDown("ArrowLeft") || isKeyDown("A")) {
      x = x - 1;
    }
    if (isKeyDown("ArrowRight") || isKeyDown("D")) {
      x = x + 1;
    }
    if (isKeyDown("ArrowUp") || isKeyDown("W")) {
      y = y - 1;
    }
    if (isKeyDown("ArrowDown") || isKeyDown("S")) {
      y = y + 1;
    }
    // Moving diagonally isn't faster.
    let step: number = this.speed * delta * (x !== 0 && y !== 0 ? 0.7 : 1);
    this.position.x = Math.max(45, Math.min(screenWidth() - 45, this.position.x + x * step));
    this.position.y = Math.max(90, Math.min(screenHeight() - 30, this.position.y + y * step));
    this.rotation = x * 8;

    this.reloadLeft = this.reloadLeft - delta;
    this.doubleTime = Math.max(0, this.doubleTime - delta);
    if (isKeyDown("Space") && this.reloadLeft <= 0) {
      this.reloadLeft = this.reload;
      this.shoot();
    }

    // While it can't be hit, it blinks and touches nothing.
    this.safeLeft = this.safeLeft - delta;
    this.opacity = this.safeLeft > 0 && Math.floor(this.safeLeft * 10) % 2 === 0 ? 0.3 : 1;
    this.collider.hits = this.safeLeft > 0 ? ["Nothing"] : [];
  }

  private shoot(): void {
    this.audio.play("shoot");
    if (this.doubleTime > 0) {
      spawn(Shot, this.position.x - 24, this.position.y - 30);
      spawn(Shot, this.position.x + 24, this.position.y - 30);
    } else {
      spawn(Shot, this.position.x, this.position.y - 50);
    }
  }

  @on(Player.touched)
  private onTouched(other: string) {
    if (!Game.playing) {
      return;
    }
    if ((isPrefabOf(other, Enemy) || isPrefabOf(other, EnemyShot)) && this.safeLeft <= 0) {
      this.hit();
    }
  }

  @on(PowerUp.touched)
  private onPowerUpTouched(power: PowerUp, other: string) {
    if (other !== "Player" || !Game.playing) {
      return;
    }
    this.audio.play("powerUp");
    if (power.kind === "Shield") {
      this.shield = true;
    } else if (power.kind === "Double shots") {
      this.doubleTime = 10;
    } else {
      this.lives = Math.min(5, this.lives + 1);
    }
  }

  private hit(): void {
    this.safeLeft = 2;
    if (this.shield) {
      this.shield = false;
      this.audio.play("shieldDown");
      return;
    }
    this.audio.play("hurt");
    this.lives = this.lives - 1;
    if (this.lives === 0) {
      Game.playing = false;
      this.visible = false;
      spawn(Explosion, this.position.x, this.position.y, { width: 160 });
    }
  }
}`;

export const SHIELD = `export default class Shield extends Sprite {
  private update(delta: number) {
    this.visible = Player.shield;
  }
}`;

export const SHOT = `export default class Shot extends Sprite {
  public speed: number = 700;

  private update(delta: number) {
    this.position.y = this.position.y - this.speed * delta;
    if (this.position.y < -30) {
      this.remove();
    }
  }

  @on(Shot.touched)
  private onTouched(other: string) {
    if (isPrefabOf(other, Enemy)) {
      this.remove();
    }
  }
}`;

export const ENEMY_SHOT = `export default class EnemyShot extends Sprite {
  public speed: number = 300;

  private update(delta: number) {
    this.position.y = this.position.y + this.speed * delta;
    if (this.position.y > screenHeight() + 30) {
      this.remove();
    }
  }

  @on(EnemyShot.touched)
  private onTouched(other: string) {
    if (other === "Player") {
      this.remove();
    }
  }
}`;

export const ENEMY = `export default class Enemy extends Sprite {
  // One of the names in Enemies.
  public kind: string = "Green Ship";
  // Later waves are faster.
  public faster: number = 1;
  private health: number = 1;
  private points: number = 10;
  private speed: number = 100;
  private spin: number = 0;
  private sway: number = 0;
  private reload: number = 0;
  private reloadLeft: number = 1;
  private startX: number = 0;
  private age: number = 0;

  private start() {
    for (const info of Enemies.all) {
      if (info.name === this.kind) {
        this.image = info.picture;
        this.size = info.size;
        this.collider.width = info.size * 0.8;
        this.collider.height = info.size * 0.8;
        this.health = info.health;
        this.points = info.points;
        this.speed = info.speed * this.faster;
        this.spin = info.spin;
        this.sway = info.sway;
        this.reload = info.reload;
      }
    }
    // Leaves room to sway without going off the screen.
    let room: number = this.sway + 50;
    this.startX = Math.max(room, Math.min(screenWidth() - room, this.position.x));
    this.position.x = this.startX;
  }

  private update(delta: number) {
    this.age = this.age + delta;
    this.position.x = this.startX + Math.sin(this.age * 1.5) * this.sway;
    this.position.y = this.position.y + this.speed * delta;
    this.rotation = this.rotation + this.spin * delta;
    this.opacity = Math.min(1, this.opacity + delta * 4);
    if (this.reload > 0) {
      this.reloadLeft = this.reloadLeft - delta;
      if (this.reloadLeft <= 0) {
        this.reloadLeft = this.reload;
        spawn(EnemyShot, this.position.x, this.position.y + 40);
      }
    }
    if (this.position.y > screenHeight() + 60) {
      Stats.enemies = Stats.enemies - 1;
      this.remove();
    }
  }

  @on(Enemy.touched)
  private onTouched(other: string) {
    if (this.health <= 0) {
      return;
    }
    if (isPrefabOf(other, Shot)) {
      this.health = this.health - 1;
      this.opacity = 0.5;
    } else if (other === "Player") {
      this.health = 0;
    }
    if (this.health <= 0) {
      Stats.score = Stats.score + this.points;
      Stats.enemies = Stats.enemies - 1;
      spawn(Explosion, this.position.x, this.position.y, { width: this.size * 1.4 });
      if (randomInt(1, 100) <= 12) {
        spawn(PowerUp, this.position.x, this.position.y);
      }
      this.remove();
    }
  }
}`;

export const EXPLOSION = `export default class Explosion extends Sprite {
  public width: number = 90;

  private async start() {
    this.audio.play("explode");
    this.rotation = randomInt(0, 359);
    this.size = this.width * 0.4;
    tween(this, { size: this.width }, 0.2, "easeOut");
    await wait(0.1);
    await tween(this, { opacity: 0 }, 0.35, "easeIn");
    // Stays until its sound ends.
    await wait(1);
    this.remove();
  }
}`;

export const POWER_UP = `export default class PowerUp extends Sprite {
  public speed: number = 110;
  public kind: string = "Shield";

  private start() {
    let pick: number = randomInt(1, 10);
    if (pick <= 4) {
      this.kind = "Shield";
      this.image = "${art.ref("shieldPower")}";
    } else if (pick <= 8) {
      this.kind = "Double shots";
      this.image = "${art.ref("doublePower")}";
    } else {
      this.kind = "Extra life";
      this.image = "${art.ref("lifePower")}";
    }
  }

  private update(delta: number) {
    this.position.y = this.position.y + this.speed * delta;
    if (this.position.y > screenHeight() + 30) {
      this.remove();
    }
  }

  @on(PowerUp.touched)
  private onTouched(other: string) {
    if (other === "Player") {
      this.remove();
    }
  }
}`;

export const HUD = `export default class HUD extends Group2D {
  private update(delta: number) {
    ScoreText.text = "Score: " + String(Stats.score);
    WaveText.text = "Wave " + String(Spawner.wave);
    Life1.visible = Player.lives >= 1;
    Life2.visible = Player.lives >= 2;
    Life3.visible = Player.lives >= 3;
    Life4.visible = Player.lives >= 4;
    Life5.visible = Player.lives >= 5;
  }
}`;

export const SPAWNER = `export default class Spawner extends Group2D {
  public wave: number = 1;

  private async start() {
    await wait(0.3);
    while (Game.playing) {
      // After the last wave, they start again, and every enemy is faster.
      let done: number = Math.floor((this.wave - 1) / Waves.all.length);
      let faster: number = 1 + done * 0.3;
      await this.showWave();
      let next: Wave = Waves.all[(this.wave - 1) % Waves.all.length];
      for (const group of next.groups) {
        for (let i = 0; i < group.count; i++) {
          if (Game.playing) {
            Stats.enemies = Stats.enemies + 1;
            spawn(Enemy, randomInt(50, screenWidth() - 50), -50, { kind: group.enemy, faster: faster });
            await wait(group.gap);
          }
        }
      }
      while (Stats.enemies > 0) {
        await wait(0.05);
      }
      if (Game.playing) {
        this.wave = this.wave + 1;
      }
    }
  }

  private async showWave(): Promise<void> {
    WaveTitle.text = "Wave " + String(this.wave);
    await tween(WaveTitle, { opacity: 1 }, 0.3, "easeOut");
    await wait(1);
    await tween(WaveTitle, { opacity: 0 }, 0.3, "easeIn");
  }
}`;

export const GAME = `export default class Game extends Node {
  public playing: boolean = true;

  private start() {
    Stats.score = 0;
    Stats.enemies = 0;
  }
}`;

export const PAUSE_MENU = `export default class PauseMenu extends Center {
  private inOptions: boolean = false;

  private update(delta: number) {
    // Comes back when Options closes.
    if (this.inOptions && !OptionsMenu.visible) {
      this.inOptions = false;
      this.visible = true;
      OptionsButton.grabFocus();
    }
  }

  private async toggle(): Promise<void> {
    if (!Game.playing || this.inOptions) {
      return;
    }
    if (game.paused) {
      game.paused = false;
      this.visible = false;
      return;
    }
    game.paused = true;
    this.visible = true;
    // A held Space would press the button.
    while (isKeyDown("Space")) {
      await wait(0.05);
    }
    ResumeButton.grabFocus();
  }

  @onKey("Escape")
  private async onEscape() {
    await this.toggle();
  }

  @onKey("P")
  private async onP() {
    await this.toggle();
  }

  @on(ResumeButton.pressed)
  private async onResume() {
    this.audio.play("select");
    await this.toggle();
  }

  @on(OptionsButton.pressed)
  private onOptions() {
    this.audio.play("select");
    this.inOptions = true;
    this.visible = false;
    OptionsMenu.visible = true;
  }

  @on(RestartButton.pressed)
  private onRestart() {
    this.audio.play("select");
    game.paused = false;
    loadScene("Game");
  }

  @on(QuitButton.pressed)
  private onQuit() {
    this.audio.play("select");
    game.paused = false;
    loadScene("Menu");
  }
}`;

export const GAME_OVER = `export default class GameOver extends Center {
  private shown: boolean = false;
${playKeys("PlayAgainButton")}

  private async update(delta: number) {
    if (this.shown || Player.lives > 0) {
      return;
    }
    this.shown = true;
    FinalScore.text = "Score: " + String(Stats.score);
    if (Stats.score > Stats.best) {
      Stats.best = Stats.score;
      BestScore.text = "New best";
    } else {
      BestScore.text = "Best: " + String(Stats.best);
    }
    await wait(1);
    this.audio.play("lose");
    this.visible = true;
    await this.waitForKeys();
  }

  private play(): void {
    this.audio.play("select");
    loadScene("Game");
  }

  @on(PlayAgainButton.pressed)
  private onPlayAgain() {
    this.play();
  }

  @on(MenuButton.pressed)
  private onMenu() {
    this.audio.play("select");
    loadScene("Menu");
  }
}`;

export const OPTIONS_MENU = `export default class OptionsMenu extends Center {
  private open: boolean = false;

  private update(delta: number) {
    // Another script shows it. This gets it ready.
    if (this.visible && !this.open) {
      MusicSlider.value = volumeOf("Music");
      SoundsSlider.value = volumeOf("Effects");
      MusicSlider.grabFocus();
    }
    this.open = this.visible;
  }

  @on(MusicSlider.changed)
  private onMusic(value: number) {
    setVolume("Music", value);
  }

  @on(SoundsSlider.changed)
  private onSounds(value: number) {
    setVolume("Effects", value);
  }

  @on(BackButton.pressed)
  private onBack() {
    this.audio.play("select");
    this.visible = false;
  }

  @onKey("Escape")
  private onEscape() {
    this.visible = false;
  }
}`;

export const HOW_TO_PLAY = `export default class HowToPlay extends Center {
  private open: boolean = false;

  private update(delta: number) {
    if (this.visible && !this.open) {
      CloseButton.grabFocus();
    }
    this.open = this.visible;
  }

  @on(CloseButton.pressed)
  private onClose() {
    this.audio.play("select");
    this.visible = false;
  }

  @onKey("Escape")
  private onEscape() {
    this.visible = false;
  }
}`;

export const MENU = `export default class Menu extends Group2D {
${playKeys("PlayButton", "MenuButtons.visible")}

  private async start() {
    BestText.visible = Stats.best > 0;
    BestText.text = "Best: " + String(Stats.best);
    await this.waitForKeys();
  }

  private update(delta: number) {
    // The buttons come back when a popup closes, with the focus where it was.
    let open: boolean = OptionsMenu.visible || HowToPlay.visible;
    if (MenuButtons.visible === open) {
      MenuButtons.visible = !open;
    }
  }

  private play(): void {
    this.audio.play("select");
    loadScene("Game");
  }

  @on(PlayButton.pressed)
  private onPlay() {
    this.play();
  }

  @on(HelpButton.pressed)
  private onHelp() {
    this.audio.play("select");
    HowToPlay.visible = true;
  }

  @on(OptionsButton.pressed)
  private onOptions() {
    this.audio.play("select");
    OptionsMenu.visible = true;
  }
}`;
