import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Cell,
} from "recharts";
import { useAppContext, applyFilters } from "../store";
import {
  usePublicationsByYear,
  usePublicationsByType,
  useKeywordFrequency,
  useCoauthorFrequency,
  useIncomingCounts,
} from "../hooks";

const TYPE_COLORS: Record<string, string> = {
  conference: "#166c68",
  journal: "#245672",
  book: "#c5851c",
  "other peer-reviewed": "#8b5cf6",
  "non-peer-reviewed": "#66717e",
  unknown: "#66717e",
};

export function Dashboard() {
  const { data, filters } = useAppContext();
  const pubs = applyFilters(data.dataset.publications, filters);
  const byYear = usePublicationsByYear(pubs);
  const byType = usePublicationsByType(pubs);
  const keywords = useKeywordFrequency(pubs);
  const coauthors = useCoauthorFrequency(pubs, data.dataset.researcher.name);
  const incoming = useIncomingCounts(data.graph.edges);

  const totalKeywords = new Set(pubs.flatMap((p) => p.keywords.map((k) => k.label))).size;
  const pdfsAvailable = pubs.filter((p) => p.statuses?.pdf === "downloaded" || p.statuses?.pdf === "uploaded" || p.statuses?.pdf === "found").length;

  return (
    <div>
      <section className="metric-grid">
        <article><span>Publications</span><strong>{pubs.length}</strong></article>
        <article><span>Citation edges</span><strong>{data.graph.edges.length}</strong></article>
        <article><span>Unique keywords</span><strong>{totalKeywords}</strong></article>
        <article><span>PDFs available</span><strong>{pdfsAvailable}</strong></article>
      </section>

      {!data.validation.ok && (
        <div className="dash-alert">
          {data.validation.errors.length} validation issue{data.validation.errors.length !== 1 ? "s" : ""} detected
        </div>
      )}

      <div className="chart-grid">
        <div className="chart-card">
          <h3>Publications by year</h3>
          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={byYear}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" />
              <XAxis dataKey="year" tick={{ fontSize: 12 }} />
              <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
              <Tooltip />
              <Bar dataKey="count" fill="var(--teal)" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="chart-card">
          <h3>Publications by type</h3>
          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={byType}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" />
              <XAxis dataKey="type" tick={{ fontSize: 11 }} />
              <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
              <Tooltip />
              <Bar dataKey="count" radius={[4, 4, 0, 0]}>
                {byType.map((entry) => (
                  <Cell key={entry.type} fill={TYPE_COLORS[entry.type] ?? "#66717e"} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="chart-card">
          <h3>Top 10 keywords</h3>
          <ResponsiveContainer width="100%" height={280}>
            <BarChart data={keywords.slice(0, 10)} layout="vertical">
              <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" />
              <XAxis type="number" allowDecimals={false} tick={{ fontSize: 12 }} />
              <YAxis dataKey="label" type="category" width={120} tick={{ fontSize: 11 }} />
              <Tooltip />
              <Bar dataKey="count" fill="var(--blue)" radius={[0, 4, 4, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="chart-card">
          <h3>Top 10 coauthors</h3>
          <ResponsiveContainer width="100%" height={280}>
            <BarChart data={coauthors.slice(0, 10)} layout="vertical">
              <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" />
              <XAxis type="number" allowDecimals={false} tick={{ fontSize: 12 }} />
              <YAxis dataKey="name" type="category" width={120} tick={{ fontSize: 11 }} />
              <Tooltip />
              <Bar dataKey="count" fill="var(--amber)" radius={[0, 4, 4, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}
