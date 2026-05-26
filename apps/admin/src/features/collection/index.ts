export {
  fetchDblpProfile,
  fetchDblpPublications,
  parseDblpXml,
  dblpUrlToXml,
  makeDblpId,
  generateDblpBibtexUrl,
  type DblpImportResult,
} from "./dblp";

export {
  normalizeTitle,
  matchByDoi,
  matchByTitle,
  fuzzyTitleMatch,
  findMatches,
  type MatchCandidate,
} from "./matching";

export {
  parseScholarCsv,
  isScholarBrowserAvailable,
  type ScholarProfile,
  type ScholarPublication,
  type ScholarImportResult,
} from "./scholar";
