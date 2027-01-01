import { FieldError } from "@sprocket/ui/chrome/field";
import { RiHeartFill, RiHeartLine } from "@remixicon/react";
import { Button } from "@sprocket/ui/chrome/button";
import { useState } from "react";
import { PageError } from "#lib/pageError.ts";
import { ButtonLink } from "#lib/ui/ButtonLink.tsx";
import { setLike } from "./setLike.ts";
import type { LikeState } from "./state.ts";

/** Give it the project's id as its `key`, because it keeps what someone pressed. */
export function LikeButton({ id, state }: { id: string; state: LikeState }) {
  const [liked, setLiked] = useState(state.liked);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string>();
  const count = state.count + Number(liked) - Number(state.liked);
  const label = (
    <>
      {liked ? <RiHeartFill className="text-destructive" /> : <RiHeartLine />}
      <span className="text-muted-fg tabular-nums">
        {count.toLocaleString("en-US")}
        <span className="sr-only">{count === 1 ? " like" : " likes"}</span>
      </span>
    </>
  );

  if (state.can === "sign-in")
    return (
      <ButtonLink variant="ghost" to="/signin" search={{ next: `/projects/id/${id}` }}>
        {label}
      </ButtonLink>
    );

  async function toggle() {
    const next = !liked;
    setLiked(next);
    setProblem(undefined);
    setSaving(true);
    try {
      await setLike({ data: { id, liked: next } });
    } catch (error) {
      setLiked(!next);
      setProblem(error instanceof PageError ? error.message : "Something went wrong");
    }
    setSaving(false);
  }

  return (
    <div className="relative">
      <Button
        variant="ghost"
        size="lg"
        aria-pressed={liked}
        disabledWhy={state.can === "yes" ? undefined : "Your account can't like projects"}
        onClick={() => {
          if (!saving) void toggle();
        }}
      >
        {label}
      </Button>
      <FieldError className="absolute top-full right-0 z-10 mt-1 w-max max-w-64 text-right">
        {problem}
      </FieldError>
    </div>
  );
}
