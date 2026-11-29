import { useEffect, useRef, useState, type ReactNode } from "react";
import { removeBibliographyEntry, scanBibliography, type BibliographyEntry, type ResearcherProfile } from "@research-vis/schema";

import { api } from "../../api/client";
import { useWorkspaceData } from "../../workspace/WorkspaceDataContext";
import { FolderPicker } from "./FolderPicker";
import { toMapPapers } from "./mapData";
import {
  analyzeFolder, downloadSourceFile, inspectFolder, inspectFolderPdfs, readDirectory, recoveredPdfPath,
  requestFolderWrite, saveSourceFile, withSourceFile, type CitationMode, type DatasetFolder, type InspectedFolder
} from "./folder";
import { createPublicationWorkbook, updatePublicationWorkbook, type WorkbookSource } from "./workbook";

const bibName = "publications.bib";
type Edit = Parameters<typeof updatePublicationWorkbook>[2];
type Progress = Awaited<ReturnType<typeof inspectFolderPdfs>>;
type Result = WorkbookSource & { publications: number; citations: number; reused: number; extracted: number; prepared: boolean };

export function PublicationMapImportPanel({ selection, onSelect, onVisualize }: {
  selection?: InspectedFolder;
  onSelect: (selection: InspectedFolder | undefined) => void;
  onVisualize: (dataset: WorkbookSource) => void;
}) {
  const { workspace, setWorkspace } = useWorkspaceData();
  const [nameDraft, setNameDraft] = useState<string>();
  const [result, setResult] = useState<Result>();
  const [downloads, setDownloads] = useState<File[]>([]);
  const [working, setWorking] = useState<string>();
  const [message, setMessage] = useState<string>();
  const [error, setError] = useState<string>();
  const [checks, setChecks] = useState<{ selection: InspectedFolder; bibliography: string; progress: Progress }>();
  const pending = useRef<AbortController | null>(null);
  const chooseWorkbook = Boolean(selection && selection.workbooks.length > 1 && !selection.workbook);
  const ready = Boolean(selection && !chooseWorkbook);
  const researcher = selection?.inspection?.researcher ?? workspace.profile.name;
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
    setNameDraft(undefined);
    setMessage(undefined);
    setError(undefined);
    setResult(undefined);
    setDownloads([]);
    onSelect(next);
  }

  async function commitFiles(folder: DatasetFolder, files: File[], canWrite: boolean) {
    if (canWrite) {
      for (const file of files) await saveSourceFile(folder, file.name, file);
      setDownloads((previous) => previous.filter((file) => !files.some((update) => update.name === file.name)));
    } else {
      setDownloads((previous) => [...previous.filter((file) => !files.some((update) => update.name === file.name)), ...files]);
    }
    for (const file of files) folder = withSourceFile(folder, file.name, file);
    return folder;
  }

  async function clearStep(edit: Edit, prompt: string) {
    if (!selection || !window.confirm(prompt)) return;
    await perform("Clearing step", async () => {
      const canWrite = await requestFolderWrite(selection.folder);
      const workbook = await updatePublicationWorkbook(selection.workbook, researcher, edit);
      const clearedBib = edit.action === "clear-bibliography" ? new File([""], bibName, { type: "text/plain" }) : undefined;
      const folder = await commitFiles(selection.folder, clearedBib ? [workbook, clearedBib] : [workbook], canWrite);
      const next = await inspectFolder(folder, workbook);
      onSelect({ ...next, bibliography: clearedBib ? "" : selection.bibliography });
      setResult(undefined);
      if (edit.action === "researcher") setNameDraft("");
      setMessage(canWrite ? "Step cleared in the selected folder." : "Step cleared in this session. Download the changed files to keep it cleared.");
    });
  }

  async function saveResearcher() {
    const name = nameDraft?.trim() ?? researcher.trim();
    if (!selection || !name) return;
    await perform("Saving researcher", async (signal) => {
      const canWrite = await requestFolderWrite(selection.folder);
      const workbook = await updatePublicationWorkbook(selection.workbook, name, { action: "researcher", name });
      const profile = await api<{ profile: ResearcherProfile }>("/api/workspace/profile", { method: "PUT", body: { name }, signal });
      setWorkspace((current) => ({ ...current, profile: profile.profile }));
      const folder = await commitFiles(selection.folder, [workbook], canWrite);
      const next = await inspectFolder(folder, workbook);
      onSelect({ ...next, bibliography: selection.bibliography });
      setNameDraft(undefined);
      setResult(undefined);
      setMessage(canWrite ? "Saved researcher to " + workbook.name + "." : "Researcher saved. Download the workbook to keep the folder copy.");
    });
  }

  async function updateBibliography(read: () => Promise<string> | string, incremental = false, allowEmpty = false) {
    if (!selection) return;
    await perform("Saving BibTeX", async () => {
      const canWrite = await requestFolderWrite(selection.folder);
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
      const folder = await commitFiles(selection.folder, [file], canWrite);
      onSelect({ ...selection, folder, bibliography: text, missing: [] });
      setResult(undefined);
      setMessage(canWrite ? "Saved publications.bib. Update the workbook to use this list."
        : "BibTeX updated in this session. Download it to keep the folder copy.");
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
      let workbook = selection.workbook;
      if (workbook) {
        workbook = await updatePublicationWorkbook(workbook, researcher, { action: "link-pdf", key: entry.key, path });
        folder = await commitFiles(folder, [workbook], true);
      }
      const next = await inspectFolder(folder, workbook);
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
      let recovered = 0;
      let unavailable = 0;
      for (const entry of entries) {
        signal.throwIfAborted();
        if (finished.linked.has(entry.key)) continue;
        const paper = papers.get(entry.key);
        let pdf: Blob;
        try {
          const url = new URL(entry.pdfUrl ?? paper?.sources.pdf ?? paper?.files.pdf ?? "");
          if (url.protocol !== "https:" || url.username || url.password) throw new Error("No public PDF URL");
          const response = await fetch(url, { credentials: "omit", referrerPolicy: "no-referrer", signal });
          if (!response.ok || Number(response.headers.get("content-length")) > 25 * 1024 * 1024) throw new Error("PDF unavailable");
          pdf = await response.blob();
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
      let folder = await readDirectory(handle);
      for (const file of downloads) folder = withSourceFile(folder, file.name, file);
      const workbook = selection.workbook && folder.files.get(selection.workbook.name);
      onSelect(await inspectFolder(folder, workbook));
      setResult(undefined);
    });
  }

  async function useFolderPdfs() {
    if (!selection?.workbook) return;
    await perform("Restoring PDF discovery", async () => {
      const canWrite = await requestFolderWrite(selection.folder);
      const file = await updatePublicationWorkbook(selection.workbook, researcher, { action: "discover-pdfs" });
      const folder = await commitFiles(selection.folder, [file], canWrite);
      const next = await inspectFolder(folder, file);
      onSelect({ ...next, bibliography: selection.bibliography });
      setMessage("PDFs matching publication keys can be linked again.");
    });
  }

  async function runAnalysis(mode: CitationMode) {
    if (!selection || !researcher.trim() || !entries.length) return;
    await perform(mode === "prepare" ? "Preparing workbook" : "Analyzing PDFs", async (signal) => {
      const folder = withSourceFile(selection.folder, bibName, new File([bibliography], bibName));
      const template = result?.file ?? selection.workbook;
      const analyzed = await analyzeFolder(folder, mode, signal, template);
      signal.throwIfAborted();
      const file = await createPublicationWorkbook({
        ...analyzed,
        mapSettings: { ...selection.current?.data.mapSettings, ...analyzed.mapSettings }
      }, researcher, { template, pdfLinksCleared: selection.inspection?.pdfLinksCleared });
      signal.throwIfAborted();
      setResult({
        folder, file, publications: analyzed.publications.length, citations: analyzed.citationEdges.length,
        reused: analyzed.pdfAnalysis?.reused ?? 0, extracted: analyzed.pdfAnalysis?.extracted ?? 0, prepared: mode === "prepare"
      });
    });
  }

  async function saveResult() {
    if (!result || !selection) return;
    await perform("Saving workbook", async () => {
      const canWrite = await requestFolderWrite(selection.folder);
      const folder = await commitFiles(selection.folder, [result.file], canWrite);
      const next = await inspectFolder(folder, result.file);
      onSelect({ ...next, bibliography: undefined });
      setResult({ ...result, folder });
      setMessage(canWrite ? "Saved " + result.file.name + " in the selected folder."
        : "Download the updated workbook to keep the folder copy.");
    });
  }

  return (
    <>
      <header className="hero"><div><h1>Import publications</h1><p>Choose a folder to resume from its workbook or start a new one.</p></div></header>
      {working && <p role="status" className="form-success">{working}…</p>}
      {message && <p className="form-success" role="status">{message}</p>}
      {error && <p className="form-error" role="alert">{error}</p>}
      {downloads.length > 0 && <div className="profile-actions" aria-label="Unsaved files">
        {downloads.map((file) => <button key={file.name} type="button" className="secondary-action"
          onClick={() => downloadSourceFile(file.name, file)}>Download {file.name}</button>)}
      </div>}
      <ol className="import-steps">
        <ImportStep title="Choose the local folder" status={chooseWorkbook ? "Choose a workbook" : selection ? "Selected" : "Not selected"}>
          <div className="profile-actions">
            <FolderPicker sourceName={selection?.folder.name} disabled={Boolean(working)} onSelect={resetChoice} />
            {selection && <button type="button" className="secondary-action" disabled={Boolean(working)} onClick={() => resetChoice()}>Clear folder selection</button>}
          </div>
          {selection && selection.workbooks.length > 1 && (
            <label>Which workbook should this folder use?{" "}
              <select value={selection.workbook?.name ?? ""} disabled={Boolean(working)} onChange={(event) => {
                const file = selection.workbooks.find(({ name }) => name === event.target.value);
                if (file) void perform("Reading workbook", async () => resetChoice(await inspectFolder(selection.folder, file)));
              }}>
                <option value="" disabled>Choose a workbook</option>
                {selection.workbooks.map((file) => <option key={file.name} value={file.name}>{file.name}</option>)}
              </select>
            </label>
          )}
          {selection?.workbook && <p>Workbook: <strong>{selection.workbook.name}</strong></p>}
          {selection?.workbookError && <p>{selection.workbookError}</p>}
        </ImportStep>

        <ImportStep title="Identify the researcher" status={!ready ? "Waiting for a folder and workbook choice" : researcher ? "Identified" : "Name needed"}>
          {ready && <form onSubmit={(event) => { event.preventDefault(); void saveResearcher(); }}>
            <label>Researcher name{" "}
              <input value={nameDraft ?? researcher} disabled={Boolean(working)}
                onChange={(event) => setNameDraft(event.target.value)} />
            </label>
            {selection?.inspection?.researcher && <p>Read from the selected workbook.</p>}
            <div className="profile-actions">
              <button type="submit" className="primary-action" disabled={Boolean(working) || !(nameDraft ?? researcher).trim()}>Save researcher</button>
              {researcher && <button type="button" className="secondary-action" disabled={Boolean(working)}
                onClick={() => void clearStep({ action: "researcher", name: "" }, "Clear the researcher name in this folder’s workbook?")}>Clear researcher</button>}
            </div>
          </form>}
        </ImportStep>

        <ImportStep title="Provide a BibTeX file" status={!ready ? "Waiting for a folder and workbook choice"
          : entries.length ? entries.length + " publications"
          : selection?.inspection?.publicationCount ? "Workbook metadata found" : "BibTeX needed"}>
          {ready && selection && <>
            <p>{entries.length ? selection.bibliography !== undefined ? "Working list from publications.bib." : "Publication list read from the workbook."
              : "Choose a BibTeX file with the publications to import."}</p>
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
                <button type="button" className="secondary-action" disabled={Boolean(working) || !researcher || !entries.length ||
                  Boolean(selection.current?.data.publications.length && selection.bibliography === undefined)}
                  onClick={() => void runAnalysis("prepare")}>Prepare workbook</button>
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
            <p>Use PDFs in the folder, recover missing ones, or choose a replacement for an individual paper.</p>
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
                <button type="button" className="secondary-action" disabled={Boolean(working)} onClick={() => void saveResult()}>Save {result.file.name}</button>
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
