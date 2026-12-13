"""帳號註冊審核：學號、審核狀態、老師邀請碼

Revision ID: 0002
Revises: 0001
Create Date: 2026-12-13
"""
from alembic import op

revision = "0002"
down_revision = "0001"
branch_labels = None
depends_on = None

UPGRADE = (
    "ALTER TABLE users ADD COLUMN student_id VARCHAR(20) CONSTRAINT users_student_id_key UNIQUE",
    """
    ALTER TABLE users ADD COLUMN status VARCHAR(10) NOT NULL DEFAULT 'approved'
        CONSTRAINT users_status_check CHECK (status IN ('pending', 'approved', 'rejected'))
    """,
    "ALTER TABLE users ALTER COLUMN status SET DEFAULT 'pending'",
    "COMMENT ON COLUMN users.student_id IS '學號：學生註冊時從學校信箱擷取，老師和管理員是 NULL'",
    "COMMENT ON COLUMN users.status IS '註冊審核：pending=審核中，approved=已核准，rejected=未通過；只有 approved 可以登入'",
    "COMMENT ON COLUMN users.is_active IS 'FALSE=帳號已停用（例如畢業、離職），不能登入'",

    """
    CREATE TABLE invite_codes (
        code VARCHAR(20) PRIMARY KEY,
        note VARCHAR(100),
        created_by INTEGER REFERENCES users (id) ON DELETE SET NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        expires_at TIMESTAMPTZ NOT NULL,
        used_by INTEGER REFERENCES users (id) ON DELETE SET NULL,
        used_at TIMESTAMPTZ
    )
    """,
    "COMMENT ON TABLE invite_codes IS '老師邀請碼：管理員產生，老師註冊時輸入，註冊後直接是已核准的老師帳號'",
    "COMMENT ON COLUMN invite_codes.note IS '備註，例如要給哪位老師'",
    "COMMENT ON COLUMN invite_codes.used_by IS '用這組邀請碼註冊的帳號；NULL 表示還沒用過'",
)

DOWNGRADE = (
    "DROP TABLE invite_codes",
    "ALTER TABLE users DROP COLUMN status",
    "ALTER TABLE users DROP COLUMN student_id",
)


def upgrade() -> None:
    for statement in UPGRADE:
        op.execute(statement)


def downgrade() -> None:
    for statement in DOWNGRADE:
        op.execute(statement)
