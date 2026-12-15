// 每門課是「每週固定時段」：weekday 1 = 星期一 … 7 = 星期日（和暨大課表時間代碼的數字一樣）
// 時間另訂的課，weekday、start_time、end_time 都是 null
const WEEKDAY_NAMES = ['', '一', '二', '三', '四', '五', '六', '日'];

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

const CATEGORIES = ['必修', '選修', '通識', '體育'];

// 開課審核狀態：只有「已開課」的課會占用教室、讓學生選
const STATUS_LABELS = { approved: '已開課', pending: '審核中', rejected: '退回' };

const state = {
  user: null,       // 目前登入的使用者 { id, username, name, role, department, ... }
  allCourses: [],   // 看得到的所有課程（查詢、週課表、找課都從這裡篩選）
                    //   學生：已開課的課；老師：自己教的課（含審核中、退回）；管理員：全部
  enrolled: [],     // 學生自己選的課（我的課表）
  conflicts: [],    // 所有衝堂組合（限管理員，後端 /api/courses/conflicts 的結果），衝堂清單從這裡篩選
  preview: null,    // 學生滑鼠停在找課清單上的那門課，在課表上預覽
  editingId: null,  // 正在編輯的課程編號；null 表示新增模式
  dragInfo: null,   // 拖曳中的課程 { course, offset }；offset = 抓的是這堂課的第幾節
  rejecting: null,  // 管理員正在退回的課程
};

const $ = (id) => document.getElementById(id);
const isStudent = () => state.user.role === 'student';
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
    throw new Error('請先登入');
  }
  if (!response.ok) {
    let message = `發生錯誤（HTTP ${response.status}）`;
    try {
      const data = await response.json();
      if (typeof data.detail === 'string') message = data.detail;
      else if (Array.isArray(data.detail)) message = '輸入資料格式不正確，請檢查每個欄位';
    } catch {

    }
    throw new Error(message);
  }
  return response.status === 204 ? null : response.json();
}


function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

function showMessage(text, isError = false) {
  const box = $('message');
  box.textContent = text;
  box.className = isError ? 'message error' : 'message';
  box.hidden = !text;
}



// "09:10:00" → "09:10"；時間另訂（null）→ ""
const hhmm = (time) => (time ? time.slice(0, 5) : '');

// 時間另訂的課沒有星期和時間
const isTba = (course) => course.weekday === null;

// 兩門課是不是同一個星期幾、時間重疊（時間另訂的課不會重疊）
function overlaps(a, b) {
  return a.weekday !== null && a.weekday === b.weekday
    && a.start_time < b.end_time && b.start_time < a.end_time;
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

// 節次（時間），例如「b–d 節（09:10–12:00）」
function periodLabel(course) {
  const time = `${hhmm(course.start_time)}–${hhmm(course.end_time)}`;
  const range = periodRange(course);
  return range ? `${codesText(range.first, range.last)} 節（${time}）` : time;
}

// 上課時間，例如「星期一 b–d 節（09:10–12:00）」
function scheduleLabel(course) {
  return isTba(course) ? '時間另訂' : `星期${WEEKDAY_NAMES[course.weekday]} ${periodLabel(course)}`;
}

// 簡短的節次，例如「b–d 節」；時間沒有對齊節次時是「09:10–12:00」
function shortPeriod(course) {
  const range = periodRange(course);
  return range
    ? `${codesText(range.first, range.last)} 節`
    : `${hhmm(course.start_time)}–${hhmm(course.end_time)}`;
}

// 簡短的上課時間（找課清單用），例如「星期一 b–d 節」
function shortSchedule(course) {
  return isTba(course) ? '時間另訂' : `星期${WEEKDAY_NAMES[course.weekday]} ${shortPeriod(course)}`;
}

// 學生已選的學分和門數，例如「已選 9 學分・3 門課」
function creditsText() {
  const credits = state.enrolled.reduce((sum, c) => sum + c.credits, 0);
  return `已選 ${credits} 學分・${state.enrolled.length} 門課`;
}

const enrolledIds = () => new Set(state.enrolled.map((c) => c.course_id));

const statusTag = (course) =>
  `<span class="status-tag ${course.status}">${STATUS_LABELS[course.status]}</span>`;

// 清單的「狀態」欄：
//   退回的課下面加上系辦寫的原因（學生看不到原因）
//   conflicts：和這門課衝堂的課（只有老師、管理員會傳），每個對象一行，例如「⚠ 和「統計學」衝堂（同教室）」
function statusCell(course, conflicts = []) {
  const comment = course.status === 'rejected' && course.review_comment && !isStudent()
    ? `<small class="review-comment">原因：${esc(course.review_comment)}</small>` : '';
  const clashes = conflicts.map((x) =>
    `<span class="clash-text">⚠ 和「${esc(x.course.course_name)}」衝堂（${conflictReason(x)}）</span>`).join('');
  return statusTag(course) + comment + clashes;
}

const codeText = (course) => (course.course_code ? esc(course.course_code) : '<span class="muted">—</span>');
const teacherText = (course) => (course.teacher_name ? esc(course.teacher_name) : '<span class="muted">尚未指派</span>');
const roomText = (course) => (course.room_code
  ? esc(`${course.room_code} ${course.room_name}`) : '<span class="muted">未指定</span>');


function fillScheduleOptions() {
  const periods = PERIODS.map((p, index) =>
    `<option value="${index}">${p.code} 節（${p.start}–${p.end}）</option>`
  ).join('');
  $('startPeriod').innerHTML = '<option value="">請選擇</option>' + periods;
  $('endPeriod').innerHTML = '<option value="">請選擇</option>' + periods;

  const weekdays = [1, 2, 3, 4, 5, 6, 7].map((w) =>
    `<option value="${w}">星期${WEEKDAY_NAMES[w]}</option>`
  ).join('');
  $('weekday').innerHTML = '<option value="">請選擇</option>' + weekdays +
    '<option value="tba">時間另訂</option>';
  $('qWeekday').innerHTML = '<option value="">全部星期</option>' + weekdays +
    '<option value="tba">時間另訂</option>';
}

// 領域類別（表單、查詢列）和審核狀態（查詢列）的選項
function fillCategoryOptions() {
  const categories = CATEGORIES.map((c) => `<option value="${c}">${c}</option>`).join('');
  $('category').innerHTML = categories;
  $('qCategory').innerHTML = '<option value="">全部類別</option>' + categories;
  $('qStatus').innerHTML = '<option value="">全部狀態</option>' +
    Object.entries(STATUS_LABELS).map(([value, label]) => `<option value="${value}">${label}</option>`).join('');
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
function fillDepartmentOptions() {
  const names = [...new Set(state.allCourses.map((c) => c.department))].sort();

  const current = $('qDepartment').value; // 重新產生選項後，保留原本選的系所
  $('qDepartment').innerHTML = '<option value="">全部系所</option>' +
    names.map((name) => `<option value="${esc(name)}">${esc(name)}</option>`).join('');
  $('qDepartment').value = current;

  const suggestions = new Set(names);
  if (state.user.role === 'teacher' && state.user.department) suggestions.add(state.user.department);
  $('departmentOptions').innerHTML = [...suggestions].sort()
    .map((name) => `<option value="${esc(name)}"></option>`).join('');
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
  const options = spaces.map((s) =>
    `<option value="${s.space_id}">${esc(s.room_code)} ${esc(s.room_name)}` +
    `${s.capacity ? `（${s.capacity} 人）` : ''}</option>`
  ).join('');
  $('space').innerHTML = '<option value="">（未指定）</option>' + options;
  $('filterSpace').innerHTML = '<option value="">全部教室</option>' + options; // 查詢列
}

async function loadTeacherOptions() {
  const teachers = await api('/api/teachers');
  const options = teachers.map((t) =>
    `<option value="${t.id}">${esc(t.name)}</option>`
  ).join('');
  $('teacher').innerHTML = '<option value="">（尚未指派）</option>' + options;
  // 查詢列：多一個「尚未指派」選項
  $('filterTeacher').innerHTML = '<option value="">全部老師</option>' + options +
    '<option value="none">（尚未指派）</option>';
}



// 依身分決定要顯示哪些區塊
function renderLayout() {
  const role = state.user.role;
  const student = role === 'student';
  $('workspace').hidden = false;

  $('editorCard').hidden = student;               // 學生不能新增、修改課程
  $('pickerCard').hidden = !student;              // 找課只有學生有
  $('mainGrid').classList.toggle('with-picker', student);
  $('studentHint').hidden = !student;
  $('statusFilter').hidden = student;             // 學生只看得到已開課的課
  $('teacherFilter').hidden = role === 'teacher'; // 老師只看得到自己的課，不用選老師
  $('teacherReviewNote').hidden = role !== 'teacher';
  $('teacherField').hidden = role !== 'admin';
  $('reviewCard').hidden = role !== 'admin';
  $('conflictCard').hidden = role !== 'admin';
  $('dragHint').hidden = role !== 'admin';
  $('calendarTitle').textContent = { admin: '週課表', teacher: '我的課表', student: '我的課表' }[role];
  $('listTitle').textContent = { admin: '所有課程', teacher: '我的課程', student: '我選的課' }[role];
}



// ---------- 查詢 ----------

// 這門課是否符合查詢列的條件
function matchesQuery(c) {
  const keyword = $('qKeyword').value.trim().toLowerCase();
  const category = $('qCategory').value;
  const department = $('qDepartment').value;
  const weekday = $('qWeekday').value;
  const teacher = $('filterTeacher').value;
  const space = $('filterSpace').value;
  const status = $('qStatus').value;
  // 關鍵字比對課程名稱和課號（不分大小寫）
  return (!keyword || c.course_name.toLowerCase().includes(keyword)
      || (c.course_code ?? '').toLowerCase().includes(keyword))
    && (!category || c.category === category)
    && (!status || c.status === status)
    && (!department || c.department === department)
    && (!weekday || (weekday === 'tba' ? isTba(c) : c.weekday === Number(weekday)))
    && (!teacher || (teacher === 'none' ? c.teacher_id === null : String(c.teacher_id) === teacher))
    && (!space || String(c.space_id) === space);
}

// 查詢條件改變、或資料重新載入後，重畫所有區塊
function renderAll() {
  if (!state.user) return; // 還在載入使用者資料
  $('searchCount').textContent = `符合 ${state.allCourses.filter(matchesQuery).length} 門課`;
  renderCourses();
  renderCalendar();
  renderPicker();
  renderReviewList();
  renderConflicts();
}

function clearSearch() {
  ['qKeyword', 'qCategory', 'qDepartment', 'qWeekday', 'filterTeacher', 'filterSpace', 'qStatus'].forEach((id) => {
    $(id).value = '';
  });
  renderAll();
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
function listCourses() {
  if (isStudent()) return state.enrolled;
  return state.allCourses.filter(matchesQuery);
}

function renderCourses() {
  const student = isStudent();
  const courses = listCourses();
  // 狀態欄的衝堂和週課表用同一份資料：管理員比對全部課程，老師只比對自己的課；學生的清單不標衝堂
  const conflicts = student ? new Map() : calendarConflicts(courses);
  $('courseCount').textContent = student ? creditsText() : `共 ${courses.length} 門課`;
  $('emptyHint').textContent = student ? '你還沒有選課，請從上方的「找課」加入' : '沒有符合條件的課程';
  $('emptyHint').hidden = courses.length > 0;

  $('courseRows').innerHTML = courses.map((c) => `
    <tr class="${c.course_id === state.editingId ? 'editing' : ''}">
      <td>${scheduleLabel(c)}</td>
      <td>${codeText(c)}</td>
      <td>${esc(c.course_name)}</td>
      <td>${esc(c.category)}</td>
      <td>${esc(c.department)}</td>
      <td>${c.credits}</td>
      <td>${teacherText(c)}</td>
      <td>${roomText(c)}</td>
      <td class="status-cell">${statusCell(c, conflicts.get(c.course_id))}</td>
      <td>${esc(c.notes)}</td>
      <td class="row-actions">
        ${student
          ? `<button type="button" class="danger" data-drop="${c.course_id}">移除</button>`
          : `<button type="button" data-edit="${c.course_id}">編輯</button>
             <button type="button" class="danger" data-delete="${c.course_id}">刪除</button>`}
      </td>
    </tr>`).join('');
}



// 重新載入課程清單和週課表（進入頁面、新增、修改、刪除、拖曳、選課後呼叫）
async function refreshAll() {
  const tasks = [loadCourses()];
  if (state.user.role === 'admin') tasks.push(loadConflicts()); // 衝堂清單只有管理員有
  await Promise.all(tasks);
}

// 衝堂清單表格裡的一堂課：課程名稱，下面一行是節次、老師、教室
function conflictCourseText(c) {
  return `
    <strong>${esc(c.course_name)}</strong>${c.status === 'pending' ? ` ${statusTag(c)}` : ''}<br>
    <span class="muted">${periodLabel(c)}・${c.teacher_name ? esc(c.teacher_name) : '尚未指派'}・${c.room_code ? esc(c.room_code) : '未指定教室'}</span>`;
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
  $('conflictCount').textContent = filtering ? `共 ${shown.length} 組（全部 ${all.length} 組）` : `共 ${all.length} 組`;
  $('noConflictHint').textContent = all.length ? '沒有符合查詢條件的衝堂' : '目前沒有衝堂';
  $('noConflictHint').hidden = shown.length > 0;
  $('conflictRows').innerHTML = shown.map((x) => `
    <tr>
      <td>星期${WEEKDAY_NAMES[x.first.weekday]}</td>
      <td>
        ${x.same_room ? '<span class="conflict-tag">同教室</span>' : ''}
        ${x.same_teacher ? '<span class="conflict-tag">同老師</span>' : ''}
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
const conflictReason = (x) => [x.sameRoom && '同教室', x.sameTeacher && '同老師'].filter(Boolean).join('、');

// 衝堂對象，例如「統計學（同教室）」；沒有原因時只有課名
function conflictPartnerText(x) {
  const reason = conflictReason(x);
  return reason ? `${x.course.course_name}（${reason}）` : x.course.course_name;
}

// 和這門課同時段、而且同教室或同老師的「已開課」課程（規則和後端核准前的檢查一樣）
function findApprovedClash(course) {
  return state.allCourses.find((c) => c.course_id !== course.course_id
    && c.status === 'approved'
    && overlaps(c, course)
    && ((c.space_id !== null && c.space_id === course.space_id)
      || (c.teacher_id !== null && c.teacher_id === course.teacher_id)));
}



// ---------- 開課審核（管理員） ----------

// 待審核清單：所有審核中的課（不受查詢條件影響）
function renderReviewList() {
  if (state.user.role !== 'admin') return;
  const pending = state.allCourses.filter((c) => c.status === 'pending');
  $('reviewCount').textContent = `${pending.length} 件待審核`;
  $('reviewEmpty').hidden = pending.length > 0;
  $('reviewRows').innerHTML = pending.map((c) => {
    const clash = findApprovedClash(c);
    const reason = clash && (clash.space_id !== null && clash.space_id === c.space_id ? '同教室' : '同老師');
    return `
      <tr>
        <td>${scheduleLabel(c)}</td>
        <td>${codeText(c)}</td>
        <td>${esc(c.course_name)}${c.notes ? `<br><small class="muted">${esc(c.notes)}</small>` : ''}</td>
        <td>${esc(c.category)}</td>
        <td>${c.credits}</td>
        <td>${teacherText(c)}</td>
        <td>${roomText(c)}</td>
        <td>${clash
          ? `<span class="clash-text">⚠ 和「${esc(clash.course_name)}」衝堂（${reason}）</span>`
          : '<span class="ok-text">✓ 沒有衝堂</span>'}</td>
        <td class="row-actions">
          <button type="button" data-approve="${c.course_id}">核准</button>
          <button type="button" class="danger" data-reject="${c.course_id}">退回</button>
          <button type="button" class="secondary" data-edit="${c.course_id}">編輯</button>
        </td>
      </tr>`;
  }).join('');
}

async function approveCourse(course) {
  try {
    await api(`/api/courses/${course.course_id}/review`, {
      method: 'POST',
      body: JSON.stringify({ decision: 'approved' }),
    });
    await refreshAll();
    showMessage(`已核准「${course.course_name}」，學生現在可以選這門課`);
  } catch (error) {
    showMessage(error.message, true);
  }
}

function openRejectDialog(course) {
  state.rejecting = course;
  $('rejectCourse').textContent =
    `${course.course_name}（${course.teacher_name ?? '尚未指派老師'}・${scheduleLabel(course)}）`;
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
    $('rejectError').textContent = '請寫退回原因，老師才知道要怎麼修改';
    $('rejectError').hidden = false;
    return;
  }
  try {
    await api(`/api/courses/${course.course_id}/review`, {
      method: 'POST',
      body: JSON.stringify({ decision: 'rejected', comment }),
    });
    $('rejectDialog').close();
    state.rejecting = null;
    await refreshAll();
    showMessage(`已退回「${course.course_name}」`);
  } catch (error) {
    $('rejectError').textContent = error.message;
    $('rejectError').hidden = false;
  }
}

// 課程方塊：課程名稱、老師、教室
//   conflicts：和這門課衝堂的課（findConflicts 的結果），有的話方塊是紅色
//   listConflicts：在「⚠ 衝堂」下面列出每一個衝堂對象和原因，全部列出；
//     跨好幾節的課只在第一節那一格列出，後面幾格只寫「⚠ 衝堂」，避免同一份清單重複好幾次
//   dragPeriod：不是 null 時（管理員）方塊可以拖曳，並記住它在第幾節那一格
//   preview：學生在找課清單上預覽的課（虛線框）
//   removable：學生課表上的課，右上角有「×」可以移除
//   還沒開課的課（審核中、退回）加上狀態標示
function courseChip(c, {
  conflicts = [], listConflicts = false, dragPeriod = null, preview = false, removable = false,
} = {}) {
  const conflict = conflicts.length > 0;
  const draggable = dragPeriod !== null;
  const notOpen = c.status !== 'approved';
  const classes = ['chip', conflict && 'conflict', draggable && 'draggable', preview && 'preview',
    notOpen && `status-${c.status}`].filter(Boolean).join(' ');
  return `
    <div class="${classes}"
      ${draggable ? `draggable="true" data-course-id="${c.course_id}" data-period="${dragPeriod}"` : ''}>
      ${removable ? `<button type="button" class="chip-remove" data-drop="${c.course_id}" title="從我的課表移除">×</button>` : ''}
      <strong>${esc(c.course_name)}</strong>
      <span>${c.teacher_name ? esc(c.teacher_name) : '尚未指派'}</span>
      <span>${c.room_code ? esc(c.room_code) : '未指定教室'}</span>
      ${notOpen ? `<span>（${STATUS_LABELS[c.status]}）</span>` : ''}
      ${conflict ? '<span>⚠ 衝堂</span>' : ''}
      ${conflict && listConflicts
        ? conflicts.map((x) => `<span class="chip-clash">・${esc(conflictPartnerText(x))}</span>`).join('') : ''}
      ${preview ? '<span>（預覽）</span>' : ''}
    </div>`;
}

// 週課表上要畫的課：老師、管理員是符合查詢條件、沒被退回的課；學生是自己選的課，加上正在預覽的課
function calendarCourses() {
  if (!isStudent()) return state.allCourses.filter((c) => !isRejected(c) && matchesQuery(c));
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

// 畫出週課表：每一列是一個節次，每一欄是星期幾；課程跨幾節就出現在幾格
function renderCalendar() {
  const student = isStudent();
  const courses = calendarCourses();
  const conflicts = calendarConflicts(courses);
  const canDrag = state.user.role === 'admin'; // 只有管理員可以拖曳
  const mine = enrolledIds();
  const weekdays = calendarWeekdays(student ? courses : state.allCourses);
  const today = ((new Date().getDay() + 6) % 7) + 1; // 今天是星期幾（1～7），標示出來

  // periodIndex 是 null 時是「時間未定」區的方塊
  const chip = (c, periodIndex = null) => courseChip(c, {
    conflicts: conflicts.get(c.course_id) ?? [],
    listConflicts: periodIndex === null || coveredRows(c)?.first === periodIndex,
    dragPeriod: canDrag ? periodIndex : null,
    preview: student && !mine.has(c.course_id),
    removable: student && mine.has(c.course_id),
  });

  $('calendarNote').textContent = student ? creditsText() : '每週固定時段，整學期每週相同';
  $('calendarHead').innerHTML = `
    <tr>
      <th class="period">節次＼星期</th>
      ${weekdays.map((w) => `<th class="${w === today ? 'today' : ''}">星期${WEEKDAY_NAMES[w]}</th>`).join('')}
    </tr>`;

  $('calendarBody').innerHTML = PERIODS.map((p, periodIndex) => `
    <tr>
      <th class="period">${p.code}<small>${p.start}–${p.end}</small></th>
      ${weekdays.map((w) => {
        const inCell = courses.filter((c) => c.weekday === w
          && hhmm(c.start_time) < p.end && p.start < hhmm(c.end_time));
        // 每一格記住自己的星期和節次，放下課程時用來計算新的位置
        return `<td data-weekday="${w}" data-period="${periodIndex}">${inCell.map((c) => chip(c, periodIndex)).join('')}</td>`;
      }).join('')}
    </tr>`).join('');

  // 時間另訂的課沒有固定時段，放在週課表下方
  const tbaCourses = courses.filter(isTba);
  $('tbaList').innerHTML = tbaCourses.map((c) => chip(c)).join('');
  $('tbaEmpty').hidden = tbaCourses.length > 0;

  // 課表上沒有課時，沒有東西可以下載
  const empty = timetableCourses().length === 0;
  $('downloadTimetable').disabled = empty;
  $('downloadTimetable').title = empty ? '課表上沒有課程' : '把目前看到的課表下載成 PNG 圖檔';
}



// ---------- 學生：找課、選課 ----------

// 這門課為什麼不能加入：已選、或和已選的哪門課衝堂；可以加入時回傳 null
function enrollBlocker(course) {
  if (enrolledIds().has(course.course_id)) return '已選';
  const clash = state.enrolled.find((c) => overlaps(c, course));
  return clash ? `衝堂：${clash.course_name}` : null;
}

// 找課清單：符合查詢條件的課，可以加入的有「＋」按鈕
function renderPicker() {
  if (!isStudent()) return;
  const results = state.allCourses.filter(matchesQuery);
  $('pickerEmpty').hidden = results.length > 0;
  $('pickerList').innerHTML = results.map((c) => {
    const blocker = enrollBlocker(c);
    return `
      <div class="pick-item" data-course-id="${c.course_id}">
        <div class="pick-info">
          <strong>${esc(c.course_name)} <span class="category-tag">${esc(c.category)}</span></strong>
          <span class="muted">${shortSchedule(c)}・${c.credits} 學分</span>
          <span class="muted">${c.course_code ? `${esc(c.course_code)}・` : ''}${c.teacher_name ? esc(c.teacher_name) : '尚未指派'}・${esc(c.department)}</span>
        </div>
        ${blocker
          ? `<span class="pick-blocked${blocker === '已選' ? '' : ' clash'}">${esc(blocker)}</span>`
          : `<button type="button" class="pick-add" data-enroll="${c.course_id}" title="加入我的課表">＋</button>`}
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
  try {
    await api('/api/enrollments', {
      method: 'POST',
      body: JSON.stringify({ course_id: course.course_id }),
    });
    state.preview = null;
    await loadCourses();
    showMessage(`已將「${course.course_name}」加入我的課表`);
  } catch (error) {
    showMessage(error.message, true);
  }
}

async function dropCourse(course) {
  try {
    await api(`/api/enrollments/${course.course_id}`, { method: 'DELETE' });
    await loadCourses();
    showMessage(`已將「${course.course_name}」從我的課表移除`);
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



// ---------- 拖曳（管理員） ----------

// 把課程移到星期 newWeekday 的 dropPeriod 那一格；節數不變
async function moveCourse({ course, offset }, newWeekday, dropPeriod) {
  const range = periodRange(course);
  if (!range) {
    showMessage('這堂課的時間沒有對齊節次，請用「編輯」修改', true);
    return;
  }
  // 例如抓著 b～d 的第 2 節（offset = 1）放到 e，新的開始節次就是 d
  const newFirst = dropPeriod - offset;
  const newLast = newFirst + (range.last - range.first);
  if (newFirst < 0 || newLast >= PERIODS.length) {
    showMessage(`超出可排課的節次範圍（${PERIODS[0].code}～${PERIODS[PERIODS.length - 1].code}）`, true);
    return;
  }
  if (newWeekday === course.weekday && newFirst === range.first) return; // 放回原位，不用更新

  try {
    await api(`/api/courses/${course.course_id}/schedule`, {
      method: 'PATCH',
      body: JSON.stringify({
        weekday: newWeekday,
        start_time: PERIODS[newFirst].start,
        end_time: PERIODS[newLast].end,
      }),
    });
    if (state.editingId === course.course_id) resetForm(); // 表單裡的舊資料已經過時
    await refreshAll();
    showMessage(`已將「${course.course_name}」移到星期${WEEKDAY_NAMES[newWeekday]} ${codesText(newFirst, newLast)} 節`);
  } catch (error) {
    showMessage(error.message, true);
  }
}



// ---------- 新增、修改、刪除課程（老師、管理員） ----------

function readForm() {
  const tba = $('weekday').value === 'tba';
  return {
    course_code: $('courseCode').value.trim() || null, // 後端會轉成大寫
    course_name: $('courseName').value.trim(),
    category: $('category').value,
    department: $('department').value.trim(),
    credits: Number($('credits').value),
    weekday: tba ? null : Number($('weekday').value),
    start_time: tba ? null : PERIODS[$('startPeriod').value].start,
    end_time: tba ? null : PERIODS[$('endPeriod').value].end,
    space_id: $('space').value ? Number($('space').value) : null,
    teacher_id: $('teacher').value ? Number($('teacher').value) : null, // 老師身分時後端會忽略
    notes: $('notes').value.trim() || null,
  };
}

function startEdit(course) {
  state.editingId = course.course_id;
  $('courseName').value = course.course_name;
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
    if (!range) showMessage('這堂課的時間沒有對齊節次，請重新選擇開始與結束節次', true);
  }
  $('space').value = course.space_id ?? '';
  $('teacher').value = course.teacher_id ?? '';
  $('notes').value = course.notes ?? '';
  // 被退回的課：把系辦寫的原因放在表單上方，老師修改後再送審
  const rejected = course.status === 'rejected' && course.review_comment;
  $('formReviewComment').textContent = rejected ? `系辦退回原因：${course.review_comment}` : '';
  $('formReviewComment').hidden = !rejected;
  $('formTitle').textContent = `編輯課程：${course.course_name}`;
  $('submitButton').textContent = state.user.role === 'teacher' && course.status !== 'approved'
    ? '修改後重新送審' : '儲存修改';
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
  $('formReviewComment').hidden = true;
  $('formTitle').textContent = teacher ? '申請開課' : '新增課程';
  $('submitButton').textContent = teacher ? '送出開課申請' : '新增課程';
  $('cancelButton').hidden = true;
}

// 儲存後的訊息：老師送出的課要等審核
function savedMessage(course, edited) {
  if (state.user.role === 'teacher' && course.status === 'pending') {
    return edited
      ? `已修改「${course.course_name}」，重新送交系辦審核`
      : `已送出「${course.course_name}」的開課申請，系辦核准後才會開放選課`;
  }
  return edited ? '課程已更新' : '課程已新增';
}

async function saveCourse(event) {
  event.preventDefault();
  const tba = $('weekday').value === 'tba';
  if (!tba && Number($('endPeriod').value) < Number($('startPeriod').value)) {
    showMessage('結束節次不能早於開始節次', true);
    return;
  }
  const editingId = state.editingId;
  try {
    const saved = await api(editingId ? `/api/courses/${editingId}` : '/api/courses', {
      method: editingId ? 'PUT' : 'POST',
      body: JSON.stringify(readForm()),
    });
    resetForm();
    await refreshAll();
    showMessage(savedMessage(saved, Boolean(editingId)));
  } catch (error) {
    showMessage(error.message, true);
  }
}

async function deleteCourse(course) {
  if (!confirm(`確定刪除「${course.course_name}」？`)) return;
  try {
    await api(`/api/courses/${course.course_id}`, { method: 'DELETE' });
    if (state.editingId === course.course_id) resetForm();
    await refreshAll();
    showMessage('課程已刪除');
  } catch (error) {
    showMessage(error.message, true);
  }
}



// ---------- 下載課表圖片 ----------

// 圖片的版面（CSS 像素）；輸出時放大 scale 倍，字和線條比較清楚
const IMAGE = {
  scale: 2,
  margin: 28,
  titleLineHeight: 32, // 標題每一行的高度；查詢條件很多時標題最多斷成兩行
  noteHeight: 44,    // 標題下面的說明，到週課表上緣的距離
  dayHeight: 40,     // 星期那一列
  periodWidth: 96,   // 節次那一欄
  dayWidth: 150,     // 每天一欄
  rowHeight: 66,     // 每節一列
  sectionGap: 20,    // 週課表和「時間未定」「衝堂」區之間的距離
  tbaTitleHeight: 30, // 「時間未定」「衝堂」區標題的高度
  clashLineHeight: 20, // 「衝堂」區每一行的高度
  tbaWidth: 160,     // 時間未定的課：方塊大小和間距（畫面上也是 160 寬）
  tbaHeight: 78,
  tbaGap: 8,
  footerHeight: 44,  // 圖例和下載時間
  swatch: 14,        // 圖例的色塊大小
  font: '"Noto Sans TC", "Microsoft JhengHei", sans-serif',
};

// 圖片裡的課：和畫面上的課表一樣，但不含學生在找課清單上預覽的課
function timetableCourses() {
  return isStudent() ? state.enrolled : calendarCourses();
}

// 查詢列目前的條件，例如 ['老師：王大明老師', '教室：427 一般教室（40 人）']
//   學生的課表是自己選的課，不受查詢列影響，所以學生一律回傳空陣列
function timetableFilters() {
  if (isStudent()) return [];
  const filters = [];
  const keyword = $('qKeyword').value.trim();
  if (keyword) filters.push(`關鍵字：「${keyword}」`);
  [
    ['qCategory', '領域類別'], ['qDepartment', '開課系所'], ['qWeekday', '星期'],
    ['filterTeacher', '老師'], ['filterSpace', '教室'], ['qStatus', '審核狀態'],
  ].forEach(([id, label]) => {
    const select = $(id);
    if (!select.value) return;
    // 「（尚未指派）」這種整個包在括號裡的選項，去掉括號，避免標題出現兩層括號
    const text = select.selectedOptions[0].textContent.replace(/^（(.*)）$/, '$1');
    filters.push(`${label}：${text}`);
  });
  return filters;
}

// 圖片標題：學生是「某某某的課表」；老師是「某某老師的課表」、管理員是「週課表」，
// 有查詢條件時接在後面，例如「週課表（老師：王大明老師）」，看圖的人才知道這張圖只有部分課程
function timetableTitle() {
  if (isStudent()) return `${state.user.name}的課表`;
  const title = state.user.role === 'teacher' ? `${state.user.name}的課表` : $('calendarTitle').textContent;
  const filters = timetableFilters();
  return filters.length ? `${title}（${filters.join('、')}）` : title;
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

// 課程方塊的配色，和週課表的 .chip 一樣
function chipColors(course, conflict) {
  if (course.status === 'rejected') return { fill: '#9aa1ab', text: '#fff' };
  if (course.status === 'pending') {
    return conflict
      ? { fill: '#fdecee', text: '#a8323d', dash: '#c74d56' }
      : { fill: '#fffaf0', text: '#6b4a00', dash: '#d9a400' };
  }
  return { fill: conflict ? '#c74d56' : '#3c425a', text: '#fff' };
}

// 圖例：只列出這張圖裡有出現的顏色（衝堂的色塊用已開課衝堂的紅色；審核中又衝堂的課是淡紅色虛線框）
function legendItems(courses, conflicts) {
  const conflict = (c) => conflicts.has(c.course_id);
  const has = (test) => courses.some(test);
  const item = (label, status, isConflict) => ({ label, ...chipColors({ status }, isConflict) });
  return [
    has((c) => c.status === 'approved' && !conflict(c)) && item(STATUS_LABELS.approved, 'approved', false),
    has((c) => c.status === 'pending' && !conflict(c)) && item(STATUS_LABELS.pending, 'pending', false),
    has((c) => c.status !== 'rejected' && conflict(c)) && item('衝堂', 'approved', true),
    has((c) => c.status === 'rejected') && item(STATUS_LABELS.rejected, 'rejected', false),
  ].filter(Boolean);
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

// 依寬度把文字斷成幾行（中文沒有空格，逐字量寬度）；超過 maxLines 行時，最後一行結尾改成「…」
function wrapText(ctx, text, maxWidth, maxLines) {
  if (maxLines < 1) return [];
  const lines = [];
  let line = '';
  for (const char of text) {
    if (line && ctx.measureText(line + char).width > maxWidth) {
      lines.push(line);
      line = char;
    } else {
      line += char;
    }
  }
  if (line) lines.push(line);
  if (lines.length <= maxLines) return lines;

  const kept = lines.slice(0, maxLines);
  let last = kept[maxLines - 1];
  while (last && ctx.measureText(`${last}…`).width > maxWidth) last = last.slice(0, -1);
  kept[maxLines - 1] = `${last}…`;
  return kept;
}

// 課程方塊上的衝堂文字，最多 room 行：「⚠ 衝堂」，下面每個衝堂對象一行
//   放不下時最後一行改成「…還有 N 門」；只放得下一行時只寫「⚠ 衝堂」（完整的清單在圖片下方的「衝堂」區）
function clashLines(conflicts, room) {
  if (!conflicts.length || room < 1) return [];
  const partners = conflicts.map((x) => `・${conflictPartnerText(x)}`);
  if (partners.length + 1 <= room) return ['⚠ 衝堂', ...partners];
  if (room === 1) return ['⚠ 衝堂'];
  const shown = room - 2;
  const rest = partners.length - shown;
  return ['⚠ 衝堂', ...partners.slice(0, shown), shown ? `…還有 ${rest} 門` : `・共 ${rest} 門`];
}

// 一個課程方塊：課程名稱（最多兩行），下面依序是老師、教室、審核狀態、衝堂對象，放不下的就省略
//   conflicts：和這門課衝堂的課（findConflicts 的結果）
function drawCourseBlock(ctx, course, conflicts, x, y, width, height) {
  const colors = chipColors(course, conflicts.length > 0);
  const pad = 6;
  const nameHeight = 17;
  const detailHeight = 15;

  ctx.save();
  roundRectPath(ctx, x, y, width, height, 6);
  ctx.fillStyle = colors.fill;
  ctx.fill();
  if (colors.dash) {
    ctx.setLineDash([5, 3]);
    ctx.lineWidth = 2;
    ctx.strokeStyle = colors.dash;
    ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.clip(); // 字超出方塊的部分不畫

  const details = [course.teacher_name || '尚未指派', course.room_code || '未指定教室'];
  if (course.status !== 'approved') details.push(`（${STATUS_LABELS[course.status]}）`);

  const innerWidth = width - pad * 2;
  const innerHeight = height - pad * 2;
  ctx.fillStyle = colors.text;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';

  ctx.font = `600 13px ${IMAGE.font}`;
  const nameLines = wrapText(ctx, course.course_name, innerWidth,
    innerHeight >= nameHeight * 2 + detailHeight ? 2 : 1);
  let lineY = y + pad;
  nameLines.forEach((line) => {
    ctx.fillText(line, x + pad, lineY);
    if (course.status === 'rejected') { // 退回的課：課名加刪除線，和畫面一樣
      const lineWidth = ctx.measureText(line).width;
      ctx.fillRect(x + pad, lineY + 8, lineWidth, 1);
    }
    lineY += nameHeight;
  });

  ctx.font = `12px ${IMAGE.font}`;
  const room = Math.floor((y + height - pad - lineY) / detailHeight);
  const lines = [...details, ...clashLines(conflicts, room - details.length)];
  lines.slice(0, Math.max(room, 0)).forEach((text) => {
    ctx.fillText(wrapText(ctx, text, innerWidth, 1)[0] ?? '', x + pad, lineY);
    lineY += detailHeight;
  });
  ctx.restore();
}

// 圖片下方「衝堂」區的內容：圖裡的課和它的衝堂對象組成的每一組（對方被篩選掉也列出），依星期、時間排序
//   例如「星期三｜資料庫系統（e–g 節）↔ 統計學（e–f 節）｜同教室」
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
      pairs.push({ first, second, reason: conflictReason(x) });
    });
  });
  pairs.sort((p, q) => p.first.weekday - q.first.weekday
    || p.first.start_time.localeCompare(q.first.start_time));
  return pairs.map(({ first, second, reason }) => `星期${WEEKDAY_NAMES[first.weekday]}｜`
    + `${first.course_name}（${shortPeriod(first)}）↔ ${second.course_name}（${shortPeriod(second)}）`
    + `${reason ? `｜${reason}` : ''}`);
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

  // 先量標題要斷成幾行（最多兩行），才知道週課表要從多高的地方開始畫
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  ctx.font = `700 24px ${S.font}`;
  const titleLines = wrapText(ctx, timetableTitle(), gridWidth, 2);
  const gridTop = S.margin + titleLines.length * S.titleLineHeight + S.noteHeight;

  // 時間另訂的課排在週課表下方，一排放不下就換行；沒有這種課就不畫這一區
  const tbaCourses = courses.filter(isTba);
  const tbaPerRow = Math.max(1, Math.floor((gridWidth + S.tbaGap) / (S.tbaWidth + S.tbaGap)));
  const tbaRows = Math.ceil(tbaCourses.length / tbaPerRow);
  const tbaSectionHeight = tbaCourses.length
    ? S.sectionGap + S.tbaTitleHeight + tbaRows * (S.tbaHeight + S.tbaGap) - S.tbaGap
    : 0;

  // 衝堂：每一組一行（太長就斷成兩行），方塊太小寫不下衝堂對象時看這裡；沒有衝堂就不畫這一區
  const clashPairs = conflictPairLines(courses, conflicts);
  ctx.font = `13px ${S.font}`;
  const clashTexts = clashPairs.flatMap((text) => wrapText(ctx, text, gridWidth, 2));
  const clashSectionHeight = clashPairs.length
    ? S.sectionGap + S.tbaTitleHeight + clashTexts.length * S.clashLineHeight
    : 0;

  const footerTop = gridTop + gridHeight + tbaSectionHeight + clashSectionHeight;
  const width = S.margin * 2 + gridWidth;
  const height = footerTop + S.footerHeight;

  // 改變 canvas 大小會清掉之前的設定（字型、縮放），所以縮放要在這之後才設
  canvas.width = width * S.scale;
  canvas.height = height * S.scale;
  ctx.scale(S.scale, S.scale);
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, width, height);
  ctx.textBaseline = 'top';

  // 標題（含查詢條件）、說明
  ctx.fillStyle = '#319da5';
  ctx.font = `700 24px ${S.font}`;
  titleLines.forEach((line, i) => ctx.fillText(line, gridLeft, S.margin + i * S.titleLineHeight));
  ctx.fillStyle = '#78808c';
  ctx.font = `14px ${S.font}`;
  ctx.fillText($('calendarNote').textContent, gridLeft, S.margin + titleLines.length * S.titleLineHeight + 6);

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

  // 星期
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#78808c';
  ctx.font = `600 13px ${S.font}`;
  ctx.fillText('節次＼星期', gridLeft + S.periodWidth / 2, gridTop + S.dayHeight / 2);
  weekdays.forEach((w, col) => {
    const x = gridLeft + S.periodWidth + col * S.dayWidth + S.dayWidth / 2;
    ctx.fillText(`星期${WEEKDAY_NAMES[w]}`, x, gridTop + S.dayHeight / 2);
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
    layoutDay(courses.filter((c) => c.weekday === w)).forEach((item) => {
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
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#273247';
    ctx.font = `600 15px ${S.font}`;
    ctx.fillText('時間未定', gridLeft, tbaTop);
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
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#273247';
    ctx.font = `600 15px ${S.font}`;
    ctx.fillText(`衝堂（${clashPairs.length} 組）`, gridLeft, clashTop);
    ctx.fillStyle = '#a8323d';
    ctx.font = `13px ${S.font}`;
    clashTexts.forEach((line, i) => {
      ctx.fillText(line, gridLeft, clashTop + S.tbaTitleHeight + i * S.clashLineHeight);
    });
  }

  // 頁尾：左邊是圖例（色塊＋說明），右邊是下載時間
  const footerY = footerTop + 22; // 這一行的垂直中心
  ctx.textBaseline = 'middle';
  ctx.font = `12px ${S.font}`;
  let legendX = gridLeft;
  legendItems(courses, conflicts).forEach((legend) => {
    roundRectPath(ctx, legendX, footerY - S.swatch / 2, S.swatch, S.swatch, 3);
    ctx.fillStyle = legend.fill;
    ctx.fill();
    if (legend.dash) {
      ctx.setLineDash([3, 2]);
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = legend.dash;
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.textAlign = 'left';
    ctx.fillStyle = '#273247';
    ctx.fillText(legend.label, legendX + S.swatch + 6, footerY);
    legendX += S.swatch + 6 + ctx.measureText(legend.label).width + 18;
  });
  ctx.textAlign = 'right';
  ctx.fillStyle = '#78808c';
  ctx.fillText(`下載時間：${dateText(new Date(), true)}　暨南大學 課程排課`, gridLeft + gridWidth, footerY);

  return canvas;
}

async function downloadTimetable() {
  try {
    await document.fonts.ready; // 等字型載入，避免畫出來的字是備用字型
    const canvas = drawTimetable();
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('課表圖片產生失敗，請再試一次');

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
    showMessage(`已下載課表圖片：${filename}`);
  } catch (error) {
    showMessage(error.message, true);
  }
}



// ---------- 事件 ----------

$('courseForm').addEventListener('submit', saveCourse);
$('downloadTimetable').addEventListener('click', downloadTimetable);
$('weekday').addEventListener('change', updatePeriodFields);

// 查詢列：一邊輸入一邊篩選
$('qKeyword').addEventListener('input', renderAll);
['qCategory', 'qDepartment', 'qWeekday', 'filterTeacher', 'filterSpace', 'qStatus'].forEach((id) => {
  $(id).addEventListener('change', renderAll);
});
$('clearSearch').addEventListener('click', clearSearch);

// 開課審核：核准、退回（要寫原因）、編輯（先調整時段再核准）
$('reviewRows').addEventListener('click', (event) => {
  const button = event.target.closest('button');
  if (!button) return;
  const id = Number(button.dataset.approve || button.dataset.reject || button.dataset.edit);
  const course = state.allCourses.find((c) => c.course_id === id);
  if (!course) return;
  if (button.dataset.approve) approveCourse(course);
  else if (button.dataset.reject) openRejectDialog(course);
  else startEdit(course);
});
$('rejectForm').addEventListener('submit', rejectCourse);
$('rejectCancel').addEventListener('click', () => $('rejectDialog').close());

// 找課清單：滑鼠移到哪門課就預覽哪門課，按「＋」加入
$('pickerList').addEventListener('mouseover', (event) => {
  const item = event.target.closest('.pick-item');
  setPreview(item ? state.allCourses.find((c) => c.course_id === Number(item.dataset.courseId)) : null);
});
$('pickerList').addEventListener('mouseleave', () => setPreview(null));
$('pickerList').addEventListener('click', (event) => {
  const button = event.target.closest('[data-enroll]');
  if (!button) return;
  const course = state.allCourses.find((c) => c.course_id === Number(button.dataset.enroll));
  if (course) enrollCourse(course);
});

// 學生課表上的「×」
$('calendarBody').addEventListener('click', handleDropClick);
$('tbaList').addEventListener('click', handleDropClick);

// 週課表拖曳：事件綁在 calendarBody 上，週課表重畫後也不用重新綁定
$('calendarBody').addEventListener('dragstart', (event) => {
  const chip = event.target.closest('.chip.draggable');
  if (!chip) return;
  const course = state.allCourses.find((c) => c.course_id === Number(chip.dataset.courseId));
  if (!course) return;
  // offset：抓的這一格是這堂課的第幾節（從 0 開始）
  state.dragInfo = { course, offset: Number(chip.dataset.period) - findPeriod(course.start_time, 'start') };
  event.dataTransfer.effectAllowed = 'move';
  event.dataTransfer.setData('text/plain', String(course.course_id));
  chip.classList.add('dragging');
});

$('calendarBody').addEventListener('dragover', (event) => {
  const cell = event.target.closest('td');
  if (!state.dragInfo || !cell) return;
  event.preventDefault(); // 允許放下
  event.dataTransfer.dropEffect = 'move';
  document.querySelectorAll('.drop-target').forEach((el) => {
    if (el !== cell) el.classList.remove('drop-target');
  });
  cell.classList.add('drop-target');
});

$('calendarBody').addEventListener('drop', (event) => {
  const cell = event.target.closest('td');
  if (!state.dragInfo || !cell) return;
  event.preventDefault();
  const info = state.dragInfo;
  state.dragInfo = null;
  cell.classList.remove('drop-target');
  moveCourse(info, Number(cell.dataset.weekday), Number(cell.dataset.period));
});

$('calendarBody').addEventListener('dragend', () => {
  state.dragInfo = null;
  document.querySelectorAll('.dragging, .drop-target').forEach((el) => {
    el.classList.remove('dragging', 'drop-target');
  });
});

$('cancelButton').addEventListener('click', () => {
  resetForm();
  renderCourses();
});

// 下方清單：老師、管理員的「編輯」「刪除」；學生的「移除」
$('courseRows').addEventListener('click', (event) => {
  if (isStudent()) {
    handleDropClick(event);
    return;
  }
  const button = event.target.closest('button');
  if (!button) return;
  const id = Number(button.dataset.edit || button.dataset.delete);
  const course = state.allCourses.find((c) => c.course_id === id);
  if (!course) return;
  if (button.dataset.edit) startEdit(course);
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
  } catch (error) {
    showMessage(error.message, true);
  }
})();
