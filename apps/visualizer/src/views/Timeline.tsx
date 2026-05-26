import { useMemo } from "react";
import type { Publication } from "@research-vis/schema";
import { useAppContext, applyFilters } from "../store";
import { useIncomingCounts } from "../hooks";

const DOT_COLORS: Record<string, string> = {
  conference: "var(--teal)",
  journal: "var(--blue)",
  book: "var(--amber)",
};

function dotColor(type: string) {
  return DOT_COLORS[type] ?? "var(--muted)";
}

export function Timeline() {
  const { data, filters, selectPublication } = useAppContext();
  const pubs = applyFilters(data.dataset.publications, filters);
  const incoming = useIncomingCounts(data.graph.edges);

  const grouped = useMemo(() => {
    const map = new Map<number, Publication[]>();
    for (const pub of pubs) {
      const arr = map.get(pub.year) ?? [];
      arr.push(pub);
      map.set(pub.year, arr);
    }
    return [...map.entries()].sort(([a], [b]) => b - a);
  }, [pubs]);

  return (
    <div>
      <div className="panel-heading stacked">
        <h2>Timeline</h2>
        <p>{pubs.length} publications across {grouped.length} years</p>
      </div>
      <div className="timeline-track">
        {grouped.map(([year, items]) => (
          <div key={year} className="timeline-year">
            <div className="timeline-year-label">{year}</div>
            <div className="timeline-year-items">
              {items.map((pub) => {
                const cites = incoming.get(pub.id) ?? 0;
                return (
                  <button
                    key={pub.id}
                    className="timeline-card"
                    style={{ borderLeftColor: dotColor(pub.type) }}
                    onClick={() => selectPublication(pub.id)}
                  >
                    <div className="timeline-card-head">
                      <span className="timeline-type-dot" style={{ background: dotColor(pub.type) }} />
                      <span className="timeline-type-label">{pub.type}</span>
                      {cites > 0 && <span className="timeline-cites">{cites} cited</span>}
                    </div>
                    <strong>{pub.title}</strong>
                    <span className="timeline-authors">{pub.authors.join(", ")}</span>
                    {pub.venue && <span className="timeline-venue">{pub.venue}</span>}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
