from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Depends, Query, status
from sqlalchemy.orm import Session

from app.db.session import get_db_session
from app.modules.clubs.schemas import (
    AdminClubListResponse,
    AdminOverviewResponse,
    ClubMemberListResponse,
    ClubMemberRoleUpdate,
    ClubMemberSummary,
    ClubRequestCreate,
    ClubRequestDecision,
    ClubRequestResponse,
    ClubSummary,
    MembershipApplicationCreate,
    MembershipApplicationDecision,
    MembershipApplicationResponse,
    MembershipResponse,
)
from app.modules.clubs.service import (
    approve_club_request,
    approve_membership_application,
    get_active_clubs,
    get_admin_overview,
    get_club_members,
    get_my_clubs,
    get_my_membership_applications,
    get_my_memberships,
    get_pending_membership_applications,
    get_pending_requests,
    get_student_request,
    get_student_requests,
    leave_membership,
    list_admin_clubs,
    reactivate_club,
    reject_club_request,
    reject_membership_application,
    remove_club_member,
    submit_club_request,
    submit_membership_application,
    suspend_club,
    update_member_role,
)
from app.modules.identity.dependencies import get_current_user
from app.modules.identity.schemas import CurrentUserResponse
from app.modules.notifications.dispatcher import (
    notify_club_request_decision,
    notify_club_request_submitted,
    notify_club_status_changed,
    notify_member_left,
    notify_member_removed,
    notify_member_role_changed,
    notify_membership_decision,
    notify_membership_submitted,
)

router = APIRouter(prefix="/api/v1", tags=["clubs"])
CurrentUser = Annotated[CurrentUserResponse, Depends(get_current_user)]
DatabaseSession = Annotated[Session, Depends(get_db_session)]


@router.post(
    "/club-requests", response_model=ClubRequestResponse, status_code=status.HTTP_201_CREATED
)
def submit(payload: ClubRequestCreate, user: CurrentUser, session: DatabaseSession):
    result = submit_club_request(payload, user, session)
    notify_club_request_submitted(
        session,
        request_id=result.id,
        club_name=result.proposed_name,
    )
    return result


@router.get("/club-requests/mine", response_model=list[ClubRequestResponse])
def mine(user: CurrentUser, session: DatabaseSession):
    return get_student_requests(user, session)


@router.get("/club-requests/{request_id}", response_model=ClubRequestResponse)
def detail(request_id: int, user: CurrentUser, session: DatabaseSession):
    return get_student_request(request_id, user, session)


@router.get("/clubs/mine", response_model=list[ClubSummary])
def my_clubs(user: CurrentUser, session: DatabaseSession):
    return get_my_clubs(user, session)


@router.get("/clubs", response_model=list[ClubSummary])
def active_clubs(user: CurrentUser, session: DatabaseSession):
    return get_active_clubs(user, session)


@router.get("/clubs/{club_id}/members", response_model=ClubMemberListResponse)
def club_members(
    club_id: int,
    user: CurrentUser,
    session: DatabaseSession,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    search: str | None = None,
):
    return get_club_members(club_id, user, session, page=page, page_size=page_size, search=search)


@router.post(
    "/clubs/{club_id}/members/{membership_id}/role",
    response_model=ClubMemberSummary,
)
def change_member_role(
    club_id: int,
    membership_id: int,
    payload: ClubMemberRoleUpdate,
    background_tasks: BackgroundTasks,
    user: CurrentUser,
    session: DatabaseSession,
):
    result, club_name = update_member_role(club_id, membership_id, payload, user, session)
    notify_member_role_changed(
        session,
        user_id=result.user_id,
        club_id=club_id,
        club_name=club_name,
        new_role=result.role,
        background_tasks=background_tasks,
    )
    return result


@router.post(
    "/clubs/{club_id}/members/{membership_id}/remove",
    response_model=MembershipResponse,
)
def remove_member(
    club_id: int,
    membership_id: int,
    background_tasks: BackgroundTasks,
    user: CurrentUser,
    session: DatabaseSession,
):
    result, removed_user_id = remove_club_member(club_id, membership_id, user, session)
    notify_member_removed(
        session,
        user_id=removed_user_id,
        club_id=result.club.id,
        club_name=result.club.name,
        background_tasks=background_tasks,
    )
    return result


@router.post(
    "/clubs/{club_id}/membership-applications",
    response_model=MembershipApplicationResponse,
    status_code=status.HTTP_201_CREATED,
)
def apply_for_membership(
    club_id: int,
    payload: MembershipApplicationCreate,
    user: CurrentUser,
    session: DatabaseSession,
):
    result = submit_membership_application(club_id, payload, user, session)
    notify_membership_submitted(
        session,
        club_id=club_id,
        applicant_name=user.full_name,
        application_id=result.id,
    )
    return result


@router.get(
    "/membership-applications/mine",
    response_model=list[MembershipApplicationResponse],
)
def my_membership_applications(user: CurrentUser, session: DatabaseSession):
    return get_my_membership_applications(user, session)


@router.get("/memberships/mine", response_model=list[MembershipResponse])
def my_memberships(user: CurrentUser, session: DatabaseSession):
    return get_my_memberships(user, session)


@router.get(
    "/clubs/{club_id}/membership-applications/pending",
    response_model=list[MembershipApplicationResponse],
)
def pending_membership_applications(club_id: int, user: CurrentUser, session: DatabaseSession):
    return get_pending_membership_applications(club_id, user, session)


@router.post(
    "/membership-applications/{application_id}/approve",
    response_model=MembershipApplicationResponse,
)
def approve_membership(
    application_id: int,
    background_tasks: BackgroundTasks,
    user: CurrentUser,
    session: DatabaseSession,
):
    result = approve_membership_application(application_id, user, session)
    notify_membership_decision(
        background_tasks,
        session,
        applicant_user_id=result.applicant.id,
        club_id=result.club.id,
        approved=True,
    )
    return result


@router.post(
    "/membership-applications/{application_id}/reject",
    response_model=MembershipApplicationResponse,
)
def reject_membership(
    application_id: int,
    decision: MembershipApplicationDecision,
    background_tasks: BackgroundTasks,
    user: CurrentUser,
    session: DatabaseSession,
):
    result = reject_membership_application(application_id, decision.rejection_reason, user, session)
    notify_membership_decision(
        background_tasks,
        session,
        applicant_user_id=result.applicant.id,
        club_id=result.club.id,
        approved=False,
        reason=decision.rejection_reason,
    )
    return result


@router.post("/memberships/{membership_id}/leave", response_model=MembershipResponse)
def leave_club(membership_id: int, user: CurrentUser, session: DatabaseSession):
    result = leave_membership(membership_id, user, session)
    notify_member_left(
        session,
        club_id=result.club.id,
        member_name=user.full_name,
    )
    return result


@router.get("/admin/club-requests/pending", response_model=list[ClubRequestResponse])
def pending(user: CurrentUser, session: DatabaseSession):
    return get_pending_requests(user, session)


@router.post("/admin/club-requests/{request_id}/approve", response_model=ClubRequestResponse)
def approve(
    request_id: int,
    background_tasks: BackgroundTasks,
    user: CurrentUser,
    session: DatabaseSession,
):
    result = approve_club_request(request_id, user, session)
    notify_club_request_decision(
        background_tasks,
        session,
        requested_by_user_id=result.requested_by,
        club_name=result.proposed_name,
        approved=True,
    )
    return result


@router.post("/admin/club-requests/{request_id}/reject", response_model=ClubRequestResponse)
def reject(
    request_id: int,
    decision: ClubRequestDecision,
    background_tasks: BackgroundTasks,
    user: CurrentUser,
    session: DatabaseSession,
):
    result = reject_club_request(request_id, decision.rejection_reason, user, session)
    notify_club_request_decision(
        background_tasks,
        session,
        requested_by_user_id=result.requested_by,
        club_name=result.proposed_name,
        approved=False,
        reason=decision.rejection_reason,
    )
    return result


@router.get("/admin/overview", response_model=AdminOverviewResponse)
def admin_overview(user: CurrentUser, session: DatabaseSession) -> AdminOverviewResponse:
    return get_admin_overview(user, session)


@router.get("/admin/clubs", response_model=AdminClubListResponse)
def admin_clubs(
    user: CurrentUser,
    session: DatabaseSession,
    status_filter: str | None = Query(default=None, alias="status"),
    search: str | None = None,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
) -> AdminClubListResponse:
    return list_admin_clubs(
        user,
        session,
        status_filter=status_filter,
        search=search,
        page=page,
        page_size=page_size,
    )


@router.post("/admin/clubs/{club_id}/suspend", response_model=ClubSummary)
def admin_suspend_club(
    club_id: int,
    background_tasks: BackgroundTasks,
    user: CurrentUser,
    session: DatabaseSession,
) -> ClubSummary:
    result = suspend_club(club_id, user, session)
    notify_club_status_changed(
        session,
        club_id=result.id,
        club_name=result.name,
        suspended=True,
        background_tasks=background_tasks,
    )
    return result


@router.post("/admin/clubs/{club_id}/reactivate", response_model=ClubSummary)
def admin_reactivate_club(
    club_id: int,
    background_tasks: BackgroundTasks,
    user: CurrentUser,
    session: DatabaseSession,
) -> ClubSummary:
    result = reactivate_club(club_id, user, session)
    notify_club_status_changed(
        session,
        club_id=result.id,
        club_name=result.name,
        suspended=False,
        background_tasks=background_tasks,
    )
    return result
