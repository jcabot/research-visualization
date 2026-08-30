import ExcelJS from "exceljs";
import type { Publication } from "@research-vis/schema";

export type ImportResult = {
  publications: Publication[];
  errors: string[];
};

export async function importWorkbook(file: File): Promise<ImportResult> {
  const buffer = await file.arrayBuffer();
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);

  const errors: string[] = [];
  const ws = wb.getWorksheet("Publications");
  if (!ws) {
    return { publications: [], errors: ["Missing 'Publications' sheet"] };
  }

  const headers = getHeaderMap(ws);
  const required = ["publication_id", "title", "authors", "year", "type"];
  for (const col of required) {
    if (!headers.has(col)) {
      errors.push(`Missing required column: ${col}`);
    }
  }
  if (errors.length > 0) {
    return { publications: [], errors };
  }

  const publications: Publication[] = [];

  ws.eachRow((row, rowNumber) => {
    if (rowNumber === 1) return;

    const id = cellStr(row, headers.get("publication_id")!);
    const title = cellStr(row, headers.get("title")!);
    const authorsRaw = cellStr(row, headers.get("authors")!);
    const yearRaw = cellStr(row, headers.get("year")!);
    const type = cellStr(row, headers.get("type")!);

    if (!id || !title) {
      errors.push(`Row ${rowNumber}: missing id or title`);
      return;
    }

    const year = parseInt(yearRaw, 10);
    if (isNaN(year)) {
      errors.push(`Row ${rowNumber}: invalid year "${yearRaw}"`);
      return;
    }

    const validTypes = ["book", "journal", "conference", "other peer-reviewed", "non-peer-reviewed", "unknown"];
    const normalizedType = validTypes.includes(type) ? type : "unknown";

    const keywordsRaw = cellStr(row, headers.get("keywords"));
    const keywords = keywordsRaw
      ? keywordsRaw.split(";").map((k) => k.trim()).filter(Boolean).map((label) => ({
          label,
          source: "manual" as const,
          confidence: "medium" as const,
        }))
      : [];

    const pub: Publication = {
      id,
      title,
      authors: authorsRaw.split(";").map((a) => a.trim()).filter(Boolean),
      year,
      venue: cellStr(row, headers.get("venue")) || undefined,
      type: normalizedType as Publication["type"],
      subtype: cellStr(row, headers.get("subtype")) || null,
      doi: cellStr(row, headers.get("doi")) || null,
      citation_count: 0,
      citing_publications: [],
      cited_publications: [],
      abstract: undefined,
      keywords,
      funding: [],
      sources: {
        google_scholar: cellStr(row, headers.get("google_scholar_url")) || undefined,
        publisher: cellStr(row, headers.get("publisher_url")) || undefined,
        pdf: cellStr(row, headers.get("pdf_url")) || undefined,
        bibtex: cellStr(row, headers.get("bibtex_url")) || undefined,
      },
      files: {
        pdf: cellStr(row, headers.get("local_pdf_path")) || undefined,
        bibtex: cellStr(row, headers.get("local_bibtex_path")) || undefined,
      },
      statuses: {
        abstract: (cellStr(row, headers.get("abstract_status")) || "missing") as Publication["statuses"]["abstract"],
        pdf: (cellStr(row, headers.get("pdf_status")) || "missing") as Publication["statuses"]["pdf"],
        bibtex: (cellStr(row, headers.get("bibtex_status")) || "missing") as Publication["statuses"]["bibtex"],
        metadata: (cellStr(row, headers.get("metadata_status")) || "ok") as Publication["statuses"]["metadata"],
      },
    };

    publications.push(pub);
  });

  return { publications, errors };
}

function getHeaderMap(ws: ExcelJS.Worksheet): Map<string, number> {
  const map = new Map<string, number>();
  const headerRow = ws.getRow(1);
  headerRow.eachCell((cell, col) => {
    const val = String(cell.value ?? "").trim().toLowerCase();
    if (val) map.set(val, col);
  });
  return map;
}

function cellStr(row: ExcelJS.Row, col: number | undefined): string {
  if (col == null) return "";
  const cell = row.getCell(col);
  return String(cell.value ?? "").trim();
}
