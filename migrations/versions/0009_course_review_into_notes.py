"""課程的退回原因併進備註

退回原因和備註原本是兩個欄位，畫面上同一門課會出現兩段不一樣的說明。
改成退回時把原因直接寫進備註（取代原本的備註），所以拿掉 review_comment 欄位：
已經被退回的課，原因先搬到備註，再刪掉欄位。

Revision ID: 0009
Revises: 0008
Create Date: 2026-12-16
"""
from alembic import op

revision = "0009"
down_revision = "0008"
branch_labels = None
depends_on = None

UPGRADE = (
    """
    UPDATE courses
    SET notes = review_comment
    WHERE status = 'rejected' AND review_comment IS NOT NULL
    """,
    "ALTER TABLE courses DROP COLUMN review_comment",
)

# 退回前的備註已經被原因取代，回不去；舊版程式顯示原因的地方改用備註的內容
DOWNGRADE = (
    "ALTER TABLE courses ADD COLUMN review_comment TEXT",
    "COMMENT ON COLUMN courses.review_comment IS '管理員的審核意見'",
    "UPDATE courses SET review_comment = notes WHERE status = 'rejected'",
)


def upgrade() -> None:
    for statement in UPGRADE:
        op.execute(statement)


def downgrade() -> None:
    for statement in DOWNGRADE:
        op.execute(statement)
