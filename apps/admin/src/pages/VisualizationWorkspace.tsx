import { useEffect, useState } from "react";
import { AlertTriangle, Loader2 } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import type { VisualizationData } from "@research-vis/schema";

import { loadVisualizationData, type VisualizationSource } from "../features/visualization/dataSource";
import { WorkspaceVisualizer } from "../features/visualization/WorkspaceVisualizer";

type LoadResult = {
  source: VisualizationSource;
  data: VisualizationData;
} | {
  source: VisualizationSource;
  error: string;
};

export function VisualizationWorkspace({ importEnabled }: { importEnabled: boolean }) {
  const [params, setParams] = useSearchParams();
  const [localSource, setLocalSource] = useState<File | File[] | null>(null);
  const datasetUrl = params.get("data");
  const source = localSource ?? datasetUrl ?? "/api/dataset";
  const [result, setResult] = useState<LoadResult>();
  const current = result?.source === source ? result : undefined;

  useEffect(() => {
    const controller = new AbortController();
    loadVisualizationData(source, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setResult({ source, data });
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          const message = error instanceof SyntaxError ? "The dataset is not valid JSON."
            : error instanceof Error ? error.message : "Could not load the dataset.";
          setResult({ source, error: message });
        }
      });
    return () => controller.abort();
  }, [source]);

  function useImportedData() {
    setLocalSource(null);
    setParams((previous) => {
      const next = new URLSearchParams(previous);
      next.delete("data");
      return next;
    });
  }

  return (
    <>
      <div className="visualization-source">
        <label>
          Open a dataset JSON file
          <input type="file" accept=".json,application/json" onChange={(event) => {
            const selected = event.currentTarget.files?.[0];
            if (selected) setLocalSource(selected);
            event.currentTarget.value = "";
          }} />
        </label>
        <label>
          Open a data folder with PDFs
          <input type="file" {...{ webkitdirectory: "" }} onChange={(event) => {
            const selected = Array.from(event.currentTarget.files ?? []);
            if (selected.length) setLocalSource(selected);
            event.currentTarget.value = "";
          }} />
        </label>
        {(localSource || datasetUrl !== null) && (
          <>
            <span>{Array.isArray(localSource)
              ? localSource[0]?.webkitRelativePath.split("/")[0]
              : localSource?.name ?? "Dataset from URL"}</span>
            <button type="button" className="secondary-action" onClick={useImportedData}>Use imported data</button>
          </>
        )}
      </div>
      {!current ? (
        <main className="workspace-state"><Loader2 className="spin" /> Loading visualization…</main>
      ) : "error" in current ? (
        <main className="workspace-state" role="alert"><AlertTriangle /> {current.error}</main>
      ) : current.data.publications.length === 0 ? (
        <main className="empty-visualization">
          <h1>No publications to visualize</h1>
          <p>{importEnabled && source === "/api/dataset"
            ? <>Import a BibTeX file in <Link to="/import">Data import</Link> or open a dataset above.</>
            : "Open a dataset with publications."}</p>
        </main>
      ) : (
        <WorkspaceVisualizer {...current.data} />
      )}
    </>
  );
}
