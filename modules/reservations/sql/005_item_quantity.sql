-- 物品數量管理（會議紀錄 註2：HDMI線、折疊椅、簡報筆等特別設備要顯示可借數量）
-- 可以重複執行。
--
-- items.quantity：總數量；NULL 表示不計數量（例如鑰匙跟著教室走，每間一把）
-- items.is_active：FALSE 表示停用，借用表單不再列出；已經有借用紀錄的物品不能刪除，只能停用
-- reservation_items.quantity：這筆申請借幾個，預設 1
--
-- 可借數量 = 總數量 − 同一時段「已申請、審核中、審核通過、已借出」的申請借走的數量
-- （草稿、退件、已歸還不占數量）

BEGIN;

ALTER TABLE public.items ADD COLUMN IF NOT EXISTS quantity INTEGER;
ALTER TABLE public.items ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE public.items DROP CONSTRAINT IF EXISTS items_quantity_check;
ALTER TABLE public.items ADD CONSTRAINT items_quantity_check
    CHECK (quantity IS NULL OR quantity >= 0);

ALTER TABLE public.reservation_items ADD COLUMN IF NOT EXISTS quantity INTEGER NOT NULL DEFAULT 1;
ALTER TABLE public.reservation_items DROP CONSTRAINT IF EXISTS reservation_items_quantity_check;
ALTER TABLE public.reservation_items ADD CONSTRAINT reservation_items_quantity_check
    CHECK (quantity >= 1);

COMMENT ON COLUMN public.items.quantity IS '總數量；NULL 表示不計數量';
COMMENT ON COLUMN public.items.is_active IS 'FALSE=停用，借用表單不再列出';
COMMENT ON COLUMN public.reservation_items.quantity IS '這筆申請借用的數量';

COMMIT;
