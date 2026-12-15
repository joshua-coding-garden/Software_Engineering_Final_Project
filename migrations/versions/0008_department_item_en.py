"""系所中英對照表、物品英文名稱

Revision ID: 0008
Revises: 0007
Create Date: 2026-12-15
"""
from alembic import op

revision = "0008"
down_revision = "0007"
branch_labels = None
depends_on = None

UPGRADE = (
    "ALTER TABLE items ADD COLUMN item_name_en VARCHAR(150)",
    "COMMENT ON COLUMN items.item_name_en IS '物品英文名稱，顯示在中文名稱下面；NULL 表示只顯示中文'",
    """
    CREATE TABLE departments (
        name VARCHAR(100) PRIMARY KEY,
        name_en VARCHAR(200) NOT NULL
    )
    """,
    "COMMENT ON TABLE departments IS '系所中英對照；users、courses、reservations 的系所欄位仍是文字，用名稱對照英文'",
    "COMMENT ON COLUMN departments.name IS '中文系所名稱，要和各表的系所文字完全相同'",
    "COMMENT ON COLUMN departments.name_en IS '英文系所名稱'",
)

DOWNGRADE = (
    "DROP TABLE departments",
    "ALTER TABLE items DROP COLUMN item_name_en",
)


def upgrade() -> None:
    for statement in UPGRADE:
        op.execute(statement)


def downgrade() -> None:
    for statement in DOWNGRADE:
        op.execute(statement)
