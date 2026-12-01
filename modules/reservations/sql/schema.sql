
-- ==========================================
-- 校園空間與物品預約借用系統
-- Campus Space & Equipment Reservation System
-- Database Schema
-- PostgreSQL 17
-- 僅供獨立開發資料庫初始化
-- ==========================================

BEGIN;

-- ==========================================
-- 01. 使用者資料表
-- ==========================================

CREATE TABLE public.users (
    id SERIAL PRIMARY KEY,
    role VARCHAR(30) NOT NULL,
    name VARCHAR(100) NOT NULL,
    department VARCHAR(100) NOT NULL,
    email VARCHAR(150) UNIQUE NOT NULL,
    phone VARCHAR(30)
);


-- ==========================================
-- 02. 教室資料表
-- ==========================================

CREATE TABLE public.rooms (
    id SERIAL PRIMARY KEY,
    room_name VARCHAR(100) NOT NULL,
    location VARCHAR(150) NOT NULL
);


-- ==========================================
-- 03. 借用物品資料表
-- ==========================================

CREATE TABLE public.items (
    id SERIAL PRIMARY KEY,
    item_name VARCHAR(100) UNIQUE NOT NULL
);


-- ==========================================
-- 04. 借用申請資料表
-- ==========================================

CREATE TABLE public.reservations (

    id SERIAL PRIMARY KEY,

    user_id INTEGER NOT NULL
        REFERENCES public.users(id),

    room_id INTEGER NOT NULL
        REFERENCES public.rooms(id),

    reserve_date DATE NOT NULL,

    start_time TIME NOT NULL,

    end_time TIME NOT NULL,

    event_name VARCHAR(150) NOT NULL,

    event_host VARCHAR(100) NOT NULL,

    participants VARCHAR(150) NOT NULL,

    participant_count INTEGER NOT NULL
        CHECK (participant_count > 0),

    description TEXT,

    status VARCHAR(30) NOT NULL
        DEFAULT '待申請'
        CHECK (
            status IN (
                '待申請',
                '已申請',
                '審核中',
                '審核通過',
                '已借用'
            )
        ),

    created_at TIMESTAMP
        DEFAULT CURRENT_TIMESTAMP,

    CHECK (end_time > start_time)

);


-- ==========================================
-- 05. 借用物品關聯資料表
-- ==========================================

CREATE TABLE public.reservation_items (

    reservation_id INTEGER NOT NULL
        REFERENCES public.reservations(id)
        ON DELETE CASCADE,

    item_id INTEGER NOT NULL
        REFERENCES public.items(id),

    PRIMARY KEY (reservation_id, item_id)

);

COMMIT;
