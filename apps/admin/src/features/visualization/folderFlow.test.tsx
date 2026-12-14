import { act } from "react";
import { createRoot } from "react-dom/client";
import { createEmptyWorkspace, visualizationDataSchema } from "@research-vis/schema";
import { expect, it, vi } from "vitest";
import { App } from "../../App";
import { createPublicationWorkbook, inspectPublicationWorkbook } from "./workbook";

function writableFolder(name: string, files: Map<string, File>) {
  const directory = (prefix: string): unknown => ({
    kind: "directory",
    name: prefix ? prefix.slice(0, -1).split("/").at(-1) : name,
    async *values() {
      const folders = new Set<string>();
      for (const [path, file] of files) {
        if (!path.startsWith(prefix)) continue;
        const [head, ...rest] = path.slice(prefix.length).split("/");
        if (!rest.length) yield { kind: "file", name: head, getFile: async () => file };
        else if (!folders.has(head)) {
          folders.add(head);
          yield directory(prefix + head + "/");
        }
      }
    },
    getDirectoryHandle: async (child: string) => directory(prefix + child + "/"),
    getFileHandle: async (child: string) => ({
      createWritable: async () => {
        const parts: BlobPart[] = [];
        return {
          write: async (data: BlobPart) => { parts.push(data); },
          close: async () => { files.set(prefix + child, new File(parts, child)); },
          abort: async () => {}
        };
      }
    }),
    requestPermission: async () => "granted",
    removeEntry: async (child: string) => { files.delete(prefix + child); }
  });
  return directory("");
}

it("starts with an Excel-only visualizer and opens the analyzed workbook from Data import", async () => {
  window.history.replaceState(null, "", "/visualize?data=ignored.json");
  const data = {
    researcher: { name: "Ada" },
    publications: [{ id: "notes", title: "Notes", authors: ["Ada"], year: 1843, type: "journal" }],
    citationEdges: []
  };
  const workspace = createEmptyWorkspace();
  workspace.profile.name = "Ada Lovelace";
  const fetchMock = vi.fn((url: string) => Promise.resolve(Response.json(
    url === "/api/health" ? { importEnabled: true }
      : url === "/api/imports/publication-map" ? data
        : url === "/api/workspace/profile" ? { profile: workspace.profile } : workspace
  )));
  vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () => { root.render(<App />); });
    expect(container.textContent).toContain("Open a publication workbook");
    const button = (label: string) => [...container.querySelectorAll("button")].find((item) => item.textContent === label)!;
    const workbookInput = container.querySelector<HTMLInputElement>('input[accept=".xlsx"]')!;
    const openWorkbookPicker = vi.spyOn(workbookInput, "click");
    await act(async () => { button("Open data source").click(); });
    expect(openWorkbookPicker).toHaveBeenCalledOnce();
    expect(fetchMock.mock.calls.map(([url]) => url).sort()).toEqual(["/api/health"]);
    await act(async () => {
      [...container.querySelectorAll<HTMLAnchorElement>('a[href="/import"]')].at(-1)!.click();
    });
    const files = new Map([["publications.bib", new File(["@article{notes, title={Notes}, author={Ada}, year={1843}}"], "publications.bib")]]);
    vi.stubGlobal("showDirectoryPicker", async () => writableFolder("portfolio", files));
    await act(async () => { button("Choose folder").click(); });
    expect(container.textContent).not.toContain("Prepare workbook");
    await vi.waitFor(async () => {
      await act(async () => {});
      expect(container.querySelector('[role="alert"]')?.textContent).toBeUndefined();
      expect(container.textContent).toContain("ORCID (optional)");
      expect(container.textContent).toContain("Google Scholar profile (optional)");
      expect(container.textContent).toContain("Saved 1 publications in Researcher.xlsx.");
      expect(button("Open workbook in visualization")).toBeDefined();
    }, { timeout: 20_000 });
    const input = container.querySelector<HTMLInputElement>("form input")!;
    expect(input.value).toBe("");
    expect(button("Clear folder selection")).toBeUndefined();
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "Ada Lovelace");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => { button("Save researcher").click(); });
    await vi.waitFor(async () => {
      await act(async () => {});
      expect(container.textContent).toContain("Saved researcher to Ada Lovelace.xlsx.");
    }, { timeout: 5000 });
    expect(fetchMock.mock.calls.map(([url]) => url)).not.toContain("/api/workspace/profile");
    expect(files.has("Researcher.xlsx")).toBe(false);
    expect(files.has("Ada Lovelace.xlsx")).toBe(true);
    expect(container.textContent).not.toContain("Download");
    await act(async () => { button("Open workbook in visualization").click(); });
    expect(window.location.pathname).toBe("/visualize");
    expect(container.textContent).toContain("Ada Lovelace.xlsx");
    await vi.waitFor(async () => {
      await act(async () => {});
      expect(container.textContent).toContain("Download workbook");
    }, { timeout: 5_000 });
  } finally {
    await act(async () => { root.unmount(); });
    container.remove();
    vi.unstubAllGlobals();
  }
}, 35_000);

it("rejects multiple workbooks and resumes the researcher and citation links when only one remains", async () => {
  window.history.replaceState(null, "", "/import");
  const dataset = visualizationDataSchema.parse({
    researcher: { name: "Grace Hopper" },
    publications: [
      { id: "one", title: "First paper", authors: ["Grace Hopper"], year: 1950, type: "journal" },
      { id: "two", title: "Second paper", authors: ["Grace Hopper"], year: 1952, type: "journal" }
    ],
    citationEdges: [{
      id: "one-link", source_publication_id: "two", target_publication_id: "one",
      match_method: "manual", match_confidence: "manual"
    }]
  });
  const workbook = await createPublicationWorkbook(dataset, "Grace Hopper");
  const files = new Map([[workbook.name, workbook], ["Other.xlsx", new File(["Not the selected workbook"], "Other.xlsx")]]);
  vi.stubGlobal("showDirectoryPicker", async () => writableFolder("portfolio", files));
  vi.stubGlobal("fetch", vi.fn((url: string) => Promise.resolve(Response.json(
    url === "/api/health" ? { importEnabled: true } : createEmptyWorkspace()
  ))));
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () => { root.render(<App />); });
    const button = (label: string) => [...container.querySelectorAll("button")].find((item) => item.textContent === label)!;
    await act(async () => { button("Choose folder").click(); });
    await vi.waitFor(async () => {
      await act(async () => {});
      expect(container.querySelector('[role="alert"]')?.textContent).toContain("Only one Excel metadata file can exist per folder.");
    }, { timeout: 5_000 });
    expect(container.querySelectorAll(".import-step")).toHaveLength(5);
    expect(container.querySelector("select")).toBeNull();
    expect(container.textContent).not.toContain("Save researcher");
    files.delete("Other.xlsx");
    await act(async () => { button("Change data source").click(); });
    await vi.waitFor(async () => {
      await act(async () => {});
      expect(container.querySelector('[role="alert"]')).toBeNull();
      expect(container.textContent).toContain("Read from the selected workbook");
      expect(container.textContent).toContain("Existing citation links");
    }, { timeout: 15_000 });
    const picker = container.querySelector<HTMLInputElement>('input[type="file"][multiple]')!;
    const original = new File(["%PDF-1.7"], "untitled.pdf", { type: "application/pdf" });
    Object.defineProperty(picker, "files", { value: [original] });
    vi.stubGlobal("fetch", async () => Response.json({ text: "" }));
    await act(async () => { picker.dispatchEvent(new Event("change", { bubbles: true })); });
    const select = container.querySelector<HTMLSelectElement>(".local-review select")!;
    expect(select.value).toBe("");
    await act(async () => {
      select.value = select.options[1].value;
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await act(async () => { button("Copy and link (1)").click(); });
    await vi.waitFor(async () => {
      await act(async () => {});
      expect(container.textContent).toContain("Copied and linked 1 PDFs");
    }, { timeout: 10000 });
    const saved = await inspectPublicationWorkbook(files.get(workbook.name)!);
    expect([...saved.pdfPaths.values()]).toEqual(["pdfs/1950 - First paper.pdf"]);
    expect(files.has("pdfs/1950 - First paper.pdf")).toBe(true);
    expect(original.name).toBe("untitled.pdf");
    const clear = [...container.querySelectorAll("button")].find(({ textContent }) => textContent === "Clear citation analysis")!;
    await act(async () => { clear.click(); });
    await vi.waitFor(async () => {
      await act(async () => {});
      expect(container.textContent).toContain("Step cleared in the selected folder.");
      expect(container.textContent).toContain("Not analyzed");
      expect(container.textContent).toContain("2 publications");
    }, { timeout: 15_000 });
  } finally {
    await act(async () => { root.unmount(); });
    confirm.mockRestore();
    container.remove();
    vi.unstubAllGlobals();
  }
}, 35_000);
