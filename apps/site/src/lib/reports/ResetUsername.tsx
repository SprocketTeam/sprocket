import { Button } from "@sprocket/ui/chrome/button";
import { Input } from "@sprocket/ui/chrome/input";
import type { SubmitEvent } from "react";

export function ResetUsername({
  username,
  onSubmit,
}: {
  username: string;
  onSubmit: (event: SubmitEvent<HTMLFormElement>) => void;
}) {
  return (
    <form key={username} className="flex flex-wrap gap-2" onSubmit={onSubmit}>
      <Input
        name="username"
        defaultValue={username}
        required
        aria-label="Username to reset"
        className="h-8 w-auto min-w-48 flex-1 text-sm"
      />
      <Button type="submit" size="lg" name="action" value="username" variant="outline">
        Reset Username
      </Button>
    </form>
  );
}
