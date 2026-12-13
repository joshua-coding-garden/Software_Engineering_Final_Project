"""課程：課號、領域類別、開課審核

Revision ID: 0003
Revises: 0002
Create Date: 2026-12-13
"""
from alembic import op

revision = "0003"
down_revision = "0002"
branch_labels = None
depends_on = None

UPGRADE = (
    """
    ALTER TABLE courses
        ADD COLUMN course_code VARCHAR(20) CONSTRAINT courses_course_code_key UNIQUE,
        ADD COLUMN category VARCHAR(10) NOT NULL DEFAULT '選修'
            CONSTRAINT courses_category_check CHECK (category IN ('必修', '選修', '通識', '體育')),
        ADD COLUMN status VARCHAR(10) NOT NULL DEFAULT 'approved'
            CONSTRAINT courses_status_check CHECK (status IN ('pending', 'approved', 'rejected')),
        ADD COLUMN review_comment TEXT,
        ADD COLUMN reviewed_at TIMESTAMPTZ
    """,
    "ALTER TABLE courses ALTER COLUMN status SET DEFAULT 'pending'",
    "CREATE INDEX idx_courses_status ON courses (status)",
    "COMMENT ON COLUMN courses.course_code IS '課程編號（課號）；可以不填，有填就不能重複'",
    "COMMENT ON COLUMN courses.category IS '領域類別：必修、選修、通識、體育'",
    "COMMENT ON COLUMN courses.status IS '開課審核：pending=審核中，approved=已核准，rejected=退回；只有 approved 會占用教室、讓學生選'",
    "COMMENT ON COLUMN courses.review_comment IS '管理員的審核意見'",
)

DOWNGRADE = (
    "DROP INDEX idx_courses_status",
    """
    ALTER TABLE courses
        DROP COLUMN reviewed_at,
        DROP COLUMN review_comment,
        DROP COLUMN status,
        DROP COLUMN category,
        DROP COLUMN course_code
    """,
)


def upgrade() -> None:
    for statement in UPGRADE:
        op.execute(statement)


def downgrade() -> None:
    for statement in DOWNGRADE:
        op.execute(statement)
