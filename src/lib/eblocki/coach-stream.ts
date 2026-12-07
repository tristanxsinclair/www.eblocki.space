import type { CoachMove } from "./coach-thread-store";

export type CoachStreamEvent =
  | { type: "delta"; text: string }
  | { type: "done"; proposedMove?: CoachMove; interactionId?: string | null; usedFallback?: boolean }
  | { type: "error"; error: string };

/** Parse the app's small SSE adapter without assuming complete network chunks. */
export function createCoachStreamParser(onEvent: (event: CoachStreamEvent) => void) {
  let buffer = "";
  const processBlock = (block: string) => {
    const data = block.split("\n")
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice(5).trimStart())
      .join("\n")
      .trim();
    if (!data) return;
    try {
      onEvent(JSON.parse(data) as CoachStreamEvent);
    } catch {
      onEvent({ type: "error", error: "Coach returned an unreadable stream event." });
    }
  };
  return {
    push(chunk: string) {
      buffer += chunk.replace(/\r\n/g, "\n");
      let boundary = buffer.indexOf("\n\n");
      while (boundary >= 0) {
        processBlock(buffer.slice(0, boundary));
        buffer = buffer.slice(boundary + 2);
        boundary = buffer.indexOf("\n\n");
      }
    },
    finish() {
      if (buffer.trim()) processBlock(buffer);
      buffer = "";
    },
  };
}
