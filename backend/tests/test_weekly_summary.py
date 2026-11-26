"""#187 (#62): the Monday 08:00 summary job: who gets one, and never twice in a week."""

from datetime import date, datetime, time, timedelta
from zoneinfo import ZoneInfo

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import (
    NotificationSettings,
    StudentProfile,
    StudentTaskState,
    Task,
    User,
    WeeklySummaryLog,
)
from app.services.weekly_summary import send_weekly_summaries
from tests.conftest import Outbox

HALIFAX = ZoneInfo("America/Halifax")
MONDAY = date(2026, 9, 14)
MONDAY_8AM = datetime.combine(MONDAY, time(8), tzinfo=HALIFAX)
JOINED = datetime(2026, 9, 1)


async def add_student(
    db: AsyncSession,
    email: str = "student@dal.ca",
    *,
    verified: bool = True,
    onboarded: bool = True,
    joined: datetime = JOINED,
) -> User:
    user = User(email=email, created_at=joined, email_verified_at=joined if verified else None)
    db.add(user)
    await db.flush()
    db.add(
        StudentProfile(
            user_id=user.id,
            arrival_date=date(2026, 9, 1),
            is_international=True,
            onboarding_completed_at=joined if onboarded else None,
        )
    )
    await db.commit()
    return user


async def add_task(db: AsyncSession, title: str = "Open a bank account", days: int = 3) -> Task:
    task = Task(
        slug=title.lower().replace(" ", "-"),
        title=title,
        short_description=f"{title}, step by step.",
        category="finance",
        priority_group="do_soon",
        deadline_type="fixed_date",
        fixed_deadline_date=MONDAY + timedelta(days=days),
    )
    db.add(task)
    await db.commit()
    return task


async def mark_done(db: AsyncSession, user: User, task: Task) -> None:
    db.add(StudentTaskState(user_id=user.id, task_id=task.id, status="done"))
    await db.commit()


async def run(db: AsyncSession, outbox: Outbox, now: datetime = MONDAY_8AM) -> int:
    before = len(outbox.messages)
    await send_weekly_summaries(db, outbox, now=now)
    return len(outbox.messages) - before


# --- acceptance: arrives for a student with tasks left, not for one with none ---


async def test_monday_summary_arrives_for_a_student_with_tasks_left(
    db: AsyncSession, outbox: Outbox
) -> None:
    user = await add_student(db)
    await mark_done(db, user, await add_task(db, "Get a SIN"))
    await add_task(db)

    assert await run(db, outbox) == 1
    email = outbox.messages[0]
    assert email.to == "student@dal.ca"
    assert email.subject == "Your week: 1 task left"
    assert "50% done: 1 of 2 tasks" in email.body
    assert "Thursday, 17 September 2026: Open a bank account" in email.body


async def test_no_summary_for_a_student_with_nothing_left(db: AsyncSession, outbox: Outbox) -> None:
    user = await add_student(db)
    await mark_done(db, user, await add_task(db))

    assert await run(db, outbox) == 0


# --- who gets one ---


async def test_not_sent_on_other_days(db: AsyncSession, outbox: Outbox) -> None:
    await add_student(db)
    await add_task(db)

    for days in range(1, 7):
        assert await run(db, outbox, MONDAY_8AM + timedelta(days=days)) == 0


async def test_a_student_who_joined_under_2_days_ago_gets_none(
    db: AsyncSession, outbox: Outbox
) -> None:
    # 08:00 Halifax is 11:00 UTC in September.
    await add_student(db, joined=datetime(2026, 9, 12, 11, 0, 1))
    await add_task(db)

    assert await run(db, outbox) == 0


async def test_a_student_who_joined_2_days_ago_gets_one(db: AsyncSession, outbox: Outbox) -> None:
    await add_student(db, joined=datetime(2026, 9, 12, 11, 0))
    await add_task(db)

    assert await run(db, outbox) == 1


async def test_unverified_account_gets_none(db: AsyncSession, outbox: Outbox) -> None:
    await add_student(db, verified=False)
    await add_task(db)

    assert await run(db, outbox) == 0


async def test_student_who_has_not_finished_onboarding_gets_none(
    db: AsyncSession, outbox: Outbox
) -> None:
    await add_student(db, onboarded=False)
    await add_task(db)

    assert await run(db, outbox) == 0


async def test_turning_off_the_weekly_summary_stops_it_only(
    db: AsyncSession, outbox: Outbox
) -> None:
    user = await add_student(db)
    db.add(NotificationSettings(user_id=user.id, weekly_summary=False))
    await db.commit()
    await add_task(db)

    assert await run(db, outbox) == 0


async def test_other_switches_off_still_get_the_summary(db: AsyncSession, outbox: Outbox) -> None:
    user = await add_student(db)
    settings = NotificationSettings(user_id=user.id, deadline_reminders=False)
    settings.next_step_emails = False
    db.add(settings)
    await db.commit()
    await add_task(db)

    assert await run(db, outbox) == 1


async def test_each_student_gets_their_own_summary(db: AsyncSession, outbox: Outbox) -> None:
    first = await add_student(db, "first@dal.ca")
    await add_student(db, "second@smu.ca")
    task = await add_task(db)
    await add_task(db, "Get a SIN", days=5)
    await mark_done(db, first, task)

    assert await run(db, outbox) == 2
    subjects = {email.to: email.subject for email in outbox.messages}
    assert subjects == {
        "first@dal.ca": "Your week: 1 task left",
        "second@smu.ca": "Your week: 2 tasks left",
    }


async def test_personal_tasks_count_and_show_their_deadline(
    db: AsyncSession, outbox: Outbox
) -> None:
    user = await add_student(db)
    db.add(
        StudentTaskState(
            user_id=user.id,
            is_personal=True,
            custom_title="Pay rent",
            due_date=MONDAY + timedelta(days=1),
            notes="Landlord's number is private",
        )
    )
    await db.commit()

    assert await run(db, outbox) == 1
    body = outbox.messages[0].body
    assert "Tuesday, 15 September 2026: Pay rent" in body
    assert "Landlord" not in body


# --- never twice in a week ---


async def test_running_twice_on_monday_sends_once(db: AsyncSession, outbox: Outbox) -> None:
    await add_student(db)
    await add_task(db)

    assert await run(db, outbox) == 1
    assert await run(db, outbox, MONDAY_8AM + timedelta(hours=2)) == 0


async def test_next_monday_gets_a_new_one(db: AsyncSession, outbox: Outbox) -> None:
    await add_student(db)
    await add_task(db, days=10)

    await run(db, outbox)

    assert await run(db, outbox, MONDAY_8AM + timedelta(days=7)) == 1
    assert await db.scalar(select(func.count()).select_from(WeeklySummaryLog)) == 2


async def test_a_failed_send_is_not_retried(db: AsyncSession, outbox: Outbox) -> None:
    await add_student(db)
    await add_task(db)
    outbox.fail = True

    await run(db, outbox)
    outbox.fail = False

    assert await run(db, outbox) == 0


async def test_the_summary_carries_the_students_unsubscribe_link(
    db: AsyncSession, outbox: Outbox
) -> None:
    user = await add_student(db)
    await add_task(db)

    await run(db, outbox)

    settings = await db.get(NotificationSettings, user.id)
    assert settings is not None
    query = f"token={settings.unsubscribe_token}&type=weekly_summary"
    assert query in outbox.messages[0].body
    assert (outbox.messages[0].unsubscribe_url or "").endswith(query)
