"""Seat counting, registration availability and session timing. Routes and schemas must use these helpers only."""

from datetime import datetime, timezone

# A registration holds a seat in these states. CANCELLED does not. There is no waitlist.
SEAT_HOLDING_STATUSES = ("CONFIRMED", "PAYMENT_PENDING", "PAYMENT_REJECTED")

# reason -> (HTTP status, message). Listed in the order the checks are applied.
CLOSED_REASONS = {
    "event_finished": (400, "This event is finished and no longer accepts registrations."),
    "event_not_published": (400, "This event is not open for registration."),
    "session_ended": (400, "This session has already ended."),
    "deadline_passed": (400, "The registration deadline has passed."),
    "full": (409, "This session is full."),
}
EVENT_LEVEL_REASONS = ("event_finished", "event_not_published")


def _now() -> datetime:
    return datetime.now(timezone.utc)


def seats_taken(event_session) -> int:
    """Seats held in this session. Reads the session's registrations."""
    return sum(1 for r in event_session.registrations if r.status in SEAT_HOLDING_STATUSES)


def effective_capacity(event_session) -> int | None:
    """Session capacity, else the event's. None means unlimited (None or 0 at both levels)."""
    capacity = event_session.capacity if event_session.capacity is not None else event_session.event.capacity
    return capacity if capacity else None


def seats_remaining(event_session) -> int | None:
    capacity = effective_capacity(event_session)
    if capacity is None:
        return None
    return max(capacity - seats_taken(event_session), 0)


def is_full(event_session) -> bool:
    remaining = seats_remaining(event_session)
    return remaining is not None and remaining == 0


def session_status(event_session, now: datetime | None = None) -> str:
    """upcoming | live | concluded, from the session's own start and end times only."""
    now = now or _now()
    if now < event_session.starts_at:
        return "upcoming"
    if now < event_session.ends_at:
        return "live"
    return "concluded"


def session_has_ended(event_session, now: datetime | None = None) -> bool:
    return (now or _now()) >= event_session.ends_at


def registration_closed_reason(event_session, now: datetime | None = None) -> str | None:
    """Why registration is closed, or None when open. The first failing check wins, in route order."""
    now = now or _now()
    event = event_session.event
    if event.status == "FINISHED":
        return "event_finished"
    if event.status != "PUBLISHED":
        return "event_not_published"
    if session_has_ended(event_session, now):
        return "session_ended"
    if event.registration_deadline is not None and now > event.registration_deadline:
        return "deadline_passed"
    if is_full(event_session):
        return "full"
    return None
