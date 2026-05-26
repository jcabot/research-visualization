# Researcher Publication Visualization Application Specification

## Goal

Build two independent web applications around a shared publication data package:

1. `admin`: Given a researcher's DBLP profile and optionally a Google Scholar profile, collects and enriches the researcher's publications, helps the researcher review and correct the data, maintains the editable Excel workbook, retrieves abstracts, PDFs, and BibTeX entries, analyzes full-text PDFs for funding projects, keywords, and internal citation links, and exports a complete visualization-ready package.
2. `visualizer`: Given a complete Excel file and expected folder structure, renders an interactive visualization of the researcher's publication corpus. This app is strictly a visualizer. It must not perform data collection, PDF analysis, citation extraction, metadata enrichment, or error correction beyond validating that the supplied package is complete enough to display.

The Excel workbook is the authoritative review artifact and the handoff contract between collection and visualization.

## Application Split

### Admin App

The Admin app supports the data collection and curation phase.

Responsibilities:

- Accept researcher profile inputs.
- Ingest DBLP data.
- Visit and collect Google Scholar profile data through browser automation.
- Match, normalize, and deduplicate publications.
- Retrieve abstracts, PDFs, and BibTeX entries where available.
- Ask the researcher to upload PDFs that cannot be found.
- Generate and maintain the editable Excel workbook.
- Provide a web UI over the Excel/review process, helping users fix missing fields, inconsistencies, low-confidence extractions, and missing files.
- Analyze PDFs for declared keywords, generated keywords, funding information, and internal citation dependencies.
- Export a complete visualization package.

### Visualizer App

The Visualizer app supports the exploration phase.

Responsibilities:

- Load a complete Excel workbook and folder structure produced by the Admin app.
- Validate required sheets, fields, PDFs, BibTeX files, abstracts, and citation dependency data.
- Render tables, dashboards, timelines, keyword views, and directed citation graphs.
- Support filtering by type, year, venue, project, funder, coauthor, keyword, and citation count.
- Remain read-only with respect to enrichment and analysis.

The Visualizer must not:

- Visit DBLP, Google Scholar, publisher pages, or metadata APIs.
- Download PDFs.
- Parse PDFs for funding, keywords, or citations.
- Generate citation dependencies.
- Modify the collection package except for optional local UI preferences.

## Core Inputs

The user provides:

- Researcher name
- DBLP profile URL
- Google Scholar profile URL, optional
- ORCID, optional
- Researcher homepage, optional

Google Scholar should be accessed by the Admin app through browser automation for the single researcher profile supplied by the user. This is intended for small, researcher-specific collection rather than bulk harvesting. The Admin app should visit the profile, expand the full publication list, collect publication metadata, and cache the visited pages. It should use conservative pacing, avoid parallel requests to Scholar, and fall back to user-provided export or manual upload if Scholar blocks access, presents a CAPTCHA, or changes its layout.

## Main Workflow

1. Profile ingestion
   - Parse the DBLP profile.
   - Import all listed DBLP publications.
   - If a Google Scholar profile is provided, visit it through browser automation and import the listed publications.
   - Expand the Google Scholar profile's publication list until all visible publications are loaded.
   - Visit individual Google Scholar publication detail pages when needed to collect title, authors, venue, year, citation count, links, and available metadata.
   - Normalize publication titles, years, venues, authors, and identifiers.
   - Match publications across sources.
   - Flag inconsistencies.

2. Publication metadata sheet
   - Generate an editable Excel file containing one row per publication.
   - The researcher can correct titles, authors, publication type, venue, year, project names, keywords, notes, and missing links.
   - Re-import the edited Excel file as authoritative reviewed metadata.

3. Publication enrichment
   - For each publication, retrieve or attach:
     - Abstract
     - Full-text PDF
     - BibTeX citation entry
     - DOI, if available
     - Publisher page URL
     - Open-access PDF URL, if available
     - Keywords, either declared by the paper or generated from title and abstract

4. Missing PDF handling
   - For publications where no PDF can be found automatically:
     - Mark the publication as `PDF missing`.
     - Ask the researcher to upload the file manually.
     - Match uploaded PDFs to publications manually or semi-automatically.

5. PDF analysis
   - Extract text from every PDF.
   - Identify funding acknowledgements.
   - Extract project names, grant numbers, funders, and funding programs.
   - Extract declared keywords when available.
   - Extract bibliography and references.
   - Detect which references correspond to other publications by the same researcher in the corpus.
   - Build a directed citation graph.

6. Visualization package export
   - Export the final Excel workbook and folder structure required by the Visualizer app.
   - Include all data needed for visualization, including citation dependencies between publications.
   - Include package validation metadata so the Visualizer can report missing or malformed inputs.

7. Visualization
   - The Visualizer app renders an interactive web app showing:
     - Publication list
     - Dashboard
     - Timeline
     - Citation graph
     - Keyword frequency and topic evolution
     - Filters by year, type, venue, project, funder, coauthor, keyword, PDF status, and review status

## Publication Types

Supported publication categories:

- `book`
- `journal`
- `conference`
- `other peer-reviewed`
- `non-peer-reviewed`
- `unknown`

Subtype examples:

- `book chapter`
- `editorial`
- `workshop`
- `demo`
- `poster`
- `tutorial`
- `technical report`
- `preprint`
- `arXiv`
- `thesis`
- `magazine`
- `dataset`
- `software`

The Excel file should expose both a normalized `type` field and an optional `subtype` field.

## Excel Metadata Workbook

The Admin app should generate and maintain an editable Excel workbook with the following sheets.

This workbook is produced and maintained by the Admin app. The Visualizer app consumes this workbook as the primary source of curated publication data.

### Sheet 1: Publications

| Column | Description |
| --- | --- |
| `publication_id` | Stable internal ID |
| `title` | Publication title |
| `normalized_title` | Canonical title used for matching |
| `authors` | Full author list |
| `researcher_author_position` | First author, middle author, last author, or single author |
| `year` | Publication year |
| `venue` | Journal, conference, book, repository, etc. |
| `type` | Book, journal, conference, other peer-reviewed, non-peer-reviewed, or unknown |
| `subtype` | Workshop, poster, demo, arXiv, etc. |
| `doi` | DOI if available |
| `dblp_url` | DBLP entry URL |
| `google_scholar_url` | Scholar entry URL if known |
| `publisher_url` | Publisher page |
| `abstract_url` | Abstract source URL |
| `pdf_url` | Online PDF URL |
| `local_pdf_path` | Local path after download or upload |
| `bibtex_url` | BibTeX source URL |
| `local_bibtex_path` | Local BibTeX file |
| `abstract_status` | `found`, `missing`, `manual`, or `extracted_from_pdf` |
| `pdf_status` | `found`, `downloaded`, `uploaded`, `missing`, or `inaccessible` |
| `bibtex_status` | `found`, `generated`, or `missing` |
| `keywords` | Semicolon-separated list of keywords |
| `keyword_source` | `pdf_declared`, `publisher_declared`, `generated_from_title_abstract`, `generated_from_title_only`, or `manual` |
| `keyword_confidence` | `high`, `medium`, or `low` |
| `keyword_notes` | Optional keyword review notes |
| `metadata_status` | `ok`, `needs review`, or `inconsistent` |
| `notes` | Free-text researcher notes |

### Sheet 2: Inconsistencies

| Column | Description |
| --- | --- |
| `publication_id` | Internal ID |
| `field` | Field with conflict |
| `dblp_value` | Value from DBLP |
| `scholar_value` | Value from Google Scholar |
| `suggested_value` | App's suggested canonical value |
| `resolution` | User decision |

### Sheet 3: Funding

| Column | Description |
| --- | --- |
| `publication_id` | Internal publication ID |
| `project_name` | Detected or manually entered project |
| `grant_number` | Grant or agreement number |
| `funder` | EU, NSF, ERC, national agency, company, etc. |
| `funding_program` | Horizon 2020, Horizon Europe, ERC, etc. |
| `confidence` | `high`, `medium`, or `low` |
| `source_text` | Extracted acknowledgement text |
| `manual_override` | User-edited correction |

### Sheet 4: Internal Citations

| Column | Description |
| --- | --- |
| `source_publication_id` | Citing publication |
| `target_publication_id` | Cited publication |
| `matched_reference_text` | Reference text found in PDF |
| `match_confidence` | `high`, `medium`, or `low` |
| `match_method` | DOI, title, fuzzy title, or author-year |
| `manual_override` | Correction if needed |

### Sheet 5: Authors

| Column | Description |
| --- | --- |
| `author_id` | Stable internal ID |
| `name` | Author name |
| `normalized_name` | Canonicalized name |
| `dblp_url` | Optional |
| `orcid` | Optional |
| `affiliation` | Optional |

## Internal Data Model

The Admin app should store an internal JSON representation similar to:

```json
{
  "researcher": {
    "name": "Jane Doe",
    "dblp_url": "https://dblp.org/pid/xx/yyyy.html",
    "google_scholar_url": "https://scholar.google.com/citations?user=...",
    "orcid": "https://orcid.org/..."
  },
  "publications": [
    {
      "id": "pub_001",
      "title": "Example Publication",
      "authors": ["Jane Doe", "John Smith"],
      "year": 2024,
      "venue": "Example Conference",
      "type": "conference",
      "subtype": null,
      "doi": "10.0000/example",
      "sources": {
        "dblp": "https://dblp.org/...",
        "google_scholar": "https://scholar.google.com/...",
        "publisher": "https://publisher.example/...",
        "pdf": "https://repository.example/paper.pdf",
        "bibtex": "https://dblp.org/rec/example.bib"
      },
      "files": {
        "pdf": "data/pdfs/pub_001.pdf",
        "bibtex": "data/bibtex/pub_001.bib"
      },
      "abstract": "Publication abstract...",
      "keywords": [
        {
          "label": "model-driven engineering",
          "source": "pdf_declared",
          "confidence": "high"
        },
        {
          "label": "software visualization",
          "source": "generated_from_title_abstract",
          "confidence": "medium"
        }
      ],
      "funding": [
        {
          "project_name": "MODELVERSE",
          "grant_number": "101070374",
          "funder": "European Union",
          "funding_program": "Horizon Europe",
          "confidence": "high"
        }
      ],
      "internal_citations": ["pub_002", "pub_010"]
    }
  ]
}
```

## Publication Matching Rules

When combining DBLP and Google Scholar:

1. Prefer DOI match when available.
2. Otherwise use normalized title match.
3. Otherwise use fuzzy title similarity.
4. Use year and author overlap as supporting evidence.
5. Flag as inconsistent if:
   - Same title but different year.
   - Same DOI but different title.
   - Google Scholar has publications missing from DBLP.
   - DBLP has publications missing from Google Scholar.
   - Venue or type differs significantly.
   - Author list differs.

Each publication should have a `match_confidence`:

- `exact`
- `high`
- `medium`
- `low`
- `unmatched`

## Google Scholar Browser Ingestion

When a Google Scholar profile URL is provided, the Admin app should collect publications by opening the profile in a controlled browser session.

Scope:

- Only the user-provided researcher profile should be visited.
- The Admin app should not crawl coauthor profiles, citation result pages, or broad search results.
- The Admin app should collect profile publications and, when needed, publication detail pages linked from that profile.

Browser workflow:

1. Open the Google Scholar profile URL.
2. Detect whether access is blocked, a CAPTCHA is shown, or login is required.
3. Expand the publication list using the profile's "show more" control until no more publications are available.
4. Extract publication rows from the profile page.
5. For each row, collect title, authors, venue, year, citation count, and Scholar detail URL where available.
6. Visit publication detail pages only when additional metadata is needed.
7. Cache raw HTML snapshots and screenshots for debugging and reproducibility.
8. Normalize and merge Scholar records with DBLP records.

Operational guardrails:

- Use one browser session per researcher profile.
- Use conservative delays between page interactions.
- Avoid concurrent Google Scholar page visits.
- Stop and request user intervention if a CAPTCHA, unusual traffic warning, or access block appears.
- Store partial results so the user can continue with DBLP-only data or upload a Scholar export.

Scholar-specific fields:

- `google_scholar_url`
- `google_scholar_detail_url`
- `google_scholar_citation_count`
- `google_scholar_cluster_id`, when available
- `google_scholar_versions_url`, when available
- `google_scholar_related_url`, when available

Google Scholar citation counts should be treated as source-specific metadata. They should not be confused with the internal citation graph, which only represents citations among publications in the collected PDF corpus.

## PDF Retrieval Strategy

Recommended sources, in order:

1. DOI landing page
2. DBLP electronic edition link
3. Publisher page
4. arXiv
5. HAL
6. Institutional repository
7. Author homepage
8. Semantic Scholar
9. OpenAlex
10. Crossref
11. Unpaywall
12. Manually uploaded PDF

The Admin app should not bypass paywalls. It should only download publicly available PDFs or use PDFs uploaded by the researcher.

## BibTeX Retrieval Strategy

Preferred sources:

1. DBLP BibTeX
2. DOI or Crossref BibTeX
3. Publisher BibTeX
4. Semantic Scholar or OpenAlex generated metadata
5. Locally generated BibTeX from available metadata

BibTeX should be stored per publication and also exportable as a combined `.bib` file.

## Abstract Retrieval Strategy

Preferred sources:

1. DOI or publisher metadata
2. Crossref
3. OpenAlex
4. Semantic Scholar
5. arXiv
6. PDF abstract extraction
7. Manual entry

If an abstract is extracted from a PDF, mark:

```text
abstract_status = extracted_from_pdf
```

## Keyword Extraction Strategy

Each publication should include a list of normalized keywords.

The Admin app should first inspect the PDF metadata and full text for declared keyword sections such as:

- `Keywords`
- `Index Terms`
- `Author Keywords`
- `CCS Concepts`
- `ACM Reference Format`

If declared keywords are found, use them as the primary keyword list.

If no declared keywords exist, check external metadata sources:

1. Publisher page
2. Crossref
3. OpenAlex
4. Semantic Scholar
5. arXiv
6. DBLP-linked pages

If keywords are still missing, suggest 3 to 7 keywords from:

- Title
- Abstract
- Venue, optionally
- Existing corpus-wide keyword vocabulary, optionally

Generated keywords should be:

- Short
- Domain-specific
- Deduplicated
- Normalized
- Editable by the researcher

Keyword source values:

- `pdf_declared`
- `publisher_declared`
- `generated_from_title_abstract`
- `generated_from_title_only`
- `manual`

Keyword confidence values:

- `high`
- `medium`
- `low`

Suggested confidence defaults:

- Declared PDF or publisher keywords: `high`
- Generated from title and abstract: `medium`
- Generated from title only: `low`

Flag publications for keyword review when:

- No keywords are available.
- Only title-based keywords were generated.
- More than 10 keywords were detected.
- Very generic keywords are detected, such as `system`, `approach`, `model`, or `framework`.
- Conflicting keyword lists are found across PDF and publisher metadata.

## Funding Extraction Strategy

The Admin app should inspect full text for sections such as:

- `Acknowledgements`
- `Acknowledgments`
- `Funding`
- `Funding information`
- `Grant support`
- `This work was supported by...`
- `This research received funding from...`

It should extract:

- Project name
- Grant number
- Funder
- Funding program
- Acknowledgement sentence or paragraph
- Confidence score

Example extracted result:

```json
{
  "project_name": "MODELVERSE",
  "grant_number": "101070374",
  "funder": "European Union",
  "funding_program": "Horizon Europe",
  "source_text": "This work was supported by the European Union's Horizon Europe programme under grant agreement No. 101070374.",
  "confidence": "high"
}
```

Funding extraction can use a hybrid approach:

1. Regex patterns for grant numbers.
2. Known funder dictionaries.
3. Named entity recognition.
4. LLM-assisted extraction from acknowledgement sections.
5. Manual review in Excel.

## Internal Citation Detection

For each PDF:

1. Extract the reference section.
2. Parse individual references.
3. Try to match each reference against the researcher's publication corpus.
4. Create a directed edge from source publication to cited publication.

Example:

```text
pub_2023_abc -> pub_2019_xyz
```

Matching methods:

- DOI match
- Exact normalized title match
- Fuzzy title match
- Author-year-title match
- Venue and year support

Each edge should include confidence:

- `high`
- `medium`
- `low`
- `manual`

Low-confidence links should be shown in the Excel review sheet.

## Visualization Requirements

The Visualizer web app should include the following main views. It should load only the completed visualization package produced by the Admin app.

### Dashboard

Show aggregate stats:

- Total publications
- Publications by type
- Publications by year
- Number of projects
- Number of funders
- Most cited publications within the corpus
- Most frequent coauthors
- Most frequent keywords
- Missing PDFs
- Items needing review

### Publication Table

Interactive table with:

- Search
- Sorting
- Filtering
- Column visibility
- Export to CSV or Excel
- Open PDF
- Open BibTeX
- Open source links

Filters:

- Year
- Publication type
- Venue
- Project
- Funder
- Coauthor
- Keyword
- PDF status
- Citation count
- Review status

### Timeline View

A chronological view grouped by year, showing publication types, projects, and topic or keyword evolution over time.

### Citation Graph

A directed graph where:

- Node = publication
- Edge = one publication cites another publication
- Node size = number of incoming internal citations
- Node color = type, project, keyword, or year
- Edge direction = citing publication to cited publication

Graph interactions:

- Zoom
- Pan
- Drag nodes
- Hover tooltip
- Click node to open publication details
- Filter visible nodes
- Highlight incoming citations
- Highlight outgoing citations
- Show only selected project, year, type, or keyword
- Export graph as PNG or SVG

Cytoscape.js is a strong fit for the citation graph because it supports graph layouts, directed edges, clustering, filtering, and large networks well.

### Keyword Views

The Visualizer app should support keyword-based exploration:

- Filter publications by keyword.
- Show keyword chips in publication detail panels.
- Add a keyword frequency chart.
- Add an optional keyword co-occurrence graph.
- Add an optional keyword timeline showing how research topics evolve over time.

### Publication Detail Panel

When selecting a publication, show:

- Title
- Authors
- Year
- Venue
- Type and subtype
- Abstract
- Keywords
- Funding projects
- PDF link
- BibTeX entry
- Incoming citations from corpus
- Outgoing citations to corpus
- Source metadata
- Review warnings

## Suggested Technical Architecture

The project should contain two independent React/Node-based web apps plus shared TypeScript package definitions and processing modules.

Assumed web stack:

- `admin`: React web application for collection, review, uploads, Excel editing support, and package export.
- `visualizer`: React read-only web application for exploration.
- Node/TypeScript processing modules for collection, enrichment, Excel handling, package generation, and validation.
- Shared TypeScript schema package for workbook columns, JSON exports, validation rules, and visualization package structure.
- Playwright for Google Scholar profile collection.
- ExcelJS or SheetJS for Excel read/write support.
- Node-compatible PDF text extraction support.
- Optional GROBID integration for reference parsing.

For a local-first workspace:

```text
data/
  researcher.json
  publications.xlsx
  pdfs/
  bibtex/
  abstracts/
  processed/
```

For the visualization package consumed by the Visualizer:

```text
package/
  publications.xlsx
  researcher_dataset.json
  citation_graph.json
  combined.bib
  manifest.json
  pdfs/
  bibtex/
  abstracts/
  processed/
```

## Processing Pipeline

```mermaid
flowchart TD
    A["Researcher provides DBLP and Google Scholar profiles"] --> B["Import publications"]
    B --> C["Normalize and match records"]
    C --> D["Generate editable Excel workbook"]
    D --> E["Researcher reviews and uploads corrections"]
    E --> F["Retrieve abstracts, PDFs, BibTeX, and keywords"]
    F --> G["Ask for missing PDFs"]
    G --> H["Extract PDF text"]
    H --> I["Detect funding projects"]
    H --> J["Extract or generate keywords"]
    H --> K["Parse references"]
    K --> L["Match internal citations"]
    I --> M["Generate enriched dataset"]
    J --> M
    L --> M
    M --> N["Export complete visualization package"]
    N --> O["Visualizer app loads package"]
```

## Review and Quality Controls

The Admin app should produce a review report with:

- Publications missing from DBLP but present in Scholar
- Publications missing from Scholar but present in DBLP
- Duplicate publications
- Conflicting years
- Conflicting author lists
- Unknown publication types
- Missing abstracts
- Missing PDFs
- Missing BibTeX
- Missing keywords
- Low-confidence generated keywords
- Conflicting keyword lists
- Low-confidence funding extraction
- Low-confidence citation matches

Every automatically inferred field should have provenance:

- `dblp`
- `scholar`
- `crossref`
- `openalex`
- `semantic_scholar`
- `publisher`
- `pdf_extraction`
- `generated`
- `user_excel`
- `manual_upload`

## MVP Scope

A realistic first version should include:

- DBLP import
- Google Scholar browser ingestion for one supplied researcher profile
- Optional Google Scholar CSV or manual import fallback
- Excel export and import
- PDF URL discovery with manual upload fallback
- BibTeX retrieval from DBLP and Crossref
- Abstract retrieval from Crossref, OpenAlex, and PDF extraction
- Keyword extraction from PDF or publisher metadata
- Keyword generation from title and abstract when no declared keywords are available
- PDF text extraction
- Basic funding extraction
- Reference extraction using GROBID
- Internal citation graph
- React/Node Admin and Visualizer apps
- Visualizer dashboard with filters

Defer to later:

- Multi-user accounts
- Bulk Google Scholar harvesting across many researchers
- Advanced LLM-based disambiguation
- Institutional login or paywalled access
- Real-time collaboration
- Complex author identity resolution

## Non-Functional Requirements

- Respect copyright and publisher access rules.
- Do not bypass paywalls.
- Store provenance for every imported or inferred field.
- Allow manual correction of all metadata.
- Support reproducible re-processing.
- Keep generated IDs stable across runs.
- Handle duplicate and inconsistent records gracefully.
- Support export to Excel, JSON, CSV, BibTeX, and graph formats.

## Deliverables

The full system should generate:

- `publications.xlsx`
- `researcher_dataset.json`
- `combined.bib`
- `pdfs/*.pdf`
- `abstracts/*.txt` or embedded JSON abstracts
- `citation_graph.json`
- `citation_graph.graphml`, optional
- `manifest.json`
- A complete visualization package consumable by the Visualizer app
- Independent Admin and Visualizer web apps
- `review_report.html` or `review_report.xlsx`

## Success Criteria

The project is successful if a researcher can:

1. Provide DBLP and Google Scholar profile data.
2. Get a complete editable publication spreadsheet.
3. Correct metadata and upload missing PDFs.
4. Obtain abstracts, PDFs, BibTeX entries, and keywords for each publication where available.
5. See which projects funded each publication.
6. See which publications cite other publications in their own corpus.
7. Explore everything through filters, tables, timelines, keyword views, and a citation graph.
