from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.auth import user_out
from app.api.deps import current_user
from app.db.base import get_db
from app.db.models import Profile, User
from app.schemas.auth import ProfileUpdate, UserOut

router = APIRouter(prefix="/me", tags=["profile"])


@router.get("", response_model=UserOut)
async def get_me(user: User = Depends(current_user)) -> UserOut:
    return user_out(user)


@router.patch("", response_model=UserOut)
async def update_me(
    body: ProfileUpdate, user: User = Depends(current_user), s: AsyncSession = Depends(get_db)
) -> UserOut:
    if user.profile is None:
        user.profile = Profile(user_id=user.id)
    for field, value in body.model_dump(exclude_unset=True).items():
        setattr(user.profile, field, value)
    await s.commit()
    await s.refresh(user, attribute_names=["profile"])
    return user_out(user)
