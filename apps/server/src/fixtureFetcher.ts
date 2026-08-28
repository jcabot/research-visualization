import { readFileSync } from "node:fs";

const dblpXml = readFileSync(new URL("../test/fixtures/dblp.xml", import.meta.url), "utf8");
const scholarHtml = readFileSync(new URL("../test/fixtures/scholar.html", import.meta.url), "utf8");

export const fixtureFetcher: typeof fetch = async (input, init) => {
  const url = String(input);
  if (url.includes("dblp.org")) {
    return new Response(dblpXml, {
      status: 200,
      headers: { "content-type": "application/xml" }
    });
  }
  if (url.includes("scholar.google")) {
    return new Response(scholarHtml, {
      status: 200,
      headers: { "content-type": "text/html" }
    });
  }
  return fetch(input, init);
};
