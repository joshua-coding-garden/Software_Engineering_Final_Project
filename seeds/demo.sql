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

UPDATE spaces s
SET room_name_en = v.room_name_en, updated_at = NOW()
FROM (VALUES
    ('B11',  'Yuan Sung-Hsi Auditorium'),
    ('B15',  'Future Classroom'),
    ('B24',  'Business Management Division Classroom'),
    ('109',  'Multi-purpose Meeting Room'),
    ('112',  'Classroom'),
    ('115',  'Classroom'),
    ('217',  'Banking and Finance Seminar Room'),
    ('228',  'Case Study Lecture Theater'),
    ('255',  'Meeting Room'),
    ('260',  'Kenichi Ohmae Hall'),
    ('268',  'Smith Hall'),
    ('371',  'Coase Hall'),
    ('404',  'International Business Graduate Study Room'),
    ('427',  'Classroom'),
    ('429',  'International Business Chair''s Office'),
    ('431',  'International Business Department Office'),
    ('443',  'Classroom'),
    ('451',  'Information Management Seminar Room'),
    ('5100', 'Faculty Office')
) AS v (room_code, room_name_en)
WHERE s.room_code = v.room_code
  AND s.room_name_en IS NULL;

INSERT INTO users (username, password, name, role, department, email, phone, student_id, status, is_active) VALUES
    ('admin',     'admin123',   '系辦管理員', 'admin',   '管理學院系辦', 'admin@example.com',            NULL,           NULL,        'approved', TRUE),
    ('wang',      'teacher123', '王大明老師', 'teacher', '資訊管理學系', 'wang@example.com',             NULL,           NULL,        'approved', TRUE),
    ('lee',       'teacher123', '李小華老師', 'teacher', '資訊管理學系', 'lee@example.com',              NULL,           NULL,        'approved', TRUE),
    ('lin',       'teacher123', '林志明老師', 'teacher', '國際企業學系', 'lin@example.com',              '0900-000-005', NULL,        'approved', TRUE),
    ('student1',  'student123', '陳同學',     'student', '資訊管理學系', 's111213001@mail1.ncnu.edu.tw', NULL,           '111213001', 'approved', TRUE),
    ('111213002', 'student123', '張小明',     'student', '資訊管理學系', 's111213002@mail1.ncnu.edu.tw', NULL,           '111213002', 'pending',  TRUE),
    ('111213003', 'student123', '黃小美',     'student', '財務金融學系', 's111213003@mail1.ncnu.edu.tw', NULL,           '111213003', 'rejected', TRUE),
    ('110213005', 'student123', '吳大華',     'student', '國際企業學系', 's110213005@mail1.ncnu.edu.tw', NULL,           '110213005', 'approved', FALSE)
ON CONFLICT (username) DO UPDATE
SET student_id = EXCLUDED.student_id, email = EXCLUDED.email
WHERE users.student_id IS NULL AND EXCLUDED.student_id IS NOT NULL;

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

INSERT INTO items (item_name, quantity, is_active) VALUES
    ('鑰匙',           NULL, TRUE),
    ('投影筆',         NULL, TRUE),
    ('筆電',           4,    TRUE),
    ('HDMI線',         5,    TRUE),
    ('折疊椅',         60,   TRUE),
    ('簡報筆',         3,    TRUE),
    ('無線麥克風',     2,    TRUE),
    ('舊型單槍投影機', 1,    FALSE)
ON CONFLICT (item_name) DO UPDATE
SET quantity = EXCLUDED.quantity
WHERE items.quantity IS NULL AND EXCLUDED.quantity IS NOT NULL;

UPDATE items i
SET item_name_en = v.item_name_en
FROM (VALUES
    ('鑰匙',           'Room Key'),
    ('投影筆',         'Laser Pointer'),
    ('筆電',           'Laptop'),
    ('HDMI線',         'HDMI Cable'),
    ('折疊椅',         'Folding Chair'),
    ('簡報筆',         'Presentation Remote'),
    ('無線麥克風',     'Wireless Microphone'),
    ('舊型單槍投影機', 'Old Projector')
) AS v (item_name, item_name_en)
WHERE i.item_name = v.item_name
  AND i.item_name_en IS NULL;

INSERT INTO departments (name, name_en) VALUES
    ('管理學院',               'College of Management'),
    ('管理學院系辦',           'College of Management Office'),
    ('資訊管理學系',           'Information Management'),
    ('國際企業學系',           'International Business Studies'),
    ('財務金融學系',           'Banking and Finance'),
    ('經濟學系',               'Economics'),
    ('觀光休閒與餐旅管理學系', 'Tourism, Leisure and Hospitality Management'),
    ('通識教育中心',           'Center for General Education'),
    ('體育室',                 'Physical Education Office')
ON CONFLICT (name) DO NOTHING;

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
    ('IM3011', '軟體工程',                 '必修', '資訊管理學系', 3, 'wang', 1,    '09:10', '12:00', '427', 'approved', NULL, NULL),
    ('MG1001', '會計學',                   '必修', '管理學院',     3, 'lee',  1,    '13:30', '15:20', '443', 'approved', NULL, NULL),
    ('IM2021', '管理資訊系統',             '必修', '資訊管理學系', 3, 'lee',  2,    '09:10', '12:00', '443', 'approved', NULL, NULL),
    ('IM5011', '資訊管理研討（碩）',       '必修', '資訊管理學系', 3, 'wang', 2,    '09:10', '12:00', '451', 'approved', NULL, NULL),
    ('FN2011', '財務管理',                 '必修', '財務金融學系', 3, 'lee',  2,    '13:30', '16:20', '217', 'approved', NULL, NULL),
    ('MG2031', '組織行為',                 '選修', '管理學院',     3, 'wang', 2,    '13:30', '16:20', '115', 'approved', NULL, NULL),
    ('MG2021', '行銷管理',                 '選修', '管理學院',     3, 'lee',  3,    '09:10', '12:00', '112', 'approved', NULL, NULL),
    ('IM2041', '資料庫系統',               '必修', '資訊管理學系', 3, 'wang', 3,    '13:30', '16:20', '427', 'approved', NULL, NULL),
    ('MG1011', '統計學',                   '必修', '管理學院',     3, 'lee',  3,    '14:30', '16:20', '443', 'approved', NULL, '示範：學生不能和資料庫系統同時選（同時段）'),
    ('IM1011', '程式設計',                 '必修', '資訊管理學系', 3, 'wang', 4,    '10:10', '12:00', 'B15', 'approved', NULL, NULL),
    ('IM3021', '系統分析',                 '必修', '資訊管理學系', 3, 'wang', 5,    '11:10', '13:00', '443', 'approved', NULL, NULL),
    ('MG1021', '經濟學',                   '必修', '管理學院',     3, NULL,   4,    '13:30', '15:20', '228', 'approved', NULL, '示範：尚未指派老師'),
    ('IB5021', '國際企業研究方法（碩）',   '必修', '國際企業學系', 3, 'lee',  4,    '13:30', '16:20', '404', 'approved', NULL, '示範：教室尚未確認可否借用'),
    ('IM3031', '作業研究',                 '選修', '資訊管理學系', 2, 'lee',  5,    '09:10', '11:00', '228', 'approved', NULL, NULL),
    ('FN3021', '投資學',                   '選修', '財務金融學系', 2, 'wang', 5,    '13:30', '15:20', '217', 'approved', NULL, NULL),
    ('IB2011', '國際企業管理',             '必修', '國際企業學系', 2, 'lee',  5,    '13:30', '15:20', '371', 'approved', NULL, '示範：學生不能和投資學同時選（同時段）'),
    ('MG7011', '策略管理（在職專班）',     '選修', '管理學院',     3, 'lee',  6,    '09:10', '12:00', 'B24', 'approved', NULL, '示範：星期六上課'),
    ('MG7021', '創新創業講座（在職專班）', '選修', '管理學院',     2, 'wang', 7,    '13:30', '15:20', '260', 'approved', NULL, '示範：星期日上課'),
    ('IM4011', '專題（一）',               '必修', '資訊管理學系', 1, 'wang', NULL, NULL,    NULL,    NULL,  'approved', NULL, '示範：時間另訂'),
    ('GE1021', '通識：AI 與社會',          '通識', '通識教育中心', 2, 'lin',  4,    '08:10', '10:00', '268', 'approved', NULL, '示範：通識課'),
    ('PE1011', '體育：羽球',               '體育', '體育室',       0, NULL,   3,    '08:10', '10:00', NULL,  'approved', NULL, '示範：體育課在體育館上課，不在管理學院，所以沒有教室'),
    ('IB3031', '國際行銷',                 '選修', '國際企業學系', 3, 'lin',  3,    '13:30', '16:20', '371', 'pending',  NULL, '示範：老師申請開課，等待管理員審核'),
    ('IM4031', '區塊鏈應用',               '選修', '資訊管理學系', 3, 'wang', 1,    '13:30', '16:20', '427', 'rejected',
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

UPDATE courses c
SET course_code = d.course_code, category = d.category, updated_at = NOW()
FROM demo_courses d
WHERE c.course_name = d.course_name
  AND c.course_code IS NULL
  AND NOT EXISTS (SELECT 1 FROM courses x WHERE x.course_code = d.course_code);

UPDATE courses c
SET space_id = s.space_id, notes = '示範：學生不能和資料庫系統同時選（同時段）', updated_at = NOW()
FROM spaces s, spaces old
WHERE s.room_code = '443'
  AND old.room_code = '427'
  AND c.course_code = 'MG1011'
  AND c.space_id = old.space_id
  AND c.notes = '示範：與資料庫系統同教室衝堂';

UPDATE courses
SET weekday = 5, notes = NULL, updated_at = NOW()
WHERE course_code = 'IM3021'
  AND weekday = 4
  AND start_time = '11:10'
  AND end_time = '13:00'
  AND notes = '示範：與程式設計同老師衝堂';

UPDATE courses c
SET course_name_en = v.course_name_en, updated_at = NOW()
FROM (VALUES
    ('IM3011', 'Software Engineering'),
    ('MG1001', 'Accounting'),
    ('IM2021', 'Management Information Systems'),
    ('IM5011', 'Seminar on Information Management (Master''s)'),
    ('FN2011', 'Financial Management'),
    ('MG2031', 'Organizational Behavior'),
    ('MG2021', 'Marketing Management'),
    ('IM2041', 'Database Systems'),
    ('MG1011', 'Statistics'),
    ('IM1011', 'Programming'),
    ('IM3021', 'Systems Analysis'),
    ('MG1021', 'Economics'),
    ('IB5021', 'Research Methods in International Business (Master''s)'),
    ('IM3031', 'Operations Research'),
    ('FN3021', 'Investments'),
    ('IB2011', 'International Business Management'),
    ('MG7011', 'Strategic Management (Executive Program)'),
    ('MG7021', 'Innovation and Entrepreneurship Lectures (Executive Program)'),
    ('IM4011', 'Capstone Project (I)'),
    ('GE1021', 'General Education: AI and Society'),
    ('PE1011', 'Physical Education: Badminton'),
    ('IB3031', 'International Marketing'),
    ('IM4031', 'Blockchain Applications')
) AS v (course_code, course_name_en)
WHERE c.course_code = v.course_code
  AND c.course_name_en IS NULL;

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
