import { useMemo, useRef, useState } from "react";
import type { ChangeEvent, FormEvent } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  FileUp,
  Loader2,
  Pencil,
  Save,
  X
} from "lucide-react";
import type { Publication, PublicationType } from "@research-vis/schema";

import { api, ApiError } from "../../api/client";

const PUBLICATION_TYPES: PublicationType[] = [
  "book",
  "journal",
  "conference",
  "other peer-reviewed",
  "non-peer-reviewed",
  "unknown"
];

export type PublicationSortKey =
  | "title"
  | "authors"
  | "year"
  | "venue"
  | "type"
  | "doi"
  | "citation_count"
  | "cites";

export type SortDirection = "asc" | "desc";

type Draft = {
  title: string;
  authors: string;
  year: string;
  venue: string;
  type: PublicationType;
  doi: string;
  citationCount: string;
};

type PublicationsTableProps = {
  publications: Publication[];
  onUpdated: (publication: Publication) => void;
};

export function PublicationsTable({ publications, onUpdated }: PublicationsTableProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [uploadingId, setUploadingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploadTarget, setUploadTarget] = useState<string | null>(null);
  const [minimumCitations, setMinimumCitations] = useState(0);
  const [sortKey, setSortKey] = useState<PublicationSortKey>("year");
  const [sortDirection, setSortDirection] = useState<SortDirection>("desc");
  const displayedPublications = useMemo(() => {
    const filtered = publications.filter((publication) => publication.citation_count >= minimumCitations);
    return sortPublications(filtered, sortKey, sortDirection);
  }, [publications, minimumCitations, sortKey, sortDirection]);

  if (publications.length === 0) {
    return (
      <p className="empty-table">
        No imported publications yet. Import a BibTeX file to get started.
      </p>
    );
  }

  function startEdit(publication: Publication) {
    setError(null);
    setEditingId(publication.id);
    setDraft({
      title: publication.title,
      authors: publication.authors.join(", "),
      year: String(publication.year),
      venue: publication.venue ?? "",
      type: publication.type,
      doi: publication.doi ?? "",
      citationCount: String(publication.citation_count)
    });
  }

  function cancelEdit() {
    setEditingId(null);
    setDraft(null);
  }

  function toggleSort(column: PublicationSortKey) {
    if (sortKey === column) {
      setSortDirection((current) => (current === "asc" ? "desc" : "asc"));
      return;
    }
    setSortKey(column);
    setSortDirection(column === "year" || column === "citation_count" || column === "cites" ? "desc" : "asc");
  }

  async function saveEdit(event: FormEvent, publicationId: string) {
    event.preventDefault();
    if (!draft) {
      return;
    }
    const year = Number(draft.year);
    if (!Number.isInteger(year) || year < 1800 || year > 2200) {
      setError("Year must be an integer between 1800 and 2200");
      return;
    }
    const citationCount = Number(draft.citationCount);
    if (!Number.isInteger(citationCount) || citationCount < 0) {
      setError("Cited by must be a non-negative integer");
      return;
    }
    const authors = draft.authors.split(",").map((author) => author.trim()).filter(Boolean);
    if (authors.length === 0) {
      setError("At least one author is required");
      return;
    }
    setSavingId(publicationId);
    setError(null);
    try {
      const result = await api<{ publication: Publication }>(
        `/api/workspace/publications/${publicationId}`,
        {
          method: "PATCH",
          body: {
            title: draft.title.trim(),
            authors,
            year,
            venue: draft.venue.trim() || undefined,
            type: draft.type,
            doi: draft.doi.trim() || null,
            citation_count: citationCount
          }
        }
      );
      if (result.publication) {
        onUpdated(result.publication);
      }
      cancelEdit();
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Could not save the publication");
    } finally {
      setSavingId(null);
    }
  }

  function choosePdf(publicationId: string) {
    setUploadTarget(publicationId);
    fileInputRef.current?.click();
  }

  async function handlePdfSelected(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    const publicationId = uploadTarget;
    event.target.value = "";
    setUploadTarget(null);
    if (!file || !publicationId) {
      return;
    }
    setUploadingId(publicationId);
    setError(null);
    try {
      const form = new FormData();
      form.append("pdf", file);
      const result = await api<{ publication: Publication }>(
        `/api/workspace/publications/${publicationId}/pdf`,
        { method: "POST", body: form }
      );
      if (result.publication) {
        onUpdated(result.publication);
      }
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "PDF upload failed");
    } finally {
      setUploadingId(null);
    }
  }

  return (
    <div className="publications-table-wrap">
      <label className="citation-filter">
        Show only publications with this minimal number of citations
        <input
          type="number"
          min={0}
          value={minimumCitations}
          onChange={(event) => setMinimumCitations(Math.max(0, Number(event.target.value) || 0))}
        />
      </label>
      <input
        ref={fileInputRef}
        type="file"
        accept="application/pdf,.pdf"
        hidden
        onChange={handlePdfSelected}
      />
      {error && (
        <p className="form-error table-error">
          <AlertTriangle size={16} /> {error}
        </p>
      )}
      <table className="publications-table">
        <thead>
          <tr>
            <SortableHeader label="Title" column="title" sortKey={sortKey} sortDirection={sortDirection} onSort={toggleSort} />
            <SortableHeader label="Authors" column="authors" sortKey={sortKey} sortDirection={sortDirection} onSort={toggleSort} />
            <SortableHeader label="Year" column="year" sortKey={sortKey} sortDirection={sortDirection} onSort={toggleSort} />
            <SortableHeader label="Venue" column="venue" sortKey={sortKey} sortDirection={sortDirection} onSort={toggleSort} />
            <SortableHeader label="Type" column="type" sortKey={sortKey} sortDirection={sortDirection} onSort={toggleSort} />
            <SortableHeader label="DOI" column="doi" sortKey={sortKey} sortDirection={sortDirection} onSort={toggleSort} />
            <SortableHeader
              label="Cited by"
              column="citation_count"
              sortKey={sortKey}
              sortDirection={sortDirection}
              onSort={toggleSort}
              title="Number of papers that cite this publication"
            />
            <SortableHeader
              label="Cites"
              column="cites"
              sortKey={sortKey}
              sortDirection={sortDirection}
              onSort={toggleSort}
              title="Number of publications this paper cites"
            />
            <th>PDF</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          {displayedPublications.map((publication) => {
            const editing = editingId === publication.id && draft;
            if (editing) {
              return (
                <tr key={publication.id} className="is-editing">
                  <td colSpan={10}>
                    <form className="edit-grid" onSubmit={(event) => void saveEdit(event, publication.id)}>
                      <label>
                        <span>Title</span>
                        <input
                          value={draft.title}
                          onChange={(event) => setDraft({ ...draft, title: event.target.value })}
                          required
                        />
                      </label>
                      <label>
                        <span>Authors</span>
                        <input
                          value={draft.authors}
                          onChange={(event) => setDraft({ ...draft, authors: event.target.value })}
                          required
                        />
                      </label>
                      <label>
                        <span>Year</span>
                        <input
                          type="number"
                          min={1800}
                          max={2200}
                          value={draft.year}
                          onChange={(event) => setDraft({ ...draft, year: event.target.value })}
                          required
                        />
                      </label>
                      <label>
                        <span>Venue</span>
                        <input
                          value={draft.venue}
                          onChange={(event) => setDraft({ ...draft, venue: event.target.value })}
                        />
                      </label>
                      <label>
                        <span>Type</span>
                        <select
                          value={draft.type}
                          onChange={(event) => setDraft({
                            ...draft,
                            type: event.target.value as PublicationType
                          })}
                        >
                          {PUBLICATION_TYPES.map((type) => (
                            <option key={type} value={type}>{type}</option>
                          ))}
                        </select>
                      </label>
                      <label>
                        <span>DOI</span>
                        <input
                          value={draft.doi}
                          onChange={(event) => setDraft({ ...draft, doi: event.target.value })}
                        />
                      </label>
                      <label>
                        <span>Cited by</span>
                        <input
                          type="number"
                          min={0}
                          value={draft.citationCount}
                          onChange={(event) => setDraft({ ...draft, citationCount: event.target.value })}
                          required
                        />
                      </label>
                      <div className="edit-actions">
                        <button className="primary-action" type="submit" disabled={savingId === publication.id}>
                          {savingId === publication.id ? <Loader2 size={16} className="spin" /> : <Save size={16} />}
                          Save
                        </button>
                        <button className="secondary-action" type="button" onClick={cancelEdit}>
                          <X size={16} /> Cancel
                        </button>
                      </div>
                    </form>
                  </td>
                </tr>
              );
            }

            return (
              <tr key={publication.id}>
                <td>{publication.title}</td>
                <td>{publication.authors.join(", ")}</td>
                <td>{publication.year}</td>
                <td>{publication.venue ?? "—"}</td>
                <td>{publication.type}</td>
                <td>{publication.doi ?? "—"}</td>
                <td>{publication.citation_count}</td>
                <td>{citesCount(publication)}</td>
                <td>
                  <PdfCell
                    publication={publication}
                    uploading={uploadingId === publication.id}
                    onUpload={() => choosePdf(publication.id)}
                  />
                </td>
                <td>
                  <button className="secondary-action small" type="button" onClick={() => startEdit(publication)}>
                    <Pencil size={14} /> Edit
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function SortableHeader({
  label,
  column,
  sortKey,
  sortDirection,
  onSort,
  title
}: {
  label: string;
  column: PublicationSortKey;
  sortKey: PublicationSortKey;
  sortDirection: SortDirection;
  onSort: (column: PublicationSortKey) => void;
  title?: string;
}) {
  const active = sortKey === column;
  const ariaSort = active ? (sortDirection === "asc" ? "ascending" : "descending") : "none";
  return (
    <th className="sortable" aria-sort={ariaSort}>
      <button type="button" title={title} onClick={() => onSort(column)}>
        {label}
        <span className="sort-indicator" aria-hidden="true">
          {active ? (sortDirection === "asc" ? "↑" : "↓") : "↕"}
        </span>
      </button>
    </th>
  );
}

function PdfCell({
  publication,
  uploading,
  onUpload
}: {
  publication: Publication;
  uploading: boolean;
  onUpload: () => void;
}) {
  const recovered = Boolean(publication.files.pdf || publication.statuses.pdf === "uploaded");
  if (recovered && publication.files.pdf) {
    return (
      <a className="pdf-link" href={publication.files.pdf} target="_blank" rel="noreferrer">
        <CheckCircle2 size={14} /> Uploaded
      </a>
    );
  }
  if (publication.sources.pdf) {
    return (
      <div className="pdf-actions">
        <a href={publication.sources.pdf} target="_blank" rel="noreferrer">Found</a>
        <button className="secondary-action small" type="button" onClick={onUpload} disabled={uploading}>
          {uploading ? <Loader2 size={14} className="spin" /> : <FileUp size={14} />}
          Add PDF
        </button>
      </div>
    );
  }
  return (
    <button className="secondary-action small" type="button" onClick={onUpload} disabled={uploading}>
      {uploading ? <Loader2 size={14} className="spin" /> : <FileUp size={14} />}
      Add PDF
    </button>
  );
}

export function hasRecoveredPdf(publication: Publication): boolean {
  return Boolean(publication.files.pdf || publication.statuses.pdf === "uploaded");
}

export function citesCount(publication: Publication): number {
  return publication.cited_publications.length;
}

export function comparePublications(a: Publication, b: Publication, key: PublicationSortKey): number {
  switch (key) {
    case "title":
      return a.title.localeCompare(b.title);
    case "authors":
      return a.authors.join(", ").localeCompare(b.authors.join(", "));
    case "year":
      return a.year - b.year;
    case "venue":
      return (a.venue ?? "").localeCompare(b.venue ?? "");
    case "type":
      return a.type.localeCompare(b.type);
    case "doi":
      return (a.doi ?? "").localeCompare(b.doi ?? "");
    case "citation_count":
      return a.citation_count - b.citation_count;
    case "cites":
      return citesCount(a) - citesCount(b);
    default: {
      const exhaustive: never = key;
      return exhaustive;
    }
  }
}

export function sortPublications(
  publications: Publication[],
  key: PublicationSortKey,
  direction: SortDirection
): Publication[] {
  const multiplier = direction === "asc" ? 1 : -1;
  return [...publications].sort((left, right) => {
    const compared = comparePublications(left, right, key);
    if (compared !== 0) {
      return compared * multiplier;
    }
    return left.id.localeCompare(right.id);
  });
}
