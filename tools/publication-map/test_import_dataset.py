import hashlib
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

from pypdf import PdfWriter

from import_dataset import Record, inferred_links


class CitationAnalysisTest(unittest.TestCase):
    def test_parallel_extraction_preserves_order_and_rechecks_cached_references(self):
        with TemporaryDirectory() as directory:
            path = Path(directory) / "blank.pdf"
            writer = PdfWriter()
            writer.add_blank_page(width=100, height=100)
            writer.write(path)
            digest = hashlib.sha256(path.read_bytes()).hexdigest()
            records = {
                str(index): Record({"title": f"An example paper number {index}"}, path, "")
                for index in range(9)
            }
            records["missing"] = Record({"title": "Missing local file"}, None, "")
            cache = {
                "2": (digest, "An example paper number 1"),
                "3": ("0" * 64, "An example paper number 4"),
            }
            with patch("import_dataset.os.cpu_count", return_value=2):
                parallel = inferred_links(records, cache)
            with patch("import_dataset.os.cpu_count", return_value=1):
                serial = inferred_links(records, cache)
            self.assertEqual(parallel, serial)
            links, issues, analysis = parallel
            self.assertEqual(links, {("2", "1"): "title"})
            self.assertIn({"bibtex_key": "missing", "issue": "No local PDF"}, issues)
            self.assertEqual(analysis["reused"], 1)
            self.assertEqual(analysis["extracted"], 8)
            self.assertEqual([source["bibtexKey"] for source in analysis["sources"]], list(records)[:-1])


if __name__ == "__main__":
    unittest.main()
