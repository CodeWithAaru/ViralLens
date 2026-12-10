import { normalizeText } from "./normalize";

/** Convert an HTML table element string into stable plaintext rows. */
export function htmlTableToText(tableHtml: string): { text: string; rowCount: number } {
  const rows: string[] = [];
  const rowRegex = /<tr[\s\S]*?>([\s\S]*?)<\/tr>/gi;
  let rowMatch: RegExpExecArray | null;

  while ((rowMatch = rowRegex.exec(tableHtml)) !== null) {
    const rowHtml = rowMatch[1] || "";
    const cells: string[] = [];
    const cellRegex = /<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/gi;
    let cellMatch: RegExpExecArray | null;
    while ((cellMatch = cellRegex.exec(rowHtml)) !== null) {
      const cell = stripHtml(cellMatch[1] || "")
        .replace(/\s+/g, " ")
        .trim();
      if (cell) cells.push(cell);
    }
    if (cells.length > 0) {
      rows.push(cells.join(" | "));
    }
  }

  const text = normalizeText(rows.join("\n"), { isTable: true });
  return { text, rowCount: rows.length };
}

export function stripHtml(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'");
}

/**
 * Heuristic: lines with multiple spaced columns likely represent a table.
 * Groups consecutive table-like lines into one block.
 */
export function detectTableBlocks(lines: string[]): Array<{
  start: number;
  end: number;
  text: string;
}> {
  const isTableLine = (line: string) => {
    const trimmed = line.trim();
    if (!trimmed) return false;
    const multiSpaceCols = trimmed.split(/\s{2,}/).filter(Boolean).length >= 3;
    const pipeCols = trimmed.split("|").filter((c) => c.trim()).length >= 3;
    return multiSpaceCols || pipeCols;
  };

  const blocks: Array<{ start: number; end: number; text: string }> = [];
  let i = 0;
  while (i < lines.length) {
    if (!isTableLine(lines[i]!)) {
      i += 1;
      continue;
    }
    const start = i;
    const rows: string[] = [];
    while (i < lines.length && isTableLine(lines[i]!)) {
      const cols = lines[i]!
        .trim()
        .split(/\s{2,}|\|/)
        .map((c) => c.trim())
        .filter(Boolean);
      rows.push(cols.join(" | "));
      i += 1;
    }
    if (rows.length >= 2) {
      blocks.push({
        start,
        end: i - 1,
        text: normalizeText(rows.join("\n"), { isTable: true }),
      });
    }
  }
  return blocks;
}
