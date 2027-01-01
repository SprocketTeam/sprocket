import { builtins as shared, type Builtin } from "../builtins.ts";

// Higher binds tighter. Mirrors JavaScript operator precedence.
export const PREC = {
  lowest: 0,
  or: 1,
  and: 2,
  bitOr: 3,
  bitXor: 4,
  bitAnd: 5,
  equality: 6,
  comparison: 7,
  shift: 8,
  additive: 9,
  multiplicative: 10,
  unary: 11,
  postfix: 12,
} as const;

type Arg = (index: number, minPrec: number) => string;

interface Printed {
  prec?: number;
  print(arg: Arg): string;
}

export interface TypeScriptBuiltin extends Builtin, Printed {}

const inputs = (arg: Arg, count: number, from = 0) =>
  Array.from({ length: count }, (_, i) => arg(from + i, PREC.lowest)).join(", ");

/** A function of JavaScript's Math. */
const math = (name: string, count: number): Printed => ({
  print: (arg) => `Math.${name}(${inputs(arg, count)})`,
});

/** A method of JavaScript's strings. */
const method = (name: string, count: number): Printed => ({
  print: (arg) => `${arg(0, PREC.postfix)}.${name}(${inputs(arg, count, 1)})`,
});

// A store prints as its key prefix, so a key is the prefix and the key joined.
const storeKey = (arg: Arg) => `${arg(0, PREC.additive)} + ${arg(1, PREC.additive + 1)}`;

const PRINTED: Record<string, Printed> = {
  print: { print: (arg) => `console.log(${arg(0, PREC.lowest)})` },
  toText: { print: (arg) => `String(${arg(0, PREC.lowest)})` },
  toNumber: { print: (arg) => `Number(${arg(0, PREC.lowest)})` },
  toBoolean: { print: (arg) => `Boolean(${arg(0, PREC.lowest)})` },
  length: { print: (arg) => `${arg(0, PREC.postfix)}.length` },
  push: { print: (arg) => `${arg(0, PREC.postfix)}.push(${arg(1, PREC.lowest)})` },
  removeAt: { print: (arg) => `${arg(0, PREC.postfix)}.splice(${arg(1, PREC.lowest)}, 1)` },
  contains: { print: (arg) => `${arg(0, PREC.postfix)}.includes(${arg(1, PREC.lowest)})` },
  indexOf: { print: (arg) => `${arg(0, PREC.postfix)}.indexOf(${arg(1, PREC.lowest)})` },
  joinItems: { print: (arg) => `${arg(0, PREC.postfix)}.join(${arg(1, PREC.lowest)})` },
  splitText: method("split", 1),
  upperCase: method("toUpperCase", 0),
  lowerCase: method("toLowerCase", 0),
  trimText: method("trim", 0),
  sliceText: method("slice", 2),
  replaceText: method("replaceAll", 2),
  round: { print: (arg) => `Math.round(${arg(0, PREC.lowest)})` },
  floor: { print: (arg) => `Math.floor(${arg(0, PREC.lowest)})` },
  mathAbs: math("abs", 1),
  mathMin: math("min", 2),
  mathMax: math("max", 2),
  mathSqrt: math("sqrt", 1),
  mathSin: math("sin", 1),
  mathCos: math("cos", 1),
  random: { print: (arg) => `randomInt(${arg(0, PREC.lowest)}, ${arg(1, PREC.lowest)})` },
  keyDown: { print: (arg) => `isKeyDown(${arg(0, PREC.lowest)})` },
  keyPressTime: { print: (arg) => `keyPressTime(${arg(0, PREC.lowest)})` },
  screenWidth: { print: () => "screenWidth()" },
  screenHeight: { print: () => "screenHeight()" },
  sceneName: { print: () => "sceneName()" },
  pauseGame: { print: () => "game.paused = true" },
  resumeGame: { print: () => "game.paused = false" },
  hideCursor: { print: () => "game.cursorHidden = true" },
  showCursor: { print: () => "game.cursorHidden = false" },
  setCursor: { print: (arg) => `game.cursor = ${arg(0, PREC.lowest)}` },
  setCursorImage: { print: (arg) => `game.cursorImage = ${arg(0, PREC.lowest)}` },
  copyText: { print: (arg) => `copyText(${arg(0, PREC.lowest)})` },
  confirm: { print: (arg) => `await confirm(${arg(0, PREC.lowest)})` },
  ask: { print: (arg) => `await ask(${arg(0, PREC.lowest)})` },
  linkValue: { print: (arg) => `urlParams.get(${arg(0, PREC.lowest)})` },
  hasUrlParam: { print: (arg) => `urlParams.has(${arg(0, PREC.lowest)})` },
  urlParamNames: { print: () => "urlParams.keys()" },
  setUrlParam: { print: (arg) => `urlParams.set(${arg(0, PREC.lowest)}, ${arg(1, PREC.lowest)})` },
  deleteUrlParam: { print: (arg) => `urlParams.delete(${arg(0, PREC.lowest)})` },
  projectLink: { print: () => "projectLink()" },
  linkWith: { print: (arg) => `linkWith(${arg(0, PREC.lowest)}, ${arg(1, PREC.lowest)})` },
  gamePaused: { print: () => "game.paused" },
  hitStop: { print: (arg) => `hitStop(${arg(0, PREC.lowest)})` },
  soundTime: { print: (arg) => `soundTime(${arg(0, PREC.lowest)})` },
  stopAllSounds: { print: () => "stopAllSounds()" },
  setVolume: { print: (arg) => `setVolume(${arg(0, PREC.lowest)}, ${arg(1, PREC.lowest)})` },
  changeVolume: { print: (arg) => `changeVolume(${arg(0, PREC.lowest)}, ${arg(1, PREC.lowest)})` },
  volumeOf: { print: (arg) => `volumeOf(${arg(0, PREC.lowest)})` },
  muteBus: { print: (arg) => `muteBus(${arg(0, PREC.lowest)})` },
  unmuteBus: { print: (arg) => `unmuteBus(${arg(0, PREC.lowest)})` },
  busMuted: { print: (arg) => `busMuted(${arg(0, PREC.lowest)})` },
  widthOf: { print: (arg) => `widthOf(${arg(0, PREC.lowest)})` },
  heightOf: { print: (arg) => `heightOf(${arg(0, PREC.lowest)})` },
  subsceneNumber: { print: () => "subscenes.number" },
  subsceneCount: { print: () => "subscenes.count" },
  subsceneName: { print: () => "subscenes.name" },
  clock: {
    prec: PREC.multiplicative,
    print: () => "Date.now() / 1000",
  },
  nextFrame: { print: () => "await nextFrame()" },
  wait: { print: (arg) => `await wait(${arg(0, PREC.lowest)})` },
  storageGet: {
    print: (arg) =>
      `JSON.parse(localStorage.getItem(${storeKey(arg)}) ?? "null") ?? ${arg(2, PREC.equality)}`,
    prec: PREC.lowest,
  },
  storagePut: {
    print: (arg) =>
      `localStorage.setItem(${storeKey(arg)}, JSON.stringify(${arg(2, PREC.lowest)}))`,
  },
  storageDelete: { print: (arg) => `localStorage.removeItem(${storeKey(arg)})` },
  storageHas: {
    print: (arg) => `localStorage.getItem(${storeKey(arg)}) !== null`,
    prec: PREC.equality,
  },
  storageKeys: {
    print: (arg) => {
      const prefix = arg(0, PREC.postfix);
      return `Object.keys(localStorage).filter((k) => k.startsWith(${prefix})).map((k) => k.slice(${prefix}.length)).sort()`;
    },
    prec: PREC.postfix,
  },
};

/** Every built-in, with how TypeScript writes it. */
export const builtins: Record<string, TypeScriptBuiltin> = Object.fromEntries(
  Object.entries(shared).map(([name, builtin]) => {
    const printed = PRINTED[name];
    if (!printed) throw new Error(`TypeScript has no way to print ${name}`);
    return [name, { ...builtin, ...printed }];
  }),
);
