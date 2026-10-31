from collections.abc import Iterable, Mapping


def find_cycle(graph: Mapping[str, Iterable[str]]) -> list[str] | None:
    """#20: the first dependency loop in `graph` as a path, e.g. ["gic", "bank", "sin", "gic"].

    `graph` maps each task to the tasks it depends on. Returns None when the dependencies form a
    DAG. Prerequisites that are not keys of `graph` are ignored: they cannot lead back to it.
    Used when loading content and (later) when admins save dependencies, so the error can name
    the loop instead of just refusing.
    """
    finished: set[str] = set()
    path: list[str] = []
    on_path: set[str] = set()

    def visit(task: str) -> list[str] | None:
        path.append(task)
        on_path.add(task)
        for prerequisite in graph.get(task, ()):
            if prerequisite in on_path:
                return path[path.index(prerequisite) :] + [prerequisite]
            if prerequisite in graph and prerequisite not in finished:
                cycle = visit(prerequisite)
                if cycle:
                    return cycle
        path.pop()
        on_path.discard(task)
        finished.add(task)
        return None

    for task in graph:
        if task not in finished:
            cycle = visit(task)
            if cycle:
                return cycle
    return None
