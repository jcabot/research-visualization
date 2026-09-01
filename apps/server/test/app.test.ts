import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { createApp } from "../src/app";

const JWT_SECRET = "test-only-secret-that-is-at-least-thirty-two-characters";
const scholarFixture = new URL("./fixtures/scholar.html", import.meta.url);

describe("server API", () => {
  let dataDir: string;
  let scholarHtml: string;

  beforeEach(async () => {
    dataDir = await mkdtemp(path.join(os.tmpdir(), "research-vis-server-"));
    scholarHtml = await readFile(scholarFixture, "utf8");
  });

  afterEach(async () => {
    await rm(dataDir, { recursive: true, force: true });
  });

  it("creates cookie sessions, returns the current user, and enforces CSRF", async () => {
    const app = await createApp({ dataDir, jwtSecret: JWT_SECRET });
    const agent = request.agent(app);
    const signup = await signUp(agent, "first@example.com");
    const setCookies = ([] as string[]).concat(signup.response.headers["set-cookie"] ?? []);

    expect(setCookies.join(";")).toContain("HttpOnly");
    expect(setCookies.join(";")).toContain("SameSite=Lax");

    const me = await agent.get("/api/auth/me").expect(200);
    expect(me.body.user.email).toBe("first@example.com");

    await agent
      .put("/api/workspace/profile")
      .send({ name: "No token" })
      .expect(403);
    await agent
      .put("/api/workspace/profile")
      .set("x-csrf-token", signup.csrfToken)
      .send({ name: "Alex" })
      .expect(200);
  });

  it("strictly isolates each authenticated user's workspace", async () => {
    const app = await createApp({ dataDir, jwtSecret: JWT_SECRET });
    const firstAgent = request.agent(app);
    const secondAgent = request.agent(app);
    const first = await signUp(firstAgent, "first@example.com");
    await signUp(secondAgent, "second@example.com");

    await firstAgent
      .put("/api/workspace/profile")
      .set("x-csrf-token", first.csrfToken)
      .send({ name: "Private Researcher", orcid: "0000-0002-1825-0097" })
      .expect(200);

    const firstWorkspace = await firstAgent.get("/api/workspace").expect(200);
    const secondWorkspace = await secondAgent.get("/api/workspace").expect(200);
    expect(firstWorkspace.body.profile.name).toBe("Private Researcher");
    expect(secondWorkspace.body.profile.name).toBe("");
    expect(secondWorkspace.body.profile.orcid).toBe("");
    expect(firstWorkspace.body.profile.orcid).toBe("0000-0002-1825-0097");
  });

  it("validates and persists profile updates", async () => {
    const app = await createApp({ dataDir, jwtSecret: JWT_SECRET });
    const agent = request.agent(app);
    const { csrfToken } = await signUp(agent, "profile@example.com");

    await agent
      .put("/api/workspace/profile")
      .set("x-csrf-token", csrfToken)
      .send({ scholarUrl: "https://attacker.example/citations?user=abc" })
      .expect(400);
    await agent
      .put("/api/workspace/profile")
      .set("x-csrf-token", csrfToken)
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
      .set("x-csrf-token", csrfToken)
      .send({ orcid: "0000-0001" })
      .expect(400);
    await agent
      .put("/api/workspace/profile")
      .set("x-csrf-token", csrfToken)
      .send({ orcid: "0000-0002-1825-0097" })
      .expect(200);
    await agent
      .put("/api/workspace/profile")
      .set("x-csrf-token", csrfToken)
      .send({ orcid: "" })
      .expect(200);
  });

  it("imports incrementally then clears analysis data while retaining the profile", async () => {
    const fetcher: typeof fetch = async () => new Response(scholarHtml, {
      status: 200,
      headers: { "content-type": "text/html" }
    });
    const app = await createApp({ dataDir, jwtSecret: JWT_SECRET, fetcher });
    const agent = request.agent(app);
    const { csrfToken } = await signUp(agent, "importer@example.com");
    await agent
      .put("/api/workspace/profile")
      .set("x-csrf-token", csrfToken)
      .send({ name: "Alex Smith", scholarUrl: "https://scholar.google.com/citations?user=abc" })
      .expect(200);

    const firstImport = await agent
      .post("/api/imports/scholar")
      .set("x-csrf-token", csrfToken)
      .expect(200);
    expect(firstImport.body).toMatchObject({ imported: 2, existing: 0, total: 2 });
    const secondImport = await agent
      .post("/api/imports/scholar")
      .set("x-csrf-token", csrfToken)
      .expect(200);
    expect(secondImport.body).toMatchObject({ imported: 0, existing: 2, total: 2 });

    const cleared = await agent
      .delete("/api/workspace/publications")
      .set("x-csrf-token", csrfToken)
      .expect(200);
    expect(cleared.body.profile.name).toBe("Alex Smith");
    expect(cleared.body.profile.scholarUrl).toBe("https://scholar.google.com/citations?user=abc");
    expect(cleared.body.publications).toEqual([]);
    expect(cleared.body.citationEdges).toEqual([]);
    expect(cleared.body.reviewIssues).toEqual([]);
    expect(cleared.body.collectionLog).toEqual([]);
    expect(cleared.body.lastImports).toEqual({});
  });

  it("treats duplicate BibTeX entries as file duplicates, not leftover stored papers", async () => {
    const app = await createApp({ dataDir, jwtSecret: JWT_SECRET });
    const agent = request.agent(app);
    const { csrfToken } = await signUp(agent, "bibtex@example.com");
    const bibtex = [
      "@article{one, title = {Same Paper}, author = {Cabot, Jordi}, year = {2021}, doi = {10.1000/same}}",
      "@article{two, title = {Same Paper}, author = {Cabot, Jordi}, year = {2021}, doi = {10.1000/same}}",
      "@article{three, title = {Other Paper}, author = {Cabot, Jordi}, year = {2020}}"
    ].join("\n");

    const firstImport = await agent
      .post("/api/imports/bibtex")
      .set("x-csrf-token", csrfToken)
      .attach("bibtex", Buffer.from(bibtex), { filename: "papers.bib", contentType: "text/plain" })
      .expect(201);
    expect(firstImport.body).toMatchObject({ imported: 2, existing: 0, duplicates: 1, total: 2 });

    await agent
      .delete("/api/workspace/publications")
      .set("x-csrf-token", csrfToken)
      .expect(200);
    const afterDelete = await agent.get("/api/workspace").expect(200);
    expect(afterDelete.body.publications).toEqual([]);

    const secondImport = await agent
      .post("/api/imports/bibtex")
      .set("x-csrf-token", csrfToken)
      .attach("bibtex", Buffer.from(bibtex), { filename: "papers.bib", contentType: "text/plain" })
      .expect(201);
    expect(secondImport.body).toMatchObject({ imported: 2, existing: 0, duplicates: 1, total: 2 });
  });

  it("allows safe publication edits and stores PDFs under the authenticated user", async () => {
    const fetcher: typeof fetch = async () => new Response(scholarHtml);
    const app = await createApp({ dataDir, jwtSecret: JWT_SECRET, fetcher });
    const agent = request.agent(app);
    const { csrfToken } = await signUp(agent, "pdf@example.com");
    await agent
      .put("/api/workspace/profile")
      .set("x-csrf-token", csrfToken)
      .send({ scholarUrl: "https://scholar.google.com/citations?user=abc" })
      .expect(200);
    await agent.post("/api/imports/scholar").set("x-csrf-token", csrfToken).expect(200);
    const workspace = await agent.get("/api/workspace").expect(200);
    const publicationId = workspace.body.publications[0].id as string;

    const edited = await agent
      .patch(`/api/workspace/publications/${publicationId}`)
      .set("x-csrf-token", csrfToken)
      .send({ title: "Manual title", sources: { pdf: "https://attacker.example/file.pdf" } })
      .expect(400);
    expect(edited.body.error).toBe("Invalid request");
    await agent
      .patch(`/api/workspace/publications/${publicationId}`)
      .set("x-csrf-token", csrfToken)
      .send({ title: "Manual title" })
      .expect(200);
    const cited = await agent
      .patch(`/api/workspace/publications/${publicationId}`)
      .set("x-csrf-token", csrfToken)
      .send({ citation_count: 42 })
      .expect(200);
    expect(cited.body.publication.citation_count).toBe(42);
    await agent
      .patch(`/api/workspace/publications/${publicationId}`)
      .set("x-csrf-token", csrfToken)
      .send({ citation_count: -1 })
      .expect(400);

    const pdf = Buffer.from("%PDF-1.7\nfixture\n%%EOF");
    await agent
      .post(`/api/workspace/publications/${publicationId}/pdf`)
      .set("x-csrf-token", csrfToken)
      .attach("pdf", pdf, { filename: "paper.pdf", contentType: "application/pdf" })
      .expect(201);
    const download = await agent
      .get(`/api/workspace/publications/${publicationId}/pdf`)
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

  it("rejects invalid credentials and unauthenticated workspace access", async () => {
    const app = await createApp({ dataDir, jwtSecret: JWT_SECRET });
    const agent = request.agent(app);
    const { csrfToken } = await signUp(agent, "owner@example.com");

    await request(app)
      .post("/api/auth/login")
      .send({ email: "owner@example.com", password: "definitely-wrong-password" })
      .expect(401);
    await request(app).get("/api/workspace").expect(401);
    await request(app).post("/api/imports/scholar").expect(401);
    await agent
      .post("/api/imports/dblp")
      .set("x-csrf-token", csrfToken)
      .expect(404);
  });

  it("exposes a public health check and serves the built frontend", async () => {
    const publicDir = await mkdtemp(path.join(os.tmpdir(), "research-vis-public-"));
    await writeFile(path.join(publicDir, "index.html"), "<!doctype html><title>Research Atlas</title>");

    const app = await createApp({
      dataDir,
      jwtSecret: JWT_SECRET,
      publicDir
    });

    const health = await request(app).get("/api/health").expect(200);
    expect(health.body).toEqual({ ok: true });
    const spa = await request(app).get("/visualize").expect(200);
    expect(spa.text).toContain("Research Atlas");
  });
});

async function signUp(agent: ReturnType<typeof request.agent>, email: string) {
  const response = await agent
    .post("/api/auth/signup")
    .send({ email, password: "correct horse battery staple" })
    .expect(201);
  return {
    response,
    csrfToken: response.body.csrfToken as string
  };
}
