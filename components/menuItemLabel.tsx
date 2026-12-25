import type { ReactNode } from "react";

export function menuItemLabel(icon: ReactNode, text: string) {
  return (
    <span className="tscloud-menu-label">
      {icon}
      <span>{text}</span>
    </span>
  ) as unknown as string;
}
