import { beforeEach, describe, expect, it } from "vitest";
import { createCoachThread, createTextMessage, deleteCoachThread, readCoachThreads, saveCoachThread, coachHistory } from "../coach-thread-store";

describe("coach thread store", () => {
  beforeEach(() => localStorage.clear());

  it("keeps threads separate and scoped per user", () => {
    const a = createCoachThread("u1").thread;
    const b = createCoachThread("u1").thread;
    saveCoachThread("u1", { ...a, messages: [createTextMessage("user", "Topic A")] });
    const threads = readCoachThreads("u1");
    expect(threads).toHaveLength(2);
    expect(threads.find((t) => t.id === a.id)?.messages).toHaveLength(1);
    expect(threads.find((t) => t.id === b.id)?.messages).toHaveLength(0);
    expect(readCoachThreads("u2")).toHaveLength(0);
  });

  it("deletes only the chosen thread", () => {
    const a = createCoachThread("u1").thread;
    const b = createCoachThread("u1").thread;
    expect(deleteCoachThread("u1", a.id).map((t) => t.id)).toEqual([b.id]);
  });

  it("sends only that thread's history", () => {
    const msgs = [createTextMessage("user", "hi"), createTextMessage("assistant", "yo")];
    expect(coachHistory(msgs)).toEqual([{ role: "user", content: "hi" }, { role: "assistant", content: "yo" }]);
  });
});
