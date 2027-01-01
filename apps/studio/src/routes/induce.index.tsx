import { createFileRoute, Link } from "@tanstack/react-router";

const PAGES = [
  { to: "/induce/crash", label: "Crash", detail: "a render error (Error.tsx)" },
  { to: "/induce/load", label: "Load failure", detail: "a file didn't download (Error.tsx)" },
  { to: "/induce/not-found", label: "Not found", detail: "NotFound.tsx" },
  { to: "/induce/server", label: "Server error", detail: "the 500 page (serverError.ts)" },
  {
    to: "/induce/boot-failed",
    label: "Boot failed",
    detail: "before React runs (Loading.tsx)",
  },
  {
    to: "/induce/boot-crashed",
    label: "Boot crashed",
    detail: "before React runs (Loading.tsx)",
  },
];

export const Route = createFileRoute("/induce/")({
  component: InduceIndex,
});

function InduceIndex() {
  return (
    <main className="container mx-auto flex flex-col gap-2 p-4 pt-16">
      <h1 className="font-heading text-lg font-medium">Error pages</h1>
      <ul className="flex flex-col gap-1 text-sm">
        {PAGES.map((p) => (
          <li key={p.to}>
            <a href={p.to} className="link">
              {p.label}
            </a>{" "}
            <span className="text-muted-fg">{p.detail}</span>
          </li>
        ))}
      </ul>
      <Link to="/" className="link text-sm">
        Go home
      </Link>
    </main>
  );
}
