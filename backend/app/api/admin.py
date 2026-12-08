"""SRS FR-10 Admin panel. Sprint 1 ships the RBAC gate + user list; the rest lands in Sprint 4."""

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.auth import user_out
from app.api.deps import require_role
from app.db.base import get_db
from app.db.models import Role, User
from app.schemas.auth import Page

router = APIRouter(
    prefix="/admin",
    tags=["admin"],
    dependencies=[Depends(require_role(Role.admin, Role.super_admin))],
)


@router.get("/users", response_model=Page)
async def list_users(
    q: str | None = Query(default=None, max_length=100),
    page: int = Query(default=1, ge=1),
    size: int = Query(default=20, ge=1, le=50),
    s: AsyncSession = Depends(get_db),
) -> Page:
    stmt = select(User).where(User.deleted_at.is_(None))
    if q:
        stmt = stmt.where(or_(User.email.ilike(f"%{q}%")))
    total = (await s.execute(select(func.count()).select_from(stmt.subquery()))).scalar_one()
    rows = (
        await s.execute(stmt.order_by(User.created_at.desc()).offset((page - 1) * size).limit(size))
    ).scalars()
    return Page(items=[user_out(u) for u in rows], page=page, size=size, total=total)
