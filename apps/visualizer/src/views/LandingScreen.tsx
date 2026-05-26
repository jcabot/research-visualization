import { BookOpen, FolderOpen } from "lucide-react";

const supportsFileSystemAccess = "showDirectoryPicker" in window;

export function LandingScreen({
  onLoadSample,
  onOpenFolder,
  loading,
}: {
  onLoadSample: () => void;
  onOpenFolder: () => void;
  loading: boolean;
}) {
  return (
    <main className="landing-screen">
      <div className="landing-card">
        <p className="eyebrow">Research Visualizer</p>
        <h1 className="landing-title">Explore a research corpus</h1>
        <p className="landing-copy">
          Load a visualization package to interactively explore publications,
          keywords, funding, and citation dependencies.
        </p>

        <div className="landing-actions">
          <button
            className="landing-option"
            onClick={onLoadSample}
            disabled={loading}
          >
            <div className="landing-option-icon sample">
              <BookOpen size={28} />
            </div>
            <strong>Load Sample Package</strong>
            <span>Try the built-in demo dataset</span>
          </button>

          {supportsFileSystemAccess ? (
            <button
              className="landing-option"
              onClick={onOpenFolder}
              disabled={loading}
            >
              <div className="landing-option-icon folder">
                <FolderOpen size={28} />
              </div>
              <strong>Open Package Folder</strong>
              <span>Select a folder with manifest, dataset &amp; graph</span>
            </button>
          ) : (
            <div className="landing-option disabled" aria-disabled="true">
              <div className="landing-option-icon folder">
                <FolderOpen size={28} />
              </div>
              <strong>Open Package Folder</strong>
              <span>Requires Chrome or Edge</span>
            </div>
          )}
        </div>

        {loading && <p className="landing-loading">Loading package…</p>}
      </div>
    </main>
  );
}
