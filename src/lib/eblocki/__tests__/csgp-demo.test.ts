import { describe, expect, it } from "vitest";
import { demoGate, receiptPayload } from "../csgp-demo";

describe("CSGP demo grounding gate", () => {
  it("requires a full 20-second pause and an explicitly calm state", () => {
    expect(demoGate("CALM_GROUNDED", 19)).toBe("QUARANTINED_FOR_HUMAN_AGENCY");
    expect(demoGate("CALM_GROUNDED", 20)).toBe("READY_TO_ATTEST");
    expect(demoGate(null, 24)).toBe("QUARANTINED_FOR_HUMAN_AGENCY");
  });
  it("parks rushed approvals even after the pause", () => {
    expect(demoGate("RUSHED_REACTIVE", 24)).toBe("PARKED_IN_PARKING_LOT");
  });
  it("parks fatigued approvals even after the pause", () => {
    expect(demoGate("FATIGUED_LOW_CAPACITY", 24)).toBe("PARKED_IN_PARKING_LOT");
  });
  it("records actual elapsed seconds and marks the receipt as demo-only", () => {
    expect(receiptPayload(24.8)).toMatchObject({ demo_only: true, attestation: { actual_pause_elapsed_sec: 24 } });
  });
});