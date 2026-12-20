// 每門課是「每週固定時段」：weekday 1 = 星期一 … 7 = 星期日（和暨大課表時間代碼的數字一樣）
// 時間另訂的課，weekday、start_time、end_time 都是 null
const WEEKDAY_NAMES = ['', '一', '二', '三', '四', '五', '六', '日'];
// 英文：表頭、衝堂清單用全名；上課時間這種一整串的用縮寫，例如「Mon, periods b–d」
const WEEKDAY_EN = ['', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const WEEKDAY_SHORT_EN = ['', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

// 學校節次表（表單與週課表共用）。要新增節次，只要在這裡加一行
const PERIODS = [
  { code: 'a', start: '08:10', end: '09:00' },
  { code: 'b', start: '09:10', end: '10:00' },
  { code: 'c', start: '10:10', end: '11:00' },
  { code: 'd', start: '11:10', end: '12:00' },
  { code: 'z', start: '12:10', end: '13:00' },
  { code: 'e', start: '13:30', end: '14:20' },
  { code: 'f', start: '14:30', end: '15:20' },
  { code: 'g', start: '15:30', end: '16:20' },
];

// 領域類別：資料庫裡存的是中文，英文只用來顯示
const CATEGORIES = ['必修', '選修', '通識', '體育'];
const CATEGORY_EN = { 必修: 'Required', 選修: 'Elective', 通識: 'General Education', 體育: 'Physical Education' };
// 領域類別的配色：週課表的方塊、類別標籤（courses.css 的 .cat-*，顏色要和這裡一樣）、下載的課表圖片都用這一組
//   依重要程度安排顯眼的程度，暖色（紅、橘黃）留給衝堂、審核中、退回這些要注意的狀態，類別都用冷色系：
//   必修：最深的藍（頁首深藍色加深），實心底白字，最顯眼
//   選修：網站的青綠色，實心底白字
//   通識、體育：淡色底深色字，左邊一條類別顏色，比較不搶眼
//   edge：類別的代表色（標籤的框、淡色方塊的邊）；fill：方塊底色；ink：方塊上的字
const CATEGORY_KEYS = { 必修: 'required', 選修: 'elective', 通識: 'general', 體育: 'pe' };
const CATEGORY_STYLES = {
  必修: { edge: '#253b77', fill: '#253b77', ink: '#fff' },
  選修: { edge: '#167b7d', fill: '#167b7d', ink: '#fff' },
  通識: { edge: '#7682ba', fill: '#ebf0fe', ink: '#2f3967' },
  體育: { edge: '#5f9255', fill: '#e9f7e5', ink: '#294925' },
};
const categoryClass = (category) => `cat-${CATEGORY_KEYS[category] ?? 'other'}`;
// 沒有類別的舊資料用原本的深藍色
const categoryStyle = (category) => CATEGORY_STYLES[category] ?? { edge: '#3c425a', fill: '#3c425a', ink: '#fff' };

// 教室的圓點顏色：同一間教室永遠是同一個顏色（依 space_id 輪流用 8 種顏色）
//   圓點只是輔助，用飽和度低一點的顏色，不和類別、衝堂搶注意力；也避開紅色、橘黃色（衝堂、審核中用）
//   相鄰的 space_id 顏色分得開；教室比顏色多，不同樓層的教室可能同色，還是以教室代號為準
const ROOM_COLORS = ['#5182c1', '#59985b', '#c4759c', '#90994e', '#906eb5', '#9f6d4b', '#3a9da2', '#8a9099'];
const roomColor = (spaceId) => ROOM_COLORS[(Number(spaceId) - 1 + ROOM_COLORS.length) % ROOM_COLORS.length];
const roomDot = (spaceId) => (spaceId == null ? ''
  : `<i class="room-dot" style="--room: ${roomColor(spaceId)}" aria-hidden="true"></i>`);

// 開課審核狀態：只有「已開課」的課會占用教室、讓學生選
const STATUS_LABELS = { approved: '已開課', pending: '審核中', rejected: '退回' };
const STATUS_EN = { approved: 'Open', pending: 'Pending', rejected: 'Rejected' };

// 中英兩行（bi() 在 site-header.js）
const weekdayHTML = (weekday) => bi(`星期${WEEKDAY_NAMES[weekday]}`, WEEKDAY_EN[weekday]);
// 類別標籤：類別顏色的底、白字（清單的「類別」欄）
const categoryHTML = (category) =>
  `<span class="cat-tag ${categoryClass(category)}">${bi(category, CATEGORY_EN[category])}</span>`;
const statusHTML = (status) => bi(STATUS_LABELS[status], STATUS_EN[status]);

// 英文的單複數，例如 plural(1, 'course') → "1 course"、plural(3, 'course') → "3 courses"
const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;

const state = {
  user: null,       // 目前登入的使用者 { id, username, name, role, department, ... }
  allCourses: [],   // 看得到的所有課程（查詢、週課表、找課都從這裡篩選）
                    //   學生：已開課的課；老師：自己教的課（含審核中、退回）；管理員：全部
  enrolled: [],     // 學生自己選的課（我的課表）
  conflicts: [],    // 所有衝堂組合（限管理員，後端 /api/courses/conflicts 的結果），衝堂清單從這裡篩選
  preview: null,    // 學生滑鼠停在找課清單上的那門課，在課表上預覽
  editingId: null,  // 正在編輯的課程編號；null 表示新增模式
  dragInfo: null,
  enrolling: false,
  rejecting: null,  // 管理員正在退回的課程
  slotDrag: null,   // 老師、學生正在週課表上選取的時段 { weekday, from, to }（按住滑鼠拖曳中）
  slot: null,       // 學生選好的時段 { weekday, first, last }：找課只列這個時段的課
  conflictFromForm: false, // 衝堂視窗是不是表單送出時跳出來的（關掉後回到表單的時間欄位）
};

const $ = (id) => document.getElementById(id);
const isStudent = () => state.user.role === 'student';
const usesCourseSearchGrid = () => state.user.role !== 'admin';
// 查詢列的下拉選單。老師、學生是單選；管理員可以複選（見「管理員的複選查詢條件」）
const FILTER_IDS = ['qCategory', 'qDepartment', 'qWeekday', 'filterTeacher', 'filterSpace', 'qStatus'];
// 某個查詢條件選了哪些值；空字串是「全部」，不算
const selectedValues = (id) => [...$(id).selectedOptions].map((o) => o.value).filter(Boolean);
const isRejected = (course) => course.status === 'rejected';




// 沒登入（或登入已過期）：轉到登入頁，登入後再回到這一頁
function goToLogin() {
  location.href = `/login?next=${encodeURIComponent(location.pathname + location.search)}`;
}

async function api(url, options = {}) {
  const headers = { ...(options.headers || {}) };
  if (options.body) headers['Content-Type'] = 'application/json';

  // 登入狀態存在 cookie，瀏覽器會自動帶上
  const response = await fetch(url, { ...options, headers });
  if (response.status === 401) {
    goToLogin();
    throw new Error('請先登入\nPlease log in first.');
  }
  if (!response.ok) {
    let message = `發生錯誤（HTTP ${response.status}）\nSomething went wrong (HTTP ${response.status}).`;
    try {
      const data = await response.json();
      if (typeof data.detail === 'string') message = data.detail; // 後端的訊息是「中文\nEnglish」
      else if (Array.isArray(data.detail)) {
        message = '輸入資料格式不正確，請檢查每個欄位\nSome fields are not in the right format. Please check each field.';
      }
    } catch {

    }
    const error = new Error(message);
    error.status = response.status;
    // 衝堂的錯誤後端會多帶 X-Course-Conflict 標頭，呼叫的地方看到就跳出衝堂視窗
    error.conflict = response.headers.get('X-Course-Conflict') === '1';
    throw error;
  }
  return response.status === 204 ? null : response.json();
}


function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

// 下拉選單的選項：<option> 不能換行，中英放同一行
//   data-zh、data-en 分別留下中文和英文，給課表圖片的標題用（沒有英文時，例如老師的名字，data-en 就是中文）
function option(value, zh, en = '') {
  return `<option value="${esc(value)}" data-zh="${esc(zh)}" data-en="${esc(en || zh)}">${esc(en ? `${zh} ${en}` : zh)}</option>`;
}

// 訊息是「中文\nEnglish」：中文一行、英文小字一行（setBi 在 site-header.js）
//   訊息固定在畫面上方，在下方清單核准、儲存時也看得到；成功的訊息 8 秒後自動收起，錯誤要按「×」關閉
let messageTimer = null;
function showMessage(text, isError = false) {
  const box = $('message');
  setBi($('messageText'), text);
  box.className = isError ? 'message error' : 'message';
  box.hidden = !text;
  clearTimeout(messageTimer);
  if (text && !isError) messageTimer = setTimeout(() => { box.hidden = true; }, 8000);
}

// 使用者設定「減少動態效果」時，捲動不用動畫
const scrollBehavior = () => (matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth');



// "09:10:00" → "09:10"；時間另訂（null）→ ""
const hhmm = (time) => (time ? time.slice(0, 5) : '');

// 時間另訂的課沒有星期和時間
const isTba = (course) => course.weekday === null;

// 兩門課是不是同一個星期幾、時間重疊（時間另訂的課不會重疊）
//   時間統一取「時:分」比較：後端給的是 "09:10:00"，表單、節次表是 "09:10"
function overlaps(a, b) {
  return a.weekday !== null && a.weekday === b.weekday
    && hhmm(a.start_time) < hhmm(b.end_time) && hhmm(b.start_time) < hhmm(a.end_time);
}

function findPeriod(time, key) {
  return PERIODS.findIndex((p) => p[key] === hhmm(time));
}

// 課程佔的節次範圍 { first, last }（PERIODS 的索引）；時間沒有對齊節次時回傳 null
function periodRange(course) {
  const first = findPeriod(course.start_time, 'start');
  const last = findPeriod(course.end_time, 'end');
  return first < 0 || last < 0 ? null : { first, last };
}

// 節次代碼，例如 "b–d"；只有一節時是 "b"
function codesText(first, last) {
  return first === last ? PERIODS[first].code : `${PERIODS[first].code}–${PERIODS[last].code}`;
}

// 英文的節次，例如「periods b–d」；只有一節時是「period b」
function periodsEn(first, last) {
  return `${first === last ? 'period' : 'periods'} ${codesText(first, last)}`;
}

// 節次（時間），例如「b–d 節（09:10–12:00）」；en 時是「periods b–d (09:10–12:00)」
function periodLabel(course, en = false) {
  const time = `${hhmm(course.start_time)}–${hhmm(course.end_time)}`;
  const range = periodRange(course);
  if (!range) return time;
  return en
    ? `${periodsEn(range.first, range.last)} (${time})`
    : `${codesText(range.first, range.last)} 節（${time}）`;
}

// 上課時間，例如「星期一 b–d 節（09:10–12:00）」；en 時是「Mon, periods b–d (09:10–12:00)」
function scheduleLabel(course, en = false) {
  if (isTba(course)) return en ? 'Time TBA' : '時間另訂';
  return en
    ? `${WEEKDAY_SHORT_EN[course.weekday]}, ${periodLabel(course, true)}`
    : `星期${WEEKDAY_NAMES[course.weekday]} ${periodLabel(course)}`;
}

// 上課時間，中英兩行
const scheduleHTML = (course) => bi(scheduleLabel(course), scheduleLabel(course, true));

// 簡短的節次，例如「b–d 節」（en：「periods b–d」）；時間沒有對齊節次時是「09:10–12:00」
function shortPeriod(course, en = false) {
  const range = periodRange(course);
  if (!range) return `${hhmm(course.start_time)}–${hhmm(course.end_time)}`;
  return en ? periodsEn(range.first, range.last) : `${codesText(range.first, range.last)} 節`;
}

// 簡短的上課時間（找課清單用），例如「星期一 b–d 節」（en：「Mon, periods b–d」）
function shortSchedule(course, en = false) {
  if (isTba(course)) return en ? 'Time TBA' : '時間另訂';
  return en
    ? `${WEEKDAY_SHORT_EN[course.weekday]}, ${shortPeriod(course, true)}`
    : `星期${WEEKDAY_NAMES[course.weekday]} ${shortPeriod(course)}`;
}

// 學生已選的學分和門數，例如「已選 9 學分・3 門課\n9 credits · 3 courses enrolled」（用 setBi 顯示）
function creditsText() {
  const credits = state.enrolled.reduce((sum, c) => sum + c.credits, 0);
  const count = state.enrolled.length;
  return `已選 ${credits} 學分・${count} 門課\n${plural(credits, 'credit')} · ${plural(count, 'course')} enrolled`;
}

const enrolledIds = () => new Set(state.enrolled.map((c) => c.course_id));

// 課名：中文一行、英文課名小字一行（沒填英文課名就只有中文）
const courseNameHTML = (course) => bi(course.course_name, course.course_name_en);
// 英文訊息裡的課名：有英文課名就用英文，沒有就用中文
const courseNameEn = (course) => course.course_name_en || course.course_name;

const statusTag = (course) =>
  `<span class="status-tag ${course.status}">${statusHTML(course.status)}</span>`;

// 衝堂的說明，中英兩行，例如「⚠ 和「統計學」衝堂（同教室）」「Conflicts with "Statistics" (same room)」
//   x 是 findConflicts 的一筆：{ course: 對方的課, sameRoom, sameTeacher }
function clashHTML(x) {
  const reason = conflictReason(x);
  return bi(`⚠ 和「${x.course.course_name}」衝堂${reason ? `（${reason}）` : ''}`,
    `Conflicts with "${courseNameEn(x.course)}"${reason ? ` (${conflictReason(x, true)})` : ''}`);
}

// 退回的課：清單「狀態」欄的警示，老師、管理員、學生各自的說法（中文、英文）
const REJECTED_WARNING = {
  teacher: ['⚠ 已被系辦退回，請修改後重新送審', 'Rejected by the department office. Please edit and resubmit.'],
  admin: ['⚠ 已退回，等老師修改後重新送審', 'Rejected. Waiting for the teacher to edit and resubmit.'],
  student: ['⚠ 這門課被系辦退回，目前沒有開課', 'This course was rejected by the department office and is not open.'],
};

// 清單的「狀態」欄：
//   退回的課下面加上警示（系辦寫的原因在「備註」欄：退回時原因直接寫進備註）
//   conflicts：和這門課衝堂的課（只有老師、管理員會傳），每個對象一行，例如「⚠ 和「統計學」衝堂（同教室）」
//   管理員看審核中的課：沒有衝堂時寫「✓ 沒有衝堂」，核准前一眼看得出來
function statusCell(course, conflicts = []) {
  const warning = isRejected(course)
    ? `<span class="reject-warning">${bi(...REJECTED_WARNING[state.user.role])}</span>` : '';
  const clashes = conflicts.map((x) => `<span class="clash-text">${clashHTML(x)}</span>`).join('');
  const ok = state.user.role === 'admin' && course.status === 'pending' && !conflicts.length
    ? `<span class="ok-text">${bi('✓ 沒有衝堂', 'No conflicts')}</span>` : '';
  return statusTag(course) + warning + clashes + ok;
}

const codeText = (course) => (course.course_code ? esc(course.course_code) : '<span class="muted">—</span>');
const teacherText = (course) => (course.teacher_name
  ? esc(course.teacher_name) : `<span class="muted">${bi('尚未指派', 'Unassigned')}</span>`);
// 教室：「● 427 一般教室」，下面一行是英文名稱「Classroom」（沒有英文名稱就只有中文）；圓點是這間教室的顏色
const roomText = (course) => (course.room_code
  ? `<span class="room-text">${roomDot(course.space_id)}${bi(`${course.room_code} ${course.room_name}`, course.room_name_en)}</span>`
  : `<span class="muted">${bi('未指定', 'Not set')}</span>`);


function fillScheduleOptions() {
  // 例如「b 節 Period b（09:10–10:00）」
  const periods = PERIODS.map((p, index) =>
    option(index, `${p.code} 節`, `Period ${p.code}（${p.start}–${p.end}）`)
  ).join('');
  const choose = option('', '請選擇', 'Select');
  $('startPeriod').innerHTML = choose + periods;
  $('endPeriod').innerHTML = choose + periods;

  const weekdays = [1, 2, 3, 4, 5, 6, 7].map((w) =>
    option(w, `星期${WEEKDAY_NAMES[w]}`, WEEKDAY_EN[w])
  ).join('');
  const tba = option('tba', '時間另訂', 'Time TBA');
  $('weekday').innerHTML = choose + weekdays + tba;
  $('qWeekday').innerHTML = option('', '全部星期', 'All days') + weekdays + tba;
}

// 領域類別（表單、查詢列）和審核狀態（查詢列）的選項；value 還是中文類別（資料庫存的值）
function fillCategoryOptions() {
  const categories = CATEGORIES.map((c) => option(c, c, CATEGORY_EN[c])).join('');
  $('category').innerHTML = categories;
  $('qCategory').innerHTML = option('', '全部類別', 'All categories') + categories;
  const statuses = Object.keys(STATUS_LABELS).map((s) => option(s, STATUS_LABELS[s], STATUS_EN[s])).join('');
  $('qStatus').innerHTML = option('', '全部狀態', 'All statuses') + statuses;
  $('courseStatus').innerHTML = statuses; // 管理員編輯課程時改審核狀態
}

// 選「時間另訂」時不用選節次
function updatePeriodFields() {
  const tba = $('weekday').value === 'tba';
  ['startPeriod', 'endPeriod'].forEach((id) => {
    $(id).disabled = tba;
    $(id).required = !tba;
    if (tba) $(id).value = '';
  });
}

// 系所選項：查詢列的「開課系所」下拉選單，和表單的建議清單（老師再加上自己的系所）
//   系所的英文來自課程資料的 department_en（departments 對照表），查不到就只有中文
function fillDepartmentOptions() {
  const names = [...new Set(state.allCourses.map((c) => c.department))].sort();
  const english = new Map(state.allCourses.map((c) => [c.department, c.department_en]));

  const current = selectedValues('qDepartment'); // 重新產生選項後，保留原本選的系所（管理員可能選了好幾個）
  const department = $('qDepartment');
  const customPicker = usesCourseSearchGrid() && CSS.supports('appearance', 'base-select')
    && CSS.supports('selector(::picker(select))');
  const departmentOption = (value, zh, en) => customPicker
    ? `<option value="${esc(value)}" data-zh="${esc(zh)}" data-en="${esc(en)}">${bi(zh, en)}</option>`
    : option(value, zh, en);
  department.innerHTML = (customPicker ? '<button type="button"><selectedcontent></selectedcontent></button>' : '')
    + departmentOption('', '全部系所', 'All departments')
    + names.map((name) => departmentOption(name, name, english.get(name) || '')).join('');
  [...department.options].forEach((o) => { o.selected = current.includes(o.value); });
  if (!current.length && !department.multiple) department.value = '';

  const suggestions = new Set(names);
  if (state.user.role === 'teacher' && state.user.department) suggestions.add(state.user.department);
  $('departmentOptions').innerHTML = [...suggestions].sort()
    .map((name) => `<option value="${esc(name)}"${english.get(name) ? ` label="${esc(english.get(name))}"` : ''}></option>`)
    .join('');
}

// 新增課程時預設的開課系所：老師是自己的系所，管理員留空
function defaultDepartment() {
  return state.user.role === 'teacher' ? (state.user.department || '') : '';
}



// 讀取目前登入的使用者（頁首的帳號名稱由共用的 site-header.js 顯示）
async function loadCurrentUser() {
  state.user = await api('/api/me'); // 沒登入時 api() 會轉到登入頁
}


async function loadSpaceOptions() {
  const spaces = await api('/api/spaces');
  // 例如「427 一般教室 Classroom（40 人／40 seats）」；data-zh 只留中文、data-en 只留英文（課表圖片的標題用）
  const options = spaces.map((s) => {
    const room = `${s.room_code} ${s.room_name}`;
    const roomEn = `${s.room_code} ${s.room_name_en || s.room_name}`;
    const roomBoth = s.room_name_en ? `${room} ${s.room_name_en}` : room;
    const zh = s.capacity ? `${room}（${s.capacity} 人）` : room;
    const en = s.capacity ? `${roomEn} (${s.capacity} seats)` : roomEn;
    const text = s.capacity ? `${roomBoth}（${s.capacity} 人／${s.capacity} seats）` : roomBoth;
    return `<option value="${s.space_id}" data-zh="${esc(zh)}" data-en="${esc(en)}">${esc(text)}</option>`;
  }).join('');
  $('space').innerHTML = '<option value="">（未指定 Not set）</option>' + options;
  $('filterSpace').innerHTML = option('', '全部教室', 'All rooms') + options; // 查詢列
}

async function loadTeacherOptions() {
  const teachers = await api('/api/teachers');
  const options = teachers.map((t) => option(t.id, t.name)).join('');
  $('teacher').innerHTML = '<option value="">（尚未指派 Unassigned）</option>' + options;
  // 查詢列：多一個「尚未指派」選項
  $('filterTeacher').innerHTML = option('', '全部老師', 'All teachers') + options +
    '<option value="none" data-zh="（尚未指派）" data-en="Unassigned">（尚未指派 Unassigned）</option>';
}



// 依身分決定要顯示哪些區塊
function renderLayout() {
  const role = state.user.role;
  const student = role === 'student';
  $('workspace').hidden = false;

  $('editorCard').hidden = student;               // 學生不能新增、修改課程
  $('pickerCard').hidden = !student;              // 找課只有學生有
  $('mainGrid').classList.toggle('with-picker', student);
  $('courseSearch').classList.toggle('course-search-grid', usesCourseSearchGrid());
  $('studentHint').hidden = !student;
  $('statusFilter').hidden = student;             // 學生只看得到已開課的課
  $('teacherFilter').hidden = role === 'teacher'; // 老師只看得到自己的課，不用選老師
  if (role === 'teacher') $('teacherFilter').before($('statusFilter'));
  $('teacherReviewNote').hidden = role !== 'teacher';
  $('teacherField').hidden = role !== 'admin';
  $('reviewHint').hidden = role !== 'admin';      // 開課審核併在下方清單裡
  $('conflictCard').hidden = role !== 'admin';
  $('dragHint').hidden = role !== 'admin';
  // 老師、學生可以在週課表的空白格選取時段（管理員的格子是拖曳課程用的）
  $('slotHint').hidden = role === 'admin';
  if (role !== 'admin') setBi($('slotHint'), SLOT_HINTS[role]);
  $('calendarGrid').classList.toggle('slot-selectable', role !== 'admin');
  $('calendarTitle').innerHTML = role === 'admin' ? bi('週課表', 'Weekly Timetable') : bi('我的課表', 'My Timetable');
  $('listTitle').innerHTML = {
    admin: bi('所有課程', 'All Courses'),
    teacher: bi('我的課程', 'My Courses'),
    student: bi('我選的課', 'My Enrolled Courses'),
  }[role];
  if (role === 'admin') setupMultiFilters();
}



// ---------- 查詢 ----------

// 這門課是否符合查詢列的條件
//   每個條件可以選好幾個值（管理員用勾選），符合其中一個就算；沒選就是不限
function matchesQuery(c) {
  const keyword = $('qKeyword').value.trim().toLowerCase();
  const [categories, departments, weekdays, teachers, spaces, statuses] = FILTER_IDS.map(selectedValues);
  const any = (values, test) => !values.length || values.some(test);
  // 關鍵字比對課程名稱、英文課名和課號（不分大小寫）
  return (!keyword || c.course_name.toLowerCase().includes(keyword)
      || (c.course_name_en ?? '').toLowerCase().includes(keyword)
      || (c.course_code ?? '').toLowerCase().includes(keyword))
    && any(categories, (v) => c.category === v)
    && any(statuses, (v) => c.status === v)
    && any(departments, (v) => c.department === v)
    && any(weekdays, (v) => (v === 'tba' ? isTba(c) : c.weekday === Number(v)))
    && any(teachers, (v) => (v === 'none' ? c.teacher_id === null : String(c.teacher_id) === v))
    && any(spaces, (v) => String(c.space_id) === v);
}

// 查詢條件改變、或資料重新載入後，重畫所有區塊
function renderAll() {
  if (!state.user) return; // 還在載入使用者資料
  if (usesCourseSearchGrid()) {
    $('courseSearch').querySelectorAll('select').forEach(select => {
      const selected = select.selectedOptions[0];
      const { zh, en } = selected?.dataset ?? {};
      select.title = zh ? [zh, en === zh ? '' : en].filter(Boolean).join(' / ') : selected?.textContent.trim() || '';
    });
  } else {
    FILTER_IDS.forEach((id) => syncMultiFilter($(id))); // 管理員：勾選清單的勾選和摘要跟著更新
  }
  const count = state.allCourses.filter(matchesQuery).length;
  $('searchCount').innerHTML = bi(`符合 ${count} 門課`, plural(count, 'matching course'));
  renderCourses();
  renderCalendar();
  renderPicker();
  renderConflicts();
}

function clearSearch() {
  state.slot = null; // 學生在課表上選的時段也一起清除
  $('qKeyword').value = '';
  FILTER_IDS.forEach((id) => {
    [...$(id).options].forEach((o) => { o.selected = false; });
    if (!$(id).multiple) $(id).value = '';
  });
  renderAll();
}



// ---------- 管理員的複選查詢條件 ----------
// 管理員的查詢列每個條件都可以勾選好幾個，例如類別同時勾「必修」和「選修」，課表、清單、
// 衝堂清單會列出符合其中任一個的課。做法：原本的 <select> 改成 multiple 並藏起來，
// 篩選（matchesQuery）和課表圖片的標題（timetableFilters）照樣從它讀；旁邊放一個可以展開的
// 勾選清單，勾選時同步改 <select> 的選取，再觸發 change 重畫。老師、學生維持原本的單選下拉選單。

function setupMultiFilters() {
  FILTER_IDS.forEach((id) => {
    const select = $(id);
    // 外層原本是 <label>；勾選清單裡每個勾選框也有 <label>，label 不能包 label，所以外層改成 <div>
    const field = select.closest('label');
    const group = document.createElement('div');
    for (const { name, value } of field.attributes) group.setAttribute(name, value);
    group.classList.add('filter-field');
    group.setAttribute('role', 'group');
    group.setAttribute('aria-labelledby', `${id}Caption`);
    group.append(...field.childNodes);
    field.replaceWith(group);
    group.querySelector('.bi').id = `${id}Caption`;

    select.multiple = true;
    select.hidden = true;
    [...select.options].forEach((o) => { o.selected = false; });

    const picker = document.createElement('details');
    picker.className = 'multi-filter';
    picker.innerHTML = '<summary></summary><div class="multi-panel"><div class="multi-options"></div>'
      + `<button type="button" class="secondary multi-clear">${bi('清除這一項', 'Clear this filter')}</button></div>`;
    select.after(picker);
    buildMultiOptions(select);
    // 教室、老師、系所的選項是之後才載入的：選項一變就重新產生勾選框
    new MutationObserver(() => buildMultiOptions(select)).observe(select, { childList: true });

    picker.querySelector('.multi-options').addEventListener('change', (event) => {
      const chosen = [...select.options].find((o) => o.value === event.target.value);
      if (chosen) chosen.selected = event.target.checked;
      select.dispatchEvent(new Event('change'));
    });
    picker.querySelector('.multi-clear').addEventListener('click', () => {
      [...select.options].forEach((o) => { o.selected = false; });
      select.dispatchEvent(new Event('change'));
    });
  });

  // 點清單以外的地方、或按 Esc 就收起來；一次只開一個
  document.addEventListener('click', (event) => {
    document.querySelectorAll('details.multi-filter[open]').forEach((picker) => {
      if (!picker.contains(event.target)) picker.open = false;
    });
  });
  document.addEventListener('keydown', (event) => {
    const open = document.querySelector('details.multi-filter[open]');
    if (event.key !== 'Escape' || !open) return;
    open.open = false;
    open.querySelector('summary').focus();
  });
}

// 依 <select> 的選項產生勾選框（「全部」那一項不列）
function buildMultiOptions(select) {
  const list = select.nextElementSibling.querySelector('.multi-options');
  list.innerHTML = [...select.options].filter((o) => o.value).map((o) => {
    const zh = o.dataset.zh ?? o.textContent;
    const en = o.dataset.en && o.dataset.en !== zh ? o.dataset.en : '';
    // 類別前面放類別顏色的小方塊、教室前面放教室的圓點，和週課表上的顏色一樣
    const mark = select.id === 'qCategory' ? `<i class="cat-swatch ${categoryClass(o.value)}" aria-hidden="true"></i>`
      : select.id === 'filterSpace' ? roomDot(o.value) : '';
    return `<label><input type="checkbox" value="${esc(o.value)}">${mark}${bi(zh, en)}</label>`;
  }).join('');
  syncMultiFilter(select);
}

// 勾選框和摘要（收起時顯示的字）跟著 <select> 目前的選取更新
//   沒勾：「全部類別 All categories」；有勾：列出勾了哪些，例如「必修、選修 Required, Elective」
function syncMultiFilter(select) {
  const picker = select.nextElementSibling;
  if (!picker?.classList.contains('multi-filter')) return;
  const chosen = [...select.options].filter((o) => o.value && o.selected);
  picker.querySelectorAll('.multi-options input').forEach((box) => {
    box.checked = chosen.some((o) => o.value === box.value);
  });
  const all = select.querySelector('option[value=""]');
  const zh = chosen.length
    ? chosen.map((o) => o.dataset.zh ?? o.textContent).join('、')
    : (all?.dataset.zh ?? all?.textContent ?? '');
  const en = chosen.length
    ? chosen.map((o) => o.dataset.en ?? o.textContent).join(', ')
    : (all?.dataset.en ?? '');
  const summary = picker.querySelector('summary');
  summary.innerHTML = `<span class="multi-summary">${bi(zh, en === zh ? '' : en)}</span>`;
  summary.title = en && en !== zh ? `${zh} / ${en}` : zh;
  picker.classList.toggle('has-value', chosen.length > 0);
  picker.querySelector('.multi-clear').hidden = !chosen.length;
}



// 載入所有課程；學生另外載入自己選的課
async function loadCourses() {
  const [all, enrolled] = await Promise.all([
    api('/api/courses'),
    isStudent() ? api('/api/enrollments') : Promise.resolve([]),
  ]);
  state.allCourses = all;
  state.enrolled = enrolled;
  fillDepartmentOptions();
  renderAll();
}

// 下方清單：學生是自己選的課；老師是自己教的課、管理員是全部課程（都套用查詢條件）
//   老師從後端拿到的本來就只有自己的課
//   老師、管理員：審核中、退回的課排在最上面（要處理的先看到），同一組裡維持原本的星期、時間順序
const STATUS_ORDER = { pending: 0, rejected: 1, approved: 2 };
function listCourses() {
  if (isStudent()) return state.enrolled;
  return state.allCourses.filter(matchesQuery)
    .sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status]);
}

// 清單右上角的數量：「共 23 門課・審核中 2・退回 1」（沒有的狀態不寫）
function courseCountHTML(courses) {
  const count = (status) => courses.filter((c) => c.status === status).length;
  const parts = ['pending', 'rejected'].filter((s) => count(s) > 0);
  return bi([`共 ${courses.length} 門課`, ...parts.map((s) => `${STATUS_LABELS[s]} ${count(s)}`)].join('・'),
    [plural(courses.length, 'course'), ...parts.map((s) => `${count(s)} ${STATUS_EN[s].toLowerCase()}`)].join(' · '));
}

// 清單每一列的按鈕：學生是「移除」；老師、管理員是「編輯」「刪除」，
// 管理員看審核中的課，上面多一排「核准」「退回」
function rowActions(c) {
  if (isStudent()) return `<button type="button" class="danger" data-drop="${c.course_id}">${bi('移除', 'Remove')}</button>`;
  const review = state.user.role === 'admin' && c.status === 'pending'
    ? `<div class="review-actions">
         <button type="button" data-approve="${c.course_id}">${bi('核准', 'Approve')}</button>
         <button type="button" class="danger" data-reject="${c.course_id}">${bi('退回', 'Reject')}</button>
       </div>` : '';
  return `${review}
    <button type="button" data-edit="${c.course_id}">${bi('編輯', 'Edit')}</button>
    <button type="button" class="danger" data-delete="${c.course_id}">${bi('刪除', 'Delete')}</button>`;
}

function renderCourses() {
  const student = isStudent();
  const courses = listCourses();
  // 狀態欄的衝堂和週課表用同一份資料：管理員比對全部課程，老師只比對自己的課；學生的清單不標衝堂
  const conflicts = student ? new Map() : calendarConflicts(courses);
  if (student) setBi($('courseCount'), creditsText());
  else $('courseCount').innerHTML = courseCountHTML(courses);
  setBi($('emptyHint'), student
    ? '你還沒有選課，請從上方的「找課」加入\nYou have not enrolled in any courses yet. Add one from "Find Courses" above.'
    : '沒有符合條件的課程\nNo courses match the filters.');
  $('emptyHint').hidden = courses.length > 0;

  // 正在編輯的那一列有底色；審核中的課整列黃底、退回的課整列紅底
  //   data-course-id：點週課表上的方塊時，用來找到這一列
  const rowClass = (c) => [c.course_id === state.editingId && 'editing',
    c.status === 'pending' && 'pending-row', isRejected(c) && 'rejected-row'].filter(Boolean).join(' ');
  $('courseRows').innerHTML = courses.map((c) => `
    <tr class="${rowClass(c)}" data-course-id="${c.course_id}">
      <td>${scheduleHTML(c)}</td>
      <td>${codeText(c)}</td>
      <td>${courseNameHTML(c)}</td>
      <td>${categoryHTML(c.category)}</td>
      <td>${bi(c.department, c.department_en)}</td>
      <td>${c.credits}</td>
      <td>${teacherText(c)}</td>
      <td>${roomText(c)}</td>
      <td class="status-cell">${statusCell(c, conflicts.get(c.course_id))}</td>
      <td>${esc(c.notes)}</td>
      <td class="row-actions">${rowActions(c)}</td>
    </tr>`).join('');
}

// 點週課表上的課程方塊：捲到下方清單的那一列，整列閃一下底色；焦點移到那一列的第一個按鈕（鍵盤也能接著操作）
function jumpToRow(courseId) {
  const row = $('courseRows').querySelector(`tr[data-course-id="${courseId}"]`);
  if (!row) return;
  row.scrollIntoView({ behavior: scrollBehavior(), block: 'center' });
  row.classList.remove('flash');
  void row.offsetWidth; // 連點同一門課時重新播放動畫
  row.classList.add('flash');
  row.addEventListener('animationend', () => row.classList.remove('flash'), { once: true });
  row.querySelector('button')?.focus({ preventScroll: true });
}



// 重新載入課程清單和週課表（進入頁面、新增、修改、刪除、拖曳、選課後呼叫）
async function refreshAll() {
  const tasks = [loadCourses()];
  if (state.user.role === 'admin') tasks.push(loadConflicts()); // 衝堂清單只有管理員有
  await Promise.all(tasks);
}

// 衝堂清單表格裡的一堂課：課程名稱，下面是節次、老師、教室（中英兩行）
function conflictCourseText(c) {
  const teacher = (en) => c.teacher_name || (en ? 'Unassigned' : '尚未指派');
  const room = (en) => c.room_code || (en ? 'No room' : '未指定教室');
  return `
    <strong>${courseNameHTML(c)}</strong>${c.status === 'pending' ? ` ${statusTag(c)}` : ''}<br>
    <span class="muted">${bi(`${periodLabel(c)}・${teacher(false)}・${room(false)}`,
      `${periodLabel(c, true)} · ${teacher(true)} · ${room(true)}`)}</span>`;
}

// 載入所有衝堂組合（限管理員）
async function loadConflicts() {
  state.conflicts = await api('/api/courses/conflicts');
  renderConflicts();
}

// 衝堂清單（限管理員）：跟著查詢條件篩選，只要其中一門課符合就列出（對方被篩掉也看得到是跟誰衝堂）
//   有查詢條件時，標題寫「共 N 組（全部 M 組）」，提醒還有其他衝堂沒列出來
function renderConflicts() {
  if (state.user.role !== 'admin') return;
  const all = state.conflicts;
  const shown = all.filter((x) => matchesQuery(x.first) || matchesQuery(x.second));
  const filtering = timetableFilters().length > 0; // 查詢列有沒有任何條件（和課表圖片標題用同一個判斷）
  $('conflictCount').innerHTML = filtering
    ? bi(`共 ${shown.length} 組（全部 ${all.length} 組）`, `${shown.length} of ${plural(all.length, 'conflict')}`)
    : bi(`共 ${all.length} 組`, plural(all.length, 'conflict'));
  setBi($('noConflictHint'), all.length
    ? '沒有符合查詢條件的衝堂\nNo conflicts match the filters.'
    : '目前沒有衝堂\nNo conflicts right now.');
  $('noConflictHint').hidden = shown.length > 0;
  $('conflictRows').innerHTML = shown.map((x) => `
    <tr>
      <td>${weekdayHTML(x.first.weekday)}</td>
      <td>
        ${x.same_room ? `<span class="conflict-tag">${bi('同教室', 'Same room')}</span>` : ''}
        ${x.same_teacher ? `<span class="conflict-tag">${bi('同老師', 'Same teacher')}</span>` : ''}
      </td>
      <td>${conflictCourseText(x.first)}</td>
      <td>${conflictCourseText(x.second)}</td>
    </tr>`).join('');
}

// 每門課和哪些課衝堂：Map（課程編號 → [{ course: 對方的課, sameRoom, sameTeacher }]），沒有衝堂的課不在裡面
//   排課的衝堂：同一個星期幾、時間重疊，而且同教室或同老師（規則和後端一樣）
//   timeOnly（學生的課表）：只要時間重疊就算，學生不能同時上兩門課；這時不記原因
function findConflicts(courses, { timeOnly = false } = {}) {
  const conflicts = new Map();
  const add = (course, other, sameRoom, sameTeacher) => {
    if (!conflicts.has(course.course_id)) conflicts.set(course.course_id, []);
    conflicts.get(course.course_id).push({ course: other, sameRoom, sameTeacher });
  };
  courses.forEach((a, i) => {
    courses.slice(i + 1).forEach((b) => {
      if (!overlaps(a, b)) return;
      const sameRoom = !timeOnly && a.space_id !== null && a.space_id === b.space_id;
      const sameTeacher = !timeOnly && a.teacher_id !== null && a.teacher_id === b.teacher_id;
      if (!timeOnly && !sameRoom && !sameTeacher) return;
      add(a, b, sameRoom, sameTeacher);
      add(b, a, sameRoom, sameTeacher);
    });
  });
  return conflicts;
}

// 衝堂原因：「同教室」「同老師」或「同教室、同老師」；學生的課表只看時間，沒有原因
//   en 時是「same room」「same teacher」或「same room, same teacher」
const conflictReason = (x, en = false) => [
  x.sameRoom && (en ? 'same room' : '同教室'),
  x.sameTeacher && (en ? 'same teacher' : '同老師'),
].filter(Boolean).join(en ? ', ' : '、');

// 衝堂對象，例如「統計學（同教室）」（en：「Statistics (same room)」）；沒有原因時只有課名
function conflictPartnerText(x, en = false) {
  const reason = conflictReason(x, en);
  const name = en ? courseNameEn(x.course) : x.course.course_name;
  if (!reason) return name;
  return en ? `${name} (${reason})` : `${name}（${reason}）`;
}

// 衝堂視窗裡列出的課（後端只回報第一門，這裡把撞到的課全部列出來，規則和後端一樣）：
//   forApproval = false（老師送出申請）：同一位老師另一門審核中或已開課的課，時間重疊就算
//   forApproval = true（管理員核准、或在表單改成已開課）：時間重疊、而且同教室或同老師的已開課課程
function clashingCourses(course, forApproval) {
  return state.allCourses.filter((c) => c.course_id !== course.course_id && overlaps(c, course)
    && (forApproval
      ? c.status === 'approved' && ((c.space_id !== null && c.space_id === course.space_id)
        || (c.teacher_id !== null && c.teacher_id === course.teacher_id))
      : !isRejected(c) && c.teacher_id === course.teacher_id));
}

// 衝堂視窗：後端回報衝堂（error.conflict）時跳出來，寫出原因並列出撞到的課
//   fromForm：表單送出時跳出來的；關掉視窗後回到表單，時間欄位用紅框標出來
//   moved：老師拖曳課程時跳出來的，課程留在原位
function showConflict(error, clashes, { fromForm = false, moved = false } = {}) {
  $('conflictTitle').innerHTML = fromForm ? bi('⚠ 衝堂，沒有送出', 'Schedule conflict: not saved')
    : moved ? bi('⚠ 衝堂，沒有移動', 'Schedule conflict: not moved')
    : bi('⚠ 衝堂，不能核准', 'Schedule conflict: cannot approve');
  setBi($('conflictMessage'), error.message);
  const teacher = (c, en) => c.teacher_name || (en ? 'Unassigned' : '尚未指派');
  const room = (c, en) => c.room_code || (en ? 'No room' : '未指定教室');
  $('conflictList').innerHTML = clashes.map((c) => `
    <li>
      <strong>${courseNameHTML(c)}</strong>${c.status === 'pending' ? ` ${statusTag(c)}` : ''}
      <span class="muted">${bi(`${scheduleLabel(c)}・${teacher(c, false)}・${room(c, false)}`,
        `${scheduleLabel(c, true)} · ${teacher(c, true)} · ${room(c, true)}`)}</span>
    </li>`).join('');
  $('conflictList').hidden = !clashes.length;
  $('conflictOk').innerHTML = fromForm ? bi('回去修改時間', 'Change the Time') : bi('我知道了', 'OK');
  state.conflictFromForm = fromForm;
  $('conflictDialog').showModal();
  $('conflictOk').focus();
}

// 表單的星期、開始節次、結束節次三個欄位
const timeFieldLabels = () => ['weekday', 'startPeriod', 'endPeriod'].map((id) => $(id).closest('label'));

// 衝堂後要改的時間欄位用紅框標出來；改了任何一個就拿掉
function markTimeFields(on) {
  timeFieldLabels().forEach((label) => label.classList.toggle('needs-change', on));
}



// ---------- 開課審核（管理員，在下方清單操作） ----------

async function approveCourse(course) {
  try {
    await api(`/api/courses/${course.course_id}/review`, {
      method: 'POST',
      body: JSON.stringify({ decision: 'approved' }),
    });
    document.dispatchEvent(new Event('site:review-updated'));
    await refreshAll();
    showMessage(`已核准「${course.course_name}」，學生現在可以選這門課\n`
      + `Approved "${courseNameEn(course)}". Students can enroll in it now.`);
  } catch (error) {
    if (error.conflict) showConflict(error, clashingCourses(course, true));
    else showMessage(error.message, true);
  }
}

function openRejectDialog(course) {
  state.rejecting = course;
  setBi($('rejectCourse'),
    `${course.course_name}（${course.teacher_name ?? '尚未指派老師'}・${scheduleLabel(course)}）\n`
    + `${courseNameEn(course)} (${course.teacher_name ?? 'no teacher assigned'} · ${scheduleLabel(course, true)})`);
  $('rejectComment').value = '';
  $('rejectError').hidden = true;
  $('rejectDialog').showModal();
  $('rejectComment').focus();
}

async function rejectCourse(event) {
  event.preventDefault();
  const course = state.rejecting;
  const comment = $('rejectComment').value.trim();
  if (!comment) {
    setBi($('rejectError'), '請寫退回原因，老師才知道要怎麼修改\nPlease give a reason so the teacher knows what to change.');
    $('rejectError').hidden = false;
    return;
  }
  try {
    await api(`/api/courses/${course.course_id}/review`, {
      method: 'POST',
      body: JSON.stringify({ decision: 'rejected', comment }),
    });
    document.dispatchEvent(new Event('site:review-updated'));
    $('rejectDialog').close();
    state.rejecting = null;
    await refreshAll();
    showMessage(`已退回「${course.course_name}」\nRejected "${courseNameEn(course)}".`);
  } catch (error) {
    setBi($('rejectError'), error.message);
    $('rejectError').hidden = false;
  }
}

// 課程方塊：課程名稱、老師、教室
//   conflicts：和這門課衝堂的課（findConflicts 的結果），有的話方塊是紅色
//   listConflicts：在「⚠ 衝堂」下面列出每一個衝堂對象和原因，全部列出
//   draggable：管理員、老師可以拖曳方塊（抓在第幾節由拖曳開始時滑鼠底下的格子決定）
//   preview：學生在找課清單上預覽的課（虛線框）
//   removable：學生課表上的課，右上角有「×」可以移除
//   還沒開課的課加上狀態標示：審核中是虛線框，退回是灰紅斜線底、紅框，寫「⚠ 退回」
//   方塊的底色是領域類別的顏色，最上面有類別標籤（例如「必修 Required」）；
//   審核中、退回、衝堂、預覽的方塊維持狀態的樣式，類別只看標籤的顏色。教室前面的圓點是這間教室的顏色
//   方塊裡每一行都是一個 span（.chip span 是 display: block）；要翻譯的行直接用 bi()，它本身就是 span
//   點一下方塊（或用鍵盤按 Enter）會跳到下方清單的那一列；預覽的課不在清單裡，不能點
function courseChip(c, {
  conflicts = [], listConflicts = false, draggable = false, preview = false, removable = false,
} = {}) {
  const conflict = conflicts.length > 0;
  const notOpen = c.status !== 'approved';
  const classes = ['chip', categoryClass(c.category), conflict && 'conflict', draggable && 'draggable',
    preview && 'preview', notOpen && `status-${c.status}`].filter(Boolean).join(' ');
  // 衝堂對象：下面一行是英文；學生的課表沒有原因，只有課名，沒有英文課名就只寫中文
  const partner = (x) => (conflictReason(x)
    ? bi(`・${conflictPartnerText(x)}`, conflictPartnerText(x, true))
    : bi(`・${x.course.course_name}`, x.course.course_name_en));
  return `
    <div class="${classes}"${preview ? '' : ` data-course-id="${c.course_id}" tabindex="0"`}
      ${draggable ? 'draggable="true"' : ''}>
      ${removable ? `<button type="button" class="chip-remove" data-drop="${c.course_id}" title="從我的課表移除 / Remove from my timetable">×</button>` : ''}
      ${c.category ? `<span class="chip-cat">${esc(c.category)} <small lang="en">${esc(CATEGORY_EN[c.category] ?? '')}</small></span>` : ''}
      <strong>${courseNameHTML(c)}</strong>
      ${c.teacher_name ? `<span>${esc(c.teacher_name)}</span>` : bi('尚未指派', 'Unassigned')}
      ${c.room_code ? `<span>${roomDot(c.space_id)}${esc(c.room_code)}</span>` : bi('未指定教室', 'No room')}
      ${isRejected(c) ? bi('⚠ 退回', 'Rejected')
        : notOpen ? bi(`（${STATUS_LABELS[c.status]}）`, `(${STATUS_EN[c.status]})`) : ''}
      ${conflict ? bi('⚠ 衝堂', 'Conflict') : ''}
      ${conflict && listConflicts
        ? conflicts.map((x) => `<span class="chip-clash">${partner(x)}</span>`).join('') : ''}
      ${preview ? bi('（預覽）', '(Preview)') : ''}
    </div>`;
}

// 週課表上要畫的課：老師、管理員是符合查詢條件的課（退回的課也畫，用紅框斜線標示，不算衝堂、不能拖曳）；
// 學生是自己選的課，加上正在預覽的課
function calendarCourses() {
  if (!isStudent()) return state.allCourses.filter(matchesQuery);
  const previewing = state.preview && !enrolledIds().has(state.preview.course_id);
  return previewing ? [...state.enrolled, state.preview] : state.enrolled;
}

// 週課表的欄：星期一～五，有週末的課才加上星期六、日
function calendarWeekdays(courses) {
  const hasWeekend = courses.some((c) => c.weekday >= 6);
  return hasWeekend ? [1, 2, 3, 4, 5, 6, 7] : [1, 2, 3, 4, 5];
}

// 週課表上每門課和哪些課衝堂（畫面和下載的圖片共用），回傳 findConflicts 的 Map
//   學生：自己課表上時間重疊的課
//   老師：只比對自己的課（老師看不到別的老師的課，所以不會標出和別人衝堂）
//   管理員用「全部課程」判斷，就算對方被篩選掉，這堂課還是會標示衝堂，也會列出對方
//   退回的課都不算
function calendarConflicts(courses) {
  return isStudent()
    ? findConflicts(courses, { timeOnly: true })
    : findConflicts(state.allCourses.filter((c) => !isRejected(c)));
}

const gcd = (a, b) => (b ? gcd(b, a % b) : a);
const lcm = (a, b) => (a * b) / gcd(a, b);

// 畫出週課表：每一列是一個節次，每一欄是星期幾（CSS grid）
//   底下是空白格子（.cal-cell），記住自己的星期和節次：選取時段、放下拖曳的課程都看這些格子
//   上面是課程方塊（.cal-item）：一門課只畫一個，從第一節延伸到最後一節；時間重疊的課並排（layoutDay，和下載的圖片一樣）
//   並排時把那一天分成 lanes 個小欄（各組並排數的最小公倍數），並排 n 門的方塊佔 lanes / n 欄；
//   有並排的那一天欄位寬一點（並排 2 門是 1.5 倍、3 門是 2 倍），方塊才不會太窄
function renderCalendar() {
  const student = isStudent();
  const courses = calendarCourses();
  const conflicts = calendarConflicts(courses);
  const mine = enrolledIds();
  const weekdays = calendarWeekdays(student ? courses : state.allCourses);
  const today = ((new Date().getDay() + 6) % 7) + 1; // 今天是星期幾（1～7），標示出來

  const chip = (c) => {
    const enrolled = student && mine.has(c.course_id);
    return courseChip(c, {
      conflicts: conflicts.get(c.course_id) ?? [],
      listConflicts: true,
      // 管理員拖任何課、老師拖自己的課（老師的課表上只有自己的課）；退回的課、時間未定的課不能拖
      draggable: !student && !isRejected(c) && !isTba(c),
      preview: student && !enrolled,
      removable: enrolled,
    });
  };

  let start = 2; // 第 1 欄是節次
  const days = weekdays.map((w) => {
    const items = layoutDay(courses.filter((c) => c.weekday === w));
    const lanes = items.map((item) => item.lanes).reduce(lcm, 1);
    const widest = Math.max(1, ...items.map((item) => item.lanes));
    const day = { w, items, lanes, start, width: 1 + 0.5 * (widest - 1) };
    start += lanes;
    return day;
  });
  const column = (d, from = 0, span = d.lanes) => `grid-column: ${d.start + from} / span ${span}`;
  const row = (first, last = first) => `grid-row: ${first + 2} / ${last + 3}`;
  // 每一格有沒有課（學生、老師選取時段時，有課的格子標成紅色）
  const busy = new Set(days.flatMap((d) => d.items.flatMap((item) => {
    const keys = [];
    for (let p = item.first; p <= item.last; p += 1) keys.push(`${d.w}-${p}`);
    return keys;
  })));

  setBi($('calendarNote'), calendarNoteText());
  const grid = $('calendarGrid');
  grid.style.gridTemplateColumns = `var(--period-width) ${days.map((d) =>
    `repeat(${d.lanes}, minmax(0, ${(d.width / d.lanes).toFixed(4)}fr))`).join(' ')}`;
  grid.style.gridTemplateRows = `auto repeat(${PERIODS.length}, minmax(var(--row-height), auto))`;
  grid.style.minWidth = `calc(var(--period-width) + ${days.reduce((sum, d) => sum + d.width, 0)} * var(--day-min-width))`;
  grid.innerHTML = `
    <div class="cal-head cal-corner" style="grid-area: 1 / 1">${bi('節次＼星期', 'Period / Day')}</div>
    ${days.map((d) => `
      <div class="cal-head${d.w === today ? ' today' : ''}" style="grid-row: 1; ${column(d)}">${weekdayHTML(d.w)}</div>`).join('')}
    ${PERIODS.map((p, periodIndex) => `
      <div class="cal-period" style="${row(periodIndex)}; grid-column: 1">${p.code}<small>${p.start}–${p.end}</small></div>
      ${days.map((d) => `<div class="cal-cell" data-weekday="${d.w}" data-period="${periodIndex}"
        ${busy.has(`${d.w}-${periodIndex}`) ? 'data-busy' : ''} style="${row(periodIndex)}; ${column(d)}"></div>`).join('')}
    `).join('')}
    ${days.map((d) => d.items.map((item) => `
      <div class="cal-item" style="${row(item.first, item.last)}; ${column(d, item.lane * (d.lanes / item.lanes), d.lanes / item.lanes)}">
        ${chip(item.course)}
      </div>`).join('')).join('')}`;

  // 時間另訂的課沒有固定時段，放在週課表下方
  const tbaCourses = courses.filter(isTba);
  $('tbaList').innerHTML = tbaCourses.map((c) => chip(c)).join('');
  $('tbaEmpty').hidden = tbaCourses.length > 0;

  // 重畫後補上選取中的時段（學生選好的時段會一直標著，直到清除）
  paintSlot(state.slotDrag ? dragRange(state.slotDrag) : state.slot);

  // 課表上沒有課時，沒有東西可以下載
  const empty = timetableCourses().length === 0;
  $('downloadTimetable').disabled = empty;
  $('downloadTimetable').title = empty
    ? '課表上沒有課程 / There are no courses on the timetable'
    : '把目前看到的課表下載成 PNG 圖檔 / Download this timetable as a PNG image';
}

// 週課表右上角的說明（「中文\nEnglish」）：學生是已選的學分，老師、管理員是固定時段的提醒
function calendarNoteText() {
  return isStudent() ? creditsText() : '每週固定時段，整學期每週相同\nSame time every week, all semester';
}



// ---------- 學生：找課、選課 ----------

// 這門課為什麼不能加入：已選、或和已選的哪門課衝堂；可以加入時回傳 null
//   回傳 { clash: 是不是衝堂（標成紅色）, html: 中英兩行的說明 }
function enrollBlocker(course) {
  if (enrolledIds().has(course.course_id)) return { clash: false, html: bi('已選', 'Enrolled') };
  const clash = state.enrolled.find((c) => overlaps(c, course));
  return clash
    ? { clash: true, html: bi(`衝堂：${clash.course_name}`, `Conflicts with ${courseNameEn(clash)}`) }
    : null;
}

// 找課清單：符合查詢條件的課，可以加入的有「＋」按鈕
//   類別標籤很小，中英放同一行；資料那一行（課號・老師・系所）只在系所後面接上英文系所名稱
function renderPicker() {
  if (!isStudent()) return;
  const results = state.allCourses.filter((c) => matchesQuery(c) && inSlot(c));
  renderSlotFilter(results.length);
  setBi($('pickerEmpty'), state.slot
    ? '這個時段沒有符合條件的課\nNo courses at this time match the filters.'
    : '沒有符合條件的課程\nNo courses match the filters.');
  $('pickerEmpty').hidden = results.length > 0;
  $('pickerList').innerHTML = results.map((c) => {
    const blocker = enrollBlocker(c);
    const category = [c.category, CATEGORY_EN[c.category]].filter(Boolean).join(' ');
    return `
      <div class="pick-item" data-course-id="${c.course_id}" ${blocker ? '' : 'draggable="true"'}>
        <div class="pick-info">
          <strong>${courseNameHTML(c)} <span class="category-tag ${categoryClass(c.category)}">${esc(category)}</span></strong>
          <span class="muted">${bi(`${shortSchedule(c)}・${c.credits} 學分`,
            `${shortSchedule(c, true)} · ${plural(c.credits, 'credit')}`)}</span>
          <span class="muted">${c.course_code ? `${esc(c.course_code)}・` : ''}${c.teacher_name ? esc(c.teacher_name) : '尚未指派 Unassigned'}・${esc(c.department)}${c.department_en ? ` ${esc(c.department_en)}` : ''}</span>
        </div>
        ${blocker
          ? `<span class="pick-blocked${blocker.clash ? ' clash' : ''}">${blocker.html}</span>`
          : `<button type="button" class="pick-add" data-enroll="${c.course_id}" title="加入我的課表 / Add to my timetable">＋</button>`}
      </div>`;
  }).join('');
}

// 滑鼠移到找課清單的某門課上：在課表預覽；移開就取消預覽
function setPreview(course) {
  if ((state.preview?.course_id ?? null) === (course?.course_id ?? null)) return; // 沒變就不重畫
  state.preview = course;
  renderCalendar();
}

async function enrollCourse(course) {
  if (state.enrolling || enrollBlocker(course)) return;
  state.enrolling = true;
  try {
    await api('/api/enrollments', {
      method: 'POST',
      body: JSON.stringify({ course_id: course.course_id }),
    });
    state.preview = null;
    await loadCourses();
    showMessage(`已將「${course.course_name}」加入我的課表\nAdded "${courseNameEn(course)}" to your timetable.`);
  } catch (error) {
    showMessage(error.message, true);
  } finally {
    state.enrolling = false;
  }
}

async function dropCourse(course) {
  try {
    await api(`/api/enrollments/${course.course_id}`, { method: 'DELETE' });
    await loadCourses();
    showMessage(`已將「${course.course_name}」從我的課表移除\nRemoved "${courseNameEn(course)}" from your timetable.`);
  } catch (error) {
    showMessage(error.message, true);
  }
}

// 課表方塊的「×」和清單的「移除」都用 data-drop 標記
function handleDropClick(event) {
  const button = event.target.closest('[data-drop]');
  if (!button) return;
  const course = state.enrolled.find((c) => c.course_id === Number(button.dataset.drop));
  if (course) dropCourse(course);
}



// ---------- 拖曳（管理員、老師） ----------

// 把課程移到星期 newWeekday 的 dropPeriod 那一格；節數不變
//   管理員：審核狀態不變
//   老師：和用表單改時間一樣，不能和自己另一門課重疊（撞到就跳出衝堂視窗），移動後要重新審核；
//         已開課的課移動前先確認，因為審核通過前學生看不到這門課
async function moveCourse({ course, offset }, newWeekday, dropPeriod) {
  const range = periodRange(course);
  if (!range) {
    showMessage('這堂課的時間沒有對齊節次，請用「編輯」修改\n'
      + 'This course does not line up with the periods. Please change it with "Edit".', true);
    return;
  }
  // 例如抓著 b～d 的第 2 節（offset = 1）放到 e，新的開始節次就是 d
  const newFirst = dropPeriod - offset;
  const newLast = newFirst + (range.last - range.first);
  if (newFirst < 0 || newLast >= PERIODS.length) {
    const firstCode = PERIODS[0].code;
    const lastCode = PERIODS[PERIODS.length - 1].code;
    showMessage(`超出可排課的節次範圍（${firstCode}～${lastCode}）\n`
      + `That is outside the periods that can be scheduled (${firstCode}–${lastCode}).`, true);
    return;
  }
  if (newWeekday === course.weekday && newFirst === range.first) return; // 放回原位，不用更新

  const teacher = state.user.role === 'teacher';
  if (teacher && course.status === 'approved' && !confirm(
    `「${course.course_name}」已經開課，移動後要等管理員重新審核，審核通過前學生看不到這門課。確定要移動嗎？\n`
    + `"${courseNameEn(course)}" is already open. After moving it, it needs to be reviewed again, `
    + 'and students cannot see it until it is approved. Move it anyway?')) return;

  const newTime = { weekday: newWeekday, start_time: PERIODS[newFirst].start, end_time: PERIODS[newLast].end };
  try {
    const moved = await api(`/api/courses/${course.course_id}/schedule`, {
      method: 'PATCH',
      body: JSON.stringify(newTime),
    });
    if (state.editingId === course.course_id) resetForm(); // 表單裡的舊資料已經過時
    if (moved.status !== course.status) document.dispatchEvent(new Event('site:review-updated'));
    await refreshAll();
    const where = `星期${WEEKDAY_NAMES[newWeekday]} ${codesText(newFirst, newLast)} 節`;
    const whereEn = `${WEEKDAY_EN[newWeekday]}, ${periodsEn(newFirst, newLast)}`;
    showMessage(teacher
      ? `已將「${course.course_name}」移到${where}，送出申請，等待管理員審核\n`
        + `Moved "${courseNameEn(course)}" to ${whereEn} and submitted it for review.`
      : `已將「${course.course_name}」移到${where}\nMoved "${courseNameEn(course)}" to ${whereEn}.`);
  } catch (error) {
    if (error.conflict) showConflict(error, clashingCourses({ ...course, ...newTime }, false), { moved: true });
    else showMessage(error.message, true);
  }
}



// ---------- 選取時段（老師、學生） ----------
// 在週課表的格子上按住滑鼠往下（或往上）拉，選取同一天連續的節次，選到的格子顏色變深；
// 範圍裡已經有課的格子是紅色。只點一下就是選一節。按在課程方塊上不算（那是跳到清單）。
//   老師：放開後跳到下方「申請開課」表單，帶入星期和起訖節次，看要不要在這個時段排課
//         （正在編輯某門課時，改的是那門課的時間）
//   學生：左邊「找課」只列出和這個時段重疊的課，看這個時段有沒有課；再選一次同一個時段就清除
// 管理員的格子是拖曳課程用的，不能選取。

// 週課表上方的說明（「中文\nEnglish」）
const SLOT_HINTS = {
  teacher: '點課程方塊會跳到下方清單的那一列；把課程方塊拖到別的格子可以換時間（節數不變，移動後要重新審核；退回的課請用「編輯」）。'
    + '在空白格按住滑鼠往下拉選取時段，放開後會跳到「申請開課」表單並帶入星期和節次；紅色的格子表示那一節已經有課。\n'
    + 'Click a course block to jump to its row in the list below. Drag a course block to another cell to change its time '
    + '(the number of periods stays the same; it then needs to be reviewed again; edit rejected courses instead). '
    + 'Press and drag down over empty cells to pick a time; '
    + 'when you release, the "Request a Course" form is filled in with that day and those periods. Red cells already have a course.',
  student: '點課程方塊會跳到下方「我選的課」的那一列。點一下空白時段（或按住往下拉選好幾節），左邊「找課」會列出那個時段有哪些課。\n'
    + 'Click a course block to jump to its row in My Enrolled Courses. Click an empty time (or press and drag down over several periods) '
    + 'to list the courses at that time in Find Courses.',
};

const canSelectSlot = () => Boolean(state.user) && state.user.role !== 'admin';

// 拖曳中的 { weekday, from, to } → { weekday, first, last }（往上拉時 from 比 to 大）
const dragRange = ({ weekday, from, to }) => ({ weekday, first: Math.min(from, to), last: Math.max(from, to) });

// 把時段當成一門課的時間 { weekday, start_time, end_time }，給 overlaps、scheduleLabel 用
const slotTime = ({ weekday, first, last }) => ({ weekday, start_time: PERIODS[first].start, end_time: PERIODS[last].end });

// 學生選好的時段：這門課有沒有和它重疊（沒選時段就都算）
const inSlot = (c) => !state.slot || overlaps(c, slotTime(state.slot));

// 把選取的格子標出來（slot 是 null 就全部清掉）；格子裡已經有課的標成紅色
function paintSlot(slot) {
  $('calendarGrid').querySelectorAll('.cal-cell.slot-selected')
    .forEach((cell) => cell.classList.remove('slot-selected', 'slot-busy'));
  if (!slot) return;
  for (let period = slot.first; period <= slot.last; period += 1) {
    const cell = $('calendarGrid').querySelector(`.cal-cell[data-weekday="${slot.weekday}"][data-period="${period}"]`);
    if (!cell) continue; // 週末沒有課時，星期六、日的欄位不會畫出來
    cell.classList.add('slot-selected');
    cell.classList.toggle('slot-busy', cell.hasAttribute('data-busy'));
  }
}

// 滑鼠底下的格子：課程方塊蓋在格子上面，所以用座標找出底下的那一格（不在課表上回傳 null）
function cellAt(event) {
  return event.target.closest?.('.cal-cell')
    ?? document.elementsFromPoint(event.clientX, event.clientY).find((el) => el.classList.contains('cal-cell'))
    ?? null;
}

// 學生找課上方的「時段」列：選了哪個時段、有幾門課（沒有課時是紅色），旁邊可以清除
function renderSlotFilter(count) {
  $('slotFilter').hidden = !state.slot;
  if (!state.slot) return;
  const time = slotTime(state.slot);
  $('slotFilter').classList.toggle('empty', count === 0);
  $('slotFilterText').innerHTML = count
    ? bi(`${scheduleLabel(time)}：有 ${count} 門課`, `${scheduleLabel(time, true)}: ${plural(count, 'course')}`)
    : bi(`${scheduleLabel(time)}：沒有符合條件的課`, `${scheduleLabel(time, true)}: no matching courses`);
}

// 放開滑鼠：學生篩選找課，老師帶進表單
function finishSlot(drag) {
  const slot = dragRange(drag);
  if (isStudent()) {
    const same = state.slot && ['weekday', 'first', 'last'].every((key) => state.slot[key] === slot[key]);
    state.slot = same ? null : slot;
    paintSlot(state.slot);
    renderPicker();
    if (state.slot) $('slotFilter').scrollIntoView({ behavior: scrollBehavior(), block: 'nearest' });
    return;
  }
  paintSlot(null);
  fillSlotIntoForm(slot);
}

// 老師選取的時段帶進表單，再捲到表單
function fillSlotIntoForm({ weekday, first, last }) {
  $('weekday').value = String(weekday);
  updatePeriodFields();
  $('startPeriod').value = String(first);
  $('endPeriod').value = String(last);
  markTimeFields(false);
  timeFieldLabels().forEach((label) => { // 剛帶入的三個欄位閃一下底色
    label.classList.remove('slot-filled');
    void label.offsetWidth;
    label.classList.add('slot-filled');
  });
  $('editorCard').scrollIntoView({ behavior: scrollBehavior(), block: 'start' });
  // 新增時游標放在課程名稱，接著填就好；編輯時放在星期
  (state.editingId ? $('weekday') : $('courseName')).focus({ preventScroll: true });
}



// ---------- 新增、修改、刪除課程（老師、管理員） ----------

function readForm() {
  const tba = $('weekday').value === 'tba';
  return {
    course_code: $('courseCode').value.trim() || null, // 後端會轉成大寫
    course_name: $('courseName').value.trim(),
    course_name_en: $('courseNameEn').value.trim() || null,
    category: $('category').value,
    department: $('department').value.trim(),
    credits: Number($('credits').value),
    weekday: tba ? null : Number($('weekday').value),
    start_time: tba ? null : PERIODS[$('startPeriod').value].start,
    end_time: tba ? null : PERIODS[$('endPeriod').value].end,
    space_id: $('space').value ? Number($('space').value) : null,
    teacher_id: $('teacher').value ? Number($('teacher').value) : null, // 老師身分時後端會忽略
    notes: $('notes').value.trim() || null,
    status: $('statusField').hidden ? null : $('courseStatus').value, // 只有管理員編輯時有
  };
}

// 管理員編輯時的「審核狀態」：下拉選單的底色跟著狀態變；改成「退回」時備註就是退回原因，一定要寫
function updateStatusField() {
  const select = $('courseStatus');
  select.className = select.value;
  const rejecting = !$('statusField').hidden && select.value === 'rejected';
  $('notes').required = rejecting;
  $('notes').placeholder = rejecting
    ? '退回原因（必填，老師會看到） / Reason for rejection (required; the teacher will see this)'
    : '選填 / Optional';
}

function startEdit(course) {
  state.editingId = course.course_id;
  $('courseName').value = course.course_name;
  $('courseNameEn').value = course.course_name_en ?? '';
  $('courseCode').value = course.course_code ?? '';
  $('category').value = course.category;
  $('department').value = course.department;
  $('credits').value = course.credits;
  $('weekday').value = isTba(course) ? 'tba' : String(course.weekday);
  updatePeriodFields();
  if (!isTba(course)) {
    const range = periodRange(course);
    $('startPeriod').value = range ? String(range.first) : '';
    $('endPeriod').value = range ? String(range.last) : '';
    if (!range) {
      showMessage('這堂課的時間沒有對齊節次，請重新選擇開始與結束節次\n'
        + 'This course does not line up with the periods. Please choose the start and end periods again.', true);
    }
  }
  $('space').value = course.space_id ?? '';
  $('teacher').value = course.teacher_id ?? '';
  $('notes').value = course.notes ?? '';
  $('statusField').hidden = state.user.role !== 'admin';
  $('courseStatus').value = course.status;
  updateStatusField();
  markTimeFields(false);
  // 被退回的課：把備註（退回時系辦寫的原因就寫在備註）放在表單上方，老師修改後再送審（原因是系辦寫的，不翻譯）
  const rejected = course.status === 'rejected' && course.notes;
  $('formReviewComment').innerHTML = rejected
    ? `${bi('系辦退回原因（備註）：', 'Reason for rejection from the department office (Notes):')}<br>${esc(course.notes)}` : '';
  $('formReviewComment').hidden = !rejected;
  // 標題是「編輯課程 Edit Course」，課名接在後面（有英文課名時下面一行是英文）
  $('formTitle').innerHTML = `${bi('編輯課程', 'Edit Course')} <span class="form-title-name">${courseNameHTML(course)}</span>`;
  $('submitButton').innerHTML = state.user.role === 'teacher' && course.status !== 'approved'
    ? bi('修改後重新送審', 'Save and Resubmit') : bi('儲存修改', 'Save Changes');
  $('cancelButton').hidden = false;
  renderCourses();
  $('editorCard').scrollIntoView({ behavior: 'smooth' });
}

function resetForm() {
  const teacher = state.user.role === 'teacher';
  state.editingId = null;
  $('courseForm').reset();
  $('category').value = '選修';
  $('department').value = defaultDepartment();
  updatePeriodFields();
  $('statusField').hidden = true; // 新增的課不用選狀態（管理員新增的直接開課）
  updateStatusField();
  markTimeFields(false);
  $('formReviewComment').hidden = true;
  $('formTitle').innerHTML = teacher ? bi('申請開課', 'Request a Course') : bi('新增課程', 'Add Course');
  $('submitButton').innerHTML = teacher ? bi('送出開課申請', 'Submit Request') : bi('新增課程', 'Add Course');
  $('cancelButton').hidden = true;
}

// 儲存後的訊息（「中文\nEnglish」）：老師送出的課要等審核；管理員改了審核狀態時寫出新的狀態
//   previousStatus：修改前的審核狀態（新增時是 null）
function savedMessage(course, previousStatus) {
  const edited = previousStatus !== null;
  const name = course.course_name;
  const nameEn = courseNameEn(course);
  if (state.user.role === 'teacher' && course.status === 'pending') {
    return edited
      ? `已修改「${name}」，重新送交系辦審核\nUpdated "${nameEn}" and sent it to the department office for review again.`
      : `已送出「${name}」的開課申請，系辦核准後才會開放選課\n`
        + `Submitted the request for "${nameEn}". Students can enroll after the department office approves it.`;
  }
  if (edited && course.status !== previousStatus) {
    return `已更新「${name}」，審核狀態改為「${STATUS_LABELS[course.status]}」\n`
      + `Updated "${nameEn}". Review status changed to ${STATUS_EN[course.status]}.`;
  }
  return edited ? '課程已更新\nCourse updated.' : '課程已新增\nCourse added.';
}

async function saveCourse(event) {
  event.preventDefault();
  const tba = $('weekday').value === 'tba';
  if (!tba && Number($('endPeriod').value) < Number($('startPeriod').value)) {
    showMessage('結束節次不能早於開始節次\nThe end period cannot be earlier than the start period.', true);
    return;
  }
  const editingId = state.editingId;
  const previousStatus = state.allCourses.find((c) => c.course_id === editingId)?.status ?? null;
  const values = readForm();
  try {
    const saved = await api(editingId ? `/api/courses/${editingId}` : '/api/courses', {
      method: editingId ? 'PUT' : 'POST',
      body: JSON.stringify(values),
    });
    resetForm();
    await refreshAll();
    document.dispatchEvent(new Event('site:review-updated')); // 待審核的數量可能變了（送審、改狀態）
    showMessage(savedMessage(saved, previousStatus));
  } catch (error) {
    if (!error.conflict) {
      showMessage(error.message, true);
      return;
    }
    // 衝堂：跳出視窗。老師比對自己的課（老師欄位後端一律是自己）；管理員改成已開課時比對已開課的課
    const teacher = state.user.role === 'teacher';
    const course = { ...values, course_id: editingId, teacher_id: teacher ? state.user.id : values.teacher_id };
    showConflict(error, clashingCourses(course, !teacher), { fromForm: true });
  }
}

async function deleteCourse(course) {
  if (!confirm(`確定刪除「${course.course_name}」？\nDelete "${courseNameEn(course)}"?`)) return;
  try {
    await api(`/api/courses/${course.course_id}`, { method: 'DELETE' });
    if (course.status === 'pending') document.dispatchEvent(new Event('site:review-updated'));
    if (state.editingId === course.course_id) resetForm();
    await refreshAll();
    showMessage('課程已刪除\nCourse deleted.');
  } catch (error) {
    showMessage(error.message, true);
  }
}



// ---------- 下載課表圖片 ----------

// 圖片的版面（CSS 像素）；輸出時放大 scale 倍，字和線條比較清楚
//   圖片和畫面一樣中英雙語：中文一行，下面英文小字一行；只能寫一行的地方（圖例、方塊裡的細節）中英放同一行
const IMAGE = {
  scale: 2,
  margin: 28,
  titleLineHeight: 32, // 中文標題每一行的高度；查詢條件很多時標題最多斷成兩行
  titleEnLineHeight: 22, // 英文標題每一行的高度，也是最多兩行
  noteHeight: 60,    // 標題下面的說明（中英兩行），到週課表上緣的距離
  dayHeight: 46,     // 星期那一列（中英兩行）
  periodWidth: 96,   // 節次那一欄
  dayWidth: 150,     // 每天一欄
  rowHeight: 66,     // 每節一列
  sectionGap: 20,    // 週課表和「時間未定」「衝堂」區之間的距離
  tbaTitleHeight: 30, // 「時間未定」「衝堂」區標題的高度
  clashLineHeight: 19, // 「衝堂」區中文每一行的高度
  clashEnLineHeight: 17, // 「衝堂」區英文每一行的高度
  clashGap: 6,       // 「衝堂」區每一組之間多空一點
  tbaWidth: 160,     // 時間未定的課：方塊大小和間距（畫面上也是 160 寬）
  tbaHeight: 92,     // 比畫面高一點，放得下英文課名
  tbaGap: 8,
  legendRowHeight: 22, // 頁尾圖例每一行的高度（類別一組、審核狀態和衝堂一組，放不下會再換行）
  footerBottom: 19,  // 下載時間英文那一行到圖片下緣的距離
  swatch: 14,        // 圖例的色塊大小
  font: '"Noto Sans TC", "Microsoft JhengHei", sans-serif',
};

// 圖片裡的課：和畫面上的課表一樣，但不含學生在找課清單上預覽的課
function timetableCourses() {
  return isStudent() ? state.enrolled : calendarCourses();
}

// 查詢列目前的條件，中英各一份，例如
//   [{ zh: '老師：王大明老師', en: 'Teacher: 王大明老師' }, { zh: '教室：427 一般教室（40 人）', en: 'Room: 427 Classroom (40 seats)' }]
//   學生的課表是自己選的課，不受查詢列影響，所以學生一律回傳空陣列
//   選項的字用 data-zh、data-en（畫面上的選項是中英同一行）
function timetableFilters() {
  if (isStudent()) return [];
  const filters = [];
  const keyword = $('qKeyword').value.trim();
  if (keyword) filters.push({ zh: `關鍵字：「${keyword}」`, en: `Keyword: "${keyword}"` });
  [
    ['qCategory', '領域類別', 'Category'], ['qDepartment', '開課系所', 'Department'], ['qWeekday', '星期', 'Day'],
    ['filterTeacher', '老師', 'Teacher'], ['filterSpace', '教室', 'Room'], ['qStatus', '審核狀態', 'Review Status'],
  ].forEach(([id, label, labelEn]) => {
    // 管理員可以複選，一個條件可能選了好幾個，例如「領域類別：必修、選修」
    const chosen = [...$(id).selectedOptions].filter((o) => o.value);
    if (!chosen.length) return;
    // 「（尚未指派）」這種整個包在括號裡的選項，去掉括號，避免標題出現兩層括號
    const texts = chosen.map((o) => (o.dataset.zh ?? o.textContent).replace(/^（(.*)）$/, '$1'));
    const textsEn = chosen.map((o, i) => o.dataset.en ?? texts[i]);
    filters.push({ zh: `${label}：${texts.join('、')}`, en: `${labelEn}: ${textsEn.join(', ')}` });
  });
  return filters;
}

// 圖片標題：學生是「某某某的課表」；老師是「某某老師的課表」、管理員是「週課表」，
// 有查詢條件時接在後面，例如「週課表（老師：王大明老師）」，看圖的人才知道這張圖只有部分課程
//   en 時是英文標題，例如「Weekly Timetable (Teacher: 王大明老師)」；名字沒有英文，維持中文
function timetableTitle(en = false) {
  const name = state.user.name;
  const mine = en ? `Timetable of ${name}` : `${name}的課表`;
  if (isStudent()) return mine;
  const title = state.user.role === 'teacher' ? mine : (en ? 'Weekly Timetable' : '週課表');
  const filters = timetableFilters();
  if (!filters.length) return title;
  return en
    ? `${title} (${filters.map((f) => f.en).join('; ')})`
    : `${title}（${filters.map((f) => f.zh).join('、')}）`;
}

// 2026-12-14；withTime 時是 2026-12-14 15:30
function dateText(date, withTime = false) {
  const pad = (n) => String(n).padStart(2, '0');
  const day = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  return withTime ? `${day} ${pad(date.getHours())}:${pad(date.getMinutes())}` : day;
}

// 課程在週課表上佔的列（PERIODS 的索引）：和畫面一樣，時間碰到哪幾節就佔哪幾列；不在任何一節裡回傳 null
function coveredRows(course) {
  const rows = PERIODS.map((p, i) => i)
    .filter((i) => hhmm(course.start_time) < PERIODS[i].end && PERIODS[i].start < hhmm(course.end_time));
  return rows.length ? { first: rows[0], last: rows[rows.length - 1] } : null;
}

// 同一天的課排版：跨好幾節的課畫成一個長方塊；時間重疊的課並排
//   lane：排在第幾條，lanes：和它重疊的那一群課總共排成幾條
function layoutDay(courses) {
  const items = [];
  courses.forEach((course) => {
    const rows = coveredRows(course);
    if (rows) items.push({ course, ...rows });
  });
  items.sort((a, b) => a.first - b.first || b.last - a.last);

  let group = [];
  let groupEnd = -1;
  const finishGroup = () => {
    const lanes = Math.max(...group.map((item) => item.lane)) + 1;
    group.forEach((item) => { item.lanes = lanes; });
  };

  items.forEach((item) => {
    if (item.first > groupEnd && group.length) {
      finishGroup();
      group = [];
    }
    // 放進第一條已經空出來的位置
    const laneEnds = [];
    group.forEach((g) => { laneEnds[g.lane] = Math.max(laneEnds[g.lane] ?? -1, g.last); });
    let lane = 0;
    while (laneEnds[lane] !== undefined && laneEnds[lane] >= item.first) lane += 1;
    item.lane = lane;
    group.push(item);
    groupEnd = Math.max(groupEnd, item.last);
  });
  if (group.length) finishGroup();
  return items;
}

// 類別的色塊：必修、選修是實心；通識、體育是淡色底加類別顏色的細框
function categoryColors(category) {
  const style = categoryStyle(category);
  return style.fill === style.edge
    ? { fill: style.fill, text: style.ink }
    : { fill: style.fill, text: style.ink, border: style.edge, borderWidth: 1 };
}

// 課程方塊的配色，和週課表的 .chip 一樣
//   已開課、沒衝堂的課：領域類別的配色（categoryColors）
//   bar: true 的方塊左邊另外畫一條類別顏色的直條：底色不是類別顏色的（審核中、退回、衝堂），和淡色的通識、體育
//   退回的課：灰底加淡紅斜線（stripe）、紅框（border）
function chipColors(course, conflict) {
  if (course.status === 'rejected') {
    return { fill: '#eceef1', stripe: '#f8dfe2', border: '#c74d56', text: '#7a2c33', bar: true };
  }
  if (course.status === 'pending') {
    return conflict
      ? { fill: '#fdecee', text: '#a8323d', dash: '#c74d56', bar: true }
      : { fill: '#fffaf0', text: '#6b4a00', dash: '#d9a400', bar: true };
  }
  if (conflict) return { fill: '#c74d56', text: '#fff', bar: true };
  const colors = categoryColors(course.category);
  return colors.border ? { ...colors, bar: true } : colors;
}

// 圖例：只列出這張圖裡有出現的顏色，分成兩組，各自從新的一行開始
//   第一組是領域類別；第二組是審核狀態和衝堂（衝堂的色塊用已開課衝堂的紅色；審核中又衝堂的課是淡紅色虛線框）
//   說明中英放同一行，例如「必修 Required」
function legendItems(courses, conflicts) {
  const conflict = (c) => conflicts.has(c.course_id);
  const has = (test) => courses.some(test);
  const item = (label, status, isConflict) => ({ label, ...chipColors({ status }, isConflict) });
  const statusLabel = (status) => `${STATUS_LABELS[status]} ${STATUS_EN[status]}`;
  const categories = CATEGORIES.filter((category) => has((c) => c.category === category))
    .map((category) => ({ label: `${category} ${CATEGORY_EN[category]}`, ...categoryColors(category) }));
  const statuses = [
    has((c) => c.status === 'pending' && !conflict(c)) && item(statusLabel('pending'), 'pending', false),
    has((c) => c.status !== 'rejected' && conflict(c)) && item('衝堂 Conflict', 'approved', true),
    has((c) => c.status === 'rejected') && item(statusLabel('rejected'), 'rejected', false),
  ].filter(Boolean);
  return [categories, statuses].filter((group) => group.length);
}

// 圖例的排版：一個一個往右排，超過 maxWidth 就換行；每一組從新的一行開始
//   回傳每一行的圖例，每個圖例多了 x（離左邊多遠）
function layoutLegend(ctx, groups, maxWidth) {
  ctx.font = `12px ${IMAGE.font}`;
  const rows = [];
  groups.forEach((items) => {
    let row = [];
    let x = 0;
    rows.push(row);
    items.forEach((item) => {
      const width = IMAGE.swatch + 6 + ctx.measureText(item.label).width;
      if (row.length && x + width > maxWidth) {
        row = [];
        rows.push(row);
        x = 0;
      }
      row.push({ ...item, x });
      x += width + 18;
    });
  });
  return rows;
}

// 斜線底（和畫面上 .chip.status-rejected 的 repeating-linear-gradient 一樣）：base 色底加 stripe 色的斜線
//   用一小塊 12×12 的圖重複鋪滿；斜線穿過角落，鋪起來才會接得起來
function stripePattern(ctx, base, stripe) {
  const size = 12;
  const tile = document.createElement('canvas');
  tile.width = size;
  tile.height = size;
  const t = tile.getContext('2d');
  t.fillStyle = base;
  t.fillRect(0, 0, size, size);
  t.strokeStyle = stripe;
  t.lineWidth = size / (2 * Math.SQRT2); // 斜線和空白一樣寬
  [[-size / 2, size / 2, size / 2, -size / 2], [0, size, size, 0], [size / 2, size * 1.5, size * 1.5, size / 2]]
    .forEach(([x1, y1, x2, y2]) => {
      t.beginPath();
      t.moveTo(x1, y1);
      t.lineTo(x2, y2);
      t.stroke();
    });
  return ctx.createPattern(tile, 'repeat');
}

// 依 chipColors 的配色填滿目前的路徑並畫外框：審核中是虛線框，退回是斜線底加實線紅框，
// 通識、體育是類別顏色的細框（borderWidth）
function paintChip(ctx, colors, lineWidth, dash) {
  ctx.fillStyle = colors.stripe ? stripePattern(ctx, colors.fill, colors.stripe) : colors.fill;
  ctx.fill();
  if (colors.dash || colors.border) {
    ctx.setLineDash(colors.dash ? dash : []);
    ctx.lineWidth = colors.borderWidth ?? lineWidth;
    ctx.strokeStyle = colors.dash || colors.border;
    ctx.stroke();
    ctx.setLineDash([]);
  }
}

function roundRectPath(ctx, x, y, width, height, radius) {
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + width, y, x + width, y + height, radius);
  ctx.arcTo(x + width, y + height, x, y + height, radius);
  ctx.arcTo(x, y + height, x, y, radius);
  ctx.arcTo(x, y, x + width, y, radius);
  ctx.closePath();
}

// 依寬度把文字斷成幾行；超過 maxLines 行時，最後一行結尾改成「…」
//   中文和全形標點一個字一個字排（中文沒有空格，哪裡都能斷）；英文以單字為單位，在空白處斷行，
//   單一個英文字比整行還寬時（並排的窄方塊）才從中間切開，切開的地方加連字號，例如「Programm-」「ing」
const WRAP_TOKENS = /\s+|[^\s⺀-鿿豈-﫿＀-￯]+|./gu;
function wrapText(ctx, text, maxWidth, maxLines) {
  if (maxLines < 1) return [];
  const fits = (s) => ctx.measureText(s).width <= maxWidth;
  const lines = [];
  let line = '';
  (text.match(WRAP_TOKENS) ?? []).forEach((token) => {
    const space = /^\s+$/.test(token);
    if (!line && space) return; // 行首不留空白
    if (fits(line + token)) {
      line += token;
      return;
    }
    if (line) lines.push(line.trimEnd());
    line = '';
    if (space) return; // 在空白處斷行，空白本身不畫
    let rest = [...token];
    while (rest.length > 1 && !fits(rest.join(''))) {
      let cut = rest.length - 1; // 前面留幾個字：盡量多，但加上「-」還要放得下，至少留一個字
      while (cut > 1 && !fits(`${rest.slice(0, cut).join('')}-`)) cut -= 1;
      lines.push(`${rest.slice(0, cut).join('')}-`);
      rest = rest.slice(cut);
    }
    line = rest.join('');
  });
  if (line.trim()) lines.push(line.trimEnd());
  if (lines.length <= maxLines) return lines;

  // 最後一行是切開的半個英文字時，去掉連字號，直接接「…」
  const kept = lines.slice(0, maxLines);
  let last = kept[maxLines - 1].replace(/-$/, '');
  while (last && ctx.measureText(`${last}…`).width > maxWidth) last = last.slice(0, -1);
  kept[maxLines - 1] = `${last}…`;
  return kept;
}

// 課程方塊上的衝堂文字，最多 room 行：「⚠ 衝堂 Conflict」，下面每個衝堂對象一行（中英同一行，寫不下的部分變成「…」）
//   放不下時最後一行改成「…還有 N 門 N more」；只放得下一行時只寫「⚠ 衝堂 Conflict」
//   （完整的中英清單在圖片下方的「衝堂」區）
function clashLines(conflicts, room) {
  if (!conflicts.length || room < 1) return [];
  const head = '⚠ 衝堂 Conflict';
  const partners = conflicts.map((x) => {
    const zh = conflictPartnerText(x);
    const en = conflictPartnerText(x, true);
    return `・${zh}${en !== zh ? ` ${en}` : ''}`; // 沒有英文課名、也沒有原因時，英文和中文一樣，就不重複
  });
  if (partners.length + 1 <= room) return [head, ...partners];
  if (room === 1) return [head];
  const shown = room - 2;
  const rest = partners.length - shown;
  return [head, ...partners.slice(0, shown),
    shown ? `…還有 ${rest} 門 ${rest} more` : `・共 ${rest} 門 ${plural(rest, 'course')}`];
}

// 一個課程方塊：課程名稱（最多兩行）、英文課名小字（最多兩行），
// 下面依序是老師、教室（前面是教室顏色的圓點）、審核狀態、衝堂對象、領域類別，放不下的就省略
//   chipColors 的 bar 是 true 時（審核中、退回、衝堂、淡色的通識和體育），左邊畫一條類別顏色的直條
//   conflicts：和這門課衝堂的課（findConflicts 的結果）
function drawCourseBlock(ctx, course, conflicts, x, y, width, height) {
  const colors = chipColors(course, conflicts.length > 0);
  const pad = 6;
  const textX = x + (colors.bar ? pad + 6 : pad); // 有直條時字往右移
  const nameHeight = 17;
  const nameEnHeight = 14;
  const detailHeight = 15;
  const dotSize = 8;     // 教室圓點的直徑
  const dotGap = 5;      // 圓點和教室代號之間的距離

  ctx.save();
  roundRectPath(ctx, x, y, width, height, 6);
  paintChip(ctx, colors, 2, [5, 3]);
  ctx.clip(); // 字超出方塊的部分不畫

  if (colors.bar) {
    roundRectPath(ctx, x + 3, y + 3, 4, height - 6, 2);
    ctx.fillStyle = categoryStyle(course.category).edge;
    ctx.fill();
    if (conflicts.length && course.status === 'approved') { // 衝堂的紅底上加白邊，直條才看得出來
      ctx.lineWidth = 1;
      ctx.strokeStyle = '#fff';
      ctx.stroke();
    }
  }

  // 老師的名字只有中文；其他細節中英放同一行；dot 是教室圓點的顏色
  const details = [
    { text: course.teacher_name || '尚未指派 Unassigned' },
    course.room_code ? { text: course.room_code, dot: roomColor(course.space_id) } : { text: '未指定教室 No room' },
  ];
  if (course.status === 'rejected') details.push({ text: '⚠ 退回 Rejected' });
  else if (course.status !== 'approved') details.push({ text: `（${STATUS_LABELS[course.status]} ${STATUS_EN[course.status]}）` });

  const innerWidth = x + width - pad - textX;
  const innerHeight = height - pad * 2;
  const bottom = y + height - pad;
  ctx.fillStyle = colors.text;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';

  let lineY = y + pad;
  const drawName = (lines, lineHeight) => lines.forEach((line) => {
    ctx.fillText(line, textX, lineY);
    lineY += lineHeight;
  });

  const nameEn = course.course_name_en;
  ctx.font = `600 13px ${IMAGE.font}`;
  drawName(wrapText(ctx, course.course_name, innerWidth,
    innerHeight >= nameHeight * 2 + (nameEn ? nameEnHeight : 0) + detailHeight ? 2 : 1), nameHeight);

  // 英文課名：空間夠（還放得下兩行細節）才斷成兩行；沒有英文課名就不畫這一行
  if (nameEn) {
    const left = bottom - lineY;
    ctx.font = `11px ${IMAGE.font}`;
    drawName(wrapText(ctx, nameEn, innerWidth,
      left >= nameEnHeight * 2 + detailHeight * 2 ? 2 : Math.min(1, Math.floor(left / nameEnHeight))), nameEnHeight);
  }

  ctx.font = `12px ${IMAGE.font}`;
  const room = Math.floor((bottom - lineY) / detailHeight);
  // 類別（例如「必修 Required」）放最後：方塊的顏色已經看得出類別，放不下就省略
  const lines = [...details, ...clashLines(conflicts, room - details.length).map((text) => ({ text })),
    ...(course.category ? [{ text: `${course.category} ${CATEGORY_EN[course.category] ?? ''}`.trim() }] : [])];
  lines.slice(0, Math.max(room, 0)).forEach(({ text, dot }) => {
    let lineX = textX;
    if (dot) {
      ctx.beginPath();
      ctx.arc(lineX + dotSize / 2, lineY + detailHeight / 2 - 0.5, dotSize / 2, 0, Math.PI * 2);
      ctx.fillStyle = dot;
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = '#fff'; // 白邊：深色底上也看得出圓點
      ctx.stroke();
      ctx.fillStyle = colors.text;
      lineX += dotSize + dotGap;
    }
    ctx.fillText(wrapText(ctx, text, innerWidth - (lineX - textX), 1)[0] ?? '', lineX, lineY);
    lineY += detailHeight;
  });
  ctx.restore();
}

// 圖片下方「衝堂」區的內容：圖裡的課和它的衝堂對象組成的每一組（對方被篩選掉也列出），依星期、時間排序
//   每一組中英各一份，例如
//   zh：「星期三｜資料庫系統（e–g 節）↔ 統計學（e–f 節）｜同教室」
//   en：「Wednesday | Database Systems (periods e–g) ↔ Statistics (periods e–f) | Same room」
function conflictPairLines(courses, conflicts) {
  const seen = new Set();
  const pairs = [];
  courses.forEach((a) => {
    (conflicts.get(a.course_id) ?? []).forEach((x) => {
      const b = x.course;
      const key = [a.course_id, b.course_id].sort((m, n) => m - n).join('-');
      if (seen.has(key)) return;
      seen.add(key);
      const [first, second] = a.start_time <= b.start_time ? [a, b] : [b, a]; // 先開始的課放前面
      pairs.push({ first, second, x });
    });
  });
  pairs.sort((p, q) => p.first.weekday - q.first.weekday
    || p.first.start_time.localeCompare(q.first.start_time));
  return pairs.map(({ first, second, x }) => {
    const reason = conflictReason(x);
    const reasonEn = conflictReason(x, true);
    return {
      zh: `星期${WEEKDAY_NAMES[first.weekday]}｜`
        + `${first.course_name}（${shortPeriod(first)}）↔ ${second.course_name}（${shortPeriod(second)}）`
        + `${reason ? `｜${reason}` : ''}`,
      en: `${WEEKDAY_EN[first.weekday]} | `
        + `${courseNameEn(first)} (${shortPeriod(first, true)}) ↔ ${courseNameEn(second)} (${shortPeriod(second, true)})`
        + `${reasonEn ? ` | ${reasonEn[0].toUpperCase()}${reasonEn.slice(1)}` : ''}`,
    };
  });
}

// 區塊標題：中文粗體，英文小字接在同一行後面，例如「時間未定 Time TBA」
function drawSectionTitle(ctx, zh, en, x, y) {
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#273247';
  ctx.font = `600 15px ${IMAGE.font}`;
  ctx.fillText(zh, x, y);
  const enX = x + ctx.measureText(zh).width + 8;
  ctx.fillStyle = '#78808c';
  ctx.font = `13px ${IMAGE.font}`;
  ctx.fillText(en, enX, y + 2);
}

// 把目前看到的課表畫在一張 canvas 上
function drawTimetable() {
  const courses = timetableCourses();
  const conflicts = calendarConflicts(courses);
  const weekdays = calendarWeekdays(isStudent() ? courses : state.allCourses);
  const S = IMAGE;

  const gridLeft = S.margin;
  const gridWidth = S.periodWidth + S.dayWidth * weekdays.length;
  const gridHeight = S.dayHeight + S.rowHeight * PERIODS.length;

  // 先量中英標題各要斷成幾行（各最多兩行），才知道週課表要從多高的地方開始畫
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  ctx.font = `700 24px ${S.font}`;
  const titleLines = wrapText(ctx, timetableTitle(), gridWidth, 2);
  ctx.font = `600 15px ${S.font}`;
  const titleEnLines = wrapText(ctx, timetableTitle(true), gridWidth, 2);
  const titleHeight = titleLines.length * S.titleLineHeight + titleEnLines.length * S.titleEnLineHeight;
  const gridTop = S.margin + titleHeight + S.noteHeight;

  // 時間另訂的課排在週課表下方，一排放不下就換行；沒有這種課就不畫這一區
  const tbaCourses = courses.filter(isTba);
  const tbaPerRow = Math.max(1, Math.floor((gridWidth + S.tbaGap) / (S.tbaWidth + S.tbaGap)));
  const tbaRows = Math.ceil(tbaCourses.length / tbaPerRow);
  const tbaSectionHeight = tbaCourses.length
    ? S.sectionGap + S.tbaTitleHeight + tbaRows * (S.tbaHeight + S.tbaGap) - S.tbaGap
    : 0;

  // 衝堂：每一組中文一行、下面英文小字一行（太長就各斷成兩行），方塊太小寫不下衝堂對象時看這裡；
  // 沒有衝堂就不畫這一區。每一行先算好離區塊標題下緣多遠（top）
  const clashPairs = conflictPairLines(courses, conflicts);
  let clashHeight = 0;
  const clashTexts = clashPairs.flatMap(({ zh, en }) => {
    const lines = [];
    const add = (text, isEn, lineHeight) => {
      lines.push({ text, en: isEn, top: clashHeight });
      clashHeight += lineHeight;
    };
    ctx.font = `13px ${S.font}`;
    wrapText(ctx, zh, gridWidth, 2).forEach((text) => add(text, false, S.clashLineHeight));
    ctx.font = `12px ${S.font}`;
    wrapText(ctx, en, gridWidth, 2).forEach((text) => add(text, true, S.clashEnLineHeight));
    clashHeight += S.clashGap;
    return lines;
  });
  const clashSectionHeight = clashPairs.length
    ? S.sectionGap + S.tbaTitleHeight + clashHeight
    : 0;

  // 頁尾：上面是圖例（類別一組、審核狀態和衝堂一組，各自換行），下面靠右是下載時間（中英兩行）
  const legendRows = layoutLegend(ctx, legendItems(courses, conflicts), gridWidth);
  const footerTop = gridTop + gridHeight + tbaSectionHeight + clashSectionHeight;
  const legendTop = footerTop + 22; // 第一行圖例的垂直中心
  const footerY = legendTop + legendRows.length * S.legendRowHeight + 4; // 下載時間中文那一行的垂直中心
  const footerEnY = footerY + 17;   // 英文那一行
  const width = S.margin * 2 + gridWidth;
  const height = footerEnY + S.footerBottom;

  // 改變 canvas 大小會清掉之前的設定（字型、縮放），所以縮放要在這之後才設
  canvas.width = width * S.scale;
  canvas.height = height * S.scale;
  ctx.scale(S.scale, S.scale);
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, width, height);
  ctx.textBaseline = 'top';

  // 標題（含查詢條件）：中文，下面是英文
  ctx.fillStyle = '#319da5';
  ctx.font = `700 24px ${S.font}`;
  titleLines.forEach((line, i) => ctx.fillText(line, gridLeft, S.margin + i * S.titleLineHeight));
  const titleEnTop = S.margin + titleLines.length * S.titleLineHeight;
  ctx.font = `600 15px ${S.font}`;
  titleEnLines.forEach((line, i) => ctx.fillText(line, gridLeft, titleEnTop + i * S.titleEnLineHeight));

  // 說明：和畫面上一樣是「中文\nEnglish」，中文一行、英文小字一行
  const [noteZh, noteEn = ''] = calendarNoteText().split('\n');
  const noteTop = S.margin + titleHeight + 6;
  ctx.fillStyle = '#78808c';
  ctx.font = `14px ${S.font}`;
  ctx.fillText(noteZh, gridLeft, noteTop);
  ctx.font = `12px ${S.font}`;
  ctx.fillText(noteEn, gridLeft, noteTop + 20);

  // 表頭（星期）和節次欄的底色
  ctx.fillStyle = '#fcfbfb';
  ctx.fillRect(gridLeft, gridTop, gridWidth, S.dayHeight);
  ctx.fillRect(gridLeft, gridTop, S.periodWidth, gridHeight);

  // 格線
  ctx.strokeStyle = '#e5e1e2';
  ctx.lineWidth = 1;
  for (let col = 0; col <= weekdays.length; col += 1) {
    const x = gridLeft + S.periodWidth + col * S.dayWidth;
    ctx.beginPath();
    ctx.moveTo(x, gridTop);
    ctx.lineTo(x, gridTop + gridHeight);
    ctx.stroke();
  }
  for (let row = 0; row <= PERIODS.length; row += 1) {
    const y = gridTop + S.dayHeight + row * S.rowHeight;
    ctx.beginPath();
    ctx.moveTo(gridLeft, y);
    ctx.lineTo(gridLeft + gridWidth, y);
    ctx.stroke();
  }
  ctx.strokeRect(gridLeft, gridTop, gridWidth, gridHeight);

  // 星期：中文一行、英文小字一行（和畫面上的表頭一樣）
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#78808c';
  const headY = gridTop + S.dayHeight / 2;
  const drawHead = (zh, en, x) => {
    ctx.font = `600 13px ${S.font}`;
    ctx.fillText(zh, x, headY - 8);
    ctx.font = `11px ${S.font}`;
    ctx.fillText(en, x, headY + 9);
  };
  drawHead('節次＼星期', 'Period / Day', gridLeft + S.periodWidth / 2);
  weekdays.forEach((w, col) => {
    const x = gridLeft + S.periodWidth + col * S.dayWidth + S.dayWidth / 2;
    drawHead(`星期${WEEKDAY_NAMES[w]}`, WEEKDAY_EN[w], x);
  });

  // 節次：代碼和時間
  PERIODS.forEach((p, row) => {
    const centerY = gridTop + S.dayHeight + row * S.rowHeight + S.rowHeight / 2;
    ctx.fillStyle = '#273247';
    ctx.font = `600 14px ${S.font}`;
    ctx.fillText(p.code, gridLeft + S.periodWidth / 2, centerY - 9);
    ctx.fillStyle = '#78808c';
    ctx.font = `11px ${S.font}`;
    ctx.fillText(`${p.start}–${p.end}`, gridLeft + S.periodWidth / 2, centerY + 9);
  });

  // 課程方塊
  weekdays.forEach((w, col) => {
    const dayLeft = gridLeft + S.periodWidth + col * S.dayWidth;
    layoutDay(courses.filter(c => c.weekday === w)).forEach((item) => {
      const laneWidth = (S.dayWidth - 6) / item.lanes;
      drawCourseBlock(
        ctx,
        item.course,
        conflicts.get(item.course.course_id) ?? [],
        dayLeft + 3 + item.lane * laneWidth,
        gridTop + S.dayHeight + item.first * S.rowHeight + 3,
        laneWidth - (item.lanes > 1 ? 3 : 0),
        (item.last - item.first + 1) * S.rowHeight - 6,
      );
    });
  });

  // 時間未定
  if (tbaCourses.length) {
    const tbaTop = gridTop + gridHeight + S.sectionGap;
    drawSectionTitle(ctx, '時間未定', 'Time TBA', gridLeft, tbaTop);
    tbaCourses.forEach((course, i) => {
      drawCourseBlock(
        ctx,
        course,
        conflicts.get(course.course_id) ?? [],
        gridLeft + (i % tbaPerRow) * (S.tbaWidth + S.tbaGap),
        tbaTop + S.tbaTitleHeight + Math.floor(i / tbaPerRow) * (S.tbaHeight + S.tbaGap),
        S.tbaWidth,
        S.tbaHeight,
      );
    });
  }

  // 衝堂
  if (clashPairs.length) {
    const clashTop = gridTop + gridHeight + tbaSectionHeight + S.sectionGap;
    drawSectionTitle(ctx, `衝堂（${clashPairs.length} 組）`, plural(clashPairs.length, 'conflict'), gridLeft, clashTop);
    clashTexts.forEach((line) => {
      ctx.fillStyle = line.en ? '#b8616a' : '#a8323d'; // 英文小字顏色淡一點
      ctx.font = `${line.en ? 12 : 13}px ${S.font}`;
      ctx.fillText(line.text, gridLeft, clashTop + S.tbaTitleHeight + line.top);
    });
  }

  // 頁尾：圖例（色塊＋說明），下面靠右是下載時間（中英兩行）
  ctx.textBaseline = 'middle';
  ctx.font = `12px ${S.font}`;
  legendRows.forEach((row, i) => {
    const legendY = legendTop + i * S.legendRowHeight;
    row.forEach((legend) => {
      const legendX = gridLeft + legend.x;
      roundRectPath(ctx, legendX, legendY - S.swatch / 2, S.swatch, S.swatch, 3);
      paintChip(ctx, legend, 1.5, [3, 2]);
      ctx.textAlign = 'left';
      ctx.fillStyle = '#273247';
      ctx.fillText(legend.label, legendX + S.swatch + 6, legendY);
    });
  });
  const downloadedAt = dateText(new Date(), true);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#78808c';
  ctx.fillText(`下載時間：${downloadedAt}　暨南大學 課程排課`, gridLeft + gridWidth, footerY);
  ctx.font = `11px ${S.font}`;
  ctx.fillText(`Downloaded ${downloadedAt} · National Chi Nan University Course Scheduling`, gridLeft + gridWidth, footerEnY);

  return canvas;
}

async function downloadTimetable() {
  try {
    await document.fonts.ready; // 等字型載入，避免畫出來的字是備用字型
    const canvas = drawTimetable();
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('課表圖片產生失敗，請再試一次\nCould not create the timetable image. Please try again.');

    // 檔名用圖片標題；關鍵字是使用者自己打的，換掉 Windows 檔名不能用的字元 \ / : * ? " < > |
    const filename = `${timetableTitle().replace(/[\\/:*?"<>|]/g, '_')}_${dateText(new Date())}.png`;
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showMessage(`已下載課表圖片：${filename}\nDownloaded the timetable image: ${filename}`);
  } catch (error) {
    showMessage(error.message, true);
  }
}



// ---------- 事件 ----------

$('courseForm').addEventListener('submit', saveCourse);
$('downloadTimetable').addEventListener('click', downloadTimetable);
$('weekday').addEventListener('change', updatePeriodFields);
// 衝堂後標紅框的時間欄位：改了任何一個就拿掉紅框
['weekday', 'startPeriod', 'endPeriod'].forEach((id) => $(id).addEventListener('change', () => markTimeFields(false)));
$('courseStatus').addEventListener('change', updateStatusField);
$('messageClose').addEventListener('click', () => showMessage(''));

// 衝堂視窗關掉後：表單送出時跳出來的，回到表單的時間欄位並標紅框
$('conflictDialog').addEventListener('close', () => {
  if (!state.conflictFromForm) return;
  markTimeFields(true);
  $('weekday').focus();
});

// 查詢列：一邊輸入一邊篩選
$('qKeyword').addEventListener('input', renderAll);
FILTER_IDS.forEach((id) => {
  $(id).addEventListener('change', renderAll);
});
$('clearSearch').addEventListener('click', clearSearch);
$('clearSlot').addEventListener('click', () => {
  state.slot = null;
  paintSlot(null);
  renderPicker();
});

$('rejectForm').addEventListener('submit', rejectCourse);
$('rejectCancel').addEventListener('click', () => $('rejectDialog').close());

// 找課清單：滑鼠移到哪門課就預覽哪門課。按「＋」也可用鍵盤或觸控加入。
$('pickerList').addEventListener('mouseover', (event) => {
  if (state.dragInfo) return;
  const item = event.target.closest('.pick-item');
  setPreview(item ? state.allCourses.find((c) => c.course_id === Number(item.dataset.courseId)) : null);
});
$('pickerList').addEventListener('mouseleave', () => { if (!state.dragInfo) setPreview(null); });
$('pickerList').addEventListener('click', (event) => {
  const button = event.target.closest('[data-enroll]');
  if (!button) return;
  const course = state.allCourses.find((c) => c.course_id === Number(button.dataset.enroll));
  if (course) enrollCourse(course);
});

const calendarCard = $('calendarCard');
// 週課表：方塊右上角的「×」是移除（學生）；點方塊其他地方跳到下方清單的那一列
calendarCard.addEventListener('click', (event) => {
  if (event.target.closest('[data-drop]')) {
    handleDropClick(event);
    return;
  }
  const chip = event.target.closest('.chip[data-course-id]');
  if (chip) jumpToRow(Number(chip.dataset.courseId));
});
// 用鍵盤：方塊可以用 Tab 移過去，按 Enter 或空白鍵跳到清單
calendarCard.addEventListener('keydown', (event) => {
  const chip = event.target;
  if (!chip.matches?.('.chip[data-course-id]') || !['Enter', ' '].includes(event.key)) return;
  event.preventDefault();
  jumpToRow(Number(chip.dataset.courseId));
});

// 選取時段（老師、學生）：在格子上按下 → 拉 → 放開（見「選取時段」）
$('calendarGrid').addEventListener('mousedown', (event) => {
  if (!canSelectSlot() || event.button !== 0 || event.target.closest('.chip')) return;
  const cell = cellAt(event);
  if (!cell) return;
  event.preventDefault(); // 拉的時候不要選到文字
  const period = Number(cell.dataset.period);
  state.slotDrag = { weekday: Number(cell.dataset.weekday), from: period, to: period };
  paintSlot(dragRange(state.slotDrag));
});
// 只能在同一天（同一欄）裡上下拉；經過課程方塊時看方塊底下的格子
$('calendarGrid').addEventListener('mouseover', (event) => {
  const drag = state.slotDrag;
  const cell = drag && cellAt(event);
  if (!cell || Number(cell.dataset.weekday) !== drag.weekday) return;
  drag.to = Number(cell.dataset.period);
  paintSlot(dragRange(drag));
});
// 在課表外面放開也算
document.addEventListener('mouseup', () => {
  const drag = state.slotDrag;
  if (!drag) return;
  state.slotDrag = null;
  finishSlot(drag);
});
// 拉到一半切到別的視窗：取消這次選取
window.addEventListener('blur', () => {
  if (!state.slotDrag) return;
  state.slotDrag = null;
  paintSlot(state.slot);
});

function startDrag(event, source, info, effect) {
  state.dragInfo = info;
  event.dataTransfer.effectAllowed = effect;
  event.dataTransfer.setData('text/plain', String(info.course.course_id));
  source.classList.add('dragging');
}

function clearDropHighlight() {
  calendarCard.classList.remove('enrollment-target');
  calendarCard.querySelector('.drop-target')?.classList.remove('drop-target');
}

function finishDrag() {
  const info = state.dragInfo;
  state.dragInfo = null;
  clearDropHighlight();
  $('calendarGrid').classList.remove('moving');
  document.querySelector('.dragging')?.classList.remove('dragging');
  if (info?.kind === 'enroll') setPreview(null);
  return info;
}

$('pickerList').addEventListener('dragstart', event => {
  const item = event.target.closest('.pick-item[draggable="true"]');
  if (!item || state.enrolling) {
    event.preventDefault();
    return;
  }
  const course = state.allCourses.find(c => c.course_id === Number(item.dataset.courseId));
  if (!course || enrollBlocker(course)) {
    event.preventDefault();
    return;
  }
  startDrag(event, item, { kind: 'enroll', course }, 'copy');
  setPreview(course);
});

calendarCard.addEventListener('dragstart', event => {
  if (!state.user || isStudent()) return;
  const chip = event.target.closest('.chip.draggable');
  if (!chip) return;
  const course = state.allCourses.find(c => c.course_id === Number(chip.dataset.courseId));
  if (!course) return;
  // 抓在方塊的第幾節：看滑鼠底下的格子（例如抓著 b～d 的 c 節，offset = 1）
  const grabbed = cellAt(event);
  const first = periodRange(course)?.first;
  const offset = grabbed && first !== undefined ? Number(grabbed.dataset.period) - first : 0;
  startDrag(event, chip, { kind: 'move', course, offset }, 'move');
  $('calendarGrid').classList.add('moving');
});

calendarCard.addEventListener('dragover', event => {
  const info = state.dragInfo;
  if (!info) return;
  if (info.kind === 'enroll') {
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
    calendarCard.classList.add('enrollment-target');
    return;
  }
  const cell = cellAt(event);
  const previous = calendarCard.querySelector('.drop-target');
  if (previous !== cell) previous?.classList.remove('drop-target');
  if (!cell) return;
  event.preventDefault();
  event.dataTransfer.dropEffect = 'move';
  cell.classList.add('drop-target');
});

calendarCard.addEventListener('dragleave', event => {
  if (!calendarCard.contains(event.relatedTarget)) clearDropHighlight();
});

calendarCard.addEventListener('drop', event => {
  const cell = cellAt(event);
  if (!state.dragInfo || (!cell && state.dragInfo.kind !== 'enroll')) return;
  event.preventDefault();
  const info = finishDrag();
  if (info.kind === 'enroll') {
    enrollCourse(info.course);
    return;
  }
  const weekday = Number(cell.dataset.weekday);
  const period = Number(cell.dataset.period);
  moveCourse(info, weekday, period);
});

document.addEventListener('dragend', finishDrag);

$('cancelButton').addEventListener('click', () => {
  resetForm();
  renderCourses();
});

// 下方清單：老師、管理員的「編輯」「刪除」，管理員審核中的課另有「核准」「退回」（要寫原因）；學生的「移除」
$('courseRows').addEventListener('click', (event) => {
  if (isStudent()) {
    handleDropClick(event);
    return;
  }
  const button = event.target.closest('button');
  if (!button) return;
  const { approve, reject, edit, delete: remove } = button.dataset;
  const id = Number(approve || reject || edit || remove);
  const course = state.allCourses.find((c) => c.course_id === id);
  if (!course) return;
  if (approve) approveCourse(course);
  else if (reject) openRejectDialog(course);
  else if (edit) startEdit(course);
  else deleteCourse(course);
});



(async function init() {
  fillScheduleOptions();
  fillCategoryOptions();
  try {
    await loadCurrentUser();
    renderLayout();
    resetForm(); // 老師的開課系所預設帶入自己的系所
    // 表單和查詢列都需要教室、老師名單
    await Promise.all([loadSpaceOptions(), loadTeacherOptions()]);
    await refreshAll();
    // 學生的找課預設只列自己系所的課（只看需要看的）
    if (isStudent() && state.user.department) {
      $('qDepartment').value = state.user.department;
      renderAll();
    }
    // 從頁首「開課審核」連過來（/courses#courseListCard）：資料載入、區塊顯示後才捲得到
    if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
  } catch (error) {
    showMessage(error.message, true);
  }
})();
