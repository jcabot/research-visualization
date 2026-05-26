/**
 * Node CLI script to fetch a DBLP profile and output publications as JSON.
 *
 * Usage:
 *   npx tsx apps/admin/src/features/collection/dblp-fetch-script.ts https://dblp.org/pid/18/948
 *   npx tsx apps/admin/src/features/collection/dblp-fetch-script.ts https://dblp.org/pid/18/948 -o output.json
 */
import { writeFileSync } from "node:fs";
import { JSDOM } from "jsdom";
import { dblpUrlToXml, parseDblpXml } from "./dblp.js";

async function main() {
  const args = process.argv.slice(2);
  if (args.length === 0 || args.includes("--help") || args.includes("-h")) {
    console.error("Usage: npx tsx dblp-fetch-script.ts <DBLP_URL> [-o output.json]");
    process.exit(1);
  }

  const dblpUrl = args[0];
  const outFlagIdx = args.indexOf("-o");
  const outputFile = outFlagIdx !== -1 ? args[outFlagIdx + 1] : null;

  const xmlUrl = dblpUrlToXml(dblpUrl);
  if (!xmlUrl) {
    console.error("Could not extract PID from DBLP URL:", dblpUrl);
    process.exit(1);
  }

  console.error(`Fetching ${xmlUrl} ...`);
  const response = await fetch(xmlUrl);
  if (!response.ok) {
    console.error(`DBLP returned HTTP ${response.status}`);
    process.exit(1);
  }
  const xmlText = await response.text();
  console.error(`Received ${xmlText.length} bytes of XML`);

  // Inject jsdom's DOMParser into globalThis so parseDblpXml works
  const { window } = new JSDOM("");
  globalThis.DOMParser = window.DOMParser as unknown as typeof DOMParser;

  const result = parseDblpXml(xmlText);

  if (result.errors.length > 0) {
    console.error(`Warnings (${result.errors.length}):`);
    for (const err of result.errors) console.error(`  - ${err}`);
  }

  console.error(`Parsed ${result.publications.length} publications`);

  const json = JSON.stringify(result.publications, null, 2);

  if (outputFile) {
    writeFileSync(outputFile, json, "utf-8");
    console.error(`Written to ${outputFile}`);
  } else {
    process.stdout.write(json + "\n");
  }
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
