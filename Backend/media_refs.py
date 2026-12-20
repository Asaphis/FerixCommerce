"""Media referenced by asset id, resolved at read time.

Content used to store the absolute URL a file happened to have when it was
saved. Move the bucket, add a CDN, change the host, and every banner, product
photo and promotion banner in the database pointed at nothing.

A media reference is now `asset:<id>`. The record lives in `media_assets`, and the
URL is looked up when the content is served, so storage can change without
touching a single document. Absolute URLs saved before this existed keep working
untouched, which is why this can be adopted gradually.
"""
from __future__ import annotations

from sqlalchemy.orm import Session

from core import MediaAsset

ASSET_PREFIX = "asset:"


def media_ref(asset_id: str) -> str:
    """The reference to store in content."""
    return f"{ASSET_PREFIX}{asset_id}"


def is_media_ref(value: object) -> bool:
    return isinstance(value, str) and value.startswith(ASSET_PREFIX)


def resolve_media_ref(db: Session, value: object) -> object:
    """Turn a stored reference into a URL.

    Anything that is not a reference is returned unchanged, so legacy absolute
    URLs and empty values behave exactly as before. A reference to an asset that
    no longer exists resolves to an empty string rather than a broken URL: absent
    is honest, a 404 link is not.
    """
    if not is_media_ref(value):
        return value
    asset_id = str(value)[len(ASSET_PREFIX):].strip()
    if not asset_id:
        return ""
    asset = db.get(MediaAsset, asset_id)
    return asset.url if asset is not None else ""


def resolve_media_list(db: Session, values: object) -> object:
    """Apply `resolve_media_ref` across a list, preserving shape and order."""
    if not isinstance(values, list):
        return values
    return [resolve_media_ref(db, item) for item in values]


def resolve_media_tree(db: Session, node: object) -> object:
    """Resolve every reference inside a stored structure.

    Sections carry media in several places - bannerUrl, image, slide sources,
    advert art - and the set grows as section types are added. Walking the
    structure means a new field is covered without anyone remembering to
    register it.
    """
    if isinstance(node, str):
        return resolve_media_ref(db, node)
    if isinstance(node, list):
        return [resolve_media_tree(db, item) for item in node]
    if isinstance(node, dict):
        return {key: resolve_media_tree(db, value) for key, value in node.items()}
    return node
