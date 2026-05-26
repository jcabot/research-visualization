import { useMemo } from "react";
import { Filter, X } from "lucide-react";
import { useAppContext, emptyFilters, type Filters } from "../store";

type FacetConfig = {
  key: keyof Filters;
  label: string;
  items: { value: string | number; label: string; count: number }[];
};

export function FilterSidebar() {
  const { data, filters, setFilters, toggleFilterValue } = useAppContext();
  const pubs = data.dataset.publications;

  const facets = useMemo((): FacetConfig[] => {
    const years = new Map<number, number>();
    const types = new Map<string, number>();
    const venues = new Map<string, number>();
    const keywords = new Map<string, number>();
    const funders = new Map<string, number>();
    const pdfStatuses = new Map<string, number>();

    for (const pub of pubs) {
      years.set(pub.year, (years.get(pub.year) ?? 0) + 1);
      types.set(pub.type, (types.get(pub.type) ?? 0) + 1);
      if (pub.venue) venues.set(pub.venue, (venues.get(pub.venue) ?? 0) + 1);
      for (const kw of pub.keywords) keywords.set(kw.label, (keywords.get(kw.label) ?? 0) + 1);
      for (const f of pub.funding) funders.set(f.project_name, (funders.get(f.project_name) ?? 0) + 1);
      const pdf = pub.statuses?.pdf ?? "missing";
      pdfStatuses.set(pdf, (pdfStatuses.get(pdf) ?? 0) + 1);
    }

    const sortedYears = [...years.entries()].sort(([a], [b]) => b - a);
    const sortedTypes = [...types.entries()].sort(([, a], [, b]) => b - a);
    const sortedVenues = [...venues.entries()].sort(([, a], [, b]) => b - a).slice(0, 15);
    const sortedKeywords = [...keywords.entries()].sort(([, a], [, b]) => b - a).slice(0, 15);
    const sortedFunders = [...funders.entries()].sort(([, a], [, b]) => b - a);
    const sortedPdf = [...pdfStatuses.entries()].sort(([, a], [, b]) => b - a);

    return [
      { key: "years", label: "Year", items: sortedYears.map(([y, c]) => ({ value: y, label: String(y), count: c })) },
      { key: "types", label: "Type", items: sortedTypes.map(([t, c]) => ({ value: t, label: t, count: c })) },
      { key: "venues", label: "Venue", items: sortedVenues.map(([v, c]) => ({ value: v, label: v, count: c })) },
      { key: "keywords", label: "Keywords", items: sortedKeywords.map(([k, c]) => ({ value: k, label: k, count: c })) },
      { key: "funders", label: "Funders", items: sortedFunders.map(([f, c]) => ({ value: f, label: f, count: c })) },
      { key: "pdfStatuses", label: "PDF Status", items: sortedPdf.map(([s, c]) => ({ value: s, label: s, count: c })) },
    ];
  }, [pubs]);

  const activeCount = Object.values(filters).reduce((sum, arr) => sum + arr.length, 0);

  function isChecked(facet: keyof Filters, value: string | number) {
    return (filters[facet] as (string | number)[]).includes(value);
  }

  return (
    <aside className="filter-sidebar">
      <div className="filter-header">
        <Filter size={14} />
        Filters
        {activeCount > 0 && <span className="facet-count">{activeCount}</span>}
        {activeCount > 0 && (
          <button className="filter-clear" onClick={() => setFilters(emptyFilters)}>
            <X size={12} /> Clear
          </button>
        )}
      </div>

      {facets.map((facet) => {
        const activeInFacet = (filters[facet.key] as (string | number)[]).length;
        return (
          <details key={facet.key} className="filter-facet" open={activeInFacet > 0}>
            <summary>
              {facet.label}
              {activeInFacet > 0 && <span className="facet-count">{activeInFacet}</span>}
            </summary>
            <div className="facet-options">
              {facet.items.map((item) => {
                const checked = isChecked(facet.key, item.value);
                return (
                  <label
                    key={String(item.value)}
                    className={`facet-option ${checked ? "active" : ""}`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleFilterValue(facet.key, item.value)}
                    />
                    <span style={{ flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {item.label}
                    </span>
                    <span style={{ fontSize: "0.72rem", color: "var(--muted)" }}>{item.count}</span>
                  </label>
                );
              })}
              {facet.items.length === 0 && (
                <span style={{ fontSize: "0.78rem", color: "var(--muted)", padding: "4px 6px" }}>None</span>
              )}
            </div>
          </details>
        );
      })}
    </aside>
  );
}
