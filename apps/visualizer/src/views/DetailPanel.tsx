import { useMemo } from "react";
import { X, FileText, ExternalLink } from "lucide-react";
import { decodeBibtexText } from "@research-vis/schema";
import { useAppContext } from "../store";

export function DetailPanel() {
  const { data, selectedPublicationId, selectPublication } = useAppContext();
  const pub = data.dataset.publications.find((p) => p.id === selectedPublicationId);

  const incomingEdges = useMemo(
    () => data.graph.edges.filter((e) => e.target_publication_id === selectedPublicationId),
    [data.graph.edges, selectedPublicationId],
  );
  const outgoingEdges = useMemo(
    () => data.graph.edges.filter((e) => e.source_publication_id === selectedPublicationId),
    [data.graph.edges, selectedPublicationId],
  );

  const pubMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of data.dataset.publications) map.set(p.id, p.title);
    return map;
  }, [data.dataset.publications]);

  if (!pub) return null;

  return (
    <div className="detail-overlay" onClick={() => selectPublication(null)}>
      <div className="detail-panel" onClick={(e) => e.stopPropagation()}>
        <div className="detail-header">
          <h2>{pub.title}</h2>
          <button className="detail-close" onClick={() => selectPublication(null)} aria-label="Close">
            <X size={20} />
          </button>
        </div>

        <div className="detail-meta">
          <span className="detail-year">{pub.year}</span>
          <span className="detail-type-badge">{pub.type}{pub.subtype ? ` · ${pub.subtype}` : ""}</span>
        </div>

        <div className="detail-section">
          <label>Authors</label>
          <p>{pub.authors.map((author) => decodeBibtexText(author)).join(", ")}</p>
        </div>

        {pub.venue && (
          <div className="detail-section">
            <label>Venue</label>
            <p>{pub.venue}</p>
          </div>
        )}

        {pub.abstract && (
          <div className="detail-section">
            <label>Abstract</label>
            <p className="detail-abstract">{pub.abstract}</p>
          </div>
        )}

        {pub.keywords.length > 0 && (
          <div className="detail-section">
            <label>Keywords</label>
            <div className="keyword-row">
              {pub.keywords.map((kw) => (
                <span key={kw.label} className="keyword-chip">{kw.label}</span>
              ))}
            </div>
          </div>
        )}

        {pub.funding.length > 0 && (
          <div className="detail-section">
            <label>Funding</label>
            {pub.funding.map((f, i) => (
              <div key={i} className="detail-funding">
                <strong>{f.project_name}</strong>
                {f.funder && <span>{f.funder}</span>}
                {f.grant_number && <span>Grant: {f.grant_number}</span>}
              </div>
            ))}
          </div>
        )}

        <div className="detail-section">
          <label>Links</label>
          <div className="detail-links">
            {pub.files?.bibtex && (
              <a href={`/sample-package/${pub.files.bibtex}`} target="_blank" rel="noopener noreferrer">
                <FileText size={14} /> BibTeX
              </a>
            )}
            {pub.files?.pdf && (
              <a href={`/sample-package/${pub.files.pdf}`} target="_blank" rel="noopener noreferrer">
                <FileText size={14} /> PDF
              </a>
            )}
            {pub.doi && (
              <a href={`https://doi.org/${pub.doi}`} target="_blank" rel="noopener noreferrer">
                <ExternalLink size={14} /> DOI
              </a>
            )}
            {pub.sources?.dblp && (
              <a href={pub.sources.dblp} target="_blank" rel="noopener noreferrer">
                <ExternalLink size={14} /> DBLP
              </a>
            )}
            {pub.sources?.google_scholar && (
              <a href={pub.sources.google_scholar} target="_blank" rel="noopener noreferrer">
                <ExternalLink size={14} /> Scholar
              </a>
            )}
          </div>
        </div>

        {pub.statuses && (
          <div className="detail-section">
            <label>Statuses</label>
            <div className="detail-statuses">
              {pub.statuses.pdf && <span>PDF: <strong>{pub.statuses.pdf}</strong></span>}
              {pub.statuses.bibtex && <span>BibTeX: <strong>{pub.statuses.bibtex}</strong></span>}
              {pub.statuses.abstract && <span>Abstract: <strong>{pub.statuses.abstract}</strong></span>}
              <span>Metadata: <strong>{pub.statuses.metadata}</strong></span>
            </div>
          </div>
        )}

        {incomingEdges.length > 0 && (
          <div className="detail-section">
            <label>Cited by ({incomingEdges.length})</label>
            <div className="detail-citations">
              {incomingEdges.map((e) => (
                <button
                  key={e.id}
                  className="citation-link"
                  onClick={() => selectPublication(e.source_publication_id)}
                >
                  <span>{pubMap.get(e.source_publication_id) ?? e.source_publication_id}</span>
                  <span className="confidence-tag">{e.match_confidence}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {outgoingEdges.length > 0 && (
          <div className="detail-section">
            <label>Cites ({outgoingEdges.length})</label>
            <div className="detail-citations">
              {outgoingEdges.map((e) => (
                <button
                  key={e.id}
                  className="citation-link"
                  onClick={() => selectPublication(e.target_publication_id)}
                >
                  <span>{pubMap.get(e.target_publication_id) ?? e.target_publication_id}</span>
                  <span className="confidence-tag">{e.match_confidence}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
