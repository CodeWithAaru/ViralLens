/** Strip control characters and normalize whitespace for user-facing titles. */
export function sanitizeText(input: string, maxLen = 200): string {
  return input
    .replace(/[\u0000-\u001F\u007F]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLen);
}
