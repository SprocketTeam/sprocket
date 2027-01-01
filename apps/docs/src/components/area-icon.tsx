import {
  RiCodeSSlashLine,
  RiGamepadLine,
  RiGraduationCapLine,
  RiHammerLine,
  RiLayoutMasonryLine,
  RiLifebuoyLine,
  RiPuzzle2Line,
  type RemixiconComponentType,
} from "@remixicon/react";
import type { AreaIcon } from "../lib/areas.ts";

const ICONS: Record<AreaIcon, RemixiconComponentType> = {
  support: RiLifebuoyLine,
  studio: RiLayoutMasonryLine,
  language: RiCodeSSlashLine,
  build: RiGamepadLine,
  extensions: RiPuzzle2Line,
  academy: RiGraduationCapLine,
  development: RiHammerLine,
};

export const isAreaIcon = (name: string): name is AreaIcon => Object.hasOwn(ICONS, name);

export function AreaIconImage({ icon, className }: { icon: AreaIcon; className?: string }) {
  const Icon = ICONS[icon];
  return <Icon className={className} aria-hidden />;
}
