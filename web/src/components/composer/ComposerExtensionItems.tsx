// The composer's extension items, drawn by the host (a lazy chunk: loaded only once an
// extension shows an item). The `after` slot measures the items and the room the bar leaves
// them, plans which groups collapse into summaries (composerItemsLayout.ts) and shares the plan
// with the `before` and `right` slots. Every tooltip and list names the extension.

import {
  type KeyboardEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { DEFAULT_RAIL_VIEW_ICON, railViewIcon } from "@/shell/railViewIcons";
import {
  type ComposerItemGroup,
  type ComposerItemSnapshot,
  ComposerItemAlignment,
  declaredGroupOf,
  groupKey,
  useComposerItems,
} from "@/vscodeExtensions/composerItems";
import { HeaderItemNumber } from "@/vscodeExtensions/SessionHeaderItems";
import {
  composerItemProvenance,
  runComposerItemCommand,
} from "@/vscodeExtensions/composerItemCommands";
import { useWorkbenchScope } from "@/workbench/workbenchScope";
import type { ComposerItemsSlotName, ComposerItemsView } from "./ComposerItemsSlot";
import {
  type ComposerItemsPlan,
  type LayoutSummaryWidths,
  type LayoutUnit,
  planComposerItems,
} from "./composerItemsLayout";

/** The gap between two items in a slot (`gap-1`). */
const ITEM_GAP = 4;
const HOVER_OPEN_MS = 200;
const HOVER_CLOSE_MS = 150;
/** Where the pull request chip sits when no built-in entry says otherwise. */
const DEFAULT_PULL_REQUESTS_PRIORITY = 1000;

const CHIP_CLASS =
  "flex h-6 shrink-0 items-center gap-1 whitespace-nowrap rounded px-1 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50";

function toneClass(item: ComposerItemSnapshot): string | undefined {
  if (item.color !== undefined) return undefined;
  if (item.tone === "warning") return "text-warning";
  if (item.tone === "error") return "text-destructive";
  return "text-muted-foreground hover:text-foreground";
}

function ItemIcon({ name }: { name: string | undefined }) {
  if (name === undefined) return null;
  const Icon = railViewIcon(name) ?? DEFAULT_RAIL_VIEW_ICON;
  return <Icon className="size-3.5 shrink-0" aria-hidden />;
}

/** Which slot an item draws in: right items on the right, left ones around the PR chip. */
function slotOf(item: ComposerItemSnapshot, pullRequestsPriority: number): ComposerItemsSlotName {
  if (item.alignment === ComposerItemAlignment.BeforeModelPicker) return "modelPicker";
  if (item.alignment === ComposerItemAlignment.Right) return "right";
  return item.priority > pullRequestsPriority ? "before" : "after";
}

interface Resolved {
  readonly byKey: ReadonlyMap<string, ComposerItemSnapshot>;
  readonly groupOf: (item: ComposerItemSnapshot) => ComposerItemGroup | undefined;
  readonly slotOfKey: (key: string) => ComposerItemsSlotName;
}

function useResolved(view: ComposerItemsView): Resolved {
  const { builtIns } = useComposerItems();
  const pullRequestsPriority =
    builtIns.get("pullRequests")?.priority ?? DEFAULT_PULL_REQUESTS_PRIORITY;
  return useMemo(() => {
    const byKey = new Map(view.items.map((item) => [item.key, item]));
    return {
      byKey,
      groupOf: (item) => declaredGroupOf(item, view.groups),
      slotOfKey: (key) => {
        const item = byKey.get(key);
        return item ? slotOf(item, pullRequestsPriority) : "after";
      },
    };
  }, [view.items, view.groups, pullRequestsPriority]);
}

const unitKey = (unit: LayoutUnit) =>
  unit.kind === "item" ? `item ${unit.key}` : `summary ${unit.group} ${unit.iconOnly}`;

function samePlan(a: ComposerItemsPlan | undefined, b: ComposerItemsPlan): boolean {
  if (!a || a.units.length !== b.units.length || a.hidden.length !== b.hidden.length) return false;
  return (
    a.units.every((unit, index) => unitKey(unit) === unitKey(b.units[index]!)) &&
    a.hidden.every((key, index) => key === b.hidden[index])
  );
}

/** Every item drawn on its own: the plan before anything is measured (and in jsdom). */
function expandedPlan(items: readonly ComposerItemSnapshot[]): ComposerItemsPlan {
  return { units: items.map((item) => ({ kind: "item", key: item.key })), hidden: [] };
}

export default function ComposerExtensionItems({
  view,
  slot,
}: {
  view: ComposerItemsView;
  slot: ComposerItemsSlotName;
}) {
  const resolved = useResolved(view);
  const shared = useSyncExternalStore(view.store.subscribe, view.store.getPlan, view.store.getPlan);
  const plan = (shared as ComposerItemsPlan | undefined) ?? expandedPlan(view.items);
  const units = plan.units.filter((unit) => {
    const first = unit.kind === "item" ? unit.key : unit.keys[0]!;
    return resolved.slotOfKey(first) === slot;
  });
  const ref = useCallback(
    (element: HTMLDivElement | null) => view.store.setElement(slot, element),
    [view.store, slot],
  );
  if (slot === "modelPicker") {
    // Not planned against the bar's room: each item draws in order, and the row clips them.
    return (
      <div
        ref={ref}
        data-composer-items-slot="modelPicker"
        className="flex min-w-0 shrink-0 items-center gap-1 overflow-hidden empty:hidden"
      >
        {view.pickerItems.map((item) => (
          <ItemChip key={item.key} item={item} />
        ))}
      </div>
    );
  }
  const drawn = units.map((unit) =>
    unit.kind === "item" ? (
      <ItemChip key={unitKey(unit)} item={resolved.byKey.get(unit.key)!} />
    ) : (
      <SummaryChip
        key={unitKey(unit)}
        group={view.groups.get(unit.group)!}
        items={unit.keys.map((key) => resolved.byKey.get(key)!)}
        iconOnly={unit.iconOnly}
      />
    ),
  );
  if (slot !== "after") {
    return (
      <div
        ref={ref}
        data-composer-items-slot={slot}
        className="flex min-w-0 shrink-[1000] items-center gap-1 overflow-hidden empty:hidden"
      >
        {drawn}
      </div>
    );
  }
  return (
    <PlanningSlot view={view} resolved={resolved} plan={shared as ComposerItemsPlan | undefined}>
      {(slotRef) => (
        <div
          ref={(element) => {
            ref(element);
            slotRef.current = element;
          }}
          data-composer-items-slot="after"
          className="relative flex min-w-0 flex-1 items-center gap-1 overflow-hidden"
        >
          {drawn}
        </div>
      )}
    </PlanningSlot>
  );
}

/** Measures the items and the room, plans, and shares the plan. */
function PlanningSlot({
  view,
  resolved,
  plan,
  children,
}: {
  view: ComposerItemsView;
  resolved: Resolved;
  plan: ComposerItemsPlan | undefined;
  children: (slotRef: { current: HTMLDivElement | null }) => ReactNode;
}) {
  const slotRef = useRef<HTMLDivElement | null>(null);
  const measureRef = useRef<HTMLDivElement | null>(null);
  const planRef = useRef(plan);
  planRef.current = plan;
  const grouped = useMemo(() => {
    const groups = new Map<string, { group: ComposerItemGroup; count: number }>();
    for (const item of view.items) {
      const group = resolved.groupOf(item);
      if (!group) continue;
      const key = groupKey(group.extensionId, group.id);
      const entry = groups.get(key) ?? { group, count: 0 };
      entry.count += 1;
      groups.set(key, entry);
    }
    return groups;
  }, [view.items, resolved]);

  useLayoutEffect(() => {
    const slot = slotRef.current;
    const layer = measureRef.current;
    if (!slot || !layer) return;
    const measure = () => {
      const elements = (["before", "after", "right"] as const).map((name) =>
        view.store.element(name),
      );
      const available = elements.reduce((total, element) => total + (element?.clientWidth ?? 0), 0);
      // Not laid out (hidden, or jsdom): draw every item.
      if (!(slot.clientWidth > 0) && !(available > 0)) {
        const expanded = expandedPlan(view.items);
        if (!samePlan(planRef.current, expanded)) view.store.setPlan(expanded);
        return;
      }
      const widthOf = (selector: string) =>
        layer.querySelector<HTMLElement>(selector)?.offsetWidth ?? 0;
      const items = view.items.map((item) => ({
        key: item.key,
        priority: item.priority,
        group: (() => {
          const group = resolved.groupOf(item);
          return group ? groupKey(group.extensionId, group.id) : undefined;
        })(),
        width: widthOf(`[data-measure-item="${CSS.escape(item.key)}"]`),
      }));
      const summaries = new Map<string, LayoutSummaryWidths>();
      for (const id of grouped.keys()) {
        summaries.set(id, {
          full: widthOf(`[data-measure-summary="${CSS.escape(id)}"][data-icon-only="false"]`),
          icon: widthOf(`[data-measure-summary="${CSS.escape(id)}"][data-icon-only="true"]`),
        });
      }
      const next = planComposerItems(items, summaries, available, ITEM_GAP);
      if (!samePlan(planRef.current, next)) view.store.setPlan(next);
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(slot);
    observer.observe(layer);
    for (const name of ["before", "right"] as const) {
      const element = view.store.element(name);
      if (element) observer.observe(element);
    }
    return () => observer.disconnect();
  }, [view, resolved, grouped]);

  return (
    <>
      {children(slotRef)}
      {/* Off-screen copies, for their natural widths; never focusable or announced. */}
      <div
        ref={measureRef}
        aria-hidden
        inert
        data-composer-items-measure=""
        className="pointer-events-none invisible fixed top-0 left-0 flex w-max items-center gap-1"
      >
        {view.items.map((item) => (
          <span key={item.key} data-measure-item={item.key} className={CHIP_CLASS}>
            <ItemIcon name={item.icon} />
            {item.text !== "" && <span>{item.text}</span>}
          </span>
        ))}
        {[...grouped].flatMap(([key, { group, count }]) =>
          [false, true].map((iconOnly) => (
            <span
              key={`${group.id} ${iconOnly}`}
              data-measure-summary={key}
              data-icon-only={String(iconOnly)}
              className={CHIP_CLASS}
            >
              <ItemIcon name={group.icon ?? "paperclip"} />
              {!iconOnly && <span className="tabular-nums">{count}</span>}
            </span>
          )),
        )}
      </div>
    </>
  );
}

function Provenance({ extensionId }: { extensionId: string }) {
  return (
    <span data-composer-item-provenance="" className="text-xs text-muted-foreground">
      {composerItemProvenance(extensionId)}
    </span>
  );
}

/** Moves focus between a list's rows with the arrow keys. */
function onRowsKeyDown(event: KeyboardEvent<HTMLElement>) {
  if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
  const rows = [...event.currentTarget.querySelectorAll<HTMLElement>("[data-composer-item-row]")];
  if (rows.length === 0) return;
  event.preventDefault();
  const index = rows.indexOf(document.activeElement as HTMLElement);
  const step = event.key === "ArrowDown" ? 1 : -1;
  rows[(index + step + rows.length) % rows.length]?.focus();
}

/** An item as a list section: a heading row (its icon, text, its command), then its rows. */
export function ComposerItemListSection({
  item,
  onPicked,
  heading = true,
}: {
  item: ComposerItemSnapshot;
  onPicked: () => void;
  heading?: boolean;
}) {
  const scope = useWorkbenchScope();
  const run = (command: ComposerItemSnapshot["command"]) => {
    if (!command) return;
    onPicked();
    runComposerItemCommand(scope, item.extensionId, command);
  };
  const rowClass =
    "flex w-full min-w-0 items-center gap-2 rounded px-1.5 py-1 text-left text-ui hover:bg-muted focus-visible:bg-muted focus-visible:outline-none disabled:cursor-default disabled:hover:bg-transparent";
  const list = item.tooltipList;
  return (
    <div data-composer-item-section={item.key} className="flex flex-col">
      {heading && (
        <button
          type="button"
          data-composer-item-row=""
          disabled={!item.command}
          onClick={() => run(item.command)}
          className={cn(rowClass, "font-medium")}
        >
          <ItemIcon name={item.icon} />
          <span className="truncate">{item.text || list?.title || item.accessibilityLabel}</span>
        </button>
      )}
      {list?.title && !heading && (
        <div className="px-1.5 py-1 text-xs font-medium text-muted-foreground">{list.title}</div>
      )}
      {list?.rows.map((row) => (
        <button
          key={row.id}
          type="button"
          data-composer-item-row=""
          disabled={!row.command}
          onClick={() => run(row.command)}
          className={cn(rowClass, heading && "pl-6")}
        >
          <ItemIcon name={row.icon} />
          <span className="min-w-0 truncate">{row.label}</span>
          {row.description && (
            <span className="ml-auto min-w-0 shrink truncate pl-2 text-xs text-muted-foreground">
              {row.description}
            </span>
          )}
        </button>
      ))}
      {!list && item.tooltip && heading && (
        <div className="px-1.5 pb-1 pl-6 text-xs text-muted-foreground">{item.tooltip}</div>
      )}
    </div>
  );
}

/** A popover that opens on hover (desktop), on click and from the keyboard (ArrowDown). */
function HoverList({
  renderTrigger,
  label,
  children,
  testId,
}: {
  renderTrigger: (props: {
    onPointerEnter: () => void;
    onPointerLeave: () => void;
    onKeyDown: (event: KeyboardEvent<HTMLElement>) => void;
    toggle: () => void;
    open: boolean;
  }) => ReactNode;
  label: string;
  children: (close: () => void) => ReactNode;
  testId: string;
}) {
  const [open, setOpen] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const contentRef = useRef<HTMLDivElement | null>(null);
  const clear = () => {
    if (timer.current !== undefined) clearTimeout(timer.current);
    timer.current = undefined;
  };
  useEffect(() => clear, []);
  const later = (next: boolean, ms: number) => {
    clear();
    timer.current = setTimeout(() => setOpen(next), ms);
  };
  const close = () => {
    clear();
    setOpen(false);
  };
  const hover = {
    onPointerEnter: () => later(true, HOVER_OPEN_MS),
    onPointerLeave: () => later(false, HOVER_CLOSE_MS),
  };
  return (
    <Popover open={open} onOpenChange={(next) => (next ? setOpen(true) : close())}>
      <PopoverAnchor asChild>
        {renderTrigger({
          ...hover,
          open,
          toggle: () => {
            clear();
            setOpen((value) => !value);
          },
          onKeyDown: (event) => {
            if (event.key !== "ArrowDown") return;
            event.preventDefault();
            clear();
            setOpen(true);
            requestAnimationFrame(() =>
              contentRef.current
                ?.querySelector<HTMLElement>("[data-composer-item-row]:not(:disabled)")
                ?.focus(),
            );
          },
        })}
      </PopoverAnchor>
      <PopoverContent
        ref={contentRef}
        data-testid={testId}
        aria-label={label}
        side="top"
        align="start"
        sideOffset={4}
        collisionPadding={16}
        className="w-80 gap-1 p-1.5"
        onOpenAutoFocus={(event) => event.preventDefault()}
        onPointerEnter={() => clear()}
        onPointerLeave={hover.onPointerLeave}
        onKeyDown={onRowsKeyDown}
      >
        {children(close)}
      </PopoverContent>
    </Popover>
  );
}

function ItemChip({ item }: { item: ComposerItemSnapshot }) {
  const scope = useWorkbenchScope();
  const style = item.color === undefined ? undefined : { color: item.color };
  const label = item.accessibilityLabel ?? (item.text || item.tooltip || item.key);
  const body = (
    <>
      <ItemIcon name={item.icon} />
      {item.number ? (
        <span className="truncate tabular-nums">
          <HeaderItemNumber text={item.text} number={item.number} />
        </span>
      ) : (
        item.text !== "" && <span className="truncate">{item.text}</span>
      )}
    </>
  );
  const commonProps = {
    "data-composer-item": item.key,
    "data-extension-id": item.extensionId,
    "data-tone": item.tone,
    style,
  };
  if (item.tooltipList) {
    return (
      <HoverList
        testId="composer-item-list"
        label={`${label} (${composerItemProvenance(item.extensionId)})`}
        renderTrigger={({ onPointerEnter, onPointerLeave, onKeyDown, toggle, open }) => (
          <button
            type="button"
            {...commonProps}
            aria-label={label}
            aria-expanded={open}
            aria-haspopup="dialog"
            onPointerEnter={onPointerEnter}
            onPointerLeave={onPointerLeave}
            onKeyDown={onKeyDown}
            onClick={() =>
              item.command
                ? runComposerItemCommand(scope, item.extensionId, item.command)
                : toggle()
            }
            className={cn(CHIP_CLASS, toneClass(item))}
          >
            {body}
          </button>
        )}
      >
        {(close) => (
          <>
            <ComposerItemListSection item={item} onPicked={close} heading={false} />
            <div className="px-1.5 pt-1">
              <Provenance extensionId={item.extensionId} />
            </div>
          </>
        )}
      </HoverList>
    );
  }
  const chip = item.command ? (
    <button
      type="button"
      {...commonProps}
      aria-label={label}
      onClick={() => runComposerItemCommand(scope, item.extensionId, item.command!)}
      className={cn(CHIP_CLASS, toneClass(item))}
    >
      {body}
    </button>
  ) : (
    <span
      {...commonProps}
      aria-label={label}
      role="status"
      tabIndex={item.tooltip ? 0 : undefined}
      className={cn(CHIP_CLASS, toneClass(item))}
    >
      {body}
    </span>
  );
  return (
    <TooltipProvider delayDuration={HOVER_OPEN_MS}>
      <Tooltip>
        <TooltipTrigger asChild>{chip}</TooltipTrigger>
        <TooltipContent side="top" className="flex max-w-72 flex-col gap-0.5">
          {item.tooltip && <span>{item.tooltip}</span>}
          <Provenance extensionId={item.extensionId} />
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

function SummaryChip({
  group,
  items,
  iconOnly,
}: {
  group: ComposerItemGroup;
  items: readonly ComposerItemSnapshot[];
  iconOnly: boolean;
}) {
  const label = `${group.label} (${items.length})`;
  return (
    <HoverList
      testId="composer-items-summary-list"
      label={`${label}, ${composerItemProvenance(group.extensionId)}`}
      renderTrigger={({ onPointerEnter, onPointerLeave, onKeyDown, toggle, open }) => (
        <button
          type="button"
          data-composer-items-summary={group.id}
          data-extension-id={group.extensionId}
          aria-label={label}
          aria-expanded={open}
          aria-haspopup="dialog"
          onPointerEnter={onPointerEnter}
          onPointerLeave={onPointerLeave}
          onKeyDown={onKeyDown}
          onClick={toggle}
          className={cn(CHIP_CLASS, "text-muted-foreground hover:text-foreground")}
        >
          <ItemIcon name={group.icon ?? "paperclip"} />
          {!iconOnly && <span className="tabular-nums">{items.length}</span>}
        </button>
      )}
    >
      {(close) => <ComposerItemsList title={group.label} items={items} onPicked={close} />}
    </HoverList>
  );
}

/** A group's (or one item's) list: a title, each item as a section, the extension's name. */
export function ComposerItemsList({
  title,
  items,
  onPicked,
}: {
  title: string;
  items: readonly ComposerItemSnapshot[];
  onPicked: () => void;
}) {
  const extensionIds = [...new Set(items.map((item) => item.extensionId))];
  return (
    <div className="flex flex-col gap-0.5">
      <div className="px-1.5 py-1 text-xs font-medium text-muted-foreground">{title}</div>
      {items.map((item) => (
        <ComposerItemListSection key={item.key} item={item} onPicked={onPicked} />
      ))}
      <div className="flex flex-col px-1.5 pt-1">
        {extensionIds.map((id) => (
          <Provenance key={id} extensionId={id} />
        ))}
      </div>
    </div>
  );
}

/** A phone's list of a folded group (or item), opened from the chat header's menu. */
export function ComposerItemsSheet({
  title,
  items,
  onClose,
}: {
  title: string;
  items: readonly ComposerItemSnapshot[];
  onClose: () => void;
}) {
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        data-testid="composer-items-sheet"
        className="max-w-[calc(100vw-2rem)] gap-2 p-3"
        onKeyDown={onRowsKeyDown}
      >
        <DialogTitle className="text-ui">{title}</DialogTitle>
        <DialogDescription className="sr-only">
          Items from{" "}
          {[...new Set(items.map((item) => composerItemProvenance(item.extensionId)))].join(", ")}
        </DialogDescription>
        <ComposerItemsList title={title} items={items} onPicked={onClose} />
      </DialogContent>
    </Dialog>
  );
}
