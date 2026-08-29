import { readFileSync } from "node:fs";

const scholarHtml = readFileSync(new URL("../test/fixtures/scholar.html", import.meta.url), "utf8");

export const fixtureFetcher: typeof fetch = async (input, init) => {
  const url = String(input);
  if (url.includes("scholar.google")) {
    return new Response(scholarHtml, {
      status: 200,
      headers: { "content-type": "text/html" }
    });
  }
  return fetch(input, init);
};
