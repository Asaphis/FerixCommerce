"""Pull every demo photograph onto this server and serve it from the app.

The seeded catalogue referenced `picsum.photos`. It renders on a desk with good
connectivity and it fails on a phone on a mobile network: the response is a 302
to a CDN host, and when that hop is blocked the browser paints a broken image
and the alt text lands on top of the card. A shop cannot depend on a third party
being reachable in the buyer's country.

This walks every stored row and page document, downloads each external
photograph once into the storefront's `public/media/demo/` folder, and rewrites
the reference to that local path. Names come from the seed in the source URL, so
re-running the seed produces the same paths and the files are already there.

Run:  python scripts/localise_demo_media.py [--dry-run]
"""

from __future__ import annotations

import json
import os
import re
import sys
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from core import Catalog, ContentDocument, SessionLocal  # noqa: E402

MEDIA_DIR = Path(__file__).resolve().parents[2] / "WebPhase" / "marketplace" / "public" / "media" / "demo"
PUBLIC_PREFIX = "/media/demo"
PATTERN = re.compile(r"^https?://picsum\.photos/seed/([A-Za-z0-9._-]+)/(\d+)/(\d+)$")


def local_name(url: str) -> str | None:
    match = PATTERN.match(url.strip())
    if not match:
        return None
    seed, width, height = match.groups()
    return f"{seed}-{width}x{height}.jpg"


def fetch(url: str, destination: Path) -> bool:
    destination.parent.mkdir(parents=True, exist_ok=True)
    request = urllib.request.Request(url, headers={"User-Agent": "FerixasMedia/1.0"})
    with urllib.request.urlopen(request, timeout=45) as response:
        body = response.read()
    if len(body) < 2048:
        return False
    destination.write_bytes(body)
    return True


def rewrite(value, dry_run: bool, stats: dict):
    if isinstance(value, str):
        name = local_name(value)
        if not name:
            return value
        target = MEDIA_DIR / name
        if not target.exists():
            stats["seen"].add(value)
            if dry_run:
                stats["would_fetch"].append(name)
                return f"{PUBLIC_PREFIX}/{name}"
            try:
                if not fetch(value, target):
                    stats["failed"].append(value)
                    return value
                stats["downloaded"].append(name)
            except Exception as error:  # noqa: BLE001 - report, never abort the sweep
                stats["failed"].append(f"{value} ({error})")
                return value
        return f"{PUBLIC_PREFIX}/{name}"
    if isinstance(value, list):
        return [rewrite(item, dry_run, stats) for item in value]
    if isinstance(value, dict):
        return {key: rewrite(item, dry_run, stats) for key, item in value.items()}
    return value


def main() -> int:
    dry_run = "--dry-run" in sys.argv
    stats = {"seen": set(), "downloaded": [], "would_fetch": [], "failed": [], "rows": 0}
    MEDIA_DIR.mkdir(parents=True, exist_ok=True)

    with SessionLocal() as db:
        for row in db.query(Catalog).all():
            before = json.dumps(row.data or {}, sort_keys=True)
            after_data = rewrite(row.data or {}, dry_run, stats)
            if json.dumps(after_data, sort_keys=True) != before:
                row.data = after_data
                stats["rows"] += 1
        for document in db.query(ContentDocument).all():
            before = json.dumps(document.data or {}, sort_keys=True)
            after_data = rewrite(document.data or {}, dry_run, stats)
            if json.dumps(after_data, sort_keys=True) != before:
                document.data = after_data
                stats["rows"] += 1
        if dry_run:
            db.rollback()
        else:
            db.commit()

    print(f"rows rewritten : {stats['rows']}")
    print(f"downloaded     : {len(stats['downloaded'])}")
    if dry_run:
        print(f"would fetch    : {len(stats['would_fetch'])} -> {sorted(set(stats['would_fetch']))[:8]}")
    if stats["failed"]:
        print("failed         :")
        for failure in stats["failed"][:10]:
            print("  ", failure)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
