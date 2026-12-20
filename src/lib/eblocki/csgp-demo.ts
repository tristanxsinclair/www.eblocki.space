export const GROUNDING_SECONDS = 20;
export type AgencyState = "CALM_GROUNDED" | "RUSHED_REACTIVE" | "FATIGUED_LOW_CAPACITY";

export function demoGate(state: AgencyState | null, elapsed: number) {
  if (state && state !== "CALM_GROUNDED") return "PARKED_IN_PARKING_LOT";
  if (state === "CALM_GROUNDED" && elapsed >= GROUNDING_SECONDS) return "READY_TO_ATTEST";
  return "QUARANTINED_FOR_HUMAN_AGENCY";
}

export function receiptPayload(elapsed: number) {
  return {
    protocol_version: "csgp-1.0",
    receipt_id: "rcpt_ed25519_00481",
    evaluation_id: "eval_99b7c4e1",
    demo_only: true,
    final_gate_status: "PERMITTED",
    attestation: {
      self_reported_state: "CALM_GROUNDED",
      actual_pause_elapsed_sec: Math.floor(elapsed),
      decision: "APPROVE_EXECUTION",
    },
  };
}

function hex(bytes: ArrayBuffer) {
  return Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

// Ephemeral browser keys demonstrate the mechanism, not an organizational identity.
export async function signDemoReceipt(elapsed: number) {
  if (demoGate("CALM_GROUNDED", elapsed) !== "READY_TO_ATTEST") throw new Error("Complete the grounding pause first.");
  const payload = receiptPayload(elapsed);
  const canonicalPayload = JSON.stringify(payload);
  const data = new TextEncoder().encode(canonicalPayload);
  const keys = await crypto.subtle.generateKey({ name: "Ed25519" }, true, ["sign", "verify"]) as CryptoKeyPair;
  const signature = await crypto.subtle.sign("Ed25519", keys.privateKey, data);
  const verified = await crypto.subtle.verify("Ed25519", keys.publicKey, signature, data);
  if (!verified) throw new Error("Signature verification failed.");
  return {
    ...payload,
    cryptographic_proof: {
      algorithm: "Ed25519",
      signed_payload_sha256: hex(await crypto.subtle.digest("SHA-256", data)),
      signature_hex: hex(signature),
      public_key_hex: hex(await crypto.subtle.exportKey("raw", keys.publicKey)),
      signed_payload_json: canonicalPayload,
      signature_verified: verified,
      key_scope: "EPHEMERAL_BROWSER_DEMO",
    },
  };
}