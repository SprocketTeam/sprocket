import { RiCheckLine, RiFileCopyLine } from "@remixicon/react";
import { Button } from "@sprocket/ui/chrome/button";
import { useState } from "react";

export function CopyButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      variant="ghost"
      size="icon-xs"
      aria-label={label}
      tooltip={copied ? "Copied" : label}
      onClick={() =>
        void navigator.clipboard.writeText(text).then(() => {
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        })
      }
    >
      {copied ? <RiCheckLine /> : <RiFileCopyLine />}
    </Button>
  );
}
