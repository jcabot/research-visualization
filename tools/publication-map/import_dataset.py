#!/usr/bin/env python3
"""Convert a Publication Map folder or GitHub repository to Research Atlas JSON."""

import argparse
from collections import defaultdict
from contextlib import contextmanager
import csv
from dataclasses import dataclass
import hashlib
import json
from pathlib import Path, PurePosixPath
import re
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory
import unicodedata
from urllib.parse import quote, urlsplit

import bibtexparser
from bibtexparser.bibdatabase import BibDatabase
from bibtexparser.bparser import BibTexParser
from bibtexparser.customization import latex_to_unicode
from openpyxl import load_workbook
from pypdf import PdfReader

GITHUB_REPOSITORY = re.compile(r"/([A-Za-z0-9_.-]+)/([A-Za-z0-9_.-]+?)(?:\.git)?/?")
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
    pdf: Path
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
def dataset_path(source, ref, subdir):
    if "://" not in source:
        if ref:
            raise InputError("--ref applies to a GitHub URL")
        root = Path(source).expanduser().resolve()
        folder = relative_path(root, subdir, "--subdir")
        if not folder.is_dir():
            raise InputError(f"Dataset folder does not exist: {folder}")
        yield folder
        return

    url = urlsplit(source)
    match = GITHUB_REPOSITORY.fullmatch(url.path)
    if url.scheme != "https" or url.netloc.lower() != "github.com" or not match or url.query or url.fragment:
        raise InputError("Use a repository URL such as https://github.com/OWNER/REPO and pass the branch and folder separately")
    owner, repo = match.groups()
    if owner in {".", ".."} or repo in {".", ".."}:
        raise InputError("Invalid GitHub repository URL")
    with TemporaryDirectory(prefix="publication-map-git-") as temporary:
        checkout = Path(temporary) / "checkout"
        command = ["git", "clone", "--depth", "1", "--single-branch"]
        if ref:
            command.extend(["--branch", ref])
        command.extend(["--", f"https://github.com/{owner}/{repo}.git", str(checkout)])
        try:
            subprocess.run(command, check=True)
        except FileNotFoundError as error:
            raise InputError("Install Git to use a GitHub repository URL") from error
        except subprocess.CalledProcessError as error:
            raise InputError(f"Could not clone {owner}/{repo}. Check the URL, ref and repository access") from error
        folder = relative_path(checkout, subdir, "--subdir")
        if not folder.is_dir():
            raise InputError(f"Dataset folder {subdir!r} is missing from {owner}/{repo}")
        yield folder


def read_settings(root):
    config = root / "publication-map.json"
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
    match = DOI.search(str(value))
    if not match:
        return ""
    result = match.group(0).rstrip(".,;:")
    while result.endswith(")") and result.count(")") > result.count("("):
        result = result[:-1]
    return result.casefold()


def read_records(root, sheet, entries):
    records = {}
    for row, values in worksheet_rows(sheet, PUBLICATION_COLUMNS):
        label = f"{sheet.title} row {row}"
        key = str(values.get("bibtex_key") or "").strip()
        if key not in entries:
            raise InputError(f"{label}: BibTeX key {key!r} is missing from publications.bib")
        if key in records:
            raise InputError(f"{label}: duplicate publication {key!r}")
        entry = entries[key]
        title, authors = display(entry.get("title")), display(entry.get("author") or entry.get("editor"))
        year = re.fullmatch(r"[0-9]{4}", display(entry.get("year")))
        if not title or not authors or not year:
            raise InputError(f"{label}: {key!r} needs a BibTeX title, author or editor, and four-digit year")
        pdf_name = str(values.get("pdf_path") or "").strip()
        pdf = relative_path(root, pdf_name, f"{label} pdf_path")
        if pdf.suffix.lower() != ".pdf" or not pdf.is_file():
            raise InputError(f"{label}: PDF {pdf_name!r} does not exist")
        with pdf.open("rb") as stream:
            if b"%PDF-" not in stream.read(1024):
                raise InputError(f"{label}: {pdf_name!r} does not contain a PDF header")
        pages = integer(values.get("page_count"), f"{label} page_count", 1)
        if pages is None:
            try:
                pages = len(PdfReader(pdf).pages)
            except Exception as error:
                raise InputError(f"{label}: could not count pages in {pdf_name!r}: {error}") from error
        raw_kind = str(values.get("publication_type") or "").strip().lower()
        if raw_kind not in PUBLICATION_TYPES:
            raise InputError(f"{label}: publication_type must be one of {', '.join(sorted(PUBLICATION_TYPES))}")
        venue = next((entry[field] for field in
                      ("journal", "journaltitle", "booktitle", "publisher", "school", "institution")
                      if entry.get(field)), "")
        citations = integer(values.get("total_citations"), f"{label} total_citations", 0)
        raw_keywords = display(values.get("keywords") or entry.get("keywords"))
        keywords = [term.strip() for term in re.split(r"[,;]", raw_keywords) if term.strip()]
        doi = normalize_doi(entry.get("doi"))
        identifier = "map_" + hashlib.sha256(key.encode("utf-8")).hexdigest()[:24]
        records[key] = Record({
            "id": identifier,
            "bibtex_key": key,
            "title": title,
            "authors": re.split(r" +and +", authors, flags=re.IGNORECASE),
            "year": int(year.group()),
            "venue": display(venue),
            "page_count": pages,
            "type": raw_kind if raw_kind in {"book", "journal", "conference"} else "other peer-reviewed",
            "subtype": raw_kind if raw_kind in {"workshop", "demo", "other"} else None,
            "total_citations": citations,
            "citation_count": citations if citations is not None else 0,
            "doi": doi or None,
            "bibtex": bibtex_download(entry),
            "keywords": [{"label": term, "source": "manual", "confidence": "high"} for term in keywords],
            "statuses": {"metadata": "ok", "pdf": "found", "bibtex": "found"},
        }, pdf, doi)
    if not records:
        raise InputError("Publications sheet must contain at least one publication")
    return records


def workbook_links(sheet, records):
    links = {}
    for row, values in worksheet_rows(sheet, {"citing_key", "cited_key"}):
        citing = str(values.get("citing_key") or "").strip()
        cited = str(values.get("cited_key") or "").strip()
        if citing not in records or cited not in records:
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


def inferred_links(records):
    doi_lookup, title_lookup = defaultdict(list), defaultdict(list)
    for key, record in records.items():
        if record.doi:
            doi_lookup[record.doi].append(key)
        title = normalized_text(record.data["title"])
        if len(title) >= 12 and len(title.split()) >= 3:
            title_lookup[title].append(key)

    links, issues = {}, []
    for citing, record in records.items():
        try:
            text = "\n".join(page.extract_text() or "" for page in PdfReader(record.pdf).pages)
        except Exception as error:
            issues.append({"bibtex_key": citing, "issue": f"Could not extract PDF text: {error}"})
            continue
        if not text.strip():
            issues.append({"bibtex_key": citing, "issue": "No extractable PDF text"})
            continue
        references = reference_sections(text)
        if not references.strip():
            issues.append({"bibtex_key": citing, "issue": "No recognized reference section"})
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
    return links, issues


def write_dataset(root, output, records, settings, links, source, issues):
    if output.is_file():
        raise InputError(f"Output must be a directory: {output}")
    output.mkdir(parents=True, exist_ok=True)
    output = output.resolve()
    with TemporaryDirectory(dir=output, prefix=".publication-map-import-") as temporary:
        staging = Path(temporary)
        if output != root:
            (staging / "pdfs").mkdir()
        for key, record in records.items():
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


def build(root, output):
    settings = read_settings(root)
    entries = read_bibtex(root / "publications.bib")
    try:
        workbook = load_workbook(root / "publications.xlsx", read_only=True, data_only=True)
    except Exception as error:
        raise InputError(f"Could not read publications.xlsx: {error}") from error
    try:
        if "Publications" not in workbook.sheetnames:
            raise InputError("publications.xlsx needs a sheet named Publications")
        records = read_records(root, workbook["Publications"], entries)
        if "Citation links" in workbook.sheetnames:
            links = workbook_links(workbook["Citation links"], records)
            source, issues = "workbook", []
        else:
            links, issues = inferred_links(records)
            source = "pdf"
    finally:
        workbook.close()
    write_dataset(root, output, records, settings, links, source, issues)
    print(f"Wrote {output / 'publications.json'} with {len(records)} publications and {len(links)} citation links ({source}).")
    if source == "pdf":
        print(f"Review citation-links.csv and citation-report.json ({len(issues)} issues flagged).")


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", help="Dataset directory or https://github.com/OWNER/REPO")
    parser.add_argument("--output", type=Path, required=True, help="Directory for publications.json and PDFs")
    parser.add_argument("--subdir", default=".", help="Dataset folder inside the source (default: source root)")
    parser.add_argument("--ref", help="Branch or tag to clone from GitHub (default: repository default branch)")
    args = parser.parse_args(argv)
    try:
        with dataset_path(args.source, args.ref, args.subdir) as root:
            build(root, args.output.expanduser().resolve())
    except (InputError, OSError) as error:
        parser.exit(2, f"publication-map: {error}\n")


if __name__ == "__main__":
    sys.exit(main())
