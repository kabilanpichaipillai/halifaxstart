"""#104: the docs-links job, which runs on every pipeline so a docs-only merge request has one.

Without it a change to Markdown alone starts no jobs (backend and frontend jobs only run when their
folder changes), so GitLab never creates a pipeline and "Pipelines must succeed" blocks the merge.
"""

from pathlib import Path

import pytest

from scripts.check_doc_links import broken_links, main


def write(root: Path, name: str, text: str) -> Path:
    path = root / name
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8")
    return path


def test_a_link_to_an_existing_file_or_folder_is_fine(tmp_path: Path) -> None:
    write(tmp_path, "docs/tdd.md", "# TDD\n")
    write(tmp_path, "README.md", "See [TDD](docs/tdd.md#cycles) and [docs](docs/).\n")

    assert broken_links(tmp_path) == []


def test_a_link_to_a_missing_file_is_reported_with_its_line(tmp_path: Path) -> None:
    write(tmp_path, "docs/erd.md", "# ERD\n\nBack to the [README](../READ_ME.md).\n")

    assert broken_links(tmp_path) == [("docs/erd.md", 3, "../READ_ME.md")]


@pytest.mark.parametrize(
    "target",
    [
        "https://git.cs.dal.ca/courses",
        "http://localhost:8080",
        "mailto:someone@dal.ca",
        "tel:911",
        "#cycles",
    ],
)
def test_web_mail_phone_and_same_page_links_are_not_checked(tmp_path: Path, target: str) -> None:
    write(tmp_path, "README.md", f"[link]({target})\n")

    assert broken_links(tmp_path) == []


def test_links_inside_code_blocks_are_not_checked(tmp_path: Path) -> None:
    write(tmp_path, "README.md", "```markdown\n[example](not/a/file.md)\n```\n")

    assert broken_links(tmp_path) == []


@pytest.mark.parametrize("folder", ["node_modules", ".venv", ".git", "dist"])
def test_markdown_in_installed_or_built_folders_is_skipped(tmp_path: Path, folder: str) -> None:
    write(tmp_path, f"frontend/{folder}/pkg/README.md", "[gone](missing.md)\n")

    assert broken_links(tmp_path) == []


def test_main_fails_and_lists_each_broken_link(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    write(tmp_path, "README.md", "[a](missing.md)\n")

    assert main([str(tmp_path)]) == 1
    assert "README.md:1: missing.md" in capsys.readouterr().out


def test_main_passes_when_every_link_resolves(tmp_path: Path) -> None:
    write(tmp_path, "README.md", "# HfxStart\n")

    assert main([str(tmp_path)]) == 0
