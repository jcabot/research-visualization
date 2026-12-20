import { expect, it, vi } from "vitest";
import { visualizationDataSchema } from "@research-vis/schema";

import { loadVisualizationData } from "./dataSource";
import { createPublicationWorkbook, findWorkbook, workbookFilename } from "./workbook";

it("opens a researcher-named Excel workbook with publication details, citations and a local PDF", async () => {
  const data = visualizationDataSchema.parse({
    researcher: { name: "Ada Lovelace" },
    publications: [
      { id: "notes", bibtex_key: "notes", title: "Notes", authors: ["Ada Lovelace"], year: 1843, type: "journal", files: { pdf: "pdfs/notes.pdf" } },
      { id: "early", bibtex_key: "early", title: "Earlier work", authors: ["Ada Lovelace"], year: 1840, type: "book", total_citations: 0 }
    ],
    citationEdges: [{ id: "edge", source_publication_id: "notes", target_publication_id: "early", match_method: "doi", match_confidence: "high" }]
  });
  const file = await createPublicationWorkbook(data, "Ada Lovelace");
  expect(file.name).toBe("Ada Lovelace.xlsx");
  expect(workbookFilename("A/B")).toBe("A_B.xlsx");
  const pdf = new File(["%PDF-1.7"], "notes.pdf");
  const files = new Map([[file.name, file], ["other.xlsx", new File(["other"], "other.xlsx")], ["pdfs/notes.pdf", pdf]]);
  const folder = { name: "portfolio", files };
  expect(findWorkbook(folder, "ada lovelace")).toBe(file);
  expect(findWorkbook(folder, "Other Person")).toBeUndefined();

  const createUrl = vi.fn((_blob: Blob) => "blob:notes");
  const revokeUrl = vi.fn();
  vi.stubGlobal("URL", class extends URL {
    static createObjectURL = createUrl;
    static revokeObjectURL = revokeUrl;
  });
  const controller = new AbortController();
  try {
    const workbookOnly = await loadVisualizationData({ file, folder: { name: file.name, files: new Map() } }, controller.signal);
    expect(workbookOnly.publications[0].files.pdf).toBeUndefined();
    expect(workbookOnly.pdfReferences.get(0)).toBe("pdfs/notes.pdf");
    const result = await loadVisualizationData({ folder, file }, controller.signal);
    expect(result.pdfReferences).toEqual(workbookOnly.pdfReferences);
    expect(result.researcher.name).toBe("Ada Lovelace");
    expect(result.publications[0].files.pdf).toBe("blob:notes");
    expect(await createUrl.mock.calls[0][0].text()).toBe("%PDF-1.7");
    expect(result.publications[1].total_citations).toBe(0);
    expect(result.citationEdges[0]).toMatchObject({ source_publication_id: "notes", target_publication_id: "early", match_method: "doi" });
  } finally {
    controller.abort();
    expect(revokeUrl).toHaveBeenCalledWith("blob:notes");
    vi.unstubAllGlobals();
  }
}, 25_000);
