import {
  RiAlignCenter,
  RiCheckboxLine,
  RiCodeBlock,
  RiCropLine,
  RiCursorLine,
  RiDragMove2Line,
  RiDropdownList,
  RiEmotionLine,
  RiEqualizerLine,
  RiFileEditLine,
  RiFileTextLine,
  RiFontSize,
  RiGamepadLine,
  RiHeading,
  RiImageLine,
  RiInputField,
  RiListRadio,
  RiSearchEyeLine,
  RiStarSmileLine,
  RiLandscapeLine,
  RiPriceTag3Line,
  RiLayoutGridLine,
  RiLayoutRowLine,
  RiLink,
  RiListUnordered,
  RiNumbersLine,
  RiPagesLine,
  RiProgress3Line,
  RiScrollToBottomLine,
  RiSendPlaneLine,
  RiSeparator,
  RiShapesLine,
  RiSquareLine,
  RiStackLine,
  RiParagraph,
  RiText,
  RiTimerLine,
  RiMusic2Line,
  RiFilmLine,
  RiToggleLine,
  type RemixiconComponentType,
  RiCameraLine,
  RiWindow2Line,
} from "@remixicon/react";
import { cn } from "@sprocket/ui/lib/utils";
import { isA, type NodeClassName, type SceneKind } from "../../project/model.ts";

const ICONS: Record<NodeClassName, RemixiconComponentType> = {
  Node: RiCodeBlock,
  Timer: RiTimerLine,
  Audio: RiMusic2Line,
  Animation: RiFilmLine,
  Control: RiSquareLine,
  Layout: RiLayoutRowLine,
  Clickable: RiCursorLine,
  TextField: RiInputField,
  Container: RiLayoutRowLine,
  Grid: RiLayoutGridLine,
  Panel: RiSquareLine,
  Dialog: RiWindow2Line,
  Center: RiAlignCenter,
  Scroll: RiScrollToBottomLine,
  Form: RiFileEditLine,
  Field: RiPriceTag3Line,
  Label: RiText,
  Paragraph: RiParagraph,
  Heading: RiHeading,
  Link: RiLink,
  Image: RiImageLine,
  Icon: RiStarSmileLine,
  Separator: RiSeparator,
  ProgressBar: RiProgress3Line,
  List: RiListUnordered,
  Button: RiCursorLine,
  SubmitButton: RiSendPlaneLine,
  CheckBox: RiCheckboxLine,
  Switch: RiToggleLine,
  TextInput: RiInputField,
  TextArea: RiFileTextLine,
  Picker: RiDropdownList,
  Dropdown: RiDropdownList,
  Combobox: RiSearchEyeLine,
  Option: RiListRadio,
  Range: RiEqualizerLine,
  Slider: RiEqualizerLine,
  NumberInput: RiNumbersLine,
  Canvas: RiGamepadLine,
  Node2D: RiDragMove2Line,
  Group2D: RiDragMove2Line,
  Camera2D: RiCameraLine,
  Subscenes: RiStackLine,
  Subpages: RiStackLine,
  Sprite: RiEmotionLine,
  Text2D: RiFontSize,
  Shape2D: RiShapesLine,
  Mask2D: RiCropLine,
};

export function SceneIcon({ type, className }: { type: SceneKind; className?: string }) {
  const Icon = type === "2d" ? RiLandscapeLine : RiPagesLine;
  return (
    <Icon
      aria-hidden
      className={cn("size-3.5 shrink-0", type === "2d" ? "text-info" : "text-success", className)}
    />
  );
}

export function NodeIcon({ type, className }: { type: NodeClassName; className?: string }) {
  const Icon = ICONS[type];
  return (
    <Icon
      aria-hidden
      className={cn(
        "size-3.5 shrink-0",
        isA(type, "Control") && type !== "Canvas"
          ? "text-success"
          : isA(type, "Node2D") || type === "Canvas"
            ? "text-info"
            : "text-muted-fg",
        className,
      )}
    />
  );
}
