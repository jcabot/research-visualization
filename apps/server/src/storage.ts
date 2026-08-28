import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";

import { workspaceSchema } from "@research-vis/schema";
import type { Workspace } from "@research-vis/schema";

export type StoredUser = {
  uid: string;
  email: string;
  passwordHash: string;
  createdAt: string;
};

type UsersFile = {
  users: StoredUser[];
};

const defaultStages: Workspace["stages"] = {
  profiles: "active",
  collect: "pending",
  review: "pending",
  analyze: "pending",
  export: "pending"
};

export function createEmptyWorkspace(): Workspace {
  return {
    profile: {
      name: "",
      dblpUrl: "",
      scholarUrl: "",
      orcid: "",
      homepage: ""
    },
    publications: [],
    fundingRecords: [],
    citationEdges: [],
    reviewIssues: [],
    stages: { ...defaultStages },
    collectionLog: [],
    collectionStatus: "idle",
    error: null,
    lastImports: {}
  };
}

export class FileStore {
  private readonly dataDir: string;
  private operationQueue: Promise<void> = Promise.resolve();

  constructor(dataDir = process.env.DATA_DIR ?? path.join(process.cwd(), "data")) {
    this.dataDir = path.resolve(dataDir);
  }

  async initialize(): Promise<void> {
    await mkdir(this.workspacesDir(), { recursive: true });
    try {
      await readFile(this.usersPath(), "utf8");
    } catch (error) {
      if (!isMissingFile(error)) {
        throw error;
      }
      await this.atomicWriteJson(this.usersPath(), { users: [] } satisfies UsersFile);
    }
  }

  async findUserByEmail(email: string): Promise<StoredUser | undefined> {
    const users = await this.readUsers();
    return users.users.find((user) => user.email === email);
  }

  async findUserByUid(uid: string): Promise<StoredUser | undefined> {
    const users = await this.readUsers();
    return users.users.find((user) => user.uid === uid);
  }

  async createUser(email: string, passwordHash: string): Promise<StoredUser> {
    return this.exclusive(async () => {
      const users = await this.readUsers();
      if (users.users.some((user) => user.email === email)) {
        throw new StoreConflictError("An account with this email already exists");
      }

      const user: StoredUser = {
        uid: randomUUID(),
        email,
        passwordHash,
        createdAt: new Date().toISOString()
      };
      users.users.push(user);
      await this.atomicWriteJson(this.usersPath(), users);
      await this.atomicWriteJson(this.workspacePath(user.uid), createEmptyWorkspace());
      return user;
    });
  }

  async getWorkspace(uid: string): Promise<Workspace> {
    this.assertUid(uid);
    try {
      const contents = await readFile(this.workspacePath(uid), "utf8");
      return workspaceSchema.parse(JSON.parse(contents));
    } catch (error) {
      if (!isMissingFile(error)) {
        throw error;
      }
      const workspace = createEmptyWorkspace();
      await this.atomicWriteJson(this.workspacePath(uid), workspace);
      return workspace;
    }
  }

  async updateWorkspace(
    uid: string,
    update: (workspace: Workspace) => Workspace | Promise<Workspace>
  ): Promise<Workspace> {
    this.assertUid(uid);
    return this.exclusive(async () => {
      const current = await this.getWorkspace(uid);
      const next = workspaceSchema.parse(await update(current));
      await this.atomicWriteJson(this.workspacePath(uid), next);
      return next;
    });
  }

  async writePdf(uid: string, publicationId: string, contents: Buffer): Promise<void> {
    this.assertUid(uid);
    const filename = this.safePublicationId(publicationId);
    await mkdir(this.pdfDir(uid), { recursive: true });
    await this.atomicWrite(this.pdfPath(uid, filename), contents);
  }

  async readPdf(uid: string, publicationId: string): Promise<Buffer | null> {
    this.assertUid(uid);
    const filename = this.safePublicationId(publicationId);
    try {
      return await readFile(this.pdfPath(uid, filename));
    } catch (error) {
      if (isMissingFile(error)) {
        return null;
      }
      throw error;
    }
  }

  async clearPdfs(uid: string): Promise<void> {
    this.assertUid(uid);
    await rm(this.pdfDir(uid), { recursive: true, force: true });
  }

  private async readUsers(): Promise<UsersFile> {
    const contents = await readFile(this.usersPath(), "utf8");
    const parsed = JSON.parse(contents) as Partial<UsersFile>;
    if (!Array.isArray(parsed.users)) {
      throw new Error("Invalid users data file");
    }
    return { users: parsed.users };
  }

  private async exclusive<T>(operation: () => Promise<T>): Promise<T> {
    const preceding = this.operationQueue;
    let release: () => void = () => undefined;
    this.operationQueue = new Promise<void>((resolve) => {
      release = resolve;
    });
    await preceding;
    try {
      return await operation();
    } finally {
      release();
    }
  }

  private async atomicWriteJson(filename: string, value: unknown): Promise<void> {
    await this.atomicWrite(filename, Buffer.from(`${JSON.stringify(value, null, 2)}\n`));
  }

  private async atomicWrite(filename: string, value: Buffer): Promise<void> {
    await mkdir(path.dirname(filename), { recursive: true });
    const temporary = `${filename}.${process.pid}.${randomUUID()}.tmp`;
    try {
      await writeFile(temporary, value, { mode: 0o600 });
      await rename(temporary, filename);
    } catch (error) {
      await rm(temporary, { force: true });
      throw error;
    }
  }

  private usersPath(): string {
    return path.join(this.dataDir, "users.json");
  }

  private workspacesDir(): string {
    return path.join(this.dataDir, "workspaces");
  }

  private workspaceDir(uid: string): string {
    return path.join(this.workspacesDir(), uid);
  }

  private workspacePath(uid: string): string {
    return path.join(this.workspaceDir(uid), "workspace.json");
  }

  private pdfDir(uid: string): string {
    return path.join(this.workspaceDir(uid), "pdfs");
  }

  private pdfPath(uid: string, publicationId: string): string {
    return path.join(this.pdfDir(uid), `${publicationId}.pdf`);
  }

  private safePublicationId(publicationId: string): string {
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(publicationId)) {
      throw new Error("Invalid publication ID");
    }
    return publicationId;
  }

  private assertUid(uid: string): void {
    if (!/^[0-9a-f-]{36}$/.test(uid)) {
      throw new Error("Invalid user ID");
    }
  }
}

export class StoreConflictError extends Error {}

function isMissingFile(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}
