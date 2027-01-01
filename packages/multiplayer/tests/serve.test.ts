import { afterEach, expect, test, vi } from "vite-plus/test";
import { RoomClient, type Socket } from "../src/client.ts";
import { serve, type Served, type ServeOptions } from "../src/serve.ts";

let served: Served | undefined;
const clients: RoomClient[] = [];
afterEach(async () => {
  for (const client of clients.splice(0)) client.leave();
  await served?.stop();
});

async function start(options: Partial<ServeOptions> = {}) {
  served = await serve({ port: 0, ...options });
  const server = `ws://localhost:${served.port}`;
  return () => {
    const client = new RoomClient(
      (code, at) => new WebSocket(`${at}/rooms/${code}`) as unknown as Socket,
    );
    client.server = server;
    clients.push(client);
    return client;
  };
}

test("games play over real connections, and a dropped one comes back", async () => {
  const client = await start({ players: 20 });
  const [ana, ben] = [client(), client()];
  await ana.createWith("lab", "Ana");
  await ben.join("lab", "Ben");
  await vi.waitFor(() => expect(ana.has(2)).toBe(true));
  ben.share("x", 5);
  ana.give(2, "score", 4);
  await vi.waitFor(() => {
    expect(ana.valueOf(2, "x")).toBe(5);
    expect(ben.valueOf(2, "score")).toBe(4);
  });
  // @ts-expect-error Private: ends the connection as a network would.
  ben.socket.close();
  await vi.waitFor(() => expect(ben.status).toBe("reconnecting"));
  await vi.waitFor(() => expect([ben.status, ben.me]).toEqual(["in", 2]), 3000);
  expect(ben.valueOf(2, "score")).toBe(4);
});

test("a message that isn't one closes that connection only", async () => {
  const client = await start();
  const ana = client();
  await ana.createWith("lab", "Ana");
  const bad = new WebSocket(`${ana.server}/rooms/LAB`);
  const closed = new Promise<number>((resolve) => (bad.onclose = (e) => resolve(e.code)));
  bad.onopen = () => bad.send("{");
  expect(await closed).toBe(1008);
  expect(ana.status).toBe("in");
});

test("only the sites it's for can connect", async () => {
  const client = await start({ origins: ["https://example.com"] });
  const ana = client();
  await ana.createWith("lab", "Ana");
  expect(ana.problem).toMatch(/Couldn't connect/);
  expect(served!.rooms.size).toBe(0);
});
