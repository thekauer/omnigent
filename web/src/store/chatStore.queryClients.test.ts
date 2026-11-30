// Store updates reach every wired query client, each patched from its own cache.
import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";

import { childSessionsQueryKey } from "@/hooks/useChildSessions";
import { handleSessionEvent, initChatStore, resetChatStoreForTest } from "@/store/chatStore";

function newClient(): QueryClient {
  return new QueryClient({ defaultOptions: { queries: { retry: false } } });
}

function idsIn(client: QueryClient, key: readonly unknown[]): string[] {
  return (client.getQueryData(key) as { id: string }[]).map((row) => row.id);
}

describe("chat store updates across query clients", () => {
  it("inserts a child session into each client's own list, keeping its other rows", () => {
    const standalone = newClient();
    resetChatStoreForTest(standalone);
    const embed = newClient();
    const release = initChatStore(embed);
    try {
      const key = childSessionsQueryKey("conv_parent");
      const row = (id: string) => ({ id, status: "idle" }) as never;
      standalone.setQueryData(key, [row("child_standalone")]);
      embed.setQueryData(key, [row("child_embed_only")]);
      handleSessionEvent({
        type: "session_child_session_updated",
        conversationId: "conv_parent",
        childSessionId: "child_new",
        child: { status: "idle" },
      } as never);
      expect(idsIn(embed, key)).toEqual(["child_new", "child_embed_only"]);
      expect(idsIn(standalone, key)).toEqual(["child_new", "child_standalone"]);
    } finally {
      release();
      resetChatStoreForTest(standalone);
    }
  });

  it("merges a child session's present fields into each client's own row", () => {
    const standalone = newClient();
    resetChatStoreForTest(standalone);
    const embed = newClient();
    const release = initChatStore(embed);
    try {
      const key = childSessionsQueryKey("conv_parent");
      const withPreview = (preview: string) =>
        [{ id: "child_shared", last_message_preview: preview, busy: false }] as never;
      standalone.setQueryData(key, withPreview("standalone preview"));
      embed.setQueryData(key, withPreview("embed preview"));
      handleSessionEvent({
        type: "session_child_session_updated",
        conversationId: "conv_parent",
        childSessionId: "child_shared",
        child: { busy: true },
      } as never);
      const rowOf = (client: QueryClient) =>
        (
          client.getQueryData(key) as { id: string; last_message_preview: string; busy: boolean }[]
        )[0];
      expect(rowOf(embed)).toMatchObject({ last_message_preview: "embed preview", busy: true });
      expect(rowOf(standalone)).toMatchObject({
        last_message_preview: "standalone preview",
        busy: true,
      });
    } finally {
      release();
      resetChatStoreForTest(standalone);
    }
  });
});
