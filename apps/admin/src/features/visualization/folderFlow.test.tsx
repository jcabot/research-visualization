import { act } from "react";
import { createRoot } from "react-dom/client";
import { createEmptyWorkspace, visualizationDataSchema } from "@research-vis/schema";
import { expect, it, vi } from "vitest";
import { App } from "../../App";
import { createPublicationWorkbook, inspectPublicationWorkbook, updatePublicationWorkbook } from "./workbook";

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

it("offers only the workbook picker on the empty read-only page", async () => {
  window.history.replaceState(null, "", "/visualize");
  vi.stubGlobal("fetch", async () => Response.json({ importEnabled: false }));
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  const root = createRoot(container);
  try {
    await act(async () => { root.render(<App />); });
    expect(container.querySelector("main button")?.textContent).toBe("Open workbook");
    expect(container.querySelector('a[href="/import"]')).toBeNull();
    expect(container.querySelector(".visualization-source")).toBeNull();
  } finally {
    await act(async () => { root.unmount(); });
    vi.unstubAllGlobals();
  }
});

it("offers Download PDF from an Excel-only selection and resolves all links after one read-only folder pick", async () => {
  window.history.replaceState(null, "", "/visualize");
  const data = visualizationDataSchema.parse({
    researcher: { name: "Ada" },
    publications: ["First", "Second", "Third"].map((title, i) => ({
      id: title, bibtex_key: title, title, authors: ["Ada"], year: 2000 + i, type: "journal",
      files: i === 2 ? {} : { pdf: "pdfs/" + title + "%20paper.pdf" }
    })),
    citationEdges: []
  });
  const workbook = await createPublicationWorkbook(data, "Ada");
  const files = new Map([[workbook.name, workbook]]);
  for (const name of ["First paper.pdf", "Second paper.pdf"]) files.set("pdfs/" + name, new File(["%PDF-1.7"], name));
  const pick = vi.fn().mockResolvedValueOnce(writableFolder("wrong", new Map()))
    .mockResolvedValue(writableFolder("portfolio", files));
  vi.stubGlobal("showDirectoryPicker", pick);
  vi.stubGlobal("fetch", async () => Response.json({ importEnabled: false }));
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("URL", class extends URL {
    static createObjectURL = vi.fn(() => "blob:local");
    static revokeObjectURL = vi.fn();
  });
  const download = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () => { root.render(<App />); });
    const input = container.querySelector<HTMLInputElement>('input[accept=".xlsx"]')!;
    Object.defineProperty(input, "files", { value: [workbook] });
    await act(async () => { input.dispatchEvent(new Event("change", { bubbles: true })); });
    await vi.waitFor(async () => {
      await act(async () => {});
      expect(container.querySelector(".publication-map")?.shadowRoot).toBeTruthy();
    }, { timeout: 5000 });
    const map = container.querySelector(".publication-map")!.shadowRoot!;
    const select = (id: number) => map.querySelector(`.node[data-id="${id}"]`)!.dispatchEvent(new MouseEvent("click"));
    select(0);
    const button = map.querySelector<HTMLButtonElement>(".actions button")!;
    expect(button.textContent).toBe("Download PDF");
    await act(async () => { button.click(); });
    expect(map.querySelector(".pdf-help")?.textContent).toContain("Could not read");
    expect(download).not.toHaveBeenCalled();
    await act(async () => { button.click(); });
    expect(pick).toHaveBeenLastCalledWith({ mode: "read" });
    expect(download).toHaveBeenCalledOnce();
    expect(download.mock.instances[0]).toHaveProperty("download", "First.pdf");
    expect(map.querySelector(".paper-title")?.textContent).toBe("First");
    expect(map.querySelector(".actions")?.textContent).toContain("Open PDF");
    select(1);
    expect(map.querySelector('a[download="Second.pdf"]')?.getAttribute("href")).toBe("blob:local");
    select(2);
    expect(map.querySelector(".pdf-help")?.textContent).toContain("No PDF is linked");
    expect(pick).toHaveBeenCalledTimes(2);
  } finally {
    await act(async () => { root.unmount(); });
    container.remove();
    download.mockRestore();
    vi.unstubAllGlobals();
  }
}, 15000);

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
    expect(container.querySelector(".visualization-source")).toBeNull();
    expect(container.querySelector('input[webkitdirectory]')).toBeNull();
    const actions = container.querySelector(".empty-visualization .workbook-actions")!;
    expect([...actions.querySelectorAll("button, a")].map(item => item.textContent))
      .toEqual(["Open workbook", "Prepare a new workbook"]);
    const button = (label: string) => [...container.querySelectorAll("button")].find((item) => item.textContent === label)!;
    const workbookInput = container.querySelector<HTMLInputElement>('input[accept=".xlsx"]')!;
    const openWorkbookPicker = vi.spyOn(workbookInput, "click");
    await act(async () => { button("Open workbook").click(); });
    expect(openWorkbookPicker).toHaveBeenCalledOnce();
    expect(fetchMock.mock.calls.map(([url]) => url).sort()).toEqual(["/api/health"]);
    await act(async () => {
      actions.querySelector<HTMLAnchorElement>('a[href="/import"]')!.click();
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
    const homepage = container.querySelector<HTMLInputElement>('form input[type="url"]')!;
    const setHomepage = async (value: string) => act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(homepage, value);
      homepage.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await setHomepage("https://user:password@example.org");
    expect(button("Save researcher").disabled).toBe(true);
    await setHomepage("https://ada.example/");
    await act(async () => { button("Save researcher").click(); });
    await vi.waitFor(async () => {
      await act(async () => {});
      expect(container.textContent).toContain("Saved researcher to Ada Lovelace.xlsx.");
    }, { timeout: 5000 });
    expect(fetchMock.mock.calls.map(([url]) => url)).not.toContain("/api/workspace/profile");
    expect(files.has("Researcher.xlsx")).toBe(false);
    expect((await inspectPublicationWorkbook(files.get("Ada Lovelace.xlsx")!)).homepage).toBe("https://ada.example/");
    expect(container.textContent).not.toContain("Download");
    await act(async () => { button("Open workbook in visualization").click(); });
    expect(window.location.pathname).toBe("/visualize");
    expect(container.textContent).toContain("Ada Lovelace.xlsx");
    await vi.waitFor(async () => {
      await act(async () => {});
      expect(container.textContent).toContain("Download workbook");
      const map = container.querySelector(".publication-map")?.shadowRoot;
      expect(map?.querySelector(".researcher-links a")?.getAttribute("href")).toBe("https://ada.example/");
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
    const original = new File(["%PDF-1.7"], "First-paper.pdf", { type: "application/pdf" });
    const unknown = new File(["%PDF-1.7"], "untitled.pdf", { type: "application/pdf" });
    Object.defineProperty(picker, "files", { value: [original, unknown] });
    vi.stubGlobal("fetch", async () => Response.json({ text: "" }));
    await act(async () => { picker.dispatchEvent(new Event("change", { bubbles: true })); });
    const [select, noMatch] = container.querySelectorAll<HTMLSelectElement>(".local-review select");
    expect(select.value).toBe("");
    expect(select.options).toHaveLength(2);
    expect(select.options[1].text).toContain("First paper");
    expect(noMatch.options).toHaveLength(1);
    expect(noMatch.disabled).toBe(true);
    const filter = container.querySelector<HTMLInputElement>(".missing-pdf-filter input")!;
    const attachments = container.querySelector(".pdf-attachments")!;
    const review = container.querySelector(".local-review")!;
    expect(filter.checked).toBe(false);
    await act(async () => { filter.click(); });
    expect(attachments.closest("details")?.open).toBe(true);
    expect(review.querySelectorAll("select")).toHaveLength(2);
    expect(attachments.children).toHaveLength(2);
    await act(async () => {
      select.value = select.options[1].value;
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(review.querySelectorAll("select")).toHaveLength(1);
    expect(review.textContent).toContain("untitled.pdf");
    expect(review.textContent).not.toContain("First-paper.pdf");
    expect(attachments.children).toHaveLength(1);
    expect(attachments.textContent).toContain("Second paper");
    await act(async () => { filter.click(); });
    expect(review.querySelector<HTMLSelectElement>("select")!.selectedIndex).toBe(1);
    await act(async () => { filter.click(); });
    await act(async () => { button("Copy and link (1)").click(); });
    await vi.waitFor(async () => {
      await act(async () => {});
      expect(container.textContent).toContain("Copied and linked 1 PDFs");
      expect(container.textContent).toContain("1 of 2 PDFs linked");
      expect(attachments.children).toHaveLength(1);
      expect(attachments.textContent).toContain("Second paper");
    }, { timeout: 10000 });
    await act(async () => { filter.click(); });
    expect(attachments.children).toHaveLength(2);
    expect(attachments.textContent).toContain("Replace PDF");
    const saved = await inspectPublicationWorkbook(files.get(workbook.name)!);
    expect([...saved.pdfPaths.values()]).toEqual(["pdfs/1950 - First paper.pdf"]);
    expect(files.has("pdfs/1950 - First paper.pdf")).toBe(true);
    expect(original.name).toBe("First-paper.pdf");
    const steps = container.querySelectorAll(".import-step");
    const pdfStep = steps[3];
    const analysisStep = steps[4];
    expect(pdfStep.textContent).toContain("Copied and linked 1 PDFs");
    let finishAnalysis!: (response: Response) => void;
    vi.stubGlobal("fetch", () => new Promise<Response>(resolve => { finishAnalysis = resolve; }));
    await act(async () => { button("Recalculate all citations").click(); });
    expect(analysisStep.querySelector('[role="status"]')?.textContent).toBe("Analyzing PDFs…");
    expect(pdfStep.textContent).not.toContain("Analyzing PDFs");
    await act(async () => { finishAnalysis(Response.json({ error: "Analysis failed" }, { status: 500 })); });
    expect(analysisStep.querySelector('[role="alert"]')?.textContent).toBe("Analysis failed");
    expect(pdfStep.querySelector('[role="alert"]')).toBeNull();
    vi.stubGlobal("fetch", async () => Response.json(dataset));
    await act(async () => { button("Recalculate all citations").click(); });
    await vi.waitFor(async () => {
      await act(async () => {});
      expect(analysisStep.textContent).toContain("Saved citation results in Grace Hopper.xlsx.");
      expect(analysisStep.querySelector('[role="alert"]')).toBeNull();
    }, { timeout: 10000 });
    const visit = async (path: string) => {
      await act(async () => { container.querySelector<HTMLAnchorElement>(`nav a[href="${path}"]`)!.click(); });
    };
    const expectWorkbook = async (filename: string) => {
      await vi.waitFor(async () => {
        await act(async () => {});
        expect(container.querySelector(".source-name strong")?.textContent).toBe(filename);
        expect(button("Download workbook")).toBeDefined();
        expect(button("Open workbook")).toBeDefined();
      }, { timeout: 5000 });
    };
    await visit("/visualize");
    await expectWorkbook("Grace Hopper.xlsx");
    const input = container.querySelector<HTMLInputElement>('input[accept=".xlsx"]')!;
    const pickerClick = vi.spyOn(input, "click");
    await act(async () => { button("Open workbook").click(); });
    expect(pickerClick).toHaveBeenCalledOnce();
    const other = await createPublicationWorkbook(dataset, "Another researcher");
    Object.defineProperty(input, "files", { value: [other] });
    await act(async () => { input.dispatchEvent(new Event("change", { bubbles: true })); });
    await expectWorkbook("Another researcher.xlsx");
    await visit("/import");
    expect(container.textContent).toContain("Grace Hopper.xlsx");
    const clear = [...container.querySelectorAll("button")].find(({ textContent }) => textContent === "Clear citation analysis")!;
    await act(async () => { clear.click(); });
    await vi.waitFor(async () => {
      await act(async () => {});
      expect(container.textContent).toContain("Step cleared in the selected folder.");
      expect(container.textContent).toContain("Not analyzed");
      expect(container.textContent).toContain("2 publications");
    }, { timeout: 15_000 });
    await visit("/visualize");
    await expectWorkbook("Grace Hopper.xlsx");
  } finally {
    await act(async () => { root.unmount(); });
    confirm.mockRestore();
    container.remove();
    vi.unstubAllGlobals();
  }
}, 35_000);

it("asks before opening an existing workbook and leaves missing profile fields blank", async () => {
  window.history.replaceState(null, "", "/import");
  const saved = await updatePublicationWorkbook(undefined, "Ada", {
    action: "researcher", name: "Ada", homepage: "https://ada.example/", orcid: "0000-0002-1825-0097",
    scholarUrl: "https://scholar.google.com/citations?user=abc", websites: "https://example.org/"
  });
  const partial = await updatePublicationWorkbook(undefined, "", {
    action: "researcher", name: "", homepage: "javascript:alert(1)", orcid: "0000-0002-", scholarUrl: "https://scholar.google.com/citations?user=", websites: "https://other.example.org/\nhttps://"
  });
  const read = vi.spyOn(partial, "arrayBuffer");
  const files = new Map([[partial.name, partial], ["publications.bib", new File([
    "@article{extra, title={Unrelated paper}, author={Grace}, year={1950}}"
  ], "publications.bib")]]);
  const pick = vi.fn().mockResolvedValueOnce(writableFolder("first", new Map([[saved.name, saved]])))
    .mockResolvedValue(writableFolder("second", files));
  const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(true).mockReturnValueOnce(false).mockReturnValueOnce(true);
  const fetchMock = vi.fn(async () => Response.json({ importEnabled: true }));
  vi.stubGlobal("showDirectoryPicker", pick);
  vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const choose = async () => {
    await act(async () => { container.querySelector<HTMLButtonElement>(".source-picker button")!.click(); });
    await vi.waitFor(async () => {
      await act(async () => {});
      expect(container.textContent).not.toContain("Checking source");
    }, { timeout: 10000 });
  };
  const fields = () => [...container.querySelectorAll<HTMLInputElement>("form input, form textarea")].map(input => input.value);
  try {
    await act(async () => { root.render(<App />); });
    await choose();
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining(saved.name));
    const expected = ["Ada", "https://ada.example/", "0000-0002-1825-0097", "https://scholar.google.com/citations?user=abc", "https://example.org/"];
    expect(fields()).toEqual(expected);
    await choose();
    expect(read).not.toHaveBeenCalled();
    expect(fields()).toEqual(expected);
    await choose();
    expect(fields()).toEqual(["", "", "", "", "https://other.example.org/"]);
    expect(confirm).toHaveBeenCalledTimes(3);
    expect(files.get(partial.name)).toBe(partial);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(container.textContent).not.toContain("Import researcher from Excel");
  } finally {
    await act(async () => { root.unmount(); });
    confirm.mockRestore();
    container.remove();
    vi.unstubAllGlobals();
  }
}, 35000);
