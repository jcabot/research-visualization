import { expect, it, vi } from "vitest";
import { createEmptyWorkspace } from "@research-vis/schema";

import { loadVisualizationData } from "./dataSource";

const workspace = {
  ...createEmptyWorkspace(),
  profile: { name: "Ada", scholarUrl: "", orcid: "", homepage: "" },
  publications: [{
    id: "notes",
    title: "Notes",
    authors: ["Ada Lovelace"],
    year: 1843,
    type: "journal",
    files: { pdf: "pdfs/notes.pdf" }
  }]
};

it("loads a local workspace file without a request to the API", async () => {
  const fetchSpy = vi.spyOn(globalThis, "fetch");
  try {
    const file = new File([JSON.stringify(workspace)], "workspace.json");
    const data = await loadVisualizationData(file, new AbortController().signal);
    expect(data.researcher.name).toBe("Ada");
    expect(data.publications[0].title).toBe("Notes");
    expect(data.publications[0].files.pdf).toBeUndefined();
    expect(fetchSpy).not.toHaveBeenCalled();
  } finally {
    fetchSpy.mockRestore();
  }
});

it("loads a hosted dataset and resolves its relative PDF links", async () => {
  const url = "https://example.org/research/publications.json";
  const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({
    researcher: { name: "Ada" },
    publications: workspace.publications,
    citationEdges: []
  }));
  try {
    const data = await loadVisualizationData(url, new AbortController().signal);
    expect(fetchSpy).toHaveBeenCalledWith(new URL(url), expect.objectContaining({ credentials: "omit" }));
    expect(data.publications[0].files.pdf).toBe("https://example.org/research/pdfs/notes.pdf");
  } finally {
    fetchSpy.mockRestore();
  }
});

it.each(["researcher.json.pdfs/notes.pdf", "/api/workspace/publications/notes/pdf"])(
  "opens the actual PDF bytes from a selected folder for %s",
  async (reference) => {
    const dataset = folderFile("researcher.json", "my research/researcher.json", JSON.stringify({
      ...workspace,
      publications: [{ ...workspace.publications[0], files: { pdf: reference } }]
    }));
    const contents = "%PDF-1.7\nexample";
    const pdf = folderFile("notes.pdf", "my research/researcher.json.pdfs/notes.pdf", contents);
    const createUrl = vi.fn((_blob: Blob) => "blob:notes");
    const revokeUrl = vi.fn();
    vi.stubGlobal("URL", class extends URL {
      static createObjectURL = createUrl;
      static revokeObjectURL = revokeUrl;
    });
    const controller = new AbortController();
    try {
      const data = await loadVisualizationData([dataset, pdf], controller.signal);
      expect(data.publications[0].files.pdf).toBe("blob:notes");
      const [blob] = createUrl.mock.calls[0];
      expect(blob.type).toBe("application/pdf");
      expect(await blob.text()).toBe(contents);
      controller.abort();
      expect(revokeUrl).toHaveBeenCalledWith("blob:notes");
    } finally {
      controller.abort();
      vi.unstubAllGlobals();
    }
  }
);

function folderFile(name: string, relativePath: string, contents: string): File {
  const file = new File([contents], name);
  Object.defineProperty(file, "webkitRelativePath", { value: relativePath });
  return file;
}
