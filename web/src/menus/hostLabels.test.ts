// The host's own labels per toolbar (validation 2 part B): a third party's title reading like one
// the host draws on that surface is refused, including the labels the shared constants name for the
// message's error notice, the code block's wrap toggle, the header's panel and project controls and
// the selection popup's overflow.
import { describe, expect, it, vi } from "vitest";
import { parseContributions } from "@/vscodeExtensions/contributions";
import {
  CHAT_MESSAGE_LABELS,
  CHAT_TITLE_LABELS,
  CODE_BLOCK_LABELS,
  MenuIds,
  SELECTION_LABELS,
  menuDescriptor,
} from "./menuItems";
import { MenuRegistry } from "./menuRegistry";

function refusedTitle(menuId: string, title: string): boolean {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  try {
    const registry = new MenuRegistry();
    const { contributions } = parseContributions("acme.labels", {
      commands: [{ command: "acme.labels.run", title }],
      menus: { [menuId]: [{ command: "acme.labels.run", group: "acme@0" }] },
    });
    registry.addExtension("acme.labels", contributions);
    return !registry
      .resolve(menuId, { lookup: () => true })
      .some((item) => item.id === "acme.labels.run");
  } finally {
    warn.mockRestore();
  }
}

describe("a third party's title reading like a host label on its surface", () => {
  it.each([
    [MenuIds.chatCodeBlockTitle, CODE_BLOCK_LABELS.enableWrap],
    [MenuIds.chatCodeBlockTitle, CODE_BLOCK_LABELS.disableWrap],
    [MenuIds.chatCodeBlockTitle, CODE_BLOCK_LABELS.toggleWrap],
    [MenuIds.chatCodeBlockTitle, CODE_BLOCK_LABELS.copyCode],
    [MenuIds.chatCodeBlockTitle, CODE_BLOCK_LABELS.openInShell],
    [MenuIds.chatCodeBlockTitle, CODE_BLOCK_LABELS.moreActions],
    [MenuIds.chatMessageTitle, CHAT_MESSAGE_LABELS.dismissError],
    [MenuIds.chatMessageTitle, CHAT_MESSAGE_LABELS.dismissNotice],
    [MenuIds.chatMessageTitle, CHAT_MESSAGE_LABELS.resumeSession],
    [MenuIds.chatMessageTitle, CHAT_MESSAGE_LABELS.retry],
    [MenuIds.chatMessageTitle, CHAT_MESSAGE_LABELS.copyError],
    [MenuIds.chatMessageTitle, CHAT_MESSAGE_LABELS.errorCopied],
    [MenuIds.chatMessageTitle, CHAT_MESSAGE_LABELS.copyErrorMessage],
    [MenuIds.chatMessageTitle, CHAT_MESSAGE_LABELS.errorMessageCopied],
    [MenuIds.chatMessageTitle, CHAT_MESSAGE_LABELS.moreActions],
    [MenuIds.chatTitle, CHAT_TITLE_LABELS.addToProject],
    [MenuIds.chatTitle, CHAT_TITLE_LABELS.collapseRightPanel],
    [MenuIds.chatTitle, CHAT_TITLE_LABELS.expandRightPanel],
    [MenuIds.chatTitle, CHAT_TITLE_LABELS.shareSession],
    [MenuIds.chatSelection, SELECTION_LABELS.moreActions],
    [MenuIds.chatSelection, SELECTION_LABELS.askInSideChat],
  ])("refuses '%s' in %s", (menuId, title) => {
    expect(refusedTitle(menuId, title)).toBe(true);
  });

  it("refuses a look-alike of a wrap label (case and spacing folded)", () => {
    expect(refusedTitle(MenuIds.chatCodeBlockTitle, "  ENABLE   word wrap ")).toBe(true);
  });

  it("keeps a title that reads like none of the surface's labels", () => {
    expect(refusedTitle(MenuIds.chatCodeBlockTitle, "Explain this code")).toBe(false);
    expect(refusedTitle(MenuIds.chatTitle, "Pin to top")).toBe(false);
  });

  it("lists every constant on its surface's descriptor (one list, shared with the markup)", () => {
    expect(menuDescriptor(MenuIds.chatMessageTitle)?.hostLabels).toEqual(
      Object.values(CHAT_MESSAGE_LABELS),
    );
    expect(menuDescriptor(MenuIds.chatCodeBlockTitle)?.hostLabels).toEqual(
      Object.values(CODE_BLOCK_LABELS),
    );
    expect(menuDescriptor(MenuIds.chatTitle)?.hostLabels).toEqual(Object.values(CHAT_TITLE_LABELS));
    expect(menuDescriptor(MenuIds.chatSelection)?.hostLabels).toEqual(
      Object.values(SELECTION_LABELS),
    );
  });
});
