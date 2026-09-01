# Feature request: citation analysis

Status: proposed

## Goal

For each imported paper, find which other papers by the same author cite it, store that
relationship, and expose it in both the data import tab and a citation analysis
visualization.

Requirements:

- For each imported paper, go to the Scholar page of the paper, identify what other papers of
  the same author cite it, and store that information.
- Each citation generates a directed edge from the cited publication to the citing publication.
- The list of publications citing a given publication is shown in the edit form of the data
  import tab, if the user chooses to display it.
- The citation analysis tab in data visualization displays a graph of these edges. Node size
  depends on the number of papers citing that node.

## Current state

`POST /api/imports/citations` already fetches cited-by lists and builds edges, but two things
conflict with the requirements above.

First, it only works for Scholar-imported papers. `fetchScholarCitations` requires
`sources.google_scholar_detail`, and `parseBibtex` never sets it. Since the corpus is now
imported from BibTeX, every paper currently returns zero citations. This is the main gap.

Second, existing edges run citing to cited, the opposite of the requested direction, and
`citation_count` is overwritten with the corpus-internal count, which would clobber the
manually editable cited-by number.

## 1. Resolve a Scholar page per paper

Each paper needs its Scholar cited-by cluster before anything else works.

- Add `sources.google_scholar_cluster` (the `cites` / `cluster` id) and persist it once
  resolved, so it is looked up only once per paper.
- Resolve it by searching Scholar for title plus year, restricted to the saved profile where
  possible, accepting a hit only on a strong title match.
- Track a per-paper `citationLookup` status: `pending`, `resolved`, `ambiguous`, `not_found`.
- Allow the user to paste or correct a paper's Scholar URL in the edit form, so ambiguous and
  not-found cases do not block the rest of the run.

## 2. Collect citations without getting blocked

A 500-paper corpus means at least 500 requests, and Scholar throttles aggressively. The
current `Promise.all` over all publications will get the account blocked.

- Process papers sequentially with a delay and jitter, and stop the run on the first block
  page instead of continuing to hammer Scholar.
- Make the endpoint resumable: each run picks up papers whose citations are stale or never
  collected, records progress in the workspace, and can be re-run to continue.
- Report progress (`processed`, `remaining`, `blocked`) so the UI can show a partial result
  instead of an all-or-nothing failure.
- Keep the fixture fetcher path working so tests never touch the network.

## 3. Build the edges

- For each paper, match every cited-by record against the user's own corpus by DOI first, then
  by normalized title plus year, reusing `normalizedTitleYear`.
- A match means one of the user's papers cites another. Create one edge per match, directed
  from cited to citing. This flips the current direction.
- Keep `matched_reference_text`, `match_confidence`, and `match_method` so ambiguous matches
  stay auditable.
- Deduplicate by edge id and drop self-edges.

## 4. Keep the two counts separate

`citation_count` stays the total Scholar cited-by number and stays editable by hand. The
corpus-internal count becomes state derived from the edges rather than a stored field that
overwrites the manual edit. That way "cited by 240" and "cited by 3 of my own papers" can both
be true for the same paper.

## 5. Edit form shows the citing papers

- Store the full cited-by list per paper in `citing_publications` (already in the schema) so
  the list survives reloads.
- In the publications table edit form, add a collapsed disclosure such as
  "Show 12 citing papers" listing title, authors, year, and venue, and mark which entries
  matched a paper in the corpus.
- Keep it collapsed by default so a paper with hundreds of citations does not blow up the row.

## 6. Citation analysis tab

- Rename the tab to "Citation analysis" and keep it as the only graph view.
- Node size scales with the number of papers citing the node. After the direction flip that is
  the outgoing edge count, so `CitationGraph` must use the outgoing counter instead of
  `useIncomingCounts`.
- Arrows point from cited to citing, so the graph reads as influence flowing forward in time.
- Isolated nodes either shrink to a floor size or get a toggle to hide them; otherwise several
  hundred unconnected dots drown the signal.

## 7. Testing

- Schema and matching logic are unit-testable with no network: edge direction, deduplication,
  and DOI-over-title precedence.
- Add Scholar HTML fixtures for a cited-by page, a block page, and an ambiguous search result,
  then drive the endpoint through the existing fixture fetcher.
- Add server tests asserting that a re-run resumes rather than refetching, and that a block
  mid-run leaves already-collected data intact.

## Risks

Scholar blocking is the real constraint and caps how fast a full corpus can be processed,
regardless of implementation. Title matching will also produce some false positives on short
or generic titles, which is why match method and confidence should stay visible in the UI.

## Suggested sequencing

1. Schema plus cluster resolution and resumable, throttled collection.
2. Edge direction change, with the two counts kept separate.
3. UI: citing list in the edit form, and the citation analysis graph updates.
