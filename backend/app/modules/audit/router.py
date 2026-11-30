from typing import Annotated

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.db.session import get_db_session
from app.modules.audit.schemas import AuditLogListResponse
from app.modules.audit.service import list_audit_logs
from app.modules.identity.dependencies import get_current_user
from app.modules.identity.schemas import CurrentUserResponse

router = APIRouter(prefix="/api/v1", tags=["audit"])
CurrentUser = Annotated[CurrentUserResponse, Depends(get_current_user)]
DatabaseSession = Annotated[Session, Depends(get_db_session)]


@router.get("/admin/audit-logs", response_model=AuditLogListResponse)
def admin_audit_logs(
    user: CurrentUser,
    session: DatabaseSession,
    action: str | None = None,
    club_id: int | None = Query(default=None, ge=1),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
) -> AuditLogListResponse:
    return list_audit_logs(
        user,
        session,
        action=action,
        club_id=club_id,
        page=page,
        page_size=page_size,
    )
