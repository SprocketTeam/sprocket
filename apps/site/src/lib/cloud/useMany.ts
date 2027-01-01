import { toast } from "@sprocket/ui/chrome/toast";
import { useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { errorOf } from "#lib/account/client.ts";
import { AT_ONCE, deleteForever, moveToTrash, restoreFromTrash } from "./actions.ts";

type Change<T> = (options: { data: { ids: string[] } }) => Promise<{ done: T[]; problem?: string }>;

/** In parts that one request can do. What was done before a problem stays done. */
async function inParts<T>(ids: string[], change: Change<T>) {
  const done: T[] = [];
  for (let i = 0; i < ids.length; i += AT_ONCE) {
    const part = await change({ data: { ids: ids.slice(i, i + AT_ONCE) } }).catch(
      (error: unknown) => ({ done: [], problem: errorOf(error, "Couldn't save. Try again.") }),
    );
    done.push(...part.done);
    if (part.problem) return { done, problem: part.problem };
  }
  return { done };
}

export interface Named {
  id: string;
  name: string;
}

const named = (files: Named[], many = files.length) =>
  many === 1 ? `“${files[0]!.name}”` : `${many} projects`;

/** Says that projects went to the trash, with Undo. `trash` has their IDs there. */
export const toastMoved = (what: string, trash: string[], refresh: () => Promise<unknown>) =>
  toast(`Moved ${what} to the trash`, {
    ...(trash.length && {
      action: {
        label: "Undo",
        onAction: () =>
          void inParts(trash, restoreFromTrash).then(async ({ problem }) => {
            await refresh();
            if (problem) toast("Couldn't undo", { type: "error", description: problem });
          }),
      },
    }),
  });

export function useMany() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();

  async function run<T>(files: Named[], change: Change<T>, said: (what: string) => void) {
    setBusy(true);
    setProblem(undefined);
    const { done, problem } = await inParts(
      files.map(({ id }) => id),
      change,
    );
    await router.invalidate();
    setProblem(problem);
    setBusy(false);
    if (done.length) said(named(files, done.length));
    return done;
  }

  return {
    busy,
    problem,
    trash: async (files: Named[]) => {
      const moved: string[] = [];
      await run(
        files,
        async (options) => {
          const part = await moveToTrash(options);
          moved.push(...part.done.flatMap((id) => id ?? []));
          return part;
        },
        (what) => toastMoved(what, moved, () => router.invalidate()),
      );
    },
    restore: (files: Named[]) =>
      run(files, restoreFromTrash, (what) => toast(`Restored ${what}`, { type: "success" })),
    deleteForever: (files: Named[]) =>
      run(files, deleteForever, (what) => toast(`Deleted ${what}`)),
  };
}
