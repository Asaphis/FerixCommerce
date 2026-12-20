"""Media references: an id in storage, a URL on the wire.

Run from Backend with: python -m unittest discover -s tests -v
"""
from __future__ import annotations

import os
import tempfile
import unittest

_DB = tempfile.NamedTemporaryFile(prefix="ferixas-media-test-", suffix=".db", delete=False)
_DB.close()
os.environ["DATABASE_URL"] = f"sqlite:///{_DB.name}"
os.environ["FERIXAS_ENV"] = "test"

from core import Base, MediaAsset, SessionLocal, engine  # noqa: E402
from media_refs import (  # noqa: E402
    is_media_ref, media_ref, resolve_media_list, resolve_media_ref, resolve_media_tree,
)


class MediaRefTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        Base.metadata.create_all(engine)
        with SessionLocal() as db:
            db.add(MediaAsset(id="med_cover", owner_type="platform", owner_id="platform",
                              kind="image", url="https://cdn.example.test/cover.jpg"))
            db.add(MediaAsset(id="med_clip", owner_type="platform", owner_id="platform",
                              kind="video", url="https://cdn.example.test/clip.mp4"))
            db.add(MediaAsset(id="med_movable", owner_type="platform", owner_id="platform",
                              kind="image", url="https://cdn.example.test/movable.jpg"))
            db.commit()

    def setUp(self):
        self.db = SessionLocal()

    def tearDown(self):
        self.db.close()

    def test_a_reference_resolves_to_the_asset_url(self):
        self.assertEqual(resolve_media_ref(self.db, "asset:med_cover"),
                         "https://cdn.example.test/cover.jpg")

    def test_a_reference_does_not_care_which_bucket_it_came_from(self):
        # The point of the indirection: changing storage changes one row, not
        # every document holding the reference.
        with SessionLocal() as db:
            db.get(MediaAsset, "med_movable").url = "https://other-cdn.test/new-name.jpg"
            db.commit()
        self.assertEqual(resolve_media_ref(self.db, "asset:med_movable"),
                         "https://other-cdn.test/new-name.jpg")

    def test_video_references_resolve_too(self):
        self.assertEqual(resolve_media_ref(self.db, "asset:med_clip"),
                         "https://cdn.example.test/clip.mp4")

    def test_legacy_absolute_urls_pass_through_unchanged(self):
        legacy = "https://shopapi.ferixas.com/media/old.jpg"
        self.assertEqual(resolve_media_ref(self.db, legacy), legacy)

    def test_a_missing_asset_resolves_to_nothing_not_a_broken_link(self):
        self.assertEqual(resolve_media_ref(self.db, "asset:med_deleted"), "")

    def test_lists_keep_their_shape_and_order(self):
        values = ["asset:med_cover", "https://cdn.example.test/plain.jpg", "", "asset:med_clip"]
        self.assertEqual(resolve_media_list(self.db, values), [
            "https://cdn.example.test/cover.jpg",
            "https://cdn.example.test/plain.jpg",
            "",
            "https://cdn.example.test/clip.mp4",
        ])

    def test_a_section_resolves_everywhere_it_carries_media(self):
        # Sections hold media in several places, and new section types add more.
        # The walk covers a field nobody remembered to register.
        section = {
            "id": "sec_hero", "type": "hero_banner", "bannerUrl": "asset:med_cover",
            "slides": [{"kind": "image", "src": "asset:med_cover"},
                       {"kind": "video", "src": "asset:med_clip"}],
            "title": "Left alone",
            "empty": None,
        }
        resolved = resolve_media_tree(self.db, section)
        self.assertEqual(resolved["bannerUrl"], "https://cdn.example.test/cover.jpg")
        self.assertEqual(resolved["slides"][0]["src"], "https://cdn.example.test/cover.jpg")
        self.assertEqual(resolved["slides"][1]["src"], "https://cdn.example.test/clip.mp4")
        self.assertEqual(resolved["title"], "Left alone")
        self.assertIsNone(resolved["empty"])

    def test_query_strings_and_empty_values_are_not_mistaken_for_references(self):
        for value in ("", None, 0, "asset:", "https://x.test/asset:1"):
            self.assertEqual(is_media_ref(value), value == "asset:", repr(value))


if __name__ == "__main__":
    unittest.main()
