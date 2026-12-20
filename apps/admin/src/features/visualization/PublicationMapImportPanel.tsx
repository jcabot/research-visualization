import { useEffect, useRef, useState, type ReactNode } from "react";
import { isValidOptionalHttpUrl, isValidOrcid, isValidScholarProfileUrl, readPdfWebsites, removeBibliographyEntry, scanBibliography, usablePdfWebsites, type BibliographyEntry } from "@research-vis/schema";

import { api } from "../../api/client";
import { FolderPicker } from "./FolderPicker";
import { localPdfPath, matchLocalPdf, type LocalPaper } from "./localPdfs";
import { toMapPapers } from "./mapData";
import {
  analyzeFolder, inspectFolder, inspectFolderPdfs, readDirectory, recoveredPdfPath,
  removeSourceFile, requestFolderWrite, saveSourceFile, withoutSourceFile, withSourceFile,
  type CitationMode, type DatasetFolder, type InspectedFolder
} from "./folder";
import { createPublicationWorkbook, updatePublicationWorkbook } from "./workbook";

const bibName = "publications.bib";
type IdentityDraft = Omit<Extract<Edit, { action: "researcher" }>, "action">;
type PdfReviewRow = { file: File; key: string; note: string; choices: LocalPaper[] };
type Edit = Parameters<typeof updatePublicationWorkbook>[2];
type Progress = Awaited<ReturnType<typeof inspectFolderPdfs>>;
type FeedbackArea = "page" | "pdfs" | "analysis";
type Result = { publications: number; citations: number; reused: number; extracted: number; prepared: boolean };

export function PublicationMapImportPanel({ selection, onSelect, onVisualize }: {
  selection?: InspectedFolder;
  onSelect: (selection: InspectedFolder | undefined) => void;
  onVisualize: () => void;
}) {
  const [identityDraft, setIdentityDraft] = useState<IdentityDraft>();
  const [result, setResult] = useState<Result>();
  const localPicker = useRef<HTMLInputElement>(null);
  const attachments = useRef<HTMLDetailsElement>(null);
  const [missingOnly, setMissingOnly] = useState(false);
  const [review, setReview] = useState<{ source: InspectedFolder; rows: PdfReviewRow[] }>();
  const [feedbackArea, setFeedbackArea] = useState<FeedbackArea>("page");
  const [working, setWorking] = useState<string>();
  const [message, setMessage] = useState<string>();
  const [error, setError] = useState<string>();
  const [checks, setChecks] = useState<{ selection: InspectedFolder; bibliography: string; progress: Progress }>();
  const pending = useRef<AbortController | null>(null);
  const triedBibliography = useRef<string | undefined>(undefined);
  const multipleWorkbooks = Boolean(selection && selection.workbooks.length > 1);
  const ready = Boolean(selection && !multipleWorkbooks);
  const researcher = selection?.inspection?.researcher ?? "";
  const savedHomepage = selection?.inspection?.homepage ?? "";
  const savedOrcid = selection?.inspection?.orcid ?? "";
  const savedScholar = selection?.inspection?.scholarUrl ?? "";
  const savedWebsites = selection?.inspection?.websites ?? "";
  const hasSavedIdentity = Boolean(researcher || savedHomepage || savedOrcid || savedScholar || savedWebsites);
  const identity = identityDraft ?? { name: researcher, homepage: savedHomepage, orcid: savedOrcid, scholarUrl: savedScholar, websites: savedWebsites };
  const identityErrors = {
    homepage: isValidOptionalHttpUrl(identity.homepage) ? null : "Enter an HTTP or HTTPS address without login details, or leave it empty.",
    orcid: isValidOrcid(identity.orcid) ? null : "Enter a valid ORCID (0000-0000-0000-000X) or leave it empty.",
    scholarUrl: isValidScholarProfileUrl(identity.scholarUrl)
      ? null
      : "Enter a Google Scholar profile URL (scholar.google…/citations?user=…) or leave it empty.",
    websites: readPdfWebsites(identity.websites).error
  };
  const invalidIdentity = Object.values(identityErrors).some(Boolean);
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
  const citationStatus = working && feedbackArea === "analysis" ? "In progress"
    : !ready || !entries.length ? "Waiting for publications"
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
    void perform("page", needsFile ? "Creating workbook" : "Updating workbook", async (signal) => {
      let current = snapshot;
      if (!current.workbook) {
        const name = "";
        const file = await updatePublicationWorkbook(undefined, name, {
          action: "researcher", name, homepage: "", orcid: "", scholarUrl: "", websites: ""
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
          publications: stored.analyzed.publications.length,
          citations: stored.analyzed.citationEdges.length, reused: stored.analyzed.pdfAnalysis?.reused ?? 0,
          extracted: stored.analyzed.pdfAnalysis?.extracted ?? 0, prepared: true
        });
        setMessage("Saved " + stored.analyzed.publications.length + " publications in " + stored.file.name + ".");
      }
      onSelect(current);
    });
  }, [selection]);

  async function perform(area: FeedbackArea, label: string, task: (signal: AbortSignal) => Promise<void>) {
    if (pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    setFeedbackArea(area);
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
    setFeedbackArea("page");
    setMissingOnly(false);
    setReview(undefined);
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
    const area = edit.action === "clear-citations" ? "analysis" : edit.action === "clear-pdfs" ? "pdfs" : "page";
    await perform(area, "Clearing step", async () => {
      const workbook = await updatePublicationWorkbook(selection.workbook, researcher, edit);
      const clearedBib = edit.action === "clear-bibliography" ? new File([""], bibName, { type: "text/plain" }) : undefined;
      const folder = await writeFiles(selection.folder, clearedBib ? [workbook, clearedBib] : [workbook]);
      const next = await inspectFolder(folder);
      onSelect({ ...next, bibliography: clearedBib ? "" : selection.bibliography });
      setResult(undefined);
      if (edit.action === "researcher") setIdentityDraft(undefined);
      setMessage("Step cleared in the selected folder.");
    });
  }

  async function saveResearcher() {
    const name = identity.name.trim();
    const orcid = identity.orcid.trim();
    const scholarUrl = identity.scholarUrl.trim();
    const websites = readPdfWebsites(identity.websites);
    if (!selection?.workbook || !name || invalidIdentity) return;
    await perform("page", "Saving researcher", async () => {
      const previousName = selection.workbook?.name;
      const workbook = await updatePublicationWorkbook(selection.workbook, name, {
        action: "researcher", name, homepage: identity.homepage.trim(), orcid, scholarUrl, websites: websites.websites.join("\n")
      });
      let folder = await writeFiles(selection.folder, [workbook]);
      if (previousName && previousName !== workbook.name) {
        await removeSourceFile(selection.folder, previousName);
        folder = withoutSourceFile(folder, previousName);
      }

      const next = await inspectFolder(folder);
      onSelect({ ...next, bibliography: selection.bibliography });
      setIdentityDraft(undefined);
      setMessage("Saved researcher to " + workbook.name + ".");
    });
  }

  async function storeWorkbook(current: InspectedFolder, mode: CitationMode, text: string, signal: AbortSignal) {
    const name = (current.inspection?.researcher ?? "").trim();
    const folder = withSourceFile(current.folder, bibName, new File([text], bibName));
    const analyzed = await analyzeFolder(folder, mode, signal, current.workbook);
    signal.throwIfAborted();
    const file = await createPublicationWorkbook({
      ...analyzed,
      mapSettings: { ...current.current?.data.mapSettings, ...analyzed.mapSettings }
    }, name, { template: current.workbook, pdfLinksCleared: current.inspection?.pdfLinksCleared });
    signal.throwIfAborted();
    const saved = await writeFiles(folder, [file]);
    return { next: await inspectFolder(saved), file, analyzed };
  }

  async function updateBibliography(read: () => Promise<string> | string, incremental = false, allowEmpty = false) {
    if (!selection) return;
    await perform("page", "Saving BibTeX", async () => {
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
    await perform("pdfs", "Saving PDF", async () => {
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

  const localPapers = entries.flatMap(entry => {
    const paper = papers.get(entry.key);
    return paper ? [{ key: entry.key, title: paper.title, year: paper.year ?? undefined, doi: entry.doi ?? paper.doi ?? undefined }] : [];
  });
  const available = localPapers.filter(paper => !finished?.linked.has(paper.key));
  const rows = review && review.source === selection ? review.rows : [];
  const selectedRows = rows.filter(row => row.key);
  const selectedKeys = new Set(selectedRows.map(row => row.key));
  const visiblePapers = missingOnly
    ? entries.filter(entry => !finished?.linked.has(entry.key) && !selectedKeys.has(entry.key))
    : entries;

  async function scanLocalPdfs(files: File[]) {
    if (!selection || !finished || !files.length) return;
    await perform("pdfs", "Reading local PDFs", async (signal) => {
      setReview(undefined);
      const scanned: typeof rows = [];
      const assigned = new Set<string>();
      const skipped: string[] = [];
      for (const [index, file] of files.entries()) {
        signal.throwIfAborted();
        setWorking("Reading PDF " + (index + 1) + " of " + files.length);
        if (!await isPdf(file)) {
          skipped.push(file.name);
          continue;
        }
        const body = new FormData();
        body.append("pdf", file);
        let text = "";
        let note = "";
        try {
          text = (await api<{ text: string }>("/api/imports/pdf-first-page", { method: "POST", body, signal })).text;
        } catch {
          signal.throwIfAborted();
          note = "Could not read the first page";
        }
        const match = matchLocalPdf(text, localPapers, file.name, finished.linked);
        const choices = match.key ? available : match.candidates;
        let key = match.key;
        if (!key) note ||= choices.length ? "No unique match" : "No close match among unlinked papers";
        else if (finished.linked.has(key) || assigned.has(key)) {
          note = "Already linked or selected";
          key = "";
        }
        if (key) assigned.add(key);
        scanned.push({ file, key, note, choices });
      }
      setReview({ source: selection, rows: scanned });
      if (skipped.length) setError("Skipped invalid PDFs or files over 25 MB: " + skipped.join(", "));
    });
  }

  async function importLocalPdfs() {
    if (!selection?.folder.handle || !selection.workbook || !finished || !selectedRows.length) return;
    const { handle } = selection.folder;
    await perform("pdfs", "Importing local PDFs", async (signal) => {
      if (!await requestFolderWrite(selection.folder)) throw new Error("Allow folder access to copy PDFs.");
      let folder = await readDirectory(handle);
      const used = new Set([...folder.files.keys()].map(path => path.toLowerCase()));
      const paths = new Map<string, string>();
      for (const { file, key } of selectedRows) {
        signal.throwIfAborted();
        const paper = available.find(item => item.key === key);
        if (!paper || paths.has(key)) throw new Error("Choose a different unlinked paper for each PDF.");
        const path = localPdfPath(paper, used);
        await saveSourceFile(folder, path, file);
        folder = withSourceFile(folder, path, new File([file], path.slice(5), { type: "application/pdf" }));
        paths.set(key, path);
      }
      const workbook = await updatePublicationWorkbook(selection.workbook, researcher, { action: "link-pdfs", paths });
      folder = await writeFiles(folder, [workbook]);
      onSelect(await inspectFolder(folder));
      setReview(undefined);
      setResult(undefined);
      setMessage("Copied and linked " + paths.size + " PDFs in " + workbook.name + ". Original files kept.");
    });
  }

  async function recoverPdfs() {
    if (!selection || !finished) return;
    await perform("pdfs", "Recovering missing PDFs", async (signal) => {
      let folder = selection.folder;
      if (!await requestFolderWrite(folder)) throw new Error("Allow folder write access to save recovered PDFs.");
      const missing = entries.filter(entry => !finished.linked.has(entry.key));
      setWorking("Searching for " + missing.length + " missing PDFs");
      const warnings: string[] = [];
      const discovered = new Map<string, string>();
      const orcid = selection.inspection?.orcid ?? "";
      const scholarUrl = selection.inspection?.scholarUrl ?? "";
      try {
        const found = await api<{ warnings?: string[]; pdfs: { key: string; url: string }[] }>("/api/imports/pdf-candidates", {
          method: "POST",
          body: {
            orcid, scholarUrl,
            websites: usablePdfWebsites(selection.inspection?.websites ?? ""),
            works: missing.map((entry) => ({
              key: entry.key,
              title: papers.get(entry.key)?.title ?? entry.title,
              doi: entry.doi ?? papers.get(entry.key)?.doi ?? undefined,
              authors: papers.get(entry.key)?.authors ?? []
            }))
          },
          signal
        });
        if (found.warnings?.length) warnings.push(...found.warnings);
        for (const item of found.pdfs) discovered.set(item.key, item.url);
      } catch (caught) {
        signal.throwIfAborted();
        warnings.push("PDF search failed. " + (caught instanceof Error ? caught.message : ""));
      }
      let recovered = 0;
      let failed = 0;
      for (const [index, entry] of missing.entries()) {
        signal.throwIfAborted();
        const paper = papers.get(entry.key);
        const urls = new Set([entry.pdfUrl, paper?.sources.pdf, discovered.get(entry.key), paper?.files.pdf]
          .filter((url): url is string => !!url && /^https:\/\//i.test(url)));
        setWorking("Checking PDF " + (index + 1) + " of " + missing.length + " · " + recovered + " saved");
        let pdf: Blob | undefined;
        for (const url of urls) {
          try {
            const candidate = await api<Blob>("/api/imports/pdf", { method: "POST", body: { url }, signal });
            if (await isPdf(candidate)) {
              pdf = candidate;
              break;
            }
          } catch {
            signal.throwIfAborted();
          }
        }
        if (!pdf) {
          if (urls.size) failed++;
          continue;
        }
        const path = await recoveredPdfPath(entry.key);
        await saveSourceFile(folder, path, pdf);
        folder = withSourceFile(folder, path, new File([pdf], path.split("/").at(-1)!, { type: "application/pdf" }));
        onSelect({ ...selection, folder });
        recovered++;
      }
      if (recovered) setResult(undefined);
      setMessage(["Recovered " + recovered + " of " + missing.length + " missing PDFs.",
        (missing.length - recovered - failed) + " still need a link.", failed + " failed downloads.", ...warnings].join(" "));
    });
  }

  async function refreshPdfs() {
    if (!selection?.folder.handle) return;
    const handle = selection.folder.handle;
    await perform("pdfs", "Refreshing folder", async () => {
      onSelect(await inspectFolder(await readDirectory(handle)));
      setResult(undefined);
    });
  }

  async function useFolderPdfs() {
    if (!selection?.workbook) return;
    await perform("pdfs", "Restoring PDF discovery", async () => {
      const file = await updatePublicationWorkbook(selection.workbook, researcher, { action: "discover-pdfs" });
      const folder = await writeFiles(selection.folder, [file]);
      const next = await inspectFolder(folder);
      onSelect({ ...next, bibliography: selection.bibliography });
      setMessage("PDFs matching publication keys can be linked again.");
    });
  }

  async function runAnalysis(mode: Exclude<CitationMode, "prepare">) {
    if (!selection || !researcher.trim() || !entries.length) return;
    await perform("analysis", "Analyzing PDFs", async (signal) => {
      const stored = await storeWorkbook(selection, mode, bibliography, signal);
      onSelect({ ...stored.next, bibliography: undefined });
      setResult({
        publications: stored.analyzed.publications.length,
        citations: stored.analyzed.citationEdges.length, reused: stored.analyzed.pdfAnalysis?.reused ?? 0,
        extracted: stored.analyzed.pdfAnalysis?.extracted ?? 0, prepared: false
      });
      setMessage("Saved citation results in " + stored.file.name + ".");
    });
  }

  const feedback = <>
      {working && <p role="status" className="form-success">{working}…</p>}
      {message && <p className="form-success" role="status">{message}</p>}
      {error && <p className="form-error" role="alert">{error}</p>}
  </>;

  return (
    <>
      <header className="hero"><div><h1>Import publications</h1><p>Choose a folder to resume from its workbook or start a new one.</p></div></header>
      {feedbackArea === "page" && feedback}
      <ol className="import-steps">
        <ImportStep title="Choose the local folder" status={multipleWorkbooks ? "Multiple workbooks" : selection ? "Selected" : "Not selected"}>
          <div className="profile-actions">
            <FolderPicker sourceName={selection?.folder.name} disabled={Boolean(working)} writable onSelect={resetChoice} />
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
              <span>Homepage (optional)</span>
              <input type="url" placeholder="https://example.com" value={identity.homepage}
                aria-invalid={Boolean(identityErrors.homepage)} disabled={Boolean(working)}
                onChange={(event) => setIdentityDraft({ ...identity, homepage: event.target.value })} />
              {identityErrors.homepage && <span className="field-error">{identityErrors.homepage}</span>}
            </label>
            <label>
              <span>ORCID (optional)</span>
              <input placeholder="0000-0002-1825-0097" value={identity.orcid} aria-invalid={Boolean(identityErrors.orcid)}
                disabled={Boolean(working)} onChange={(event) => setIdentityDraft({ ...identity, orcid: event.target.value })} />
              {identityErrors.orcid && <span className="field-error">{identityErrors.orcid}</span>}
            </label>
            <p>The map and its exports link to your homepage and ORCID when provided.</p>
            <label>
              <span>Google Scholar profile (optional)</span>
              <input placeholder="https://scholar.google.com/citations?user=..." value={identity.scholarUrl}
                aria-invalid={Boolean(identityErrors.scholarUrl)} disabled={Boolean(working)}
                onChange={(event) => setIdentityDraft({ ...identity, scholarUrl: event.target.value })} />
              {identityErrors.scholarUrl && <span className="field-error">{identityErrors.scholarUrl}</span>}
            </label>
            <label>
              <span>Websites for PDF recovery (optional)</span>
              <textarea rows={4} placeholder={"https://example.com\nhttps://blog.example.com"} value={identity.websites}
                aria-invalid={Boolean(identityErrors.websites)} disabled={Boolean(working)}
                onChange={(event) => setIdentityDraft({ ...identity, websites: event.target.value })} />
              {identityErrors.websites && <span className="field-error">{identityErrors.websites}</span>}
            </label>
            <p>PDF recovery checks your ORCID, Google Scholar profile and up to 5 websites, including public WordPress media libraries. Enter one address per line. Google Scholar and these websites stay off the map.</p>
            {hasSavedIdentity && !identityDraft && <p>Read from the selected workbook.</p>}
            <div className="profile-actions">
              <button type="submit" className="primary-action" disabled={Boolean(working) || !identity.name.trim() || invalidIdentity}>Save researcher</button>
              {hasSavedIdentity && <button type="button" className="secondary-action" disabled={Boolean(working)}
                onClick={() => void clearStep({ action: "researcher", name: "", homepage: "", orcid: "", scholarUrl: "", websites: "" },
                  "Clear the researcher name, homepage, ORCID, Google Scholar profile, and websites in this folder’s workbook?")}>Clear researcher</button>}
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
            <p>Use PDFs in the folder, recover missing ones, or choose a replacement for an individual paper. Recovery checks direct links, DOI records in OpenAlex and saved researcher profiles. It then checks saved websites and their public WordPress media libraries, and searches arXiv for the same title and authors.</p>
            {!selection.folder.handle && <p>Add PDFs to the folder and reopen it to refresh the list.</p>}
            <div className="profile-actions">
              <button type="button" className="secondary-action" disabled={Boolean(working) || !finished || linked === entries.length || !selection.folder.handle || selection.inspection?.pdfLinksCleared}
                onClick={() => void recoverPdfs()}>Recover missing PDFs</button>
              <button type="button" className="secondary-action" disabled={Boolean(working) || !finished || !available.length || !selection.folder.handle}
                onClick={() => localPicker.current?.click()}>Import local PDFs</button>
              <input hidden ref={localPicker} type="file" accept=".pdf,application/pdf" multiple onChange={event => {
                const files = Array.from(event.currentTarget.files ?? []);
                event.currentTarget.value = "";
                void scanLocalPdfs(files);
              }} />
              {selection.folder.handle && <button type="button" className="secondary-action" disabled={Boolean(working)}
                onClick={() => void refreshPdfs()}>Refresh folder</button>}
              {selection.inspection?.pdfLinksCleared && <button type="button" className="secondary-action" disabled={Boolean(working)}
                onClick={() => void useFolderPdfs()}>Relink PDFs in folder</button>}
              {(linked > 0 || (selection.inspection?.pdfPaths.size ?? 0) > 0) && <button type="button" className="secondary-action" disabled={Boolean(working)} onClick={() => void clearStep(
                { action: "clear-pdfs" },
                "Clear all PDF links and citation results from the workbook? The PDF files stay in the folder."
              )}>Clear PDF links</button>}
            </div>
            {feedbackArea === "pdfs" && feedback}
            {selection.folder.handle && <label className="missing-pdf-filter">
              <input type="checkbox" checked={missingOnly} disabled={!finished}
                onChange={event => {
                  setMissingOnly(event.target.checked);
                  if (event.target.checked && attachments.current) attachments.current.open = true;
                }} />
              Show only missing PDFs and uncertain matches
            </label>}
            {review && rows.length > 0 && <section className="local-review">
              <h3>Review PDF matches</h3>
              <p>For uncertain matches, only close candidates are listed. If the right paper is missing, skip the file and use “Attach or replace individual PDFs” below. Selected PDFs are copied to pdfs/ using the year and paper title. Originals stay in place.</p>
              {missingOnly && selectedRows.length > 0 && <p role="status">
                {selectedRows.length} selected for copying. Uncheck the filter to review those matches.
              </p>}
              <ul className="bibtex-publications">{rows.map((row, index) => missingOnly && row.key ? null : (
                <li key={index}>
                  <span>{row.file.name}{!row.key && row.note && <small>{row.note}</small>}</span>
                  <select aria-label={"Paper for " + row.file.name} value={row.key} disabled={Boolean(working) || !row.choices.length}
                    onChange={event => {
                      const key = event.currentTarget.value;
                      setReview({ ...review, rows: rows.map((item, i) => i === index ? { ...item, key } : item) });
                    }}>
                    <option value="">Skip this file</option>
                    {row.choices.map(paper => <option key={paper.key} value={paper.key}
                      disabled={row.key !== paper.key && selectedKeys.has(paper.key)}>
                      {paper.title} ({paper.key})
                    </option>)}
                  </select>
                </li>
              ))}</ul>
              <div className="profile-actions">
                <button type="button" className="primary-action" disabled={Boolean(working) || !selectedRows.length}
                  onClick={() => void importLocalPdfs()}>Copy and link ({selectedRows.length})</button>
                <button type="button" className="secondary-action" disabled={Boolean(working)}
                  onClick={() => setReview(undefined)}>Cancel</button>
              </div>
            </section>}
            {selection.folder.handle && <details ref={attachments}>
              <summary>Attach or replace individual PDFs</summary>
              {missingOnly && finished && !visiblePapers.length && <p role="status">
                {selectedRows.length ? "Every paper has a linked or selected PDF." : "All papers have linked PDFs."}
              </p>}
              <ul className="bibtex-publications pdf-attachments">{visiblePapers.map((entry) => {
                const path = finished?.linked.get(entry.key);
                const title = papers.get(entry.key)?.title ?? entry.title;
                return <li key={entry.key}>
                  <span>{title}</span>
                  <PdfActions title={title} file={path ? selection.folder.files.get(path) : undefined}
                    disabled={Boolean(working) || !finished || Boolean(selection.inspection?.pdfLinksCleared && !papers.has(entry.key))}
                    onAttach={(file) => void attachPdf(entry, file)} />
                </li>;
              })}</ul>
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
          {feedbackArea === "analysis" && feedback}
          {result && (
            <div className="map-analysis-result">
              <p role="status">{result.prepared ? result.publications + " publications prepared."
                : result.citations + " citation links. Read " + result.extracted + " PDFs and reused " + result.reused + " cached PDFs."}</p>
              <div className="profile-actions">
                <button type="button" className="primary-action" disabled={Boolean(working)} onClick={onVisualize}>Open workbook in visualization</button>
              </div>
            </div>
          )}
        </ImportStep>
      </ol>
    </>
  );
}

function PdfActions({ title, file, disabled, onAttach }: {
  title: string;
  file?: File;
  disabled: boolean;
  onAttach: (file: File) => void;
}) {
  const picker = useRef<HTMLInputElement>(null);
  const [href, setHref] = useState<string>();
  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file.slice(0, file.size, "application/pdf"));
    setHref(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  const action = file ? "Replace PDF" : "Attach PDF";
  return <div className="pdf-actions">
    {file && href && <a href={href} target="_blank" rel="noopener noreferrer"
      title={file.name} aria-label={"Open PDF for " + title}>Open PDF</a>}
    <button type="button" className="secondary-action small" disabled={disabled}
      aria-label={action + " for " + title} onClick={() => picker.current?.click()}>{action}</button>
    <input ref={picker} hidden type="file" accept=".pdf,application/pdf" disabled={disabled} onChange={(event) => {
      const selected = event.currentTarget.files?.[0];
      event.currentTarget.value = "";
      if (selected) onAttach(selected);
    }} />
  </div>;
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
