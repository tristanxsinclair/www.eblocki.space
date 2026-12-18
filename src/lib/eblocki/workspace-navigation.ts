export type WorkspaceSection = "today" | "proof" | "coach" | "history";
export function workspaceHref(section: WorkspaceSection, source = "", thread?: string): string {
  const params = new URLSearchParams(source);
  params.set("section", section);
  if (thread) params.set("thread", thread);
  return `/dashboard?${params}`;
}
export function workspaceSection(params: URLSearchParams): WorkspaceSection {
  const section = params.get("section");
  return section === "proof" || section === "coach" || section === "history" ? section : "today";
}
