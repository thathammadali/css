from fastapi import APIRouter, Depends, HTTPException, Request, status
from fastapi.security import OAuth2PasswordBearer, OAuth2PasswordRequestForm
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from database import get_db
from models import Role, User
from rate_limit import TOO_MANY, client_ip, enforce, is_limited, rate_limit, record
from schemas import PasswordChange, ProfileUpdate, SignupRequest, TokenOut, UserOut
from security import create_access_token, decode_access_token, hash_password, verify_password

router = APIRouter(prefix="/auth", tags=["auth"])
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/auth/login")
optional_oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/auth/login", auto_error=False)

_DUMMY_HASH = hash_password("dummy-password-for-timing")


def get_current_user_optional(
    token: str | None = Depends(optional_oauth2_scheme), db: Session = Depends(get_db)
) -> User | None:
    if token is None:
        return None
    user_id = decode_access_token(token)
    if user_id is None:
        return None
    user = db.get(User, user_id)
    return user if user is not None and user.is_active else None


def to_user_out(user: User) -> UserOut:
    return UserOut(
        id=user.id,
        full_name=user.full_name,
        primary_email=user.primary_email,
        secondary_email=user.secondary_email,
        position_title=user.position_title,
        roll_number=user.roll_number,
        department=user.department,
        phone=user.phone,
        institution=user.institution,
        is_active=user.is_active,
        role=user.role.name,
    )


def get_current_user(
    token: str = Depends(oauth2_scheme), db: Session = Depends(get_db)
) -> User:
    error = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )
    user_id = decode_access_token(token)
    if user_id is None:
        raise error
    user = db.get(User, user_id)
    if user is None or not user.is_active:
        raise error
    return user


def require_roles(*allowed: str):
    def checker(user: User = Depends(get_current_user)) -> User:
        if user.role.name not in allowed:
            raise HTTPException(status_code=403, detail="You do not have permission to do this.")
        return user

    return checker


@router.post(
    "/signup",
    response_model=UserOut,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(rate_limit("signup", 30))],
)
def signup(data: SignupRequest, db: Session = Depends(get_db)):
    primary_email = data.primary_email.lower()
    enforce(f"signup-email:{primary_email}", 3)
    secondary_email = data.secondary_email.lower() if data.secondary_email else None

    if db.query(User).filter(User.primary_email == primary_email).first():
        raise HTTPException(status_code=409, detail="This email is already registered.")
    if secondary_email and db.query(User).filter(User.secondary_email == secondary_email).first():
        raise HTTPException(status_code=409, detail="This secondary email is already in use.")

    student_role = db.query(Role).filter(Role.name == "student").first()
    if student_role is None:
        raise HTTPException(status_code=500, detail="Server setup incomplete: roles are missing.")

    user = User(
        full_name=data.full_name,
        primary_email=primary_email,
        secondary_email=secondary_email,
        position_title=data.position_title,
        hashed_password=hash_password(data.password),
        role_id=student_role.id,
    )
    db.add(user)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail="This email is already registered.")
    db.refresh(user)
    return to_user_out(user)


@router.post("/login", response_model=TokenOut)
def login(request: Request, form: OAuth2PasswordRequestForm = Depends(), db: Session = Depends(get_db)):
    email = form.username.strip().lower()
    ip = client_ip(request)
    pair_key = f"login-fail:{ip}:{email}"
    ip_key = f"login-fail-ip:{ip}"
    if is_limited(pair_key, 10) or is_limited(ip_key, 120):
        raise HTTPException(status_code=status.HTTP_429_TOO_MANY_REQUESTS, detail=TOO_MANY)
    user = (
        db.query(User)
        .filter((User.primary_email == email) | (User.secondary_email == email))
        .first()
    )
    password_ok = verify_password(
        form.password, user.hashed_password if user is not None else _DUMMY_HASH
    )
    if user is None or not password_ok or not user.is_active:
        record(pair_key)
        record(ip_key)
        raise HTTPException(
            status_code=401,
            detail="Invalid email or password",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return TokenOut(access_token=create_access_token(user.id))


@router.get("/me", response_model=UserOut)
def me(user: User = Depends(get_current_user)):
    return to_user_out(user)


@router.patch("/me", response_model=UserOut)
def update_me(
    data: ProfileUpdate,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    for field, value in data.model_dump(exclude_unset=True).items():
        setattr(user, field, value)
    db.commit()
    db.refresh(user)
    return to_user_out(user)


@router.patch("/me/password", dependencies=[Depends(rate_limit("password", 5))])
def change_password(
    data: PasswordChange,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    if len(data.new_password) < 8:
        raise HTTPException(status_code=422, detail="New password must be at least 8 characters.")
    if len(data.new_password.encode("utf-8")) > 72:
        raise HTTPException(status_code=422, detail="New password is too long. Please use 72 bytes or fewer.")
    if not verify_password(data.current_password, user.hashed_password):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Current password is incorrect")
    if data.new_password == data.current_password:
        raise HTTPException(status_code=422, detail="New password must be different from the current password.")
    user.hashed_password = hash_password(data.new_password)
    db.commit()
    return {"message": "Password updated"}
