export function attachmentCanSubmit(input: { attached: boolean; status: string; text: string; reviewed: boolean; manual: boolean }): boolean {
  if (!input.attached) return true;
  if (["validating", "reading", "extracting"].includes(input.status)) return false;
  if (input.manual) return true;
  return input.status === "ready" && Boolean(input.text.trim()) && input.reviewed;
}
export function composeProofEvidence(content: string, attachment: { name: string; text: string; original: string; edited: boolean; manual: boolean } | null): string {
  if (!attachment) return content.trim();
  if (attachment.manual) return `${content.trim()}\n\n[Attachment: ${attachment.name}; attachment only — image evidence not verified]`;
  return [content.trim(), `--- Reviewed attachment evidence: ${attachment.name} ---`, attachment.text.trim(),
    attachment.edited ? `--- Original extracted observations (before user edits) ---\n${attachment.original.trim()}` : "",
    "Analysis describes visible evidence only; it does not establish authorship or completion."].filter(Boolean).join("\n\n");
}
/** Version each selection so a slow previous extraction cannot replace the current file. */
export class AttachmentSelection {
  private version = 0;
  next() { return ++this.version; }
  current(version: number) { return this.version === version; }
}
