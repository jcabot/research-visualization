import { useEffect, useRef } from "react";
import type { VisualizationData } from "@research-vis/schema";

import { toMapPapers } from "./mapData";
import { mountPublicationMap } from "./reference/map.js";
import template from "./reference/map.html?raw";
import styles from "./reference/map.css?inline";

export function WorkspaceVisualizer({ researcher, publications, citationEdges, mapSettings }: VisualizationData) {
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
      ...mapSettings
    });
    return () => {
      dispose();
      root.replaceChildren();
    };
  }, [researcher, publications, citationEdges, mapSettings]);

  return <div ref={host} />;
}
