"""#104: fail when a Markdown file links to a repo file or folder that doesn't exist.

CI runs this on every pipeline (the docs-links job), so a merge request that changes only docs
still gets a pipeline to pass. Standard library only: the job skips the backend pip install.

usage: python backend/scripts/check_doc_links.py [repo root, default "."]
"""

import re
import sys
from pathlib import Path

# Installed or generated folders: their Markdown isn't ours to fix.
SKIPPED_FOLDERS = {".git", ".venv", "node_modules", "dist", ".pytest_cache", ".ruff_cache"}
# Links that leave the repo or stay on the same page.
EXTERNAL = ("http://", "https://", "mailto:", "tel:", "#")
LINK = re.compile(r"\[[^\]]*\]\(\s*<?([^)\s>]+)>?(?:\s+\"[^\"]*\")?\s*\)")
FENCE = re.compile(r"^\s*(```|~~~)")


def markdown_files(root: Path) -> list[Path]:
    return sorted(
        path
        for path in root.rglob("*.md")
        if not SKIPPED_FOLDERS.intersection(path.relative_to(root).parts)
    )


def links(text: str) -> list[tuple[int, str]]:
    """(line number, target) for each link outside fenced code blocks."""
    found, in_code = [], False
    for number, line in enumerate(text.splitlines(), start=1):
        if FENCE.match(line):
            in_code = not in_code
        elif not in_code:
            found.extend((number, match.group(1)) for match in LINK.finditer(line))
    return found


def broken_links(root: Path) -> list[tuple[str, int, str]]:
    """(file relative to root, line, target) for every local link whose file doesn't exist."""
    broken = []
    for path in markdown_files(root):
        for number, target in links(path.read_text(encoding="utf-8")):
            if target.startswith(EXTERNAL):
                continue
            local = target.split("#", 1)[0].split("?", 1)[0]
            base = root if local.startswith("/") else path.parent
            if not (base / local.lstrip("/")).exists():
                broken.append((path.relative_to(root).as_posix(), number, target))
    return broken


def main(argv: list[str]) -> int:
    root = Path(argv[0] if argv else ".")
    broken = broken_links(root)
    for file, number, target in broken:
        print(f"{file}:{number}: {target}")
    print(f"{len(broken)} broken link(s) in {len(markdown_files(root))} Markdown file(s)")
    return 1 if broken else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
