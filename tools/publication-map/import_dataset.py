#!/usr/bin/env python3
"""Convert a local Publication Map folder to Research Atlas JSON."""

import argparse
from collections import defaultdict
from concurrent.futures import ProcessPoolExecutor
from concurrent.futures.process import BrokenProcessPool
from contextlib import contextmanager, nullcontext
import csv
from dataclasses import dataclass
import hashlib
import json
from multiprocessing import parent_process
import os
from pathlib import Path, PurePosixPath
import re
import shutil
import sys
from tempfile import TemporaryDirectory
from threading import Thread
import unicodedata
from urllib.parse import quote, unquote

import bibtexparser
from bibtexparser.bibdatabase import BibDatabase
from bibtexparser.bparser import BibTexParser
from bibtexparser.customization import latex_to_unicode
from openpyxl import load_workbook
from pypdf import PdfReader

DOI = re.compile(r"\b10\.\d{4,9}/[-._;()/:a-z0-9]+", re.IGNORECASE)
REFERENCE_HEADING = re.compile(
    r"^[ \t]*(?:\d+(?:\.\d+)*\.?[ \t]+)?(?:references|bibliography|works cited)[ \t]*:?[ \t]*$",
    re.IGNORECASE | re.MULTILINE,
)
END_HEADING = re.compile(
    r"^[ \t]*(?:appendix(?:[ \t]+[A-Z0-9])?(?:[ \t:]+[^\n]*)?|acknowledg(?:e)?ments?)[ \t]*$",
    re.IGNORECASE | re.MULTILINE,
)
PUBLICATION_COLUMNS = {"bibtex_key", "pdf_path", "publication_type", "page_count", "total_citations"}
PUBLICATION_TYPES = {"book", "journal", "conference", "workshop", "demo", "other"}


class InputError(ValueError):
    """A dataset or command-line input needs correction."""


@dataclass
class Record:
    data: dict
    pdf: Path | None
    doi: str


def relative_path(root, value, label):
    """Resolve a portable path contained within the input directory."""
    candidate = PurePosixPath(value)
    if candidate.is_absolute() or ".." in candidate.parts or "\\" in value or ":" in value:
        raise InputError(f"{label} must be a relative path inside the dataset, using forward slashes")
    target = (root / candidate).resolve()
    if not target.is_relative_to(root.resolve()):
        raise InputError(f"{label} points outside the dataset")
    return target


@contextmanager
def dataset_path(source, subdir):
    root = Path(source).expanduser().resolve()
    folder = relative_path(root, subdir, "--subdir")
    if not folder.is_dir():
        raise InputError(f"Dataset folder does not exist: {folder}")
    yield folder


def read_settings(root):
    config = relative_path(root, "publication-map.json", "Display settings")
    if not config.exists():
        return {}
    try:
        settings = json.loads(config.read_text(encoding="utf-8-sig"))
    except (ValueError, OSError) as error:
        raise InputError(f"Could not read {config.name}: {error}") from error
    if not isinstance(settings, dict):
        raise InputError(f"{config.name} must be a JSON object")
    for field in ("title", "subtitle", "citation_source", "citation_as_of"):
        if field in settings and not isinstance(settings[field], str):
            raise InputError(f"{config.name}: {field} must be a string")
    labels = settings.get("kmeans_labels", {})
    if (not isinstance(labels, dict) or any(str(k) not in {str(n) for n in range(1, 16)}
        or not isinstance(names, list) or len(names) != int(k)
        or any(not isinstance(name, str) or not name.strip() or len(name) > 100 for name in names)
        for k, names in labels.items())):
        raise InputError(f"{config.name}: each kmeans_labels key must be 1–15 and map to that many names (up to 100 characters each)")
    return settings


def read_bibtex(path):
    parser = BibTexParser(common_strings=True, ignore_nonstandard_types=False)
    try:
        entries = bibtexparser.loads(path.read_text(encoding="utf-8-sig"), parser=parser).entries
    except (OSError, ValueError) as error:
        raise InputError(f"Could not read {path.name}: {error}") from error
    by_key = {}
    for entry in entries:
        key = entry["ID"]
        if key in by_key:
            raise InputError(f"{path.name}: duplicate BibTeX key {key!r}")
        by_key[key] = entry
    return by_key


def display(value):
    return " ".join(latex_to_unicode(str(value or "")).replace("{", "").replace("}", "").split())


def bibtex_download(entry):
    database = BibDatabase()
    database.entries = [entry]
    return bibtexparser.dumps(database)


def worksheet_rows(sheet, required):
    rows = sheet.iter_rows(values_only=True)
    headers = [str(cell).strip() if cell is not None else "" for cell in next(rows, ())]
    present = [name for name in headers if name]
    if len(present) != len(set(present)):
        raise InputError(f"{sheet.title}: duplicate column headers")
    missing = required.difference(present)
    if missing:
        raise InputError(f"{sheet.title}: missing columns {', '.join(sorted(missing))}")
    for index, values in enumerate(rows, start=2):
        if any(value is not None and value != "" for value in values):
            yield index, dict(zip(headers, values))


def integer(value, label, minimum):
    if value is None or value == "":
        return None
    if isinstance(value, bool):
        raise InputError(f"{label} must be an integer of at least {minimum}")
    if isinstance(value, (int, float)) and int(value) == value and value >= minimum:
        return int(value)
    if isinstance(value, str) and re.fullmatch(r"[0-9]+", value.strip()) and int(value) >= minimum:
        return int(value)
    raise InputError(f"{label} must be an integer of at least {minimum}")


def normalize_doi(value):
    if not value:
        return ""
    match = DOI.search(str(value).replace(r"\_", "_"))
    if not match:
        return ""
    result = match.group(0).rstrip(".,;:")
    while result.endswith(")") and result.count(")") > result.count("("):
        result = result[:-1]
    return result.casefold()


def read_records(root, sheet, entries, source_bib=False, discover_pdfs=True):
    records = {}
    worksheet = list(worksheet_rows(sheet, PUBLICATION_COLUMNS)) if sheet is not None else []
    if source_bib:
        metadata = {str(values.get("bibtex_key") or "").strip(): values for _, values in worksheet}
        worksheet = [(0, {**metadata.get(key, {}), "bibtex_key": key}) for key in entries]
    for row, values in worksheet:
        label = f"{sheet.title} row {row}" if row else "BibTeX entry"
        key = str(values.get("bibtex_key") or "").strip()
        if key not in entries:
            raise InputError(f"{label}: BibTeX key {key!r} is missing from publications.bib")
        if key in records:
            raise InputError(f"{label}: duplicate publication {key!r}")
        entry = entries[key]
        title, authors = display(entry.get("title")), display(entry.get("author") or entry.get("editor"))
        year = re.fullmatch(r"[0-9]{4}", display(entry.get("year")))
        if source_bib:
            title = display(values.get("title")) or title
            authors = display(values.get("authors")) or authors
            year = re.fullmatch(r"[0-9]{4}", display(values.get("year"))) or year
        if not title or not authors or not year:
            raise InputError(f"{label}: {key!r} needs a BibTeX title, author or editor, and four-digit year")
        identifier = "map_" + hashlib.sha256(key.encode("utf-8")).hexdigest()[:24]
        pdf_name = str(values.get("pdf_path") or "").strip()
        pdf = relative_path(root, pdf_name, f"{label} pdf_path") if pdf_name else None
        if pdf is not None and not pdf.is_file() and unquote(pdf_name) != pdf_name:
            pdf = relative_path(root, unquote(pdf_name), f"{label} pdf_path")
        if source_bib and discover_pdfs and (pdf is None or not pdf.is_file()):
            alternatives = [f"pdfs/{identifier}.pdf"]
            if re.fullmatch(r"[A-Za-z0-9_.-]+", key) and key not in {".", ".."}:
                alternatives.extend([f"pdfs/{key}.pdf", f"{key}.pdf"])
            pdf = next((candidate for name in alternatives
                        if (candidate := relative_path(root, name, "PDF path")).is_file()), None)
        if pdf is not None and source_bib and not pdf.is_file():
            pdf = None
        if pdf is not None:
            if pdf.suffix.lower() != ".pdf" or not pdf.is_file():
                raise InputError(f"{label}: PDF {pdf_name!r} does not exist")
            with pdf.open("rb") as stream:
                if b"%PDF-" not in stream.read(1024):
                    raise InputError(f"{label}: {pdf.name!r} does not contain a PDF header")
        elif not source_bib:
            raise InputError(f"{label}: PDF {pdf_name!r} does not exist")
        pages = integer(values.get("page_count"), f"{label} page_count", 1)
        if pages is None and pdf is not None:
            try:
                pages = len(PdfReader(pdf).pages)
            except Exception as error:
                raise InputError(f"{label}: could not count pages in {pdf.name!r}: {error}") from error
        raw_kind = str(values.get("publication_type") or "").strip().lower()
        if source_bib and not raw_kind:
            raw_kind = {"article": "journal", "book": "book", "inbook": "book",
                        "conference": "conference", "inproceedings": "conference"}.get(entry["ENTRYTYPE"], "other")
        if raw_kind not in PUBLICATION_TYPES:
            raise InputError(f"{label}: publication_type must be one of {', '.join(sorted(PUBLICATION_TYPES))}")
        venue = next((entry[field] for field in
                      ("journal", "journaltitle", "booktitle", "publisher", "school", "institution")
                      if entry.get(field)), "")
        citations = integer(values.get("total_citations"), f"{label} total_citations", 0)
        raw_keywords = display(values.get("keywords") or entry.get("keywords"))
        keywords = [term.strip() for term in re.split(r"[,;]", raw_keywords) if term.strip()]
        bib_doi = normalize_doi(entry.get("doi"))
        doi = normalize_doi(values.get("doi")) if source_bib else ""
        if not doi or (bib_doi.startswith(doi + "_") and bib_doi[len(doi) + 1:].isdigit()):
            doi = bib_doi
        records[key] = Record({
            "id": identifier,
            "bibtex_key": key,
            "title": title,
            "authors": re.split(r" +and +", authors, flags=re.IGNORECASE),
            "year": int(year.group()),
            "venue": display(values.get("venue")) if source_bib and values.get("venue") else display(venue),
            **({"abstract": str(values["abstract"])} if values.get("abstract") else {}),
            **({"page_count": pages} if pages is not None else {}),
            "type": raw_kind if raw_kind in {"book", "journal", "conference"} else "other peer-reviewed",
            "subtype": values.get("subtype") or (raw_kind if raw_kind in {"workshop", "demo", "other"} else None),
            "total_citations": citations,
            "citation_count": citations if citations is not None else 0,
            "doi": doi or None,
            "bibtex": bibtex_download(entry),
            "keywords": [{"label": term, "source": "manual", "confidence": "high"} for term in keywords],
            "statuses": {"metadata": "ok", "pdf": "found" if pdf else "missing", "bibtex": "found"},
        }, pdf, doi)
    if not records:
        raise InputError("Publications sheet must contain at least one publication")
    return records


def workbook_links(sheet, records, source_bib=False):
    links = {}
    for row, values in worksheet_rows(sheet, {"citing_key", "cited_key"}):
        citing = str(values.get("citing_key") or "").strip()
        cited = str(values.get("cited_key") or "").strip()
        if citing not in records or cited not in records:
            if source_bib:
                continue
            raise InputError(f"{sheet.title} row {row}: both keys must appear in the Publications sheet")
        if citing == cited:
            raise InputError(f"{sheet.title} row {row}: a publication cannot cite the same record")
        links[citing, cited] = "workbook"
    return links


def normalized_text(value):
    letters = unicodedata.normalize("NFKD", value).casefold()
    letters = "".join(character for character in letters if not unicodedata.combining(character))
    return " ".join(re.sub(r"[^\w]+", " ", letters).split())


def reference_sections(text):
    headings = list(REFERENCE_HEADING.finditer(text))
    result = []
    for index, heading in enumerate(headings):
        end = headings[index + 1].start() if index + 1 < len(headings) else len(text)
        section_end = END_HEADING.search(text, heading.end(), end)
        result.append(text[heading.end():section_end.start() if section_end else end])
    return "\n".join(result)


def workbook_profile(workbook):
    if workbook is None or "Profile" not in workbook.sheetnames:
        return {}
    return {str(row.get("field")): str(row.get("value") or "") for _, row in
            worksheet_rows(workbook["Profile"], {"field", "value"})}


def read_pdf_cache(workbook):
    if workbook is None or "PDF analysis" not in workbook.sheetnames or workbook_profile(workbook).get("pdf_analysis_format") != "1":
        return {}
    entries = {}
    for _, row in worksheet_rows(workbook["PDF analysis"], {"bibtex_key", "sha256", "text"}):
        key, digest = row.get("bibtex_key"), row.get("sha256")
        if not isinstance(key, str) or not isinstance(digest, str) or not re.fullmatch(r"[0-9a-f]{64}", digest):
            continue
        if key not in entries:
            entries[key] = (digest, [])
        if entries[key][0] == digest:
            entries[key][1].append(str(row.get("text") or ""))
    return {key: (digest, "".join(parts)) for key, (digest, parts) in entries.items()}


def watch_analyzer():
    # The server may terminate the analyzer on cancellation or timeout. Do not
    # leave pool workers running or holding staged PDFs open after it exits.
    parent = parent_process()

    def stop_when_orphaned():
        parent.join()
        os._exit(1)

    Thread(target=stop_when_orphaned, daemon=True).start()


def extract_references(pdf):
    text = "\n".join(page.extract_text() or "" for page in PdfReader(pdf).pages)
    return re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]", "", reference_sections(text))


def reference_sources(records, cache, issues):
    digests, cached, pending = {}, {}, {}
    for key, record in records.items():
        if record.pdf is None:
            issues.append({"bibtex_key": key, "issue": "No local PDF"})
            continue
        try:
            with record.pdf.open("rb") as stream:
                digest = hashlib.file_digest(stream, "sha256").hexdigest()
        except OSError as error:
            issues.append({"bibtex_key": key, "issue": f"Could not read PDF: {error}"})
            continue
        digests[key] = digest
        previous = cache.get(key)
        if previous and previous[0] == digest:
            cached[key] = previous[1]
        else:
            pending[key] = record.pdf

    # Avoid worker startup for small updates. Submit only changed PDFs and
    # consume results in bibliography order so link and cache order are stable.
    workers = min(4, os.cpu_count() or 1)
    parallel = workers > 1 and len(pending) >= 8
    with (ProcessPoolExecutor(max_workers=workers, initializer=watch_analyzer) if parallel else nullcontext()) as pool:
        jobs = {key: pool.submit(extract_references, pdf) for key, pdf in pending.items()} if pool else {}
        for key, digest in digests.items():
            if key in cached:
                yield key, digest, cached[key], "reused"
                continue
            try:
                references = jobs[key].result() if jobs else extract_references(pending[key])
            except BrokenProcessPool as error:
                raise InputError("A PDF reader stopped unexpectedly. No citation results were saved.") from error
            except Exception as error:
                issues.append({"bibtex_key": key, "issue": f"Could not extract PDF text: {error}"})
                continue
            yield key, digest, references, "extracted"


def inferred_links(records, cache=None):
    doi_lookup, title_lookup = defaultdict(list), defaultdict(list)
    for key, record in records.items():
        if record.doi:
            doi_lookup[record.doi].append(key)
        title = normalized_text(record.data["title"])
        if len(title) >= 12 and len(title.split()) >= 3:
            title_lookup[title].append(key)

    links, issues = {}, []
    analysis = {"sources": [], "reused": 0, "extracted": 0}
    for citing, digest, references, action in reference_sources(records, cache or {}, issues):
        analysis[action] += 1
        analysis["sources"].append({"bibtexKey": citing, "sha256": digest, "referenceText": references})
        if not references.strip():
            issues.append({"bibtex_key": citing, "issue": "No extractable references"})
            continue

        reference_dois = {normalize_doi(match.group()) for match in DOI.finditer(references)}
        reference_text = f" {normalized_text(references)} "
        dehyphenated = re.sub(r"(?<=\w)-[ \t]*\n[ \t]*(?=\w)", "", references)
        joined_text = f" {normalized_text(dehyphenated)} "
        for query, lookup, evidence in (
            (reference_dois, doi_lookup, "doi"),
            ((title for title in title_lookup if f" {title} " in reference_text or f" {title} " in joined_text),
             title_lookup, "title"),
        ):
            for match in sorted(query):
                candidates = lookup.get(match, [])
                if len(candidates) > 1:
                    issues.append({"bibtex_key": citing, "issue": f"Ambiguous {evidence} match", "candidate_keys": candidates})
                elif candidates and candidates[0] != citing:
                    links.setdefault((citing, candidates[0]), evidence)
    return links, issues, analysis


def write_dataset(root, output, records, settings, links, source, issues, analysis=None):
    if output.is_file():
        raise InputError(f"Output must be a directory: {output}")
    output.mkdir(parents=True, exist_ok=True)
    output = output.resolve()
    with TemporaryDirectory(dir=output, prefix=".publication-map-import-") as temporary:
        staging = Path(temporary)
        if output != root:
            (staging / "pdfs").mkdir()
        for key, record in records.items():
            if record.pdf is None:
                continue
            if output == root:
                relative = record.pdf.relative_to(root)
            else:
                slug = re.sub(r"[^A-Za-z0-9_-]+", "-", key).strip("-")[:70] or "publication"
                with record.pdf.open("rb") as pdf:
                    digest = hashlib.file_digest(pdf, "sha256").hexdigest()[:12]
                relative = Path("pdfs") / f"{record.data['id']}-{slug}-{digest}.pdf"
                shutil.copyfile(record.pdf, staging / relative)
            record.data["files"] = {"pdf": quote(relative.as_posix(), safe="/")}

        edges = []
        for (citing, cited), evidence in links.items():
            citing_id, cited_id = records[citing].data["id"], records[cited].data["id"]
            edges.append({
                "id": f"{citing_id}__{cited_id}",
                "source_publication_id": citing_id,
                "target_publication_id": cited_id,
                "match_confidence": "manual" if evidence == "workbook" else "high",
                "match_method": "manual" if evidence == "workbook" else evidence,
            })
        dataset = {
            "researcher": {"name": settings.get("title", "Research publication map")},
            "publications": [record.data for record in records.values()],
            "citationEdges": edges,
            "mapSettings": settings,
            "bibtexDigest": hashlib.sha256((root / "publications.bib").read_bytes()).hexdigest(),
            **({"pdfAnalysis": analysis} if analysis is not None else {}),
        }
        (staging / "publications.json").write_text(json.dumps(dataset, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        (staging / "citation-report.json").write_text(json.dumps({
            "source": source, "publications": len(records), "citation_links": len(links),
            "issues": issues,
        }, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        with (staging / "citation-links.csv").open("w", encoding="utf-8", newline="") as stream:
            writer = csv.writer(stream)
            writer.writerow(["citing_key", "cited_key", "evidence"])
            writer.writerows((citing, cited, evidence) for (citing, cited), evidence in sorted(links.items()))

        if output != root:
            (output / "pdfs").mkdir(exist_ok=True)
            for pdf in (staging / "pdfs").iterdir():
                pdf.replace(output / "pdfs" / pdf.name)
        for filename in ("citation-links.csv", "citation-report.json", "publications.json"):
            (staging / filename).replace(output / filename)


def build(root, output, infer_citations=False, source_bib=False, incremental=False, metadata_only=False):
    settings = read_settings(root)
    entries = read_bibtex(relative_path(root, "publications.bib", "BibTeX file"))
    workbook_path = relative_path(root, "publications.xlsx", "Workbook")
    workbook = None
    if workbook_path.is_file() or not source_bib:
        try:
            workbook = load_workbook(workbook_path, read_only=True, data_only=True)
        except Exception as error:
            raise InputError(f"Could not read publications.xlsx: {error}") from error
    try:
        sheet = workbook["Publications"] if workbook and "Publications" in workbook.sheetnames else None
        if sheet is None and not source_bib:
            raise InputError("publications.xlsx needs a sheet named Publications")
        records = read_records(root, sheet, entries, source_bib,
                               workbook_profile(workbook).get("pdf_links_cleared") != "yes")
        analysis = None
        if metadata_only:
            links, issues, source = {}, [], "metadata"
        elif workbook and "Citation links" in workbook.sheetnames and not infer_citations:
            links = workbook_links(workbook["Citation links"], records, source_bib)
            source, issues = "workbook", []
        else:
            links, issues, analysis = inferred_links(records, read_pdf_cache(workbook) if incremental else None)
            source = "pdf"
    finally:
        if workbook:
            workbook.close()
    write_dataset(root, output, records, settings, links, source, issues, analysis)
    print(f"Wrote {output / 'publications.json'} with {len(records)} publications and {len(links)} citation links ({source}).")
    if source == "pdf":
        print(f"Review citation-links.csv and citation-report.json ({len(issues)} issues flagged).")


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", help="Local dataset directory")
    parser.add_argument("--output", type=Path, required=True, help="Directory for publications.json and PDFs")
    parser.add_argument("--subdir", default=".", help="Dataset folder inside the source (default: source root)")
    parser.add_argument("--infer-citations", action="store_true", help="Infer citations from PDFs even if the workbook has citation links")
    parser.add_argument("--source-bib", action="store_true", help="Use BibTeX as the publication list, with optional workbook metadata and PDFs")
    parser.add_argument("--incremental", action="store_true", help="Reuse cached PDF references with matching file hashes")
    parser.add_argument("--metadata-only", action="store_true", help="Build publication records without calculating citation links")
    args = parser.parse_args(argv)
    try:
        with dataset_path(args.source, args.subdir) as root:
            build(root, args.output.expanduser().resolve(), args.infer_citations, args.source_bib,
                  args.incremental, args.metadata_only)
    except (InputError, OSError) as error:
        parser.exit(2, f"publication-map: {error}\n")


if __name__ == "__main__":
    sys.exit(main())
