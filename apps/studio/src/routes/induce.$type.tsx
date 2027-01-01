import { createFileRoute, notFound } from "@tanstack/react-router";
import { useEffect } from "react";
import { Loading } from "../Loading.tsx";

const TYPES = ["crash", "load", "boot-failed", "boot-crashed"];

export const Route = createFileRoute("/induce/$type")({
  loader: ({ params }) => {
    if (!TYPES.includes(params.type)) throw notFound();
  },
  component: Induce,
});

function Induce() {
  const { type } = Route.useParams();
  if (type === "crash") throw new Error("Induced error for testing the error boundary");
  if (type === "load")
    throw new Error("Failed to fetch dynamically imported module: /assets/induced.js");
  return <Boot state={type === "boot-failed" ? "failed" : "crashed"} />;
}

function Boot({ state }: { state: "failed" | "crashed" }) {
  useEffect(() => {
    // The root clears data-boot when it mounts, which runs after this effect.
    const timer = setTimeout(() => {
      document.documentElement.dataset.boot = state;
      for (const el of document.querySelectorAll("[data-boot-error]"))
        el.textContent = "SyntaxError: Induced error for testing the boot screen";
    });
    return () => {
      clearTimeout(timer);
      delete document.documentElement.dataset.boot;
    };
  }, [state]);
  return <Loading />;
}
