"""The console must not offer a section field the contract will drop on save.

Section fields were described in two places: the backend's section contract
(`SECTION_FIELDS`, which validates and renders) and the admin section editor's
own field groups (`TEXT_FIELDS`, `CHOICES`, `COUNTS`). Nothing kept them equal,
so a field could appear in the editor and be silently discarded when saved.

This test reads both descriptions and fails when the editor offers a key the
contract does not accept for that section type. Entries that are known to differ
today are listed in KNOWN_DRIFT with the reason, so the list can only shrink.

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

GROUP_START = re.compile(r"^const (TEXT_FIELDS|CHOICES|COUNTS):")
GROUP_END = re.compile(r"^};")
SECTION_START = re.compile(r"^  ([a-z_]+):\s*\[")
FIELD_KEY = re.compile(r'key:\s*"([A-Za-z0-9_]+)"')

# (section type, field key) pairs the editor offers that the contract does not
# list. Empty is the goal; each entry must be justified rather than tolerated.
KNOWN_DRIFT: set[tuple[str, str]] = set()


def editor_fields() -> dict[str, set[str]]:
    """Every field key the admin editor renders, grouped by section type."""
    offered: dict[str, set[str]] = {}
    current_type: str | None = None
    in_group = False
    for line in EDITOR.read_text(encoding="utf-8").splitlines():
        if GROUP_START.match(line):
            in_group, current_type = True, None
            continue
        if in_group and GROUP_END.match(line):
            in_group, current_type = False, None
            continue
        if not in_group:
            continue
        section = SECTION_START.match(line)
        if section:
            current_type = section.group(1)
            offered.setdefault(current_type, set())
            continue
        key = FIELD_KEY.search(line)
        if key and current_type:
            offered[current_type].add(key.group(1))
    return offered


class SectionFieldDriftTest(unittest.TestCase):
    def test_the_editor_was_actually_read(self):
        offered = editor_fields()
        self.assertGreaterEqual(len(offered), 5,
                               "the admin section editor's field groups were not found")
        self.assertTrue(any(offered.values()), "no field keys were extracted")

    def test_every_offered_field_is_accepted_by_the_contract(self):
        problems = []
        for section_type, keys in sorted(editor_fields().items()):
            accepted = {field.get("key") for field in SECTION_FIELDS.get(section_type, [])}
            if not accepted:
                problems.append(f"{section_type}: the contract declares no fields for this type")
                continue
            for key in sorted(keys - accepted - {d for (t, d) in KNOWN_DRIFT if t == section_type}):
                problems.append(f"{section_type}.{key}: offered by the editor, not in SECTION_FIELDS")
        self.assertEqual([], problems,
                         "Section fields have drifted between the editor and the contract:\n  "
                         + "\n  ".join(problems))


if __name__ == "__main__":
    unittest.main()
