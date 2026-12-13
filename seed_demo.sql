-- 全組共用的示範資料：空間查詢、借用預約、課程排課三個模組看的是同一份資料。
-- 例如「軟體工程／427／王大明老師／星期一 b–d 節」會同時出現在：
--   課程排課（週課表、課程清單、學生找課與我的課表）
--   教室借用週表（427 每週一 b–d 節是深藍色的課程）、全部教室總表
-- 而且借用申請不能借 427 星期一 09:10–12:00。
--
-- 執行順序（pgAdmin 依序開檔、按 F5）：
--   1. schema.sql                          空間
--   2. schema_users.sql                    帳號
--   3. schema_courses.sql                  課程、選課
--   4. modules/reservations/sql/schema.sql 借用（全新資料庫才需要）
--   5. modules/reservations/sql/seed.sql   借用物品（全新資料庫才需要）
--   6. 這個檔案
--
-- 可以重複執行：已經有的資料不會重複新增，也不會改掉在畫面上設定過的教室狀態。
-- 借用紀錄的日期以「執行當天」所在的那一週為準（上週、今天、下週）。
-- 想讓日期跟著更新：先執行 DELETE FROM reservations WHERE description LIKE '示範資料%';
-- 再執行這個檔案。

BEGIN;


-- ==========================================
-- 1. 教室可否借用（空間查詢、空間管理、借用申請、教室週表共用）
--    只設定還沒設定過的教室；三種狀態都有例子
-- ==========================================

-- 一般教室、階梯教室、會議室、會議廳、研討室：開放借用
UPDATE spaces SET is_bookable = TRUE, updated_at = NOW()
WHERE is_bookable IS NULL
  AND room_code IN ('B11', 'B15', 'B24', '109', '112', '115', '217', '228',
                    '255', '260', '268', '371', '427', '443', '451');

-- 辦公室、系辦、教師研究室：不開放借用
UPDATE spaces SET is_bookable = FALSE, updated_at = NOW()
WHERE is_bookable IS NULL
  AND room_code IN ('429', '431', '5100');

-- 404 國企系研究生研究室保留空白：「尚未確認可否借用」的例子


-- ==========================================
-- 2. 課程（每週固定時段）
--    節次：a 08:10 b 09:10 c 10:10 d 11:10 z 12:10 e 13:30 f 14:30 g 15:30，每節 50 分鐘
--    星期一～日、時間另訂、四個開課系所、兩位老師和「尚未指派」都有例子
-- ==========================================

INSERT INTO courses (course_name, department, credits, teacher_id, weekday,
                     start_time, end_time, space_id, notes)
SELECT v.course_name,
       v.department,
       v.credits,
       u.id,
       v.weekday,
       v.start_time::time,
       v.end_time::time,
       s.space_id,
       v.notes
FROM (VALUES
    ('軟體工程',                 '資訊管理學系', 3, 'wang', 1,    '09:10', '12:00', '427', NULL),
    ('會計學',                   '管理學院',     3, 'lee',  1,    '13:30', '15:20', '443', NULL),
    ('管理資訊系統',             '資訊管理學系', 3, 'lee',  2,    '09:10', '12:00', '443', NULL),
    ('資訊管理研討（碩）',       '資訊管理學系', 3, 'wang', 2,    '09:10', '12:00', '451', NULL),
    ('財務管理',                 '財務金融學系', 3, 'lee',  2,    '13:30', '16:20', '217', NULL),
    ('組織行為',                 '管理學院',     3, 'wang', 2,    '13:30', '16:20', '115', NULL),
    ('行銷管理',                 '管理學院',     3, 'lee',  3,    '09:10', '12:00', '112', NULL),
    ('資料庫系統',               '資訊管理學系', 3, 'wang', 3,    '13:30', '16:20', '427', NULL),
    ('統計學',                   '管理學院',     3, 'lee',  3,    '14:30', '16:20', '427', '示範：與資料庫系統同教室衝堂'),
    ('程式設計',                 '資訊管理學系', 3, 'wang', 4,    '10:10', '12:00', 'B15', NULL),
    ('系統分析',                 '資訊管理學系', 3, 'wang', 4,    '11:10', '13:00', '443', '示範：與程式設計同老師衝堂'),
    ('經濟學',                   '管理學院',     3, NULL,   4,    '13:30', '15:20', '228', '示範：尚未指派老師'),
    ('國際企業研究方法（碩）',   '國際企業學系', 3, 'lee',  4,    '13:30', '16:20', '404', '示範：教室尚未確認可否借用'),
    ('作業研究',                 '資訊管理學系', 2, 'lee',  5,    '09:10', '11:00', '228', NULL),
    ('投資學',                   '財務金融學系', 2, 'wang', 5,    '13:30', '15:20', '217', NULL),
    ('國際企業管理',             '國際企業學系', 2, 'lee',  5,    '13:30', '15:20', '371', '示範：學生不能和投資學同時選（同時段）'),
    ('策略管理（在職專班）',     '管理學院',     3, 'lee',  6,    '09:10', '12:00', 'B24', '示範：星期六上課'),
    ('創新創業講座（在職專班）', '管理學院',     2, 'wang', 7,    '13:30', '15:20', '260', '示範：星期日上課'),
    ('專題（一）',               '資訊管理學系', 1, 'wang', NULL, NULL,    NULL,    NULL,  '示範：時間另訂')
) AS v (course_name, department, credits, username, weekday, start_time, end_time, room_code, notes)
LEFT JOIN users u ON u.username = v.username
LEFT JOIN spaces s ON s.room_code = v.room_code
WHERE NOT EXISTS (SELECT 1 FROM courses c WHERE c.course_name = v.course_name);


-- ==========================================
-- 3. 學生選課（陳同學的我的課表：12 學分，沒有衝堂）
-- ==========================================

INSERT INTO course_enrollments (user_id, course_id)
SELECT u.id, c.course_id
FROM (VALUES
    ('student1', '軟體工程'),
    ('student1', '管理資訊系統'),
    ('student1', '資料庫系統'),
    ('student1', '作業研究'),
    ('student1', '專題（一）')
) AS v (username, course_name)
JOIN users u ON u.username = v.username
JOIN courses c ON c.course_name = v.course_name
ON CONFLICT DO NOTHING;


-- ==========================================
-- 4. 借用紀錄：七種狀態、三種申請人身分、六種借用物品都有例子
--    day_offset：本週一 + 幾天（負數是上週、7 以上是下週）；NULL 表示今天
--    借用時段都避開那間教室的上課時間（同一份課程資料）
-- ==========================================

INSERT INTO reservations (
    user_id, space_id, reserve_date, start_time, end_time,
    event_name, event_host, participants, participant_count, description, status,
    applicant_role, applicant_name, applicant_department, applicant_email, applicant_phone,
    review_comment, reviewed_at, borrowed_at, returned_at
)
SELECT u.id,
       s.space_id,
       d.reserve_date,
       v.start_time::time,
       v.end_time::time,
       v.event_name,
       v.event_host,
       v.participants,
       v.participant_count,
       '示範資料：' || v.note,
       v.status,
       CASE u.role WHEN 'admin' THEN '行政人員' WHEN 'teacher' THEN '教師' ELSE '學生' END,
       u.name,
       u.department,
       u.email,
       v.phone,
       v.review_comment,
       -- 審核時間：借用日前一天上午 10 點，但不會晚於現在
       CASE WHEN v.status IN ('審核通過', '退件', '已借出', '已歸還')
            THEN LEAST(NOW(), (d.reserve_date - 1 + TIME '10:00') AT TIME ZONE 'Asia/Taipei')
       END,
       -- 借出時間：已借出是現在，已歸還是開始前 10 分鐘
       CASE v.status
            WHEN '已借出' THEN NOW()
            WHEN '已歸還' THEN (d.reserve_date + v.start_time::time - INTERVAL '10 minutes') AT TIME ZONE 'Asia/Taipei'
       END,
       -- 歸還時間：結束後 10 分鐘
       CASE WHEN v.status = '已歸還'
            THEN (d.reserve_date + v.end_time::time + INTERVAL '10 minutes') AT TIME ZONE 'Asia/Taipei'
       END
FROM (VALUES
    ('已歸還',   'student1', '451', -5,   '18:30', '20:30', '資管系讀書會',            '資管系學會',     '資管系學生',         12,  '0900-000-004', NULL,
     '上週三晚上，已歸還'),
    ('已借出',   'wang',     'B11', NULL, '13:30', '16:20', '產業講座：AI 與數位轉型', '資訊管理學系',   '管理學院師生',       80,  '0900-000-002', '核准',
     '今天下午，鑰匙已借出'),
    ('審核通過', 'admin',    '109', 7,    '09:10', '12:00', '管理學院院務會議',        '管理學院系辦',   '院內教師',           25,  '0900-000-001', '核准',
     '下週一上午'),
    ('審核通過', 'wang',     '427', 8,    '13:30', '16:20', '資料庫系統補課',          '資訊管理學系',   '資料庫系統修課學生', 40,  '0900-000-002', '核准，427 星期二下午沒有排課',
     '下週二下午'),
    ('審核中',   'lee',      '255', 9,    '13:30', '15:20', '資管系課程委員會',        '資訊管理學系',   '資管系教師',         10,  '0900-000-003', NULL,
     '下週三下午'),
    ('已申請',   'student1', '443', 9,    '18:30', '20:20', '程式設計期末專題排練',    '程式設計第三組', '組員',               6,   '0900-000-004', NULL,
     '下週三晚上'),
    ('待申請',   'wang',     '427', 10,   '18:30', '20:20', '資料庫系統期末複習',      '資訊管理學系',   '資料庫系統修課學生', 40,  '0900-000-002', NULL,
     '下週四晚上，草稿尚未送出'),
    ('退件',     'student1', '260', 11,   '18:30', '21:00', '社團成果發表',            '吉他社',         '社員與來賓',         60,  '0900-000-004', '大型會議廳需由系學會或教師提出申請',
     '下週五晚上，已退件'),
    ('審核通過', 'admin',    '268', 12,   '09:10', '12:00', '管理學院招生說明會',      '管理學院系辦',   '高中生與家長',       200, '0900-000-001', '核准',
     '下週六上午')
) AS v (status, username, room_code, day_offset, start_time, end_time, event_name, event_host,
        participants, participant_count, phone, review_comment, note)
CROSS JOIN LATERAL (
    SELECT COALESCE(date_trunc('week', CURRENT_DATE)::date + v.day_offset, CURRENT_DATE) AS reserve_date
) AS d
JOIN users u ON u.username = v.username
JOIN spaces s ON s.room_code = v.room_code
WHERE NOT EXISTS (SELECT 1 FROM reservations r WHERE r.event_name = v.event_name);


-- 借用物品（物品由 modules/reservations/sql/seed.sql 建立）
INSERT INTO reservation_items (reservation_id, item_id)
SELECT r.id, i.id
FROM (VALUES
    ('資管系讀書會',            '投影筆'),
    ('資管系讀書會',            'HDMI線'),
    ('產業講座：AI 與數位轉型', '鑰匙'),
    ('產業講座：AI 與數位轉型', '簡報筆'),
    ('管理學院院務會議',        '筆電'),
    ('管理學院院務會議',        'HDMI線'),
    ('資料庫系統補課',          '投影筆'),
    ('資管系課程委員會',        '筆電'),
    ('程式設計期末專題排練',    '筆電'),
    ('程式設計期末專題排練',    'HDMI線'),
    ('資料庫系統期末複習',      '簡報筆'),
    ('社團成果發表',            '折疊椅'),
    ('管理學院招生說明會',      '鑰匙'),
    ('管理學院招生說明會',      '折疊椅')
) AS v (event_name, item_name)
JOIN reservations r ON r.event_name = v.event_name AND r.description LIKE '示範資料%'
JOIN items i ON i.item_name = v.item_name
ON CONFLICT DO NOTHING;

COMMIT;
