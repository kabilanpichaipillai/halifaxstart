"""#47 (task #188): questions asking for immigration, tax or legal advice."""

import re

# CLAUDE.md §7: immigration, tax or legal advice gets this fixed redirect, never an answer.
ADVICE_ANSWER = (
    "I can't give immigration, tax or legal advice. For advice about your situation, contact "
    "your school's international office, or the Government of Canada (IRCC for immigration, the "
    "CRA for taxes)."
)

# Advice is a question about one of these subjects that asks for a judgement about the student's
# own case. Needing both keeps "How do I file my taxes?" and "Should I bring my passport?"
# answered from the checklist.
IMMIGRATION_WORDS = (r"pr", r"permanent resid\w*", r"immigra\w*", r"visas?", r"permits?")
STATUS_WORDS = (r"pgwp", r"citizenship", r"deport\w*", r"refugee", r"asylum", r"ircc")
TAX_WORDS = (r"tax(?:es|ed)?", r"cra")
LEGAL_WORDS = (r"legal\w*", r"illegal\w*", r"laws?", r"lawyers?", r"lawsuit", r"sue", r"court")
HOUSING_LAW_WORDS = (r"lease", r"landlord", r"evict\w*")
JUDGEMENT_WORDS = (r"should (?:i|we)", r"allowed", r"eligib\w*", r"qualify", r"is it legal")
OUTCOME_WORDS = (r"appeal\w*", r"refus\w*", r"reject\w*", r"denied", r"chances?")
ADVICE_WORDS = (r"advice", r"advise", r"recommend\w*", r"lawyers?")


def _any_word(*groups: tuple[str, ...]) -> re.Pattern[str]:
    words = "|".join(word for group in groups for word in group)
    return re.compile(rf"\b(?:{words})\b", re.IGNORECASE)


_TOPIC = _any_word(IMMIGRATION_WORDS, STATUS_WORDS, TAX_WORDS, LEGAL_WORDS, HOUSING_LAW_WORDS)
_JUDGEMENT = _any_word(JUDGEMENT_WORDS, OUTCOME_WORDS, ADVICE_WORDS)


def asks_for_advice(question: str) -> bool:
    return bool(_TOPIC.search(question) and _JUDGEMENT.search(question))
