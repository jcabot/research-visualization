import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  FileSpreadsheet,
  FolderArchive,
  FolderOpen,
  Globe2,
  HardDriveDownload,
  Loader2,
  Network,
  Upload,
} from "lucide-react";
import type { Publication, CitationEdge, FundingRecord } from "@research-vis/schema";
import {
  WorkspaceContext,
  createEmptyWorkspace,
  loadFromStorage,
  saveToStorage,
  type WorkspaceState,
  type WorkspaceContextValue,
  type ResearcherProfile,
  type StageId,
  type StageStatus,
  type AdminView,
  type ReviewIssue,
  type CollectionStatus,
} from "./store";
import { fetchDblpPublications } from "./features/collection/dblp";
import {
  saveDatasetToFolder,
  saveBibtexFiles,
  saveAbstracts,
  loadWorkspaceFromFolder,
} from "./features/workspace/fileSystem";

type Action =
  | { type: "SET_PROFILE"; payload: Partial<ResearcherProfile> }
  | { type: "SET_ACTIVE_VIEW"; payload: AdminView }
  | { type: "ADD_PUBLICATIONS"; payload: Publication[] }
  | { type: "UPDATE_PUBLICATION"; payload: { id: string; update: Partial<Publication> } }
  | { type: "REMOVE_PUBLICATION"; payload: string }
  | { type: "SET_PUBLICATIONS"; payload: Publication[] }
  | { type: "SET_COLLECTION_STATUS"; payload: { status: CollectionStatus; error?: string | null } }
  | { type: "SET_CITATION_EDGES"; payload: CitationEdge[] }
  | { type: "ADD_REVIEW_ISSUE"; payload: ReviewIssue }
  | { type: "RESOLVE_REVIEW_ISSUE"; payload: { id: string; resolution: string } }
  | { type: "SET_STAGE_STATUS"; payload: { stage: StageId; status: StageStatus } }
  | { type: "ADD_LOG_ENTRY"; payload: string }
  | { type: "RESET" }
  | { type: "IMPORT_STATE"; payload: WorkspaceState }
  | { type: "SET_WORKSPACE_FOLDER"; payload: { handle: FileSystemDirectoryHandle; name: string } };

function reducer(state: WorkspaceState, action: Action): WorkspaceState {
  switch (action.type) {
    case "SET_PROFILE":
      return { ...state, profile: { ...state.profile, ...action.payload } };
    case "SET_ACTIVE_VIEW":
      return { ...state, activeView: action.payload };
    case "ADD_PUBLICATIONS":
      return { ...state, publications: [...state.publications, ...action.payload] };
    case "UPDATE_PUBLICATION":
      return {
        ...state,
        publications: state.publications.map((p) =>
          p.id === action.payload.id ? { ...p, ...action.payload.update } : p
        ),
      };
    case "REMOVE_PUBLICATION":
      return { ...state, publications: state.publications.filter((p) => p.id !== action.payload) };
    case "SET_PUBLICATIONS":
      return { ...state, publications: action.payload };
    case "SET_COLLECTION_STATUS":
      return {
        ...state,
        collectionStatus: action.payload.status,
        error: action.payload.error ?? (action.payload.status === "error" ? state.error : null),
      };
    case "SET_CITATION_EDGES":
      return { ...state, citationEdges: action.payload };
    case "ADD_REVIEW_ISSUE":
      return { ...state, reviewIssues: [...state.reviewIssues, action.payload] };
    case "RESOLVE_REVIEW_ISSUE":
      return {
        ...state,
        reviewIssues: state.reviewIssues.map((i) =>
          i.id === action.payload.id ? { ...i, resolution: action.payload.resolution } : i
        ),
      };
    case "SET_STAGE_STATUS":
      return { ...state, stages: { ...state.stages, [action.payload.stage]: action.payload.status } };
    case "ADD_LOG_ENTRY":
      return { ...state, collectionLog: [...state.collectionLog, action.payload] };
    case "RESET":
      return createEmptyWorkspace();
    case "IMPORT_STATE":
      return action.payload;
    case "SET_WORKSPACE_FOLDER":
      return { ...state, workspaceFolderHandle: action.payload.handle, workspaceFolderName: action.payload.name };
    default:
      return state;
  }
}

function useWorkspaceReducer(): WorkspaceContextValue {
  const [state, dispatch] = useReducer(reducer, null, () => loadFromStorage() ?? createEmptyWorkspace());
  const stateRef = useRef(state);
  stateRef.current = state;

  useEffect(() => {
    saveToStorage(state);
  }, [state]);

  return {
    ...state,
    setProfile: useCallback((p) => dispatch({ type: "SET_PROFILE", payload: p }), []),
    setActiveView: useCallback((v) => dispatch({ type: "SET_ACTIVE_VIEW", payload: v }), []),
    addPublications: useCallback((p) => dispatch({ type: "ADD_PUBLICATIONS", payload: p }), []),
    updatePublication: useCallback((id, update) => dispatch({ type: "UPDATE_PUBLICATION", payload: { id, update } }), []),
    removePublication: useCallback((id) => dispatch({ type: "REMOVE_PUBLICATION", payload: id }), []),
    setPublications: useCallback((p) => dispatch({ type: "SET_PUBLICATIONS", payload: p }), []),
    setCollectionStatus: useCallback(
      (status, error) => dispatch({ type: "SET_COLLECTION_STATUS", payload: { status, error } }),
      []
    ),
    setCitationEdges: useCallback((e) => dispatch({ type: "SET_CITATION_EDGES", payload: e }), []),
    addReviewIssue: useCallback((i) => dispatch({ type: "ADD_REVIEW_ISSUE", payload: i }), []),
    resolveReviewIssue: useCallback(
      (id, resolution) => dispatch({ type: "RESOLVE_REVIEW_ISSUE", payload: { id, resolution } }),
      []
    ),
    setStageStatus: useCallback(
      (stage, status) => dispatch({ type: "SET_STAGE_STATUS", payload: { stage, status } }),
      []
    ),
    addLogEntry: useCallback((msg) => dispatch({ type: "ADD_LOG_ENTRY", payload: msg }), []),
    resetWorkspace: useCallback(() => dispatch({ type: "RESET" }), []),
    exportState: useCallback(() => JSON.stringify(stateRef.current, null, 2), []),
    importState: useCallback((json) => {
      try {
        dispatch({ type: "IMPORT_STATE", payload: JSON.parse(json) });
      } catch {
        /* ignore malformed JSON */
      }
    }, []),
    setWorkspaceFolder: useCallback((handle: FileSystemDirectoryHandle) => {
      dispatch({ type: "SET_WORKSPACE_FOLDER", payload: { handle, name: handle.name } });
    }, []),
  };
}

const stages: { label: string; id: StageId; detail: string }[] = [
  { label: "Profiles", id: "profiles", detail: "DBLP and Google Scholar URLs" },
  { label: "Collect", id: "collect", detail: "Browser-assisted Scholar import" },
  { label: "Review", id: "review", detail: "Excel-backed metadata checks" },
  { label: "Analyze", id: "analyze", detail: "PDF keywords, funding, references" },
  { label: "Export", id: "export", detail: "Visualizer-ready package" },
];

const reviewQueues: { label: string; countKey: keyof Pick<WorkspaceState, "publications" | "reviewIssues">; icon: typeof Upload }[] = [
  { label: "Missing PDFs", countKey: "publications", icon: Upload },
  { label: "Metadata Conflicts", countKey: "reviewIssues", icon: AlertTriangle },
  { label: "Keyword Review", countKey: "publications", icon: BookOpen },
  { label: "Citation Edges", countKey: "publications", icon: Network },
];

const supportsFileSystemAccess = "showDirectoryPicker" in window;

export function App() {
  const workspace = useWorkspaceReducer();
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);

  const handleCollectDblp = useCallback(async () => {
    if (!workspace.profile.dblpUrl) return;
    workspace.setCollectionStatus("collecting");
    workspace.addLogEntry(`Starting DBLP collection from ${workspace.profile.dblpUrl}`);

    try {
      const result = await fetchDblpPublications(workspace.profile.dblpUrl);
      if (result.errors.length > 0) {
        for (const err of result.errors) workspace.addLogEntry(`Warning: ${err}`);
      }
      workspace.setPublications(result.publications);
      workspace.setCollectionStatus("done");
      workspace.setStageStatus("collect", "complete");
      workspace.addLogEntry(`Collected ${result.publications.length} publications from DBLP`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      workspace.setCollectionStatus("error", msg);
      workspace.addLogEntry(`DBLP collection error: ${msg}`);
    }
  }, [workspace]);

  const handleSelectFolder = useCallback(async () => {
    if (!supportsFileSystemAccess) return;
    try {
      const handle = await (window as any).showDirectoryPicker({ mode: "readwrite" });
      workspace.setWorkspaceFolder(handle);
      workspace.addLogEntry(`Workspace folder set to: ${handle.name}`);

      const existing = await loadWorkspaceFromFolder(handle);
      if (existing && existing.publications && existing.publications.length > 0) {
        const shouldLoad = window.confirm(
          `Found ${existing.publications.length} publications in "${handle.name}". Load this workspace?`
        );
        if (shouldLoad) {
          if (existing.profile) workspace.setProfile(existing.profile);
          if (existing.publications) workspace.setPublications(existing.publications);
          if (existing.citationEdges) workspace.setCitationEdges(existing.citationEdges);
          if (existing.collectionStatus) workspace.setCollectionStatus(existing.collectionStatus);
          workspace.addLogEntry(`Loaded workspace from folder: ${handle.name}`);
        }
      }
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") return;
      const msg = err instanceof Error ? err.message : String(err);
      workspace.addLogEntry(`Folder selection error: ${msg}`);
    }
  }, [workspace]);

  const handleSaveToFolder = useCallback(async () => {
    if (!workspace.workspaceFolderHandle) return;
    setSaving(true);
    setSaveMessage(null);
    try {
      await saveDatasetToFolder(workspace.workspaceFolderHandle, workspace);
      await saveBibtexFiles(workspace.workspaceFolderHandle, workspace.publications);
      await saveAbstracts(workspace.workspaceFolderHandle, workspace.publications);
      setSaveMessage("Workspace saved successfully");
      workspace.addLogEntry(`Workspace saved to folder: ${workspace.workspaceFolderName}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setSaveMessage(`Save failed: ${msg}`);
      workspace.addLogEntry(`Save error: ${msg}`);
    } finally {
      setSaving(false);
      setTimeout(() => setSaveMessage(null), 4000);
    }
  }, [workspace]);

  const missingPdfCount = workspace.publications.filter((p) => p.statuses?.pdf === "missing").length;
  const openIssueCount = workspace.reviewIssues.filter((i) => !i.resolution).length;

  return (
    <WorkspaceContext.Provider value={workspace}>
      <main className="admin-shell">
        <aside className="rail" aria-label="Admin navigation">
          <div className="brand-mark">RV</div>
          <button
            className={`rail-button ${workspace.activeView === "collection" ? "is-active" : ""}`}
            title="Collection"
            onClick={() => workspace.setActiveView("collection")}
          >
            <Globe2 size={20} />
          </button>
          <button
            className={`rail-button ${workspace.activeView === "workbook" ? "is-active" : ""}`}
            title="Workbook"
            onClick={() => workspace.setActiveView("workbook")}
          >
            <FileSpreadsheet size={20} />
          </button>
          <button
            className={`rail-button ${workspace.activeView === "package" ? "is-active" : ""}`}
            title="Package"
            onClick={() => workspace.setActiveView("package")}
          >
            <FolderArchive size={20} />
          </button>
        </aside>

        <section className="workspace">
          <header className="hero">
            <div>
              <p className="eyebrow">Admin workspace</p>
              <h1>Curate a research corpus into a clean visualization package.</h1>
            </div>
            <div className="hero-actions">
              {supportsFileSystemAccess && (
                <button className="secondary-action" onClick={handleSelectFolder}>
                  <FolderOpen size={16} style={{ verticalAlign: "middle", marginRight: 4 }} />
                  {workspace.workspaceFolderName || "Select Workspace Folder"}
                </button>
              )}
              {workspace.workspaceFolderHandle && (
                <button
                  className="secondary-action"
                  onClick={handleSaveToFolder}
                  disabled={saving}
                >
                  <HardDriveDownload size={16} style={{ verticalAlign: "middle", marginRight: 4 }} />
                  {saving ? "Saving…" : "Save Workspace"}
                </button>
              )}
              <button className="secondary-action">Import Excel</button>
              <button className="primary-action" onClick={() => workspace.resetWorkspace()}>
                New Workspace
              </button>
            </div>
          </header>

          {workspace.workspaceFolderName && (
            <div style={{
              display: "flex", alignItems: "center", gap: 8,
              padding: "8px 14px", marginBottom: 16,
              borderRadius: 8, border: "1px solid var(--line)",
              background: "rgba(29, 107, 85, 0.06)", fontSize: "0.84rem",
            }}>
              <FolderOpen size={16} style={{ color: "var(--green)", flexShrink: 0 }} />
              <span>
                <strong>Workspace folder:</strong>{" "}
                <span style={{ color: "var(--muted)" }}>{workspace.workspaceFolderName}/</span>
              </span>
              {saveMessage && (
                <span style={{
                  marginLeft: "auto",
                  color: saveMessage.startsWith("Save failed") ? "var(--red)" : "var(--green)",
                  fontWeight: 600,
                }}>
                  {saveMessage}
                </span>
              )}
            </div>
          )}

          {!supportsFileSystemAccess && (
            <div style={{
              padding: "8px 14px", marginBottom: 16,
              borderRadius: 8, border: "1px solid rgba(168, 70, 49, 0.2)",
              background: "rgba(168, 70, 49, 0.06)", fontSize: "0.84rem",
              color: "var(--red)",
            }}>
              Folder access requires Chrome or Edge. Other browsers can still use localStorage.
            </div>
          )}

          <section className="profile-panel">
            <div className="panel-heading">
              <div>
                <h2>Researcher Profiles</h2>
                <p>
                  Start with DBLP and an optional Google Scholar profile. Scholar collection runs
                  through a controlled browser session.
                </p>
              </div>
              <span className="status-pill">
                {workspace.collectionStatus === "done"
                  ? `${workspace.publications.length} publications`
                  : workspace.collectionStatus === "collecting"
                    ? "collecting…"
                    : workspace.collectionStatus === "error"
                      ? "error"
                      : "local draft"}
              </span>
            </div>

            <div className="profile-grid">
              <label>
                <span>Researcher name</span>
                <input
                  placeholder="Jane Doe"
                  value={workspace.profile.name}
                  onChange={(e) => workspace.setProfile({ name: e.target.value })}
                />
              </label>
              <label>
                <span>DBLP profile URL</span>
                <input
                  placeholder="https://dblp.org/pid/..."
                  value={workspace.profile.dblpUrl}
                  onChange={(e) => workspace.setProfile({ dblpUrl: e.target.value })}
                />
              </label>
              <label>
                <span>Google Scholar profile URL</span>
                <input
                  placeholder="https://scholar.google.com/citations?user=..."
                  value={workspace.profile.scholarUrl}
                  onChange={(e) => workspace.setProfile({ scholarUrl: e.target.value })}
                />
              </label>
            </div>

            <div style={{ marginTop: "1rem", display: "flex", gap: "0.75rem", alignItems: "center" }}>
              <button
                className="primary-action"
                disabled={!workspace.profile.dblpUrl || workspace.collectionStatus === "collecting"}
                onClick={handleCollectDblp}
              >
                {workspace.collectionStatus === "collecting" ? (
                  <>
                    <Loader2 size={16} className="spin" /> Collecting…
                  </>
                ) : (
                  "Collect from DBLP"
                )}
              </button>
              {workspace.collectionStatus === "done" && (
                <span style={{ color: "var(--green, #22c55e)", fontWeight: 600 }}>
                  <CheckCircle2 size={16} style={{ verticalAlign: "middle" }} />{" "}
                  {workspace.publications.length} publications collected
                </span>
              )}
              {workspace.collectionStatus === "error" && workspace.error && (
                <span style={{ color: "var(--red, #ef4444)" }}>
                  <AlertTriangle size={16} style={{ verticalAlign: "middle" }} /> {workspace.error}
                </span>
              )}
            </div>
          </section>

          <section className="process-grid" aria-label="Collection process">
            {stages.map((stage) => {
              const status = workspace.stages[stage.id];
              return (
                <article className={`stage-card ${status}`} key={stage.label}>
                  <div className="stage-topline">
                    <span>{stage.label}</span>
                    {(status === "ready" || status === "complete") && <CheckCircle2 size={18} />}
                  </div>
                  <p>{stage.detail}</p>
                </article>
              );
            })}
          </section>

          <section className="lower-grid">
            <article className="review-panel">
              <div className="panel-heading compact">
                <h2>Review Queues</h2>
                <button className="secondary-action small">Open workbook</button>
              </div>
              <div className="queue-list">
                {[
                  { label: "Missing PDFs", count: missingPdfCount, icon: Upload },
                  { label: "Metadata Conflicts", count: openIssueCount, icon: AlertTriangle },
                  { label: "Keyword Review", count: workspace.publications.filter((p) => p.keywords.length === 0).length, icon: BookOpen },
                  { label: "Citation Edges", count: workspace.citationEdges.length, icon: Network },
                ].map((item) => {
                  const Icon = item.icon;
                  return (
                    <div className="queue-row" key={item.label}>
                      <Icon size={20} />
                      <span>{item.label}</span>
                      <strong>{item.count}</strong>
                    </div>
                  );
                })}
              </div>
            </article>

            <article className="package-panel">
              <div className="panel-heading compact">
                <h2>Package Contract</h2>
                <span className="status-pill good">schema 1.0.0</span>
              </div>
              <ul>
                <li>
                  <code>publications.xlsx</code>
                </li>
                <li>
                  <code>researcher_dataset.json</code>
                </li>
                <li>
                  <code>citation_graph.json</code>
                </li>
                <li>
                  <code>manifest.json</code>
                </li>
                <li>
                  <code>pdfs/</code>, <code>bibtex/</code>, <code>abstracts/</code>
                </li>
              </ul>
            </article>
          </section>
        </section>
      </main>
    </WorkspaceContext.Provider>
  );
}
