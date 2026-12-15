"""空間英文名稱

Revision ID: 0007
Revises: 0006
Create Date: 2026-12-15
"""
from alembic import op

revision = "0007"
down_revision = "0006"
branch_labels = None
depends_on = None

UPGRADE = (
    "ALTER TABLE spaces ADD COLUMN room_name_en VARCHAR(200)",
    "COMMENT ON COLUMN spaces.room_name_en IS '空間英文名稱，顯示在中文名稱下面；NULL 表示只顯示中文'",
)

DOWNGRADE = (
    "ALTER TABLE spaces DROP COLUMN room_name_en",
)


def upgrade() -> None:
    for statement in UPGRADE:
        op.execute(statement)


def downgrade() -> None:
    for statement in DOWNGRADE:
        op.execute(statement)
