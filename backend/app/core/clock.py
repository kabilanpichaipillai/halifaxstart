from datetime import UTC, datetime


def utcnow() -> datetime:
    """Current UTC time without tzinfo, matching how MySQL DATETIME columns store it."""
    return datetime.now(UTC).replace(tzinfo=None)
