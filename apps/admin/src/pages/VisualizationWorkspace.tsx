import { useEffect, useState } from "react";
import { AlertTriangle, Loader2 } from "lucide-react";
import { Link } from "react-router-dom";
import type { VisualizationData } from "@research-vis/schema";

import { loadVisualizationData } from "../features/visualization/dataSource";
import { FolderPicker } from "../features/visualization/FolderPicker";
import { choosePdfFolder, downloadSourceFile } from "../features/visualization/folder";
import { findWorkbook, workbookFilename, type WorkbookSource } from "../features/visualization/workbook";
import { WorkspaceVisualizer } from "../features/visualization/WorkspaceVisualizer";
import type { MapAppearance } from "../features/visualization/reference/map.js";
import { MapExportDialog } from "../features/visualization/MapExportDialog";

type LoadResult = {
  source: WorkbookSource;
  data: VisualizationData;
  exportData: VisualizationData;
  pdfReferences: ReadonlyMap<number, string>;
  missingPdfIds: ReadonlySet<number>;
  requestPdfs: (index: number) => Promise<(string | undefined)[]>;
} | { source: WorkbookSource; error: string };

export function VisualizationWorkspace({ importEnabled, source, researcher, onOpen }: {
  importEnabled: boolean;
  source?: WorkbookSource;
  researcher: string;
  onOpen: (source: WorkbookSource) => void;
}) {
  const [appearance, setAppearance] = useState<MapAppearance>();
  const [result, setResult] = useState<LoadResult>();
  const [pickerError, setPickerError] = useState<string>();
  const current = source && result?.source === source ? result : undefined;

  useEffect(() => {
    // Keep the workbook controls in view when arriving from the bottom of Data import.
    document.documentElement.scrollTop = 0;
    if (!source) return;
    const controller = new AbortController();
    loadVisualizationData(source, controller.signal)
      .then(({ missingPdfIds, pdfReferences, resolvePdfs, ...data }) => {
        if (controller.signal.aborted) return;
        async function requestPdfs(index: number) {
          const folder = await choosePdfFolder();
          const resolved = resolvePdfs(folder);
          if (!resolved.publications[index].files.pdf) {
            throw new Error("PDF not found. Choose the folder containing the workbook and its PDFs.");
          }
          // Keep the live map mounted so selection, zoom and filters survive the picker.
          setResult(previous => previous && previous.source === source && "data" in previous
            ? { ...previous, exportData: resolved } : previous);
          return resolved.publications.map(paper => paper.files.pdf);
        }
        setResult({ source, data, exportData: data, missingPdfIds, pdfReferences, requestPdfs });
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

  function openFile(file: File) {
    open({ file, folder: { name: file.name, files: new Map() } });
  }

  if (!source) {
    return (
      <main className="empty-visualization">
        <h1>Open a publication workbook</h1>
        <div className="workbook-actions">
          <FolderPicker onWorkbook={openFile} />
          {importEnabled && <Link to="/import">Prepare a new workbook</Link>}
        </div>
      </main>
    );
  }

  return (
    <>
      <div className="visualization-source">
        <FolderPicker sourceName={source.file.name} onWorkbook={openFile}
          onFolder={(folder) => {
            const file = folder.files.get(source.file.name) ?? findWorkbook(folder, researcher);
            if (file) open({ file, folder });
            else setPickerError(researcher.trim()
              ? "Could not find " + workbookFilename(researcher) + " in the selected folder. You can choose an Excel file directly."
              : "Choose an Excel file directly, or save the researcher name to find the workbook by name.");
          }} />
        {current && "data" in current && <button type="button" className="secondary-action"
          onClick={() => downloadSourceFile(source.file.name, source.file)}>Download workbook</button>}
        {current && "data" in current && current.data.publications.length > 0 &&
          <MapExportDialog data={current.exportData} pdfReferences={current.pdfReferences} appearance={appearance} />}
      </div>
      {pickerError && <div className="workspace-state" role="alert"><AlertTriangle /> {pickerError}</div>}
      {!current ? (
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
        <WorkspaceVisualizer {...current.data} onAppearanceChange={setAppearance}
          missingPdfIds={current.missingPdfIds} requestPdfs={current.requestPdfs} />
      )}
    </>
  );
}
