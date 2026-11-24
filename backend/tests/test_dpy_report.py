"""#175: turning DPy's smell reports into a CI summary and a GitLab Code Quality report.

The records below have the shapes DPy 1.8.0 writes (from a run on backend/app); the job that uses
this is report-only, so nothing here can fail a pipeline because smells were found.
"""

import json
from pathlib import Path

import pytest

from scripts.dpy_report import code_quality, load_smells, main, summary

ROOT = "/builds/group02"

ARCH = {
    "Project": "app",
    "Package": "app.api.v1",
    "Smell": "Feature concentration",
    "Description": "The component realizes more than one architectural concern/feature.",
}
DESIGN = {
    "Project": "app",
    "Package": "app.api",
    "Module": "deps",
    "Smell": "Multifaceted abstraction",
    "Class": "deps",
    "Line no": "1",
    "File": f"{ROOT}/backend/app/api/deps.py",
    "Description": "Class 'deps' has a high LCOM value of 1.",
}
COMPLEX = {
    "Project": "app",
    "Package": "app.services",
    "Module": "auth",
    "Class": "",
    "Smell": "Complex method",
    "Method": "sign_in",
    "Line no": "412 - 451",
    "File": f"{ROOT}/backend/app/services/auth.py",
    "Description": "Cyclomatic complexity of 9.",
}
LONG = {**COMPLEX, "Smell": "Long statement", "Method": "handler", "Line no": "12"}


def write_reports(out: Path, arch=(), design=(), implementation=()) -> Path:
    out.mkdir(parents=True, exist_ok=True)
    for kind, rows in (("arch", arch), ("design", design), ("implementation", implementation)):
        (out / f"app_{kind}_smells.json").write_text(json.dumps(list(rows)), encoding="utf-8")
    return out


def test_smells_of_all_three_categories_are_loaded(tmp_path: Path) -> None:
    out = write_reports(tmp_path, [ARCH], [DESIGN], [COMPLEX, LONG])

    smells = load_smells(out)

    assert [(s.category, s.smell) for s in smells] == [
        ("architecture", "Feature concentration"),
        ("design", "Multifaceted abstraction"),
        ("implementation", "Complex method"),
        ("implementation", "Long statement"),
    ]


def test_no_report_files_means_no_smells_were_loaded(tmp_path: Path) -> None:
    assert load_smells(tmp_path) == []


def test_the_summary_counts_each_smell_type_most_common_first(tmp_path: Path) -> None:
    out = write_reports(tmp_path, [ARCH], [DESIGN], [COMPLEX, LONG, LONG])

    text = summary(load_smells(out))

    assert text.splitlines() == [
        "DPy found 5 smells (report only, nothing is blocked):",
        "  architecture: 1",
        "       1  Feature concentration",
        "  design: 1",
        "       1  Multifaceted abstraction",
        "  implementation: 3",
        "       2  Long statement",
        "       1  Complex method",
    ]


def test_a_clean_run_says_so(tmp_path: Path) -> None:
    assert summary(load_smells(write_reports(tmp_path))) == "DPy found no smells."


@pytest.mark.parametrize(
    ("file", "root"),
    [
        (f"{ROOT}/backend/app/services/auth.py", ROOT),
        (r"C:\Users\kabir\group02\backend\app\services\auth.py", r"C:\Users\kabir\group02"),
    ],
    ids=["ci-linux", "local-windows"],
)
def test_code_quality_paths_are_relative_to_the_repo(tmp_path: Path, file: str, root: str) -> None:
    out = write_reports(tmp_path, implementation=[{**COMPLEX, "File": file}])

    (issue,) = code_quality(load_smells(out), root)

    assert issue["location"]["path"] == "backend/app/services/auth.py"


@pytest.mark.parametrize(("line", "begin"), [("412 - 451", 412), ("12", 12), ("", 1)])
def test_code_quality_starts_at_the_first_line_dpy_gives(
    tmp_path: Path, line: str, begin: int
) -> None:
    out = write_reports(tmp_path, implementation=[{**COMPLEX, "Line no": line}])

    (issue,) = code_quality(load_smells(out), ROOT)

    assert issue["location"]["lines"] == {"begin": begin}


def test_a_code_quality_issue_names_the_smell_and_where_it_is(tmp_path: Path) -> None:
    out = write_reports(tmp_path, implementation=[COMPLEX])

    (issue,) = code_quality(load_smells(out), ROOT)

    assert issue["check_name"] == "dpy/implementation/Complex method"
    assert issue["description"] == "Complex method in sign_in: Cyclomatic complexity of 9."
    assert issue["severity"] == "minor"


# DPy 0.0.7 (the build CI runs, because 1.8.0 needs an x86-64-v3 CPU) names three fields
# differently and has no architecture smells.
OLD_COMPLEX = {
    "Package": "app.services",
    "Module": "auth",
    "Class": "",
    "Smell": "Complex method",
    "Function/Method": "sign_in",
    "Line no": "412",
    "File": f"{ROOT}/backend/app/services/auth.py",
    "Details": "Cyclomatic complexity of 9.",
}
OLD_DESIGN = {
    "Package": "app.api",
    "Module": "deps",
    "Smell": "Multifaceted abstraction",
    "Class/Module": "deps",
    "Line no": "1",
    "File": f"{ROOT}/backend/app/api/deps.py",
    "Details": "Class 'deps' has a high LCOM value of 1.",
}


@pytest.mark.parametrize(
    ("row", "description"),
    [
        (COMPLEX, "Complex method in sign_in: Cyclomatic complexity of 9."),
        (OLD_COMPLEX, "Complex method in sign_in: Cyclomatic complexity of 9."),
        (DESIGN, "Multifaceted abstraction in deps: Class 'deps' has a high LCOM value of 1."),
        (OLD_DESIGN, "Multifaceted abstraction in deps: Class 'deps' has a high LCOM value of 1."),
    ],
    ids=["1.8.0-implementation", "0.0.7-implementation", "1.8.0-design", "0.0.7-design"],
)
def test_both_dpy_versions_describe_a_smell_the_same_way(
    tmp_path: Path, row: dict, description: str
) -> None:
    kind = "implementation" if "Complex" in row["Smell"] else "design"
    out = write_reports(tmp_path, **{kind: [row]})

    (issue,) = code_quality(load_smells(out), ROOT)

    assert issue["description"] == description


def test_an_architecture_smell_points_at_its_package(tmp_path: Path) -> None:
    # Architecture smells name a package, not a file.
    (issue,) = code_quality(load_smells(write_reports(tmp_path, arch=[ARCH])), ROOT)

    assert issue["location"] == {"path": "backend/app/api/v1", "lines": {"begin": 1}}


def test_fingerprints_are_stable_and_tell_smells_apart(tmp_path: Path) -> None:
    out = write_reports(tmp_path, [ARCH], [DESIGN], [COMPLEX, LONG])

    first = [i["fingerprint"] for i in code_quality(load_smells(out), ROOT)]
    again = [i["fingerprint"] for i in code_quality(load_smells(out), ROOT)]

    # GitLab compares fingerprints between pipelines to show new and fixed smells.
    assert first == again
    assert len(set(first)) == 4


def test_main_prints_the_summary_and_writes_the_report(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    out = write_reports(tmp_path / "dpy-out", implementation=[COMPLEX])
    report = tmp_path / "gl-dpy-code-quality.json"

    code = main([str(out), "--codequality", str(report), "--repo-root", ROOT])

    assert code == 0
    assert "DPy found 1 smells" in capsys.readouterr().out
    assert len(json.loads(report.read_text(encoding="utf-8"))) == 1


def test_main_fails_when_dpy_wrote_no_reports(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    # Without reports DPy didn't run properly; saying "no smells" would hide that.
    code = main([str(tmp_path), "--codequality", str(tmp_path / "out.json"), "--repo-root", ROOT])

    assert code == 1
    assert "no DPy reports" in capsys.readouterr().err
