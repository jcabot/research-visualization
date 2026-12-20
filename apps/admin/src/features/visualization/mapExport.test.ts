import { visualizationDataSchema } from "@research-vis/schema";
import JSZip from "jszip";
import { expect, it, vi } from "vitest";
import { exportMap, mapFilename } from "./mapExport";
import { hostedFolder, pdfSources } from "./pdfExport";
import { createPublicationWorkbook, readPublicationWorkbook, updatePublicationWorkbook } from "./workbook";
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
  const file = await exportMap(data, { mode: "none" }, { theme: "light", palette: "sunset" });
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
    const credit = root.querySelector<HTMLAnchorElement>("main + footer a");
    expect(credit?.textContent).toBe("Created with Research Atlas");
    expect(credit?.href).toBe("https://github.com/jcabot/research-visualization");
    expect(credit?.target).toBe("_blank");
    expect(credit?.rel).toContain("noopener");
    expect(root.querySelector("#total-min, #total-max")).toBeNull();
    expect(papers[0]).not.toHaveProperty("citations");
    expect(root.host.getAttribute("data-theme")).toBe("light");
    expect(root.host.getAttribute("data-palette")).toBe("sunset");
    root.querySelector<HTMLButtonElement>('[data-mode="dark"]')!.click();
    expect(root.host.getAttribute("data-theme")).toBe("dark");
    expect(root.querySelector(".summary-title")?.textContent).toBe("Most cited in this portfolio");
    expect(root.querySelector(".paper-list li")?.textContent).toContain("Cited by 1 paper here");
    expect(root.querySelector<HTMLInputElement>("#portfolio-max")?.max).toBe("1");
  } finally { dispose(); }
});

it("links the public workbook profile in the exported header without exporting recovery sites", async () => {
  const workbook = await createPublicationWorkbook(data, "Ada");
  const saved = await updatePublicationWorkbook(workbook, "Ada", {
    action: "researcher", name: "Ada", homepage: "https://ada.example/about#research",
    orcid: "https://orcid.org/0000-0002-1825-0097/", scholarUrl: "https://scholar.google.com/citations?user=abc",
    websites: "https://recovery.example/"
  });
  const html = await (await exportMap(await readPublicationWorkbook(saved), { mode: "none" })).text();
  expect(html).not.toMatch(/scholar\.google|recovery\.example/);
  const doc = new DOMParser().parseFromString(html, "text/html");
  const { papers, settings } = JSON.parse(doc.querySelector("#portfolio")!.textContent!);
  const root = document.createElement("div").attachShadow({ mode: "open" });
  root.append(document.importNode(doc.querySelector<HTMLTemplateElement>("#map")!.content, true));
  const dispose = mountPublicationMap(root, papers, settings);
  try {
    const links = [...root.querySelectorAll<HTMLAnchorElement>("header nav a")];
    expect(links.map(link => [link.textContent, link.href])).toEqual([
      ["Homepage", "https://ada.example/about#research"],
      ["ORCID 0000-0002-1825-0097", "https://orcid.org/0000-0002-1825-0097"]
    ]);
    expect(links.every(link => link.target === "_blank" && link.rel.includes("noopener"))).toBe(true);
  } finally { dispose(); }
}, 20000);

it("omits missing or unsafe profile links independently", async () => {
  async function links(profile: { homepage?: string; orcid?: string }) {
    const file = await exportMap({ ...data, researcher: { name: "Ada", ...profile } }, { mode: "none" });
    const doc = new DOMParser().parseFromString(await file.text(), "text/html");
    return JSON.parse(doc.querySelector("#portfolio")!.textContent!).settings.researcherLinks;
  }
  expect(await links({})).toEqual([]);
  expect(await links({ homepage: "javascript:alert(1)", orcid: "0000-0002-1825-009x" })).toEqual([
    expect.objectContaining({ href: "https://orcid.org/0000-0002-1825-009X" })
  ]);
  expect(await links({ homepage: "https://ada.example", orcid: "invalid" })).toEqual([
    expect.objectContaining({ href: "https://ada.example/" })
  ]);
});

it("packages only opted-in local PDFs under relative paths", async () => {
  const fetchPdf = vi.fn(async () => new Response("%PDF-1.7"));
  vi.stubGlobal("fetch", fetchPdf);
  try {
    const file = await exportMap(data, { mode: "local" });
    expect(fetchPdf).toHaveBeenCalledExactlyOnceWith("blob:local");
    const zip = await JSZip.loadAsync(await file.arrayBuffer());
    const html = await zip.file(mapFilename)!.async("string");
    expect(html).toContain("pdfs/paper-1.pdf");
    expect(html).toContain("Created with Research Atlas");
    expect(html).not.toMatch(/blob:local|external\.pdf/);
    expect(await zip.file("pdfs/paper-1.pdf")!.async("string")).toBe("%PDF-1.7");
  } finally { vi.unstubAllGlobals(); }
});

it("exports identical PDF links for a GitHub repository and its main/pdfs folder", async () => {
  const repo = "https://github.com/owner/repo";
  const references = new Map([[0, "pdfs/An%20example.pdf"]]);
  const html = async (folder: string) => (await exportMap(data, { mode: "hosted", references, folder })).text();
  const fromRepo = await html(repo);
  expect(fromRepo).toContain(repo + "/blob/main/pdfs/An%20example.pdf");
  expect(await html(repo + "/tree/main/pdfs/")).toBe(fromRepo);
  expect(await html(repo + "/")).toBe(fromRepo);
  expect(await html(repo + "/tree/papers/archive")).toContain(repo + "/blob/papers/archive/An%20example.pdf");
});

it("exports GitHub links from workbook paths without fetching or copying PDFs", async () => {
  const fetchPdf = vi.fn();
  vi.stubGlobal("fetch", fetchPdf);
  const references = new Map([[0, "pdfs/2025/An%20example #1.pdf"], [1, "pdfs/Other.pdf"]]);
  const folder = "https://github.com/owner/repo/tree/main/shared%20files/";
  try {
    const file = await exportMap(data, { mode: "hosted", references, folder });
    expect(file.name).toBe(mapFilename);
    const html = await file.text();
    expect(html).not.toMatch(/blob:local|external\.pdf|private notes|private evidence/);
    const doc = new DOMParser().parseFromString(html, "text/html");
    const { papers, settings } = JSON.parse(doc.querySelector("#portfolio")!.textContent!);
    const link = "https://github.com/owner/repo/blob/main/shared%20files/2025/An%20example%20%231.pdf";
    expect(papers[0].pdf_url).toBe(link);
    const root = document.createElement("div").attachShadow({ mode: "open" });
    root.append(document.importNode(doc.querySelector<HTMLTemplateElement>("#map")!.content, true));
    const dispose = mountPublicationMap(root, papers, settings);
    try {
      root.querySelector('.node[data-id="0"]')!.dispatchEvent(new MouseEvent("click"));
      expect(root.querySelector(".actions a:not([download])")?.getAttribute("href")).toBe(link);
      expect(root.querySelector('.actions a[download="a.pdf"]')?.getAttribute("href")).toBe(link + "?raw=1");
    } finally { dispose(); }
    expect(fetchPdf).not.toHaveBeenCalled();
  } finally { vi.unstubAllGlobals(); }
});

it("links to an HTTPS directory from an Excel-only selection and excludes unsafe references", async () => {
  const workbookOnly = { ...data, publications: data.publications.map(p => ({ ...p, files: {} })) };
  const references = new Map([[0, "pdfs/École%20A.pdf"], [1, "pdfs/%2e%2e/private.pdf"]]);
  const file = await exportMap(workbookOnly, { mode: "hosted", references, folder: "https://files.example.org/library" });
  const html = await file.text();
  expect(html).toContain("https://files.example.org/library/%C3%89cole%20A.pdf");
  expect(html).not.toContain("private.pdf");
  for (const address of ["javascript:alert(1)", "https://secret@host.test/files", "https://host.test/?token=abc",
    "https://github.com/owner/repo/blob/main/file.pdf", "https://github.com/owner", "https://github.com/owner/repo/tree/"]) {
    expect(hostedFolder(address)).toBeUndefined();
  }
  expect(pdfSources(data, new Map([[0, "C:/users/secret.pdf"], [1, "//other.test/pdfs/secret.pdf"]])).hosted.size).toBe(0);
});

it("bundles available same-origin PDFs and omits unavailable files from the map", async () => {
  const references = new Map([[0, "pdfs/My file.pdf"], [1, "/api/workspace/publications/b/pdf"]]);
  const fetchPdf = vi.fn().mockResolvedValueOnce(new Response("%PDF-1.7")).mockResolvedValueOnce(new Response("<html>fallback</html>"));
  const progress = vi.fn();
  vi.stubGlobal("fetch", fetchPdf);
  try {
    const file = await exportMap(data, { mode: "server", references }, undefined, progress);
    expect(fetchPdf.mock.calls.map(([url]) => url)).toEqual(["/pdfs/My%20file.pdf", "/api/workspace/publications/b/pdf"]);
    expect(fetchPdf.mock.calls[0][1]).toEqual({ mode: "same-origin", redirect: "error" });
    expect(progress).toHaveBeenLastCalledWith(2, 2, 1);
    const zip = await JSZip.loadAsync(await file.arrayBuffer());
    const html = await zip.file(mapFilename)!.async("string");
    expect(html).toContain("pdfs/paper-1.pdf");
    expect(html).not.toMatch(/paper-2.pdf|blob:local|external\.pdf|api\/workspace|My%20file/);
    expect(await zip.file("pdfs/paper-1.pdf")!.async("string")).toBe("%PDF-1.7");
    fetchPdf.mockImplementation(async () => new Response(null, { status: 404 }));
    await expect(exportMap(data, { mode: "server", references })).rejects.toThrow("No matching PDFs");
  } finally { vi.unstubAllGlobals(); }
});
