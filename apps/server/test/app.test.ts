import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { createApp } from "../src/app";

const EDIT_HEADER = "X-Research-Atlas";
const scholarFixture = new URL("./fixtures/scholar.html", import.meta.url);

describe("server API", () => {
  let dataDir: string;
  let workspaceFile: string;
  let scholarHtml: string;

  beforeEach(async () => {
    dataDir = await mkdtemp(path.join(os.tmpdir(), "research-vis-server-"));
    workspaceFile = path.join(dataDir, "researcher.json");
    scholarHtml = await readFile(scholarFixture, "utf8");
  });

  afterEach(async () => {
    await rm(dataDir, { recursive: true, force: true });
  });

  it("shares one configured workspace with the visualizer across restarts", async () => {
    const app = await createApp({ workspaceFile });
    await request(app).put("/api/workspace/profile").set(EDIT_HEADER, "1")
      .send({ name: "Ada", scholarUrl: "https://scholar.google.com/citations?user=ada" }).expect(200);
    await request(app).post("/api/imports/bibtex").set(EDIT_HEADER, "1")
      .attach("bibtex", Buffer.from("@article{one, title={Notes}, author={Ada Lovelace}, year={1843}}"), "papers.bib")
      .expect(201);

    const saved = JSON.parse(await readFile(workspaceFile, "utf8"));
    expect(saved.profile.name).toBe("Ada");
    expect(saved.publications).toHaveLength(1);

    const reader = await createApp({ workspaceFile, readOnly: true });
    expect((await request(reader).get("/api/health").expect(200)).body.importEnabled).toBe(false);
    const { body } = await request(reader).get("/api/dataset").expect(200);
    expect(body).toMatchObject({ researcher: { name: "Ada" }, publications: [{ title: "Notes" }], citationEdges: [] });
    expect(body).not.toHaveProperty("profile");
    const exportedFile = path.join(dataDir, "export.json");
    await writeFile(exportedFile, JSON.stringify(body));
    const exportReader = await createApp({ workspaceFile: exportedFile, readOnly: true });
    expect((await request(exportReader).get("/api/dataset").expect(200)).body).toEqual(body);
    await request(reader).get("/api/workspace").expect(403);
    await request(reader).delete("/api/workspace/publications").set(EDIT_HEADER, "1").expect(403);
    await request(reader).post("/api/imports/bibtex").set(EDIT_HEADER, "1").expect(403);
  });

  it("validates and persists profile updates", async () => {
    const app = await createApp({ workspaceFile });
    const agent = request.agent(app);

    await agent
      .put("/api/workspace/profile")
      .set(EDIT_HEADER, "1")
      .send({ scholarUrl: "https://attacker.example/citations?user=abc" })
      .expect(400);
    await agent
      .put("/api/workspace/profile")
      .set(EDIT_HEADER, "1")
      .send({
        name: "Alex Smith",
        scholarUrl: "https://scholar.google.com/citations?user=abc",
        homepage: "https://example.com"
      })
      .expect(200);

    const workspace = await agent.get("/api/workspace").expect(200);
    expect(workspace.body.profile).toMatchObject({
      name: "Alex Smith",
      scholarUrl: "https://scholar.google.com/citations?user=abc",
      homepage: "https://example.com"
    });
    expect(workspace.body.profile).not.toHaveProperty("dblpUrl");
    expect(workspace.body).not.toHaveProperty("workspaceFolderHandle");

    await agent
      .put("/api/workspace/profile")
      .set(EDIT_HEADER, "1")
      .send({ orcid: "0000-0001" })
      .expect(400);
    await agent
      .put("/api/workspace/profile")
      .set(EDIT_HEADER, "1")
      .send({ orcid: "0000-0002-1825-0097" })
      .expect(200);
    await agent
      .put("/api/workspace/profile")
      .set(EDIT_HEADER, "1")
      .send({ orcid: "" })
      .expect(200);
  });

  it("imports incrementally then clears analysis data while retaining the profile", async () => {
    const fetcher: typeof fetch = async () => new Response(scholarHtml, {
      status: 200,
      headers: { "content-type": "text/html" }
    });
    const app = await createApp({ workspaceFile, fetcher });
    const agent = request.agent(app);
    await agent
      .put("/api/workspace/profile")
      .set(EDIT_HEADER, "1")
      .send({ name: "Alex Smith", scholarUrl: "https://scholar.google.com/citations?user=abc" })
      .expect(200);

    const firstImport = await agent
      .post("/api/imports/scholar")
      .set(EDIT_HEADER, "1")
      .expect(200);
    expect(firstImport.body).toMatchObject({ imported: 2, existing: 0, total: 2 });
    const secondImport = await agent
      .post("/api/imports/scholar")
      .set(EDIT_HEADER, "1")
      .expect(200);
    expect(secondImport.body).toMatchObject({ imported: 0, existing: 2, total: 2 });

    const cleared = await agent
      .delete("/api/workspace/publications")
      .set(EDIT_HEADER, "1")
      .expect(200);
    expect(cleared.body.profile.name).toBe("Alex Smith");
    expect(cleared.body.profile.scholarUrl).toBe("https://scholar.google.com/citations?user=abc");
    expect(cleared.body.publications).toEqual([]);
    expect(cleared.body.citationEdges).toEqual([]);
    expect(cleared.body.collectionLog).toEqual([]);
    expect(cleared.body.lastImports).toEqual({});
  });

  it("treats duplicate BibTeX entries as file duplicates, not leftover stored papers", async () => {
    const app = await createApp({ workspaceFile });
    const agent = request.agent(app);
    const bibtex = [
      "@article{one, title = {Same Paper}, author = {Cabot, Jordi}, year = {2021}, doi = {10.1000/same}}",
      "@article{two, title = {Same Paper}, author = {Cabot, Jordi}, year = {2021}, doi = {10.1000/same}}",
      "@article{three, title = {Other Paper}, author = {Cabot, Jordi}, year = {2020}}"
    ].join("\n");

    const firstImport = await agent
      .post("/api/imports/bibtex")
      .set(EDIT_HEADER, "1")
      .attach("bibtex", Buffer.from(bibtex), { filename: "papers.bib", contentType: "text/plain" })
      .expect(201);
    expect(firstImport.body).toMatchObject({ imported: 2, existing: 0, duplicates: 1, total: 2 });

    await agent
      .delete("/api/workspace/publications")
      .set(EDIT_HEADER, "1")
      .expect(200);
    const afterDelete = await agent.get("/api/workspace").expect(200);
    expect(afterDelete.body.publications).toEqual([]);

    const secondImport = await agent
      .post("/api/imports/bibtex")
      .set(EDIT_HEADER, "1")
      .attach("bibtex", Buffer.from(bibtex), { filename: "papers.bib", contentType: "text/plain" })
      .expect(201);
    expect(secondImport.body).toMatchObject({ imported: 2, existing: 0, duplicates: 1, total: 2 });
  });

  it("allows safe publication edits and stores and serves PDFs for the configured workspace", async () => {
    const fetcher: typeof fetch = async () => new Response(scholarHtml);
    const app = await createApp({ workspaceFile, fetcher });
    const agent = request.agent(app);
    await agent
      .put("/api/workspace/profile")
      .set(EDIT_HEADER, "1")
      .send({ scholarUrl: "https://scholar.google.com/citations?user=abc" })
      .expect(200);
    await agent.post("/api/imports/scholar").set(EDIT_HEADER, "1").expect(200);
    const workspace = await agent.get("/api/workspace").expect(200);
    const publicationId = workspace.body.publications[0].id as string;

    const edited = await agent
      .patch(`/api/workspace/publications/${publicationId}`)
      .set(EDIT_HEADER, "1")
      .send({ title: "Manual title", sources: { pdf: "https://attacker.example/file.pdf" } })
      .expect(400);
    expect(edited.body.error).toBe("Invalid request");
    await agent
      .patch(`/api/workspace/publications/${publicationId}`)
      .set(EDIT_HEADER, "1")
      .send({ title: "Manual title" })
      .expect(200);
    const cited = await agent
      .patch(`/api/workspace/publications/${publicationId}`)
      .set(EDIT_HEADER, "1")
      .send({ citation_count: 42 })
      .expect(200);
    expect(cited.body.publication.citation_count).toBe(42);
    await agent
      .patch(`/api/workspace/publications/${publicationId}`)
      .set(EDIT_HEADER, "1")
      .send({ citation_count: -1 })
      .expect(400);

    const pdf = Buffer.from("%PDF-1.7\nfixture\n%%EOF");
    const uploaded = await agent
      .post(`/api/workspace/publications/${publicationId}/pdf`)
      .set(EDIT_HEADER, "1")
      .attach("pdf", pdf, { filename: "paper.pdf", contentType: "application/pdf" })
      .expect(201);
    const reference = `researcher.json.pdfs/${publicationId}.pdf`;
    expect(uploaded.body.publication.files.pdf).toBe(reference);
    expect(await readFile(path.join(dataDir, reference))).toEqual(pdf);

    const exported = await agent.get("/api/dataset?download=1").expect(200);
    expect(exported.body.publications[0].files.pdf).toBe(reference);
    const exportedFile = path.join(dataDir, "publications.json");
    await writeFile(exportedFile, JSON.stringify(exported.body));
    const reader = await createApp({ workspaceFile: exportedFile, readOnly: true });
    const view = await request(reader).get("/api/dataset").expect(200);
    const pdfUrl = view.body.publications[0].files.pdf as string;
    expect(pdfUrl).toBe(`/api/workspace/publications/${publicationId}/pdf`);

    const download = await request(reader)
      .get(pdfUrl)
      .buffer(true)
      .parse((response, callback) => {
        const chunks: Buffer[] = [];
        response.on("data", (chunk: Buffer) => chunks.push(chunk));
        response.on("end", () => callback(null, Buffer.concat(chunks)));
      })
      .expect("Content-Type", /application\/pdf/)
      .expect(200);
    expect(download.body).toEqual(pdf);
  });

  it("allows local API access and requires the application header for edits", async () => {
    const app = await createApp({ workspaceFile });
    await request(app).get("/api/workspace").expect(200);
    await request(app).get("/api/dataset").set("Host", "example.com").expect(403);
    await request(app).put("/api/workspace/profile").send({ name: "Rejected" }).expect(403);
    await request(app).put("/api/workspace/profile").set("Host", "example.com").set(EDIT_HEADER, "1")
      .send({ name: "Rejected" }).expect(403);
    await request(app).post("/api/imports/dblp").set(EDIT_HEADER, "1").expect(404);
    await request(app).post("/api/auth/signup").set(EDIT_HEADER, "1").expect(404);
  });

  it("analyzes staged folder inputs with the chosen citation source", async () => {
    const data = { researcher: { name: "Ada" }, publications: [], citationEdges: [] };
    const app = await createApp({
      workspaceFile,
      analyzeMap: async (folder, _signal, mode) => {
        expect(mode).toBe("pdf");
        expect(await readFile(path.join(folder, "pdfs", "Paper one.pdf"), "utf8")).toBe("%PDF-source");
        expect(await readFile(path.join(folder, "publications.bib"), "utf8")).toBe("BibTeX source");
        return data;
      }
    });
    function upload(pdfPath: string) {
      return request(app).post("/api/imports/publication-map").set(EDIT_HEADER, "1")
        .field("paths", JSON.stringify(["publications.bib", "publications.xlsx", pdfPath]))
        .field("citationMode", "pdf")
        .attach("files", Buffer.from("BibTeX source"), "publications.bib")
        .attach("files", Buffer.from("Workbook source"), "publications.xlsx")
        .attach("files", Buffer.from("%PDF-source"), "paper.pdf");
    }
    expect((await upload("pdfs/Paper one.pdf").expect(200)).body).toEqual(data);
    await upload("../Paper one.pdf").expect(400);
    const reader = await createApp({ workspaceFile, readOnly: true });
    await request(reader).post("/api/imports/publication-map").set(EDIT_HEADER, "1").expect(403);
  });

  it("fetches an open PDF for the import page to store locally", async () => {
    const pdf = Buffer.from("%PDF-1.4\ntrailer\n%%EOF");
    const fetcher: typeof fetch = async (input) => {
      const url = String(input);
      if (url === "https://example.org/paper.pdf") {
        return new Response(pdf, { status: 200, headers: { "content-type": "application/pdf", "content-length": String(pdf.length) } });
      }
      return new Response("missing", { status: 404 });
    };
    const app = await createApp({ workspaceFile, fetcher });
    const saved = await request(app).post("/api/imports/pdf").set(EDIT_HEADER, "1")
      .send({ url: "https://example.org/paper.pdf" }).expect(200);
    expect(saved.headers["content-type"]).toMatch(/application\/pdf/);
    expect(Buffer.isBuffer(saved.body) ? saved.body.subarray(0, 5).toString() : String(saved.body).slice(0, 5)).toBe("%PDF-");
    await request(app).post("/api/imports/pdf").set(EDIT_HEADER, "1").send({ url: "http://example.org/paper.pdf" }).expect(400);
    await request(app).post("/api/imports/pdf").send({ url: "https://example.org/paper.pdf" }).expect(403);
  });

  it("exposes a public health check and serves the built frontend", async () => {
    const publicDir = dataDir;
    await writeFile(path.join(publicDir, "index.html"), "<!doctype html><title>Research Atlas</title>");

    const app = await createApp({
      workspaceFile,
      publicDir
    });

    const health = await request(app).get("/api/health").expect(200);
    expect(health.body).toEqual({ ok: true, importEnabled: true });
    const spa = await request(app).get("/visualize").expect(200);
    expect(spa.text).toContain("Research Atlas");
  });
});
