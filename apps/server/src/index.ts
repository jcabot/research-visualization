import path from "node:path";

import { createApp, isLoopbackHost } from "./app";
import { fixtureFetcher } from "./fixtureFetcher";

const port = Number(process.env.PORT ?? 3001);
const host = process.env.HOST ?? "127.0.0.1";
const workspaceFile = process.env.WORKSPACE_FILE
  ?? (process.env.DATA_DIR ? path.join(process.env.DATA_DIR, "workspace.json") : undefined);

const app = await createApp({
  workspaceFile,
  readOnly: process.env.READ_ONLY === "1" || !isLoopbackHost(host),
  publicDir: process.env.PUBLIC_DIR,
  fetcher: process.env.IMPORT_FIXTURES === "1" ? fixtureFetcher : undefined
});

app.listen(port, host, () => {
  console.log(`Server listening on http://${host}:${port}`);
});
