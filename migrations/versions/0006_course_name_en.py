"""課程英文名稱

Revision ID: 0006
Revises: 0005
Create Date: 2026-12-15
"""
from alembic import op

revision = "0006"
down_revision = "0005"
branch_labels = None
depends_on = None

UPGRADE = (
    "ALTER TABLE courses ADD COLUMN course_name_en VARCHAR(200)",
    "COMMENT ON COLUMN courses.course_name_en IS '英文課名，顯示在中文課名下面；NULL 表示只顯示中文'",
)

DOWNGRADE = (
    "ALTER TABLE courses DROP COLUMN course_name_en",
)


def upgrade() -> None:
    for statement in UPGRADE:
        op.execute(statement)


def downgrade() -> None:
    for statement in DOWNGRADE:
        op.execute(statement)
