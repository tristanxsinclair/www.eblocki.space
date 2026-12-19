import { describe, expect, it } from "vitest";
import { hasProofContent, mergeProofContent } from "../proof-attachment";

describe("proof attachment evidence", () => {
  it("allows analysed screenshot evidence without requiring duplicate typed content", () => {
    expect(hasProofContent("", "VISIBLE EVIDENCE\nA completed code diff.")).toBe(true);
    expect(hasProofContent("  ", "  ")).toBe(false);
  });

  it("keeps the analysed evidence in the durable artifact content", () => {
    expect(mergeProofContent("Fixed the login redirect.", "login.png", "VISIBLE EVIDENCE\nA passing login test."))
      .toBe("Fixed the login redirect.\n\n--- Attached evidence (login.png) ---\nVISIBLE EVIDENCE\nA passing login test.");
  });

  it("does not add an attachment section when analysis is empty", () => {
    expect(mergeProofContent("Original artifact", "empty.png", " ")).toBe("Original artifact");
  });
});
