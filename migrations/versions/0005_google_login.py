"""Add explicit Google OIDC account binding, not automatic email linking."""
from alembic import op

revision = "0005"
down_revision = "0004"
branch_labels = None
depends_on = None


def upgrade():
    op.execute("""CREATE TABLE google_account_links (
        user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        google_sub TEXT NOT NULL UNIQUE,
        google_email TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )""")


def downgrade():
    op.execute("DROP TABLE google_account_links")
