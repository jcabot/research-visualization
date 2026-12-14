# Research Atlas

Research Atlas imports and visualizes a single researcher’s publications. The dataset lives in a local folder, with an Excel workbook as the source of truth. The bibliography and PDFs stay beside it. No account is required.

## Run locally

Use Node.js 22 (22.12 or later on that release line), pnpm, and Python 3.11 or newer. The Python dependencies are needed for preparing workbooks and analyzing PDFs.

```bash
pnpm install
python -m pip install -r tools/publication-map/requirements.txt
pnpm dev
```

Use `python3` in the install command if that is your Python executable. The analyzer uses `python` on Windows and `python3` elsewhere. Set `PUBLICATION_MAP_PYTHON` to use a different executable or virtual environment.

Open `http://127.0.0.1:5173`. The frontend sends API requests to the local server on port 3001. Use `pnpm dev:admin` and `pnpm dev:server` to start the two processes separately.

## Import and resume a dataset

Open **Data import** at `/import`. The page shows the status of each step from the selected workbook and the files in its folder.

1. **Choose the local folder.** The app reads the Excel metadata file in that folder. If the folder has none, it creates one immediately. Each folder can contain only one Excel metadata file. If the folder holds multiple workbooks, move the extras out and select the folder again.
2. **Identify the researcher.** Save the researcher name, and optionally an ORCID and Google Scholar profile, in the workbook. A workbook created before the name is known starts as `Researcher.xlsx` and is renamed when you save the name, such as `Ada Lovelace.xlsx`. Updates to an existing named workbook keep its filename. The ORCID and Scholar profile are used later to find open PDFs. **Clear researcher** clears the name, ORCID, and Scholar profile in the selected workbook.
3. **Provide a BibTeX file.** Review the list read from the workbook or bibliography. Replace the list, add entries with new BibTeX keys, or remove individual publications. Changes are saved as `publications.bib` and the publication rows are written into the workbook. **Clear publication list** empties that bibliography and clears the publication rows and citation results in the workbook.
4. **Provide the PDFs.** Use files already linked in the workbook or named after their BibTeX keys. Use **Import local PDFs** to select one or more files. The local analyzer suggests matches by first-page title or DOI. Review the matches, assign or skip unmatched files, then use **Copy and link** to save copies named by year and title under pdfs/ and write relative paths to the workbook. Originals are preserved. Attach or replace a PDF for a particular paper, or use **Recover missing PDFs**. Recovery checks OpenAlex for repository copies by DOI, downloads a direct HTTPS PDF link from the bibliography, and otherwise uses the saved ORCID or Google Scholar profile to find an open PDF. Recovery also checks repository landing pages and saved websites, including public WordPress PDF libraries. Partial filename matches require first-page verification with Python and pypdf. Use **Refresh folder** after adding files outside the app. **Clear PDF links** also clears citation results. You can relink the original PDFs from the folder.
5. **Analyze the PDFs to calculate internal citations.** Run a full calculation or, once the workbook has cached analysis, choose **Analyze incrementally**. The incremental run reads new or changed PDFs and matches both new and cached references against the current publication list. The citation results are written into the workbook. **Clear citation analysis** removes the links and cache from the workbook.

After the publication list or citation results are written, open the workbook in **Data visualization**. Every step saves its changes directly into the selected folder, so the browser asks for edit access when you choose it. Data import needs a browser that can edit local folders, such as Chrome or Edge.

New folders start with a blank identity. The import page reads and saves researcher details only in the selected workbook. The legacy workspace API defaults to `~/.research-atlas/workspace.json`. Set `DATA_DIR` to store it under another directory, or `WORKSPACE_FILE` to specify the profile file directly. Publication data is saved in the folder you choose in the app.

## Visualize a workbook

In **Data visualization** at `/visualize`, click **Open data source** to pick an `.xlsx` file. Use **Choose folder** to find the workbook named after the saved researcher and load its linked PDFs. The visualizer shows the workbook name and offers **Change data source** to pick another Excel file. If you need to create a workbook, follow the link to **Data import** in the local app.

Search by title, author, year, venue, keyword, or publication type. Filter by publication type, total citations, or citing papers in the portfolio. Toggle the timeline or citation clusters, then choose Louvain or spectral K-means when clustering is enabled. K-means lets you set the number of clusters. Select a paper to trace its direct links or download its BibTeX and PDF. You can also download the opened workbook.

The total citation filter uses the workbook’s total_citations column. Blank cells mean unknown. If all totals are missing, the map ranks and sizes papers by how many papers cite them in this portfolio. PDF analysis supplies internal links only.

## Embed the interactive map in WordPress

1. Open a workbook in Data visualization and choose **Export for WordPress**. All publications are included, even if you have filtered the view. The standalone HTML contains the map, publication metadata, generated BibTeX and internal links. The original workbook and analysis cache stay private.
2. **Download HTML** for a single file. To share PDFs, open the dataset using **Choose folder**, check **Include linked PDFs**, then download and extract the ZIP. Only include documents you have permission to publish. The ZIP includes accessible local PDFs and uses relative links.
3. Upload research-map.html and, if included, its pdfs/ folder together to a static web host that allows framing. Test the public HTTPS address. The app does not upload anything for you.
4. Paste the hosted HTML address into the export dialog, copy the iframe code, and paste it into a [Custom HTML block](https://wordpress.org/documentation/article/custom-html/). If the site strips iframes, use a link instead. Replace the hosted files to update the map.

## Dataset files

| File | Purpose |
| --- | --- |
| `<researcher name>.xlsx` | The publication details, PDF paths, researcher identity, and citation results used by the visualizer. |
| `publications.bib` | The bibliography. Use a unique key, title, year, and author or editor for each entry. |
| `pdfs/` | The publication PDFs. Keep their paths relative to the workbook so you can move the folder as a unit. |
| `publication-map.json` | Optional import settings for the map title, subtitle, citation provenance, and K-means labels. |

The workbook uses these sheets:

| Sheet | Contents |
| --- | --- |
| **Publications** | Required columns for visualization are `bibtex_key`, `title`, `authors`, `year`, and `publication_type`. Other columns can hold the venue, DOI, BibTeX entry, page count, total citations, keywords, abstract, and PDF path. |
| **Citation links** | `citing_key` and `cited_key` record which publication cites which. The map draws each arrow from the cited paper to the citing paper. |
| **Profile** | The researcher name and optional display settings. |
| **PDF analysis** | A hidden sheet with file hashes and extracted references for incremental analysis. |

Older workbooks that lack titles or authors can be prepared in **Data import** alongside their BibTeX file.

## Development checks

```bash
pnpm test
pnpm typecheck
pnpm build
```

- `apps/admin` contains the React import workflow and visualizer.
- `apps/server` provides the local API, profile storage, and analysis endpoint.
- `packages/schema` holds shared types and validation.
- `tools/publication-map` contains the Python analyzer.

## Deploy on Fly.io

The Docker image serves the Excel visualizer in read-only mode. Viewers open their own workbook or folder in the browser. Data import is available on the local app. Set `READ_ONLY=1` to test that mode locally.

With the Fly CLI installed and authenticated, set `app` and `primary_region` in `fly.toml`, then run:

```bash
fly launch --copy-config --no-deploy --ha=false
fly deploy --ha=false
```

The visualizer is at `https://<app>.fly.dev/visualize`.
