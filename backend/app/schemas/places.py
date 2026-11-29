from datetime import date

from pydantic import BaseModel

from app.schemas.checklist import HolidayClosure, OpeningHours


class PlaceDetail(BaseModel):
    """GET /places/{id} (#57; contract frontend/src/api/httpPlacesApi.js) and the visit pack's
    office. The task page's PlaceOut plus the fields a visit needs."""

    id: int
    name: str
    address: str | None
    phone: str | None
    website: str | None
    typical_wait_minutes: int | None
    # mon … sun, each a list of opening periods in Halifax time; [] = closed that day.
    operating_hours: dict[str, list[OpeningHours]]
    holiday_closures: list[HolidayClosure]


class DayHours(BaseModel):
    """When an office is open on one Halifax day. No periods = closed; `holiday` says why when a
    holiday closure applies."""

    date: date
    periods: list[OpeningHours]
    holiday: str | None


class Directions(BaseModel):
    """Start and end for the phone's maps app (Q15); the client builds the bus-directions link.
    `origin` is the student's saved address (#15), else their campus (`from_campus`), else null
    (school "Other", no address), in which case the maps app starts from where the student is."""

    origin: str | None
    from_campus: bool
    destination: str | None


class VisitPack(BaseModel):
    """#55: the eight sections of "Your visit to <office>", in one cacheable payload."""

    task_id: int
    title: str
    place: PlaceDetail
    # Ticks are the task page's (user_document_ticks), so ticking in either place shows in both.
    required_documents: list[str]
    ticked_documents: list[str]
    today: DayHours
    tomorrow: DayHours
    # The task's verified source, else the office's own website.
    official_url: str | None
    directions: Directions
