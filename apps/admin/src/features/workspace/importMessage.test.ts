import { describe, expect, it } from "vitest";

import { formatBibtexImportMessage } from "./importMessage";

describe("formatBibtexImportMessage", () => {
  it("does not call file duplicates already stored", () => {
    expect(formatBibtexImportMessage({ imported: 495, existing: 0, duplicates: 29 }))
      .toBe("Imported 495 BibTeX publications; 29 duplicate entries in the file skipped.");
  });

  it("mentions already stored papers only when they were in the workspace", () => {
    expect(formatBibtexImportMessage({ imported: 10, existing: 5, duplicates: 1 }))
      .toBe("Imported 10 BibTeX publications; 5 already stored; 1 duplicate entry in the file skipped.");
  });
});
