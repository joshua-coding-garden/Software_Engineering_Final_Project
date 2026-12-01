BEGIN;

ALTER TABLE public.reservations
ADD COLUMN IF NOT EXISTS review_comment TEXT,
ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ;

ALTER TABLE public.reservations
DROP CONSTRAINT IF EXISTS reservations_status_check;

ALTER TABLE public.reservations
ADD CONSTRAINT reservations_status_check
CHECK (
    status IN (
        '待申請',
        '已申請',
        '審核中',
        '審核通過',
        '已借用',
        '退件'
    )
);

COMMIT;