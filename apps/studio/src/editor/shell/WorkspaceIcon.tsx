import { knownIcon, WORKSPACE_ICON_CHOICES } from "./workspaceIcons.ts";

export function WorkspaceIcon({ name, className }: { name?: string; className?: string }) {
  const { icon: Icon } = WORKSPACE_ICON_CHOICES[knownIcon(name)];
  return <Icon className={className} />;
}
