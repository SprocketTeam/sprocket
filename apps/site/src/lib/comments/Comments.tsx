import { FieldError } from "@sprocket/ui/chrome/field";
import { Button } from "@sprocket/ui/chrome/button";
import { Skeleton } from "@sprocket/ui/chrome/skeleton";
import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { loadComments } from "./commentActions.ts";
import { CommentRow } from "./CommentRow.tsx";
import type { CommentList, CommentView } from "./comments.ts";
import { WriteComment } from "./WriteComment.tsx";

/** Comments on a shared project. They load after the page, so a slow answer doesn't hold up the project. */
export function Comments({ shareId }: { shareId: string }) {
  const [list, setList] = useState<CommentList>();
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [tries, setTries] = useState(0);

  useEffect(() => {
    let live = true;
    setList(undefined);
    setFailed(false);
    loadComments({ data: { shareId } }).then(
      (next) => live && setList(next),
      () => live && setFailed(true),
    );
    return () => {
      live = false;
    };
  }, [shareId, tries]);

  if (list?.state === "none") return null;

  const change = (edit: (comments: CommentView[]) => CommentView[]) =>
    setList((now) => (now?.state === "on" ? { ...now, comments: edit(now.comments) } : now));

  async function more(after: string) {
    setBusy(true);
    setFailed(false);
    try {
      const next = await loadComments({ data: { shareId, after } });
      setList((now) => {
        if (now?.state !== "on" || next.state !== "on") return next;
        const had = new Set(now.comments.map(({ id }) => id));
        return {
          ...next,
          comments: [...now.comments, ...next.comments.filter(({ id }) => !had.has(id))],
        };
      });
    } catch {
      setFailed(true);
    }
    setBusy(false);
  }

  return (
    <section aria-labelledby="comments" className="grid w-full max-w-3xl gap-4 pt-6">
      <h2 id="comments" className="font-heading text-lg font-medium">
        Comments
      </h2>
      {!list && !failed && (
        <div className="grid gap-3" role="status" aria-label="Loading">
          <Skeleton className="h-16" />
          <Skeleton className="h-10" />
          <Skeleton className="h-10" />
        </div>
      )}
      {list?.state === "signedOut" && (
        <p className="text-sm text-muted-fg">
          <Link className="link text-fg" to="/signin" search={{ next: `/projects/id/${shareId}` }}>
            Sign in
          </Link>{" "}
          to see comments
        </p>
      )}
      {list?.state === "off" && <p className="text-sm text-muted-fg">Comments are off</p>}
      {list?.state === "on" && (
        <>
          <WriteComment
            shareId={shareId}
            onSent={(comment) => change((comments) => [comment, ...comments])}
          />
          {!list.comments.length && <p className="text-sm text-muted-fg">No comments</p>}
          <ul className="grid divide-y">
            {list.comments.map((comment) => (
              <CommentRow
                key={comment.id}
                comment={comment}
                onDeleted={() =>
                  change((comments) => comments.filter(({ id }) => id !== comment.id))
                }
                onReported={() =>
                  change((comments) =>
                    comments.map((c) => (c.id === comment.id ? { ...c, reported: true } : c)),
                  )
                }
              />
            ))}
          </ul>
        </>
      )}
      {failed && <FieldError className="text-sm">Couldn't load comments</FieldError>}
      {failed && !list && (
        <div>
          <Button size="lg" variant="outline" onClick={() => setTries((n) => n + 1)}>
            Try Again
          </Button>
        </div>
      )}
      {list?.state === "on" && list.next && (
        <div>
          <Button
            size="lg"
            variant="outline"
            disabled={busy}
            onClick={() => list.next && void more(list.next)}
          >
            Show More
          </Button>
        </div>
      )}
    </section>
  );
}
