// The Multiplayer Game's scripts, as the TypeScript view shows them.

export const STATS = `export default class Stats extends Node {
  public static best: number = 0;
  public static menuOpen: boolean = false;
  // Whether the room in the game's link was tried, so leaving it doesn't go back in.
  public static linkOpened: boolean = false;
}`;

/** The picture for each player number. */
export const animals = (pictures: string[]) => `export default class Animals extends Node {
  public static pictures: ImageAsset[] = [
${pictures.map((picture) => `    "${picture}",`).join("\n")}
  ];
}`;

export const MENU = `export default class Menu extends Group2D {
  private playerName: string = "";
  private busy: boolean = false;

  /** Into the game if there's a room now, or say why there isn't. */
  private enter(): void {
    this.busy = false;
    if (inRoom()) {
      loadScene("Game");
    } else {
      Status.text = roomProblem();
    }
  }

  private begin(): void {
    this.busy = true;
    this.playerName = NameInput.value;
    this.audio.play("select");
    Status.text = "Connecting…";
  }

  private async joinTyped(): Promise<void> {
    if (this.busy) {
      return;
    }
    this.begin();
    await joinRoom(CodeInput.value, this.playerName);
    this.enter();
  }

  private async start() {
    // The name from last time, or the one on their Sprocket account.
    NameInput.value = this.playerName === "" ? accountName() : this.playerName;
    // Why the last game ended, if the connection was lost.
    Status.text = roomProblem();
    // A link from Copy link has the room's code in it.
    if (urlParams.get("room") !== "" && !Stats.linkOpened) {
      Stats.linkOpened = true;
      CodeInput.value = urlParams.get("room");
      if (NameInput.value === "") {
        NameInput.grabFocus();
      } else {
        await this.joinTyped();
      }
    }
  }

  @on(NameInput.submitted)
  private async onNameSubmitted(text: string) {
    if (CodeInput.value !== "") {
      await this.joinTyped();
    }
  }

  @on(CreateButton.pressed)
  private async onCreate() {
    if (this.busy) {
      return;
    }
    this.begin();
    await createRoom(this.playerName);
    this.enter();
  }

  @on(JoinButton.pressed)
  private async onJoin() {
    await this.joinTyped();
  }

  @on(CodeInput.submitted)
  private async onCodeSubmitted(text: string) {
    await this.joinTyped();
  }
}`;

/** Options and How to play: \`opener\` shows it, and \`back\` or Escape hides it. */
export const popup = (name: string, opener: string, back: string) =>
  `export default class ${name} extends Center {
  private close(): void {
    if (this.visible) {
      this.visible = false;
      ${opener}.grabFocus();
    }
  }

  @on(${opener}.pressed)
  private onOpen() {
    this.audio.play("select");
    this.visible = true;
    ${back}.grabFocus();
  }

  @on(${back}.pressed)
  private onBack() {
    this.audio.play("select");
    this.close();
  }

  @onKey("Escape")
  private onEscape() {
    this.close();
  }
}`;

export const VOLUME = `export default class Volume extends Container {
  private start() {
    MusicSlider.value = volumeOf("Music");
    SoundsSlider.value = volumeOf("Effects");
  }

  @on(MusicSlider.changed)
  private onMusicChanged(value: number) {
    setVolume("Music", value);
  }

  @on(SoundsSlider.changed)
  private onSoundsChanged(value: number) {
    setVolume("Effects", value);
  }
}`;

/** The menu in a room. The others play on, so it doesn't pause the game. */
export const GAME_MENU = `export default class GameMenu extends Center {
  private show(open: boolean): void {
    this.visible = open;
    Stats.menuOpen = open;
    if (open) {
      MenuCode.text = "Room code: " + roomCode();
      ResumeButton.grabFocus();
    }
  }

  private start() {
    this.show(false);
  }

  @on(MenuButton.pressed)
  private onMenu() {
    this.audio.play("select");
    this.show(true);
  }

  @on(ResumeButton.pressed)
  private onResume() {
    this.audio.play("select");
    this.show(false);
  }

  @on(LeaveButton.pressed)
  private onLeave() {
    leaveRoom();
    loadScene("Menu");
  }

  @onKey("Escape")
  private onEscape() {
    this.show(!this.visible);
  }
}`;

export const LOBBY = `export default class Lobby extends Center {
  private copiedLeft: number = 0;

  /** A link into this room while Alt (Option on a Mac) is held. In the studio there isn't one. */
  private roomLink(): string {
    return isKeyDown("Alt") ? linkWith("room", roomCode()) : "";
  }

  private showCopy(): void {
    let link: boolean = this.roomLink() !== "";
    CopyButton.icon = this.copiedLeft > 0 ? "check-line" : link ? "links-line" : "file-copy-line";
    CopyButton.alt = this.copiedLeft > 0 ? "Copied" : link ? "Copy link" : "Copy code";
    // Beside Start there's only room for the icon.
    CopyButton.text = isHost() ? "" : CopyButton.alt;
    CopyButton.expand = !isHost();
  }

  private update(delta: number) {
    this.visible = inRoom() && roomValue("phase", "lobby") === "lobby";
    if (!this.visible) {
      return;
    }
    RoomCode.text = roomCode();
    this.copiedLeft = this.copiedLeft - delta;
    this.showCopy();
    StartButton.visible = isHost();
    if (!isHost()) {
      LobbyText.text = "Waiting for " + playerName(hostNumber()) + " to start.";
    } else if (playerCount() > 1) {
      LobbyText.text = String(playerCount()) + " players are here.";
    } else {
      LobbyText.text = "Friends can join with this code.";
    }
  }

  @on(CopyButton.pressed)
  private onCopy() {
    let link: string = this.roomLink();
    this.audio.play("select");
    copyText(link === "" ? roomCode() : link);
    this.copiedLeft = 1.5;
  }
}`;

export const RESULTS = `export default class Results extends Center {
  /** A line for each player, the highest score first. */
  private rank(): void {
    let players: number[] = playerNumbers();
    let listed: number[] = [];
    let winner: number = 0;
    let highest: number = -1;
    let tied: boolean = false;
    Ranking.clear();
    while (listed.length < players.length) {
      let next: number = 0;
      let nextScore: number = -1;
      for (const player of players) {
        let score: number = playerValue(player, "score", 0);
        if (!listed.includes(player) && score > nextScore) {
          next = player;
          nextScore = score;
        }
      }
      if (listed.length === 0) {
        winner = next;
        highest = nextScore;
      } else if (nextScore === highest) {
        tied = true;
      }
      listed.push(next);
      spawn(PlayerScore, Ranking, { player: next, named: true });
    }
    ResultsTitle.text = tied ? "It's a tie!" : playerName(winner) + " wins!";
  }

  private showBest(): void {
    let score: number = playerValue(myNumber(), "score", 0);
    if (score > Stats.best) {
      Stats.best = score;
      BestText.text = "New best: " + String(score);
    } else {
      BestText.text = "Best: " + String(Stats.best);
    }
  }

  private update(delta: number) {
    let ended: boolean = inRoom() && roomValue("phase", "lobby") === "results";
    if (ended && !this.visible) {
      this.rank();
      this.showBest();
      if (isHost()) {
        PlayAgainButton.grabFocus();
      }
    }
    this.visible = ended;
    PlayAgainButton.visible = isHost();
    ResultsText.visible = !isHost();
    ResultsText.text = "Waiting for " + playerName(hostNumber()) + " to start.";
  }
}`;

export const HUD = `export default class HUD extends Group2D {
  private lastPhase: string = "";
  private lastCount: string = "";

  private update(delta: number) {
    if (!inRoom()) {
      // The connection didn't come back. The menu shows why.
      loadScene("Menu");
      return;
    }
    let phase: string = roomValue("phase", "lobby");
    Reconnecting.visible = reconnecting();
    TimeText.visible = phase === "play";
    if (phase === "play") {
      TimeText.text = "Time: " + String(Math.max(0, Math.floor(roomValue("endsAt", 0) - roomTimer())));
    }
    CountText.visible = phase === "countdown";
    if (phase === "countdown") {
      let left: number = Math.floor(roomValue("startsAt", 0) - roomTimer());
      CountText.text = left < 0 ? "Go!" : String(left + 1);
      if (CountText.text !== this.lastCount) {
        this.lastCount = CountText.text;
        this.audio.play("count");
      }
    }
    if (phase === "results" && this.lastPhase === "play") {
      this.audio.play("end");
    }
    this.lastPhase = phase;
  }
}`;

/** Spawns a copy of \`prefab\` for everyone who comes in. Each copy removes itself when they leave. */
export const spawner = (name: string, base: string, prefab: string) =>
  `export default class ${name} extends ${base} {
  private here: number[] = [];

  private update(delta: number) {
    for (const player of playerNumbers()) {
      if (!this.here.includes(player)) {
        spawn(${prefab}, ${name}, { player: player });
      }
    }
    this.here = playerNumbers();
  }
}`;

export const PLAYER_SCORE = `export default class PlayerScore extends Container {
  public player: number = 1;
  public named: boolean = false;

  private start() {
    Picture.url = Animals.pictures[this.player - 1];
    PlayerName.visible = this.named;
    Score.color = this.named ? "#17402a" : "#ffffff";
    PlayerName.text = playerName(this.player);
  }

  private update(delta: number) {
    Score.text = String(playerValue(this.player, "score", 0));
    if (!playerHere(this.player)) {
      this.remove();
    }
  }
}`;

export const REFEREE = `export default class Referee extends Node {
  private roundSeconds: number = 60;
  private reach: number = 36;

  /** Puts a coin somewhere new. */
  private place(coin: number): void {
    setRoomValue("coin" + String(coin) + " x", randomInt(40, 600));
    setRoomValue("coin" + String(coin) + " y", randomInt(90, 325));
  }

  private countDown(): void {
    setRoomValue("startsAt", roomTimer() + 3);
    setRoomValue("phase", "countdown");
  }

  private startRound(): void {
    for (const player of playerNumbers()) {
      setPlayerValue(player, "score", 0);
    }
    for (const coin of [1, 2, 3, 4, 5, 6]) {
      this.place(coin);
    }
    setRoomValue("endsAt", roomTimer() + this.roundSeconds);
    setRoomValue("phase", "play");
  }

  private collect(player: number): void {
    let x: number = playerValue(player, "x", -1000);
    let y: number = playerValue(player, "y", -1000);
    for (const coin of [1, 2, 3, 4, 5, 6]) {
      let dx: number = x - roomValue("coin" + String(coin) + " x", -100);
      let dy: number = y - roomValue("coin" + String(coin) + " y", -100);
      if (dx * dx + dy * dy < this.reach * this.reach) {
        // Number 6 is the gem.
        let points: number = coin === 6 ? 3 : 1;
        setPlayerValue(player, "score", playerValue(player, "score", 0) + points);
        this.place(coin);
      }
    }
  }

  private update(delta: number) {
    // Only the host decides. It keeps nothing here, so any player can take over as the host.
    if (!isHost()) {
      return;
    }
    let phase: string = roomValue("phase", "lobby");
    if (phase === "countdown" && roomTimer() >= roomValue("startsAt", 0)) {
      this.startRound();
    }
    if (phase === "play") {
      for (const player of playerNumbers()) {
        this.collect(player);
      }
      if (roomTimer() >= roomValue("endsAt", 0)) {
        setRoomValue("phase", "results");
      }
    }
  }

  @on(StartButton.pressed)
  private onStart() {
    this.audio.play("select");
    this.countDown();
  }

  @on(PlayAgainButton.pressed)
  private onPlayAgain() {
    this.audio.play("select");
    this.countDown();
  }
}`;

export const PLAYER = `export default class Player extends Group2D {
  public player: number = 1;
  private speed: number = 230;
  private lastX: number = 0;
  private lastY: number = 0;
  private lastScore: number = 0;
  private step: number = 0;

  private steer(delta: number): void {
    let x: number = (isKeyDown("ArrowRight") || isKeyDown("D") ? 1 : 0) - (isKeyDown("ArrowLeft") || isKeyDown("A") ? 1 : 0);
    let y: number = (isKeyDown("ArrowDown") || isKeyDown("S") ? 1 : 0) - (isKeyDown("ArrowUp") || isKeyDown("W") ? 1 : 0);
    if (!Stats.menuOpen) {
      // Diagonals would be faster, so they're cut down to the same speed.
      let distance: number = x !== 0 && y !== 0 ? this.speed * 0.7071 * delta : this.speed * delta;
      this.position.x = Math.max(44, Math.min(596, this.position.x + x * distance));
      this.position.y = Math.max(92, Math.min(330, this.position.y + y * distance));
    }
    // Everyone else's game shows this player where we say it is.
    share("x", Math.round(this.position.x));
    share("y", Math.round(this.position.y));
  }

  /** Rock from side to side while moving. */
  private walk(delta: number): void {
    let moving: boolean = Math.abs(this.position.x - this.lastX) + Math.abs(this.position.y - this.lastY) > 0.3;
    this.lastX = this.position.x;
    this.lastY = this.position.y;
    this.step = moving ? this.step + delta * 16 : 0;
    Animal.rotation = Math.sin(this.step) * 9;
  }

  private start() {
    let mine: boolean = this.player === myNumber();
    Animal.image = Animals.pictures[this.player - 1];
    NameTag.text = playerName(this.player);
    NameTag.color = mine ? "#ffd75e" : "#ffffff";
    this.position.x = playerValue(this.player, "x", 5 + this.player * 70);
    this.position.y = playerValue(this.player, "y", 322);
    this.lastScore = playerValue(this.player, "score", 0);
  }

  /** Grow for a moment after taking a coin. */
  private showScore(): void {
    let score: number = playerValue(this.player, "score", 0);
    if (score > this.lastScore) {
      Animal.scale.x = 1.3;
      Animal.scale.y = 1.3;
      tween(Animal.scale, { x: 1 }, 0.3, "backOut");
      tween(Animal.scale, { y: 1 }, 0.3, "backOut");
      if (this.player === myNumber()) {
        this.audio.play(score > this.lastScore + 2 ? "gem" : "coin");
      }
    }
    this.lastScore = score;
  }

  private update(delta: number) {
    if (this.player === myNumber()) {
      this.steer(delta);
    } else {
      this.position.x = smoothValue(this.player, "x", this.position.x);
      this.position.y = smoothValue(this.player, "y", this.position.y);
    }
    this.walk(delta);
    this.showScore();
    if (!playerHere(this.player)) {
      this.remove();
    }
  }
}`;

export const COIN = `export default class Coin extends Sprite {
  public coin: number = 1;
  private placeX: number = -100;
  private placeY: number = -100;
  private bobTime: number = 0;

  private update(delta: number) {
    this.visible = roomValue("phase", "lobby") === "play";
    this.bobTime = this.bobTime + delta;
    let x: number = roomValue("coin" + String(this.coin) + " x", -100);
    let y: number = roomValue("coin" + String(this.coin) + " y", -100);
    if (x !== this.placeX || y !== this.placeY) {
      // Someone took it, and the host put it somewhere new: it fades in there.
      this.placeX = x;
      this.placeY = y;
      this.opacity = 0;
      tween(this, { opacity: 1 }, 0.3, "easeOut");
    }
    this.position.x = x;
    this.position.y = y + Math.sin(this.bobTime * 4 + this.coin) * 3;
  }
}`;
