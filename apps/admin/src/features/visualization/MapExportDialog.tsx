import { useRef, useState } from "react";
import { CodeXml, Copy, Download, X } from "lucide-react";
import type { VisualizationData } from "@research-vis/schema";
import { downloadSourceFile } from "./folder";
import { embedCode, exportMap, linkedPdfUrls, mapFilename } from "./mapExport";

export function MapExportDialog({ data }: { data: VisualizationData }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const snippet = useRef<HTMLTextAreaElement>(null);
  const [includePdfs, setIncludePdfs] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [address, setAddress] = useState("");
  const [copyStatus, setCopyStatus] = useState("");
  const count = linkedPdfUrls(data).size;
  const code = embedCode(address);

  async function download() {
    setBusy(true);
    setError("");
    try {
      const file = await exportMap(data, includePdfs);
      downloadSourceFile(file.name, file);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Export failed. Try again without PDFs.");
    } finally {
      setBusy(false);
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopyStatus("Embed code copied.");
    } catch {
      snippet.current?.select();
      setCopyStatus("Copy the selected code with your keyboard.");
    }
  }

  return <>
    <button className="primary-action" type="button" onClick={() => dialog.current?.showModal()}>
      <CodeXml size={17} /> Export for WordPress
    </button>
    <dialog className="map-export" ref={dialog} aria-labelledby="export-heading"
      onClose={() => { setIncludePdfs(false); setError(""); setCopyStatus(""); }}>
      <header>
        <h2 id="export-heading">Export for WordPress</h2>
        <button type="button" aria-label="Close export" onClick={() => dialog.current?.close()}><X size={20} /></button>
      </header>
      <p>Share an interactive map of all {data.publications.length} publications. Visitors can search, filter and explore citations without the workbook.</p>
      <section>
        <h3>1. Download the map</h3>
        <label className="pdf-choice">
          <input type="checkbox" checked={includePdfs} disabled={!count || busy}
            onChange={event => { setIncludePdfs(event.target.checked); setError(""); }} />
          Include linked PDFs ({count})
        </label>
        <p>{!count ? "No linked PDFs are accessible. Choose the dataset folder to include local files."
          : includePdfs ? "Anyone who can reach the files can download them. Only include PDFs you have permission to share."
          : "The HTML file works on its own and contains no PDF files."}</p>
        <button className="primary-action" type="button" disabled={busy} onClick={download}>
          <Download size={16} /> {busy ? "Preparing download…" : includePdfs ? "Download ZIP" : "Download HTML"}
        </button>
        {error && <p role="alert" className="form-error">{error}</p>}
      </section>
      <section>
        <h3>2. Host the map</h3>
        <p>{includePdfs ? "Unzip the download. Upload research-map.html and its pdfs/ folder together"
          : "Upload research-map.html"} to your web host. Open the public HTTPS address to check the map.</p>
        <label htmlFor="map-address">Public map URL</label>
        <input id="map-address" type="url" placeholder={`https://example.org/${mapFilename}`} value={address}
          onChange={event => { setAddress(event.target.value); setCopyStatus(""); }} />
        {address && !code && <p className="form-error">Enter the full HTTPS address of the hosted HTML file.</p>}
      </section>
      <section>
        <h3>3. Embed in WordPress</h3>
        <p>Paste the code into a Custom HTML block. If your site removes iframes, link directly to the map instead.</p>
        {code && <textarea ref={snippet} aria-label="Embed code" readOnly rows={4} value={code} onFocus={event => event.target.select()} />}
        <button className="secondary-action" type="button" disabled={!code} onClick={copy}><Copy size={16} /> Copy embed code</button>
        <span role="status">{copyStatus}</span>
      </section>
    </dialog>
  </>;
}
