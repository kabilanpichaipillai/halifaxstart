import re

from pydantic import (
    BaseModel,
    ConfigDict,
    EmailStr,
    Field,
    ValidationInfo,
    field_validator,
)
from pydantic_core import PydanticCustomError

PASSWORD_MIN_LENGTH = 8
PASSWORD_MAX_LENGTH = 128


class SignupRequest(BaseModel):
    """Sign-up form (#6). Validation errors come back as 422 with the field name in `loc`."""

    model_config = ConfigDict(populate_by_name=True)

    email: EmailStr = Field(max_length=255)
    password: str
    confirm_password: str = Field(alias="confirmPassword")

    @field_validator("email", mode="before")
    @classmethod
    def _strip_email(cls, value: object) -> object:
        return value.strip() if isinstance(value, str) else value

    @field_validator("email")
    @classmethod
    def _lowercase_email(cls, value: str) -> str:
        return value.lower()

    @field_validator("password")
    @classmethod
    def _check_password_rules(cls, value: str) -> str:
        if len(value) < PASSWORD_MIN_LENGTH:
            raise PydanticCustomError(
                "password_too_short",
                "Password must be at least {min_length} characters.",
                {"min_length": PASSWORD_MIN_LENGTH},
            )
        if len(value) > PASSWORD_MAX_LENGTH:
            raise PydanticCustomError(
                "password_too_long",
                "Password must be at most {max_length} characters.",
                {"max_length": PASSWORD_MAX_LENGTH},
            )
        if not re.search(r"[A-Za-z]", value) or not re.search(r"\d", value):
            raise PydanticCustomError(
                "password_too_weak", "Password must contain at least one letter and one number."
            )
        return value

    @field_validator("confirm_password")
    @classmethod
    def _check_passwords_match(cls, value: str, info: ValidationInfo) -> str:
        # Skipped when the password itself was invalid; that error is reported on its own.
        password = info.data.get("password")
        if password is not None and value != password:
            raise PydanticCustomError("password_mismatch", "Passwords do not match.")
        return value


class LoginRequest(BaseModel):
    """Log-in form (#5). No password rules here: any wrong password gets the same 401."""

    model_config = ConfigDict(populate_by_name=True)

    email: str = Field(min_length=1, max_length=255)
    password: str = Field(min_length=1, max_length=PASSWORD_MAX_LENGTH)
    remember_me: bool = Field(default=False, alias="rememberMe")

    @field_validator("email")
    @classmethod
    def _normalise_email(cls, value: str) -> str:
        return value.strip().lower()


class VerifyEmailRequest(BaseModel):
    token: str = Field(min_length=1, max_length=255)


class AuthUser(BaseModel):
    """The signed-in student as the web app sees it (`is_verified` drives the verify banner)."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    email: str
    is_verified: bool


class SessionResponse(AuthUser):
    """Returned when a session starts or is refreshed (sign-up, log in, refresh)."""

    access_token: str
    token_type: str = "bearer"


class MessageResponse(BaseModel):
    message: str
