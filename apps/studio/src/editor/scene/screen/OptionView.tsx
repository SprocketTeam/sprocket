import { useContext } from "react";
import type { PropValue } from "../../../project/model.ts";
import { matches, PickContext } from "../pick.ts";
import { PickRow } from "../PickRow.tsx";

/** An Option in an open list. Typing hides it when it doesn't match, unless it's an action. */
export function OptionView({
  p,
  box,
  editing,
  onPicked,
  className,
  children,
}: {
  p: Record<string, PropValue>;
  box: Omit<React.HTMLAttributes<HTMLDivElement>, "value">;
  editing: boolean;
  onPicked: () => void;
  className: string;
  children?: React.ReactNode;
}) {
  const list = useContext(PickContext);
  const text = String(p.text);
  if (!p.action && list?.query && !matches(text, list.query)) return null;
  return (
    <PickRow
      {...box}
      text={text}
      icon={String(p.icon ?? "")}
      value={p.action ? null : text}
      disabled={!editing && p.disabled === true}
      onPicked={editing ? undefined : onPicked}
      className={className}
    >
      {children}
    </PickRow>
  );
}
