from fastapi import APIRouter

from app.api.v1 import emergency, health, onboarding, schools

api_router = APIRouter(prefix="/api/v1")
api_router.include_router(health.router)
api_router.include_router(emergency.router)
api_router.include_router(schools.router)
api_router.include_router(onboarding.router)
