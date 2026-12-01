// Reads what the layout state stored for one of upstream's keys: the layout state keeps those
// slots in upstream's own keys, so this is the key's value, as the tests written against them
// read it.
import {
  LAYOUT_STATE_STORAGE_KEY,
  LEGACY_LAYOUT_STORAGE_KEYS,
  readLayoutStateText,
} from "@/workbench/layoutState";

/**
 * The stored value of `legacyKey`, or null (and never a copy in the layout state document).
 * Typed as `JSON.parse`'s result, as the tests' reads of the keys were.
 */
export function storedLegacyLayoutValue(legacyKey: string): ReturnType<typeof JSON.parse> {
  const slot = LEGACY_LAYOUT_STORAGE_KEYS[legacyKey];
  if (!slot) throw new Error(`${legacyKey} is not a layout state key`);
  const document = readLayoutStateText(localStorage.getItem(LAYOUT_STATE_STORAGE_KEY));
  if (Object.hasOwn(document, slot)) throw new Error(`${slot} was written to the document`);
  const raw = localStorage.getItem(legacyKey);
  return raw === null ? null : JSON.parse(raw);
}
