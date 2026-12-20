import { useMemo, useRef, useState } from "react";
import { Download, X } from "lucide-react";
import type { VisualizationData } from "@research-vis/schema";
import { downloadSourceFile } from "./folder";
import type { MapAppearance } from "./reference/map.js";
import { exportMap } from "./mapExport";
import { hostedFolder, pdfSources, type PdfMode, type PdfReferences } from "./pdfExport";

export function MapExportDialog({ data, appearance, pdfReferences }: {
  data: VisualizationData;
  appearance?: MapAppearance;
  pdfReferences: PdfReferences;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [mode, setMode] = useState<PdfMode>("none");
  const [folder, setFolder] = useState("");
  const [progress, setProgress] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const sources = useMemo(() => pdfSources(data, pdfReferences), [data, pdfReferences]);
  const base = hostedFolder(folder);
  const sample = sources.hosted.values().next().value;
  const zip = mode === "local" || mode === "server";

  function chooseMode(next: PdfMode) {
    setMode(next);
    setError("");
    setProgress("");
  }

  async function download() {
    setBusy(true);
    setError("");
    setProgress("");
    try {
      const file = await exportMap(data, { mode, references: pdfReferences, folder }, appearance,
        (processed, total, included) => setProgress(processed < total
          ? `Checking PDF ${processed} of ${total}…`
          : `${included} of ${total} PDF files included.`));
      downloadSourceFile(file.name, file);
    } catch (reason) {
      setProgress("");
      setError(reason instanceof Error ? reason.message : "Export failed. Try again without PDFs.");
    } finally {
      setBusy(false);
    }
  }

  return <>
    <button className="primary-action" type="button" onClick={() => dialog.current?.showModal()}>
      <Download size={17} /> Export interactive map
    </button>
    <dialog className="map-export" ref={dialog} aria-labelledby="export-heading"
      onClose={() => { chooseMode("none"); setFolder(""); }}>
      <header>
        <h2 id="export-heading">Export interactive map</h2>
        <button type="button" aria-label="Close export" onClick={() => dialog.current?.close()}><X size={20} /></button>
      </header>
      <p>Download a standalone HTML map of all {data.publications.length} publications. Open it in a browser to search, filter and explore internal links without the workbook.</p>
      <section>
        <fieldset className="pdf-choice" disabled={busy}>
          <legend>Linked PDFs</legend>
          <label><input type="radio" name="pdf-source" checked={mode === "none"} onChange={() => chooseMode("none")} />
            Map only</label>
          <label><input type="radio" name="pdf-source" checked={mode === "local"} disabled={!sources.local.size}
            onChange={() => chooseMode("local")} />Bundle PDFs from the selected folder ({sources.local.size})</label>
          <label><input type="radio" name="pdf-source" checked={mode === "server"} disabled={!sources.server.size}
            onChange={() => chooseMode("server")} />Bundle PDFs from this server</label>
          <label><input type="radio" name="pdf-source" checked={mode === "hosted"} disabled={!sources.hosted.size}
            onChange={() => chooseMode("hosted")} />Link to a GitHub or web folder</label>
        </fieldset>
        {mode === "none" && <p>{!sources.local.size && sources.hosted.size
          ? "To bundle local files, open the workbook’s folder with Choose folder for PDFs."
          : "The HTML file works on its own without PDF files or links."}</p>}
        {mode === "server" && <p>Check {sources.server.size} workbook links on this server and include only available PDFs.
          {sources.server.size > 0 && <> Example path <code>{sources.server.values().next().value}</code></>}</p>}
        {zip && <p>Anyone with the ZIP can read the included files. Only share PDFs you have permission to publish.</p>}
        {mode === "hosted" && <>
          <label htmlFor="pdf-folder">GitHub repository or PDF folder URL</label>
          <input id="pdf-folder" type="url" disabled={busy} value={folder}
            placeholder="https://github.com/owner/repo/tree/main/pdfs"
            onChange={event => { setFolder(event.target.value); setError(""); }} />
          <p>A GitHub repository URL uses <code>main/pdfs</code>. For another branch or directory, paste the exact GitHub folder URL. You can also use an HTTPS folder with matching filenames.</p>
          {folder && !base && <p role="alert" className="form-error">Enter a public HTTPS repository or folder URL without credentials, query parameters or a fragment.</p>}
          {base && sample && <p>{sources.hosted.size} {sources.hosted.size === 1 ? "PDF link" : "PDF links"}. <a href={base + sample}
            target="_blank" rel="noopener noreferrer">Test the first PDF</a></p>}
        </>}
        <button className="primary-action" type="button" disabled={busy || (mode === "hosted" && !base)} onClick={download}>
          <Download size={16} /> {busy ? "Preparing download…" : zip ? "Download ZIP" : "Download HTML"}
        </button>
        {progress && <p role="status">{progress}</p>}
        {error && <p role="alert" className="form-error">{error}</p>}
      </section>
    </dialog>
  </>;
}
