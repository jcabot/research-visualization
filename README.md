# Research Atlas

Turn one researcher’s BibTeX bibliography into an interactive publication map. Add PDFs to see which papers cite each other, follow a line of research through time, and share the result as an HTML file that opens offline.

**[Example: Online Cabot’s publication map](https://jcabot.github.io/my-research-papers/)** · [Run locally](#run-locally) · [Import publications](#import-publications) · [Explore a workbook](#explore-a-workbook) · [Export a map](#export-a-map)

![Research Atlas groups 21 sample publications into urban heat, green space and bicycle research, with 51 citation links.](docs/screenshots/map.png)

## Run locally

You can explore the example above or open an exported HTML map without installing anything. To create or update a dataset, run the app locally. Hosted deployments offer read-only visualization.

Use **Node.js 22** (22.12 or later in the 22.x series), **pnpm**, and **Python 3.11+**. Run these commands from the repository root.

```sh
pnpm install --frozen-lockfile
python -m pip install -r tools/publication-map/requirements.txt
pnpm dev
```

Open [Research Atlas](http://127.0.0.1:5173) in **Chrome or Edge**. Data import needs a browser that can write to a folder you choose.

- **Starting with a bibliography?** Select **Prepare a new workbook** or open [Data import](http://127.0.0.1:5173/import).
- **Already have a Research Atlas workbook?** Select **Open workbook** and [explore the map](#explore-a-workbook). To edit the dataset instead, open its folder in **Data import**.

<details>
<summary>Python and server setup</summary>

Use `python3` in the install command if that’s your Python executable. The server runs `python` on Windows and `python3` elsewhere. If you installed the packages in a different interpreter or virtual environment, set `PUBLICATION_MAP_PYTHON` to that executable’s path before starting the app.

The frontend forwards API requests to port 3001. To start the two processes separately, run `pnpm dev:server` and `pnpm dev:admin` in separate terminals. If **Data import** is missing, check that the [local API](http://127.0.0.1:3001/api/health) reports `"importEnabled": true`. The server runs in read-only mode with `READ_ONLY=1` or a non-loopback `HOST`.

</details>

## Import publications

Each step saves directly to your chosen folder. The Excel workbook is the source of truth. No account is required. The screenshots follow a fictional researcher, Mira Chen, from an empty folder to a map of 21 papers.

### 1. Choose the local folder

Click **Choose folder** and allow edit access. Use a dedicated folder for this researcher.

- **New dataset** — An empty folder gets a `Researcher.xlsx` workbook immediately. If the folder already contains a BibTeX file, the app can prepare publications from it.
- **Returning to a dataset** — Confirm the prompt to load the existing workbook. Opening it leaves the file unchanged and skips syncing a neighboring bibliography. Missing fields stay blank, and the app reports invalid rows it skipped. Cancel keeps your current selection.
- **Multiple workbooks** — Move the extra `.xlsx` files out of the folder and select it again.

![The selected Urban Research folder contains the newly created Researcher.xlsx workbook.](docs/screenshots/01-folder.png)

### 2. Identify the researcher

Enter the name and click **Save researcher**. The app renames the starter workbook to `Mira Chen.xlsx` in this example. An existing named workbook keeps its filename.

The optional fields have different audiences. **Homepage** and **ORCID** appear as links on the map and in exports. PDF recovery can use the ORCID, Google Scholar profile and up to five websites, one per line. Include your homepage in that list if you want it searched. The Scholar profile and recovery websites stay out of exported maps.

![Researcher form with Mira Chen’s name, a public homepage and a separate website for PDF recovery.](docs/screenshots/02-researcher.png)

### 3. Provide a BibTeX file

Use **Choose BibTeX** to select a `.bib` file. Each entry needs a unique key, a title, a four-digit year, and an author or editor. The app saves `publications.bib` and writes the publication rows to the workbook.

Open **Review publications** to check titles or remove a paper. For later imports, use **Add new BibTeX entries** to keep existing entries and add only entries with new keys. **Replace BibTeX** replaces the list.

![The saved publication list with controls to replace the bibliography, add new entries or remove individual papers.](docs/screenshots/03-bibliography.png)

**You can open Data visualization now.** Continue with steps 4 and 5 to infer citation links from PDFs.

### 4. Provide the PDFs

#### Link PDFs you already have

If your PDFs are already in the dataset folder, Research Atlas checks the paths saved in the workbook and looks for files named after BibTeX keys, such as `pdfs/heat2018.pdf` or `heat2018.pdf`.

If your PDFs are elsewhere on your computer, click **Import local PDFs**.

1. Select one or more files. The app checks first-page titles and DOIs. It preselects only unique matches.
2. Review the suggested papers. For uncertain matches, the app lists conflicting matches or up to five close suggestions based on the title, filename and BibTeX key. Pick a candidate or leave **Skip this file** selected. If the right paper is missing, use **Attach or replace individual PDFs**.
3. Click **Copy and link**. The app copies the selected files into `pdfs/` using the year and paper title, then saves relative paths in the workbook. The originals stay in place.

![Three first-page matches ready for review before Copy and link writes the PDFs to the dataset.](docs/screenshots/04-pdfs.png)

**Show only missing PDFs and uncertain matches** hides linked papers and selected matches. **Copy and link** still includes hidden selections.

Use **Refresh folder** after adding files outside the app. It can also rebuild publication rows when `publications.bib` is newer than the workbook. Keep both files in sync if you edit them outside the app.

#### Find missing PDFs online

If you have no local PDFs or some papers still need a copy, click **Recover missing PDFs**. You can skip the local import and go straight to this step. Recovery requires internet access.

Research Atlas checks bibliography links, OpenAlex DOI records, repository pages, and the profiles and websites you saved in step 2, including public WordPress media libraries. It also searches arXiv by title and author.

After recovery, check **Show only missing PDFs and uncertain matches** to see which papers still need a PDF. If you find a copy yourself, use **Attach or replace individual PDFs**.

### 5. Calculate internal citations

With a **saved researcher name and at least one linked PDF**, click **Calculate internal citations**. The local analyzer reads references in the PDFs and matches titles and DOIs against your publication list. It can miss links when the text is hard to extract or a reference is incomplete.

![Analysis saved 51 citation links from 21 PDFs. Open workbook in visualization is ready.](docs/screenshots/05-citations.png)

Click **Open workbook in visualization** to see the results. On later runs, **Analyze incrementally** reads new or changed PDFs and rechecks cached references against the current list. **Recalculate all citations** reads every available linked PDF again.

<details>
<summary>What happens when I clear a step?</summary>

| Action | Effect |
| --- | --- |
| **Clear researcher** | Clears the name, homepage, ORCID, Scholar profile and recovery websites. |
| **Clear publication list** | Empties `publications.bib` and removes publication rows and citation results. PDF files remain. |
| **Clear PDF links** | Clears PDF paths and citation results. Files remain on disk. Use **Relink PDFs in folder** to enable matching by key again. |
| **Clear citation analysis** | Removes citation links and cached references while keeping the publications and PDF links. |

</details>

## Explore a workbook

**Data visualization** uses the latest imported workbook with publications, including accessible PDFs. **Open workbook** switches the map to a different file without changing the import folder. The next import update switches it back. After reloading the page, select your file or folder again.

**Arrows run from a cited paper to the paper that cites it.** In the example below, the selected 2019 paper cites one earlier paper. Three later papers cite it. Larger nodes and higher rankings reflect more citing papers within this collection. The workbook keeps any total citation counts separately.

![A selected paper on the timeline with one incoming arrow, three outgoing arrows and the corresponding paper lists.](docs/screenshots/paper.png)

- **Trace citations.** Select a node once for direct links. Select it again for the **Forward network**, which follows outgoing arrows and lists each reachable paper once. A third selection restores direct links. Press Enter on a focused node to switch views. Press Escape to clear the selection.
- **Find papers.** Search by title, author, year, venue, keyword or publication type. Filter by type or the number of citing papers in the portfolio.
- **Compare layouts.** Enable **Timeline**, **Citation clusters**, or both. Louvain names groups using titles and keywords. Filtering updates visible counts while keeping groups and names stable. Choose **K-means** to set the number of clusters.
- **Access files.** Use **Download workbook** in the toolbar or **Download BibTeX** on a paper. If you opened just the workbook, click **Choose folder for PDFs** and select the folder containing the workbook. **Download PDF** can also prompt for read access to resolve a saved path. Accessible PDFs have an **Open PDF** button.

## Export a map

Choose a palette and **Light** or **Dark** mode, then click **Export interactive map**. The export includes **all publications**, even when the map is filtered. Visitors can change the colors and explore the map without the app.

![Export dialog with Map only selected, local and server PDF bundles, and a hosted link option.](docs/screenshots/export.png)

| Choose | What you get |
| --- | --- |
| **Map only** (default) | `research-map.html` with publication metadata, generated BibTeX and internal links. No PDFs or PDF links. |
| **Bundle PDFs from the selected folder** | `research-map.zip` with the map and accessible local PDFs. If unavailable, use **Choose folder for PDFs** first. |
| **Bundle PDFs from this server** | A ZIP with available PDFs served by the app. The dialog reports how many files it included. |
| **Link to a GitHub or web folder** | HTML with links to PDFs you already host. This works with just the workbook. |

Click **Download HTML** or **Download ZIP**. Extract a ZIP before opening `research-map.html` and keep its `pdfs/` folder beside it. The map works offline. Hosted PDF links need internet access.

The original workbook and analysis cache stay out of the export. Anyone with a PDF bundle can read the included files, so only share PDFs you have permission to publish.

<details>
<summary>How to link to hosted PDFs</summary>

A GitHub repository URL defaults to `main/pdfs`. For another branch or directory, paste the exact folder URL, such as `https://github.com/owner/repo/tree/main/pdfs`. GitHub links open the file viewer.

You can also use an HTTPS directory. With `https://example.org/papers/` as the base, `pdfs/2025/My Paper.pdf` becomes `https://example.org/papers/2025/My%20Paper.pdf`. Preserve filenames and subfolders. Use **Test the first PDF** before exporting. The app builds links locally without uploading PDFs or checking the remote folder.

</details>

## Dataset files

To move a dataset to another computer, copy the **whole folder** and select it again. Keep PDF paths relative to the workbook.

```text
Urban Research/
├── Mira Chen.xlsx
├── publications.bib
├── pdfs/
└── publication-map.json   (optional map settings)
```

The optional `publication-map.json` file can supply a title, subtitle, citation provenance and K-means labels during import.

<details>
<summary>Workbook sheets and manual edits</summary>

| Sheet | Contents |
| --- | --- |
| **Instructions** | Editing guidance for workbooks created by the app. |
| **Publications** | Visualization requires `bibtex_key`, `title`, `authors`, `year` and `publication_type`. Optional fields include venue, DOI, PDF path, page count, total citations, keywords, abstract and BibTeX. |
| **Citation links** | Each row identifies the paper making the citation (`citing_key`) and the paper it cites (`cited_key`). |
| **Profile** | Researcher details, recovery settings and map settings. |
| **PDF analysis** | Hidden sheet with PDF hashes and extracted references for incremental analysis, when available. |
| **Cluster labels** | Optional K-means labels by cluster count. |

Keep sheet names and column headers intact. If you edit publication rows manually, keep the corresponding entries in `publications.bib` in sync. For older workbooks with missing titles or authors, use **Data import** and explicitly select the bibliography in step 3.

</details>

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

The legacy workspace API stores its profile in `~/.research-atlas/workspace.json` by default. Override it with `DATA_DIR` or `WORKSPACE_FILE`. Data import reads and saves researcher details in the selected workbook.

## License

Research Atlas is licensed under the [MIT License](LICENSE).
