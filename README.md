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
