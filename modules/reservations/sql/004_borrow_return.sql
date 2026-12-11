BEGIN;

SET LOCAL search_path TO public;

ALTER TABLE public.reservations
DROP CONSTRAINT reservations_status_check,
DROP CONSTRAINT reservations_no_space_overlap,
ADD COLUMN borrowed_at TIMESTAMPTZ,
ADD COLUMN returned_at TIMESTAMPTZ;

ALTER TABLE public.reservations
ADD CONSTRAINT reservations_status_check
CHECK (status IN ('待申請','已申請','審核中','審核通過','已借出','已歸還','退件'));

ALTER TABLE public.reservations
ADD CONSTRAINT reservations_no_space_overlap
EXCLUDE USING gist (
    space_id WITH =,
    (tsrange(reserve_date + start_time,
             reserve_date + end_time, '[)')) WITH &&
)
WHERE (status IN ('已申請','審核中','審核通過','已借出','已歸還'));


ALTER TABLE public.reservations
ADD CONSTRAINT reservations_checkout_check CHECK (
    (status = '已借出' AND borrowed_at IS NOT NULL AND returned_at IS NULL)
    OR
    (status = '已歸還' AND borrowed_at IS NOT NULL
        AND returned_at IS NOT NULL AND returned_at >= borrowed_at)
    OR
    (status NOT IN ('已借出','已歸還')
        AND borrowed_at IS NULL AND returned_at IS NULL)
);

COMMIT;
