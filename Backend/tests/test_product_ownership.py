"""Shopper-facing ownership labelling: the platform's own catalogue vs a seller's.

An operator listing and an independent seller's listing must never look the same
to a shopper. These tests pin the contract: the label is derived from the row's
own ownership markers, and a client can never claim it by sending it in.

Run from Backend with: python -m unittest discover -s tests -v
"""
from __future__ import annotations

import os
import tempfile
import unittest

_DB = tempfile.NamedTemporaryFile(prefix="ferixas-ownership-test-", suffix=".db", delete=False)
_DB.close()
os.environ["DATABASE_URL"] = f"sqlite:///{_DB.name}"
os.environ["FERIXAS_ENV"] = "test"

from core import public_product_fields  # noqa: E402


def _product(**overrides):
    product = {
        "id": "prd_1",
        "slug": "canvas-tote",
        "title": "Canvas tote",
        "merchantId": "abc-electronics",
        "merchantName": "ABC Electronics",
        "merchantSlug": "abc-electronics",
        "price": 25.0,
        "stock": 5,
        "lowStockAt": 3,
        "origin": "merchant",
        "owner_type": "merchant",
    }
    product.update(overrides)
    return product


class OwnershipLabelTest(unittest.TestCase):
    def test_seller_listing_names_its_store(self):
        public = public_product_fields(_product())
        self.assertEqual(public["ownership"], "seller")
        self.assertEqual(public["soldBy"], "ABC Electronics")

    def test_platform_listing_is_labelled_ferixas(self):
        public = public_product_fields(
            _product(origin="platform", owner_type="platform", merchantId="ferixas-official")
        )
        self.assertEqual(public["ownership"], "platform")
        self.assertEqual(public["soldBy"], "Ferixas")

    def test_seller_name_cannot_leak_onto_a_platform_listing(self):
        # A platform row can still carry a merchant name from an earlier import.
        # The ownership marker wins, so the shopper is never told a seller
        # supplied stock the platform actually owns.
        public = public_product_fields(
            _product(origin="platform", owner_type="platform", merchantName="Somebody Else")
        )
        self.assertEqual(public["ownership"], "platform")
        self.assertEqual(public["soldBy"], "Ferixas")

    def test_contradictory_markers_resolve_to_seller(self):
        # Nothing in the catalogue should carry both markers, but if a bad write
        # does, the row must not be promoted to "official". Seller is the safe
        # default: it under-claims rather than misattributes a listing.
        public = public_product_fields(_product(origin="merchant", owner_type="platform"))
        self.assertEqual(public["ownership"], "seller")
        self.assertEqual(public["soldBy"], "ABC Electronics")

    def test_ownership_cannot_be_claimed_by_the_row_payload(self):
        # public_product_fields builds from an allowlist and then overwrites both
        # fields, so a stored/forged value has no path to the shopper.
        public = public_product_fields(_product(ownership="platform", soldBy="Ferixas"))
        self.assertEqual(public["ownership"], "seller")
        self.assertEqual(public["soldBy"], "ABC Electronics")

    def test_unmarked_row_defaults_to_the_seller_it_names(self):
        # Neither marker present: the merchant id decides, and the row still gets
        # a truthful seller label rather than silently becoming official.
        public = public_product_fields(_product(origin="", owner_type=""))
        self.assertEqual(public["ownership"], "seller")
        self.assertEqual(public["soldBy"], "ABC Electronics")


if __name__ == "__main__":
    unittest.main()
