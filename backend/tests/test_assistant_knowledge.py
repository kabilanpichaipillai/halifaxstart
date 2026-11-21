"""#47: picking the verified content a question is about (pure keyword ranking, no database)."""

from app.schemas.assistant import SourceRef
from app.services.knowledge import KnowledgeItem, rank


def item(id: int, title: str, text: str = "", type: str = "task") -> KnowledgeItem:
    return KnowledgeItem(source=SourceRef(type=type, id=id, label=title), text=text)


BUS = item(1, "Get your student bus pass", "Ride Halifax Transit buses and ferries.")
APP = item(2, "Learn the transit app", "Plan bus routes and see live arrival times.")
BANK = item(3, "Open a bank account", "Bring your passport and study permit.")
LIBRARY = [BUS, APP, BANK]


def test_the_item_whose_title_matches_comes_first() -> None:
    # "bus" is in APP's text too, but only BUS has it (and "pass") in the title.
    assert rank(LIBRARY, "Do I need a bus pass?")[0] == BUS


def test_plural_and_case_differences_still_match() -> None:
    assert rank(LIBRARY, "BANKS and ACCOUNTS?") == [BANK]


def test_a_question_about_nothing_in_the_library_matches_nothing() -> None:
    assert rank(LIBRARY, "What is the best pizza in Halifax?") == []


def test_a_question_of_only_common_words_matches_nothing() -> None:
    assert rank(LIBRARY, "What do I need to do?") == []


def test_at_most_limit_items_come_back() -> None:
    assert len(rank(LIBRARY, "bus transit pass app bank account", limit=2)) == 2


def test_weak_matches_far_below_the_best_one_are_left_out() -> None:
    # BUS matches two title words; APP only "bus" in its text.
    assert rank(LIBRARY, "student bus pass") == [BUS]
