import { existsSync } from "node:fs";
import path from "node:path";

import express from "express";
import type { Express, RequestHandler } from "express";

export function mountPublicApp(app: Express, adminDir?: string): void {
  if (!adminDir) {
    return;
  }
  const resolved = path.resolve(adminDir);
  if (!existsSync(resolved)) {
    return;
  }

  app.use(express.static(resolved, { index: "index.html", fallthrough: true }));

  const spaFallback: RequestHandler = (request, response, next) => {
    if (request.method !== "GET" && request.method !== "HEAD") {
      next();
      return;
    }
    if (request.path.startsWith("/api")) {
      next();
      return;
    }
    response.sendFile(path.join(resolved, "index.html"));
  };

  app.use(spaFallback);
}
