"""Compare committed recall cards, their runtime copies and chapter search against a trusted rebuild."""
from __future__ import annotations

import json
from pathlib import Path
import re
import subprocess
import sys
from tempfile import TemporaryDirectory

_GENERATORS = ("generate_law_layout", "generate_search_index", "generate_recall_cards", "generate_startup_data")
_RENDERER = ("marked.min", "reader-markdown", "chapter-content", "exam-evidence", "law-cards",
             "flashcard-store", "flashcard-reading", "flashcards")
_COPIES = ("data/flashcards.json", "data/search-index.json", "data/search-sections.json",
           "data/flashcard-due-index.json")
_REBUILD = """
import site, sys
from pathlib import Path
# Isolated Python excludes the per-user Playwright installation.
sys.path.insert(0, str(Path('tools').resolve()))
sys.path.append(site.getusersitepackages())
import generate_law_layout, generate_search_index, generate_startup_data
generate_law_layout.generate()
generate_search_index.generate()
generate_startup_data.generate_flashcard_data(Path.cwd(), Path.cwd(), set())
"""


def _file(root: Path, name: str) -> Path:
    path = root / name
    if path.resolve() != path or not path.is_file():
        raise ValueError(f"Missing or redirected input {name}")
    return path


def _stage(source: Path, trusted: Path, out: Path) -> None:
    def copy(tree, name):
        (out / name).write_bytes(_file(tree, name).read_bytes())

    for folder in ("tools", "js", "chapters", "data"):
        (out / folder).mkdir()
    for name in _GENERATORS:
        copy(trusted, f"tools/{name}.py")
    for name in _RENDERER:
        copy(trusted, f"js/{name}.js")
    for name in ("data/flashcards.json", "data/law-cards.json", "manifest.json"):
        copy(source, name)
    chapters = json.loads((out / "manifest.json").read_text(encoding="utf-8"))["chapters"]
    if not isinstance(chapters, list) or not chapters:
        raise ValueError("Missing manifest chapters")
    for chapter in chapters:
        name = chapter["file"]
        if not isinstance(name, str) or not re.fullmatch(r"[\w.-]+\.md", name):
            raise ValueError("Invalid chapter filename in manifest.json")
        copy(source, f"chapters/{name}")


def _shards(root: Path) -> set[str]:
    folder = root / "data/flashcard-text"
    if folder.resolve() != folder or not folder.is_dir():
        raise ValueError("Missing or redirected data/flashcard-text")
    return {f"data/flashcard-text/{path.name}" for path in folder.glob("*.json")}


def check_generated(root: Path, *, trusted_root: Path | None = None) -> list[str]:
    """Use only the trusted checkout's code and renderer. Leave both input trees untouched."""
    try:
        source = Path(root).resolve(strict=True)
        trusted = Path(trusted_root or Path(__file__).resolve().parents[1]).resolve(strict=True)
        with TemporaryDirectory(prefix="reader-copies-") as tmp:
            out = Path(tmp).resolve()
            _stage(source, trusted, out)
            result = subprocess.run([sys.executable, "-I", "-B", "-X", "utf8", "-c", _REBUILD],
                                    cwd=out, capture_output=True, text=True, encoding="utf-8",
                                    errors="replace", timeout=180)
            if result.returncode:
                reason = result.stderr.strip().splitlines()[-1:] or [f"exit {result.returncode}"]
                return [f"Trusted search and recall regeneration failed ({reason[0][:220]})"]
            shards = _shards(out)
            if not shards:
                return ["Trusted regeneration produced no flashcard text"]
            issues = [f"Obsolete generated copy {name}" for name in sorted(_shards(source) - shards)]
            for name in sorted(shards.union(_COPIES)):
                expected = _file(out, name).read_bytes()
                if _file(source, name).read_bytes().replace(b"\r\n", b"\n") != expected:
                    issues.append(f"Stale generated copy {name}. Run python tools/generate_asset_list.py")
            return issues
    except (OSError, ValueError, TypeError, KeyError, RuntimeError, subprocess.TimeoutExpired) as exc:
        return [f"Could not verify generated copies ({exc})"]
