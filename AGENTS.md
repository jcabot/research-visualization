# Research Atlas: agent handoff

This file applies to the whole repository. It records the implemented design and
handoff context as of 2026-12-09, based on the code, README, and Git history.
Update it when architecture or workflow decisions change. Read `README.md` for
user-facing setup and workflow details; verify actual code before changing behavior.

## Product and decisions to preserve

- Research Atlas imports and visualizes a single researcher's publications.
- The dataset is a portable local folder. Its Excel workbook is the source of
  truth; the bibliography and PDFs live alongside it. Do not introduce a separate
  publication database or require an account without a new product decision.
- The interface has two routes: `/import` (Data import) and `/visualize`
  (Data visualization). Unknown routes redirect to `/visualize`.
- Imports and PDF analysis run through the local app. Hosted deployments provide
  read-only visualization of files selected by the viewer.
- Authentication and the separate `apps/visualizer` application were removed in
  the November simplification. The current frontend lives in `apps/admin` despite
  that directory's historical name.
- The map was adapted to match the ChatGPT reference visualization. Its current
  HTML/CSS/JS implementation is under `features/visualization/reference`; inspect
  that implementation before replacing it or rebuilding an older dashboard.

## Current import workflow

The active implementation is `apps/admin/src/features/visualization/PublicationMapImportPanel.tsx`,
mounted by `apps/admin/src/App.tsx`. Older workspace components and server APIs
remain; their existence does not mean they are the active import experience.

1. Choose a local folder with browser edit access. Ask before loading its single
   Excel workbook. Cancel keeps the current selection. On acceptance read the
   workbook without syncing a neighboring BibTeX file or writing changes. Keep
   missing fields blank and report skipped rows. Create a workbook immediately
   if absent and reject multiple workbooks.
2. Save the researcher name, optional homepage and ORCID, Google Scholar profile
   and PDF recovery websites in the workbook. A new `Researcher.xlsx` is renamed after the researcher when the name
   is saved. An existing named workbook keeps its filename.
3. Import BibTeX: replace the publication list, add entries with new BibTeX keys,
   or remove individual entries. Save `publications.bib` and workbook rows.
4. Link existing PDFs, attach/replace PDFs per paper, or recover missing PDFs.
   Recovery checks bibliography links, OpenAlex DOI locations, repository landing pages and saved profiles. For saved WordPress sites it searches public PDF media records and verifies partial filename matches against first-page text.
   ORCID recovery uses OpenAlex; Scholar recovery uses the profile's publications.
   Recovery is best effort, not a guarantee of full-text availability.
   Local PDF import reads first pages via /api/imports/pdf-first-page, reviews suggested matches, then copies files under readable names and saves relative workbook links in one batch. Keep originals intact. Only unique first-page matches are preselected. For ambiguous PDFs, show conflicting exact hits or up to five close candidates based on title text, filename and BibTeX key.
   The missing PDF filter hides linked and selected papers and resolved review rows. Copy and link includes hidden selections.
   Refresh folder detects files added outside the app.
5. Calculate internal citations from PDFs, either fully or incrementally. Save
   results back into the workbook, then open it in visualization. Step 5 owns analysis feedback. The analyzer uses up to four workers for eight or more uncached PDFs and processes results in bibliography order.

Each step persists directly to the selected folder; do not defer saving until
the final analysis step or send the workbook to an unrelated download location.
Folder editing requires File System Access support (Chrome or Edge).

Preserve the distinct clear actions: clearing researcher identity clears its
name and identifiers; clearing publications clears bibliography, publication
rows, and citation results; clearing PDF links also invalidates citation results
but leaves original PDF files available for relinking; clearing analysis removes
citation links and the analysis cache.

## Dataset contract and citation semantics

- `<researcher name>.xlsx`: publication metadata, profile, PDF paths, citations.
- `publications.bib`: bibliography with unique keys, titles, years, and authors
  or editors.
- `pdfs/`: conventional PDF location. Keep workbook paths relative so datasets
  remain portable across computers; never persist machine-specific absolute paths.
- `publication-map.json`: optional map title/subtitle, citation provenance, and
  K-means labels.
- Workbook sheets: `Publications`, `Citation links`, `Profile`, and hidden
  `PDF analysis` (file hashes and extracted references).
- Required visualization columns: `bibtex_key`, `title`, `authors`, `year`,
  `publication_type`. Keep the TypeScript workbook reader/writer, shared schemas,
  and Python analyzer compatible when changing this contract.
- Citation rows identify `citing_key` and `cited_key`, but map arrows run from the
  **cited paper to the citing paper** (influence forward in time).
- Total citation counts and citations within the selected portfolio are separate
  concepts. Do not overwrite total counts with internal graph counts.
- Incremental analysis reuses extracted references only for matching PDF hashes,
  then matches both cached and new references against the current publication
  list. A changed bibliography can therefore change matches without re-extraction.
- PDF citation inference is based on extracted reference text and DOI/title
  matching, not an exhaustive external citation index. Preserve provenance and
  matching evidence rather than presenting inferred links as authoritative.
- Import reporting distinguishes duplicates within a BibTeX file from papers
  already stored. Preserve that distinction where these APIs are used.

## Visualization behavior

The visualization tab defaults to the current import workbook and folder when it contains publications. A manual selection overrides that session default until the next import update. On the empty page, place Open workbook and the local-only Prepare a new workbook link below the heading. Show the full source toolbar only after opening a workbook.
Users open an `.xlsx` file or choose its folder to access linked PDFs. Preserve
data-source switching, workbook download, and individual BibTeX/PDF downloads.
Search covers title, author, year, venue, keyword, and publication type. Filters
cover publication type and citing papers in the portfolio.
The map supports timeline and citation clusters, Louvain and spectral K-means,
configurable K-means cluster count, and tracing a selected paper's direct links.

Ranking, node size and filters use only portfolio counts. Preserve workbook totals.
Highlight direct links on selection and keep arrowheads visible without a selection.
Selecting the same node again toggles between direct links and all reachable
outgoing links. Follow cited-to-citing edges and visit each paper once.
Louvain labels use locally ranked phrases from community titles and keywords.
Keep membership and names stable across filters. Show visible counts and hide
regions with no visible papers. Preserve configured K-means labels.
Show Open PDF beside Download BibTeX when a PDF is accessible.
In the live map, keep Download PDF for unresolved workbook paths. Ask for
read-only folder access on click, resolve the other PDF links and update export
availability without remounting the map. Keep the picker out of standalone maps.
Export interactive map uses the shared reference renderer in standalone HTML
and starts with the chosen palette and light or dark theme. The map works
offline. Exported HTML includes a small “Created with Research Atlas” footer link
to the source repository. The export dialog only covers file downloads and PDF options.
GitHub repository URLs default to main/pdfs. Explicit tree URLs select the
branch and directory provided by the user.
Show the optional homepage and ORCID from Profile in the preview and export.
Keep the Scholar URL and recovery websites out of exports.
Include only public map metadata and generated BibTeX by default. Keep workbook
PDF references separate from resolved blob URLs. On explicit opt-in, bundle
local or same-origin server PDFs in a ZIP, or generate HTML with links to a
user-supplied HTTPS directory or GitHub tree. Never fetch the hosted folder
during export. Preserve filenames and subdirectories under pdfs/.

## Code map

- `apps/admin`: React 19, TypeScript, Vite frontend; ExcelJS workbook handling.
- `apps/admin/src/features/visualization/folder.ts`: folder inspection and writes.
- `apps/admin/src/features/visualization/workbook.ts`: workbook serialization.
- `apps/admin/src/features/visualization/dataSource.ts` and `mapData.ts`: loading
  and adaptation into visualization data.
- `apps/admin/src/pages/VisualizationWorkspace.tsx` and
  `features/visualization/WorkspaceVisualizer.tsx`: map integration.
- `apps/server`: Express local API, profile storage, import/recovery services.
- `apps/server/src/publicationMapImport.ts`: upload staging and Python invocation.
- `apps/server/src/imports.ts`: bibliography parsing and external recovery helpers.
- `packages/schema`: shared Zod schemas/types and normalization utilities.
- `tools/publication-map/import_dataset.py`: workbook preparation, PDF extraction,
  citation matching, and incremental cache handling (openpyxl, pypdf, bibtexparser).

## Setup on another computer

Use Node.js 22.12+ on the Node 22 release line, pnpm, and Python 3.11+.
The Docker build currently pins pnpm 10.33.3. From the repository root:

```sh
pnpm install --frozen-lockfile
python -m pip install -r tools/publication-map/requirements.txt
pnpm dev
```

Use `python3` where appropriate. Frontend: `http://127.0.0.1:5173`; local API:
port 3001. Separate commands: `pnpm dev:admin` and `pnpm dev:server`.
Set `PUBLICATION_MAP_PYTHON` to an interpreter/virtualenv path if needed; the
server defaults to `python` on Windows and `python3` elsewhere.

New folders start with a blank identity. The import page reads and saves researcher details only in the selected workbook. The legacy workspace API defaults to `~/.research-atlas/workspace.json`; `DATA_DIR` or
`WORKSPACE_FILE` overrides it. Publication datasets live in the user-selected
folder, not in this profile. Moving the repository alone does not move datasets:
copy the complete dataset folder (workbook, bibliography, PDFs, optional settings)
to the new computer and select it again in the browser. Install dependencies
there rather than copying `node_modules` or local stores.

## Runtime boundaries and checks

- The server defaults to loopback. `READ_ONLY=1` or a non-loopback `HOST` enables
  read-only mode; the UI reads import availability from `/api/health`. Preserve
  server-side restrictions as well as hiding the import tab.
- `PUBLIC_DIR` selects static frontend assets. `Dockerfile` and `fly.toml` define
  hosted deployment; the runtime image is for visualization, not local analysis.
- Analysis stages uploads in a temporary directory, validates relative paths,
  invokes Python with cancellation/timeout support, and cleans temporary files.
  Stream analyzer warnings and retain only a bounded diagnostic tail so PDF font warnings cannot exhaust the process output buffer.
  Preserve these boundaries. Current limits: 2,000 files, 25 MB per file,
  512 MB aggregate, and a five-minute analyzer timeout.
- `IMPORT_FIXTURES=1` enables the fixture fetcher. Prefer fixtures/injected
  fetchers in tests; do not make automated tests depend on live Scholar responses.
- For code changes run relevant tests, then appropriate project checks:
  `pnpm test`, `pnpm typecheck`, `pnpm build`. `pnpm lint` currently performs
  TypeScript checks rather than a separate style lint pass.
- Tests use Vitest, with server integration tests under `apps/server/test`,
  frontend tests alongside components/helpers, and schema tests under
  `packages/schema/tests`. For import/workbook changes check folder creation,
  save/rename, reload, and incremental analysis behavior. Visually check UI changes.
  Run `python -B tools/publication-map/test_import_dataset.py` for analyzer changes.
- Keep user datasets, PDFs, local profiles, logs, build output, and dependencies
  out of commits. Preserve the pnpm lockfile when changing dependencies.

## History and remaining context

Latest implementation commits at handoff (2026-11-29):

- `cfa93fd`: simplify architecture and adopt the reference visualization.
- `791d762`: restructure folder/workbook import and analysis.
- `952a61f`: simplify the first import step.
- `c8b7b5d`: save the workbook in the initial folder and add profile-based PDF recovery.

The outdated Scholar-based citation-analysis proposal was removed. The active
import flow calculates internal citations from PDFs; older proposals in Git
history do not define the current backlog.

No additional implementation task was specified at this handoff. Confirm the
next requested change from the user rather than assuming a historical proposal
is the backlog. This handoff is documentation-only; no fresh test-suite result
is asserted here.
