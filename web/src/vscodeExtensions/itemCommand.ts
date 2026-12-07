// An item's command (a title bar or composer item, a composer item's row): a command id, or
// VS Code's `Command`, kept as a frozen JSON copy.

export interface ItemCommand {
  readonly command: string;
  readonly arguments: readonly unknown[];
}

/** An item's command as given: a command id, or `{ command, arguments? }`. */
export function itemCommandOf(value: unknown): ItemCommand | undefined {
  if (typeof value === "string")
    return value === "" ? undefined : { command: value, arguments: [] };
  if (typeof value !== "object" || value === null) return undefined;
  const { command, arguments: args } = value as { command?: unknown; arguments?: unknown };
  if (typeof command !== "string" || command === "") return undefined;
  // Copied as JSON, as a tree item's command is.
  let copied: unknown[];
  try {
    copied = Array.isArray(args) ? (JSON.parse(JSON.stringify(args)) as unknown[]) : [];
  } catch {
    copied = [];
  }
  return Object.freeze({ command, arguments: Object.freeze(copied) });
}
