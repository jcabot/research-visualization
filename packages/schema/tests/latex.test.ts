import { describe, expect, it } from "vitest";
import { decodeBibtexText, isSameAuthor } from "../src/latex";

describe("decodeBibtexText", () => {
  it("decodes leftover LaTeX accents in author names", () => {
    expect(decodeBibtexText("Claris\\'o")).toBe("Clarisó");
    expect(decodeBibtexText("Claris{\\'o}")).toBe("Clarisó");
    expect(decodeBibtexText("Claris\\o")).toBe("Clarisø");
    expect(decodeBibtexText("M{\\\"u}ller")).toBe("Müller");
  });
});

describe("isSameAuthor", () => {
  it("treats BibTeX last-first order as the same person as the profile name", () => {
    expect(isSameAuthor("Cabot, Jordi", "Jordi Cabot")).toBe(true);
    expect(isSameAuthor("J. Cabot", "Jordi Cabot")).toBe(true);
    expect(isSameAuthor("Jordi Cabot", "Jordi Cabot")).toBe(true);
    expect(isSameAuthor("Claris{\\'o}, Robert", "Jordi Cabot")).toBe(false);
    expect(isSameAuthor("Robert Clarisó", "Jordi Cabot")).toBe(false);
  });
});
