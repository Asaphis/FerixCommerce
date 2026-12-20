"""Section fields must come from the contract, and only from the contract.

This began as a drift guard: the editor kept its own copy of every section's
fields and nothing compared the two, so a field could be offered in the console
and silently discarded on save. The copy has since been removed - the editor
renders what `cms_sections.SECTION_FIELDS` publishes - so the guard now asserts
the stronger property: that no local copy exists to drift from in the first
place.

Run from Backend with: python -m unittest discover -s tests -v
"""
from __future__ import annotations

import os
import re
import tempfile
import unittest
from pathlib import Path

_DB = tempfile.NamedTemporaryFile(prefix="ferixas-drift-test-", suffix=".db", delete=False)
_DB.close()
os.environ["DATABASE_URL"] = f"sqlite:///{_DB.name}"
os.environ["FERIXAS_ENV"] = "test"

from cms_sections import SECTION_FIELDS  # noqa: E402

EDITOR = (Path(__file__).resolve().parents[2] / "WebPhase" / "admin" / "app" / "cms"
          / "pages" / "[id]" / "[sectionId]" / "page.tsx")

# Names the editor used to define locally. Their return would restore the
# "saved, then reverted" class of bug, so their absence is the assertion.
FORBIDDEN = ("TEXT_FIELDS", "CHOICES", "COUNTS", "FLASH_SALE_FIELDS")

# Rendered from the product being viewed; nothing for an operator to configure.
STRUCTURAL_PRODUCT_BLOCKS = {"product_gallery", "buy_box", "delivery_block", "reviews"}


class SectionFieldSourceTest(unittest.TestCase):
    def test_the_editor_has_no_local_field_definitions(self):
        source = EDITOR.read_text(encoding="utf-8")
        declared = [name for name in FORBIDDEN
                    if re.search(rf"const\s+{name}\b", source)]
        self.assertEqual([], declared,
                         f"the editor defines its own field groups again: {declared}")

    def test_the_editor_reads_fields_from_the_contract(self):
        source = EDITOR.read_text(encoding="utf-8")
        self.assertIn("sectionFields", source,
                      "the editor no longer reads the backend's section fields")

    def test_every_composable_type_publishes_fields(self):
        # Product-page blocks are structural: they render product data and take
        # no operator settings, so an empty field list is correct for them. The
        # set is explicit so a *new* type cannot quietly arrive with no fields.
        empty = {name for name, fields in SECTION_FIELDS.items() if not fields}
        self.assertEqual(STRUCTURAL_PRODUCT_BLOCKS, empty,
                         "a composable section type publishes no fields, or a structural "
                         f"block changed: {sorted(empty)}")


if __name__ == "__main__":
    unittest.main()
