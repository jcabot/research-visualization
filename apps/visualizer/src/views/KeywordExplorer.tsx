import { useMemo, useState } from "react";
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid,
} from "recharts";
import { useAppContext, applyFilters } from "../store";
import { useKeywordFrequency } from "../hooks";

export function KeywordExplorer() {
  const { data, filters, toggleFilterValue, selectPublication } = useAppContext();
  const allPubs = data.dataset.publications;
  const filtered = applyFilters(allPubs, filters);
  const keywords = useKeywordFrequency(allPubs);
  const [selectedKw, setSelectedKw] = useState<string | null>(null);

  const allKeywordLabels = useMemo(
    () => [...new Set(allPubs.flatMap((p) => p.keywords.map((k) => k.label)))].sort(),
    [allPubs],
  );

  const matchingPubs = useMemo(() => {
    if (!selectedKw) return filtered;
    return filtered.filter((p) => p.keywords.some((k) => k.label === selectedKw));
  }, [filtered, selectedKw]);

  function handleChipClick(label: string) {
    setSelectedKw((prev) => (prev === label ? null : label));
  }

  function handleFilterToggle(label: string) {
    toggleFilterValue("keywords", label);
  }

  const isActive = (label: string) => filters.keywords.includes(label);

  return (
    <div>
      <div className="panel-heading stacked">
        <h2>Keyword Explorer</h2>
        <p>{filtered.length} publications match current filters</p>
      </div>

      <div className="keywords-grid">
        <div>
          <div className="chart-card kw-chart">
            <h3>Top 20 keywords</h3>
            <ResponsiveContainer width="100%" height={400}>
              <BarChart data={keywords.slice(0, 20)} layout="vertical">
                <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" />
                <XAxis type="number" allowDecimals={false} tick={{ fontSize: 12 }} />
                <YAxis dataKey="label" type="category" width={140} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="count" fill="var(--teal)" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="chart-card" style={{ marginTop: 14 }}>
            <h3>All keywords</h3>
            <div className="keyword-row" style={{ flexWrap: "wrap", gap: 6, maxHeight: 260, overflowY: "auto" }}>
              {allKeywordLabels.map((label) => (
                <button
                  key={label}
                  className={`keyword-chip ${isActive(label) ? "active" : ""} ${selectedKw === label ? "selected" : ""}`}
                  style={{
                    cursor: "pointer",
                    border: "1px solid",
                    borderColor: selectedKw === label ? "var(--teal)" : isActive(label) ? "var(--teal)" : "rgba(22, 108, 104, 0.28)",
                    background: selectedKw === label ? "var(--teal)" : isActive(label) ? "rgba(22, 108, 104, 0.2)" : "rgba(22, 108, 104, 0.08)",
                    color: selectedKw === label ? "white" : "var(--teal)",
                    font: "inherit",
                  }}
                  onClick={() => handleChipClick(label)}
                  onDoubleClick={() => handleFilterToggle(label)}
                  title="Click to preview, double-click to toggle filter"
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="kw-side">
          <div className="chart-card">
            <h3>{selectedKw ? `"${selectedKw}" publications` : "Filtered publications"}</h3>
            <p style={{ fontSize: "0.82rem", color: "var(--muted)", margin: "0 0 8px" }}>
              {matchingPubs.length} publication{matchingPubs.length !== 1 ? "s" : ""}
            </p>
            <div className="kw-pub-list">
              {matchingPubs.slice(0, 30).map((pub) => (
                <button key={pub.id} className="kw-pub-item" onClick={() => selectPublication(pub.id)}>
                  <strong>{pub.title}</strong>
                  <span>{pub.year} · {pub.type}</span>
                </button>
              ))}
              {matchingPubs.length === 0 && (
                <p style={{ fontSize: "0.84rem", color: "var(--muted)" }}>No publications match.</p>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
