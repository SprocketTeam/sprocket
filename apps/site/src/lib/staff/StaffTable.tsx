import { cn } from "@sprocket/ui/lib/utils";
import type { ComponentProps, ReactNode } from "react";

/** A table that keeps its rounded corners when the last row is pointed at. */
export function StaffTable({ heads, children }: { heads: string[]; children: ReactNode }) {
  return (
    <div className="overflow-x-auto rounded-xl bg-card">
      <table className="w-full border-separate border-spacing-0 text-left text-sm">
        <thead className="text-xs text-muted-fg">
          <tr>
            {heads.map((head, i) => (
              <th
                key={head}
                scope="col"
                className="h-9 px-4 font-normal whitespace-nowrap not-first:pl-0"
              >
                {/* The last column has buttons, which say what they do. */}
                {i === heads.length - 1 && head === "Actions" ? (
                  <span className="sr-only">{head}</span>
                ) : (
                  head
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

export const StaffRow = ({ className, ...props }: ComponentProps<"tr">) => (
  <tr className={cn("motion-hover hover:bg-accent/60 *:border-t", className)} {...props} />
);

export const Cell = ({ className, ...props }: ComponentProps<"td">) => (
  <td className={cn("px-4 py-2.5 align-top not-first:pl-0", className)} {...props} />
);
