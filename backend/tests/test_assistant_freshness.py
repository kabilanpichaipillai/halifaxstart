"""#45: the assistant answers from what admins have written (tasks, their guides, places), always
the current version. It reads that content when the question is asked, so an admin's edit or
deactivation counts from the next question (well inside the story's 5 minutes) and no nightly
refresh is needed. Nothing about a student is ever part of it.
"""

import json

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import GuidedApplication, Place, Task, User
from app.seed.loader import load_all
from app.services.answerers import ModelAnswerer
from app.services.knowledge import load_knowledge, rank
from tests.helpers import complete_onboarding

PLACES = "/api/v1/admin/places"
TASKS = "/api/v1/admin/tasks"
PERSONAL_TASKS = "/api/v1/checklist/personal-tasks"
SERVICE_CANADA = "service-canada-halifax"
NO_INFO = {"kind": "no_info", "answer": "", "sources": []}
# Every seeded task, with a school whose students see it (dal-upass is Dal's only).
TASK_SCHOOLS = [
    (task["slug"], "DAL" if task["slug"] == "dal-upass" else "SMU")
    for task in json.load(open("app/seed/data/tasks.json", encoding="utf-8"))
]


class FakeModel:
    """Records each prompt and says it has no information."""

    def __init__(self) -> None:
        self.prompts: list[str] = []

    async def chat(self, system: str, prompt: str, schema: dict) -> str:
        self.prompts.append(prompt)
        return json.dumps(NO_INFO)


@pytest.fixture(autouse=True)
async def seeded(db: AsyncSession) -> None:
    await load_all(db)


async def student(client: AsyncClient, db: AsyncSession, school: str = "SMU") -> User:
    """The signed-in account, onboarded as an international student of `school`."""
    await complete_onboarding(client, school, international=True, home_country="IN")
    return await db.scalar(select(User).where(User.email == "student@dal.ca"))


async def prompt_for(db: AsyncSession, user: User, question: str) -> str:
    """What the language model is shown for `question`."""
    # Each request has its own session; this one must not answer from rows it read before the
    # admin's edit.
    user_id = user.id
    db.expire_all()
    model = FakeModel()
    await ModelAnswerer(model).answer(db, await db.get(User, user_id), question)
    (prompt,) = model.prompts
    return prompt


async def by_slug(db: AsyncSession, model: type, slug: str):
    return await db.scalar(select(model).where(model.slug == slug))


# --- after loading the starting content, any task can be asked about ---


@pytest.mark.parametrize(("slug", "school"), TASK_SCHOOLS)
async def test_every_seeded_task_is_found_by_its_own_title(
    signed_in: AsyncClient, db: AsyncSession, slug: str, school: str
) -> None:
    user = await student(signed_in, db, school)
    task = await by_slug(db, Task, slug)

    best = rank(await load_knowledge(db, user), f"{task.title}?")[0]

    assert best.source.id == task.id


async def test_the_model_is_shown_every_task_the_student_can_see(
    signed_in: AsyncClient, db: AsyncSession
) -> None:
    # No keyword of this question is in any task, so only the model can tell what it is about.
    user = await student(signed_in, db)

    prompt = await prompt_for(db, user, "I just landed. What should I sort out first?")

    for item in await load_knowledge(db, user):
        assert f"[{item.source.type}:{item.source.id}] {item.source.label}" in prompt


async def test_the_model_is_never_shown_tasks_for_other_students(
    signed_in: AsyncClient, db: AsyncSession
) -> None:
    user = await student(signed_in, db, "SMU")

    prompt = await prompt_for(db, user, "I just landed. What should I sort out first?")

    assert (await by_slug(db, Task, "dal-upass")).title not in prompt


# --- guides are part of what the assistant knows ---


async def test_a_tasks_guide_steps_are_part_of_its_knowledge(
    signed_in: AsyncClient, db: AsyncSession
) -> None:
    user = await student(signed_in, db)
    sin = await by_slug(db, Task, "sin")

    (text,) = [i.text for i in await load_knowledge(db, user) if i.source.id == sin.id]

    assert "What a SIN is and why you need one" in text
    assert "Applying is free. Never pay anyone to apply for you." in text
    # A guide's pause screen: what to do without a study permit.
    assert "You need a study permit that lets you work" in text


async def test_guide_placeholders_are_never_part_of_the_knowledge(
    signed_in: AsyncClient, db: AsyncSession
) -> None:
    user = await student(signed_in, db)

    texts = " ".join(item.text for item in await load_knowledge(db, user))

    assert "{deadline}" not in texts


async def test_a_deactivated_guide_is_not_part_of_the_knowledge(
    signed_in: AsyncClient, db: AsyncSession
) -> None:
    user = await student(signed_in, db)
    guide = await by_slug(db, GuidedApplication, "sin")
    guide.is_active = False
    await db.commit()

    texts = " ".join(item.text for item in await load_knowledge(db, user))

    assert "Never pay anyone to apply for you" not in texts


# --- admin edits count from the next question ---


async def test_new_office_hours_are_used_for_the_next_question(
    admin_client: AsyncClient, db: AsyncSession
) -> None:
    user = await student(admin_client, db)
    place = await by_slug(db, Place, SERVICE_CANADA)
    weekday = [{"opens": "10:00", "closes": "14:00"}]
    hours = {day: weekday for day in ("mon", "tue", "wed", "thu", "fri")}
    details = {"name": place.name, "type": place.type, "address": place.address}
    edited = await admin_client.put(
        f"{PLACES}/{place.id}", json={**details, "operating_hours": hours}
    )
    assert edited.status_code == 200, edited.text

    prompt = await prompt_for(db, user, "When is Service Canada open?")

    assert "Monday 10:00–14:00" in prompt
    assert "08:30" not in prompt


async def test_a_deactivated_task_is_gone_from_the_next_question(
    admin_client: AsyncClient, db: AsyncSession
) -> None:
    user = await student(admin_client, db)
    sin = await by_slug(db, Task, "sin")
    title = sin.title
    turned_off = await admin_client.patch(f"{TASKS}/{sin.id}/active", json={"is_active": False})
    assert turned_off.status_code == 200, turned_off.text

    prompt = await prompt_for(db, user, "How do I apply for a Social Insurance Number?")

    assert title not in prompt


async def test_a_deactivated_office_is_gone_from_the_next_question(
    admin_client: AsyncClient, db: AsyncSession
) -> None:
    user = await student(admin_client, db)
    place = await by_slug(db, Place, SERVICE_CANADA)
    address = place.address
    turned_off = await admin_client.patch(f"{PLACES}/{place.id}/active", json={"is_active": False})
    assert turned_off.status_code == 200, turned_off.text

    prompt = await prompt_for(db, user, "When is Service Canada open?")

    assert address not in prompt


# --- nothing about a student ---


async def test_a_students_personal_task_and_notes_are_never_shown_to_the_model(
    signed_in: AsyncClient, db: AsyncSession
) -> None:
    user = await student(signed_in, db)
    personal = {"title": "Pick up my SIN letter", "notes": "Locker 42 at the Killam"}
    assert (await signed_in.post(PERSONAL_TASKS, json=personal)).status_code == 201

    prompt = await prompt_for(db, user, "Where do I pick up my SIN letter from locker 42?")

    assert personal["title"] not in prompt
    assert "Locker 42" not in prompt
    assert "student@dal.ca" not in prompt
