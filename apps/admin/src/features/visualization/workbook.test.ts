import { expect, it } from "vitest";

import { createPublicationWorkbook, inspectPublicationWorkbook, updatePublicationWorkbook } from "./workbook";

it("writes an Instructions sheet for manual workbook edits", async () => {
  const created = await updatePublicationWorkbook(undefined, "", {
    action: "researcher", name: "", orcid: "", scholarUrl: "",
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
  expect(inspection.websites).toBe("https://example.com/\nhttps://blog.example.com/notes");
}, 20_000);
