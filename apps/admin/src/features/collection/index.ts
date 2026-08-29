export {
  normalizeTitle,
  matchByDoi,
  matchByTitle,
  fuzzyTitleMatch,
  findMatches,
  type MatchCandidate
} from "./matching";

export {
  parseScholarCsv,
  isScholarBrowserAvailable,
  type ScholarProfile,
  type ScholarPublication,
  type ScholarImportResult
} from "./scholar";
