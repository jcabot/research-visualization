import { existsSync } from "node:fs";
import path from "node:path";

import express from "express";
import type { Express, RequestHandler } from "express";

export type PublicDirs = {
  admin?: string;
  visualizer?: string;
};

export function mountPublicApps(app: Express, dirs: PublicDirs): void {
  const visualizerDir = resolveExistingDir(dirs.visualizer);
  const adminDir = resolveExistingDir(dirs.admin);

  if (visualizerDir) {
    app.use(
      "/visualizer",
      express.static(visualizerDir, { index: "index.html", fallthrough: true })
    );
  }

  if (adminDir) {
    app.use(express.static(adminDir, { index: "index.html", fallthrough: true }));
  }

  if (!visualizerDir && !adminDir) {
    return;
  }

  const spaFallback: RequestHandler = (request, response, next) => {
    if (request.method !== "GET" && request.method !== "HEAD") {
      next();
      return;
    }
    if (request.path.startsWith("/api")) {
      next();
      return;
    }
    if (visualizerDir && (request.path === "/visualizer" || request.path.startsWith("/visualizer/"))) {
      response.sendFile(path.join(visualizerDir, "index.html"));
      return;
    }
    if (adminDir) {
      response.sendFile(path.join(adminDir, "index.html"));
      return;
    }
    next();
  };

  app.use(spaFallback);
}

function resolveExistingDir(value: string | undefined): string | undefined {
  if (!value) {
    return undefined;
  }
  const resolved = path.resolve(value);
  return existsSync(resolved) ? resolved : undefined;
}
