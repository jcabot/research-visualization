import { createApp } from "./app";
import { fixtureFetcher } from "./fixtureFetcher";

const port = Number(process.env.PORT ?? 3001);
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
  fetcher: process.env.IMPORT_FIXTURES === "1" ? fixtureFetcher : undefined
});

app.listen(port, () => {
  console.log(`Server listening on http://127.0.0.1:${port}`);
});
