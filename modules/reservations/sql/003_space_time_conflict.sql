BEGIN;

SET LOCAL search_path TO public;

CREATE EXTENSION IF NOT EXISTS btree_gist WITH SCHEMA public;

ALTER TABLE public.reservations
ADD CONSTRAINT reservations_no_space_overlap
EXCLUDE USING gist (
    space_id WITH =,
    (tsrange(
        reserve_date + start_time,
        reserve_date + end_time,
        '[)'
    )) WITH &&
)
WHERE (
    status IN (
        '已申請',
        '審核中',
        '審核通過',
        '已借用'
    )
);

COMMIT;
