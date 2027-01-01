import type { ErrorComponentProps } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ErrorFallback, type Caught } from "./errors/ErrorFallback.tsx";
import { protectWork } from "./errors/protect.ts";

export function Error({ error, info }: ErrorComponentProps) {
  const [caught] = useState<Caught>(() => ({
    error,
    componentStack: info?.componentStack,
    where: "Page",
    time: Date.now(),
  }));
  useEffect(() => {
    protectWork("Page crashed");
  }, []);

  return <ErrorFallback scope="page" caught={caught} onReload={() => location.reload()} />;
}
