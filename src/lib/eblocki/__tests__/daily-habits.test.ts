import { describe, expect, it } from "vitest";
import { createManualSingleMove } from "../daily-habits";

describe("manual Single Move", () => {
  it("rejects an empty task", () => {
    expect(createManualSingleMove("   ")).toBeNull();
  });

  it("creates one clear task with a visible proof requirement", () => {
    expect(createManualSingleMove("  Draft   the first page  ", "2026-12-19T00:00:00.000Z")).toEqual({
      title: "Draft the first page",
      requiredProof: "One visible artifact from: Draft the first page",
      mode: "manual",
      lockedAt: "2026-12-19T00:00:00.000Z",
    });
  });
});
