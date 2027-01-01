// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import type { Person } from "../src/lib/people/card.ts";

const page = vi.hoisted(() => ({
  leave: () => {},
  load: (() => Promise.resolve(null)) as (username: string) => Promise<unknown>,
}));

vi.mock("../src/lib/people/card.ts", () => ({ personCard: (name: string) => page.load(name) }));
vi.mock("@tanstack/react-router", () => ({
  Link: ({ to: _to, params: _params, ...props }: { to: string; params: object }) => (
    <a href="/@ana" {...props} />
  ),
  useRouter: () => ({
    subscribe: (_: string, leave: () => void) => {
      page.leave = leave;
      return () => {};
    },
  }),
  useRouterState: () => false,
}));

const { PersonCard } = await import("../src/lib/people/PersonCard.tsx");
const { PersonLink } = await import("../src/lib/people/PersonLink.tsx");

const ANA: Person = {
  username: "ana",
  name: null,
  badge: null,
  color: "gray",
  bio: "Makes games",
  joined: "2026-12-01T00:00:00.000Z",
  counts: null,
  relation: null,
};

let root: Root;

const show = (children: ReactNode) =>
  act(() =>
    root.render(
      <>
        {children}
        <PersonCard />
      </>,
    ),
  );
const card = () => document.querySelector("[data-slot=hover-card-content]");
const wait = (time: number) => act(() => vi.advanceTimersByTimeAsync(time));
const point = () =>
  act(() => {
    const link = document.querySelector("a")!;
    link.dispatchEvent(new MouseEvent("pointerenter"));
    link.dispatchEvent(new MouseEvent("pointerover", { bubbles: true }));
  });

beforeEach(() => {
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers();
  Element.prototype.getAnimations = () => [];
  root = createRoot(document.body.appendChild(document.createElement("div")));
});

afterEach(() => {
  act(() => root.unmount());
  document.body.replaceChildren();
  vi.useRealTimers();
});

it("loads someone only after the pointer stays, and has nothing to see until then", async () => {
  let answer: (person: Person) => void = () => {};
  const load = vi.fn(() => new Promise<Person>((done) => (answer = done)));
  page.load = load;
  show(<PersonLink username="ana" />);
  point();
  await wait(300);
  expect(load).not.toHaveBeenCalled();
  await wait(200);
  expect(load).toHaveBeenCalledOnce();
  expect(card()?.querySelector("[data-person]")).toBeNull();
  await act(async () => answer(ANA));
  expect(card()?.querySelector("[data-person]")?.textContent).toContain("Makes games");
});

it("doesn't open for a name that's gone, and closes when the page changes", async () => {
  page.load = () => Promise.resolve(ANA);
  show(<PersonLink username="ana" />);
  point();
  await wait(100);
  show(null);
  await wait(1000);
  expect(card()).toBeNull();

  show(<PersonLink username="ana" />);
  point();
  await wait(500);
  expect(card()).not.toBeNull();
  await act(async () => page.leave());
  await wait(500);
  expect(card()).toBeNull();
});

it("closes when the profile can't be loaded", async () => {
  page.load = () => Promise.reject(new Error("offline"));
  show(<PersonLink username="ana" />);
  point();
  await wait(900);
  expect(card()).toBeNull();
});
