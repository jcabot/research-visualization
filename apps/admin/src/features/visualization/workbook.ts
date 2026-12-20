import type { Workbook, Worksheet } from "exceljs";
import {
  citationEdgeSchema, isValidOptionalHttpUrl, isValidOrcid, isValidScholarProfileUrl, pdfCitationAnalysisSchema,
  publicationSchema, readPdfWebsites, usablePdfWebsites, visualizationDataSchema, type VisualizationData
} from "@research-vis/schema";

import type { DatasetFolder } from "./folder";

export type WorkbookSource = { folder: DatasetFolder; file: File };

const instructionRows: ReadonlyArray<readonly [string, string]> = [
  ["This workbook", "Data import reads this file by sheet name. Edit it in Excel, save, then click Refresh folder. Keep one workbook in the folder, and do not rename the header row of any sheet."],
  ["Add a publication", "On Publications, add a row with a unique bibtex_key, title, authors, year, and publication_type. Separate authors with \" and \". Add the same entry to publications.bib. If that file is newer than this workbook, Refresh folder rebuilds the publication rows from it."],
  ["Remove a publication", "Delete the row on Publications and delete the same entry from publications.bib. If the .bib file still contains the key and is newer than this workbook, the row returns when you click Refresh folder."],
  ["Change the publication tag", "Set publication_type to book, journal, conference, workshop, demo, or other. book, journal, and conference are shown under those names. workshop, demo, and other are shown as Minor. A conference paper with page_count of 4 or less is also shown as Minor. page_count is the number of pages; leave it blank when it is unknown."],
  ["Add a PDF and link it", "Save the PDF in this folder and put its path, relative to this workbook, in pdf_path. For example, pdfs/paper.pdf. Save, then click Refresh folder. When pdf_path is empty, a file named pdfs/<bibtex_key>.pdf or <bibtex_key>.pdf is linked when the key uses only letters, numbers, dots, underscores, and hyphens. Recover missing PDFs downloads an open PDF into pdfs/ and links it. It uses a direct PDF address from the bibliography, then the ORCID or Google Scholar profile. If those have no PDF, it checks saved websites and public WordPress media libraries, then searches arXiv for the same title and authors."],
  ["Profile", "The map shows the researcher name and links to homepage and orcid when provided. Use a full HTTP or HTTPS address for homepage. Enter an ORCID iD or its orcid.org URL. PDF recovery uses orcid, scholar_url (a Google Scholar profile), and websites (up to 5 HTTP or HTTPS addresses, one per line). The map omits scholar_url and websites."],
  ["Sheets the app maintains", "Citation links uses citing_key and cited_key. PDF analysis stores cached text for incremental citation analysis. Leave those sheets for Data import."]
];

const publicationColumns = [
  "bibtex_key", "title", "authors", "year", "publication_type", "venue", "doi",
  "pdf_path", "page_count", "total_citations", "keywords", "abstract", "bibtex", "id", "subtype"
];
const citationColumns = ["citing_key", "cited_key", "match_method", "match_confidence", "reference"];
const cacheColumns = ["bibtex_key", "sha256", "text"];
const settingKeys = ["title", "subtitle", "citation_source", "citation_as_of"] as const;

export function workbookFilename(researcher: string): string {
  let name = researcher.trim().replace(/[<>:"/\\|?*\u0000-\u001f]+/g, "_").replace(/[ .]+$/, "");
  if (/^(?:CON|PRN|AUX|NUL|COM[0-9]|LPT[0-9])(?:\.|$)/i.test(name)) name = "_" + name;
  return (name || "Researcher") + ".xlsx";
}

export function workbooksIn(folder: DatasetFolder): File[] {
  return [...folder.files].filter(([path]) => !path.includes("/") && /\.xlsx$/i.test(path) && !path.startsWith("~$"))
    .map(([, file]) => file).sort((left, right) => left.name.localeCompare(right.name));
}

export function findWorkbook(folder: DatasetFolder, researcher: string): File | undefined {
  const files = workbooksIn(folder);
  const expected = workbookFilename(researcher).toLowerCase();
  return files.find(({ name }) => name.toLowerCase() === expected) ?? (!researcher.trim() && files.length === 1 ? files[0] : undefined);
}

function rows(sheet: Worksheet | undefined) {
  const result: Record<string, string>[] = [];
  if (!sheet) return result;
  const columns = new Map<number, string>();
  sheet.getRow(1).eachCell((cell, index) => columns.set(index, cell.text.trim().toLowerCase()));
  sheet.eachRow((row, index) => {
    if (index === 1) return;
    const values = Object.fromEntries([...columns].map(([column, key]) => [key, row.getCell(column).text.trim()]));
    if (Object.values(values).some(Boolean)) result.push(values);
  });
  return result;
}

async function loadWorkbook(file?: File): Promise<Workbook> {
  const { default: ExcelJS } = await import("exceljs");
  const workbook = new ExcelJS.Workbook();
  if (file) await workbook.xlsx.load(await file.arrayBuffer());
  return workbook;
}

export async function inspectPublicationWorkbook(file: File, options?: { allowPartial?: boolean }) {
  const workbook = await loadWorkbook(file);
  const metadata = Object.fromEntries(rows(workbook.getWorksheet("Profile")).map(({ field, value }) => [field, value]));
  const records = rows(workbook.getWorksheet("Publications"));
  const links = rows(workbook.getWorksheet("Citation links"));
  const orcid = metadata.orcid ?? "";
  const homepage = metadata.homepage ?? "";
  const scholarUrl = metadata.scholar_url ?? "";
  const websites = (metadata.websites ?? "").replace(/\r\n?/g, "\n");
  const details = {
    researcher: metadata.researcher ?? "",
    homepage: options?.allowPartial && !isValidOptionalHttpUrl(homepage) ? "" : homepage,
    orcid: options?.allowPartial && !isValidOrcid(orcid) ? "" : orcid,
    scholarUrl: options?.allowPartial && !isValidScholarProfileUrl(scholarUrl) ? "" : scholarUrl,
    websites: options?.allowPartial && readPdfWebsites(websites).error ? usablePdfWebsites(websites).join("\n") : websites,
    pdfLinksCleared: metadata.pdf_links_cleared === "yes",
    pdfPaths: new Map(records.filter((row) => row.bibtex_key && row.pdf_path).map((row) => [row.bibtex_key, row.pdf_path])),
    publicationCount: records.filter((row) => row.bibtex_key).length,
    citationCount: links.length
  };
  try {
    const data = readData(workbook, file, metadata, records, links, options?.allowPartial);
    const skipped = records.length - data.publications.length + links.length - data.citationEdges.length;
    return {
      ...details, data, citationCount: data.citationEdges.length,
      error: skipped ? `Skipped ${skipped} incomplete or invalid ${skipped === 1 ? "row" : "rows"} in Publications or Citation links. The original workbook still contains the skipped data.` : undefined
    };
  } catch (error) {
    return { ...details, data: undefined, error: error instanceof Error ? error.message : "Could not read the workbook." };
  }
}

export type WorkbookInspection = Awaited<ReturnType<typeof inspectPublicationWorkbook>>;

export async function readPublicationWorkbook(file: File): Promise<VisualizationData> {
  const result = await inspectPublicationWorkbook(file);
  if (!result.data) throw new Error(result.error);
  return result.data;
}

function readData(workbook: Workbook, file: File, metadata: Record<string, string>,
  records: Record<string, string>[], links: Record<string, string>[], allowPartial = false): VisualizationData {
  const labels: Record<string, string[]> = {};
  for (const { count, label } of rows(workbook.getWorksheet("Cluster labels"))) {
    if (count && label) (labels[count] ??= []).push(label);
  }
  if (!allowPartial && !workbook.getWorksheet("Publications")) throw new Error("The workbook needs a Publications sheet.");
  const publications = records.flatMap((row) => {
    if (!row.bibtex_key || !row.title || !row.authors || !row.year || !row.publication_type) {
      if (allowPartial) return [];
      throw new Error("The Publications sheet needs bibtex_key, title, authors, year, and publication_type for every paper. Prepare older workbooks in Data import.");
    }
    const kind = row.publication_type.toLowerCase();
    const other = ["workshop", "demo", "other"].includes(kind);
    const publication = {
      id: row.id || row.bibtex_key,
      bibtex_key: row.bibtex_key,
      title: row.title,
      authors: row.authors.split(/\s+and\s+/i),
      year: Number(row.year),
      type: other ? "other peer-reviewed" : kind,
      subtype: row.subtype || (other ? kind : undefined),
      venue: row.venue || undefined,
      doi: row.doi || undefined,
      page_count: row.page_count ? Number(row.page_count) : undefined,
      total_citations: row.total_citations ? Number(row.total_citations) : null,
      keywords: (row.keywords ?? "").split(/[,;]/).map((label) => label.trim()).filter(Boolean)
        .map((label) => ({ label, source: "manual", confidence: "high" })),
      abstract: row.abstract || undefined,
      bibtex: row.bibtex || undefined,
      files: { pdf: row.pdf_path || undefined }
    };
    if (allowPartial) {
      if (!publicationSchema.shape.page_count.safeParse(publication.page_count).success) publication.page_count = undefined;
      if (!publicationSchema.shape.total_citations.safeParse(publication.total_citations).success) publication.total_citations = null;
      if (!publicationSchema.safeParse(publication).success) return [];
    }
    return [publication];
  });
  const ids = new Map(publications.map((paper) => [paper.bibtex_key, paper.id]));
  if (ids.size !== publications.length || new Set(ids.values()).size !== publications.length) {
    throw new Error("Each publication needs a unique BibTeX key and ID.");
  }
  const citationEdges = links.flatMap((row, index) => {
    const from = ids.get(row.citing_key);
    const to = ids.get(row.cited_key);
    if (!from || !to || from === to) {
      if (allowPartial) return [];
      throw new Error("The Citation links sheet contains an invalid citation pair.");
    }
    const edge = {
      id: String(index + 1), source_publication_id: from, target_publication_id: to,
      match_method: row.match_method || "manual",
      match_confidence: row.match_confidence || "manual",
      matched_reference_text: row.reference || undefined
    };
    return allowPartial && !citationEdgeSchema.safeParse(edge).success ? [] : [edge];
  });
  const parsed = visualizationDataSchema.safeParse({
    researcher: {
      name: metadata.researcher || (allowPartial ? "" : file.name.replace(/\.xlsx$/i, "")),
      homepage: metadata.homepage || undefined,
      orcid: metadata.orcid || undefined
    },
    publications, citationEdges,
    pdfAnalysis: readAnalysis(workbook, metadata),
    mapSettings: { ...Object.fromEntries(settingKeys.map((key) => [key, metadata[key]])), kmeans_labels: labels }
  });
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new Error(`Invalid workbook data at ${issue.path.join(".")}: ${issue.message}`);
  }
  return parsed.data;
}

function readAnalysis(workbook: Workbook, metadata: Record<string, string>): VisualizationData["pdfAnalysis"] {
  const sheet = workbook.getWorksheet("PDF analysis");
  if (!sheet || metadata.pdf_analysis_format !== "1") return;
  const entries = new Map<string, { bibtexKey: string; sha256: string; referenceText: string }>();
  sheet.eachRow((row, index) => {
    if (index === 1) return;
    const bibtexKey = row.getCell(1).text;
    const sha256 = row.getCell(2).text;
    const entry = entries.get(bibtexKey) ?? { bibtexKey, sha256, referenceText: "" };
    if (entry.sha256 === sha256) {
      entry.referenceText += row.getCell(3).text;
      entries.set(bibtexKey, entry);
    }
  });
  const parsed = pdfCitationAnalysisSchema.safeParse({
    sources: [...entries.values()], reused: Number(metadata.pdf_analysis_reused || 0), extracted: Number(metadata.pdf_analysis_extracted || 0)
  });
  return parsed.success ? parsed.data : undefined;
}

function replaceSheet(workbook: Workbook, name: string, headers: string[]) {
  const previous = workbook.getWorksheet(name);
  if (previous) workbook.removeWorksheet(previous.id);
  const result = workbook.addWorksheet(name, { views: [{ state: "frozen", ySplit: 1 }] });
  result.columns = headers.map((header) => ({
    header, width: header === "title" ? 55 : ["authors", "abstract", "bibtex", "pdf_path"].includes(header) ? 35 : 23
  }));
  result.getRow(1).font = { bold: true };
  return result;
}

async function workbookFile(workbook: Workbook, name: string): Promise<File> {
  const bytes = new Uint8Array(await workbook.xlsx.writeBuffer());
  return new File([bytes], name, { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}

export async function createPublicationWorkbook(data: VisualizationData, researcher: string, options?: {
  template?: File;
  pdfLinksCleared?: boolean;
}): Promise<File> {
  const workbook = await loadWorkbook(options?.template);
  const profile = rows(workbook.getWorksheet("Profile"));
  const linksCleared = options?.pdfLinksCleared === true;
  const sheet = (name: string, headers: string[]) => replaceSheet(workbook, name, headers);
  const previousCache = workbook.getWorksheet("PDF analysis");
  if (previousCache) workbook.removeWorksheet(previousCache.id);
  const previousLabels = workbook.getWorksheet("Cluster labels");
  if (previousLabels) workbook.removeWorksheet(previousLabels.id);
  const publications = sheet("Publications", publicationColumns);
  const keys = new Map(data.publications.map((paper) => [paper.id, paper.bibtex_key ?? paper.id]));
  for (const paper of data.publications) {
    publications.addRow([
      keys.get(paper.id), paper.title, paper.authors.join(" and "), paper.year,
      ["book", "journal", "conference"].includes(paper.type) ? paper.type : "other",
      paper.venue, paper.doi, paper.files.pdf, paper.page_count,
      paper.total_citations === undefined ? paper.citation_count : paper.total_citations,
      paper.keywords.map(({ label }) => label).join(", "), paper.abstract, paper.bibtex, paper.id, paper.subtype
    ]);
  }
  const links = sheet("Citation links", citationColumns);
  for (const edge of data.citationEdges) {
    links.addRow([keys.get(edge.source_publication_id), keys.get(edge.target_publication_id),
      edge.match_method, edge.match_confidence, edge.matched_reference_text]);
  }
  const profileSheet = sheet("Profile", ["field", "value"]);
  const managed = new Set(["researcher", "pdf_links_cleared", ...settingKeys]);
  for (const row of profile) {
    if (!managed.has(row.field) && !row.field?.startsWith("pdf_analysis_")) profileSheet.addRow([row.field, row.value]);
  }
  profileSheet.addRow(["researcher", researcher]);
  for (const field of ["homepage", "orcid"] as const) {
    if (data.researcher[field] && !profile.some(row => row.field === field)) {
      profileSheet.addRow([field, data.researcher[field]]);
    }
  }
  if (linksCleared) profileSheet.addRow(["pdf_links_cleared", "yes"]);
  for (const key of settingKeys) if (data.mapSettings?.[key]) profileSheet.addRow([key, data.mapSettings[key]]);
  if (data.pdfAnalysis) {
    profileSheet.addRow(["pdf_analysis_format", "1"]);
    profileSheet.addRow(["pdf_analysis_reused", data.pdfAnalysis.reused]);
    profileSheet.addRow(["pdf_analysis_extracted", data.pdfAnalysis.extracted]);
    const cache = sheet("PDF analysis", cacheColumns);
    cache.state = "hidden";
    for (const source of data.pdfAnalysis.sources) {
      for (const part of source.referenceText.match(/[\s\S]{1,12000}/gu) ?? [""]) {
        cache.addRow([source.bibtexKey, source.sha256, part]);
      }
    }
  }
  if (Object.keys(data.mapSettings?.kmeans_labels ?? {}).length) {
    const labels = sheet("Cluster labels", ["count", "label"]);
    for (const [count, names] of Object.entries(data.mapSettings!.kmeans_labels!)) {
      for (const label of names) labels.addRow([count, label]);
    }
  }
  writeInstructions(workbook);
  return workbookFile(workbook, options?.template?.name ?? workbookFilename(researcher));
}

export async function updatePublicationWorkbook(file: File | undefined, researcher: string, edit:
  | { action: "researcher"; name: string; homepage: string; orcid: string; scholarUrl: string; websites: string }
  | { action: "clear-bibliography" | "clear-pdfs" | "clear-citations" | "discover-pdfs" }
  | { action: "link-pdf"; key: string; path: string }
  | { action: "link-pdfs"; paths: ReadonlyMap<string, string> }
): Promise<File> {
  const workbook = await loadWorkbook(file);
  function getSheet(name: string, columns: string[]) {
    return workbook.getWorksheet(name) ?? replaceSheet(workbook, name, columns);
  }
  const publications = getSheet("Publications", publicationColumns);
  const profile = getSheet("Profile", ["field", "value"]);
  function setField(key: string, value: string) {
    let found = false;
    profile.eachRow((row, index) => {
      if (index > 1 && row.getCell(1).text === key) {
        const cell = row.getCell(2);
        cell.value = value;
        if (value.includes("\n")) cell.alignment = { wrapText: true, vertical: "top" };
        found = true;
      }
    });
    if (!found) {
      const row = profile.addRow([key, value]);
      if (value.includes("\n")) row.getCell(2).alignment = { wrapText: true, vertical: "top" };
    }
  }
  if (!file) setField("researcher", researcher);
  if (edit.action === "researcher") {
    setField("researcher", edit.name);
    setField("homepage", edit.homepage);
    setField("orcid", edit.orcid);
    setField("scholar_url", edit.scholarUrl);
    setField("websites", edit.websites);
  }
  if (edit.action === "discover-pdfs") setField("pdf_links_cleared", "");
  if (edit.action === "clear-bibliography") publications.spliceRows(2, publications.rowCount);
  if (edit.action === "clear-pdfs" || edit.action === "link-pdf" || edit.action === "link-pdfs") {
    const paths = edit.action === "link-pdfs" ? edit.paths : edit.action === "link-pdf" ? new Map([[edit.key, edit.path]]) : undefined;
    let keyColumn = 0;
    let pdfColumn = 0;
    publications.getRow(1).eachCell((cell, index) => {
      if (cell.text.trim().toLowerCase() === "bibtex_key") keyColumn = index;
      if (cell.text.trim().toLowerCase() === "pdf_path") pdfColumn = index;
    });
    if (pdfColumn === 0) {
      pdfColumn = publications.getRow(1).cellCount + 1;
      publications.getRow(1).getCell(pdfColumn).value = "pdf_path";
    }
    publications.eachRow((row, index) => {
      if (index === 1) return;
      if (edit.action === "clear-pdfs") row.getCell(pdfColumn).value = null;
      else if (paths && keyColumn) {
        const path = paths.get(row.getCell(keyColumn).text);
        if (path) row.getCell(pdfColumn).value = path;
      }
    });
    if (edit.action === "clear-pdfs") setField("pdf_links_cleared", "yes");
  }
  if (edit.action === "clear-bibliography" || edit.action === "clear-pdfs" || edit.action === "clear-citations") {
    replaceSheet(workbook, "Citation links", citationColumns);
    const cache = workbook.getWorksheet("PDF analysis");
    if (cache) workbook.removeWorksheet(cache.id);
    for (const key of ["format", "reused", "extracted"]) setField("pdf_analysis_" + key, "");
  } else getSheet("Citation links", citationColumns);
  let filename = file?.name ?? workbookFilename(researcher);
  if (edit.action === "researcher" && edit.name.trim()
    && (!file || file.name.toLowerCase() === workbookFilename("").toLowerCase())) {
    filename = workbookFilename(edit.name);
  }
  writeInstructions(workbook);
  return workbookFile(workbook, filename);
}

function writeInstructions(workbook: Workbook) {
  const sheet = replaceSheet(workbook, "Instructions", ["Topic", "What to do"]);
  sheet.getColumn(1).width = 32;
  sheet.getColumn(2).width = 110;
  for (const [topic, text] of instructionRows) {
    const row = sheet.addRow([topic, text]);
    row.getCell(1).alignment = { vertical: "top", wrapText: true };
    row.getCell(2).alignment = { vertical: "top", wrapText: true };
    row.height = Math.min(96, 30 + Math.ceil(text.length / 90) * 15);
  }
  const ordered = [sheet, ...workbook.worksheets.filter((item) => item.id !== sheet.id)];
  ordered.forEach((item, index) => {
    (item as Worksheet & { orderNo: number }).orderNo = index;
  });
  workbook.views = [{
    x: 0, y: 0, width: 12000, height: 8000, firstSheet: 0, activeTab: 0, visibility: "visible"
  }];
}
