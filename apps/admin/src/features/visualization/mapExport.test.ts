import { visualizationDataSchema } from "@research-vis/schema";
import JSZip from "jszip";
import { expect, it, vi } from "vitest";
import { embedCode, exportMap, mapFilename } from "./mapExport";
import { mountPublicationMap } from "./reference/map.js";

const data = visualizationDataSchema.parse({
  researcher: { name: "Ada" },
  publications: [
    { id: "a", year: 2000, authors: ["Ada"], title: "</script><script>unsafe()</script>", type: "journal",
      bibtex: "private notes", files: { pdf: "blob:local" } },
    { id: "b", year: 2010, authors: ["Ada"], title: "Next paper", type: "book",
      files: { pdf: "https://example.org/external.pdf" } }
  ],
  citationEdges: [{ id: "edge", source_publication_id: "b", target_publication_id: "a",
    match_method: "manual", match_confidence: "manual", matched_reference_text: "private evidence" }]
});

it("exports safe standalone metadata and uses portfolio counts when totals are absent", async () => {
  const file = await exportMap(data, false);
  expect(file.name).toBe(mapFilename);
  const html = await file.text();
  expect(html).not.toMatch(/blob:local|external\.pdf|private notes|private evidence/);
  const doc = new DOMParser().parseFromString(html, "text/html");
  expect(doc.querySelectorAll("script")).toHaveLength(2);
  expect(doc.querySelector("script[src], link[rel=stylesheet]")).toBeNull();
  const { papers, settings } = JSON.parse(doc.querySelector("#portfolio")!.textContent!);
  expect(papers[0].title).toBe(data.publications[0].title);
  const root = document.createElement("div").attachShadow({ mode: "open" });
  root.append(document.importNode(doc.querySelector<HTMLTemplateElement>("#map")!.content, true));
  const dispose = mountPublicationMap(root, papers, settings);
  try {
    expect(root.querySelector(".range-note")?.textContent).toContain("No totals recorded");
    expect(root.querySelector("#total-min")?.closest("[hidden]")).toBeTruthy();
    expect(root.querySelector(".summary-title")?.textContent).toBe("Most cited in this portfolio");
    expect(root.querySelector(".paper-list li")?.textContent).toContain("Cited by 1 paper here");
    expect(root.querySelector<HTMLInputElement>("#portfolio-max")?.max).toBe("1");
  } finally { dispose(); }
});

it("packages only opted-in local PDFs under relative paths", async () => {
  const fetchPdf = vi.fn(async () => new Response("%PDF-1.7"));
  vi.stubGlobal("fetch", fetchPdf);
  try {
    const file = await exportMap(data, true);
    expect(fetchPdf).toHaveBeenCalledExactlyOnceWith("blob:local");
    const zip = await JSZip.loadAsync(await file.arrayBuffer());
    const html = await zip.file(mapFilename)!.async("string");
    expect(html).toContain("pdfs/paper-1.pdf");
    expect(html).not.toMatch(/blob:local|external\.pdf/);
    expect(await zip.file("pdfs/paper-1.pdf")!.async("string")).toBe("%PDF-1.7");
  } finally { vi.unstubAllGlobals(); }
});

it("accepts HTTPS map addresses and escapes iframe attributes", () => {
  expect(embedCode("javascript:alert(1)")).toBe("");
  expect(embedCode("https://example.org/map.html?a=1&b=2")).toContain('src="https://example.org/map.html?a=1&amp;b=2"');
});
