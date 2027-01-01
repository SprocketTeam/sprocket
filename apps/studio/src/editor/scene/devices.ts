import {
  RiAspectRatioLine,
  RiComputerLine,
  RiSmartphoneLine,
  RiTabletLine,
} from "@remixicon/react";
import { createRequest } from "../../extensions/requests.ts";

export interface Size {
  width: number;
  height: number;
}

export const DEVICES = {
  responsive: { size: null, icon: RiAspectRatioLine, label: "Responsive" },
  phone: { size: { width: 390, height: 844 }, icon: RiSmartphoneLine, label: "Phone" },
  tablet: { size: { width: 820, height: 1180 }, icon: RiTabletLine, label: "Tablet" },
  desktop: { size: { width: 1280, height: 800 }, icon: RiComputerLine, label: "Desktop" },
} as const;

export type Device = keyof typeof DEVICES;

export const DEVICE_NAMES = Object.keys(DEVICES) as Device[];

/** The size the docked App view shows an app at; Responsive fills the view. */
export const appDevice = createRequest<Device>("responsive");

/** The scale that fits a screen in the room there is, never larger than its real size. */
export function fitScale(size: Size, room: Size): number {
  if (room.width <= 0 || room.height <= 0) return 1;
  const scale = Math.min(1, room.width / size.width, room.height / size.height);
  // Rounded down, so the screen never comes out a pixel too big and adds a scrollbar.
  return Math.max(0.05, Math.floor(scale * 1000) / 1000);
}
