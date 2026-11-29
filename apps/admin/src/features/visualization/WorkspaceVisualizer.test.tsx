import { act } from "react";
import { createRoot } from "react-dom/client";
import { visualizationDataSchema } from "@research-vis/schema";
import { expect, it, vi } from "vitest";

import { WorkspaceVisualizer } from "./WorkspaceVisualizer";

it("renders the reference map with directed links, filters, and both cluster layouts", async () => {
  const edge = {
    id: "citation",
    source_publication_id: "newer",
    target_publication_id: "older",
    match_confidence: "manual",
    match_method: "manual"
  };
  const data = visualizationDataSchema.parse({
    researcher: { name: "Ada" },
    mapSettings: { title: "Research portfolio", kmeans_labels: { "2": ["Earlier work", "Recent work"] } },
    publications: [
      { id: "older", title: "Earlier paper", authors: ["Ada"], type: "journal", year: 2007, total_citations: 12 },
      { id: "newer", title: "Recent demo", authors: ["Ada"], type: "conference", year: 2024, page_count: 4, total_citations: 0 },
      { id: "book", title: "Book without a count", authors: ["Ada"], type: "book", year: 2010, total_citations: null }
    ],
    citationEdges: [edge, { ...edge, id: "duplicate" }]
  });
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);

  try {
    await act(async () => { root.render(<WorkspaceVisualizer {...data} />); });
    const map = container.firstElementChild!.shadowRoot!;
    expect(map.querySelector("#map-title")?.textContent).toBe("Research portfolio");
    expect(map.querySelectorAll(".edge")).toHaveLength(1);
    expect(map.querySelector(".edge")?.getAttribute("data-cited")).toBe("0");
    expect(map.querySelector(".edge")?.getAttribute("data-citing")).toBe("1");
    expect(map.querySelector('.node[data-id="1"]')?.getAttribute("aria-label")).toContain("Short conference paper, 2024, 0 citations");
    expect(map.querySelector('.node[data-id="2"]')?.getAttribute("aria-label")).toContain("Citations unavailable");

    const typeFilter = [...map.querySelectorAll<HTMLButtonElement>("#filters button")];
    typeFilter.find((button) => button.textContent === "Minor")!.click();
    expect(map.querySelector("#visible-count")?.textContent).toBe("2 of 3 publications · 0 links");
    typeFilter.find((button) => button.textContent === "Minor")!.click();

    const totalMinimum = map.querySelector<HTMLInputElement>("#total-min")!;
    totalMinimum.value = "1";
    totalMinimum.dispatchEvent(new Event("input", { bubbles: true }));
    expect(map.querySelector("#visible-count")?.textContent).toBe("1 of 3 publications · 0 links");
    map.querySelector<HTMLButtonElement>("#clear-citation-filters")!.click();
    expect(map.querySelector("#visible-count")?.textContent).toBe("3 of 3 publications · 1 links");

    map.querySelector<HTMLInputElement>("#timeline-layout")!.click();
    const graph = map.querySelector("#graph")!;
    expect(graph.getAttribute("data-layout")).toBe("timeline");
    map.querySelector<HTMLInputElement>("#cluster-layout")!.click();
    expect(graph.getAttribute("data-layout")).toBe("timeline-clusters");
    const algorithm = map.querySelector<HTMLSelectElement>("#cluster-algorithm")!;
    algorithm.value = "kmeans";
    algorithm.dispatchEvent(new Event("change", { bubbles: true }));
    expect(map.querySelector("#cluster-count-control")?.hasAttribute("hidden")).toBe(false);
    expect(map.querySelector("#clusters")?.textContent).toContain("Earlier work");
  } finally {
    await act(async () => { root.unmount(); });
    container.remove();
    vi.unstubAllGlobals();
  }
});
