# Research Atlas

Research Atlas imports and visualizes a single researcher’s publications. The dataset lives in a local folder, with an Excel workbook as the source of truth. The bibliography and PDFs stay beside it. No account is required.

[Explore Jordi Cabot’s interactive publication map](https://jcabot.github.io/my-research-papers/). Select a paper to see its direct links, then select it again to follow the full chain of citations. No installation is needed.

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

1. **Choose the local folder.** If the folder contains one Excel workbook, the app asks before loading its researcher details, publications, PDF links and citation analysis. Missing fields stay blank. The app reports incomplete publication or citation rows it skips and leaves the workbook unchanged. Cancel to keep your current selection. If there is no workbook, the app creates one immediately. If there are multiple workbooks, move the extras out and select the folder again.
2. **Identify the researcher.** Save the researcher name in the workbook. Add an optional homepage and ORCID to link them from the map. A workbook created before the name is known starts as `Researcher.xlsx` and is renamed when you save the name, such as `Ada Lovelace.xlsx`. Updates to an existing named workbook keep its filename. PDF recovery uses the ORCID, an optional Google Scholar profile and up to five websites. Include your homepage in that list if you want it searched too. **Clear researcher** clears all five profile fields.
3. **Provide a BibTeX file.** Review the list read from the workbook or bibliography. Replace the list, add entries with new BibTeX keys, or remove individual publications. Changes are saved as `publications.bib` and the publication rows are written into the workbook. **Clear publication list** empties that bibliography and clears the publication rows and citation results in the workbook.
4. **Provide the PDFs.** Use files already linked in the workbook or named after their BibTeX keys. Check **Show only missing PDFs and uncertain matches** to see papers without a linked or selected PDF and local files awaiting a choice. Hidden selections are still included in **Copy and link**. Use **Import local PDFs** to select one or more files. The local analyzer suggests matches by first-page title or DOI. For ambiguous files, the dropdown lists conflicting exact matches or up to five close suggestions based on first-page text and the filename, including BibTeX keys. These files stay skipped until you choose a match. If the right paper is missing, attach the PDF individually. Review your selections, then use **Copy and link** to save copies named by year and title under pdfs/ and write relative paths to the workbook. Originals are preserved. Attach or replace a PDF for a particular paper, or use **Recover missing PDFs**. Recovery checks OpenAlex for repository copies by DOI, downloads a direct HTTPS PDF link from the bibliography, and otherwise uses the saved ORCID or Google Scholar profile to find an open PDF. Recovery also checks repository landing pages and saved websites, including public WordPress PDF libraries. Partial filename matches require first-page verification with Python and pypdf. Use **Refresh folder** after adding files outside the app. **Clear PDF links** also clears citation results. You can relink the original PDFs from the folder.
5. **Analyze the PDFs to calculate internal citations.** Run a full calculation or, once the workbook has cached analysis, choose **Analyze incrementally**. Step 5 shows analysis progress and any errors. The incremental run reads new or changed PDFs and matches both new and cached references against the current publication list. The citation results are written into the workbook. **Clear citation analysis** removes the links and cache from the workbook.

After the publication list or citation results are written, open the workbook in **Data visualization**. Every step saves its changes directly into the selected folder, so the browser asks for edit access when you choose it. Data import needs a browser that can edit local folders, such as Chrome or Edge.

New folders start with a blank identity. The import page reads and saves researcher details only in the selected workbook. The legacy workspace API defaults to `~/.research-atlas/workspace.json`. Set `DATA_DIR` to store it under another directory, or `WORKSPACE_FILE` to specify the profile file directly. Publication data is saved in the folder you choose in the app.

## Visualize a workbook

In the same browser session, **Data visualization** opens the latest workbook with publications from **Data import**, including its linked PDFs. If no workbook is open, select **Open workbook** to choose an `.xlsx` file or **Prepare a new workbook** to go to Data import in the local app. Once a workbook is open, use **Choose folder for PDFs** to load its linked PDFs. Opening a different file leaves the import folder unchanged. Updating the import switches the map back to the imported workbook. After a page reload, select the workbook or folder again.

Search by title, author, year, venue, keyword, or publication type. Filter by publication type or the number of citing papers in the portfolio. Toggle the timeline or citation clusters, then choose Louvain or spectral K-means when clustering is enabled. K-means lets you set the number of clusters. Select a paper to highlight its direct links and download its BibTeX. If its PDF is accessible, choose **Open PDF** to read it in a new tab or **Download PDF** to save a copy. You can also download the opened workbook.

The map ranks and sizes papers by how many other papers in this portfolio cite them. Arrows point from each cited paper to the paper citing it. The workbook retains any existing total citation counts.

If you opened only the Excel file, **Download PDF** asks for read access to the folder containing the workbook and its `pdfs/` directory. Choose that folder to download the selected paper and enable **Open PDF** and **Download PDF** for the other linked papers in the current map. A paper with no PDF path shows a message instead.

Click a node once to see its references and the papers that cite it. Click it again to follow every outgoing arrow through the full **Forward network**. The list includes each reachable paper once. A third click restores direct links. You can also press Enter on the node to switch views or Escape to clear the selection.

Louvain groups papers by internal links. The map suggests a topic name for each group from phrases in its titles and keywords. Filters hide empty groups and update the number of visible papers beside each name. Membership and names stay the same as you filter. Papers without links appear together under **Unlinked papers**.

## Export an interactive map

1. In Data visualization, select a palette and **Light** or **Dark** mode, then choose **Export interactive map**. Visitors start with your colors and can change them. All publications are included, even if you have filtered the view. The standalone HTML contains the map, publication metadata, generated BibTeX and internal links. The map header links to the homepage and ORCID saved in the workbook. The Google Scholar URL, PDF recovery websites, original workbook and analysis cache stay private.
2. Select a PDF option below and download the HTML file or ZIP. Only share documents you have permission to publish.
3. Extract the ZIP if applicable. Open `research-map.html` in a browser to use the map offline. Keep the bundled `pdfs/` folder beside it. Links to hosted PDFs need an internet connection.

| PDF option | Result |
| --- | --- |
| Map only (default) | One HTML file without PDF links. |
| Bundle PDFs from the selected folder | A ZIP with the HTML and accessible local files. Use **Choose folder for PDFs** to grant read access. |
| Bundle PDFs from this server | A ZIP with matching files served by the app at `/pdfs/` or linked through its workspace PDF endpoint. The app skips missing files and reports the number included. Selecting a local folder does not upload it to the server. |
| Link to a GitHub or web folder | One HTML file with **Open PDF** links. Enter a GitHub repository URL to use the `pdfs/` directory on `main`, or supply an exact folder URL such as `https://github.com/owner/repo/tree/main/pdfs` or `https://example.org/papers/`. This works with just the workbook. |

For hosted links, keep the same filenames and any subfolders under `pdfs/`. For example, `pdfs/2025/My Paper.pdf` maps to `https://example.org/papers/2025/My%20Paper.pdf`. GitHub links open the repository file viewer. Use **Test the first PDF** before exporting. Research Atlas builds links locally and does not check the remote files or upload PDFs.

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
| **Profile** | The researcher name, `homepage`, `orcid`, `scholar_url`, `websites` and optional display settings. |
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
