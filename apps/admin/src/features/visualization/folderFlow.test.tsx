import { act } from "react";
import { createRoot } from "react-dom/client";
import { createEmptyWorkspace, visualizationDataSchema } from "@research-vis/schema";
import { expect, it, vi } from "vitest";
import { App } from "../../App";
import { createPublicationWorkbook } from "./workbook";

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
      : url === "/api/imports/publication-map" ? data : workspace
  )));
  vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () => { root.render(<App />); });
    expect(container.textContent).toContain("Open a publication workbook");
    expect(container.querySelector('input[accept=".xlsx"]')).not.toBeNull();
    expect(fetchMock.mock.calls.map(([url]) => url).sort()).toEqual(["/api/health", "/api/workspace"]);
    await act(async () => {
      [...container.querySelectorAll<HTMLAnchorElement>('a[href="/import"]')].at(-1)!.click();
    });
    const file = new File(["@article{notes, title={Notes}, author={Ada}, year={1843}}"], "publications.bib");
    Object.defineProperty(file, "webkitRelativePath", { value: "portfolio/publications.bib" });
    const input = container.querySelector<HTMLInputElement>("input[webkitdirectory]")!;
    Object.defineProperty(input, "files", { value: [file] });
    await act(async () => { input.dispatchEvent(new Event("change", { bubbles: true })); });
    const button = (label: string) => [...container.querySelectorAll("button")].find((item) => item.textContent === label)!;
    await act(async () => { button("Prepare workbook").click(); });
    await vi.waitFor(async () => {
      await act(async () => {});
      expect(container.querySelector('[role="alert"]')?.textContent).toBeUndefined();
      expect(button("Open workbook in visualization")).toBeDefined();
    }, { timeout: 20_000 });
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

it("asks which workbook to use and resumes its identified researcher and existing citation links", async () => {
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
  const other = new File(["Not the selected workbook"], "Other.xlsx");
  for (const file of [workbook, other]) {
    Object.defineProperty(file, "webkitRelativePath", { value: `portfolio/${file.name}` });
  }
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
    const input = container.querySelector<HTMLInputElement>("input[webkitdirectory]")!;
    Object.defineProperty(input, "files", { value: [workbook, other] });
    await act(async () => { input.dispatchEvent(new Event("change", { bubbles: true })); });
    expect(container.querySelectorAll(".import-step")).toHaveLength(5);
    const choose = container.querySelector<HTMLSelectElement>("select")!;
    expect(choose.value).toBe("");
    expect([...choose.options].map(({ value }) => value)).toEqual(["", "Grace Hopper.xlsx", "Other.xlsx"]);
    await act(async () => {
      choose.value = workbook.name;
      choose.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await vi.waitFor(async () => {
      await act(async () => {});
      expect(container.textContent).toContain("Read from the selected workbook");
      expect(container.textContent).toContain("Existing citation links");
    }, { timeout: 15_000 });
    const clear = [...container.querySelectorAll("button")].find(({ textContent }) => textContent === "Clear citation analysis")!;
    await act(async () => { clear.click(); });
    await vi.waitFor(async () => {
      await act(async () => {});
      expect(container.textContent).toContain("Download Grace Hopper.xlsx");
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
