import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Loader2,
  LogOut,
  Trash2
} from "lucide-react";
import type { Publication, ResearcherProfile, Workspace } from "@research-vis/schema";

import { api, ApiError } from "../api/client";
import { useAuth } from "../auth/AuthContext";
import { PublicationsTable } from "../features/workspace/PublicationsTable";
import { createEmptyWorkspace } from "../store";

type ImportResult = {
  source: "bibtex";
  imported: number;
  existing: number;
  total: number;
};

const emptyProfile: ResearcherProfile = {
  name: "",
  scholarUrl: "",
  orcid: "",
  homepage: ""
};

export function AdminWorkspace() {
  const { user, logout } = useAuth();
  const [workspace, setWorkspace] = useState<Workspace>(createEmptyWorkspace());
  const [profileDraft, setProfileDraft] = useState<ResearcherProfile>(emptyProfile);
  const [loading, setLoading] = useState(true);
  const [savingProfile, setSavingProfile] = useState(false);
  const [importing, setImporting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [collectingCitations, setCollectingCitations] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadWorkspace = useCallback(async () => {
    const next = await api<Workspace>("/api/workspace");
    setWorkspace(next);
    setProfileDraft(next.profile);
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

  async function saveProfile() {
    setSavingProfile(true);
    setError(null);
    try {
      const result = await api<{ profile: ResearcherProfile }>("/api/workspace/profile", {
        method: "PUT",
        body: profileDraft
      });
      setWorkspace((current) => ({ ...current, profile: result.profile }));
      setProfileDraft(result.profile);
      setMessage("Profile saved");
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Could not save profile");
    } finally {
      setSavingProfile(false);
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
    setImporting(true); setError(null); setMessage(null);
    try {
      const form = new FormData(); form.append("bibtex", file);
      const result = await api<ImportResult>("/api/imports/bibtex", { method: "POST", body: form });
      await loadWorkspace();
      setMessage(`Imported ${result.imported} BibTeX publication${result.imported === 1 ? "" : "s"}; ${result.existing} already stored.`);
    } catch (caught) { setError(caught instanceof ApiError ? caught.message : "BibTeX import failed"); }
    finally { setImporting(false); }
  }

  async function collectCitations() {
    setCollectingCitations(true); setError(null); setMessage(null);
    try {
      const result = await api<{ publications: number; citationEdges: number }>("/api/imports/citations", { method: "POST" });
      await loadWorkspace();
      setMessage(`Saved citation lists for ${result.publications} publications and found ${result.citationEdges} links within your corpus.`);
    } catch (caught) { setError(caught instanceof ApiError ? caught.message : "Citation collection failed"); }
    finally { setCollectingCitations(false); }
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
        <div className="hero-actions">
          <span className="status-pill">{user?.email}</span>
          <button className="secondary-action" type="button" onClick={() => void logout()}>
            <LogOut size={16} /> Sign out
          </button>
        </div>
      </header>

      <section className="profile-panel">
        <div className="panel-heading">
          <div>
            <h2>Researcher profile</h2>
            <p>
              Save the Google Scholar profile for citation collection. Publications are imported exclusively from the full BibTeX export below.
            </p>
          </div>
          <span className="status-pill">
            {workspace.publications.length} publication{workspace.publications.length === 1 ? "" : "s"}
          </span>
        </div>

        <div className="profile-grid">
          <label>
            <span>Researcher name</span>
            <input
              placeholder="Jane Doe"
              value={profileDraft.name}
              onChange={(event) => setProfileDraft({ ...profileDraft, name: event.target.value })}
            />
          </label>
          <label>
            <span>ORCID</span>
            <input
              placeholder="0000-0002-1825-0097"
              value={profileDraft.orcid}
              onChange={(event) => setProfileDraft({ ...profileDraft, orcid: event.target.value })}
            />
          </label>
          <label>
            <span>Homepage</span>
            <input
              placeholder="https://example.com"
              value={profileDraft.homepage}
              onChange={(event) => setProfileDraft({ ...profileDraft, homepage: event.target.value })}
            />
          </label>
        </div>

        <div className="profile-import-list">
          <label>
            <span>Google Scholar profile URL (used only for citations)</span>
            <input
              placeholder="https://scholar.google.com/citations?user=..."
              value={profileDraft.scholarUrl}
              onChange={(event) => setProfileDraft({ ...profileDraft, scholarUrl: event.target.value })}
            />
          </label>
          <BibtexImportRow importing={importing} disabled={importing || savingProfile} onImport={importBibtex} />
        </div>

        <div className="profile-actions">
          <button className="primary-action" type="button" onClick={() => void saveProfile()} disabled={savingProfile}>
            {savingProfile ? <Loader2 size={16} className="spin" /> : <CheckCircle2 size={16} />}
            Save profile
          </button>
          <button
            className="danger-action"
            type="button"
            onClick={() => void deleteImportedData()}
            disabled={deleting || workspace.publications.length === 0}
          >
            {deleting ? <Loader2 size={16} className="spin" /> : <Trash2 size={16} />}
            Delete imported data
          </button>
          <button className="secondary-action" type="button" onClick={() => void collectCitations()} disabled={collectingCitations || importing || workspace.publications.length === 0}>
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
