# Research Visualization

One authenticated React application plus a small API server for researcher publication collection and visualization.

- `apps/admin`: the single frontend application, including authentication, data import, curation, and visualization tabs.
- `apps/visualizer`: reusable visualization components consumed by the frontend; this is not a separately deployed application.
- `apps/server`: BuddyBill-style email/password auth and per-user workspace storage.
- `packages/schema`: shared TypeScript data contract and validation helpers.

## Development

```bash
pnpm install
pnpm dev
pnpm dev:admin
pnpm dev:server
pnpm build
pnpm typecheck
pnpm test
```

`pnpm dev` starts the API and the single frontend. In development, the frontend runs at `http://127.0.0.1:5173` and proxies `/api` requests to `http://127.0.0.1:3001`.

After signing in, users work in one application with two top-level sections:

- **Data import** (`/import`) manages the researcher profile, BibTeX imports, citation collection, publication metadata, and PDFs.
- **Data visualization** (`/visualize`) explores the current user's stored publications, keywords, funding, timeline, and citation graph. It reads directly from the authenticated workspace, so no separate package-loading step is required.

Create an account, import the full publication list as BibTeX, and optionally save a Google Scholar profile URL for citation collection. Later imports only add papers that were not already stored for that user. Use **Delete imported data** to clear publications and uploaded PDFs while keeping the saved profile.

The visualization UI is exposed as a data-driven component. This keeps the visualization rendering separate from the authenticated shell and provides the boundary needed for future public or embeddable visualization routes without introducing a second frontend application.

To exercise imports without reaching Google Scholar, start the API with `IMPORT_FIXTURES=1`.

## Deploy on Fly.io

The production image is a single Fly app: the API plus the built frontend (import + visualization). User data is stored on a volume at `/data`.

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

The app is then at `https://<app>.fly.dev/` (`/import` and `/visualize` after sign-in).

