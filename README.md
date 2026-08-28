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

The Admin app expects the API at `/api`, proxied to `http://127.0.0.1:3001` in development. Create an account, save DBLP and Google Scholar profile URLs, then import. Later imports only add papers that were not already stored for that user. Use **Delete imported data** to clear publications and uploaded PDFs while keeping the saved profile.

To exercise imports without reaching DBLP or Google Scholar, start the API with `IMPORT_FIXTURES=1`.
