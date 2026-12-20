import { visualizationDataSchema, type VisualizationData } from "@research-vis/schema";

import { api } from "../../api/client";
import { inspectPublicationWorkbook, workbooksIn, type WorkbookInspection } from "./workbook";

type DirectoryHandle = FileSystemDirectoryHandle & {
  values(): AsyncIterable<FileSystemHandle>;
  requestPermission?(options: { mode: "readwrite" }): Promise<PermissionState>;
  removeEntry?(name: string): Promise<void>;
};

export type CitationMode = "pdf" | "incremental" | "prepare";

export type DatasetFolder = {
  name: string;
  files: ReadonlyMap<string, File>;
  handle?: DirectoryHandle;
};

export type FolderDataset = {
  folder: DatasetFolder;
  filename: string;
  data: VisualizationData;
};

export type InspectedFolder = {
  folder: DatasetFolder;
  current?: FolderDataset;
  missing: string[];
  workbook?: File;
  workbooks: File[];
  inspection?: WorkbookInspection;
  workbookError?: string;
  bibliography?: string;
};

export function directoryPicker() {
  return (window as Window & {
    showDirectoryPicker?: (options?: { mode?: "read" | "readwrite" }) => Promise<DirectoryHandle>;
  }).showDirectoryPicker;
}

export async function choosePdfFolder(): Promise<DatasetFolder> {
  const pick = directoryPicker();
  if (pick) return readDirectory(await pick.call(window, { mode: "read" }));
  const input = document.createElement("input");
  input.type = "file";
  input.setAttribute("webkitdirectory", "");
  return new Promise((resolve, reject) => {
    input.onchange = () => resolve(folderFromFiles(Array.from(input.files ?? [])));
    input.oncancel = () => reject(new DOMException("Folder selection cancelled", "AbortError"));
    input.click();
  });
}

export async function readDirectory(handle: DirectoryHandle): Promise<DatasetFolder> {
  const files = new Map<string, File>();
  async function visit(directory: DirectoryHandle, prefix: string) {
    for await (const entry of directory.values()) {
      const path = prefix + entry.name;
      if (entry.kind === "directory") {
        if (!entry.name.startsWith(".")) await visit(entry as DirectoryHandle, path + "/");
      } else if (isAnalysisInput(path) || (!prefix && /\.(?:xlsx|bib)$/i.test(entry.name))) {
        files.set(path, await (entry as FileSystemFileHandle).getFile());
      }
    }
  }
  await visit(handle, "");
  return { name: handle.name, files, handle };
}

export function folderFromFiles(files: readonly File[]): DatasetFolder {
  const paths = new Map<string, File>();
  const name = files[0]?.webkitRelativePath.split("/")[0] || "Selected folder";
  for (const file of files) {
    const path = file.webkitRelativePath.slice(name.length + 1);
    if (path) paths.set(path, file);
  }
  return { name, files: paths };
}

export async function inspectFolder(folder: DatasetFolder, options?: { workbookOnly?: boolean }): Promise<InspectedFolder> {
  const workbooks = workbooksIn(folder);
  if (workbooks.length > 1) return { folder, workbooks, missing: [] };
  const [workbook] = workbooks;
  const bibName = folder.files.has("publications.bib") ? "publications.bib"
    : [...folder.files.keys()].find((name) => !name.includes("/") && /\.bib$/i.test(name));
  const bib = bibName ? folder.files.get(bibName) : undefined;
  const bibliography = options?.workbookOnly ? undefined : await bib?.text();
  if (bib && bibName !== "publications.bib") folder = withSourceFile(folder, "publications.bib", bib);
  let current: FolderDataset | undefined;
  let inspection: WorkbookInspection | undefined;
  let workbookError: string | undefined;
  if (workbook) {
    try {
      inspection = await inspectPublicationWorkbook(workbook, { allowPartial: true });
      if (inspection.data) current = { folder, filename: workbook.name, data: inspection.data };
      workbookError = inspection.error;
    } catch (error) {
      workbookError = error instanceof Error ? error.message : "Could not read the workbook.";
    }
  }
  const missing = folder.files.has("publications.bib") ? [] : ["publications.bib"];
  const pendingBibliography = !current?.data.publications.length || (bib && workbook && bib.lastModified > workbook.lastModified);
  return { folder, workbook, workbooks, inspection, workbookError, current, missing, bibliography: pendingBibliography ? bibliography : undefined };
}

function isAnalysisInput(path: string): boolean {
  return path === "publications.bib" || path === "publications.xlsx" || path === "publication-map.json" || /\.pdf$/i.test(path);
}

export async function analyzeFolder(folder: DatasetFolder, mode: CitationMode, signal: AbortSignal, workbook?: File): Promise<VisualizationData> {
  const files = [...folder.files].filter(([path]) => isAnalysisInput(path) && path !== "publications.xlsx");
  if (workbook) files.push(["publications.xlsx", workbook]);
  const form = new FormData();
  form.append("paths", JSON.stringify(files.map(([path]) => path)));
  form.append("citationMode", mode);
  for (const [, file] of files) form.append("files", file);
  const data = await api<unknown>("/api/imports/publication-map", { method: "POST", body: form, signal });
  return visualizationDataSchema.parse(data);
}

export async function requestFolderWrite(folder: DatasetFolder): Promise<boolean> {
  try {
    return await folder.handle?.requestPermission?.({ mode: "readwrite" }) === "granted";
  } catch {
    return false;
  }
}

export function withSourceFile(folder: DatasetFolder, path: string, file: File): DatasetFolder {
  return { ...folder, files: new Map(folder.files).set(path, file) };
}

export function withoutSourceFile(folder: DatasetFolder, path: string): DatasetFolder {
  const files = new Map(folder.files);
  files.delete(path);
  return { ...folder, files };
}

export async function sha256(data: BufferSource): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", data);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function recoveredPdfPath(key: string): Promise<string> {
  return "pdfs/map_" + (await sha256(new TextEncoder().encode(key))).slice(0, 24) + ".pdf";
}

const pdfDigests = new WeakMap<File, Promise<string>>();

export async function inspectFolderPdfs(selection: InspectedFolder, keys: readonly string[]) {
  const linked = new Map<string, string>();
  const analyzed = new Set<string>();
  const cached = new Map(selection.current?.data.pdfAnalysis?.sources.map((source) => [source.bibtexKey, source.sha256]));
  for (const key of keys) {
    const reference = selection.inspection?.pdfPaths.get(key);
    let path = reference && localPdfPath(selection.folder, reference);
    if (!path && !selection.inspection?.pdfLinksCleared) {
      path = localPdfPath(selection.folder, "pdfs/" + key + ".pdf") ?? localPdfPath(selection.folder, key + ".pdf");
      if (!path && crypto.subtle) path = localPdfPath(selection.folder, await recoveredPdfPath(key));
    }
    if (!path) continue;
    linked.set(key, path);
    const file = selection.folder.files.get(path)!;
    const digest = cached.get(key);
    if (!digest || !crypto.subtle) continue;
    let actual = pdfDigests.get(file);
    if (!actual) {
      actual = file.arrayBuffer().then(sha256);
      pdfDigests.set(file, actual);
    }
    if (await actual.catch(() => undefined) === digest) analyzed.add(key);
  }
  return { linked, analyzed };
}

function localPdfPath(folder: DatasetFolder, value: string): string | undefined {
  const path = value.replace(/^\.\//, "");
  if (folder.files.has(path)) return path;
  try {
    const decoded = decodeURIComponent(path);
    return folder.files.has(decoded) ? decoded : undefined;
  } catch {
    return undefined;
  }
}

export async function removeSourceFile(folder: DatasetFolder, path: string): Promise<void> {
  const name = path.split("/").at(-1);
  if (name) await folder.handle?.removeEntry?.(name);
}

export async function saveSourceFile(folder: DatasetFolder, path: string, data: string | Blob): Promise<void> {
  if (!folder.handle) throw new Error("The selected folder is read-only.");
  const directory = path.startsWith("pdfs/") ? await folder.handle.getDirectoryHandle("pdfs", { create: true }) : folder.handle;
  const file = await directory.getFileHandle(path.split("/").at(-1)!, { create: true });
  const writer = await file.createWritable();
  try {
    await writer.write(data);
    await writer.close();
  } catch (error) {
    await writer.abort().catch(() => undefined);
    throw error;
  }
}

export function downloadSourceFile(filename: string, contents: Blob): void {
  const url = URL.createObjectURL(contents);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
}
