

const ROLE_NAMES = { admin: '管理員', teacher: '老師', student: '學生' };
const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'];

// 學校節次表（表單與週曆共用）。要新增節次，只要在這裡加一行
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

const state = {
  userId: localStorage.getItem('courseUserId') || '', // 記住上次選的身分
  user: null,       // 目前使用者 { user_id, display_name, role }
  courses: [],      // 清單上的課程
  editingId: null,  // 正在編輯的課程編號；null 表示新增模式
  weekStart: null,  // 週曆目前顯示那一週的星期一
  weekCourses: [],  // 週曆上這一週的所有課程
};

const $ = (id) => document.getElementById(id);




async function api(url, options = {}) {
  const headers = { ...(options.headers || {}) };
  if (state.userId) headers['X-User-Id'] = state.userId;
  if (options.body) headers['Content-Type'] = 'application/json';

  const response = await fetch(url, { ...options, headers });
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


function formatDate(isoDate) {
  const day = new Date(`${isoDate}T00:00:00`).getDay();
  return `${isoDate}（${WEEKDAYS[day]}）`;
}


const hhmm = (time) => time.slice(0, 5);


function findPeriod(time, key) {
  return PERIODS.findIndex((p) => p[key] === hhmm(time));
}


function periodLabel(course) {
  const time = `${hhmm(course.start_time)}–${hhmm(course.end_time)}`;
  const first = findPeriod(course.start_time, 'start');
  const last = findPeriod(course.end_time, 'end');
  if (first < 0 || last < 0) return time;
  const codes = first === last ? PERIODS[first].code : `${PERIODS[first].code}–${PERIODS[last].code}`;
  return `${codes} 節（${time}）`;
}


function fillPeriodOptions() {
  const options = PERIODS.map((p, index) =>
    `<option value="${index}">${p.code} 節（${p.start}–${p.end}）</option>`
  ).join('');
  $('startPeriod').innerHTML = '<option value="">請選擇</option>' + options;
  $('endPeriod').innerHTML = '<option value="">請選擇</option>' + options;
}

// 某一天所在那一週的星期一
function mondayOf(date) {
  const monday = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7)); // 星期一=0 … 星期日=6
  return monday;
}

function addDays(date, days) {
  const result = new Date(date);
  result.setDate(result.getDate() + days);
  return result;
}

// Date → "2026-12-07"（用本地時間；toISOString 會換成 UTC，可能差一天）
function toIsoDate(date) {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}



async function loadUserOptions() {
  const users = await api('/api/dev/users');
  $('userSwitch').innerHTML = '<option value="">請選擇身分</option>' + users.map((u) =>
    `<option value="${u.user_id}">${esc(u.display_name)}（${ROLE_NAMES[u.role]}）</option>`
  ).join('');
}


async function loadSpaceOptions() {
  const spaces = await api('/api/spaces');
  const options = spaces.map((s) =>
    `<option value="${s.space_id}">${esc(s.room_code)} ${esc(s.room_name)}` +
    `${s.capacity ? `（${s.capacity} 人）` : ''}</option>`
  ).join('');
  $('space').innerHTML = '<option value="">（未指定）</option>' + options;
  $('filterSpace').innerHTML = '<option value="">全部教室</option>' + options; // 週曆篩選
}

async function loadTeacherOptions() {
  const teachers = await api('/api/teachers');
  const options = teachers.map((t) =>
    `<option value="${t.user_id}">${esc(t.display_name)}</option>`
  ).join('');
  $('teacher').innerHTML = '<option value="">（尚未指派）</option>' + options;
  // 週曆篩選：多一個「尚未指派」選項
  $('filterTeacher').innerHTML = '<option value="">全部老師</option>' + options +
    '<option value="none">（尚未指派）</option>';
}



async function switchUser(userId) {
  state.userId = userId;
  state.user = null;
  if (userId) localStorage.setItem('courseUserId', userId);
  else localStorage.removeItem('courseUserId');
  $('userSwitch').value = userId;
  resetForm();

  if (userId) {
    try {
      state.user = await api('/api/me');
    } catch (error) {
      await switchUser('');
      showMessage(error.message, true);
      return;
    }
  }
  renderLayout();
  if (!state.user) return;
  await loadTeacherOptions(); // 管理員的表單和所有人的週曆篩選都需要老師名單
  await refreshAll();
}

// 依身分決定要顯示哪些區塊
function renderLayout() {
  const user = state.user;
  $('chooseHint').hidden = Boolean(user);
  $('workspace').hidden = !user;
  if (!user) return;

  // 換身分時先清空清單，避免短暫看到上一個身分的課程
  $('courseRows').innerHTML = '';
  $('calendarBody').innerHTML = '';
  $('courseCount').textContent = '載入中…';
  $('emptyHint').hidden = true;

  const canEdit = user.role !== 'student';
  $('editorCard').hidden = !canEdit;
  $('studentHint').hidden = canEdit;
  $('teacherField').hidden = user.role !== 'admin';
  $('listTitle').textContent = user.role === 'teacher' ? '我的課程' : '所有課程';
}



async function loadCourses() {
  const mine = state.user.role === 'teacher'; // 老師只看自己的課
  state.courses = await api(`/api/courses?mine=${mine}`);
  renderCourses();
}

function renderCourses() {
  const canEdit = state.user.role !== 'student';
  $('courseCount').textContent = `共 ${state.courses.length} 堂`;
  $('emptyHint').hidden = state.courses.length > 0;
  $('actionsHead').hidden = !canEdit;

  $('courseRows').innerHTML = state.courses.map((c) => `
    <tr class="${c.course_id === state.editingId ? 'editing' : ''}">
      <td>${formatDate(c.course_date)}</td>
      <td>${periodLabel(c)}</td>
      <td>${esc(c.course_name)}</td>
      <td>${c.teacher_name ? esc(c.teacher_name) : '<span class="muted">尚未指派</span>'}</td>
      <td>${c.room_code ? esc(`${c.room_code} ${c.room_name}`) : '<span class="muted">未指定</span>'}</td>
      <td>${esc(c.notes)}</td>
      ${canEdit ? `
      <td class="row-actions">
        <button type="button" data-edit="${c.course_id}">編輯</button>
        <button type="button" class="danger" data-delete="${c.course_id}">刪除</button>
      </td>` : ''}
    </tr>`).join('');
}



// 重新載入課程清單和週曆（新增、修改、刪除、切換身分後呼叫）
async function refreshAll() {
  await Promise.all([loadCourses(), loadWeek()]);
}

// 載入這一週（星期一～星期日）的所有課程；老師也看得到別人的課
async function loadWeek() {
  const start = toIsoDate(state.weekStart);
  const end = toIsoDate(addDays(state.weekStart, 6));
  state.weekCourses = await api(`/api/courses?start=${start}&end=${end}`);
  renderCalendar();
}

// days = -7 上一週、7 下一週、0 回到本週
function changeWeek(days) {
  state.weekStart = days === 0 ? mondayOf(new Date()) : addDays(state.weekStart, days);
  loadWeek().catch((error) => showMessage(error.message, true));
}

// 課程方塊：課程名稱、老師、教室
function courseChip(c) {
  return `
    <div class="chip">
      <strong>${esc(c.course_name)}</strong>
      <span>${c.teacher_name ? esc(c.teacher_name) : '尚未指派'}</span>
      <span>${c.room_code ? esc(c.room_code) : '未指定教室'}</span>
    </div>`;
}

// 畫出週曆：每一列是一個節次，每一欄是一天；課程跨幾節就出現在幾格
// 依週曆上方的教室、老師篩選條件，過濾這一週的課程
function filteredWeekCourses() {
  const space = $('filterSpace').value;
  const teacher = $('filterTeacher').value;
  return state.weekCourses.filter((c) =>
    (!space || String(c.space_id) === space) &&
    (!teacher || (teacher === 'none' ? c.teacher_id === null : String(c.teacher_id) === teacher))
  );
}

function renderCalendar() {
  const visible = filteredWeekCourses(); // 套用教室、老師篩選
  const days = [0, 1, 2, 3, 4, 5, 6].map((offset) => addDays(state.weekStart, offset));
  const today = toIsoDate(new Date());
  $('weekLabel').textContent = `${toIsoDate(days[0])} ～ ${toIsoDate(days[6])}`;

  $('calendarHead').innerHTML = `
    <tr>
      <th class="period">節次＼星期</th>
      ${days.map((d) => `
        <th class="${toIsoDate(d) === today ? 'today' : ''}">
          ${toIsoDate(d).slice(5)}（${WEEKDAYS[d.getDay()]}）
        </th>`).join('')}
    </tr>`;

  $('calendarBody').innerHTML = PERIODS.map((p) => `
    <tr>
      <th class="period">${p.code}<small>${p.start}–${p.end}</small></th>
      ${days.map((d) => {
        const inCell = visible.filter((c) => c.course_date === toIsoDate(d)
          && hhmm(c.start_time) < p.end && p.start < hhmm(c.end_time));
        return `<td>${inCell.map(courseChip).join('')}</td>`;
      }).join('')}
    </tr>`).join('');
}

function readForm() {
  return {
    course_name: $('courseName').value.trim(),
    course_date: $('courseDate').value,
    start_time: PERIODS[$('startPeriod').value].start,
    end_time: PERIODS[$('endPeriod').value].end,
    space_id: $('space').value ? Number($('space').value) : null,
    teacher_id: $('teacher').value ? Number($('teacher').value) : null, // 老師身分時後端會忽略
    notes: $('notes').value.trim() || null,
  };
}

function startEdit(course) {
  state.editingId = course.course_id;
  $('courseName').value = course.course_name;
  $('courseDate').value = course.course_date;
  const first = findPeriod(course.start_time, 'start');
  const last = findPeriod(course.end_time, 'end');
  $('startPeriod').value = first >= 0 ? String(first) : '';
  $('endPeriod').value = last >= 0 ? String(last) : '';
  if (first < 0 || last < 0) showMessage('這堂課的時間沒有對齊節次，請重新選擇開始與結束節次', true);
  $('space').value = course.space_id ?? '';
  $('teacher').value = course.teacher_id ?? '';
  $('notes').value = course.notes ?? '';
  $('formTitle').textContent = `編輯課程：${course.course_name}`;
  $('submitButton').textContent = '儲存修改';
  $('cancelButton').hidden = false;
  renderCourses();
  $('editorCard').scrollIntoView({ behavior: 'smooth' });
}

function resetForm() {
  state.editingId = null;
  $('courseForm').reset();
  $('formTitle').textContent = '新增課程';
  $('submitButton').textContent = '新增課程';
  $('cancelButton').hidden = true;
}

async function saveCourse(event) {
  event.preventDefault();
  if (Number($('endPeriod').value) < Number($('startPeriod').value)) {
    showMessage('結束節次不能早於開始節次', true);
    return;
  }
  const editingId = state.editingId;
  try {
    await api(editingId ? `/api/courses/${editingId}` : '/api/courses', {
      method: editingId ? 'PUT' : 'POST',
      body: JSON.stringify(readForm()),
    });
    resetForm();
    await refreshAll();
    showMessage(editingId ? '課程已更新' : '課程已新增');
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


$('userSwitch').addEventListener('change', (event) => {
  showMessage('');
  switchUser(event.target.value).catch((error) => showMessage(error.message, true));
});

$('courseForm').addEventListener('submit', saveCourse);
$('prevWeek').addEventListener('click', () => changeWeek(-7));
$('thisWeek').addEventListener('click', () => changeWeek(0));
$('nextWeek').addEventListener('click', () => changeWeek(7));
$('filterSpace').addEventListener('change', renderCalendar);
$('filterTeacher').addEventListener('change', renderCalendar);

$('cancelButton').addEventListener('click', () => {
  resetForm();
  renderCourses();
});


$('courseRows').addEventListener('click', (event) => {
  const button = event.target.closest('button');
  if (!button) return;
  const id = Number(button.dataset.edit || button.dataset.delete);
  const course = state.courses.find((c) => c.course_id === id);
  if (!course) return;
  if (button.dataset.edit) startEdit(course);
  else deleteCourse(course);
});



(async function init() {
  fillPeriodOptions();
  state.weekStart = mondayOf(new Date());
  try {
    await Promise.all([loadUserOptions(), loadSpaceOptions()]);
    await switchUser(state.userId);
  } catch (error) {
    showMessage(error.message, true);
  }
})();