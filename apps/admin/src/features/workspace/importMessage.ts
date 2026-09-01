export type BibtexImportResult = {
  imported: number;
  existing: number;
  duplicates: number;
};

export function formatBibtexImportMessage(result: BibtexImportResult): string {
  const parts = [
    `Imported ${result.imported} BibTeX publication${result.imported === 1 ? "" : "s"}`
  ];
  if (result.existing > 0) {
    parts.push(`${result.existing} already stored`);
  }
  if (result.duplicates > 0) {
    parts.push(`${result.duplicates} duplicate ${result.duplicates === 1 ? "entry" : "entries"} in the file skipped`);
  }
  return `${parts.join("; ")}.`;
}
