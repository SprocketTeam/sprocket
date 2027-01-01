import type { Permission } from "@sprocket/lang";
import type { Endpoint } from "./host.ts";

// No imports at runtime, so these exist before anything that sets them, whatever the import order.
export const grants = new Map<string, readonly Permission[]>();
export const endpoints = new Map<string, Endpoint>();
export const pointState = new Map<string, string>();
