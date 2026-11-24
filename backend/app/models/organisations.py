from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.core.clock import utcnow
from app.models.base import Base


class Organisation(Base):
    """#114: a student union, international office or other group tied to one school."""

    __tablename__ = "organisations"
    __table_args__ = (UniqueConstraint("school_id", "name", name="uq_organisations_school_name"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(150))
    school_id: Mapped[int] = mapped_column(ForeignKey("schools.id", ondelete="RESTRICT"))
    type: Mapped[str] = mapped_column(String(30))
    is_verified: Mapped[bool] = mapped_column(default=False)
    updated_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    updated_by: Mapped[int | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )


class OrganisationInvite(Base):
    """#114: a seven-day sign-up link for one email. Only the hash of the token is stored."""

    __tablename__ = "organisation_invites"

    id: Mapped[int] = mapped_column(primary_key=True)
    organisation_id: Mapped[int] = mapped_column(ForeignKey("organisations.id", ondelete="CASCADE"))
    email: Mapped[str] = mapped_column(String(254))
    token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime)
    accepted_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)

    def is_usable(self, now: datetime) -> bool:
        """An invite link works once (until accepted), and only before it expires."""
        return self.accepted_at is None and self.expires_at > now


class OrganisationMember(Base):
    """#114: the organisation a student joined through an invite (drives the "Org" badge).

    One row per student, so a student belongs to at most one organisation.
    """

    __tablename__ = "organisation_members"

    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), primary_key=True, autoincrement=False
    )
    organisation_id: Mapped[int] = mapped_column(ForeignKey("organisations.id", ondelete="CASCADE"))
    joined_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
