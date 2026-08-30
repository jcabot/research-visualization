import type { Publication } from "@research-vis/schema";

export type ScholarProfile = {
  name: string;
  affiliation?: string;
  publications: ScholarPublication[];
};

export type ScholarPublication = {
  title: string;
  authors: string;
  venue: string;
  year: number;
  citationCount: number;
  scholarUrl?: string;
};

export type ScholarImportResult = {
  publications: Publication[];
  errors: string[];
  warning?: string;
};

/**
 * Parses a Google Scholar CSV export file (exported via Scholar's "Export" feature).
 * This is the fallback when browser automation is not available.
 *
 * Expected CSV columns: Title, Authors, Publication, Year, Publisher, Description, etc.
 */
export async function parseScholarCsv(file: File): Promise<ScholarImportResult> {
  const text = await file.text();
  const lines = text.split("\n").filter((l) => l.trim());
  const errors: string[] = [];

  if (lines.length < 2) {
    return { publications: [], errors: ["CSV file is empty or has no data rows"] };
  }

  const headerLine = lines[0];
  const headers = parseCSVLine(headerLine).map((h) => h.toLowerCase().trim());

  const titleIdx = headers.indexOf("title");
  const authorsIdx = headers.indexOf("authors");
  const yearIdx = headers.indexOf("year");
  const pubIdx = headers.indexOf("publication");

  if (titleIdx === -1) {
    return { publications: [], errors: ["CSV is missing a 'Title' column"] };
  }

  const publications: Publication[] = [];

  for (let i = 1; i < lines.length; i++) {
    const cols = parseCSVLine(lines[i]);
    const title = cols[titleIdx]?.trim();
    if (!title) continue;

    const authorsRaw = authorsIdx >= 0 ? cols[authorsIdx]?.trim() : "";
    const yearRaw = yearIdx >= 0 ? cols[yearIdx]?.trim() : "";
    const venue = pubIdx >= 0 ? cols[pubIdx]?.trim() : "";

    const year = parseInt(yearRaw, 10);
    if (!year || isNaN(year)) {
      errors.push(`Row ${i + 1}: invalid year "${yearRaw}" for "${title}"`);
      continue;
    }

    const stableId = `scholar_${i}_${title.toLowerCase().replace(/\W+/g, "_").slice(0, 40)}`;

    publications.push({
      id: stableId,
      title,
      authors: authorsRaw ? authorsRaw.split(",").map((a) => a.trim()).filter(Boolean) : [],
      year,
      venue: venue || undefined,
      type: "unknown",
      subtype: null,
      doi: null,
      citation_count: 0,
      citing_publications: [],
      cited_publications: [],
      abstract: undefined,
      keywords: [],
      funding: [],
      sources: {},
      files: {},
      statuses: {
        abstract: "missing",
        pdf: "missing",
        bibtex: "missing",
        metadata: "needs review",
      },
    });
  }

  return {
    publications,
    errors,
    warning: "Imported from CSV export. Types and metadata need manual review.",
  };
}

function parseCSVLine(line: string): string[] {
  const result: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      result.push(current);
      current = "";
    } else {
      current += ch;
    }
  }
  result.push(current);
  return result;
}

/**
 * Placeholder for browser-based Scholar collection via Playwright.
 * In the MVP, this would be invoked from a backend process.
 * For now, we expose the CSV import as the primary fallback.
 */
export function isScholarBrowserAvailable(): boolean {
  return false;
}
