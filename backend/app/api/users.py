from uuid import UUID

from fastapi import APIRouter, BackgroundTasks, Depends, File, HTTPException, Query, Response, UploadFile, status
from fastapi.responses import RedirectResponse
from sqlalchemy.orm import Session

from app.auth.dependencies import (
    clear_session_cookie,
    get_current_user,
    get_optional_user,
    require_same_origin,
)
from app.core.config import Settings, get_settings
from app.db.session import get_db
from app.models import User
from app.realtime import (
    clear_typing_for_user,
    manager,
    notify_privacy_presence,
)
from app.schemas.account import DeleteAccountRequest, SecurityInfoResponse
from app.schemas.auth import MessageResponse
from app.services.storage import get_avatar_storage
from app.schemas.profile import (
    BlockUserRequest,
    BlockedUserResponse,
    PrivacySettingsResponse,
    PrivacySettingsUpdate,
    PrivateProfileResponse,
    ProfileUpdateRequest,
    PublicProfileResponse,
    UserSearchResponse,
    UserSuggestionResponse,
)
from app.services.account import delete_account, security_info
from app.services.profile import (
    SUSPENDED_DETAIL,
    avatar_file,
    block_user,
    blocked_users,
    can_view_profile,
    get_active_user_by_username,
    privacy_settings,
    private_profile,
    public_profile,
    remove_avatar,
    save_avatar,
    search_users,
    suggest_users,
    unblock_user,
    update_privacy_settings,
    update_profile,
)

router = APIRouter(
    prefix="/api/users",
    tags=["profiles"],
    dependencies=[Depends(require_same_origin)],
)


def _query_text(value: str) -> str:
    text = value.strip()
    if not text:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Search query is required")
    return text


@router.get("/me", response_model=PrivateProfileResponse)
def get_my_profile(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> PrivateProfileResponse:
    return private_profile(db, user)


@router.patch("/me", response_model=PrivateProfileResponse)
def update_my_profile(
    payload: ProfileUpdateRequest,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> PrivateProfileResponse:
    # Ownership is derived exclusively from the authenticated session.
    updated = update_profile(db, user, payload)
    return private_profile(db, updated)


@router.put("/me/avatar", response_model=PrivateProfileResponse)
def upload_my_avatar(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
    settings: Settings = Depends(get_settings),
) -> PrivateProfileResponse:
    updated = save_avatar(db, user, file, settings)
    return private_profile(db, updated)


@router.delete("/me/avatar", response_model=PrivateProfileResponse)
def delete_my_avatar(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
    settings: Settings = Depends(get_settings),
) -> PrivateProfileResponse:
    updated = remove_avatar(db, user, settings)
    return private_profile(db, updated)


@router.get("/me/settings", response_model=PrivacySettingsResponse)
def get_my_settings(user: User = Depends(get_current_user)) -> PrivacySettingsResponse:
    return privacy_settings(user)


@router.patch("/me/settings", response_model=PrivacySettingsResponse)
def update_my_settings(
    payload: PrivacySettingsUpdate,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> PrivacySettingsResponse:
    was_online_visible = user.show_online_status
    result = update_privacy_settings(db, user, payload)
    background_tasks.add_task(notify_privacy_presence, user.id)
    if was_online_visible and not user.show_online_status:
        background_tasks.add_task(clear_typing_for_user, user.id)
    return result


@router.get("/me/security", response_model=SecurityInfoResponse)
def get_my_security(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> SecurityInfoResponse:
    return security_info(db, user)


@router.get("/me/blocked", response_model=list[BlockedUserResponse])
def get_blocked_users(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> list[BlockedUserResponse]:
    return blocked_users(db, user)


@router.post("/me/blocked", response_model=BlockedUserResponse, status_code=status.HTTP_201_CREATED)
def block_a_user(
    payload: BlockUserRequest,
    response: Response,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> BlockedUserResponse:
    blocked, created = block_user(db, user, payload.user_id)
    if not created:
        response.status_code = status.HTTP_200_OK
    return blocked


@router.delete("/me/blocked/{user_id}", response_model=MessageResponse)
def unblock_a_user(
    user_id: UUID,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> MessageResponse:
    unblock_user(db, user, user_id)
    return MessageResponse(message="User unblocked")


@router.delete("/me", response_model=MessageResponse)
def delete_my_account(
    payload: DeleteAccountRequest,
    response: Response,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
    settings: Settings = Depends(get_settings),
) -> MessageResponse:
    delete_account(db, user, payload, settings)
    clear_session_cookie(response, settings)
    background_tasks.add_task(manager.close_user, user.id)
    return MessageResponse(message="Account deleted")


@router.get("/search", response_model=UserSearchResponse)
def search_people(
    q: str = Query(min_length=1, max_length=80),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=10, ge=1, le=50),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> UserSearchResponse:
    return search_users(db, user, _query_text(q), page, page_size)


@router.get("/suggestions", response_model=UserSuggestionResponse)
def search_suggestions(
    q: str = Query(min_length=1, max_length=80),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> UserSuggestionResponse:
    return suggest_users(db, user, _query_text(q))


@router.get("/{username}", response_model=PublicProfileResponse)
def get_public_profile(
    username: str,
    db: Session = Depends(get_db),
    viewer: User | None = Depends(get_optional_user),
) -> PublicProfileResponse:
    user = get_active_user_by_username(db, username)
    if user is None or not can_view_profile(user, viewer):
        if user is not None and user.profile_visibility == "registered" and viewer is None:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Sign in to view this profile",
            )
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=SUSPENDED_DETAIL)
    return public_profile(db, user, viewer, manager.online_ids())


@router.get("/{username}/avatar", response_model=None)
def get_avatar(
    username: str,
    db: Session = Depends(get_db),
    viewer: User | None = Depends(get_optional_user),
    settings: Settings = Depends(get_settings),
) -> Response | RedirectResponse:
    user = get_active_user_by_username(db, username)
    if user is None or not can_view_profile(user, viewer):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=SUSPENDED_DETAIL)

    image = user.profile_image
    if image is not None:
        try:
            data = get_avatar_storage(settings).get(image.storage_key)
        except HTTPException as exc:
            if exc.status_code != status.HTTP_404_NOT_FOUND:
                raise
        else:
            return Response(
                content=data,
                media_type=image.content_type or "image/webp",
                headers={"Cache-Control": "public, max-age=300", "X-Content-Type-Options": "nosniff"},
            )

    # Older local installs may still have avatars on disk after R2 was enabled.
    stored = avatar_file(user, settings)
    if stored is not None:
        return Response(
            content=stored.read_bytes(),
            media_type=user.profile_image.content_type if user.profile_image else "image/webp",
            headers={"Cache-Control": "public, max-age=300", "X-Content-Type-Options": "nosniff"},
        )

    if user.profile_picture and user.profile_picture.startswith(("https://", "http://")):
        return RedirectResponse(user.profile_picture, status_code=status.HTTP_307_TEMPORARY_REDIRECT)
    raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Avatar not found")
