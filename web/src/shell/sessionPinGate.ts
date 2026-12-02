// The pin command's refusal (menus plan MN5): a row's Pin, run from the command registry, honours
// the same rules as the row's own menu item, the pin cap and a pin write that is still saving.

/** What a row's pin command reads: its pin state, the cap's, and whether a pin write is saving. */
export interface PinCommandState {
  readonly pinned: boolean;
  readonly atPinCap: boolean;
  readonly pinSaving: boolean;
}

/** Why a pin toggle can't run now, or undefined when it can. */
export function pinRefusalOf({ pinned, atPinCap, pinSaving }: PinCommandState): string | undefined {
  if (pinSaving) return "A pin change is still saving.";
  if (!pinned && atPinCap) return "Pin limit reached";
  return undefined;
}
