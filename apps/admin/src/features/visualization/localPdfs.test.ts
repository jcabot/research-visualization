import { expect, it } from "vitest";
import { visualizationDataSchema } from "@research-vis/schema";
import { localPdfPath, matchLocalPdf } from "./localPdfs";
import { createPublicationWorkbook, inspectPublicationWorkbook, updatePublicationWorkbook } from "./workbook";

const papers = [
  { key: "a", year: 2006, title: "Constraint Support in MDA Tools: A Survey", doi: "10.1007/11787044\\_20" },
  { key: "b", year: 2006, title: "Conceptual Modelling Patterns for Roles" }
];

it("matches first-page titles or escaped DOIs and skips conflicting evidence", () => {
  expect(matchLocalPdf("DOI: 10.1007/11787044_20.", papers).key).toBe("a");
  expect(matchLocalPdf("Conceptual Modelling\nPatterns for Roles", papers).key).toBe("b");
  const unrelated = { key: "c", title: "Software Architecture and Testing" };
  const conflict = matchLocalPdf("10.1007/11787044_20 " + papers[1].title, [...papers, unrelated]);
  expect(conflict.key).toBe("");
  expect(conflict.candidates.map(paper => paper.key).sort()).toEqual(["a", "b"]);
  const linked = new Map([["a", "pdfs/a.pdf"]]);
  expect(matchLocalPdf("10.1007/11787044_20 " + papers[1].title, papers, "scan.pdf", linked))
    .toEqual({ key: "", candidates: [papers[1]] });
  expect(matchLocalPdf("", papers, "untitled.pdf")).toEqual({ key: "", candidates: [] });
});

it("shortlists similar titles in order and never assigns a fuzzy match automatically", () => {
  const related = { key: "c", title: "Conceptual Modelling Patterns for Roles and Teams" };
  const result = matchLocalPdf("Conceptual Modeling Patterns for Roles", [related, ...papers]);
  expect(result.key).toBe("");
  expect(result.candidates.map(paper => paper.key)).toEqual(["b", "c"]);
  const similar = Array.from({ length: 10 }, (_, i) => ({ key: String(i), title: related.title + i }));
  expect(matchLocalPdf("Conceptual Modeling Patterns for Roles and Teams", similar).candidates).toHaveLength(5);
});

it("uses the filename as a suggestion when the first page is empty", () => {
  const paper = { ...papers[0], key: "Cabot2006_123" };
  expect(matchLocalPdf("", [paper, papers[1]], "Cabot2006_123.PDF")).toEqual({ key: "", candidates: [paper] });
  expect(matchLocalPdf("", papers, "2006-Conceptual-Modeling-Patterns-for-Roles.pdf"))
    .toEqual({ key: "", candidates: [papers[1]] });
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
