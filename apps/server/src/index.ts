import { createApp } from "./app";
import { fixtureFetcher } from "./fixtureFetcher";

const port = Number(process.env.PORT ?? 3001);
const host = process.env.HOST ?? "0.0.0.0";
const jwtSecret = process.env.JWT_SECRET ?? (
  process.env.NODE_ENV === "production"
    ? undefined
    : "dev-only-secret-change-me-before-production!!"
);

if (!jwtSecret) {
  throw new Error("JWT_SECRET is required in production");
}

const app = await createApp({
  jwtSecret,
  dataDir: process.env.DATA_DIR,
  publicDirs: {
    admin: process.env.ADMIN_DIST,
    visualizer: process.env.VISUALIZER_DIST
  },
  fetcher: process.env.IMPORT_FIXTURES === "1" ? fixtureFetcher : undefined
});

app.listen(port, host, () => {
  console.log(`Server listening on http://${host}:${port}`);
});
