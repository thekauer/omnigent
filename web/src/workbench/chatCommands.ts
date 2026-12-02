// Built-in chat commands (menus plan MN7): `omnigent.chat.<action>` run what the drawn message,
// code block or selection popup offers, and take the menu's args from every caller (the surface's
// toolbar, an extension's `executeCommand`). A command for a surface that isn't open here is
// refused, as its button would be absent.
import { Disposable } from "@/vscodeExtensions/base";
import { BUILT_IN_COMMAND_OWNER } from "@/vscodeExtensions/builtinCommands";
import type { CommandRegistry } from "@/vscodeExtensions/commands";
import { activeWorkbenchScope, type WorkbenchScope } from "@/workbench/workbenchScope";

/**
 * What a surface offers, by field: its mount (rule 13: a mount's offers run only while it is the
 * active one), and the session, code or text its offer is for. A command runs an offer only when
 * every field of its args matches.
 */
export type OfferIdentity = Readonly<Record<string, string>>;

/** The surfaces offering actions under one key; each is matched by its identity. */
export interface ActionOffers<Actions extends object> {
  /** Offers the actions `current` returns for `key` while the surface is mounted. */
  readonly offer: (key: string, current: () => Actions, identity: OfferIdentity) => () => void;
  /** The run for `action` from the newest mounted surface of `key` whose identity has `match`. */
  readonly find: <Name extends keyof Actions>(
    key: string,
    action: Name,
    match: OfferIdentity,
  ) => Actions[Name] | undefined;
}

interface Offer<Actions extends object> {
  readonly identity: OfferIdentity;
  readonly current: () => Actions;
}

function holds(identity: OfferIdentity, match: OfferIdentity): boolean {
  return Object.entries(match).every(([field, value]) => identity[field] === value);
}

/** The mount the window's commands reach: their offers' only mount. */
function activeMount(): string {
  return activeWorkbenchScope().id;
}

export function createActionOffers<Actions extends object>(): ActionOffers<Actions> {
  const stacks = new Map<string, Offer<Actions>[]>();
  return {
    offer(key, current, identity) {
      const offer: Offer<Actions> = { identity, current };
      const stack = stacks.get(key) ?? [];
      stack.push(offer);
      stacks.set(key, stack);
      return () => {
        const list = stacks.get(key);
        if (!list) return;
        const index = list.indexOf(offer);
        if (index >= 0) list.splice(index, 1);
        if (list.length === 0) stacks.delete(key);
      };
    },
    find(key, action, match) {
      const stack = stacks.get(key) ?? [];
      for (let index = stack.length - 1; index >= 0; index -= 1) {
        const offer = stack[index]!;
        if (!holds(offer.identity, match)) continue;
        const run = offer.current()[action];
        if (run) return run;
      }
      return undefined;
    },
  };
}

const MAX_ID = 500;

function isId(value: unknown): value is string {
  return typeof value === "string" && value !== "" && value.length <= MAX_ID;
}

function recordOf(args: unknown): Record<string, unknown> {
  return typeof args === "object" && args !== null && !Array.isArray(args)
    ? (args as Record<string, unknown>)
    : {};
}

/** Builds the `omnigent.chat.<action>` id. */
export function chatCommandId(action: string): string {
  return `${CHAT_COMMAND_PREFIX}${action}`;
}

export const CHAT_COMMAND_PREFIX = "omnigent.chat.";

// Messages

/** The actions a message's surface offers, by name; each is optional. */
export interface MessageActions {
  readonly copyMessage?: () => void | Promise<void>;
  readonly editAndResend?: () => void | Promise<void>;
  readonly copyMessageLink?: () => void | Promise<void>;
  readonly forkFromHere?: () => void | Promise<void>;
  readonly retry?: () => void | Promise<void>;
}

export type MessageActionName = keyof MessageActions;

export const MESSAGE_ACTION_NAMES: readonly MessageActionName[] = Object.freeze([
  "copyMessage",
  "editAndResend",
  "copyMessageLink",
  "forkFromHere",
  "retry",
]);

export const MESSAGE_ROLES = Object.freeze(["user", "assistant", "error"] as const);
export type MessageRole = (typeof MESSAGE_ROLES)[number];

export interface MessageArgs {
  readonly sessionId: string;
  readonly messageId: string;
  readonly role: MessageRole;
}

const messageOffers = createActionOffers<MessageActions>();

/** Offers `current`'s actions for `messageId` in `sessionId`, from the mount `mount` (rule 13). */
export function setMessageActions(
  messageId: string,
  sessionId: string,
  current: () => MessageActions,
  mount: WorkbenchScope["id"],
): () => void {
  return messageOffers.offer(messageId, current, { mount, sessionId });
}

/** The run for `action` from the newest mounted surface of the message that offers it here. */
export function offeredMessageAction(
  messageId: string,
  sessionId: string,
  action: MessageActionName,
): (() => void | Promise<void>) | undefined {
  return messageOffers.find(messageId, action, { mount: activeMount(), sessionId });
}

/** The `{ sessionId, messageId, role }` a message command gets: a frozen copy, or a refusal. */
export function messageArgs(command: string, args: unknown): MessageArgs {
  const { sessionId, messageId, role } = recordOf(args);
  if (!isId(sessionId) || !isId(messageId) || !MESSAGE_ROLES.includes(role as MessageRole)) {
    throw new TypeError(`${command} needs { sessionId, messageId, role }`);
  }
  return Object.freeze({ sessionId, messageId, role: role as MessageRole });
}

/** Runs `action` for the message in `args`; a message that isn't open here refuses. */
export async function runMessageAction(
  command: string,
  action: MessageActionName,
  args: unknown,
): Promise<void> {
  const { sessionId, messageId } = messageArgs(command, args);
  const run = offeredMessageAction(messageId, sessionId, action);
  if (!run) throw new Error(`${command}: the message is not open here`);
  await run();
}

// Code blocks

/** The actions a code block's strip offers, by name. */
export interface CodeBlockActions {
  readonly copyCode?: () => void;
  readonly toggleCodeWrap?: () => void;
  readonly runCodeInShell?: () => void;
}

export type CodeBlockActionName = keyof CodeBlockActions;

export const CODE_BLOCK_ACTION_NAMES: readonly CodeBlockActionName[] = Object.freeze([
  "copyCode",
  "toggleCodeWrap",
  "runCodeInShell",
]);

/** A code block's `{ sessionId, messageId, language, code }` (decision 6: the code is the content). */
export interface CodeBlockArgs {
  readonly sessionId: string;
  readonly messageId: string;
  readonly language: string;
  readonly code: string;
}

const codeBlockOffers = createActionOffers<CodeBlockActions>();

/** Offers `current`'s actions for the code block of `messageId` in `sessionId` whose code is `code`. */
export function setCodeBlockActions(
  messageId: string,
  sessionId: string,
  code: string,
  current: () => CodeBlockActions,
  mount: WorkbenchScope["id"],
): () => void {
  return codeBlockOffers.offer(messageId, current, { mount, sessionId, code });
}

/** The code block command args: a frozen copy, or a refusal. */
export function codeBlockArgs(command: string, args: unknown): CodeBlockArgs {
  const { sessionId, messageId, language, code } = recordOf(args);
  if (
    !isId(sessionId) ||
    !isId(messageId) ||
    typeof language !== "string" ||
    typeof code !== "string"
  ) {
    throw new TypeError(`${command} needs { sessionId, messageId, language, code }`);
  }
  return Object.freeze({ sessionId, messageId, language, code });
}

/** Runs `action` for the code block in `args`; a block that isn't open here refuses. */
export async function runCodeBlockAction(
  command: string,
  action: CodeBlockActionName,
  args: unknown,
): Promise<void> {
  const { sessionId, messageId, code } = codeBlockArgs(command, args);
  const run = codeBlockOffers.find(messageId, action, { mount: activeMount(), sessionId, code });
  if (!run) throw new Error(`${command}: the code block is not open here`);
  await run();
}

// Selection

/** The actions the selection popup offers for the selected text. */
export interface SelectionActions {
  readonly reply?: (text: string) => void;
  readonly askInSideChat?: (text: string) => void;
}

export type SelectionActionName = keyof SelectionActions;

export const SELECTION_ACTION_NAMES: readonly SelectionActionName[] = Object.freeze([
  "reply",
  "askInSideChat",
]);

const selectionOffers = createActionOffers<SelectionActions>();

/** Offers `current`'s actions on `text` (the popup's selection) in `sessionId`, from mount `mount`. */
export function setSelectionActions(
  sessionId: string,
  text: string,
  current: () => SelectionActions,
  mount: WorkbenchScope["id"],
): () => void {
  return selectionOffers.offer(sessionId, current, { mount, text });
}

/** Runs `action` on `text` from the popup of `sessionId`; a popup not showing `text` refuses. */
export async function runSelectionAction(
  command: string,
  action: SelectionActionName,
  args: unknown,
): Promise<void> {
  const { sessionId, text } = recordOf(args);
  if (!isId(sessionId) || typeof text !== "string" || text === "") {
    throw new TypeError(`${command} needs { sessionId, text }`);
  }
  const run = selectionOffers.find(sessionId, action, { mount: activeMount(), text });
  if (!run) throw new Error(`${command}: the selection is not open here`);
  run(text);
}

// Composer

/** The composer's "+" actions, each absent while it isn't available here. */
export interface ChatInputActions {
  readonly attach?: () => void;
  readonly newSideChat?: () => void;
  readonly runWorkflow?: () => void;
  readonly setGoal?: () => void;
  readonly togglePlanMode?: () => void;
  readonly workInProject?: () => void;
}

export type ChatInputActionName = keyof ChatInputActions;

export const CHAT_INPUT_ACTION_NAMES: readonly ChatInputActionName[] = Object.freeze([
  "attach",
  "newSideChat",
  "runWorkflow",
  "setGoal",
  "togglePlanMode",
  "workInProject",
]);

/** The offer key of a composer with no session (a new chat); no session id can equal it. */
export const NEW_CHAT_INPUT_KEY = ":new";

const chatInputOffers = createActionOffers<ChatInputActions>();

/** Offers `current`'s actions for the composer of `sessionId` (none: a new chat) from `mount`. */
export function setChatInputActions(
  sessionId: string | undefined,
  current: () => ChatInputActions,
  mount: WorkbenchScope["id"],
): () => void {
  const key = sessionId ?? NEW_CHAT_INPUT_KEY;
  return chatInputOffers.offer(key, current, { mount, sessionId: key });
}

/** Runs `action` for the composer in `args` (`{ sessionId? }`); a composer that isn't drawn refuses. */
export function runChatInputAction(
  command: string,
  action: ChatInputActionName,
  args: unknown,
): void {
  const { sessionId } = recordOf(args);
  // The new chat's key can't be a session's id.
  if (sessionId !== undefined && (!isId(sessionId) || sessionId === NEW_CHAT_INPUT_KEY)) {
    throw new TypeError(`${command} takes { sessionId? }`);
  }
  const key = typeof sessionId === "string" ? sessionId : NEW_CHAT_INPUT_KEY;
  const run = chatInputOffers.find(key, action, { mount: activeMount(), sessionId: key });
  if (!run) throw new Error(`${command}: the composer is not open here`);
  run();
}

/** Registers every `omnigent.chat.<action>` as a built-in command; returns their removal. */
export function registerChatCommands(commands: CommandRegistry): Disposable {
  const register = (id: string, run: (args: unknown) => Promise<void>) =>
    commands.register(BUILT_IN_COMMAND_OWNER, id, run, { builtIn: true });
  return Disposable.from(
    ...MESSAGE_ACTION_NAMES.map((action) =>
      register(chatCommandId(action), (args) =>
        runMessageAction(chatCommandId(action), action, args),
      ),
    ),
    ...CODE_BLOCK_ACTION_NAMES.map((action) =>
      register(chatCommandId(action), (args) =>
        runCodeBlockAction(chatCommandId(action), action, args),
      ),
    ),
    ...SELECTION_ACTION_NAMES.map((action) =>
      register(chatCommandId(action), (args) =>
        runSelectionAction(chatCommandId(action), action, args),
      ),
    ),
    ...CHAT_INPUT_ACTION_NAMES.map((action) =>
      register(chatCommandId(action), async (args) =>
        runChatInputAction(chatCommandId(action), action, args),
      ),
    ),
  );
}
