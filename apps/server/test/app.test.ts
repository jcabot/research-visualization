import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { createApp } from "../src/app";

const JWT_SECRET = "test-only-secret-that-is-at-least-thirty-two-characters";
const dblpFixture = new URL("./fixtures/dblp.xml", import.meta.url);

describe("server API", () => {
  let dataDir: string;
  let dblpXml: string;

  beforeEach(async () => {
    dataDir = await mkdtemp(path.join(os.tmpdir(), "research-vis-server-"));
    dblpXml = await readFile(dblpFixture, "utf8");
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
      .send({ name: "Private Researcher", orcid: "0000-0001" })
      .expect(200);

    const firstWorkspace = await firstAgent.get("/api/workspace").expect(200);
    const secondWorkspace = await secondAgent.get("/api/workspace").expect(200);
    expect(firstWorkspace.body.profile.name).toBe("Private Researcher");
    expect(secondWorkspace.body.profile.name).toBe("");
    expect(secondWorkspace.body.profile.orcid).toBe("");
  });

  it("validates and persists profile updates", async () => {
    const app = await createApp({ dataDir, jwtSecret: JWT_SECRET });
    const agent = request.agent(app);
    const { csrfToken } = await signUp(agent, "profile@example.com");

    await agent
      .put("/api/workspace/profile")
      .set("x-csrf-token", csrfToken)
      .send({ dblpUrl: "https://attacker.example/pid/12/3456" })
      .expect(400);
    await agent
      .put("/api/workspace/profile")
      .set("x-csrf-token", csrfToken)
      .send({
        name: "Alex Smith",
        dblpUrl: "https://dblp.org/pid/12/3456",
        homepage: "https://example.com"
      })
      .expect(200);

    const workspace = await agent.get("/api/workspace").expect(200);
    expect(workspace.body.profile).toMatchObject({
      name: "Alex Smith",
      dblpUrl: "https://dblp.org/pid/12/3456",
      homepage: "https://example.com"
    });
    expect(workspace.body).not.toHaveProperty("workspaceFolderHandle");
  });

  it("imports incrementally then clears analysis data while retaining the profile", async () => {
    const fetcher: typeof fetch = async () => new Response(dblpXml, {
      status: 200,
      headers: { "content-type": "application/xml" }
    });
    const app = await createApp({ dataDir, jwtSecret: JWT_SECRET, fetcher });
    const agent = request.agent(app);
    const { csrfToken } = await signUp(agent, "importer@example.com");
    await agent
      .put("/api/workspace/profile")
      .set("x-csrf-token", csrfToken)
      .send({ name: "Alex Smith", dblpUrl: "https://dblp.org/pid/12/3456" })
      .expect(200);

    const firstImport = await agent
      .post("/api/imports/dblp")
      .set("x-csrf-token", csrfToken)
      .expect(200);
    expect(firstImport.body).toMatchObject({ imported: 2, existing: 0, total: 2 });
    const secondImport = await agent
      .post("/api/imports/dblp")
      .set("x-csrf-token", csrfToken)
      .expect(200);
    expect(secondImport.body).toMatchObject({ imported: 0, existing: 2, total: 2 });

    const cleared = await agent
      .delete("/api/workspace/publications")
      .set("x-csrf-token", csrfToken)
      .expect(200);
    expect(cleared.body.profile.name).toBe("Alex Smith");
    expect(cleared.body.publications).toEqual([]);
    expect(cleared.body.citationEdges).toEqual([]);
    expect(cleared.body.reviewIssues).toEqual([]);
    expect(cleared.body.collectionLog).toEqual([]);
    expect(cleared.body.lastImports).toEqual({});
  });

  it("allows safe publication edits and stores PDFs under the authenticated user", async () => {
    const fetcher: typeof fetch = async () => new Response(dblpXml);
    const app = await createApp({ dataDir, jwtSecret: JWT_SECRET, fetcher });
    const agent = request.agent(app);
    const { csrfToken } = await signUp(agent, "pdf@example.com");
    await agent
      .put("/api/workspace/profile")
      .set("x-csrf-token", csrfToken)
      .send({ dblpUrl: "https://dblp.org/pid/12/3456" })
      .expect(200);
    await agent.post("/api/imports/dblp").set("x-csrf-token", csrfToken).expect(200);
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
    await signUp(agent, "owner@example.com");

    await request(app)
      .post("/api/auth/login")
      .send({ email: "owner@example.com", password: "definitely-wrong-password" })
      .expect(401);
    await request(app).get("/api/workspace").expect(401);
    await request(app).post("/api/imports/dblp").expect(401);
  });

  it("imports Scholar results incrementally after DBLP", async () => {
    const scholarHtml = await readFile(new URL("./fixtures/scholar.html", import.meta.url), "utf8");
    const fetcher: typeof fetch = async (input) => {
      const url = String(input);
      if (url.includes("dblp.org")) {
        return new Response(dblpXml, { status: 200 });
      }
      return new Response(scholarHtml, { status: 200, headers: { "content-type": "text/html" } });
    };
    const app = await createApp({ dataDir, jwtSecret: JWT_SECRET, fetcher });
    const agent = request.agent(app);
    const { csrfToken } = await signUp(agent, "scholar@example.com");
    await agent
      .put("/api/workspace/profile")
      .set("x-csrf-token", csrfToken)
      .send({
        dblpUrl: "https://dblp.org/pid/12/3456",
        scholarUrl: "https://scholar.google.com/citations?user=abc"
      })
      .expect(200);
    await agent.post("/api/imports/dblp").set("x-csrf-token", csrfToken).expect(200);
    const scholarImport = await agent
      .post("/api/imports/scholar")
      .set("x-csrf-token", csrfToken)
      .expect(200);
    expect(scholarImport.body).toMatchObject({ imported: 1, existing: 1, total: 3 });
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
