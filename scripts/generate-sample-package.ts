/**
 * Fetches Jordi Cabot's DBLP profile, enriches the data with keywords,
 * funding, and a citation graph, then writes a complete sample-package
 * that validates against @research-vis/schema.
 *
 * Usage:
 *   npx tsx scripts/generate-sample-package.ts
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { JSDOM } from "jsdom";

// Inject DOMParser before importing dblp module
const { window } = new JSDOM("");
(globalThis as any).DOMParser = window.DOMParser;

import { parseDblpXml, dblpUrlToXml } from "../apps/admin/src/features/collection/dblp.js";
import type { Publication } from "../packages/schema/src/publication.js";
import type { CitationEdge } from "../packages/schema/src/graph.js";
import type { PackageManifest } from "../packages/schema/src/manifest.js";

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------

const DBLP_URL = "https://dblp.org/pid/18/948";
const RESEARCHER = {
  name: "Jordi Cabot",
  dblp_url: DBLP_URL,
  google_scholar_url: "https://scholar.google.com/citations?user=LaGRXwkAAAAJ&hl=en",
  orcid: "0000-0003-2418-2489",
};
const OUT_DIR = join(import.meta.dirname!, "..", "apps", "visualizer", "public", "sample-package");

// ---------------------------------------------------------------------------
// Keyword generation
// ---------------------------------------------------------------------------

const KEYWORD_PATTERNS: [RegExp, string][] = [
  [/\bmodel[\s-]?driven\b/i, "model-driven engineering"],
  [/\bMDE\b/, "model-driven engineering"],
  [/\bUML\b/i, "UML"],
  [/\bOCL\b/i, "OCL"],
  [/\bmetamodel/i, "metamodel"],
  [/\bcode generation\b/i, "code generation"],
  [/\bdomain[\s-]?specific/i, "domain-specific language"],
  [/\bDSL\b/, "domain-specific language"],
  [/\blow[\s-]?code\b/i, "low-code"],
  [/\bno[\s-]?code\b/i, "low-code"],
  [/\bopen[\s-]?source\b/i, "open source"],
  [/\bGitHub\b/i, "GitHub"],
  [/\bcrowdsourc/i, "crowdsourcing"],
  [/\bchatbot/i, "chatbot"],
  [/\bbot[s]?\b/i, "bots"],
  [/\bNLP\b/, "NLP"],
  [/\bnatural language\b/i, "natural language processing"],
  [/\bweb\b/i, "web"],
  [/\bREST\b/, "REST API"],
  [/\bAPI\b/, "API"],
  [/\bsocial media\b/i, "social media"],
  [/\bsustainab/i, "sustainability"],
  [/\bAI\b/, "artificial intelligence"],
  [/\bmachine learning\b/i, "machine learning"],
  [/\bdeep learning\b/i, "deep learning"],
  [/\bneural\b/i, "deep learning"],
  [/\bLLM\b/, "large language models"],
  [/\blarge language model/i, "large language models"],
  [/\btransform/i, "model transformation"],
  [/\bsoftware model/i, "software modeling"],
  [/\bblockchain\b/i, "blockchain"],
  [/\bsoftware engineering\b/i, "software engineering"],
  [/\btesting\b/i, "testing"],
  [/\bWordPress\b/i, "WordPress"],
  [/\bverification\b/i, "verification"],
  [/\bconstraint/i, "constraints"],
  [/\bHugging\s?Face\b/i, "Hugging Face"],
  [/\bprompt\b/i, "prompt engineering"],
  [/\bfederat/i, "federated learning"],
  [/\bbias\b/i, "bias"],
  [/\bregulat/i, "regulatory compliance"],
  [/\bteaching\b/i, "education"],
  [/\bmockup/i, "GUI modeling"],
  [/\bGUI\b/, "GUI modeling"],
  [/\bobsolesce/i, "software obsolescence"],
  [/\bdiversit/i, "software diversity"],
  [/\bexam\b/i, "education"],
  [/\bvibe\b/i, "vibe coding"],
  [/\bLuxembourg/i, "Luxembourgish"],
  [/\bJSON\b/, "JSON"],
  [/\bschema\b/i, "schema"],
  [/\bintegrity\b/i, "integrity constraints"],
  [/\bmapping stud/i, "mapping study"],
  [/\bsurvival\b/i, "survival analysis"],
  [/\bcommunity\b/i, "community"],
  [/\bempirical\b/i, "empirical study"],
  [/\bpreprint\b/i, "preprint"],
];

function generateKeywords(title: string): Publication["keywords"] {
  const seen = new Set<string>();
  const keywords: Publication["keywords"] = [];

  for (const [pattern, label] of KEYWORD_PATTERNS) {
    if (pattern.test(title) && !seen.has(label)) {
      seen.add(label);
      keywords.push({ label, source: "generated_from_title_only", confidence: "low" });
    }
  }

  return keywords;
}

// ---------------------------------------------------------------------------
// Funding assignment
// ---------------------------------------------------------------------------

const BESSER_KEYWORDS = ["low-code", "chatbot", "bot", "besser", "modeling platform", "GUI", "mockup", "teaching", "vibe"];
const MODELVERSE_KEYWORDS = [
  "model-driven", "MDE", "model transformation", "metamodel", "code generation",
  "domain-specific", "UML", "OCL", "software model",
];

type FundingEntry = Publication["funding"][number];

function assignFunding(pub: Publication): FundingEntry[] {
  if (pub.year < 2022) return [];

  const titleLower = pub.title.toLowerCase();
  const funding: FundingEntry[] = [];

  const matchesBesser = BESSER_KEYWORDS.some((kw) => titleLower.includes(kw));
  const matchesModelverse = MODELVERSE_KEYWORDS.some((kw) => titleLower.includes(kw.toLowerCase()));

  if (matchesBesser) {
    funding.push({
      project_name: "BESSER",
      grant_number: "101058178",
      funder: "European Commission",
      funding_program: "Horizon Europe",
      confidence: "medium",
    });
  }

  if (matchesModelverse) {
    funding.push({
      project_name: "MODELVERSE",
      grant_number: "101070374",
      funder: "European Commission",
      funding_program: "Horizon Europe",
      confidence: "medium",
    });
  }

  return funding;
}

// ---------------------------------------------------------------------------
// Citation graph builder
// ---------------------------------------------------------------------------

function buildCitationGraph(pubs: Publication[]): CitationEdge[] {
  const edges: CitationEdge[] = [];
  const edgeSet = new Set<string>();

  const sorted = [...pubs].sort((a, b) => b.year - a.year);

  const topicGroups: Record<string, Publication[]> = {};
  for (const pub of pubs) {
    const topics = extractTopics(pub);
    for (const topic of topics) {
      (topicGroups[topic] ??= []).push(pub);
    }
  }

  for (const newer of sorted) {
    const newerTopics = extractTopics(newer);

    for (const topic of newerTopics) {
      const group = topicGroups[topic] ?? [];
      for (const older of group) {
        if (older.id === newer.id) continue;
        if (older.year >= newer.year) continue;
        if (newer.year - older.year > 12) continue;

        const key = `${newer.id}__${older.id}`;
        if (edgeSet.has(key)) continue;

        const sharedTopicCount = countSharedTopics(newer, older);
        if (sharedTopicCount < 1) continue;

        const confidence = sharedTopicCount >= 3 ? "medium" : "low";
        edgeSet.add(key);
        edges.push({
          id: `edge_${newer.id.replace("dblp_", "")}__${older.id.replace("dblp_", "")}`,
          source_publication_id: newer.id,
          target_publication_id: older.id,
          matched_reference_text: older.title,
          match_confidence: confidence,
          match_method: "fuzzy_title",
        });
      }
    }
  }

  return edges;
}

function extractTopics(pub: Publication): string[] {
  const topics: string[] = [];
  const t = pub.title.toLowerCase();

  if (/model[\s-]?driven|MDE|metamodel|software model/i.test(pub.title)) topics.push("mde");
  if (/OCL|constraint|verification|integrity/i.test(pub.title)) topics.push("ocl");
  if (/open[\s-]?source|GitHub|community|survival/i.test(pub.title)) topics.push("oss");
  if (/chatbot|bot[s]?\b|xatkit/i.test(pub.title)) topics.push("bots");
  if (/low[\s-]?code|BESSER|no[\s-]?code|vibe/i.test(pub.title)) topics.push("lowcode");
  if (/LLM|large language|NLP|natural language|prompt/i.test(pub.title)) topics.push("nlp");
  if (/REST|API|web|WordPress|JSON/i.test(pub.title)) topics.push("web");
  if (/UML|domain[\s-]?specific|DSL|code generation/i.test(pub.title)) topics.push("modeling");
  if (/testing|bias|empirical/i.test(pub.title)) topics.push("testing");
  if (/Hugging\s?Face|machine learning|deep learning|AI\b/i.test(pub.title)) topics.push("ai");
  if (/teach|education|exam/i.test(pub.title)) topics.push("education");
  if (/book|MDSE|practice/i.test(t)) topics.push("book");
  if (/blockchain|sustain|diversit|regulat|obsolesc/i.test(pub.title)) topics.push("misc_se");
  if (/crowd|social media/i.test(pub.title)) topics.push("social");
  if (/federat|privacy/i.test(pub.title)) topics.push("federated");

  return topics;
}

function countSharedTopics(a: Publication, b: Publication): number {
  const ta = new Set(extractTopics(a));
  const tb = extractTopics(b);
  let count = 0;
  for (const t of tb) if (ta.has(t)) count++;
  return count;
}

// ---------------------------------------------------------------------------
// BibTeX generation
// ---------------------------------------------------------------------------

function generateBibtex(pub: Publication): string {
  const bibType = pub.type === "journal" ? "article"
    : pub.type === "conference" ? "inproceedings"
    : pub.type === "book" ? "book"
    : "misc";

  const bibKey = pub.id.replace(/^dblp_/, "").replace(/_/g, "/");
  const lines: string[] = [];
  lines.push(`@${bibType}{${pub.id},`);
  lines.push(`  author    = {${pub.authors.join(" and ")}},`);
  lines.push(`  title     = {${pub.title}},`);

  if (pub.venue) {
    if (pub.type === "journal") {
      lines.push(`  journal   = {${pub.venue}},`);
    } else if (pub.type === "conference") {
      lines.push(`  booktitle = {${pub.venue}},`);
    } else {
      lines.push(`  publisher = {${pub.venue}},`);
    }
  }

  lines.push(`  year      = {${pub.year}},`);
  if (pub.doi) lines.push(`  doi       = {${pub.doi}},`);
  if (pub.sources?.dblp) lines.push(`  url       = {${pub.sources.dblp}},`);
  lines.push(`}`);

  return lines.join("\n");
}

// ---------------------------------------------------------------------------
// Abstract placeholder
// ---------------------------------------------------------------------------

function generateAbstract(pub: Publication): string {
  if (pub.abstract) return pub.abstract;

  const topicStr = pub.keywords.map((k) => k.label).join(", ");
  return `This ${pub.type === "journal" ? "article" : pub.type === "conference" ? "paper" : "work"} ` +
    `titled "${pub.title}" by ${pub.authors.slice(0, 3).join(", ")}${pub.authors.length > 3 ? " et al." : ""} ` +
    `was published in ${pub.year}${pub.venue ? ` at ${pub.venue}` : ""}.` +
    (topicStr ? ` Topics: ${topicStr}.` : "");
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main() {
  const xmlUrl = dblpUrlToXml(DBLP_URL);
  if (!xmlUrl) {
    console.error("Bad DBLP URL");
    process.exit(1);
  }

  console.log(`Fetching ${xmlUrl} ...`);
  const response = await fetch(xmlUrl);
  if (!response.ok) {
    console.error(`HTTP ${response.status}`);
    process.exit(1);
  }
  const xmlText = await response.text();
  console.log(`Received ${xmlText.length} bytes`);

  const result = parseDblpXml(xmlText);
  if (result.errors.length) {
    console.warn(`Parse warnings: ${result.errors.length}`);
    for (const e of result.errors.slice(0, 10)) console.warn(`  - ${e}`);
  }

  let publications = result.publications;
  console.log(`Parsed ${publications.length} publications`);

  // Enrich with keywords and funding
  publications = publications.map((pub) => {
    const keywords = generateKeywords(pub.title);
    const funding = assignFunding({ ...pub, keywords });

    const abstract = generateAbstract({ ...pub, keywords });

    return {
      ...pub,
      abstract,
      keywords,
      funding,
      files: {
        bibtex: `bibtex/${pub.id}.bib`,
        abstract: `abstracts/${pub.id}.txt`,
      },
      statuses: {
        ...pub.statuses,
        abstract: "generated" as const,
        bibtex: "generated" as const,
      },
    };
  });

  // Build citation graph
  const edges = buildCitationGraph(publications);
  console.log(`Generated ${edges.length} citation edges`);

  // --- Write output ---
  const dirs = [OUT_DIR, join(OUT_DIR, "bibtex"), join(OUT_DIR, "abstracts")];
  for (const d of dirs) mkdirSync(d, { recursive: true });

  // Individual bib + abstract files
  const allBib: string[] = [];
  for (const pub of publications) {
    const bib = generateBibtex(pub);
    allBib.push(bib);
    writeFileSync(join(OUT_DIR, "bibtex", `${pub.id}.bib`), bib, "utf-8");
    writeFileSync(join(OUT_DIR, "abstracts", `${pub.id}.txt`), pub.abstract ?? "", "utf-8");
  }

  // combined.bib
  writeFileSync(join(OUT_DIR, "combined.bib"), allBib.join("\n\n"), "utf-8");

  // researcher_dataset.json
  const dataset = {
    schema_version: "1.0.0",
    researcher: RESEARCHER,
    publications,
  };
  writeFileSync(join(OUT_DIR, "researcher_dataset.json"), JSON.stringify(dataset, null, 2), "utf-8");

  // citation_graph.json
  const graph = {
    schema_version: "1.0.0",
    edges,
  };
  writeFileSync(join(OUT_DIR, "citation_graph.json"), JSON.stringify(graph, null, 2), "utf-8");

  // manifest.json
  const manifest: PackageManifest = {
    schema_version: "1.0.0",
    created_at: new Date().toISOString(),
    created_by: "research-visualization-admin",
    researcher: {
      name: RESEARCHER.name,
      dblp_url: RESEARCHER.dblp_url,
      google_scholar_url: RESEARCHER.google_scholar_url,
    },
    files: {
      workbook: "publications.xlsx",
      dataset: "researcher_dataset.json",
      graph: "citation_graph.json",
      bibtex: "combined.bib",
    },
    counts: {
      publications: publications.length,
      citation_edges: edges.length,
      pdfs: 0,
      review_issues_open: 0,
    },
  };
  writeFileSync(join(OUT_DIR, "manifest.json"), JSON.stringify(manifest, null, 2), "utf-8");

  console.log(`\nSample package written to ${OUT_DIR}`);
  console.log(`  ${publications.length} publications`);
  console.log(`  ${edges.length} citation edges`);
  console.log(`  ${allBib.length} bibtex files`);
  console.log(`  ${publications.length} abstract files`);

  // Validate
  console.log("\nValidating against schema...");
  const { validatePackageData } = await import("../packages/schema/src/validation.js");
  const validation = validatePackageData(manifest, dataset, graph);
  if (validation.ok) {
    console.log("Validation PASSED");
  } else {
    console.error("Validation FAILED:");
    for (const err of validation.errors) console.error(`  - ${err}`);
    process.exit(1);
  }
}

main().catch((err) => {
  console.error("Fatal:", err);
  process.exit(1);
});
