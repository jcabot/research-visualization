import { useEffect, useState } from "react";
import { AlertTriangle, Loader2 } from "lucide-react";
import { Link } from "react-router-dom";
import type { VisualizationData } from "@research-vis/schema";

import { loadVisualizationData } from "../features/visualization/dataSource";
import { FolderPicker } from "../features/visualization/FolderPicker";
import { downloadSourceFile } from "../features/visualization/folder";
import { findWorkbook, workbookFilename, type WorkbookSource } from "../features/visualization/workbook";
import { WorkspaceVisualizer } from "../features/visualization/WorkspaceVisualizer";
import { MapExportDialog } from "../features/visualization/MapExportDialog";

type LoadResult = { source: WorkbookSource; data: VisualizationData } | { source: WorkbookSource; error: string };

export function VisualizationWorkspace({ importEnabled, source, researcher, onOpen }: {
  importEnabled: boolean;
  source?: WorkbookSource;
  researcher: string;
  onOpen: (source: WorkbookSource) => void;
}) {
  const [result, setResult] = useState<LoadResult>();
  const [pickerError, setPickerError] = useState<string>();
  const current = source && result?.source === source ? result : undefined;

  useEffect(() => {
    if (!source) return;
    const controller = new AbortController();
    loadVisualizationData(source, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setResult({ source, data });
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setResult({ source, error: error instanceof Error ? error.message : "Could not open the workbook." });
        }
      });
    return () => controller.abort();
  }, [source]);

  function open(workbook: WorkbookSource) {
    setPickerError(undefined);
    onOpen(workbook);
  }

  return (
    <>
      <div className="visualization-source">
        <FolderPicker sourceName={source?.file.name}
          onWorkbook={(file) => open({ file, folder: { name: file.name, files: new Map() } })}
          onFolder={(folder) => {
            const file = findWorkbook(folder, researcher);
            if (file) open({ file, folder });
            else setPickerError(researcher.trim()
              ? "Could not find " + workbookFilename(researcher) + " in the selected folder. You can choose an Excel file directly."
              : "Choose an Excel file directly, or save the researcher name to find the workbook by name.");
          }} />
        {source && current && "data" in current && <button type="button" className="secondary-action"
          onClick={() => downloadSourceFile(source.file.name, source.file)}>Download workbook</button>}
        {current && "data" in current && current.data.publications.length > 0 && <MapExportDialog data={current.data} />}
      </div>
      {pickerError && <div className="workspace-state" role="alert"><AlertTriangle /> {pickerError}</div>}
      {!source ? (
        <main className="empty-visualization">
          <h1>Open a publication workbook</h1>
          <p>Choose an Excel file, or choose a folder to open the researcher’s workbook and its PDFs.</p>
          {importEnabled && <Link to="/import">Go to Data import to prepare a workbook</Link>}
        </main>
      ) : !current ? (
        <main className="workspace-state"><Loader2 className="spin" /> Reading workbook…</main>
      ) : "error" in current ? (
        <main className="workspace-state" role="alert"><AlertTriangle /> {current.error}{" "}
          {importEnabled && <Link to="/import">Go to Data import</Link>}
        </main>
      ) : current.data.publications.length === 0 ? (
        <main className="empty-visualization">
          <h1>No publications in this workbook</h1>
          {importEnabled && <Link to="/import">Go to Data import to add publications</Link>}
        </main>
      ) : (
        <WorkspaceVisualizer {...current.data} />
      )}
    </>
  );
}
