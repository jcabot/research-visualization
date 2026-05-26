import ExcelJS from "exceljs";
import type { Publication, CitationEdge } from "@research-vis/schema";
import type { WorkspaceState, ReviewIssue } from "../../store";

export async function exportWorkbook(state: WorkspaceState): Promise<Blob> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "research-visualization-admin";
  wb.created = new Date();

  buildPublicationsSheet(wb, state.publications);
  buildInconsistenciesSheet(wb, state.reviewIssues);
  buildFundingSheet(wb, state.publications);
  buildCitationsSheet(wb, state.citationEdges);
  buildAuthorsSheet(wb, state.publications);

  const buffer = await wb.xlsx.writeBuffer();
  return new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}

function buildPublicationsSheet(wb: ExcelJS.Workbook, pubs: Publication[]) {
  const ws = wb.addWorksheet("Publications");
  ws.columns = [
    { header: "publication_id", key: "id", width: 24 },
    { header: "title", key: "title", width: 50 },
    { header: "authors", key: "authors", width: 40 },
    { header: "year", key: "year", width: 8 },
    { header: "venue", key: "venue", width: 35 },
    { header: "type", key: "type", width: 18 },
    { header: "subtype", key: "subtype", width: 14 },
    { header: "doi", key: "doi", width: 28 },
    { header: "dblp_url", key: "dblp_url", width: 35 },
    { header: "google_scholar_url", key: "scholar_url", width: 35 },
    { header: "publisher_url", key: "publisher_url", width: 35 },
    { header: "pdf_url", key: "pdf_url", width: 35 },
    { header: "local_pdf_path", key: "local_pdf", width: 30 },
    { header: "bibtex_url", key: "bibtex_url", width: 35 },
    { header: "local_bibtex_path", key: "local_bibtex", width: 30 },
    { header: "abstract_status", key: "abstract_status", width: 14 },
    { header: "pdf_status", key: "pdf_status", width: 14 },
    { header: "bibtex_status", key: "bibtex_status", width: 14 },
    { header: "keywords", key: "keywords", width: 40 },
    { header: "keyword_source", key: "keyword_source", width: 24 },
    { header: "keyword_confidence", key: "keyword_confidence", width: 14 },
    { header: "metadata_status", key: "metadata_status", width: 14 },
    { header: "notes", key: "notes", width: 30 },
  ];

  styleHeaderRow(ws);

  for (const pub of pubs) {
    ws.addRow({
      id: pub.id,
      title: pub.title,
      authors: pub.authors.join("; "),
      year: pub.year,
      venue: pub.venue ?? "",
      type: pub.type,
      subtype: pub.subtype ?? "",
      doi: pub.doi ?? "",
      dblp_url: pub.sources?.dblp ?? "",
      scholar_url: pub.sources?.google_scholar ?? "",
      publisher_url: pub.sources?.publisher ?? "",
      pdf_url: pub.sources?.pdf ?? "",
      local_pdf: pub.files?.pdf ?? "",
      bibtex_url: pub.sources?.bibtex ?? "",
      local_bibtex: pub.files?.bibtex ?? "",
      abstract_status: pub.statuses?.abstract ?? "",
      pdf_status: pub.statuses?.pdf ?? "",
      bibtex_status: pub.statuses?.bibtex ?? "",
      keywords: pub.keywords.map((k) => k.label).join("; "),
      keyword_source: pub.keywords[0]?.source ?? "",
      keyword_confidence: pub.keywords[0]?.confidence ?? "",
      metadata_status: pub.statuses?.metadata ?? "ok",
      notes: "",
    });
  }
}

function buildInconsistenciesSheet(wb: ExcelJS.Workbook, issues: ReviewIssue[]) {
  const ws = wb.addWorksheet("Inconsistencies");
  ws.columns = [
    { header: "publication_id", key: "pubId", width: 24 },
    { header: "field", key: "field", width: 18 },
    { header: "dblp_value", key: "dblp", width: 35 },
    { header: "scholar_value", key: "scholar", width: 35 },
    { header: "suggested_value", key: "suggested", width: 35 },
    { header: "resolution", key: "resolution", width: 35 },
  ];
  styleHeaderRow(ws);

  for (const issue of issues) {
    ws.addRow({
      pubId: issue.publicationId,
      field: issue.field,
      dblp: issue.dblpValue ?? "",
      scholar: issue.scholarValue ?? "",
      suggested: issue.suggestedValue ?? "",
      resolution: issue.resolution ?? "",
    });
  }
}

function buildFundingSheet(wb: ExcelJS.Workbook, pubs: Publication[]) {
  const ws = wb.addWorksheet("Funding");
  ws.columns = [
    { header: "publication_id", key: "pubId", width: 24 },
    { header: "project_name", key: "project", width: 24 },
    { header: "grant_number", key: "grant", width: 20 },
    { header: "funder", key: "funder", width: 24 },
    { header: "funding_program", key: "program", width: 20 },
    { header: "confidence", key: "confidence", width: 12 },
    { header: "source_text", key: "source", width: 50 },
    { header: "manual_override", key: "override", width: 30 },
  ];
  styleHeaderRow(ws);

  for (const pub of pubs) {
    for (const f of pub.funding) {
      ws.addRow({
        pubId: pub.id,
        project: f.project_name,
        grant: f.grant_number ?? "",
        funder: f.funder ?? "",
        program: f.funding_program ?? "",
        confidence: f.confidence,
        source: f.source_text ?? "",
        override: "",
      });
    }
  }
}

function buildCitationsSheet(wb: ExcelJS.Workbook, edges: CitationEdge[]) {
  const ws = wb.addWorksheet("Internal Citations");
  ws.columns = [
    { header: "source_publication_id", key: "source", width: 24 },
    { header: "target_publication_id", key: "target", width: 24 },
    { header: "matched_reference_text", key: "refText", width: 50 },
    { header: "match_confidence", key: "confidence", width: 14 },
    { header: "match_method", key: "method", width: 14 },
    { header: "manual_override", key: "override", width: 30 },
  ];
  styleHeaderRow(ws);

  for (const edge of edges) {
    ws.addRow({
      source: edge.source_publication_id,
      target: edge.target_publication_id,
      refText: edge.matched_reference_text ?? "",
      confidence: edge.match_confidence,
      method: edge.match_method,
      override: "",
    });
  }
}

function buildAuthorsSheet(wb: ExcelJS.Workbook, pubs: Publication[]) {
  const ws = wb.addWorksheet("Authors");
  ws.columns = [
    { header: "author_id", key: "id", width: 20 },
    { header: "name", key: "name", width: 30 },
    { header: "normalized_name", key: "normalized", width: 30 },
    { header: "dblp_url", key: "dblp", width: 35 },
    { header: "orcid", key: "orcid", width: 24 },
    { header: "affiliation", key: "affiliation", width: 30 },
  ];
  styleHeaderRow(ws);

  const seen = new Set<string>();
  let idx = 0;
  for (const pub of pubs) {
    for (const author of pub.authors) {
      const normalized = author.toLowerCase().trim();
      if (!seen.has(normalized)) {
        seen.add(normalized);
        idx++;
        ws.addRow({
          id: `author_${String(idx).padStart(3, "0")}`,
          name: author,
          normalized,
          dblp: "",
          orcid: "",
          affiliation: "",
        });
      }
    }
  }
}

function styleHeaderRow(ws: ExcelJS.Worksheet) {
  const headerRow = ws.getRow(1);
  headerRow.font = { bold: true };
  headerRow.fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FFEEF2EF" },
  };
}
