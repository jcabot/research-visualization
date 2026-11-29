# Research Visualization

Research Atlas is a single researcher’s publication importer and visualizer. It uses one workspace file and requires no account.

- `apps/admin`: the React application for importing, curating, and visualizing publications.
- `apps/server`: local import and storage, plus a read-only dataset endpoint.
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

## Import your publications

Open **Data import** at `/import` on the local app. Fill in your profile and click **Save profile**. A Google Scholar URL is optional and used for citation collection. Import your publication list as BibTeX, or try the [example file](examples/publications.bib). Imports skip papers already stored. You can edit publications, attach PDFs, or clear imported data while keeping your profile.

The default workspace is `~/.research-atlas/workspace.json`. Set `DATA_DIR` to keep the JSON and PDFs together in a folder you choose. Set `WORKSPACE_FILE` to use a specific JSON filename instead. For example, in PowerShell:

```powershell
$env:DATA_DIR = 'C:\repos\my-research-data'
pnpm dev
```

Uploaded PDFs live beside the workspace in a directory named after the file, such as `workspace.json.pdfs`. To reuse a workspace from a previous installation, set `WORKSPACE_FILE` to its existing `workspaces/<id>/workspace.json`. The server also reads PDFs from that workspace's existing `pdfs` folder.

To exercise imports without reaching Google Scholar, start the API with `IMPORT_FIXTURES=1`.

## Visualize data

Open **Data visualization** at `/visualize`. It shows the configured workspace by default. Use **Download visualization data** on the import page to save a reusable JSON file.

- Choose **Open a dataset JSON file** to read an export or a workspace file from your computer. The browser reads it locally.
- Choose **Open a data folder with PDFs** to open both the JSON and the attached PDFs. Use `workspace.json` or `publications.json` at the folder root, or a single JSON file with a different name.
- Pass a URL as `/visualize?data=<encoded-url>` to read an export hosted elsewhere, such as a raw file in a public repository. The host must allow the browser to fetch it via CORS. A same-origin path such as `/visualize?data=%2Fpublications.json` also works.

The JSON contains publication metadata, citation links, and relative paths to uploaded PDFs. When copying or hosting a dataset, keep the PDF directory next to the JSON so those paths still work.

The map uses the layout and interactions from the supplied Publication Map project. Search by title, author, year, or keyword and filter by publication type, total citations, or citing papers within the portfolio. Arrows run from the cited paper to the citing paper. Toggle the timeline, Louvain communities, or spectral K-means clusters. Select a paper to trace its direct links or download its BibTeX and PDF.

## Import a Publication Map folder

The workbook importer accepts the original format:

| Input | Contents |
| --- | --- |
| `publications.bib` | One entry per paper with its BibTeX key, title, year, and author or editor |
| `publications.xlsx` | A **Publications** sheet with `bibtex_key`, `pdf_path`, `publication_type`, `page_count`, and `total_citations`. The optional `keywords` column overrides BibTeX keywords. |
| PDFs | The files referenced by `pdf_path`, usually in `pdfs/` |
| `publication-map.json` | Optional display title, subtitle, citation source, date, and K-means labels |

The importer uses the optional **Citation links** worksheet (`citing_key`, `cited_key`). If it is absent, the importer matches DOI and title references in the PDFs. Blank page counts are read from the PDFs. Blank total citation counts remain unknown.

With Python 3.11 or newer, run:

```bash
python -m pip install -r tools/publication-map/requirements.txt
python tools/publication-map/import_dataset.py "/path/to/source-folder" --output "/path/to/map-data"
```

For a repository source, pass `https://github.com/OWNER/REPO` in place of the input path. Add `--subdir data` or `--ref main` if needed. The output contains `publications.json`, its PDFs, and a citation report and CSV for review. Select the output folder using **Open a data folder with PDFs**, or configure a read-only server with `WORKSPACE_FILE` pointing to the exported JSON.

Using the input directory as `--output` keeps its PDFs in place. The import updates `publications.json`, `citation-report.json`, and `citation-links.csv` in the output directory.

## Deploy on Fly.io

The Fly image serves the visualizer and dataset read-only. It reads `/data/workspace.json` by default. Put a visualization export or workspace file on the volume, or use the `data` URL parameter. Data served from the volume is public. To enable read-only mode on a local run, set `READ_ONLY=1`.

1. Install the [Fly CLI](https://fly.io/docs/flyctl/install/) and run `fly auth login`.
2. Edit `app` and `primary_region` in `fly.toml` if you need a different name or region.
3. Create the app from this config (do not deploy yet):

```bash
fly launch --copy-config --no-deploy --ha=false
```

4. Deploy a single Machine (volumes cannot be shared across Machines):

```bash
fly deploy --ha=false
```

The visualizer is at `https://<app>.fly.dev/visualize`.

