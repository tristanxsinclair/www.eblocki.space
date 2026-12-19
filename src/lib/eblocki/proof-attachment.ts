export function hasProofContent(content: string, attachmentAnalysis: string): boolean {
  return Boolean(content.trim() || attachmentAnalysis.trim());
}

export function mergeProofContent(
  content: string,
  attachmentName: string | null | undefined,
  attachmentAnalysis: string,
): string {
  const analysis = attachmentAnalysis.trim();
  if (!analysis) return content;
  const attachment = `--- Attached evidence (${attachmentName?.trim() || "file"}) ---\n${analysis}`;
  return [content.trim(), attachment].filter(Boolean).join("\n\n");
}
