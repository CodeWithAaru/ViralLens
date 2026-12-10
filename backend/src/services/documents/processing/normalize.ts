/**
 * Normalize extracted text without destroying table row relationships.
 * Tables must keep one row per line; cells stay separated by " | ".
 */
export function normalizeText(input: string, options: { isTable?: boolean } = {}): string {
  if (!input) return "";

  let text = input.normalize("NFKC").replace(/\u0000/g, "");
  text = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n");

  const lines = text.split("\n").map((line) => {
    // Collapse horizontal whitespace within a line, preserve cell separators
    if (options.isTable) {
      return line
        .replace(/[ \t\u00a0]+/g, " ")
        .replace(/\s*\|\s*/g, " | ")
        .trim();
    }
    return line.replace(/[ \t\u00a0]+/g, " ").trimEnd();
  });

  if (options.isTable) {
    return lines
      .filter((line, index, arr) => !(line === "" && arr[index - 1] === ""))
      .join("\n")
      .trim();
  }

  // Collapse 3+ blank lines to a single paragraph break; trim ends
  return lines
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function estimateTokens(text: string): number {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.ceil(words * 1.3));
}
