-- 全組共用的示範資料：空間查詢、借用預約、課程排課三個模組看的是同一份資料。
-- 例如「軟體工程／427／王大明老師／星期一 b–d 節」會同時出現在：
--   課程排課（週課表、課程清單、學生找課與我的課表）
--   教室借用週表（427 每週一 b–d 節是深藍色的課程）、全部教室總表
-- 而且借用申請不能借 427 星期一 09:10–12:00。
--
-- 執行順序（pgAdmin 依序開檔、按 F5）：
--   1. schema.sql                                    空間
--   2. schema_users.sql                              帳號、邀請碼
--   3. schema_courses.sql                            課程、選課
--   4. modules/reservations/sql/schema.sql           借用（全新資料庫才需要）
--   5. modules/reservations/sql/seed.sql             借用物品（全新資料庫才需要）
--   6. modules/reservations/sql/005_item_quantity.sql 物品數量
--   7. 這個檔案
-- 舊資料庫只要重跑 2、3、6，再跑這個檔案。
--
-- 示範帳號（密碼）：
--   admin（admin123）                 管理員
--   wang、lee、lin（teacher123）      老師；lin 是用邀請碼註冊的
--   student1（student123）            學生，學號 111213001
--   111213002（student123）           學生，註冊後等待審核，還不能登入
--   111213003（student123）           學生，註冊申請被退回，不能登入
--   110213005（student123）           學生，已畢業、帳號停用，不能登入
--
-- 可以重複執行：已經有的資料不會重複新增，也不會改掉在畫面上設定過的資料。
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
-- 2. 帳號：三種身分、三種審核狀態、停用帳號都有例子
--    學生註冊用學校信箱 s學號@mail1.ncnu.edu.tw，帳號就是學號
-- ==========================================

-- 陳同學改成學校信箱，補上學號（帳號 student1 不變）
UPDATE users
SET student_id = '111213001', email = 's111213001@mail1.ncnu.edu.tw'
WHERE username = 'student1' AND student_id IS NULL;

INSERT INTO users (username, password, name, role, department, email, phone,
                   student_id, status, is_active) VALUES
    ('lin',       'teacher123', '林志明老師', 'teacher', '國際企業學系', 'lin@example.com',
     '0900-000-005', NULL,        'approved', TRUE),
    ('111213002', 'student123', '張小明',     'student', '資訊管理學系', 's111213002@mail1.ncnu.edu.tw',
     NULL,           '111213002', 'pending',  TRUE),
    ('111213003', 'student123', '黃小美',     'student', '財務金融學系', 's111213003@mail1.ncnu.edu.tw',
     NULL,           '111213003', 'rejected', TRUE),
    ('110213005', 'student123', '吳大華',     'student', '國際企業學系', 's110213005@mail1.ncnu.edu.tw',
     NULL,           '110213005', 'approved', FALSE)
ON CONFLICT DO NOTHING;


-- ==========================================
-- 3. 老師邀請碼：未使用、已使用、已過期都有例子
-- ==========================================

INSERT INTO invite_codes (code, note, created_by, created_at, expires_at, used_by, used_at)
SELECT v.code,
       v.note,
       a.id,
       NOW() + v.created_offset,
       NOW() + v.expires_offset,
       u.id,
       CASE WHEN u.id IS NOT NULL THEN NOW() + v.used_offset END
FROM (VALUES
    ('DEMO2026', '示範：還沒用過，可以拿來註冊老師帳號', INTERVAL '0 days',   INTERVAL '30 days',  NULL,  NULL),
    ('LIN2026A', '示範：林志明老師已經用這組註冊',       INTERVAL '-10 days', INTERVAL '20 days',  'lin', INTERVAL '-9 days'),
    ('OLD2025X', '示範：已經過期，不能再用',             INTERVAL '-40 days', INTERVAL '-10 days', NULL,  NULL)
) AS v (code, note, created_offset, expires_offset, used_username, used_offset)
JOIN users a ON a.username = 'admin'
LEFT JOIN users u ON u.username = v.used_username
ON CONFLICT (code) DO NOTHING;


-- ==========================================
-- 4. 課程（每週固定時段）
--    節次：a 08:10 b 09:10 c 10:10 d 11:10 z 12:10 e 13:30 f 14:30 g 15:30，每節 50 分鐘
--    星期一～日、時間另訂、六個開課單位、三位老師和「尚未指派」都有例子
--    領域類別：必修、選修、通識、體育；開課審核：已核准、審核中、退回
-- ==========================================

CREATE TEMP TABLE demo_courses (
    course_code VARCHAR(20),
    course_name VARCHAR(120),
    category VARCHAR(10),
    department VARCHAR(60),
    credits SMALLINT,
    username VARCHAR(50),
    weekday SMALLINT,
    start_time TIME,
    end_time TIME,
    room_code VARCHAR(20),
    status VARCHAR(10),
    review_comment TEXT,
    notes TEXT
) ON COMMIT DROP;

INSERT INTO demo_courses VALUES
    ('IM3011', '軟體工程',                 '必修', '資訊管理學系', 3, 'wang', 1,    '09:10', '12:00', '427',  'approved', NULL, NULL),
    ('MG1001', '會計學',                   '必修', '管理學院',     3, 'lee',  1,    '13:30', '15:20', '443',  'approved', NULL, NULL),
    ('IM2021', '管理資訊系統',             '必修', '資訊管理學系', 3, 'lee',  2,    '09:10', '12:00', '443',  'approved', NULL, NULL),
    ('IM5011', '資訊管理研討（碩）',       '必修', '資訊管理學系', 3, 'wang', 2,    '09:10', '12:00', '451',  'approved', NULL, NULL),
    ('FN2011', '財務管理',                 '必修', '財務金融學系', 3, 'lee',  2,    '13:30', '16:20', '217',  'approved', NULL, NULL),
    ('MG2031', '組織行為',                 '選修', '管理學院',     3, 'wang', 2,    '13:30', '16:20', '115',  'approved', NULL, NULL),
    ('MG2021', '行銷管理',                 '選修', '管理學院',     3, 'lee',  3,    '09:10', '12:00', '112',  'approved', NULL, NULL),
    ('IM2041', '資料庫系統',               '必修', '資訊管理學系', 3, 'wang', 3,    '13:30', '16:20', '427',  'approved', NULL, NULL),
    ('MG1011', '統計學',                   '必修', '管理學院',     3, 'lee',  3,    '14:30', '16:20', '427',  'approved', NULL, '示範：與資料庫系統同教室衝堂'),
    ('IM1011', '程式設計',                 '必修', '資訊管理學系', 3, 'wang', 4,    '10:10', '12:00', 'B15',  'approved', NULL, NULL),
    ('IM3021', '系統分析',                 '必修', '資訊管理學系', 3, 'wang', 4,    '11:10', '13:00', '443',  'approved', NULL, '示範：與程式設計同老師衝堂'),
    ('MG1021', '經濟學',                   '必修', '管理學院',     3, NULL,   4,    '13:30', '15:20', '228',  'approved', NULL, '示範：尚未指派老師'),
    ('IB5021', '國際企業研究方法（碩）',   '必修', '國際企業學系', 3, 'lee',  4,    '13:30', '16:20', '404',  'approved', NULL, '示範：教室尚未確認可否借用'),
    ('IM3031', '作業研究',                 '選修', '資訊管理學系', 2, 'lee',  5,    '09:10', '11:00', '228',  'approved', NULL, NULL),
    ('FN3021', '投資學',                   '選修', '財務金融學系', 2, 'wang', 5,    '13:30', '15:20', '217',  'approved', NULL, NULL),
    ('IB2011', '國際企業管理',             '必修', '國際企業學系', 2, 'lee',  5,    '13:30', '15:20', '371',  'approved', NULL, '示範：學生不能和投資學同時選（同時段）'),
    ('MG7011', '策略管理（在職專班）',     '選修', '管理學院',     3, 'lee',  6,    '09:10', '12:00', 'B24',  'approved', NULL, '示範：星期六上課'),
    ('MG7021', '創新創業講座（在職專班）', '選修', '管理學院',     2, 'wang', 7,    '13:30', '15:20', '260',  'approved', NULL, '示範：星期日上課'),
    ('IM4011', '專題（一）',               '必修', '資訊管理學系', 1, 'wang', NULL, NULL,    NULL,    NULL,   'approved', NULL, '示範：時間另訂'),
    ('GE1021', '通識：AI 與社會',          '通識', '通識教育中心', 2, 'lin',  4,    '08:10', '10:00', '268',  'approved', NULL, '示範：通識課'),
    ('PE1011', '體育：羽球',               '體育', '體育室',       0, NULL,   3,    '08:10', '10:00', NULL,   'approved', NULL, '示範：體育課在體育館上課，不在管理學院，所以沒有教室'),
    ('IB3031', '國際行銷',                 '選修', '國際企業學系', 3, 'lin',  3,    '13:30', '16:20', '371',  'pending',  NULL, '示範：老師申請開課，等待管理員審核'),
    ('IM4031', '區塊鏈應用',               '選修', '資訊管理學系', 3, 'wang', 1,    '13:30', '16:20', '427',  'rejected',
     '427 星期一下午保留給系上專題演講，請改排其他時段後再送審', '示範：管理員退回的開課申請');

INSERT INTO courses (course_code, course_name, category, department, credits, teacher_id,
                     weekday, start_time, end_time, space_id, status, review_comment,
                     reviewed_at, notes)
SELECT d.course_code,
       d.course_name,
       d.category,
       d.department,
       d.credits,
       u.id,
       d.weekday,
       d.start_time,
       d.end_time,
       s.space_id,
       d.status,
       d.review_comment,
       CASE WHEN d.status = 'rejected' THEN NOW() - INTERVAL '2 days' END,
       d.notes
FROM demo_courses d
LEFT JOIN users u ON u.username = d.username
LEFT JOIN spaces s ON s.room_code = d.room_code
WHERE NOT EXISTS (SELECT 1 FROM courses c WHERE c.course_name = d.course_name)
  AND NOT EXISTS (SELECT 1 FROM courses c WHERE c.course_code = d.course_code);

-- 之前就建好的課（舊版 schema_courses.sql、舊版這個檔案）補上課號和領域類別
UPDATE courses c
SET course_code = d.course_code, category = d.category, updated_at = NOW()
FROM demo_courses d
WHERE c.course_name = d.course_name
  AND c.course_code IS NULL
  AND NOT EXISTS (SELECT 1 FROM courses x WHERE x.course_code = d.course_code);


-- ==========================================
-- 5. 學生選課（陳同學的我的課表：14 學分，沒有衝堂）
-- ==========================================

INSERT INTO course_enrollments (user_id, course_id)
SELECT u.id, c.course_id
FROM (VALUES
    ('student1', '軟體工程'),
    ('student1', '管理資訊系統'),
    ('student1', '資料庫系統'),
    ('student1', '作業研究'),
    ('student1', '專題（一）'),
    ('student1', '通識：AI 與社會'),
    ('student1', '體育：羽球')
) AS v (username, course_name)
JOIN users u ON u.username = v.username
JOIN courses c ON c.course_name = v.course_name
ON CONFLICT DO NOTHING;


-- ==========================================
-- 6. 借用物品數量：有數量、不計數量、停用都有例子
--    （物品由 modules/reservations/sql/seed.sql 建立，數量欄位由 005_item_quantity.sql 新增）
-- ==========================================

-- 鑰匙跟著教室走、投影筆不需要登記數量，維持 NULL（不計數量）
UPDATE items i
SET quantity = v.quantity
FROM (VALUES
    ('筆電',   4),
    ('HDMI線', 5),
    ('折疊椅', 60),
    ('簡報筆', 3)
) AS v (item_name, quantity)
WHERE i.item_name = v.item_name
  AND i.quantity IS NULL;

INSERT INTO items (item_name, quantity, is_active) VALUES
    ('無線麥克風',     2, TRUE),
    ('舊型單槍投影機', 1, FALSE)   -- 停用的例子：借用表單不會列出
ON CONFLICT (item_name) DO NOTHING;


-- ==========================================
-- 7. 借用紀錄：七種狀態、三種申請人身分都有例子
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


-- 借用物品和數量：
--   今天下午產業講座借走 2 支無線麥克風 → 今天下午可借 0 支
--   下週六招生說明會借走 50 張折疊椅 → 那個時段只剩 10 張
--   草稿（待申請）、退件的申請不占數量
INSERT INTO reservation_items (reservation_id, item_id, quantity)
SELECT r.id, i.id, v.quantity
FROM (VALUES
    ('資管系讀書會',            '投影筆',     1),
    ('資管系讀書會',            'HDMI線',     1),
    ('產業講座：AI 與數位轉型', '鑰匙',       1),
    ('產業講座：AI 與數位轉型', '簡報筆',     1),
    ('產業講座：AI 與數位轉型', '無線麥克風', 2),
    ('管理學院院務會議',        '筆電',       1),
    ('管理學院院務會議',        'HDMI線',     1),
    ('資料庫系統補課',          '投影筆',     1),
    ('資管系課程委員會',        '筆電',       1),
    ('程式設計期末專題排練',    '筆電',       2),
    ('程式設計期末專題排練',    'HDMI線',     1),
    ('資料庫系統期末複習',      '簡報筆',     1),
    ('社團成果發表',            '折疊椅',     40),
    ('管理學院招生說明會',      '鑰匙',       1),
    ('管理學院招生說明會',      '折疊椅',     50),
    ('管理學院招生說明會',      '無線麥克風', 2)
) AS v (event_name, item_name, quantity)
JOIN reservations r ON r.event_name = v.event_name AND r.description LIKE '示範資料%'
JOIN items i ON i.item_name = v.item_name
ON CONFLICT (reservation_id, item_id) DO UPDATE SET quantity = EXCLUDED.quantity;

COMMIT;
