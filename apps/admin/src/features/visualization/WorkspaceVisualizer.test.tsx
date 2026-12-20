import { act } from "react";
import { createRoot } from "react-dom/client";
import { visualizationDataSchema } from "@research-vis/schema";
import { expect, it, vi } from "vitest";

import { WorkspaceVisualizer } from "./WorkspaceVisualizer";

it("follows all outgoing links on the second selection, including branches, merges and cycles", async () => {
  // 0 → 1 → {2,3} → 4 → 5 → 2. Paper 6 also points into the network.
  const links = [[0, 1], [1, 2], [1, 3], [2, 4], [3, 4], [4, 5], [5, 2], [6, 4]];
  const data = visualizationDataSchema.parse({
    researcher: { name: "Ada" },
    publications: Array.from({ length: 7 }, (_, id) => ({
      id: String(id), title: "Paper " + id, authors: ["Ada"], type: "journal", year: 2000 + id
    })),
    citationEdges: links.map(([cited, citing], index) => ({
      id: "edge" + index, source_publication_id: String(citing), target_publication_id: String(cited),
      match_confidence: "manual", match_method: "manual"
    }))
  });
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  try {
    await act(async () => { root.render(<WorkspaceVisualizer {...data} />); });
    const map = container.firstElementChild!.shadowRoot!;
    const node = (id: number) => map.querySelector<SVGGElement>(`.node[data-id="${id}"]`)!;
    const click = (id: number) => node(id).dispatchEvent(new MouseEvent("click"));
    const active = () => [...map.querySelectorAll<SVGPathElement>(".edge.active")]
      .map(path => path.dataset.cited + ">" + path.dataset.citing).sort();
    expect(map.querySelector("#edge-total + span")?.textContent).toBe("Internal links");
    click(1);
    expect(active()).toEqual(["0>1", "1>2", "1>3"]);
    click(1);
    expect(active()).toEqual(["1>2", "1>3", "2>4", "3>4", "4>5", "5>2"]);
    expect(map.querySelectorAll("#paper-forward li")).toHaveLength(4);
    expect(map.querySelectorAll(".node.muted")).toHaveLength(2);
    expect(node(0).classList.contains("muted")).toBe(true);
    expect(node(6).classList.contains("muted")).toBe(true);
    click(1);
    expect(active()).toEqual(["0>1", "1>2", "1>3"]);
    node(1).dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
    expect(active()).toHaveLength(6);
    click(4);
    expect(active()).toEqual(["2>4", "3>4", "4>5", "6>4"]);
    expect(map.querySelector("#paper-forward")).toBeNull();
    node(4).dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(active()).toHaveLength(0);
  } finally {
    await act(async () => { root.unmount(); });
    container.remove();
    vi.unstubAllGlobals();
  }
});

it("names Louvain groups from their papers and only shows groups with visible members", async () => {
  const data = visualizationDataSchema.parse({
    researcher: { name: "Ada" },
    publications: ["Graph Rewriting for Beginners", "Fast Graph Rewriting", "Designing Chat Bots", "Chat Bots in Education", "Isolated"]
      .map((title, index) => ({ id: String(index), title, authors: ["Ada"], type: "journal", year: 2011 + index })),
    citationEdges: [0, 2].map(id => ({
      id: "edge" + id, source_publication_id: String(id + 1), target_publication_id: String(id),
      match_confidence: "manual", match_method: "manual"
    }))
  });
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  try {
    await act(async () => { root.render(<WorkspaceVisualizer {...data} />); });
    const map = container.firstElementChild!.shadowRoot!;
    const search = map.querySelector<HTMLInputElement>("#search")!;
    const filter = (value: string) => {
      search.value = value;
      search.dispatchEvent(new Event("input"));
    };
    const labels = () => [...map.querySelectorAll(".cluster-label:not([hidden])")].map(label => label.textContent);
    const all = ["Graph Rewriting · 2", "Chat Bots · 2", "Unlinked papers · 1"];
    map.querySelector<HTMLInputElement>("#cluster-layout")!.click();
    expect(labels()).toEqual(all);
    filter("beginners");
    expect(labels()).toEqual(["Graph Rewriting · 1"]);
    expect(map.querySelectorAll(".cluster-region:not([hidden])")).toHaveLength(1);
    map.querySelector<HTMLInputElement>("#timeline-layout")!.click();
    expect(labels()).toEqual(["Graph Rewriting · 1"]);
    filter("absent");
    expect(labels()).toEqual([]);
    filter("");
    expect(labels()).toEqual(all);
  } finally {
    await act(async () => { root.unmount(); });
    container.remove();
    vi.unstubAllGlobals();
  }
});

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
      { id: "newer", title: "Recent demo", authors: ["Ada"], type: "conference", year: 2024, page_count: 4, total_citations: 900, files: { pdf: "blob:demo" } },
      { id: "book", title: "Book without a count", authors: ["Ada"], type: "book", year: 2010, total_citations: null }
    ],
    citationEdges: [edge, { ...edge, id: "duplicate" }]
  });
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);

  try {
    const appearance = vi.fn();
    await act(async () => { root.render(<WorkspaceVisualizer {...data} onAppearanceChange={appearance} />); });
    const map = container.firstElementChild!.shadowRoot!;
    expect(map.querySelector("#map-title")?.textContent).toBe("Research portfolio");
    expect(map.querySelectorAll(".edge")).toHaveLength(1);
    expect(map.querySelector(".edge")?.getAttribute("data-cited")).toBe("0");
    expect(map.querySelector(".edge")?.getAttribute("data-citing")).toBe("1");
    expect(map.querySelector('.node[data-id="1"]')?.getAttribute("aria-label")).toContain("Short conference paper, 2024, Cited by 0 papers here");
    expect(map.querySelector('.node[data-id="2"]')?.getAttribute("aria-label")).toContain("Cited by 0 papers here");

    expect(map.querySelector("#total-min, #total-max")).toBeNull();
    expect(map.querySelector("#sidebar li")?.textContent).toContain("Earlier paper");
    expect(map.querySelector(".edge")?.getAttribute("marker-end")).toBe("url(#arrow)");
    expect(map.querySelector("#arrow")?.getAttribute("markerWidth")).toBe("10");
    const paper = map.querySelector<SVGGElement>('.node[data-id="1"]')!;
    paper.dispatchEvent(new MouseEvent("click"));
    expect(map.querySelector(".edge")?.getAttribute("marker-end")).toBe("url(#arrow-active)");
    expect(map.querySelector("#focus-links")).toBeNull();
    expect(map.querySelectorAll(".counts dd")).toHaveLength(2);
    const actions = [...map.querySelectorAll<HTMLAnchorElement>(".actions a")];
    expect(actions.map(action => action.textContent)).toEqual(["Download BibTeX", "Open PDF", "Download PDF"]);
    expect(actions[1].target).toBe("_blank");
    expect(actions[1].getAttribute("href")).toBe("blob:demo");
    expect(actions[1].hasAttribute("download")).toBe(false);
    expect(actions[2].download).toBe("newer.pdf");
    const palette = map.querySelector<HTMLSelectElement>("#palette")!;
    palette.value = "coast";
    palette.dispatchEvent(new Event("change"));
    map.querySelector<HTMLButtonElement>('[data-mode="light"]')!.click();
    expect(appearance).toHaveBeenLastCalledWith({ theme: "light", palette: "coast" });
    expect(map.host.getAttribute("data-theme")).toBe("light");
    expect(map.host.getAttribute("data-palette")).toBe("coast");
    expect(paper.getAttribute("aria-pressed")).toBe("true");
    map.querySelector<HTMLButtonElement>(".detail-top button")!.click();
    expect(map.querySelector(".edge")?.getAttribute("marker-end")).toBe("url(#arrow)");

    const typeFilter = [...map.querySelectorAll<HTMLButtonElement>("#filters button")];
    typeFilter.find((button) => button.textContent === "Minor")!.click();
    expect(map.querySelector("#visible-count")?.textContent).toBe("2 of 3 publications · 0 links");
    typeFilter.find((button) => button.textContent === "Minor")!.click();

    const portfolioMinimum = map.querySelector<HTMLInputElement>("#portfolio-min")!;
    portfolioMinimum.value = "1";
    portfolioMinimum.dispatchEvent(new Event("input", { bubbles: true }));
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
