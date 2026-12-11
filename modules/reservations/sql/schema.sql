BEGIN;

CREATE TABLE public.users (
    id SERIAL PRIMARY KEY,
    role VARCHAR(30) NOT NULL,
    name VARCHAR(100) NOT NULL,
    department VARCHAR(100) NOT NULL,
    email VARCHAR(150) UNIQUE NOT NULL,
    phone VARCHAR(30)
);

CREATE TABLE public.items (
    id SERIAL PRIMARY KEY,
    item_name VARCHAR(100) UNIQUE NOT NULL
);

CREATE TABLE public.reservations (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES public.users(id),
    space_id BIGINT NOT NULL REFERENCES public.spaces(space_id),
    reserve_date DATE NOT NULL,
    start_time TIME NOT NULL,
    end_time TIME NOT NULL,
    event_name VARCHAR(150) NOT NULL,
    event_host VARCHAR(100) NOT NULL,
    participants VARCHAR(150) NOT NULL,
    participant_count INTEGER NOT NULL CHECK (participant_count > 0),
    description TEXT,
    status VARCHAR(30) NOT NULL DEFAULT '待申請'
        CHECK (status IN (
            '待申請',
            '已申請',
            '審核中',
            '審核通過',
            '已借出', '已歸還',
            '退件'
        )),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    applicant_role VARCHAR(30),
    applicant_name VARCHAR(100),
    applicant_department VARCHAR(100),
    applicant_email VARCHAR(150),
    applicant_phone VARCHAR(30),
    review_comment TEXT,
    reviewed_at TIMESTAMPTZ,
    borrowed_at TIMESTAMPTZ,
    returned_at TIMESTAMPTZ,
    CHECK (end_time > start_time)
);

CREATE TABLE public.reservation_items (
    reservation_id INTEGER NOT NULL
        REFERENCES public.reservations(id) ON DELETE CASCADE,
    item_id INTEGER NOT NULL
        REFERENCES public.items(id),
    PRIMARY KEY (reservation_id, item_id)
);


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
        '已借出', '已歸還'
    )
);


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