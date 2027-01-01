import {
  RiAlertLine,
  RiArrowLeftSLine,
  RiArrowRightLine,
  RiBookOpenLine,
  RiCheckLine,
  RiExpandDiagonalLine,
  RiFlaskLine,
  RiCheckboxCircleLine,
  RiCodeLine,
  RiErrorWarningLine,
  RiGlobalLine,
  RiInformationLine,
  RiKeyboardLine,
  RiRoadMapLine,
  RiSaveLine,
  RiServerLine,
  RiStarLine,
  RiTimeLine,
  RiUser3Line,
  type RemixiconComponentType,
} from "@remixicon/react";
import type { PanelIcon, StatusBarIcon } from "@sprocket/lang";

/** Extensions name an icon from this set; they never send their own images or SVG. */
export const EXTENSION_ICONS: Record<StatusBarIcon, RemixiconComponentType> = {
  info: RiInformationLine,
  success: RiCheckboxCircleLine,
  warning: RiAlertLine,
  error: RiErrorWarningLine,
  time: RiTimeLine,
  code: RiCodeLine,
  keyboard: RiKeyboardLine,
  network: RiGlobalLine,
  save: RiSaveLine,
  flask: RiFlaskLine,
  book: RiBookOpenLine,
  map: RiRoadMapLine,
};

export const PANEL_ICONS: Record<PanelIcon, RemixiconComponentType> = {
  ...EXTENSION_ICONS,
  back: RiArrowLeftSLine,
  forward: RiArrowRightLine,
  expand: RiExpandDiagonalLine,
  check: RiCheckLine,
  user: RiUser3Line,
  star: RiStarLine,
  server: RiServerLine,
};
