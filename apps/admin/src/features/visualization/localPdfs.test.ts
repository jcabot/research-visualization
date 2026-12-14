import { expect, it } from "vitest";
import { visualizationDataSchema } from "@research-vis/schema";
import { localPdfPath, matchLocalPdf } from "./localPdfs";
import { createPublicationWorkbook, inspectPublicationWorkbook, updatePublicationWorkbook } from "./workbook";

const papers = [
  { key: "a", year: 2006, title: "Constraint Support in MDA Tools: A Survey", doi: "10.1007/11787044\\_20" },
  { key: "b", year: 2006, title: "Conceptual Modelling Patterns for Roles" }
];

it("matches first-page titles or escaped DOIs and skips conflicting evidence", () => {
  expect(matchLocalPdf("DOI: 10.1007/11787044_20.", papers)).toBe("a");
  expect(matchLocalPdf("Conceptual Modelling\nPatterns for Roles", papers)).toBe("b");
  expect(matchLocalPdf("10.1007/11787044_20 " + papers[1].title, papers)).toBe("");
  expect(matchLocalPdf("", papers)).toBe("");
});

it("persists both local links without overwriting existing names", async () => {
  const used = new Set(["pdfs/2006 - constraint support in mda tools a survey.pdf"]);
  const paths = new Map(papers.map(paper => [paper.key, localPdfPath(paper, used)]));
  expect(paths.get("a")).toBe("pdfs/2006 - Constraint Support in MDA Tools A Survey (2).pdf");
  const file = await createPublicationWorkbook(visualizationDataSchema.parse({
    researcher: { name: "Ada" }, citationEdges: [],
    publications: papers.map(paper => ({ id: paper.key, bibtex_key: paper.key, title: paper.title,
      year: paper.year, authors: ["Ada"], type: "journal" }))
  }), "Ada");
  const saved = await updatePublicationWorkbook(file, "Ada", { action: "link-pdfs", paths });
  expect((await inspectPublicationWorkbook(saved)).pdfPaths).toEqual(paths);
}, 15000);
