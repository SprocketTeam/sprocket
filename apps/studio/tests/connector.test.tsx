// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vite-plus/test";
import { useConnector, useConnectorLine, usePortRole } from "@sprocket/ui/hooks/use-connector";
import type { Connector } from "@sprocket/ui/lib/canvas-connect";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

test("a connector uses the newest options, shows its line, and lets go when its canvas closes", () => {
  let connector!: Connector;
  function Port({ name }: { name: string }) {
    return <i data-port={name}>{usePortRole(connector, name)}</i>;
  }
  function Canvas({ onConnect }: { onConnect: (from: string, to: string) => boolean }) {
    connector = useConnector({
      ports: () =>
        [...document.querySelectorAll<HTMLElement>("[data-port]")].map((el) => ({
          key: el.dataset.port!,
          el,
        })),
      label: (key) => key,
      onConnect,
    });
    const line = useConnectorLine(connector);
    return (
      <>
        <b>{line ? "drawing" : ""}</b>
        <Port name="a" />
        <Port name="b" />
      </>
    );
  }
  const box = document.body.appendChild(document.createElement("div"));
  const root = createRoot(box);
  const [old, now] = [vi.fn(() => true), vi.fn(() => true)];
  act(() => root.render(<Canvas onConnect={old} />));
  act(() => root.render(<Canvas onConnect={now} />));
  box.querySelectorAll("[data-port]").forEach((port, i) => {
    port.getBoundingClientRect = () => new DOMRect(i * 100, 0, 10, 10);
  });
  act(() => void connector.start("a"));
  expect(box.querySelector("b")!.textContent).toBe("drawing");
  expect(box.querySelector('[data-port="b"]')!.textContent).toBe("candidate");
  act(() => {
    connector.keydown(new KeyboardEvent("keydown", { key: "ArrowRight" }));
    connector.keydown(new KeyboardEvent("keydown", { key: "Enter" }));
  });
  expect(now).toHaveBeenCalledExactlyOnceWith("a", "b");
  expect(old).not.toHaveBeenCalled();
  expect(box.querySelector("b")!.textContent).toBe("");
  act(() => root.unmount());
  box.remove();
});
