import { expect, it } from "vitest";

import { createPublicationWorkbook, inspectPublicationWorkbook, updatePublicationWorkbook } from "./workbook";

it("writes an Instructions sheet for manual workbook edits", async () => {
  const created = await updatePublicationWorkbook(undefined, "", {
    action: "researcher", name: "", homepage: "https://ada.example/", orcid: "0000-0002-1825-0097", scholarUrl: "",
    websites: "https://example.com/\nhttps://blog.example.com/notes"
  });
  const rewritten = await createPublicationWorkbook({
    researcher: { name: "Ada Lovelace" },
    publications: [],
    citationEdges: []
  }, "Ada Lovelace", { template: created });
  const { default: ExcelJS } = await import("exceljs");
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(await rewritten.arrayBuffer());
  expect(workbook.worksheets.map((sheet) => sheet.name)).toEqual([
    "Instructions", "Publications", "Citation links", "Profile"
  ]);
  const instructions = workbook.getWorksheet("Instructions")!;
  const text = instructions.getSheetValues().flat().join("\n");
  expect(instructions.getRow(1).getCell(1).text).toBe("Topic");
  expect(text).toContain("Add a publication");
  expect(text).toContain("Remove a publication");
  expect(text).toContain("publication_type");
  expect(text).toContain("workshop");
  expect(text).toContain("page_count of 4 or less");
  expect(text).toContain("pdf_path");
  expect(text).toContain("publications.bib");
  expect(text).toContain("websites");
  const inspection = await inspectPublicationWorkbook(rewritten);
  expect(inspection.data?.researcher).toEqual({
    name: "Ada Lovelace", homepage: "https://ada.example/", orcid: "0000-0002-1825-0097"
  });
  expect(inspection.websites).toBe("https://example.com/\nhttps://blog.example.com/notes");
}, 20_000);

it("resumes valid publications and links independently of incomplete rows", async () => {
  const { default: ExcelJS } = await import("exceljs");
  const workbook = new ExcelJS.Workbook();
  const profile = workbook.addWorksheet("Profile");
  profile.addRows([["field", "value"], ["orcid", "0000-0002-1825-0097"]]);
  workbook.addWorksheet("Publications").addRows([
    ["bibtex_key", "title", "authors", "year", "publication_type", "pdf_path", "page_count", "total_citations"],
    ["older", "Early work", "Ada", 1842, "journal", "pdfs/early.pdf", "unknown", "N/A"],
    ["newer", "Later work", "Ada", 1843, "journal"],
    ["partial", "Incomplete work"]
  ]);
  workbook.addWorksheet("Citation links").addRows([
    ["citing_key", "cited_key"], ["newer", "older"], ["partial", "older"]
  ]);
  const file = new File([new Uint8Array(await workbook.xlsx.writeBuffer())], "Existing.xlsx");
  const result = await inspectPublicationWorkbook(file, { allowPartial: true });
  expect(result).toMatchObject({ researcher: "", orcid: "0000-0002-1825-0097", scholarUrl: "", websites: "", citationCount: 1 });
  expect(result.homepage).toBe("");
  expect(result.data?.researcher).toEqual({ name: "", orcid: "0000-0002-1825-0097" });
  expect(result.data?.publications.map(paper => paper.id)).toEqual(["older", "newer"]);
  expect(result.data?.publications[0].files.pdf).toBe("pdfs/early.pdf");
  expect(result.data?.publications[0].page_count).toBeUndefined();
  expect(result.data?.publications[0].total_citations).toBeNull();
  expect(result.data?.citationEdges[0]).toMatchObject({ source_publication_id: "newer", target_publication_id: "older" });
  expect(result.error).toContain("Skipped 2");
  expect((await inspectPublicationWorkbook(file)).data).toBeUndefined();
}, 20000);
