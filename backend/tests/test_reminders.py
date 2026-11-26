"""#60: the daily job that emails 7-, 3- and 1-day deadline reminders."""

from datetime import date, datetime, timedelta

import pytest
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import (
    NotificationSettings,
    ReminderLog,
    StudentProfile,
    StudentTaskState,
    Task,
    User,
)
from app.services.reminders import send_due_reminders
from tests.conftest import Outbox

TODAY = date(2026, 9, 10)
ARRIVAL = date(2026, 9, 1)


async def add_student(
    db: AsyncSession,
    email: str = "student@dal.ca",
    *,
    verified: bool = True,
    onboarded: bool = True,
    is_international: bool = True,
) -> User:
    user = User(email=email, email_verified_at=datetime(2026, 9, 1) if verified else None)
    db.add(user)
    await db.flush()
    db.add(
        StudentProfile(
            user_id=user.id,
            arrival_date=ARRIVAL,
            is_international=is_international,
            onboarding_completed_at=datetime(2026, 9, 1) if onboarded else None,
        )
    )
    await db.commit()
    return user


async def add_task(db: AsyncSession, title: str = "Open a bank account", **fields: object) -> Task:
    """A library task due 7 days after TODAY unless `fields` say otherwise."""
    defaults: dict[str, object] = {
        "slug": title.lower().replace(" ", "-"),
        "title": title,
        "short_description": f"{title}, step by step.",
        "category": "finance",
        "priority_group": "do_soon",
        "deadline_type": "fixed_date",
        "fixed_deadline_date": TODAY + timedelta(days=7),
    }
    task = Task(**(defaults | fields))
    db.add(task)
    await db.commit()
    return task


async def set_status(db: AsyncSession, user: User, task: Task, status: str) -> None:
    db.add(StudentTaskState(user_id=user.id, task_id=task.id, status=status))
    await db.commit()


async def run(db: AsyncSession, outbox: Outbox, day: date) -> int:
    before = len(outbox.messages)
    await send_due_reminders(db, outbox, today=day)
    return len(outbox.messages) - before


async def logged_steps(db: AsyncSession) -> list[int]:
    return list(await db.scalars(select(ReminderLog.days_before).order_by(ReminderLog.id)))


async def test_one_7_day_then_one_3_day_then_one_1_day_email(
    db: AsyncSession, outbox: Outbox
) -> None:
    await add_student(db)
    await add_task(db)

    sent = [await run(db, outbox, TODAY + timedelta(days=offset)) for offset in range(9)]

    # Days left: 7 6 5 4 3 2 1 0 -1
    assert sent == [1, 0, 0, 0, 1, 0, 1, 0, 0]
    assert await logged_steps(db) == [7, 3, 1]
    assert [m.to for m in outbox.messages] == ["student@dal.ca"] * 3
    assert all("Open a bank account" in m.subject for m in outbox.messages)


async def test_running_twice_on_the_same_day_sends_once(db: AsyncSession, outbox: Outbox) -> None:
    await add_student(db)
    await add_task(db)

    assert await run(db, outbox, TODAY) == 1
    assert await run(db, outbox, TODAY) == 0


async def test_a_missed_day_catches_up_with_one_email(db: AsyncSession, outbox: Outbox) -> None:
    await add_student(db)
    await add_task(db, fixed_deadline_date=TODAY + timedelta(days=2))

    assert await run(db, outbox, TODAY) == 1
    assert await logged_steps(db) == [3]


async def test_marking_the_task_done_stops_further_reminders(
    db: AsyncSession, outbox: Outbox
) -> None:
    student = await add_student(db)
    task = await add_task(db)
    assert await run(db, outbox, TODAY) == 1

    await set_status(db, student, task, "done")

    assert await run(db, outbox, TODAY + timedelta(days=4)) == 0
    assert await run(db, outbox, TODAY + timedelta(days=6)) == 0


@pytest.mark.parametrize("status", ["done", "applied"])
async def test_finished_tasks_get_no_reminder(
    db: AsyncSession, outbox: Outbox, status: str
) -> None:
    student = await add_student(db)
    task = await add_task(db)
    await set_status(db, student, task, status)

    assert await run(db, outbox, TODAY) == 0


async def test_in_progress_tasks_still_get_reminders(db: AsyncSession, outbox: Outbox) -> None:
    student = await add_student(db)
    task = await add_task(db)
    await set_status(db, student, task, "in_progress")

    assert await run(db, outbox, TODAY) == 1


async def test_unverified_account_gets_nothing(db: AsyncSession, outbox: Outbox) -> None:
    await add_student(db, verified=False)
    await add_task(db)

    assert await run(db, outbox, TODAY) == 0
    assert await logged_steps(db) == []


async def test_student_who_muted_reminders_gets_nothing(db: AsyncSession, outbox: Outbox) -> None:
    student = await add_student(db)
    db.add(NotificationSettings(user_id=student.id, deadline_reminders=False))
    await db.commit()
    await add_task(db)

    assert await run(db, outbox, TODAY) == 0


async def test_reminders_are_on_when_the_switch_is_on(db: AsyncSession, outbox: Outbox) -> None:
    student = await add_student(db)
    db.add(NotificationSettings(user_id=student.id, deadline_reminders=True))
    await db.commit()
    await add_task(db)

    assert await run(db, outbox, TODAY) == 1


async def test_student_who_has_not_finished_onboarding_gets_nothing(
    db: AsyncSession, outbox: Outbox
) -> None:
    await add_student(db, onboarded=False)
    await add_task(db)

    assert await run(db, outbox, TODAY) == 0


@pytest.mark.parametrize(
    "fields",
    [
        {"is_active": False},
        {"is_international_only": True},  # the student below is domestic
        {"deadline_type": "none", "fixed_deadline_date": None},
    ],
)
async def test_tasks_the_student_cannot_see_or_without_a_deadline_are_skipped(
    db: AsyncSession, outbox: Outbox, fields: dict[str, object]
) -> None:
    await add_student(db, is_international=False)
    await add_task(db, **fields)

    assert await run(db, outbox, TODAY) == 0


async def test_arrival_relative_deadline_uses_the_students_arrival_date(
    db: AsyncSession, outbox: Outbox
) -> None:
    await add_student(db)  # arrived 9 days before TODAY
    await add_task(
        db, deadline_type="arrival_relative", deadline_days_offset=16, fixed_deadline_date=None
    )

    assert await run(db, outbox, TODAY) == 1  # due ARRIVAL + 16 = TODAY + 7


async def test_a_new_due_date_gets_its_own_reminders(db: AsyncSession, outbox: Outbox) -> None:
    student = await add_student(db)
    await add_task(
        db, deadline_type="arrival_relative", deadline_days_offset=16, fixed_deadline_date=None
    )
    assert await run(db, outbox, TODAY) == 1

    # The student corrects their arrival date: the deadline moves 10 days later.
    profile = await db.scalar(select(StudentProfile).where(StudentProfile.user_id == student.id))
    assert profile is not None
    profile.arrival_date = ARRIVAL + timedelta(days=10)
    await db.commit()

    assert await run(db, outbox, TODAY + timedelta(days=10)) == 1
    assert await logged_steps(db) == [7, 7]


async def test_each_student_is_reminded_about_their_own_tasks(
    db: AsyncSession, outbox: Outbox
) -> None:
    first = await add_student(db, "first@dal.ca")
    await add_student(db, "second@dal.ca")
    task = await add_task(db)
    await set_status(db, first, task, "done")

    assert await run(db, outbox, TODAY) == 1
    assert outbox.messages[0].to == "second@dal.ca"


async def test_personal_tasks_with_a_due_date_get_reminders(
    db: AsyncSession, outbox: Outbox
) -> None:
    student = await add_student(db)
    other = await add_student(db, "other@dal.ca")
    for owner, title, status in [
        (student, "Buy winter boots", "not_started"),
        (student, "Call home", "done"),
        (other, "Return library books", "not_started"),
    ]:
        db.add(
            StudentTaskState(
                user_id=owner.id,
                is_personal=True,
                custom_title=title,
                due_date=TODAY + timedelta(days=3),
                status=status,
            )
        )
    db.add(StudentTaskState(user_id=student.id, is_personal=True, custom_title="Someday"))
    await db.commit()

    assert await run(db, outbox, TODAY) == 2
    sent = {(m.to, m.subject.split(" is due")[0]) for m in outbox.messages}
    assert sent == {
        ("student@dal.ca", "Buy winter boots"),
        ("other@dal.ca", "Return library books"),
    }
    assert await run(db, outbox, TODAY) == 0


async def test_a_failed_send_is_not_retried(db: AsyncSession, outbox: Outbox) -> None:
    # Logged before sending, so a reminder is never sent twice, even if it is sometimes lost.
    await add_student(db)
    await add_task(db)
    outbox.fail = True

    await send_due_reminders(db, outbox, today=TODAY)
    outbox.fail = False

    assert await logged_steps(db) == [7]
    assert await run(db, outbox, TODAY) == 0


# --- #186: every reminder carries the student's unsubscribe link ---


async def test_a_student_without_settings_gets_an_unsubscribe_token(
    db: AsyncSession, outbox: Outbox
) -> None:
    user = await add_student(db)
    await add_task(db)

    await run(db, outbox, TODAY)

    settings = await db.get(NotificationSettings, user.id)
    assert settings is not None
    assert f"token={settings.unsubscribe_token}&type=deadline_reminders" in outbox.messages[0].body
    assert outbox.messages[0].unsubscribe_url is not None


async def test_an_existing_unsubscribe_token_is_reused(db: AsyncSession, outbox: Outbox) -> None:
    user = await add_student(db)
    db.add(NotificationSettings(user_id=user.id, unsubscribe_token="kept-token"))
    await db.commit()
    await add_task(db)

    await run(db, outbox, TODAY)

    assert "token=kept-token&type=deadline_reminders" in outbox.messages[0].body
