from sqlalchemy import Boolean, Column, Index, Integer, String, Text, Numeric, ForeignKey, DateTime, JSON, UniqueConstraint
from sqlalchemy.orm import relationship
from sqlalchemy.sql import false, func, true
from database import Base


class Role(Base):
    __tablename__ = "roles"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String, unique=True, nullable=False)  # super_admin, admin, student


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    full_name = Column(String, nullable=False)
    position_title = Column(String, nullable=True)  # e.g. "President", "VP", "GS", a teacher's name/title
    roll_number = Column(String, nullable=True)
    department = Column(String, nullable=True)
    phone = Column(String, nullable=True)
    institution = Column(String, nullable=True)
    is_active = Column(Boolean, nullable=False, default=True, server_default=true())
    primary_email = Column(String, unique=True, nullable=False, index=True)
    secondary_email = Column(String, unique=True, nullable=True)
    hashed_password = Column(String, nullable=False)
    role_id = Column(Integer, ForeignKey("roles.id"), nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    role = relationship("Role")


class EventCategory(Base):
    __tablename__ = "event_categories"
    __table_args__ = (Index("uq_event_categories_name_lower", func.lower(Column("name")), unique=True),)

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(50), nullable=False)  # unique case-insensitively (index on lower(name))
    is_default = Column(Boolean, nullable=False, default=False, server_default=false())
    created_by = Column(Integer, ForeignKey("users.id"), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())


class SessionType(Base):
    __tablename__ = "session_types"
    __table_args__ = (Index("uq_session_types_name_lower", func.lower(Column("name")), unique=True),)

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(50), nullable=False)  # unique case-insensitively (index on lower(name))
    is_default = Column(Boolean, nullable=False, default=False, server_default=false())
    created_by = Column(Integer, ForeignKey("users.id"), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())


class Event(Base):
    __tablename__ = "events"

    id = Column(Integer, primary_key=True, index=True)
    title = Column(String, nullable=False)
    description = Column(Text)
    # category_id is the source of truth. The string is a mirror kept in sync by the API until it is dropped.
    category = Column(String)
    category_id = Column(Integer, ForeignKey("event_categories.id"), nullable=True)
    organizer = Column(String)
    status = Column(String, nullable=False, default="DRAFT")  # DRAFT, PUBLISHED, UPCOMING, ...
    mode = Column(String, nullable=False, default="multi_session", server_default="multi_session")  # standalone | multi_session
    form_schema = Column(JSON(none_as_null=True), nullable=True)
    form_version = Column(Integer, nullable=False, default=0, server_default="0")
    location_type = Column(String, nullable=True)  # on_campus, virtual, hybrid
    certificate_template = Column(JSON(none_as_null=True), nullable=True)
    certificate_settings = Column(JSON(none_as_null=True), nullable=True)

    @property
    def has_form(self) -> bool:
        return self.form_schema is not None

    capacity = Column(Integer, nullable=True)
    registration_deadline = Column(DateTime(timezone=True), nullable=True)
    fee_amount = Column(Numeric(10, 2), nullable=False, default=0)  # 0 = free event
    created_by = Column(Integer, ForeignKey("users.id"), nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    sessions = relationship("EventSession", back_populates="event", cascade="all, delete-orphan")
    creator = relationship("User", foreign_keys=[created_by])
    category_ref = relationship("EventCategory")


class EventSession(Base):
    __tablename__ = "sessions"

    id = Column(Integer, primary_key=True, index=True)
    event_id = Column(Integer, ForeignKey("events.id"), nullable=False)
    title = Column(String, nullable=False)
    starts_at = Column(DateTime(timezone=True), nullable=False)
    ends_at = Column(DateTime(timezone=True), nullable=False)
    timezone = Column(String, nullable=False, default="Asia/Karachi")
    location = Column(String)  # room or meeting link
    capacity = Column(Integer, nullable=True)  # falls back to Event.capacity if not set
    meeting_link = Column(String, nullable=True)
    speaker = Column(String, nullable=True)
    meeting_links = Column(JSON(none_as_null=True), nullable=True)
    fee_amount = Column(Numeric(10, 2), nullable=False, default=0, server_default="0")  # 0 = free session
    payment_method = Column(String, nullable=True)
    account_title = Column(String, nullable=True)
    account_number = Column(String(34), nullable=True)
    payment_instructions = Column(Text, nullable=True)
    session_type_id = Column(Integer, ForeignKey("session_types.id"), nullable=True)

    session_type = relationship("SessionType")
    registrations = relationship("Registration", viewonly=True)

    event = relationship("Event", back_populates="sessions")

    @property
    def registered_count(self) -> int:
        import seats

        return seats.seats_taken(self)

    # Computed, read-only. All logic lives in seats.py.
    @property
    def seats_remaining(self) -> int | None:
        import seats

        return seats.seats_remaining(self)

    @property
    def is_full(self) -> bool:
        import seats

        return seats.is_full(self)

    @property
    def registration_closed_reason(self) -> str | None:
        import seats

        return seats.registration_closed_reason(self)

    @property
    def registration_open(self) -> bool:
        return self.registration_closed_reason is None

    @property
    def status(self) -> str:
        import seats

        return seats.session_status(self)


class Assignment(Base):
    __tablename__ = "assignments"

    id = Column(Integer, primary_key=True, index=True)
    session_id = Column(Integer, ForeignKey("sessions.id"), nullable=False)
    title = Column(String, nullable=False)
    description = Column(String, nullable=True)
    deadline = Column(DateTime(timezone=True), nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    session = relationship("EventSession", backref="assignments")


class AssignmentSubmission(Base):
    __tablename__ = "assignment_submissions"
    __table_args__ = (
        UniqueConstraint("assignment_id", "user_id", name="uq_assignment_user_submission"),
    )

    id = Column(Integer, primary_key=True, index=True)
    assignment_id = Column(Integer, ForeignKey("assignments.id"), nullable=False)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    file_path = Column(String, nullable=False)
    is_late = Column(Boolean, default=False, nullable=False)
    submitted_at = Column(DateTime(timezone=True), server_default=func.now())

    assignment = relationship("Assignment", backref="submissions")
    user = relationship("User")


class Registration(Base):
    __tablename__ = "registrations"
    __table_args__ = (UniqueConstraint("session_id", "user_id", name="uq_session_user"),)

    id = Column(Integer, primary_key=True, index=True)
    session_id = Column(Integer, ForeignKey("sessions.id"), nullable=False)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    status = Column(String, nullable=False, default="SUBMITTED")
    receipt_path = Column(String, nullable=True)
    payment_rejection_reason = Column(String, nullable=True)
    answers = Column(JSON(none_as_null=True), nullable=True)
    answers_form_version = Column(Integer, nullable=True)
    edit_count = Column(Integer, nullable=False, default=0, server_default="0")
    answers_updated_at = Column(DateTime(timezone=True), nullable=True)
    attended = Column(Boolean, nullable=False, default=False, server_default=false())
    reviewed_by = Column(Integer, ForeignKey("users.id"), nullable=True)
    reviewed_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())

    session = relationship("EventSession")
    user = relationship("User", foreign_keys=[user_id])

    @property
    def session_title(self) -> str:
        return self.session.title

    @property
    def event_id(self) -> int:
        return self.session.event_id

    @property
    def event_title(self) -> str:
        return self.session.event.title

    @property
    def user_full_name(self) -> str:
        return self.user.full_name

    @property
    def user_primary_email(self) -> str:
        return self.user.primary_email


class SessionResource(Base):
    __tablename__ = "session_resources"

    id = Column(Integer, primary_key=True, index=True)
    session_id = Column(Integer, ForeignKey("sessions.id"), nullable=False, index=True)
    title = Column(String(120), nullable=False)
    kind = Column(String(10), nullable=False)  # link | file
    url = Column(String(500), nullable=True)
    file_path = Column(String, nullable=True)  # stored filename inside uploads/resources
    original_filename = Column(String, nullable=True)
    created_by = Column(Integer, ForeignKey("users.id"), nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now())


class SessionPost(Base):
    __tablename__ = "session_posts"

    id = Column(Integer, primary_key=True, index=True)
    session_id = Column(Integer, ForeignKey("sessions.id"), nullable=False, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    kind = Column(String(12), nullable=False)  # announcement | comment
    body = Column(Text, nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    edited_at = Column(DateTime(timezone=True), nullable=True)

    user = relationship("User")


class Certificate(Base):
    __tablename__ = "certificates"

    id = Column(Integer, primary_key=True, index=True)
    code = Column(String, unique=True, nullable=False, index=True)
    event_id = Column(Integer, ForeignKey("events.id"), nullable=False)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    recipient_name = Column(String, nullable=False)
    status_tag = Column(String, nullable=True)
    student_id = Column(String, nullable=True)
    category = Column(String, nullable=True)
    issued_by = Column(Integer, ForeignKey("users.id"), nullable=False)
    issued_at = Column(DateTime(timezone=True), server_default=func.now())
    revoked_at = Column(DateTime(timezone=True), nullable=True)
    revoke_reason = Column(String, nullable=True)

    event = relationship("Event")

    @property
    def event_title(self) -> str:
        return self.event.title

    @property
    def is_valid(self) -> bool:
        return self.revoked_at is None