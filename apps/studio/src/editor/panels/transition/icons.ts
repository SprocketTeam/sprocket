import {
  RiArrowLeftRightLine,
  RiBubbleChartLine,
  RiContrast2Line,
  RiContrastDropLine,
  RiDoorOpenLine,
  RiFocus2Line,
  RiForbidLine,
  RiLayoutColumnLine,
  RiShapesLine,
  RiSliceLine,
  RiStackLine,
  RiZoomInLine,
  type RemixiconComponentType,
} from "@remixicon/react";
import type { TransitionKind } from "../../../project/model.ts";

export const TRANSITION_ICONS: Record<TransitionKind, RemixiconComponentType> = {
  none: RiForbidLine,
  fade: RiContrast2Line,
  dip: RiContrastDropLine,
  morph: RiShapesLine,
  slide: RiArrowLeftRightLine,
  cascade: RiStackLine,
  wipe: RiSliceLine,
  iris: RiFocus2Line,
  dots: RiBubbleChartLine,
  blinds: RiLayoutColumnLine,
  zoom: RiZoomInLine,
  door: RiDoorOpenLine,
};
