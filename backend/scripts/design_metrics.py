"""#199: design-principle metrics for the backend (docs/design-principles-backend.md).

Standard library only, like check_doc_links.py. It reads the source with `ast` and prints:

- per package (app.api, app.services, ...): Ca, Ce, instability I = Ce / (Ca + Ce), abstractness
  A = abstract types / all types, and distance from the main sequence D = |A + I - 1|
  (Stable Dependencies / Stable Abstractions principles);
- cycles between packages (Acyclic Dependencies principle);
- LCOM4 for each class with two or more methods, and for each module's top-level functions and
  classes: the number of groups that share no attribute or module name and don't use each other
  (1 = cohesive);
- function length.

Ca/Ce count modules: Ce is how many modules outside the package its modules import, Ca how many
modules outside it import one of its modules (Robert C. Martin's definition, with modules for
classes). Complexity comes from ruff (`C901` with max-complexity 0), not from here.

usage: python backend/scripts/design_metrics.py [backend folder, default "."] [--json]
"""

import ast
import json
import statistics
import sys
from pathlib import Path

# A class is abstract when it is a Protocol or ABC, or has an @abstractmethod.
ABSTRACT_BASES = {"Protocol", "ABC"}


def module_name(path: Path, root: Path) -> str:
    parts = list(path.relative_to(root).with_suffix("").parts)
    if parts[-1] == "__init__":
        parts.pop()
    return ".".join(parts)


def package_of(module: str) -> str:
    """app.api.v1.checklist -> app.api; app.main -> app.main (a top-level module is its own)."""
    return ".".join(module.split(".")[:2])


def imported_modules(tree: ast.Module, module: str, known: set[str]) -> set[str]:
    """Our modules that `module` imports; `from app.x import y` counts app.x.y if it is a module."""
    found = set()
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            names = [alias.name for alias in node.names]
        elif isinstance(node, ast.ImportFrom):
            base = node.module or ""
            if node.level:
                base = ".".join(module.split(".")[: -node.level] + ([base] if base else []))
            names = [f"{base}.{alias.name}" for alias in node.names] + [base]
        else:
            continue
        for name in names:
            while name and name not in known:
                name = name.rpartition(".")[0]
            if name and name != module:
                found.add(name)
    return found


def _is_abstract(node: ast.ClassDef) -> bool:
    bases = {getattr(base, "id", getattr(base, "attr", "")) for base in node.bases}
    if bases & ABSTRACT_BASES:
        return True
    return any(
        getattr(decorator, "id", getattr(decorator, "attr", "")) == "abstractmethod"
        for item in node.body
        if isinstance(item, ast.FunctionDef | ast.AsyncFunctionDef)
        for decorator in item.decorator_list
    )


def _components(nodes: list[str], linked) -> int:
    """Connected groups among nodes, where linked(a, b) joins two of them."""
    parent = {node: node for node in nodes}

    def find(node):
        while parent[node] != node:
            node = parent[node]
        return node

    for i, first in enumerate(nodes):
        for second in nodes[i + 1 :]:
            if linked(first, second):
                parent[find(first)] = find(second)
    return len({find(node) for node in nodes})


def _functions(body: list[ast.stmt]) -> list[ast.FunctionDef | ast.AsyncFunctionDef]:
    return [item for item in body if isinstance(item, ast.FunctionDef | ast.AsyncFunctionDef)]


def class_lcom(node: ast.ClassDef) -> int | None:
    """LCOM4 over the methods: linked by a shared self attribute or a call between them."""
    methods = _functions(node.body)
    if len(methods) < 2:
        return None
    names = {method.name for method in methods}
    uses = {}
    for method in methods:
        used = set()
        for inner in ast.walk(method):
            if isinstance(inner, ast.Attribute) and getattr(inner.value, "id", "") in {
                "self",
                "cls",
            }:
                used.add(inner.attr)
        uses[method.name] = used

    def linked(a, b):
        return bool(uses[a] & uses[b]) or a in uses[b] & names or b in uses[a] & names

    return _components([method.name for method in methods], linked)


def module_lcom(tree: ast.Module) -> int | None:
    """LCOM4 over a module's top-level functions and classes: linked by a shared module-level
    name or by one using the other (a class counts, so helpers its methods call join it)."""
    functions = _functions(tree.body)
    classes = [item for item in tree.body if isinstance(item, ast.ClassDef)]
    if len(functions) < 2:
        return None
    members = functions + classes
    module_names = {
        target.id
        for stmt in tree.body
        if isinstance(stmt, ast.Assign)
        for target in stmt.targets
        if isinstance(target, ast.Name)
    }
    module_names |= {
        stmt.target.id
        for stmt in tree.body
        if isinstance(stmt, ast.AnnAssign) and isinstance(stmt.target, ast.Name)
    }
    module_names |= {function.name for function in functions}
    module_names |= {item.name for item in classes}
    uses = {
        member.name: {
            inner.id
            for inner in ast.walk(member)
            if isinstance(inner, ast.Name) and inner.id in module_names and inner.id != member.name
        }
        for member in members
    }

    def linked(a, b):
        return bool(uses[a] & uses[b]) or a in uses[b] or b in uses[a]

    return _components([member.name for member in members], linked)


def _summary(values: list[int]) -> dict:
    ordered = sorted(values)
    return {
        "count": len(ordered),
        "mean": round(statistics.mean(ordered), 2),
        "median": statistics.median(ordered),
        "p90": ordered[int(0.9 * (len(ordered) - 1))],
        "max": ordered[-1],
    }


def _package_metrics(imports: dict[str, set[str]], types: dict[str, tuple[int, int]]) -> dict:
    # "app" alone is the empty app/__init__.py, not a package of code.
    packages = sorted({package_of(module) for module in imports} - {"app"})
    result = {}
    for package in packages:
        inside = {module for module in imports if package_of(module) == package}
        efferent = {
            target for module in inside for target in imports[module] if target not in inside
        }
        afferent = {
            module for module in imports if module not in inside and imports[module] & inside
        }
        ca, ce = len(afferent), len(efferent)
        instability = ce / (ca + ce) if ca + ce else 0.0
        abstract = sum(types[module][0] for module in inside)
        total = sum(types[module][1] for module in inside)
        abstractness = abstract / total if total else 0.0
        result[package] = {
            "modules": len(inside),
            "Ca": ca,
            "Ce": ce,
            "I": round(instability, 2),
            "abstract_types": abstract,
            "types": total,
            "A": round(abstractness, 2),
            "D": round(abs(abstractness + instability - 1), 2),
            "depends_on": sorted({package_of(target) for target in efferent}),
        }
    return result


def _cycles(packages: dict) -> list[list[str]]:
    """Package pairs and longer loops, found by walking the depends_on graph."""
    found = set()

    def walk(start, node, path):
        for nxt in packages.get(node, {}).get("depends_on", []):
            if nxt == start:
                found.add(tuple(sorted(path)))
            elif nxt not in path and nxt > start:
                walk(start, nxt, path + [nxt])

    for package in packages:
        walk(package, package, [package])
    return [list(cycle) for cycle in sorted(found)]


def analyse(backend: Path) -> dict:
    root = backend
    sources = {module_name(path, root): path for path in sorted((backend / "app").rglob("*.py"))}
    trees = {
        module: ast.parse(path.read_text(encoding="utf-8")) for module, path in sources.items()
    }
    known = set(trees)
    imports = {module: imported_modules(tree, module, known) for module, tree in trees.items()}
    types = {}
    class_lcoms, module_lcoms, lengths = {}, {}, []
    for module, tree in trees.items():
        classes = [node for node in ast.walk(tree) if isinstance(node, ast.ClassDef)]
        types[module] = (sum(_is_abstract(node) for node in classes), len(classes))
        for node in classes:
            lcom = class_lcom(node)
            if lcom is not None:
                class_lcoms[f"{module}.{node.name}"] = lcom
        lcom = module_lcom(tree)
        if lcom is not None:
            module_lcoms[module] = lcom
        lengths += [
            node.end_lineno - node.lineno + 1
            for node in ast.walk(tree)
            if isinstance(node, ast.FunctionDef | ast.AsyncFunctionDef)
        ]
    packages = _package_metrics(imports, types)
    return {
        "modules": len(trees),
        "packages": packages,
        "package_cycles": _cycles(packages),
        "class_lcom": dict(sorted(class_lcoms.items(), key=lambda item: -item[1])),
        "class_lcom_summary": _summary(list(class_lcoms.values())) if class_lcoms else {},
        "module_lcom": dict(sorted(module_lcoms.items(), key=lambda item: -item[1])),
        "module_lcom_summary": _summary(list(module_lcoms.values())) if module_lcoms else {},
        "function_length": _summary(lengths),
    }


def main(argv: list[str]) -> int:
    args = [arg for arg in argv if not arg.startswith("--")]
    report = analyse(Path(args[0] if args else "."))
    if "--json" in argv:
        print(json.dumps(report, indent=2))
        return 0
    print(f"{report['modules']} modules")
    print(f"{'package':<14} {'n':>3} {'Ca':>3} {'Ce':>3} {'I':>5} {'A':>5} {'D':>5}  depends on")
    for name, row in sorted(report["packages"].items(), key=lambda item: item[1]["I"]):
        print(
            f"{name:<14} {row['modules']:>3} {row['Ca']:>3} {row['Ce']:>3} {row['I']:>5.2f}"
            f" {row['A']:>5.2f} {row['D']:>5.2f}  {', '.join(row['depends_on'])}"
        )
    print("package cycles:", report["package_cycles"] or "none")
    print("class LCOM4:", report["class_lcom_summary"])
    print("module LCOM4:", report["module_lcom_summary"])
    print("function length:", report["function_length"])
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
