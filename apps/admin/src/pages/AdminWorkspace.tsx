import { useState } from "react";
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
import type { ResearcherProfile, Workspace } from "@research-vis/schema";

import { api, ApiError } from "../api/client";
import { PublicationsTable } from "../features/workspace/PublicationsTable";
import { formatBibtexImportMessage } from "../features/workspace/importMessage";
import { useWorkspaceData } from "../workspace/WorkspaceDataContext";

type ImportResult = {
  source: "bibtex";
  imported: number;
  existing: number;
  duplicates: number;
  total: number;
};

type WorkspaceOperation = "importing" | "deleting" | "collectingCitations";

type SaveStatus = "idle" | "saving" | "saved";

type FieldErrors = {
  orcid: string | null;
  scholarUrl: string | null;
  homepage: string | null;
};

export function AdminWorkspace() {
  const { workspace, loading, error: workspaceError, setWorkspace, reload, replacePublication } = useWorkspaceData();
  const [draft, setDraft] = useState<ResearcherProfile | null>(null);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("idle");
  const [operation, setOperation] = useState<WorkspaceOperation | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);
  const profile = workspace.profile;
  const profileDraft = draft ?? profile;
  const fieldErrors = validateProfileFields(profileDraft);
  const scholarUrlChanged = profileDraft.scholarUrl !== profile.scholarUrl;
  const profileChanged = scholarUrlChanged
    || profileDraft.name !== profile.name
    || profileDraft.orcid !== profile.orcid
    || profileDraft.homepage !== profile.homepage;
  const saving = saveStatus === "saving";
  const busy = saving || operation !== null;
  const canSave = profileChanged && canSaveProfile(fieldErrors) && !busy;

  function updateProfile(patch: Partial<ResearcherProfile>) {
    setDraft({ ...profileDraft, ...patch });
    setSaveStatus("idle");
    setProfileError(null);
  }

  async function saveProfile() {
    if (!canSave) return;

    setSaveStatus("saving");
    setProfileError(null);
    try {
      const result = await api<{ profile: ResearcherProfile }>("/api/workspace/profile", {
        method: "PUT",
        body: profileDraft
      });
      setWorkspace((current) => ({ ...current, profile: result.profile }));
      setDraft(null);
      setSaveStatus("saved");
    } catch (caught) {
      setSaveStatus("idle");
      setProfileError(caught instanceof ApiError ? caught.message : "Could not save profile");
    }
  }

  async function deleteImportedData() {
    if (!window.confirm("Delete all imported publications and PDFs from this workspace? The profile is kept.")) {
      return;
    }
    setOperation("deleting");
    setError(null);
    try {
      const next = await api<Workspace>("/api/workspace/publications", { method: "DELETE" });
      setWorkspace(next);
      setMessage("Imported data deleted");
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Could not delete imported data");
    } finally {
      setOperation(null);
    }
  }

  async function importBibtex(file: File) {
    setOperation("importing");
    setError(null);
    setMessage(null);
    try {
      const form = new FormData();
      form.append("bibtex", file);
      const result = await api<ImportResult>("/api/imports/bibtex", { method: "POST", body: form });
      await reload();
      setMessage(formatBibtexImportMessage(result));
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "BibTeX import failed");
    } finally {
      setOperation(null);
    }
  }

  async function collectCitations() {
    setOperation("collectingCitations");
    setError(null);
    setMessage(null);
    try {
      const result = await api<{ publications: number; citationEdges: number }>("/api/imports/citations", { method: "POST" });
      await reload();
      setMessage(`Saved citation lists for ${result.publications} publications and found ${result.citationEdges} links within your corpus.`);
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Citation collection failed");
    } finally {
      setOperation(null);
    }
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
          <p className="eyebrow">Data import</p>
          <h1>Import and curate your publication corpus.</h1>
        </div>
      </header>

      <section className="profile-panel">
        <div className="panel-heading">
          <div>
            <h2>Researcher profile</h2>
            <p>
              Save your profile to apply changes to your workspace.
              Publications are imported exclusively from the full BibTeX export below.
            </p>
          </div>
          <div className="panel-status">
            <span className="status-pill">
              {workspace.publications.length} publication{workspace.publications.length === 1 ? "" : "s"}
            </span>
          </div>
        </div>

        <form onSubmit={(event) => { event.preventDefault(); void saveProfile(); }}>
          <div className="profile-grid">
            <label>
              <span>Researcher name</span>
              <input
                placeholder="Jane Doe"
                value={profileDraft.name}
                onChange={(event) => updateProfile({ name: event.target.value })}
                disabled={saving}
              />
            </label>
            <label>
              <span>ORCID</span>
              <input
                placeholder="0000-0002-1825-0097"
                value={profileDraft.orcid}
                aria-invalid={Boolean(fieldErrors.orcid)}
                onChange={(event) => updateProfile({ orcid: event.target.value })}
                disabled={saving}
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
                disabled={saving}
              />
              {fieldErrors.homepage && <span className="field-error">{fieldErrors.homepage}</span>}
            </label>
          </div>

          <div className="profile-import-list">
            <label>
              <span>Google Scholar profile URL (optional)</span>
              <input
                placeholder="https://scholar.google.com/citations?user=..."
                value={profileDraft.scholarUrl}
                aria-invalid={Boolean(fieldErrors.scholarUrl)}
                onChange={(event) => updateProfile({ scholarUrl: event.target.value })}
                disabled={saving}
              />
              {fieldErrors.scholarUrl && <span className="field-error">{fieldErrors.scholarUrl}</span>}
            </label>
          </div>
          <div className="profile-actions">
            <button className="primary-action" type="submit" disabled={!canSave}>
              Save profile
            </button>
            <span role="status"><SaveStatusLabel status={saveStatus} /></span>
          </div>
        </form>
        {scholarUrlChanged && <p className="hint">Save the Google Scholar URL to enable import and citation collection.</p>}
        <div className="profile-import-list">
          <BibtexImportRow importing={operation === "importing"} disabled={busy || scholarUrlChanged} onImport={importBibtex} />
        </div>
        {profileError && (
          <p className="form-error" role="alert">
            <AlertTriangle size={16} /> {profileError}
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
        <div className="profile-actions">
          <button
            className="danger-action"
            type="button"
            onClick={() => void deleteImportedData()}
            disabled={busy || workspace.publications.length === 0}
          >
            {operation === "deleting" ? <Loader2 size={16} className="spin" /> : <Trash2 size={16} />}
            Delete imported data
          </button>
          <button
            className="secondary-action"
            type="button"
            onClick={() => void collectCitations()}
            disabled={busy || scholarUrlChanged || workspace.publications.length === 0}
          >
            {operation === "collectingCitations" ? <Loader2 size={16} className="spin" /> : <Download size={16} />}
            Collect & save citations
          </button>
        </div>
        {message && <p className="form-success">{message}</p>}
        {(error || workspaceError) && (
          <p className="form-error">
            <AlertTriangle size={16} /> {error ?? workspaceError}
          </p>
        )}
        {workspace.publications.length > 0 && (
          <div className="profile-actions">
            <a href="/api/dataset?download=1" download="publications.json">Download visualization data</a>
          </div>
        )}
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
      <span className="hint">New papers are added to your list. Duplicate entries in the file, and papers already stored, are skipped.</span>
    </div>
  );
}
