import { useEffect, useRef, useState, type ReactNode } from "react";
import { isValidOrcid, isValidScholarProfileUrl, readPdfWebsites, removeBibliographyEntry, scanBibliography, usablePdfWebsites, type BibliographyEntry, type ResearcherProfile } from "@research-vis/schema";

import { api } from "../../api/client";
import { useWorkspaceData } from "../../workspace/WorkspaceDataContext";
import { FolderPicker } from "./FolderPicker";
import { toMapPapers } from "./mapData";
import {
  analyzeFolder, inspectFolder, inspectFolderPdfs, readDirectory, recoveredPdfPath,
  removeSourceFile, requestFolderWrite, saveSourceFile, withoutSourceFile, withSourceFile,
  type CitationMode, type DatasetFolder, type InspectedFolder
} from "./folder";
import { createPublicationWorkbook, updatePublicationWorkbook, type WorkbookSource } from "./workbook";

const bibName = "publications.bib";
type IdentityDraft = { name: string; orcid: string; scholarUrl: string; websites: string };
type Edit = Parameters<typeof updatePublicationWorkbook>[2];
type Progress = Awaited<ReturnType<typeof inspectFolderPdfs>>;
type Result = WorkbookSource & { publications: number; citations: number; reused: number; extracted: number; prepared: boolean };

export function PublicationMapImportPanel({ selection, onSelect, onVisualize }: {
  selection?: InspectedFolder;
  onSelect: (selection: InspectedFolder | undefined) => void;
  onVisualize: (dataset: WorkbookSource) => void;
}) {
  const { workspace, setWorkspace } = useWorkspaceData();
  const [identityDraft, setIdentityDraft] = useState<IdentityDraft>();
  const [result, setResult] = useState<Result>();
  const [working, setWorking] = useState<string>();
  const [message, setMessage] = useState<string>();
  const [error, setError] = useState<string>();
  const [checks, setChecks] = useState<{ selection: InspectedFolder; bibliography: string; progress: Progress }>();
  const pending = useRef<AbortController | null>(null);
  const triedBibliography = useRef<string | undefined>(undefined);
  const multipleWorkbooks = Boolean(selection && selection.workbooks.length > 1);
  const ready = Boolean(selection && !multipleWorkbooks);
  const researcher = selection?.inspection?.researcher ?? workspace.profile.name;
  const savedOrcid = selection?.inspection?.orcid ?? workspace.profile.orcid;
  const savedScholar = selection?.inspection?.scholarUrl ?? workspace.profile.scholarUrl;
  const savedWebsites = selection?.inspection?.websites ?? "";
  const identity = identityDraft ?? { name: researcher, orcid: savedOrcid, scholarUrl: savedScholar, websites: savedWebsites };
  const identityErrors = {
    orcid: isValidOrcid(identity.orcid) ? null : "Enter a valid ORCID (0000-0000-0000-000X) or leave it empty.",
    scholarUrl: isValidScholarProfileUrl(identity.scholarUrl)
      ? null
      : "Enter a Google Scholar profile URL (scholar.google…/citations?user=…) or leave it empty.",
    websites: readPdfWebsites(identity.websites).error
  };
  const bibliography = selection?.bibliography ?? (selection?.current
    ? toMapPapers(selection.current.data).map((paper) => paper.bibtex).join("\n") : "");
  const papers = new Map(selection?.current?.data.publications.flatMap((paper) =>
    paper.bibtex_key ? [[paper.bibtex_key, paper] as const] : []));
  const entries = scanBibliography(bibliography);
  const finished = checks?.selection === selection && checks?.bibliography === bibliography ? checks.progress : undefined;
  const linked = finished?.linked.size ?? 0;
  const analyzed = finished?.analyzed.size ?? 0;
  const priorAnalysis = selection?.current?.data.pdfAnalysis;
  const existingLinks = selection?.inspection?.citationCount ?? 0;
  const citationStatus = !ready || !entries.length ? "Waiting for publications"
    : !finished ? "Checking PDFs"
    : priorAnalysis
      ? linked && analyzed === linked && !selection?.bibliography ? "All available PDFs analyzed"
        : analyzed ? analyzed + " of " + linked + " available PDFs analyzed" : "Analysis needed"
      : existingLinks ? "Existing citation links" : "Not analyzed";

  useEffect(() => () => pending.current?.abort(), []);
  useEffect(() => {
    if (!selection || !ready) return;
    let cancelled = false;
    const keys = scanBibliography(bibliography).map((entry) => entry.key);
    inspectFolderPdfs(selection, keys).then((progress) => {
      if (!cancelled) setChecks({ selection, bibliography, progress });
    }).catch(() => {
      if (!cancelled) setError("Could not check the PDFs in the selected folder.");
    });
    return () => { cancelled = true; };
  }, [selection, ready, bibliography]);

  useEffect(() => {
    if (!selection || selection.workbooks.length > 1) return;
    const pendingBib = selection.bibliography;
    const needsFile = !selection.workbook;
    const needsRows = Boolean(pendingBib && scanBibliography(pendingBib).length);
    if (!needsFile && !needsRows) return;
    if (needsRows && triedBibliography.current === pendingBib) return;
    if (needsRows && pendingBib) triedBibliography.current = pendingBib;
    const snapshot = selection;
    void perform(needsFile ? "Creating workbook" : "Updating workbook", async (signal) => {
      let current = snapshot;
      if (!current.workbook) {
        const name = workspace.profile.name.trim();
        const file = await updatePublicationWorkbook(undefined, name, {
          action: "researcher", name, orcid: workspace.profile.orcid, scholarUrl: workspace.profile.scholarUrl, websites: ""
        });
        signal.throwIfAborted();
        const folder = await writeFiles(current.folder, [file]);
        const inspected = await inspectFolder(folder);
        current = { ...inspected, bibliography: inspected.bibliography ?? snapshot.bibliography };
        setMessage("Created " + file.name + " in the selected folder.");
      }
      if (current.bibliography && scanBibliography(current.bibliography).length) {
        const stored = await storeWorkbook(current, "prepare", current.bibliography, signal);
        current = { ...stored.next, bibliography: undefined };
        setResult({
          folder: stored.folder, file: stored.file, publications: stored.analyzed.publications.length,
          citations: stored.analyzed.citationEdges.length, reused: stored.analyzed.pdfAnalysis?.reused ?? 0,
          extracted: stored.analyzed.pdfAnalysis?.extracted ?? 0, prepared: true
        });
        setMessage("Saved " + stored.analyzed.publications.length + " publications in " + stored.file.name + ".");
      }
      onSelect(current);
    });
  }, [selection]);

  async function perform(label: string, task: (signal: AbortSignal) => Promise<void>) {
    if (pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    setWorking(label);
    setMessage(undefined);
    setError(undefined);
    try {
      await task(controller.signal);
    } catch (caught) {
      if (!controller.signal.aborted) setError(caught instanceof Error ? caught.message : "Could not complete " + label.toLowerCase() + ".");
    } finally {
      pending.current = null;
      if (!controller.signal.aborted) setWorking(undefined);
    }
  }

  function resetChoice(next?: InspectedFolder) {
    triedBibliography.current = undefined;
    setIdentityDraft(undefined);
    setMessage(undefined);
    setError(undefined);
    setResult(undefined);
    onSelect(next);
  }

  async function writeFiles(folder: DatasetFolder, files: File[]) {
    if (!folder.handle) {
      throw new Error("This browser can't save files to a local folder. Open the import page in a browser with folder access, such as Chrome or Edge.");
    }
    if (!await requestFolderWrite(folder)) throw new Error("Allow edit access to the selected folder so changes can be saved there.");
    for (const file of files) {
      await saveSourceFile(folder, file.name, file);
      folder = withSourceFile(folder, file.name, file);
    }
    return folder;
  }

  async function clearStep(edit: Edit, prompt: string) {
    if (!selection || !window.confirm(prompt)) return;
    await perform("Clearing step", async () => {
      const workbook = await updatePublicationWorkbook(selection.workbook, researcher, edit);
      const clearedBib = edit.action === "clear-bibliography" ? new File([""], bibName, { type: "text/plain" }) : undefined;
      const folder = await writeFiles(selection.folder, clearedBib ? [workbook, clearedBib] : [workbook]);
      const next = await inspectFolder(folder);
      onSelect({ ...next, bibliography: clearedBib ? "" : selection.bibliography });
      setResult(undefined);
      if (edit.action === "researcher") setIdentityDraft({ name: "", orcid: "", scholarUrl: "", websites: "" });
      setMessage("Step cleared in the selected folder.");
    });
  }

  async function saveResearcher() {
    const name = identity.name.trim();
    const orcid = identity.orcid.trim();
    const scholarUrl = identity.scholarUrl.trim();
    const websites = readPdfWebsites(identity.websites);
    if (!selection?.workbook || !name || identityErrors.orcid || identityErrors.scholarUrl || identityErrors.websites) return;
    await perform("Saving researcher", async (signal) => {
      const previousName = selection.workbook?.name;
      const workbook = await updatePublicationWorkbook(selection.workbook, name, {
        action: "researcher", name, orcid, scholarUrl, websites: websites.websites.join("\n")
      });
      let folder = await writeFiles(selection.folder, [workbook]);
      if (previousName && previousName !== workbook.name) {
        await removeSourceFile(selection.folder, previousName);
        folder = withoutSourceFile(folder, previousName);
      }
      const profile = await api<{ profile: ResearcherProfile }>("/api/workspace/profile", {
        method: "PUT", body: { name, orcid, scholarUrl }, signal
      });
      setWorkspace((current) => ({ ...current, profile: profile.profile }));
      const next = await inspectFolder(folder);
      onSelect({ ...next, bibliography: selection.bibliography });
      setIdentityDraft(undefined);
      setResult(undefined);
      setMessage("Saved researcher to " + workbook.name + ".");
    });
  }

  async function storeWorkbook(current: InspectedFolder, mode: CitationMode, text: string, signal: AbortSignal) {
    const name = (current.inspection?.researcher || workspace.profile.name).trim();
    const folder = withSourceFile(current.folder, bibName, new File([text], bibName));
    const analyzed = await analyzeFolder(folder, mode, signal, current.workbook);
    signal.throwIfAborted();
    const file = await createPublicationWorkbook({
      ...analyzed,
      mapSettings: { ...current.current?.data.mapSettings, ...analyzed.mapSettings }
    }, name, { template: current.workbook, pdfLinksCleared: current.inspection?.pdfLinksCleared });
    signal.throwIfAborted();
    const saved = await writeFiles(folder, [file]);
    return { next: await inspectFolder(saved), file, analyzed, folder: saved };
  }

  async function updateBibliography(read: () => Promise<string> | string, incremental = false, allowEmpty = false) {
    if (!selection) return;
    await perform("Saving BibTeX", async () => {
      let text = await read();
      const incoming = scanBibliography(text);
      if ((!allowEmpty && !incoming.length) || new Set(incoming.map(({ key }) => key)).size !== incoming.length) {
        throw new Error("Choose a BibTeX file with valid entries and unique publication keys.");
      }
      if (incremental) {
        const present = new Set(entries.map(({ key }) => key));
        const additions = incoming.filter(({ key }) => !present.has(key));
        if (!additions.length) {
          setMessage("All entries in that file are already in the publication list.");
          return;
        }
        for (const entry of incoming.filter(({ key }) => present.has(key)).reverse()) {
          text = text.slice(0, entry.start) + text.slice(entry.end);
        }
        text = bibliography.trimEnd() + "\n\n" + text;
      }
      const file = new File([text], bibName, { type: "text/plain" });
      const folder = await writeFiles(selection.folder, [file]);
      onSelect({ ...selection, folder, bibliography: text, missing: [] });
      setResult(undefined);
      setMessage("Saved publications.bib.");
    });
  }

  async function attachPdf(entry: BibliographyEntry, file: File) {
    if (!selection) return;
    await perform("Saving PDF", async () => {
      if (!await requestFolderWrite(selection.folder)) throw new Error("Allow folder write access to save the PDF.");
      if (!await isPdf(file)) throw new Error("Choose a valid PDF no larger than 25 MB.");
      const path = await recoveredPdfPath(entry.key);
      await saveSourceFile(selection.folder, path, file);
      let folder = withSourceFile(selection.folder, path, file);
      if (selection.workbook) {
        const workbook = await updatePublicationWorkbook(selection.workbook, researcher, { action: "link-pdf", key: entry.key, path });
        folder = await writeFiles(folder, [workbook]);
      }
      const next = await inspectFolder(folder);
      onSelect({ ...next, bibliography: selection.bibliography });
      setResult(undefined);
      setMessage("PDF saved. Run citation analysis to include it.");
    });
  }

  async function recoverPdfs() {
    if (!selection || !finished) return;
    await perform("Recovering missing PDFs", async (signal) => {
      let folder = selection.folder;
      if (!await requestFolderWrite(folder)) throw new Error("Allow folder write access to save recovered PDFs.");
      const discovered = new Map<string, string>();
      const orcid = selection.inspection?.orcid ?? "";
      const scholarUrl = selection.inspection?.scholarUrl ?? "";
      try {
        const found = await api<{ pdfs: { key: string; url: string }[] }>("/api/imports/pdf-candidates", {
          method: "POST",
          body: {
            orcid, scholarUrl,
            websites: usablePdfWebsites(selection.inspection?.websites ?? ""),
            works: entries.map((entry) => ({
              key: entry.key,
              title: papers.get(entry.key)?.title ?? entry.title,
              doi: entry.doi ?? papers.get(entry.key)?.doi,
              authors: papers.get(entry.key)?.authors ?? []
            }))
          },
          signal
        });
        for (const item of found.pdfs) discovered.set(item.key, item.url);
      } catch (caught) {
        signal.throwIfAborted();
        if (!(caught instanceof Error)) throw caught;
      }
      let recovered = 0;
      let unavailable = 0;
      for (const entry of entries) {
        signal.throwIfAborted();
        if (finished.linked.has(entry.key)) continue;
        const paper = papers.get(entry.key);
        let pdf: Blob;
        try {
          const url = new URL(entry.pdfUrl ?? paper?.sources.pdf ?? discovered.get(entry.key) ?? paper?.files.pdf ?? "");
          if (url.protocol !== "https:" || url.username || url.password) throw new Error("No public PDF URL");
          pdf = await api<Blob>("/api/imports/pdf", { method: "POST", body: { url: url.toString() }, signal });
          if (!await isPdf(pdf)) throw new Error("Invalid PDF");
        } catch {
          signal.throwIfAborted();
          unavailable++;
          continue;
        }
        const path = await recoveredPdfPath(entry.key);
        await saveSourceFile(folder, path, pdf);
        folder = withSourceFile(folder, path, new File([pdf], path.split("/").at(-1)!, { type: "application/pdf" }));
        onSelect({ ...selection, folder });
        recovered++;
      }
      if (recovered) setResult(undefined);
      setMessage("Recovered " + recovered + " PDFs. " + unavailable + " missing PDFs had no accessible direct link.");
    });
  }

  async function refreshPdfs() {
    if (!selection?.folder.handle) return;
    const handle = selection.folder.handle;
    await perform("Refreshing folder", async () => {
      onSelect(await inspectFolder(await readDirectory(handle)));
      setResult(undefined);
    });
  }

  async function useFolderPdfs() {
    if (!selection?.workbook) return;
    await perform("Restoring PDF discovery", async () => {
      const file = await updatePublicationWorkbook(selection.workbook, researcher, { action: "discover-pdfs" });
      const folder = await writeFiles(selection.folder, [file]);
      const next = await inspectFolder(folder);
      onSelect({ ...next, bibliography: selection.bibliography });
      setMessage("PDFs matching publication keys can be linked again.");
    });
  }

  async function runAnalysis(mode: Exclude<CitationMode, "prepare">) {
    if (!selection || !researcher.trim() || !entries.length) return;
    await perform("Analyzing PDFs", async (signal) => {
      const stored = await storeWorkbook(selection, mode, bibliography, signal);
      onSelect({ ...stored.next, bibliography: undefined });
      setResult({
        folder: stored.folder, file: stored.file, publications: stored.analyzed.publications.length,
        citations: stored.analyzed.citationEdges.length, reused: stored.analyzed.pdfAnalysis?.reused ?? 0,
        extracted: stored.analyzed.pdfAnalysis?.extracted ?? 0, prepared: false
      });
      setMessage("Saved citation results in " + stored.file.name + ".");
    });
  }

  return (
    <>
      <header className="hero"><div><h1>Import publications</h1><p>Choose a folder to resume from its workbook or start a new one.</p></div></header>
      {working && <p role="status" className="form-success">{working}…</p>}
      {message && <p className="form-success" role="status">{message}</p>}
      {error && <p className="form-error" role="alert">{error}</p>}
      <ol className="import-steps">
        <ImportStep title="Choose the local folder" status={multipleWorkbooks ? "Multiple workbooks" : selection ? "Selected" : "Not selected"}>
          <div className="profile-actions">
            <FolderPicker sourceName={selection?.folder.name} disabled={Boolean(working)} writable onSelect={resetChoice} />
            {selection && <button type="button" className="secondary-action" disabled={Boolean(working)} onClick={() => resetChoice()}>Clear folder selection</button>}
          </div>
          {multipleWorkbooks && <p className="form-error" role="alert">
            Only one Excel metadata file can exist per folder. Move the extra workbooks out of this folder and select it again.
          </p>}
          {selection?.workbook && <p>Workbook: <strong>{selection.workbook.name}</strong></p>}
          {selection?.workbookError && <p>{selection.workbookError}</p>}
        </ImportStep>

        <ImportStep title="Identify the researcher" status={!ready ? "Waiting for a valid folder" : !selection?.workbook ? "Creating workbook" : researcher ? "Identified" : "Name needed"}>
          {ready && selection?.workbook && <form onSubmit={(event) => { event.preventDefault(); void saveResearcher(); }}>
            <label>
              <span>Researcher name</span>
              <input value={identity.name} disabled={Boolean(working)}
                onChange={(event) => setIdentityDraft({ ...identity, name: event.target.value })} />
            </label>
            <label>
              <span>ORCID (optional)</span>
              <input placeholder="0000-0002-1825-0097" value={identity.orcid} aria-invalid={Boolean(identityErrors.orcid)}
                disabled={Boolean(working)} onChange={(event) => setIdentityDraft({ ...identity, orcid: event.target.value })} />
              {identityErrors.orcid && <span className="field-error">{identityErrors.orcid}</span>}
            </label>
            <label>
              <span>Google Scholar profile (optional)</span>
              <input placeholder="https://scholar.google.com/citations?user=..." value={identity.scholarUrl}
                aria-invalid={Boolean(identityErrors.scholarUrl)} disabled={Boolean(working)}
                onChange={(event) => setIdentityDraft({ ...identity, scholarUrl: event.target.value })} />
              {identityErrors.scholarUrl && <span className="field-error">{identityErrors.scholarUrl}</span>}
            </label>
            <label>
              <span>Websites (optional)</span>
              <textarea rows={4} placeholder={"https://example.com\nhttps://blog.example.com"} value={identity.websites}
                aria-invalid={Boolean(identityErrors.websites)} disabled={Boolean(working)}
                onChange={(event) => setIdentityDraft({ ...identity, websites: event.target.value })} />
              {identityErrors.websites && <span className="field-error">{identityErrors.websites}</span>}
            </label>
            <p>ORCID, Google Scholar, and websites are optional. Put one website address per line, up to 5. Recovery uses them to find an open PDF, including a file of the same name on those sites.</p>
            {selection.inspection?.researcher && <p>Read from the selected workbook.</p>}
            <div className="profile-actions">
              <button type="submit" className="primary-action" disabled={Boolean(working) || !identity.name.trim()
                || Boolean(identityErrors.orcid || identityErrors.scholarUrl || identityErrors.websites)}>Save researcher</button>
              {researcher && <button type="button" className="secondary-action" disabled={Boolean(working)}
                onClick={() => void clearStep({ action: "researcher", name: "", orcid: "", scholarUrl: "", websites: "" },
                  "Clear the researcher name, ORCID, Google Scholar profile, and websites in this folder’s workbook?")}>Clear researcher</button>}
            </div>
          </form>}
        </ImportStep>

        <ImportStep title="Provide a BibTeX file" status={!ready ? "Waiting for a valid folder"
          : entries.length ? entries.length + " publications"
          : selection?.inspection?.publicationCount ? "Workbook metadata found" : "BibTeX needed"}>
          {ready && selection && <>
            <p>{entries.length ? selection.bibliography !== undefined ? "Saving this list into the workbook." : "Publication list saved in the workbook."
              : "Choose a BibTeX file. Its publications are added to the workbook."}</p>
            <div className="profile-actions">
              <label>{entries.length ? "Replace BibTeX" : "Choose BibTeX"}
                <input type="file" accept=".bib,application/x-bibtex,text/plain" disabled={Boolean(working)} onChange={(event) => {
                  const file = event.currentTarget.files?.[0];
                  event.currentTarget.value = "";
                  if (file) void updateBibliography(() => file.text());
                }} />
              </label>
              {entries.length > 0 && <label>Add new BibTeX entries
                <input type="file" accept=".bib,application/x-bibtex,text/plain" disabled={Boolean(working)} onChange={(event) => {
                  const file = event.currentTarget.files?.[0];
                  event.currentTarget.value = "";
                  if (file) void updateBibliography(() => file.text(), true);
                }} />
              </label>}
            </div>
            {(entries.length > 0 || (selection.inspection?.publicationCount ?? 0) > 0) && <>
              <div className="profile-actions">
                <button type="button" className="secondary-action" disabled={Boolean(working)} onClick={() => void clearStep(
                  { action: "clear-bibliography" },
                  "Clear the publication list and citation results from the workbook and empty publications.bib? PDF files stay in the folder."
                )}>Clear publication list</button>
              </div>
              <details>
                <summary>Review publications</summary>
                <ul className="bibtex-publications">{entries.map((entry) => (
                  <li key={entry.start}>
                    <span>{papers.get(entry.key)?.title ?? entry.title}</span>
                    <button type="button" className="secondary-action small" aria-label={"Remove " + entry.title} disabled={Boolean(working)} onClick={() => {
                      if (window.confirm("Remove " + entry.title + " from publications.bib?")) {
                        void updateBibliography(() => removeBibliographyEntry(bibliography, entry.key), false, true);
                      }
                    }}>Remove</button>
                  </li>
                ))}</ul>
              </details>
            </>}
          </>}
        </ImportStep>

        <ImportStep title="Provide the PDFs" status={!entries.length ? "Waiting for publications" : !finished ? "Checking PDFs"
          : linked + " of " + entries.length + " PDFs linked"}>
          {ready && selection && entries.length > 0 && <>
            <p>Use PDFs in the folder, recover missing ones, or choose a replacement for an individual paper. Recovery uses a direct PDF link, then the saved ORCID or Google Scholar profile. It then checks the saved websites for a PDF with the same name, and searches arXiv for the same title and authors.</p>
            {!selection.folder.handle && <p>Add PDFs to the folder and reopen it to refresh the list.</p>}
            <div className="profile-actions">
              <button type="button" className="secondary-action" disabled={Boolean(working) || !finished || linked === entries.length || !selection.folder.handle || selection.inspection?.pdfLinksCleared}
                onClick={() => void recoverPdfs()}>Recover missing PDFs</button>
              {selection.folder.handle && <button type="button" className="secondary-action" disabled={Boolean(working)}
                onClick={() => void refreshPdfs()}>Refresh folder</button>}
              {selection.inspection?.pdfLinksCleared && <button type="button" className="secondary-action" disabled={Boolean(working)}
                onClick={() => void useFolderPdfs()}>Relink PDFs in folder</button>}
              {(linked > 0 || (selection.inspection?.pdfPaths.size ?? 0) > 0) && <button type="button" className="secondary-action" disabled={Boolean(working)} onClick={() => void clearStep(
                { action: "clear-pdfs" },
                "Clear all PDF links and citation results from the workbook? The PDF files stay in the folder."
              )}>Clear PDF links</button>}
            </div>
            {selection.folder.handle && <details>
              <summary>Attach or replace individual PDFs</summary>
              <ul className="bibtex-publications">{entries.map((entry) => (
                <li key={entry.start}>
                  <span>{papers.get(entry.key)?.title ?? entry.title}</span>
                  <label>{finished?.linked.has(entry.key) ? "Replace PDF" : "Attach PDF"}
                    <input type="file" accept=".pdf,application/pdf" disabled={Boolean(working) || Boolean(selection.inspection?.pdfLinksCleared && !papers.has(entry.key))} onChange={(event) => {
                      const file = event.currentTarget.files?.[0];
                      event.currentTarget.value = "";
                      if (file) void attachPdf(entry, file);
                    }} />
                  </label>
                </li>
              ))}</ul>
            </details>}
          </>}
        </ImportStep>

        <ImportStep title="Analyze the PDFs to calculate internal citations" status={citationStatus}>
          {ready && <>
            <p>Incremental analysis reuses references from unchanged PDFs and checks them against the current publication list.</p>
            <div className="profile-actions">
              <button type="button" className="primary-action" disabled={Boolean(working) || !linked || !researcher}
                onClick={() => void runAnalysis("pdf")}>{priorAnalysis || existingLinks ? "Recalculate all citations" : "Calculate internal citations"}</button>
              <button type="button" className="secondary-action" disabled={Boolean(working) || !linked || !researcher || !priorAnalysis?.sources.length}
                onClick={() => void runAnalysis("incremental")}>Analyze incrementally</button>
              {(priorAnalysis || existingLinks > 0) && <button type="button" className="secondary-action" disabled={Boolean(working)}
                onClick={() => void clearStep({ action: "clear-citations" }, "Clear all citation links and cached PDF analysis from the workbook?")}>Clear citation analysis</button>}
            </div>
          </>}
          {result && (
            <div className="map-analysis-result">
              <p role="status">{result.prepared ? result.publications + " publications prepared."
                : result.citations + " citation links. Read " + result.extracted + " PDFs and reused " + result.reused + " cached PDFs."}</p>
              <div className="profile-actions">
                <button type="button" className="primary-action" disabled={Boolean(working)} onClick={() => onVisualize(result)}>Open workbook in visualization</button>
              </div>
            </div>
          )}
        </ImportStep>
      </ol>
    </>
  );
}

function ImportStep({ title, status, children }: { title: string; status: string; children: ReactNode }) {
  return <li className="profile-panel import-step">
    <div className="panel-heading"><h2>{title}</h2><span className="status-pill">{status}</span></div>
    {children}
  </li>;
}

async function isPdf(file: Blob): Promise<boolean> {
  return file.size <= 25 * 1024 * 1024 && (await file.slice(0, 1024).text()).includes("%PDF-");
}
