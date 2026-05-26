# Technical Implementation Plan

This plan implements the specification as two independent web applications with a shared data contract:

1. `admin`: collects, enriches, reviews, fixes, and exports the publication data package.
2. `visualizer`: loads a complete package and visualizes it. It is strictly read-only with respect to collection and analysis.

The Excel workbook is the central review artifact. The Admin app is a guided wrapper around the workbook and the collection pipeline. The Visualizer app consumes the completed workbook and folder structure produced by Admin.

## Architecture Principles

- Keep Admin and Visualizer independent. They may share schemas and UI components, but they should be runnable and deployable separately.
- The Visualizer must not perform data collection, browser automation, metadata enrichment, PDF analysis, or citation extraction.
- All citation dependencies, funding annotations, keywords, abstracts, BibTeX links, and PDF links must be produced during the Admin collection phase.
- The handoff between apps is a versioned package: `publications.xlsx`, companion JSON files, and asset folders.
- Both apps and shared processing packages are assumed to be React/Node/TypeScript-based, so browser automation, schemas, validation, workbook handling, and visualization can share types.

## Assumed Stack

- TypeScript across apps and shared packages
- Node.js runtime for collection, enrichment, package generation, and local processing
- React for both Admin and Visualizer
- Vite for both web apps
- Playwright for Google Scholar browser collection
- ExcelJS or SheetJS for Excel read/write
- Cytoscape.js for citation graph visualization
- TanStack Table for publication tables
- ECharts or Recharts for charts
- Zod for shared runtime validation
- Vitest and Playwright tests

External or replaceable tools:

- GROBID for robust reference parsing
- A PDF text extraction library or local extraction service
- Crossref, OpenAlex, Unpaywall, DBLP, arXiv, HAL, and publisher metadata sources

This does not require a general API for the MVP. Admin can orchestrate local processing tasks and package generation. A local service or server can be added later only if needed for uploads, long-running jobs, or packaging convenience.

The Admin app may use Node-side handlers or a local Node process for filesystem access, Playwright runs, PDF processing, and package export. Those handlers are implementation details of Admin, not a public API consumed by the Visualizer.

## Repository Structure

```text
apps/
  admin/
    src/
      features/
        profiles/
        collection/
        review/
        excel/
        pdfs/
        package-export/
      App.tsx
  visualizer/
    src/
      features/
        import-package/
        dashboard/
        publications/
        graph/
        timeline/
        keywords/
      App.tsx
packages/
  schema/
    src/
      workbook.ts
      package-manifest.ts
      publication.ts
      validation.ts
  collection/
    src/
      dblp/
      scholar/
      enrichment/
      pdf-analysis/
      matching/
      graph/
  excel/
    src/
      export-workbook.ts
      import-workbook.ts
      validation.ts
  ui/
    src/
      components/
scripts/
  validate-package.ts
  create-sample-package.ts
docs/
  research-visualization-spec.md
  technical-implementation-plan.md
data/
  workspaces/
```

Recommended workspace tooling:

- `pnpm` workspaces for monorepo package management.
- Shared TypeScript project references.
- Root scripts for `dev:admin`, `dev:visualizer`, `build`, `test`, `lint`, and `typecheck`.
- Package-level scripts for collection and package generation tasks.

Example root scripts:

```text
pnpm dev:admin
pnpm dev:visualizer
pnpm build
pnpm test
pnpm lint
pnpm typecheck
```

If a specialized non-Node tool is later needed for PDF extraction or reference parsing, integrate it behind a Node/TypeScript wrapper and preserve the package contract.

## Visualization Package Contract

The Admin app exports a complete package directory:

```text
package/
  manifest.json
  publications.xlsx
  researcher_dataset.json
  citation_graph.json
  combined.bib
  review_report.json
  pdfs/
    <publication_id>.pdf
  bibtex/
    <publication_id>.bib
  abstracts/
    <publication_id>.txt
  processed/
    <publication_id>.json
```

### `manifest.json`

The manifest describes package completeness and schema version:

```json
{
  "schema_version": "1.0.0",
  "created_at": "2026-05-25T00:00:00Z",
  "created_by": "research-visualization-admin",
  "researcher": {
    "name": "Jane Doe",
    "dblp_url": "https://dblp.org/pid/...",
    "google_scholar_url": "https://scholar.google.com/citations?user=..."
  },
  "files": {
    "workbook": "publications.xlsx",
    "dataset": "researcher_dataset.json",
    "graph": "citation_graph.json",
    "bibtex": "combined.bib"
  },
  "counts": {
    "publications": 120,
    "citation_edges": 240,
    "pdfs": 113,
    "review_issues_open": 0
  }
}
```

The Visualizer should load `manifest.json` first, then validate the workbook and companion files.

## Admin App

The Admin app is a guided data collection and review application.

### Admin Responsibilities

- Create or open a researcher workspace.
- Accept DBLP and Google Scholar profile URLs.
- Collect DBLP metadata.
- Visit Google Scholar through browser automation for the supplied profile.
- Match DBLP and Scholar publications.
- Generate the editable Excel workbook.
- Re-import Excel edits.
- Retrieve abstracts, BibTeX entries, and open PDFs.
- Request manual PDF uploads for missing PDFs.
- Extract PDF text.
- Extract or generate keywords.
- Extract funding projects and grants.
- Parse references.
- Match references against the collected publication corpus.
- Generate citation dependencies.
- Export the final visualization package.

### Admin Views

- Profile setup
- Collection progress
- Publications review
- Inconsistency resolution
- Missing PDF queue
- Keyword review
- Funding review
- Citation dependency review
- Excel import/export
- Package validation and export

### Google Scholar Browser Collection

Admin should use browser automation for one researcher profile at a time.

Workflow:

1. Open the supplied Google Scholar profile URL.
2. Detect CAPTCHA, unusual traffic messages, login requirements, or layout changes.
3. Expand the publication list until all visible rows are loaded.
4. Extract publication rows.
5. Visit detail pages only for publications on that profile when more metadata is needed.
6. Cache HTML snapshots and screenshots for reproducibility.
7. Stop cleanly and preserve partial results if blocked.

Guardrails:

- Do not crawl coauthor profiles.
- Do not crawl broad search result pages.
- Do not visit citation result pages for bulk data.
- Avoid concurrent Scholar visits.
- Use conservative pacing.

### Admin Collection Modules

- `dblp`: DBLP profile parsing using machine-readable endpoints where available.
- `scholar`: browser-based Google Scholar profile collection.
- `matching`: DOI, normalized title, fuzzy title, year, and author matching.
- `excel`: workbook export/import and validation.
- `enrichment`: abstracts, BibTeX, DOI, publisher links, and open PDF discovery.
- `pdfs`: PDF download, upload, storage, validation, and text extraction.
- `keywords`: declared keyword extraction and title/abstract-based keyword generation.
- `funding`: acknowledgement/funding extraction.
- `references`: reference parsing and internal citation matching.
- `package-export`: manifest generation and package validation.

## Visualizer App

The Visualizer app is a strict viewer for complete packages.

### Visualizer Responsibilities

- Load a package directory or uploaded package files.
- Validate `manifest.json`, `publications.xlsx`, `researcher_dataset.json`, and `citation_graph.json`.
- Render publication data, keyword data, funding data, and citation dependencies.
- Report missing package files in a read-only validation screen.
- Allow filtering, searching, sorting, and graph exploration.

### Visualizer Non-Responsibilities

The Visualizer must not:

- Visit DBLP, Google Scholar, publisher pages, or metadata APIs.
- Download PDFs.
- Upload missing PDFs for collection.
- Extract text from PDFs.
- Generate keywords.
- Extract funding data.
- Parse references.
- Generate citation edges.
- Modify the authoritative Excel workbook.

### Visualizer Views

- Package validation
- Dashboard
- Publication table
- Publication detail panel
- Timeline
- Keyword explorer
- Citation graph
- Funding/project explorer

### Visualizer Data Loading

Preferred loading order:

1. `manifest.json`
2. `publications.xlsx`
3. `researcher_dataset.json`
4. `citation_graph.json`
5. Asset folders for PDFs, BibTeX, abstracts, and processed data

The workbook remains the authoritative curated metadata source. JSON files may be used for faster app loading and graph rendering, but they should be generated from the reviewed Admin state.

## Shared Schema

The shared schema package defines:

- Workbook sheet names and columns
- Publication model
- Author model
- Funding model
- Keyword model
- Citation edge model
- Review issue model
- Manifest model
- Package validation rules

Important enums:

- `PublicationType`
- `PublicationSubtype`
- `KeywordSource`
- `Confidence`
- `AssetStatus`
- `MetadataStatus`
- `CitationMatchMethod`
- `ReviewIssueType`

Schema versioning is required so older packages can be detected and migrated.

## Data Flow

```mermaid
flowchart TD
    A["Admin: researcher enters DBLP and Scholar profiles"] --> B["Admin: collect DBLP"]
    A --> C["Admin: collect Google Scholar via browser"]
    B --> D["Admin: match and normalize publications"]
    C --> D
    D --> E["Admin: generate editable Excel workbook"]
    E --> F["Researcher reviews data in Admin or Excel"]
    F --> G["Admin: enrich abstracts, PDFs, BibTeX"]
    G --> H["Admin: request missing PDF uploads"]
    H --> I["Admin: analyze PDFs"]
    I --> J["Admin: extract keywords and funding"]
    I --> K["Admin: parse references and build citation edges"]
    J --> L["Admin: export visualization package"]
    K --> L
    L --> M["Visualizer: validate package"]
    M --> N["Visualizer: render dashboard, tables, timelines, keyword views, and citation graph"]
```

## Implementation Phases

### Phase 0: Monorepo and Shared Schema

Deliverables:

- Workspace scaffold with `apps/admin`, `apps/visualizer`, and `packages/schema`.
- Shared TypeScript models and validation rules.
- Sample fixture package.
- Basic tests.

Acceptance criteria:

- Both apps start independently.
- Shared schema tests run.
- Visualizer can load a tiny sample package.

### Phase 1: Visualizer Skeleton

Deliverables:

- Package loader.
- Manifest/workbook validation screen.
- Publication table from a sample package.
- Basic filters by year, type, and keyword.

Acceptance criteria:

- Visualizer renders a complete package without contacting external services.
- Visualizer clearly reports missing required files or columns.

### Phase 2: Admin Workspace and Excel Loop

Deliverables:

- Admin workspace creation.
- Workbook generation.
- Workbook import.
- Review issue model.
- Admin UI for workbook-backed publication review.

Acceptance criteria:

- Admin can create an editable `publications.xlsx`.
- Admin can re-import Excel edits and preserve manual overrides.

### Phase 3: DBLP and Google Scholar Collection

Deliverables:

- DBLP profile ingestion.
- Google Scholar browser ingestion for one profile.
- Cached raw pages.
- Publication matching and inconsistency detection.

Acceptance criteria:

- Admin can collect DBLP and Scholar records for a researcher.
- Admin flags DBLP/Scholar inconsistencies.
- Scholar blocking or CAPTCHA stops gracefully with partial results preserved.

### Phase 4: Metadata and Asset Enrichment

Deliverables:

- Abstract retrieval.
- BibTeX retrieval.
- Open PDF discovery and download.
- Missing PDF queue.
- Manual PDF upload support.

Acceptance criteria:

- Admin records abstract, BibTeX, and PDF status per publication.
- Missing PDFs are clearly listed for researcher action.

### Phase 5: PDF Analysis

Deliverables:

- PDF text extraction.
- Declared keyword extraction.
- Generated keyword suggestions from title and abstract.
- Funding acknowledgement extraction.
- Reference parsing.

Acceptance criteria:

- Admin produces keyword, funding, and reference candidates with confidence and source snippets.
- Low-confidence data appears in review queues.

### Phase 6: Citation Dependencies and Package Export

Deliverables:

- Internal citation matching.
- `citation_graph.json`.
- `manifest.json`.
- Package validation and export.

Acceptance criteria:

- Citation edges are generated during Admin collection.
- Visualizer can load the exported package and show graph nodes sized by incoming local citations.

### Phase 7: Visualizer Complete Views

Deliverables:

- Dashboard.
- Timeline.
- Keyword explorer.
- Funding/project explorer.
- Citation graph.
- Publication detail panel.

Acceptance criteria:

- Visualizer supports filtering by type, year, venue, project, funder, coauthor, keyword, and citation count.
- Visualizer remains strictly read-only.

## Testing Strategy

### Shared Schema Tests

- Workbook column validation.
- Manifest validation.
- Package completeness validation.
- Backward-compatible schema migration tests.

### Admin Tests

- DBLP fixture parsing.
- Google Scholar fixture page parsing.
- Google Scholar interruption/block handling.
- Publication matching.
- Excel export/import round trip.
- PDF text extraction fixtures.
- Keyword extraction and generation.
- Funding extraction.
- Reference matching.
- Package export validation.

### Visualizer Tests

- Valid package loading.
- Invalid package reporting.
- Publication table filtering.
- Dashboard aggregation.
- Keyword charts.
- Citation graph transformation.
- Detail panel rendering.
- No external collection calls from Visualizer.

## Risk Register

| Risk | Impact | Mitigation |
| --- | --- | --- |
| Visualizer accidentally duplicates Admin logic | High | Enforce package-only data loading and test that no external collection modules are imported |
| Google Scholar access blocks or CAPTCHA | High | One-profile scope, conservative pacing, cached partial results, manual fallback |
| Excel and JSON drift | High | Generate JSON from reviewed Admin state and validate against workbook before export |
| PDF extraction quality varies | Medium | Store source snippets, confidence scores, and review queues |
| Citation matching false positives | Medium | Prefer DOI/title matches, confidence scoring, and manual review |
| Large graphs become hard to render | Medium | Filter before layout, use Cytoscape.js layouts carefully, add graph search |
| Package version changes break old packages | Medium | Version manifest and provide migrations |

## First Build Slice

Build the Visualizer first against a hand-authored sample package, then build Admin enough to produce that same package shape.

1. Create shared schema.
2. Create a sample package with a small Excel workbook, dataset JSON, and graph JSON.
3. Build Visualizer package validation and publication table.
4. Build Admin workbook generation/import around the same schema.
5. Add DBLP and Scholar collection to Admin.

This confirms the package boundary early and prevents the Visualizer from becoming dependent on collection internals.

## MVP Definition of Done

The MVP is done when:

1. Admin can collect DBLP and Google Scholar publication data for one researcher.
2. Admin can generate and re-import the editable Excel workbook.
3. Admin can track missing PDFs and accept uploaded PDFs.
4. Admin can extract or generate keywords, funding records, and internal citation dependencies.
5. Admin can export a complete visualization package with `manifest.json`, `publications.xlsx`, `researcher_dataset.json`, `citation_graph.json`, BibTeX files, PDFs, and abstracts.
6. Visualizer can load the package without contacting external services.
7. Visualizer can show dashboard, publication table, timeline, keyword explorer, funding/project filters, and citation graph.
8. Visualizer graph nodes are sized by incoming citation count from the package's internal citation dependencies.
