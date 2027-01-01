import { playKeys } from "../menus.ts";
// The Platformer's scripts, as the TypeScript view shows them.

export const STATS = `export default class Stats extends Node {
  public static lives: number = 3;
  public static difficulty: string = "Normal";
  public static coins: number = 0;
  public static level: number = 1;
  // Whether the player is falling. A Slime is a prefab, which can't see the player itself.
  public static falling: boolean = false;
}`;

export const PLAYER = `export default class Player extends Sprite {
  // The boss sets this.
  public bossBeaten: boolean = false;
  private runSpeed: number = 230;
  private groundAcceleration: number = 2400;
  private groundFriction: number = 2800;
  private turnAcceleration: number = 4200;
  private airAcceleration: number = 1500;
  private airFriction: number = 500;
  private jumpSpeed: number = 540;
  private hopSpeed: number = 200;
  private riseGravity: number = 1500;
  private apexGravity: number = 800;
  private fallGravity: number = 2600;
  private maxFallSpeed: number = 760;
  private doubleJumpSpeed: number = 470;
  private airJumps: number = 1;
  private coyoteTime: number = 0.1;
  private jumpBuffer: number = 0.12;
  private stompBounce: number = 430;
  private hurtTime: number = 1.4;
  private coyoteLeft: number = 0;
  private bufferLeft: number = 0;
  private airJumpsLeft: number = 0;
  private wasJumping: boolean = true;
  private hurtLeft: number = 0;
  public worldWidth: number = 640;

  /** Goes from \`from\` toward \`to\` by at most \`step\`, without passing it. */
  private moveToward(from: number, to: number, step: number): number {
    if (from < to) {
      return from + step > to ? to : from + step;
    }
    return from - step < to ? to : from - step;
  }

  /** Takes a life; says whether that was the last one. */
  private loseLife(): boolean {
    Stats.lives = Stats.lives - 1;
    this.audio.play("hurt");
    if (Stats.lives <= 0) {
      loadScene("GameOver");
      return true;
    }
    return false;
  }

  /** Knocked back, and safe from more hurt for a moment. */
  private hurt(): void {
    if (this.hurtLeft > 0) {
      return;
    }
    this.hurtLeft = this.hurtTime;
    this.physics.velocity.x = this.flipX ? 260 : -260;
    this.physics.velocity.y = -300;
    this.loseLife();
  }

  private stomp(): void {
    this.physics.velocity.y = -this.stompBounce;
    this.airJumpsLeft = this.airJumps;
    this.audio.play("stomp");
  }

  private update(delta: number) {
    // Which way the keys point: -1 left, 1 right, 0 neither.
    let direction: number = 0;
    if (isKeyDown("ArrowLeft") || isKeyDown("A")) {
      direction = direction - 1;
    }
    if (isKeyDown("ArrowRight") || isKeyDown("D")) {
      direction = direction + 1;
    }
    // Knocked back, the keys don't steer for a moment.
    if (this.hurtLeft > this.hurtTime - 0.3) {
      direction = 0;
    }
    // Speed up toward running speed, turn around quickly, slow down when let go.
    let rate: number = this.airAcceleration;
    if (this.physics.onGround) {
      if (direction === 0) {
        rate = this.groundFriction;
      } else if (direction * this.physics.velocity.x < 0) {
        rate = this.turnAcceleration;
      } else {
        rate = this.groundAcceleration;
      }
    } else if (direction === 0) {
      rate = this.airFriction;
    }
    this.physics.velocity.x = this.moveToward(this.physics.velocity.x, direction * this.runSpeed, rate * delta);
    if (direction !== 0) {
      this.flipX = direction < 0;
    }
    // Coyote time: just after running off a ledge, you can still jump.
    // Landing gives back the double jump.
    if (this.physics.onGround) {
      this.coyoteLeft = this.coyoteTime;
      this.airJumpsLeft = this.airJumps;
    } else {
      this.coyoteLeft = this.coyoteLeft - delta;
    }
    // Jump buffer: pressing jump just before landing still jumps.
    let jumping: boolean = isKeyDown("Space") || isKeyDown("W") || isKeyDown("ArrowUp");
    if (jumping && !this.wasJumping) {
      this.bufferLeft = this.jumpBuffer;
    } else {
      this.bufferLeft = this.bufferLeft - delta;
    }
    if (this.bufferLeft > 0 && this.coyoteLeft > 0) {
      this.physics.velocity.y = -this.jumpSpeed;
      this.bufferLeft = 0;
      this.coyoteLeft = 0;
      this.audio.play("jump");
    } else {
      // Double jump: pressing jump again in the air jumps once more.
      if (jumping && !this.wasJumping && this.airJumpsLeft > 0) {
        this.physics.velocity.y = -this.doubleJumpSpeed;
        this.airJumpsLeft = this.airJumpsLeft - 1;
        this.bufferLeft = 0;
        this.audio.play("jump");
      }
    }
    // Letting go while still rising cuts the jump short, so a tap is a hop.
    if (!jumping && this.physics.velocity.y < -this.hopSpeed) {
      this.physics.velocity.y = -this.hopSpeed;
    }
    // Floaty at the top of a held jump, heavy on the way down.
    if (jumping && (this.physics.velocity.y > -80 && this.physics.velocity.y < 80)) {
      this.physics.gravity = this.apexGravity;
    } else {
      this.physics.gravity = this.physics.velocity.y < 0 ? this.riseGravity : this.fallGravity;
    }
    if (this.physics.velocity.y > this.maxFallSpeed) {
      this.physics.velocity.y = this.maxFallSpeed;
    }
    this.wasJumping = jumping;
    // Enemies read this to tell a stomp from a bump.
    Stats.falling = this.physics.velocity.y > 60;
    // Blink while safe after being hurt. Fading, not hiding, so it still collects coins.
    if (this.hurtLeft > 0) {
      this.hurtLeft = this.hurtLeft - delta;
      this.opacity = Math.floor(this.hurtLeft * 14) % 2 === 0 ? 1 : 0.2;
    } else {
      this.opacity = 1;
    }
    // Pick the animation for what the player is doing.
    let pose: string = "idle";
    if (this.hurtLeft > this.hurtTime - 0.35) {
      pose = "hurt";
    } else if (!this.physics.onGround) {
      pose = this.physics.velocity.y < 0 ? "jump" : "fall";
    } else if (this.physics.velocity.x > 25 || this.physics.velocity.x < -25) {
      pose = "run";
    }
    this.animation = pose;
    Camera.limitRight = this.worldWidth;
  }

  @on(Player.touched)
  private onPlayerTouched(other: string) {
    if (isPrefabOf(other, Coin)) {
      this.audio.play("coin");
    }
    if (isPrefabOf(other, Flag)) {
      this.audio.play("flag");
    }
    if (isPrefabOf(other, Spikes)) {
      this.hurt();
    }
    if (isPrefabOf(other, Water)) {
      // Water starts the level over, if there's a life left.
      if (!this.loseLife()) {
        this.hurtLeft = 0;
        subscenes.restart();
      }
    }
    if (isPrefabOf(other, Slime) || other === "Boss") {
      // Falling onto an enemy stomps it; walking into one hurts.
      if (other === "Boss" && this.bossBeaten) {
        return;
      }
      if (Stats.falling) {
        this.stomp();
      } else {
        this.hurt();
      }
    }
  }
}`;

export const COIN = `export default class Coin extends Sprite {
  @on(Coin.touched)
  private onTouched(other: string) {
    if (isPrefabOf(other, Player)) {
      this.visible = false;
      Stats.coins = Stats.coins + 1;
    }
  }
}`;

export const FLAG = `export default class Flag extends Sprite {
  @on(Flag.touched)
  private onTouched(other: string) {
    if (isPrefabOf(other, Player)) {
      subscenes.next();
    }
  }
}`;

export const SLIME = `export default class Slime extends Sprite {
  public range: number = 60;
  private speed: number = 38;
  private direction: number = -1;
  private startX: number = 0;
  private stomped: boolean = false;

  private start() {
    this.startX = this.position.x;
  }

  private update(delta: number) {
    if (this.stomped) {
      this.physics.velocity.x = 0;
      return;
    }
    if (this.position.x < this.startX - this.range) {
      this.direction = 1;
    }
    if (this.position.x > this.startX + this.range) {
      this.direction = -1;
    }
    this.physics.velocity.x = this.direction * this.speed;
    this.flipX = this.direction > 0;
  }

  @on(Slime.touched)
  private async onTouched(other: string) {
    if (isPrefabOf(other, Player) && Stats.falling && !this.stomped) {
      this.stomped = true;
      this.animation = "flat";
      await wait(0.25);
      this.visible = false;
    }
  }
}`;

export const BOSS = `export default class Boss extends Sprite {
  private maxHealth: number = 6;
  private health: number = 6;
  private hopLeft: number = 1.4;
  private hurtLeft: number = 0;
  private direction: number = -1;
  private defeated: boolean = false;

  private start() {
    HUD.bossHealth = this.health;
    Player.bossBeaten = false;
  }

  private update(delta: number) {
    if (this.defeated) {
      this.animation = "hurt";
      return;
    }
    // It gets quicker and jumps higher as it loses health.
    let anger: number = this.maxHealth - this.health;
    if (this.hurtLeft > 0) {
      this.hurtLeft = this.hurtLeft - delta;
      this.animation = "hurt";
    } else if (this.physics.onGround) {
      this.physics.velocity.x = 0;
      this.animation = "idle";
      this.hopLeft = this.hopLeft - delta;
      if (this.hopLeft <= 0) {
        // Hop toward the player.
        this.direction = Player.position.x < this.position.x ? -1 : 1;
        this.physics.velocity.x = this.direction * (110 + anger * 28);
        this.physics.velocity.y = -(430 + anger * 30);
        this.hopLeft = 1.3 - anger * 0.16;
      }
    } else {
      this.animation = "jump";
    }
  }

  @on(Boss.touched)
  private async onBossTouched(other: string) {
    if (isPrefabOf(other, Player) && Stats.falling && (this.hurtLeft <= 0 && !this.defeated)) {
      // Stomped: it's hurt, and can't be hurt again for a moment.
      this.health = this.health - 1;
      HUD.bossHealth = this.health;
      this.hurtLeft = 0.8;
      this.audio.play("hit");
      if (this.health <= 0) {
        this.defeated = true;
        Player.bossBeaten = true;
        this.audio.stop("music");
        this.audio.play("down");
        this.physics.velocity.y = -320;
        await wait(1.2);
        this.visible = false;
        await wait(1.4);
        // The boss is the last level: beating it wins the game.
        loadScene("Win");
      }
    }
  }
}`;

export const GAME = `export default class Game extends Node {
  private musicStarted: boolean = false;
  private lastLevel: number = 0;
  private coinsBefore: number = 0;

  private start() {
    // The game is played with the keyboard; moving the mouse brings the cursor back.
    game.cursorHidden = true;
  }

  @on(subscenes.started)
  private onSubsceneStart() {
    // Put the player on this level's Spawn, standing still.
    Player.position.x = Levels.spawn.x;
    Player.position.y = Levels.spawn.y;
    Player.physics.velocity.x = 0;
    Player.physics.velocity.y = 0;
    // The camera stops at the level's edges, however wide it's built.
    Player.worldWidth = widthOf("Levels");
    // Starting a level over gives back only the coins from the levels before.
    if (subscenes.number === this.lastLevel) {
      Stats.coins = this.coinsBefore;
    }
    this.lastLevel = subscenes.number;
    this.coinsBefore = Stats.coins;
    Stats.level = subscenes.number;
    // The boss brings its own music; the levels' plays on from one to the next.
    if (subscenes.name === "BossLevel") {
      this.audio.stop("music");
      this.musicStarted = false;
    } else if (!this.musicStarted) {
      this.audio.play("music");
      this.musicStarted = true;
    }
  }
}`;

export const HUD = `export default class HUD extends Container {
  // The boss sets this.
  public bossHealth: number = 0;

  private update(delta: number) {
    let boss: boolean = subscenes.name === "BossLevel";
    LevelName.text = boss ? "Boss" : "Level " + String(subscenes.number);
    LifeCount.text = String(Stats.lives);
    CoinCount.text = String(Stats.coins);
    BossBar.visible = boss;
    BossBar.value = this.bossHealth;
  }
}`;

export const MAIN = `export default class Main extends Group2D {
${playKeys("PlayButton", "MenuButtons.visible && !HowToPlayButton.hasFocus")}

  private async start() {
    DifficultyButton.text = "Difficulty: " + Stats.difficulty;
    MusicSlider.value = volumeOf("Music");
    SoundSlider.value = volumeOf("Effects");
    await this.waitForKeys();
  }

  @on(PlayButton.pressed)
  private onPlayButtonPressed() {
    this.play();
  }

  private play(): void {
    this.audio.play("select");
    // Lives depend on the difficulty picked in the menu.
    Stats.lives = Stats.difficulty === "Easy" ? 5 : Stats.difficulty === "Hard" ? 1 : 3;
    Stats.coins = 0;
    Stats.level = 1;
    loadScene("Game");
  }

  @on(OptionsButton.pressed)
  private onOptionsButtonPressed() {
    this.audio.play("select");
    OptionsPopup.visible = true;
    MenuButtons.visible = false;
    MusicSlider.grabFocus();
  }

  @on(HowToPlayButton.pressed)
  private onHowToPlayButtonPressed() {
    this.audio.play("select");
    subscenes.switchTo("HowToPlay");
  }

  @on(DifficultyButton.pressed)
  private onDifficultyButtonPressed() {
    this.audio.play("select");
    // Easy, Normal, Hard, and round again.
    Stats.difficulty = Stats.difficulty === "Easy" ? "Normal" : Stats.difficulty === "Normal" ? "Hard" : "Easy";
    DifficultyButton.text = "Difficulty: " + Stats.difficulty;
  }

  @on(MusicSlider.changed)
  private onMusicSliderChanged(value: number) {
    // This sets the mixer's Music bus, which every song plays on.
    setVolume("Music", value);
  }

  @on(SoundSlider.changed)
  private onSoundSliderChanged(value: number) {
    setVolume("Effects", value);
  }

  @on(BackButton.pressed)
  private onBackButtonPressed() {
    this.audio.play("select");
    OptionsPopup.visible = false;
    MenuButtons.visible = true;
  }

  @onKey("Escape")
  private onEscapeKey() {
    if (OptionsPopup.visible) {
      OptionsPopup.visible = false;
      MenuButtons.visible = true;
    }
  }
}`;

export const HOW_TO_PLAY = `export default class HowToPlay extends Group2D {
  private start() {
    // Focus Back, so Enter or Space goes back to the menu.
    BackButton.grabFocus();
  }

  @on(BackButton.pressed)
  private onBackButtonPressed() {
    subscenes.switchTo("Main");
  }

  @onKey("Escape")
  private onEscapeKey() {
    subscenes.switchTo("Main");
  }
}`;

export const WIN_PLAYER = `export default class WinPlayer extends Sprite {
  private update(delta: number) {
    if (this.physics.onGround) {
      this.physics.velocity.y = -420;
    }
  }
}`;

export const FALLING_COIN = `export default class FallingCoin extends Sprite {
  private speed: number = 80;

  private async start() {
    for (let i = 0; i < 14; i++) {
      this.clone();
      await wait(0.2);
    }
  }

  private startAsClone() {
    this.position.x = randomInt(16, 624);
    this.position.y = randomInt(-120, -20);
    this.speed = randomInt(60, 140);
    this.visible = true;
  }

  private update(delta: number) {
    if (this.visible) {
      this.position.y = this.position.y + this.speed * delta;
      if (this.position.y > 390) {
        this.position.y = -20;
      }
    }
  }
}`;

/** Win and GameOver differ only in what they say. */
export const ending = (name: string) => `export default class ${name} extends Group2D {
${playKeys("PlayAgainButton")}

  private async start() {
    Results.text = ${name === "Win" ? "" : `"Level " + String(Stats.level) + "\\n" + `}"Coins: " + String(Stats.coins);
    await this.waitForKeys();
  }

  @on(PlayAgainButton.pressed)
  private onPlayAgainButtonPressed() {
    this.play();
  }

  private play(): void {
    this.audio.play("select");
    Stats.lives = Stats.difficulty === "Easy" ? 5 : Stats.difficulty === "Hard" ? 1 : 3;
    Stats.coins = 0;
    Stats.level = 1;
    loadScene("Game");
  }

  @on(MenuButton.pressed)
  private onMenuButtonPressed() {
    this.audio.play("select");
    loadScene("Menu");
  }
}`;
