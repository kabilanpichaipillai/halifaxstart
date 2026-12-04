from fastapi import APIRouter

from app.api.v1 import (
    admin,
    admin_assistant,
    admin_consulates,
    admin_emergency,
    admin_feedback,
    admin_guides,
    admin_organisations,
    admin_places,
    admin_reports,
    admin_schools,
    admin_tasks,
    assistant,
    auth,
    checklist,
    emergency,
    guides,
    health,
    notifications,
    onboarding,
    places,
    problem_reports,
    profile_address,
    schools,
    task_feedback,
    task_page,
    unsubscribe,
)

api_router = APIRouter(prefix="/api/v1")
api_router.include_router(admin.router)
api_router.include_router(admin_schools.router)
api_router.include_router(admin_organisations.router)
api_router.include_router(admin_assistant.router)
api_router.include_router(admin_places.router)
api_router.include_router(admin_tasks.router)
api_router.include_router(admin_consulates.router)
api_router.include_router(admin_emergency.router)
api_router.include_router(admin_feedback.router)
api_router.include_router(admin_guides.router)
api_router.include_router(health.router)
api_router.include_router(auth.router)
api_router.include_router(emergency.router)
api_router.include_router(schools.router)
api_router.include_router(onboarding.router)
api_router.include_router(checklist.router)
api_router.include_router(task_page.router)
api_router.include_router(guides.router)
api_router.include_router(places.router)
api_router.include_router(task_feedback.router)
api_router.include_router(problem_reports.router)
api_router.include_router(admin_reports.router)
api_router.include_router(assistant.router)
api_router.include_router(notifications.router)
api_router.include_router(unsubscribe.router)
api_router.include_router(profile_address.router)
