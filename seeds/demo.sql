BEGIN;

INSERT INTO spaces (room_code, room_name, space_type, floor_code, capacity, management_unit, is_bookable, source_url) VALUES
    ('B11',  '袁頌西講堂',                 '會議廳',   'B1', 100,  '管理學院', TRUE,  'https://cm.ncnu.edu.tw/'),
    ('B15',  '未來教室',                   '一般教室', 'B1', 40,   '管理學院', TRUE,  'https://cm.ncnu.edu.tw/'),
    ('B24',  '經營管理組列管教室',         '一般教室', 'B1', 80,   '管理學院', TRUE,  'https://cm.ncnu.edu.tw/'),
    ('109',  '多功能會議室',               '會議室',   '1F', NULL, '管理學院', TRUE,  'https://cm.ncnu.edu.tw/'),
    ('112',  '一般教室',                   '一般教室', '1F', NULL, '管理學院', TRUE,  'https://cm.ncnu.edu.tw/'),
    ('115',  '一般教室',                   '一般教室', '1F', NULL, '管理學院', TRUE,  'https://cm.ncnu.edu.tw/'),
    ('217',  '財金系研討室',               '研討室',   '2F', 20,   '財金系',   TRUE,  'https://www.ibs.ncnu.edu.tw/index.php/resources/space-classroom'),
    ('228',  '個案階梯教室（類型待核對）', '階梯教室', '2F', 80,   '管理學院', TRUE,  'https://www.ibs.ncnu.edu.tw/index.php/resources/space-classroom'),
    ('255',  '會議室',                     '會議室',   '2F', 30,   '管理學院', TRUE,  'https://cm.ncnu.edu.tw/'),
    ('260',  '大前研一廳',                 '會議廳',   '2F', 120,  '管理學院', TRUE,  'https://cm.ncnu.edu.tw/'),
    ('268',  '史密斯廳',                   '會議廳',   '2F', 270,  '管理學院', TRUE,  'https://cm.ncnu.edu.tw/'),
    ('371',  '寇斯廳',                     '會議廳',   '3F', 250,  '管理學院', TRUE,  'https://cm.ncnu.edu.tw/'),
    ('404',  '國企系研究生研究室',         '研究室',   '4F', NULL, '國企系',   NULL,  'https://www.ibs.ncnu.edu.tw/index.php/resources/space-classroom'),
    ('427',  '一般教室',                   '一般教室', '4F', 40,   '管理學院', TRUE,  'https://cm.ncnu.edu.tw/'),
    ('429',  '國企系主任辦公室',           '辦公室',   '4F', NULL, '國企系',   FALSE, 'https://www.ibs.ncnu.edu.tw/index.php/resources/space-classroom'),
    ('431',  '國企系辦',                   '系辦',     '4F', NULL, '國企系',   FALSE, 'https://www.ibs.ncnu.edu.tw/index.php/resources/space-classroom'),
    ('443',  '一般教室',                   '一般教室', '4F', 50,   '管理學院', TRUE,  'https://cm.ncnu.edu.tw/'),
    ('451',  '資管系研討室',               '研討室',   '4F', 20,   '資管系',   TRUE,  'https://www.ibs.ncnu.edu.tw/index.php/resources/space-classroom'),
    ('5100', '教師研究室',                 '研究室',   '5F', NULL, '管理學院', FALSE, 'https://cm.ncnu.edu.tw/')
ON CONFLICT (room_code) DO NOTHING;

INSERT INTO users (username, password, name, role, department, email) VALUES
    ('admin',    'admin123',   '系辦管理員', 'admin',   '管理學院系辦', 'admin@example.com'),
    ('wang',     'teacher123', '王大明老師', 'teacher', '資訊管理學系', 'wang@example.com'),
    ('lee',      'teacher123', '李小華老師', 'teacher', '資訊管理學系', 'lee@example.com'),
    ('student1', 'student123', '陳同學',     'student', '資訊管理學系', 'student1@example.com')
ON CONFLICT DO NOTHING;

INSERT INTO items (item_name) VALUES
    ('鑰匙'),
    ('投影筆'),
    ('筆電'),
    ('HDMI線'),
    ('折疊椅'),
    ('簡報筆')
ON CONFLICT (item_name) DO NOTHING;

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
       CASE WHEN v.status IN ('審核通過', '退件', '已借出', '已歸還')
            THEN LEAST(NOW(), (d.reserve_date - 1 + TIME '10:00') AT TIME ZONE 'Asia/Taipei')
       END,
       CASE v.status
            WHEN '已借出' THEN NOW()
            WHEN '已歸還' THEN (d.reserve_date + v.start_time::time - INTERVAL '10 minutes') AT TIME ZONE 'Asia/Taipei'
       END,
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
