"""新增空間照片

Revision ID: 0010
Revises: 0009
"""
from alembic import op

revision = "0010"
down_revision = "0009"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("""
        CREATE TABLE space_photos (
            photo_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
            space_id BIGINT NOT NULL REFERENCES spaces (space_id) ON DELETE CASCADE,
            position SMALLINT NOT NULL CHECK (position BETWEEN 0 AND 5),
            media_type TEXT NOT NULL CHECK (media_type IN ('image/jpeg', 'image/png', 'image/webp')),
            content BYTEA NOT NULL CHECK (octet_length(content) BETWEEN 1 AND 5242880)
        )
    """)
    op.execute("CREATE INDEX idx_space_photos_order ON space_photos (space_id, position)")


def downgrade() -> None:
    op.execute("DROP TABLE space_photos")
