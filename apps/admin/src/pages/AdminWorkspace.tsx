import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Loader2,
  Trash2
} from "lucide-react";
import {
  isValidOptionalHttpUrl,
  isValidOrcid,
  isValidScholarProfileUrl
} from "@research-vis/schema";
import type { Publication, ResearcherProfile, Workspace } from "@research-vis/schema";

import { api, ApiError } from "../api/client";
import { PublicationsTable } from "../features/workspace/PublicationsTable";
import { createEmptyWorkspace } from "../store";

type ImportResult = {
  source: "bibtex";
  imported: number;
  existing: number;
  total: number;
};

type SaveStatus = "idle" | "saving" | "saved";

type FieldErrors = {
  orcid: string | null;
  scholarUrl: string | null;
  homepage: string | null;
};

const emptyProfile: ResearcherProfile = {
  name: "",
  scholarUrl: "",
  orcid: "",
  homepage: ""
};

const emptyFieldErrors: FieldErrors = {
  orcid: null,
  scholarUrl: null,
  homepage: null
};

export function AdminWorkspace() {
  const [workspace, setWorkspace] = useState<Workspace>(createEmptyWorkspace());
  const [profileDraft, setProfileDraft] = useState<ResearcherProfile>(emptyProfile);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>(emptyFieldErrors);
  const [loading, setLoading] = useState(true);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("idle");
  const [importing, setImporting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [collectingCitations, setCollectingCitations] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const draftRef = useRef(profileDraft);
  const saveTimerRef = useRef<number | null>(null);

  const loadWorkspace = useCallback(async () => {
    const next = await api<Workspace>("/api/workspace");
    setWorkspace(next);
    setProfileDraft(next.profile);
    draftRef.current = next.profile;
    setFieldErrors(validateProfileFields(next.profile));
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    loadWorkspace()
      .catch((caught) => {
        if (!cancelled) {
          setError(caught instanceof ApiError ? caught.message : "Could not load workspace");
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [loadWorkspace]);

  useEffect(() => {
    return () => {
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
      }
    };
  }, []);

  function updateProfile(patch: Partial<ResearcherProfile>) {
    const next = { ...profileDraft, ...patch };
    draftRef.current = next;
    setProfileDraft(next);
    const nextErrors = validateProfileFields(next);
    setFieldErrors(nextErrors);
    scheduleSave(next, nextErrors);
  }

  function scheduleSave(draft: ResearcherProfile, errors: FieldErrors) {
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    if (!canSaveProfile(errors)) {
      return;
    }
    saveTimerRef.current = window.setTimeout(() => {
      saveTimerRef.current = null;
      void persistProfile(draft);
    }, 450);
  }

  async function persistProfile(draft: ResearcherProfile) {
    if (!canSaveProfile(validateProfileFields(draft))) {
      return;
    }
    setSaveStatus("saving");
    setError(null);
    try {
      const result = await api<{ profile: ResearcherProfile }>("/api/workspace/profile", {
        method: "PUT",
        body: draft
      });
      setWorkspace((current) => ({ ...current, profile: result.profile }));
      setSaveStatus("saved");
    } catch (caught) {
      setSaveStatus("idle");
      setError(caught instanceof ApiError ? caught.message : "Could not save profile");
    }
  }

  async function flushSave() {
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    const draft = draftRef.current;
    if (canSaveProfile(validateProfileFields(draft))) {
      await persistProfile(draft);
    }
  }

  async function deleteImportedData() {
    if (!window.confirm("Delete all imported publications and PDFs for this account? Profile URLs are kept.")) {
      return;
    }
    setDeleting(true);
    setError(null);
    try {
      const next = await api<Workspace>("/api/workspace/publications", { method: "DELETE" });
      setWorkspace(next);
      setMessage("Imported data deleted");
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Could not delete imported data");
    } finally {
      setDeleting(false);
    }
  }

  async function importBibtex(file: File) {
    setImporting(true);
    setError(null);
    setMessage(null);
    try {
      await flushSave();
      const form = new FormData();
      form.append("bibtex", file);
      const result = await api<ImportResult>("/api/imports/bibtex", { method: "POST", body: form });
      await loadWorkspace();
      setMessage(`Imported ${result.imported} BibTeX publication${result.imported === 1 ? "" : "s"}; ${result.existing} already stored.`);
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "BibTeX import failed");
    } finally {
      setImporting(false);
    }
  }

  async function collectCitations() {
    setCollectingCitations(true);
    setError(null);
    setMessage(null);
    try {
      await flushSave();
      const result = await api<{ publications: number; citationEdges: number }>("/api/imports/citations", { method: "POST" });
      await loadWorkspace();
      setMessage(`Saved citation lists for ${result.publications} publications and found ${result.citationEdges} links within your corpus.`);
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Citation collection failed");
    } finally {
      setCollectingCitations(false);
    }
  }

  function replacePublication(publication: Publication) {
    setWorkspace((current) => ({
      ...current,
      publications: current.publications.map((item) => (
        item.id === publication.id ? publication : item
      ))
    }));
  }

  if (loading) {
    return (
      <main className="workspace-loading">
        <Loader2 className="spin" /> Loading workspace…
      </main>
    );
  }

  return (
    <main className="admin-page">
      <header className="hero">
        <div>
          <p className="eyebrow">Admin workspace</p>
          <h1>Import and curate your publication corpus.</h1>
        </div>
      </header>

      <section className="profile-panel">
        <div className="panel-heading">
          <div>
            <h2>Researcher profile</h2>
            <p>
              Changes save automatically. The Google Scholar profile is used for citation collection.
              Publications are imported exclusively from the full BibTeX export below.
            </p>
          </div>
          <div className="panel-status">
            <SaveStatusLabel status={saveStatus} />
            <span className="status-pill">
              {workspace.publications.length} publication{workspace.publications.length === 1 ? "" : "s"}
            </span>
          </div>
        </div>

        <div className="profile-grid">
          <label>
            <span>Researcher name</span>
            <input
              placeholder="Jane Doe"
              value={profileDraft.name}
              onChange={(event) => updateProfile({ name: event.target.value })}
              onBlur={() => void flushSave()}
            />
          </label>
          <label>
            <span>ORCID</span>
            <input
              placeholder="0000-0002-1825-0097"
              value={profileDraft.orcid}
              aria-invalid={Boolean(fieldErrors.orcid)}
              onChange={(event) => updateProfile({ orcid: event.target.value })}
              onBlur={() => void flushSave()}
            />
            {fieldErrors.orcid && <span className="field-error">{fieldErrors.orcid}</span>}
          </label>
          <label>
            <span>Homepage</span>
            <input
              placeholder="https://example.com"
              value={profileDraft.homepage}
              aria-invalid={Boolean(fieldErrors.homepage)}
              onChange={(event) => updateProfile({ homepage: event.target.value })}
              onBlur={() => void flushSave()}
            />
            {fieldErrors.homepage && <span className="field-error">{fieldErrors.homepage}</span>}
          </label>
        </div>

        <div className="profile-import-list">
          <label>
            <span>Google Scholar profile URL (used only for citations)</span>
            <input
              placeholder="https://scholar.google.com/citations?user=..."
              value={profileDraft.scholarUrl}
              aria-invalid={Boolean(fieldErrors.scholarUrl)}
              onChange={(event) => updateProfile({ scholarUrl: event.target.value })}
              onBlur={() => void flushSave()}
            />
            {fieldErrors.scholarUrl && <span className="field-error">{fieldErrors.scholarUrl}</span>}
          </label>
          <BibtexImportRow importing={importing} disabled={importing} onImport={importBibtex} />
        </div>

        <div className="profile-actions">
          <button
            className="danger-action"
            type="button"
            onClick={() => void deleteImportedData()}
            disabled={deleting || workspace.publications.length === 0}
          >
            {deleting ? <Loader2 size={16} className="spin" /> : <Trash2 size={16} />}
            Delete imported data
          </button>
          <button
            className="secondary-action"
            type="button"
            onClick={() => void collectCitations()}
            disabled={collectingCitations || importing || workspace.publications.length === 0}
          >
            {collectingCitations ? <Loader2 size={16} className="spin" /> : <Download size={16} />}
            Collect & save citations
          </button>
        </div>

        {message && <p className="form-success">{message}</p>}
        {(error || workspace.error) && (
          <p className="form-error">
            <AlertTriangle size={16} /> {error ?? workspace.error}
          </p>
        )}
      </section>

      <section className="profile-panel">
        <div className="panel-heading compact">
          <div>
            <h2>Imported publications</h2>
            <p>Edit metadata and attach a PDF when the import did not recover one.</p>
          </div>
        </div>
        <PublicationsTable publications={workspace.publications} onUpdated={replacePublication} />
      </section>
    </main>
  );
}

function validateProfileFields(draft: ResearcherProfile): FieldErrors {
  return {
    orcid: isValidOrcid(draft.orcid)
      ? null
      : "Enter a valid ORCID (0000-0000-0000-000X) or leave empty.",
    scholarUrl: isValidScholarProfileUrl(draft.scholarUrl)
      ? null
      : "Enter a Google Scholar profile URL (scholar.google…/citations?user=…) or leave empty.",
    homepage: isValidOptionalHttpUrl(draft.homepage)
      ? null
      : "Enter a valid http(s) URL or leave empty."
  };
}

function canSaveProfile(errors: FieldErrors): boolean {
  return errors.orcid === null && errors.scholarUrl === null && errors.homepage === null;
}

function SaveStatusLabel({ status }: { status: SaveStatus }) {
  switch (status) {
    case "saving":
      return (
        <span className="save-status">
          <Loader2 size={14} className="spin" /> Saving…
        </span>
      );
    case "saved":
      return (
        <span className="save-status is-saved">
          <CheckCircle2 size={14} /> Saved
        </span>
      );
    case "idle":
      return null;
    default: {
      const exhaustive: never = status;
      return exhaustive;
    }
  }
}

function BibtexImportRow({ importing, disabled, onImport }: { importing: boolean; disabled: boolean; onImport: (file: File) => void }) {
  const [file, setFile] = useState<File | null>(null);
  if (file || !importing) {
    return (
      <div className="bibtex-row">
        <label>
          <span>Full publication list (BibTeX)</span>
          <input type="file" accept=".bib,application/x-bibtex,text/plain" disabled={disabled} onChange={(event) => setFile(event.target.files?.[0] ?? null)} />
        </label>
        <button className="primary-action" type="button" disabled={disabled || !file} onClick={() => file && onImport(file)}>
          {importing ? <Loader2 size={16} className="spin" /> : <Download size={16} />}
          Import publications from BibTeX
        </button>
        <span className="hint">This file replaces the saved publication list. You can edit the imported rows afterwards.</span>
      </div>
    );
  }
  return <label className="bibtex-row"><span>Google Scholar BibTeX export (.bib)</span><input type="file" accept=".bib,application/x-bibtex,text/plain" disabled={disabled} onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; if (file) onImport(file); }} />{importing && <span className="hint"><Loader2 size={14} className="spin" /> Importing BibTeX…</span>}</label>;
}
