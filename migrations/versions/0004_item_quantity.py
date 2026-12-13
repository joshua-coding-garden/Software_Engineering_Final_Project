"""借用物品：總數量、停用，每筆申請借幾個

Revision ID: 0004
Revises: 0003
Create Date: 2026-12-13
"""
from alembic import op

revision = "0004"
down_revision = "0003"
branch_labels = None
depends_on = None

UPGRADE = (
    """
    ALTER TABLE items
        ADD COLUMN quantity INTEGER CONSTRAINT items_quantity_check CHECK (quantity >= 0),
        ADD COLUMN is_active BOOLEAN NOT NULL DEFAULT TRUE
    """,
    """
    ALTER TABLE reservation_items
        ADD COLUMN quantity INTEGER NOT NULL DEFAULT 1
            CONSTRAINT reservation_items_quantity_check CHECK (quantity >= 1)
    """,
    "COMMENT ON COLUMN items.quantity IS '總數量；NULL 表示不計數量（例如鑰匙跟著教室走）'",
    "COMMENT ON COLUMN items.is_active IS 'FALSE=停用，借用表單不再列出；有借用紀錄的物品只能停用不能刪除'",
    "COMMENT ON COLUMN reservation_items.quantity IS '這筆申請借用的數量'",
)

DOWNGRADE = (
    "ALTER TABLE reservation_items DROP COLUMN quantity",
    "ALTER TABLE items DROP COLUMN is_active, DROP COLUMN quantity",
)


def upgrade() -> None:
    for statement in UPGRADE:
        op.execute(statement)


def downgrade() -> None:
    for statement in DOWNGRADE:
        op.execute(statement)
