import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  ConversationRegistry,
  getConnectionProtocol,
  maxLiveConversations,
} from "./conversationRegistry";
import * as capabilities from "@/lib/capabilities";
import type { PendingUserMessage } from "./chatStore";

/** An unsettled optimistic bubble — the shape that pins an entry. */
function unsentBubble(tempId = "pend_1"): PendingUserMessage {
  return { tempId, content: [{ type: "input_text", text: "hi" }] };
}

/** A bubble whose POST has returned; the server owns it now. */
function postedBubble(tempId = "pend_1"): PendingUserMessage {
  return { ...unsentBubble(tempId), posted: true };
}

describe("maxLiveConversations", () => {
  it.each([undefined, false, true])(
    "keeps the serial limit at three unless grids are enabled (%s)",
    (enabled) => {
      const cached = vi.spyOn(capabilities, "getCachedServerInfo").mockReturnValue({
        ...capabilities.FALLBACK_SERVER_INFO,
        features: enabled === undefined ? {} : { grid_sessions_display_ui: enabled },
      });
      expect(maxLiveConversations("multiplexed")).toBe(30);
      expect(maxLiveConversations("serial")).toBe(enabled ? 4 : 3);
      cached.mockRestore();
    },
  );
});

describe("getConnectionProtocol", () => {
  /** Pin the navigation entry's negotiated ALPN id. */
  function withNextHop<T>(nextHopProtocol: string | undefined, body: () => T): T {
    const spy = vi
      .spyOn(performance, "getEntriesByType")
      .mockReturnValue(
        nextHopProtocol === undefined ? [] : [{ nextHopProtocol } as unknown as PerformanceEntry],
      );
    try {
      return body();
    } finally {
      spy.mockRestore();
    }
  }

  it("reads the negotiated protocol rather than the URL scheme", () => {
    // The scheme does not imply the protocol: an HTTPS origin that negotiated
    // HTTP/1.1 has the same ~6-connection ceiling as the dev server, so
    // treating it as multiplexed would deadlock the pool.
    expect(withNextHop("h2", getConnectionProtocol)).toBe("multiplexed");
    expect(withNextHop("h3", getConnectionProtocol)).toBe("multiplexed");
    expect(withNextHop("http/1.1", getConnectionProtocol)).toBe("serial");
  });

  it("falls back to the scheme when no navigation entry is available", () => {
    // Old browsers, non-navigation contexts: `https:` is the better guess.
    expect(withNextHop(undefined, getConnectionProtocol)).toBe(
      location.protocol === "https:" ? "multiplexed" : "serial",
    );
  });

  it("treats an empty nextHopProtocol as unknown", () => {
    // Cross-origin and cached navigations report "" — not a serial transport.
    expect(withNextHop("", getConnectionProtocol)).toBe(
      location.protocol === "https:" ? "multiplexed" : "serial",
    );
  });
});

describe("ConversationRegistry", () => {
  let registry: ConversationRegistry;

  beforeEach(() => {
    registry = new ConversationRegistry();
  });

  it("creates an entry on first acquire and returns the same one after", () => {
    const first = registry.acquire("conv_a");
    expect(first.id).toBe("conv_a");
    expect(registry.acquire("conv_a")).toBe(first);
    expect(registry.ids()).toEqual(["conv_a"]);
  });

  it("starts an entry from the initial conversation state", () => {
    const entry = registry.acquire("conv_a");
    expect(entry.getState().blocks).toEqual([]);
    expect(entry.getState().sessionStatus).toBe("idle");
    expect(entry.disposed).toBe(false);
  });

  it("keeps each entry's state independent", () => {
    const a = registry.acquire("conv_a");
    const b = registry.acquire("conv_b");
    a.setState({ sessionStatus: "running" });
    // The whole point: a background conversation's status cannot bleed.
    expect(a.getState().sessionStatus).toBe("running");
    expect(b.getState().sessionStatus).toBe("idle");
  });

  it("notifies subscribers with the id of the entry that changed", () => {
    const seen: string[] = [];
    registry.subscribe((id) => seen.push(id));
    const a = registry.acquire("conv_a");
    const b = registry.acquire("conv_b");
    a.setState({ sessionStatus: "running" });
    b.setState({ status: "streaming" });
    expect(seen).toEqual(["conv_a", "conv_b"]);
  });

  it("does not notify when a patch changes nothing", () => {
    const entry = registry.acquire("conv_a");
    const listener = vi.fn();
    registry.subscribe(listener);
    entry.setState({ sessionStatus: "idle" }); // already idle
    expect(listener).not.toHaveBeenCalled();
  });

  it("evictLruEvictable disposes the least-recently-viewed entry and returns its id", () => {
    // The slot layer calls this to reclaim one of this tab's own background
    // streams when the origin is saturated. conv_a is oldest → it goes.
    const a = registry.acquire("conv_a");
    registry.acquire("conv_b");
    registry.acquire("conv_c");
    expect(registry.evictLruEvictable()).toBe("conv_a");
    expect(a.disposed).toBe(true);
    expect(registry.ids()).toEqual(["conv_b", "conv_c"]);
  });

  it("returns null when there is nothing to evict", () => {
    expect(registry.evictLruEvictable()).toBeNull();
  });

  it("keeps all four visible grid panes live until their final owner unmounts", () => {
    const releases = ["a", "b", "c", "d"].map((id) => {
      registry.acquire(id);
      return registry.retain(id);
    });
    const releaseSecondOwner = registry.retain("a");
    registry.acquire("background");
    expect(registry.evictLruEvictable()).toBe("background");
    expect(registry.evictLruEvictable()).toBeNull();
    releases[0]();
    expect(registry.evictLruEvictable()).toBeNull();
    releaseSecondOwner();
    expect(registry.evictLruEvictable()).toBe("a");
    releases.slice(1).forEach((release) => release());
    expect(registry.evictLruEvictable()).toBe("b");
  });

  it("keeps each mount's viewed conversation out of eviction, whichever one is active", async () => {
    // Two embeds on the page each show their own session; the root's active entry is
    // a third one. Eviction must take the unviewed entry and nothing else.
    registry.acquire("conv_one");
    registry.acquire("conv_two");
    registry.acquire("conv_three");
    registry.acquire("conv_active");
    registry.setActive("conv_active");
    const releaseFirstMount = registry.view("workbench-1", "conv_one");
    const releaseSecondMount = registry.view("workbench-2", "conv_two");
    expect(registry.evictLruEvictable()).toBe("conv_three");
    expect(registry.evictLruEvictable()).toBeNull();
    // A view that lets go keeps its conversation live, as stock does; the slot budget evicts it later.
    releaseFirstMount();
    releaseSecondMount();
    await Promise.resolve();
    expect(registry.has("conv_one")).toBe(true);
    expect(registry.has("conv_two")).toBe(true);
  });

  it("keeps a conversation live after its last view is released, so returning to it does not re-bind", async () => {
    const entry = registry.acquire("conv_a");
    const release = registry.view("workbench-1", "conv_a");
    release();
    await Promise.resolve();
    expect(entry.disposed).toBe(false);
    expect(registry.acquire("conv_a")).toBe(entry);
  });

  it("returns to a conversation it left on the same live entry", () => {
    const first = registry.acquire("conv_a");
    let release = registry.view("workbench-1", "conv_a");
    registry.acquire("conv_b");
    registry.setActive("conv_b");
    release();
    release = registry.view("workbench-1", "conv_b");
    // Switching back: the chat store finds conv_a live and does not bind it again.
    registry.setActive("conv_a");
    release();
    release = registry.view("workbench-1", "conv_a");
    expect(registry.acquire("conv_a")).toBe(first);
    expect(first.disposed).toBe(false);
    expect(registry.has("conv_b")).toBe(true);
    release();
  });

  it("an unmounted embed releases the conversation it showed last, not the one it left", () => {
    const left = registry.acquire("conv_left");
    const last = registry.acquire("conv_last");
    registry.view("embed-1", "conv_left");
    registry.view("embed-1", "conv_last");
    registry.releaseMountView("embed-1");
    expect(last.disposed).toBe(true);
    expect(left.disposed).toBe(false);
  });

  it("keeps a released conversation that is still the active projection, a retain, or another view's", async () => {
    registry.acquire("active");
    registry.setActive("active");
    const releaseActive = registry.view("window", "active");
    releaseActive();
    await Promise.resolve();
    expect(registry.has("active")).toBe(true);

    registry.acquire("retained");
    const releaseRetain = registry.retain("retained");
    const releaseView = registry.view("workbench-1", "retained");
    releaseView();
    await Promise.resolve();
    expect(registry.has("retained")).toBe(true);
    releaseRetain();

    registry.acquire("shared");
    const releaseFirst = registry.view("workbench-1", "shared");
    const releaseSecond = registry.view("workbench-2", "shared");
    releaseFirst();
    await Promise.resolve();
    expect(registry.has("shared")).toBe(true);
    releaseSecond();
    await Promise.resolve();
    expect(registry.has("shared")).toBe(true);
  });

  it("keeps a view's conversation through a strict mode release and view in one task, beside another mount's active projection", async () => {
    // A standalone page's view under strict mode's effect cleanup and setup, while an embed's
    // conversation is the active projection: the cleanup must not dispose the live stream.
    const entry = registry.acquire("conv_page");
    registry.acquire("conv_projection");
    registry.setActive("conv_projection");
    const cleanup = registry.view("window", "conv_page");
    cleanup();
    registry.view("window", "conv_page");
    await Promise.resolve();
    expect(entry.disposed).toBe(false);
    expect(registry.peek("conv_page")).toBe(entry);
  });

  it("keeps a released conversation with unsent work until the composer restores it", async () => {
    registry.acquire("conv_unsent").setState({ pendingUserMessages: [unsentBubble("pend_x")] });
    const release = registry.view("workbench-1", "conv_unsent");
    release();
    await Promise.resolve();
    expect(registry.has("conv_unsent")).toBe(true);
  });

  it("releases an unmounted embed's conversation with it, its active projection included", () => {
    const entry = registry.acquire("conv_embed");
    registry.setActive("conv_embed");
    registry.view("embed-1", "conv_embed");
    registry.releaseMountView("embed-1");
    expect(entry.disposed).toBe(true);
    expect(registry.getActive()).toBeNull();
  });

  it("keeps an unmounted embed's conversation that another view or the standalone still shows", () => {
    registry.acquire("conv_shared");
    registry.view("embed-1", "conv_shared");
    registry.view("window", "conv_shared");
    registry.releaseMountView("embed-1");
    expect(registry.has("conv_shared")).toBe(true);
  });

  it("moves a mount's view to its next conversation and ignores a stale release", () => {
    registry.acquire("conv_a");
    registry.acquire("conv_b");
    const releaseFirst = registry.view("workbench-1", "conv_a");
    registry.view("workbench-1", "conv_b");
    // The view has moved on: the first view's release must not unprotect conv_b.
    releaseFirst();
    expect(registry.evictLruEvictable()).toBe("conv_a");
    expect(registry.evictLruEvictable()).toBeNull();
  });

  it("drops every view on clear, so a reset starts unprotected", () => {
    registry.acquire("conv_a");
    registry.view("workbench-1", "conv_a");
    registry.clear();
    registry.acquire("conv_a");
    expect(registry.evictLruEvictable()).toBe("conv_a");
  });

  it("treats acquire as a recency touch, so a revisited entry is not the victim", () => {
    registry.acquire("conv_a");
    registry.acquire("conv_b");
    registry.acquire("conv_c");
    registry.acquire("conv_a"); // revisit → conv_b is now oldest
    expect(registry.evictLruEvictable()).toBe("conv_b");
    expect(registry.ids()).toEqual(["conv_c", "conv_a"]);
  });

  it("never evicts the conversation on screen, even when it is oldest", () => {
    const a = registry.acquire("conv_a");
    registry.setActive("conv_a");
    registry.acquire("conv_b");
    // conv_a is oldest but on screen → skipped; conv_b is reclaimed instead.
    expect(registry.evictLruEvictable()).toBe("conv_b");
    expect(registry.has("conv_a")).toBe(true);
    expect(a.disposed).toBe(false);
  });

  it("never evicts the conversation being bound (exemptId)", () => {
    // The entry whose stream the slot layer is opening must survive — evicting
    // it would hand back a dead entry.
    registry.acquire("conv_a");
    registry.acquire("conv_d");
    expect(registry.evictLruEvictable("conv_d")).toBe("conv_a");
    expect(registry.has("conv_d")).toBe(true);
  });

  it("never evicts an entry holding a send the server has not acknowledged", () => {
    // The one case where eviction is NOT equivalent to a cold load: until the
    // POST returns, the message exists nowhere but this tab. Skip it, take next.
    const a = registry.acquire("conv_a");
    a.setState({ pendingUserMessages: [unsentBubble()] });
    registry.acquire("conv_b");
    expect(registry.evictLruEvictable()).toBe("conv_b");
    expect(registry.has("conv_a")).toBe(true);
    expect(a.disposed).toBe(false);
  });

  it("never evicts an entry holding a failed-send draft", () => {
    // A send that failed rolls its optimistic bubble back but stashes the text
    // + files as `failedSendDraft` — the only surviving copy, since the server
    // never received it. If that failure settles after the conversation was
    // backgrounded, the rolled-back bubble leaves nothing else pinning the
    // entry, so eviction would drop the retry draft. Pin on the draft too.
    const a = registry.acquire("conv_a");
    a.setState({
      pendingUserMessages: [], // bubble already rolled back
      failedSendDraft: { conversationId: "conv_a", text: "retry me", files: [] },
    });
    registry.acquire("conv_b");
    expect(registry.evictLruEvictable()).toBe("conv_b");
    expect(registry.has("conv_a")).toBe(true);
    expect(a.disposed).toBe(false);
  });

  it("evicts once a failed-send draft is cleared (composer restored it)", () => {
    // The pin releases as soon as the draft is consumed on return, so the entry
    // stops holding a slot the moment its retry copy is safe in the composer.
    const a = registry.acquire("conv_a");
    a.setState({ failedSendDraft: { conversationId: "conv_a", text: "x", files: [] } });
    a.setState({ failedSendDraft: null });
    expect(registry.evictLruEvictable()).toBe("conv_a");
    expect(a.disposed).toBe(true);
  });

  it("does evict an entry whose sends have all settled", () => {
    // Once the POST returns, the server can account for the message — the
    // navigate-back snapshot re-seeds it, so reclaiming its slot is safe.
    const a = registry.acquire("conv_a");
    a.setState({ pendingUserMessages: [postedBubble()] });
    expect(registry.evictLruEvictable()).toBe("conv_a");
    expect(a.disposed).toBe(true);
  });

  it("returns null when every entry is protected rather than destroying unsent work", () => {
    // The slot layer reads this null as "origin saturated, nothing of mine to
    // reclaim" and opens the active conversation over budget with the
    // too-many-tabs banner.
    const a = registry.acquire("conv_a");
    a.setState({ pendingUserMessages: [unsentBubble("pend_a")] });
    registry.acquire("conv_b").setState({ pendingUserMessages: [unsentBubble("pend_b")] });
    registry.setActive("conv_b"); // conv_b on screen, conv_a pinned
    expect(registry.evictLruEvictable()).toBeNull();
    expect(registry.ids()).toEqual(["conv_a", "conv_b"]);
  });

  it("aborts the stream when an entry is disposed", () => {
    const entry = registry.acquire("conv_a");
    const controller = new AbortController();
    entry.setState({ abortController: controller });
    registry.release("conv_a");
    expect(controller.signal.aborted).toBe(true);
    expect(entry.disposed).toBe(true);
  });

  it("drops writes to a disposed entry but still serves reads", () => {
    // In-flight async work must be able to unwind without resurrecting state
    // for an evicted conversation.
    const entry = registry.acquire("conv_a");
    entry.setState({ sessionStatus: "running" });
    registry.release("conv_a");
    entry.setState({ sessionStatus: "failed" });
    expect(entry.getState().sessionStatus).toBe("running");
  });

  it("is idempotent on repeated release and dispose", () => {
    const entry = registry.acquire("conv_a");
    registry.release("conv_a");
    expect(() => {
      registry.release("conv_a");
      entry.dispose();
    }).not.toThrow();
  });

  it("clears every entry", () => {
    const a = registry.acquire("conv_a");
    const b = registry.acquire("conv_b");
    registry.setActive("conv_a");
    registry.clear();
    expect(registry.ids()).toEqual([]);
    expect(a.disposed).toBe(true);
    expect(b.disposed).toBe(true);
    expect(registry.getActive()).toBeNull();
  });

  it("reports the active entry, and null once it is gone", () => {
    registry.acquire("conv_a");
    registry.setActive("conv_a");
    expect(registry.getActive()?.id).toBe("conv_a");
    registry.release("conv_a");
    expect(registry.getActive()).toBeNull();
  });

  it("rekey preserves state, moves the active pointer, and drops the old id", () => {
    const temp = registry.acquire("temp:aaaa0001");
    temp.setState({ status: "streaming" });
    registry.setActive("temp:aaaa0001");

    registry.rekey("temp:aaaa0001", "conv_real");

    expect(registry.has("temp:aaaa0001")).toBe(false);
    expect(temp.disposed).toBe(true);
    const real = registry.peek("conv_real");
    expect(real?.id).toBe("conv_real");
    expect(real?.getState().status).toBe("streaming"); // carried over
    expect(registry.getActive()?.id).toBe("conv_real"); // active pointer followed
  });

  it("rekey onto an already-live id keeps its state and carries pending messages", () => {
    const temp = registry.acquire("temp:aaaa0001");
    temp.setState({
      pendingUserMessages: [
        {
          tempId: "pend_1",
          content: [{ type: "input_text", text: "optimistic first message" }],
        },
      ],
    });
    const existing = registry.acquire("conv_real");
    registry.rekey("temp:aaaa0001", "conv_real");
    expect(registry.peek("conv_real")).toBe(existing);
    expect(existing.getState().pendingUserMessages).toEqual([
      {
        tempId: "pend_1",
        content: [{ type: "input_text", text: "optimistic first message" }],
      },
    ]);
    expect(temp.disposed).toBe(true);
    expect(registry.has("temp:aaaa0001")).toBe(false);
  });

  it("rekey onto a live id carries a posted-but-unconsumed bubble until its echo arrives", () => {
    const temp = registry.acquire("temp:aaaa0002");
    temp.setState({
      pendingUserMessages: [
        {
          tempId: "pend_2",
          content: [{ type: "input_text", text: "just sent" }],
          posted: true,
        },
      ],
    });
    const existing = registry.acquire("conv_real_2");
    registry.rekey("temp:aaaa0002", "conv_real_2");
    expect(existing.getState().pendingUserMessages.map((m) => m.tempId)).toEqual(["pend_2"]);
  });

  it("rekey is a no-op when the old id is not live", () => {
    registry.rekey("temp:deadbeef", "conv_real");
    expect(registry.has("conv_real")).toBe(false);
  });
});
