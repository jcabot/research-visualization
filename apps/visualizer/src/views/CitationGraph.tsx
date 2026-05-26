import { useRef, useEffect, useState, useCallback } from "react";
import cytoscape, { type Core } from "cytoscape";
import { useAppContext, applyFilters } from "../store";
import { useIncomingCounts } from "../hooks";

const TYPE_COLORS: Record<string, string> = {
  conference: "#166c68",
  journal: "#245672",
  book: "#c5851c",
  "other peer-reviewed": "#8b5cf6",
  "non-peer-reviewed": "#66717e",
  unknown: "#66717e",
};

const LEGEND = [
  { label: "Conference", color: "#166c68" },
  { label: "Journal", color: "#245672" },
  { label: "Book", color: "#c5851c" },
  { label: "Other", color: "#66717e" },
];

const LAYOUTS: Record<string, cytoscape.LayoutOptions> = {
  cose: { name: "cose", animate: false, nodeRepulsion: () => 8000, idealEdgeLength: () => 100 },
  circle: { name: "circle", animate: false },
  grid: { name: "grid", animate: false },
  breadthfirst: { name: "breadthfirst", animate: false, directed: true },
};

export function CitationGraph() {
  const containerRef = useRef<HTMLDivElement>(null);
  const cyRef = useRef<Core | null>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);
  const { data, filters, selectPublication } = useAppContext();
  const pubs = applyFilters(data.dataset.publications, filters);
  const incoming = useIncomingCounts(data.graph.edges);
  const [layout, setLayout] = useState<string>("cose");

  const pubIdSet = new Set(pubs.map((p) => p.id));
  const filteredEdges = data.graph.edges.filter(
    (e) => pubIdSet.has(e.source_publication_id) && pubIdSet.has(e.target_publication_id),
  );

  const buildElements = useCallback(() => {
    const nodes = pubs.map((pub) => ({
      data: {
        id: pub.id,
        label: `${pub.title.slice(0, 30)}${pub.title.length > 30 ? "…" : ""} (${pub.year})`,
        fullTitle: pub.title,
        size: 30 + (incoming.get(pub.id) ?? 0) * 10,
        color: TYPE_COLORS[pub.type] ?? "#66717e",
      },
    }));
    const edges = filteredEdges.map((e) => ({
      data: {
        id: e.id,
        source: e.source_publication_id,
        target: e.target_publication_id,
      },
    }));
    return [...nodes, ...edges];
  }, [pubs, incoming, filteredEdges]);

  useEffect(() => {
    if (!containerRef.current) return;

    const cy = cytoscape({
      container: containerRef.current,
      elements: buildElements(),
      style: [
        {
          selector: "node",
          style: {
            label: "data(label)",
            width: "data(size)",
            height: "data(size)",
            "background-color": "data(color)",
            "font-size": 9,
            color: "#111a24",
            "text-valign": "bottom",
            "text-margin-y": 6,
            "text-max-width": "100px",
            "text-wrap": "ellipsis",
          },
        },
        {
          selector: "edge",
          style: {
            width: 1.5,
            "line-color": "#cfd7d0",
            "target-arrow-color": "#cfd7d0",
            "target-arrow-shape": "triangle",
            "curve-style": "bezier",
          },
        },
      ],
      layout: LAYOUTS[layout] ?? LAYOUTS.cose,
      userZoomingEnabled: true,
      userPanningEnabled: true,
    });

    cy.on("tap", "node", (evt) => {
      const nodeId = evt.target.id();
      selectPublication(nodeId);
    });

    cy.on("mouseover", "node", (evt) => {
      const node = evt.target;
      if (tooltipRef.current) {
        tooltipRef.current.textContent = node.data("fullTitle");
        tooltipRef.current.style.display = "block";
        const pos = node.renderedPosition();
        tooltipRef.current.style.left = `${pos.x}px`;
        tooltipRef.current.style.top = `${pos.y - 20}px`;
      }
    });

    cy.on("mouseout", "node", () => {
      if (tooltipRef.current) {
        tooltipRef.current.style.display = "none";
      }
    });

    cyRef.current = cy;
    return () => { cy.destroy(); };
  }, [buildElements, layout, selectPublication]);

  function handleFit() {
    cyRef.current?.fit(undefined, 30);
  }

  function rerunLayout() {
    cyRef.current?.layout(LAYOUTS[layout] ?? LAYOUTS.cose).run();
  }

  return (
    <div className="graph-view">
      <div className="panel-heading">
        <div>
          <h2>Citation Graph</h2>
          <p>{pubs.length} nodes · {filteredEdges.length} edges</p>
        </div>
        <div className="graph-controls">
          <select value={layout} onChange={(e) => setLayout(e.target.value)}>
            {Object.keys(LAYOUTS).map((l) => (
              <option key={l} value={l}>{l}</option>
            ))}
          </select>
          <button className="small-btn" onClick={rerunLayout}>Re-layout</button>
          <button className="small-btn" onClick={handleFit}>Fit</button>
        </div>
      </div>

      <div className="graph-legend">
        {LEGEND.map((item) => (
          <span key={item.label} className="legend-item">
            <span className="legend-dot" style={{ background: item.color }} />
            {item.label}
          </span>
        ))}
      </div>

      <div style={{ position: "relative" }}>
        <div ref={containerRef} className="cytoscape-container" />
        <div
          ref={tooltipRef}
          style={{
            display: "none",
            position: "absolute",
            padding: "4px 8px",
            background: "rgba(17, 26, 36, 0.9)",
            color: "white",
            fontSize: "0.76rem",
            borderRadius: 4,
            pointerEvents: "none",
            transform: "translate(-50%, -100%)",
            maxWidth: 260,
            zIndex: 10,
          }}
        />
      </div>
    </div>
  );
}
