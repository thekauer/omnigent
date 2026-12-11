// `window.showInputBox`, as VS Code's: a one-line text the user types, drawn by
// `shell/ExtensionPrompts.tsx`. It resolves the trimmed text the user accepts, or `undefined`
// when the box closes without one.

import { composerPlainText } from "./composerItems";
import { ExtensionPromptRegistry, type PromptRequest } from "./extensionPrompts";

export const MAX_INPUT_BOX_LENGTH = 200;

/** An input box as the drawer sees it. */
export interface InputBoxRequest extends PromptRequest {
  readonly extensionId: string;
  readonly extensionName: string;
  readonly title: string | undefined;
  readonly prompt: string | undefined;
  readonly value: string;
  readonly placeHolder: string | undefined;
}

/** The options of a box, checked: plain one-line texts, each at most 200 characters. */
export function inputBoxOptions(
  options: unknown,
): Omit<InputBoxRequest, keyof PromptRequest | "extensionId" | "extensionName"> {
  const fields = (typeof options === "object" && options !== null ? options : {}) as Record<
    string,
    unknown
  >;
  const plain = (value: unknown) => {
    const text = composerPlainText(value, MAX_INPUT_BOX_LENGTH);
    return text === "" ? undefined : text;
  };
  return Object.freeze({
    title: plain(fields.title),
    prompt: plain(fields.prompt),
    value: plain(fields.value) ?? "",
    placeHolder: plain(fields.placeHolder),
  });
}

/** The window's open input box. */
export const extensionInputBoxes = new ExtensionPromptRegistry<InputBoxRequest, string>();
