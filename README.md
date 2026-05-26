# Research Visualization

Two independent React/Node applications for researcher publication collection and visualization.

- `apps/admin`: guided collection, review, Excel/package workflow, and export.
- `apps/visualizer`: read-only package visualization.
- `packages/schema`: shared TypeScript data contract and validation helpers.

## Development

```bash
pnpm install
pnpm dev:admin
pnpm dev:visualizer
pnpm build
pnpm typecheck
```

The Visualizer currently loads a sample package from `apps/visualizer/public/sample-package`.
