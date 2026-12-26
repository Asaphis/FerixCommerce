"""Every console call must resolve to a published API route."""
from __future__ import annotations

import re
import unittest
from pathlib import Path

from app import app

ROOT = Path(__file__).resolve().parents[2]
CALL = re.compile(r'call<[^<>]*>\("(?:GET|POST|PATCH|PUT|DELETE)",\s*"([^"`$]+)"')
# api("/admin/things") in the rebuilt console
PLAIN = re.compile(r'["\'`](/admin/[^"\'`$]+)["\'`]')
KNOWN_DRIFT = set()


class FrontendContractTest(unittest.TestCase):
    def test_every_console_call_resolves_to_a_route(self):
        self.maxDiff = None
        routes = set(app.openapi().get("paths", {}))
        problems = []
        for app_name in ("admin", "merchant", "marketplace"):
            base = ROOT / "WebPhase" / app_name
            files = []
            legacy = base / "lib" / "api.ts"
            if legacy.exists():
                files.append(legacy)
            # The console was rebuilt as a client app: its calls are plain
            # api("/path") strings spread across a few components, so every
            # source file is read rather than one hand-maintained client.
            if (base / "app" / "api.ts").exists():
                files.extend((base / "app").glob("*.tsx"))
                files.append(base / "app" / "api.ts")
            self.assertTrue(files, f"no console source found for {app_name}")
            calls = set()
            for path in files:
                source = path.read_text(encoding="utf-8")
                for match in CALL.finditer(source):
                    calls.add(match.group(1).strip("/"))
                for match in PLAIN.finditer(source):
                    call = match.group(1).split("?")[0].strip("/")
                    if call:
                        calls.add(call)
            calls = sorted(calls)
            self.assertGreaterEqual(len(calls), 5, f"{app_name} yielded no API calls")
            for call in calls:
                if "/" + call in routes or call in KNOWN_DRIFT:
                    continue
                # a call built as "/admin/order/" + action stops at the prefix;
                # it resolves when the route exists under that prefix.
                if any(route.startswith("/" + call + "/") for route in routes):
                    continue
                problems.append(f"{app_name}: /{call}")
        self.assertEqual([], problems,
                         "These console calls have no backend route:\n  " + "\n  ".join(problems))
