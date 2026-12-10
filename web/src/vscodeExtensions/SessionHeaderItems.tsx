import { Component, lazy, Suspense, useSyncExternalStore, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { usePrefersReducedMotion } from "@/hooks/usePrefersReducedMotion";
import {
  sessionHeaderItems,
  type SessionHeaderItemRegistry,
  type SessionHeaderNumberSnapshot,
} from "./sessionHeaderItems";

// Code-split: only an item with a `number` loads the animated number (and its library).
const AnimatedHeaderNumber = lazy(() => import("./AnimatedHeaderNumber"));

const ITEM_CLASS =
  "hidden h-6 shrink-0 items-center whitespace-nowrap px-1 text-sm tabular-nums md:inline-flex";

/**
 * The animated number is decoration over the item's text: if its chunk fails to load or it
 * throws, the item keeps drawing its text instead of taking down the header.
 */
class HeaderNumberBoundary extends Component<
  { fallback: ReactNode; children: ReactNode },
  { failed: boolean }
> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override componentDidCatch(error: Error) {
    console.warn(
      "[omnigent-extensions] the animated header number failed; showing its text",
      error,
    );
  }

  override render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

/** An item's number, animated unless the system asks for reduced motion; `text` is its label. */
export function HeaderItemNumber({
  text,
  number,
}: {
  text: string;
  number: SessionHeaderNumberSnapshot;
}) {
  const prefersReducedMotion = usePrefersReducedMotion();
  const fallback = <span aria-hidden>{text}</span>;
  return (
    <>
      <span className="sr-only">{text}</span>
      <HeaderNumberBoundary fallback={fallback}>
        <Suspense fallback={fallback}>
          <AnimatedHeaderNumber number={number} animated={!prefersReducedMotion} />
        </Suspense>
      </HeaderNumberBoundary>
    </>
  );
}

/**
 * Extension-contributed header items, in display order. Desktop only, like the
 * agent info button it sits beside. Renders nothing (no wrapper) when empty.
 */
export function SessionHeaderItems({
  registry = sessionHeaderItems,
}: {
  registry?: SessionHeaderItemRegistry;
}) {
  const items = useSyncExternalStore(registry.subscribe, registry.getSnapshot);
  return items.map((item) => {
    const label = (
      <span
        key={item.key}
        data-testid={`session-header-item-${item.key}`}
        data-extension-id={item.extensionId}
        className={cn(ITEM_CLASS, item.color === undefined && "text-muted-foreground")}
        style={item.color === undefined ? undefined : { color: item.color }}
        // Focusable only when there is a tooltip to reveal from the keyboard.
        tabIndex={item.tooltip ? 0 : undefined}
        data-animated-number={item.number ? "" : undefined}
      >
        {item.number ? <HeaderItemNumber text={item.text} number={item.number} /> : item.text}
      </span>
    );
    if (!item.tooltip) return label;
    return (
      <Tooltip key={item.key}>
        <TooltipTrigger asChild>{label}</TooltipTrigger>
        <TooltipContent>{item.tooltip}</TooltipContent>
      </Tooltip>
    );
  });
}
