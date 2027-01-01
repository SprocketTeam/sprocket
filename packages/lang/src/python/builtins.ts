export // Higher binds tighter, as in Python's grammar; comparisons share one level and chain.
const P = {
  lowest: 0,
  conditional: 1,
  or: 2,
  and: 3,
  not: 4,
  compare: 5,
  bitOr: 6,
  bitXor: 7,
  bitAnd: 8,
  shift: 9,
  additive: 10,
  multiplicative: 11,
  unary: 12,
  await: 13,
  postfix: 14,
} as const;

export type Arg = (index: number, minPrec: number) => string;
type PyBuiltin = { print: (arg: Arg) => string; prec?: number; from?: string };

const storeKey = (arg: Arg) => `${arg(0, P.additive)} + ${arg(1, P.additive + 1)}`;

export const PY_BUILTINS: Record<string, PyBuiltin> = {
  print: { print: (arg) => `print(${arg(0, P.lowest)})` },
  toText: { print: (arg) => `str(${arg(0, P.lowest)})` },
  toNumber: { print: (arg) => `float(${arg(0, P.lowest)})` },
  toBoolean: { print: (arg) => `bool(${arg(0, P.lowest)})` },
  length: { print: (arg) => `len(${arg(0, P.lowest)})` },
  push: { print: (arg) => `${arg(0, P.postfix)}.append(${arg(1, P.lowest)})` },
  removeAt: { print: (arg) => `${arg(0, P.postfix)}.pop(${arg(1, P.lowest)})` },
  contains: {
    print: (arg) => `${arg(1, P.compare + 1)} in ${arg(0, P.compare + 1)}`,
    prec: P.compare,
  },
  indexOf: { print: (arg) => `${arg(0, P.postfix)}.index(${arg(1, P.lowest)})` },
  joinItems: { print: (arg) => `${arg(1, P.postfix)}.join(${arg(0, P.lowest)})` },
  splitText: { print: (arg) => `${arg(0, P.postfix)}.split(${arg(1, P.lowest)})` },
  upperCase: { print: (arg) => `${arg(0, P.postfix)}.upper()` },
  lowerCase: { print: (arg) => `${arg(0, P.postfix)}.lower()` },
  trimText: { print: (arg) => `${arg(0, P.postfix)}.strip()` },
  sliceText: {
    print: (arg) => `${arg(0, P.postfix)}[${arg(1, P.lowest)}:${arg(2, P.lowest)}]`,
  },
  replaceText: {
    print: (arg) => `${arg(0, P.postfix)}.replace(${arg(1, P.lowest)}, ${arg(2, P.lowest)})`,
  },
  clock: { print: () => "time.time()", from: "import time" },
  nextFrame: { print: () => "await nextFrame()", prec: P.await, from: "nextFrame" },
  round: { print: (arg) => `round(${arg(0, P.lowest)})` },
  floor: { print: (arg) => `math.floor(${arg(0, P.lowest)})`, from: "import math" },
  mathAbs: { print: (arg) => `abs(${arg(0, P.lowest)})` },
  mathMin: { print: (arg) => `min(${arg(0, P.lowest)}, ${arg(1, P.lowest)})` },
  mathMax: { print: (arg) => `max(${arg(0, P.lowest)}, ${arg(1, P.lowest)})` },
  mathSqrt: { print: (arg) => `math.sqrt(${arg(0, P.lowest)})`, from: "import math" },
  mathSin: { print: (arg) => `math.sin(${arg(0, P.lowest)})`, from: "import math" },
  mathCos: { print: (arg) => `math.cos(${arg(0, P.lowest)})`, from: "import math" },
  random: {
    print: (arg) => `random.randint(${arg(0, P.lowest)}, ${arg(1, P.lowest)})`,
    from: "import random",
  },
  keyDown: { print: (arg) => `isKeyDown(${arg(0, P.lowest)})`, from: "isKeyDown" },
  keyPressTime: { print: (arg) => `keyPressTime(${arg(0, P.lowest)})`, from: "keyPressTime" },
  copyText: { print: (arg) => `copyText(${arg(0, P.lowest)})`, from: "copyText" },
  confirm: {
    print: (arg) => `await confirm(${arg(0, P.lowest)})`,
    prec: P.await,
    from: "confirm",
  },
  ask: { print: (arg) => `await ask(${arg(0, P.lowest)})`, prec: P.await, from: "ask" },
  linkValue: { print: (arg) => `urlParams.get(${arg(0, P.lowest)}, "")`, from: "urlParams" },
  hasUrlParam: {
    print: (arg) => `${arg(0, P.compare + 1)} in urlParams`,
    prec: P.compare,
    from: "urlParams",
  },
  urlParamNames: { print: () => "list(urlParams)", from: "urlParams" },
  setUrlParam: {
    print: (arg) => `urlParams[${arg(0, P.lowest)}] = ${arg(1, P.lowest)}`,
    prec: P.lowest,
    from: "urlParams",
  },
  deleteUrlParam: {
    print: (arg) => `del urlParams[${arg(0, P.lowest)}]`,
    prec: P.lowest,
    from: "urlParams",
  },
  projectLink: { print: () => "projectLink()", from: "projectLink" },
  linkWith: {
    print: (arg) => `linkWith(${arg(0, P.lowest)}, ${arg(1, P.lowest)})`,
    from: "linkWith",
  },
  pauseGame: { print: () => "game.paused = True", prec: P.lowest, from: "game" },
  resumeGame: { print: () => "game.paused = False", prec: P.lowest, from: "game" },
  hideCursor: { print: () => "game.cursorHidden = True", prec: P.lowest, from: "game" },
  showCursor: { print: () => "game.cursorHidden = False", prec: P.lowest, from: "game" },
  setCursor: {
    print: (arg) => `game.cursor = ${arg(0, P.lowest)}`,
    prec: P.lowest,
    from: "game",
  },
  setCursorImage: {
    print: (arg) => `game.cursorImage = ${arg(0, P.lowest)}`,
    prec: P.lowest,
    from: "game",
  },
  hitStop: { print: (arg) => `hitStop(${arg(0, P.lowest)})`, from: "hitStop" },
  soundTime: { print: (arg) => `soundTime(${arg(0, P.lowest)})`, from: "soundTime" },
  gamePaused: { print: () => "game.paused", from: "game" },
  subsceneNumber: { print: () => "subscenes.number", from: "subscenes" },
  subsceneCount: { print: () => "subscenes.count", from: "subscenes" },
  subsceneName: { print: () => "subscenes.name", from: "subscenes" },
  wait: { print: (arg) => `await wait(${arg(0, P.lowest)})`, prec: P.await, from: "wait" },
  storageGet: {
    print: (arg) => `storage.get(${storeKey(arg)}, ${arg(2, P.lowest)})`,
    from: "storage",
  },
  storagePut: {
    print: (arg) => `storage[${storeKey(arg)}] = ${arg(2, P.lowest)}`,
    prec: P.lowest,
    from: "storage",
  },
  storageDelete: {
    print: (arg) => `del storage[${storeKey(arg)}]`,
    prec: P.lowest,
    from: "storage",
  },
  storageHas: {
    print: (arg) => `${storeKey(arg)} in storage`,
    prec: P.compare,
    from: "storage",
  },
  storageKeys: {
    print: (arg) => {
      const prefix = arg(0, P.postfix);
      return `sorted(k.removeprefix(${prefix}) for k in storage if k.startswith(${prefix}))`;
    },
    from: "storage",
  },
};
