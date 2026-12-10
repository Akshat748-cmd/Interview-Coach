"""refresh token families

Revision ID: 75a30776e283
Revises: af54eac53724
Create Date: 2026-12-10 12:30:31.889773

"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "75a30776e283"
down_revision: Union[str, Sequence[str], None] = "af54eac53724"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Refresh-token families: multi-tab grace window, absolute session lifetime, revoke reasons.

    Columns are added nullable, existing rows are backfilled (each old token becomes its own
    family, started at its creation time), then made NOT NULL, so this is safe on a live table.
    """
    with op.batch_alter_table("refresh_tokens", schema=None) as batch_op:
        batch_op.add_column(sa.Column("family_id", sa.String(length=32), nullable=True))
        batch_op.add_column(sa.Column("session_started_at", sa.DateTime(timezone=True), nullable=True))
        batch_op.add_column(sa.Column("revoke_reason", sa.String(length=20), nullable=True))
        batch_op.add_column(sa.Column("rotated_at", sa.DateTime(timezone=True), nullable=True))
        batch_op.add_column(sa.Column("replaced_by_id", sa.String(length=32), nullable=True))

    op.execute(
        "UPDATE refresh_tokens SET family_id = id, session_started_at = created_at WHERE family_id IS NULL"
    )

    with op.batch_alter_table("refresh_tokens", schema=None) as batch_op:
        batch_op.alter_column("family_id", existing_type=sa.String(length=32), nullable=False)
        batch_op.alter_column("session_started_at", existing_type=sa.DateTime(timezone=True), nullable=False)
        batch_op.create_index(batch_op.f("ix_refresh_tokens_family_id"), ["family_id"], unique=False)
        batch_op.create_foreign_key(
            "fk_refresh_replaced_by", "refresh_tokens", ["replaced_by_id"], ["id"], ondelete="SET NULL"
        )


def downgrade() -> None:
    with op.batch_alter_table("refresh_tokens", schema=None) as batch_op:
        batch_op.drop_constraint("fk_refresh_replaced_by", type_="foreignkey")
        batch_op.drop_index(batch_op.f("ix_refresh_tokens_family_id"))
        batch_op.drop_column("replaced_by_id")
        batch_op.drop_column("rotated_at")
        batch_op.drop_column("revoke_reason")
        batch_op.drop_column("session_started_at")
        batch_op.drop_column("family_id")
