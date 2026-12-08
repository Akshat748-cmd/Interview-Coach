from fastapi import Depends, Header
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import get_db
from app.models import User


async def current_user(
    x_user_id: str = Header(default="demo-user", max_length=64),
    s: AsyncSession = Depends(get_db),
) -> User:
    """MVP auth: trust the X-User-Id header. Replace with JWT before launch."""
    user = await s.get(User, x_user_id)
    if user is None:
        user = User(id=x_user_id)
        s.add(user)
        await s.commit()
    return user
