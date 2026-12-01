import { describe, expect, it } from "vitest";
import { ownMountRequest } from "./mountRequests";

const request = (mountId: string, sequence: number) => ({
  mountId,
  action: "openSettings" as const,
  sequence,
});

describe("ownMountRequest", () => {
  it("takes a request for its own mount, once", () => {
    const mine = request("mount-a", 2);
    expect(ownMountRequest(mine, "mount-a", 1)).toBe(mine);
    expect(ownMountRequest(mine, "mount-a", 2)).toBeNull();
  });

  it("ignores another mount's request", () => {
    expect(ownMountRequest(request("mount-b", 3), "mount-a", 0)).toBeNull();
  });

  it("takes nothing with no request", () => {
    expect(ownMountRequest(null, "mount-a", 0)).toBeNull();
  });
});
