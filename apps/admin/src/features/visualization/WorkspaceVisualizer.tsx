import { useEffect, useRef } from "react";
import type { VisualizationData } from "@research-vis/schema";

import { researcherLinks, toMapPapers } from "./mapData";
import { mountPublicationMap, type MapAppearance } from "./reference/map.js";
import template from "./reference/map.html?raw";
import styles from "./reference/map.css?inline";

export function WorkspaceVisualizer({ researcher, publications, citationEdges, mapSettings, onAppearanceChange, missingPdfIds, requestPdfs }: VisualizationData & {
  onAppearanceChange?: (appearance: MapAppearance) => void;
  missingPdfIds?: ReadonlySet<number>;
  requestPdfs?: (index: number) => Promise<(string | undefined)[]>;
}) {
  const host = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const element = host.current;
    if (!element) return;
    const root = element.shadowRoot ?? element.attachShadow({ mode: "open" });
    const style = document.createElement("style");
    style.textContent = styles;
    const markup = document.createElement("template");
    markup.innerHTML = template;
    root.replaceChildren(style, markup.content.cloneNode(true));

    const papers = toMapPapers({ researcher, publications, citationEdges });
    const dispose = mountPublicationMap(root, papers, {
      title: researcher.name || undefined,
      ...mapSettings,
      researcherLinks: researcherLinks(researcher),
      missingPdfIds,
      requestPdfs
    }, onAppearanceChange);
    return () => {
      dispose();
      root.replaceChildren();
    };
  }, [researcher, publications, citationEdges, mapSettings, onAppearanceChange, missingPdfIds, requestPdfs]);

  return <div ref={host} className="publication-map" />;
}
