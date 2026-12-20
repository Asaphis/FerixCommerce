"""Catalogue rules that more than one entry point needs.

These lived inside the seller route handler, which meant any other path that
creates or edits a listing had to remember them. A rule with two implementations
is two rules, and they drift.

This module holds the rules only. It knows nothing about HTTP: callers translate
`ListingInvalid` into whatever their surface expects.
"""
from __future__ import annotations

from typing import Iterable


class ListingInvalid(ValueError):
    """A listing that must not be accepted. `code` is stable for clients."""

    def __init__(self, message: str, code: str = "LISTING_INVALID") -> None:
        super().__init__(message)
        self.code = code


def normalise_images(images: Iterable[object] | None) -> list[str]:
    """Trimmed, de-duplicated image references in the order given."""
    cleaned: list[str] = []
    for image in images or []:
        value = str(image or "").strip()
        if value and value not in cleaned:
            cleaned.append(value)
    return cleaned


def require_images(images: Iterable[object] | None, *, keeping: bool = False) -> list[str]:
    """A listing needs at least one photograph to be reviewed or published."""
    cleaned = normalise_images(images)
    if not cleaned:
        raise ListingInvalid(
            "Keep at least one product image." if keeping
            else "Add at least one product image: a listing with no photo cannot be reviewed or published.",
            code="LISTING_IMAGE_REQUIRED",
        )
    return cleaned
