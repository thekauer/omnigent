// A count badge in a menu row: the number drawn, and what it counts for a screen reader.

import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { TAB_BADGE_BASE } from "./railTabs";

export function MenuBadge({
  label,
  className,
  children,
}: {
  /** What the count means, read instead of the bare number ("3 new"). */
  label: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <span className={cn(TAB_BADGE_BASE, "ml-auto", className)}>
      <span aria-hidden>{children}</span>
      <span className="sr-only">{`, ${label}`}</span>
    </span>
  );
}
