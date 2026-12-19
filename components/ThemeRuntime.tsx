"use client";

import { useEffect } from "react";
import { applyThemeMode, applyThemePreferences, getStoredThemeMode } from "@/lib/theme";

export default function ThemeRuntime() {
  useEffect(() => {
    applyThemePreferences();
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => {
      if (getStoredThemeMode() === "system") applyThemeMode("system");
    };
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  return null;
}
