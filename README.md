# Research Visualization

Two independent React applications plus a small API server for researcher publication collection and visualization.

- `apps/admin`: authenticated collection, review, and per-user import workflow.
- `apps/visualizer`: read-only package visualization.
- `apps/server`: BuddyBill-style email/password auth and per-user workspace storage.
- `packages/schema`: shared TypeScript data contract and validation helpers.

## Development

```bash
pnpm install
pnpm dev
pnpm dev:admin
pnpm dev:server
pnpm dev:visualizer
pnpm build
pnpm typecheck
```

The Visualizer currently loads a sample package from `apps/visualizer/public/sample-package`.

The Admin app expects the API at `/api`, proxied to `http://127.0.0.1:3001` in development. Create an account, save a Google Scholar profile URL, then import. Later imports only add papers that were not already stored for that user. Use **Delete imported data** to clear publications and uploaded PDFs while keeping the saved profile.

To exercise imports without reaching Google Scholar, start the API with `IMPORT_FIXTURES=1`.

## Deploy on Fly.io

The production image is a single Fly app: the API plus the built Admin (`/`) and Visualizer (`/visualizer`) SPAs. User data is stored on a volume at `/data`.

1. Install the [Fly CLI](https://fly.io/docs/flyctl/install/) and run `fly auth login`.
2. Edit `app` and `primary_region` in `fly.toml` if you need a different name or region.
3. Create the app from this config (do not deploy yet):

```bash
fly launch --copy-config --no-deploy --ha=false
```

4. Set a JWT secret of at least 32 characters:

```bash
fly secrets set JWT_SECRET="$(openssl rand -base64 48)"
```

5. Deploy a single Machine (volumes cannot be shared across Machines):

```bash
fly deploy --ha=false
```

Admin is at `https://<app>.fly.dev/`. Visualizer is at `https://<app>.fly.dev/visualizer/`.

