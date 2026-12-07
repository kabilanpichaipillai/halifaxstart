"""#175: summarise DPy's smell reports for the CI log and GitLab's Code Quality widget.

DPy (Designite for Python, https://www.designite-tools.com/products-dpy) writes
`<project>_{arch,design,implementation}_smells.json`. This reads them, prints a count per
category and smell type, and writes a Code Quality report. The CI job is report-only: smells never
fail it. The script exits with 1 only when DPy wrote no reports, because "no smells" would then
hide a broken run.

Usage: python scripts/dpy_report.py dpy-out --codequality gl-dpy-code-quality.json
       [--repo-root PATH] [--package-root backend]

Standard library only, so the CI job needs no extra installs.
"""

import argparse
import hashlib
import json
import os
import re
import sys
from collections import Counter
from dataclasses import dataclass
from pathlib import Path

# Report file suffix -> category, in the order the summary lists them.
CATEGORIES = {
    "_arch_smells.json": "architecture",
    "_design_smells.json": "design",
    "_implementation_smells.json": "implementation",
}
_FIRST_NUMBER = re.compile(r"\d+")


@dataclass(frozen=True)
class Smell:
    category: str
    smell: str
    file: str
    package: str
    # The method, class or module the smell is in (whichever DPy names most precisely).
    name: str
    line: str
    description: str


# Field names, newest DPy first: 1.8.0 (local) writes Method/Class/Description, 0.0.7 (CI, see
# .gitlab-ci.yml) writes Function/Method, Class/Module and Details.
_NAME_FIELDS = ("Method", "Function/Method", "Class", "Class/Module", "Module", "Package")
_DESCRIPTION_FIELDS = ("Description", "Details")


def _first(row: dict[str, str], fields: tuple[str, ...]) -> str:
    return next((row[field] for field in fields if row.get(field)), "")


def _smell(category: str, row: dict[str, str]) -> Smell:
    return Smell(
        category=category,
        smell=row.get("Smell", "Unknown smell"),
        file=row.get("File", ""),
        package=row.get("Package", ""),
        name=_first(row, _NAME_FIELDS),
        line=row.get("Line no", ""),
        description=_first(row, _DESCRIPTION_FIELDS),
    )


def _report_files(out_dir: Path) -> list[tuple[str, Path]]:
    found = []
    for suffix, category in CATEGORIES.items():
        found += [(category, path) for path in sorted(out_dir.glob(f"*{suffix}"))]
    return found


def load_smells(out_dir: Path) -> list[Smell]:
    smells = []
    for category, path in _report_files(out_dir):
        rows = json.loads(path.read_text(encoding="utf-8"))
        smells += [_smell(category, row) for row in rows]
    return smells


def summary(smells: list[Smell]) -> str:
    if not smells:
        return "DPy found no smells."
    lines = [f"DPy found {len(smells)} smells (report only, nothing is blocked):"]
    for category in CATEGORIES.values():
        counts = Counter(s.smell for s in smells if s.category == category)
        if counts:
            lines.append(f"  {category}: {sum(counts.values())}")
            lines += [f"{count:8}  {smell}" for smell, count in counts.most_common()]
    return "\n".join(lines)


def _relative(file: str, repo_root: str) -> str:
    """DPy writes absolute paths (Windows locally, Linux in CI); Code Quality wants repo paths."""
    path, root = file.replace("\\", "/"), repo_root.replace("\\", "/").rstrip("/") + "/"
    # Case-insensitive because Windows paths are.
    return path[len(root) :] if path.lower().startswith(root.lower()) else path


def _path(smell: Smell, repo_root: str, package_root: str) -> str:
    if smell.file:
        return _relative(smell.file, repo_root)
    # Architecture smells name a package (app.api.v1), not a file.
    return "/".join([package_root, *smell.package.split(".")])


def _first_line(line: str) -> int:
    """DPy gives "12" or a range "412 - 451"; Code Quality needs one line number."""
    found = _FIRST_NUMBER.search(line)
    return int(found.group()) if found else 1


def code_quality(
    smells: list[Smell], repo_root: str, package_root: str = "backend"
) -> list[dict[str, object]]:
    issues = []
    for smell in smells:
        path = _path(smell, repo_root, package_root)
        begin = _first_line(smell.line)
        key = "|".join([smell.category, smell.smell, path, smell.name, str(begin)])
        issues.append(
            {
                "description": f"{smell.smell} in {smell.name}: {smell.description}",
                "check_name": f"dpy/{smell.category}/{smell.smell}",
                # GitLab compares fingerprints between pipelines to show new and fixed issues.
                "fingerprint": hashlib.md5(key.encode(), usedforsecurity=False).hexdigest(),
                "severity": "minor",
                "location": {"path": path, "lines": {"begin": begin}},
            }
        )
    return issues


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("out_dir", type=Path, help="the directory DPy wrote its reports to")
    parser.add_argument("--codequality", type=Path, required=True, help="report file to write")
    parser.add_argument(
        "--repo-root",
        default=os.environ.get("CI_PROJECT_DIR", os.getcwd()),
        help="paths in the report are made relative to this (default: $CI_PROJECT_DIR)",
    )
    parser.add_argument(
        "--package-root", default="backend", help="the directory DPy's packages live under"
    )
    args = parser.parse_args(argv)

    if not _report_files(args.out_dir):
        print(f"no DPy reports in {args.out_dir}: did DPy run?", file=sys.stderr)
        return 1
    smells = load_smells(args.out_dir)
    print(summary(smells))
    report = code_quality(smells, args.repo_root, args.package_root)
    args.codequality.write_text(json.dumps(report, indent=2), encoding="utf-8")
    return 0


if __name__ == "__main__":
    sys.exit(main())
