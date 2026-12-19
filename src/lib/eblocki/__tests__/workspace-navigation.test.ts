import { describe, expect, it } from "vitest";
import { workspaceHref, workspaceSection } from "../workspace-navigation";

describe("workspace navigation", () => {
  it("opens the requested section without losing handoff context", () => {
    const href = workspaceHref("proof", "source=coach&first=1", "thread-a");
    const params = new URLSearchParams(href.split("?")[1]);
    expect(workspaceSection(params)).toBe("proof");
    expect(params.get("source")).toBe("coach");
    expect(params.get("first")).toBe("1");
    expect(params.get("thread")).toBe("thread-a");
  });

  it("falls back to Today for a missing or unknown section", () => {
    expect(workspaceSection(new URLSearchParams())).toBe("today");
    expect(workspaceSection(new URLSearchParams("section=unknown"))).toBe("today");
  });
});
