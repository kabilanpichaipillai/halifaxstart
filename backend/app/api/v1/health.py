from importlib.metadata import PackageNotFoundError, version

from fastapi import APIRouter

from app.schemas.health import HealthResponse

router = APIRouter(tags=["health"])

try:
    APP_VERSION = version("hfxstart-backend")
except PackageNotFoundError:
    APP_VERSION = "0.0.0"


@router.get("/health", response_model=HealthResponse)
async def health() -> HealthResponse:
    """Liveness probe used by CI and the shared deployment."""
    return HealthResponse(status="ok", version=APP_VERSION)
